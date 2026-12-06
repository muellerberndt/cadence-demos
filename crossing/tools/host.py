"""The live page's host: the brain rides one drive at a time, a moment a call.

The page's worker (``web/worker.js``) runs this in Pyodide with the pack's files: the cadence-net
wheel, ``world.py``, ``drive.py`` and the watched map ``street-map.npz``. ``start`` begins a drive
with the watched map (or, for prediction off, a map without physics); ``step`` rides one moment
(``drive.Drive.step``) and returns its record, the brain after it (``drive.brain_of``) and the
milliseconds the brain took for it. Every reply is JSON.
"""

from __future__ import annotations

import json
from typing import Any

import world as w
from cadence.space.map import Map
from drive import SCENES, SETTINGS, Drive, brain_of, meta


class Host:
    def __init__(self, path: str):
        self.street = Map.load(path)  # watched, with what it learned of how people move
        self.plain = Map(w.PLANE, w.CELLS, **SETTINGS)  # prediction off: no physics
        self.drive: Drive | None = None

    def start(self, scene: str) -> dict[str, Any]:
        predicts = dict(SCENES)[scene]
        held = self.street if predicts else self.plain
        self.drive = Drive(scene, held, predicts)
        return {"scene": scene, "predicts": predicts, "neurons": int(held.neurons),
                "synapses": int(held.connectome.synapses), **meta()}

    def step(self) -> dict[str, Any]:
        d = self.drive
        if d is None:
            raise RuntimeError("no drive")
        record = d.step()
        if record is None:
            return {"done": True, "contact": d.contact}
        return {"record": record, "brain": brain_of(d), "ms": round(1000 * d.spent[-1], 2)}

    def handle(self, text: str) -> str:
        message = json.loads(text)
        if message["command"] == "start":
            return json.dumps(self.start(message["scene"]))
        return json.dumps(self.step())
