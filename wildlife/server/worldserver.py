"""The Wildlife compute server: worlds that keep running while nobody watches, on a machine of your
own (any cloud, a home computer), played in the Wildlife page as a stream.

    python worldserver.py [--data /data] [--port 8851] [--worlds 4] [--threads 0] [--origins *]

Each world is a headless run of its own (``wild.evolve`` with the Rust engine): it writes its frame
log (``frames/``: chunks of ten world seconds, the newest two world hours kept) and a checkpoint
every three world minutes and a wall minute at least (the newest three kept) under
``<data>/worlds/<world>/``. The page asks for them over HTTP and plays them; its speed buttons set
the speed a world keeps to (1x to as fast as the machine goes). ``--worlds`` worlds run at once,
each on ``--threads`` threads (0: the machine's cores shared among them); a world started while
all are busy waits for a free one. When the server starts again (a container restarted), every
world that was running goes on from its newest checkpoint, its frame log continued.

Every request carries the access key (``Authorization: Bearer <key>``, or ``?token=`` for a file):
the key is ``$WILD_TOKEN``, else one made at the first start and kept in ``<data>/token``; the
server prints it with its address. ``--origins`` names the pages allowed to call it (CORS).

The API (the same as the page's AWS worlds):
    GET  /worlds                       the worlds, the speeds, the slots
    GET  /health                       no key: the server's name, its cores and memory, worlds at once
    POST /worlds {"preset": P, "rules": {...}, "name": N}   a new world of a scenario (configs/P.json), its rules changed
    POST /worlds/<w>/pause | /resume   a world held at its newest checkpoint (no CPU), and going on
    POST /worlds/import?name=N         a new world from a population file (the request's body)
    GET  /worlds/<w>                   its state
    POST /worlds/<w>/speed {"speed"}   1, 2, 5, 10, 20, or 0 (as fast as it goes)
    POST /worlds/<w>/stop | /delete
    GET  /worlds/<w>/export            its newest checkpoint (a population file)
    GET  /worlds/<w>/frames/index.json | opening.json | cNNNNNN.z
"""
from __future__ import annotations

import argparse
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent  # the demo's folder: wild/ (the library), configs/
SPEEDS = (1.0, 2.0, 5.0, 10.0, 20.0, 0.0)
ENDED = ("stopped", "done", "failed")


class Server:
    def __init__(self, data: Path, worlds: int, threads: int) -> None:
        self.data = data
        self.dir = data / "worlds"
        self.dir.mkdir(parents=True, exist_ok=True)
        self.slots = max(1, worlds)
        cores = os.cpu_count() or 4
        self.threads = threads if threads > 0 else max(1, cores // self.slots)
        self.lock = threading.RLock()
        self.procs: dict[str, subprocess.Popen] = {}
        self.registry = data / "worlds.json"

    # -- the registry -------------------------------------------------------------------------------

    def worlds(self) -> dict[str, dict[str, Any]]:
        try:
            return json.loads(self.registry.read_text())
        except (OSError, ValueError):
            return {}

    def note(self, key: str, /, **values: Any) -> dict[str, Any]:
        with self.lock:
            reg = self.worlds()
            reg[key] = {**reg.get(key, {}), **values}
            part = self.registry.with_suffix(".partial")
            part.write_text(json.dumps(reg, indent=1))
            part.replace(self.registry)
            return reg[key]

    def forget(self, key: str) -> None:
        with self.lock:
            reg = self.worlds()
            reg.pop(key, None)
            part = self.registry.with_suffix(".partial")
            part.write_text(json.dumps(reg, indent=1))
            part.replace(self.registry)

    # -- worlds -------------------------------------------------------------------------------------

    def new(self, preset: str, file: bytes | None = None, name: str = "", rules: dict[str, Any] | None = None) -> dict[str, Any]:
        if not re.fullmatch(r"[\w.+-]+", preset) or not (ROOT / "configs" / f"{preset}.json").exists():
            raise ValueError(f"no scenario {preset}")
        world = f"w-{time.strftime('%Y%m%d-%H%M%S')}-{preset}"
        while world in self.worlds():
            world += "x"
        out = self.dir / world
        (out / "frames").mkdir(parents=True, exist_ok=True)
        if file is not None:
            (out / "start.wild").write_bytes(file)
        self.control(world, speed=1.0, stop=False)
        if rules:  # a scenario the visitor changed: its rules over the preset's
            (out / "rules.json").write_text(json.dumps(rules))
        self.note(world, world=world, preset=preset, name=name or preset, created=time.time(), speed=1.0,
                  state="waiting", file=file is not None, seed=1 + secrets.randbelow(10**6), rules=bool(rules))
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
        if resume is not None:  # going on (after a restart): from its newest checkpoint
            args += ["--resume", str(resume)]
        elif w.get("file"):
            args += ["--resume", str(out / "start.wild")]
        else:  # from its start (again, where it stopped before its first checkpoint): its frames anew
            shutil.rmtree(out / "frames", ignore_errors=True)
            args += ["--seed", str(int(w.get("seed") or 1)),
                     "--config", str(ROOT / "configs" / f"{w['preset']}.json")]
            if (out / "rules.json").exists():
                args += ["--rules", (out / "rules.json").read_text()]
        env = {**os.environ, "RAYON_NUM_THREADS": str(self.threads)}
        log = (out / "run.log").open("ab")
        self.procs[world] = subprocess.Popen(args, cwd=str(ROOT), stdout=log, stderr=subprocess.STDOUT, env=env)
        self.note(world, state="running", started=time.time(), resumed=resume is not None)

    def step(self) -> None:
        """Worlds that ended reaped, waiting ones started while a slot is free."""
        with self.lock:
            for world, p in list(self.procs.items()):
                code = p.poll()
                if code is None:
                    continue
                del self.procs[world]
                try:
                    asked = json.loads((self.dir / world / "control.json").read_text())
                except (OSError, ValueError):
                    asked = {}
                w = self.worlds().get(world)
                if w is None:
                    continue
                if w.get("deleted"):
                    shutil.rmtree(self.dir / world, ignore_errors=True)
                    self.forget(world)
                    continue
                state = "paused" if w.get("state") == "pausing" else "stopped" if asked.get("stop") else "done" if code == 0 else "failed"
                self.note(world, state=state, code=code)
            for world, w in sorted(self.worlds().items(), key=lambda kv: kv[1].get("created", 0)):
                if len(self.procs) >= self.slots:
                    break
                if world not in self.procs and w.get("state") in ("waiting", "running") and not w.get("deleted"):
                    self.launch(world, w)

    def shutdown(self, *_: Any) -> None:
        """The container stops: every world writes its checkpoint (SIGTERM) and the server ends."""
        with self.lock:
            for p in self.procs.values():
                p.terminate()
            ends = time.time() + 25
            for p in self.procs.values():
                try:
                    p.wait(timeout=max(0.1, ends - time.time()))
                except subprocess.TimeoutExpired:
                    p.kill()
        os._exit(0)

    def run(self) -> None:
        while True:
            try:
                self.step()
            except Exception as error:  # noqa: BLE001 - the server outlives a failed look
                print(f"worlds: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
            time.sleep(1)

    def speed(self, world: str, value: float) -> dict[str, Any]:
        value = float(value or 0.0)
        if value not in SPEEDS:
            raise ValueError(f"speeds: {SPEEDS} (0: as fast as the machine goes)")
        self.control(world, speed=value)
        self.note(world, speed=value)
        return self.status(world)

    def stop(self, world: str) -> dict[str, Any]:
        self.control(world, stop=True)
        w = self.worlds().get(world, {})
        if w.get("state") == "waiting":
            self.note(world, state="stopped")
        elif w.get("state") not in ENDED:
            self.note(world, state="stopping")
        return self.status(world)

    def pause(self, world: str) -> dict[str, Any]:
        """The world writes its checkpoint and its run ends; it waits, using no CPU, to be resumed."""
        w = self.worlds().get(world, {})
        if w.get("state") == "waiting":
            self.note(world, state="paused")
        elif w.get("state") == "running":
            self.control(world, stop=True)
            self.note(world, state="pausing")
        return self.status(world)

    def resume(self, world: str) -> dict[str, Any]:
        """A paused world goes on from its newest checkpoint (when a slot is free)."""
        w = self.worlds().get(world, {})
        if w.get("state") in ("paused", "stopped"):
            self.control(world, stop=False)
            self.note(world, state="waiting")
            self.step()
        return self.status(world)

    def hardware(self) -> dict[str, Any]:
        mem = 0.0
        try:
            mem = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 2**30
        except (ValueError, OSError, AttributeError):
            pass
        return {"cores": os.cpu_count() or 0, "memory_gb": round(mem, 1), "worlds_at_once": self.slots, "threads": self.threads}

    def delete(self, world: str) -> dict[str, Any]:
        self.control(world, stop=True)
        with self.lock:
            if world in self.procs:
                self.note(world, deleted=True)  # removed once its run has ended
            else:
                shutil.rmtree(self.dir / world, ignore_errors=True)
                self.forget(world)
        return {"world": world, "deleted": True}

    def status(self, world: str) -> dict[str, Any]:
        w = self.worlds().get(world)
        if w is None:
            raise KeyError(world)
        try:
            index = json.loads((self.dir / world / "frames" / "index.json").read_text())
        except (OSError, ValueError):
            index = {}
        return {**{k: w.get(k) for k in ("world", "name", "preset", "speed", "state", "created")},
                "seconds": index.get("seconds"), "alive": index.get("alive"), "runs_at": index.get("speed"),
                "asked": index.get("asked"), "tick": index.get("tick"), "cost": 0.0,
                "checkpoints": len(index.get("checkpoints", []))}

    def list(self) -> dict[str, Any]:
        reg = self.worlds()
        rows = [self.status(w) for w in sorted(reg, key=lambda w: -reg[w].get("created", 0)) if not reg[w].get("deleted")]
        presets = sorted(p.stem for p in (ROOT / "configs").glob("*.json"))
        return {"worlds": rows, "slots": self.slots, "threads": self.threads, "speeds": SPEEDS, "presets": presets,
                "server": True, "running": len(self.procs)}

    def file(self, world: str, path: str) -> bytes:
        if not re.fullmatch(r"[\w.+-]+", world) or world not in self.worlds():
            raise KeyError(world)
        if path == "export":
            found = self.latest(world)
            if found is None:
                raise FileNotFoundError("the world has written no checkpoint yet (one comes every three world minutes)")
            return found.read_bytes()
        if not re.fullmatch(r"frames/(index|opening)\.json|frames/c\d{6}\.z", path):
            raise KeyError(path)
        return (self.dir / world / path).read_bytes()


def handler(server: Server, token: str, origins: list[str]) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *args: Any) -> None:
            pass

        def cors(self) -> None:
            origin = self.headers.get("Origin")
            if origin and ("*" in origins or origin in origins):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
                self.send_header("Access-Control-Max-Age", "600")

        def reply(self, code: int, body: Any, kind: str = "application/json") -> None:
            data = body if isinstance(body, bytes) else json.dumps(body).encode()
            self.send_response(code)
            self.cors()
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self.cors()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def allowed(self, query: dict[str, str]) -> bool:
            got = self.headers.get("Authorization", "").removeprefix("Bearer ").strip() or query.get("token", "")
            return secrets.compare_digest(got, token)

        def handle_one(self, method: str) -> None:
            route, _, qs = self.path.partition("?")
            query = dict(p.split("=", 1) for p in qs.split("&") if "=" in p)
            if route in ("/", "/health"):
                self.reply(200, {"wild": "world server", "name": "Wildlife compute server", "worlds": "/worlds", **server.hardware()})
                return
            if not route.startswith("/worlds"):
                self.reply(404, {"error": "no such path"})
                return
            if not self.allowed(query):
                self.reply(401, {"error": "the access key is missing or wrong"})
                return
            length = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(length) if length else b""
            rest = route.removeprefix("/worlds").strip("/")
            what = ""
            try:
                if not rest:
                    if method == "GET":
                        self.reply(200, server.list())
                    else:
                        p = json.loads(body or b"{}")
                        rules = p.get("rules") if isinstance(p.get("rules"), dict) else None
                        self.reply(200, server.new(str(p.get("preset") or "default"), name=str(p.get("name") or ""), rules=rules))
                    return
                if rest == "import" and method == "POST":
                    from urllib.parse import unquote

                    self.reply(200, server.new(query.get("preset", "default"), file=body, name=unquote(query.get("name", ""))))
                    return
                world, _, what = rest.partition("/")
                if not what:
                    self.reply(200, server.status(world))
                elif method == "POST":
                    p = json.loads(body or b"{}")
                    act = {"speed": lambda: server.speed(world, p.get("speed", 1.0)), "stop": lambda: server.stop(world),
                           "pause": lambda: server.pause(world), "resume": lambda: server.resume(world),
                           "delete": lambda: server.delete(world)}.get(what)
                    if act is None:
                        self.reply(404, {"error": "no such act"})
                    else:
                        self.reply(200, act())
                else:
                    data = server.file(world, what)
                    self.reply(200, data, "application/json" if what.endswith(".json") else "application/octet-stream")
            except FileNotFoundError as error:
                if what.endswith(".json"):
                    self.reply(200, {"pending": True})
                elif what.endswith(".z"):
                    self.reply(204, b"", "application/octet-stream")
                else:
                    self.reply(409, {"error": str(error)})
            except KeyError as error:
                self.reply(404, {"error": f"no such world or file: {error}"})
            except ValueError as error:
                self.reply(400, {"error": str(error)})

        def do_GET(self) -> None:
            self.handle_one("GET")

        def do_POST(self) -> None:
            self.handle_one("POST")

    return Handler


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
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
    token = os.environ.get("WILD_TOKEN", "")
    if not token:
        kept = data / "token"
        if not kept.exists():
            kept.write_text(secrets.token_urlsafe(24))
            kept.chmod(0o600)
        token = kept.read_text().strip()
    server = Server(data, a.worlds, a.threads)
    for world, w in server.worlds().items():  # a restart: the worlds that ran go on from their checkpoints
        if w.get("state") == "stopping":
            server.note(world, state="stopped")
    import signal

    signal.signal(signal.SIGTERM, server.shutdown)
    signal.signal(signal.SIGINT, server.shutdown)
    threading.Thread(target=server.run, daemon=True).start()
    url = a.url or f"http://localhost:{a.port}"
    print(f"Wildlife compute server: {url}", flush=True)
    print(f"access key: {token}", flush=True)
    print(f"{server.slots} worlds at once, {server.threads} threads each; data in {data}", flush=True)
    httpd = ThreadingHTTPServer((a.host, a.port), handler(server, token, [o.strip() for o in a.origins.split(",")]))
    httpd.daemon_threads = True
    httpd.serve_forever()


if __name__ == "__main__":
    main()
