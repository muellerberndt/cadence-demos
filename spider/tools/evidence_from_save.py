"""Write an evidence file from a saved life: the readings the help page and the README quote, bound to
the save they come from by its files' SHA-256.

    .venv/bin/python tools/evidence_from_save.py saves/hunter-2026-12-21 evidence/hunter-2026-12-21.json

Only what the save holds is written: the sidecar's counts, law and gene schedule and long record of
the reward. Readings taken from the live page between saves are not in a save and are not written here.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def evidence(folder: Path) -> dict:
    sidecar, brain = folder / "spider.json", folder / "spider.npz"
    state = json.loads(sidecar.read_text())
    world = state["world"]
    rows = state["progress"]["rows"]
    return {
        "what": "readings of one saved life of the learning physical spider, taken from its save",
        "source": {"sidecar": sidecar.name, "sidecar_sha256": sha256(sidecar),
                   "brain": brain.name, "brain_sha256": sha256(brain)},
        "body": world["model"], "mujoco": world["mujoco"], "cadence": state["cadence"],
        "founder": state.get("founder"), "seed": state["seed"], "layout": state["layout"],
        "senses": state["senses"], "fallen_temperature": state.get("fallen_temperature"),
        "stuck_temperature": state.get("stuck_temperature"),
        "moments": state["moments"],
        "meals": world["meals"],
        "moments_per_meal": round(state["moments"] / world["meals"], 1) if world["meals"] else None,
        "forward_m": round(state["distance_forward"], 1),
        "from_birth_m": round(math.hypot(*state["displacement"]), 1),
        "falls": state["falls"],
        "upright_moments": state["upright_moments"],
        "law_now": state["law"],
        "law_changes": state["law_changes"],
        "gene_changes": state["gene_changes"],
        "reward_per_moment_30000": [{"moment": r["moment"], "reward_per_moment": r["reward_per_moment"],
                                     "mean_stance": r["mean_stance"]} for r in rows],
        "note": "one life, a schedule of live law and gene changes (shaping hints among them); no control "
                "and no comparison with a life without the hints is part of this file",
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("save", type=Path, help="a folder holding spider.json and spider.npz")
    parser.add_argument("out", type=Path, help="the evidence file to write")
    args = parser.parse_args()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(evidence(args.save), indent=1) + "\n")
    print(args.out)


if __name__ == "__main__":
    main()
