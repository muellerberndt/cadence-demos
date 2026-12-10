"""Serve the parrot site locally with a judged eye that holds its own OpenAI key.

    python parrot/site/tools/proxy.py --key-file ~/.config/openai.txt --port 8842

The page then needs no key of the visitor's: `judge.js` posts each look to `/judge` and this
server forwards the body to OpenAI's Decisions API with the key from the file. The key is read
from the file at start, never printed and never sent to the page. Looks are limited to
`--per-minute` a minute and `--most` in all (a refused look answers 429). Everything else is
served from the site folder, as `python -m http.server` serves it.
"""

from __future__ import annotations

import argparse
import base64
import binascii
import functools
import http.server
import json
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
API = "https://api.openai.com/v1/decisions"
QUESTION_NAMES = ("hue", "sat", "light", "width", "round", "long", "hollow", "handle",
                  "flat", "tall", "gloss", "rough", "clear", "soft")
MAX_BODY = 512 * 1024


def valid_look(data: bytes) -> bool:
    """Accept one inline JPEG and the bounded Parrot feature panel."""
    try:
        request = json.loads(data)
        if set(request) != {"model", "input", "questions"} or request["model"] != "gpt-6-luna":
            return False
        [message] = request["input"]
        [image] = message["content"]
        if message["role"] != "user" or image["type"] != "input_image":
            return False
        if set(message) != {"role", "content"} or set(image) != {"type", "image_url"}:
            return False
        prefix = "data:image/jpeg;base64,"
        if not image["image_url"].startswith(prefix):
            return False
        jpeg = base64.b64decode(image["image_url"][len(prefix):], validate=True)
        if not jpeg.startswith(b"\xff\xd8") or not jpeg.endswith(b"\xff\xd9"):
            return False
        questions = request["questions"]
        if tuple(q["name"] for q in questions) != QUESTION_NAMES:
            return False
        for q in questions:
            choice = q["name"] == "hue"
            options = "choices" if choice else "levels"
            field = "value" if choice else "label"
            if set(q) != {"name", "type", "instructions", options} or q["type"] != ("choice" if choice else "score"):
                return False
            if not isinstance(q["instructions"], str) or not 0 < len(q["instructions"]) <= 256:
                return False
            if not isinstance(q[options], list) or not 2 <= len(q[options]) <= (12 if choice else 10):
                return False
            if any(set(v) != {field} or not isinstance(v[field], str) or not 0 < len(v[field]) <= 128
                   for v in q[options]):
                return False
        return True
    except (AttributeError, KeyError, TypeError, ValueError, binascii.Error):
        return False


class Judge(http.server.SimpleHTTPRequestHandler):
    key = ""
    per_minute = 12
    most = 300
    times: list[float] = []
    count = 0
    lock = threading.Lock()

    def _json(self, code: int, body: dict) -> None:
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:  # noqa: N802
        if self.path.split("?")[0] == "/judge":
            self._json(200, {"judge": True, "left": max(0, self.most - self.count)})
            return
        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        if self.path.split("?")[0] != "/judge":
            self._json(404, {"error": "not found"})
            return
        port = self.server.server_port
        host = self.headers.get("Host")
        if host not in {f"127.0.0.1:{port}", f"localhost:{port}"} or self.headers.get("Origin") != f"http://{host}":
            self._json(403, {"error": "open the page on the local proxy"})
            return
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            length = 0
        if not 0 < length <= MAX_BODY or self.headers.get_content_type() != "application/json":
            self._json(400, {"error": "expected a bounded JSON look"})
            return
        self.connection.settimeout(5)
        try:
            body = self.rfile.read(length)
        except TimeoutError:
            self._json(408, {"error": "look timed out"})
            return
        if len(body) != length or not valid_look(body):
            self._json(400, {"error": "invalid look"})
            return
        with self.lock:
            now = time.monotonic()
            Judge.times = [t for t in Judge.times if now - t < 60]
            allowed = len(Judge.times) < self.per_minute and Judge.count < self.most
            if allowed:
                Judge.times.append(now)
                Judge.count += 1
        if not allowed:
            self._json(429, {"error": "too many looks"})
            return
        req = urllib.request.Request(API, data=body, headers={
            "Authorization": f"Bearer {self.key}", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=4) as r:
                data = r.read()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except urllib.error.HTTPError as e:
            self._json(e.code, {"error": "upstream judgment refused"})
        except (urllib.error.URLError, TimeoutError):
            self._json(502, {"error": "upstream judgment unavailable"})
        except (BrokenPipeError, ConnectionResetError):
            pass  # the page finished waiting for this look

    def log_message(self, fmt: str, *args) -> None:  # quiet, and never the body
        if "/judge" in (args[0] if args else ""):
            super().log_message(fmt, *args)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--key-file", required=True)
    ap.add_argument("--port", type=int, default=8842)
    ap.add_argument("--per-minute", type=int, default=12)
    ap.add_argument("--most", type=int, default=300)
    a = ap.parse_args()
    Judge.key = Path(a.key_file).expanduser().read_text().strip()
    if not Judge.key or a.per_minute < 1 or a.most < 1:
        ap.error("supply a key and positive look limits")
    Judge.per_minute, Judge.most = a.per_minute, a.most
    handler = functools.partial(Judge, directory=str(SITE))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", a.port), handler)
    print(f"serving {SITE} at http://localhost:{a.port}/live.html (judged eye on)")
    server.serve_forever()


if __name__ == "__main__":
    main()
