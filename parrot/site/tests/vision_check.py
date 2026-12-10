"""Headless check of vision.js: a fake webcam (a video made here from the images in fixtures/vision/) feeds the
module in Chromium, and the readings are checked against what the video shows.

The video loops through four scenes of 8 s each, a visitor's face always on the left of the raw frame:
  0  a red apple held up beside the face
  1  a yellow plantain held up in the same place
  2  nothing held up
  3  a raised open hand with a leaf on its palm (recoloured blue: no COCO class, so the hand is what finds it)
A marker in the frame's bottom right corner (three blocks: one always white, then the scene's number in two bits)
lets the page say which scene each reading was taken in. Scene changes are not counted until the readings have had
1.5 s to follow.

Run: python tests/vision_check.py [--gpu] [--keep DIR] [--headed]
Without --gpu, Chromium's headless shell draws WebGL in software, so the module takes the CPU delegate (as for a
visitor without a usable GPU); with --gpu, the full Chromium uses this machine's GPU and the module the GPU delegate.
It needs the network (MediaPipe from jsDelivr, its models from storage.googleapis.com) and ffmpeg.
"""
from __future__ import annotations

import argparse
import functools
import http.server
import json
import math
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SITE = Path(__file__).resolve().parents[1]
FIX = SITE / "tests" / "fixtures" / "vision"
W, H, FPS, SCENE_S = 640, 480, 30, 8
SCENES = ["apple", "plantain", "nothing", "hand"]
SETTLE_MS = 1500


# --- the fake webcam ------------------------------------------------------------------------------------------

def cut_out(im: Image.Image, thresh: int, seeds) -> Image.Image:
    """The image with the plain backdrop around its subject made transparent: a flood fill from the given points
    (fractions of the size) over colours within `thresh` of the seed, its edge softened."""
    rgb = im.convert("RGB")
    marked = rgb.copy()
    for fx, fy in seeds:
        xy = (min(rgb.width - 1, int(fx * rgb.width)), min(rgb.height - 1, int(fy * rgb.height)))
        ImageDraw.floodfill(marked, xy, (255, 0, 255), thresh=thresh)
    a = np.asarray(marked)
    alpha = np.where((a[..., 0] == 255) & (a[..., 1] == 0) & (a[..., 2] == 255), 0, 255).astype(np.uint8)
    mask = Image.fromarray(alpha).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
    out = rgb.convert("RGBA")
    out.putalpha(mask)
    return out


def blue_leaf(im: Image.Image) -> tuple[Image.Image, float]:
    """The palm photograph with its red leaf turned blue (the skin, less saturated, stays), and the leaf's new hue
    in radians: a thing no COCO class covers, in a colour no skin has."""
    hsv = np.asarray(im.convert("HSV")).astype(np.int32)
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    yy, xx = np.mgrid[:h.shape[0], :h.shape[1]]
    window = (xx >= 205) & (xx < 290) & (yy >= 150) & (yy < 222)     # the leaf on the palm, in the 480 px fixture
    leaf = window & (s > 150) & (v > 60) & ((h < 20) | (h > 240))  # PIL hue: 0..255 for 0..360 degrees
    h = np.where(leaf, (h + 160) % 256, h)                # red (about 0 degrees) to blue (about 225)
    out = Image.fromarray(np.stack([h, s, v], -1).astype(np.uint8), "HSV").convert("RGB")
    rgb = np.asarray(out).astype(np.float64)[leaf].mean(0)
    hue = Image.fromarray(np.uint8(rgb.round()).reshape(1, 1, 3), "RGB").convert("HSV").getpixel((0, 0))[0] / 256 * 2 * math.pi
    return out, hue


def scenes() -> list:
    """Per scene: a function of the frame number within the scene that draws its frame."""
    rng = np.random.default_rng(7)
    yy = np.linspace(0, 1, H)[:, None, None]
    wall = (np.array([206, 200, 190]) * (1 - yy) + np.array([176, 170, 160]) * yy) * np.ones((1, W, 1))
    person = cut_out(Image.open(FIX / "portrait_nasa_hopkins.jpg"), 40, [(0.02, 0.02), (0.98, 0.02), (0.02, 0.5), (0.98, 0.4)])
    person = person.resize((int(person.width * 440 / person.height), 440), Image.LANCZOS)
    apple = cut_out(Image.open(FIX / "apple_evan_amos.jpg"), 28, [(0.01, 0.01), (0.99, 0.01), (0.01, 0.99), (0.99, 0.99)])
    apple = apple.resize((125, int(apple.height * 125 / apple.width)), Image.LANCZOS)
    plantain = cut_out(Image.open(FIX / "plantain_evan_amos.jpg"), 28, [(0.01, 0.01), (0.99, 0.01), (0.01, 0.99), (0.99, 0.99)])
    plantain = plantain.resize((230, int(plantain.height * 230 / plantain.width)), Image.LANCZOS).rotate(28, expand=True, resample=Image.BICUBIC)
    hand, _ = blue_leaf(Image.open(FIX / "leaf_on_palm_makagonova.jpg"))
    hand = hand.crop((50, 0, 345, 319)).resize((220, 238), Image.LANCZOS)

    def base(i: int) -> Image.Image:
        noise = rng.normal(0, 2.0, (H, W, 3))
        im = Image.fromarray(np.clip(wall + noise, 0, 255).astype(np.uint8), "RGB")
        sway = int(round(3 * math.sin(i / 9)))  # a visitor never stands quite still
        im.paste(person, (25 + sway, H - person.height + 30), person)
        return im

    def holding(thing, cx, cy):
        def draw(i):
            im = base(i)
            dx, dy = 4 * math.sin(i / 5.0) + rng.normal(0, 1), 3 * math.cos(i / 7.0) + rng.normal(0, 1)
            x, y = int(cx - thing.width / 2 + dx), int(cy - thing.height / 2 + dy)
            im.paste(thing, (x, y), thing if thing.mode == "RGBA" else None)
            return im
        return draw

    return [holding(apple, 455, 225), holding(plantain, 465, 235), base, holding(hand, 480, 250)]


def mark(im: Image.Image, scene: int) -> Image.Image:
    d = ImageDraw.Draw(im)
    d.rectangle((W - 64, H - 24, W - 1, H - 1), fill=(0, 0, 0))
    for j, on in enumerate([1, scene & 1, (scene >> 1) & 1]):
        x = W - 60 + 20 * j
        d.rectangle((x, H - 20, x + 15, H - 5), fill=(255, 255, 255) if on else (0, 0, 0))
    return im


def make_video(out: Path, frames_dir: Path | None = None) -> Path:
    """The looping fake webcam as MJPEG (Chrome's fake capture plays .mjpeg at 30 frames a second)."""
    ff = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
                           "-i", "-", "-c:v", "mjpeg", "-q:v", "3", "-pix_fmt", "yuvj420p", "-f", "mjpeg", str(out)], stdin=subprocess.PIPE)
    for s, f in enumerate(scenes()):
        for i in range(FPS * SCENE_S):
            im = mark(f(i), s)
            ff.stdin.write(im.tobytes())
            if frames_dir and i == FPS * SCENE_S // 2:
                im.save(frames_dir / f"scene{s}_{SCENES[s]}.png")
    ff.stdin.close()
    if ff.wait():
        raise RuntimeError("ffmpeg failed")
    return out


# --- the page --------------------------------------------------------------------------------------------------

def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def serve(root: Path) -> tuple[http.server.ThreadingHTTPServer, int]:
    port = free_port()
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root))
    handler.log_message = lambda *a, **k: None
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, port


def record(video: Path, port: int, seconds: float, headed: bool, gpu: bool, delegate: str) -> dict:
    from playwright.sync_api import sync_playwright
    args = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", f"--use-file-for-fake-video-capture={video}",
            "--autoplay-policy=no-user-gesture-required", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
    with sync_playwright() as pw:
        # the headless shell draws WebGL in software (SwiftShader), as a browser without a usable GPU does; the full
        # Chromium in its headless mode uses the machine's GPU
        browser = pw.chromium.launch(headless=not headed, args=args, **({"channel": "chromium"} if gpu else {}))
        ctx = browser.new_context(permissions=["camera"])
        page = ctx.new_page()
        console = []
        page.on("console", lambda m: console.append(f"{m.type}: {m.text}"))
        page.on("pageerror", lambda e: console.append(f"pageerror: {e}"))
        page.goto(f"http://127.0.0.1:{port}/tests/vision_page.html?delegate={delegate}")
        t0 = time.time()
        page.wait_for_function("window.started !== undefined", timeout=30000)
        page.wait_for_function("window.startedDone === true", timeout=120000)
        loaded_s = time.time() - t0
        # the first readings, which on a GPU include compiling its shaders, before the recording
        page.wait_for_function("window.vision.stats.heldN > 3 && window.vision.faceN > 3", timeout=60000)
        first_s = time.time() - t0
        status = page.evaluate("JSON.parse(JSON.stringify(window.vision.status))")
        startup_long = page.evaluate("window.longTasks.map(([, d]) => d)")
        page.evaluate("window.log.length = 0; window.longTasks.length = 0")
        page.wait_for_timeout(int(seconds * 1000))
        log = page.evaluate("window.log")
        long_tasks = page.evaluate("window.longTasks")
        stats = page.evaluate("JSON.parse(JSON.stringify(window.vision.stats))")
        crop = page.evaluate("window.cropCheck()")
        colours = page.evaluate("window.colourChecks()")
        gl = page.evaluate("window.glInfo()")
        error = page.evaluate("window.vision.read().error")
        browser.close()
    return {"log": log, "stats": stats, "status": status, "loaded_s": loaded_s, "first_s": first_s, "crop": crop, "colours": colours,
            "gl": gl, "error": error, "console": console, "long_tasks": long_tasks, "startup_long": startup_long}


# --- the verdict ------------------------------------------------------------------------------------------------

def circ(a: float, b: float) -> float:
    d = abs(a - b) % (2 * math.pi)
    return min(d, 2 * math.pi - d)


def frac(rows, f) -> float:
    return sum(1 for r in rows if f(r)) / max(1, len(rows))


def median(xs):
    xs = sorted(x for x in xs if x is not None)
    return xs[len(xs) // 2] if xs else None


def episodes(log: list) -> list:
    """The readings grouped into showings of a scene, in order; each reading with its age in the showing (ms)."""
    eps = []
    for r in log:
        if r["scene"] is None:
            continue
        if not eps or eps[-1]["scene"] != r["scene"]:
            eps.append({"scene": r["scene"], "rows": [], "t0": r["t"]})
        eps[-1]["rows"].append({**r, "age": r["t"] - eps[-1]["t0"]})
    for i, e in enumerate(eps):
        e["partial"] = i == 0  # the recording began inside it
        e["settled"] = [r for r in e["rows"] if r["age"] >= SETTLE_MS]
    return eps


def analyse(rec: dict, leaf_hue: float) -> tuple[list, list]:
    eps = episodes(rec["log"])
    checks, table = [], []

    def check(name, ok, detail=""):
        checks.append((name, bool(ok), detail))

    # each scene over all its showings
    for s, name in enumerate(SCENES):
        rs = [r for e in eps if e["scene"] == s for r in e["settled"]]
        if not rs:
            check(f"{name}: scene seen", False, "no settled samples")
            continue
        on = [r for r in rs if r["held"]["present"]]
        fp, hp = frac(rs, lambda r: r["face"]["present"]), len(on) / len(rs)
        hue = median(r["held"]["hue"] for r in on)
        b, hb = median(r["face"]["bearing"] for r in rs), median(r["held"]["bearing"] for r in on)
        table.append({"scene": name, "samples": len(rs), "face": fp, "bearing": b, "face_m": median(r["face"]["distance"] for r in rs),
                      "held": hp, "hue_deg": None if hue is None else math.degrees(hue), "sat": median(r["held"]["saturation"] for r in on),
                      "light": median(r["held"]["lightness"] for r in on), "steady": frac(rs, lambda r: r["held"]["steady"]),
                      "held_bearing": hb, "width_m": median(r["held"]["width"] for r in on), "dist_m": median(r["held"]["distance"] for r in on),
                      "sources": sorted({r["held"]["source"] for r in on}), "labels": sorted({r["label"] for r in on if r.get("label")})})
        check(f"{name}: face present", fp >= 0.9, f"{fp:.0%} of {len(rs)} samples")
        check(f"{name}: face bearing positive (face on the raw frame's left)", b is not None and b > 0.1, "none" if b is None else f"median {b:.3f} rad")
        if name == "nothing":
            check("nothing: no thing held", hp <= 0.05, f"present in {hp:.0%}")
            continue
        check(f"{name}: thing found", hp >= 0.85, f"present in {hp:.0%}")
        check(f"{name}: steady", frac(rs, lambda r: r["held"]["steady"]) >= 0.6, f"steady in {frac(rs, lambda r: r['held']['steady']):.0%}")
        check(f"{name}: thing's bearing negative (right half of the raw frame)", hb is not None and hb < 0, "none" if hb is None else f"median {hb:.3f} rad")
        deg = "none" if hue is None else f"median {math.degrees(hue):.1f} deg"
        if name == "apple":
            check("apple: hue near red", hue is not None and circ(hue, 0) < math.radians(20), deg)
            sat = median(r["held"]["saturation"] for r in on) or 0
            check("apple: saturated", sat > 0.4, f"median saturation {sat:.2f}")
        if name == "plantain":
            check("plantain: hue yellow", hue is not None and math.radians(35) < hue < math.radians(70), deg)
        if name == "hand":
            by_hand = frac(on, lambda r: r["held"]["source"] == "hand")
            check("hand: found through the hand", by_hand >= 0.8, f"{by_hand:.0%} of its readings")
            check("hand: hue the leaf's blue, not the skin's", hue is not None and circ(hue, leaf_hue) < math.radians(25), f"{deg}; the leaf {math.degrees(leaf_hue):.0f} deg")

    # looks, showing by showing: one new look on each thing, none while it is held or when it goes
    seq, flips, last = [], 0, None
    for e in eps:
        if not e["rows"]:
            continue
        start = last if last is not None else e["rows"][0]["held"]["look"]
        end = e["rows"][-1]["held"]["look"]
        looks = sorted({r["held"]["look"] for r in e["settled"]})
        thing = SCENES[e["scene"]] != "nothing"
        want = (0, 1) if e["partial"] else ((1,) if thing else (0,))
        seq.append(f"{SCENES[e['scene']]}{'*' if e['partial'] else ''}:+{end - start}")
        steady_look = e["partial"] or len(looks) <= 1  # a showing the recording began in may see its look appear
        check(f"looks: {SCENES[e['scene']]} showing {len(seq)} adds {' or '.join(map(str, want))}", end - start in want and steady_look, f"+{end - start}, looks while settled {looks}")
        if thing:
            flips += sum(1 for x, y in zip(e["settled"], e["settled"][1:]) if x["held"]["present"] != y["held"]["present"])
        last = end
    check("held: presence does not flicker while a thing is held", flips <= 2, f"{flips} changes; showings {' '.join(seq)}")
    for c in rec["colours"]:
        check(f"colour: {c['name']}", c["ok"], c["detail"])
    check("crop: a 256 px JPEG data URL", rec["crop"]["ok"], rec["crop"]["detail"])
    return checks, table


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--keep", type=Path, help="keep the video, a frame of each scene and the readings here")
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--delegate", default="auto", choices=["auto", "GPU", "CPU"])
    ap.add_argument("--gpu", action="store_true", help="the full Chromium with this machine's GPU (default: the headless shell, WebGL in software)")
    ap.add_argument("--seconds", type=float, default=SCENE_S * 4 + 10)
    a = ap.parse_args()
    work = Path(tempfile.mkdtemp(prefix="vision_check_"))
    try:
        frames_dir = a.keep
        if frames_dir:
            frames_dir.mkdir(parents=True, exist_ok=True)
        t = time.time()
        video = make_video(work / "webcam.mjpeg", frames_dir)
        print(f"fake webcam: {video.stat().st_size / 1e6:.1f} MB, {len(SCENES) * SCENE_S} s loop, made in {time.time() - t:.1f} s")
        httpd, port = serve(SITE)
        rec = record(video, port, a.seconds, a.headed, a.gpu, a.delegate)
        httpd.shutdown()
        if a.keep:
            shutil.copy(video, a.keep / video.name)
            (a.keep / "readings.json").write_text(json.dumps(rec, indent=1))
        _, leaf_hue = blue_leaf(Image.open(FIX / "leaf_on_palm_makagonova.jpg"))
        checks, table = analyse(rec, leaf_hue)
        st = rec["stats"]
        sl = rec["startup_long"]
        print(f"models loaded in {rec['loaded_s']:.1f} s, first readings after {rec['first_s']:.1f} s; status {json.dumps(rec['status'])}")
        print(f"tasks over 50 ms on the page while loading: {len(sl)}{', the longest ' + format(max(sl), '.0f') + ' ms' if sl else ''}")
        print(f"WebGL renderer: {rec['gl']}")
        if rec["error"]:
            print(f"error: {rec['error']}")
        def f(v, n=2):
            return "-" if v is None else f"{v:.{n}f}"
        print("\nscene     samples  face bearing face_m  held  hue_deg   sat light steady  bearing  dist_m width_m  source (label)")
        for r in table:
            print(f"{r['scene']:<9} {r['samples']:>7} {r['face']:>5.2f} {f(r['bearing'], 3):>7} {f(r['face_m']):>6} {r['held']:>5.2f} {f(r['hue_deg'], 1):>8} {f(r['sat']):>5} {f(r['light']):>5}"
                  f" {r['steady']:>6.2f} {f(r['held_bearing'], 3):>8} {f(r['dist_m']):>7} {f(r['width_m']):>7}  {','.join(r['sources']) or '-'} ({','.join(r['labels'])})")
        lt = [d for _, d in rec["long_tasks"]]
        print(f"\nmain thread: the module's work came to {st['mainMs'] / max(1, st['frames']):.2f} ms a frame over {st['frames']} frames,"
              f" its longest piece {st['mainMaxMs']:.2f} ms; tasks over 50 ms on the page while recording: {len(lt)}{' (' + ', '.join(f'{x:.0f} ms' for x in lt[:8]) + ')' if lt else ''}")
        print(f"face worker: {st['faceMs']:.1f} ms a frame (mean), {st['faceMaxMs']:.1f} ms at most;"
              f" held worker, at most: objects {st['heldMaxMs']['objects']:.1f} ms, hands {st['heldMaxMs']['hands']:.1f} ms, colour {st['heldMaxMs']['colour']:.1f} ms over {st['heldN']} readings")
        print()
        bad = 0
        for name, ok, detail in checks:
            bad += not ok
            print(f"{'PASS' if ok else 'FAIL'}  {name}{'  (' + detail + ')' if detail else ''}")
        if bad:
            print("\nconsole (last 30):\n" + "\n".join(rec["console"][-30:]))
        print(f"\n{len(checks) - bad} of {len(checks)} checks pass")
        return 1 if bad else 0
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
