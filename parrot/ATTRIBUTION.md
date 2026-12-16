# Attribution

Every asset the parrot page ships or loads, with its source, author and licence.

The rule for third-party assets in this folder: CC0 first, CC BY with attribution, and no asset
with an unclear licence. Two groups were generated for this page with paid accounts of the services named, and are
listed apart: the parrot's two bodies and the voices.

## Third-party assets in the folder

### The African Grey calls

| Files | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- |
| `site/pack/calls.json` | ["Psittacus erithacus making some noise"](https://commons.wikimedia.org/wiki/File:Psittacus_erithacus_making_some_noise.ogg), Wikimedia Commons (SHA-1 `536bd991cb9bbfd85febd7315571c848b22253e5`) | Amada44 | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | cut into single calls; each call kept as its own sound (16 kHz) and as the ear's log-mel frames (`site/tools/make_calls.py`) |

### The things, the textures and the light: Poly Haven

All from [Poly Haven](https://polyhaven.com), licensed [CC0 1.0](https://polyhaven.com/license).
`site/assets/CREDITS.json` lists, for each asset, the files fetched with their MD5 and the SHA-256
of each file the page loads (`site/tools/fetch_assets.py` writes it).

| Files | Asset | Authors | Licence |
| --- | --- | --- | --- |
| `site/assets/models/apple.glb` | [Food Apple 01](https://polyhaven.com/a/food_apple_01) | Oliver Harries | CC0 1.0 |
| `site/assets/models/ball.glb` | [Baseball 01](https://polyhaven.com/a/baseball_01) | Rico Cilliers | CC0 1.0 |
| `site/assets/models/cup.glb` | [Tea Set 01](https://polyhaven.com/a/tea_set_01) | James Ray Cock, Jurita Burger, Rico Cilliers | CC0 1.0 |
| `site/assets/models/banana.glb` | [Bananas](https://polyhaven.com/a/bananas) | Alexander Shulha | CC0 1.0 |
| `site/assets/models/duck.glb` | [Rubber Duck Toy](https://polyhaven.com/a/rubber_duck_toy) | Plat251 | CC0 1.0 |
| `site/assets/models/lemon.glb` | [Lemon](https://polyhaven.com/a/lemon) | Kuutti Siitonen | CC0 1.0 |
| `site/assets/models/pear.glb` | [Pears Asian 01](https://polyhaven.com/a/food_pears_asian_01) | Amal Kumar | CC0 1.0 |
| `site/assets/tex/table_*.jpg` | [Wood Table 001](https://polyhaven.com/a/wood_table_001) | Dimitrios Savva, Rico Cilliers | CC0 1.0 |
| `site/assets/tex/floor_*.jpg` | [Wood Floor](https://polyhaven.com/a/wood_floor) | Dimitrios Savva | CC0 1.0 |
| `site/assets/tex/wall_*.jpg` | [Beige Wall 001](https://polyhaven.com/a/beige_wall_001) | Dimitrios Savva, Rico Cilliers | CC0 1.0 |
| `site/assets/tex/bark_*.jpg` | [Bark Brown 02](https://polyhaven.com/a/bark_brown_02) | Rob Tuytel | CC0 1.0 |
| `site/assets/tex/block_*.jpg` | [Plywood](https://polyhaven.com/a/plywood) | Rob Tuytel | CC0 1.0 |
| `site/assets/tex/post_*.jpg` | [Oak Veneer 01](https://polyhaven.com/a/oak_veneer_01) | Jenelle van Heerden | CC0 1.0 |
| `site/assets/room.hdr` | [Lebombo](https://polyhaven.com/a/lebombo) | Greg Zaal | CC0 1.0 |

The key, the block's shape, the green ball, the perch, the table and the pistachio are drawn by
the page's own code (`site/scene.js`, `site/pistachio.js`); they have no model file.

### Vendored code

| Files | Source | Author | Licence |
| --- | --- | --- | --- |
| `site/vendor/three/three.module.min.js` and `site/vendor/three/jsm/` (`OrbitControls.js`, `GLTFLoader.js`, `RGBELoader.js`, `BufferGeometryUtils.js`) | [three.js](https://github.com/mrdoob/three.js) r160 | the three.js authors | MIT (`site/vendor/three/LICENSE`) |
| `site/pack/cadence_net-0.101.0-py3-none-any.whl` | [Cadence](https://github.com/muellerberndt/cadence) 0.101.0, the release on PyPI | Bernhard Mueller | GPL-3.0 (the licence text is inside the wheel) |
| `site/pack/py/parrotbrain/meaning/`, `parrot/`, `words/` | [Cadence](https://github.com/muellerberndt/cadence), its branches `lane-0100-meaning` and `lane-0100-parrot` | Bernhard Mueller | GPL-3.0 |
| `site/pack-v1/cadence_net-0.110.0-py3-none-any.whl`, `site/pack-v1/cadence_kernel.wasm` | [Cadence](https://github.com/muellerberndt/cadence) 0.110.0, the release | Bernhard Mueller | GPL-3.0 (the licence text is inside the wheel) |

### What Parrot 1.0 was schooled on

`site/pack-v1/live/CREDITS.json` lists every recording its school used, with its text, speaker, author, licence and page.

| What | Source | Author | Licence | Changes |
| --- | --- | --- | --- | --- |
| spoken words (colours, shapes, materials, names of things, yes and no, praise) | [Lingua Libre](https://lingualibre.org) and Wiktionary pronunciation files on [Wikimedia Commons](https://commons.wikimedia.org) | the speakers `CREDITS.json` names | CC0, CC BY-SA 4.0, CC BY-SA 3.0, CC BY 4.0, CC BY 3.0 US or public domain, as `CREDITS.json` says for each | cut to the word, 16 kHz, one loudness; kept as samples and as the codes the page's ear makes of them. A sound made from a CC BY-SA recording stays under that licence |
| spoken sentences, seventy-four | recorded for the parrot | Bernhard Mueller, and a speaker who goes by Chris | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | the same |
| questions asked aloud, in twenty-six voices, and the visitor's voice in `site/tests/fixtures/visit.npz` | generated with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | hexgrad | Apache-2.0 (the model) | the same; six of the voices were held back for tests |
| pictures of things, as the codes the page's eye makes of them (no picture is in the folder) | [COCO](https://cocodataset.org) train2017 | the COCO Consortium; each photo its Flickr author's | annotations CC BY 4.0; each photo under its own Creative Commons licence | cropped to the thing, then reduced to 64 numbers |
| films of things held in a hand, as the same codes | [CORe50](https://vlomonaco.github.io/core50/) | V. Lomonaco and D. Maltoni | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | the same |

`site/soundcode.bin` was fitted on sentences spoken by Kokoro voices in five languages (`site/tools/fit_sound_code.py`), and
`site/objectcode.bin` on the COCO and CORe50 pictures above.

## Generated for this page

### The parrot's two bodies

| Files | Source | Made by | Terms |
| --- | --- | --- | --- |
| `site/looks/realistic.glb`, `site/looks/realistic.rig.json` | made with [Meshy](https://www.meshy.ai) from a generated image of an African Grey (an image, then image to 3D), then fitted to the page's rig by `site/tools/prepare_look.py` | made for this repository with Meshy | output made with Meshy, under Meshy's terms; no Creative Commons licence is attached |
| `site/looks/anime.glb`, `site/looks/anime.rig.json` | an original design, made with Meshy the same way and fitted the same way | made for this repository with Meshy | output made with Meshy, under Meshy's terms; no Creative Commons licence is attached |

### The voices

Voices generated with ElevenLabs for this repository. No Creative Commons licence
is attached; ElevenLabs' terms apply to the output.

| Files | What | How it was made |
| --- | --- | --- |
| `site/voice/words.json` (the sound of each of the woman's records) | a woman's voice says each answer word alone and each question as a spoken sentence | ElevenLabs text to speech (`eleven_multilingual_v2`), the ElevenLabs voice "Jane - Steady, Mature and Clear"; each take then heard by the page's own hearing code (`site/tools/build_words.py`) |
| `site/voice/questions/*.wav`, `site/voice/questions.json` | the listed questions as sound | one of the woman's takes of each question (`site/tools/build_words.py`) |
| `site/voice/words.json` (records of thirty-six other voices) | thirty-six other voices say each question and each answer word once, each take heard once; their records hold the ear's frames, and their audio is not in the folder | ElevenLabs text to speech (`eleven_multilingual_v2`), the ElevenLabs voices "Mark", "Brian", "Hope", "Ranbir", "Adam", "Alice", "Bella", "Bill", "Callum", "Charlie", "Chris", "Daniel", "Eric", "George", "Jessica", "Laura", "Liam", "Lily", "Matilda", "River", "Roger", "Sarah", "Will", "Harry", "Alexandra", "Amanda", "Amy", "Annie K", "Elise", "Jack John", "Jessica Anne Bogart", "Josh", "Kimberly", "Lauren B", "Pamela" and "Zuri" |
| `site/voice/parrot/*.wav` | the parrot's rendering of each answer word | ElevenLabs speech to speech (`eleven_multilingual_sts_v2`) of the woman's word into a parrot voice made with ElevenLabs Voice Design; for some words ElevenLabs text to speech in that voice (each rendering's `how` in `words.json` says which); then pitched, with raised formants and a little rasp, by the build |

Only takes and renderings that Whisper reads as their text are in the folder.

### Test images of the live page's eye

Downscaled copies, in `site/tests/fixtures/vision/`, from which `site/tests/vision_check.py` composes
its fake webcam. `SOURCES.md` there holds the same list.

| File | Source | Author | Licence |
| --- | --- | --- | --- |
| `portrait_nasa_hopkins.jpg` | [Mike Hopkins official portrait 2020 (cropped).jpg](https://commons.wikimedia.org/wiki/File:Mike_Hopkins_official_portrait_2020_(cropped).jpg) | NASA / Norah Moran | Public domain (a work of NASA) |
| `apple_evan_amos.jpg` | [Honeycrisp-Apple.jpg](https://commons.wikimedia.org/wiki/File:Honeycrisp-Apple.jpg) | Evan-Amos | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `plantain_evan_amos.jpg` | [Plantain-Yellow.jpg](https://commons.wikimedia.org/wiki/File:Plantain-Yellow.jpg) | Evan-Amos | Public domain (released by the author) |
| `leaf_on_palm_makagonova.jpg` | [Red Maple Leaf Palm (Unsplash).jpg](https://commons.wikimedia.org/wiki/File:Red_Maple_Leaf_Palm_(Unsplash).jpg) | Ksenia Makagonova | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

## The page's own work

The page's code, the trained brain (`site/pack/trained/`), the hosts (`site/pack/py/`), the test
fixtures (`site/tests/fixtures/dsp_clips.json`, synthetic clips written by
`site/tests/make_dsp_fixtures.py`), the evidence files and the shared demo files
(`cadence-explain.js`, `cadence-explain.css`, `cadence-help.css`, `cadence-palette.js`, from this
repository's `shared/`) are this repository's own.

## Loaded when the page runs, not in the folder

| What | From | Author | Licence |
| --- | --- | --- | --- |
| [Pyodide](https://pyodide.org) (the version `site/pack/manifest.json` names) | jsDelivr | the Pyodide contributors | MPL-2.0 |
| [NumPy](https://numpy.org), as Pyodide's package | jsDelivr | the NumPy developers | BSD-3-Clause |
| IBM Plex Sans, IBM Plex Mono | Google Fonts | IBM Corp. | SIL Open Font License 1.1 |
| Sora | Google Fonts | The Sora Project Authors | SIL Open Font License 1.1 |
| [WavLM base+](https://huggingface.co/microsoft/wavlm-base-plus), Parrot 1.0's ear for sounds, in the ONNX form of [Xenova/wavlm-base-plus](https://huggingface.co/Xenova/wavlm-base-plus) | Hugging Face | Microsoft | MIT |
| [DINOv2 small](https://huggingface.co/facebook/dinov2-small), Parrot 1.0's eye for things, in the ONNX form of [onnx-community/dinov2-small](https://huggingface.co/onnx-community/dinov2-small) | Hugging Face | Meta AI | Apache-2.0 |
| [Transformers.js](https://github.com/huggingface/transformers.js), which runs the two | jsDelivr | Hugging Face | Apache-2.0 |
| [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) 0.10.35, the live page's eye (`site/vision.js`) | jsDelivr | Google LLC | Apache-2.0 |
| MediaPipe's BlazeFace short-range face detector, EfficientDet-Lite0 object detector and hand landmarker models | Google's MediaPipe model store (storage.googleapis.com) | Google LLC | Apache-2.0 |
