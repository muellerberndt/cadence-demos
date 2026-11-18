"""The Wildlife compute server: worlds that keep running while nobody watches, on a machine of your
own (any cloud, a home computer), played in the Wildlife page as a stream.

    python worldserver.py [--data /data] [--port 8851] [--worlds 4] [--threads 0] [--origins *]
    python worldserver.py rotate-key [--data /data]      a new access key (in use at once)
    python worldserver.py show-key [--data /data]        the access key

Each world is a headless run of its own (``wild.evolve`` with the Rust engine), one process a world:
it writes its frame log (``frames/``: chunks of ten world seconds, the newest two world hours kept)
and a checkpoint every three world minutes and a wall minute at least (the newest three kept) under
``<data>/worlds/<world>/``. The page asks for them over HTTP and plays them; its speed buttons set
the speed a world keeps to (1x to as fast as the machine goes). ``--worlds`` worlds run at once,
each on ``--threads`` threads (0: the machine's cores shared among them); a world started while all
are busy waits for a free slot.

A paused world writes its checkpoint and its process ends: it holds no CPU and no memory until it
is resumed, from that checkpoint, its frame log continued. On SIGTERM (``docker stop``) every world
writes its checkpoint and its process ends before the server does; when the server starts again,
every world that was running goes on from its newest checkpoint.

Every request but ``/health`` carries the access key: ``Authorization: Bearer <key>``, or
``?key=`` in a file's address (``?token=`` as well). The key is ``$WILD_KEY`` (or ``$WILD_TOKEN``),
else one made at the first start and kept in ``<data>/key``; the server prints it at its start.
``rotate-key`` writes a new one, which the running server takes at its next request.

The API (DEPLOY.md has examples):
    GET    /health                         no key: the version, the machine, the worlds running
    GET    /status                         the server, its world processes, stray processes, disk
    GET    /worlds                         the worlds, the speeds, the slots, the scenarios
    POST   /worlds {"preset", "name", "seed", "speed", "rules", "slots"}   a new world
    POST   /worlds/import?name=N&speed=S   a new world from a population file (the body)
    GET    /worlds/<w>                     its row
    POST   /worlds/<w>/speed {"speed"}     1, 2, 5, 10, 20, or 0 (as fast as it goes)
    POST   /worlds/<w>/pause | /stop       checkpoint, then its process ends
    POST   /worlds/<w>/resume              on from its newest checkpoint
    POST   /worlds/<w>/delete, DELETE /worlds/<w>   its process ended, its files removed
    POST   /worlds/<w>/species {"n", "clade", "name", "hue", "seed"}   a species from its checkpoint
    POST   /worlds/<w>/rename {"lineage", "name"}   a lineage named anew while it runs
    GET    /worlds/<w>/export              its newest checkpoint (a population file)
    GET    /worlds/<w>/frames/index.json | opening.json | cNNNNNN.z, /worlds/<w>/checkpoint-N.wild
    GET    /species, POST /species (a .species file), GET /species/<id>,
    POST   /species/<id>/rename {"name"}, POST /species/<id>/delete

Species slots, a lineage's rename and a species saved from a world need the library's parts for them;
``/health`` names those the image has (``features``), and a call that needs a missing one answers 501.
The server hands them on as: ``wild.evolve --slots <world>/slots.json`` (the page's slots, each
species file written beside it, named by ``file``), ``"rename": {"<lineage>": name}`` in the
world's ``control.json``, and ``python -m wild.species export CHECKPOINT --out F --n N [--clade C]
[--lineage K] --name NAME --hue H --seed S``.
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import os
import platform
import re
import secrets
import shutil
import signal
import subprocess
import sys
import threading
import time
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs

VERSION = "1.0.0"
ROOT = Path(__file__).resolve().parent.parent  # the demo's folder: wild/ (the library), configs/
SPEEDS = (1.0, 2.0, 5.0, 10.0, 20.0, 0.0)
ENDED = ("done", "failed")
HELD = ("paused", "done", "failed")  # no process
NAME = re.compile(r"[\w.+-]+")
MAX_BODY = int(os.environ.get("WILD_MAX_UPLOAD_MB", "512")) * 2**20


def features() -> dict[str, bool]:
    """What this image's library can do beyond plain worlds (newer library parts, found by name)."""
    try:
        evolve = (ROOT / "wild" / "evolve.py").read_text()
    except OSError:
        evolve = ""
    species = ROOT / "wild" / "species.py"
    return {"slots": (ROOT / "wild" / "slots.py").exists() and "--slots" in evolve,
            "species_export": species.exists() and "__main__" in species.read_text(),
            "rename": '"rename"' in evolve}


# -- the access key ----------------------------------------------------------------------------------

class Key:
    """The access key: ``$WILD_KEY`` (or ``$WILD_TOKEN``), else ``<data>/key``, read again whenever
    the file changes (``rotate-key``)."""

    def __init__(self, data: Path) -> None:
        self.env = os.environ.get("WILD_KEY") or os.environ.get("WILD_TOKEN") or ""
        self.path = data / "key"
        self.stamp: int | None = None
        self.value = self.env
        if not self.env:
            old = data / "token"  # (an older server kept it there)
            if not self.path.exists() and old.exists():
                write_key(self.path, old.read_text().strip())
            if not self.path.exists() or os.environ.get("WILD_ROTATE_KEY", "") not in ("", "0"):
                write_key(self.path, secrets.token_urlsafe(24))
            self.read()

    def read(self) -> str:
        if self.env:
            return self.env
        try:
            stamp = self.path.stat().st_mtime_ns
            if stamp != self.stamp:
                self.value, self.stamp = self.path.read_text().strip(), stamp
        except OSError:
            pass
        return self.value

    def ok(self, got: str) -> bool:
        key = self.read()
        return bool(got) and bool(key) and secrets.compare_digest(got.encode(), key.encode())


def write_key(path: Path, value: str) -> None:
    part = path.with_suffix(".partial")
    part.write_text(value + "\n")
    part.chmod(0o600)
    part.replace(path)


# -- processes (read from /proc; elsewhere, as on a Mac, none are listed) ---------------------------

TICK = os.sysconf("SC_CLK_TCK") if hasattr(os, "sysconf") else 100
PAGE = os.sysconf("SC_PAGE_SIZE") if hasattr(os, "sysconf") else 4096


def proc(pid: int) -> dict[str, Any] | None:
    try:
        raw = Path(f"/proc/{pid}/stat").read_text()
    except OSError:
        return None
    head, _, rest = raw.rpartition(")")
    f = rest.split()
    return {"pid": pid, "name": head.partition("(")[2], "state": f[0], "ppid": int(f[1]),
            "cpu_seconds": (int(f[11]) + int(f[12])) / TICK, "threads": int(f[17]), "rss_mb": round(int(f[21]) * PAGE / 2**20, 1)}


def all_procs() -> list[dict[str, Any]]:
    out = []
    for d in Path("/proc").glob("[0-9]*") if Path("/proc").is_dir() else []:
        p = proc(int(d.name))
        if p is not None:
            try:
                p["cmd"] = Path(f"/proc/{d.name}/cmdline").read_bytes().replace(b"\0", b" ").decode(errors="replace").strip()[:160]
            except OSError:
                p["cmd"] = ""
            out.append(p)
    return out


class Server:
    def __init__(self, data: Path, worlds: int, threads: int) -> None:
        self.data = data
        self.dir = data / "worlds"
        self.dir.mkdir(parents=True, exist_ok=True)
        self.lib = data / "species"
        self.lib.mkdir(parents=True, exist_ok=True)
        self.slots = max(1, worlds)
        self.cores = os.cpu_count() or 4
        self.threads = threads if threads > 0 else max(1, self.cores // self.slots)
        self.lock = threading.RLock()
        self.procs: dict[str, subprocess.Popen] = {}
        self.began: dict[str, float] = {}  # a world's process: when it started (wall)
        self.asked_end: dict[str, float] = {}  # a pause asked: when (its process is ended if it lingers)
        self.cpu: dict[int, tuple[float, float]] = {}  # pid: (cpu seconds, wall) at the last look
        self.cpu_percent: dict[int, float] = {}
        self.registry = data / "worlds.json"
        self.closing = False
        self.started = time.time()
        self.warm: subprocess.Popen | None = None
        self.features = features()

    # -- the registry -------------------------------------------------------------------------------

    def worlds(self) -> dict[str, dict[str, Any]]:
        try:
            return json.loads(self.registry.read_text())
        except (OSError, ValueError):
            return {}

    def _write(self, reg: dict[str, Any]) -> None:
        part = self.registry.with_suffix(".partial")
        part.write_text(json.dumps(reg, indent=1))
        part.replace(self.registry)

    def note(self, key: str, /, **values: Any) -> dict[str, Any]:
        with self.lock:
            reg = self.worlds()
            reg[key] = {**reg.get(key, {}), **values}
            self._write(reg)
            return reg[key]

    def forget(self, key: str) -> None:
        with self.lock:
            reg = self.worlds()
            reg.pop(key, None)
            self._write(reg)

    def get(self, world: str) -> dict[str, Any]:
        w = self.worlds().get(world) if NAME.fullmatch(world) else None
        if w is None or w.get("deleted"):
            raise KeyError(world)
        return w

    # -- worlds -------------------------------------------------------------------------------------

    def check_rules(self, rules: dict[str, Any]) -> None:
        try:
            sys.path.insert(0, str(ROOT))
            from wild.world import Rules  # the library's own names
        except Exception:  # noqa: BLE001 - without the library the run itself says what is wrong
            return
        finally:
            sys.path.remove(str(ROOT))
        unknown = sorted(k for k in rules if not hasattr(Rules, k) and k not in Rules.__dataclass_fields__)
        if unknown:
            raise ValueError(f"no rule named {', '.join(unknown)}")

    def new(self, preset: str, file: bytes | None = None, name: str = "", rules: dict[str, Any] | None = None,
            seed: int | None = None, speed: float = 1.0, slots: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        if not NAME.fullmatch(preset) or not (ROOT / "configs" / f"{preset}.json").exists():
            raise ValueError(f"no scenario {preset}")
        speed = self.check_speed(speed)
        if rules:
            self.check_rules(rules)
        if slots and not self.features["slots"]:
            if len(slots) == 1 and slots[0].get("generated"):  # one new species: the preset's own founders
                name = name or str(slots[0].get("name") or "")
                slots = None
            else:
                raise NotImplementedError("this server has no species slots yet (its image's library is older)")
        world = f"w-{time.strftime('%Y%m%d-%H%M%S')}-{preset}-{secrets.token_hex(3)}"
        while world in self.worlds() or (self.dir / world).exists():
            world = f"w-{time.strftime('%Y%m%d-%H%M%S')}-{preset}-{secrets.token_hex(3)}"
        out = self.dir / world
        (out / "frames").mkdir(parents=True, exist_ok=True)
        if file is not None:
            (out / "start.wild").write_bytes(file)
        if rules:  # a scenario the visitor changed: its rules over the preset's
            (out / "rules.json").write_text(json.dumps(rules))
        if slots:
            kept = []
            for k, s in enumerate(slots):
                s = dict(s)
                if s.get("species"):
                    path = out / f"slot-{k}.species"
                    path.write_bytes(base64.b64decode(s.pop("species")))
                    s["file"] = path.name  # (read beside slots.json)
                kept.append(s)
            (out / "slots.json").write_text(json.dumps(kept))
        self.control(world, speed=speed, stop=False)
        self.note(world, world=world, preset=preset, name=name or preset, created=time.time(), speed=speed,
                  state="waiting", file=file is not None, rules=bool(rules), slots=bool(slots), wall=0.0,
                  seed=int(seed) if seed is not None else 1 + secrets.randbelow(10**6))
        self.step()
        return self.status(world)

    def control(self, world: str, **change: Any) -> None:
        path = self.dir / world / "control.json"
        try:
            now = json.loads(path.read_text())
        except (OSError, ValueError):
            now = {"speed": 1.0, "stop": False}
        now.update(change)
        part = path.with_suffix(".partial")
        part.write_text(json.dumps(now))
        part.replace(path)

    def latest(self, world: str) -> Path | None:
        found = sorted((self.dir / world).glob("checkpoint-*.wild"))
        return found[-1] if found else None

    def launch(self, world: str, w: dict[str, Any]) -> None:
        out = self.dir / world
        args = [sys.executable, "-m", "wild.evolve", "--engine", "rust", "--workers", str(self.threads),
                "--frames", "5", "--chunk", "10", "--checkpoint", "180", "--checkpoint-wall", "60",
                "--every", "10", "--frames-window", "720", "--checkpoints-kept", "3", "--open-ended",
                "--control", str(out / "control.json"), "--out", str(out), "--quiet"]
        resume = self.latest(world)
        if resume is not None:  # going on (resumed, or after a restart): from its newest checkpoint
            args += ["--resume", str(resume)]
        elif w.get("file"):
            args += ["--resume", str(out / "start.wild")]
        else:  # from its start (again, where it stopped before its first checkpoint): its frames anew
            shutil.rmtree(out / "frames", ignore_errors=True)
            args += ["--seed", str(int(w.get("seed") or 1)),
                     "--config", str(ROOT / "configs" / f"{w['preset']}.json")]
            if (out / "rules.json").exists():
                args += ["--rules", (out / "rules.json").read_text()]
            if (out / "slots.json").exists():
                args += ["--slots", str(out / "slots.json")]
        self.control(world, stop=False)
        env = {**os.environ, "RAYON_NUM_THREADS": str(self.threads)}
        with (out / "run.log").open("ab") as log:
            self.procs[world] = subprocess.Popen(args, cwd=str(ROOT), stdout=log, stderr=subprocess.STDOUT, env=env,
                                                 stdin=subprocess.DEVNULL)
        self.began[world] = time.time()
        self.note(world, state="running", started=time.time(), resumed=resume is not None, pid=self.procs[world].pid)

    def step(self) -> None:
        """Worlds that ended reaped, lingering ones ended, waiting ones started while a slot is free."""
        with self.lock:
            if self.closing:
                return
            if self.warm is not None and self.warm.poll() is not None:
                self.warm = None
                shutil.rmtree(self.data / ".warmup", ignore_errors=True)
            for world, p in list(self.procs.items()):
                code = p.poll()
                if code is None:
                    asked = self.asked_end.get(world)
                    if asked is not None and time.time() - asked > 180:  # a pause the run did not answer
                        p.terminate()
                    if asked is not None and time.time() - asked > 240:
                        p.kill()
                    continue
                del self.procs[world]
                self.asked_end.pop(world, None)
                self.cpu.pop(p.pid, None)
                self.cpu_percent.pop(p.pid, None)
                ran = time.time() - self.began.pop(world, time.time())
                w = self.worlds().get(world)
                if w is None:
                    continue
                if w.get("deleted"):
                    shutil.rmtree(self.dir / world, ignore_errors=True)
                    self.forget(world)
                    continue
                state = "paused" if w.get("state") == "pausing" else "done" if code == 0 else "failed"
                self.note(world, state=state, code=code, pid=None, wall=float(w.get("wall") or 0.0) + ran,
                          paused_at=time.time() if state == "paused" else None)
            for world, w in sorted(self.worlds().items(), key=lambda kv: kv[1].get("created", 0)):
                if len(self.procs) >= self.slots:
                    break
                if world not in self.procs and w.get("state") in ("waiting", "running") and not w.get("deleted"):
                    self.launch(world, w)
            self.look()

    def look(self) -> None:
        """Each world process's CPU since the last look."""
        now = time.time()
        for p in self.procs.values():
            got = proc(p.pid)
            if got is None:
                continue
            was = self.cpu.get(p.pid)
            if was is not None and now > was[1]:
                self.cpu_percent[p.pid] = round(100.0 * (got["cpu_seconds"] - was[0]) / (now - was[1]), 1)
            self.cpu[p.pid] = (got["cpu_seconds"], now)

    def shutdown(self, *_: Any) -> None:
        """The container stops: every world writes its checkpoint (SIGTERM), its process ends, and
        then the server ends. The worlds keep their state, so they go on at the next start."""
        with self.lock:
            self.closing = True
            if self.warm is not None:
                self.warm.kill()
                self.warm.wait()
            for p in self.procs.values():
                p.terminate()
            ends = time.time() + float(os.environ.get("WILD_STOP_SECONDS", "50"))
            for world, p in self.procs.items():
                try:
                    p.wait(timeout=max(0.1, ends - time.time()))
                except subprocess.TimeoutExpired:
                    p.kill()
                    p.wait()
                w = self.worlds().get(world, {})
                if w.get("deleted"):
                    shutil.rmtree(self.dir / world, ignore_errors=True)
                    self.forget(world)
                elif w.get("state") == "pausing":
                    self.note(world, state="paused", pid=None, paused_at=time.time())
                else:
                    self.note(world, pid=None, wall=float(w.get("wall") or 0.0) + time.time() - self.began.get(world, time.time()))
            print(f"stopped: {len(self.procs)} world process(es) ended, each with its checkpoint", flush=True)
        os._exit(0)

    def warm_up(self) -> None:
        """A first start (no compiled kernels in the cache yet): a short world compiles them in the
        background, so the first world a visitor starts plays within seconds."""
        cache = Path(os.environ.get("NUMBA_CACHE_DIR", "")) if os.environ.get("NUMBA_CACHE_DIR") else None
        if os.environ.get("WILD_WARMUP", "1") == "0" or cache is None or any(cache.glob("wild_*")):
            return
        out = self.data / ".warmup"
        shutil.rmtree(out, ignore_errors=True)
        args = [sys.executable, "-m", "wild.evolve", "--engine", "rust", "--workers", "2", "--frames", "5", "--chunk", "10",
                "--world-seconds", "10", "--every", "10", "--out", str(out), "--quiet", "--seed", "1",
                "--config", str(ROOT / "configs" / "default.json")]
        self.warm = subprocess.Popen(args, cwd=str(ROOT), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                     stdin=subprocess.DEVNULL, env={**os.environ, "RAYON_NUM_THREADS": "2"})
        print("first start: compiling the world's kernels in the background (under a minute)", flush=True)

    def run(self) -> None:
        while True:
            try:
                self.step()
            except Exception as error:  # noqa: BLE001 - the server outlives a failed look
                print(f"worlds: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
            time.sleep(1)

    def check_speed(self, value: Any) -> float:
        value = float(value or 0.0)
        if value not in SPEEDS:
            raise ValueError(f"speeds: {SPEEDS} (0: as fast as the machine goes)")
        return value

    def speed(self, world: str, value: Any) -> dict[str, Any]:
        self.get(world)
        value = self.check_speed(value)
        self.control(world, speed=value)
        self.note(world, speed=value)
        return self.status(world)

    def pause(self, world: str) -> dict[str, Any]:
        """The world writes its checkpoint and its process ends; it waits, using no CPU, to be resumed."""
        with self.lock:
            w = self.get(world)
            if w.get("state") == "waiting" or (w.get("state") == "running" and world not in self.procs):
                self.note(world, state="paused", paused_at=time.time())
            elif w.get("state") == "running":
                self.control(world, stop=True)
                self.asked_end[world] = time.time()
                self.note(world, state="pausing")
        return self.status(world)

    def resume(self, world: str) -> dict[str, Any]:
        """A paused world goes on from its newest checkpoint (when a slot is free)."""
        with self.lock:
            w = self.get(world)
            if w.get("state") in ("paused", "stopped", "stopping", "pausing") and world not in self.procs:
                self.control(world, stop=False)
                self.note(world, state="waiting", paused_at=None)
                self.step()
        return self.status(world)

    def delete(self, world: str) -> dict[str, Any]:
        """Its process ended at once (no checkpoint: the world is gone) and its files removed."""
        with self.lock:
            self.get(world)
            p = self.procs.pop(world, None)
            if p is not None:
                p.kill()
                try:
                    p.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    self.note(world, deleted=True)  # removed once its process has ended
                    self.procs[world] = p
                    return {"world": world, "deleted": True}
                self.cpu.pop(p.pid, None)
                self.cpu_percent.pop(p.pid, None)
            self.began.pop(world, None)
            self.asked_end.pop(world, None)
            shutil.rmtree(self.dir / world, ignore_errors=True)
            self.forget(world)
        return {"world": world, "deleted": True}

    def rename(self, world: str, lineage: Any, name: str) -> dict[str, Any]:
        self.get(world)
        if not self.features["rename"]:
            raise NotImplementedError("this server cannot rename a lineage yet (its image's library is older)")
        try:
            names = dict(json.loads((self.dir / world / "control.json").read_text()).get("rename") or {})
        except (OSError, ValueError):
            names = {}
        names[str(int(lineage))] = str(name)[:24]
        self.control(world, rename=names)
        return self.status(world)

    def save_species(self, world: str, p: dict[str, Any]) -> dict[str, Any]:
        self.get(world)
        if not self.features["species_export"]:
            raise NotImplementedError("this server cannot save a species yet (its image's library is older)")
        found = self.latest(world)
        if found is None:
            raise FileNotFoundError("the world has written no checkpoint yet (one comes every three world minutes)")
        part = self.lib / f".new-{secrets.token_hex(4)}.species"
        args = [sys.executable, "-m", "wild.species", "export", str(found), "--out", str(part),
                "--n", str(int(p.get("n") or 20)), "--name", str(p.get("name") or "Species")[:24],
                "--hue", str(float(p.get("hue") if p.get("hue") is not None else 0.5)), "--seed", str(int(p.get("seed") or 0))]
        if p.get("clade") is not None:
            args += ["--clade", str(int(p["clade"]))]
        if p.get("lineage") is not None:
            args += ["--lineage", str(int(p["lineage"]))]
        done = subprocess.run(args, cwd=str(ROOT), capture_output=True, text=True, timeout=600)
        if done.returncode != 0 or not part.exists():
            part.unlink(missing_ok=True)
            raise ValueError(f"the species could not be written: {(done.stderr or done.stdout).strip()[-400:]}")
        try:
            return self.add_species(part.read_bytes())
        finally:
            part.unlink(missing_ok=True)

    def proc_rows(self) -> list[dict[str, Any]]:
        out = []
        for world, p in self.procs.items():
            got = proc(p.pid) or {"pid": p.pid}
            out.append({"world": world, **{k: got.get(k) for k in ("pid", "threads", "rss_mb", "cpu_seconds")},
                        "cpu_percent": self.cpu_percent.get(p.pid)})
        return out

    def strays(self) -> list[dict[str, Any]]:
        """Processes in this container that are neither the server, its init, nor a running world's."""
        everything = all_procs()
        if not everything:
            return []
        mine = {os.getpid(), 1} | {p.pid for p in self.procs.values()} | ({self.warm.pid} if self.warm else set())
        kids = {q["pid"] for q in everything if q["ppid"] in mine and "wild.evolve" not in q.get("cmd", "")}
        mine |= kids  # (a request's short helper, as a species export)
        # (ppid 0: a command run from outside, as `docker exec`, is not the server's)
        return [{k: q.get(k) for k in ("pid", "ppid", "name", "state", "cmd")} for q in everything
                if q["state"] == "Z" or (q["pid"] not in mine and q["ppid"] != 0)]

    def status(self, world: str) -> dict[str, Any]:
        w = self.get(world)
        out = self.dir / world
        try:
            index = json.loads((out / "frames" / "index.json").read_text())
        except (OSError, ValueError):
            index = {}
        p = self.procs.get(world)
        wall = float(w.get("wall") or 0.0) + (time.time() - self.began[world] if world in self.began else 0.0)
        running = w.get("state") in ("running", "pausing")
        return {**{k: w.get(k) for k in ("world", "name", "preset", "speed", "state", "created", "seed", "paused_at")},
                "seconds": index.get("seconds"), "alive": index.get("alive"), "runs_at": index.get("speed") if running else None,
                "asked": index.get("asked"), "tick": index.get("tick"), "cost": 0.0,
                "checkpoints": len(index.get("checkpoints", [])), "pid": p.pid if p else None,
                "cpu_percent": self.cpu_percent.get(p.pid) if p else None, "wall_seconds": round(wall, 1),
                "spark": spark(out / "metrics.jsonl")}

    def list(self) -> dict[str, Any]:
        reg = self.worlds()
        rows = [self.status(w) for w in sorted(reg, key=lambda w: -reg[w].get("created", 0)) if not reg[w].get("deleted")]
        presets = sorted(p.stem for p in (ROOT / "configs").glob("*.json"))
        return {"worlds": rows, "slots": self.slots, "threads": self.threads, "speeds": SPEEDS, "presets": presets,
                "server": True, "running": len(self.procs)}

    def health(self) -> dict[str, Any]:
        mem = 0.0
        try:
            mem = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30
        except (ValueError, OSError, AttributeError):
            pass
        return {"ok": True, "wild": "world server", "name": "Wildlife compute server", "version": VERSION,
                "revision": os.environ.get("WILD_REVISION", ""), "cadence": os.environ.get("CADENCE_COMMIT", "")[:8],
                "arch": platform.machine(), "cores": self.cores, "memory_gb": round(mem, 1),
                "worlds_running": len(self.procs), "slots": self.slots, "worlds_at_once": self.slots,
                "threads": self.threads, "features": self.features, "warming_up": self.warm is not None, "uptime_seconds": round(time.time() - self.started)}

    def full_status(self) -> dict[str, Any]:
        counts: dict[str, int] = {}
        for w in self.worlds().values():
            if not w.get("deleted"):
                counts[w.get("state", "?")] = counts.get(w.get("state", "?"), 0) + 1
        disk = shutil.disk_usage(self.data)
        return {**self.health(), "key_ok": True, "processes": self.proc_rows(), "strays": self.strays(),
                "worlds": counts, "disk_free_gb": round(disk.free / 2**30, 1),
                "data_gb": round(sum(f.stat().st_size for f in self.dir.rglob("*") if f.is_file()) / 2**30, 2)}

    def file(self, world: str, path: str) -> tuple[bytes, str]:
        w = self.get(world)
        if path == "export":
            found = self.latest(world)
            if found is None:
                raise FileNotFoundError("the world has written no checkpoint yet (one comes every three world minutes)")
            return found.read_bytes(), re.sub(r"[^\w.+-]+", "-", str(w.get("name") or world)) + ".wild"
        if not re.fullmatch(r"frames/(index|opening)\.json|frames/c\d{6}\.z|checkpoint-\d{9}\.wild", path):
            raise KeyError(path)
        return (self.dir / world / path).read_bytes(), ""

    # -- the species library: <data>/species/<id>.species ------------------------------------------

    def species_entry(self, path: Path) -> dict[str, Any]:
        import hashlib

        data = path.read_bytes()
        meta = species_meta(data)
        sample = meta.get("sample") or []
        return {"id": meta.get("id") or path.stem, "name": meta.get("name"), "hue": meta.get("hue"),
                "origin": meta.get("origin"), "forked_from": meta.get("forked_from"), "ancestry": meta.get("ancestry"),
                "animals": len(sample), "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data),
                "created": path.stat().st_mtime}

    def species(self) -> list[dict[str, Any]]:
        rows = []
        for path in sorted(self.lib.glob("*.species")):
            try:
                rows.append(self.species_entry(path))
            except (OSError, ValueError, KeyError, zipfile.BadZipFile):
                continue
        return sorted(rows, key=lambda r: -r["created"])

    def species_path(self, sid: str) -> Path:
        path = self.lib / f"{sid}.species"
        if not re.fullmatch(r"[0-9a-f]{6,64}", sid) or not path.exists():
            raise KeyError(sid)
        return path

    def add_species(self, data: bytes) -> dict[str, Any]:
        try:
            meta = species_meta(data)
        except (KeyError, ValueError, zipfile.BadZipFile) as error:
            raise ValueError(f"not a species file: {error}") from error
        sid = str(meta.get("id") or "")
        if not re.fullmatch(r"[0-9a-f]{6,64}", sid):
            raise ValueError("a species file without an id")
        path = self.lib / f"{sid}.species"
        part = path.with_suffix(".partial")
        part.write_bytes(data)
        part.replace(path)
        return self.species_entry(path)

    def rename_species(self, sid: str, name: str) -> dict[str, Any]:
        path = self.species_path(sid)
        data = path.read_bytes()
        meta = species_meta(data)
        meta["name"] = str(name)[:24]
        out = io.BytesIO()
        with zipfile.ZipFile(io.BytesIO(data)) as z, zipfile.ZipFile(out, "w") as w:
            for info in z.infolist():
                w.writestr(info, json.dumps(meta, indent=1).encode() if info.filename == "species.json" else z.read(info))
        part = path.with_suffix(".partial")
        part.write_bytes(out.getvalue())
        part.replace(path)
        return self.species_entry(path)


def species_meta(data: bytes) -> dict[str, Any]:
    with zipfile.ZipFile(io.BytesIO(bytes(data))) as z:
        return json.loads(z.read("species.json"))


def spark(path: Path, points: int = 60) -> list[int]:
    """The alive count, a value every ten world seconds (a row of metrics.jsonl), the newest ``points``."""
    try:
        with path.open("rb") as f:
            f.seek(0, 2)
            size = f.tell()
            f.seek(max(0, size - 400_000))
            lines = f.read().splitlines()[1 if size > 400_000 else 0:]
    except OSError:
        return []
    out = []
    for line in lines[-points:]:
        try:
            out.append(int(json.loads(line)["alive"]))
        except (ValueError, KeyError, TypeError):
            continue
    return out


def handler(server: Server, key: Key, origins: list[str]) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        server_version = f"wildlife-server/{VERSION}"

        def log_message(self, *args: Any) -> None:
            pass

        def cors(self) -> None:
            origin = self.headers.get("Origin")
            if origin and ("*" in origins or origin in origins):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
                self.send_header("Access-Control-Expose-Headers", "Content-Disposition")
                self.send_header("Access-Control-Max-Age", "600")

        def reply(self, code: int, body: Any, kind: str = "application/json", filename: str = "") -> None:
            data = body if isinstance(body, bytes) else json.dumps(body).encode()
            self.send_response(code)
            self.cors()
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            if filename:
                self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
            self.end_headers()
            self.wfile.write(data)

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self.cors()
            if self.headers.get("Access-Control-Request-Private-Network"):
                self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Content-Length", "0")
            self.end_headers()

        def allowed(self, query: dict[str, str]) -> bool:
            got = self.headers.get("Authorization", "").removeprefix("Bearer ").strip() or query.get("key", "") or query.get("token", "")
            return key.ok(got)

        def body(self) -> bytes:
            length = int(self.headers.get("Content-Length") or 0)
            if length > MAX_BODY:
                raise ValueError(f"the request is larger than {MAX_BODY // 2**20} MB (WILD_MAX_UPLOAD_MB)")
            return self.rfile.read(length) if length else b""

        def handle_one(self, method: str) -> None:
            route, _, qs = self.path.partition("?")
            query = {k: v[0] for k, v in parse_qs(qs).items()}
            route = route.rstrip("/") or "/"
            if route in ("/", "/health"):
                self.reply(200, server.health())
                return
            if not (route == "/status" or route.startswith("/worlds") or route.startswith("/species")):
                self.reply(404, {"error": "no such path"})
                return
            if not self.allowed(query):
                self.reply(401, {"error": "the access key is missing or wrong"})
                return
            what = ""
            try:
                body = self.body()
                p = json.loads(body or b"{}") if not route.endswith("/import") and route != "/species" else {}
                if route == "/status":
                    self.reply(200, server.full_status())
                    return
                if route.startswith("/species"):
                    self.species(method, route.removeprefix("/species").strip("/"), body, p)
                    return
                rest = route.removeprefix("/worlds").strip("/")
                if not rest:
                    if method == "GET":
                        self.reply(200, server.list())
                    elif method == "POST":
                        rules = p.get("rules") if isinstance(p.get("rules"), dict) else p.get("options")
                        self.reply(200, server.new(str(p.get("preset") or "default"), name=str(p.get("name") or ""),
                                                   rules=rules if isinstance(rules, dict) else None, seed=p.get("seed"),
                                                   speed=p.get("speed", 1.0), slots=p.get("slots") or None))
                    else:
                        self.reply(405, {"error": "GET or POST"})
                    return
                if rest == "import" and method == "POST":
                    self.reply(200, server.new(query.get("preset", "default"), file=body, name=query.get("name", ""),
                                               speed=float(query.get("speed", 1.0))))
                    return
                world, _, what = rest.partition("/")
                if method == "DELETE" and not what:
                    self.reply(200, server.delete(world))
                elif not what:
                    self.reply(200, server.status(world))
                elif method == "POST":
                    act = {"speed": lambda: server.speed(world, p.get("speed", 1.0)),
                           "pause": lambda: server.pause(world), "stop": lambda: server.pause(world),
                           "resume": lambda: server.resume(world), "delete": lambda: server.delete(world),
                           "rename": lambda: server.rename(world, p.get("lineage", 0), str(p.get("name") or "")),
                           "species": lambda: server.save_species(world, p)}.get(what)
                    if act is None:
                        self.reply(404, {"error": "no such act"})
                    else:
                        self.reply(200, act())
                else:
                    data, filename = server.file(world, what)
                    self.reply(200, data, "application/json" if what.endswith(".json") else "application/octet-stream", filename)
            except FileNotFoundError as error:
                if what.endswith(".json"):
                    self.reply(200, {"pending": True})
                elif what.endswith(".z"):
                    self.reply(204, b"", "application/octet-stream")
                else:
                    self.reply(409, {"error": str(error)})
            except NotImplementedError as error:
                self.reply(501, {"error": str(error)})
            except KeyError as error:
                self.reply(404, {"error": f"no such world or file: {error}"})
            except (ValueError, TypeError) as error:
                self.reply(400, {"error": str(error)})

        def species(self, method: str, rest: str, body: bytes, p: dict[str, Any]) -> None:
            sid, _, what = rest.partition("/")
            if not sid:
                if method == "GET":
                    self.reply(200, {"species": server.species()})
                elif method == "POST":
                    self.reply(200, server.add_species(body))
                else:
                    self.reply(405, {"error": "GET or POST"})
            elif method == "DELETE" or what == "delete":
                server.species_path(sid).unlink()
                self.reply(200, {"id": sid, "deleted": True})
            elif what == "rename" and method == "POST":
                self.reply(200, server.rename_species(sid, str(json.loads(body or b"{}").get("name") or "")))
            elif not what and method == "GET":
                self.reply(200, server.species_path(sid).read_bytes(), "application/octet-stream", f"{sid}.species")
            else:
                self.reply(404, {"error": "no such act"})

        def do_GET(self) -> None:
            self.handle_one("GET")

        def do_POST(self) -> None:
            self.handle_one("POST")

        def do_DELETE(self) -> None:
            self.handle_one("DELETE")

    return Handler


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("command", nargs="?", default="serve", choices=("serve", "rotate-key", "show-key"))
    ap.add_argument("--data", default=os.environ.get("WILD_DATA", "/data"))
    ap.add_argument("--port", type=int, default=int(os.environ.get("WILD_PORT", "8851")))
    ap.add_argument("--host", default=os.environ.get("WILD_HOST", "0.0.0.0"))
    ap.add_argument("--worlds", type=int, default=int(os.environ.get("WILD_WORLDS", "4")),
                    help="worlds that run at once")
    ap.add_argument("--threads", type=int, default=int(os.environ.get("WILD_THREADS", "0")),
                    help="threads a world (0: the cores shared among the worlds)")
    ap.add_argument("--origins", default=os.environ.get("WILD_ORIGINS", "*"),
                    help="pages allowed to call this server, comma-separated (CORS); * for any")
    ap.add_argument("--url", default=os.environ.get("WILD_URL", ""), help="the address to print (behind a proxy)")
    a = ap.parse_args()
    data = Path(a.data)
    data.mkdir(parents=True, exist_ok=True)
    if a.command == "rotate-key":
        if os.environ.get("WILD_KEY") or os.environ.get("WILD_TOKEN"):
            raise SystemExit("WILD_KEY is set: change it there and restart the server")
        write_key(data / "key", secrets.token_urlsafe(24))
        print(f"new access key: {(data / 'key').read_text().strip()}  (in use at once; the old one no longer works)")
        return
    key = Key(data)
    if a.command == "show-key":
        print(key.read())
        return
    server = Server(data, a.worlds, a.threads)
    for world, w in server.worlds().items():  # a restart: the worlds that ran go on from their checkpoints
        if w.get("state") in ("stopping", "pausing", "stopped"):
            server.note(world, state="paused", pid=None)
        elif w.get("deleted"):
            shutil.rmtree(server.dir / world, ignore_errors=True)
            server.forget(world)
    signal.signal(signal.SIGTERM, server.shutdown)
    signal.signal(signal.SIGINT, server.shutdown)
    server.warm_up()
    threading.Thread(target=server.run, daemon=True).start()
    url = a.url or f"http://localhost:{a.port}"
    print(f"Wildlife compute server {VERSION}: {url}", flush=True)
    print(f"access key: {key.read()}", flush=True)
    print(f"{server.slots} worlds at once, {server.threads} threads each, {server.cores} cores; data in {data}", flush=True)
    httpd = ThreadingHTTPServer((a.host, a.port), handler(server, key, [o.strip() for o in a.origins.split(",")]))
    httpd.daemon_threads = True
    httpd.serve_forever()


if __name__ == "__main__":
    main()
