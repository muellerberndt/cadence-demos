# Building on the learning physical spider

This is an application of [Cadence](https://github.com/muellerberndt/cadence). Cadence's rules
apply unchanged: read [its AGENTS.md](https://github.com/muellerberndt/cadence/blob/main/AGENTS.md) before changing how the brain is composed,
taught or measured.

## What this project is

One continuing Cadence brain commands an eight-legged body of twenty-four joints (per leg a hip swing, a hip lift and a knee) in a MuJoCo
world and learns, from the world's reward alone, to move forward. The physics (gravity, mass,
friction, contacts, tilting and falling) is MuJoCo's, not hand-made laws. The page is a
window on that one life.

## Rules this project keeps

- **CPU only.** MuJoCo on the CPU and the Cadence brain on the `cpu` backend. No CUDA, no
  torch, no GPU physics (MJX, Brax, Isaac, Genesis). Run the tests with
  `.venv/bin/python -m pytest`.
- **One continuing brain in one continuing world.** The brain is composed once and lives
  through `brain.live`. The world is never reset. A body that falls lies there until its own
  legs right it; no hand puts it back on its feet. The recentre beyond `ARENA_RADIUS` keeps
  pose, velocity and heading. A saved life is continued from MuJoCo's full integration state
  (`mjSTATE_INTEGRATION`), not replayed.
- **One body, named by its digest.** The body is `spider/model.py`'s MJCF. Any change to it
  (a mass, a torque, a friction, a geometry, the timestep) is a different body.
  `MODEL_DIGEST` changes with it, a save of another body is refused (never adapted), and every
  reading names the digest it was made under. The chosen numbers in `model.py` are chosen,
  not measured, and are labelled so.
- **No controller between brain and muscles.** Each motor slot is one joint's
  `decrease / hold / increase` (or a leg's or a pair's, under the brain's layout). A command sets that joint's servo setpoint to an end of its range; `hold`
  keeps it. The servo (`position` actuator, bounded torque, joint damping) is the joint's
  muscle: it chooses nothing and knows no gait. There is no gait generator, oscillator,
  inverse kinematics, balance controller or smoothing. Joint ranges, collisions between legs,
  gravity and friction are the world's.
- **The world supplies problems, never answers.** The reward is the torso's forward progress
  along its own heading, capped, and food: each moment the head eats a grasshopper it caught pays `meal_pay`, beside the cap (an outcome, on since
  2026-12-20 by the owner's choice, paid only where the owner placed food; unmeasured). Being upright is not paid by default: a
  fallen body earns nothing because it makes no progress, and that is the whole lesson. The one
  exception is `upright_pay`, a shaping hint that takes reward for the torso's tilt from level,
  added on the owner's choice after a live body lay on its back for 239,000 moments; it is off
  by default and its dose is measured in the README. `stand_pay` (given for standing: upright,
  belly off the floor, the stance floor's feet down) and `carry` (forward paid only for a carried
  body) were added on the owner's choice after bodies lay on their bellies with legs up, and
  `idle_leg_pay` (taken per leg whose foot stays off the floor past `idle_moments`, weighed by
  the foot's height up to `idle_height`) after a leg hung up for good, and `low_pay` (taken by
  how far the torso sits below its ride height) after a body lay on its belly with its legs lowered,
  and `rear_pay` (taken by how far the abdomen sits below its ride height) after a body sat on its
  abdomen with its prosoma held up,
  and `head_pay` (taken while the head touches the floor) after a body leant on its nose, and
  `touchdown_pay` (given per leg set down after `idle_moments` aloft) after legs held no preference
  under the held-up-leg charge, and `sway_pay` (taken for motion gone back and forth for nothing
  over `sway_moments`) after a live body rocked, and `approach_pay` (given per metre the torso closes on the nearest
  food in sight, taken per metre it goes away) after a walker with the prey sight passed food by, and `slip_pay` (taken per metre a
  foot slides along the floor while down) after a live body dragged a hind leg it never lifted; all are off by default and unmeasured until the README says otherwise. Shaping terms keep three rules:
  off by default, measured dose, labelled as shaping.
- **The arena is the world's, not the body's.** `flat` (the plane, the founder), `hills` or
  `steep` (fixed rolling waves, steep at 2.5 times hills, as a MuJoCo height field, `spider/body.py`),
  or `rocks` (rolling hills up to 14 cm with
  angular rocks lying on it, blocks and spikes 2 to 8 cm high, boulders up to 18 cm and giants up to 60 cm, and level plateaus up to 40 cm high and 8 m or more across with ramps all round, bare or of rock with rocks on them, the same height field),
  or `boulders` (the plane with heaps of broken stone to climb, each stone a convex MuJoCo mesh geom of the world that the page
  draws as MuJoCo holds it, single, low and gentle near the terrain's origin and up to about 1.2 m high in heaps of up to four farther out;
  in place of `ledges`, whose saves go on on it). The arena does not
  change `MODEL_DIGEST`; it is set, shown, saved and counted with the law like any law setting,
  named in every reading, and a recentre moves the ground with the body. The brain senses no
  height. The `shrubs` on it (`none`, `some`, as shipped since 2026-12-19 by the owner's choice, or `many`; fixed solid obstacles) are the world's
  in the same way: law, saved, named, moved by a recentre, unmeasured.
- **Senses read the body, not the law.** Joint angles, setpoints, forward speed, yaw rate,
  roll and pitch through the population code, and one floor-contact flag per foot (the options
  `compass`, `ground`, `up` and `load`, each foot's contact force, read the same way; and `touch`, a flag per leg and one
  for the front against an obstacle, on since 2026-12-16, and `sight`, the distance of the nearest obstacle in eight
  sectors, on since 2026-12-17, and `vibration`, how strongly each foot on the floor feels the grasshoppers' steps,
  on since 2026-12-20, and `prey_sight`, the distance of the nearest food in the sight's eight sectors, on since
  2026-12-20, all four by the owner's choice; all unmeasured). A new sense
  is a birth option named in every reading.
- **Every outcome is delivered exactly once.** `Life.reward` is the last executed command's
  outcome undelivered. A refusal keeps it in the policy's `owed`; a policy switch moves it
  to the brain's `owed`; a save writes it to the sidecar; a load delivers it. Keep the tests that
  prove this.
- **The fallen temperature is help from outside.** It retunes the living brain's temperature while the body has
  lain for long, and gives its own back when the body is upright; it chooses no act. On at 1.5 for a newborn since 2026-12-20
  by the owner's choice (1 earlier that day, off before; empty turns it off), saved with the life, and named in every reading made with it.
  The `stuck temperature` is the same help for an upright body that has moved less than 0.1 m over 200 moments (added
  2026-12-21 by the owner's choice, off for a newborn), kept by the same rules.
- **Controls are named for what they are.** `random` is the baseline; `frozen` is a brain that answers
  greedily and never learns, a newborn or a copy of the live brain. Neither saves. The page shows
  which policy commands the body.
- **Memory is the brain's.** The application declares no memory of its own, keys nothing on raw
  observations and does not reach into the brain's memory to help it.
- **Readings are readings.** They are what was measured on one machine with the seeds named, not a
  claim about the library. Forward metres are collected along the body's own heading and pay a
  circle, so a reading of a walk names the displacement from birth beside them. A life whose law or
  genes changed is a schedule, and its readings say so. Change a founder gene only with a
  comparison against the previous value at matched moments and seeds, written into the README.
- **Residuals are not energy.** `ms/moment` and sweep counts are costs of this implementation on
  this machine; they establish nothing about efficiency in general.

## Application controllers, disclosed

Cadence's demo guidance asks every application controller to be named as a control or a candidate
gene. These parts are the application's, not the library's: they shape what the brain is paid or how
widely it samples, and they choose no act. A reading made with any of them on names it.

- **Shaping hints** (`spider/life.py`, `pay_terms`; the law's settings, set on the page or by the
  nursery's flags, saved with the life, every live change noted and counted). Each is off as shipped,
  and each was added on the owner's choice after one live body showed one fault:
  - taken: `stance_pay` (per foot short of `stance_floor`), `upright_pay` (tilt from level),
    `torque_pay` (the muscles' effort), `idle_leg_pay` (a leg held up past `idle_moments`, weighed by
    the foot's height up to `idle_height`), `low_pay` and `rear_pay` (the prosoma, the abdomen below
    its ride height), `head_pay` (the head on the floor), `sway_pay` (motion gone back and forth for
    nothing over `sway_moments`), `slip_pay` (each metre a foot slides along the floor while down),
    `yaw_pay` (each radian turned);
  - given: `stand_pay` (upright, belly off the floor, enough feet down), `touchdown_pay` (a leg set
    down after `idle_moments` aloft), `approach_pay` (each metre closed on the nearest food in sight;
    taken for each metre gone away);
  - gates on the outcome: `carry` and `carry_back` (forward pays only with the belly off the floor).

  The outcomes are forward progress (`pay_per_metre`, `backward_pay`, the course law) and the meal
  (`meal_pay`); the hints are not outcomes. Only `upright_pay`'s dose is measured in the README; the
  others are unmeasured. A life whose hints changed is a schedule.
- **The fallen temperature** (`spider/life.py`, `_fallen_heat`): while the body has lain for more than
  `FALLEN_AFTER` (200) moments, the application retunes the living brain's `temperature` to it, and
  gives the brain its own back once the body is upright. 1.5 for a newborn since 2026-12-20; empty is
  off. Unmeasured beyond one fall of one life (README).
- **The stuck temperature** (the same code): while the body, upright, has moved less than
  `STUCK_DISTANCE` (0.1 m) over the last `STUCK_AFTER` (200) moments, the same retune to it, until the
  body moves again. Off for a newborn; added 2026-12-21. A lying body is the fallen temperature's; the
  two never stand in at once. Unmeasured.

Both temperatures are saved with the life, counted as gene changes when set, and shown on the page
while they stand in ("fallen temperature", "stuck temperature" in the falls line). A comparison that
claims anything for the brain is made with them off, or names them.

## Where things are

| Part | File |
| --- | --- |
| The body as MJCF (dimensions, masses, servos, contacts) | `spider/model.py` |
| The MuJoCo world: step, readings, save and restore, pose | `spider/body.py` |
| Senses | `spider/senses.py` |
| Founder genes, the brain wrapper, the controls | `spider/brain.py` |
| The life: reward, blocks, custody, save/load, the loop thread | `spider/life.py` |
| Headless measurement (`--moments`, the law and birth flags, upright share and falls) | `spider/nursery.py` |
| The web server (the nursery's flags) | `spider/server.py`, `server.py` |
| The page (draws `pose` and `shape`; no physics of its own) | `static/index.html`, `static/app.js`, `static/robot.js` (the robot look, a second dress on the same body), `static/shrubs.js` (the shrubs' look, at the places the pose gives), `static/grasshopper.js` (the grasshoppers, at the places the pose gives, each walking round its own), `static/beetle.js` (the beetles, the same way), `static/style.css`; `static/vendor/` holds code from elsewhere (three.js, the connectome demo's brain view), kept unchanged |
| The demos site's entry and help (`shared/STANDARD.md` of cadence-demos) | `site.json`, `static/help.html`; `static/cadence-help.css`, `static/cadence-explain.js`, `static/cadence-explain.css`, `static/cadence-palette.js` are copies of cadence-demos' `shared/`, kept unchanged |
| Evidence behind the help page's numbers, and the tool that writes it from a save | `evidence/`, `tools/evidence_from_save.py` |
| The promise test: the claim checked on the page in headless Chromium (Playwright), its record in `evidence/promise_test-<date>.json` | `tools/promise_test.py` |
| Tests | `tests/` |

## Checks before a change lands

1. `.venv/bin/python -m pytest` passes.
2. `tests/test_body.py::test_save_and_restore_continue_the_same_world_bit_for_bit` passes:
   continuation is exact.
3. A change to `model.py` names its new digest in the commit message.
