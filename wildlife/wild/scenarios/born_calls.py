"""Born calls: a born repertoire, off by default. Only call types other animals are born with,
each with its evidence; what a call is used for beyond that, how a listener answers it and every
other word stay learned (no lesson is given).

- An alarm call at a beast (``alarm``): vervet monkeys give acoustically distinct alarm calls to
  leopards, eagles and snakes, whose form is largely fixed from infancy while their use is refined
  by experience (Seyfarth, Cheney and Marler 1980; Seyfarth and Cheney 1986).
- A food call at food (``food``): domestic chickens call at food, more with an audience (Marler,
  Dufty and Pickert 1986; Evans and Evans 1999); chimpanzees give rough grunts at food (Slocombe
  and Zuberbühler 2005).
- A contact call (``contact``): a young one away from its parent calls, and the parent calls
  back, so each hears where the other is (contact calls with antiphonal replies in many social
  species, for example marmosets and squirrel monkeys: Snowdon and Cleveland 1984; Miller and
  Wang 2006).
- A signature call (``signature``): each animal has a call of its own, and others copy it to call
  that animal (bottlenose dolphins' signature whistles: Caldwell and Caldwell 1965; Janik and
  Slater 1998; King and Janik 2013). A dolphin develops its whistle in its first months; here
  each is drawn at birth, and a parent calls a young one that is far by the young one's own call.

Born here means the call's form (one form a lineage for the alarm, the food call and the contact
call and its reply; one form an animal for its signature) and the drive to give it in its
situation, of probability ``drive`` (and once in ``again`` seconds a call type at most). The
caller's ear already hears where a call comes from: two ears hear it louder on the near side
(``World.sense``: ears), and the map takes the place each listener judges the call came from.
"""
from __future__ import annotations

from typing import Any

from . import taught_words as TW

NAME = "born_calls"
KEYS = {"drive": 0.6, "again": 3.0, "alarm": True, "food": True, "contact": True, "signature": True}
# the born call types as the taught vocabulary's concepts (taught_words.salient reads them)
TYPES = {"beast": "alarm", "food": "food", "where": "contact", "here": "contact", "name": "signature"}


def setup(world: Any, cfg: dict[str, Any]) -> None:
    TW.talk_setup(world)


def requests(world: Any, sensed: Any, reqs: list[dict[str, Any]], cfg: dict[str, Any]) -> None:
    """Each request's born call, where its situation holds (once in ``again`` seconds a call
    type): the word to say and the drive, with no lesson."""
    TW.talk_setup(world)
    again = int(float(cfg["again"]) / world.rules.dt)
    tw = {"names": bool(cfg["signature"])}
    for r, slot in zip(reqs, sensed.slots, strict=True):
        slot = int(slot)
        said = TW.salient(world, slot, tw)
        if said is None:
            continue
        concept, word = said
        kind = TYPES.get(concept)
        if kind is None or not cfg.get(kind, False):
            continue
        t = TW._row(world, slot)
        k = TW.SAID.index(concept)
        if t["said_at"][slot, k] >= 0 and world.tick - t["said_at"][slot, k] < again:
            continue
        t["said_at"][slot, k] = world.tick
        r["taught"] = {"say": list(word), "concept": concept, "strength": float(cfg["drive"]), "lesson": False}


def draw(world: Any, cfg: dict[str, Any]) -> dict[str, Any]:
    return {}
