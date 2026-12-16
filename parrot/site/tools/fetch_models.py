"""Fetch the two models the live parrot hears and sees with into site/models (362 MB), each checked against its SHA-256.

    python parrot/site/tools/fetch_models.py [--small]

They are files of this repository's release ``parrot-v1.0``: the first twelve layers of WavLM base+ (Microsoft, MIT), the ear for
sounds, and DINOv2-small (Meta, Apache 2.0), the eye for things, each in two forms, half precision for a graphics chip and eight bits
for a processor. ``--small`` fetches the eight-bit forms alone (129 MB); the page then runs both on the processor, a few times slower.
"""
from __future__ import annotations

import argparse
import hashlib
import sys
import urllib.request
from pathlib import Path

MODELS = Path(__file__).resolve().parents[1] / "models"
RELEASE = "https://github.com/muellerberndt/cadence-demos/releases/download/parrot-v1.0/"
FILES = {  # the file of the release: where it goes, its size and its SHA-256
    "wavlm-base-plus-12.model_fp16.onnx": ("wavlm-base-plus-12/onnx/model_fp16.onnx", 189461079, "fc104c80551d2830c74506cc869b0460df44cca4d1ffcf0af446cba74e402024"),
    "wavlm-base-plus-12.model_quantized.onnx": ("wavlm-base-plus-12/onnx/model_quantized.onnx", 104789083, "8aceda8f42fab51a4446869ae5e00d31b35318380bc1947846c33c8d64fcafbe"),
    "dinov2-small.model_fp16.onnx": ("dinov2-small/onnx/model_fp16.onnx", 44420939, "16845e153bbaf3fd1ef8a2154c454940f901f6fe8a80dd4c6c319eaecdb4d2ee"),
    "dinov2-small.model_quantized.onnx": ("dinov2-small/onnx/model_quantized.onnx", 24446700, "c179f8f7f592449c4c1bca4cd124a7538021428c5ffb89afde9503935b197efb"),
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        while part := f.read(1 << 20):
            digest.update(part)
    return digest.hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--small", action="store_true", help="the eight-bit forms alone")
    args = ap.parse_args()
    for name, (where, size, digest) in FILES.items():
        path = MODELS / where
        if args.small and "fp16" in name:
            continue
        if path.exists() and path.stat().st_size == size and sha256(path) == digest:
            print(f"{where}: here")
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        print(f"{where}: {size / 1e6:.0f} MB", flush=True)
        with urllib.request.urlopen(RELEASE + name, timeout=60) as r, part.open("wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
        if sha256(part) != digest:
            part.unlink()
            sys.exit(f"{name} is not the file it should be (its SHA-256 differs): fetched again it may be")
        part.replace(path)
    print("The parrot's ear and eye are in place.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
