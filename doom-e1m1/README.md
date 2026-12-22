# Doom: Freedoom E1M1

A frozen Cadence brain plays the first level of Freedoom from what its eye sees and reaches the
exit. The page (`web/`, served on the demos site as `/demos/doom-e1m1/`) plays one recorded game
beside the brain's recorded state, decision by decision: each region's neurons, the move it sent,
the map it kept and what its eye reported. `web/help.html` explains every part, the numbers and the
limits.

| Reading | Value | Evidence |
| --- | --- | --- |
| Test games that reach the exit (64 fresh seeds) | 55 of 64 | `evidence/gate.json` |
| The same with bursts of random moves | 54 of 64 | `evidence/gate.json` |
| The game on the page | exit after 792 decisions, 10 kills, health never below 90 | `evidence/run.json` |
| The page's own check | promise holds | `evidence/promise_test-20261206.json` |

## Files

- `web/`: the page (`index.html`, `doom.js`, `player.css`; the shared explanation files are copies
  made by `tools/sync_shared.py` at the repository's root), its data (`data/run.json`, the run;
  `data/level.json`, the level's walls from `freedoom1.wad`) and the video (`media/e1m1-run.mp4`).
- `tools/pack.py`: packs a recorded run (decision by decision) and its replayed video for the page.
- `tools/promise_test.py`: the page's claim, checked on the page in headless Chromium.

```sh
python doom-e1m1/tools/promise_test.py --out doom-e1m1/evidence/promise_test-<date>.json
python tools/check_explain.py doom-e1m1
```

The game is Freedoom (BSD licence) in ViZDoom; the video replays the brain's commands at 1920x1080
and arrives at the same pose as the recorded game at every decision.

The brain was developed and tested with [Simulusion](https://www.simulusion.co/), a platform for
training and testing AI agents in simulated worlds. The level, the 160x120 screen and the moves the
brain can send are those of Simulusion's Freedoom E1M1 world; the lessons and the test games ran in a
local copy of that world.
