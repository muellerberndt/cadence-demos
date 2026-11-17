"""The Wild page with a world server, headless: a world in the browser plays; the page connects to a
running world server (``docker run``, or ``python server/worldserver.py``), starts two worlds on it,
plays one live, runs it at Max (the server's speed changes and live playback keeps up), goes back
a minute in time and plays on, and, opened again, comes back to the same world at live. No console
error anywhere.

    python wild/tools/server_check.py --server http://127.0.0.1:8851 --token TOKEN [--out FILE]

It serves the page folder (wild/web) itself on a port of its own.
"""
from __future__ import annotations

import argparse
import functools
import http.server
import json
import socketserver
import sys
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

WEB = Path(__file__).resolve().parents[1] / "web"
PLAYER = """(() => { const p = window.wildPlayer; if (!p || p.stopped) return null; return {head: p.head, end: p.end(),
  following: p.following, applied: p.applied, asked: p.index && p.index.asked, speed: p.index && p.index.speed, first: p.first()}; })()"""
RESULTS: list[dict] = []


def check(ok: bool, what: str, **detail) -> None:
    print(("ok   " if ok else "FAIL ") + what, flush=True)
    RESULTS.append({"ok": bool(ok), "check": what, **detail})


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args) -> None:
        pass


def follow(page, seconds: float) -> tuple[float, float, dict]:
    """Plays for ``seconds``: world seconds a wall second, the longest stall."""
    began = time.time(); first = page.evaluate(PLAYER); last, moved, longest = first["head"], time.time(), 0.0
    while time.time() - began < seconds:
        page.wait_for_timeout(500)
        p = page.evaluate(PLAYER)
        if p and p["head"] > last + 1e-6:
            longest = max(longest, time.time() - moved); moved, last = time.time(), p["head"]
    longest = max(longest, time.time() - moved)
    p = page.evaluate(PLAYER)
    return (p["head"] - first["head"]) / (time.time() - began), longest, p


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--server", required=True)
    ap.add_argument("--token", required=True)
    ap.add_argument("--port", type=int, default=8864)
    ap.add_argument("--out", type=Path)
    a = ap.parse_args()
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", a.port), functools.partial(Quiet, directory=str(WEB)))
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{a.port}/"
    errors: list[str] = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={"width": 1280, "height": 760})
        ctx.add_init_script("try { localStorage.setItem('wild.view', '2d'); } catch (e) {}")

        def open_page():
            page = ctx.new_page()
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("response", lambda r: errors.append(f"{r.status} {r.url}") if r.status >= 400 else None)
            page.goto(url)
            page.wait_for_function("window.wildMinimal && window.wild.manifest", timeout=180_000)
            return page

        page = open_page()
        # a world in the browser
        page.wait_for_function("!document.querySelector('#m-picker').hidden", timeout=120_000)
        page.click(".m-card[data-preset=feast_fear]")
        page.click("#m-browser")
        page.wait_for_function("window.wild.snapshot && window.wild.snapshot.tick > 5", timeout=120_000)
        t0 = page.evaluate("wild.snapshot.tick"); page.wait_for_timeout(5000); t1 = page.evaluate("wild.snapshot.tick")
        check(t1 > t0 + 10, f"a world in the browser plays ({t0} -> {t1} moments in 5 s)")
        # connect the server
        page.click("#m-list")
        page.fill("#m-server-url", a.server)
        page.fill("#m-server-token", a.token)
        page.click("#m-server-connect")
        page.wait_for_function("window.wildMinimal.server()", timeout=30_000)
        check(True, f"connected to {a.server}")
        page.click("#m-worlds-close")
        # two worlds on it
        started = []
        for preset in ("feast_fear", "default"):
            page.click("#m-new")
            page.click(f".m-card[data-preset={preset}]")
            page.click("#m-server")
            t = time.time()
            page.wait_for_function(f"window.wildMinimal.current() && window.wildMinimal.current().where === 'server' && window.wildPlayer && !window.wildPlayer.stopped && window.wildPlayer.applied >= 0 && window.wildMinimal.current().world !== {json.dumps(started[-1] if started else '')}", timeout=300_000)
            started.append(page.evaluate("window.wildMinimal.current().world"))
            check(True, f"{preset} started on the server ({started[-1]}), first frame played {time.time() - t:.0f} s after the click")
        page.evaluate("window.wildMinimal.refresh()"); page.wait_for_timeout(2500)
        listed = page.evaluate("window.wildMinimal.server().worlds.filter((w) => w.state === 'running').map((w) => w.world)")
        check(all(w in listed for w in started), f"both worlds run on the server at once ({len(listed)} running)")
        # live, then Max
        page.wait_for_timeout(5000)
        rate, stall, p = follow(page, 30)
        check(stall < 2.5 and p["following"] and rate > 0.5, f"live at 1x: {rate:.1f}x, longest stall {stall:.1f} s", rate=rate, stall=stall)
        page.click("#m-speeds button[data-speed='1000']")
        t = time.time()
        page.wait_for_function("window.wildPlayer.index && window.wildPlayer.index.asked === 0", timeout=60_000)
        check(time.time() - t <= 10, f"Max: the server's speed changed within {time.time() - t:.1f} s")
        page.wait_for_timeout(10_000)
        rate, stall, p = follow(page, 45)
        check(stall < 2.5 and p["following"] and rate > 1.5, f"live at Max: {rate:.1f}x played, the server at {p['speed']}x, longest stall {stall:.1f} s",
              rate=rate, server=p["speed"], stall=stall)
        # back a minute: plays on
        page.click("#m-speeds button[data-speed='1']")
        page.wait_for_function("window.wildPlayer.index && window.wildPlayer.index.asked === 1", timeout=60_000)
        page.evaluate("window.wildPlayer.seek(window.wildPlayer.end() - 120)")
        page.wait_for_timeout(1500)
        rate, stall, p = follow(page, 20)
        check(stall < 2.5 and rate > 0.7 and not p["following"], f"two minutes back it plays on ({rate:.1f}x, longest stall {stall:.1f} s)")
        # the page opened again: the same world, at live
        watched = page.evaluate("window.wildMinimal.current().world")
        page.close()
        page = open_page()
        page.wait_for_function("window.wildPlayer && window.wildPlayer.applied >= 0", timeout=120_000)
        p = page.evaluate(PLAYER)
        again = page.evaluate("window.wildMinimal.current().world")
        check(again == watched and p["following"], f"opened again: {again} at live ({p['end'] - p['head']:.0f} world s behind its newest frame)")
        # export from the server: its newest checkpoint (one comes after three world minutes)
        import urllib.request

        def checkpoints() -> int:
            req = urllib.request.Request(f"{a.server.rstrip('/')}/worlds/{again}", headers={"Authorization": f"Bearer {a.token}"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return int(json.loads(r.read()).get("checkpoints") or 0)
        page.click("#m-speeds button[data-speed='1000']")
        waited = time.time()
        while checkpoints() == 0 and time.time() - waited < 900:
            page.wait_for_timeout(5000)
        with page.expect_download(timeout=120_000) as dl:
            page.click("#m-export")
        size = Path(dl.value.path()).stat().st_size
        check(size > 1000, f"export: the server world's newest checkpoint, {size} bytes")
        check(not errors, "no console errors", errors=errors[:5])
        browser.close()
    httpd.shutdown()
    if a.out:
        a.out.write_text(json.dumps({"server": a.server, "at": time.strftime("%Y-%m-%d %H:%M"), "checks": RESULTS}, indent=1))
    bad = [r for r in RESULTS if not r["ok"]]
    print("ALL OK" if not bad else f"{len(bad)} FAILED")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
