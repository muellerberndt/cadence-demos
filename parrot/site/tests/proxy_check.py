"""Exercise the local judged-eye HTTP boundary with the upstream call mocked."""

from __future__ import annotations

import functools
import io
import json
import subprocess
import sys
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

SITE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SITE / "tools"))
import proxy  # noqa: E402


class ProxyCheck(unittest.TestCase):
    def test_only_same_origin_inline_crop_is_forwarded(self) -> None:
        panel = subprocess.check_output(
            ["node", "--input-type=module", "-e",
             f"import {{panel}} from {json.dumps((SITE / 'judge.js').as_uri())}; console.log(JSON.stringify(panel()));"]
        )
        photo = "data:image/jpeg;base64,/9j/2Q=="
        look = {
            "model": "gpt-6-luna",
            "input": [{"role": "user", "content": [{"type": "input_image", "image_url": photo}]}],
            "questions": json.loads(panel),
        }
        handler = functools.partial(proxy.Judge, directory=str(SITE))
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            worker = threading.Thread(target=server.serve_forever, daemon=True)
            worker.start()
            endpoint = f"http://127.0.0.1:{server.server_port}"
            client = urllib.request.build_opener(urllib.request.ProxyHandler({}))

            def send(body: dict, *, origin: str = endpoint) -> int:
                req = urllib.request.Request(endpoint + "/judge", data=json.dumps(body).encode(),
                                             headers={"Origin": origin, "Content-Type": "application/json"})
                try:
                    with client.open(req, timeout=5) as res:
                        self.assertEqual(json.load(res), {"answers": []})
                        return res.status
                except urllib.error.HTTPError as exc:
                    return exc.code

            try:
                with (
                    patch.multiple(proxy.Judge, key="fixture-key", most=1, count=0, times=[]),
                    patch.object(proxy.urllib.request, "urlopen", return_value=io.BytesIO(b'{"answers": []}')) as call,
                ):
                    self.assertEqual(send(look, origin="https://example.org"), 403)
                    self.assertEqual(send({**look, "input": [{"role": "user", "content": [
                        {"type": "input_image", "image_url": "https://example.org/image.jpg"}
                    ]}]}), 400)
                    self.assertEqual(send(look), 200)
                    self.assertEqual(send(look), 429)
                    call.assert_called_once()
                    request = call.call_args.args[0]
                    self.assertEqual(request.full_url, proxy.API)
                    self.assertEqual(request.get_header("Authorization"), "Bearer fixture-key")
                    self.assertEqual(json.loads(request.data), look)
            finally:
                server.shutdown()
                worker.join()


if __name__ == "__main__":
    unittest.main()
