# Wildlife

A world of small animals. Each animal has a Cadence brain of its own: it sees by rays, hears
calls, keeps a map of what is around it, remembers, and learns from what its own actions bring
while it lives. Fed animals bear young; a young one's genes are its parent's with small changes,
and the animals that feed and survive leave more young, so the population evolves. The page
runs the world and every brain in your browser, in WebAssembly. A Wildlife compute server of your
own (a Docker container in `server/`) keeps worlds running while nobody watches, several at once,
and the page plays them like a video. [TUTORIAL.md](TUTORIAL.md) walks through the page.

## What it shows about Cadence

Cadence brains are brain-inspired neural networks that learn during life. In Wildlife each brain
has real memory, a real state that carries from one moment to the next, and runs in real time, like
the brain of a living being. Three things happen in one world at once:

- **Learning in life.** Every moment a brain settles on an action from what the animal senses
  and what it holds in mind. When an outcome surprises it, or the animal is hungry, the brain takes
  a lesson from what its action brought, and the next settlement differs.
- **Young that learn by watching.** In the Evolution v2 scenarios a young animal near its parent
  watches it: the parent's action of the moment is the lesson the young one's brain takes.
- **Evolution.** A newborn's genes are its parent's (or its two parents', where they court) with
  small random changes. The genes set the body, the senses, the size and memory of the brain, and
  how it learns. No score selects anyone: animals that find food, escape and survive bear more
  young, and their genes spread.

The promise test (`tools/promise_test.py`, evidence in `evidence/promise_test-20261130.json`)
checks these on the real page: founders' brains take more lessons as they live, a young one is
born a generation deeper with its parent's genes, most of them moved by a small step (its looks by
larger jumps), and a young one watches its parent. It also saves two species from that world and
puts them in the Arena (the results rank both, and the Story tells what passed between them), and
opens Conversations, where a speech bubble shows what a word means.

## What is evolved and what is designed

Evolved (each animal's genes, passed on with changes): body size, legs, agility, gut, jaw, venom,
armour; the eyes (how many, where they face, how wide and how far they see) and the hearing range;
the brain's width, recall and record capacity, its learning rate, how plasticity falls with age,
how long it stays young, its urge to explore; mating choices and care for young; in Evolution v2
also drives (staying near a parent, caring for young, pain), a mutation rate of the brain's own
inherited wiring, and the looks other animals see.

Designed (the same for every animal, set by the scenario): the world's physics and ground, the
plants and when they fruit, the actions a body can take, the cost of living, night and seasons,
the herd beasts, raiders and tornadoes (scripted, without brains), the hunters' and grazers'
lines, and the founders' starting brain (a forager instinct, a brain taught once before the world
starts, in `instincts/`; while it was taught, Cadence's credit calibration set how much of the
motor's correction returns to each of its two regions). The Director (an automatic camera) and the Story (sentences written from
the world's events) only show what happens.

## Run it

The page needs no build: serve `web/` with any static file server and open it.

```
python -m http.server 8000 --directory wildlife/web
```

**Choose a scenario**: a card asks where its world runs, in **This browser** (while the page is open)
or on a **Remote server** (section below), drawn in 3D (WebGL; drag to turn, scroll to zoom). Every
scenario runs in the browser; a large one runs slowly there, and the page says so before it starts. **Customize** on a card changes the map's size, the animals at the start,
hunters, seasons, night, poison, beasts and raids, tornadoes and the speed of life; **Save as my
scenario** keeps it as a card of its own, and a scenario exports and imports as a small JSON file.
Speed: 1x is the world's own clock, Max as fast as your machine goes; a larger world runs slower.

**Species** keeps the species you save from a world (the whole population or one clade, up to 24
animals with their genes and their brains as they are), import or fork. Every species has a name
made from the animals' own syllables, with a dice for another; it shows in the Story, the
scoreboard, the Arena, the runs and the exported `.species` file, and a rename reaches a world that
carries it from its next Story line. A species opened shows its traits in plain words, how it lived
in its world, its words with their meanings where the world made them clear, its line of forks and
its Arena record. A world can start with up to four species: new ones, or forks of library species
(a fork has a name of its own and remembers what it was forked from).

**Arena** puts two to four species against each other on one map; the same species files, map and
seed give the same match on every computer.
**Runs** lists your worlds: pausing a world in the browser, or opening another, keeps it in the
browser (IndexedDB) to resume later. Export saves the world (a `.wild` population file); Import
opens one again, in the browser or on a server.

### Replays

**Watch a replay** plays cuts of worlds like a video, with chapters (the Story's lines) and a
timeline. A cut is made, not recorded: worlds are deterministic, so a saved world goes on for a few
world minutes and its frames are written (`tools/make_cut.py`, with a manifest of chapters and a
poster; it needs the Rust crate built and the Cadence library, as the server's image has them). Replays are hosted outside git; `server/DEPLOY.md` says how, and the page reads them
from the address in `web/index.html` (`<meta name="wild-replays">`).

Some replays show **evolved species**. A tournament of worlds (in Wild's own repository, not in this
folder) lets worlds evolve in rounds of 30 world minutes, keeps the ones whose records show the
most new behaviour, one per environment, and forks their species into new worlds: in the same
environment, in other environments, and beside another kept species. Each such replay is 8 world
minutes of a kept world with every animal's brain read every 5 world seconds (`make_cut.py
--brain-reads 5`). **About this species** says what its records show: what rose over the world it
came from, and the words said in one situation more often than others. Click an animal to see its
brain: one strip a region (brighter cells more active), what it is choosing, and the words it
keeps. In Conversations each line is born with its own alarm, food and contact calls, and only
their use is learned; in Chatter no call is given at birth, so every word there is learned.

### Remote server

A **Remote server** is a Wildlife compute server: one Docker image for amd64 and arm64,
`ghcr.io/muellerberndt/wildlife-server`, that runs on any machine or cloud.

```
docker run -d --name wildlife -p 127.0.0.1:8851:8851 -v wildlife-data:/data \
  ghcr.io/muellerberndt/wildlife-server:latest
docker logs wildlife    # prints the address and the access key
```

In the page, open **Settings** (the gear), give the server's URL and access key, and press
**Test**. A new world can then run on the server: it keeps running with the page closed, several
at once, and the page plays it from its frames with a timeline (go back in time within the newest
two world hours, or follow Live). **Runs** pauses, resumes, exports and deletes them.
[`server/DEPLOY.md`](server/DEPLOY.md) covers a cloud machine with HTTPS (`docker compose` with
Caddy, or `server/deploy/aws.sh` on AWS in one command), a computer at home, the API, sizing and
costs.

## Limits

- The brains are small and the worlds are small; the animals learn
  simple things (where food is, what to avoid, when to hide), within one life or across
  generations.
- The page shows that brains learn, inherit and are selected; it does not show that any one
  behaviour is learned rather than inherited, nor that a lineage gets better over a given time.
  Such questions need controlled runs (frozen-brain and random-brain controls are in `configs/`).
- A world in the browser runs only while its tab is open and in front; a busy or small machine runs
  it slower than its own clock.
- A world server's speed depends on its cores; `evidence/speeds.json` holds measured speeds.
- An older population file (one saved without the brains' core entries) opens only where the page
  can load Python (Pyodide) for it.

## Folder

| Path | What |
| --- | --- |
| `web/` | The page (served as the demo), its WebAssembly engine and starting brains in `web/pack/` |
| `server/` | The world server: `worldserver.py`, `Dockerfile`, `DEPLOY.md` |
| `wild/`, `configs/`, `instincts/`, `core/` | What a server runs: the headless world, the scenarios, the starting brains, the Rust crate |
| `tools/` | `promise_test.py`, `server_check.py` (the page with a running server) |
| `evidence/` | The promise test, the server check, measured speeds |

Wildlife runs on [Cadence](https://github.com/muellerberndt/cadence) (GPL-3.0); this folder is
GPL-3.0 as well (`LICENSE`). three.js (MIT, `web/vendor/three/`) draws the 3D view.
