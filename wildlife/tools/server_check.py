"""The Wildlife page with a Wildlife compute server, headless (the visitor's page: minimal.js).

    mkdir -p /tmp/wild-check
    docker run -d --name wild-check -p 127.0.0.1:8867:8851 -v /tmp/wild-check:/data ghcr.io/muellerberndt/wildlife-server:latest
    python wildlife/tools/server_check.py --server http://127.0.0.1:8867 --data /tmp/wild-check/worlds \
        --key "$(docker exec wild-check python server/worldserver.py show-key)" --out wildlife/evidence/server_check-<date>

Settings, Customize and Runs with the server: the server test passes and fails the right way
(unreachable, wrong key) and the Server choice follows it; a customized scenario is saved,
exported, imported and run here; a browser run is paused, the page reloaded, and the run watched
again at the same world, then resumed; two server runs, one paused (its time stops, the other's
goes on), resumed, deleted (its files gone: ``--data`` is the server's worlds folder as this
computer sees it); Watch switches between runs; no console errors. It serves the page folder
(wildlife/web) itself on a port of its own (8868), never 8850 or 8851. The same check as Wild's
``tools/world_check.py usability``.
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
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

WEB = Path(__file__).resolve().parents[1] / "web"
PLAYER = """(() => { const p = window.wildPlayer; if (!p || p.stopped) return null; return {head: p.head, end: p.end(), edge: p.edge(),
  following: p.following, applied: p.applied, waiting: p.waiting, asked: p.index && p.index.asked, speed: p.index && p.index.speed,
  ended: p.ended(), first: p.first(), rate: p.rate(), stopped: p.stopped}; })()"""
FAILS: list[str] = []
CHECKS: list[dict] = []


def check(ok: bool, what: str) -> None:
    print(("ok   " if ok else "FAIL ") + what, flush=True)
    CHECKS.append({"ok": bool(ok), "what": what})
    if not ok:
        FAILS.append(what)


class Page:
    def __init__(self, pw, url: str, view: str = "3d", gpu: bool = True, extra: tuple[str, ...] = ()) -> None:  # 3D on the machine's GPU (software 3D: gpu=False)
        # the visitor's page draws in 3D; ?view=2d is the flat view a check can name
        self.url = url if view == "3d" else url + ("&" if "?" in url else "?") + "view=2d"
        args = (["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] if gpu
                else ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] if view == "3d" else [])
        self.browser = pw.chromium.launch(headless=True, args=[*args, *extra])
        self.ctx = self.browser.new_context(viewport={"width": 1280, "height": 800})
        self.ctx.add_init_script(f"try {{ localStorage.setItem('wild.view', '{view}'); localStorage.setItem('wild.toured', '1'); }} catch (e) {{}}")
        self.errors: list[str] = []
        self.pg = None

    def open(self) -> None:
        pg = self.pg = self.ctx.new_page()
        pg.on("console", lambda m: self.errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
        pg.on("pageerror", lambda e: self.errors.append(f"pageerror: {e}"))
        pg.on("response", lambda r: self.errors.append(f"{r.status} {r.url}") if r.status >= 400 else None)
        pg.goto(self.url)
        pg.wait_for_function("window.wildMinimal && window.wild.manifest", timeout=180000)

    def ev(self, js: str):
        return self.pg.evaluate(js)

    def wait(self, js: str, timeout: float = 120) -> None:
        self.pg.wait_for_function(js, timeout=timeout * 1000)

    def player(self) -> dict | None:
        return self.ev(PLAYER)


def pick(page: "Page", preset: str, here: bool = True) -> None:
    """A scenario's card: through Choose a scenario where the start sheet shows first; with ``here``,
    Run here too where the page asks where (a server is connected)."""
    if page.ev("(() => { const b = document.querySelector('#m-run-here'); return !!b && b.getClientRects().length > 0; })()"):
        page.pg.click("#m-run-here")
    page.pg.click(f".m-cardw:not(.m-mine) .m-card[data-preset={preset}]")
    page.pg.wait_for_timeout(400)
    if here and page.ev("(() => { const b = document.querySelector('#m-browser'); return !!b && b.getClientRects().length > 0; })()"):
        page.pg.click("#m-browser")
        page.pg.wait_for_timeout(300)
        if page.pg.locator("#m-large").is_visible():  # a large world: the warning first
            page.pg.click("#m-large-start")



def usability(pw, url: str, server: str, key: str, data: str, out: str) -> None:
    """Settings, Customize and Runs, on the visitor's page with a Wildlife compute server on a dev port:
    the server test passes and fails the right way (unreachable, wrong key) and the Server choice
    follows it; a customized scenario is saved, exported, imported and run here; a browser run is
    paused, the page reloaded, and the run watched again at the same digest, then resumed; two server
    runs, one paused (its time stops, the other's goes on), resumed, deleted (its files gone); Watch
    switches between runs; no console errors."""
    page = Page(pw, url)
    page.open()
    pg = page.pg
    page.wait("!document.querySelector('#m-picker').hidden", 120)
    def settings(u: str, k: str) -> str:
        if pg.locator("#m-settings").is_hidden():
            if not pg.locator("#m-picker").is_hidden() and pg.locator("#m-picker-close").is_visible():
                pg.click("#m-picker-close")
            pg.evaluate("document.querySelector('#m-picker').hidden = true")
            pg.click("#m-gear")
        pg.fill("#m-server-url", u)
        pg.fill("#m-server-token", k)
        pg.click("#m-server-test")
        page.wait("window.wildMinimal.serverState().tested", 20)
        return pg.inner_text("#m-server-text")
    def server_choice() -> dict:
        pg.click("#m-settings-close")
        pg.evaluate("document.querySelector('#m-picker').hidden = false")
        if pg.locator("#m-run-here").is_visible():
            pg.click("#m-run-here")
        pg.click(".m-cardw:not(.m-mine) .m-card[data-preset=default] ~ .m-card-acts .m-tweak")
        got = page.ev("(() => { const b = document.querySelector('#m-server'); return {shown: !b.hidden, disabled: b.disabled, title: b.title}; })()")
        pg.click("#m-back"); pg.evaluate("document.querySelector('#m-picker').hidden = true")
        return got
    text = settings("http://127.0.0.1:8869", key)  # a safe port where nothing listens
    dot = page.ev("document.querySelector('#m-server-dot').className")
    check(text.startswith("Unreachable") and "bad" in dot, f"settings: an unreachable server fails with its reason ({text[:70]})")
    c = server_choice()
    check(c["shown"] and c["disabled"] and "Unreachable" in c["title"], f"settings: the Server choice is greyed, its tooltip says why ({c['title'][:60]})")
    pg.click("#m-gear")
    text = settings(server, "not-the-key")
    check(text.startswith("Wrong access key"), f"settings: a wrong key fails with its reason ({text[:60]})")
    c = server_choice()
    check(c["disabled"] and "Wrong access key" in c["title"], "settings: the Server choice is greyed for a wrong key")
    pg.click("#m-gear")
    text = settings(server, key)
    dot = page.ev("document.querySelector('#m-server-dot').className")
    check(text.startswith("Ready") and "cores" in text and "ok" in dot, f"settings: the right key passes, the server's hardware shown ({text})")
    c = server_choice()
    check(c["shown"] and not c["disabled"], "settings: the Server choice is enabled")
    pg.screenshot(path=f"{out}/settings-cards.png")
    # a customized scenario: saved, exported, imported, run here
    pg.evaluate("document.querySelector('#m-picker').hidden = false")
    if pg.locator("#m-run-here").is_visible():
        pg.click("#m-run-here")
    pg.click(".m-cardw:not(.m-mine) .m-card[data-preset=default] ~ .m-card-acts .m-tweak")
    pg.fill("#m-c-size", "32"); pg.fill("#m-c-founders", "20")
    pg.check("#m-c-hunters"); pg.check("#m-c-night")
    pg.fill("#m-c-name", "Hunters at night")
    pg.screenshot(path=f"{out}/customize.png")
    pg.click("#m-c-save")
    page.wait("document.querySelector('#m-c-state').textContent.startsWith('Saved')", 10)
    with pg.expect_download(timeout=30000) as dl:
        pg.click("#m-c-export")
    path = Path(out) / "hunters-at-night.json"
    dl.value.save_as(str(path))
    made = json.loads(path.read_text())
    check(made["format"] == "wildlife-scenario/1" and made["settings"]["size"] == 32 and made["rules"]["hunters"] > 0 and made["rules"]["night"] is True,
          f"customize: saved, and exported as a scenario file ({made['rules']})")
    pg.click("#m-back")
    pg.set_input_files("#m-scenario-file", str(path))
    page.wait("document.querySelectorAll('.m-mine').length >= 2", 10)
    check(page.ev("document.querySelectorAll('.m-mine').length") == 2, "customize: the file imported is a card of its own beside the saved one")
    pg.click(".m-mine .m-card >> nth=0")
    pg.click("#m-browser")
    page.wait("window.wild.opened && window.wild.snapshot && window.wild.snapshot.tick > 5", 180)
    r = page.ev("({w: wild.rules.width, f: wild.rules.founders, h: wild.rules.hunters, n: wild.rules.night, name: document.querySelector('#m-name').textContent})")
    check(r["w"] == 32 and r["f"] == 20 and r["h"] > 0 and r["n"], f"customize: the scenario runs here with its settings ({r})")
    # the browser run: paused (kept), the page reloaded, watched again at the same digest, resumed
    pg.wait_for_timeout(6000)
    pg.click("#m-list")
    page.wait("document.querySelector('#m-rows-local .m-row.m-on button[data-act=pause]')", 20)
    pg.click("#m-rows-local .m-row.m-on button[data-act=pause]")
    page.wait("!wild.playing && !window.wildMinimal.saving()", 60)
    pg.wait_for_timeout(500)
    held = page.ev("window.wildMinimal.digest()"); at = page.ev("wild.snapshot.seconds")
    pg.reload()
    page.wait("window.wildMinimal && window.wild.manifest && !document.querySelector('#m-picker').hidden", 180)
    check(page.ev("!document.querySelector('#m-runs-open').hidden"), "runs: after a reload the start offers Your runs")
    pg.click("#m-runs-open")
    page.wait("document.querySelector('#m-rows-local .m-row button[data-act=watch]')", 20)
    pg.click("#m-rows-local .m-row button[data-act=watch]")
    page.wait("window.wild.opened && window.wildMinimal.localRun()", 180)
    pg.wait_for_timeout(1500)
    got = page.ev("window.wildMinimal.digest()")
    check(got == held and not page.ev("wild.playing"), f"runs: the paused run, after a reload, is the same world ({at:.0f} s, digest {str(got)[:40]} == {str(held)[:40]})")
    pg.click("#m-list")
    page.wait("document.querySelector('#m-rows-local .m-row.m-on button[data-act=resume]')", 20)
    pg.click("#m-rows-local .m-row.m-on button[data-act=resume]")
    t0 = page.ev("wild.snapshot.tick"); pg.wait_for_timeout(4000)
    check(page.ev("wild.playing") and page.ev("wild.snapshot.tick") > t0, "runs: resumed, it plays on")
    pg.click("#m-worlds-close")
    # two server runs
    worlds = []
    for preset in ("default", "care"):
        pg.click("#m-new")
        if pg.locator("#m-run-here").is_visible():
            pg.click("#m-run-here")
        pg.click(f".m-cardw:not(.m-mine) .m-card[data-preset={preset}]")
        pg.click("#m-server")
        page.wait(f"window.wildMinimal.current() && window.wildMinimal.current().where === 'server' && !{json.dumps(worlds)}.includes(window.wildMinimal.current().world)", 60)
        worlds.append(page.ev("window.wildMinimal.current().world"))
    def status() -> dict:
        req = urllib.request.Request(server.rstrip("/") + "/worlds", headers={"Authorization": f"Bearer {key}"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            return {w["world"]: w for w in json.loads(resp.read())["worlds"]}
    ends = time.time() + 600
    while time.time() < ends and not all((status().get(w, {}).get("seconds") or 0) > 0 for w in worlds):
        time.sleep(5)
    st = status()
    check(all((st[w].get("seconds") or 0) > 0 for w in worlds), f"server: two runs at once ({[(w[-12:], st[w]['state'], st[w].get('seconds')) for w in worlds]})")
    a, b = worlds
    pg.click("#m-list")
    page.wait(f"document.querySelector('#m-rows-server .m-row[data-run=\"{a}\"] button[data-act=pause]')", 30)
    pg.click(f"#m-rows-server .m-row[data-run=\"{a}\"] button[data-act=pause]")
    ends = time.time() + 300
    while time.time() < ends and status()[a]["state"] != "paused":
        time.sleep(3)
    st0 = status(); ends = time.time() + 120
    while time.time() < ends and (status()[b]["seconds"] or 0) <= (st0[b]["seconds"] or 0) + 10:
        time.sleep(5)
    st1 = status()
    check(st1[a]["state"] == "paused" and st1[a]["seconds"] == st0[a]["seconds"] and st1[b]["seconds"] > st0[b]["seconds"],
          f"server: the paused run's time stops ({st0[a]['seconds']} -> {st1[a]['seconds']}), the other's goes on ({st0[b]['seconds']} -> {st1[b]['seconds']})")
    page.ev("window.wildMinimal.refresh()")
    page.wait(f"document.querySelector('#m-rows-server .m-row[data-run=\"{a}\"] button[data-act=resume]')", 30)
    pg.screenshot(path=f"{out}/runs.png")
    pg.click(f"#m-rows-server .m-row[data-run=\"{a}\"] button[data-act=resume]")
    ends = time.time() + 300
    while time.time() < ends and (status()[a]["seconds"] or 0) <= (st1[a]["seconds"] or 0):
        time.sleep(5)
    st2 = status()
    check(st2[a]["state"] == "running" and st2[a]["seconds"] > st1[a]["seconds"], f"server: resumed, it goes on from where it paused ({st1[a]['seconds']} -> {st2[a]['seconds']})")
    # Watch switches between runs
    page.ev("window.wildMinimal.refresh()")
    page.wait(f"document.querySelector('#m-rows-server .m-row[data-run=\"{b}\"] button[data-act=watch]')", 30)
    pg.click(f"#m-rows-server .m-row[data-run=\"{b}\"] button[data-act=watch]")
    page.wait(f"window.wildMinimal.current().world === '{b}'", 30)
    pg.click("#m-list")
    page.wait(f"document.querySelector('#m-rows-server .m-row[data-run=\"{a}\"] button[data-act=watch]')", 30)
    pg.click(f"#m-rows-server .m-row[data-run=\"{a}\"] button[data-act=watch]")
    page.wait(f"window.wildMinimal.current().world === '{a}'", 30)
    pg.click("#m-list")
    page.wait("document.querySelector('#m-rows-local .m-row button[data-act=watch]')", 30)
    pg.click("#m-rows-local .m-row button[data-act=watch]")
    page.wait("window.wildMinimal.current().where === 'browser' && window.wild.opened", 120)
    check(True, "runs: Watch switches between server runs and the browser run")
    # delete a server run: its files are gone
    pg.click("#m-list")
    page.wait(f"document.querySelector('#m-rows-server .m-row[data-run=\"{a}\"] button[data-act=delete]')", 30)
    pg.once("dialog", lambda d: d.accept())
    pg.click(f"#m-rows-server .m-row[data-run=\"{a}\"] button[data-act=delete]")
    ends = time.time() + 120
    while time.time() < ends and (Path(data) / a).exists():
        time.sleep(2)
    check(not (Path(data) / a).exists() and a not in status(), "server: a deleted run is gone, its files too")
    pg.once("dialog", lambda d: d.accept())
    page.ev("window.wildMinimal.refresh()")
    page.wait(f"document.querySelector('#m-rows-server .m-row[data-run=\"{b}\"] button[data-act=delete]')", 30)
    pg.click(f"#m-rows-server .m-row[data-run=\"{b}\"] button[data-act=delete]")
    expected = ("127.0.0.1:8869/", "ERR_CONNECTION_REFUSED", "401 ", "status of 401", "favicon")
    errors = [e for e in page.errors if not any(x in e for x in expected)]
    check(not errors, f"usability: no console errors ({errors[:3]})")
    page.browser.close()


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args) -> None:
        pass


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--server", default="http://127.0.0.1:8867", help="a Wildlife compute server on a dev port")
    ap.add_argument("--key", required=True, help="its access key")
    ap.add_argument("--data", required=True, help="its worlds folder as this computer sees it")
    ap.add_argument("--port", type=int, default=8868, help="the port the page is served on here")
    ap.add_argument("--out", default=".", help="the folder its screenshots and reading go to")
    a = ap.parse_args()
    if a.port in (8850, 8851) or any(f":{p}" in a.server for p in ("8850", "8851")):
        sys.exit("never the owner's ports")
    Path(a.out).mkdir(parents=True, exist_ok=True)
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", a.port), functools.partial(Quiet, directory=str(WEB)))
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    began = time.time()
    try:
        with sync_playwright() as pw:
            usability(pw, f"http://127.0.0.1:{a.port}/", a.server, a.key, a.data, a.out)
    finally:
        httpd.shutdown()
    reading = {"check": "server_check (the page with a Wildlife compute server)", "server": a.server,
               "seconds": round(time.time() - began, 1), "passed": not FAILS, "failed": FAILS, "checks": CHECKS}
    (Path(a.out) / "server_check.json").write_text(json.dumps(reading, indent=1))
    print("ALL OK" if not FAILS else f"{len(FAILS)} FAILED", flush=True)
    sys.exit(1 if FAILS else 0)


if __name__ == "__main__":
    main()
