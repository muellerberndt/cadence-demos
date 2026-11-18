"""Scenarios: variants of the world that plug in without editing its core.

A scenario is a module here with ``NAME``, ``KEYS`` (its config keys and their defaults) and any
of six hooks the world calls:

- ``setup(world, cfg)`` once, when a world is made (its state goes in ``world.extra[NAME]`` as
  arrays, which a population file keeps);
- ``moment(world, slots, gained, pain, cfg)`` at every moment, after the bites and before the
  energy budget: it may add to ``gained`` (energy) and ``pain`` (one value per living slot);
- ``bite(world, slot, plant, cfg)`` before a bite on a plant: False holds the plant shut;
- ``plant(world, k, cfg)`` when plant ``k`` is added to the world (a berry sprouted): a scenario
  that keeps state per plant grows it;
- ``sense(world, slots, view, cfg)`` as the senses are read: it may add to ``view["colour"]``
  (slots x rays x 3, as the eyes get it) and ``view["ears"]`` (slots x 2 x bands), given each
  ray's ``angle``, ``spacing`` and ``dist`` (what it met, inf for nothing) and each body's
  ``dark`` (a cave's);
- ``bodies(world, cfg)`` the designed bodies the eyes see as animals (a herd): ``x``, ``y``,
  ``r``, ``hue``, ``rgb`` and ``far`` (how far each is seen).

A world names its scenarios in its rules: ``Rules(scenarios={"hazards": {"patches": 3}})``, or
in a run's config file under ``rules.scenarios``. ``draw(world, cfg)`` gives what a page draws.
"""
from __future__ import annotations

from importlib import import_module
from typing import Any

NAMES = ("hazards", "seasons", "darkness", "two_to_open", "predators", "tornado", "herd", "feast")


def load(name: str) -> Any:
    if name not in NAMES:
        raise ValueError(f"no scenario named {name!r}; the scenarios are {', '.join(NAMES)}")
    return import_module(f"{__name__}.{name}")


def config(name: str, given: dict[str, Any] | None) -> dict[str, Any]:
    module = load(name)
    unknown = set(given or {}) - set(module.KEYS)
    if unknown:
        raise ValueError(f"the scenario {name} has no key {sorted(unknown)[0]!r}; its keys are "
                         f"{', '.join(module.KEYS)}")
    return {**module.KEYS, **(given or {})}


def active(world: Any) -> list[tuple[Any, dict[str, Any]]]:
    return [(load(name), config(name, cfg)) for name, cfg in (world.rules.scenarios or {}).items()]
