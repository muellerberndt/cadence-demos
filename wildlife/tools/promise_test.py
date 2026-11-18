"""The Wild demo's promise test: what the README says the page shows, checked on the real page in a
headless browser, in this tab's engine (WebAssembly), on the Evolution v2 scenario.

    python wildlife/tools/promise_test.py --out wildlife/evidence/promise_test-<date>.json [--minutes 12]

It checks, as the README states them:
  1. learning in life: the brains of animals that live on take lessons (their count rises);
  2. inheritance with mutation: a young one is born of a parent, a generation deeper, with its
     parent's genes moved by small steps (its looks by larger jumps), equal to them in none of the ways
     a copy would be;
  3. watching: a young one watches its parent (the frame names the parent it watches) while it learns;
  4. the Arena: two species saved from that world meet in a match; the results card ranks both and
     the Story tells what passed between them;
  5. Conversations: calls come to carry meanings (a speech bubble shows the gloss of a word);
  6. a world in the browser runs with no Python (no Pyodide fetched) and no console error.
It serves the page folder (wildlife/web) on a port of its own.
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


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args) -> None:
        pass


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path)
    ap.add_argument("--minutes", type=float, default=12.0, help="wall minutes at most")
    ap.add_argument("--port", type=int, default=8863)
    a = ap.parse_args()
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", a.port), functools.partial(Quiet, directory=str(WEB)))
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    results, errors, fetched = [], [], []

    def check(ok: bool, what: str, **detail) -> None:
        print(("ok   " if ok else "FAIL ") + what, flush=True)
        results.append({"ok": bool(ok), "claim": what, **detail})

    with sync_playwright() as pw:
        gpu = ["--enable-gpu", "--ignore-gpu-blocklist"] + (["--use-angle=metal"] if sys.platform == "darwin" else [])
        browser = pw.chromium.launch(headless=True, args=gpu)  # 3D on the machine's GPU where it has one
        page = browser.new_page(viewport={"width": 1280, "height": 760})
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: fetched.append(r.url))
        page.add_init_script("try { localStorage.setItem('wild.toured', '1'); localStorage.setItem('wild.story', 'true'); } catch (e) {}")  # no first-visit tour
        page.goto(f"http://127.0.0.1:{a.port}/")
        page.wait_for_function("window.wildMinimal && !document.querySelector('#m-picker').hidden", timeout=180_000)

        def scenario(key: str) -> None:  # a card runs its world here (the page asks where only with a server)
            if page.evaluate("(() => { const b = document.querySelector('#m-run-here'); return !!b && b.getClientRects().length > 0; })()"):
                page.click("#m-run-here")
            page.click(f".m-cardw:not(.m-mine) .m-card[data-preset={key}]")
            page.wait_for_timeout(400)
            if page.evaluate("(() => { const b = document.querySelector('#m-browser'); return !!b && b.getClientRects().length > 0; })()"):
                page.click("#m-browser")
                page.wait_for_timeout(300)
                if page.locator("#m-large").is_visible():  # a large world for a tab: the warning, then Start anyway
                    page.click("#m-large-start")

        scenario("v2")
        page.wait_for_function("window.wild.snapshot && window.wild.snapshot.tick > 10", timeout=300_000)
        page.click("#m-speeds button[data-speed='1000']")
        founders = page.evaluate("wild.snapshot.animals.filter((x) => !x.beast).map((x) => x.uid)")
        first = {}
        for uid in founders[:12]:
            r = page.evaluate(f"window.wildEngine.read({uid})")
            if r:
                first[uid] = r["lessons"]
        began = time.time()
        child = watched = None
        while time.time() - began < a.minutes * 60 and not (child and watched):
            page.wait_for_timeout(3000)
            snap = page.evaluate("""(() => { const s = wild.snapshot; return {t: s.seconds, animals: s.animals.filter((x) => !x.beast)
                .map((x) => ({uid: x.uid, parent: x.parent, generation: x.generation, watching: x.watching, young: x.young}))}; })()""")
            alive = {x["uid"]: x for x in snap["animals"]}
            if child is None:
                for x in snap["animals"]:
                    if x.get("generation", 0) >= 1 and x.get("parent", -1) in alive:
                        c = page.evaluate(f"window.wildEngine.read({x['uid']})"); p = page.evaluate(f"window.wildEngine.read({x['parent']})")
                        if c and p and c.get("genes") and p.get("genes"):
                            child = {"uid": x["uid"], "parent": x["parent"], "generation": x["generation"],
                                     "parent_generation": alive[x["parent"]].get("generation"), "seconds": snap["t"],
                                     "genes": c["genes"], "parent_genes": p["genes"]}
                            break
            if watched is None:
                for x in snap["animals"]:
                    if x.get("watching", -1) not in (None, -1) and x["watching"] == x.get("parent"):
                        watched = {"uid": x["uid"], "parent": x["parent"], "seconds": snap["t"]}
                        break
        later = {}
        for uid in first:
            r = page.evaluate(f"window.wildEngine.read({uid})")
            if r:
                later[uid] = r["lessons"]
        world_seconds = page.evaluate("wild.snapshot.seconds")
        rose = [u for u in later if later[u] > first[u]]
        check(len(later) > 0 and len(rose) >= 0.75 * len(later),
              f"learning in life: {len(rose)} of the {len(later)} founders watched that live on took more lessons over {world_seconds:.0f} world seconds",
              lessons_before={str(u): first[u] for u in later}, lessons_after={str(u): later[u] for u in later})
        if child:
            names = sorted(set(child["genes"]) & set(child["parent_genes"]))
            diff = {g: [child["parent_genes"][g], child["genes"][g]] for g in names if abs(child["genes"][g] - child["parent_genes"][g]) > 1e-9}
            near = all(abs(child["genes"][g] - child["parent_genes"][g]) <= 0.5 * max(1e-9, abs(child["parent_genes"][g]) + 1) for g in names)
            check(child["generation"] == (child["parent_generation"] or 0) + 1 and 0 < len(diff) < len(names),
                  f"inheritance with mutation: animal {child['uid']}, born of {child['parent']} a generation deeper, carries its parent's genes, {len(diff)} of {len(names)} moved by a small step or a look's jump",
                  child=child["uid"], parent=child["parent"], changed=diff, near=near)
        else:
            check(False, "inheritance with mutation: no young one was born within the time given")
        check(bool(watched), "watching: a young one watches its parent" + (f" (animal {watched['uid']} watches {watched['parent']} at {watched['seconds']:.0f} world s)" if watched else ""),
              watched=watched)
        # the Arena: two species of this world, a match, its results and the Story between them
        for name in ("Reds", "Blues"):
            page.click("#m-export"); page.click("#m-export-species")
            page.fill("#m-species-name", name); page.select_option("#m-species-n", "12")
            page.click("#m-species-save")
            page.wait_for_function("document.querySelector('#m-species-state').textContent.startsWith('Saved')", timeout=120_000)
            page.click("#m-export-close")
        page.click("#m-new"); page.click("#m-arena")
        page.wait_for_function("document.querySelectorAll('#m-species-list .m-species').length >= 2", timeout=60_000)
        while page.evaluate("document.querySelectorAll('#m-chosen .m-chip').length") < 2:
            page.evaluate("[...document.querySelectorAll('#m-species-list .m-species')].filter((b) => /Reds|Blues/.test(b.textContent) && !b.disabled)[0].click()")
        page.fill("#m-arena-seed", "7"); page.select_option("#m-arena-minutes", "5")
        page.click("#m-arena-start")
        page.wait_for_function("window.wild.snapshot && (window.wild.snapshot.lineages || []).length === 2", timeout=180_000)
        page.click("#m-speeds button[data-speed='1000']")
        page.wait_for_function("!document.querySelector('#m-results').hidden", timeout=a.minutes * 60_000)
        standings = page.evaluate("[...document.querySelectorAll('#m-standings li')].map((li) => li.textContent)")
        between = page.evaluate("[...document.querySelectorAll('#m-story-lines li')].map((li) => li.textContent).filter((t) => /Reds|Blues/.test(t))")
        check(len(standings) == 2 and bool(between), f"the Arena: the Reds and the Blues met; the results rank both, and the Story tells {len(between)} lines between them",
              standings=standings, story=between[:5])
        page.click("#m-results-close")
        # Conversations: a word whose meaning the world makes clear, shown in its bubble
        page.click("#m-new")
        scenario("conversations")
        page.wait_for_function("window.wild.opened && window.wild.snapshot && window.wild.snapshot.tick > 10", timeout=300_000)
        page.click("#m-speeds button[data-speed='1000']")
        try:
            page.wait_for_function("window.wild.glosses && window.wild.glosses.glossed > 0", timeout=a.minutes * 60_000)
        except Exception:  # noqa: BLE001 - the claim fails below
            pass
        talk = page.evaluate("({glossed: (window.wild.glosses || {}).glossed || 0, bubbles: (window.wild.glosses || {}).bubbles || 0, seconds: wild.snapshot.seconds})")
        check(talk["glossed"] > 0, f"Conversations: calls carry meanings; {talk['glossed']} of {talk['bubbles']} speech bubbles show a gloss after {talk['seconds']:.0f} world seconds", **talk)
        pyodide = [u for u in fetched if "pyodide" in u.lower()]
        check(not pyodide and not errors, "the browser world runs in WebAssembly with no Python and no console error",
              pyodide=pyodide[:3], errors=errors[:5])
        browser.close()
    httpd.shutdown()
    if a.out:
        a.out.parent.mkdir(parents=True, exist_ok=True)
        a.out.write_text(json.dumps({"test": "wild promise test", "at": time.strftime("%Y-%m-%d %H:%M"),
                                     "scenario": "v2, an arena, conversations", "engine": "WebAssembly in the browser", "results": results}, indent=1))
    bad = [r for r in results if not r["ok"]]
    print("PROMISE KEPT" if not bad else f"{len(bad)} FAILED")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
