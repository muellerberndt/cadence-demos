"""The page's Python, in Pyodide workers: one world host and several brain hosts.

The page carries each moment's requests from the world to the brains and the replies back.
Every message is JSON. A checkpoint written by the headless runner opens here as it opens
there: the world host reads the file and hands each mind's bytes to the brain host that will
hold it.
"""

from __future__ import annotations

import base64
import json
import types
from typing import Any

import numpy as np

from . import genes as G
from .sim import Host, Sim, hold_warning, log_errors, read_checkpoint, requests, shown, write_population
from . import voice as V
from .world import ACTIONS, HAND, KINDS, MINDS, Rules, World


def fit_32_bit_numpy() -> bool:
    """Pyodide's NumPy is 32-bit: ``np.repeat`` with int64 counts refuses the cast. The
    library's learning module gets a NumPy whose ``repeat`` casts the counts; nothing changes on
    64 bits."""
    if np.dtype(np.intp).itemsize >= 8:
        return False
    import cadence.learning as learning

    shim = types.ModuleType("numpy")
    shim.__dict__.update(np.__dict__)
    shim.repeat = lambda a, repeats, axis=None: np.repeat(
        a, np.asarray(repeats).astype(np.intp), axis=axis)
    learning.np = shim  # type: ignore[attr-defined]
    return True


def with_sound(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Each call event with its samples (16-bit, base64, ``wild.voice.RATE``), made by the same
    code that makes them headless: the page plays what the animals hear."""
    from . import voice as V

    calls = [e for e in events if e.get("what") == "call" and "pcm" not in e and e.get("notes")]
    for e in calls[-3:]:  # the latest few words a moment are heard; a crowd's others are seen
        if True:
            v = e.get("voice") or {}
            voice = V.Voice(pitch=float(v.get("pitch", 220.0)), scale=float(v.get("scale", 1.0)),
                            speed=float(v.get("speed", 5.0)), accent=float(v.get("accent", 0.5)))
            samples = V.say(e["notes"], voice, seed=int(e.get("uid", 0)) % 100000)
            e["pcm"] = base64.b64encode((samples * 32767).astype("<i2").tobytes()).decode()
            e["rate"] = V.RATE
    return events


def plain(value: Any) -> Any:
    """A value as JSON holds it."""
    if isinstance(value, np.ndarray):
        return value.tolist()
    if isinstance(value, (np.floating, np.integer, np.bool_)):
        return value.item()
    if isinstance(value, dict):
        return {str(k): plain(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [plain(v) for v in value]
    return value


class _Minds:
    """The world host holds no mind: it only knows which uids the brain hosts know."""

    def __init__(self) -> None:
        self.uids: set[int] = set()

    def known(self) -> set[int]:
        return self.uids


LOOK_PARTS = ("ear", "horn", "tail", "crest")


def lineages(w) -> list[dict[str, Any]]:
    """The species of the world's animals (``extra/lineage``): each one's id (12 hex), name and hue,
    in the order an animal's ``sp`` counts them."""
    from .species import name_of

    lin = w.extra["lineage"]
    return [{"id": format(int(lin["id"][k]), "012x"), "name": name_of(lin["name"][k]),
             "hue": round(float(lin["hue"][k]), 3),
             "parent": format(int(lin["parent"][k]), "012x") if int(lin["parent"][k]) else None}
            for k in range(len(lin["id"]))]


def v2_animal(w: Any, s: int) -> dict[str, Any]:
    """What a page draws of an animal in a v2 world: its look (each look gene, rounded to 3;
    ears, horns, tails and crests as [size, form]), its parents, whether it is young, and, with
    watching, the parent it watches and that parent's action it is shown."""
    from . import genes as G

    def gene(name: str) -> float:
        return round(float(G.value(w.genome[s], name)), 3)

    look: dict[str, Any] = {name: gene(name) for name in ("hue2", "pattern", "shade", "body", "leg_length",
                                                          "spikes", "stalks")}
    look.update({part: [gene(f"{part}_size"), gene(f"{part}_form")] for part in LOOK_PARTS})
    out: dict[str, Any] = {"look": look, "parent": int(w.parent[s]), "parent2": int(w.parent2[s]),
                           "young": bool(w.parent[s] >= 0 and (w.tick - w.born[s]) * w.rules.dt < w.youth())}
    census = w.extra.get("census")
    if census is not None:
        out["clade"] = int(census["clade"][s])
        out["outlier"] = bool(census["outlier"][s]) if "outlier" in census else False
    if w.rules.watching:
        kept = w.extra.get("watching")
        out["watching"] = int(kept["of"][s]) if kept is not None else -1
        out["copied"] = ACTIONS[int(kept["copied"][s])] if kept is not None and kept["copied"][s] >= 0 else ""
    return out


def v2_world(w: Any) -> dict[str, Any]:
    """The clades the last census found, for a page's species chart and colours: each living
    clade's id, name, count, the moment it was found, the clade it came from, its members' mean
    hue and markings' hue (round the colour circle), mean gut and middle; and when the census
    was taken and how often."""
    c = w.extra["census"]
    living = np.flatnonzero(w.alive)
    clade = c["clade"][living]
    out = []
    for k in range(len(c["id"])):
        members = living[clade == k]
        if not len(members):
            continue

        def circular_mean(name: str) -> float:
            angle = 2.0 * np.pi * G.value(w.genome[members], name)
            return round(float(np.arctan2(np.sin(angle).mean(), np.cos(angle).mean()) / (2.0 * np.pi) % 1.0), 3)

        out.append({"id": int(k), "name": V.spell([int(v) for v in c["name"][k] if v >= 0]),
                    "count": int(len(members)), "born": int(c["born"][k]), "from": int(c["from"][k]),
                    "hue": circular_mean("hue"), "hue2": circular_mean("hue2"),
                    "gut": round(float(G.value(w.genome[members], "gut").mean()), 3),
                    "x": round(float(w.x[members].mean()), 2), "y": round(float(w.y[members].mean()), 2)})
    return {"clades": out, "census": {"at": int(c["at"][0]), "every": float(w.rules.census)}}


class WorldHost:
    def __init__(self) -> None:
        self.sim: Sim | None = None
        self.history: list[dict[str, Any]] = []
        self.every = 25  # moments between two rows of the charts
        self.instincts: list[bytes] = []
        self.parts: Any = None
        self.known: set[int] = set()
        self.modes: dict[int, str] = {}
        self.events: list[dict[str, Any]] = []

    def handle(self, message: dict[str, Any]) -> dict[str, Any]:
        return plain(getattr(self, "do_" + message["command"])(message.get("payload") or {}))

    def do_open(self, p: dict[str, Any]) -> dict[str, Any]:
        """A new world from a seed, or the world of a checkpoint (its bytes, base64)."""
        minds: dict[int, str] = {}
        instincts: list[str] | None = None
        self.instincts, self.parts = [], None
        if p.get("checkpoint"):
            import io

            world, saved, meta = read_checkpoint(io.BytesIO(base64.b64decode(p["checkpoint"])))
            minds = {uid: base64.b64encode(data).decode() for uid, data in saved.items()}
            self.instincts = meta.pop("instinct_bytes")
            self.parts = meta.get("parts")
            instincts = [base64.b64encode(data).decode() for data in self.instincts]
        else:
            given = dict(p.get("rules") or {})
            rules = Rules(**{k: tuple(v) if isinstance(v, list) else v for k, v in given.items()})
            for name in p.get("instinct_files") or []:  # the pack's, beside the sources
                with open(f"/home/pyodide/instincts/{name}", "rb") as f:
                    self.instincts.append(f.read())
            kinds = p.get("minds")
            world = World(rules, seed=int(p.get("seed", 1)),
                          minds=None if kinds is None else np.array(kinds))
            meta = {"seed": world.seed}
        holder = _Minds()
        holder.uids = set(minds)
        self.sim = Sim(world, minds=holder)
        warning = hold_warning(world.rules, self.instincts)
        self.history, self.known, self.modes, self.events = [], set(minds), {}, []
        r = world.rules
        return {
            "rules": r.to_dict(), "meta": shown(meta), "minds": minds, "instincts": instincts,
            "warning": warning,
            "actions": list(ACTIONS),
            "kinds": list(KINDS), "mind_names": list(MINDS),
            "genes": [{"name": g.name, "low": g.low, "high": g.high, "start": g.start,
                       "buys": g.buys, "costs": g.costs} for g in G.GENES],
            "edits": world.edits[-50:], "hand": HAND,
            "ground": {
                "width": r.width, "height": r.height, "grass": world.grass.astype(int),
                "rocks": np.stack([world.rock_x, world.rock_y, world.rock_r], axis=1),
                "plants": np.stack([world.plant_x, world.plant_y, world.plant_kind], axis=1),
                "plant_hues": list(r.plant_hues), "garden": world.garden},
            "snapshot": self.snapshot(),
        }

    # -- the page's loops: each brain worker senses, decides and acts as fast as it answers, and
    # the world runs on at the speed asked for, never more than ``stale`` moments ahead of an
    # animal's last decision

    def do_sense(self, p: dict[str, Any]) -> dict[str, Any]:
        sim = self.sim
        assert sim is not None
        w = sim.world
        slots = w.due(np.flatnonzero(w.alive & np.isin(w.uid, np.asarray(p["uids"], dtype=np.int64))))
        if not len(slots):
            return {"requests": [], "tick": int(w.tick)}
        out = requests(w, w.sense(slots), self.known)
        self.known.update(int(r["uid"]) for r in out)
        return {"requests": out, "tick": int(w.tick)}

    def do_decide(self, p: dict[str, Any]) -> dict[str, Any]:
        sim = self.sim
        assert sim is not None
        w = sim.world
        index = {int(u): int(s) for s in np.flatnonzero(w.alive) for u in [w.uid[s]]}
        keep = [r for r in p["replies"] if int(r["uid"]) in index]
        if keep:
            calls = np.full((len(keep), 4), -1, dtype=np.int64)
            for k, r in enumerate(keep):
                if r.get("call"):
                    calls[k, :len(r["call"])] = r["call"][:4]
            w.decide([index[int(r["uid"])] for r in keep], [int(r["action"]) for r in keep],
                     calls, [r.get("lessons", 0) for r in keep], [r.get("records", 0) for r in keep])
            log_errors(w, keep)  # a brain's error, for the page to show; the world goes on
            for r in keep:
                self.modes[int(r["uid"])] = r.get("mode", "")
        return {"tick": int(w.tick)}

    def do_advance(self, p: dict[str, Any]) -> dict[str, Any]:
        """Up to ``steps`` moments, stopping where an animal's decision is ``stale`` moments
        old; gives the snapshot, the events, the uids born and dead, and new chart rows."""
        sim = self.sim
        assert sim is not None
        w = sim.world
        stale, done, born, dead, rows = int(p.get("stale", 3)), 0, [], [], []
        events: list[dict[str, Any]] = []
        for _ in range(int(p.get("steps", 1))):
            if not w.alive.any() or w.stale() >= stale:
                break
            before = w.next_uid
            w.step()
            done += 1
            for e in w.take_events():
                events.append(e)
                if e["what"] == "death":
                    dead.append(int(e["uid"]))
                    self.known.discard(int(e["uid"]))
                    self.modes.pop(int(e["uid"]), None)
                elif e["what"] == "birth":
                    born.append([int(e["uid"]), int(e["parent"])])
            if w.tick % self.every == 0:
                row = w.census()
                row["counts"] = w.take_counts()
                self.history.append(row)
                del self.history[:-2000]
                rows.append(row)
        shown = events[-200:] if p.get("draw", True) else []
        if p.get("sound"):
            shown = with_sound(shown)
        out: dict[str, Any] = {"stepped": done, "tick": int(w.tick), "born": born, "dead": dead,
                               "rows": rows, "events": shown}
        if p.get("draw", True) and done:  # nothing moved: the page keeps the snapshot it has
            out["snapshot"] = self.snapshot(self.modes)
        return out

    def do_export(self, p: dict[str, Any]) -> dict[str, Any]:
        """The population file of this moment, with the minds' bytes the brain workers gave."""
        sim = self.sim
        assert sim is not None
        minds = {int(uid): base64.b64decode(data) for uid, data in p["minds"].items()}
        note = {"engine": "page", "wall_seconds": round(float(p.get("wall_seconds", 0.0)), 2)}
        data = write_population(sim.world, minds, self.instincts, self.parts, note)
        return {"file": base64.b64encode(data).decode()}

    def do_begin(self, p: dict[str, Any]) -> dict[str, Any]:
        sim = self.sim
        assert sim is not None
        return {"requests": sim.begin()}

    def do_finish(self, p: dict[str, Any]) -> dict[str, Any]:
        sim = self.sim
        assert sim is not None
        replies = p["replies"]
        for r in replies:
            sim.minds.uids.add(int(r["uid"]))
        dead = sim.finish(replies)
        sim.minds.uids -= set(dead)
        world = sim.world
        events = world.take_events()
        if world.tick % self.every == 0:
            row = world.census()
            row["counts"] = world.take_counts()
            self.history.append(row)
            del self.history[:-400]
        modes = {int(r["uid"]): r.get("mode", "") for r in replies}
        return {"dead": dead, "events": events, "snapshot": self.snapshot(modes),
                "row": self.history[-1] if world.tick % self.every == 0 and self.history else None}

    def snapshot(self, modes: dict[int, str] | None = None) -> dict[str, Any]:
        sim = self.sim
        assert sim is not None
        w = sim.world
        slots = np.flatnonzero(w.alive)
        eyes = w.eyes()
        extra: dict[str, Any] = {}
        from . import scenarios

        for module, cfg in scenarios.active(w) if w.rules.scenarios else []:
            if hasattr(module, "draw"):
                extra.update(module.draw(w, cfg))
        return {
            "tick": int(w.tick), "seconds": float(w.tick * w.rules.dt), "light": w.light(),
            "extra": extra,
            "rocks": np.stack([w.rock_x, w.rock_y, w.rock_r], axis=1).round(3),
            "plants": np.stack([w.plant_x, w.plant_y, w.plant_kind], axis=1).round(3),
            "pits": np.stack([w.pit_x, w.pit_y, w.pit_full], axis=1).round(3),
            "plateaus": np.stack([w.plateau_x, w.plateau_y, w.plateau_r], axis=1).round(3),
            "caves": [[round(float(x), 3), round(float(y), 3), w.rules.cave_r, round(float(d), 3),
                       w.rules.cave_gap] for x, y, d in zip(w.cave_x, w.cave_y, w.cave_door)],
            "signs": [{"x": round(float(w.sign_x[k]), 3), "y": round(float(w.sign_y[k]), 3),
                       "by": int(w.sign_by[k]), "at": int(w.sign_at[k]),
                       "notes": [int(v) for v in w.sign_word[k] if v >= 0],
                       "spelled": V.spell([int(v) for v in w.sign_word[k] if v >= 0]),
                       "left": round(float((w.sign_until[k] - w.tick) * w.rules.dt), 1)}
                      for k in range(len(w.sign_x))],
            "calendar": w.calendar(),
            "ripe": (w.plant_ripe_at <= w.tick).astype(int),
            "poison": w.poison,
            "meat": np.stack([w.meat_x, w.meat_y, w.meat_energy], axis=1),
            "items": np.stack([w.item_kind, w.item_x, w.item_y, w.item_hue, w.item_by >= 0,
                               np.hypot(w.item_vx, w.item_vy) > 0.0], axis=1).round(3),
            "winter": w.winter(),
            **(v2_world(w) if "census" in w.extra else {}),
            **({"lineages": lineages(w)} if "lineage" in w.extra else {}),
            "animals": [{
                "uid": int(w.uid[s]), "x": float(w.x[s]), "y": float(w.y[s]),
                "heading": float(w.heading[s]), "size": float(w.gene("size", s)),
                "hue": float(w.gene("hue", s)), "mind": int(w.mind[s]),
                "energy": float(w.energy[s] / w.store(s)), "family": int(w.family[s]),
                "generation": int(w.generation[s]),
                "age": float((w.tick - w.born[s]) * w.rules.dt),
                "calling": int(w.calling[s, max(0, min(int(w.call_at[s]), 3))]) if w.calling[s, 0] >= 0 else -1,
                "call": [int(n) for n in w.calling[s] if n >= 0] if w.calling[s, 0] >= 0 else None,
                "sick": bool(w.sick_until[s] > w.tick), "mating": bool(w.mate[s] >= 0),
                "holding": int(w.item_kind[w.holding[s]]) if w.holding[s] >= 0 else -1,
                "action": ACTIONS[int(w.action[s])], "trapped": bool(w.held_until[s] > w.tick),
                "cave": int(w.in_cave(float(w.x[s]), float(w.y[s]))),
                "species": int(w.species[s]),
                "hearing": round(float(w.gene("hearing", s)), 3),
                "loud": round(float(w.loudness(s)), 3),
                "eyes": [[float(eyes["face"][s, e]), float(eyes["width"][s, e]),
                          float(eyes["range"][s, e])] for e in range(int(eyes["count"][s]))],
                "mode": (modes or {}).get(int(w.uid[s]), ""),
                **(v2_animal(w, int(s)) if w.rules.v2_genes or w.rules.watching or "census" in w.extra else {}),
                **({"sp": int(w.extra["lineage"]["of"][s])} if "lineage" in w.extra else {}),
                **({"raised": int(w.extra["tally"]["young"][s]), "kills": int(w.extra["tally"]["kills"][s]),
                    "born": int(w.born[s])} if "tally" in w.extra else {}),
            } for s in slots],
        }

    def do_rays(self, p: dict[str, Any]) -> dict[str, Any]:
        """What one animal's eyes hold at this moment, for the page to draw."""
        sim = self.sim
        assert sim is not None
        w = sim.world
        slot = np.flatnonzero(w.alive & (w.uid == int(p["uid"])))
        if not len(slot):
            return {"rays": None}
        s, i = w.sense(slot, take=False), 0
        return {"rays": s.rays[i], "near": s.near[i], "colour": s.colour[i].reshape(-1, 3),
                "ears": s.ears[i], "heard": s.heard[i], "body": s.body[i]}

    def do_set(self, p: dict[str, Any]) -> dict[str, Any]:
        """Turn a knob of the living world: which plant kinds poison."""
        sim = self.sim
        assert sim is not None
        if "poison" in p:
            sim.world.poison = np.array(p["poison"], dtype=np.float64)
        return {"poison": sim.world.poison}

    def do_edit(self, p: dict[str, Any]) -> dict[str, Any]:
        """A visitor's edit of the world (``World.edit``), logged with its moment."""
        sim = self.sim
        assert sim is not None
        args = {k: v for k, v in p.items() if k != "what"}
        done = sim.world.edit(p["what"], **args)
        calls = with_sound([e for e in sim.world.events if e.get("what") == "call" and e.get("uid") == -1][-1:])
        return {"edit": done, "edits": sim.world.edits[-50:], "sound": calls[0] if calls else None}

    def do_history(self, p: dict[str, Any]) -> dict[str, Any]:
        return {"history": self.history}

    def do_save(self, p: dict[str, Any]) -> dict[str, Any]:
        """The world's half of a checkpoint; the page adds the minds' bytes."""
        import io

        sim = self.sim
        assert sim is not None
        buffer = io.BytesIO()
        np.savez_compressed(buffer, **sim.world.state())
        return {"world": base64.b64encode(buffer.getvalue()).decode(),
                "living": [int(u) for u in sim.world.uid[sim.world.alive]],
                "tick": int(sim.world.tick), "seed": int(sim.world.seed)}


class BrainHost:
    def __init__(self) -> None:
        self.host: Host | None = None

    def handle(self, message: dict[str, Any]) -> dict[str, Any]:
        return plain(getattr(self, "do_" + message["command"])(message.get("payload") or {}))

    def do_open(self, p: dict[str, Any]) -> dict[str, Any]:
        parts = p.get("parts")
        instincts = [base64.b64decode(data) for data in p.get("instincts") or []]
        for name in p.get("instinct_files") or []:  # the pack's, written beside the sources
            with open(f"/home/pyodide/instincts/{name}", "rb") as f:
                instincts.append(f.read())
        self.host = Host(float(p["width"]), float(p["height"]), int(p.get("seed", 0)),
                         None if parts is None else tuple(parts), instincts)
        return {"ready": True, "instincts": len(instincts)}

    def do_load(self, p: dict[str, Any]) -> dict[str, Any]:
        assert self.host is not None
        self.host.load({int(uid): base64.b64decode(data) for uid, data in p["minds"].items()})
        return {"held": len(self.host.minds)}

    def do_decide(self, p: dict[str, Any]) -> dict[str, Any]:
        assert self.host is not None
        batch = p["requests"]
        for r in batch:
            for name in ("near", "colour", "ears", "heard", "body", "pose", "rays", "seen", "sounds",
                         "holding"):
                r[name] = np.asarray(r[name], dtype=np.float64)
            r["seen"] = r["seen"].reshape(-1, 4)
            r["sounds"] = r["sounds"].reshape(-1, 2)
        replies = self.host.decide(batch)
        if p.get("dead"):
            self.host.drop(p["dead"])
        return {"replies": replies}

    def do_drop(self, p: dict[str, Any]) -> dict[str, Any]:
        assert self.host is not None
        self.host.drop(p["uids"])
        return {}

    def do_records(self, p: dict[str, Any]) -> dict[str, Any]:
        """One mind's strongest records, for a newborn whose mind another worker holds."""
        assert self.host is not None
        return {"records": self.host.records(int(p["uid"]), float(p["share"]))}

    def do_read(self, p: dict[str, Any]) -> dict[str, Any]:
        assert self.host is not None
        return {"read": self.host.read(int(p["uid"]))}

    def do_save(self, p: dict[str, Any]) -> dict[str, Any]:
        assert self.host is not None
        return {"minds": {str(uid): base64.b64encode(data).decode()
                          for uid, data in self.host.save(p.get("uids")).items()}}


def as_json(reply: Any) -> str:
    return json.dumps(reply, separators=(",", ":"))
