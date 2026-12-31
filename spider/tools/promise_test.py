"""The claim of the learning physical spider's page, checked on the page itself in headless Chromium.

    .venv/bin/python tools/promise_test.py --out evidence/promise_test-<date>.json [--save saves/hunter-2026-12-21]

The claim (site.json): one Cadence brain learns in its own life, from outcomes alone, and the hunter
of 2026-12-21 is one such life: 3,661,907 moments, 8,146 meals, no gait given. The page is served
by the project's own server, started here on a free port with a runs folder of its own (no autosave),
and a scripted visitor checks:

  1. the numbers the claim quotes (site.json's tagline, help.html) are the ones in
     evidence/hunter-2026-12-21.json;
  2. with --save: the save's two files are the ones the evidence names (SHA-256), and the page,
     continuing a copy of that save, shows the life the evidence describes (its moment, its meals,
     the brain commanding) and goes on living it: its moments rise;
  3. a newborn: the page shows a brain born at moment 0 that lives (its moments rise), is aroused by
     its outcomes and learns from them (learning sweeps counted by the brain); Pause stops its
     moments and a second press resumes them;
  4. no console error, page error or failed request.
The save named by --save is read and never written: the server continues a copy. Writes one JSON
record to --out.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parents[1]
EVIDENCE = HERE / "evidence" / "hunter-2026-12-21.json"


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Server:
    """The project's server on a free port, with a runs folder of its own and no autosave."""

    def __init__(self, runs: Path, log: Path):
        self.port = free_port()
        self.url = f"http://127.0.0.1:{self.port}/"
        self.log = log.open("w")
        self.process = subprocess.Popen(
            [sys.executable, str(HERE / "server.py"), "--port", str(self.port), "--runs", str(runs), "--autosave-minutes", "0"],
            cwd=HERE, stdout=self.log, stderr=subprocess.STDOUT)
        deadline = time.monotonic() + 180
        while time.monotonic() < deadline:
            if self.process.poll() is not None:
                raise RuntimeError(f"the server stopped with {self.process.returncode}; see {log}")
            try:
                urllib.request.urlopen(self.url + "api/state", timeout=2).read()
                return
            except OSError:
                time.sleep(0.5)
        raise RuntimeError(f"the server did not answer within 180 s; see {log}")

    def state(self) -> dict:
        return json.loads(urllib.request.urlopen(self.url + "api/state", timeout=10).read())

    def stop(self) -> None:
        self.process.terminate()
        try:
            self.process.wait(timeout=30)
        except subprocess.TimeoutExpired:
            self.process.kill()
        self.log.close()


def number(page, selector: str) -> int:
    text = page.text_content(selector).split("·")[0].replace(",", "").strip()
    return int(text) if text.isdigit() else -1


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--save", type=Path, help="the folder of the hunter's save (spider.json, spider.npz); read only")
    ap.add_argument("--seconds", type=float, default=20.0, help="how long the newborn lives under watch")
    args = ap.parse_args()
    meta = json.loads((HERE / "site.json").read_text())
    evidence = json.loads(EVIDENCE.read_text())
    record: dict = {"schema": "physical-spider-promise/1", "checked_utc": datetime.now(timezone.utc).isoformat(),
                    "claim": {"kicker": meta["kicker"], "tagline": meta["tagline"]}, "evidence": str(EVIDENCE.relative_to(HERE)),
                    "checks": [], "errors": [], "load_average": list(os.getloadavg())}

    def check(name: str, ok: bool, detail=None) -> None:
        record["checks"].append({"name": name, "passed": bool(ok), "detail": detail})
        print(("ok   " if ok else "FAIL ") + name, "" if ok else json.dumps(detail, default=str)[:300], flush=True)

    # 1. the numbers
    moments, meals = evidence["moments"], evidence["meals"]
    help_html = (HERE / meta["page_dir"] / meta["help"]).read_text()
    quoted = {"tagline": meta["tagline"], "moments": f"{moments:,}", "meals": f"{meals:,}"}
    check("claim_numbers_are_the_evidence",
          quoted["moments"] in meta["tagline"] and quoted["meals"] in meta["tagline"]
          and quoted["moments"] in help_html and quoted["meals"] in help_html
          and any(e.endswith("evidence/" + EVIDENCE.name) for e in meta["evidence"]),
          quoted)

    began = time.monotonic()
    work = Path(tempfile.mkdtemp(prefix="spider-promise-"))
    try:
        with sync_playwright() as pw:
            # the shared gate's flags (tools/check_explain.py): without a GPU a Mac draws this page about twice a second
            browser = pw.chromium.launch(args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])

            def visit(url: str):
                page = browser.new_page(viewport={"width": 1512, "height": 860})
                page.on("console", lambda m: record["errors"].append(m.text) if m.type == "error" else None)
                page.on("pageerror", lambda e: record["errors"].append(str(e)))
                page.on("requestfailed", lambda r: record["errors"].append("failed " + r.url))
                page.goto(url)
                page.wait_for_function("/^\\d+$/.test(document.getElementById('moments').textContent)", timeout=120000)
                return page

            # 2. the hunter's save, continued from a copy
            if args.save:
                source = evidence["source"]
                files = {name: args.save / name for name in (source["sidecar"], source["brain"])}
                digests = {name: sha256(path) if path.exists() else None for name, path in files.items()}
                check("the_save_is_the_one_the_evidence_names",
                      digests == {source["sidecar"]: source["sidecar_sha256"], source["brain"]: source["brain_sha256"]}, digests)
                runs = work / "hunter"
                runs.mkdir()
                for name, path in files.items():
                    shutil.copy2(path, runs / name)
                server = Server(runs, work / "hunter.log")
                try:
                    page = visit(server.url)
                    first = {"moment": number(page, "#moments"), "eaten": number(page, "#eaten"), "policy": page.text_content("#policy")}
                    page.wait_for_timeout(5000)
                    later = {"moment": number(page, "#moments"), "eaten": number(page, "#eaten")}
                    record["hunter"] = {"first": first, "later": later}
                    check("the_page_continues_the_life_the_evidence_describes",
                          first["moment"] >= moments and first["eaten"] >= meals and first["policy"] == "brain", record["hunter"])
                    check("the_continued_life_goes_on", later["moment"] > first["moment"], record["hunter"])
                    page.close()
                finally:
                    server.stop()
                check("the_save_is_left_unchanged",
                      {name: sha256(path) for name, path in files.items()} == digests, str(args.save))

            # 3. a newborn
            runs = work / "newborn"
            runs.mkdir()
            server = Server(runs, work / "newborn.log")
            try:
                page = visit(server.url)
                born = server.state()
                start = {"moment": number(page, "#moments"), "policy": page.text_content("#policy")}
                modes = set()
                deadline = time.monotonic() + args.seconds
                while time.monotonic() < deadline:
                    modes.add(page.text_content("#mode"))
                    page.wait_for_timeout(250)
                lived = server.state()
                record["newborn"] = {"start": start, "moments": lived["moments"], "modes_seen": sorted(modes),
                                     "learning_sweeps": lived.get("learning_sweeps"), "sweeps": lived.get("sweeps")}
                check("a_newborn_brain_lives_on_the_page",
                      start["policy"] == "brain" and born["moments"] < 1000 and lived["moments"] > born["moments"], record["newborn"])
                check("its_outcomes_arouse_it_and_it_learns",
                      "aroused" in modes and (lived.get("learning_sweeps") or 0) > 0, record["newborn"])
                page.click("#pause")
                page.wait_for_function("document.getElementById('pause').textContent.trim() !== 'Pause'", timeout=10000)
                page.wait_for_timeout(1000)
                held = server.state()["moments"]
                page.wait_for_timeout(2000)
                still_held = server.state()["moments"]
                page.click("#pause")
                page.wait_for_timeout(2000)
                resumed = server.state()["moments"]
                record["pause"] = {"held": held, "two_seconds_later": still_held, "after_resume": resumed}
                check("pause_stops_the_moments_and_resume_continues_them",
                      still_held == held and resumed > still_held, record["pause"])
                page.close()
            finally:
                server.stop()
            browser.close()
    except Exception as error:  # noqa: BLE001 - the record names it
        check("runner_completed", False, f"{type(error).__name__}: {error}")
    finally:
        shutil.rmtree(work, ignore_errors=True)
    check("no_console_error_page_error_or_failed_request", not record["errors"], record["errors"][:5])
    record["seconds"] = round(time.monotonic() - began, 1)
    record["passed"] = all(c["passed"] for c in record["checks"])
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(record, indent=1, default=str) + "\n")
    print("PASS" if record["passed"] else "FAIL", f"{sum(c['passed'] for c in record['checks'])} of {len(record['checks'])}", "->", args.out)
    return 0 if record["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
