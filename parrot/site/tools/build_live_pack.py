"""Build the live parrot's brain pack (site/pack-v1/): the page's hearing layer and the live host
(``parrotbrain.live.page``, from ``parrot/live/parrotlive``), the brain the school bootstrapped, the
starting sounds and the recorded calls, and a Cadence wheel; each with its SHA-256, which the page's
worker checks before it runs anything.

    python tools/build_live_pack.py --run RUN_DIR --wheel WHEEL --cadence TEXT --wheel-source TEXT
    python tools/build_live_pack.py --symbols --wheel WHEEL --cadence TEXT --wheel-source TEXT

RUN_DIR is a bootstrap's output folder (``python -m parrotlive.bootstrap --out RUN_DIR``): its
``parrot.cadence.npz`` (the brain) and ``parrot.json`` (the founder's seed, genome, voice and readings).
``--symbols`` packs the parrot on records of bound moments (``parrotbrain.live.symbols``): a brain
composed for each visit, with no brain file and no words. ``--kernel`` adds the release's
``cadence_kernel.wasm`` (the compiled kernels of ``cadence.fused`` for Pyodide, ``cadence._wasm``): the
page's worker then settles the brain in WebAssembly, in half the time, to the same bits.

    python tools/build_live_pack.py --symbols --wheel WHEEL --kernel cadence_kernel.wasm --cadence TEXT --wheel-source TEXT

``--school DIR`` packs a pre-schooled parrot in place of the newborn: the host's ``save_school`` output (``school.npz``,
the brain; ``school.pkl.gz``, what the host learned with its hearing layer), ``school.json`` (the words it was taught and
its habit) and ``CREDITS.json`` (each recording the school heard: its word, speaker, licence and source), which the page
shows. The host loads it for every visit (config ``school``).
"""
from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import shutil
from pathlib import Path

SITE = Path(__file__).resolve().parents[1]
LIVE = SITE.parent / "live" / "parrotlive"
PACK = SITE / "pack-v1"
PYODIDE = "314.0.7"
HEARING = ("__init__.py", "host.py", "sounds.py")  # the page's hearing layer, as the shipped pack carries it
LIVE_MODULES = ("anatomy.py", "binding.py", "page.py", "school.py", "senses.py", "symbols.py", "world.py")


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--run")
    ap.add_argument("--symbols", action="store_true", help="the parrot on records of bound moments: no brain file")
    ap.add_argument("--seed", type=int, default=7, help="with --symbols: the founder composed for each visit")
    ap.add_argument("--wheel", required=True)
    ap.add_argument("--cadence", required=True)
    ap.add_argument("--wheel-source", required=True)
    ap.add_argument("--kernel", help="the same release's cadence_kernel.wasm (its SHA256SUMS checked by hand)")
    ap.add_argument("--out", default="pack-v1", help="the pack's folder in the site (pack-<name>; the page opens another with ?pack=)")
    ap.add_argument("--school", help="with --symbols: a saved school (school.npz, school.pkl.gz, school.json, CREDITS.json)")
    args = ap.parse_args()
    if not args.symbols and not args.run:
        ap.error("--run or --symbols")
    run = Path(args.run) if args.run else None
    global PACK
    PACK = SITE / args.out
    if PACK.exists():
        shutil.rmtree(PACK)
    pkg = PACK / "py" / "parrotbrain"
    (pkg / "live").mkdir(parents=True)
    for name in HEARING:
        shutil.copy2(SITE / "pack" / "py" / "parrotbrain" / name, pkg / name)
    (pkg / "live" / "__init__.py").write_text('"""The live parrot: the deep brain the school bootstrapped, on the page\'s clock."""\n')
    for name in LIVE_MODULES:
        shutil.copy2(LIVE / name, pkg / "live" / name)
    shutil.copy2(SITE / "voice" / "words.json", PACK / "words.json")
    shutil.copy2(SITE / "pack" / "calls.json", PACK / "calls.json")
    (PACK / "live").mkdir()
    school = Path(args.school) if args.school else None
    schooled = ("school.npz", "school.pkl.gz", "school.json", "CREDITS.json")
    if school is not None and (school / "turns.npz").exists():  # (its turn-taking brain: when to speak, learned from pistachios)
        schooled += ("turns.npz",)
    if school is not None:
        for name in schooled:
            shutil.copy2(school / name, PACK / "live" / name)
    if run is not None:
        shutil.copy2(run / "parrot.cadence.npz", PACK / "live" / "parrot.cadence.npz")
        shutil.copy2(run / "parrot.json", PACK / "live" / "parrot.json")
    wheel = Path(args.wheel)
    shutil.copy2(wheel, PACK / wheel.name)
    kernel = Path(args.kernel) if args.kernel else None
    if kernel is not None:
        shutil.copy2(kernel, PACK / "cadence_kernel.wasm")
    sources = sorted(str(p.relative_to(pkg)) for p in pkg.rglob("*.py"))
    spec = json.loads((run / "parrot.json").read_text()) if run is not None else {"seed": args.seed}
    manifest = {
        "schema": "cadence-parrot-pack/1",
        "packed": datetime.date.today().isoformat(),
        "pyodide": PYODIDE,
        "packages": ["numpy"],
        "package": "parrotbrain",
        "brain": ("live: a pre-schooled parrot on records of bound moments keyed on its learned code (parrot/live/parrotlive/symbols.py, "
                  "save_school), loaded for each visit, behind the page's hearing layer" if run is None and school is not None
                  else "live: a brain with no words on records of bound moments keyed on its learned code, composed for each visit (parrot/live/parrotlive/symbols.py), behind the page's hearing layer"
                  if run is None else "live: the deep brain the live school bootstrapped (parrot/live/parrotlive), behind the page's hearing layer"),
        "sources": sources,
        "sources_sha256": {n: sha(pkg / n) for n in sources},
        "files": {n: sha(PACK / n) for n in ("words.json", "calls.json")},
        "config": ({"seed": args.seed, **({"school": True} if school is not None else {})}) if run is None else {},
        "hosts": {"live": "parrotbrain.live.symbols" if run is None else "parrotbrain.live.page"},
        "host_files": {"live": ({f"live/{n}": sha(PACK / "live" / n) for n in schooled} if school is not None else {}) if run is None
                       else {n: sha(PACK / n) for n in ("live/parrot.cadence.npz", "live/parrot.json")}},
        "wheel": wheel.name, "wheel_sha256": sha(PACK / wheel.name), "cadence": args.cadence, "wheel_source": args.wheel_source,
        "founder": {"seed": spec.get("seed"), "blocks": (spec.get("readings") or {}).get("blocks")},
    }
    if school is not None:
        manifest["school"] = json.loads((school / "school.json").read_text())
    if kernel is not None:
        manifest["kernel"] = {"cadence_kernel.wasm": sha(PACK / "cadence_kernel.wasm")}
    (PACK / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
    brain = PACK / "live" / "parrot.cadence.npz"
    print(f"{PACK.name}: {len(sources)} sources, wheel {wheel.name}, {'kernel, ' if kernel else ''}" + (f"brain {brain.stat().st_size / 1e6:.1f} MB" if brain.exists() else
          f"the school of {args.school}, loaded for each visit" if args.school else "a brain composed for each visit"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
