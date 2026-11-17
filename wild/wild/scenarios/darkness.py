"""Darkness: nights (a world has none without this scenario), long ones, and eyes that see less at
night; the ears hear as far as by day."""
from __future__ import annotations

NAME = "darkness"
KEYS = {"night_sight": 0.15, "day": 360.0}


def setup(world, cfg) -> None:
    world.rules.night = True
    world.rules.night_sight = float(cfg["night_sight"])
    world.rules.day = float(cfg["day"])
    world.extra[NAME] = {}


def draw(world, cfg):
    return {"darkness": True}
