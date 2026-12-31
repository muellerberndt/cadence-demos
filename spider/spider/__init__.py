"""A Cadence brain in a physical spider, living one continuing life in a MuJoCo world.

The body (``spider.model``, ``spider.body``), its senses (``spider.senses``), the brain wrapper
(``spider.brain``), the life (``spider.life``), the headless nursery (``spider.nursery``) and the
web server (``spider.server``). CPU only.
"""

import os

# One OpenBLAS thread, before NumPy loads: a brain with a recall memory multiplies matrices large
# enough for OpenBLAS to spread over every core, whose threads then wait busily between calls. A
# reading (2026-12-12, 600 newborn moments with the recall options, 32 cores): 27.3 s and 13.3 s of
# CPU on one thread, 45.3 s and 371.7 s on OpenBLAS's own count. The environment can still set
# another count. Here, in the package, so the server, the nursery and the tests all take it.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

from .body import Spider
from .model import DT, JOINTS, LEGS, MODEL_DIGEST

__all__ = ["DT", "JOINTS", "LEGS", "MODEL_DIGEST", "Spider"]
