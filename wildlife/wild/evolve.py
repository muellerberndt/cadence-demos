"""The headless runner: one world from a seed, as fast as the machine allows.

    python -m wild.evolve --seed 1 --hours 0.5 --out runs/seed1
    python -m wild.evolve --resume runs/seed1/latest.wild --hours 1 --out runs/seed1

Every ``--every`` world seconds it writes one row to ``metrics.jsonl`` (population, births,
deaths by cause, energy income, calls, the genes' means and deviations) and, every
``--checkpoint`` world seconds, a checkpoint of the whole population (world, genomes, brains).
It keeps the newest ``--keep`` checkpoints and names the newest ``latest.wild``. A run resumed
from a checkpoint goes on to the bit as the run that wrote it: checkpoints fall on the rows'
boundaries, so the rows after it are the same rows.

``--world-seconds`` ends a run at a time of the world's own clock (for runs that must repeat);
``--hours`` ends it by the wall clock.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import time
from pathlib import Path
from typing import Any

import numpy as np

from .sim import Sim
from .world import Rules, World


def read_config(path: str | None) -> dict[str, Any]:
    """A run's config file (JSON): ``rules`` (any rule of ``wild.world.Rules`` by name),
    ``instinct`` (the starting brain of the founders' line, a path; "none" for brains composed
    from their genes), ``parts`` (the brain's parts), and anything a scenario reads."""
    if not path:
        return {}
    return json.loads(Path(path).read_text())


def build_rules(args: argparse.Namespace, config: dict[str, Any] | None = None) -> Rules:
    rules = Rules()
    given = dict((config or {}).get("rules", {}))
    given.update(json.loads(args.rules) if args.rules else {})
    for name, value in given.items():
        if not hasattr(rules, name):
            raise SystemExit(f"no rule named {name}")
        setattr(rules, name, tuple(value) if isinstance(value, list) else value)
    return rules


class Signals:
    """A run's hand-overs: SIGUSR1 asks it to write its newest file and wait (the page takes the
    run over), SIGUSR2 lets it go on, SIGTERM ends it (with a last file, unless it was handed
    over)."""

    def __init__(self) -> None:
        import signal

        self.handover = self.stop = self.resume = False
        signal.signal(signal.SIGUSR1, lambda *_: setattr(self, "handover", True))
        signal.signal(signal.SIGUSR2, lambda *_: setattr(self, "resume", True))
        signal.signal(signal.SIGTERM, lambda *_: setattr(self, "stop", True))


def slotted(rules: Rules, seed: int, path: Path, instincts: list[bytes]) -> tuple[World, dict[int, bytes]]:
    """``--slots``: the world of ``rules`` started from the slots in the JSON file ``path``
    (``wild.slots.start``), each species file named by ``file`` beside it (by its name alone); a file whose starting
    brains are not this run's is refused. Gives the world and each file animal's mind's core entry
    by its uid."""
    import hashlib

    from . import slots as SL
    from . import species as SP

    given = json.loads(path.read_text())
    ours = [hashlib.sha256(bytes(b)).hexdigest() for b in instincts]
    slots = []
    for k, slot in enumerate(given):
        s = {key: v for key, v in slot.items() if key != "file"}
        if slot.get("file"):
            data = (path.parent / Path(str(slot["file"])).name).read_bytes()  # beside it, by name
            theirs = SP.read_species(data)["meta"]["instincts"]
            if theirs != ours[:len(theirs)] or not theirs:
                raise SystemExit(f"slot {k}: {slot['file']} grew from other starting brains than this run's")
            s["species"] = data
        else:
            s["generated"] = True
        slots.append(s)
    return SL.start(rules.to_dict(), seed, slots)


class Control:
    """A page's say over a run on a box: ``{"speed": x, "stop": bool, "rename": {"<lineage index>":
    "name"}}`` in a file the box's agent (``wild.boxagent``) or a world server writes; read every half
    second at most. Speed 0: as fast as it goes. ``rename`` is the whole map of the names the page
    gave its species (``apply_renames``)."""

    def __init__(self, path: str | Path) -> None:
        self.path = Path(path)
        self.speed = 0.0
        self.stop = False
        self.rename: dict[int, str] = {}
        self.at = 0.0
        self.stamp = None
        self.read(force=True)

    def read(self, force: bool = False) -> None:
        if not force and time.perf_counter() - self.at < 0.5:
            return
        self.at = time.perf_counter()
        try:
            stamp = self.path.stat().st_mtime_ns
            if stamp == self.stamp:
                return
            got = json.loads(self.path.read_text())
            self.stamp = stamp
        except (OSError, ValueError):
            return
        self.speed = max(0.0, float(got.get("speed") or 0.0))
        self.stop = bool(got.get("stop"))
        self.rename = {int(k): str(v) for k, v in (got.get("rename") or {}).items()}

    def apply_renames(self, world: Any) -> list[dict[str, Any]]:
        """Each species the map names under its new name (``species.rename_lineage``), where its
        name differs; a ``renamed`` event (``lineage``, ``name``, ``was``) each, into the world's
        events and given back. Again and again changes nothing."""
        lineage = world.extra.get("lineage") if hasattr(world, "extra") else None
        if lineage is None or not self.rename:
            return []
        from .species import name_codes, name_of, rename_lineage

        made = []
        for k, name in sorted(self.rename.items()):
            if 0 <= k < len(lineage["id"]) and not np.array_equal(lineage["name"][k], name_codes(name)):
                was = name_of(lineage["name"][k])
                rename_lineage(world, k, name)
                made.append({"what": "renamed", "lineage": k, "name": name_of(lineage["name"][k]), "was": was})
        world.events.extend(made)
        return made

    def wait_until(self, due: Any, speed: float) -> None:
        """Sleep until the wall time ``due()`` names, while the speed stays ``speed``."""
        while not self.stop and self.speed == speed:
            left = due() - time.perf_counter()
            if left <= 0:
                return
            time.sleep(min(left, 0.2))
            self.read()


BRAIN_KEYS = ("mind", "moments", "lessons", "refusals", "boredom", "mode", "surprise", "attended", "thing",
              "regions", "parameters", "neurons", "map", "calls", "bound")  # an animal panel's (genes: in the frame)


def read_brains(sim: Sim, frames: Any) -> None:
    """Every living animal's brain readings (``Host.read``: the animal panel's) beside the frame
    just written: a replay's animal panel shows the brain as it was at that moment."""
    if hasattr(sim, "materialize"):  # the Rust engine: its minds' state as the crate holds it
        sim.materialize()
    world = sim.world
    reads = {}
    for uid in world.uid[world.alive]:
        try:
            r = sim.minds.read(int(uid))
        except Exception:  # a mind not held (a hunter's, the crate's alone)
            r = None
        if r:
            reads[int(uid)] = {k: r[k] for k in BRAIN_KEYS if k in r}
    from .page import plain

    frames.brains(int(world.tick), plain(reads))


def run(sim: Sim, out: Path, *, hours: float | None, world_seconds: float | None, every: float,
        checkpoint: float, keep: int, quiet: bool = False, events: Any = None,
        wall: float = 0.0, signals: Signals | None = None, frames: Any = None,
        control: Control | None = None, checkpoint_wall: float = 0.0, brain_reads: float = 0.0) -> dict[str, Any]:
    """Run ``sim`` and write its rows and checkpoints into ``out``. ``events`` (a callable)
    gets the world's events of every moment before they are cleared. ``wall`` is the wall time
    the run lived before (its one clock goes on across hand-overs). ``frames`` (a
    ``wild.framelog.FrameLog``): the page's frame of every ``frames.every``-th moment, with the
    events and chart rows, and every checkpoint, for a player. ``control`` (a ``Control``): the
    speed a page asks for (the run keeps to that many times the world's clock; 0: as fast as it
    goes) and a stop. ``checkpoint_wall``: wall seconds at least between two checkpoints, besides
    ``checkpoint`` world seconds. ``brain_reads``: world seconds between two readings of every living
    animal's brain beside the frame of that moment (``read_brains``; 0: none), on a row's moment
    (``every`` divides it)."""
    out.mkdir(parents=True, exist_ok=True)
    world = sim.world
    dt = world.rules.dt
    shown = time.perf_counter()
    row_moments = max(1, round(every / dt))
    save_rows = max(1, round(checkpoint / every))
    saved_at = (world.tick, time.perf_counter())  # the last checkpoint: its tick and wall time
    pace = (world.tick, time.perf_counter(), 0.0)  # the speed asked for since that tick and time
    began = time.perf_counter()
    first_tick = world.tick
    lived = 0
    rows = 0
    last = began
    log = (out / "metrics.jsonl").open("a")
    stop_tick = None if world_seconds is None else round(world_seconds / dt)
    handed = False
    first_generation = None  # the deepest generation alive when this process began
    pending_rows: list[dict[str, Any]] = []  # the chart rows since the last frame

    def framed(tick: int, frame: dict[str, Any], happened: list[dict[str, Any]]) -> None:
        frames.add(tick, frame, happened, pending_rows[:])
        pending_rows.clear()

    if frames is not None:
        from .framelog import opening_of

        frames.open(opening_of(world))
    while world.alive.any():
        if signals is not None and signals.stop:
            break
        if control is not None:
            control.read()
            if control.stop:
                break
            renamed = control.apply_renames(sim.world)
            if renamed and frames is not None:  # with the next frame's events
                if hasattr(sim, "frame_events"):
                    sim.frame_events.extend(renamed)
                else:
                    sim._frame_events = getattr(sim, "_frame_events", []) + renamed  # type: ignore[attr-defined]
            if control.speed != pace[2]:
                pace = (world.tick, time.perf_counter(), control.speed)
                if frames is not None:
                    frames.note(asked=control.speed)
        if signals is not None and signals.handover:  # the page takes the run over
            signals.handover = signals.resume = False
            paused = time.perf_counter()
            save(sim, out, keep, wall + paused - began)
            (out / "handover.json").write_text(json.dumps(
                {"tick": int(world.tick), "wall_seconds": wall + paused - began, "at": time.time()}))
            while not (signals.resume or signals.stop):
                time.sleep(0.1)
            if signals.stop:
                handed = True
                break
            began += time.perf_counter() - paused  # the time handed over is not this process's
            continue
        if stop_tick is not None and world.tick >= stop_tick:
            break
        if hours is not None and time.perf_counter() - began >= hours * 3600.0:
            break
        alive = int(world.alive.sum())
        if hasattr(sim, "advance"):  # the Rust engine: the crate lives the moments up to the next row
            ahead = row_moments - world.tick % row_moments
            if pace[2] > 0:  # a speed asked for: a quarter wall second a stretch, so it keeps to it
                ahead = min(ahead, max(1, round(pace[2] * 0.25 / dt)))
            if stop_tick is not None:
                ahead = min(ahead, stop_tick - world.tick)
            if frames is not None:
                sim.advance(ahead, frames_every=frames.every, on_frame=framed, frames_chunk=frames.chunk_ticks)
            else:
                sim.advance(ahead)
            world = sim.world
        else:
            seen = len(world.events)
            sim.step()
            if frames is not None:
                from .rust_engine import python_frame

                frames_pending = getattr(sim, "_frame_events", [])
                frames_pending.extend(world.events[seen:])
                sim._frame_events = frames_pending  # type: ignore[attr-defined]
                if world.tick % frames.every == 0:
                    framed(int(world.tick), python_frame(sim), frames_pending[:])
                    frames_pending.clear()
        if events is not None:
            events(world.events)
        world.events.clear()
        if control is not None and pace[2] > 0:  # wait for the wall clock the speed asks
            control.wait_until(lambda: pace[1] + (world.tick - pace[0]) * dt / pace[2], pace[2])
        lived += alive
        if time.perf_counter() - shown > 2.0:  # a thinned view for a page that watches
            shown = time.perf_counter()
            live(world, out)
        if world.tick % row_moments == 0:
            now = time.perf_counter()
            row = world.census()
            row["counts"] = world.take_counts()
            row["wall"] = {"seconds": round(wall + now - began, 2),
                           "world_seconds_a_second": round(row_moments * dt / (now - last), 3)}
            row["calendar"] = world.calendar()
            for module, cfg in world._scenarios():  # a scenario's own readings (feast.reading)
                if hasattr(module, "reading"):
                    row[module.NAME] = module.reading(world, cfg)
            if first_generation is None:
                first_generation = (row.get("generation_max", 0), now)
            elif now - first_generation[1] > 60.0:  # generations a wall hour, over this process
                row["wall"]["generations_an_hour"] = round(
                    (row.get("generation_max", 0) - first_generation[0]) * 3600.0 / (now - first_generation[1]), 2)
                row["wall"]["world_days_an_hour"] = round(
                    (world.tick - first_tick) * dt / world.calendar()["day_seconds"] * 3600.0 / (now - began), 2)
            last = now
            if frames is not None and brain_reads > 0 and world.tick % max(1, round(brain_reads / dt)) == 0:
                read_brains(sim, frames)
            if frames is not None:
                pending_rows.append(row)
                frames.note(speed=row["wall"]["world_seconds_a_second"], alive=row["alive"], seconds=row["seconds"])
            log.write(json.dumps(row) + "\n")
            log.flush()
            rows += 1
            if not quiet and rows % 6 == 0:
                print(f"t={row['seconds']:8.0f}s alive={row['alive']:3d} "
                      f"gen={row.get('generation', 0):5.2f} births={row['counts']['births']:2d} "
                      f"x{row['wall']['world_seconds_a_second']:.1f}", flush=True)
            if (checkpoint_wall <= 0 and (world.tick // row_moments) % save_rows == 0) or (
                    checkpoint_wall > 0 and (world.tick - saved_at[0]) * dt >= checkpoint - 1e-6
                    and now - saved_at[1] >= checkpoint_wall):
                saved_at = (world.tick, now)
                path = save(sim, out, keep, wall + now - began)
                if frames is not None:
                    frames.checkpoint(int(world.tick), path)
    if not handed:
        path = save(sim, out, keep, wall + time.perf_counter() - began)
        if frames is not None:
            frames.checkpoint(int(world.tick), path)
    if frames is not None:
        frames.close(done=not handed, note={"stopped": True} if control is not None and control.stop else None)
    log.close()
    took = time.perf_counter() - began
    return {"world_seconds": world.tick * dt, "wall_seconds": took, "animal_moments": lived,
            "alive": int(world.alive.sum())}


def live(world: World, out: Path) -> None:
    """The run as a page draws it, a few times a minute: every animal's place and look."""
    alive = np.flatnonzero(world.alive)
    view = {"tick": int(world.tick), "seconds": float(world.tick * world.rules.dt),
            "light": world.light(), "ripe": (world.plant_ripe_at <= world.tick).astype(int).tolist(),
            "poison": world.poison.tolist(),
            "meat": np.stack([world.meat_x, world.meat_y, world.meat_energy], axis=1).round(2).tolist(),
            "animals": [{"uid": int(world.uid[s]), "x": round(float(world.x[s]), 2),
                         "y": round(float(world.y[s]), 2), "heading": round(float(world.heading[s]), 2),
                         "size": round(float(world.gene("size", s)), 2),
                         "hue": round(float(world.gene("hue", s)), 3), "mind": int(world.mind[s]),
                         "energy": round(float(world.energy[s] / world.store(s)), 2),
                         "family": int(world.family[s]), "generation": int(world.generation[s]),
                         "age": round(float((world.tick - world.born[s]) * world.rules.dt), 1),
                         "calling": int(world.calling[s, max(0, min(int(world.call_at[s]), 3))]) if world.calling[s, 0] >= 0 else -1,
                         "call": [int(n) for n in world.calling[s] if n >= 0] if world.calling[s, 0] >= 0 else None,
                         "holding": int(world.item_kind[world.holding[s]]) if world.holding[s] >= 0 else -1,
                         "mating": bool(world.mate[s] >= 0),
                         "sick": bool(world.sick_until[s] > world.tick), "eyes": [], "mode": ""} for s in alive],
            "items": np.stack([world.item_kind, world.item_x, world.item_y, world.item_hue,
                               world.item_by >= 0], axis=1).round(3).tolist()}
    path = out / "live.json"
    path.with_suffix(".partial").write_text(json.dumps(view))
    os.replace(path.with_suffix(".partial"), path)


def save(sim: Sim, out: Path, keep: int, wall: float = 0.0) -> Path:
    path = sim.save(out / f"checkpoint-{sim.world.tick:09d}.wild", note={"wall_seconds": round(wall, 2)})
    shutil.copyfile(path, out / "latest.partial")
    os.replace(out / "latest.partial", out / "latest.wild")
    old = sorted(out.glob("checkpoint-*.wild"))
    for stale in old[:-max(1, keep)]:
        stale.unlink()
    return path


ROOT = Path(__file__).resolve().parents[1]


def founders_brain(path: str | None) -> tuple[list[bytes], dict[str, float]]:
    """The founders' starting brain and the genes its shape fixes (from its evidence file)."""
    if path == "none":
        return [], {}
    chosen = Path(path) if path else ROOT / "instincts" / "forager-calibrated.npz"
    if not chosen.exists():
        if path:
            raise SystemExit(f"no starting brain at {chosen}")
        return [], {}
    record = ROOT / "evidence" / f"instinct-{chosen.stem}.json"
    if not record.exists():  # a brain under study, its record beside it
        record = chosen.with_suffix(".json")
    fixed = json.loads(record.read_text())["fixed_genes"] if record.exists() else {}
    return [chosen.read_bytes()], fixed


def hunters_brain(instincts: list[bytes], rules: Any, path: str | None = None) -> list[bytes]:
    """Where two species live (``rules.hunters``): the grazers' starting brain first, then the
    hunters' (``path``, else instincts/hunter.npz); where the hunters have none, they start from
    the grazers' (each newborn's line is its species, ``sim.requests``)."""
    if not instincts or int(getattr(rules, "hunters", 0) or 0) <= 0:
        return instincts
    chosen = Path(path) if path else ROOT / "instincts" / "hunter.npz"
    if not chosen.is_absolute():
        chosen = ROOT / chosen
    if not chosen.exists():
        import warnings

        warnings.warn(f"no hunters' starting brain at {chosen}: the hunters start from the grazers'",
                      stacklevel=2)
        return instincts
    return [instincts[0], chosen.read_bytes()]


def main() -> None:
    from . import cast_numba

    cast_numba.install()  # the eyes' rays in compiled loops, to the bit
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--hours", type=float, default=None, help="wall-clock hours to run")
    parser.add_argument("--world-seconds", type=float, default=None,
                        help="the world's own time at which the run ends")
    parser.add_argument("--out", required=True)
    parser.add_argument("--resume", default=None, help="a checkpoint to go on from")
    parser.add_argument("--workers", "--threads", type=int, default=6,
                        help="brain processes, one thread each")
    parser.add_argument("--brains", choices=("python", "core"), default=None,
                        help="where the minds live: --workers processes of the library's Python, "
                             "or the native core in this process on --workers threads (default: "
                             "the environment's WILD_BRAINS, else python)")
    parser.add_argument("--every", type=float, default=10.0, help="world seconds a metrics row")
    parser.add_argument("--checkpoint", type=float, default=300.0,
                        help="world seconds between checkpoints")
    parser.add_argument("--keep", type=int, default=2, help="checkpoints kept")
    parser.add_argument("--rules", default=None, help='rules as JSON, e.g. \'{"cap": 30}\'')
    parser.add_argument("--config", default=None, help="a config file (JSON) of the run")
    parser.add_argument("--instinct", default=None,
                        help="the founders' starting brain (default: instincts/forager-calibrated.npz)")
    parser.add_argument("--quiet", action="store_true")
    parser.add_argument("--engine", choices=("python", "rust"), default="python",
                        help="python: the world in Python, minds in workers; rust: the world and the "
                             "minds in the core crate (built with --features spine), --workers its threads")
    parser.add_argument("--open-ended", action="store_true", help="run until stopped")
    parser.add_argument("--slots", default=None,
                        help="a JSON file of species slots the world starts from (wild.slots): a list of "
                             '{"generated": true, "name", "hue"} or {"file": "x.species", "name", "hue", '
                             '"founders"}, each file beside the JSON')
    parser.add_argument("--frames", type=float, default=0.0,
                        help="the page's frames a world second written for a player (frames/); 0: none")
    parser.add_argument("--chunk", type=float, default=10.0, help="world seconds a chunk of frames")
    parser.add_argument("--brain-reads", type=float, default=0.0,
                        help="with --frames: world seconds between readings of every animal's brain beside a frame "
                             "(a multiple of --every; 0: none)")
    parser.add_argument("--publish", default=None, help="an S3 prefix the frames and checkpoints go to as written")
    parser.add_argument("--control", default=None,
                        help="a file of the speed asked for and a stop ({\"speed\": 2, \"stop\": false}), read as the run goes")
    parser.add_argument("--checkpoint-wall", type=float, default=0.0,
                        help="wall seconds at least between two checkpoints (besides --checkpoint world seconds)")
    parser.add_argument("--frames-window", type=int, default=0, help="the newest chunks of frames kept (0: all)")
    parser.add_argument("--checkpoints-kept", type=int, default=0,
                        help="the newest checkpoints kept in the frame log and S3 (0: all)")
    args = parser.parse_args()
    if args.hours is None and args.world_seconds is None and not args.open_ended:
        raise SystemExit("give --hours, --world-seconds or --open-ended")
    out = Path(args.out)
    wall = 0.0
    if args.resume:
        from .sim import read_checkpoint

        wall = float(read_checkpoint(args.resume)[2].get("note", {}).get("wall_seconds", 0.0))
        if args.engine == "rust":
            from .rust_engine import load_rust

            sim = load_rust(args.resume, threads=args.workers)
        else:
            sim = Sim.load(args.resume, workers=args.workers, brains=args.brains)
        changed = {**read_config(args.config).get("rules", {}),
                   **(json.loads(args.rules) if args.rules else {})}
        for name, value in changed.items():  # a branch: the same animals in a changed world
            if not hasattr(sim.world.rules, name):
                raise SystemExit(f"no rule named {name}")
            setattr(sim.world.rules, name, tuple(value) if isinstance(value, list) else value)
        if "plant_poison" in changed:
            sim.world.poison = np.array(sim.world.rules.plant_poison, dtype=np.float64)
        out.mkdir(parents=True, exist_ok=True)
        if not (out / "run.json").exists():
            (out / "run.json").write_text(json.dumps(
                {"seed": sim.world.seed, "rules": sim.world.rules.to_dict(),
                 "workers": args.workers, "resumed_from": str(args.resume), "changed": changed},
                indent=1))
    else:
        config = read_config(args.config)
        rules = build_rules(args, config)
        instincts, fixed = founders_brain(args.instinct or config.get("instinct"))
        instincts = hunters_brain(instincts, rules, config.get("hunter_instinct"))
        if fixed:
            rules.fixed = {**fixed, **rules.fixed}
        parts = tuple(config["parts"]) if config.get("parts") else None
        entries: dict[int, bytes] = {}
        if args.slots:  # the world from species slots: the preset's founders and species files
            world, entries = slotted(rules, args.seed, Path(args.slots), instincts)
        else:
            world = World(rules, seed=args.seed)
        if args.engine == "rust":
            from .rust_engine import rust_sim

            sim = rust_sim(world, threads=args.workers, parts=parts, instincts=instincts)
        else:
            sim = Sim(world, workers=args.workers, parts=parts, instincts=instincts, brains=args.brains)
        if entries:  # the species files' minds, under the uids their animals hold
            from . import cores

            sim.minds.load({u: cores.with_who(world, u, c) for u, c in entries.items()}, entries)
        out.mkdir(parents=True, exist_ok=True)
        (out / "run.json").write_text(json.dumps(
            {"seed": args.seed, "rules": sim.world.rules.to_dict(), "workers": args.workers,
             "config": args.config, "instinct": args.instinct or config.get("instinct")},
            indent=1))
    frames = None
    if args.frames > 0:
        from .framelog import FrameLog

        dt = sim.world.rules.dt
        publish = None
        if args.publish:  # (AWS: wild.s3publish)
            from .s3publish import S3Publisher

            publish = S3Publisher(args.publish)
        frames = FrameLog(out, dt, max(1, round(1.0 / (args.frames * dt))), args.chunk, publish,
                          window=args.frames_window, keep_checkpoints=args.checkpoints_kept)
        if args.resume and frames.index["chunks"]:  # a run going on from its checkpoint: its frames from there
            frames.resume_at(int(sim.world.tick))
    try:
        result = run(sim, out, hours=args.hours, world_seconds=args.world_seconds,
                     every=args.every, checkpoint=args.checkpoint,
                     keep=(args.checkpoints_kept or 10**9) if frames is not None else args.keep,  # a player continues from any checkpoint
                     quiet=args.quiet, wall=wall, signals=Signals(), frames=frames,
                     control=Control(args.control) if args.control else None, checkpoint_wall=args.checkpoint_wall,
                     brain_reads=args.brain_reads)
    finally:
        sim.close()
        if frames is not None and frames.publish is not None:
            frames.publish.close()
    result["speed_x_real_time"] = result["world_seconds"] and round(
        result["animal_moments"] * sim.world.rules.dt / max(result["wall_seconds"], 1e-9)
        / max(1, 1), 2)
    if getattr(sim, "times", None):
        result["crate_seconds"] = {k: round(v, 2) for k, v in sim.times.items()}
    print(json.dumps(result))


if __name__ == "__main__":
    main()
