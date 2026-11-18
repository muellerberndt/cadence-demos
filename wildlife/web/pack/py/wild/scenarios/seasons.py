"""Seasons: in winter one plant colour turns poisonous, in summer it is wholesome again."""
from __future__ import annotations

NAME = "seasons"
KEYS = {"year": 600.0, "winter": 0.5, "kind": 1, "harm": 4.0}


def winter(world, cfg) -> bool:
    t = world.tick * world.rules.dt
    return (t % float(cfg["year"])) >= (1.0 - float(cfg["winter"])) * float(cfg["year"])


def moment(world, slots, gained, pain, cfg) -> None:
    world.poison[int(cfg["kind"])] = float(cfg["harm"]) if winter(world, cfg) else 0.0


def draw(world, cfg):
    return {"winter": winter(world, cfg)}
