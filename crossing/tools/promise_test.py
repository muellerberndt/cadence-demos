"""The claim of the Behind the Van page, run on the page itself in headless Chromium.

    python crossing/tools/promise_test.py --out crossing/evidence/promise_test-<date>.json [--shots DIR]

The claim (site.json): a car's Cadence brain, running in the visitor's browser, keeps a child
hidden behind a van on its map, imagines it stepping out and stops in time; with prediction off
the car reaches the child. The page is served with the demo's folder (web/ as the site serves it,
data/ beside it for the comparison) and a scripted visitor checks:

  1. the numbers site.json and help.html quote are the ones in evidence/record.json, and every
     file of the page's brain pack is the one its manifest names (SHA-256), the map the one the
     recorder wrote;
  2. the brain loads in the browser (cadence-net in Pyodide, with its compiled kernel) and the
     crossing starts to play by itself;
  3. every drive the brain makes in the browser is the recorded one, moment by moment and field
     by field (data/<scene>.json, written by tools/record.py natively);
  4. in the browser's crossing the car brakes while the child is hidden, stops short of it with no
     contact, and the page says so at that moment; with prediction off it reaches the child at the
     recorded speed;
  5. the brain's time a moment in the browser, the median of each drive (reported);
  6. no console error, page error or failed request.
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
import statistics
import threading
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parents[1]
WEB = HERE / "web"
SCENES = ("crosses", "stops at the kerb", "walks along", "without prediction")


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args) -> None:
        pass


def serve() -> tuple[socketserver.TCPServer, int]:
    handler = functools.partial(Quiet, directory=str(HERE))
    server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, server.server_address[1]


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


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
    return {"quoted": quoted, "found": found, "pass": all(found.values())}


def pack(record: dict) -> dict:
    """Every file of the brain pack against its manifest; the map against the recorder's."""
    manifest = json.loads((WEB / "pack" / "manifest.json").read_text())
    files = {manifest["wheel"]: manifest["wheel_sha256"], manifest["kernel"]: manifest["kernel_sha256"],
             manifest["map"]["file"]: manifest["map"]["sha256"],
             **{f"py/{n}": s for n, s in manifest["sources"].items()}}
    ok = {name: sha(WEB / "pack" / name) == want for name, want in files.items()}
    sources = {n: sha(HERE / "tools" / n) == s for n, s in manifest["sources"].items()}
    recorded = record["data"]["street-map.npz"] == manifest["map"]["sha256"]
    return {"files match the manifest": ok, "sources are the recorder's": sources,
            "map is the recorder's": recorded, "cadence": manifest["cadence"],
            "pass": all(ok.values()) and all(sources.values()) and recorded and manifest["cadence"] == record["cadence"]}


def readings(moments: list[dict], contact: dict | None) -> dict:
    hz = 10
    brakes = next((m for m in moments if m["accel"] < 0), None)
    stop = next((m for m in moments[1:] if m["speed"] < 0.05), None)
    return {"moments": len(moments),
            "car begins to brake, s": brakes["t"] / hz if brakes else None,
            "child hidden as it brakes": (not brakes["seen"]) if brakes else None,
            "car stops at, m": round(stop["front"], 2) if stop else None,
            "lowest speed, km/h": round(min(m["speed"] for m in moments) * 3.6, 1),
            "contact": contact}


SAY = """(t) => { const s = window.crossing; s.playing = false; s.t = t; }"""


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--shots", type=Path)
    ap.add_argument("--rate", type=float, default=50.0, help="moments a second the page plays at")
    args = ap.parse_args()
    record = json.loads((HERE / "evidence" / "record.json").read_text())
    checks: dict = {"1 numbers": numbers(record), "1 pack": pack(record)}
    server, port = serve()
    url = f"http://127.0.0.1:{port}/web/?rate={args.rate:g}"
    errors: list[str] = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
        page = browser.new_page(viewport={"width": 1512, "height": 860})
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("requestfailed", lambda r: errors.append("failed " + r.url))
        page.goto(url, wait_until="load")
        page.wait_for_function("() => window.crossing && (window.crossing.loaded || window.crossing.error)", timeout=180_000)
        info = page.evaluate("() => ({ loaded: window.crossing.loaded, error: window.crossing.error, startup_ms: window.crossing.startup_ms, compiled: window.crossing.compiled })")
        page.wait_for_function("() => window.crossing.moments.length > 3 && window.crossing.t > 1", timeout=60_000)
        checks["2 loads and plays"] = {**info, "pass": bool(info["loaded"] and info["compiled"])}
        drives, same, live = {}, {}, {}
        for scene in SCENES:
            page.click(f'[data-scene="{scene}"]')
            page.wait_for_function(f"() => window.crossing.drives[{json.dumps(scene)}]", timeout=300_000)
            got = page.evaluate(f"() => window.crossing.drives[{json.dumps(scene)}]")
            moments = [json.loads(m) for m in got["moments"]]
            data = json.loads((HERE / "data" / f"{scene.replace(' ', '-')}.json").read_text())
            first = next((k for k, (a, b) in enumerate(zip(moments, data["moments"])) if a != b), None)
            same[scene] = {"moments": len(moments), "recorded": len(data["moments"]),
                           "first moment that differs": first,
                           "contact as recorded": got["contact"] == data["contact"],
                           "pass": first is None and len(moments) == len(data["moments"]) and got["contact"] == data["contact"]}
            live[scene] = readings(moments, got["contact"])
            drives[scene] = {"ms a moment, median": round(statistics.median(got["ms"]), 1),
                             "ms a moment, 90 in 100 within": round(sorted(got["ms"])[int(0.9 * len(got["ms"]))], 1)}
        checks["3 the browser's drives are the recorded ones"] = {**same, "pass": all(v["pass"] for v in same.values())}
        # the crossing at its first braking moment, on the page
        page.click('[data-scene="crosses"]')
        page.wait_for_function("() => window.crossing.done", timeout=300_000)
        brake_t = int(live["crosses"]["car begins to brake, s"] * 10)
        page.evaluate(SAY, brake_t)
        page.wait_for_timeout(400)
        said = page.evaluate("() => document.getElementById('say').textContent")
        if args.shots:
            args.shots.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=str(args.shots / "hidden-braking.png"))
        c, off = live["crosses"], live["without prediction"]
        rec_off = record["scenes"]["without prediction"]["contact"]
        checks["4 brakes for the hidden child, stops; prediction off reaches it"] = {
            "crosses": c, "without prediction": off, "the page at the first braking moment": said,
            "pass": bool(c["child hidden as it brakes"] and c["contact"] is None and c["car stops at, m"] is not None
                         and "imagines" in said and "brakes" in said
                         and off["contact"] is not None and off["contact"]["speed_kmh"] == rec_off["speed_kmh"])}
        checks["5 the brain's time in the browser"] = {**drives, "pass": True}
        browser.close()
    server.shutdown()
    checks["6 no errors"] = {"errors": errors[:10], "pass": not errors}
    out = {"page": "crossing", "when": datetime.now(timezone.utc).isoformat(timespec="seconds"),
           "browser": "Playwright Chromium (headless)", "url": "/web/?rate=" + f"{args.rate:g}",
           "checks": checks, "pass": all(v["pass"] for v in checks.values())}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(out, indent=1))
    for name, value in checks.items():
        print(("ok   " if value["pass"] else "FAIL ") + name)
    print("PASS" if out["pass"] else "FAIL")
    return 0 if out["pass"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
