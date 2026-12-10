"""The live page in headless Chromium: the brain pack loads in Pyodide, the start opens the fake camera
and microphone, a face and a thing held up reach the brain, a recorded question reaches its ear, it
answers, a pistachio is thrown and accepted, and no error reaches the console.

    python tests/live_page_check.py [--port 8771] [--shots DIR] [--real-eye] [--judge-key FILE]

By default the eye's reading is set by the check (``livePage.vision.read`` is replaced once the
camera has opened), so the check does not depend on what the fake camera shows. ``--real-eye``
feeds the fake camera the vision check's clip (a portrait, an apple held up, a plantain, nothing,
a hand with a blue leaf; made from the public-domain and CC0 images in tests/fixtures/vision/)
and the page's own eye reads it. ``--judge-key`` serves the page through tools/proxy.py with that
key file, and the page's judged eye rates each new look through it.
"""
from __future__ import annotations

import argparse
import functools
import http.server
import json
import threading
import subprocess
import sys
import time
import wave
from pathlib import Path

import numpy as np

from playwright.sync_api import sync_playwright

SITE = Path(__file__).resolve().parents[1]
FACE = {"present": True, "bearing": 0.08, "box": {"x": 250, "y": 90, "w": 120, "h": 150}, "distance": 0.6}
HELD = {"present": True, "box": {"x": 380, "y": 260, "w": 110, "h": 110}, "bearing": -0.12, "distance": 0.5, "width": 0.08,
        "hue": 0.05, "saturation": 0.8, "lightness": 0.5, "look": 1, "steady": True, "source": "object"}


class Quiet(http.server.SimpleHTTPRequestHandler):
    missing: list[str] = []

    def log_message(self, fmt: str, *a) -> None:  # noqa: D102 (a missing file is noted, nothing else)
        if len(a) > 1 and str(a[1]) == "404":
            Quiet.missing.append(str(a[0]))


def serve(port: int) -> http.server.ThreadingHTTPServer:
    handler = functools.partial(Quiet, directory=str(SITE))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--port", type=int, default=8771)
    ap.add_argument("--shots", default=str(SITE / "tests" / "shots-live"))
    ap.add_argument("--real-eye", action="store_true")
    ap.add_argument("--judge-key")
    ap.add_argument("--pack", default="", help="another pack beside pack-live/ (pack-<name>)")
    args = ap.parse_args()
    shots = Path(args.shots)
    shots.mkdir(parents=True, exist_ok=True)
    proxy = None
    if args.judge_key:  # the site and /judge from the local proxy (the key stays in its file)
        proxy = subprocess.Popen([sys.executable, str(SITE / "tools" / "proxy.py"), "--key-file", args.judge_key,
                                  "--port", str(args.port), "--most", "20"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(1.5)
        httpd = None
    else:
        httpd = serve(args.port)
    video = None
    if args.real_eye:
        sys.path.insert(0, str(SITE / "tests"))
        from vision_check import make_video
        video = shots / "webcam.mjpeg"
        if not video.exists():
            make_video(video)
    flags = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required",
             "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
    if video:
        flags.append(f"--use-file-for-fake-video-capture={video}")
    # the fake microphone hears a quiet room (Chromium's own fake microphone beeps every second)
    room = shots / "room.wav"
    rng = np.random.default_rng(0)
    with wave.open(str(room), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16000)
        w.writeframes((rng.standard_normal(16000 * 20) * 60).astype("<i2").tobytes())
    flags.append(f"--use-file-for-fake-audio-capture={room}")
    errors: list[str] = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=flags)
        page = browser.new_page(viewport={"width": 1000, "height": 700})
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        t0 = time.time()
        page.goto(f"http://127.0.0.1:{args.port}/live.html" + (f"?pack={args.pack}" if args.pack else ""))
        page.wait_for_function("() => !document.getElementById('go').disabled", timeout=240_000)
        print(f"brain ready in {time.time() - t0:.0f} s: {page.text_content('#status-text')}")
        page.screenshot(path=str(shots / "1-start.png"))
        if args.judge_key:
            page.check("input[name=eye][value=proxy]")
        page.click("#go", timeout=60_000)
        try:
            page.wait_for_function("() => window.livePage.state.started", timeout=120_000)
        except Exception:
            print("did not start:", page.text_content("#start-error"), page.text_content("#go"), errors[-5:])
            page.screenshot(path=str(shots / "x-start.png"))
            raise
        print(f"started in {time.time() - t0:.0f} s")
        if not args.real_eye:
            page.evaluate("""([face, held]) => { const v = window.livePage.vision; v.read = () => ({ t: performance.now(), face, held, ready: true, error: null, frame: { w: 640, h: 480 } }); }""", [FACE, HELD])
        try:
            page.wait_for_function("() => window.livePage.state.percept && window.livePage.state.moments > 3", timeout=60_000)
        except Exception:
            print("no moments:", page.evaluate("() => ({ status: document.getElementById('status-text').textContent, moments: livePage.state.moments, busy: livePage.state.busy, percept: livePage.state.percept, held: !!livePage.state.held, look: livePage.state.look, waiting: livePage.state.waiting })"), errors[-6:])
            print("eye:", page.evaluate("() => { const v = livePage.vision; return JSON.parse(JSON.stringify({ read: v.read(), status: v.status, stats: v.stats })); }"))
            page.screenshot(path=str(shots / "x-eye.png"))
            raise
        st = page.evaluate("() => ({ moments: livePage.state.moments, bearing: livePage.state.bearing, face: livePage.state.face?.bearing, held: livePage.state.held?.bearing, percept: livePage.state.percept, judged: livePage.state.judged, eyeError: livePage.state.eyeError, ms: livePage.state.stepMs })")
        print(f"a face and a thing seen: {json.dumps(st)}")
        binding = page.evaluate("() => livePage.desc.school") == "binding"
        yours = "() => livePage.state.log.filter((l) => l.who === 'you').length"

        def heard_clip(play: str, what: str) -> None:
            """Play a clip into the ear until it is taken (a phrase over the parrot's own voice is not)."""
            for attempt in range(3):
                before = page.evaluate(yours)
                page.evaluate(play)
                try:
                    page.wait_for_function(f"() => ({yours})() > {before}", timeout=12_000)
                    return
                except Exception:
                    lines = page.evaluate("() => livePage.state.log.map((l) => `${l.who} ${l.text}`)")
                    print(f"{what} {attempt + 1}: not heard; log {lines[-6:]}")
            page.screenshot(path=str(shots / "x-asked.png"))
            raise SystemExit(f"the ear never took {what}")

        if binding:  # the colour question, then the visitor's answer right after it
            heard_clip("() => livePage.ask('what_colour_is_this')", "the recorded question")
            heard_clip("() => livePage.audio.playClip('voice/questions/is_this_white.wav', { ear: true })", "the answer phrase")
        else:
            heard_clip("() => livePage.ask('what_is_this')", "the recorded question")
        lines = page.evaluate("() => livePage.state.log.map((l) => `${l.who} ${l.text}`)")
        print("log:", lines[-8:])
        if not binding:
            assert 'you “what is this”' in lines, "the ear did not recognize the recorded question"
        receipt = page.wait_for_function("""() => {
            const el = document.getElementById('pistachio');
            const moment = livePage.state.waiting;
            if (el.disabled || moment == null) return false;
            el.click();
            return moment;
        }""", timeout=15_000).json_value()
        try:
            page.wait_for_function("() => window.livePage.state.nuts === 1", timeout=20_000)
        except Exception:
            print("reward:", page.evaluate("""() => ({
                status: document.getElementById('status-text').textContent, waiting: livePage.state.waiting,
                nuts: livePage.state.nuts, log: livePage.state.log.slice(-6)
            })"""), errors[-6:])
            raise
        page.wait_for_timeout(350)
        page.screenshot(path=str(shots / "3-pistachio.png"))
        page.wait_for_timeout(2500)
        mem = page.evaluate("() => livePage.state.memory && livePage.state.memory.count")
        print(f"pistachio credited for reply {receipt}, recall slots {mem}")
        page.screenshot(path=str(shots / "4-after.png"))
        if binding:  # the question again: the answer comes from the recall memory's next
            heard_clip("() => livePage.ask('what_colour_is_this')", "the question again")
            page.wait_for_timeout(3500)
            lines = page.evaluate("() => livePage.state.log.map((l) => `${l.who} ${l.text}`)")
            print("asked again, log:", lines[-6:])
            page.screenshot(path=str(shots / "5-asked-again.png"))
        browser.close()
    if httpd:
        httpd.shutdown()
    if proxy:
        proxy.terminate()
    bad = [e for e in errors if "favicon" not in e and not e.startswith("INFO:") and "status of 404" not in e]
    print("missing files:", Quiet.missing or "none")
    bad += [f"404 {m}" for m in Quiet.missing if "favicon" not in m and "/judge" not in m]  # (the page asks whether the local proxy serves it)
    print("console errors:", bad or "none")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
