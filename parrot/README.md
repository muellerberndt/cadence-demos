# Parrot

**What it shows.** A Cadence brain with real memory and a real state, running in real time in the
browser, that hears sound and speaks sound and uses sounds as symbols for things and meanings. Each
sound the parrot keeps is a record in the library's long-term memory, and synapses link the record
to what it means: hearing reads the links from a sound to its meaning, speaking reads them
backwards, from a word to its sound. Between the two, a trained Cadence `Brain` settles on the
answer. A pistachio after a right answer teaches the brain and the links.

An African Grey parrot sits on a perch with an apple, a block, a cup, a key and a green ball on the
table. Ask it a question about one of them, from the list or out loud: it follows the question
word by word, answers with a word, and says that word with the sound it keeps for it. Its brain is
drawn beside it as a bird's brain, live. Everything runs in the browser; there is no server.

Runs on `cadence-net` 0.101.0 (the wheel is in the folder) with the demo's own packages, in
Pyodide.

## Run it

```sh
git clone https://github.com/muellerberndt/cadence-demos.git
cd cadence-demos
python3 -m http.server 8842 --directory parrot/site
```

Open <http://localhost:8842/> in Chrome on a desktop or laptop. The first load fetches Pyodide and
NumPy from jsDelivr and then the brain from the folder (tens of megabytes). Sound plays from your
first click on the page. For the microphone the page must come from `localhost` or https; the
browser asks first, and nothing is recorded or sent.

## What to try first

1. Press **Ask** with *What is this?* selected. The parrot looks at the key, each word lights as it
   is spoken, and it answers "key" in its own voice.
2. Press **Pistachio**. It catches the nut, and the reward reaches its brain.
3. Pick another question from the list, such as *Where is the cup?* or *What colour is the apple?*
4. Click a thing on the table and ask about it out loud: "What colour is this?"
5. Press **Listen to me** and say a short word. It keeps the sound and says it back.

A **?** by the parrot means it did not understand. The line under the buttons says what to do: say
it again, or, when it guessed and the answer is right, give it a pistachio. After that pistachio it
understands that sound the next time.

The page's help (`site/help.html`) explains every part of the screen, and its brain explainer
(`site/brain-explainer.html`) how the brain answers.

## Parrot 1.0: teach it with your camera

`site/live.html` is a page of its own with a brain of its own. The parrot watches you through your camera and
hears you through your microphone. Hold something up and ask *What is this?*, *What colour is this?*, *What
shape is it?*, *What is it made of?* or *Is this red?* When it is right, give it a pistachio. When it is wrong,
say the right word. A word it never heard it learns from one telling, for that thing and for others like it.

```sh
python3 -m http.server 8842 --directory parrot/site       # then open http://localhost:8842/live.html
```

Open it in Chrome or Edge on a laptop or desktop with a graphics chip. The first visit loads its ear and its eye, two
public models, from Hugging Face; the browser keeps them. To serve them yourself, or to run on a computer without a
graphics chip, fetch them into the folder first: `python3 parrot/site/tools/fetch_models.py` (362 MB; `--small`: 129 MB,
eight bits, for the processor alone). What it sees and hears stays on your computer.

**One brain.** A Cadence brain of 2,681 neurons and 817,728 synapses (`cadence-net` 0.110.0) decides what the
parrot says and when. Its senses are the thing in view (colour, shape, material, size, and which thing it is),
the question it was asked, the sound it just heard, its own voice, a clock, and how near what it heard lies to a
question it knows. Ten times a second the whole brain settles, and its motor region stays quiet, answers, says
a word back or names the thing. No rule of the page says when to speak.

**What it learned before you meet it.** It was schooled in this order, on recordings under free licences (see
[ATTRIBUTION.md](ATTRIBUTION.md)):

1. *Taking turns.* Four acts, ten moments a second, and nothing but pistachios: for an answer soon after a
   question, for a word said back after it was told one. A timing region of 64 neurons reads the ear, the clock
   and the nearness to a question straight from the senses.
2. *Words.* Sixteen: five colours (red, yellow, blue, white, green), three shapes (round, flat, long), three
   materials (plastic, wood, glass) and five names (ball, cup, book, apple, bottle), each learned by asking, guessing, being told and being paid.
3. *Yes and no.* Asked *is this red?* it asks itself what colour it would say. Whether that is the word it heard
   is what "yes" and "no" were paid for.

**What it learns from you.** In a visit its synapses stay as its school left them. What grows is its memory:
every moment is kept as a record that binds what it saw, what it was asked, what it heard and what it said
(`cadence.bound`). A word told once answers from then on; a pistachio keeps its record for good, and a "no"
brings another word. A question finds by itself which sense it asks about: a field that every thing called *red*
shares, and that differs from word to word, is what *what colour* means. A visit starts from the school's memory
and ends with the page.

**What you see.** Bottom right is the whole brain, twice, as it runs. Above, every neuron stands in its labelled
zone and every synapse is a curve lit by its weight and its sender's activity; the dots along the top are its
records, gold-rimmed where a pistachio paid them, and lit when an answer comes from them. A pistachio sets off
a burst of dopamine, whose size is what the brain reckoned: what came less what it expected. Below is the same
brain as a scan that glows where its synapses are busiest. The retina and the inner ear at its edge are the
page's sensors, live. `?panels` shows the page with every panel for work on it.

**How it did.** Measured with visitors whose voices its school never used (six of Kokoro's twenty-six, held back):

| What it was asked to do | Result |
| --- | --- |
| answer a question, and not repeat it | 316 of 316 answered, none repeated |
| say back a word it is told | 284 of 284 |
| answer "is this ...?" with the right yes or no | 229 of 240 |
| name what its school showed it, in new views | every colour and shape, 85% of the names, 80% of the materials |
| after one telling, name a real thing held in a hand (films of CORe50, the thing shown again elsewhere) | 48 of 62 |
| in the page itself: learn four new words each (orange, black, metal, spoon) from one telling, for four visitors | 16 of 16, also for another thing with the same trait and at the end of the visit |
| in the page itself: answer soon | every question; 0.8 to 0.9 seconds after it ended, at the median |

**Its limits.**

- It takes one thing at a time, held up near the camera, and one short sentence at a time.
- It confuses things that look alike, a cup and a bottle above all, and words that sound alike.
- Asked about something it cannot know, it guesses: it has no word for "I do not know".
- It finds a thing it was taught by seeing it. Told only a name, with nothing in view, it recalls the right
  thing less than half the time among eight.
- Every pistachio surprises it alike: it does not learn to expect one.

`site/tools/proxy.py --key-file FILE` serves the page with an optional judged eye (`?panels`): crops of the
things you hold up then go to OpenAI's Decisions API, which rates shape and surface.

## How it works

- **The ear** (`site/dsp.js`, `ear-worklet.js`) turns the microphone's sound into 40 frequency
  bands every 10 ms, the same arithmetic as the library's speech front end, and cuts it into
  utterances: from where a voice starts to the quiet after it.
- **The sound memory** (`site/pack/py/parrotbrain/sounds.py`) keeps each utterance as a record in
  `cadence.LongTermMemory`, keyed by a code of its sound made with `cadence.senses.Ear`. A new take
  is lined up in time with the records; the nearest records vote on what it means. A sound told
  again moves its record toward the new take (`blend`), so the record gets cleaner.
  `cadence.SynapticMemory` links each record to a meaning, and a pistachio strengthens the link.
  This part is the page's own code: it follows the rule of the library's bound records
  (`cadence.bound`, 0.101.0), in which a sound it said is an answer only once a pistachio pays it.
- **The trained brain** (`site/pack/trained/`) hears each word of the question as it is spoken and
  settles on an answer word at its turn. A pistachio after its answer is one small lesson.
- **The voice** plays the sound linked to the answer word. The page measures what it plays, and
  the ear learns how loud its own voice comes back; a voice well above that is someone else's, and
  a word it says by itself stops for it.

## Limits

- **Questions it was taught.** It understands the twelve questions of the list, in the wordings
  its starting memory holds, about the five things on the table, and single answer words. It
  matches a whole utterance to the sounds it keeps and does not take a free sentence apart.
- **New voices.** It starts with one woman's voice and thirty-six other voices. A voice it never
  heard is understood less often: on four such voices, 241 of 288 first hearings were taken for
  the right meaning, 8 for a wrong one and 39 for none (`evidence/sound_flow.json`). After one paid
  hearing, the same visitor's later takes were right 175 times in 200.
- **One thing at a time.** It answers about the thing in focus. The page moves the focus to the
  thing a question names or to the thing you click.
- **Its eyes.** The trained brain does not see the drawn room: the page reports each thing to it
  as its training world did (shape, size, hue, surface, direction, distance).
- **Its voice.** The brain picks the answer word; the sound it says was rendered ahead of time into
  a parrot voice and ships with the page. A word you teach it is said as a pitched-up copy of your
  own sound.
- **Learning.** The brain was trained ahead of time, outside the browser, through the meaning
  lane's own code. In the page a pistachio is one small lesson for the brain and for the links of
  the sounds used. Every visit starts from the shipped memory.
- **Wrong answers.** It gets some question types wrong, so they are not on the list: among them the
  material of some things and the colour of the green ball. `site/pack/trained/version.json` lists
  them.

## Checks

```sh
python3 -m http.server 8842 --directory parrot/site &
python parrot/site/tests/test_sound_symbols.py --url http://localhost:8842/ --out <dir> \
    --voices <dir> --whisper <python with mlx-whisper> --only presets,mic,first,false,robust
```

It plays every listed question into the page in a headless Chromium and checks the answer, the
word-by-word following and the sound said (read back by Whisper); a word said back within 1.5 s in
Listen to me; a first visit using only what is on screen; that coughs, clicks, typing and its own
voice through a loudspeaker are never kept as words; and recovery from a refused microphone, a
reload, a sound while it speaks and a question asked right after a click. `--only visitors` runs
the visitors' matrix. It needs Python with `playwright` and `numpy`, `ffmpeg`, and for the Whisper
reading a Python with `mlx-whisper`. `--voices` takes a folder of recorded takes in voices the
starting memory never heard (the folder ships none); `--only presets` needs none.
`evidence/fresh_clone_release_0101.json` holds a run from a fresh clone, and
`evidence/release_0101.json` the move to 0.101.0.

Parrot 1.0:

```sh
python parrot/site/tests/live_visit_check.py   # a short visit with its brain in CPython, laid out as the worker lays it out
python parrot/site/tests/vision_check.py       # the eye on a fake webcam made from the images in tests/fixtures/vision/
python parrot/site/tests/proxy_check.py        # the judged eye's local proxy and its limits, the upstream response mocked
node --test parrot/site/tests/judge_check.mjs  # decoding the judged eye's response
```

The first page:

```sh
python3 parrot/site/tests/test_words.py        # hearing, keeping and strengthening a word
python3 parrot/site/tests/test_sound_memory.py # the sound memory's records and links
node parrot/site/tests/dsp_parity.mjs          # the page's ear against the library's front end
```

## Layout

| Path | What |
| --- | --- |
| `site/index.html`, `app.js`, `styles.css`, `flow.css` | the page and its loop |
| `site/scene.js`, `parrot.js`, `rig.json`, `looks.js`, `looks/` | the room and the parrot |
| `site/dsp.js`, `ear-worklet.js`, `audio.js` | the ear and the voice |
| `site/voice/` | the starting sounds and their meanings (`words.json`), the parrot's renderings, the listed questions as sound |
| `site/brain3d.js`, `brainscan.js`, `brainlive.js`, `atlas.js`, `memview.js` | the brain view |
| `site/worker.js`, `site/pack/` | the brain in Pyodide: the manifest (with the SHA-256 of every file, checked before anything runs), the hosts (`py/parrotbrain/`), the wheel, the trained brain |
| `site/pack/py/parrotbrain/` | `sounds.py` and `host.py` (the hearing, the page's own), `trained.py` and `page.py` (the trained brain's host), and `meaning/`, `parrot/`, `words/`, carried from the library's development branches [`lane-0100-meaning`](https://github.com/muellerberndt/cadence/tree/lane-0100-meaning) and [`lane-0100-parrot`](https://github.com/muellerberndt/cadence/tree/lane-0100-parrot) |
| `site/help.html`, `site/brain-explainer.html` | the help page and the brain explainer |
| `site/live.html`, `live.js`, `live.css`, `wholebrain.js`, `live-help.html` | Parrot 1.0: the page, its loop, the two views of its brain and its help |
| `site/vision.js`, `objectcode.*`, `soundcode*`, `models/`, `judge.js` | its eye (the hand and the thing, then which thing it is), its ear for sounds, their two models' settings (the models come from Hugging Face, or from this folder after `tools/fetch_models.py`), the judged eye |
| `site/pack-v1/` | Parrot 1.0's brain in Pyodide: the manifest (with the SHA-256 of every file), its host (`py/parrotbrain/`), the released wheel and its compiled kernels, the schooled brain, what it remembers and its teachers' credits (`live/`) |
| `live/parrotlive/` | `symbols.py`, the host of Parrot 1.0 (its brain's anatomy, its turns, its words, yes and no), and the hosts and worlds of earlier live brains |
| `site/tools/proxy.py`, `site/tools/build_live_pack.py` | the local server with the judged eye's proxy; building a live pack |
| `site/tools/` | building the starting sounds, the question list and the manifest |
| `site/tests/` | the checks above |
| `evidence/` | the readings behind the numbers |

## Licence

GPL-3.0, as the repository. Every third-party asset, with its source, author and licence, is in
[ATTRIBUTION.md](ATTRIBUTION.md). The voices are generated with ElevenLabs.
