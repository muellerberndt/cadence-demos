"""Build the live parrot's brain pack (site/pack-live/): the page's hearing layer and the live host
(``parrotbrain.live.page``, from ``parrot/live/parrotlive``), the brain the school bootstrapped, the
starting sounds and the recorded calls, and a Cadence wheel; each with its SHA-256, which the page's
worker checks before it runs anything.

    python tools/build_live_pack.py --run RUN_DIR --wheel WHEEL --cadence TEXT --wheel-source TEXT

RUN_DIR is a bootstrap's output folder (``python -m parrotlive.bootstrap --out RUN_DIR``): its
``parrot.cadence.npz`` (the brain) and ``parrot.json`` (the founder's seed, genome, voice and readings).
"""
from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import shutil
import tempfile
from pathlib import Path

SITE = Path(__file__).resolve().parents[1]
LIVE = SITE.parent / "live" / "parrotlive"
PACK = SITE / "pack-live"
PYODIDE = "314.0.7"
HEARING = ("__init__.py", "host.py", "sounds.py")  # the page's hearing layer, as the shipped pack carries it
LIVE_MODULES = ("anatomy.py", "binding.py", "page.py", "school.py", "senses.py", "world.py")


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build_pack(pack: Path, run: Path, wheel: Path, cadence: str, wheel_source: str) -> None:
    pkg = pack / "py" / "parrotbrain"
    (pkg / "live").mkdir(parents=True)
    for name in HEARING:
        shutil.copy2(SITE / "pack" / "py" / "parrotbrain" / name, pkg / name)
    (pkg / "live" / "__init__.py").write_text('"""The live parrot: the deep brain the school bootstrapped, on the page\'s clock."""\n')
    for name in LIVE_MODULES:
        shutil.copy2(LIVE / name, pkg / "live" / name)
    shutil.copy2(SITE / "voice" / "words.json", pack / "words.json")
    shutil.copy2(SITE / "pack" / "calls.json", pack / "calls.json")
    (pack / "live").mkdir()
    shutil.copy2(run / "parrot.cadence.npz", pack / "live" / "parrot.cadence.npz")
    shutil.copy2(run / "parrot.json", pack / "live" / "parrot.json")
    shutil.copy2(wheel, pack / wheel.name)
    sources = sorted(str(p.relative_to(pkg)) for p in pkg.rglob("*.py"))
    spec = json.loads((run / "parrot.json").read_text())
    manifest = {
        "schema": "cadence-parrot-pack/1",
        "packed": datetime.date.today().isoformat(),
        "pyodide": PYODIDE,
        "packages": ["numpy"],
        "package": "parrotbrain",
        "brain": "live: the deep brain the live school bootstrapped (parrot/live/parrotlive), behind the page's hearing layer",
        "sources": sources,
        "sources_sha256": {n: sha(pkg / n) for n in sources},
        "files": {n: sha(pack / n) for n in ("words.json", "calls.json")},
        "config": {},
        "hosts": {"live": "parrotbrain.live.page"},
        "host_files": {"live": {n: sha(pack / n) for n in ("live/parrot.cadence.npz", "live/parrot.json")}},
        "wheel": wheel.name, "wheel_sha256": sha(pack / wheel.name), "cadence": cadence, "wheel_source": wheel_source,
        "founder": {"seed": spec.get("seed"), "blocks": (spec.get("readings") or {}).get("blocks")},
    }
    (pack / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
    print(f"{len(sources)} sources, wheel {wheel.name}, brain {(pack / 'live' / 'parrot.cadence.npz').stat().st_size / 1e6:.1f} MB")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--run", required=True, type=Path)
    ap.add_argument("--wheel", required=True, type=Path)
    ap.add_argument("--cadence", required=True)
    ap.add_argument("--wheel-source", required=True)
    ap.add_argument("--out", type=Path, default=PACK)
    args = ap.parse_args()
    with tempfile.TemporaryDirectory(prefix=".parrot-pack-", dir=args.out.parent) as temp:
        pack = Path(temp) / "new"
        build_pack(pack, args.run, args.wheel, args.cadence, args.wheel_source)
        backup = Path(temp) / "previous"
        if args.out.exists():
            args.out.rename(backup)
        try:
            pack.rename(args.out)
        except OSError:
            if backup.exists():
                backup.rename(args.out)
            raise
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
