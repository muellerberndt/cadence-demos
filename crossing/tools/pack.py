"""Pack the brain for the live page: the cadence-net wheel, its kernel, the drive's Python and the
watched map, with SHA-256 sums.

    PYTHONPATH=<cadence>/src python crossing/tools/pack.py \\
        --wheel cadence_net-0.106.1-py3-none-any.whl --kernel cadence_kernel.wasm

``web/pack/`` then holds the wheel and the kernel (the assets of the cadence-net release), the
sources ``world.py``, ``drive.py`` and ``host.py`` under ``py/``, the watched map
``street-map.npz`` (written by ``record.py``) and ``manifest.json``. The page's worker checks every
file against the manifest before it runs anything. The manifest also carries the street as the
page draws it (``drive.meta``) and the map's count of neurons and synapses, so the page draws the
street and the brain at rest while Python loads.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import time
import zipfile
from pathlib import Path

import cadence
from cadence.space.map import Map

from drive import meta

ROOT = Path(__file__).resolve().parents[1]
PACK = ROOT / "web" / "pack"
PYODIDE = "314.0.7"
SOURCES = ("world.py", "drive.py", "host.py")


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--wheel", type=Path, required=True, help="the cadence-net wheel")
    p.add_argument("--kernel", type=Path, required=True, help="cadence_kernel.wasm of the same release")
    p.add_argument("--map", type=Path, default=ROOT / "data" / "street-map.npz")
    a = p.parse_args()
    version = re.match(r"cadence_net-([^-]+)-", a.wheel.name).group(1)
    if version != cadence.__version__:
        raise SystemExit(f"the wheel is cadence-net {version}, the recorder's is {cadence.__version__}")
    with zipfile.ZipFile(a.wheel) as archive:
        if "cadence/space/map.py" not in archive.namelist():
            raise SystemExit(f"{a.wheel.name} holds no cadence.space.map")
    if PACK.exists():
        shutil.rmtree(PACK)
    (PACK / "py").mkdir(parents=True)
    for source, name in ((a.wheel, a.wheel.name), (a.kernel, "cadence_kernel.wasm"), (a.map, "street-map.npz")):
        shutil.copyfile(source, PACK / name)
    for name in SOURCES:
        shutil.copyfile(ROOT / "tools" / name, PACK / "py" / name)
    held = Map.load(PACK / "street-map.npz")
    manifest = {
        "schema": "cadence-crossing-pack/1",
        "packed": time.strftime("%Y-%m-%d"),
        "pyodide": PYODIDE,
        "cadence": version,
        "wheel": a.wheel.name, "wheel_sha256": sha(PACK / a.wheel.name),
        "kernel": "cadence_kernel.wasm", "kernel_sha256": sha(PACK / "cadence_kernel.wasm"),
        "sources": {name: sha(PACK / "py" / name) for name in SOURCES},
        "map": {"file": "street-map.npz", "sha256": sha(PACK / "street-map.npz"),
                "bytes": (PACK / "street-map.npz").stat().st_size},
        "neurons": int(held.neurons), "synapses": int(held.connectome.synapses),
        "street": meta(),
    }
    (PACK / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
    total = sum(f.stat().st_size for f in PACK.rglob("*") if f.is_file())
    print("packed", PACK, f"{total / 1e6:.2f} MB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
