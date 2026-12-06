# Behind the Van

A car drives down a street at 30 km/h. A child walks towards the road and vanishes behind a parked
van. The car's Cadence brain keeps the child on its map of the street, carries it on as it learned
people walk, imagines the next two seconds, and the car stops before the child steps out. With
prediction off, the same car reaches the child.

The page (`web/`, served on the demos site as `/demos/crossing/`) runs the brain in the browser:
cadence-net 0.106.1 in Pyodide, in a worker, drives the car a moment at a time, a tenth of a second
each. The page plays the moments as the brain makes them: the street from above on the left, the
brain's whole map on the right (its 36,972 neurons in eight regions and 40,320 synapses, the eyes,
the four imagined futures and the car), and in a few words what happens. Four drives, play and
pause. `web/help.html` explains every part, the numbers and the limits.

| Reading | Value | Evidence |
| --- | --- | --- |
| Crosses: the car begins to brake, with the child hidden | 2.5 s | `evidence/record.json` |
| Crosses: the child steps into the lane | 4.3 s | `evidence/record.json` |
| Crosses: the car stops, its front at | 21.45 m (the child crosses at about 27 m) | `evidence/record.json` |
| Crosses: the map's distance from the hidden child, mean | 0.19 m | `evidence/record.json` |
| Prediction off: the car reaches the child at | 24.2 km/h | `evidence/record.json` |
| 40 random crossings, hidden child: median distance, with physics and without | 0.36 m, 2.87 m | `evidence/record.json` |
| Crosses: the brain's time a moment, in Python on a laptop | 84 ms | `evidence/record.json` |
| The four drives in a browser: identical to the recorded ones, moment by moment | 4 of 4 | `evidence/promise_test-20261206.json` |
| Crosses: the brain's time a moment in that browser (headless Chromium, the same laptop) | 177 ms | `evidence/promise_test-20261206.json` |

## What is Cadence and what is written for the demo

- **The map** is Cadence: the library's map of things (`cadence.space.map.Map`, cadence-net
  0.106.1), a sheet of 120 by 28 places half a metre apart. The eyes' report lights the places
  where the child stands; where the eyes look and find no child, the map lets go of it; behind the
  van, where they cannot look, it keeps the child.
- **What it learned** is Cadence: the map's physics (`Map(physics=...)`), a counting rule beside the
  map, learned by watching 60 people walk about an empty street from the parked car. With it a
  hidden child walks on in the map. `Map.forecast` runs a copy forward 0.5, 1, 1.5 and 2 s with
  nothing seen.
- **The eyes' reading** is written for the demo (`tools/world.py`): two rows of 256 cells at the
  front corners of the car over 140 degrees; each finds the child by its colour, and the two places
  give where it stands. A child that a vehicle partly covers gets no place.
- **The brake rule** is written for the demo (`drive` in `tools/drive.py`): when the child stands
  in the car's way in any imagined future, the car brakes to stop short of it and waits.

## Files

- `tools/world.py`: the street, the people on it and the car's two eyes.
- `tools/drive.py`: a drive a moment at a time (`Drive.step`), the brake rule, and `brain_of`, the
  brain's state after a moment as the page draws it. The recorder and the browser run this file.
- `tools/record.py`: the map watches and is saved (`data/street-map.npz`), then rides through the
  four drives natively; writes `data/<drive>.json` and `evidence/record.json` (the readings and
  the SHA-256 of every data file).
- `tools/host.py`: the browser's side of a drive: start one, step it, return the moment's record,
  `brain_of` and the brain's milliseconds.
- `tools/pack.py`: packs `web/pack/` for the page: the cadence-net wheel and kernel of the
  release, `world.py`, `drive.py`, `host.py`, the watched map, and a manifest with every file's
  SHA-256, the street and the brain's counts.
- `tools/promise_test.py`: the page's claim, checked on the page in headless Chromium: the
  browser's four drives against `data/`, the braking while hidden, the stop, prediction off.
- `web/`: the page: `index.html`, `live.js` (the player), `worker.js` (Pyodide), `street.js` (the
  street, SVG), `brain.js` (the brain, canvas), `style.css`; the shared explanation files are
  copies made by `tools/sync_shared.py` at the repository's root.
- `card/crossing.jpg`: the site's card.
- `tools/trace.py`: the drive "crosses" again with the map's trace on, beside the same drive
  without it; checks that both carry the same potentials at every moment, match
  `data/crosses.json`, and that `brain_of` is the settle's last sweep of every region; writes
  `video/data/crosses-brain.json`.
- `video/`: a 1920x1080 page for a video: the street of the drive "crosses", zoomed in, beside the
  whole brain, drawn by the page's own `street.js` and `brain.js`. `tools/film.py` renders it frame
  by frame to an MP4 (H.264, 30 frames a second).

```sh
PYTHONPATH=<cadence>/src python crossing/tools/record.py
PYTHONPATH=<cadence>/src:crossing/tools python crossing/tools/pack.py \
    --wheel cadence_net-0.106.1-py3-none-any.whl --kernel cadence_kernel.wasm
python crossing/tools/promise_test.py --out crossing/evidence/promise_test-<date>.json
python tools/check_explain.py crossing
python3 -m http.server 8000 --directory crossing   # open http://localhost:8000/web/
PYTHONPATH=<cadence>/src python crossing/tools/trace.py
python crossing/tools/film.py --scale 2 --out behind-the-van.mp4
```
