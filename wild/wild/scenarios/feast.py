"""Feast and Fear: food at set times and places, raids by huge beasts, and a few small huts.

Feeding sites. ``sites`` places, each with ``site_plants`` berry plants around it, fruit in a
burst of ``burst`` seconds once every period (each site its own, drawn between ``period_min``
and ``period_max`` seconds, its first burst ``first`` seconds in or later), and bear nothing
between bursts: an unripe plant is not seen. With ``by_huts`` each site lies a few metres out
from a hut's door (the huts tried in turn, each given its own site first), so the feast is beside the shelter,
and ``inside`` of its plants grow at the back of that hut's floor, out of reach from its door.
So an animal that learns where and when a site
fruits can be there first. A preset turns the other plants down (few plants, slow regrowth, no
sprouting), so the sites are most of the food.

Raids. Now and then (a wait of ``every`` seconds times 0.5 to 1.5, the first after ``first_raid``)
the ground rumbles: for ``warn`` seconds every ear hears a low rumble from the side the raiders
will come from, louder near it. Then ``beasts`` huge designed beasts (no Cadence brain) come in
at that edge and hunt for ``hunt`` seconds (times 0.8 to 1.2), then walk to the nearest edge and
leave. A beast notices a moving body within ``sight`` metres, a still one within ``still`` of
that, and a calling one within ``noise`` metres: noise and motion draw it, so a call has a cost.
It goes for the nearest body it notices and bites one within reach (``harm`` health, less the
body's armour), then rests ``rest`` seconds; noticing none, it prowls. The eyes see a beast as a
big animal of its own dark purple from ``seen`` metres; the ears hear its growl from ``reach``.

Huts. The world's caves (``rules.caves``, made small by ``rules.cave_r``): a ring of rock with
one narrow way in. No beast enters one or notices a body inside, so a body inside is safe. Bodies
collide, so a crowded hut stays full, and a heavier body that pushes in shoves a lighter one out.

Nothing here tells an animal what to do. The scenario also keeps the readings of a run
(``reading``): arrivals at a site before it fruits against chance, the share inside a hut five
seconds (``judge``) after a rumble begins, calls in the alarm window (``window`` seconds from the
rumble's start) against the calm rate, whether hearing a call there goes with sheltering, food
carried into huts, shoves out of a hut and places given up in a full one (``full`` bodies), kin
in huts against kin in the population, and the beasts' bites and kills.

Events: ``fruit`` (``site``, ``on``), ``crowd`` (``site``, ``count``: ``crowd`` or more at a
site ``crowd_at`` seconds before it fruits), ``raid`` (``phase``: rumble, arrive, leave, gone),
``mauled`` (``uid``, ``killed``) with ``hurt`` by "beast", ``alarm`` (a call in the alarm
window), ``sheltered`` (``uid``, ``hut``, ``beast``: a body that reaches a hut with a beast within
``close`` metres), ``hoard`` (``uid``, ``hut``, ``item``: food carried into a hut), ``shoved_out``
(``uid`` the one out, ``by`` the one that came in last, ``hut``) and ``let_in`` (``uid`` the one
that left a full hut, ``to`` the one that came in after it, ``hut``).

Its draws: in ``setup``, for each site tried ``rng.random()`` twice (none for a try at a hut that
has its site while another has none) (its place: an angle and a
distance from its hut with ``by_huts``, else its x and y); for each site
kept ``rng.random()`` (its period) and ``rng.random()`` (its first burst), then for each of its
plants ``rng.random()`` twice (angle, distance, from its hut's middle for those inside); in ``moment``, at a rumble ``rng.random()`` for
the side and ``rng.random()`` for the place along it; when the beasts arrive ``rng.random()`` for
how long they hunt; each moment of the hunt, for each beast that notices no body and is not
resting, ``rng.normal()`` for its prowl; when the last has left ``rng.random()`` for the wait
until the next raid."""
from __future__ import annotations

import numpy as np

NAME = "feast"
KEYS = {"sites": 6, "site_plants": 24, "site_r": 1.4, "by_huts": 1, "inside": 4, "period_min": 90.0,
        "period_max": 120.0, "burst": 30.0, "first": 20.0, "arrive_r": 3.0, "before": 10.0, "crowd": 3,
        "crowd_at": 5.0, "beasts": 3, "every": 180.0, "first_raid": 90.0, "warn": 8.0, "hunt": 40.0,
        "speed": 1.4, "radius": 0.9, "sight": 5.0, "still": 0.4, "noise": 14.0, "harm": 5.0, "rest": 3.0,
        "seen": 18.0, "reach": 16.0, "rumble": 60.0, "judge": 5.0, "window": 12.0, "full": 4,
        "close": 4.0, "swap": 3.0}
HUE = 0.78  # a beast's dark purple
COLOUR = np.array([0.28, 0.12, 0.32])
# the rumble as the ears get it: a deep rush, very low; the growl: rough, voiced, low
RUMBLE = np.concatenate([np.full(10, 0.5), np.full(10, 0.05), [1.0, 0.15, 0.0, 0.0]])
GROWL = np.concatenate([np.full(10, 0.6), np.full(10, 0.4), [0.3, 0.7, 0.2, 0.0]])
# the run's readings (``tally``), in this order
TALLY = ("raids", "bites", "kills", "alarm_calls", "alarm_moments", "calm_calls", "calm_moments",
         "heard_in", "heard_out", "quiet_in", "quiet_out", "hoarded", "shoved_out", "let_in",
         "sheltered", "crowds", "hut_pairs", "hut_kin", "hut_close", "pop_pairs", "pop_kin",
         "pop_close")
T = {name: k for k, name in enumerate(TALLY)}
RAIDS = ("raid_t0", "raid_alive", "raid_in0", "raid_in5", "raid_kills", "raid_calls", "raid_gen")
CALM, RUMBLING, HUNTING, LEAVING = range(4)
PHASES = ("calm", "rumble", "arrive", "leave", "gone")


def setup(world, cfg) -> None:
    r, rng = world.rules, world.rng
    dt = r.dt
    n, per, site_r = int(cfg["sites"]), int(cfg["site_plants"]), float(cfg["site_r"])
    sx: list[float] = []
    sy: list[float] = []
    ncaves = len(world.cave_x)
    by_huts = bool(cfg["by_huts"]) and ncaves > 0
    huts: list[int] = []
    for t in range(n * 40):  # a place clear of rocks and huts, apart from the other sites
        if len(sx) >= n:
            break
        c = -1
        if by_huts:  # before a hut's door, a few metres out: the huts in turn, each its own first
            c = t % ncaves
            if c in huts and len(set(huts)) < ncaves:
                continue
            a = float(world.cave_door[c]) + (rng.random() - 0.5) * 1.2
            d = r.cave_r + 0.45 + site_r + 1.0 + 1.5 * rng.random()
            x = float(world.cave_x[c]) + d * np.cos(a)
            y = float(world.cave_y[c]) + d * np.sin(a)
            if not (site_r + 0.5 < x < r.width - site_r - 0.5 and site_r + 0.5 < y < r.height - site_r - 0.5):
                continue
        else:
            x = 3.0 + rng.random() * (r.width - 6.0)
            y = 3.0 + rng.random() * (r.height - 6.0)
        if not (np.hypot(x - world.rock_x, y - world.rock_y) >= world.rock_r + site_r + 0.6).all():
            continue
        if not (np.hypot(x - world.cave_x, y - world.cave_y) >= r.cave_r + site_r + (1.0 if by_huts else 2.5)).all():
            continue
        if any(np.hypot(x - a, y - b) < 6.0 for a, b in zip(sx, sy, strict=True)):
            continue
        sx.append(float(x))
        sy.append(float(y))
        huts.append(c)
    period = np.zeros(len(sx), dtype=np.int64)
    offset = np.zeros(len(sx), dtype=np.int64)
    first = len(world.plant_x)
    px, py, ripe = [], [], []
    for k in range(len(sx)):
        seconds = float(cfg["period_min"]) + (float(cfg["period_max"]) - float(cfg["period_min"])) * rng.random()
        period[k] = max(int(seconds / dt), int(float(cfg["burst"]) / dt) + 1)
        offset[k] = int(float(cfg["first"]) / dt) + int(rng.random() * float(period[k]))
        for j in range(per):
            a = rng.random() * 2.0 * np.pi
            if by_huts and j < int(cfg["inside"]):  # on its hut's floor, at the back
                c = huts[k]
                a = float(world.cave_door[c]) + np.pi + (a / (2.0 * np.pi) - 0.5) * 1.6
                d = r.cave_r * (0.45 + 0.3 * rng.random())
                px.append(float(world.cave_x[c] + d * np.cos(a)))
                py.append(float(world.cave_y[c] + d * np.sin(a)))
            else:
                d = 0.3 + (site_r - 0.3) * rng.random()
                px.append(float(np.clip(sx[k] + d * np.cos(a), 0.5, r.width - 0.5)))
                py.append(float(np.clip(sy[k] + d * np.sin(a), 0.5, r.height - 0.5)))
            ripe.append(int(offset[k]))
    world.plant_x = np.concatenate([world.plant_x, np.array(px, dtype=np.float64)])
    world.plant_y = np.concatenate([world.plant_y, np.array(py, dtype=np.float64)])
    world.plant_kind = np.concatenate([world.plant_kind, np.zeros(len(px), dtype=np.int64)])
    world.plant_energy = np.concatenate([world.plant_energy, np.full(len(px), float(r.plant_energy[0]))])
    world.plant_ripe_at = np.concatenate([world.plant_ripe_at, np.array(ripe, dtype=np.int64)])
    cap, caves, nb = len(world.alive), len(world.cave_x), int(cfg["beasts"])
    world.extra[NAME] = {
        "site_x": np.array(sx, dtype=np.float64), "site_y": np.array(sy, dtype=np.float64),
        "site_hut": np.array(huts, dtype=np.int64),
        "period": period, "offset": offset, "first_plant": np.array([first], dtype=np.int64),
        "pre": np.zeros(len(sx), dtype=np.int64), "off": np.zeros(len(sx), dtype=np.int64),
        "during": np.zeros(len(sx), dtype=np.int64),
        # phase, its start, its end, the next raid's moment, the side
        "raid": np.array([CALM, 0, 0, int(float(cfg["first_raid"]) / dt), 0], dtype=np.int64),
        "entry": np.zeros(2),
        "bx": np.zeros(nb), "by": np.zeros(nb), "bh": np.zeros(nb),
        "alive": np.zeros(nb, dtype=np.int64), "rest": np.zeros(nb, dtype=np.int64),
        # each slot: the uid it holds, its site, its hut, a call heard and outside at the rumble
        "who": np.full(cap, -1, dtype=np.int64), "site": np.full(cap, -1, dtype=np.int64),
        "hut": np.full(cap, -1, dtype=np.int64), "heard": np.zeros(cap, dtype=np.int64),
        "out0": np.zeros(cap, dtype=np.int64),
        # each hut: the last that left it full, the last that came in, with their moments
        "left_uid": np.full(caves, -1, dtype=np.int64), "left_at": np.full(caves, -(10 ** 9), dtype=np.int64),
        "in_uid": np.full(caves, -1, dtype=np.int64), "in_at": np.full(caves, -(10 ** 9), dtype=np.int64),
        "tally": np.zeros(len(TALLY), dtype=np.int64),
        **{name: np.zeros(0, dtype=np.int64) for name in RAIDS}}


def phase_of(f, k: int, tick: int) -> int:
    """Where site ``k`` is in its cycle: moments since its burst began (0 to period - 1), or -1
    before its first."""
    off, period = int(f["offset"][k]), int(f["period"][k])
    return (tick - off) % period if tick >= off else -1


def wait_of(f, k: int, tick: int) -> int:
    """Moments until site ``k`` next begins a burst (0 while one begins)."""
    off, period = int(f["offset"][k]), int(f["period"][k])
    if tick < off:
        return off - tick
    p = (tick - off) % period
    return 0 if p == 0 else period - p


def moment(world, slots, gained, pain, cfg) -> None:
    from ..world import GUARD

    f, r, rng = world.extra[NAME], world.rules, world.rng
    dt, tick = r.dt, int(world.tick)
    tally, raid = f["tally"], f["raid"]
    burst = int(float(cfg["burst"]) / dt)
    first = int(f["first_plant"][0])
    per = int(cfg["site_plants"])
    nsites = len(f["site_x"])
    # the sites: a burst begins, a burst ends, a crowd waits
    crowd_at = int(float(cfg["crowd_at"]) / dt)
    for k in range(nsites):
        p = phase_of(f, k, tick)
        plants = range(first + k * per, first + (k + 1) * per)
        if p == 0:
            for q in plants:
                world.plant_ripe_at[q] = tick
                world.plant_energy[q] = float(r.plant_energy[int(world.plant_kind[q])])
            world.events.append({"what": "fruit", "site": k, "on": True,
                                 "x": float(f["site_x"][k]), "y": float(f["site_y"][k])})
        elif p == burst:
            for q in plants:
                world.plant_ripe_at[q] = tick + int(f["period"][k]) - burst
            world.events.append({"what": "fruit", "site": k, "on": False,
                                 "x": float(f["site_x"][k]), "y": float(f["site_y"][k])})
        if wait_of(f, k, tick) == crowd_at:
            count = 0
            for s in slots:
                if np.hypot(world.x[s] - f["site_x"][k], world.y[s] - f["site_y"][k]) < float(cfg["arrive_r"]):
                    count += 1
            if count >= int(cfg["crowd"]):
                tally[T["crowds"]] += 1
                world.events.append({"what": "crowd", "site": k, "count": count,
                                     "x": float(f["site_x"][k]), "y": float(f["site_y"][k])})
    hut = world.in_cave(world.x[slots], world.y[slots]) if len(slots) else np.zeros(0, dtype=np.int64)
    # the raid: calm, the rumble, the hunt, the leaving
    nb = len(f["bx"])
    rad = float(cfg["radius"])
    if raid[0] == CALM and tick >= raid[3]:
        side = int(rng.random() * 4)
        along = 0.2 + 0.6 * rng.random()
        ex, ey = [(0.5, along * r.height), (r.width - 0.5, along * r.height),
                  (along * r.width, 0.5), (along * r.width, r.height - 0.5)][side]
        inward = [0.0, np.pi, np.pi / 2, -np.pi / 2][side]
        f["entry"][0], f["entry"][1] = ex, ey
        for j in range(nb):
            o = (j - (nb - 1) / 2.0) * 2.0
            f["bx"][j] = np.clip(ex + 1.0 * np.cos(inward) - o * np.sin(inward), 0.6, r.width - 0.6)
            f["by"][j] = np.clip(ey + 1.0 * np.sin(inward) + o * np.cos(inward), 0.6, r.height - 0.6)
            f["bh"][j] = inward
            f["rest"][j] = 0
        raid[0], raid[1], raid[2], raid[4] = RUMBLING, tick, tick + int(float(cfg["warn"]) / dt), side
        tally[T["raids"]] += 1
        inside = 0
        generations = 0
        for i, s in enumerate(slots):
            f["out0"][s] = 1 if hut[i] < 0 else 0
            f["heard"][s] = 0
            inside += 1 if hut[i] >= 0 else 0
            generations += int(world.generation[s])
        for name, value in zip(RAIDS, (tick, len(slots), inside, 0, 0, 0, generations), strict=True):
            f[name] = np.append(f[name], np.int64(value))
        world.events.append({"what": "raid", "phase": "rumble", "x": float(ex), "y": float(ey)})
        world.wake(slots)
    elif raid[0] == RUMBLING and tick >= raid[2]:
        f["alive"][:] = 1
        raid[0], raid[1] = HUNTING, tick
        raid[2] = tick + int(float(cfg["hunt"]) * (0.8 + 0.4 * rng.random()) / dt)
        world.events.append({"what": "raid", "phase": "arrive", "x": float(f["entry"][0]),
                             "y": float(f["entry"][1])})
    elif raid[0] == HUNTING and tick >= raid[2]:
        raid[0], raid[1] = LEAVING, tick
        world.events.append({"what": "raid", "phase": "leave", "x": float(f["entry"][0]),
                             "y": float(f["entry"][1])})
    elif raid[0] == LEAVING and not f["alive"].any():
        raid[0], raid[1] = CALM, tick
        raid[3] = tick + int(float(cfg["every"]) * (0.5 + rng.random()) / dt)
        world.events.append({"what": "raid", "phase": "gone", "x": float(f["entry"][0]),
                             "y": float(f["entry"][1])})
    if raid[0] == HUNTING:
        for k in range(nb):
            if world.tick < f["rest"][k]:
                continue
            bx, by = float(f["bx"][k]), float(f["by"][k])
            best, bd = -1, np.inf
            for i, s in enumerate(slots):
                if hut[i] >= 0 or not world.alive[s] or world.life[s] <= 0.0:
                    continue
                d = float(np.hypot(world.x[s] - bx, world.y[s] - by))
                notice = float(cfg["sight"]) if world.speed[s] > r.still else float(cfg["sight"]) * float(cfg["still"])
                if world.calling[s, 0] >= 0 and float(cfg["noise"]) > notice:
                    notice = float(cfg["noise"])
                if d < notice and d < bd:
                    best, bd = i, d
            if best >= 0:
                s = int(slots[best])
                f["bh"][k] = np.arctan2(world.y[s] - by, world.x[s] - bx)
                if bd < rad + float(world.radius(s)) + 0.25:  # a bite
                    armour = min(0.95, float(world.gene("armour", s)) + (r.guard if world.action[s] == GUARD else 0.0))
                    harm = float(cfg["harm"]) * (1.0 - armour)
                    world.life[s] -= harm
                    pain[best] += harm / max(r.health, 1e-9)
                    f["rest"][k] = tick + int(float(cfg["rest"]) / dt)
                    killed = bool(world.life[s] <= 0.0)
                    tally[T["bites"]] += 1
                    if killed:
                        tally[T["kills"]] += 1
                        f["raid_kills"][-1] += 1
                    world.events.append({"what": "mauled", "uid": int(world.uid[s]), "beast": k,
                                         "killed": killed, "x": float(world.x[s]), "y": float(world.y[s])})
                    world.events.append({"what": "hurt", "uid": int(world.uid[s]), "harm": round(harm, 3),
                                         "by": "beast", "x": float(world.x[s]), "y": float(world.y[s])})
                    continue
                step = float(cfg["speed"]) * dt
            else:  # it prowls
                f["bh"][k] += rng.normal(0.0, 0.3)
                step = 0.5 * float(cfg["speed"]) * dt
            _walk(world, f, k, step, cfg)
    elif raid[0] == LEAVING:
        for k in range(nb):
            if not f["alive"][k]:
                continue
            bx, by = float(f["bx"][k]), float(f["by"][k])
            edges = [bx, r.width - bx, by, r.height - by]
            e = int(np.argmin(edges))
            f["bh"][k] = [np.pi, 0.0, -np.pi / 2, np.pi / 2][e]
            if edges[e] < 0.7:
                f["alive"][k] = 0
                continue
            _walk(world, f, k, float(cfg["speed"]) * dt, cfg)
    if raid[0] == HUNTING:  # those near a beast decide at once
        near = []
        for s in slots:
            for k in range(nb):
                if np.hypot(world.x[s] - f["bx"][k], world.y[s] - f["by"][k]) < 6.0:
                    near.append(int(s))
                    break
        world.wake(np.array(near, dtype=np.int64))
    _track(world, f, slots, hut, cfg)


def _walk(world, f, k: int, step: float, cfg) -> None:
    """Beast ``k`` a step along its heading: turned back at the ground's edge, kept out of every
    hut's ring."""
    r = world.rules
    h = float(f["bh"][k])
    x = float(f["bx"][k]) + step * np.cos(h)
    y = float(f["by"][k]) + step * np.sin(h)
    if not (0.6 <= x <= r.width - 0.6 and 0.6 <= y <= r.height - 0.6):
        f["bh"][k] = np.arctan2(r.height / 2 - float(f["by"][k]), r.width / 2 - float(f["bx"][k]))
        x, y = float(np.clip(x, 0.6, r.width - 0.6)), float(np.clip(y, 0.6, r.height - 0.6))
    out = r.cave_r + 0.45 + float(cfg["radius"])
    for c in range(len(world.cave_x)):
        d = float(np.hypot(x - world.cave_x[c], y - world.cave_y[c]))
        if d < out and d > 1e-9:
            x = float(world.cave_x[c]) + (x - float(world.cave_x[c])) / d * out
            y = float(world.cave_y[c]) + (y - float(world.cave_y[c])) / d * out
    f["bx"][k], f["by"][k] = x, y


def _track(world, f, slots, hut, cfg) -> None:
    """Each animal's site and hut followed from moment to moment: arrivals at the sites, comings
    into and goings out of the huts, the calls and shelter of a raid."""
    from ..world import BERRY, CHUNK

    r = world.rules
    dt, tick = r.dt, int(world.tick)
    tally, raid = f["tally"], f["raid"]
    burst = int(float(cfg["burst"]) / dt)
    before = int(float(cfg["before"]) / dt)
    swap = int(float(cfg["swap"]) / dt)
    full = int(cfg["full"])
    arrive = float(cfg["arrive_r"])
    nsites, ncaves = len(f["site_x"]), len(world.cave_x)
    # how many each hut held at the last moment
    held = np.zeros(ncaves, dtype=np.int64)
    for s in slots:
        if f["who"][s] == world.uid[s] and f["hut"][s] >= 0:
            held[f["hut"][s]] += 1
    t0 = int(f["raid_t0"][-1]) if raid[0] != CALM and len(f["raid_t0"]) else -1
    window = t0 >= 0 and tick - t0 < int(float(cfg["window"]) / dt)
    judge = t0 >= 0 and tick - t0 == int(float(cfg["judge"]) / dt)
    for i, s in enumerate(slots):
        s = int(s)
        uid = int(world.uid[s])
        now = int(hut[i])
        if f["who"][s] != uid:  # a new body in this slot: followed from here, nothing counted
            f["who"][s], f["hut"][s], f["heard"][s], f["out0"][s] = uid, now, 0, 0
            f["site"][s] = -1
            for k in range(nsites):
                if np.hypot(world.x[s] - f["site_x"][k], world.y[s] - f["site_y"][k]) < arrive:
                    f["site"][s] = k
                    break
            continue
        # the sites: an arrival, timed against the site's burst
        k = int(f["site"][s])
        if k >= 0 and np.hypot(world.x[s] - f["site_x"][k], world.y[s] - f["site_y"][k]) > arrive + 1.0:
            f["site"][s] = -1
        if f["site"][s] < 0:
            for k in range(nsites):
                if np.hypot(world.x[s] - f["site_x"][k], world.y[s] - f["site_y"][k]) < arrive:
                    f["site"][s] = k
                    p = phase_of(f, k, tick)
                    if 0 <= p < burst:
                        f["during"][k] += 1
                    else:
                        f["off"][k] += 1
                        if wait_of(f, k, tick) <= before:
                            f["pre"][k] += 1
                    break
        # the huts
        was = int(f["hut"][s])
        if was < 0 and now >= 0:  # in
            h = int(world.holding[s])
            if h >= 0 and int(world.item_kind[h]) in (BERRY, CHUNK):
                tally[T["hoarded"]] += 1
                world.events.append({"what": "hoard", "uid": uid, "hut": now, "item": int(world.item_kind[h]),
                                     "x": float(world.x[s]), "y": float(world.y[s])})
            if raid[0] == HUNTING:
                nearest = np.inf
                for k in range(len(f["bx"])):
                    if f["alive"][k]:
                        d = float(np.hypot(world.x[s] - f["bx"][k], world.y[s] - f["by"][k]))
                        nearest = d if d < nearest else nearest
                if nearest < float(cfg["close"]):
                    tally[T["sheltered"]] += 1
                    world.events.append({"what": "sheltered", "uid": uid, "hut": now, "beast": round(nearest, 2),
                                         "x": float(world.x[s]), "y": float(world.y[s])})
            if f["left_uid"][now] >= 0 and f["left_uid"][now] != uid and tick - f["left_at"][now] <= swap:
                tally[T["let_in"]] += 1
                world.events.append({"what": "let_in", "uid": int(f["left_uid"][now]), "to": uid, "hut": now,
                                     "x": float(world.x[s]), "y": float(world.y[s])})
                f["left_uid"][now] = -1
            f["in_uid"][now], f["in_at"][now] = uid, tick
        elif was >= 0 and now != was:  # out
            if (world.bump[s] > 0.0 and f["in_uid"][was] >= 0 and f["in_uid"][was] != uid
                    and tick - f["in_at"][was] <= swap):
                tally[T["shoved_out"]] += 1
                world.events.append({"what": "shoved_out", "uid": uid, "by": int(f["in_uid"][was]), "hut": was,
                                     "x": float(world.x[s]), "y": float(world.y[s])})
            elif held[was] >= full:
                f["left_uid"][was], f["left_at"][was] = uid, tick
        f["hut"][s] = now
        # the raid: calls in its window, calls heard by those outside at its start
        if world.calling[s, 0] >= 0 and world.call_at[s] < 0:  # a call begun at this moment
            if window:
                tally[T["alarm_calls"]] += 1
                f["raid_calls"][-1] += 1
                world.events.append({"what": "alarm", "uid": uid, "x": float(world.x[s]), "y": float(world.y[s])})
            else:
                tally[T["calm_calls"]] += 1
        if t0 >= 0 and tick - t0 < int(float(cfg["judge"]) / dt) and f["out0"][s] and world.echo_until[s] > tick:
            f["heard"][s] = 1
    tally[T["alarm_moments" if window else "calm_moments"]] += len(slots)
    if judge:  # five seconds into the raid: who is inside, who heard a call, who shares a hut
        inside = 0
        for i, s in enumerate(slots):
            inside += 1 if hut[i] >= 0 else 0
            if f["out0"][s]:
                key = ("heard_" if f["heard"][s] else "quiet_") + ("in" if hut[i] >= 0 else "out")
                tally[T[key]] += 1
        f["raid_in5"][-1] = inside
        _pairs(world, f, slots, hut)


def _kin(world, a: int, b: int) -> tuple[bool, bool]:
    """Whether two bodies are of one line (``family``), and whether they are close kin (a
    parent and its young, or young of one parent)."""
    line = bool(world.family[a] == world.family[b])
    pa, pb, ua, ub = int(world.parent[a]), int(world.parent[b]), int(world.uid[a]), int(world.uid[b])
    close = pa == ub or pb == ua or int(world.parent2[a]) == ub or int(world.parent2[b]) == ua or (pa >= 0 and pa == pb)
    return line, close


def _pairs(world, f, slots, hut) -> None:
    tally = f["tally"]
    n = len(slots)
    for i in range(n):
        for j in range(i + 1, n):
            a, b = int(slots[i]), int(slots[j])
            line, close = _kin(world, a, b)
            tally[T["pop_pairs"]] += 1
            tally[T["pop_kin"]] += int(line)
            tally[T["pop_close"]] += int(close)
            if hut[i] >= 0 and hut[i] == hut[j]:
                tally[T["hut_pairs"]] += 1
                tally[T["hut_kin"]] += int(line)
                tally[T["hut_close"]] += int(close)


def bodies(world, cfg) -> dict:
    """The beasts on the ground, for the eyes: huge animals of their own dark purple, seen from
    far."""
    f = world.extra[NAME]
    on = f["alive"] > 0
    n = int(on.sum())
    return {"x": f["bx"][on], "y": f["by"][on], "r": np.full(n, float(cfg["radius"])),
            "hue": np.full(n, HUE), "rgb": np.tile(COLOUR, (n, 1)), "far": np.full(n, float(cfg["seen"]))}


def sense(world, slots, view, cfg) -> None:
    """The rumble in the ears while the raiders come (from their edge, louder near it, rising),
    then each beast's growl, louder in the nearer ear."""
    from ..world import wrap

    f = world.extra[NAME]
    if not len(slots):
        return
    raid = f["raid"]
    if raid[0] == RUMBLING:
        warn = max(1, int(raid[2]) - int(raid[1]))
        ramp = 0.3 + 0.7 * min(1.0, (int(world.tick) - int(raid[1])) / warn)
        ex, ey = float(f["entry"][0]), float(f["entry"][1])
        d = np.hypot(ex - world.x[slots], ey - world.y[slots])
        loud = 0.8 * ramp * np.maximum(0.0, 1.0 - d / float(cfg["rumble"]))
        side = np.sin(wrap(np.arctan2(ey - world.y[slots], ex - world.x[slots]) - world.heading[slots]))
        for ear, sign in ((0, 1.0), (1, -1.0)):
            view["ears"][:, ear, :] += (loud * (0.65 + 0.35 * sign * side))[:, None] * RUMBLE[None, :]
    for k in np.flatnonzero(f["alive"]):
        d = np.hypot(f["bx"][k] - world.x[slots], f["by"][k] - world.y[slots])
        loud = 0.7 * np.maximum(0.0, 1.0 - d / float(cfg["reach"]))
        side = np.sin(wrap(np.arctan2(f["by"][k] - world.y[slots], f["bx"][k] - world.x[slots]) - world.heading[slots]))
        for ear, sign in ((0, 1.0), (1, -1.0)):
            view["ears"][:, ear, :] += (loud * (0.65 + 0.35 * sign * side))[:, None] * GROWL[None, :]


def draw(world, cfg):
    f = world.extra[NAME]
    tick, dt = int(world.tick), world.rules.dt
    burst = int(float(cfg["burst"]) / dt)
    sites = []
    for k in range(len(f["site_x"])):
        p = phase_of(f, k, tick)
        sites.append([round(float(f["site_x"][k]), 2), round(float(f["site_y"][k]), 2),
                      float(cfg["site_r"]), bool(0 <= p < burst), round(wait_of(f, k, tick) * dt, 1)])
    raid = f["raid"]
    return {"feast": {
        "sites": sites,
        "raid": {"phase": PHASES[int(raid[0])], "x": round(float(f["entry"][0]), 2),
                 "y": round(float(f["entry"][1]), 2), "since": round((tick - int(raid[1])) * dt, 2),
                 "warn": float(cfg["warn"]), "next": round(max(0, int(raid[3]) - tick) * dt, 1)},
        "beasts": [[round(float(f["bx"][k]), 3), round(float(f["by"][k]), 3), round(float(f["bh"][k]), 3),
                    int(tick < int(f["rest"][k]))] for k in np.flatnonzero(f["alive"])],
        "beast_radius": float(cfg["radius"]), "full": int(cfg["full"])}}


def reading(world, cfg=None) -> dict:
    """The run's readings so far, from the scenario's tallies (``TALLY``, the raids' rows)."""
    f = world.extra[NAME]
    cfg = cfg or {**KEYS, **(world.rules.scenarios.get(NAME) or {})}
    t = {name: int(f["tally"][k]) for k, name in enumerate(TALLY)}
    dt = world.rules.dt
    burst, before = float(cfg["burst"]), float(cfg["before"])
    chance = sum(float(f["off"][k]) * before / (float(f["period"][k]) * dt - burst) for k in range(len(f["off"])))
    pre = int(f["pre"].sum())
    heard = t["heard_in"] + t["heard_out"]
    quiet = t["quiet_in"] + t["quiet_out"]
    alive = f["raid_alive"]
    shelter = [round(float(f["raid_in5"][k]) / max(1, int(alive[k])), 3) for k in range(len(alive))]
    return {
        "arrivals": {"before": pre, "off": int(f["off"].sum()), "during": int(f["during"].sum()),
                     "chance": round(chance, 3)},
        "anticipation": round(pre / chance, 3) if chance > 0 else None,
        "raids": t["raids"], "beast_bites": t["bites"], "beast_kills": t["kills"],
        "raid_seconds": [round(float(v) * dt, 1) for v in f["raid_t0"]],
        "raid_generation": [round(float(f["raid_gen"][k]) / max(1, int(alive[k])), 2) for k in range(len(alive))],
        "raid_kills": [int(v) for v in f["raid_kills"]], "raid_calls": [int(v) for v in f["raid_calls"]],
        "shelter": shelter, "shelter_at_rumble": [round(float(f["raid_in0"][k]) / max(1, int(alive[k])), 3)
                                                  for k in range(len(alive))],
        "alarm_calls": t["alarm_calls"],
        "alarm_rate": round(t["alarm_calls"] / max(1, t["alarm_moments"]) / dt, 5),
        "calm_rate": round(t["calm_calls"] / max(1, t["calm_moments"]) / dt, 5),
        "sheltered_if_heard": round(t["heard_in"] / heard, 3) if heard else None,
        "sheltered_if_quiet": round(t["quiet_in"] / quiet, 3) if quiet else None,
        "heard": heard, "quiet": quiet,
        "hoarded": t["hoarded"], "shoved_out": t["shoved_out"], "let_in": t["let_in"],
        "sheltered_close": t["sheltered"], "crowds": t["crowds"],
        "kin_in_huts": round(t["hut_kin"] / t["hut_pairs"], 3) if t["hut_pairs"] else None,
        "kin_in_all": round(t["pop_kin"] / t["pop_pairs"], 3) if t["pop_pairs"] else None,
        "close_in_huts": round(t["hut_close"] / t["hut_pairs"], 3) if t["hut_pairs"] else None,
        "close_in_all": round(t["pop_close"] / t["pop_pairs"], 3) if t["pop_pairs"] else None,
    }


def stage(world) -> None:
    """A staged world for the port's gate (``world_replay.py record --stage feast``): two bodies in
    each hut (one facing its way out), two at its door facing in, the first of those carrying a
    berry, the rest where they stood. No draw."""
    from ..world import BERRY

    living = [int(s) for s in np.flatnonzero(world.alive)]
    k = 0
    for c in range(len(world.cave_x)):
        cx, cy, door = float(world.cave_x[c]), float(world.cave_y[c]), float(world.cave_door[c])
        ux, uy = float(np.cos(door)), float(np.sin(door))
        places = [(cx - 0.28 * uy, cy + 0.28 * ux, door), (cx + 0.28 * uy, cy - 0.28 * ux, door + np.pi),
                  (cx + 1.9 * ux, cy + 1.9 * uy, door + np.pi), (cx + 2.6 * ux - 0.3 * uy, cy + 2.6 * uy + 0.3 * ux, door + np.pi)]
        for j, (x, y, h) in enumerate(places):
            if k >= len(living):
                return
            s = living[k]
            k += 1
            world.x[s], world.y[s], world.heading[s] = x, y, h
            if j == 2:
                item = world._add_item(BERRY, x, y, float(world.rules.berry), float(world.rules.plant_hues[0]))
                world.holding[s], world.item_by[item] = item, s
