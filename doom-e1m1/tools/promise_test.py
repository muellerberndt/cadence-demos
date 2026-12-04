"""The claim of the Doom page, played on the page itself in headless Chromium.

    python doom-e1m1/tools/promise_test.py --out doom-e1m1/evidence/promise_test-<date>.json [--shots DIR]

The claim (site.json): a frozen Cadence brain plays a whole Doom level from its eye, its pathways
for walking, doors and fighting settling on one move each decision, with a map it keeps; it reaches
the exit in 55 of 64 test games, and in the game on the page its health never drops below 90. The page is
served from web/ by itself, as the demos site serves it (with byte ranges, which a video needs to
seek), and a scripted visitor checks:

  1. the numbers the claim quotes are the ones in evidence/gate.json (55 of 64 exits on the test
     seeds) and evidence/run.json (the game on the page reaches the exit, its health never below 90);
  2. the recording loads, the video's file is the one evidence/run.json names (SHA-256), and it plays:
     the decision on screen moves on while it plays;
  3. the brain follows the video: after each of several seeks the decision the page shows is the one
     the video is on, and the health, ammunition and kills it shows are the recorded ones;
  4. a click on the timeline moves the video to that decision;
  5. at the last decision the page shows the exit with all ten kills and the recorded health;
  6. no console error, page error or failed request.
Writes one JSON record to --out.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import http.server
import json
import os
import re
import socketserver
import threading
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parents[1]
WEB = HERE / "web"


class Ranged(http.server.SimpleHTTPRequestHandler):
    """A static server that answers byte ranges, as the site's server does."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def log_message(self, *args):  # quiet
        pass

    def send_head(self):
        match = re.match(r"bytes=(\d*)-(\d*)$", self.headers.get("Range", ""))
        path = self.translate_path(self.path)
        if not match or not os.path.isfile(path):
            return super().send_head()
        size = os.path.getsize(path)
        start = int(match.group(1)) if match.group(1) else 0
        end = min(int(match.group(2)) if match.group(2) else size - 1, size - 1)
        handle = open(path, "rb")
        handle.seek(start)
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(end - start + 1))
        self.end_headers()
        self._left = end - start + 1
        return handle

    def copyfile(self, source, outputfile):
        left = getattr(self, "_left", None)
        if left is None:
            return super().copyfile(source, outputfile)
        while left > 0:
            chunk = source.read(min(65536, left))
            if not chunk:
                break
            outputfile.write(chunk)
            left -= len(chunk)


def decode(entry: list, width: int) -> list:
    raw = base64.b64decode(entry[1])
    if entry[0] == "u8":
        values = list(raw)
    elif entry[0] == "u16":
        values = [int.from_bytes(raw[i:i + 2], "little") for i in range(0, len(raw), 2)]
    else:
        raise ValueError(entry[0])
    return [values[i:i + width] for i in range(0, len(values), width)]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--shots", type=Path)
    args = ap.parse_args(argv)
    checks: dict = {}
    gate = json.loads((HERE / "evidence" / "gate.json").read_text())
    run_evidence = json.loads((HERE / "evidence" / "run.json").read_text())
    site = json.loads((HERE / "site.json").read_text())
    run = json.loads((WEB / "data" / "run.json").read_text())
    vitals = decode(run["arrays"]["vitals"], 4)
    checks["1 numbers"] = {
        "exits on the test seeds": gate["clean"]["exits"], "games": len(gate["clean"]["games"]),
        "claim says 55 of 64": "55 of 64" in site["feature"] and "55 of 64" in site["tagline"],
        "outcome": run_evidence["outcome"], "lowest health": run_evidence["lowest_health"],
        "pass": gate["clean"]["exits"] == 55 and len(gate["clean"]["games"]) == 64
                and run_evidence["outcome"] == "exit" and run_evidence["lowest_health"] >= 90
                and "55 of 64" in site["feature"],
    }
    video_sha = hashlib.sha256((WEB / "media" / "e1m1-run.mp4").read_bytes()).hexdigest()
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Ranged)
    httpd.daemon_threads = True
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    problems: list[str] = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1512, "height": 860})
        page.on("console", lambda m: problems.append(f"console: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: problems.append(f"page: {e}"))
        page.on("requestfailed", lambda r: problems.append(f"request: {r.url}"))
        page.goto(f"http://127.0.0.1:{port}/index.html")
        page.wait_for_function("window.__doom !== undefined", timeout=60000)
        page.wait_for_function("document.getElementById('video').readyState >= 2", timeout=60000)
        first = page.evaluate("window.__doom.decision()")
        page.evaluate("document.getElementById('video').play()")
        page.wait_for_timeout(2500)
        page.evaluate("document.getElementById('video').pause()")
        played = page.evaluate("window.__doom.decision()")
        checks["2 plays"] = {"video_sha256": video_sha, "evidence names it": video_sha == run_evidence["video_sha256"],
                             "decision before": first, "after 2.5 s of play": played,
                             "pass": video_sha == run_evidence["video_sha256"] and played > first}

        def seek(seconds: float) -> dict:
            page.evaluate("""(t) => new Promise(r => { const v = document.getElementById('video');
                v.addEventListener('seeked', () => r(), {once: true}); v.currentTime = t; })""", seconds)
            page.wait_for_timeout(400)
            d = page.evaluate("window.__doom.decision()")
            expected = max(0, min(run["decisions"] - 1, int((seconds * run["fps"] - run["first_frame"]) // run["tics"])))
            text = page.inner_text("#stats")
            numbers = [int(x) for x in re.findall(r"\d+", text)]
            shown = {"decision": numbers[0] - 1, "health": numbers[2], "ammunition": numbers[3], "kills": numbers[4]}
            v = vitals[expected]
            return {"seconds": seconds, "decision shown": d, "decision of the video": expected, "stats": shown,
                    "recorded": {"health": v[0], "ammunition": v[2], "kills": v[3]},
                    "pass": d == expected and shown["decision"] == expected and shown["health"] == v[0]
                            and shown["ammunition"] == v[2] and shown["kills"] == v[3]}

        seeks = [seek(t) for t in (3.3, 14.0, 22.7, 31.1, 40.0)]
        checks["3 the brain follows the video"] = {"seeks": seeks, "pass": all(s["pass"] for s in seeks)}
        box = page.locator("#timeline").bounding_box()
        page.mouse.click(box["x"] + box["width"] * 0.75, box["y"] + box["height"] / 2)
        page.wait_for_function("!document.getElementById('video').seeking", timeout=10000)
        page.wait_for_timeout(500)
        target = round(0.75 * (run["decisions"] - 1))
        clicked = page.evaluate("window.__doom.decision()")
        checks["4 the timeline seeks"] = {"aimed at": target, "decision shown": clicked, "pass": abs(clicked - target) <= 2}
        end = seek(page.evaluate("document.getElementById('video').duration") - 0.005)  # the video's last frame
        status = page.inner_text("#status")
        final = vitals[run["decisions"] - 1]
        checks["5 the exit"] = {"status": status, "end": end, "recorded final": {"health": final[0], "kills": final[3]},
                                "pass": "exit" in status and end["decision shown"] == run["decisions"] - 1
                                        and end["stats"]["kills"] == 10 and end["stats"]["health"] == final[0]}
        if args.shots:
            args.shots.mkdir(parents=True, exist_ok=True)
            seek(14.0)
            page.screenshot(path=str(args.shots / "doom-fight.png"))
        browser.close()
    httpd.shutdown()
    checks["6 no errors"] = {"problems": problems, "pass": not problems}
    record = {"page": "doom-e1m1", "when": datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "browser": "Playwright Chromium (headless)", "checks": checks,
              "pass": all(c["pass"] for c in checks.values())}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(record, indent=1))
    for name, c in checks.items():
        print(("PASS " if c["pass"] else "FAIL ") + name)
    print("promise", "holds" if record["pass"] else "FAILS")
    return 0 if record["pass"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
