"""The live parrot on records of bound moments: a brain with no words, taught by pistachios.

The brain is ``Brain.compose(senses={"eyes": ..., "asked": ..., "ear": ...}, learned_code=UNITS, bound=...,
voice="ear")``, the composition of the library's symbols chamber (a brain that starts with no words;
cadence#342, ``cadence.bound``) with a learned code in place of its fixed one, composed fresh for
each visit. Nothing is trained before the visit: every word it says is a phrase the visitor said,
what a phrase means is what the visitor paid it for, and the code it reads things by is learned
from what it sees and hears.

**What it senses.** Its eyes see the thing held up as fields of tuned cells (``cadence.senses.Things``):
its colour (a colour wheel's two chroma coordinates and the lightness, one field), its shape (six
readings: round, long, hollow, handle, flat, tall), its material (four surface readings: gloss,
rough, clear, soft) and its size; not its place, which a teacher keeps much the same for every thing
(a place in every record would join every word's meaning, and a refusal at one thing would carry to
the next thing held there). Its ear hears each phrase the page's hearing layer keeps
(``parrotbrain.host``, which cuts the microphone into utterances) as one code: the phrase's place
in a space of sounds (the page's ``soundcode.js``: an encoder of speech trained on unlabelled
speech, its frames pooled at the beginning, middle and end of the phrase) where takes of one phrase
lie near one another, by one voice or another and in any language, and different phrases apart. A
take is a phrase it knows where it lies within ``SAME_CODE`` of one of that phrase's takes; the code
of a phrase's first take is what the ear hands the brain for it, so a phrase told again is the same
sound to it. Where the page makes no codes (``?soundcode=off``, or before its encoder has loaded),
the hearing layer's own rule keeps phrases (time-aligned shapes) and the code is ``AdaptedEar``'s:
the resonances of the mouth frame by frame without the voice's pitch or colour.

**Its code.** The cortex reads the learned code (``cadence.code.LearnedCode``): a region of 256 neurons
that settles to a sparse code reconstructing what the senses give and learns, at nearly every moment,
from what that code leaves unexplained. Every record is keyed on this code of what it holds, and the
brain keys every record again whenever the code has moved, so a moment reaches the records of moments
that mean the same to it. The code reads the senses at the scale they are given in: each sense is
given at one length (``SENSE``, its fields alike within it), or the ear's unit row would weigh a
twentieth of the eyes and the code would learn the things and not the words.

**What it learns, and how.** Every moment in which a sense holds something is a record: what it saw,
what was asked of it (a sense of its own, ``asked``), the word it heard and what it said. Every
turn of the visitor's gets the parrot's turn: the phrase that opens it is what is asked of the
thing, and the phrases after it are words told with the thing under it. After a turn it answered
with nothing, or an answer refused, the visitor's next turn about the same thing tells it the
answer: its phrases are words told under what was asked (``ASKED_MS``), and the visitor asks
again. Which phrases are questions is not marked: a phrase works as one where answers after it
are paid.

**Which question a phrase asks.** A question is said a little differently each time, and the ear
keeps a take as a phrase it knows only far nearer, as it must for two words; two questions said
alike ("what is this" and "what colour is this") can lie as near as two takes of one. A phrase that
opens a turn asks what an earlier question asked when it lies within ``SURE_QUESTION`` of one of
that question's phrases, lined up in time. Within ``LIKE_QUESTION`` it is taken for the nearest
question on a guess, and so is a phrase whose answer comes from a paid group that was always asked
one other question: a pistachio for the answer makes the phrase that question's, and an answer
unpaid on a guess is refused nowhere. The words the visitor then tells settle the guess. It was
another question where the answer it gave is one a pistachio paid under the question it was taken
for, about a thing like this one, or where such an answer is not among the words told (one
question about one thing has one answer). Else it asks the question under which a pistachio paid a
told word; else the question a told word was told under for this same look (the thing asked
again in other words, and the same answer told); else, the words new, the question it was taken
for where it lies within ``SAME_QUESTION``; else it is a question of its own. A question button's
phrase is a question.

**Words told in a sentence.** "This is red" and "this is yellow", a word told and a word a
pistachio paid, share their opening and go on in different words (``learn_carrier``): the opening
is learned as a carrier, and a phrase it opens later is heard from where the carrier ends, the
word after it a word stated with the thing (told under what is still asked of it, else with the
thing alone). Only words told are compared, never a phrase that opens a turn: "what shape" opens
like "white". A statement no carrier opens ("these are AirPods") can open a turn and be taken for
the question, the question after it for the answer. Two questions paid answers share an opening
too ("what ..."; ``learn_opener``): once the visitor tells in sentences, a phrase such an opening
opens, after a phrase it does not open that no answer was paid under, asks, and the phrase
before it was told. Where it says a word told under a phrase for the thing in view and no
pistachio comes, twice, the roles go the other way round as well (``reverse``). A word told and
said again at once ("AirPods ... AirPods"), the parrot quiet between, is told again under the same
question (``AGAIN_MS``, ``said_again``), not asked.

At its turn ``Brain.say`` gives the sound of the paid records whose shared fields
lie nearest the moment, where they lie within ``ANSWER`` (the library's rule; the parrot answers
at .7, the library's default .5): a group of records paid for one sound stands for the fields
every one of them holds alike, and a field where they differ is left out. A colour's name paid on two things of
that colour stands for the colour, not the things, and is said for a third thing of that colour it
was never asked about; the question is one of the fields, so "what colour" and "what shape" find
different groups. Where no paid group answers, it says the word the records bring back for the
thing and the question: the word it was told with them (imitation); else it babbles a word it has
heard, passing over words refused at moments like this one. A pistachio
after it said something pays that record; no pistachio refuses it. The records' rule and its
constants are the library's (``BoundRecords``); the records, their pay and what each sound stands
for are learned in the visit, and so is the code every record is found by.
``{"learned_code": 0}`` in the host's config composes the fixed code instead, the control.

**Its clock.** The page steps the host every tenth of a second with the microphone's frames. A
phrase that ends is heard; ``TURN_MS`` with nothing more said ends the visitor's turn (while a
thing in view is not yet seen, up to ``LOOK_WAIT_MS`` more: the page's eye judging it), and each
told word is a moment of its own with what is in view, and the parrot's turn follows. It says what
it says and waits up to ``PAY_MS`` for a pistachio, sensing (``Brain.wait``) meanwhile; the
pistachio or its absence pays or refuses the record of the moment it spoke, and a phrase heard
meanwhile refuses it (the teacher's correction, told under what was asked). While something is
in view it lives a moment every ``MOMENT_MS``; a thing held up
steadily is named once a look, unasked, when a paid group answers for it and it has not spoken in
that look; a thing named unasked is paid by a pistachio and left unjudged without one (nobody
asked, so silence says nothing).

**The turn rules are the page's, not learned**: when the visitor's turn is over, which of its
phrases asks and which tell, when a turn answers the last one, a look to name, and how a guess at
the question a phrase asks is settled. What it says at a turn, which phrases ask one question, and
what each word stands for, the records and their pistachios give.

**Its gaze** is an orienting reflex of the page's host, not learned: it turns to the thing held up,
else to the face.
"""

from __future__ import annotations

import colorsys
import gzip
import zlib
import pickle
import time
from pathlib import Path
from typing import Any

import numpy as np
from cadence import Brain
from cadence.senses import Ear, PopulationCode, Things

from .. import host as hearing_layer
from ..host import Host as Hearing
from ..sounds import SAME_WORD, distance, pairwise, resample, shape, warp, warp_path

UNITS = 256          # the learned code's units: what the cortex reads and every record is found by
CODE = 2048          # the fixed sensory code's units (the symbols chamber's), for the control (``learned_code: 0``)
MODULES = (256,)     # the association region (the chamber's third run: 64 neurons hold an apple and a ball alike)
RECORDS = 4096       # records of bound moments
MOMENT_MS = 350.0    # a moment while something is in view and nothing is heard
PAY_MS = 6000.0      # how long it waits for a pistachio after it says something (its word plays, the visitor decides, clicks)
PRAISE_MS = 1000.0   # the visitor spoke while it waited, neither asking again nor telling another word it knows ("yes,
                     # good!"): a pistachio this long after the phrase ended still pays what it said; the phrase is praise, no turn
LOOK_MS = 4000.0     # a thing held up this steadily is named, once a look (a visitor who holds a thing up and asks at once
                     # is heard first: named at 1.5 s, its voice covered the question, and the ear takes no phrase over its own voice)
ANSWER = 0.7         # the least match of a paid group to the moment that answers (the library's .5 lets a word
                     # answer for a thing that differs in what it stands for, "red" for a banana, or under another
                     # question; at .7, six lives of three voices answered wrong 13 to 20 times, not 28 to 33)
ANSWER_MS = 2500.0   # after a phrase, it names nothing unasked for this long
TALK = 0.0           # how often it speaks up where it would say nothing, 0 to 1 (the page sets its own: ``talk``):
                     # asked, it tries a word it was told; told a word, it says it back; shown a thing, it says
                     # the word it heard with things like it; in its turn after the visitor spoke, likelier the more
                     # turns it let pass, and with nothing to say it says the visitor's phrase back (``visitor_turn``)
TURN_CHANCES = 2     # in its turn after the visitor spoke it speaks up as if drawn this many times at ``talk``, once more
                     # for each turn it let pass in silence (at talk .6: 84 %, then 94 %, then 97 %)
ASKED_MS = 20000.0   # a turn answered with nothing or refused stays open this long: the visitor's next turn about the thing tells the answer
# the moments after its own voice in which what the ear hears is taken for the room's echo of it (and a phrase begun in
# them is not kept): one moment of the page's clock, 0.1 s. The page's sign of its voice already runs 0.1 s past the end
# of the sound it played (its output's latency; live.js), so a visitor who answers the parrot at once is heard.
OWN_TAIL = 1
TURN_MS = 700.0      # the visitor's turn is over this long after a phrase ended with nothing more said: the parrot's turn
LOOK_WAIT_MS = 1200.0  # its turn waits up to this long for a thing in view to be seen (the page's eye judging a new look)
SURE_QUESTION = 0.25   # a phrase that opens a turn asks what an earlier one asked when it lies this near one of its phrases, lined up in time
LIKE_QUESTION = 0.50   # nearer than this it is taken for the nearest question on a guess that a pistachio, or the word then told, settles
SAME_QUESTION = 0.35   # a guess the word told leaves open stands when the phrase lies this near the question
                       # (four questions, four takes each by three voices: 75 to 88% of one question's pairs under .35, 0 to 2% of two
                       # questions'; "what is this" and "what colour is this" by one voice as near as .32)
PISTACHIO = 2.0      # a pistachio's reward: its record deepens by 8 tellings, kept for good at once (cadence.bound KEEP)
YOUNG = SAME_WORD     # a take is the same phrase as one still in the learning only this near (the hearing layer's own SAME_YOUNG, .42, guards with meanings it never links here)
SENSE = 5.0          # each sense's length, its fields alike within it: a learned code reads the senses at the scale they come in
CARRIER_MIN = 20     # frames (0.2 s): an opening two utterances share this long, then saying different words, is a carrier ("this is ...")
WORD_MIN = 20        # frames: what follows a carrier, at least this long, is the word stated
CARRIER_NEAR = 0.6   # two frames lined up lie this near (relative to the sounds' spread) while two utterances say the same
OPENER_MIN = 8       # a question opening ("what ..."): frames two paid questions share at the least
QUESTION_FIT = 0.40  # a phrase a question opening opens this near asks (three voices: questions .14 to .47, mostly
                     # under .40; statements with no carrier learned .52 to .71)
WORDS_APART = 0.62   # and what follows a shared opening lies this far apart, on the mean, where they say different words
                     # (three voices: two takes of one statement .43 to .57 after it, two statements .65 to 1.0)
CARRIER_FIT = 0.42   # a carrier opens an utterance when it lies this near the utterance's opening, lined up in time
                     # (three voices: "this is <word>" .24 to .42 from a carrier learned on two others, questions .43 and more)
ALIAS = 0.45         # a phrase told under a question this near a word paid under it (lined up in time) is that word
                     # said again (two voices: takes of one word .25 median, 90% within .47; two words of one
                     # question .48 and more)
AGAIN_MS = 3000.0    # a phrase this soon after words told, the parrot quiet between, and within ``ALIAS`` of one of
                     # them is that word said again ("AirPods ... AirPods"): told under the same question
RECENT = 10          # the utterances heard with a thing in view that a new one is compared with for a shared opening
LISTEN_MS = 10000.0  # how long an utterance waits for the page's sound code before the plain ear alone keeps it (a
                     # phrase kept without its code never meets the phrase's coded takes: on a busy machine the code
                     # came 1.4 to 3 s after the phrase)
SAME_CODE = 0.82     # a take is a kept phrase when its sound code lies this near one of the phrase's takes' (cosine). On
                     # the utterances a host receives (four voices, 13 phrases, 4 takes each at four rates): a take lies
                     # .90 or nearer one of its phrase's other takes, .87 in a room's noise 15 dB under the voice; two
                     # questions one word apart at most .73 (.80 in that noise), two words at most .74 (.83)
APART_CODE = 0.65    # two kept phrases whose codes lie farther than this are other phrases (the time-aligned rules
                     # that join takes of one question or word, ``said_again`` and ``nearest_question``, pass them over)
ASKED_CODE = 0.7     # a phrase whose sound code lies this near one of a question's phrases (and nearer it than any word
                     # told) asks that question again: a word lies at most .38 from a question (.60 in that noise)
ASKS_LIKE = 0.38     # a phrase asks where its sound code lies this near a question's phrase, and nearer it than any word: the
                     # question it lies nearest, answered at once. One voice in its own room, live: its questions lay .25 to .58
                     # from the school's, .82 to .92 from its own earlier takes of them, words told at most .36 from any question
ASKS_JOIN = 0.60     # and this near, the phrase joins the question (a voice's own way of asking, learned from one example)
ASKS_GUESS = 0.33    # a phrase that opens a turn and lies only this near a question is answered as that question, on a guess
ASKS_LONG = 1.0      # seconds of voice: an utterance this long in which no word was found is no word told: it asks
ALIGNED = 24         # frames a phrase is drawn out to, to be aligned in time with the school's takes of its questions (``aligned``)
ASKS_AT = 0.42       # a phrase asks where its frames, aligned, lie this near a question's takes (mean cosine distance of the three
                     # nearest takes) and nearer than any one take of a word it knows (``said_alone``: "white" opens like "what shape").
                     # Schooled on twenty voices: 96 questions of six others .05 to .21, 49 of one visitor live .16 to .38; 442 words it
                     # never heard .35 and farther, one in fifty of them within .42
ASKS_SURE = (0.35, 0.10)  # nearer than the first and nearer than any other question by the second: it asks that question, no guess
                     # (another question than the four, "what song is this", lies about as near two of them)
TRIED_MS = 20000.0   # asked the same again about the same thing this soon, and no pistachio for what it said: it tries another word (an
                     # answer its paid records gave, after the second time; a guess, at once)
SAME_ALIGNED = 0.26  # a phrase is a kept one where its frames, aligned, lie this near one of its takes. One voice live, 8 words said 32
                     # times: the same word .12 (90% within .24), another word .62 (90% beyond .46); 16 words against other speakers'
                     # takes: .21 to their own, .38 to the nearest other, all 16 nearest their own
OTHER_ALIGNED = 0.17  # (nearer, where the word answers another question than the one just asked: "black", told of a colour, is not "flat")
PART_ALIGNED = 0.35  # and where the sound codes say a phrase is a kept one, its frames may lie no farther than this from it
SPOT_ALIGNED = 0.22  # a word it knows ends an utterance where a stretch of about its length (``SPOT_LENGTHS`` of a take's), aligned,
                     # lies this near one of its takes. One voice's 39 sentences of the school's words: .16 (90% within .20), each
                     # nearest its own word; 52 phrases that held none of them: .32, two within it
SPOT_LENGTHS = (0.8, 1.0, 1.25)
TAKES = 8            # the takes of a phrase it keeps to hear it by, the newest
ASKS_END = 0.40      # an utterance ends in a question ("this is plastic. what colour?") where a stretch of about a question take's length,
                     # ending where the voice does, lies this near it. One voice live: 53 of 54 questions within it, none of 91 tellings
ASKS_END_PLAIN = (0.46, 0.15)  # or a little farther, where it lies this much nearer that question than the next (the tellings: .10 at most)
END_LENGTHS = (0.6, 0.8, 1.0)
END_LEAST = 15       # (frames of something else before it: 0.3 s)
TOLD_FIXED = 2.0     # a pistachio for a word said back after it was told pays this many pistachios: the visitor's word, confirmed
VERDICT = 0.32       # "no", "yes", "good" (the school's recordings of other speakers): an utterance that lies this near the three nearest
                     # takes of one is that verdict on what it said last, no word for the thing. One voice live: its five "no" .13 to .30,
                     # its other words .34 and farther
VERDICTS = {"no": 0.0, "yes": 0.5, "good": 0.5}  # what each is worth, in pistachios
AGAIN_TRY_MS = 1300.0  # after a "no" and nothing more said for this long, it tries another word
TAUGHT = 0.08        # a phrase this much nearer one of the school's questions than any other asks that question, whatever is told after it;
                     # one that lies between two may be a question of its own, and the words told settle it (``settle``)
FORM = 64            # the page's eye code of a thing (objectcode.js): where its picture lies in a space learned from pictures alone
CONCEPT = 64         # cells of the field ``eyes/thing``: each concept its own few (``CONCEPT_ON``), drawn once
CONCEPT_ON = 8
SAME_THING = 0.38    # a view is of a concept where it lies this near one of the concept's views (cosine). Hand-held things filmed in
                     # 11 places (CORe50), ten at a time, none of them in what the axes were fitted on: named once, 83% known again
                     # in another place; of things never named, two in three seen as new
PART_THING = 0.25    # a concept a view lies this near is stirred by it, the less the farther (``concept_row``)
THING_SHARP = 0.05
TOLD_HERE = 0.08     # a concept the visitor named is stirred this much more than its nearness: their name for a ball goes before the school's
VIEWS = 24           # the views a concept keeps: past these the one most like another goes
AHEAD = 10           # frames of quiet (0.1 s) after which an utterance goes to be coded, before the ear knows it ended (0.3 s):
                     # its code is there when it does, where nothing more was said
HOLD_MS = 1500.0     # a room that keeps sounding holds its turn back no longer than this after a phrase ended
SPOT = 0.67          # a word it knows is heard inside an utterance where a stretch of it (0.2 to 1.2 s) lies this near the
                     # word's sound: the code of the stretch (soundcode-core's rule on the page's frames of it) to the mean of the
                     # word's takes' codes. On two speakers' sentences (record.html) and words said alone by other voices: the word's
                     # own stretch .78 median (5% .67), the best stretch for a word the sentence does not hold .58 (95% .67)
SPOT_END = 22        # frames of the page's encoder (50 a second): the word spotted ends this near the utterance's end (a
                     # sentence's last word, "the colour is red"; 95% of them within .34 s)
FRAME_LEAST = 10     # frames: what comes before a word spotted, at least this long (0.2 s), is a frame ("the colour is ...")
FRAME_VOICED = 5     # frames of voice (``VOICED_DB``) a frame holds (0.1 s): the quiet lead-in the ear keeps before a word said
                     # alone is no frame (in a school: "long" said alone, heard as "ball" after 0.2 s of lead-in)
VOICED_DB = 20.0     # a frame of the page's encoder is voice where its level lies this near the utterance's loudest
FRAME_FIT = 0.80     # an utterance with no word it knows opens with a frame where an opening of it lies this near a frame
                     # heard before; the rest is a word, new or heard after a frame before (one voice's sentences: their
                     # openings .91 median to its frames of other sentences, 5% .75; its questions and words alone .70, 95% .82)
WORD_LEAST, WORD_MOST = 10, 60  # frames: the word after a frame lasts 0.2 to 1.2 s
FRAMES = 240         # the frames it keeps, the newest
TOLD = 0.5           # the association drive: a word told about the thing in view under a question pays the record of that
                     # word said for it, unasked, a quarter of a pistachio (2 tellings; a record told past 8 is kept for good)
AXES = 48            # the page's frames: each 20 ms of an utterance on the sound code's 48 axes (soundcode-core frameCodes)
HOP = 320            # samples at 16 kHz a frame of the page's encoder advances
CODE_WIDTH = 192     # the sound code's length (soundcode.json: 4 parts x 48 axes); the ear's field is ``AdaptedEar``'s
                     # 208 cells, a code filling the first 192 (cosines as they were)
SHAPES = ("round", "long", "hollow", "handle", "flat", "tall")
SURFACES = ("gloss", "rough", "clear", "soft")
VIEW = ("sensory", "code", "module_*", "association", "prefrontal", "history", "recall", "next", "timing", "motor")  # (module_*: each
                     # cortex module under the association, module_0 first; the senses drawn sense by sense, ``view_regions``)
ATLAS = 300         # the newest records of things the map draws
MAP_MS = 2000.0     # the map is laid out again this often, and at every exchange; between, the thing in view moves on it
ATLAS_STEP = 24     # records whose meaning a layout settles at the most (new ones first, then the oldest read): the rest
                    # keep the meaning last read, so a layout costs a few settles however many records there are
VIEW_MOST = 160      # neurons drawn of a large region (the sensory code, the working memory, the recall ports)
VIEW_SENSE = 100     # neurons drawn of one sense (the eyes: all of them)
VIEW_EDGES = 40
VIEW_FRAMES = 40
REPLAY_EVERY = 3
CHANGE = 1e-4


class AdaptedEar(Ear):
    """The ear, adapted to what makes a phrase that phrase: the shape the hearing layer tells phrases
    apart by (``parrotbrain.sounds.shape``: the phrase's loud core; each frame's bands within 8 nats
    of its loudest; their smooth shape across the bands, the first ``TERMS`` cosine terms, where the
    mouth's resonances lie without the voice's pitch lines; less each term's mean over the phrase,
    the voice's and the room's colour taken out, as a hearing nerve adapts to a steady sound and
    answers its changes), at ``frames`` frames and unit length. Neighbouring log-mel bands rise and
    fall together, so on a code of the bands themselves two short words of one voice share most of
    it: a teacher's "red" and "round", and "yellow" and "long", lay at cosine .83, past the .8 at
    which the records take two sounds for one. On their shapes the nearest two words of three
    voices lie at .67 or less, and two takes of one word as near as on the bands."""

    TERMS = 13

    @property
    def width(self) -> int:
        return self.frames * self.TERMS

    def code(self, frames: Any) -> np.ndarray:
        f = np.asarray(frames, dtype=np.float64)
        if f.ndim != 2 or len(f) < 2 or not np.isfinite(f).all() or float(np.ptp(f)) == 0.0:
            return np.zeros((1, self.width))
        r = resample(shape(f), self.frames).reshape(-1)
        n = float(np.linalg.norm(r))
        return (r / n)[None] if n > 1e-12 else np.zeros((1, self.width))


SCHOOL_REDRAWN = ("turner", "brain", "buffers", "view_nodes", "view_synapses", "view_graph", "view_weights", "view_moments", "drive")
# a visit's own state, which a loaded school starts as a new host has it: the page's clock (the school's times lie on
# the school's clock), the look and the turn under way, the words told on a look (looks are counted again from one),
# its last answer, and the logs (the hearing layer keeps its own count of moments and what it learned; its room is the
# visit's, ``HEARING_ROOM``)
SCHOOL_VISIT = ("now", "last", "heard_at", "phrase_at", "paid_at", "look", "look_since", "named_look", "held", "eyes", "face",
                "waiting", "queue", "pending", "to_listen", "ahead", "tried", "verdicts", "retry", "seen", "coded", "resolving", "coding", "playing_question", "said_context",
                "said_slot", "guess", "unasked", "unpaid", "speaks_up", "turn_asked", "turn_note", "told_last", "told_on",
                "unpaid_told", "polar", "polar_turn", "polar_again", "silent_turns", "praised", "recent", "stood", "read_slots", "laid", "drawn_late", "said_log",
                "trace", "habit_log", "school", "framed", "cut_at", "cut_end", "forced")
# the hearing layer's room, which a loaded school hears as a new ear does: the room's level and spectrum (the school's room
# was another; kept, the first second of a visitor's room stood above them and was heard as a word), the sound under way,
# its own voice and the echo of the page's speakers, and the last sounds heard
HEARING_ROOM = ("heard", "held", "saying", "running", "quiet_for", "pre", "pre_n", "room_before", "voices", "pre_pcm", "spoiled", "since_loud", "startled", "sound",
                "sound_pcm", "say_pcm", "events", "quiet", "floor", "levels", "level_at", "spotted", "echo", "calling", "echo_heard",
                "echo_silent", "echo_gain", "foreign_run", "stopped", "stopped_until", "own_log", "own_ref", "own_since",
                "exchange", "unpaid", "heard_event", "gap", "noise", "last_said")
COARSE = 6  # cells a shape reading (the colour wheel, the surface, the size and the place have eight)


def apart(mem: Any) -> None:
    """The hearing layer's sound memory, told that a take is a phrase it knows only within ``YOUNG`` of
    it. Its own rule lets a phrase still in the learning (heard fewer than six times) take any take
    within .42, unless a record that stands for another meaning lies farther by a margin; this parrot
    links no meanings in the hearing layer, so nothing guards, and a teacher's first "round" (.35 to
    .38 from their "red" on three voices, lined up in time) was taken for another "red" while "red"
    was young. The page's main demo keeps the rule as it is."""
    same = mem.same_word

    def same_word(frames: np.ndarray, key: np.ndarray) -> tuple[int | None, float | None]:
        best, near = same(frames, key)
        if best is not None and near is not None and near >= YOUNG:
            return None, near
        return best, near

    mem.same_word = same_word


def core(frames: np.ndarray) -> tuple[int, np.ndarray]:
    """An utterance's shape (``parrotbrain.sounds.shape``) and the frame its loud core begins at."""
    f = np.asarray(frames, np.float64)
    e = np.log(np.exp(f).sum(axis=1))
    on = np.flatnonzero(e > e.max() - 6.0)
    return (int(on[0]) if len(on) >= 2 else 0), shape(f)


def spread(a: np.ndarray) -> float:
    return float(np.sqrt((a ** 2).mean()))


def opening(a: np.ndarray, b: np.ndarray) -> tuple[int, int, float]:
    """The opening two utterances share: along the cheapest path that lines them up, until the paired
    frames' distance (five at a time) stays over ``CARRIER_NEAR`` for eight steps. Its length in the
    frames of each, and the mean distance of the pairs after it (0 where nothing follows)."""
    d = pairwise(a, b) / max(0.5 * (spread(a) + spread(b)), 1e-9)
    pairs = warp_path(warp(d))[::-1]
    along = np.array([d[i, j] for i, j in pairs])
    high = np.convolve(along, np.ones(5) / 5, mode="valid") > CARRIER_NEAR
    for k in range(5, len(high) - 8):
        if high[k:k + 8].all():
            return int(pairs[k][0]), int(pairs[k][1]), float(along[k:].mean())
    return len(a), len(b), 0.0


def fit(carrier: np.ndarray, u: np.ndarray) -> tuple[int, float]:
    """Where a carrier ends in an utterance it may open, and how near the two lie there: the carrier lined
    up with each opening of the utterance in turn, the cheapest per step."""
    d = pairwise(carrier, u) / max(0.5 * (spread(carrier) + spread(u)), 1e-9)
    c = warp(d)
    n = len(carrier)
    cost = c[n, 1:] / (n + np.arange(1, len(u) + 1))
    j = int(np.argmin(cost))
    return j + 1, float(cost[j])


def unit(a: np.ndarray) -> np.ndarray:
    norm = float(np.linalg.norm(a))
    return a / norm if norm > 1e-12 else a


def things_sense() -> Things:
    """The eyes: a thing's colour, shape, material, size and place as tuned cells. A shape reading is
    tuned more coarsely than the rest: two long things, one with a handle, are long alike (their shape
    fields at cosine .89 with six cells a reading, .80 with eight), while a round thing and a long one
    stay apart (.64). The surface keeps eight: with six, metal and plastic would read nearly alike
    (.79; .64 with eight)."""
    things = Things({"colour": [(-1.0, 1.0), (-1.0, 1.0), (0.0, 1.0)], "shape": [(0.0, 1.0)] * 6,
                     "material": [(0.0, 1.0)] * 4, "size": (0.0, 0.3)}, per=8)
    things.codes["shape"] = PopulationCode([(0.0, 1.0)] * 6, per=COARSE)
    return things


def take_of(pcm: np.ndarray, rate: int = 16000) -> np.ndarray:
    """A heard phrase as it will be said back: the part between its first and last 10 ms frame
    within 30 dB of its loudest (with 30 ms either side), at most 3 s, levelled to a peak of .9."""
    x = np.asarray(pcm, np.float32)
    hop = rate // 100
    n = len(x) // hop
    if n < 2:
        return x
    level = np.sqrt((x[: n * hop].reshape(n, hop) ** 2).mean(axis=1))
    loud = np.flatnonzero(level >= level.max() * 10 ** (-30 / 20))
    first, last = max(0, loud[0] - 3), min(n, loud[-1] + 4)
    out = x[first * hop:last * hop][: 3 * rate]
    peak = float(np.abs(out).max()) if len(out) else 0.0
    return (out * (0.9 / peak)).astype(np.float32) if peak > 0 else out


def balanced(fields: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
    """A sense's fields at length ``SENSE`` together, each field alike (``SENSE`` over the root of
    their number). A learned code reads what the senses give at the scale they give it: the ear's
    code, a unit row over 208 cells, would weigh a twentieth of the eyes' tuned cells, and the code
    would learn the things and not the words."""
    share = SENSE / np.sqrt(len(fields))
    return {k: share * np.asarray(v, np.float64) / max(float(np.linalg.norm(v)), 1e-12) for k, v in fields.items()}


def readings(held: dict[str, Any]) -> dict[str, list]:
    """The eye's percept of a thing held up as the fields' readings."""
    h, s, li = float(held["hue"]), float(held["saturation"]), float(held["lightness"])  # (the hue a share of the circle)
    a = 2 * np.pi * h
    return {"colour": [[s * np.cos(a), s * np.sin(a), li]],
            "shape": [[float(v) for v in held["shape"]]], "material": [[float(v) for v in held["surface"]]],
            "size": [float(np.clip(held.get("width", 0.08), 0.0, 0.3))]}


ACT_QUIET, ACT_ANSWER, ACT_BACK, ACT_NAME = range(4)  # what its turn-taking brain does at each moment (``Turns``)
TURN_CELLS = np.array([0.0, 0.1, 0.2, 0.3, 0.45, 0.7, 1.0, 1.5, 2.5, 4.0])  # seconds
ASK_CELLS = np.array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7])  # how far a phrase lies from the nearest question it knows
TURN_T = 0.1
HEARD_MS = 3000.0    # a phrase stays in its ear this long, or until it speaks
NEW_MS = 10000.0      # a thing is new to it this long after it came into view
LATE_MS = 1500.0     # what was said is learned this long after, also where it let its turn pass


class Turns:
    """When to speak, and whether to answer, to say a word back or to name the thing: learned, no rule. A brain of its own, schooled
    on pistachios alone (temp: habit_lab.py), senses every moment what a young bird could: is someone speaking, how long has it been
    quiet, what was the last thing heard and how near it lies to a question it knows, how long since it spoke, is a thing in view and
    is it new. Its act is one of four. What it says is not its business: the records and the concepts answer."""

    def __init__(self, file: Any) -> None:
        self.brain = Brain.load(file, backend="cpu")
        # it acts as schooled: its rate at nothing (a visit's missing pistachios do not unteach it), its draws cool (at ten moments a
        # second and four acts, a temperature of .2 alone draws a dozen stray acts a minute from the surest brain)
        # (its store of paid acts held too: unpaid for a visit, its votes would fade; 0.73 of questions answered, held 1.00)
        self.brain.retune(actor_eta=0.0, actor_eta_bias=0.0, memory_rate=0.0, consolidation=0.0, temperature=TURN_T)
        self.began = False
        self.heard: tuple[np.ndarray, float, float] | None = None  # the last phrase: its sound code, how near a question, and when
        self.voice_at, self.own_at = -1e9, -1e9
        self.acts = [0, 0, 0, 0]

    @staticmethod
    def cells(t: float) -> np.ndarray:
        k, t = np.zeros(len(TURN_CELLS)), float(np.clip(t, 0.0, 4.0))
        i = int(np.searchsorted(TURN_CELLS, t))
        if i == 0:
            k[0] = 1.0
        else:
            w = (t - TURN_CELLS[i - 1]) / (TURN_CELLS[i] - TURN_CELLS[i - 1])
            k[i - 1], k[i] = 1.0 - w, w
        return k

    def act(self, now: float, speaking: bool, thing: bool, new: bool) -> int:
        if speaking:
            self.voice_at = now
        if self.heard is not None and now - self.heard[2] > HEARD_MS:
            self.heard = None
        h = self.heard
        obs = {"ear": (np.zeros(192) if h is None else 5.0 * h[0])[None],
               "now": np.concatenate([[2.0 * speaking, 2.0 * (h is not None)], 2.0 * self.cells((now - self.voice_at) / 1000.0),
                                      2.0 * self.cells((now - self.own_at) / 1000.0), [0.0, 0.0]])[None],
               "eyes": np.array([2.0 * thing, 2.0 * new])[None]}
        v = np.exp(-0.5 * ((np.clip(0.7 if h is None else h[1], 0.1, 0.7) - ASK_CELLS) / 0.05) ** 2)
        obs["asks"] = (np.zeros(len(ASK_CELLS)) if h is None else 3.0 * v / np.linalg.norm(v))[None]
        a = int(np.asarray(self.brain.live(obs, reward=[0.0] if self.began else None)).reshape(-1)[0])
        self.began = True
        self.acts[a] += 1
        return a

    def spoke(self, until: float) -> None:
        """It spoke: what it heard is answered, and its own voice lasts until ``until``."""
        self.heard, self.own_at = None, until


CALM_MS = 4500.0     # its clock's longest cell is 4 s: a silence longer than this feels the same from moment to moment
IDLE_MS = 290.0      # and it then lives a moment this often
TIMING = 64          # cells of its timing region
NOW = 26             # the clock's cells: speaking, heard, quiet for, since it spoke, a thing in view, a new one


def one_brain(senses: dict[str, Any], modules: tuple[int, ...], seed: int, units: int, **genes: Any) -> Brain:
    """The parrot's brain with a timing region in it: one connectome, one settling. The region reads the ear, the clock and how near what it
    heard lies to a question straight from the senses; the cortex reads every sense through its learned code, each cell of which reads one
    sense (``by_sense``: the eyes do not drown the clock in it). Both drive the four acts."""
    from cadence import Connectome
    from cadence.generic import _width_rates  # (the steps compose gives a brain of this width, for an anatomy of one's own)
    from cadence.genome import Genome, Projection, Region, develop
    memory = {"recall": True, "history_decays": (0.0,)}
    width = {k: sum(v.values()) if isinstance(v, dict) else int(v) for k, v in senses.items()}
    starts = dict(zip(width, np.cumsum([0, *width.values()]), strict=False))
    total = sum(width.values()) + width["ear"]  # (the voice, of the ear's layout, after the declared senses)
    genome = Genome.composed(total, 4, seed=seed, modules=modules, learned_code=units, **memory)
    ports = Connectome.from_synapses(total, pre=[], post=[], label="senses", populations={
        "turn": [int(starts[k]) + i for k in ("ear", "now", "asks") for i in range(width[k])], "all": range(total)})
    regions = [Region("sensory", circuit=ports, outputs="all") if r.name == "sensory" else r for r in genome.regions]
    anatomy = develop(Genome((*regions, Region("timing", TIMING)), (*genome.projections, Projection("sensory/turn", "timing", reciprocal=False),
                                                                 Projection("timing", "motor")), label="parrot"), seed=seed)
    if genes.pop("by_sense", True):
        genes["learned_code_fields"] = (*width.values(), width["ear"])
    brain = Brain.compose(senses=senses, actions=4, bound=RECORDS, voice="ear", question="asked", arousal=True, connectome=anatomy,
                          learned_code=units, seed=seed, backend="cpu", **memory, **genes)
    brain.learner.synapse_rate = _width_rates(brain.connectome)
    return brain


class OneTurns(Turns):
    """The same acts from the parrot's own brain (``one_brain``): what it sees, hears, knows and when it speaks settle together. A moment of
    the clock is no event: the records are set aside at it, so they neither fill in a question nobody asked nor keep ten moments a second,
    and a pistachio still pays the word it said."""

    def __init__(self, host: Any) -> None:
        self.host, self.brain = host, host.brain
        # (its arousal as it was schooled: the founder's heat would draw fifty stray acts a minute)
        self.brain.retune(actor_eta=0.0, actor_eta_bias=0.0, memory_rate=0.0, consolidation=0.0, temperature=TURN_T, arousal_need=0.015, arousal_heat=0.0)
        self.heard: tuple[np.ndarray, float, float] | None = None
        self.voice_at, self.own_at = -1e9, -1e9
        self.acts = [0, 0, 0, 0]
        self.saw, self.lived_at = None, -1e9

    def act(self, now: float, speaking: bool, thing: bool, new: bool) -> int:
        if speaking:
            self.voice_at = now
        if self.heard is not None and now - self.heard[2] > HEARD_MS:
            self.heard = None
        h, eyes = self.heard, self.host.eyes
        # nobody speaks, nothing was heard and nothing is new: its clock has run out, and it looks up three times a second, not ten
        calm = h is None and not speaking and not new and min(now - self.voice_at, now - self.own_at) > CALM_MS and self.host.look == self.saw
        if calm and now - self.lived_at < IDLE_MS:
            return ACT_QUIET
        self.saw, self.lived_at = self.host.look, now
        clock = np.concatenate([[2.0 * speaking, 2.0 * (h is not None)], 2.0 * self.cells((now - self.voice_at) / 1000.0),
                                2.0 * self.cells((now - self.own_at) / 1000.0), [0.0, 0.0, 2.0 * thing, 2.0 * new]])
        obs: dict[str, Any] = {"now": clock[None]}
        if h is not None:
            v = np.exp(-0.5 * ((np.clip(h[1], 0.1, 0.7) - ASK_CELLS) / 0.05) ** 2)
            ear = np.zeros(self.host.ear.width)
            ear[:len(h[0])] = 5.0 * h[0]
            obs.update(asks=(3.0 * v / np.linalg.norm(v))[None], ear=ear[None])
        if eyes is not None:
            obs["eyes"] = eyes
        brain = self.host.brain
        records, brain.bound = brain.bound, None
        try:
            a = int(np.asarray(brain.live(obs, reward=[0.0] if brain.pending_feedback else None)).reshape(-1)[0])
        finally:
            brain.bound = records
        self.acts[a] += 1
        return a


# yes or no: "is this red?" opens unlike anything else said to it ("this is red", words alone, its other questions)
HEARD_ASKING = 0.2   # a phrase it takes for a question is sensed as a plain one: at .30 seven schooled brains said one in 80 back, at .20 none did
POLAR_FRAMES = 18    # its opening: 0.36 s of the page's frames (600 takes of six voices, each judged by the five others)
POLAR_AT = 0.30      # and how near it lies to the school's openings of such questions (they lay at .06 to .24; 593 phrases of one visitor at .30 and more)
POLAR_WORD = 0.45    # the word asked about is the nearest that ends the question, within this
POLAR_HOPE = 0.06    # and a word it would say of the thing itself is heard where it lies within this of the nearest: what it sees helps it hear
POLAR_YES, POLAR_NO = 900001, 900002  # what it is asked, as it takes it: whether what it would say is the word it heard, or is not


def now_open(host: Any) -> bool:
    """Whether its last question is still open: unpaid, about the thing in view, within ``ASKED_MS``."""
    u = host.unpaid
    return u is not None and host.now - u[1] <= ASKED_MS and host.look == u[2]


class Host:
    def __init__(self, config: dict[str, Any]):
        self.seed = int(config.get("seed", 7))
        self.learned = int(config.get("learned_code", UNITS) or 0)
        self.things, self.ear = things_sense(), AdaptedEar()
        t0 = time.perf_counter()
        coding = {"learned_code": self.learned, **config.get("code_genes", {})} if self.learned else {"code": CODE}
        senses = {"eyes": {**self.things.widths, "thing": CONCEPT}, "asked": self.ear.width, "ear": self.ear.width}
        modules = tuple(int(n) for n in config.get("modules", MODULES))
        if config.get("one"):  # one brain for what it says and when: the clock and the nearness to a question are senses of it
            genes = {"actor_keep": 0.0, **{k: v for k, v in coding.items() if k != "learned_code"}, **config.get("brain_genes", {})}
            if config.get("born"):  # a brain that learned its turns first (habit_lab.py): its words come next, its acts held as learned
                self.brain = Brain.load(config["born"], backend="cpu")
                self.brain.retune(arousal_need=0.0, arousal_heat=2.0, temperature=0.2)
                self.brain.learned_code.learning = not config.get("hold_code")  # (a code that moves moves what its turns are read from)
                if config.get("fresh"):  # (its arousal level and what it expects of a reward start anew)
                    self.brain.arousal.reset()
                self.brain.reset()
            else:
                self.brain = one_brain({**senses, "now": NOW, "asks": len(ASK_CELLS)}, modules, self.seed, self.learned, by_sense=bool(config.get("by_sense", True)), **genes)
            self.brain.retune(actor_eta=0.0, actor_eta_bias=0.0, memory_rate=0.0, consolidation=0.0)  # (the word school pays words; its acts are schooled after)
        else:
            self.brain = Brain.compose(senses=senses, actions=2, bound=RECORDS, voice="ear", question="asked", arousal=True,
                                       modules=modules, seed=self.seed, backend="cpu", **coding, **config.get("brain_genes", {}))
        self.compose_s = time.perf_counter() - t0
        self.config_answer = float(config.get("answer", ANSWER))
        self.brain.bound.ANSWER = self.config_answer
        self.school: str | None = None
        self.talk = min(1.0, max(0.0, float(config.get("talk", TALK))))
        self.same_code = float(config.get("same_code", SAME_CODE))
        self.chance = np.random.default_rng(self.seed + 1)  # (its own draws: whether it speaks up)
        # learned turns (a pre-schooled parrot): whether it speaks up in its turn and whether it calls a new thing out
        # are the brain's own act, read without changing it (``Brain.predict``) on the moment's eyes and the phrase
        # heard last. Its school nursed the act (``Brain.step``) and froze the actor. Off: the draws at ``talk``.
        self.turner: Turns | None = None  # its turn-taking brain (``turns.npz`` beside the school), where it has one
        self.turns = bool(config.get("learned_turns", False))
        self.asking: dict[int, tuple[int, float]] = {}  # the phrases heard that ask: the question each asks, and how near
        self.opened: dict[int, int] = {}  # phrases it took for a question without being sure: which question (or its own)
        self.hush = False  # (words told before a question in one turn: learned, not said back)
        self.question_takes: dict[int, np.ndarray] = {}  # the school's takes of its questions: takes x ``ALIGNED`` x ``AXES``
        self.phrase_takes: dict[int, np.ndarray] = {}  # each kept phrase's takes: takes x ``ALIGNED`` x ``AXES``
        self.near_question: dict[int, float] = {}  # how far each phrase, as last heard, lay from a question it knows
        self.before: int | None = None  # a word it knows, told in the same breath before a question
        self.taught: dict[int, int] = {}  # phrases that plainly ask one of the school's questions, and which (``TAUGHT``)
        self.phrase_frames: dict[int, list[int]] = {}  # and how many frames each take's voice lasted
        self.drawn_n = 0
        self.ends: tuple[int, float, float, int] | None = None  # the question the utterance being kept ends in, after something else
        self.drawn: np.ndarray | None = None  # the utterance being kept, drawn out (its word, where ``parse`` found one)
        self.question_frames: dict[int, list[int]] = {}  # how many frames the voice lasted in each of ``question_takes``
        self.verdict_takes: dict[str, np.ndarray] = {}  # the school's takes of "no", "yes", "good"
        self.verdicts: list[str] = []  # those heard this step
        self.polar_takes: dict[str, np.ndarray] = {}  # the school's openings of "is this ..." (``ask``) and "this is ..." (``tell``)
        self.polar_words: list[int] = []  # the phrases it answers such a question with ("yes", "no"): no words of things
        self.polar: tuple[dict[int, float], float] | None = None  # such a question heard and not yet answered: the words it may ask about, and when
        self.polar_turn: int | None = None  # what it took the last one to be, and until it is judged: "no" to its answer brings the other
        self.polar_again: tuple[float, int] | None = None
        self.retry: tuple[float, int, Any] | None = None  # after a "no": when to try another word, for which question, of which look
        self.whole_on, self.whole_rgb, self.whole_seen = False, [], None  # (``whole``: the page draws every neuron and synapse)
        self.peaks: np.ndarray | None = None  # each neuron at its strongest since the last step (``whole``)
        self.dopamine: float | None = None  # what its last judged answer brought less what it expected
        self.naming: int | None = None  # the question whose answers are names (the school's): what a new word answers where nothing is asked
        self.echoed = False  # what it said last was a word just told, said back
        # the concepts of things: views (``FORM``), each an example of one concept; a name told or paid of a thing makes the view in
        # sight an example of the concept that bears the name
        self.views: np.ndarray = np.zeros((0, FORM))
        self.view_of: list[int] = []
        self.concept_names: dict[int, int] = {}  # a concept and the word that names it (its phrase)
        self.concept_next = 0
        self.named_here: set[int] = set()  # the concepts named in this visit
        self.seen: tuple[Any, int | None, np.ndarray] | None = None  # the view in sight: which, its concept, the field's cells
        self.word_of: dict[int, int] = {}  # the school's phrases and which word each is (several speakers' recordings of one)
        self.alike: tuple[int, float, float] | None = None  # the utterance being kept, aligned with them: the nearest question,
        # how far, and how much farther the next one
        self.habit_log: list[dict] = []
        hearing_layer.OWN_TAIL = OWN_TAIL  # (the hearing layer's own tail is three of the old page's slower moments)
        self.hearing = Hearing({"eye": {"w": 16, "h": 8}, "files": config["files"], "revise": 0.7})
        # what it says back: each kept phrase's newest take as it was heard, at the page's 16 kHz
        # (the hearing layer keeps a phrase at 8 kHz and mixes its takes, which blurs a voice)
        self.takes: dict[int, np.ndarray] = {}
        # the sound code of the utterance being kept (None: the page made none, and the plain ear keeps it)
        self.coded: np.ndarray | None = None
        self.resolving, self.coding, self.now = False, False, 0.0
        self._wire()
        self.blank = np.zeros(16 * 8 * 3, np.uint8)
        self.populations = {k: np.asarray(v) for k, v in self.brain.connectome.populations.items()}
        self.buffers: dict[str, Any] = {}
        self.view_setup()
        self.reset()
        school = config.get("school")
        if school:  # a pre-schooled parrot: its brain and what it learned (``save_school``), in place of the newborn
            self.load_school(Path(config.get("host_files") or ".") if school is True else Path(school))

    def save_school(self, folder: Any) -> dict[str, Any]:
        """The parrot as it is, to start every visit from: its brain (``Brain.save``, ``school.npz``) and the host's
        state with its hearing layer (``school.pkl.gz``): the phrases it keeps, their takes and sound codes, the questions
        it tells apart, the answers paid, the turns learned. The brain's pictures (``view_setup``) are drawn again."""
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        self.brain.save(folder / "school.npz")
        mem = self.hearing.mem
        wired = {"same_word": mem.__dict__.pop("same_word"), "hear_sound": self.hearing.__dict__.pop("hear_sound")}
        try:
            state = {k: v for k, v in vars(self).items() if k not in SCHOOL_REDRAWN}
            (folder / "school.pkl.gz").write_bytes(gzip.compress(pickle.dumps(state, protocol=4), 6))
        finally:
            mem.same_word, self.hearing.hear_sound = wired["same_word"], wired["hear_sound"]
        return {"brain": (folder / "school.npz").stat().st_size, "state": (folder / "school.pkl.gz").stat().st_size}

    def load_school(self, folder: Any) -> None:
        folder = Path(folder)
        self.brain = Brain.load(folder / "school.npz", backend="cpu")
        self.brain.bound.ANSWER = float(self.config_answer)
        if self.brain.learned_code is not None:
            # a visit keeps the code its school learned: a code that learns moves at every aroused moment, and every record is
            # keyed again at each (a visit with no pistachio: 6 s at the slowest tenth of its moments, 50 ms with it held)
            self.brain.learned_code.learning = False
        state = pickle.loads(gzip.decompress((folder / "school.pkl.gz").read_bytes()))
        for k in ("talk", "seed", "chance", *SCHOOL_VISIT):  # (the page's own settings stand, and the visit starts new)
            state.pop(k, None)
        ear = self.hearing  # (a new host's: its room is the visit's)
        self.__dict__.update(state)
        for k in HEARING_ROOM:
            setattr(self.hearing, k, getattr(ear, k))
        self.buffers = {}
        self._wire()
        self.asking, self.opened, self.hush = {}, {}, False
        self.whole_on, self.whole_rgb, self.whole_seen = False, [], None
        self.named_here = set()
        one = "timing" in self.brain.connectome.populations
        self.turner = OneTurns(self) if one else Turns(folder / "turns.npz") if (folder / "turns.npz").exists() else None
        self.view_setup()
        self.school = str(folder)

    def _wire(self) -> None:
        """The hearing layer as this host hears through it: ``apart``, then the phrase a take is by its sound code
        (``same_phrase``) and an utterance kept when its code comes (``hear_sound``). Wired again on a school's state."""
        mem = self.hearing.mem
        mem.__dict__.pop("same_word", None)  # (the layer's own rules again, before they are wrapped)
        self.hearing.__dict__.pop("hear_sound", None)
        apart(mem)
        heard_by = self.hearing.hear_sound
        ear_rule = self.hearing.mem.same_word

        def same_phrase(frames: np.ndarray, key: np.ndarray) -> tuple[int | None, float | None]:
            """The kept phrase a take is: with a sound code, the phrase one of whose takes' codes lies
            nearest it, within ``SAME_CODE`` (else a new phrase); with none, the hearing layer's rule."""
            if self.coded is None:
                return ear_rule(frames, key)
            if self.forced is not None:  # a word it knows, heard inside a sentence (``parse``)
                return self.forced, 0.0
            slot, near = self.nearest_code(self.coded)
            if self.drawn is not None and self.phrase_takes and self.question_takes:  # its frames, aligned, say which phrase it is (once schooled)
                a = self.alike
                if a is not None and self.ends is None and a[1] <= SAME_ALIGNED and a[2] >= 0.5 * ASKS_SURE[1]:
                    return a[0], round(a[1], 3)  # (a question the school taught: its takes together say which, no single one)
                by, far = self.nearest_take(self.drawn, list(self.phrase_takes))
                if by is not None and far <= (OTHER_ALIGNED if self.of_another_kind(by) else SAME_ALIGNED):
                    return by, round(far, 3)
                if slot is not None and near >= self.same_code and slot in self.phrase_takes and (
                        self.nearest_take(self.drawn, [slot])[1] > (OTHER_ALIGNED if self.of_another_kind(slot) else PART_ALIGNED)):
                    return None, round(far, 3)
            return (slot, round(1.0 - near, 3)) if slot is not None and near >= self.same_code else (None, round(1.0 - near, 3))

        self.hearing.mem.same_word = same_phrase

        def hear_sound(frames: np.ndarray, pcm: np.ndarray | None = None) -> dict | None:
            if self.coding and not self.resolving and pcm is not None and len(pcm) >= 400:
                # the page makes its sound code; it is kept when the code comes (``step``)
                ahead, self.ahead = self.ahead, None
                sent = ahead is not None and np.array_equal(ahead["pcm"], np.asarray(pcm, np.float32))
                if not sent:
                    self.listen_id += 1
                item = {"id": ahead["id"] if sent else self.listen_id, "frames": np.asarray(frames), "pcm": np.asarray(pcm, np.float32),
                        "at": self.now, "question": self.playing_question, "got": ahead["got"] if sent else None}
                self.pending.append(item)
                if not sent:
                    self.to_listen.append(item)
                self.phrase_at = self.now
                return None
            if self.coded is not None:  # a phrase with a code: whole, or from where ``parse`` found its word
                cut = int(round(self.cut_at * len(frames) / (len(pcm) / 16000.0))) if self.cut_at and pcm is not None and len(pcm) else 0
                sh = None
            else:
                cut, sh = self.carried(frames)
            whole = (frames, pcm)
            if cut:  # a carrier opens it: the word after it is what is heard, a word stated with the thing
                hop = len(pcm) // len(frames) if pcm is not None and len(frames) else 0
                stop = len(frames)
                if self.coded is not None and self.cut_end and pcm is not None and len(pcm):  # (to where the voice ends)
                    stop = max(cut + 1, min(len(frames), int(round(self.cut_end * len(frames) / (len(pcm) / 16000.0)))))
                frames, pcm = frames[cut:stop], (None if pcm is None else pcm[cut * hop:stop * hop])
            got = heard_by(frames, pcm)
            framed = bool(cut) and self.coded is not None  # (a sentence's word, or the sentence whole where the cut failed)
            if got is None and framed:  # the ear took the word alone for no voice: kept whole
                cut, (frames, pcm) = 0, whole
                got = heard_by(frames, pcm)
            if got is not None and not cut and len(frames) >= 2 * OPENER_MIN:
                self.heard_shapes[int(got["slot"])] = core(frames)[1]  # as heard, for the openings of questions
            asked = got is not None and cut and self.coded is None and self.paid_question(int(got["slot"]))
            if got is not None and framed:
                self.framed[int(got["slot"])] = self.cut_question
            if asked:  # what the carrier left is a question answers were paid under: it opened a question
                self.carriers = [c for k, c in enumerate(self.carriers) if k != self.cut_by]
            elif got is not None and cut:
                self.stated.add(int(got["slot"]))
            elif got is not None and sh is not None:
                self.recent = (self.recent + [(sh, int(got["slot"]))])[-RECENT:]
            if (got is not None and pcm is not None and len(pcm) >= 400 and not asked
                    and not (cut and self.forced == int(got["slot"]) and int(got["slot"]) in self.takes)):
                self.takes[int(got["slot"])] = take_of(pcm)  # (a word it knew, heard in a sentence: said back as it was)
            if got is not None:
                slot = int(got["slot"])
                if not got.get("known"):  # a new record in this slot: the codes it held before were another phrase's
                    self.sound_codes.pop(slot, None)
                    self.alone_codes.pop(slot, None)
                    self.codes.pop(slot, None)
                if self.coded is not None:
                    self.sound_codes.setdefault(slot, []).append(self.coded)
            return got

        self.hearing.hear_sound = hear_sound

    # --- the visit -------------------------------------------------------------------------------
    def reset(self) -> dict[str, Any]:
        self.brain.reset()
        self.codes: dict[int, np.ndarray] = {}   # a kept phrase (its sound memory slot) and its ear code
        self.queue: list[int] = []
        self.praised: list[int] = []  # phrases taken for praise around a pistachio (no turn; for the trace)
        self.trace: list[dict[str, Any]] = []  # what it decided this step, for the page's session trace
        self.turn_note: dict[str, Any] = {}
        self.face: float | None = None
        self.held: dict[str, Any] | None = None
        self.eyes: dict[str, np.ndarray] | None = None
        self.look = None
        self.look_since = 0.0
        self.named_look = None
        self.heard_at = -1e9
        self.waiting: float | None = None    # it said something at this time: a pistachio may come
        self.unasked = False                 # what it said was unasked (a thing named as it was held up)
        self.phrase_at = -1e9                # a phrase of the visitor's ended at this time
        self.unpaid: tuple[int, float, Any, Any] | None = None  # a turn answered with nothing or refused: its context, when, the look, and the guess it answered on
        self.guess: tuple[int, int, float, int | None] | None = None  # it answered a phrase taken for a question on a guess: the phrase, the question, how near, what it said
        self.answered: set[int] = set()       # the questions under which a pistachio paid an answer
        self.told_words: set[int] = set()     # the phrases told as words under a question
        self.told_under: set[int] = set()     # the questions words were told under
        self.told_on: set[tuple[int, int, Any]] = set()  # each word told, the question it was told under, and the look
        self.unpaid_told: dict[tuple[int, int, Any], int] = {}  # a word told under a question for a look: how often saying it went unpaid
        self.paid_words: set[int] = set()     # the phrases a pistachio paid it for saying
        self.paid_at = -1e9                  # a pistachio came at this time: a phrase ended soon after it is praise
        self.said_slot: int | None = None     # what it said last
        self.buttons: set[int] = set()        # the phrases a question button played
        self.carriers: list[np.ndarray] = []  # openings learned to carry a word ("this is ..."): their shapes
        self.openers: list[np.ndarray] = []   # openings two questions a pistachio paid answers under share ("what ..."): their shapes
        self.heard_shapes: dict[int, np.ndarray] = {}  # each phrase's shape as last heard whole
        self.alias: dict[int, int] = {}       # a phrase kept apart by the ear, and the word paid under one question it says
        self.questions: dict[int, np.ndarray] = {}  # each question it tells apart, and the code the sense ``asked`` holds for it
        self.told_last: tuple[float, Any, int, list[int]] | None = None  # words told in a turn it did not answer: when, the look, the question, the words
        self.recent: list[tuple[np.ndarray, int]] = []  # the utterances last heard with a thing in view: their shapes and phrases
        self.stated: set[int] = set()         # the phrases heard after a carrier: words stated with the thing
        self.frames: list[tuple[np.ndarray, int | None]] = []  # frames heard before a word ("the colour is ..."): their
        # codes, and the question the word after each was paid or told under where one (None where several or none)
        self.framed: dict[int, int | None] = {}  # this turn's words heard after a frame, and the frame's question
        self.cut_at: float = 0.0              # the utterance being kept: where its word begins (s; 0: kept whole)
        self.cut_end: float = 0.0             # and where the voice ends (s; 0: at the end of the utterance)
        self.forced: int | None = None        # and the phrase it is (a word it knows, spotted), where one
        self.cut_question: int | None = None  # and the question its frame names, where one
        self.playing_question = False         # a question button's phrase is playing
        self.not_asking: dict[int, set[int]] = {}  # a phrase, and the questions it was taken for on a guess and its answer went unpaid
        self.said_context: int | None = None  # the context of what it said last
        self.contexts: dict[int, list[int]] = {}  # each question as first asked, with every phrase that asked it since
        self.shapes: dict[int, tuple[int, np.ndarray]] = {}  # each phrase's shape as the ear holds it (its takes heard)
        self.pending: list[dict[str, Any]] = []  # utterances heard, waiting for their sound codes
        self.listen_id = 0
        self.to_listen: list[dict[str, Any]] = []  # utterances to send the page this step, for their codes
        self.tried: list[tuple[float, int, int, Any, bool | None]] = []  # answers no pistachio followed: when, the question, the word,
        # the thing, and whether its paid records gave it (None: refused, by a "no" or another word)
        self.sure = False  # what it said last was no guess: a word a pistachio paid, from its records
        self.ahead: dict[str, Any] | None = None  # the utterance sent to be coded before the ear knew it ended, and its code once it came
        self.sound_codes: dict[int, list[np.ndarray]] = {}  # each kept phrase and its takes' sound codes
        self.alone_codes: dict[int, list[np.ndarray]] = {}  # and the codes of its takes heard alone (a word's length, uncut)
        self.last = -1e9
        self.moments = 0
        self.said_log: list[dict[str, Any]] = []
        self.speaks_up: bool | None = None  # in its turn: whether it speaks up there (``visitor_turn``)
        self.turn_asked = False              # its turn answers a question (it reacts however talkative)
        self.drawn_late = False              # it spoke at the last moment: the page's pictures are drawn at this one
        self.silent_turns = 0                # its turns since it last spoke in one, talkative
        self.read_slots: np.ndarray = np.zeros(0, np.int64)
        self.laid: tuple[float, dict[str, Any]] | None = None  # the map last laid out, and when
        self.stood: np.ndarray = np.zeros(0, np.int64)  # the paid records that stood for its last answer
        return {"ok": True}

    def describe(self) -> dict[str, Any]:
        pops = [{"name": n, "size": len(idx)} for n, idx, _ in self.view_regions()]
        return {"name": "live parrot (records of bound moments)", "voice": [], "head": [], "answers": [], "sounds": [],
                "populations": pops, "synapses": int(self.brain.connectome.synapses), "readings": None,
                "renderings": {}, "moment_ms": MOMENT_MS, "pay_ms": PAY_MS, "view": self.view_graph,
                "school": "symbols", "eye": "own", "records": RECORDS, "compose_s": round(self.compose_s, 1),
                "code": {"learned": bool(self.learned), "units": self.learned or CODE}}

    # --- what it hears and sees ------------------------------------------------------------------
    def keep(self, item: dict[str, Any], code: np.ndarray | None, frames: np.ndarray | None = None,
             levels: np.ndarray | None = None) -> dict | None:
        """An utterance kept once its sound code came (None where none came in time): the phrase whose
        takes' codes lie nearest, else the ear's (``same_phrase``). With the page's frames of it and a thing in
        view, a sentence is heard as a frame and a word (``parse``): the word is what is kept."""
        self.alike = self.drawn = self.ends = None
        self.resolving, self.coded = True, (None if code is None or not len(code) else unit(np.asarray(code, np.float64)))
        nearest, near = self.nearest_code(self.coded) if self.coded is not None else (None, None)
        parsed, alone = None, False
        if self.coded is not None and frames is not None and len(frames):
            z = np.asarray(frames, np.float64).reshape(-1, AXES)
            lv = None if levels is None or len(levels) != len(z) else np.asarray(levels, np.float64)
            self.alike = self.aligned(z, lv)
            self.drawn = self.drawn_out(z, lv) if len(z) >= 4 else None
            word_far = self.said_alone()
            if self.alike is not None and word_far < self.alike[1] <= ASKS_AT:  # (a word it knows lies nearer than the question)
                self.alike = (self.alike[0], ASKS_AT + 0.01, self.alike[2])
            if self.alike is not None and self.alike[1] > ASKS_AT and word_far > SAME_ALIGNED:
                tail = self.asks_at_end(z, lv)
                if tail is not None and (tail[1] <= ASKS_END or (tail[1] <= ASKS_END_PLAIN[0] and tail[2] >= ASKS_END_PLAIN[1])):  # something said, then a question: the question is what it hears
                    self.alike = (tail[0], min(tail[1], ASKS_AT), 0.0)
                    self.ends = tail
            self.drawn_n = len(z) if lv is None else int(np.ptp(np.flatnonzero(lv >= lv.max() - 28.0))) + 1
            if self.held is not None and not item["question"] and self.asks_yes_or_no(z, lv):
                near_words = self.asked_about(z, lv)
                word = next(iter(near_words), None)
                self.polar = (near_words, float(self.now))
                if self.turner is not None and self.coded is not None:
                    self.turner.heard = (self.coded[:CODE_WIDTH], 0.12, self.now)
                self.note("polar", word=word, ms=round(float(item["at"]), 0))
                self.resolving, self.coded = False, None
                return None
            verdict = None if item["question"] or self.drawn is None else self.verdict()
            if verdict is not None:
                self.verdicts.append(verdict)
                self.note("verdict", word=verdict, ms=round(float(item["at"]), 0))
                self.resolving, self.coded = False, None
                return None
            if self.held is not None and not item["question"]:
                parsed = self.parse(z, lv)
            loud = np.flatnonzero(lv >= lv.max() - 30.0) if lv is not None else np.arange(len(z))
            alone = parsed is None and len(loud) > 0 and int(loud[-1] - loud[0]) + 1 <= WORD_MOST
        coded = self.coded
        try:
            got = self.hearing.hear_sound(item["frames"], item["pcm"])
        finally:
            self.resolving, self.coded = False, None
            self.cut_at, self.cut_end, self.forced, self.cut_question = 0.0, 0.0, None, None
        if got is not None and self.drawn is not None and int(got["slot"]) not in self.question_takes:
            s, mine = int(got["slot"]), self.drawn[None].astype(np.float16)
            if not got.get("known"):  # (a new phrase: what its slot held before was another's)
                self.phrase_takes.pop(s, None), self.phrase_frames.pop(s, None)
            kept, most = self.phrase_takes.get(s), 2 * TAKES
            self.phrase_takes[s] = mine if kept is None else np.concatenate([kept, mine])[-most:]
            self.phrase_frames[s] = (list(self.phrase_frames.get(s, ())) + [self.drawn_n])[-most:]
        if got is not None and alone and coded is not None and not item["question"]:
            self.alone_codes.setdefault(int(got["slot"]), []).append(coded)  # a word heard alone: its sound (``word_sounds``)
        asks = None
        if got is not None:
            slot = int(got["slot"])
            self.asking.pop(slot, None)
            if item["question"]:
                asks = (next((c for c, said in self.contexts.items() if slot in said), slot), 1.0)
            elif coded is not None and parsed is None:
                q, n, word = self.asks_which(coded, but=slot)
                voiced = 0.0 if levels is None or not len(levels) else 0.02 * float(np.ptp(np.flatnonzero(np.asarray(levels) >= np.max(levels) - 25.0)))
                a = self.alike
                sure = a is not None and self.ends is None and a[1] <= ASKS_SURE[0] and a[2] >= ASKS_SURE[1]
                if sure:
                    asks = (a[0], max(ASKS_JOIN, 1.0 - a[1]))
                elif a is not None and self.ends is None and a[1] <= ASKS_AT and a[2] >= TAUGHT:
                    asks = (a[0], min(ASKS_JOIN - 0.01, 1.0 - a[1]))
                elif q is not None and n >= SAME_CODE and n > word:
                    asks = (q, n)  # a phrase that asked before, said again
                elif a is not None and a[1] <= ASKS_AT and not (word >= SAME_CODE and a[1] > ASKS_SURE[0]):
                    asks = (a[0], min(ASKS_JOIN - 0.01, 1.0 - a[1]))
                elif a is None and q is not None and n >= ASKS_LIKE and n > word:
                    asks = (q, n)  # (no frames of it, or a school that kept none of its questions': by its code alone)
                elif a is None and voiced >= ASKS_LONG and self.unpaid is not None and now_open(self):  # (asked again, in words it does not know)
                    asks = (q if q is not None and n >= ASKS_GUESS else self.unpaid[0], min(n, ASKS_LIKE))
            self.near_question[slot] = 0.7 if self.alike is None else float(self.alike[1])
            if asks is not None:
                self.asking[slot] = asks
                self.near_question[slot] = min(self.near_question[slot], HEARD_ASKING)  # (it hears a question, also one that ends a sentence)
                self.stated.discard(slot)
                if self.alike is not None and self.alike[1] <= ASKS_AT and self.alike[2] >= TAUGHT:
                    self.taught[slot] = self.alike[0]
                if self.ends is not None and frames is not None and self.held is not None:  # the word told before it, where it knows it
                    z = np.asarray(frames, np.float64).reshape(-1, AXES)[: self.ends[3]]
                    slots, _ = self.word_sounds()
                    heard, _, _, k, _ = self.spot(z, len(z), slots) if slots and len(z) >= WORD_LEAST else (False, 0, 0, 0, 0.0)
                    if heard:
                        self.before = slots[k]
            elif self.alike is not None and slot not in self.buttons and not self.known_question(slot):
                self.stated.add(slot)  # (it asks nothing: told, of the thing in view)
        self.note("phrase", slot=None if got is None else int(got["slot"]), nearest=nearest, asks=None if asks is None else [int(asks[0]), round(asks[1], 2)],
                  alike=None if self.alike is None else [self.alike[0], round(self.alike[1], 2), round(self.alike[2], 2)],
                  cos=None if near is None else round(float(near), 3), coded=code is not None and len(code) > 0,
                  ms=round(float(item["at"]), 0), **({} if parsed is None else {"parsed": parsed}))
        return got

    @staticmethod
    def drawn_out(z: np.ndarray, levels: np.ndarray | None) -> np.ndarray:
        """An utterance's voice (its frames from the first to the last within 28 dB of its loudest) at ``ALIGNED`` frames."""
        if levels is not None:
            loud = np.flatnonzero(levels >= levels.max() - 28.0)
            z = z[loud[0]: loud[-1] + 1]
        z = z / np.maximum(1e-9, np.linalg.norm(z, axis=1, keepdims=True))
        at = np.linspace(0, len(z) - 1, ALIGNED)
        a = np.floor(at).astype(int)
        b, w = np.minimum(a + 1, len(z) - 1), (at - a)[:, None]
        out = z[a] * (1 - w) + z[b] * w
        return out / np.maximum(1e-9, np.linalg.norm(out, axis=1, keepdims=True))

    def endings(self, z: np.ndarray, end: int, slots: list[int]) -> tuple[list[tuple[int, int, int]], np.ndarray]:
        """Stretches of about each take's own length, ending where the voice does (or 80 ms before), and how far each lies from that
        take of a word of ``slots``, aligned."""
        rows, takes = [], []
        for k, s in enumerate(slots):
            for t, n in zip(self.phrase_takes.get(s, ())[-TAKES:], self.phrase_frames.get(s, ())[-TAKES:]):
                for f in SPOT_LENGTHS:
                    m = max(WORD_LEAST, int(round(f * n)))
                    for b in (end, end - 4):
                        if b - m >= 0:
                            rows.append((b - m, b, k))
                            takes.append(t)
        return rows, self.align(self.drawn_at(z, [r[:2] for r in rows]), np.stack(takes)) if rows else np.zeros(0)

    def spot(self, z: np.ndarray, end: int, slots: list[int]) -> tuple[bool, int, int, int, float]:
        """The word of ``slots`` that ends an utterance, where one does (``endings``). Found or not, the stretch, which word, and one
        less how far."""
        rows, far = self.endings(z, end, slots)
        if not rows:
            return False, 0, end, 0, 0.0
        j = int(np.argmin(far))
        return float(far[j]) <= SPOT_ALIGNED, rows[j][0], rows[j][1], rows[j][2], 1.0 - float(far[j])

    @staticmethod
    def align(x: np.ndarray, takes: np.ndarray) -> np.ndarray:
        """How far drawn-out phrases lie from takes (``ALIGNED`` x ``AXES`` each): the mean cosine distance along the best
        alignment in time. One phrase against every take, or one phrase a take. All at once, one antidiagonal after another."""
        takes, n = np.asarray(takes, np.float64), ALIGNED
        D = 1.0 - (np.einsum("id,kjd->kij", x, takes) if x.ndim == 2 else np.einsum("kid,kjd->kij", x, takes))
        C = np.full((len(takes), n + 1, n + 1), np.inf)
        C[:, 0, 0] = 0.0
        for s in range(2, 2 * n + 1):
            i = np.arange(max(1, s - n), min(n, s - 1) + 1)
            j = s - i
            d = D[:, i - 1, j - 1]
            C[:, i, j] = np.minimum(np.minimum(C[:, i - 1, j - 1] + 2.0 * d, C[:, i - 1, j] + d), C[:, i, j - 1] + d)
        return C[:, n, n] / (2.0 * n)

    def nearest_take(self, x: np.ndarray, slots: list[int] | None = None) -> tuple[int | None, float]:
        """The kept phrase one of whose takes lies nearest a drawn-out phrase, aligned, and how far (the questions' phrases too)."""
        pools = [(s, t) for pool in (self.phrase_takes, self.question_takes) for s, t in pool.items() if len(t) and (slots is None or s in slots)]
        if not pools:
            return None, float("inf")
        far, owner = self.align(x, np.concatenate([t for _, t in pools])), np.concatenate([[s] * len(t) for s, t in pools])
        k = int(np.argmin(far))
        return int(owner[k]), float(far[k])

    def said_alone(self) -> float:
        """How far the utterance being kept lies from the nearest take of a word it knows (a phrase that ever asked is none)."""
        words = [s for s in self.word_sounds()[0] if s in self.phrase_takes]
        return self.nearest_take(self.drawn, words)[1] if self.drawn is not None and words else float("inf")

    def aligned(self, z: np.ndarray, levels: np.ndarray | None) -> tuple[int, float, float] | None:
        """The question whose takes an utterance lies nearest, frame by frame along the best alignment in time (a voice
        draws a phrase out where another does not), how far (the mean of its three nearest takes' mean cosine distance)
        and how much farther the next question lies. All takes at once, one antidiagonal of the alignment after another."""
        if not self.question_takes or len(z) < 4:
            return None
        slots = list(self.question_takes)
        far, at, by = self.align(self.drawn_out(z, levels), np.concatenate([self.question_takes[s] for s in slots])), 0, []
        for s in slots:
            k = len(self.question_takes[s])
            by.append((float(np.sort(far[at: at + k])[:3].mean()), s))
            at += k
        by.sort()
        return int(by[0][1]), by[0][0], (by[1][0] if len(by) > 1 else 2.0) - by[0][0]

    def asks_at_end(self, z: np.ndarray, levels: np.ndarray | None) -> tuple[int, float, float, int] | None:
        """The question an utterance ends in, how far it lies, how much farther the next question does, and the frame it starts at."""
        if not self.question_frames:
            return None
        first, end = 0, len(z)
        if levels is not None:
            loud = np.flatnonzero(levels >= levels.max() - 28.0)
            first, end = int(loud[0]), int(loud[-1]) + 1
        rows = [(end - int(round(f * n)), end, s, i) for s, ns in self.question_frames.items() for i, n in enumerate(ns) for f in END_LENGTHS
                if end - int(round(f * n)) >= first + END_LEAST]
        if not rows:
            return None
        far = self.align(self.drawn_at(z, [r[:2] for r in rows]), np.stack([self.question_takes[s][i] for _, _, s, i in rows]))
        by = []
        for s in self.question_frames:
            mine = [k for k, r in enumerate(rows) if r[2] == s]
            if mine:
                near = sorted(mine, key=lambda k: far[k])[:3]
                by.append((float(np.mean(far[near])), s, rows[near[0]][0]))
        by.sort()
        return int(by[0][1]), by[0][0], (by[1][0] if len(by) > 1 else 2.0) - by[0][0], int(by[0][2])

    @staticmethod
    def drawn_at(z: np.ndarray, spans: list[tuple[int, int]]) -> np.ndarray:
        """Many stretches of an utterance drawn out to ``ALIGNED`` frames at once."""
        u = z / np.maximum(1e-9, np.linalg.norm(z, axis=1, keepdims=True))
        at = np.array(spans, np.float64)
        at = at[:, :1] + np.linspace(0.0, 1.0, ALIGNED)[None] * (at[:, 1:] - 1.0 - at[:, :1])
        lo = np.floor(at).astype(int)
        w = (at - lo)[..., None]
        x = u[lo] * (1.0 - w) + u[np.minimum(lo + 1, len(z) - 1)] * w
        return x / np.maximum(1e-9, np.linalg.norm(x, axis=2, keepdims=True))

    # --- sentences: a frame and a word -------------------------------------------------------------
    @staticmethod
    def stretch(z: np.ndarray) -> np.ndarray:
        """A stretch of the page's frames as a sound code: soundcode-core's four equal parts, each part's mean,
        joined at unit length (the code of a whole utterance also keeps its loud frames only)."""
        n = len(z)
        return unit(np.concatenate([z[(k * n) // 4: max((k * n) // 4 + 1, ((k + 1) * n) // 4)].mean(axis=0) for k in range(4)]))

    @staticmethod
    def stretches(z: np.ndarray, spans: list[tuple[int, int]]) -> np.ndarray:
        """The codes of many stretches at once (running sums)."""
        cs = np.vstack([np.zeros((1, z.shape[1])), np.cumsum(z, axis=0)])
        out = np.empty((len(spans), 4 * z.shape[1]))
        for i, (a, b) in enumerate(spans):
            n = b - a
            parts = []
            for k in range(4):
                p0, p1 = a + (k * n) // 4, a + max((k * n) // 4 + 1, ((k + 1) * n) // 4)
                parts.append((cs[p1] - cs[p0]) / (p1 - p0))
            out[i] = np.concatenate(parts)
        return out / np.maximum(1e-12, np.linalg.norm(out, axis=1, keepdims=True))

    def word_sounds(self) -> tuple[list[int], np.ndarray]:
        """The words it knows and each one's sound, the mean of the codes of its takes heard alone (unit length;
        a sentence kept whole is no word's sound): the phrases paid for, told or stated that ask nothing (no
        question's phrase, no button's) and were heard alone at least once."""
        asking = self.buttons | {p for said in self.contexts.values() for p in said}
        slots = sorted(s for s in (self.paid_words | self.told_words | self.stated)
                       if s not in asking and s not in self.polar_words and self.alone_codes.get(s))
        if not slots:
            return [], np.zeros((0, CODE_WIDTH))
        return slots, np.stack([unit(np.mean([unit(np.asarray(c[:CODE_WIDTH], np.float64)) for c in self.alone_codes[s]], axis=0))
                                for s in slots])

    def word_question(self, word: int) -> int | None:
        """The one question a word was paid or told under, where it was one."""
        qs = set(self.answers(word)) | {c for s, c, _ in self.told_on if s == word and c is not None}
        return next(iter(qs)) if len(qs) == 1 else None

    def asks_by_sound(self) -> bool:
        """Whether the utterance being kept asks, by its sound code (``asks_which``): a question is never cut."""
        q, near, word = self.asks_which(self.coded)
        if self.alike is not None:
            return self.alike[1] <= ASKS_AT or (q is not None and near >= SAME_CODE and near > word)
        return q is not None and near >= ASKS_LIKE and near > word

    def asks_which(self, code: np.ndarray, but: int | None = None) -> tuple[int | None, float, float]:
        """The question one of whose phrases' takes lies nearest a sound code, how near, and how near the nearest
        phrase that asks nothing lies. Questions: those answered or told under, the buttons', and the phrases
        taken for one without being sure (``opened``: said again, they ask it again)."""
        best, near, asks = None, -1.0, set()
        kinds = [(c, said) for c, said in self.contexts.items()
                 if c in self.answered or c in self.buttons or (c in self.told_under and c not in self.told_words)]
        for c, said in kinds + [(q, [o]) for o, q in self.opened.items()]:
            for o in said:
                asks.add(o)
                if self.sound_codes.get(o):
                    n = float(self.near(np.stack(self.sound_codes[o]), code).max())
                    if n > near:
                        best, near = c, n
        word = max((float(self.near(np.stack(cs), code).max()) for o, cs in self.sound_codes.items()
                    if cs and o not in asks and o != but), default=-1.0)
        return best, near, word

    def parse(self, z: np.ndarray, levels: np.ndarray | None) -> dict[str, Any] | None:
        """A sentence heard as a frame and a word, from the page's frames of the utterance (50 a second on the
        sound code's axes). A word it knows ends it (``word_sounds``: a stretch of 0.2 to 1.2 s ending within
        ``SPOT_END`` of its end lies ``SPOT`` near the word's sound) and ``FRAME_LEAST`` or more, ``FRAME_VOICED`` of it
        voice, comes before it: that is a frame, kept with the question the word was paid or told under ("the colour is ..."), and the
        word is what the utterance is, unless a frame it knows opens the utterance and names another question (a
        word of another kind is no word there). Else a frame it keeps opens it (``FRAME_FIT``) and leaves a word: the frames
        that lie as near agree on a question or name none, and the word is new, or a word heard after a frame
        before where it lies ``SPOT`` near it. A question's phrase is never cut. Returns what it found (for the
        trace), or None: the utterance is kept whole. Rules of the page's host; the frames, their questions and
        the words are learned."""
        T = len(z)
        if T < FRAME_LEAST + WORD_LEAST or self.asks_by_sound():
            return None
        end = T
        if levels is not None:  # (its quiet end: the word ends where the voice does)
            loud = np.flatnonzero(levels >= levels.max() - 30.0)
            end = int(loud[-1]) + 1 if len(loud) else T
        voiced = None if levels is None else np.concatenate([[0], np.cumsum(levels >= levels.max() - VOICED_DB)])
        voice_before = (lambda n: n) if voiced is None else (lambda n: int(voiced[min(n, len(voiced) - 1)]))
        slots, R = self.word_sounds()
        if slots:
            spans = [(a, b) for b in range(max(WORD_LEAST, end - SPOT_END), min(T, end + 3) + 1)
                     for a in range(max(0, b - WORD_MOST), b - WORD_LEAST + 1)]
            if spans:
                S = self.stretches(z, spans) @ R.T
                i, k = np.unravel_index(int(np.argmax(S)), S.shape)
                found, (a, b), how_near = S[i, k] >= SPOT, spans[i], float(S[i, k])
                if self.phrase_takes and self.question_takes:
                    found, a, b, k, how_near = self.spot(z, end, slots)
                if found:
                    if a < FRAME_LEAST or voice_before(a) < FRAME_VOICED:
                        return None  # a word said alone (what came before it no voice): kept whole, as ever
                    word = slots[k]
                    q = self.word_question(word)
                    if self.frames and q is not None:  # a frame it knows before it that names another question: no spot
                        F = np.stack([f for f, _ in self.frames])
                        o = F @ self.stretch(z[:a])
                        near = {self.frames[j][1] for j in np.flatnonzero(o >= float(o.max()) - 0.05)}
                        if float(o.max()) >= FRAME_FIT and len(near) == 1 and None not in near and near != {q}:
                            slots = []  # (the frame path below: a new word after a frame it knows)
                    if slots:
                        self.frames = (self.frames + [(self.stretch(z[:a]), q)])[-FRAMES:]
                        self.cut_at, self.forced, self.cut_question = a * HOP / 16000.0, word, q
                        self.cut_end = min(T, b + 5) * HOP / 16000.0  # (the word and 100 ms: not the quiet after it)
                        self.coded = self.stretch(z[a:b])
                        self.drawn, self.drawn_n = self.drawn_out(z[a:b], None), b - a
                        return {"how": "word known", "word": int(word), "cos": round(how_near, 3), "frame_s": round(a / 50, 2),
                                "question": q}
        if not self.frames:
            return None
        F = np.stack([f for f, _ in self.frames])
        lengths = [n for n in range(FRAME_LEAST, end - WORD_LEAST + 1) if voice_before(n) >= FRAME_VOICED]
        if not lengths:
            return None
        O = self.stretches(z, [(0, n) for n in lengths]) @ F.T  # openings x frames
        i = int(np.argmax(O.max(axis=1)))
        fit = float(O[i].max())
        n = lengths[i]
        if fit < FRAME_FIT or end - n > WORD_MOST:
            return None
        near = [self.frames[j][1] for j in np.flatnonzero(O[i] >= fit - 0.05)]
        q = near[0] if len(set(near)) == 1 else None
        rest = self.stretch(z[n:end])
        self.cut_at, self.cut_question, self.coded = n * HOP / 16000.0, q, rest
        self.cut_end = min(T, end + 5) * HOP / 16000.0
        self.drawn, self.drawn_n = self.drawn_out(z[n:end], None if levels is None else levels[n:end]), end - n
        if self.phrase_takes and self.question_takes:
            by, far = self.nearest_take(self.drawn, [s for s in self.phrase_takes if s not in self.question_takes])
            if by is not None and far <= (SAME_ALIGNED if q is None or self.word_question(by) in (None, q) else OTHER_ALIGNED):
                self.forced = by
        elif slots:
            cos = R @ rest
            if float(cos.max()) >= SPOT:
                self.forced = slots[int(np.argmax(cos))]
        return {"how": "frame", "fit": round(fit, 3), "frame_s": round(n / 50, 2), "question": q,
                "word": None if self.forced is None else int(self.forced)}

    def asks_yes_or_no(self, z: np.ndarray, levels: np.ndarray | None) -> bool:
        """Whether an utterance opens as "is this ...", "is it ..." do: its first 0.36 s of voice, aligned with the school's openings, lies
        within ``POLAR_AT`` of those, nearer than to "this is ...", and nearer than the whole lies to any question it knows."""
        if not self.polar_takes:
            return False
        on = np.arange(len(z)) if levels is None else np.flatnonzero(levels >= levels.max() - 28.0)
        v = z[on[0]: on[-1] + 1]
        if len(v) < POLAR_FRAMES + WORD_LEAST // 2:
            return False
        x = self.drawn_out(v[:POLAR_FRAMES], None)
        ask, tell = (float(np.sort(self.align(x, self.polar_takes[k]))[:5].mean()) for k in ("ask", "tell"))
        return ask <= POLAR_AT and ask < tell and (self.alike is None or ask < self.alike[1])

    def asked_about(self, z: np.ndarray, levels: np.ndarray | None) -> dict[int, float]:
        """The words such a question may end with, of those it knows, and how far each lies (within ``POLAR_HOPE`` of the nearest)."""
        slots, _ = self.word_sounds()
        if not slots:
            return {}
        loud = np.arange(len(z)) if levels is None else np.flatnonzero(levels >= levels.max() - 30.0)
        rows, far = self.endings(z, int(loud[-1]) + 1, slots)
        near: dict[int, float] = {}
        for (_, _, k), d in zip(rows, far):
            near[slots[k]] = min(near.get(slots[k], 9.0), float(d))
        best = min(near.values(), default=9.0)
        return {s: d for s, d in sorted(near.items(), key=lambda x: x[1]) if d <= best + POLAR_HOPE} if best <= POLAR_WORD else {}

    def would_say(self, question: int) -> int | None:
        """What it would answer a question about the thing in view, said to itself."""
        if question == self.naming:
            name = self.concept_word()
            if name is not None:
                return name
        said = np.asarray(self.brain.say(self.observation(asked=question)))
        slot = self.slot_of(said) if said.any() and self.brain.bound.said_from[0] == "said" else None
        if slot is None or slot in self.polar_words or self.word_question(self.alias.get(slot, slot)) not in (None, question):
            slot = self.best_word(question)
        return slot

    def yes_or_no(self, now: float) -> dict[str, Any]:
        """Asked whether the thing is this or that, it asks itself the questions the words it may have heard answer, and hears whether it
        would say one of them of the thing. That it would, or would not, is what it is asked (``POLAR_YES``, ``POLAR_NO``); "yes" and
        "no" are words it was paid for saying then, as "red" is. Nothing is learned of the thing: the word asked about is not told of it."""
        near, self.polar = self.polar[0], None  # type: ignore[index]
        one = lambda w: self.word_of.get(w, -1 - self.alias.get(w, w))
        words = {one(s): s for s in reversed(near)}
        mine = {q: self.would_say(q) for q in dict.fromkeys(self.told_as(s, None) for s in near) if q is not None}
        meant = next((s for w, s in words.items() if any(m is not None and one(m) == w for m in mine.values())), None)
        word = meant if meant is not None else next(iter(near), None)
        q = None if word is None else self.told_as(word, None)
        self.note("compare", word=word, question=q, mine=None if q is None else mine.get(q), same=meant is not None, near=[[int(s), round(d, 3)] for s, d in near.items()])
        return self.say_polar(now, POLAR_YES if meant is not None else POLAR_NO)

    def say_polar(self, now: float, context: int) -> dict[str, Any]:
        self.polar_turn, self.polar_again = context, None
        self.said_context, self.guess, self.turn_asked = context, None, True
        return self.speak(self.observation(asked=context), now, None, asked=True, context=context)

    def verdict(self) -> str | None:
        """Whether the utterance being kept is a verdict the school taught ("no", "yes", "good"), in any voice; a word told in
        the visit that lies nearer is that word."""
        if not self.verdict_takes:
            return None
        far, word = min((float(np.sort(self.align(self.drawn, t))[:3].mean()), w) for w, t in self.verdict_takes.items())
        return word if far <= VERDICT and self.nearest_take(self.drawn)[1] > 0.5 * far else None

    def of_another_kind(self, word: int) -> bool:
        """Whether a question was just asked (of the thing in view, its answer still awaited or corrected) that ``word`` never answers,
        having answered another."""
        u = self.unpaid
        asked = self.said_context if self.waiting is not None and not self.unasked else u[0] if u is not None and self.now - u[1] <= ASKED_MS else None
        own = None if asked is None or word in self.question_takes else self.told_as(word, None)
        return own is not None and own != asked and self.word_question(word) is not None and asked in self.answered

    def known_question(self, slot: int) -> bool:
        """Whether a phrase asks a question it was answered, told or asked under by a button (``contexts``)."""
        return any(slot in said for c, said in self.contexts.items() if c in self.answered or c in self.buttons)

    def note(self, ev: str, **row: Any) -> None:
        """A row of the session trace: what it decided, at the page's time and look."""
        def plain(v: Any) -> Any:
            if isinstance(v, np.integer):
                return int(v)
            if isinstance(v, np.floating):
                return round(float(v), 3)
            if isinstance(v, (list, tuple, set)):
                return [plain(x) for x in v]
            return v
        self.trace.append({"ev": ev, "t": round(float(self.now), 0), "look": self.look, **{k: plain(v) for k, v in row.items()}})

    @staticmethod
    def near(a: Any, b: Any) -> np.ndarray:
        """How near takes lie on the sound code, each of ``a`` to each of ``b`` (cosine)."""
        a = np.atleast_2d(np.asarray(a, np.float64))[:, :CODE_WIDTH]
        b = np.atleast_2d(np.asarray(b, np.float64))[:, :CODE_WIDTH]
        a = a / np.maximum(1e-12, np.linalg.norm(a, axis=1, keepdims=True))
        b = b / np.maximum(1e-12, np.linalg.norm(b, axis=1, keepdims=True))
        return a @ b.T

    def nearest_code(self, code: np.ndarray) -> tuple[int | None, float]:
        """The kept phrase one of whose takes' sound codes lies nearest a code, and how near (``near``)."""
        best, near = None, -1.0
        for slot, codes in self.sound_codes.items():
            c = float(np.max(self.near(np.stack(codes), code)))
            if c > near:
                best, near = slot, c
        return best, near

    def voice_of(self, slot: int) -> tuple[np.ndarray, int]:
        """What it says for a kept phrase: the newest take as heard (16 kHz), or the hearing
        layer's 8 kHz copy where it kept no take of its own."""
        if slot in self.takes:
            return self.takes[slot], 16000
        return np.asarray(self.hearing.mem.pcm_of(int(slot)), np.float32), 8000

    def code_of(self, slot: int) -> np.ndarray:
        """The ear's code of a kept phrase: the sound code of its first take (in the first
        ``CODE_WIDTH`` cells of the ear's field), else ``AdaptedEar``'s code of it, kept for the visit."""
        if slot not in self.codes and self.sound_codes.get(slot):
            c = np.zeros((1, self.ear.width))
            c[0, :CODE_WIDTH] = self.sound_codes[slot][0][:CODE_WIDTH]
            self.codes[slot] = SENSE * c
        if slot not in self.codes:
            pcm = np.asarray(self.hearing.mem.pcm_of(int(slot)), np.float64)
            x = np.interp(np.arange(2 * len(pcm)) / 2.0, np.arange(len(pcm)), pcm) if len(pcm) else pcm
            self.codes[slot] = SENSE * self.ear.hear(x, 16000) if len(x) >= 400 else np.zeros((1, self.ear.width))
        return self.codes[slot]

    def question_code(self, question: int) -> np.ndarray:
        """What the sense ``asked`` holds for a question: a code of its own, drawn once a visit and
        far from every other question's, however alike two questions sound ("what is this" and
        "what colour is this" by one voice lie as near on the ear's code as two takes of one). Which
        phrases ask one question is what the parrot learns (``asked_as``, ``settle``, ``join``); the
        records of what was asked then keep two questions apart as it does."""
        q = int(question)
        if q not in self.questions:
            v = np.random.default_rng([self.seed, 4242, q]).normal(size=self.ear.width)
            self.questions[q] = (SENSE * v / np.linalg.norm(v))[None]
        return self.questions[q]

    def question_of(self, code: np.ndarray) -> int | None:
        """The question whose code the sense ``asked`` held (the nearest; None for none)."""
        code = np.asarray(code, np.float64).reshape(-1)
        if not code.any() or not self.questions:
            return None
        qs = list(self.questions)
        return int(qs[int(np.argmax(np.concatenate([self.questions[q] for q in qs]) @ code))])

    def slot_of(self, code: np.ndarray) -> int | None:
        """The kept phrase a sound is: the nearest phrase's code; None for silence."""
        code = np.asarray(code, np.float64).reshape(-1)
        slots = list(self.codes)
        if not code.any() or not slots:
            return None
        sims = np.concatenate([self.codes[s] for s in slots]) @ code
        return int(slots[int(np.argmax(sims))])

    def observation(self, slot: int | None = None, asked: int | None = None) -> dict[str, np.ndarray]:
        """The moment: what is in view, what was asked of it (``asked``, the phrase that opened the
        visitor's turn) and the phrase heard (``slot``)."""
        obs: dict[str, np.ndarray] = {}
        if self.eyes is not None:
            obs["eyes"] = self.eyes
        if asked is not None:
            obs["asked"] = self.question_code(asked)
        if slot is not None:
            obs["ear"] = self.code_of(self.alias.get(slot, slot))
        return obs

    def word_shape(self, slot: int) -> np.ndarray:
        """A phrase's shape as a word: where a carrier learned opens it as heard whole ("this is
        yellow", paid before the carrier was learned), what follows the carrier; else its shape."""
        whole = self.heard_shapes.get(slot)
        if whole is not None:
            for carrier in self.carriers:
                j, near = fit(carrier, whole)
                if near < CARRIER_FIT and len(whole) - j >= WORD_MIN:
                    return whole[j:]
        return self.shape_of(slot)

    def same_word(self, slot: int, question: int | None) -> None:
        """A phrase told under a question that lies within ``ALIAS`` of a word a pistachio paid under
        that question (the nearest) is that word said again: the ear kept it apart, as it keeps
        "round" from "red", but under one question two words lie farther apart. Its newest take is
        the word's. A sentence paid whole is compared by the word after its carrier. Only where the two, lined
        up, never part (``opening``): "this is red" and "this is yellow", before a carrier is
        learned, lie near on the whole and part after "this is"."""
        if question is None or slot in self.alias or slot in self.paid_words:
            return
        mine = self.word_shape(slot)
        best, near = None, ALIAS
        for w in self.paid_words:
            if w != slot and w not in self.alias and not self.differ(slot, w) and question in self.answers(w):
                other = self.word_shape(w)
                d = float(distance(mine, other))
                if d < near and opening(mine, other)[0] == len(mine):  # lined up, they never part
                    best, near = w, d
        if best is not None:
            self.alias[slot] = best
            if slot in self.takes:
                self.takes[best] = self.takes[slot]

    def shape_of(self, slot: int) -> np.ndarray:
        """A phrase's shape as the ear holds it now (renewed when it hears another take of it)."""
        mem = self.hearing.mem
        heard = int(mem.heard[int(slot)])
        kept = self.shapes.get(slot)
        if kept is None or kept[0] != heard:
            kept = (heard, shape(np.asarray(mem.template(int(slot)))))
            self.shapes[slot] = kept
        return kept[1]

    def differ(self, a: int, b: int) -> bool:
        """Whether the sound codes keep two kept phrases apart: no take of one lies within
        ``APART_CODE`` of a take of the other (nearer, the time-aligned rules may still join them)."""
        ca, cb = self.sound_codes.get(a), self.sound_codes.get(b)
        return a != b and bool(ca) and bool(cb) and float(np.max(self.near(np.stack(ca), np.stack(cb)))) < APART_CODE

    def nearest_question(self, slot: int) -> tuple[int | None, float]:
        """The question one of whose phrases lies nearest this phrase, lined up in time as the ear
        lines takes up, and how near; (None, inf) before any question. A question heard as other
        words (``differ``) is not one of them."""
        mine = self.shape_of(slot)
        best, near = None, float("inf")
        for c, said in self.contexts.items():
            for other in said:
                if self.differ(slot, other):
                    continue
                d = 0.0 if other == slot else float(distance(mine, self.shape_of(other)))
                if d < near:
                    best, near = c, d
        return best, near

    def distance_to(self, slot: int, question: int) -> float:
        """How near a phrase lies to the nearest phrase of a question, lined up in time."""
        mine = self.shape_of(slot)
        return min((0.0 if o == slot else float(distance(mine, self.shape_of(o))) for o in self.contexts.get(question, [question])),
                   default=float("inf"))

    def asks_or_tells(self, slot: int) -> bool:
        """Whether a phrase asks a question it knows (a button's, one that opened a turn) or is a word
        told or stated: said while it waits, it asks again or corrects, and no pistachio is to come."""
        return slot in self.buttons or self.known(slot) or slot in self.told_words or slot in self.stated

    def known(self, slot: int) -> bool:
        return any(slot in said for said in self.contexts.values())

    def join(self, phrase: int, question: int) -> None:
        """A phrase taken for a question on a guess asks it: the phrase, with every phrase that asked
        it as a question of its own, joins the question."""
        if phrase == question:
            return
        members = self.contexts.pop(phrase, [phrase])
        self.contexts.setdefault(question, [question]).extend(m for m in members if m not in self.contexts[question])
        if phrase in self.answered:
            self.answered.discard(phrase)
            self.answered.add(question)

    def group_question(self, sound: np.ndarray) -> int | None:
        """The question every record paid for this sound was asked under, if one."""
        bound = self.brain.bound
        n = int(bound.store.count)
        values = np.asarray(bound.store.values[:n])
        (v0, v1), (a0, a1) = bound.fields["voice"], bound.fields["asked"]
        sound = unit(np.asarray(sound, np.float64).reshape(-1))
        under = set()
        for i in np.flatnonzero((np.asarray(bound.paid[:n]) > 0) & ~np.asarray(bound.refused[:n])):
            if values[i, v0:v1].any() and float(unit(values[i, v0:v1]) @ sound) >= bound.AGREE:
                if not values[i, a0:a1].any():
                    return None
                under.add(self.question_of(values[i, a0:a1]))
        return next(iter(under)) if len(under) == 1 else None

    def asked_as(self, slot: int) -> int:
        """The question this phrase asks: the question one of whose phrases lies within
        ``SAME_QUESTION`` of it (the phrase then joins it), or the phrase itself. Every way a
        question was asked counts, so its takes are learned."""
        for c, said in self.contexts.items():
            if slot in said:
                return c
        best, near = self.nearest_question(slot)
        if best is not None and near < SURE_QUESTION:
            self.contexts[best].append(slot)
            return best
        return slot

    def asked_by_code(self, slot: int, question: int) -> bool:
        """Whether a phrase asks the open question again by its sound code: one of the question's
        phrases' takes lies within ``ASKED_CODE`` of the phrase's takes, and no word told or stated lies
        as near (a take the code kept apart from the question's, said in another way or another room).
        Asked only of the question its last answer left open: two questions can lie as near as two takes
        of one ("what is this" and "what colour is this"), so the rule never joins two questions."""
        mine = self.sound_codes.get(slot)
        if not mine:
            return False
        mine = np.stack(mine)
        near = max((float(self.near(np.stack(self.sound_codes[o]), mine).max())
                    for o in self.contexts.get(question, [question]) if o != slot and self.sound_codes.get(o)), default=-1.0)
        if near < ASKED_CODE:
            return False
        return not any(w != slot and self.sound_codes.get(w) and float(self.near(np.stack(self.sound_codes[w]), mine).max()) >= near
                       for w in self.told_words | self.stated)

    def paid_question(self, slot: int) -> bool:
        """Whether a phrase is one of a question's that a pistachio paid an answer under."""
        return any(slot in self.contexts.get(c, [c]) for c in self.answered)

    def questionlike(self, sh: np.ndarray) -> bool:
        """Whether an utterance asks a question a pistachio paid answers under (within ``SURE_QUESTION``
        of one of its phrases): a question is never cut."""
        return any(float(distance(sh, self.shape_of(o))) < SURE_QUESTION
                   for c in self.answered for o in self.contexts.get(c, [c]))

    def carried(self, frames: np.ndarray) -> tuple[int, np.ndarray | None]:
        """Where the word after a carrier begins in an utterance heard with a thing in view (frames), or 0;
        and its shape, kept to be compared with later utterances (None when it is a question).

        A carrier learned (``learn_carrier``) opens it within ``CARRIER_FIT``, nearer than any question
        opening learned (``learn_opener``) opens it, and leaves ``WORD_MIN`` frames after it. Where
        what it leaves is heard as a phrase of a question a pistachio paid an answer under, the
        utterance was that question, and the carrier is forgotten: it opened a question
        (``hear_sound``)."""
        if self.held is None or self.playing_question or len(frames) < CARRIER_MIN + WORD_MIN:
            return 0, None
        first, sh = core(frames)
        if len(sh) < CARRIER_MIN + WORD_MIN or self.questionlike(sh):
            return 0, None
        asks = self.opens_as_question(sh)
        for k, carrier in enumerate(self.carriers):
            j, near = fit(carrier, sh)
            if near < CARRIER_FIT and near < asks and len(sh) - j >= WORD_MIN:
                self.cut_by = k
                return first + j, sh
        return 0, sh

    def learn_carrier(self, slot: int) -> None:
        """A phrase told as a word with a thing in view, and a word a pistachio paid it for saying,
        heard lately, share their opening for ``CARRIER_MIN`` frames or more and each says different
        words after it (``WORDS_APART``): the opening is learned as a carrier ("this is ..."). Only
        words told and paid are compared, never a question: "what shape" opens like "white"."""
        mine = next((sh for sh, s in reversed(self.recent) if s == slot), None)
        if mine is None or any(fit(c, mine)[1] < CARRIER_FIT for c in self.carriers):
            return
        for other, s in self.recent:
            if s == slot or s not in self.paid_words or s in self.stated:
                continue
            k, k2, apart = opening(mine, other)
            if k >= CARRIER_MIN and len(mine) - k >= WORD_MIN and len(other) - k2 >= WORD_MIN and apart >= WORDS_APART:
                self.carriers.append(mine[:k])
                return

    def answers(self, word: int) -> list[int]:
        """The questions under which a pistachio paid this phrase said."""
        bound = self.brain.bound
        n = int(bound.store.count)
        values = np.asarray(bound.store.values[:n])
        (v0, v1), (a0, a1) = bound.fields["voice"], bound.fields["asked"]
        out: list[int] = []
        for i in np.flatnonzero((np.asarray(bound.paid[:n]) > 0) & ~np.asarray(bound.refused[:n])):
            if values[i, v0:v1].any() and values[i, a0:a1].any() and self.slot_of(values[i, v0:v1]) == word:
                q = self.question_of(values[i, a0:a1])
                if q is not None and q not in out:
                    out.append(q)
        return out

    def settle(self, guess: tuple[int, int, float, int | None], told: list[int], look: Any = None) -> int:
        """What a phrase taken for a question on a guess asked, once its answer went unpaid and the
        visitor told words. Not the question it was taken for where the answer it gave was one a
        pistachio paid under that question for a thing like this, or where such an answer is another
        word than the ones told (one question about one thing has one answer). Else the question
        under which a pistachio paid a told word; else the question it was taken for where a told
        word was told under it for this same look, else another question a told word was told under for this look
        (the same thing, asked again in other words, and the same answer told); else, the told words new, the question it was taken for where the
        phrase lies within ``SAME_QUESTION`` of it; else a question of its own."""
        phrase, guessed, near, said = guess
        if self.taught.get(phrase) == guessed:
            return guessed
        here = self.answers_here(guessed)
        refuted = (said is not None and said in here) or any(w not in told for w in here)
        for w in told:
            under = [q for q in self.answers(w) if not (refuted and q == guessed)]
            if under:
                c = guessed if guessed in under else under[0]
                self.join(phrase, c)
                return c
        if look is not None:
            same = [c for (w, c, at) in self.told_on if at == look and w in told and c != phrase and not (refuted and c == guessed)]
            if same:
                c = guessed if guessed in same else same[0]
                self.join(phrase, c)
                return c
        if not refuted and near < SAME_QUESTION:
            self.join(phrase, guessed)
            return guessed
        self.contexts.setdefault(phrase, [phrase])
        return phrase

    def learn_opener(self, question: int) -> None:
        """A question a pistachio first paid an answer under, and one answered before, open alike (any
        phrase that asked each)
        (``OPENER_MIN`` frames or more) and go on in different words (``WORDS_APART``): their opening
        is learned as a question's ("what ...")."""
        for m in self.contexts.get(question, [question]):
            mine = self.heard_shapes.get(m)
            for c in self.answered:
                for o in self.contexts.get(c, [c]):
                    if mine is None or o not in self.heard_shapes:
                        continue
                    k, _, apart = opening(mine, self.heard_shapes[o])
                    if k >= OPENER_MIN and len(mine) - k >= OPENER_MIN and apart >= WORDS_APART:
                        self.openers = (self.openers + [mine[:k]])[-6:]

    def asks_like(self, slot: int) -> float:
        """How near a question opening opens this phrase as last heard (the nearest; inf before any is
        learned)."""
        mine = self.heard_shapes.get(slot)
        return float("inf") if mine is None else self.opens_as_question(mine)

    def opens_as_question(self, mine: np.ndarray) -> float:
        """How near a question opening opens an utterance's shape (the nearest; inf before any is
        learned)."""
        best = float("inf")
        for o in self.openers:
            j, near = fit(o, mine)
            if len(mine) - j >= OPENER_MIN:
                best = min(best, near)
        return best

    def demote(self, phrase: int) -> None:
        """A phrase taken for a question was told: it opens no question, and nothing was told under it."""
        self.contexts.pop(phrase, None)
        self.told_on = {e for e in self.told_on if e[1] != phrase}
        self.told_under.discard(phrase)

    def is_asking(self, slot: int, question: int) -> bool:
        """Whether a phrase asks this question: one of its phrases, or within ``SURE_QUESTION`` of one
        and of no other question nearer (then it joins it)."""
        if slot in self.contexts.get(question, ()):
            return True
        if self.known(slot):
            return False
        best, near = self.nearest_question(slot)
        if best == question and near < SURE_QUESTION:
            self.contexts[question].append(slot)
            return True
        return False

    def reverse(self, word: int, context: int, now: float) -> None:
        """It said a word told under this phrase for the thing in view, and no pistachio came, the
        second time: the roles were the other way round. The phrase was told ("these are
        AirPods"), the word asks ("what is this?"). The phrase is told under the word for the thing,
        and the visitor's next phrase may tell it again. Never for a phrase a pistachio paid an
        answer under."""
        key = (word, context, self.look)
        if (key not in self.told_on or context in self.answered or context in self.buttons
                or self.contexts.get(context) != [context]):
            return
        self.unpaid_told[key] = self.unpaid_told.get(key, 0) + 1
        if self.unpaid_told[key] < 2 or self.known(word):
            return
        self.demote(context)
        self.contexts[word] = [word]
        self.told_words.discard(word)
        self.told_words.add(context)
        self.told_under.add(word)
        self.told_on.add((context, word, self.look))
        self.brain.live(self.observation(context, asked=word))
        self.unpaid = (word, now, self.look, None)

    def answers_here(self, question: int) -> list[int]:
        """The words a pistachio paid under this question for a thing like the one in view (each eye
        field alike)."""
        if self.eyes is None:
            return []
        bound = self.brain.bound
        n = int(bound.store.count)
        values = np.asarray(bound.store.values[:n])
        (v0, v1), (a0, a1) = bound.fields["voice"], bound.fields["asked"]
        eyes = {f: span for f, span in bound.fields.items() if f.startswith("eyes/")}
        out = []
        for i in np.flatnonzero((np.asarray(bound.paid[:n]) > 0) & ~np.asarray(bound.refused[:n])):
            v = values[i]
            if not (v[v0:v1].any() and v[a0:a1].any()) or self.question_of(v[a0:a1]) != question:
                continue
            if all(float(unit(v[a:b]) @ unit(np.asarray(self.eyes[f.split("/", 1)[1]], np.float64).reshape(-1))) >= bound.AGREE
                   for f, (a, b) in eyes.items()):
                out.append(self.slot_of(v[v0:v1]))
        return out

    def visitor_turn(self, now: float, meta: dict[str, Any]) -> list[dict[str, Any]]:
        """The visitor has spoken, and it is the parrot's turn (``hear_turn``). Talkative, it speaks up
        in its turn more often than unasked, and more often the more turns it let pass in silence:
        ``1 - (1 - talk)^(TURN_CHANCES + n)`` after n silent turns, drawn once for the turn. Where it
        speaks up and has nothing to say, it says the visitor's last phrase back as heard (``mimic``)."""
        heard = list(self.queue)
        self.turn_asked = False
        if self.turns and heard:
            self.speaks_up = self.habit(self.turn_obs(heard[-1]), "turn")
        elif self.talk > 0.0:
            self.speaks_up = True  # spoken to, it always says something (how talkative: unasked)
        try:
            replies = self.hear_turn(now, meta)
        finally:
            speaks_up, self.speaks_up = self.speaks_up, None
        if (speaks_up or self.turn_asked) and heard and not any(r.get("said") is not None for r in replies):
            replies.append(self.mimic(now, heard[-1]))
        if any(r.get("said") is not None for r in replies):
            self.silent_turns = 0
        elif self.talk > 0.0:
            self.silent_turns += 1
        said = next((r for r in replies if r.get("said") is not None), None)
        self.note("turn", heard=heard, **self.turn_note, said=None if said is None else said.get("slot"),
                  source=None if said is None else said.get("source"),
                  quiet=next((r.get("quiet") for r in replies if r.get("quiet")), None))
        self.turn_note = {}
        return replies

    def take_turn(self, now: float, meta: dict[str, Any], act: int) -> list[dict[str, Any]]:
        """Its turn as its turn-taking brain has it. What was said is learned whatever it does; whether it says anything, and whether
        that is an answer or the word back, is the act's."""
        asks = any(s in self.asking for s in self.queue)
        self.note("act", act=("quiet", "answer", "back", "name")[act], asks=asks, after=round(now - self.phrase_at, 0))
        if act != ACT_QUIET and (act == ACT_ANSWER) == asks:
            return self.visitor_turn(now, meta)
        heard, self.hush = list(self.queue), True
        try:
            if asks:  # asked, and it does not answer: the question stays open, for what is told next
                q = next(self.asking[s][0] for s in reversed(heard) if s in self.asking)
                self.queue, self.unpaid, self.heard_at = [], (q, now, self.look, None), now
                replies = []
            else:
                replies = self.hear_turn(now, meta)
        finally:
            self.hush = False
        if act == ACT_ANSWER:
            q = self.unpaid[0] if self.unpaid is not None else self.naming
            self.said_context, self.guess = q, None
            replies.append(self.speak(self.observation(asked=q), now, None, asked=True, context=q))
        elif act != ACT_QUIET:
            replies.append(self.mimic(now, heard[-1]))
        return replies

    def hear_turn(self, now: float, meta: dict[str, Any]) -> list[dict[str, Any]]:
        """The visitor's turn is over: each phrase of it heard with the thing, and the parrot's turn.

        The phrase that opens a turn is what is asked of the thing (the context), and the phrases
        after it ("what shape? ... long") are words told with the thing under it; the parrot then
        takes its turn. After a turn it answered with nothing, or an answer refused, a turn about
        the same thing within ``ASKED_MS`` answers it, unless it opens with a phrase that asked
        before (a question button's, one that opened a turn and was never told, the phrase
        guessed at): its phrases are words told under that context, and it is not answered unless
        the turn asks it again (asked again, the parrot tries what it was told). What is asked is
        never told under itself. Which question a phrase asks: ``asked_as``, a guess (the module's
        notes) and ``settle``."""
        phrases, self.queue = self.queue, []
        self.heard_at = now
        replies: list[dict[str, Any]] = []
        asked: tuple[int, int, float] | None = None
        at = [k for k, s in enumerate(phrases) if s in self.asking]
        if at:  # the last phrase that asks is the question; words told before it, where one is still open, are told first
            before = [s for s in phrases[:at[-1]] if s not in self.asking]
            v = self.unpaid
            if before and (all(s in self.stated for s in before) or (v is not None and now - v[1] <= ASKED_MS and self.look == v[2])):
                self.queue, self.hush = before, True
                try:
                    replies.extend(self.hear_turn(now, meta))
                finally:
                    self.queue, self.hush = [], False
            phrases = phrases[at[-1]:]
            q, near = self.asking[phrases[0]]
            if phrases[0] != q and phrases[0] not in self.contexts.get(q, ()) and near >= ASKS_JOIN:
                self.join(phrases[0], q)  # this voice's way of asking it
            asked = (phrases[0], q, near)
        u = self.unpaid
        stated = [s for s in phrases if s in self.stated]
        phrases = [s for s in phrases if s not in self.stated]
        if not phrases:  # words stated with the thing, nothing asked: told under what is still asked of it, else with the thing alone
            under = None
            if u is not None and now - u[1] <= ASKED_MS and self.look == u[2]:
                under = self.settle(u[3], stated, u[2]) if u[3] is not None else u[0]
                self.unpaid = None
            said_as = under
            self.turn_note = {"context": under, "telling": True, "told": stated,
                              "framed": {int(s): self.framed[s] for s in stated if self.framed.get(s) is not None}}
            for s in stated:
                t0 = time.perf_counter()
                u_s = self.framed[s] if self.framed.get(s) is not None else self.told_as(s, under)  # (its frame's question first)
                said_as = u_s
                self.same_word(s, u_s)
                if u_s is not None and u_s == self.naming:
                    self.name_thing(s)  # (first: what is written of the moment holds the concept it now names)
                self.brain.live(self.observation(s, asked=u_s))
                self.told_words.add(s)
                if u_s is not None:
                    self.told_under.add(u_s)
                    self.told_on.add((s, u_s, self.look))
                    self.associate(s, u_s)
                replies.append(self.reply(now, t0, s))
            self.framed = {}
            if stated and self.eyes is not None and not self.hush and self.talks():
                replies.append(self.echo(now, stated[-1], said_as))
            elif replies:
                replies[-1]["quiet"] = "listening: a word told"
            return replies
        last, self.told_last = self.told_last, None
        if (last is not None and now - last[0] <= AGAIN_MS and self.look == last[1] and phrases[0] not in self.buttons
                and self.said_again(phrases[0], last[3])):
            u = (last[2], last[0], self.look, None)  # the word told said again: told under the same question
        first = asked[1] if asked is not None else self.asked_as(phrases[0])
        asked_before = asked is not None or (u is not None and u[3] is not None and phrases[0] == u[3][0]) or phrases[0] in self.buttons or (
            self.known(phrases[0]) and phrases[0] not in self.told_words and first in self.told_under | self.answered)
        if (u is not None and now - u[1] <= ASKED_MS and self.look == u[2] and first != u[0] and not asked_before
                and first == phrases[0] and not self.known(first) and self.asked_by_code(first, u[0])):
            self.contexts.setdefault(u[0], [u[0]]).append(first)  # the open question asked again, in other words
            first = u[0]
        telling = (u is not None and now - u[1] <= ASKED_MS and self.look == u[2] and first != u[0] and not asked_before)
        swapped: list[int] = []
        if telling and self.carriers and not self.known(phrases[0]):  # (a visitor who tells in sentences)
            x = u[0] if u[3] is None else u[3][0]  # the phrase it took for the question
            fresh = x not in self.answered and x not in self.buttons and self.contexts.get(x, [x]) == [x]
            y = self.asks_like(phrases[0])
            if fresh and y < QUESTION_FIT and self.asks_like(x) > y + 0.1:
                self.demote(x)  # it opens no question, this phrase does: it was told
                swapped, telling = [x], False
        self.unpaid = None
        guess = None
        if telling:
            context, told = u[0], phrases
            if u[3] is not None:  # it took the question for u[0] on a guess and went unpaid: the words told settle it
                context = self.settle(u[3], [s for s in told if not self.known(s)] + stated, u[2])
                if u[3][0] in self.opened:
                    self.opened[u[3][0]] = context
                if context != u[3][1] and u[3][3] is not None:  # another question than the one guessed
                    self.refused_under(u[3][3], context)
        else:
            context, told = first, phrases[1:]
            if asked is not None:
                if phrases[0] != first and phrases[0] not in self.contexts.get(first, [first]):
                    guess = (phrases[0], first, 1.0 - asked[2])  # (nearest that question, not yet sure: on a guess)
                    self.opened[phrases[0]] = first
            elif first == phrases[0] and not self.known(first) and not swapped:
                near, d = self.nearest_question(first)
                if near is None or d >= LIKE_QUESTION:
                    codes = self.sound_codes.get(first)
                    q, n, _ = self.asks_which(codes[-1], but=first) if codes else (None, -1.0, -1.0)
                    near, d = (q, 1.0 - n) if n >= ASKS_GUESS else (None, float("inf"))
                if near is not None and near not in self.not_asking.get(first, ()):
                    context, guess = near, (first, near, d)  # asked as the nearest question, on a guess
                self.opened[first] = context
        asks = [s for s in told if (not telling and s == phrases[0]) or self.is_asking(s, context)]  # what is asked is never told under itself
        told = [s for s in told if s not in asks] + stated + swapped
        if guess is not None and told and any(w not in told for w in self.answers_here(guess[1])):
            # asked on a guess and told in the same turn ("what is this? ... AirPods"), where a pistachio
            # paid another word under the question guessed for a thing like this: another question
            self.not_asking.setdefault(guess[0], set()).add(guess[1])
            context, guess = guess[0], None
        again = telling and (first == context or bool(asks))  # told, and asked again in the same turn: it answers
        self.turn_note = {"first": first, "context": context, "telling": bool(telling), "again": bool(again),
                          "guess": None if guess is None else guess[1], "told": told,
                          "contexts": {int(c): [int(x) for x in said] for c, said in self.contexts.items()}}
        if guess is None:
            self.contexts.setdefault(context, [context])
        for s in told:
            t0 = time.perf_counter()
            u_s = self.framed[s] if self.framed.get(s) is not None else context  # (its frame's question first)
            if guess is None:  # (a guess may be wrong: no word is joined under it)
                self.same_word(s, u_s)
            if u_s is not None and u_s == self.naming:
                self.name_thing(s)  # (first: what is written of the moment holds the concept it now names)
            self.brain.live(self.observation(s, asked=u_s))
            if s not in self.stated:
                self.learn_carrier(s)
            self.told_words.add(s)
            self.told_under.add(u_s)
            self.told_on.add((s, u_s, self.look))
            if guess is None or self.framed.get(s) is not None:
                self.associate(s, u_s)
            if self.contexts.get(s) == [s] and s not in self.told_under | self.answered:
                del self.contexts[s]  # a phrase that opened a turn, then told as a word: it was no question
            replies.append(self.reply(now, t0, s))
        if (asked is None and not telling and not told and u is not None and now - u[1] <= ASKED_MS and self.look == u[2]
                and self.eyes is not None):
            x = u[0] if u[3] is None else u[3][0]  # the phrase it took for the question, said again, nothing told
            if (x not in self.answered and x not in self.buttons and x not in self.told_under
                    and (phrases[0] == x or self.said_again(phrases[0], [x]))):
                self.brain.live(self.observation(phrases[0]))  # heard with the thing: it can say it back
        self.framed = {}
        if not telling or again:
            self.turn_asked = True  # (asked: it answers, tries a word, or says the question back)
            self.said_context = context
            self.guess = None if guess is None else (*guess, None)
            replies.append(self.speak(self.observation(asked=context), now, phrases[-1], asked=True, context=context))
            if replies[-1].get("said") is None:  # nothing to say: the visitor's next turn may tell it
                g, self.guess = self.guess, None
                self.unpaid = (context, now, self.look, g)
        elif told:
            self.told_last = (now, self.look, context, told)
            for w in told:
                self.opened.pop(w, None)
            if self.eyes is not None and not self.hush and self.talks():
                replies.append(self.echo(now, told[-1], context))
            elif replies:
                replies[-1]["quiet"] = "listening: a word told"
        return replies

    def habit(self, obs: dict[str, np.ndarray], where: str) -> bool:
        """The brain's act for the moment, read without changing it: speak (1) or stay quiet (0)."""
        act = int(np.asarray(self.brain.predict(obs)).reshape(-1)[0])
        self.habit_log = (self.habit_log + [{"where": where, "act": act, "t": self.now}])[-200:]
        return act == 1

    def turn_obs(self, slot: int) -> dict[str, np.ndarray]:
        obs = {"ear": self.code_of(self.alias.get(slot, slot))}
        if self.eyes is not None:
            obs["eyes"] = self.eyes
        return obs

    def talks(self) -> bool:
        """Whether it speaks up this time where it would say nothing: in its turn the turn's draw
        (``visitor_turn``), else a draw at the chance ``talk``."""
        if self.speaks_up is not None:
            return self.speaks_up
        return self.talk > 0.0 and float(self.chance.random()) < self.talk

    # --- what a thing is: concepts ---------------------------------------------------------------------------------------
    @staticmethod
    def concept_cells(concept: int) -> np.ndarray:
        """A concept's own cells in the field ``eyes/thing``."""
        v = np.zeros(CONCEPT)
        v[np.random.default_rng([2718, concept]).choice(CONCEPT, CONCEPT_ON, replace=False)] = 1.0
        return v

    def now_visiting(self) -> bool:
        """Whether a visitor is here (a loaded school), not the school itself."""
        return self.school is not None

    def concept_word(self) -> int | None:
        """The name of the concept the thing in view stirs most, where it has one and the view is near enough to be of it."""
        form = None if self.held is None else self.held.get("form")
        by = [] if form is None or len(form) != FORM else self.stirred(unit(np.asarray(form, np.float64)))
        return self.concept_names.get(by[0][0]) if by and by[0][1] >= SAME_THING else None

    def concept_of(self, cells: np.ndarray) -> int | None:
        """The concept whose own cells lie nearest the field ``eyes/thing`` (None for a silent field)."""
        cells = np.asarray(cells, np.float64).reshape(-1)
        if not cells.any() or not self.concept_next:
            return None
        return int(np.argmax(np.stack([self.concept_cells(c) for c in range(self.concept_next)]) @ cells))

    def sees(self) -> list[dict[str, Any]]:
        """The concepts the thing in view stirs, for the page: each one's name (its phrase) and how strongly."""
        form = None if self.held is None else self.held.get("form")
        if form is None or len(form) != FORM:
            return []
        return [{"concept": int(c), "slot": self.concept_names.get(c), "near": round(float(x), 2), "views": self.view_of.count(c)}
                for c, x in self.stirred(unit(np.asarray(form, np.float64)))[:4]]

    def stirred(self, form: np.ndarray) -> list[tuple[int, float]]:
        """The concepts a view stirs, the nearest first: each as near as the nearest of its views."""
        if not len(self.views):
            return []
        near: dict[int, float] = {}
        for c, x in zip(self.view_of, (self.views @ form).tolist()):
            near[c] = max(near.get(c, -1.0), x + (TOLD_HERE if c in self.named_here else 0.0))
        return sorted(((c, x) for c, x in near.items() if x >= PART_THING), key=lambda t: -t[1])

    def concept_row(self, held: dict[str, Any]) -> np.ndarray:
        """The field ``eyes/thing`` for the thing in view: the cells of the concepts its view stirs (the nearest most). A view near
        none of them opens a concept of its own. Silent where the page's eye gave no code."""
        form = held.get("form")
        if form is None or len(form) != FORM or not np.all(np.isfinite(form)):
            return np.zeros((1, CONCEPT))
        key = (held.get("look"), held.get("form_at"), len(self.view_of), self.concept_next, tuple(sorted(self.concept_names.items())[-3:]))
        if self.seen is not None and self.seen[0] == key:
            return self.seen[2]
        x = unit(np.asarray(form, np.float64))
        by = self.stirred(x)
        if not by or by[0][1] < SAME_THING:
            self.views, self.view_of = np.concatenate([self.views, x[None]]), self.view_of + [self.concept_next]
            by = [(self.concept_next, 1.0)] + by
            self.concept_next += 1
            self.note("concept", new=by[0][0], near=[[c, round(v, 2), self.concept_names.get(c)] for c, v in by[1:4]])
            key = (key[0], key[1], len(self.view_of), self.concept_next, key[4])
        weigh = np.exp((np.array([v for _, v in by]) - by[0][1]) / THING_SHARP)
        row = sum(w * self.concept_cells(c) for w, (c, _) in zip(weigh / weigh.sum(), by))[None]
        self.seen = (key, by[0][0], row)
        return row

    def name_thing(self, word: int) -> None:
        """A name told or paid of the thing in view: its view becomes an example of the concept that bears the name (a name no
        concept bears goes to the view's own concept, or opens one where that already bears another name). What was an example of
        another concept and lies this near is no longer one: a correction undoes what it corrects."""
        form = None if self.held is None else self.held.get("form")
        if form is None or len(form) != FORM or self.eyes is None or not np.all(np.isfinite(form)):
            return
        x, one = unit(np.asarray(form, np.float64)), lambda w: self.word_of.get(w, -1 - self.alias.get(w, w))
        mine = None if self.seen is None else self.seen[1]
        here = self.now_visiting()
        bears = next((c for c, w in self.concept_names.items() if one(w) == one(word)), None)
        if bears is None:
            if mine is not None and mine not in self.concept_names:
                bears = mine
            else:
                bears, self.concept_next = self.concept_next, self.concept_next + 1
            self.concept_names[bears] = int(word)
        if here:
            self.named_here.add(bears)
        if mine is not None and mine != bears:
            near = (self.views @ x) if len(self.views) else np.zeros(0)
            if mine not in self.concept_names:  # (seen before it was named: all its views are the named concept's)
                self.view_of = [bears if c == mine else c for c in self.view_of]
            else:
                keep = [not (c == mine and v > 0.9) for c, v in zip(self.view_of, near)]
                self.views, self.view_of = self.views[keep], [c for c, k in zip(self.view_of, keep) if k]
        own = self.views[[i for i, c in enumerate(self.view_of) if c == bears]] if len(self.views) else np.zeros((0, FORM))
        if not len(own) or float((own @ x).max()) < 0.95:
            self.views, self.view_of = np.concatenate([self.views, x[None]]), self.view_of + [bears]
        at = [i for i, c in enumerate(self.view_of) if c == bears]
        if len(at) > VIEWS:
            G = self.views[at] @ self.views[at].T - 2.0 * np.eye(len(at))
            drop = at[int(np.argmax(G[:-1].max(axis=1)))]
            self.views, self.view_of = np.delete(self.views, drop, axis=0), self.view_of[:drop] + self.view_of[drop + 1:]
        self.seen = None
        self.eyes = balanced({**self.things.rows(readings(self.held)), "thing": self.concept_row(self.held)})
        self.note("named", word=int(word), concept=bears, was=mine, views=min(len(at), VIEWS))

    def tried_here(self, now: float, context: int | None) -> set[int]:
        """The words it said to this question about this thing a moment ago with no pistachio (``TRIED_MS``; each field of
        the eye as it was, at the records' ``AGREE``). Nothing is refused: asked later, or of another thing, they answer."""
        near = self.brain.bound.AGREE

        def same(then: Any) -> bool:
            if then is None or self.eyes is None:
                return then is None and self.eyes is None
            return all(float(unit(np.asarray(then[k], np.float64).reshape(-1)) @ unit(np.asarray(v, np.float64).reshape(-1))) >= near
                       for k, v in self.eyes.items() if k in then)
        self.tried = [t for t in self.tried if now - t[0] <= TRIED_MS]
        one = lambda w: self.word_of.get(w, -1 - w)  # (the school's recordings of one word are one word)
        mine = self.concept_word() if context is not None and context == self.naming else None
        theirs = mine is not None and any(self.concept_names.get(c) == mine for c in self.named_here)
        # (a name the visitor gave this very thing is not dropped for want of a pistachio: only a "no" passes it over)
        said = [(w, sure) for _, c, w, eyes, sure in self.tried if c == context and same(eyes) and not (theirs and sure is not None and one(w) == one(mine))]
        said = [(w, bool(sure)) for w, sure in said]
        words = [one(w) for w, _ in said]
        out = {one(w) for w, sure in said if not sure or words.count(one(w)) >= 2}
        return {w for w, _ in said if one(w) in out} | {s for s, w in self.word_of.items() if w in out}

    def best_word(self, context: int | None, but: set[int] | frozenset[int] = frozenset()) -> int | None:
        """The likeliest answer to a question where no paid group is sure of one: of the words paid under it, the one
        whose things are most like the thing in view in what they all share (the colour of what was called "red");
        passed over first where it went unpaid for this look. With nothing in view, the word most paid under it."""
        if context is None:
            return None
        bound = self.brain.bound
        n = int(bound.store.count)
        values = np.asarray(bound.store.values[:n])
        (v0, v1), (a0, a1) = bound.fields["voice"], bound.fields["asked"]
        good = (np.asarray(bound.paid[:n]) > 0) & ~np.asarray(bound.refused[:n]) & values[:, v0:v1].any(axis=1) & values[:, a0:a1].any(axis=1)
        if bound.store.forget:
            good &= ~np.asarray(bound.store.gone[:n])
        groups: dict[int, list[int]] = {}
        for i in np.flatnonzero(good):
            if self.question_of(values[i, a0:a1]) == context:
                w = self.slot_of(values[i, v0:v1])
                if w is not None and w not in self.asking and w not in self.buttons and w not in self.opened and w not in but:
                    groups.setdefault(self.alias.get(w, w), []).append(int(i))
        if not groups:
            return None
        fields = {f.split("/", 1)[1]: span for f, span in bound.fields.items() if f.startswith("eyes/")}
        here = {k: unit(np.asarray(v, np.float64).reshape(-1)) for k, v in (self.eyes or {}).items()}

        def score(w: int, rows: list[int]) -> tuple[float, ...]:
            unpaid = -float(self.unpaid_told.get((w, context, self.look), 0))
            if not here:
                return unpaid, float(len(rows))
            V = {k: np.stack([unit(values[i, a:b]) for i in rows]) for k, (a, b) in fields.items() if k in here}
            spread = {k: float((v @ v.T).min()) for k, v in V.items()}
            held = [k for k, x in spread.items() if x >= bound.AGREE] or [max(spread, key=spread.get)]
            return unpaid, float(np.mean([(V[k] @ here[k]).mean() for k in held]))
        return max(groups, key=lambda w: score(w, groups[w]))

    def try_word(self, context: int | None, but: set[int] | frozenset[int] = frozenset()) -> int | None:
        """A word to try where nothing answers what is asked: one told with this thing under the
        question, else one told under the question, else one told with this thing, else any word
        told or stated; of those, one that went unpaid here least often, drawn at random."""
        questions = set(self.contexts) | self.buttons | ({context} if context is not None else set()) | (set() if context in (POLAR_YES, POLAR_NO) else set(self.polar_words))
        tiers = [{s for s, c, look in self.told_on if c == context and look == self.look},
                 {s for s, c, _ in self.told_on if c == context},
                 {s for s, _, look in self.told_on if look == self.look},
                 self.told_words | self.stated]
        for tier in tiers:
            words = sorted(s for s in tier if s not in questions and s not in but)
            if words:
                unpaid = [self.unpaid_told.get((s, context, self.look), 0) for s in words]
                least = [s for s, u in zip(words, unpaid) if u == min(unpaid)]
                return int(least[int(self.chance.integers(len(least)))])
        return None

    def echo(self, now: float, slot: int, context: int | None) -> dict[str, Any]:
        """Talkative, it says the word just told back, as a parrot does: unasked, so a pistachio pays
        it as the answer to the question it was told under, and none leaves it unjudged."""
        t0 = time.perf_counter()
        self.brain.live({**self.observation(asked=context), "voice": self.code_of(slot)[:1]})
        self.waiting, self.unasked, self.said_slot = now, True, slot
        self.said_context, self.guess, self.echoed = context, None, True
        reply = self.reply(now, t0, None)
        reply.update(said=f"~{slot}", kind="sound", slot=slot, source="echo")
        self.note("say", slot=slot, source="echo", asked=False, context=context)
        self.said_log = (self.said_log + [{"slot": slot, "moment": self.moments, "source": "echo"}])[-20:]
        return reply

    def mimic(self, now: float, slot: int) -> dict[str, Any]:
        """Its turn, nothing to say, and talkative: it says the visitor's last phrase back as it heard
        it, as a parrot does. Nothing is written and nothing waits: a pistachio after it pays nothing."""
        reply = self.reply(now, time.perf_counter(), None)
        reply.update(said=f"~{slot}", kind="sound", slot=slot, source="mimic")
        self.note("say", slot=slot, source="mimic", asked=False)
        self.said_log = (self.said_log + [{"slot": slot, "moment": self.moments, "source": "mimic"}])[-20:]
        return reply

    def refused_under(self, said: int, question: int) -> None:
        """It answered a phrase taken for another question on a guess, no pistachio came, and the
        words told showed what the phrase asks: what it said was said to that question about the
        thing in view and went unpaid. The moment is written again under the question now known and
        refused, so the word is passed over when that question is asked of a thing like this one
        (on the guess nothing was refused: what was asked was not known)."""
        self.brain.live({**self.observation(asked=question), "voice": self.code_of(said)})
        self.brain.live(self.observation(), reward=[0.0])

    def told_as(self, word: int, open_question: int | None) -> int | None:
        """The question a word told about the thing in view answers: the one it always answered ("white" says a colour, also
        where the thing's name was asked), else the one still open, else its name (a new word said of a thing names it)."""
        own = self.word_question(self.alias.get(word, word))
        if own is None and self.word_of.get(word) is not None:
            kin = {self.word_question(s) for s, w in self.word_of.items() if w == self.word_of[word]} - {None}
            own = next(iter(kin)) if len(kin) == 1 else None
        return own if own is not None else open_question if open_question is not None else self.naming

    def associate(self, word: int, question: int | None) -> None:
        """The association drive: a word told about the thing in view, under a question (asked in the turn, still
        open, or named by the frame it was heard after), is bound to the thing as its answer to that question with
        no pistachio: the moment is written as if it had said the word for the thing, unasked, and paid ``TOLD``
        (a quarter of a pistachio). Told again it deepens; a record told past 8 tellings is kept for good, one
        told once fades in time; a pistachio for saying it pays 8 at once. A told word then answers by the
        records' own rule (``Brain.say``), for this thing and for things that share what the word stands for. The
        drive is a rule of the host (its strength a constant); what a word stands for, the records learn."""
        if TOLD <= 0.0 or question is None or self.eyes is None:
            return
        self.brain.live({**self.observation(asked=question), "voice": self.code_of(word)[:1]})
        self.brain.live(self.observation(), reward=[TOLD])
        self.note("drive", word=int(word), question=int(question))

    def said_again(self, slot: int, words: list[int]) -> bool:
        """Whether a phrase is one of ``words`` said again: the same phrase, or within ``ALIAS`` of
        one and, lined up in time, never parting from it (``opening``; "red" and "round" part)."""
        mine = self.shape_of(slot)
        for w in words:
            if w == slot:
                return True
            if self.differ(slot, w):
                continue
            other = self.shape_of(w)
            if float(distance(mine, other)) < ALIAS and opening(mine, other)[0] == len(mine):
                return True
        return False

    # --- moments ---------------------------------------------------------------------------------
    def speak(self, obs: dict[str, np.ndarray], now: float, heard: int | None, *, asked: bool,
              context: int | None = None) -> dict[str, Any]:
        """Its turn: what it says for the moment (``Brain.say``), said and heard by itself; or nothing.
        Asked under a phrase no answer was yet paid under, an answer a paid group gives that was
        always asked under one other question takes the phrase for that question, on a guess."""
        t0 = time.perf_counter()
        said = np.asarray(self.brain.say(obs))
        source = self.brain.bound.said_from[0]
        slot = self.slot_of(said) if said.any() else None
        asks = slot is not None and (slot in self.opened or slot in self.buttons or any(slot in self.contexts.get(c, ()) for c in self.answered))
        if asks:  # (a question heard back is no answer)
            slot, source = None, "babble"
        but = self.tried_here(now, context) if asked else set()  # (asked the same again: another word)
        if asked and source == "said" and slot is not None and slot not in but and context in self.answered:
            own = self.word_question(self.alias.get(slot, slot))
            if own is not None and own != context and own in self.answered:
                but = but | {slot}  # (a word that only ever answered another question is no answer to this one)
        name = self.concept_word() if asked and context is not None and context == self.naming else None
        one = lambda w: self.word_of.get(w, -1 - self.alias.get(w, w))
        if name is not None and name not in but and (slot is None or source != "said" or one(slot) != one(name)):
            # asked what it is: the name of the concept it recognises (where its records said another word, the trace keeps both)
            self.note("concept_answers", word=name, records=slot, source=str(source))
            slot, said, source = name, np.asarray(self.code_of(name))[:1], "said"
        best = self.best_word(context, but) if asked and (source != "said" or slot in but) else None
        if best is None and slot in but:
            best = self.try_word(context, but)
        if best is not None:
            slot, said, source = best, np.asarray(self.code_of(best))[:1], "try"
        elif asked and (slot is None or source == "babble" or (source == "heard" and self.asks_or_tells(slot) and slot not in self.told_words
                                                            and slot not in self.stated)):  # (a question heard back is no answer)
            # asked, and nothing answers: it tries a word told under
            tried = self.try_word(context, but)                # the question (however talkative), else what it babbled
            if tried is not None:
                slot, said, source = tried, np.asarray(self.code_of(tried))[:1], "try"
        guessed = (not asked and source == "heard" and slot is not None and slot not in self.contexts
                   and slot not in self.buttons and self.talks())  # talkative, it says the word heard with things like it
        if slot is not None and (asked or source == "said" or guessed):  # unasked, it says only what a paid group answers
            if not asked and source == "said":  # named unasked: as the answer to the question its word was always paid under
                c = self.group_question(said[0])
                if c is not None:
                    obs = {**obs, "asked": self.question_code(c)}
                    self.said_context = c
            if (context is not None and source == "said" and self.guess is None and context not in self.answered
                    and context == next(iter(self.contexts.get(context, [])), None)):
                c = self.group_question(said[0])
                if c is not None and c != context and c in self.answered and c not in self.not_asking.get(context, ()):
                    obs = {**obs, "asked": self.question_code(c)}
                    self.guess, self.said_context = (context, c, self.distance_to(context, c), None), c
            if self.guess is not None:
                self.guess = (*self.guess[:3], slot)
            self.brain.live({**obs, "voice": said[:1]})
            self.waiting, self.unasked, self.said_slot = now, not asked, slot
            self.sure, self.echoed = source == "said" and slot in self.paid_words, False
            self.told_last = None  # it spoke: what the visitor says next answers that
            if self.held is not None:
                self.named_look = self.look  # a look it has spoken in is not named again unasked
        else:
            slot = None
            self.brain.live(obs)
        reply = self.reply(now, t0, heard)
        self.note("say", slot=slot, source=str(source) if slot is not None else None, asked=asked, context=context,
                  said_context=self.said_context if slot is not None else None, guess=self.guess is not None)
        self.stood = np.zeros(0, np.int64)
        if slot is None and asked:
            reply["quiet"] = "no word for this yet"
        if slot is not None:
            reply.update(said=f"~{slot}", kind="sound", slot=slot, source=str(source))
            if source == "said":
                reply["concept"] = self.stood_for(said[0], obs)
            self.said_log = (self.said_log + [{"slot": slot, "moment": self.moments, "source": str(source)}])[-20:]
        return reply

    def stood_for(self, sound: np.ndarray, obs: dict[str, np.ndarray]) -> dict[str, Any]:
        """What an answer said from a paid group stands for: its paid records (marked for the memory's
        view as the ones that stood for it), the eye's fields all of them hold alike, and whether the
        thing in view is new to the word (no record paid for it holds every eye field alike)."""
        bound = self.brain.bound
        n = int(bound.store.count)
        values = np.asarray(bound.store.values[:n])
        v0, v1 = bound.fields["voice"]
        sound = unit(np.asarray(sound, np.float64))
        good = (np.asarray(bound.paid[:n]) > 0) & ~np.asarray(bound.refused[:n])
        paid = [int(i) for i in np.flatnonzero(good)
                if values[i, v0:v1].any() and float(unit(values[i, v0:v1]) @ sound) >= bound.AGREE]
        self.stood = np.asarray(paid, np.int64)
        seen = obs.get("eyes") or {}
        fields = {f.split("/", 1)[1]: span for f, span in bound.fields.items() if f.startswith("eyes/")}

        def alike(x: np.ndarray, y: np.ndarray) -> bool:
            return float(unit(np.asarray(x, np.float64).reshape(-1)) @ unit(np.asarray(y, np.float64).reshape(-1))) >= bound.AGREE

        shared = [name for name, (a, b) in fields.items() if paid and values[paid, a:b].any(axis=1).all()
                  and all(alike(values[i, a:b], values[paid[0], a:b]) for i in paid[1:])]
        told = any(all(name in seen and alike(values[i, a:b], seen[name]) for name, (a, b) in fields.items()) for i in paid)
        return {"slot": self.slot_of(sound), "records": len(paid), "shared": shared, "new_thing": not told}

    def reply(self, now: float, t0: float, heard: int | None) -> dict[str, Any]:
        self.moments += 1
        self.last = now
        return {"said": None, "head": 0, "bearing": self.bearing(), "heard": [] if heard is None else [heard],
                "ms": round((time.perf_counter() - t0) * 1000, 1), "moment": self.moments}

    def bearing(self) -> float:
        """The orienting reflex: the thing held up, else the face."""
        if self.held is not None:
            return float(self.held.get("bearing") or 0.0)
        return float(self.face or 0.0)

    def pay(self, now: float, paid: bool, refused: bool = False, worth: float = 1.0) -> dict[str, Any]:
        """The outcome of what it said: a pistachio pays its record; another word told instead refuses an
        answer (``refused``). No pistachio and nothing told, or the next question, leaves it unjudged: a
        visitor who does not pay has said nothing about it."""
        t0 = time.perf_counter()
        guess, self.guess = self.guess, None
        judged = paid or (refused and not self.unasked)
        if guess is not None and paid:  # the phrase taken for a question on a guess asks it
            self.join(guess[0], guess[1])
        elif guess is not None and judged:  # it does not: not taken for it again
            self.not_asking.setdefault(guess[0], set()).add(guess[1])
        if paid and self.said_context is not None:
            if self.said_context not in self.answered and self.said_context not in (POLAR_YES, POLAR_NO):
                self.learn_opener(self.said_context)
            self.answered.add(self.said_context)
        if paid and self.said_slot is not None:
            self.paid_words.add(self.said_slot)
            if self.said_context is not None and self.said_context == self.naming:
                self.name_thing(self.said_slot)
        self.note("pay", paid=paid, judged=judged, said=self.said_slot, context=self.said_context, unasked=self.unasked,
                  praise=list(self.queue) if paid else [], waited=round(now - (self.waiting or now), 0))
        if paid:
            self.paid_at = now
            if self.queue:  # said while it waited, then a pistachio: praise ("yes, good!"), no turn
                self.praised = (self.praised + self.queue)[-20:]
                self.queue = []
        if judged and (paid or guess is None):
            self.brain.live(self.observation(), reward=[worth * PISTACHIO * (TOLD_FIXED if self.echoed else 1.0) if paid else 0.0])
            gap = self.brain.last_learning or {}  # what came less what it expected, as its brain reckoned it (before the cap it learns under)
            told = float(gap["td_error"]) * (1.0 if gap["dopamine"] >= 0 else -1.0) if "dopamine" in gap else None
            if told is None:  # (a calm brain reckons the gap and learns nothing from it)
                told = float(dict(self.brain._last_arousal or {}).get("error", 0.0)) * (1.0 if paid else -1.0)
            self.dopamine = round(float(told), 3)
        else:  # (unpaid on a guess: what was asked is not known, and nothing is refused)
            self.brain.live(self.observation())
        if self.said_context in (POLAR_YES, POLAR_NO):
            self.unpaid, self.polar_turn = None, None
        elif not paid and not self.unasked and self.said_context is not None:
            self.unpaid = (self.said_context, now, self.look, guess)  # the visitor's next turn may correct it
            if refused and guess is not None and self.said_slot is not None:  # (``reverse`` counts the others)
                key = (self.said_slot, self.said_context, self.look)
                self.unpaid_told[key] = self.unpaid_told.get(key, 0) + 1
            if refused and guess is None and self.said_slot is not None:
                self.reverse(self.said_slot, self.said_context, now)
        if paid:
            self.tried = []
        elif not self.unasked and self.said_slot is not None and self.said_context not in (None, POLAR_YES, POLAR_NO):
            self.tried = (self.tried + [(now, self.said_context, self.said_slot, self.eyes, None if refused else self.sure)])[-40:]
        self.waiting = None
        r = self.reply(now, t0, None)
        r["outcome"] = (1.0 if paid else 0.0) if judged else None
        return r

    # --- the page's moment -----------------------------------------------------------------------
    def code_ahead(self) -> None:
        """An utterance that has been quiet for ``AHEAD`` frames, as the ear would keep it if it ended here, sent to
        be coded now. Where more is said it is sent again, whole (``hear_sound`` compares the samples)."""
        ear = self.hearing
        if not self.coding or not ear.sound or ear.spoiled or ear.quiet < AHEAD:
            return
        parts = ear.sound_pcm[: len(ear.sound) - ear.quiet + 6]
        if not parts or any(c is None for c in parts):
            return
        pcm = np.asarray(np.concatenate(parts), np.float32)
        if len(pcm) < 400 or (self.ahead is not None and len(self.ahead["pcm"]) == len(pcm)):
            return
        self.listen_id += 1
        self.ahead = {"id": self.listen_id, "pcm": pcm, "got": None}
        self.to_listen.append(self.ahead)

    def step(self, meta: dict[str, Any], arrays: dict[str, np.ndarray]) -> dict[str, Any]:
        now = float(meta.get("t", 0.0))
        if meta.get("talk") is not None:
            self.talk = min(1.0, max(0.0, float(meta["talk"])))
        self.playing_question = bool(meta.get("question"))
        self.now, self.coding = now, bool(meta.get("coder"))
        heard = self.hearing.step(
            {"t": now, "reward": 0.0, "voice_ok": False, "mode": None, "hold": True,
             "own_voice": bool(meta.get("own_voice")), "own_level": meta.get("own_level"), "memory_shown": False},
            {"left": self.blank, "right": self.blank, "proprio": np.zeros(22, np.float32),
             "mel": arrays.get("mel", np.zeros(0, np.float32)), "pcm": arrays.get("pcm")})
        got_now = [(got, bool(meta.get("question")), now) for got in heard.get("heard_sounds") or []]
        coded = {int(i): (arrays.get(f"code_{int(i)}"), arrays.get(f"frames_{int(i)}"), arrays.get(f"levels_{int(i)}"))
                 for i in meta.get("coded") or []}
        if self.ahead is not None and self.ahead["id"] in coded:
            self.ahead["got"] = coded[self.ahead["id"]]
        for item in list(self.pending):  # utterances whose codes came, or that waited long enough: kept now
            if item["id"] in coded or item["got"] is not None or now - item["at"] >= LISTEN_MS or not self.coding:
                self.pending.remove(item)
                got = self.keep(item, *(item["got"] or coded.get(item["id"]) or (None, None, None)))
                if got is not None:
                    got_now.append((got, item["question"], item["at"]))
        self.code_ahead()
        kept = []
        for got, question, at in got_now:
            slot = int(got["slot"])
            known = slot in self.codes
            self.code_of(slot)
            if question:  # (heard while a question button plays: that question)
                self.buttons.add(slot)
            if at - self.paid_at <= PRAISE_MS and not question and not self.asks_or_tells(slot):
                self.praised = (self.praised + [slot])[-20:]  # said just after a pistachio ("yes, good!"): praise, no turn
                self.note("praise", slot=slot, after_pay=round(at - self.paid_at, 0))
            else:
                if self.before is not None:
                    self.stated.add(self.before)
                    self.queue.append(self.before)
                    self.before = None
                self.queue.append(slot)
                if self.turner is not None and self.sound_codes.get(slot):
                    code = unit(np.asarray(self.sound_codes[slot][-1][:CODE_WIDTH], np.float64))
                    self.turner.heard = (code, 0.1 if question else self.near_question.get(slot, 0.7), now)
            self.phrase_at = max(self.phrase_at, at)
            kept.append({"slot": slot, "word": None, "forms": [f"~{slot}"], "known": known,
                         "stated": slot in self.stated, "same": self.alias.get(slot)})
        face = meta.get("face") or {}
        self.face = float(face["bearing"]) if face.get("present") else None
        held = meta.get("held")
        if held is None or held.get("hue") is None or not np.all(np.isfinite([held["hue"], *held["shape"], *held["surface"]])):
            self.held, self.eyes, self.look = None, None, None
        else:
            if held.get("look") != self.look:
                self.look, self.look_since = held.get("look"), now
            self.held = held
            self.eyes = balanced({**self.things.rows(readings(held)), "thing": self.concept_row(held)})
        paid = bool(meta.get("pistachio"))
        listening = bool(heard.get("hearing"))
        if paid and self.waiting is None:
            self.note("pistachio", lost=True, since_pay=round(now - self.paid_at, 0))
        replies = []
        if self.verdicts:  # "no", "yes", "good": what its last answer was worth to the visitor
            word, self.verdicts = self.verdicts[-1], []
            if self.waiting is not None and not paid:
                asked, context = not self.unasked, self.said_context
                if self.polar_turn is not None and VERDICTS[word] <= 0:  # ("no" to its yes or no: the other)
                    self.polar_again = (now + AGAIN_TRY_MS, POLAR_NO if self.polar_turn == POLAR_YES else POLAR_YES)
                    asked = False
                    replies.append(self.pay(now, False))
                else:
                    replies.append(self.pay(now, VERDICTS[word] > 0, refused=VERDICTS[word] <= 0, worth=VERDICTS[word]))
                if VERDICTS[word] <= 0 and asked and context is not None:
                    self.retry = (now + AGAIN_TRY_MS, context, self.look)
        asks_now = any(s in self.asking for s in self.queue)  # (a question heard: nothing holds its answer back)
        listening = listening and now - self.phrase_at < HOLD_MS if self.queue else listening
        act = None
        if self.turner is not None:  # (its own brain says when, and what kind of thing to say)
            ear = self.hearing
            act = self.turner.act(now, bool(ear.sound) and ear.quiet <= 3 and not meta.get("own_voice"), self.held is not None,
                                  self.held is not None and self.look != self.named_look and now - self.look_since < NEW_MS)
            if self.queue and act == ACT_QUIET and now - self.phrase_at < LATE_MS:
                asks_now = False  # (it waits)
        if self.polar is not None and now - self.polar[1] > ASKED_MS:
            self.polar = None
        polar_now = self.polar is not None and (act is None or act != ACT_QUIET or now - self.polar[1] >= LATE_MS)
        asks_now = asks_now or polar_now
        if self.waiting is not None:
            spoke = bool(self.queue) and (asks_now or (not listening and not self.pending))
            corrected = spoke and (self.unasked or any(  # asked again, or told another word than it said
                self.asks_or_tells(s) and self.alias.get(s, s) != self.alias.get(self.said_slot, self.said_slot) for s in self.queue))
            praising = bool(self.queue or self.pending) or listening  # another phrase ("yes, good!"): a pistachio may follow it
            if act is not None and act != ACT_QUIET and self.queue:
                asks_now = True
            if (paid or corrected or asks_now or (spoke and now - self.phrase_at >= PRAISE_MS)
                    or (now - self.waiting >= PAY_MS and not praising) or now - self.waiting >= 2 * PAY_MS):
                replies.append(self.pay(now, paid, refused=corrected and not asks_now))
        unseen = bool(meta.get("looking")) and now - self.phrase_at < LOOK_WAIT_MS  # a thing in view, not yet seen
        if self.retry is not None and (self.queue or self.pending or listening or self.look != self.retry[2] or self.waiting is not None):
            self.retry = None  # (more was said, or another thing is shown: that comes first)
        if polar_now and self.waiting is None:
            self.retry = None
            replies.append(self.yes_or_no(now))
        elif self.polar_again is not None and self.waiting is None and now >= self.polar_again[0]:
            replies.append(self.say_polar(now, self.polar_again[1]))
        elif self.retry is not None and now >= self.retry[0]:
            context, self.retry = self.retry[1], None
            self.said_context, self.guess = context, None
            replies.append(self.speak(self.observation(asked=context), now, None, asked=True, context=context))
        elif act is not None and self.queue and self.waiting is None and (act != ACT_QUIET or now - self.phrase_at >= LATE_MS):
            replies.extend(self.take_turn(now, meta, act))
        elif act is not None and act != ACT_QUIET and not self.queue and not self.pending and self.waiting is None and self.held is not None:
            self.named_look = self.look  # unasked: it names the thing, where it knows it
            self.said_context, self.guess = None, None
            replies.append(self.speak(self.observation(), now, None, asked=False))
        elif (self.turner is None and self.queue and not unseen and self.waiting is None
                and (asks_now or (not listening and now - self.phrase_at >= TURN_MS and not self.pending))):
            # the visitor's turn is over (and every phrase of it kept)
            replies.extend(self.visitor_turn(now, meta))
        elif self.queue or self.pending:  # the visitor is still speaking, may go on, or its phrases' codes are being made
            pass
        elif self.waiting is not None:
            if now - self.last >= MOMENT_MS:
                t0 = time.perf_counter()
                self.brain.wait(self.observation())
                replies.append(self.reply(now, t0, None))
        elif (self.turns and self.held is not None and self.look != self.named_look
              and now - self.heard_at >= ANSWER_MS and not listening):
            self.named_look = self.look  # a new look: its habit says whether it calls the thing out
            if self.habit({"eyes": self.eyes}, "look"):
                self.said_context, self.guess = None, None
                replies.append(self.speak(self.observation(), now, None, asked=False))
        elif (self.turner is None and not self.turns and self.held is not None and self.look != self.named_look and now - self.look_since >= LOOK_MS
              and now - self.heard_at >= ANSWER_MS and not listening):
            self.named_look = self.look  # a thing held up steadily: it names it if a paid group answers
            self.said_context, self.guess = None, None
            replies.append(self.speak(self.observation(), now, None, asked=False))
        elif (self.held is not None or self.face is not None) and now - self.last >= MOMENT_MS and not listening:
            t0 = time.perf_counter()
            self.brain.live(self.observation())
            replies.append(self.reply(now, t0, None))
        reply = replies[-1] if replies else None
        said = next((r for r in replies if r.get("said") is not None), None)
        if self.turner is not None and said is not None:
            self.turner.spoke(now + 1000.0 * len(self.voice_of(int(said["slot"]))[0]) / self.voice_of(int(said["slot"]))[1])
        self.buffers = {}
        names = []
        if said is not None:
            pcm, rate = self.voice_of(int(said["slot"]))
            if len(pcm):
                self.buffers["voice_pcm"] = pcm
                names.append("voice_pcm")
                said["rate"] = rate
        listen = []
        for item in self.to_listen:  # utterances for the page to code
            self.buffers[f"listen_{item['id']}"] = item["pcm"]
            names.append(f"listen_{item['id']}")
            listen.append(item["id"])
        self.to_listen = []
        out = {"buffers": names, "replies": replies, "said": said, "kept": kept, "hearing": listening, "listen": listen,
               "waiting": self.waiting is not None, "rest": None,
               "head": None if reply is None else reply["bearing"]}
        out["sees"] = self.sees()
        if self.dopamine is not None:  # (only where a pistachio or a "no" judged what it said)
            out["dopamine"], self.dopamine = self.dopamine, None
        if self.trace:
            out["trace"], self.trace = self.trace, []
        turn_open = bool(self.queue or self.pending or kept) or listening  # (the visitor speaks, or its turn awaits an answer)
        late = False
        if said is not None or (turn_open and (replies or kept)):  # the reply first: what it learned is drawn once the turn is over
            self.drawn_late = True
        elif (replies or self.drawn_late) and not turn_open:
            late, self.drawn_late = self.drawn_late, False
        if self.whole_on:  # (a page that draws the whole brain: every neuron's activity at every step, and no sampled view)
            # each neuron at its strongest in the moments lived since the last step: the ear is at work in one of them only
            felt, self.peaks = self.peaks, None
            self.buffers["whole_act"] = np.array(self.brain.basal_ganglia.state.activation[0] if felt is None else felt, np.float32)
            names.append("whole_act")
            mark = (int(self.brain.bound.store.count), self.paid_at, tuple(int(i) for i in self.stood[:8]))
            if mark != self.whole_seen:
                self.whole_seen = mark
                self.buffers["whole_records"] = self.record_dots()
                names.append("whole_records")
        elif (replies or self.drawn_late or late) and not turn_open and said is None:
            out["activity"] = self.activity()
            out["memory"] = self.memory()
            out["concepts"] = self.concepts()
            out["view"] = self.view()  # (before the map: the map's codes are reads of their own)
            out["map"] = self.atlas(now, exchange=late or any("outcome" in r for r in replies))
            names.extend(k for k in ("view_act", "view_w", "view_replay") if k in self.buffers)
        return out

    # --- what it has learned, for the page -------------------------------------------------------
    def decode(self, name: str, cells: np.ndarray) -> np.ndarray:
        """A field's readings from its cells (each reading's cells weigh their preferred values)."""
        code = self.things.codes[name]
        w = np.asarray(cells, np.float64).reshape(len(code.ranges), code.per)
        s = w.sum(axis=1)
        return (w * code.preferred).sum(axis=1) / np.maximum(s, 1e-9)

    def colour(self, cells: np.ndarray) -> dict[str, Any]:
        a, b, li = self.decode("colour", cells)
        hue, sat = (np.arctan2(b, a) / (2 * np.pi)) % 1.0, float(min(1.0, np.hypot(a, b)))
        r, g, bl = colorsys.hls_to_rgb(hue, float(np.clip(li, 0, 1)), sat)
        return {"hue": round(float(hue), 3), "saturation": round(sat, 3), "lightness": round(float(li), 3),
                "rgb": f"#{int(r * 255):02x}{int(g * 255):02x}{int(bl * 255):02x}"}

    def concepts(self) -> list[dict[str, Any]]:
        """What each paid sound stands for: the fields every record paid for it holds alike (the
        records' rule's group), each decoded; with the question heard where the group shares it."""
        bound = self.brain.bound
        store = bound.store
        n = int(store.count)
        if not n:
            return []
        values = np.asarray(store.values[:n])
        paid = np.asarray(bound.paid[:n])
        v0, v1 = bound.fields["voice"]
        groups: dict[int, list[int]] = {}
        for i in np.flatnonzero(paid > 0):
            slot = self.slot_of(values[i, v0:v1])
            if slot is not None:
                groups.setdefault(slot, []).append(int(i))
        out = []
        for slot, idx in groups.items():
            rows = values[idx]
            shared: dict[str, Any] = {}
            for name in ("eyes/colour", "eyes/shape", "eyes/material", "eyes/size", "eyes/thing", "asked"):
                a, b = bound.fields[name]
                x = rows[:, a:b]
                if not x.any(axis=1).all():
                    continue
                xn = x / np.linalg.norm(x, axis=1, keepdims=True)
                if float((xn @ xn.T).min()) < bound.AGREE:
                    continue
                mean = x.mean(axis=0)
                if name == "eyes/colour":
                    shared["colour"] = self.colour(mean)
                elif name == "eyes/shape":
                    v = self.decode("shape", mean)
                    shared["shape"] = {k: round(float(r), 2) for k, r in zip(SHAPES, v)}
                elif name == "eyes/material":
                    v = self.decode("material", mean)
                    shared["material"] = {k: round(float(r), 2) for k, r in zip(SURFACES, v)}
                elif name == "eyes/size":
                    shared["size_cm"] = round(float(self.decode("size", mean)[0]) * 100, 1)
                elif name == "eyes/thing":
                    shared["thing"] = self.concept_of(mean)
                else:
                    q = self.question_of(mean)
                    if q is not None:
                        shared["asked"] = q
            out.append({"slot": slot, "paid": round(float(paid[idx].sum()), 1), "records": len(idx),
                        "nuts": int(round(float(paid[idx].sum()) / (bound.PAY * PISTACHIO))), "shared": shared})
        out.sort(key=lambda c: -c["paid"])
        return out

    def meanings(self, rows: np.ndarray) -> np.ndarray:
        """What each thing means to it, from rows of the records' layout: with the learned code, the code
        the brain settles to on the thing's eye fields alone (the ear and the voice silent; the code every
        record is found by), at unit length; with the fixed code, the eye fields, each at unit length."""
        bound = self.brain.bound
        spans = [span for f, span in bound.fields.items() if f.startswith("eyes/")]
        rows = np.atleast_2d(np.asarray(rows, np.float64))
        if not self.learned:
            return np.stack([np.concatenate([unit(r[a:b]) for a, b in spans]) for r in rows])
        whole = np.zeros((len(rows), int(self.brain.inputs)))
        for a, b in spans:
            whole[:, a:b] = rows[:, a:b]
        codes = np.asarray(self.brain.observation_code(whole), np.float64)
        return codes / np.maximum(np.linalg.norm(codes, axis=1, keepdims=True), 1e-12)

    def atlas(self, now: float = 0.0, exchange: bool = False) -> dict[str, Any] | None:
        """A map of what things mean to it: each record of a thing in view (the newest ``ATLAS``) placed by
        what it means (``meanings``: the learned code of what it saw) along the two main directions of
        those codes, the ones a pistachio paid marked; each word at the mean of its paid records; the thing
        in view placed on the same map. Laid out again every ``MAP_MS`` and at every pistachio or its absence
        (the code keeps learning), never while the visitor's turn is open; each layout reads the meaning of
        ``ATLAS_STEP`` records at the most (``meant``), so a layout costs a few settles however many records
        there are. Between layouts the thing in view moves on the last one. None before two records of things."""
        bound = self.brain.bound
        n = int(bound.store.count)
        here = None
        if self.eyes is not None:
            here = np.zeros(int(self.brain.inputs))
            for f, (a, b) in bound.fields.items():
                if f.startswith("eyes/"):
                    here[a:b] = np.asarray(self.eyes[f.split("/", 1)[1]], np.float64).reshape(-1)
        if self.laid is not None and not exchange and now - self.laid[0] < MAP_MS:
            out = dict(self.laid[1])
            out.pop("now", None)
            if here is not None and "_axes" in self.laid[1]:
                mid, axes, span = self.laid[1]["_axes"]
                xy = ((self.meanings(here)[0] - mid) @ axes.T) / span
                out["now"] = {"x": round(float(np.clip(xy[0], -1.3, 1.3)), 3), "y": round(float(np.clip(xy[1], -1.3, 1.3)), 3)}
            return {k: v for k, v in out.items() if k != "_axes"}
        if not n:
            return None
        values = np.asarray(bound.store.values[:n])
        v0, v1 = bound.fields["voice"]
        c0, c1 = bound.fields["eyes/colour"]
        alive = ~np.asarray(bound.store.gone[:n]) if bound.store.forget else np.ones(n, bool)
        seen = [int(i) for i in np.flatnonzero(alive & values[:, c0:c1].any(axis=1))][-ATLAS:]
        if len(seen) < 2:
            return None
        paid = (np.asarray(bound.paid[:n]) > 0) & ~np.asarray(bound.refused[:n]) & values[:, v0:v1].any(axis=1)
        seen = self.meant(seen, values)
        if len(seen) < 2:
            return None
        X = np.stack([self.atlas_codes[(i, zlib.crc32(values[i].tobytes()))][0] for i in seen])
        if here is not None:
            X = np.vstack([X, self.meanings(here)])
        mid = X[: len(seen)].mean(axis=0)
        _, _, vt = np.linalg.svd(X[: len(seen)] - mid, full_matrices=False)
        axes = np.vstack([vt[:2], np.zeros((max(0, 2 - len(vt)), X.shape[1]))])
        for k in range(2):  # (each axis's sign fixed, so the map does not flip between layouts)
            if axes[k].any() and axes[k][int(np.argmax(np.abs(axes[k])))] < 0:
                axes[k] = -axes[k]
        xy = (X - mid) @ axes.T
        span = max(float(np.abs(xy[: len(seen)]).max()), 1e-9)
        xy = xy / span
        points, words = [], {}
        for k, i in enumerate(seen):
            point = {"x": round(float(xy[k, 0]), 3), "y": round(float(xy[k, 1]), 3), "rgb": self.colour(values[i, c0:c1])["rgb"]}
            if paid[i]:
                slot = self.slot_of(values[i, v0:v1])
                point["word"] = slot
                words.setdefault(slot, []).append(k)
            points.append(point)
        out: dict[str, Any] = {"points": points, "space": "learned code" if self.learned else "eye fields", "words": [
            {"slot": slot, "x": round(float(xy[ks, 0].mean()), 3), "y": round(float(xy[ks, 1].mean()), 3), "records": len(ks)}
            for slot, ks in words.items() if slot is not None]}
        if here is not None:
            out["now"] = {"x": round(float(np.clip(xy[-1, 0], -1.3, 1.3)), 3), "y": round(float(np.clip(xy[-1, 1], -1.3, 1.3)), 3)}
        self.laid = (now, {**out, "_axes": (mid, axes, span)})
        return out

    def meant(self, seen: list[int], values: np.ndarray) -> list[int]:
        """The records of ``seen`` whose meaning the map holds, after reading at most ``ATLAS_STEP`` of them: those it
        never read first, then those read longest ago (the code keeps learning). A record is known by its place and its
        values (a forgotten record's place written again is another record)."""
        cache = getattr(self, "atlas_codes", None)
        if cache is None:
            cache = self.atlas_codes = {}
        self.atlas_reads = getattr(self, "atlas_reads", 0) + 1
        keys = [(i, zlib.crc32(values[i].tobytes())) for i in seen]
        new = [k for k in keys if k not in cache]
        old = sorted((k for k in keys if k in cache), key=lambda k: cache[k][1])
        todo = (new + old)[:ATLAS_STEP]
        if todo:
            for k, code in zip(todo, self.meanings(values[[i for i, _ in todo]])):
                cache[k] = (code, self.atlas_reads)
        keep = set(keys)
        for k in [k for k in cache if k not in keep]:
            del cache[k]
        return [i for i, k in zip(seen, keys) if k in cache]

    def memory(self) -> dict[str, Any]:
        """The records, for the brain view's memory: each one's colour (where a thing was in view), what
        was heard and said with it, its depth and pay; the newest first, at most 60."""
        bound = self.brain.bound
        store = bound.store
        n = int(store.count)
        values = np.asarray(store.values[:n])
        deep = np.asarray(store.deep[:n])
        paid = np.asarray(bound.paid[:n])
        refused = np.asarray(bound.refused[:n])
        c0, c1 = bound.fields["eyes/colour"]
        e0, e1 = bound.fields["ear"]
        a0, a1 = bound.fields["asked"]
        v0, v1 = bound.fields["voice"]
        out = []
        stood = {int(i) for i in self.stood}
        for i in range(n - 1, max(-1, n - 61), -1):
            v = values[i]
            item: dict[str, Any] = {"depth": round(float(deep[i]), 2), "read": 1.0 if i in stood else 0.0,
                                    "paid": round(float(paid[i]), 1), "refused": bool(refused[i])}
            if v[c0:c1].any():
                c = self.colour(v[c0:c1])
                item.update(hue=round(float(c["hue"] * 2 * np.pi), 3), chroma=c["saturation"], light=c["lightness"])
            asked = self.question_of(v[a0:a1]) if v[a0:a1].any() else None
            heard = self.slot_of(v[e0:e1]) if v[e0:e1].any() else None
            said = self.slot_of(v[v0:v1]) if v[v0:v1].any() else None
            item["heard"] = [f"~{s}" for s in (asked, heard, said) if s is not None]
            if said is not None:
                item["said"] = f"~{said}"
            out.append(item)
        return {"slots": out[::-1], "count": n, "paid": int((paid > 0).sum()), "refused": int(refused.sum())}

    # --- the page's view of the brain ------------------------------------------------------------
    def view_regions(self) -> list[tuple[str, np.ndarray, int]]:
        """The regions the view draws, in ``VIEW``'s order: each its name, its neurons and how many are drawn. The
        senses each their own (``sensory/eyes``, ``sensory/asked``, ``sensory/ear``, ``sensory/voice``: the brain's
        sensory columns of each sense), every cortex module (``module_0`` ...) where ``module_*`` stands."""
        out = []
        for name in VIEW:
            if name == "sensory" and self.populations.get("sensory") is not None and getattr(self.brain, "senses", None):
                idx = self.populations["sensory"]
                for sense, sl in self.brain.senses.items():
                    parts = list(sl.values()) if isinstance(sl, dict) else [sl]
                    cols = np.concatenate([np.arange(len(idx))[p] for p in parts])
                    if len(cols):
                        out.append((f"sensory/{sense}", idx[np.sort(cols)], VIEW_SENSE))
                continue
            names = sorted((n for n in self.populations if n.startswith("module_") and "/" not in n),
                           key=lambda n: int(n.split("_")[1])) if name == "module_*" else [name]
            for n in names:
                idx = self.populations.get(n)
                if idx is not None and len(idx):
                    out.append((n, idx, VIEW_MOST))
        return out

    def view_setup(self) -> None:
        pops, nodes = [], []
        for name, idx, most in self.view_regions():
            pick = idx if len(idx) <= most else idx[np.linspace(0, len(idx) - 1, most).round().astype(int)]
            label = "history/0" if name == "history" else name
            pops.append({"name": label, "start": len(nodes), "count": len(pick), "neurons": len(idx)})
            nodes.extend(int(i) for i in pick)
        self.view_nodes = np.asarray(nodes, np.int64)
        c = self.brain.connectome
        node = np.full(c.n, -1, np.int64)
        node[self.view_nodes] = np.arange(len(nodes))
        pop_of = np.full(len(nodes), -1, np.int64)
        for k, p in enumerate(pops):
            pop_of[p["start"]:p["start"] + p["count"]] = k
        pre, post = np.asarray(c.pre), np.asarray(c.post)
        w = np.asarray(self.brain.brain.weights)
        ok = np.flatnonzero((node[pre] >= 0) & (node[post] >= 0))
        tract = pop_of[node[pre[ok]]] * len(pops) + pop_of[node[post[ok]]]
        rng = np.random.default_rng(11)
        drawn, tracts = [], []
        for t in np.unique(tract):
            members = ok[tract == t]
            total = len(members)
            if total > VIEW_EDGES:
                pool = rng.choice(members, min(total, 8 * VIEW_EDGES), replace=False)
                members = pool[np.argsort(-np.abs(w[pool]))[:VIEW_EDGES]]
            tracts.append({"from": pops[int(t) // len(pops)]["name"], "to": pops[int(t) % len(pops)]["name"],
                           "synapses": int(total), "start": len(drawn), "count": len(members)})
            drawn.extend(int(i) for i in members)
        self.view_synapses = np.asarray(drawn, np.int64)
        self.view_graph = {"populations": pops, "tracts": tracts,
                           "edges": [[int(node[pre[i]]), int(node[post[i]])] for i in drawn],
                           "neurons": int(c.n), "synapses": int(c.synapses)}
        self.view_weights = w.copy()
        self.view_moments = 0
        self.drive: np.ndarray | None = None
        stimulus = self.brain.stimulus

        def recorded(observations: Any, **kw: Any) -> np.ndarray:
            drive = stimulus(observations, **kw)
            self.drive = np.array(drive, copy=True)
            return drive

        self.brain.stimulus = recorded

    def view(self) -> dict[str, Any]:
        act = np.asarray(self.brain.basal_ganglia.state.activation[0], np.float32)
        w = np.asarray(self.brain.brain.weights)
        changed = int(np.count_nonzero(np.abs(w - self.view_weights) > CHANGE))
        self.view_weights = w.copy()
        self.buffers["view_act"] = act[self.view_nodes]
        self.buffers["view_w"] = w[self.view_synapses].astype(np.float32)
        s = self.brain.last_settlement or {}
        out: dict[str, Any] = {"sweeps": int(s.get("steps", 0)), "residual": float(s.get("max_residual", 0.0)),
                               "changed": changed, "change": CHANGE, "moment": self.moments}
        self.view_moments += 1
        if self.drive is not None and self.view_moments % REPLAY_EVERY == 0:
            cfg = self.brain.learner.config
            tol = float(cfg.tolerance)
            settled = self.brain.brain.settle_batch(self.drive, steps=min(200, int(cfg.free_steps)),
                                                    tolerance=tol, trajectory=True)
            frames = np.asarray(settled.trajectory)[:, 0, :][:, self.view_nodes]
            step = max(1, len(frames) // VIEW_FRAMES)
            picked = list(range(0, len(frames), step))
            if picked[-1] != len(frames) - 1:
                picked.append(len(frames) - 1)
            moved = np.abs(np.diff(frames, axis=0)) if len(frames) > 1 else np.zeros((0, frames.shape[1]))
            regions = {}
            for p in self.view_graph["populations"]:
                m = moved[:, p["start"]:p["start"] + p["count"]].max(axis=1) if len(moved) else np.zeros(0)
                late = np.flatnonzero(m > tol)
                regions[p["name"]] = {"movement": [float(f"{v:.3g}") for v in m],
                                      "settled_by": int(late[-1]) + 2 if len(late) else 1}
            self.buffers["view_replay"] = frames[picked].astype(np.float32).reshape(-1)
            out["replay"] = {"frames": len(picked), "sweep_of_frame": picked, "sweeps": len(frames),
                             "tolerance": tol, "regions": regions}
        return out

    def whole(self) -> dict[str, Any]:
        """The whole brain for the page's view, once: every synapse (its two neurons and its weight in eight bits, in an
        order in which any stretch is a fair sample), the neurons' zones (the senses each their own), and the synapses of its memory of paid
        acts (a code cell each, to each act). From then on a step brings every neuron's activity (``whole_act``) and, where they changed, its
        records of moments (``whole_records``: colour, what it was worth, how deep, whether an answer just came from it)."""
        c, w = self.brain.connectome, np.asarray(self.brain.brain.weights, np.float64)
        order = np.random.default_rng(5).permutation(len(w))
        most = float(np.percentile(np.abs(w), 99.5)) or 1.0
        zones = []
        for name, idx in self.populations.items():
            if "/" in name or not len(idx):
                continue
            if name == "sensory" and getattr(self.brain, "senses", None):
                for sense, sl in self.brain.senses.items():
                    parts = list(sl.values()) if isinstance(sl, dict) else [sl]
                    zones.append({"name": f"sensory/{sense}", "start": int(idx[0]) + min(x.start for x in parts), "count": sum(x.stop - x.start for x in parts)})
            else:
                zones.append({"name": name, "start": int(idx[0]), "count": len(idx)})
        store = getattr(self.brain.hippocampus, "consolidated", None)
        self.buffers = {"whole_pre": np.asarray(c.pre)[order].astype(np.uint16), "whole_post": np.asarray(c.post)[order].astype(np.uint16),
                        "whole_w": np.round(127.0 * np.clip(w[order] / most, -1.0, 1.0)).astype(np.int8)}
        if store is not None and len(np.shape(store)) == 2:
            self.buffers["whole_paid"] = np.ascontiguousarray(np.asarray(store, np.float32)).reshape(-1)
        self.buffers["whole_records"] = self.record_dots()
        self.whole_on, self.whole_seen, self.peaks = True, None, None
        for name in ("live", "wait"):  # (a step lives several moments: what it heard, its turn, what it said)
            act = getattr(self.brain, name)
            if not hasattr(act, "felt"):
                def lived(*a: Any, _act: Any = act, **k: Any) -> Any:
                    out = _act(*a, **k)
                    now = np.asarray(self.brain.basal_ganglia.state.activation[0], np.float32)
                    self.peaks = now.copy() if self.peaks is None else np.where(np.abs(now) > np.abs(self.peaks), now, self.peaks)
                    return out
                lived.felt = True  # type: ignore[attr-defined]
                setattr(self.brain, name, lived)
        return {"neurons": int(c.n), "synapses": int(c.synapses), "zones": zones, "acts": 0 if store is None else int(np.shape(store)[-1]),
                "buffers": list(self.buffers)}

    def record_dots(self) -> np.ndarray:
        """Each record of a moment as six bytes: the colour of the thing it holds (grey where it holds none), 0 unpaid, 1 paid, 2 refused,
        how deep it is kept, and whether the last answer came from it."""
        bound = self.brain.bound
        n = int(bound.store.count)
        c0, c1 = bound.fields["eyes/colour"]
        values = np.asarray(bound.store.values[:n])
        for i in range(len(self.whole_rgb), n):
            v = values[i, c0:c1]
            rgb = self.colour(v)["rgb"] if v.any() else "#7a8594"
            self.whole_rgb.append(tuple(int(rgb[k:k + 2], 16) for k in (1, 3, 5)))
        out = np.zeros((n, 6), np.uint8)
        if n:
            out[:, :3] = self.whole_rgb[:n]
            out[:, 3] = np.where(np.asarray(bound.refused[:n]), 2, np.where(np.asarray(bound.paid[:n]) > 0, 1, 0))
            out[:, 4] = np.clip(32.0 * np.log2(1.0 + np.asarray(bound.store.deep[:n])), 0, 255)
            out[self.stood[self.stood < n], 5] = 1
        return out.reshape(-1)

    def activity(self) -> dict[str, list[float]]:
        act = np.asarray(self.brain.basal_ganglia.state.activation[0], np.float64)
        return {n: np.round(act[self.populations[n]][:128], 3).tolist()
                for n in ("association", "prefrontal", "motor") if n in self.populations}

    def handle(self, message: dict[str, Any]) -> dict[str, Any]:
        cmd = message.get("command")
        if cmd == "describe":
            return self.describe()
        if cmd == "whole":
            return self.whole()
        if cmd == "reset":
            return self.reset()
        if cmd == "memory":
            return self.memory()
        if cmd == "concepts":
            return {"concepts": self.concepts()}
        if cmd == "rest":
            return {}
        if cmd == "hearing":  # (for checks: the hearing layer's last sounds, each with why it was kept or not)
            h = self.hearing
            return {"events": h.events, "floor": h.floor, "t": h.t, "saying": h.saying}
        if cmd == "sound":
            slot = int(message.get("slot", -1))
            if not 0 <= slot < self.hearing.mem.records.count:
                return {"pcm": [], "rate": 8000}
            pcm, rate = self.voice_of(slot)
            return {"pcm": np.round(pcm, 4).tolist(), "rate": rate}
        raise ValueError(f"unknown command {cmd!r}")
