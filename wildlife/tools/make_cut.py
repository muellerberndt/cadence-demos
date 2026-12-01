"""A replay: a cut of a world, played in the page like a video (minimal.js: Watch a replay).

    python tools/make_cut.py --from FILE.wild --minutes 8 --slug word-spread --title "..." --blurb "..."
    python tools/make_cut.py --preset feast_fear --seed 3 --minutes 10 --slug raids --title ... --blurb ...
    python tools/make_cut.py --clip runs/batch/B/JOB --at 5400 --minutes 8 --slug ... --title ... --blurb ...

Worlds are deterministic, so a cut is made, never recorded: the world goes on from a saved world (a
gallery find, any checkpoint) or a scenario's new world for ``--minutes`` world minutes at full
speed, on the Rust engine, writing its frames (``wild.evolve --frames``; ``--frames 1`` for a long
time-lapse, a frame a world second). Then a headless page plays the cut through at speed and reads
its Story (the sentences the page writes from the world's events) for the chapters, and takes the
poster (the 3D view at the chapter the cut is about). It writes ``<out>/<slug>/``:

* ``frames/``: the frame log (``index.json``, ``opening.json``, ``cNNNNNN.z``);
* ``manifest.json``: title, blurb, scenario, length, chapters (world second and sentence), the speed
  the page starts it at and whether it slows to 1x at each chapter (``--ramp``);
* ``poster.jpg``;

and adds it to ``<out>/catalogue.json``. Replays stay out of git (``web/replays/``); see the
demo's DEPLOY.md for hosting.

With ``--clip RUN --at S`` the cut is a window of a run already recorded with its frames
(``wild.evolve --frames``, a batch's run copied from S3 with its ``frames/``): the chunks from world
second ``S`` on for ``--minutes``, as they were written, with the run's opening; nothing is
simulated again. One process at a time, BLAS and the like held to one thread.
"""
from __future__ import annotations

import argparse
import functools
import hashlib
import http.server
import io
import json
import os
import re
import shutil
import socketserver
import subprocess
import sys
import threading
import time
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
QUIET_BLAS = {k: "1" for k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "VECLIB_MAXIMUM_THREADS",
                                "NUMEXPR_NUM_THREADS", "NUMBA_NUM_THREADS")}


def simulate(a: argparse.Namespace, run: Path) -> dict:
    args = [a.python, "-m", "wild.evolve", "--engine", "rust", "--workers", str(a.threads),
            "--frames", str(a.frames), "--chunk", str(a.chunk), "--every", str(a.brain_reads or 10), "--checkpoint", "1e9",
            "--brain-reads", str(a.brain_reads),
            "--out", str(run), "--quiet"]
    if a.source:
        args += ["--resume", a.source]
    else:
        args += ["--config", f"configs/{a.preset}.json", "--seed", str(a.seed)]
    # the length: from wherever the world is, --minutes world minutes on (its frames say where it began)
    env = {**os.environ, **QUIET_BLAS, "RAYON_NUM_THREADS": str(a.threads)}
    probe = subprocess.run([a.python, "-c", (
        "import sys, json\n"
        "from wild.rust_engine import load_rust\n"
        "s = load_rust(sys.argv[1], threads=1); print(json.dumps({'tick': int(s.world.tick), 'dt': s.world.rules.dt})); s.close()")
        , a.source], capture_output=True, text=True, cwd=ROOT, env=env) if a.source else None
    began = json.loads(probe.stdout.strip().splitlines()[-1]) if probe else {"tick": 0, "dt": 0.2}
    until = began["tick"] * began["dt"] + a.minutes * 60.0
    args += ["--world-seconds", f"{until:.1f}"]
    t0 = time.time()
    out = subprocess.run(args, cwd=ROOT, env=env, capture_output=True, text=True)
    if out.returncode:
        raise SystemExit(f"the run failed: {out.stdout[-800:]} {out.stderr[-800:]}")
    print(f"simulated {a.minutes} world minutes in {time.time() - t0:.0f} s", flush=True)
    return {"from_tick": began["tick"], "until": until}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args) -> None:
        pass


def read_story(a: argparse.Namespace, base: str, slug: str, rel: str) -> tuple[list[dict], bytes]:
    """The cut played through headless at speed: its Story's lines (the chapters) and the poster."""
    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        b = pw.chromium.launch(headless=True, args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
        page = b.new_page(viewport={"width": 1280, "height": 720})
        page.add_init_script("try { localStorage.setItem('wild.story', 'false'); localStorage.setItem('wild.captions', 'false'); localStorage.setItem('wild.toured', '1'); } catch (e) {}")
        page.goto(f"{base}?replay={slug}&replays={rel}/")
        page.wait_for_function("window.wildPlayer && window.wildPlayer.applied >= 0", timeout=300_000)
        page.evaluate("window.wildMinimal.setSpeed(20, true)")
        # the Story keeps its newest lines only: they are gathered as it goes
        got: dict[tuple, dict] = {}
        began = time.time()
        while time.time() - began < 1800:
            for line in page.evaluate("(window.wildStory || []).map((l) => ({t: l.seconds, title: l.text, uid: l.uid ?? null, x: l.x ?? null, y: l.y ?? null}))"):
                got[(round(line["t"], 1), line["title"])] = line
            if page.evaluate("window.wildPlayer.head >= window.wildPlayer.end() - 0.01"):
                break
            page.wait_for_timeout(1000)
        lines = sorted(got.values(), key=lambda l: l["t"])
        chapters = choose(lines, a.chapters, a.poster_word, midway=bool(a.source or a.clip))
        # the poster: the chapter the cut is about (a word in its title), else the middle one; the
        # Director frames it
        key = [l for l in lines if a.poster_word and a.poster_word.lower() in l["title"].lower()]
        mid = [l for l in lines if any(c["title"] == l["title"] for c in chapters)]
        line = (key or mid[len(mid) // 2: len(mid) // 2 + 1] or [None])[0]
        at = line["t"] if line else page.evaluate("(window.wildPlayer.first() + window.wildPlayer.end()) / 2")
        page.evaluate("window.wildMinimal.setSpeed(1, true)")
        page.evaluate(f"window.wildPlayer.seek({max(0.0, at - 1)})")
        page.wait_for_timeout(1500)
        if line and line.get("x") is not None:  # the camera goes there, as a click on the Story's line does
            page.evaluate(f"window.wildJump({json.dumps({'x': line['x'], 'y': line['y'], 'uid': line['uid'], 'text': line['title'], 'seconds': line['t']})})")
        page.wait_for_timeout(5000)
        from PIL import Image

        png = page.screenshot(clip={"x": 0, "y": 41, "width": 1280, "height": 630})
        img = Image.open(io.BytesIO(png)).convert("RGB").resize((960, 472))
        jpg = io.BytesIO()
        img.save(jpg, "JPEG", quality=80, optimize=True)
        b.close()
    return chapters, jpg.getvalue()


FIRSTS = ("for the first time", "The first ")


def choose(lines: list[dict], most: int, word: str = "", midway: bool = False) -> list[dict]:
    """The Story's lines as chapters: one a 20 world seconds at most, the same sentence once, at most
    ``most`` of them spread over the cut; a line with ``word`` (what the cut is about) always kept. A
    cut that begins midway through a world's life leaves out the Story's "first" lines (the Story
    counts from the cut's start; the world had its firsts before)."""
    if midway:
        lines = [l for l in lines if not any(f in l["title"] for f in FIRSTS)]
    key = [l for l in lines if word and word.lower() in l["title"].lower()]
    out: list[dict] = []
    seen: set[str] = set()
    for line in lines:
        keep = line in key
        if line["title"] in seen or (not keep and out and line["t"] - out[-1]["t"] < 20):
            continue
        seen.add(line["title"])
        out.append({"t": round(float(line["t"]), 1), "title": line["title"], "key": keep})
    if len(out) > most:
        keys = [c for c in out if c["key"]][:most]
        rest = [c for c in out if not c["key"]]
        step = len(rest) / max(1, most - len(keys))
        out = sorted(keys + [rest[int(i * step)] for i in range(most - len(keys))], key=lambda c: c["t"])
    return [{"t": c["t"], "title": c["title"]} for c in out]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--from", dest="source", help="a saved world (.wild) to go on from")
    src.add_argument("--preset", help="a scenario's new world (configs/<preset>.json)")
    src.add_argument("--clip", type=Path, help="a run recorded with its frames: a window of it (--at)")
    ap.add_argument("--at", type=float, default=0.0, help="--clip: the world second the cut begins")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--minutes", type=float, default=8.0, help="world minutes of the cut")
    ap.add_argument("--slug", required=True)
    ap.add_argument("--title", required=True)
    ap.add_argument("--blurb", required=True, help="one line: what to watch for")
    ap.add_argument("--scenario", default="", help="the scenario's name on the card")
    ap.add_argument("--frames", type=float, default=2.0, help="frames a world second (1: a time-lapse)")
    ap.add_argument("--chunk", type=float, default=20.0, help="world seconds a chunk")
    ap.add_argument("--speed", type=float, default=1.0, help="the speed the page starts it at")
    ap.add_argument("--ramp", action="store_true", help="slow to 1x at each chapter")
    ap.add_argument("--chapters", type=int, default=10)
    ap.add_argument("--poster-word", default="", help="the poster at the first chapter with this word")
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--python", default=sys.executable,
                    help="the Python that runs the world (with the Cadence lane); this one needs playwright and Pillow")
    ap.add_argument("--out", type=Path, default=ROOT / "web" / "replays")
    ap.add_argument("--port", type=int, default=8862, help="a dev port the page is served on while the cut is read")
    ap.add_argument("--reread", action="store_true", help="the cut made: read its chapters and poster again")
    ap.add_argument("--brain-reads", type=float, default=0.0,
                    help="world seconds between readings of every animal's brain (the animal panel in the replay); 0: none")
    a = ap.parse_args()
    if a.port in (8850, 8851):
        raise SystemExit("never the owner's ports")
    dest = a.out / a.slug
    run = a.out / f".{a.slug}-run"
    if a.reread:  # the cut made: its chapters and poster read again
        return reread(a, dest)
    shutil.rmtree(run, ignore_errors=True)
    shutil.rmtree(dest, ignore_errors=True)
    if a.clip:
        index = clipped(a, dest)
    else:
        simulate(a, run)
        (dest / "frames").mkdir(parents=True)
        for f in (run / "frames").iterdir():  # chunks with plain band names (renamed), the rest as written
            (renamed if f.suffix == ".z" else shutil.copyfile)(f, dest / "frames" / f.name)
        index = json.loads((dest / "frames" / "index.json").read_text())
        index["chunks"] = sized(index["chunks"], dest / "frames")
    index["checkpoints"] = []  # a replay has none (its run's are not kept)
    (dest / "frames" / "index.json").write_text(json.dumps(index))
    shutil.rmtree(run, ignore_errors=True)
    first, last = index["chunks"][0]["first"] * index["dt"], index["chunks"][-1]["last"] * index["dt"]
    manifest = {"slug": a.slug, "title": a.title, "blurb": a.blurb,
                "scenario": a.scenario or a.preset or (a.clip.name if a.clip else Path(a.source).stem),
                "seconds": round(last - first, 1), "start": round(first, 1), "speed": a.speed, "ramp": bool(a.ramp),
                "frames_a_second": round(1.0 / (index["every"] * index["dt"]), 2) if a.clip else a.frames, "chapters": [], "poster": "poster.jpg",
                "source": (f"{a.clip.name}, from world second {a.at:.0f}" if a.clip else
                           Path(a.source).name if a.source else f"{a.preset}, seed {a.seed}"),
                "made": time.strftime("%Y-%m-%d")}
    (dest / "manifest.json").write_text(json.dumps(manifest, indent=1))
    catalogue_path = a.out / "catalogue.json"
    catalogue = json.loads(catalogue_path.read_text()) if catalogue_path.exists() else {"replays": []}
    entry = {k: manifest[k] for k in ("slug", "title", "blurb", "scenario", "seconds", "speed", "poster")}
    catalogue["replays"] = [c for c in catalogue["replays"] if c["slug"] != a.slug] + [entry]
    catalogue_path.write_text(json.dumps(catalogue, indent=1))
    return finish(a, dest, manifest, index)


BANDS = ("Amber", "Slate", "Moss", "Rust", "Ash", "Fern", "Dusk", "Flint", "Reed", "Clay", "Frost", "Thorn",
         "Ember", "Sedge", "Birch", "Stone")
TOURNEY_NAME = re.compile(r"^(r?\d+-)?\w+-(on|fork|moved|arena)-\w+$|^r\d{3}-\w+$")


def band_names(lineages: list[dict]) -> dict[str, str]:
    """Plain names for a tournament's lineages (its world ids, ``r011-1c-moved-chatter``), the same
    lineage the same name in every cut: ``Moss band``."""
    out, used = {}, set()
    for l in lineages:
        name = l.get("name") or ""
        if not TOURNEY_NAME.match(name):
            continue
        i = int(hashlib.sha256((l.get("id") or name).encode()).hexdigest(), 16) % len(BANDS)
        while BANDS[i] in used:
            i = (i + 1) % len(BANDS)
        used.add(BANDS[i])
        out[name] = f"{BANDS[i]} band"
    return out


def renamed(source: Path, dest: Path) -> None:
    """A chunk copied with its lineages' tournament ids put as plain names (``band_names``); a
    chunk without lineages, as written."""
    lines = zlib.decompress(source.read_bytes()).decode().splitlines()
    out, names = [], None
    for line in lines:
        rec = json.loads(line)
        s = rec["s"]
        body = s.get("w") if "w" in s else s.get("d")
        if body and body.get("lineages"):
            names = names or band_names(body["lineages"])
            for l in body["lineages"]:
                l["name"] = names.get(l.get("name"), l.get("name"))
            line = json.dumps(rec, separators=(",", ":"))
        out.append(line)
    if names:
        dest.write_bytes(zlib.compress(("\n".join(out) + "\n").encode(), 6))
    else:
        shutil.copyfile(source, dest)


def sized(chunks: list[dict], folder: Path) -> list[dict]:
    """The chunks' entries with the sizes of their files as written here: a player drops and
    fetches again a chunk whose bytes differ from its entry's (a run that wrote it again), so a
    chunk renamed (``renamed``) must carry its new size."""
    return [{**c, "bytes": (folder / c["file"]).stat().st_size} for c in chunks]


def clipped(a: argparse.Namespace, dest: Path) -> dict:
    """The chunks of a recorded run from world second ``--at`` on for ``--minutes``, with its
    opening, copied as written (each chunk begins with a whole frame)."""
    source = a.clip / "frames"
    index = json.loads((source / "index.json").read_text())
    dt = float(index["dt"])
    first, last = a.at / dt, (a.at + a.minutes * 60.0) / dt
    chunks = [c for c in index["chunks"] if c["first"] >= first and c["last"] <= last]
    if not chunks:
        raise SystemExit(f"no chunks of {source} between world seconds {a.at} and {a.at + a.minutes * 60}")
    (dest / "frames").mkdir(parents=True)
    shutil.copyfile(source / "opening.json", dest / "frames" / "opening.json")
    for c in chunks:
        renamed(source / c["file"], dest / "frames" / c["file"])
    out = {k: v for k, v in index.items() if k not in ("chunks", "checkpoints", "resumed")}
    out.update(chunks=sized(chunks, dest / "frames"), checkpoints=[], done=True, tick=chunks[-1]["last"])
    (dest / "frames" / "index.json").write_text(json.dumps(out))
    print(f"clipped {len(chunks)} chunks of {a.clip.name}", flush=True)
    return out


def reread(a: argparse.Namespace, dest: Path) -> int:
    manifest = json.loads((dest / "manifest.json").read_text())
    index = json.loads((dest / "frames" / "index.json").read_text())
    return finish(a, dest, manifest, index)


def finish(a: argparse.Namespace, dest: Path, manifest: dict, index: dict) -> int:
    # the page reads the cut: chapters from its Story, the poster from the 3D view
    socketserver.ThreadingTCPServer.allow_reuse_address = True  # one cut after another on the same port
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", a.port), functools.partial(Quiet, directory=str(ROOT / "web")))
    httpd.daemon_threads = True
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    web = (ROOT / "web").resolve()
    if not a.out.resolve().is_relative_to(web):
        raise SystemExit("--out must lie under web/ (the page reads the cut from there while making it)")
    rel = a.out.resolve().relative_to(web).as_posix()
    base = f"http://127.0.0.1:{a.port}/"
    try:
        chapters, poster = read_story(a, base, a.slug, rel)
    finally:
        httpd.shutdown()
        httpd.server_close()
    manifest["chapters"] = chapters
    (dest / "manifest.json").write_text(json.dumps(manifest, indent=1))
    (dest / "poster.jpg").write_bytes(poster)
    size = sum(f.stat().st_size for f in dest.rglob("*") if f.is_file())
    print(f"{a.slug}: {manifest['seconds'] / 60:.1f} world min, {len(index['chunks'])} chunks, {len(chapters)} chapters, "
          f"{size / 1e6:.1f} MB", flush=True)
    for c in chapters:
        print(f"  {c['t']:8.1f}  {c['title']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
