# Wildlife: a tutorial

Wildlife is a world of animals whose brains learn while they live, and whose genes and brains pass
to their young. This tutorial walks through the page: a first world, the scenarios and their
settings, your runs, your species and their names, the Arena, the microphone, files, and a compute
server of your own. Everything runs in the browser tab; the server is optional.

## 1. A first world

Open the page. A short tour points at the parts of the page the first time (`?tour=1` in the
address shows it again). Press **Choose a scenario**, click a card, then **This browser**: the world starts in this tab.

Every animal senses its surroundings, settles on an action and learns from what the action
brought. A fed animal bears young; the young inherit their parent's genes with small changes and a
share of what it learned. The **Story** on the right writes down what happens (a hunt, a word that
spreads, the first young); click a line to send the camera there. **Director** is a camera that
cuts to the action by itself. Click an animal to follow it: its speech bubbles show its calls, and
once the world's calls make a word clear, the bubble says what it means.

The speed buttons run the world at its own clock (1x) up to as fast as your computer goes (Max).

![A world with two named species, the scoreboard and the Story](tutorial/world.jpg)

## 2. Scenarios and Customize

Each card is a scenario with something to watch for: seasons, tornadoes, a herd to bring down
together, islands joined at low tide, a labyrinth, conversations between young and parents.

**Customize** on a card opens its settings: the map's size, the animals at the start, and switches
for hunters, seasons, night, poison, beasts and raids, and tornadoes, and the speed of life (how
fast animals grow up, breed and age). Each setting has a question mark that says what it does. In
the browser a world runs at its own speed or faster up to about 120 animals on 80 by 80 m; a larger one runs slowly
there, and the page says what to expect before it starts. A remote server runs large worlds at speed.

**Save as my scenario** keeps your settings as a card of their own. **Export (.json)** saves a
scenario as a small file, and **Import a scenario** at the end of the cards opens one, yours or a
friend's.

![Customize, with the species of the world](tutorial/slots.jpg)

## 3. Name your species

Under **Species**, before the world starts, each slot is a species of the world. A **New species**
is the scenario's own founders. Its name is suggested from the animals' own syllables; type
another, or press the dice for another suggestion. **Add a species** adds a slot, up to four; with
two or more, each species starts on its own part of the ground.

A slot can also take a species from your library (section 5). Then the world starts with a **fork**
of it: a new species with a name of its own (a fresh suggestion, or the original's name with a
numeral, such as Kobu II) that remembers what it was forked from. The species in your library stays
as it is.

The scoreboard at the top left names each species with its animals alive. Click a name to rename
it: the next lines of the Story use the new name.

## 4. Your runs

**Runs** in the top bar lists your worlds with their world time, the animals alive and a small graph
of them.

- **In this browser** one world runs at a time, while you watch it. **Pause** keeps it in this
  browser; so does opening another world. **Watch** opens a kept world, paused; **Resume** lets it
  run on. If the browser's storage is full, the page says so and offers to export the world.
- **On your server** (section 9) several worlds run at once, also with the page closed. **Pause**
  stops a world's process after it writes its checkpoint; it uses no CPU until **Resume**.
- **Export** saves a world as a `.wild` file, and **Delete** removes it.

Watch a replay, on the start of New world, plays cuts of worlds like a video, with chapters.

## 5. Your species

Press **Export**, then **A species**, to save a species from the world on screen: the whole
population or one of the census's clades (the groups of close relatives the page tells apart), and
how many animals to take (up to 24). A name is suggested; the dice gives another. **Save to my
species** keeps it in this browser's library; tick *and download the .species file* to get the
file too.

![Saving a species from a world](tutorial/save-species.jpg)

**Species** in the top bar opens the library. Each species has a card with a sample animal drawn
from its genes' looks, where it came from and what it was forked from. Open one to see:

- its traits in plain words: size, speed, senses, diet, brain, how it learns, its drives;
- how it lived in the world it came from: young raised, kills, its age;
- its words, with what they mean where the world made that clear;
- its line of forks, and its record in the Arena.

![A species in the library](tutorial/species.jpg)

**Rename** changes its name everywhere: the library, the Story and the scoreboard of a world that
carries it, the Arena and the exported file. **Duplicate** keeps a backup copy. **Export
(.species)** saves its file, **Import (.species)** adds one (a friend's, say), **Delete** removes it
from the library, and **Use in a new world** starts a world with a fork of it.

A `.species` file holds up to 24 animals: their genes, their brains with everything they learned,
and the name you gave them.

## 6. The Arena

Press **New world**, then **Arena**. Pick two to four species from your library, a map, a length and
a seed. The same species, map and seed give the same match on every computer.

![Picking the species for a match](tutorial/arena-pick.jpg)

**Start the match**. The scoreboard shows each species' animals alive, a stream graph of their
numbers and the champions (the animals with the most young, the longest lives, the most kills); a
click on a champion follows it. The Story tells what passes between the species: first contact,
raids, a young one of two species, a species that is out.

![A match under way](tutorial/match.jpg)

At the end the results card ranks the species and names the champions. **Save the match** writes a
`.match` file that names each species by its file's hash, so a friend with the same files plays the
same match; **Play it again** runs it again. Each species keeps its Arena record in your library.

![The results of a match](tutorial/results.jpg)

## 7. The microphone

Press **Mic** in the bottom bar and allow the microphone. Say a short word near an animal: it hears
it as a call. An animal that keeps the call says it back, and the word may spread. The word goes
with the world when you export it.

## 8. Files

- **Export** in the bottom bar saves the world on screen as a `.wild` population file: the ground,
  every animal's genes and its brain with what it has learned. **Import** opens one again, in the
  browser or on your server, where it lives on from the moment it was saved.
- A species is a `.species` file (section 5), a scenario a `.json` file (section 2), a match a
  `.match` file (section 6).

## 9. A compute server of your own

A Wildlife compute server is a Docker container that runs worlds while nobody watches, several at
once and larger than a browser tab runs smoothly. It runs on any cloud machine, or on a computer at
home. [server/DEPLOY.md](server/DEPLOY.md) walks through starting one.

When it starts, the server prints its address and an access key. In the page, open **Settings**
(the gear), give the **Server URL** and the **Access key**, and press **Test**. A green dot and the
server's cores and memory mean it is ready: the **Remote server** choice beside **This browser** is
then active when you start a world, and **Runs** lists the server's worlds. A failed test says why: the server is
unreachable, the key is wrong, or the page is served over HTTPS and the server over HTTP.

Settings also switches sound, captions and the Director.
