"""The video of Behind the Van, rendered frame by frame from the page video/index.html.

    python crossing/tools/film.py --out <file>.mp4 [--scale 2]
    python crossing/tools/film.py --stills DIR --at 0 120 300   # single frames, for a look

The page is served from crossing/ by itself, in headless Chromium at 1920x1080 (``--scale 2``
renders at twice the size and scales down, for smoother edges). For every frame the page draws
the moment ``film.frame(k)`` names, a picture is taken and piped to ffmpeg: H.264, 30 frames a
second, yuv420p, as social sites take it.
"""
from __future__ import annotations

import argparse
import functools
import http.server
import socketserver
import subprocess
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parents[1]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args) -> None:
        pass


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path)
    ap.add_argument("--stills", type=Path)
    ap.add_argument("--at", type=int, nargs="*", default=[])
    ap.add_argument("--scale", type=float, default=1.0)
    args = ap.parse_args()
    server = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(HERE)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    problems: list[str] = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=args.scale)
            page.on("pageerror", lambda e: problems.append(f"page error: {e}"))
            page.on("console", lambda m: problems.append(f"console: {m.text}") if m.type == "error" else None)
            page.goto(f"http://127.0.0.1:{server.server_address[1]}/video/index.html")
            page.wait_for_function("() => window.film && window.film.ready", timeout=60000)
            count, fps = page.evaluate("() => [film.frames, film.fps]")
            print(f"{count} frames, {count / fps:.1f} s", flush=True)
            if args.stills:
                args.stills.mkdir(parents=True, exist_ok=True)
                for k in args.at:
                    page.evaluate(f"() => film.frame({k})")
                    page.screenshot(path=str(args.stills / f"frame-{k:04d}.png"))
            if args.out:
                args.out.parent.mkdir(parents=True, exist_ok=True)
                size = "" if args.scale == 1 else "scale=1920:1080:flags=lanczos,"
                ff = subprocess.Popen(
                    ["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(fps),
                     "-i", "-", "-vf", f"{size}format=yuv420p", "-c:v", "libx264", "-profile:v", "high",
                     "-preset", "slow", "-crf", "17", "-r", str(fps), "-movflags", "+faststart",
                     str(args.out)], stdin=subprocess.PIPE)
                began = time.monotonic()
                for k in range(count):
                    page.evaluate(f"() => film.frame({k})")
                    ff.stdin.write(page.screenshot(type="png"))
                    if k % 100 == 0:
                        print(f"frame {k}/{count}, {time.monotonic() - began:.0f} s", flush=True)
                ff.stdin.close()
                if ff.wait():
                    problems.append("ffmpeg failed")
                print("wrote", args.out, f"{args.out.stat().st_size / 1e6:.1f} MB", flush=True)
            browser.close()
    finally:
        server.shutdown()
    for line in problems:
        print(line)
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
