"""The claim of the Behind the Van page, played on the page itself in headless Chromium.

    python crossing/tools/promise_test.py --out crossing/evidence/promise_test-<date>.json [--shots DIR]

The claim (site.json): a car's Cadence brain keeps a child hidden behind a van on its map, imagines
it stepping out and stops in time; with prediction off the car reaches the child. The page is
served from web/ by itself, as the demos site serves it, and a scripted visitor checks:

  1. the numbers site.json and help.html quote are the ones in evidence/record.json;
  2. every data file the page loads is the one evidence/record.json names (SHA-256);
  3. it plays: the crossing starts by itself and its moments move on;
  4. hidden and braking: at the first moment the car brakes, the page shows the child hidden, the
     map holding it, a future marked in the car's way, and the brake;
  5. stops in time: in the crossing the car's speed on the page reaches 0 km/h with no contact;
  6. prediction off: at its last moment the page shows the car reaching the child at the recorded
     speed, and draws no imagined child;
  7. a click on the drive's strip moves the page to that moment;
  8. no console error, page error or failed request.
Writes one JSON record to --out.
"""
from __future__ import annotations

import argparse
import functools
import hashlib
import http.server
import json
import re
import socketserver
import threading
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parents[1]
WEB = HERE / "web"
SCENES = ("crosses", "stops-at-the-kerb", "walks-along", "without-prediction")


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args) -> None:
        pass


def serve() -> tuple[socketserver.TCPServer, int]:
    handler = functools.partial(Quiet, directory=str(WEB))
    server = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, server.server_address[1]


def numbers(record: dict) -> dict:
    """The numbers the page's texts quote, against the evidence."""
    site = json.loads((HERE / "site.json").read_text())
    help_text = re.sub(r"<[^>]+>", " ", (WEB / "help.html").read_text())
    text = " ".join([site["card"], site["feature"], site["howTo"], help_text])
    crosses, off = record["scenes"]["crosses"], record["scenes"]["without prediction"]
    kerb, along = record["scenes"]["stops at the kerb"], record["scenes"]["walks along"]
    lead = round(crosses["child seen in the lane, s"] - crosses["car begins to brake, s"], 1)
    error = crosses["map's error while hidden, mean m"]
    quoted = {
        "brake, s": f"{crosses['car begins to brake, s']} s",
        "in the lane, s": f"{crosses['child seen in the lane, s']} s",
        "brakes ahead of the child, s": f"{lead} seconds",
        "stops at, m": f"{crosses['car stops at, m']} m",
        "map's error hidden, m": f"{error:.2f} m",
        "prediction off brakes, s": f"{off['car begins to brake, s']} s",
        "prediction off contact, km/h": f"{off['contact']['speed_kmh']} km/h",
        "prediction off contact, rounded": f"{round(off['contact']['speed_kmh'])} km/h",
        "kerb lowest, km/h": f"{kerb['lowest speed, km/h']} km/h",
        "along lowest, km/h": f"{along['lowest speed, km/h']:g} km/h",
        "check median physics, m": f"{record['check']['map with physics']['median m']:.2f} m",
        "check 90%, m": f"{record['check']['map with physics']['90% within m']:.2f} m",
        "check median plain, m": f"{record['check']['map']['median m']:.2f} m",
        "watched, lessons": f"{record['watched']}, {record['physics']['lessons']}",
        "ms a moment": f"{round(crosses['ms a moment, median'])} ms",
    }
    found = {k: v in text for k, v in quoted.items()}
    return {"quoted": quoted, "found": found,
            "no contact in the crossing": crosses["contact"] is None,
            "pass": all(found.values()) and crosses["contact"] is None and off["contact"] is not None}


def hashes(record: dict) -> dict:
    out = {}
    for scene in SCENES:
        name = f"{scene}.json"
        sha = hashlib.sha256((WEB / "data" / name).read_bytes()).hexdigest()
        out[name] = {"sha256": sha, "evidence names it": record.get("data", {}).get(name) == sha}
    return {"files": out, "pass": all(v["evidence names it"] for v in out.values())}


READ = """() => {
  const s = window.crossing, run = s.data[s.scene], m = run.moments[Math.floor(s.t)];
  const ghosts = [...document.querySelectorAll('#street g[opacity]')].filter((g) => Number(g.getAttribute('opacity')) > 0 && g.querySelector('circle + circle')).length;
  return { scene: s.scene, t: s.t, playing: s.playing, seen: m.seen, accel: m.accel, hit: Boolean(m.hit),
    caption: document.getElementById('caption').textContent, kmh: document.getElementById('kmh').textContent,
    mapNote: document.getElementById('map-note').textContent, state: document.getElementById('state').textContent,
    chips: [...document.querySelectorAll('#chips span')].map((c) => [c.textContent, c.className]),
    streetHit: document.getElementById('street-box').classList.contains('hit'), ghosts };
}"""


def at(page, scene: str, t: float) -> dict:
    page.evaluate(f"async () => {{ await window.crossing.choose('{scene}'); window.crossing.playing = false; window.crossing.t = {t}; }}")
    page.wait_for_timeout(250)
    return page.evaluate(READ)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--shots", type=Path)
    args = ap.parse_args()
    record = json.loads((HERE / "evidence" / "record.json").read_text())
    checks: dict = {"1 numbers": numbers(record), "2 data": hashes(record)}
    problems: list[str] = []
    server, port = serve()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(viewport={"width": 1512, "height": 860})
            page.on("console", lambda m: problems.append(f"console {m.type}: {m.text}") if m.type == "error" else None)
            page.on("pageerror", lambda e: problems.append(f"page error: {e}"))
            page.on("requestfailed", lambda r: problems.append(f"failed request: {r.url}"))
            page.goto(f"http://127.0.0.1:{port}/index.html")
            page.wait_for_function("() => window.crossing && window.crossing.data.crosses && window.crossing.playing")
            before = page.evaluate("() => window.crossing.t")
            page.wait_for_timeout(1500)
            after = page.evaluate("() => window.crossing.t")
            checks["3 plays"] = {"moment before": round(before, 2), "after 1.5 s": round(after, 2),
                                 "pass": after - before > 5}

            moments = page.evaluate("() => window.crossing.data.crosses.moments.map((m) => [m.seen, m.accel, m.speed, Boolean(m.hit)])")
            first = next(i for i, m in enumerate(moments) if m[1] < 0)
            shown = at(page, "crosses", first)
            if args.shots:
                args.shots.mkdir(parents=True, exist_ok=True)
                page.screenshot(path=str(args.shots / "hidden-braking.png"))
            checks["4 hidden and braking"] = {
                "moment": first, "seconds": first / 10, "shown": shown,
                "pass": (not shown["seen"] and "hidden" in shown["caption"] and "brake" in shown["caption"]
                         and "hidden" in shown["mapNote"] and any(c[1] == "way" for c in shown["chips"])
                         and shown["ghosts"] > 0 and shown["state"].startswith("brakes"))}

            stop = next(i for i, m in enumerate(moments) if i and m[2] < 0.05)
            shown = at(page, "crosses", stop)
            checks["5 stops in time"] = {
                "moment": stop, "shown": shown, "contact in the recording": any(m[3] for m in moments),
                "pass": shown["kmh"] == "0" and not any(m[3] for m in moments) and not shown["streetHit"]}

            last = page.evaluate("async () => { const r = await (await fetch('data/without-prediction.json')).json(); return r.moments.length - 1; }")
            shown = at(page, "without-prediction", last)
            if args.shots:
                page.screenshot(path=str(args.shots / "prediction-off.png"))
            speed = round(record["scenes"]["without prediction"]["contact"]["speed_kmh"])
            checks["6 prediction off"] = {
                "moment": last, "shown": shown,
                "pass": shown["hit"] and shown["streetHit"] and f"{speed} km/h" in shown["caption"] and shown["ghosts"] == 0}

            at(page, "crosses", 0)
            box = page.locator("#timeline").bounding_box()
            page.mouse.click(box["x"] + box["width"] * 0.5, box["y"] + box["height"] / 2)
            page.wait_for_timeout(150)
            t = page.evaluate("() => window.crossing.t")
            checks["7 timeline"] = {"clicked at": "the middle", "moment": round(t, 2), "pass": abs(t - 44.5) < 1.5}
            browser.close()
    finally:
        server.shutdown()
    checks["8 clean"] = {"problems": problems, "pass": not problems}
    passed = all(c["pass"] for c in checks.values())
    out = {"page": "crossing", "when": datetime.now(timezone.utc).isoformat(timespec="seconds"),
           "browser": "Playwright Chromium (headless)", "checks": checks, "pass": passed}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(out, indent=1))
    for name, c in checks.items():
        print(("pass " if c["pass"] else "FAIL ") + name)
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
