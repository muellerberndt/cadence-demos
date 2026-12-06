# Behind the Van

A car drives down a street at 30 km/h. A child walks towards the road and vanishes behind a parked
van. The car's Cadence brain keeps the child on its map of the street, carries it on as it learned
people walk, imagines the next two seconds, and the car stops before the child steps out. With
prediction off, the same car reaches the child.

The page (`web/`, served on the demos site as `/demos/crossing/`) plays four recorded drives
moment by moment, a tenth of a second each: the street from above, the car's two eyes, the brain's
map, what the map imagines and what the car does. `web/help.html` explains every part, the numbers
and the limits.

| Reading | Value | Evidence |
| --- | --- | --- |
| Crosses: the car begins to brake, with the child hidden | 2.5 s | `evidence/record.json` |
| Crosses: the child steps into the lane | 4.3 s | `evidence/record.json` |
| Crosses: the car stops, its front at | 21.45 m (the child crosses at about 27 m) | `evidence/record.json` |
| Crosses: the map's distance from the hidden child, mean | 0.19 m | `evidence/record.json` |
| Prediction off: the car reaches the child at | 24.2 km/h | `evidence/record.json` |
| 40 random crossings, hidden child: median distance, with physics and without | 0.36 m, 2.87 m | `evidence/record.json` |
| The page's own check | the promise holds | `evidence/promise_test-20261206.json` |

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
- **The brake rule** is written for the demo (`drive` in `tools/record.py`): when the child stands
  in the car's way in any imagined future, the car brakes to stop short of it and waits.

## Files

- `tools/world.py`: the street, the people on it and the car's two eyes.
- `tools/record.py`: the map watches, then rides through the four scenes; writes `web/data/` and
  `evidence/record.json` (the readings and the SHA-256 of every data file).
- `tools/promise_test.py`: the page's claim, checked on the page in headless Chromium.
- `web/`: the page (`index.html`, `crossing.js`, `style.css`; the shared explanation files are
  copies made by `tools/sync_shared.py` at the repository's root) and its data.
- `card/crossing.jpg`: the site's card.
- `tools/trace.py`: the drive "crosses" again with the map's trace on, beside the same drive
  without it; checks that both carry the same potentials at every moment and match
  `web/data/crosses.json`, and writes `video/data/crosses-brain.json`: every settle of the map's
  eight regions (36,972 neurons, 40,320 synapses), sweep by sweep.
- `video/`: a 1920x1080 page for a video: the demo page's street, zoomed in on the crossing,
  beside the whole brain. A neuron's light is its activity in the settle, a synapse's light the
  activity of its presynaptic neuron; the imagined maps are the drive's own forecasts.
  `tools/film.py` renders it frame by frame to an MP4 (H.264, 30 frames a second).

```sh
PYTHONPATH=<cadence>/src python crossing/tools/record.py
python crossing/tools/promise_test.py --out crossing/evidence/promise_test-<date>.json
python tools/check_explain.py crossing
python3 -m http.server 8000 --directory crossing/web   # open http://localhost:8000/
PYTHONPATH=<cadence>/src python crossing/tools/trace.py
python crossing/tools/film.py --scale 2 --out behind-the-van.mp4
```
