# Learning physical spider

A [Cadence](https://github.com/muellerberndt/cadence) brain in an eight-legged body simulated by
[MuJoCo](https://mujoco.org). The body has mass and can tilt, slip, stumble and fall. One brain
lives one continuing life in it and learns to walk from the world's reward alone.

**Where it stands (2026-12-16).** A newborn learns to walk from its own progress, with no shaping:
on flat ground two of two went 452 and 483 m per 10,000 moments (about 93 cm/s) by moment 100,000,
about six times the founder before ("Cadence 0.110.0" below). Following a course and walking on
`hills` and `steep` are unmeasured with this founder.

This README describes the project as it stands at its last commit. The page ships with a later founder, body and layout,
which learn slower (["The founder as shipped"](#the-founder-as-shipped)). The readings that led here (earlier bodies, founders, laws and
live lives' schedules) are in
[the README of v0.8.0](https://github.com/blumenkistl/learning-physical-spider/blob/v0.8.0/README.md).
The rules the project keeps are in [AGENTS.md](AGENTS.md).

![The page with the robot look: the life's readings and the reward term by term on the left, the robot spider with its name on its abdomen walking on the steep hills among shrubs, on meadow and gravel, in the middle, the brain's neurons, the world's and the body's settings and the Cadence and MuJoCo versions on the right](screenshots/robot.png)

*The page with the robot look (body `999824f0c662c374`, a slot per leg, `recall=true`, flat, at moment 86,233).*

![The page with the tarantula look: the life's readings and the reward term by term on the left, the tarantula walking on the rocks among many shrubs, on meadow and gravel, in the middle, the brain's neurons, the world's and the body's settings and the Cadence and MuJoCo versions on the right](screenshots/tarantula.png)

*The page on an earlier life (body `2e3c21532be30ecf`, a slot per pair, the hills).*

## Installation

From nothing to the page, on a new computer:

```sh
git clone https://github.com/muellerberndt/cadence-demos.git
cd cadence-demos/spider
sudo apt install python3-venv python3-pip             # once, on Debian or Ubuntu; WSL2 too
python3 -m venv .venv                                 # the project's own Python, in .venv/
.venv/bin/python3 -m pip install --upgrade pip
.venv/bin/python3 -m pip install -r requirements.txt
.venv/bin/python3 -m pytest                            # 182 pass, in a few minutes
.venv/bin/python3 server.py                            # then open http://127.0.0.1:8080
```

The venv keeps the project's packages apart from the system's. It needs no activation: every
command in this README names `.venv/bin/python3`. Whoever prefers it activates it with
`source .venv/bin/activate` and writes `python` instead. `.venv/` is gitignored, and so is
`runs/`, where the server saves the life and continues it from.

`requirements.txt` brings everything: `cadence-net[fast]==0.110.0` (the brain; `[fast]` is numba
and scipy, the compiled CPU path), `mujoco==4.2.0` (the physics, a wheel that needs no system
library and no display), numpy, aiohttp (the server) and pytest with its plugins (the tests).

MuJoCo is 4.2.0 since 2026-12-19, and 4.0.1 before. Every reading in this README was made under 4.0.1. Under
4.2.0 the same body moves the same within about 1e-9 at first; this grows to more than a millimetre after
some 260 moments on `flat`, and is 0.5 mm after the first moment on `rocks`. A life saved under 4.0.1
loads and continues, and the load notes that the continuation is not bit-identical; under 4.2.0 itself
continuation stays exact. Physics alone took 3.3 ms a moment on `flat` against 5.2 under 4.0.1, and 16.8
against 18.7 on `rocks` (400 moments, random commands, this machine).
CPU only: nothing installs torch or CUDA, and no graphics card is used. Developed on Python 3.12
under Linux (WSL2). The tests, the page's gate and the promise test also pass on macOS (Apple silicon, Python 3.13).
Windows without WSL is untried.

## How to get your spider running

```sh
.venv/bin/python3 server.py
```

Since 2026-12-19 a fresh start takes the owner's settings of that day: 20 a metre, backward charged in full
(`backward_pay` 1), some shrubs on the plane, every hint off, the life at the page's `max` pace (as fast as the
machine runs it; `--pace 20` is the world's own time), and a founder with maturity and with the recall memory
keeping a moment for good from 32 tellings. Until then it was 40 a metre, backward free, no shrubs, 20 moments a
second and `recall_kept` 8.

A newborn gets a slot per leg, the founder's layout since 2026-12-19. In the measurement below a slot per pair
went further (`--layout pair`).

1. **Let it learn to walk.** Flat ground, no course, every hint at 0: the law the measurement below was
   made under, but for the shrubs, which it had none of (`--shrubs none` gives that). As shipped little shows in the first 30,000 moments;
   by 50,000 a newborn makes about 20 m forward per 10,000 moments (["The founder as shipped"](#the-founder-as-shipped)).
2. **Lower `pay per metre` to 10** on the page once it runs about 40 cm/s (the two measured lives: moment
   40,000), so that the cap does not hide further speed.
3. **Then give it more to learn**: a course, `hills`, `steep`. Unmeasured with this founder.

A newborn cannot steer, so under a course much of its walking is not paid, and charges that outweigh its
first steps teach it to stand in place. Change one thing at a time and give it 30,000 moments.

The server saves the life in `runs/` and continues it from there. For a new life press reset on the page, or
stop the server, move `runs/spider.*` aside and start it again. After a Cadence or code update do the second:
a running server keeps the old code, and loading an old save fills the page's birth fields with its genes.

## Cadence 0.110.0 and its founder (`spider/brain.py`)

From 2026-12-16 the brain lives by Cadence 0.110.0 and the founder has the settings Cadence's author
recommends for this body; its docs/life.md raises a spider of 544 senses (this body's before the touch sense and the sight) and four slots of 27.

| gene | founder of 2026-12-13 | since 2026-12-16 |
| --- | --- | --- |
| `arousal.threshold` | 0.2 | 0 (awake at every moment) |
| `apical` (new here) | none | 0.1 |
| `temperature` | 0.3 | 0.1 |
| `eta`, `eta_bias` | 0.03, 0.003 | 0.1, 0.01 |
| `eta_critic` | 5 | 0.3 |
| `hold` | 0.9 | none |
| `history_decays` | 0, 0.8, 0.97, 0.99 | none |
| `sensory_scale` | 4 | 1 |

**What was wrong.** Until 0.108 the phases that score an act stopped before the reward's signal reached
the module, and the actor's step had no bound, so the association drifted to its rails and stayed there
(it latched: the same answer in nearly every pose). On a copy of a live life (seed 0, `leg`, 4,884,776
moments, 600 moments more) 96 % of the association's outputs lay within 0.02 of 0 or 1, and the
eligibility of the senses' synapses into the module was 1.1e-8 under 0.108.0 and 9.8e-6 under 0.110.0.

**The measurement.** Newborns of body `999824f0c662c374`, flat, all four senses, seeds 0 and 1, 100,000
moments, paid 20 a metre forward and charged as much backward, nothing else. Metres forward per 10,000
moments (seed 0 / seed 1):

| moments | before, 0.108.0, `pair` | since, 0.110.0, `pair` | before, `leg` | since, `leg` |
| --- | --- | --- | --- | --- |
| to 10,000 | 17 / 15 | 20 / 22 | 13 / 18 | 11 / 8 |
| to 30,000 | 63 / 57 | 179 / 100 | 40 / 32 | 51 / 34 |
| to 50,000 | 71 / 67 | 361 / 356 | 50 / 65 | 139 / 76 |
| to 70,000 | 71 / 71 | 412 / 438 | 63 / 76 | 239 / 162 |
| to 90,000 | 69 / 84 | 428 / 484 | 64 / 80 | 287 / 267 |
| to 100,000 | 72 / 83 | 452 / 483 | 66 / 79 | 308 / 324 |
| association at a rail, last reading | 97 / 99 % | 55 / 59 % | 100 / 100 % | 40 / 53 % |

Two seeds each, version and genes changed together, so the table does not say which did what. Cadence's
own recipe (besides these, `gamma` 0.9, `lam` 0.8, `need` 0, its own working trace) went 471 / 439 in
its last 10,000. Not measured: `hills`, `steep`, a course, the shaping hints.

**The pay per metre, once the body runs.** At 20 a metre the cap of 0.5 a moment is reached at 50 cm/s, so more
speed earns no more. The same two `pair` lives with the pay lowered to 10 at moment 40,000 went
447 / 454 m in the 10,000 moments to 60,000 and 547 / 590 in those to 100,000, against 394 / 416 and 452 / 483 left
at 20.

**Lives saved before.** Such a life goes on with its genes, which a load names, and with the step it was
born with: Cadence keeps the old rule for a brain saved by 0.109.0 or earlier. Only a newborn gets the
new one. `FOUNDER_2026_12_13` with `history_decays=0,0.8,0.97,0.99` and `recall=false` as genes gives the
founder before.

### The recall memory in the founder

From 2026-12-19 the founder is born with Cadence's recall memory (`recall=true`) and its options: `recall_strength`,
`recall_importance`, `recall_consolidation` 0.1, `recall_match` 0.5, `recall_kept` 32 (8 until the same evening, Cadence's own;
the owner's choice, unmeasured) and `recall_sense` 8. It is the
owner's choice, made without a nursery comparison against `recall=false` at matched moments and seeds: an exception
to this project's rule for founder genes, named here as one. Nothing in this README says the memory helps this body
walk. The memory was the founder's once before, from 2026-12-12, and was taken out on 2026-12-13.

What is counted: a newborn with every sense has 2,587 neurons with the memory and 1,089 without under a slot per leg,
2,479 and 981 under a slot per pair (2,395, 1,025, 2,287 and 917 before the prey sight of 2026-12-20; 2,203, 961, 2,095
and 853 before the vibration sense that day). A reading of a life names
its genes, so one made with `recall=false` says so. A life saved under the founder of 2026-12-16 goes on without the
memory; a load names `recall=False` in its genes. `--gene recall=false` gives that founder's newborn.

### Maturity in the founder

From 2026-12-19 the founder is also born with Cadence's maturity (`maturity=true`, `maturity_scale` 10,
`maturity_recovery` 200,000). The brain counts how much it has changed its actor's synapses; the more it has, the
smaller its steps (half at the scale), and a brain that learns nothing for long grows young again over about
200,000 moments. Cadence's docs give it for a brain that keeps learning after it has a skill this learning should
not erase. It is the owner's choice, made without a nursery comparison against `maturity=false`: another
exception to the rule for founder genes, named here as one. Not measured on this body: whether a walk is kept
better, or learned slower. `--gene maturity=false` gives the brain without it. Every save of the founder of that
day without maturity is of body `999824f0c662c374`, which no later body continues.

### The founder as shipped

Newborns with every setting as the page ships it (slot per leg, recall, maturity, body `3fb856595553ae40`, every sense, some
shrubs, 20 a metre, no hints, no food), 50,000 moments, 2026-12-31, on a Mac (`evidence/newborn-2026-12-31.json`):

| metres forward | seed 0 | seed 1 | random |
| --- | --- | --- | --- |
| first 10,000 moments | 1.8 | 8.9 | 4.5 |
| last 10,000 moments | 22.1 | 17.9 | 5.7 |
| from birth at the end | 4.9 | 5.9 | 6.5 |

Both learn, and neither has come farther from its birth than random moves have. The founder of 2026-12-16 went 139 and 76 m in its
10,000 moments to 50,000 with the same seeds and a slot per leg (the table above), before recall, maturity, the stronger
adhesion, the later senses and the shrubs. Which of these costs the pace is not measured.

## The body (`spider/model.py`)

Body `3fb856595553ae40` since 2026-12-19, the body before (`999824f0c662c374`) with a stronger adhesion. The numbers are chosen and unmeasured; the proportions are by eye after a photograph
of a red-knee tarantula. `MODEL_DIGEST` names the body, and a save continues only in the body it was made in.
The page draws the body as a robot on a first visit and can draw it as the tarantula (`look` in the body panel,
kept in the browser): only the drawing changes; the model, its digest and the life stay the same.

- **Torso:** a free body of 22 g, 65 % in the prosoma and 35 % in the abdomen, with a head and a waist that
  touch the floor but carry no mass. With the legs 30 g.
- **Eight legs** (L1..L4, R1..R4) of 0.62, 0.57, 0.53 and 0.65 m, each with three joints:

  | joint | range | most torque | free speed |
  | --- | --- | --- | --- |
  | hip swing (+ forward) | ±0.6 rad | 0.06 N·m | 6 rad/s |
  | hip lift (+ up) | 0 to 1.6 rad | 0.06 N·m | 6 rad/s |
  | knee (+ up and out) | −0.5 to 1.0 rad | 0.04 N·m flexing, 0.02 extending | 10 rad/s |

- **Muscles** are MuJoCo position servos, one per joint. Damping is torque over speed, so a stronger muscle is
  not a faster one: `RATE_SCALE` sets the speed.
- **Feet:** a 16 mm sphere (friction 0.5) that a 0.15 N adhesion draws to the floor, and a folding claw
  (friction 1.8) that holds against slipping back and gives way forward.
- **Physics:** 1 ms steps, 50 per moment, `implicitfast`, elliptic friction cones, stiff contacts, 20 `noslip`
  passes so a standing foot does not creep.

**What this body can do.** A scripted alternating tetrapod outside any life (6,000 moments, one run each, the
best of half-cycles 3, 4 and 6; 2026-12-14) went 128.7 cm/s on `flat` and 62.2 cm/s on `steep`. With the hips
of the body before (0.02 N·m, half the speed) it went 38.8 and 23.6, and 5.4 where `steep` rises more than 10
degrees. A gait that never steers can wedge itself: some half-cycles stalled on `steep`. Measured on body
`999824f0c662c374`, with 0.1 N of adhesion; not repeated on this body.

**Climbing and the adhesion.** A probe outside any life (2026-12-19, MuJoCo 4.2.0, one run each): every muscle
holds its setpoint, the slope is gravity tilted by its angle on the plane, and the adhesion is set at run time.
Standing on all eight feet for 10 s, the body slid at 30 to 60 degrees with no adhesion, and held at 90 degrees
in every direction with 0.1 N or more. Lifting a foot on the level, every leg lifted its foot clear at up to
0.15 N; at 0.18 the hind legs did for 95 % of a second, at 0.2 for 35 %, and at 0.3 no leg did. With legs
raised on the slope, head uphill (sideways at 0.15 N it held throughout):

| adhesion | one leg raised | four legs raised (L1 R2 L3 R4) |
| --- | --- | --- |
| 0.1 N | held to 60 degrees, fell from 75 | held to 45 degrees, fell from 60 |
| 0.15 N | held to 90 degrees | held to 60 degrees, fell from 75 |

So at 0.15 N a body that raises one leg at a time holds on a wall, and a tetrapod gait holds to 60 degrees. That
it can climb is not measured: no arena has a wall, the step from the floor onto a wall is untried, and no
brain has learned it. Chosen by the owner on this probe.

## A moment (`spider/body.py`)

1. The brain answers with `decrease / hold / increase` for each of the twenty-four joints. The layout says how:
   `leg` (the founder since 2026-12-19: eight slots of 27), `pair` (four slots of 27, a diagonal pair of legs
   sharing an answer; the founder's from 2026-11-17) or `joint` (twenty-four slots of 3).
2. A command sets that joint's setpoint to the low or high end of its range; `hold` keeps it.
3. MuJoCo runs 50 steps, 0.05 s.
4. The moment returns the progress along the heading, the motion over the ground, the turn, the feet planted
   at both its ends and the torso's uprightness.

There is no gait generator, balance controller or smoothing between brain and muscles. `state_dict` and
`restore` keep MuJoCo's full integration state: a continued world is bit-identical to the uninterrupted one on
the same machine and MuJoCo version (tested).

## The senses (`spider/senses.py`)

Through a population code of 8 inputs a reading: the 24 joint angles, the 24 setpoints, forward speed, yaw
rate, roll and pitch; and one contact flag per foot. Eight options, all on unless the birth says otherwise
(`--no-compass` and so on, or the page's birth boxes, which `touch`, `sight`, `vibration` and `prey_sight` have none of), make it
745 inputs:

- `compass`: the heading, which a course needs;
- `ground`: the body's motion over the ground;
- `up`: the world's up in the torso's own frame, which tells the back from a side;
- `load`: each foot's contact force as a share of the body's weight.
- `touch`: a spider's touch hairs, nine flags, one per leg and one for the body's front, up while it presses
  against a shrub or ground steeper than 40 degrees, as a rock's side is. Without shrubs it is quiet on `flat`,
  `hills` and `steep`. The founder's since 2026-12-16, the owner's choice: whether a brain makes use of it is not
  measured, and the readings here are of lives without it.
- `sight`: how far the nearest obstacle is in eight sectors round the heading, up to 1.5 m from the torso's
  centre: on each side 0 to 15, 15 to 45, 45 to 90 and 90 to 180 degrees. An obstacle is a shrub's solid part
  or ground that rises 5 cm within 6, as a high rock's side does; low rocks are overlooked. It tells a distance,
  not a way round: going round is the brain's to learn. The founder's since 2026-12-17, the owner's choice and
  unmeasured like `touch`. A saved life without it continues without it.
- `vibration`: a spider's slit sensilla feeling prey, how strongly each foot on the floor feels the grasshoppers'
  steps, each giving `(1 - distance / 4 m)` squared (faint far off, rising ever faster as it nears: 0.56 at 1 m, 0.25
  at 2 m, 0.06 at 3 m), summed to at most 1; a lifted foot feels nothing. Eight readings more.
  It tells no way: that lies in the differences between the legs. Without grasshoppers it is quiet. The founder's
  since 2026-12-20, the owner's choice and unmeasured; a saved life without it continues without it.
- `prey_sight`: a hunting spider's eyes on its prey, how far the nearest grasshopper or beetle is in the sight's
  eight sectors, up to 4 m from the torso's centre; one caught and being eaten is seen where it lies. It tells
  where; how to get there or to stay and eat is the brain's to learn. Added on the owner's choice after a
  live body that walked well had eaten 24 in 371,000 moments, all found by chance as far as anyone can tell. The
  founder's since 2026-12-20, unmeasured; a saved life without it continues without it.

## The reward (`spider/life.py`)

Progress along the body's own heading pays `pay_per_metre` (20 as shipped since 2026-12-19, 40 before), at most
0.5 a moment either way. Standing in place pays nothing; backward costs `backward_pay`'s share of a metre forward
(1 as shipped since 2026-12-19, 0 before: free).

| setting | what it changes in the outcome |
| --- | --- |
| `backward_pay` | a metre backward costs this share of a metre forward |
| `course` | pays metres along one fixed heading instead of the body's own |
| `strict` | under a course, pays the lesser of the course and the body's own heading |
| `window` | pays the mean progress of this many moments |
| `carry`, `carry_back` | forward pays only with the belly off the floor; backward on the belly is then free |
| `meal_pay` | given beside the cap each moment the head eats a grasshopper it caught (1 as shipped since 2026-12-20; 0 unpaid) |

Food is an outcome of the world's, and no hint about walking: it is paid only where you have placed grasshoppers
(the food panel). The head or a front foot touching a grasshopper catches it: it walks no more and struggles where
it was held. Each moment the head stays at it (within 5 cm more) it is eaten and pays `meal_pay`, beside the cap,
so that such a moment can bring up to 1.5; after 40 moments of eating, 2 s of the body's world, it is gone and
counted eaten. A body that walks off leaves it lying and eats on when it comes back. 1 is where Cadence's actor
saturates (its `dopamine_cap`), the strongest a moment can be felt, and it falls on the moments the head stays at
its prey, which the vibration sense feels struggling. Unmeasured. The prey sight (since 2026-12-20) tells a newborn where the nearest is; whether it learns to go there is unmeasured. `approach_pay`, a hint below, pays the going there at once.

The hints are shaping, and none of them is an outcome: all off as shipped, and none measured with this founder.

| hint | taken (or given) for |
| --- | --- |
| `stance_pay`, `stance_floor`, `stance_upright` | each foot short of the floor (4); on its back a body's feet do not count |
| `stand_pay` | given: upright, belly up, enough feet planted |
| `touchdown_pay` | given: a foot set down after more than `idle_moments` aloft |
| `slip_pay` | each metre a foot slides along the floor while down (a dragged leg); since 2026-12-21 |
| `approach_pay` | given per metre closed on the nearest food in sight (4 m), taken per metre gone away; since 2026-12-20 |
| `idle_leg_pay`, `idle_moments`, `idle_height` | a leg held up too long, in full from `idle_height` metres |
| `low_pay`, `rear_pay` | the prosoma, the abdomen below its ride height |
| `head_pay` | the head on the floor |
| `upright_pay` | tilt from level |
| `yaw_pay` | each radian turned |
| `sway_pay`, `sway_moments` | motion back and forth that nets nothing |
| `torque_pay` | the muscles' effort |

The terms are summed and held within ±0.5, all but the meal, which is paid beside the cap. Where the charges outweigh the progress no act pays, and where they
reach the cap every act pays the same: in both the brain learns little. The page shows each term, `given` and
`taken`, and the worst charge the hints can make. A law changed live is noted and counted: the life is a schedule.

## The arenas (`spider/body.py`)

`--arena` or the page's select; the arena is set, saved and counted with the law and does not change the body.

- `flat`: MuJoCo's plane, the founder's.
- `hills`: four cosine waves, about ±6 cm, half of it steeper than 3.5 degrees, at most 8.
- `steep`: the same waves at 2.5 times the height, about ±15 cm, half of it steeper than 9 degrees, at most 20.
- `rocks`: rolling ground with angular rocks, boulders and level plateaus, the same in every life.
- `boulders` (since 2026-12-22, to climb on; in place of `ledges`, terraced crags of the height field, 2026-12-19 to
  2026-12-21): level ground with heaps of broken stone lying on it, in six of ten cells of a 5 m lattice. A heap is
  one great stone and up to three smaller ones leant against its flanks, so the great one can be climbed by them. A
  stone is the convex hull of a ring of 14 points on the ground and a rounded cap of 30 points above it, each drawn
  in or out by up to 12% of the stone's height and broken by four flat faces leaning upward, as a split rock is, cut
  level 2 cm under the ground. Its flank meets the ground at about 25 degrees near the terrain's origin, where a life
  on it was born, and about 50 degrees from 30 m on; the heaps grow higher and gather more stones with the distance,
  so a body that walks meets harder ones as it goes:

  | distance from the origin | heap heights | stones in a heap | steepest face of a stone (median) |
  | --- | --- | --- | --- |
  | under 8 m | 12 to 29 cm | 1 | 32 degrees |
  | 10 to 14 m | 25 to 45 cm | 1 to 2 | |
  | 18 to 22 m | 42 to 73 cm | 1 to 3 | 40 degrees |
  | 30 m and on | 47 cm to 1.16 m | 1 to 4 | 49 degrees |

  The first stones of 2026-12-22 were rounds sunk into the ground, the steepest face of each 87 to 88 degrees
  (median) and half their surface steeper than 45; the owner found them too steep for the spider, and they were
  reshaped the same day. A stone is at most about 4 m long.

  No stone reaches within 1.5 m of the origin, and no shrub stands on a stone or against it. Each stone is a MuJoCo
  mesh geom of the world on the plane, as a shrub is a geom, and the page draws the hull MuJoCo holds (fetched from
  `/api/stones` when the world is laid again). Why: on `ledges`, a live body's legs went into the crags, up to 33 cm
  deep in a minute's readings of one life (2026-12-22, 163 of its leg points more than 3 cm inside), and a pushed
  flat ellipsoid went through an upright wall of the field at its 1 cm samples, where the same wall held at 1.5 cm and
  coarser. Pressed against six stones of 0.89 to 0.98 m with a force of its own weight for 400 moments under random
  commands, the body's leg joints stayed within 0.9 cm of the stones' surface (readings of one machine). A life saved
  on `ledges` goes on on `boulders`, raised out of any stone it would stand in. Chosen, not measured: whether a body
  climbs them is untried. Physics took 2.8 ms a moment among 42 stones under random commands, against 2.5 on `flat`.

`hills`, `steep` and `rocks` are MuJoCo height fields, sampled every 5 cm (every 1 cm on `rocks`, so that edges
stay sharp), with libccd for their contacts: MuJoCo's own convex collision pressed the claws sideways where no wall
was. `flat` and `boulders` are the plane. A recentre moves the ground and the stones with the body.

Shrubs (`--shrubs none|some|many`, or the page's select; some as shipped since 2026-12-19, none before) stand on any arena: bushes,
ferns and tufts of grass at fixed places, about 100 or 240 of them on the plane's 23 m square. They are solid and
in the way, and belong to the law as the arena does. A bush is solid but for its outer leaves; of a fern or a tuft
only the stock is. None is laid within 70 cm of the body.

Grasshoppers (since 2026-12-20, to be the spider's food later) are placed by you: in the page's food panel choose
the grasshopper, press place and click on the ground (a drag turns the view, Esc stops); scatter 20 lays twenty spread
evenly over the arena, grasshoppers and beetles in turn, none within 1 m of the spider; clear takes them all
away, 50 at most. Beside the grasshopper the panel offers a beetle (since 2026-12-20, the owner's choice): small,
broad and slow, about 14 cm long as drawn, walking a 15 cm circle, caught, eaten and paid the same way. With refill ticked every grasshopper eaten comes back at once, 1 to 3 m from the spider in a
direction drawn from the meal's number (the switch is the world's and saved with it). Their places are the world's, on the arena: saved with the life, and kept where they are when a
recentre puts the body back in the middle (the ground under them moves with the body, so they sit on new ground). Each, about
40 cm long, walks round a circle of 30 cm about its place, breathes, sways its antennae, and from time to time stops to sing with its
hind legs or to hop straight up. Where on its circle one is goes by the world's clock and is the server's: the
spider's head or a front foot (L1, R1: a spider pins its prey with its front legs) touching it catches it, the
head held at it eats it over 40 moments, and `meal_pay` pays each of them ("The reward"). They have no geom, so the physics is
unchanged; the vibration sense feels them and the prey sight sees them.

## The brain, live (`spider/life.py`)

The page's "brain, live" fields retune the living brain through Cadence's `retune`. Weights, traces, memories
and the pending act are kept; each change is noted, counted in `gene_changes` and saved with the life, and a
reset starts the newborn's genes again.

| field | founder | does |
| --- | --- | --- |
| `eta` | 0.1 | the actor's learning rate; the bias rate keeps its tenth |
| `temperature` | 0.1 | how widely every answer is sampled |
| `fallen temperature` | 1.5 | stands in for `temperature` once the body has lain 200 moments, until it is upright again; empty for off |
| `stuck temperature` | off | stands in for `temperature` while the body, upright, has moved less than 0.1 m over 200 moments, until it moves again; empty for off |
| `heat` | 2 | one slot at a time samples at `1 + heat * drop` times the temperature, the drop being the reward's fall below the usual |
| `need` | 0.2 | the reward a moment below which the brain wants more; at threshold 0 it is awake anyway |
| `entropy` | 0 | pulls toward an even policy |
| `consolidation` | 0.1 | the rate at which the recall memory teaches the cortex the paid acts it needed the memory's read for (Cadence's `recall_consolidation`); not there for a brain born with `recall=false` |
| `kept` | 32 | the depth, in tellings, from which the recall memory keeps a moment for good (Cadence's `recall_kept`, 8 its own and the founder's until 2026-12-19); not there with `recall=false`; unmeasured here. Cadence 1.0.0rc1 fixes it at 8 |

`fallen temperature` is help from outside the brain: the application watches the body and retunes the
temperature. What is tried and learned stays the brain's, and nothing puts the body on its feet. It was added on the
owner's choice after a live body (2026-12-17, `recall=true`, temperature 0.2) lay on its back for 887,657 moments and
was up within about 900 once its temperature was set to 1 by hand: one life, one fall, and no comparison. Since
2026-12-20 a newborn has it at 1.5 (at 1 earlier that day), by the owner's choice and with no comparison either; it was off before, and a life
saved without it stays without it. A reading of a life with it names it.

`stuck temperature` is the same help for a body that stands upright and does not move: against a shrub, a rock or a
wall, or motionless for nothing. Added on the owner's choice (2026-12-21) after a live body hung at a shrub; off for a
newborn, unmeasured. A lying body is the fallen temperature's; the two never stand in at once.

Other genes are birth options (`--gene name=value`, or the page's birth field), among them `recall=false` (no recall memory),
the heard history (`history_decays`), `hold`, `apical` and the observation codes.

## One life's schedule: the hunter of 2026-12-21

One life on the page, and no measured recipe: its law was changed live eighteen times and held shaping hints all
along (the tables below), and there is no comparison with a life without them. Body `3fb856595553ae40`, Cadence 0.110.0, MuJoCo
4.0.1, seed 0, the founder of 2026-12-19 with recall, layout `leg`, every sense (`compass`, `ground`, `up`, `load`,
`touch`, `sight`, `vibration`, `prey_sight`: 745 inputs, 2,587 neurons), `fallen temperature` 1.5. Saved at moment
3,661,907 and copied to `saves/hunter-2026-12-21/` (untracked).

The law at moment 153 (the save does not keep the birth law): progress at 0.1/m, `backward_pay` 1, `meal_pay` 1,
`low_pay` 0.02, `rear_pay` 0.01, `head_pay` 0.01, `stance_floor` 4 upright, `carry_back`, `idle_moments` 10,
`idle_height` 0.3, `sway_moments` 10, `flat`, no shrubs. Its changes:

| moment | change |
| --- | --- |
| 1,283 | `pay_per_metre` 10 |
| 347,848 | `pay_per_metre` 1 |
| 352,034 | `pay_per_metre` 0.1 |
| 372,394 | `rear_pay` 0.03 |
| 376,401 | `approach_pay` 1 |
| 382,454 | `approach_pay` 10 |
| 383,890 | arena `hills` |
| 387,671 | `idle_leg_pay` 0.01 |
| 399,555 | `stance_pay` 0.001 |
| 416,468 | `pay_per_metre` 1, `approach_pay` 2 |
| 418,996 | arena `flat` |
| 441,385 | `yaw_pay` 1 |
| 443,875 | `yaw_pay` 0.5 |
| 450,609 | `yaw_pay` 0.2 |
| 451,502 | `kept` 16 (a gene; 32 before) |
| 564,133 | `pay_per_metre` 0.3 |
| 710,588 | `yaw_pay` 0.3 |
| 711,234 | `pay_per_metre` 0.4 |

The food was placed by hand, with the food panel and its scatter, `refill` on for most of the life; how much lay
when is not in the save (20 pieces with `refill` on at the save, 16 with it off at moment 3,672,286).

Readings, from the page and the save:

| moment | meals | what was seen |
| --- | --- | --- |
| 351,090 | 41 | walked well under 10/m, in wide circles: 4,198 m forward, 140 m from birth; food met by chance |
| 437,574 | 47 | after `approach_pay` and progress at 1/m: tight circles, about one turn in 5 s with 0.3 m radius |
| 560,655 | 61 | `yaw_pay` 0.2: circling as before, about 5 rad turned per 2.5 m; about one meal per 8,800 moments since 437,574 |
| 3,661,907 | 8,146 | the save: 48,088 m forward, 1,990 m from birth, 6 falls, upright in all but 30 moments |
| 3,672,286 | 8,175 | about one meal per 380 moments since 560,655, twenty times as often; it walks to the food (`approach` given), stops and eats |

The reward a moment, a 30,000 moments' mean, went from about 0 at moment 700,000 (`yaw_pay` taking what the
circles earned) to 0.04 by 1,000,000, 0.07 by 1,250,000 and 0.08 to 0.15 from 2,000,000 on. The meals are
counted in the life (`eaten`); their moments are not kept, so when the hunting began is not known closer than this.

## Running

```sh
.venv/bin/python3 -m pytest                                        # the tests
.venv/bin/python3 -m spider.nursery --moments 3000 --policy brain  # a headless life, measured
.venv/bin/python3 server.py                                        # the page, at http://127.0.0.1:8080, as fast as it runs
.venv/bin/python3 server.py --port 8081 --runs runs/try            # a second life beside it
```

The nursery takes the server's law and birth flags. `--policy random` and `frozen` are the controls. Its
summary reports forward metres and displacement, the share of moments upright, on the back, on the belly and
on the head, the falls and how they ended, feet planted, legs held up and effort: readings, none of them paid.

CPU only: no torch, no CUDA. The package sets one OpenBLAS thread (`spider/__init__.py`) unless the
environment names another count.
