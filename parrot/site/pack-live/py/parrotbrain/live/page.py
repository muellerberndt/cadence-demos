"""The live page's host: the parrot page's hearing layer (``parrotbrain.host``: the ear's cut of the
microphone into utterances, the sound memory that keeps each one whole and knows the starting
sounds' meanings) and, behind it, the deep brain the school bootstrapped (``school.Parrot``), one
stream, living on the page's clock.

**What reaches the brain.** Each of its moments is one row, as in the school: the glimpse of the
thing held up (the eye's percept, read again each moment with the eye's jitter, ``Thing.glance``),
the trainer's face and bearing, and what its ear hears this moment. An utterance whose sound the
memory knows stands for its meaning: an answer word is heard as that word, a question as its words,
one a moment. Any other utterance is a sound of its own (``~00`` to ``~63``): its record in the sound
memory is the sound, its audio what the parrot says when it says that sound, and a phrase told again
is the same record, blended.

**Its clock.** The page steps this host every tenth of a second with the microphone's frames. The
brain takes a moment every ``MOMENT_MS`` while nothing is heard; an utterance that ends is heard
word by word, one moment a word, and the moment of its last word is the parrot's turn (as in the
school). After it says something the brain
waits up to ``PAY_MS`` for its outcome: a pistachio names that moment and is a reward of one, and
the click of its arrival is heard at the next moment. Every moment is ``Brain.step``: the brain
acts on its own policy and takes the outcome of its last act.

**At rest** (after no one has been in front of the parrot for a while), ``Brain.rest`` checks for
paid acts to consolidate. The rest receipt reports whether it needed to rehearse any.
"""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

import numpy as np

from cadence import Brain

from ..host import Host as Hearing
from . import binding
from .school import Parrot
from .world import ANSWERS, HEAD, PRAISE, SOUNDS, WORDS, Thing

MOMENT_MS = 350.0   # a moment of the brain while nothing is heard
PAY_MS = 2600.0     # how long it waits for a pistachio after it says something
REST_MS = 30000.0   # no one in front of it this long: it rests (once, until someone comes back)
QUEUE_MS = 2500.0   # words heard wait for the next utterance to end at most this long
CONSOLIDATION = 2.0  # recall_consolidation in the page: the share of a lesson's step a paid act takes
# The page's view of the whole brain (cortexview.js): every neuron of each region, a share of the
# working memory's traces, a sample of each tract's strongest synapses with their weights as they
# change, and every few moments the moment's settle replayed from rest, sweep by sweep.
VIEW = ("sensory/eyes", "sensory/ear", "module_0", "module_1", "association", "prefrontal", "history",
        "recall", "next", "motor")
VIEW_TRACE = 48      # neurons drawn of each of the working memory's traces
VIEW_EDGES = 40      # synapses drawn of each tract
VIEW_FRAMES = 40     # at most this many frames of a replayed settle go to the page
REPLAY_EVERY = 3     # a replay every this many moments
CHANGE = 1e-4        # a synapse whose weight moved more than this since the last moment changed
NOISE_MS = 6000.0    # a sound heard longer than this is the room's, not a phrase: its moments go on
ANSWER_MS = 3000.0   # after a phrase heard, no moment of silence for this long unless another phrase comes:
                     # an answer said after a question is the question's next moment, as in the school
TEMPERATURE = 0.03   # the act's sampling in the page: near its greedy choice (the school's 0.1 speaks
                     # out of turn on a third of moments); a pistachio still pays the act it took
# the starting sounds' questions, as the words the brain was taught them in (the school's)
QUESTIONS: dict[str, list[str]] = {
    "what is this": ["what", "is", "this"],
    "what colour is this": ["what", "colour", "is", "this"],
    "what material is this": ["what", "material", "is", "this"],
    "is this round": ["is", "this", "round"],
    "can you eat this": ["can", "you", "eat", "this"],
    "where is the <this>": ["where", "is", "this"],
    "what colour has the <this>": ["what", "colour", "is", "this"],
}
for _c in ("red", "yellow", "green", "blue", "white", "black"):
    QUESTIONS[f"is this {_c}"] = ["is", "this", _c]


def question_words(meaning: str) -> list[str] | None:
    """The words a heard question stands for; ``where is the apple`` and its like ask about the
    thing held up."""
    if meaning in QUESTIONS:
        return QUESTIONS[meaning]
    for frame in ("where is the ", "what colour has the "):
        if meaning.startswith(frame):
            return QUESTIONS[frame + "<this>"]
    return None


class Host:
    def __init__(self, config: dict[str, Any]):
        files = Path(config.get("host_files") or config["files"])
        spec = json.loads((files / "parrot.json").read_text())
        genome = {k: (tuple(v) if isinstance(v, list) else v) for k, v in spec["genome"].items()}
        # the binding school's parrot has a voice of phrases only and starts with no sounds kept;
        # the words school's has the meaning lane's words and their recordings
        self.binding = spec.get("school") == "binding"
        self.parrot = (binding.Parrot if self.binding else Parrot)(int(spec["seed"]), genome, streams=1)
        self.parrot.brain = Brain.load(files / "parrot.cadence")
        if self.parrot.voice != spec["voice"]:
            raise ValueError("the saved voice is not this founder's")
        self.brain = self.parrot.brain
        self.brain.retune(recall_consolidation=CONSOLIDATION, learning_rehearsal=1.0, temperature=TEMPERATURE)
        self.readings = spec.get("readings")
        words_file = Path(config["files"]) / "words.json"
        bundle = json.loads(words_file.read_text()) if words_file.exists() else {}
        start = {} if self.binding else (bundle.get("memory") or {})
        # the parrot's own rendering of each starting word (the page plays it while the record holds
        # the sound it was made from)
        self.renderings = {} if self.binding else ((bundle.get("parrot") or {}).get("renderings") or {})
        del bundle
        self.hearing = Hearing({"eye": {"w": 16, "h": 8}, "files": config["files"], "revise": 0.7,
                                "words": start.get("words") or list(WORDS)})
        self.starting_sounds = start
        self.blank = np.zeros(16 * 8 * 3, np.uint8)
        self.rng = np.random.default_rng(int(config.get("seed", 7)))
        self.moments = 0
        self.populations = {k: np.asarray(v) for k, v in self.brain.connectome.populations.items()}
        self.buffers: dict[str, Any] = {}
        self.view_setup([float(d) for d in spec["genome"].get("history_decays") or [0.0]])
        self.reset()

    # --- the visit -------------------------------------------------------------------------------
    def reset(self) -> dict[str, Any]:
        self.brain.reset()
        self.hearing.reset()
        if self.starting_sounds:
            self.hearing.remember(self.starting_sounds, view=False)
        self.slot_of: dict[str, tuple[int, int]] = {}  # sound -> (record slot, generation)
        self.sound_of: dict[tuple[int, int], str] = {}
        self.order = [SOUNDS[int(i)] for i in self.rng.permutation(len(SOUNDS))]  # sounds unused
        self.queue: list[tuple[str, str | None]] = []  # (form heard, its source) still to hear
        self.queued_at: float | None = None
        self.heard_at = -1e9                  # when the last phrase heard had its moment
        self.listen_since = 0.0               # when the sound it is hearing began
        self.face: float | None = None
        self.held: Thing | None = None
        self.look = None
        self.own: str | None = None           # what it said at its last moment (it hears itself)
        self.click = False                    # a pistachio arrived: its click is heard next moment
        self.outcome: float | None = None     # the outcome of its last act, owed to the next step
        self.waiting: float | None = None     # it said something at this time: a pistachio may come
        self.last = -1e9
        self.away_since: float | None = None
        self.rested = False
        self.said_log: list[dict[str, Any]] = []
        self.last_reply: dict[str, Any] | None = None
        return {"ok": True}

    def describe(self) -> dict[str, Any]:
        pops = []
        for name in ("sensory/eyes", "sensory/ear", "module_0", "module_1", "association",
                     "prefrontal", "recall", "next", "motor"):
            if name in self.populations:
                pops.append({"name": name, "size": int(len(self.populations[name]))})
        return {"name": "live parrot", "voice": self.parrot.voice, "head": list(HEAD),
                "answers": list(ANSWERS), "sounds": list(SOUNDS), "populations": pops,
                "synapses": int(self.brain.connectome.synapses), "readings": self.readings,
                "renderings": {k: {"file": r["file"], "n": int(r["n"]), "word": r.get("word")}
                               for k, r in self.renderings.items()},
                "moment_ms": MOMENT_MS, "pay_ms": PAY_MS, "view": self.view_graph,
                "school": "binding" if self.binding else "words"}

    # --- what it hears -----------------------------------------------------------------------------
    def sound_for(self, slot: int) -> str | None:
        """Reserve a voice unit for one generation of a sound record for this visit."""
        record = slot, int(self.hearing.mem.born[slot])
        if record in self.sound_of:
            return self.sound_of[record]
        if not self.order:
            return None
        s = self.order.pop(0)
        self.slot_of[s], self.sound_of[record] = record, s
        return s

    def forms_of(self, got: dict[str, Any]) -> list[tuple[str, str | None]]:
        """What an utterance the ear kept is heard as: an answer word, a question's words, or a
        sound of its own."""
        word = None if self.binding else got.get("word")
        if word:
            q = question_words(word)
            if q:
                return [(w, word) for w in q]
            if word in ANSWERS:
                return [(word, word)]
        form = self.sound_for(int(got["slot"]))
        return [] if form is None else [(form, None)]

    # --- a moment of the brain ---------------------------------------------------------------------
    def moment(self, heard: list[str], now: float, *, speak: bool = True) -> dict[str, Any]:
        ear = [w for w in heard] + ([self.own] if self.own else []) + ([PRAISE] if self.click else [])
        held = None if self.held is None else self.held.glance(self.rng)
        x = self.parrot.row(held, self.face, ear)[None, :]
        reward = None if self.outcome is None else np.array([self.outcome])
        t0 = time.perf_counter()
        action = np.asarray(self.brain.step(x, reward=reward)).reshape(-1)
        ms = (time.perf_counter() - t0) * 1000
        self.outcome = 0.0  # the next step's reward, unless a pistachio comes first
        self.click = False
        said = self.parrot.said(int(action[0])) if speak else None
        self.own = said
        self.moments += 1
        self.last = now
        reply = {"said": said, "head": int(action[1]), "bearing": float(HEAD[int(action[1])]),
                 "heard": heard, "ms": round(ms, 1), "moment": self.moments}
        if said is not None:
            self.waiting = now
            record = self.slot_of.get(said)
            valid = record is not None and self.hearing.mem.born[record[0]] == record[1]
            if valid and record is not None:
                reply["slot"] = record[0]
            reply["kind"] = "word" if said in ANSWERS else "sound" if valid else "babble"
            self.said_log = (self.said_log + [{"said": said, "moment": self.moments}])[-20:]
        return reply

    # --- the page's view of the brain ------------------------------------------------------------
    def view_setup(self, decays: list[float]) -> None:
        """The neurons and synapses the view draws, and a record of each moment's drive: the brain's
        own ``stimulus``, read as it is (the record changes nothing it reads or writes)."""
        pops, nodes = [], []
        for name in VIEW:
            idx = self.populations.get(name)
            if idx is None or not len(idx):
                continue
            if name == "history":  # the working memory: one trace of the senses for each decay
                part = len(idx) // len(decays)
                for j, decay in enumerate(decays):
                    seg = idx[j * part:(j + 1) * part]
                    pick = seg[np.linspace(0, len(seg) - 1, min(VIEW_TRACE, len(seg))).round().astype(int)]
                    pops.append({"name": f"history/{j}", "decay": decay, "start": len(nodes), "count": len(pick),
                                 "neurons": int(len(seg))})
                    nodes.extend(int(i) for i in pick)
                continue
            pops.append({"name": name, "start": len(nodes), "count": int(len(idx)), "neurons": int(len(idx))})
            nodes.extend(int(i) for i in idx)
        self.view_nodes = np.asarray(nodes, np.int64)
        c = self.brain.connectome
        node = np.full(c.n, -1, np.int64)
        node[self.view_nodes] = np.arange(len(nodes))
        pop_of = np.full(len(nodes), -1, np.int64)
        for k, p in enumerate(pops):
            pop_of[p["start"]:p["start"] + p["count"]] = k
        pre, post = np.asarray(c.pre), np.asarray(c.post)
        w = np.asarray(self.brain.brain.weights)
        ok = np.flatnonzero((node[pre] >= 0) & (node[post] >= 0))
        tract = pop_of[node[pre[ok]]] * len(pops) + pop_of[node[post[ok]]]
        rng = np.random.default_rng(11)
        drawn, tracts = [], []
        for t in np.unique(tract):
            members = ok[tract == t]
            total = len(members)
            if total > VIEW_EDGES:  # the strongest of a random share
                pool = rng.choice(members, min(total, 8 * VIEW_EDGES), replace=False)
                members = pool[np.argsort(-np.abs(w[pool]))[:VIEW_EDGES]]
            tracts.append({"from": pops[int(t) // len(pops)]["name"], "to": pops[int(t) % len(pops)]["name"],
                           "synapses": int(total), "start": len(drawn), "count": int(len(members))})
            drawn.extend(int(i) for i in members)
        self.view_synapses = np.asarray(drawn, np.int64)
        self.view_graph = {"populations": pops, "tracts": tracts,
                           "edges": [[int(node[pre[i]]), int(node[post[i]])] for i in drawn],
                           "neurons": int(c.n), "synapses": int(c.synapses)}
        self.view_weights = w.copy()
        self.view_moments = 0
        self.drive: np.ndarray | None = None
        stimulus = self.brain.stimulus

        def recorded(observations: Any, **kw: Any) -> np.ndarray:
            drive = stimulus(observations, **kw)
            self.drive = np.array(drive, copy=True)
            return drive

        self.brain.stimulus = recorded

    def view(self) -> dict[str, Any]:
        """This moment for the view: each drawn neuron's settled activation and each drawn synapse's
        weight (buffers ``view_act`` and ``view_w``), how many synapses of the whole brain changed, and
        every few moments the settle of the moment's drive replayed from rest (buffer ``view_replay``,
        frames by drawn neurons) with each region's largest movement at each sweep."""
        act = np.asarray(self.brain.basal_ganglia.state.activation[0], np.float32)
        w = np.asarray(self.brain.brain.weights)
        changed = int(np.count_nonzero(np.abs(w - self.view_weights) > CHANGE))
        self.view_weights = w.copy()
        self.buffers["view_act"] = act[self.view_nodes]
        self.buffers["view_w"] = w[self.view_synapses].astype(np.float32)
        s = self.brain.last_settlement or {}
        out: dict[str, Any] = {"sweeps": int(s.get("steps", 0)), "residual": float(s.get("max_residual", 0.0)),
                               "changed": changed, "change": CHANGE, "moment": self.moments}
        self.view_moments += 1
        if self.drive is not None and self.view_moments % REPLAY_EVERY == 0:
            cfg = self.brain.learner.config
            tol = float(cfg.tolerance)
            settled = self.brain.brain.settle_batch(self.drive, steps=min(200, int(cfg.free_steps)),
                                                    tolerance=tol, trajectory=True)
            frames = np.asarray(settled.trajectory)[:, 0, :][:, self.view_nodes]
            step = max(1, len(frames) // VIEW_FRAMES)
            picked = list(range(0, len(frames), step))
            if picked[-1] != len(frames) - 1:
                picked.append(len(frames) - 1)
            moved = np.abs(np.diff(frames, axis=0)) if len(frames) > 1 else np.zeros((0, frames.shape[1]))
            regions = {}
            for p in self.view_graph["populations"]:
                m = moved[:, p["start"]:p["start"] + p["count"]].max(axis=1) if len(moved) else np.zeros(0)
                late = np.flatnonzero(m > tol)
                regions[p["name"]] = {"movement": [float(f"{v:.3g}") for v in m],
                                      "settled_by": int(late[-1]) + 2 if len(late) else 1}
            self.buffers["view_replay"] = frames[picked].astype(np.float32).reshape(-1)
            out["replay"] = {"frames": len(picked), "sweep_of_frame": picked, "sweeps": int(len(frames)),
                             "tolerance": tol, "regions": regions}
        return out

    def activity(self) -> dict[str, list[float]]:
        """Each region's activity after the last settle, for the page's brain view."""
        act = np.asarray(self.brain.basal_ganglia.state.activation[0], np.float64)
        out = {}
        for name in ("module_0", "module_1", "association", "prefrontal", "motor", "recall"):
            if name in self.populations:
                a = act[self.populations[name]]
                out[name] = np.round(a[:128], 3).tolist()
        return out

    def memory(self) -> dict[str, Any]:
        """What the recall memory holds: each slot's thing (its colour, whether one was held up),
        what was heard with it, its depth, and how much the last read took from it."""
        rec = self.brain.recall
        keys = np.asarray(rec.keys)  # (streams, slots, width): the page's one stream
        if keys.ndim != 3 or keys.shape[0] != 1 or not keys.shape[1]:
            return {"slots": [], "count": 0}
        n = int(keys.shape[1])
        values = np.asarray(rec.values)[0]
        depth = np.ones(n) if rec.depth is None else np.asarray(rec.depth)[0]
        heads = rec.attended_heads
        read = np.zeros(n)
        if heads and heads[0] is not None and np.shape(heads[0])[-1] == n:
            read = np.asarray(heads[0])[0]
        filled = keys[0].any(axis=1)
        eyes, glimpse = self.parrot.eyes, self.parrot.glimpse
        hues = eyes.hues
        centres = np.arange(hues) * (2 * np.pi / hues)
        codes = {f: c for f, c in self.parrot.forms.codes.items()}
        names, mat = list(codes), np.stack(list(codes.values()))
        out = []
        for i in range(n):
            if not filled[i]:
                continue
            v = values[i]
            g, ear = v[:glimpse], v[-self.parrot.ear:]
            item: dict[str, Any] = {"depth": round(float(depth[i]), 2), "read": round(float(read[i]), 3)}
            if g.any():
                h = g[:hues]
                item["hue"] = round(float(np.angle((h * np.exp(1j * centres)).sum())), 3)
                item["chroma"] = round(float(np.abs((h * np.exp(1j * centres)).sum()) / max(h.sum(), 1e-9)), 3)
                light = g[hues:hues + eyes.lights]
                item["light"] = round(float((light * np.linspace(0, 1, eyes.lights)).sum() / max(light.sum(), 1e-9)), 3)
            if ear.any():
                s = mat @ ear
                item["heard"] = [names[int(j)] for j in np.argsort(-s)[:3] if s[j] > 0.7]
            out.append(item)
        return {"slots": out, "count": len(out)}

    # --- the page's moment ----------------------------------------------------------------------------
    def step(self, meta: dict[str, Any], arrays: dict[str, np.ndarray]) -> dict[str, Any]:
        now = float(meta.get("t", 0.0))
        heard = self.hearing.step(
            {"t": now, "reward": 0.0, "voice_ok": False, "mode": None, "hold": True,
             "own_voice": bool(meta.get("own_voice")), "own_level": meta.get("own_level"),
             "memory_shown": False},
            {"left": self.blank, "right": self.blank, "proprio": np.zeros(22, np.float32),
             "mel": arrays.get("mel", np.zeros(0, np.float32)), "pcm": arrays.get("pcm")})
        kept = []
        for got in heard.get("heard_sounds") or []:
            forms = self.forms_of(got)
            self.queue += forms
            kept.append({"slot": int(got["slot"]), "word": got.get("word"),
                         "forms": [f for f, _ in forms], "known": bool(got.get("known"))})
        asked = None if self.binding else meta.get("asked")
        if asked:
            q = question_words(str(asked))
            self.queue += [(w, str(asked)) for w in (q or [str(asked)])]
        face = meta.get("face") or {}
        self.face = float(face["bearing"]) if face.get("present") else None
        held = meta.get("held")
        if held is None:
            self.held, self.look = None, None
        elif held.get("look") != self.look or held.get("percept_at") != getattr(self, "percept_at", None):
            self.look, self.percept_at = held.get("look"), held.get("percept_at")
            self.held = Thing("", "", "", np.asarray(held["shape"], float), float(held["width"]),
                              float(held["hue"]), float(held["saturation"]), float(held["lightness"]),
                              np.asarray(held["surface"], float), float(held["bearing"]),
                              float(held.get("distance", 0.6)))
        elif self.held is not None:
            self.held.bearing = float(held["bearing"])
        if self.waiting is not None and meta.get("presented_moment") == self.moments:
            # The visitor's reward window begins when this reply is presented.
            self.waiting = max(self.waiting, min(now, float(meta["presented_at"])))
        paid_moment = meta.get("pistachio_moment")
        paid = self.waiting is not None and paid_moment == self.moments and self.brain.pending_feedback
        replies = []
        if paid:  # the outcome of its last act, whatever it was; its click is heard next moment
            self.outcome, self.click = 1.0, True
        listening = bool(heard.get("hearing"))
        playing_prompt = bool(meta.get("playing_prompt"))
        if not listening:
            self.listen_since = now
        if self.queue and self.queued_at is None:
            self.queued_at = now
        if self.queue and (not listening or now - self.queued_at >= QUEUE_MS):
            self.queued_at = None
            self.waiting = None
            for i, (form, _) in enumerate(self.queue):  # one spoken turn, at the end of the utterance
                replies.append(self.moment([form], now, speak=i == len(self.queue) - 1))
            self.queue = []
            self.heard_at = now
        elif self.waiting is not None:
            if paid or (not playing_prompt and not listening and now - self.waiting >= PAY_MS):
                self.waiting = None
                replies.append(self.moment([], now))
        elif not playing_prompt and now - self.last >= MOMENT_MS and (
            now - self.listen_since >= NOISE_MS if listening else not self.binding or now - self.heard_at >= ANSWER_MS
        ):
            # A binding lesson can have a second utterance, without a quiet moment in between.
            replies.append(self.moment([], now))
        rest = None
        if self.face is None and self.held is None:
            self.away_since = self.away_since or now
            if not self.rested and now - self.away_since >= REST_MS:
                self.waiting = None  # no one is there to pay what it said: the rest takes its outcome
                rest = self.rest()
        else:
            self.away_since, self.rested = None, False
        reply = replies[-1] if replies else None
        said = next((r for r in replies if r["said"] is not None), None)
        self.buffers = {}
        names = []
        if said is not None:
            pcm, rate = self.voice_of(said)
            if pcm is not None and len(pcm):
                self.buffers["voice_pcm"] = np.asarray(pcm, np.float32)
                names.append("voice_pcm")
                said["rate"] = rate
        out = {"buffers": names, "replies": replies, "said": said, "kept": kept,
               "hearing": listening, "waiting_moment": self.moments if self.waiting is not None else None,
               "paid_moment": paid_moment if paid else None, "rest": rest,
               "head": None if reply is None else reply["bearing"]}
        if replies:
            out["activity"] = self.activity()
            out["memory"] = self.memory()
            out["view"] = self.view()
            names.extend(k for k in ("view_act", "view_w", "view_replay") if k in self.buffers)
        return out

    def voice_of(self, said: dict[str, Any]) -> tuple[np.ndarray | None, int]:
        """The audio of what it says: a word, the record of the sound memory the word recalls (a
        starting word, or one you told it again); a sound of its own, the phrase it was heard as; a
        sound unit no phrase of this visit stands for, one of an African Grey's recorded calls."""
        word = said["said"]
        if said["kind"] == "word":
            slot, _ = self.hearing.mem.recall(word)
            if slot is None:
                return None, 8000
            said["slot"] = int(slot)
            return self.hearing.mem.pcm_of(int(slot)), 8000
        if said["kind"] == "sound":
            return self.hearing.mem.pcm_of(int(said["slot"])), 8000
        calls = [r for r in self.hearing.repertoire if r.get("source") == "recording" and len(r.get("pcm", []))]
        if not calls:
            return None, 8000
        pick = calls[int(SOUNDS.index(word)) % len(calls)]  # each babbled unit its own call
        said["call"] = pick["id"]
        return pick["pcm"], int(pick["pcm_rate"])

    def rest(self) -> dict[str, Any]:
        """A rest: the outcome owed is taken first (a rest waits for no act), then the cortex is
        taught what the recall memory's read keeps earning."""
        x = self.parrot.row(None, None, [])[None, :]
        if self.brain.pending_feedback:
            self.brain.learn(np.array([self.outcome or 0.0]), np.array([False]), x)
            self.outcome = None
        report = {k: float(v) for k, v in self.brain.rest().items()}
        self.rested = True
        return report

    def handle(self, message: dict[str, Any]) -> dict[str, Any]:
        cmd = message.get("command")
        if cmd == "describe":
            return self.describe()
        if cmd == "reset":
            return self.reset()
        if cmd == "rest":
            return self.rest()
        if cmd == "memory":
            return self.memory()
        if cmd == "sound":
            slot = int(message.get("slot", -1))
            if not 0 <= slot < self.hearing.mem.records.count:
                return {"pcm": [], "rate": 8000}
            return {"pcm": np.round(self.hearing.mem.pcm_of(slot), 4).tolist(), "rate": 8000}
        raise ValueError(f"unknown command {cmd!r}")
