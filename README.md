# Cadence demos

<p align="center">
  <a href="https://cadence.floatingpragma.ai/"><img src="assets/cadence-live-demos.jpg" alt="Cadence live demos: one brain design that sees, moves, plays and keeps learning. A Cadence brain plays the first level of Freedoom from what its eye sees, beside Cadance Radio, Behind the Van, Out of Sight, Robot Arm, Connectome, Castlevania, Tron and Connect Four." width="100%"></a>
</p>
<h3 align="center">▶ <a href="https://cadence.floatingpragma.ai/">Try them live in your browser: cadence.floatingpragma.ai</a></h3>
<p align="center"><a href="https://github.com/muellerberndt/cadence">Cadence</a> · <a href="https://philpapers.org/rec/MUEAAS-2">Repair-network theory</a></p>

Small example applications for [Cadence](https://github.com/muellerberndt/cadence):
brains that learn from experience through bounded patches, local relations,
readback and settlement. Each demo demonstrates a specific mechanism and names
its implementation and evidence. These are bounded examples, not complete
recipes for the intended continuing brain.

> **Early research.** Cadence is under heavy early research. These demos are
> imperfect and change as the library changes.

## What the demos show

Cadence's functional target is an animal-like continuing brain that acquires
reusable knowledge, retains context and adapts to witnessed outcomes. This is
a software design goal, not a claim that these demos reproduce biological
learning or can learn every human task. The demos expose parts of that goal:

- **Live learning.** Acquired knowledge can remain useful while the same brain
  continues acting and learning. Bootstrap, ordinary settled behavior and
  evidence-driven repair have distinct roles and costs. A new observation
  need not trigger a supervised update.
- **Adapting to new conditions.** When the body or the world changes, the live
  brain adjusts from what it measures, without being told what changed.
- **Evolving brains.** The layout of a brain can be inherited, mutated and
  selected, so its size and shape are earned by what they cost and return.
- **Answers that settle.** An action is the settled state of the whole brain,
  and a brain that does not settle refuses to answer.
- **Declared learning mechanisms.** The brains repair from local relations
  and measured outcomes, and each README states the learning rule it uses.

## The brain in Cadence

The intended application builds one continuing brain through `Brain.compose`.
**System 1** is the default and may be deep and modular: an
animal-like brain with perception, plastic connections, memory, action and
private imagination. **System 2** is optional: observing regions add recursive
feedback inside the same brain. Its reciprocal patches settle together, using
short-term context and durable acquired knowledge. The canonical
[world-model guide](https://github.com/muellerberndt/cadence/blob/main/docs/world-model.md)
specifies the operating model for new applications.

Bootstrap should acquire reusable regularities of the task's world. Normal
behavior continues from useful retained state and reads that knowledge. A
witnessed mismatch or failure can admit local repair, attached to the actual
observation or executed action. Declare what each memory writes, retains,
reads and clears, and preserve correction identity across delay, retry and
save/load. A memory object that never affects behavior is insufficient.

The goal is competent repeated behavior with low recurring work after
acquisition. Test it against cold-reset and independent-input controls, memory
interventions, novel events and an explicit repair schedule control. Account
for initial acquisition, memory, sensing, all solves, replay and refused work.
Neither a small residual nor a demo's `pass` or `WIN` label proves correct
behavior, low physical energy or a performance advantage.

## How a Cadence brain differs from a feed-forward network

A conventional independent-input MLP control computes its answer in one pass
and uses a separate supervised update. Such a control is useful for comparison;
the ongoing state, memory and repair contract must be tested separately.

A Cadence brain reaches its answer by settling. Its patches are connected in
both directions. Each patch repairs its own disagreement with the patches it
reads, and the repairs repeat until the whole brain agrees within a tolerance.
That equilibrium supplies the candidate answer. Agreement with the equations
does not establish agreement with the world; behavior must be checked against
what actually happens.

When observed evidence calls for learning, the declared local rule repairs the
relevant relations so that later free behavior can improve. Continuing state
and acquired knowledge should make familiar situations cheaper to handle.
Whether that works is measured; replacing every independent classification
update with an iterative solve does not establish this operating model.

A Cadence brain can be deep. Depth adds populations or regions to the one
settlement, and the learning stays local at every depth.

| | Feed-forward deep network | Cadence brain |
| --- | --- | --- |
| An answer | The output of one pass through the layers | The settled state of the whole brain, a consensus among its patches |
| Influence while answering | Input to output only | Both ways: patches read one another and settle together |
| Learning | An output error sent backwards through every layer | An outcome disturbs the equilibrium, local repair settles a new one |
| Depth | More layers in the forward and the backward pass | More patches in the same settlement |
| Lifetime in this comparison | Independent inputs and explicit supervised updates | Bootstrap, continuing settled behavior and witnessed local repair |

Tron and Connect Four draw every neuron of the settle sweep by sweep, Atari Arcade shows the
settled state behind every action, and Eyes shows the whole brain settling for one eye's stream. The library README has
[the full comparison](https://github.com/muellerberndt/cadence#how-a-cadence-brain-differs-from-a-feed-forward-network).

## The demos

Every demo runs on `cadence-net` 0.95.2, except Out of Sight (0.99.0), Parrot (0.110.0), Learning Physical Spider (0.110.0) and Behind the Van (0.106.1, recorded). Each says on its page what it
shows about Cadence and why that matters, explains every part of itself under a small question
mark, and has a help page; [shared/STANDARD.md](shared/STANDARD.md) states the standard they share.

| Demo | What it shows | Runs on |
| --- | --- | --- |
| [Behind the Van](crossing/) · [live](https://cadence.floatingpragma.ai/demos/crossing) | **A map that imagines what it cannot see.** Behind the van the brain's map carries the hidden child on, as it learned people walk, and imagines it in the car's way: the car brakes 1.8 seconds before the child steps out. With prediction off it reaches the child at 24 km/h. | The library's map of things with learned physics (`cadence.space.map.Map`), recorded in Python; the page plays the recording |
| [Tron](tron/) · [live](https://cadence.floatingpragma.ai/demos/tron) | **Strong play, settled in real time.** A deep Cadence brain sees the whole arena and settles on every move in your browser, in real time. Alone it beat a bot that looks one move ahead in 102 of 128 games; a look-ahead over the rules checks its moves. | `Brain.compose`, flat (256) and deep (256-128-32); in the browser, the released library itself, in Pyodide |
| [Connect Four](connect-four/) · [live](https://cadence.floatingpragma.ai/demos/connect-four) | **Brains that excel at games.** The brain settles on each move and judges the game; a search over the rules checks the move. Moving first against a perfect player, beaten only by flawless play, the pair won 363 of 400 games. Teach it a better column and it learns. | A deep `Brain.compose` (1024, 1024) with a verdict slot; in the browser, the released library itself, in Pyodide |
| [Atari Arcade](atari-arcade/) · [live](https://cadence.floatingpragma.ai/demos/atari-arcade) | **Learns during its life, from a teacher.** A newborn brain learns each game in your browser: it watches a teacher for about a minute, then takes the controls and plays in real time, the game never waiting for it. In Freeway it beats its teacher; in Atlantis it ties. | `Brain.compose` (System 1); in the browser, the released library itself, in Pyodide |
| [Robot Arena](robot-arena/) · [live](https://cadence.floatingpragma.ai/demos/robot-arena) | **Calm in routine, learning on surprise.** Each robot has one Cadence brain for life, with real memory and a real state, running live in your browser. Routine settles calmly; a surprise, or less pay than usual, wakes learning (amber). Each brain carries on from fight to fight. | `Brain.compose` with one motor slot per motor, learning through `Brain.live`; in the browser, in Pyodide |
| [Robot Arm](robot-arm/) · [live](https://cadence.floatingpragma.ai/demos/robot-arm) | **Adapts in real time when the target moves.** The arm's brain runs in real time, like a living brain: it senses and settles about five times a second. Move the bin while the arm carries the block, and its next moves head for the new place, which it never saw in training. | A deep `Brain.compose` taught by a scripted teacher in MuJoCo; in the browser, MuJoCo as WebAssembly and the library in Pyodide |
| [Out of Sight](out-of-sight/) · [live](https://cadence.floatingpragma.ai/demos/out-of-sight) | **A map of the world in the brain's own state.** The robot sees only part of the room. Its brain keeps a live map of what is where, in its own state, and holds a hidden thing where it can be: a person's hand within 11 cm, its own hand within half a millimetre. | The library's built-in map of things (`cadence.modules.load("place")`) in a `Brain`; in the browser, the released library itself, in Pyodide |
| [Eyes](eyes/) · [live](https://cadence.floatingpragma.ai/demos/eyes) | **It works only when something moves.** One Cadence brain follows every shape with its own eye, from pixels alone. Its state holds what each eye saw, so a motionless scene costs it zero settling sweeps, like a resting animal. A network without state recomputes every frame. | A raised visual brain run by `cadence.Brain`; in the browser, the released library itself, in Pyodide |
| [Connectome](connectome/) · [live](https://cadence.floatingpragma.ai/demos/connectome) | **A brain on real animal wiring that learns.** Cadence runs wiring measured cell by cell in real animals as a live brain. A fish's gaze circuit holds a glance in its own activity: teach it to hold, let go and hold again, and its measured connections learn and keep what they learned. | Cadence rate patches in JavaScript, with plastic fish connections and declared body models |
| [Patch World](patch-world/) · [live](https://cadence.floatingpragma.ai/demos/patch-world) | **A brain that learns while it lives.** Each creature's Cadence brain has real memory and a real state, runs in real time and learns while it lives. When winter makes berries poisonous, learners learn to leave them (99% eaten in summer, 5% late in winter); frozen twins do not. | One continuing `Brain.live` brain per creature, bred by evolution; in the browser, the released library itself, in Pyodide |
| [Wild](wildlife/) | **Brains that learn in life and evolve.** Every animal has a Cadence brain of its own with real memory and a real state, running in real time: it learns from what its actions bring, its young watch it and learn (Evolution v2), and its genes pass to its young with small changes. Runs in your browser; a world server of your own keeps worlds running while nobody watches. | Cadence's native core (Rust) per animal; in the browser as WebAssembly, on a server in Docker |
| [Castlevania](castlevania/) · [watch](https://cadence.floatingpragma.ai/demos/castlevania) | **Real memory, a real state, in real time.** A frozen Cadence brain plays from what its eye sees, with a memory of this game's moments and a state it carries from move to move. A look-ahead on the emulator checks its moves near enemies: stage 3 on all nine starts, lives lost 36 to 5. | A deep `Brain.compose` with recall, raised by a savestate teacher and search; a local server runs the emulator |
| [Super Mario Bros.](mario/) | **World 1 from the screen, on your own ROM.** A frozen Cadence brain sees grey blocks of the screen and a few readings of Mario's own body and settles on its buttons every four frames, beside its brain view. In one five-life run it cleared 1-1 to 1-4 with the same weights. | `Brain.compose` (256), raised by a savestate coach with DAgger; a local window runs the emulator |
| [Learning Physical Spider](spider/) | **It learns to use a body in its own life.** One Cadence brain moves the 24 joints of an eight-legged spider under real physics. Nothing gives it a gait: it learns from what its moves bring. One life of 3.7 million moments, with shaping hints in its reward, learned to walk and to hunt: 8,146 meals. | One continuing `Brain.live` brain, 2,587 neurons; a local Python server runs MuJoCo and the brain on the CPU |
| [Parrot](parrot/) | **Teach it with your camera.** Hold something up, ask *What colour is this?* aloud, and the parrot answers in its own voice. Tell it a word it never heard once, and that word answers from then on: it becomes a new memory in its brain, which you watch whole beside it, every neuron and synapse. Pay right answers with a pistachio. | One `Brain.compose` with `cadence.bound` records, 2,681 neurons; in the browser, `cadence-net` 0.110.0 in Pyodide. Its first page, a drawn room with five things, runs 0.101.0 |

## Putting a demo on your own site

Each browser demo is a static folder: its page, its scripts and a `pack/` folder holding the
released `cadence-net` wheel, the brain and a manifest of SHA-256 hashes, which the page's worker
checks before it runs anything. Serve the folder unchanged (for example under `public/` of a
site), and link to its page or embed it in an iframe. A site that builds a page into its own
bundle names the pack's address in the host page's `<head>`:

```html
<meta name="cadence-pack" content="/demos/connect-four/pack/">
```

Without the tag a page uses `pack/` beside itself. The pack must be served
as files, not answered by a single-page app's fallback page. Pyodide and NumPy load from
jsDelivr on the first visit.

## [Behind the Van](crossing/): a map that imagines what it cannot see

[Open it on the site](https://cadence.floatingpragma.ai/demos/crossing).

A car drives down a street at 30 km/h; a child walks towards the road and vanishes behind a parked
van. The car's brain keeps the child on its map of the street (the library's map of things with
learned physics), carries it on as it learned people walk, and imagines the next two seconds; a
rule written for the demo brakes the car when an imagined child stands in its way. The page plays
four recorded drives with the brain's eyes, map and imagined futures at every moment; one of them
is the same crossing with prediction off, where the car reaches the child.

```sh
python3 -m http.server 8000 --directory crossing/web   # open http://localhost:8000/
```

See the [Behind the Van README](crossing/README.md) for what is Cadence and what is written for the
demo, the recorder and the checks.

## [Tron](tron/): light cycles against a brain that sees the whole field

[Open it on the site](https://cadence.floatingpragma.ai/demos/tron).

Each move is one settle of the whole brain on the 24 × 24 arena, turned so that the rider's
heading points up. Two brains are on the page, picked by a switch in the header: a flat brain of
one region and a deep brain of three, whose deep layers decide three quarters of its moves. Both
were raised by imitation of a search bot, selection under expert iteration and self-play; the
deep one grew its layers from the flat one. The [Tron README](tron/README.md) has their
readings, and [TRAINING.md](tron/TRAINING.md) raises both routes from scratch.

```sh
python3 -m http.server 8831 --directory tron/web   # open http://localhost:8831/
```

## [Connect Four](connect-four/): a deep brain with a verdict

[Open it on the site](https://cadence.floatingpragma.ai/demos/connect-four).

The brain sees its own stones, yours and the cells where a stone would land, and settles on
seven column neurons and three more that judge the position for the side to move: loss, draw or
win. The page draws the settle sweep by sweep, shows the replies it imagines for you, and lets
you teach it a column with one lesson. The [Connect Four README](connect-four/README.md) has
its readings against a perfect solver and how it was trained.

```sh
python3 -m http.server 8790 --directory connect-four/web   # open http://localhost:8790/
```

## [Castlevania](castlevania/): a brain on the NES

[Open it on the site](https://cadence.floatingpragma.ai/demos/castlevania).

A brain plays Castlevania from a foveated eye on the screen around Simon, choosing the pad's
buttons each decision, beside its settled state and its recall memory. It was raised by a
teacher that searches ahead from emulator savestates. The game is not included: the demo runs
on your own ROM, which `simon/rom.py` checks against the expected hash.

```sh
cd castlevania && python -m simon.rom ~/roms && python server.py   # opens http://localhost:8846/
```

See the [Castlevania README](castlevania/README.md).

## [Super Mario Bros.](mario/): World 1 from the screen

A brain plays Super Mario Bros. from grey blocks of the screen and a few readings of Mario's own
body, choosing one of seven button combinations every four frames. In one five-life run it cleared
1-1, 1-2, 1-3 and 1-4 with the same weights, then lost its last lives in 2-1, which it never
trained on. It was raised by a coach that searches ahead from emulator savestates, with DAgger.
The game is not included: the demo runs on your own ROM, which `smb/rom.py` checks against the
dump the brain was raised on. The window shows the game beside the brain view. By Sean Hall.

```sh
cd mario && python -m smb.rom ~/roms && python play.py   # the five-life run, with the brain view
```

See the [Mario README](mario/README.md).

## [Learning Physical Spider](spider/): a body it learns to use

A spider of eight legs and 24 joints lives in MuJoCo, with mass, friction and falls. One Cadence
brain sets every joint, 20 times a second of its world, and learns while it lives from what its
moves bring: metres forward, and food it catches and eats. No gait, balance controller or teacher
sits between the brain and the joints. The page starts a newborn and shows its reward term by term,
its senses and its whole brain; you place grasshoppers and beetles, change what the world pays, or
hand the body to a random or a frozen control. In one life of 3,661,907 moments a brain learned to
walk and to hunt, with shaping hints in its reward; the help page names them. By Gerald Wallner.

```sh
cd spider && python3 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt
.venv/bin/python server.py   # open http://127.0.0.1:8080
```

See the [spider README](spider/README.md).

## [Patch World](patch-world/): creatures that learn the seasons

[Open it on the site](https://cadence.floatingpragma.ai/demos/patch-world).

Berries nourish in summer and sicken in winter, and nothing a creature senses says which season it
is. Each learner is one continuing Cadence brain that learns from what its own actions bring: a
poisoning surprises it, and the surprise wakes its learning. Beside the learners live frozen twins
(the same brains, never learning) and random walkers. Learners outlive their frozen twins (3,933
against 284 moments on fresh seeds), stop eating berries within a winter, and learn the second
winter faster than the first. A well-fed learner bears a child that inherits its brain and mutated
genes, so evolution runs in the page. Click a creature to watch its brain settle, its dopamine
and arousal, and the synapses a lesson changes.

```sh
python3 -m http.server 8793 --directory patch-world/web   # open http://localhost:8793/
```

See the [Patch World README](patch-world/README.md).

## [Atari Arcade](atari-arcade/): learning Atari games

[Open it on the site](https://cadence.floatingpragma.ai/demos/atari-arcade).

Brains born at server start learn Atari games from the raw screen while you
watch. Each one is a System 1 brain built with `Brain.compose`. It watches a
scripted teacher play, takes the controls once its own answers agree often
enough, and then keeps learning from the reward of its own actions. The page
shows the game beside the settled brain. Freeway and Atlantis also run entirely
in the browser: an Atari core and the released Cadence wheel, in Pyodide, in
web workers.

```sh
python3 -m http.server 8080 --directory atari-arcade/web   # the browser edition, http://localhost:8080/
```

See the [Atari Arcade README](atari-arcade/README.md) for the Python edition and the readings.

## [Robot Arena](robot-arena/): the Cadence Showcase League

[Open it on the site](https://cadence.floatingpragma.ai/demos/robot-arena).

Robots are built from a parts catalogue: a chassis, wheels or legs, arms with a spike, a
hammer or a spinner. Each robot is one continuing `Brain.compose` life whose motor cortex
has one slot per motor, so every motor is commanded by the same settled state. A newborn is
raised in a nursery against a dummy, passes a driving test, then fights six-robot royales in
a ring that closes and keeps learning from every fight. The page runs the roster live in a
web worker, saves each brain in the browser after every fight, and shows the selected
robot's senses, settled state, motor slots and arousal.

```sh
cd robot-arena/showcase-app && npm install && npm run build && npx vite preview --port 4173
```

See the [Robot Arena README](robot-arena/README.md) to raise a league and check the page.

## [Robot Arm](robot-arm/): pick and place under contact physics

[Open it on the site](https://cadence.floatingpragma.ai/demos/robot-arm).

A Franka Panda in MuJoCo picks up a block and places it in the bin that a lit lamp names. Its
brain is one deep `Brain.compose` with three hidden regions and the apical compartment. It learned
the job during its life by imitating a scripted teacher. A disclosed inverse-kinematics reflex
turns its centimetre moves into joint targets. The page runs MuJoCo as WebAssembly and the trained
brain in Pyodide, and draws every neuron after each decision. Drag the block and the bins, press
Run, and move the bin while the arm carries the block.

```sh
python3 -m http.server 8830 --directory robot-arm/site   # open http://localhost:8830/
```

See the [Robot Arm README](robot-arm/README.md) to train the brain, read it and check the page.

## [Out of Sight](out-of-sight/): a map of the world in the brain's own state

[Open it on the site](https://cadence.floatingpragma.ai/demos/out-of-sight).

A robot looks around a room with a camera that sees only part of it; a pillar and the robot's own
arm cast shadows. Its brain keeps a map of what is where in its own state: a thing enters the map
when a sense first reports it, stays at its last known place while unseen, and spreads over the
hidden cells near its old place when that place is seen empty. Hide a person's hand behind the
pillar and the map holds it near where it vanished; turn the robot away from the apple and the apple
stays on the map, behind it. The robot's own hand is placed by its joint readings, seen or not.
The page runs the library's built-in map (`cadence.modules.load("place")`) on cadence-net 0.99.0 in
Pyodide and draws every neuron and synapse of it.

```sh
python3 -m http.server 8000 --directory out-of-sight/site   # open http://localhost:8000/
```

See the [Out of Sight README](out-of-sight/README.md) for the scene format, the checks and the
readings.

## [Eyes](eyes/): one brain, an eye on every shape

[Open it on the site](https://cadence.floatingpragma.ai/demos/eyes).

Shapes on a large surface, each followed by its own eye, by one Cadence brain
that runs in the browser tab and sees only the page's pixels. Each eye sees
sharply at its centre and coarsely around it, and sees what changed since the
last frame, so when you drag a shape away one saccade can bring it back. When
nothing moves, the brain settles nothing. The brain was raised offline and runs
frozen in the page.

```sh
python3 -m http.server 8797 --directory eyes/web   # open http://localhost:8797/
```

See the [Eyes README](eyes/README.md).

## [Connectome](connectome/): teach a compiled circuit

[Open it on the site](https://cadence.floatingpragma.ai/demos/connectome).

Measured animal wiring becomes a running Cadence patch net. Teach the fish **hold your
gaze**, then **let it return**, then hold again on the same brain. Its connection strengths
change through practice. Pausing learning retains them; reset starts them over.

The fish learns its gaze response from declared activity feedback. A fixed pilot supplies
swimming, hunting and escape. The Platynereis larva demonstrates a whole-body connectome
with fixed weights. The two preprints behind the construction are
[Agreement and Surprise](https://philpapers.org/rec/MUEAAS-2) and
[Cadence: Learning Through Local Patch Settlement](https://philpapers.org/rec/MUECAP-2).

```sh
python3 -m http.server 8800 --directory connectome/web   # open http://localhost:8800/
```

See the [Connectome README](connectome/README.md) to run, teach and check the demo.

## Contact

Questions, collaboration and press: [info@floatingpragma.ai](mailto:info@floatingpragma.ai).

## Licence

The code in this repository is GPL-3.0, as Cadence ([`LICENSE`](LICENSE)). Third-party assets keep
their own licences, named in each demo's model card or attribution file.
