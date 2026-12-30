#!/usr/bin/env python3
"""Build Blobby's device art from the vendored VS Code sprites.

The official sheets in assets/blobby are never redrawn. Looks are recolors
using the chatPetColors.ts algorithm, moves are official animations (plus three
sequences built only from official frames), and accessories use the official
atlases and rig. New emotes and accessories follow the chat-pet sprite skill:
8px logical pixels, 4px subdivision only for small effects.

  python tools/gen_blobby_sprites.py            # write main/blobby_sprites.c
  python tools/gen_blobby_sprites.py --preview out.png
"""

from __future__ import annotations

import argparse
import colorsys
import os
import sys
from dataclasses import dataclass, field

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets", "blobby")

BODY, SHADE, SHADOW, EYE = 0x23A8F2, 0x0077B8, 0x004E7C, 0x191A1B
EYE_ALT = 0x212324
CANVAS_W, CANVAS_H = 192, 128
WEAR_OFFSET = 8
DEFAULT_HEAD, DEFAULT_EYE = (48, 32), (56, 56)

# Palette slots 1-4 change with the look; everything else is fixed.
SLOT_BODY, SLOT_SHADE, SLOT_SHADOW, SLOT_EYE = 1, 2, 3, 4


def rgb(v: int) -> tuple[int, int, int]:
    return (v >> 16) & 255, (v >> 8) & 255, v & 255


# ---------------------------------------------------------------- looks

LOOKS = [
    ("Stable", "stable"),
    ("Insiders", "insiders"),
    ("Exploration", 0xFF8C00),
    ("Hotfix", 0xE6536F),
    ("Warning", 0xE6C94D),
    ("All Green", 0x55B85A),
    ("Purple Prose", 0xA277E6),
    ("Rose-Tinted", 0xED83B5),
    ("Light Mode", 0xFFFFFF),
    ("Dark Mode", 0x000000),
    ("Deep Research", 0x3D5AFE),
    ("Hallucination", 0xE91E63),
    ("Deprecated", 0x8D8D8D),
    ("Cold Brew", 0x8D6E63),
    ("Legacy Code", 0xA0A83A),
    ("Latent Space", 0x283593),
    ("Terminal", 0x39D353),
    ("Prompt Cache", 0x00BCD4),
    ("Fuzz Test", 0xFFAB91),
    ("Embeddings", 0x80CBC4),
    ("Sandbox", 0xC5B3FF),
    ("Rewrite in Rust", 0xB7410E),
    ("Fresh Clone", 0xB9F6CA),
    ("Overfit", 0x4A148C),
]


def darken(v: int, f: float) -> int:
    # VS Code Color.darken: HSL lightness -= lightness * f
    r, g, b = (c / 255 for c in rgb(v))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    r, g, b = colorsys.hls_to_rgb(h, l - l * f, s)
    return (round(r * 255) << 16) | (round(g * 255) << 8) | round(b * 255)


def luminance(v: int) -> float:
    def ch(c: int) -> float:
        c = c / 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = rgb(v)
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)


def contrast(a: int, b: int) -> float:
    la, lb = luminance(a), luminance(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def look_colors(look) -> tuple[int, int, int, int]:
    if look == "stable":
        return BODY, SHADE, SHADOW, EYE
    if look == "insiders":
        return 0x24BFA5, 0x009A7C, 0x004538, EYE
    eye = 0xF5F5F5 if contrast(look, EYE_ALT) < 3 else EYE
    return look, darken(look, 0.25), darken(look, 0.5), eye


# ---------------------------------------------------------------- palette


class Palette:
    def __init__(self) -> None:
        self.colors: list[int] = [0, BODY, SHADE, SHADOW, EYE]
        self.alias = {
            BODY: SLOT_BODY, 0x24BFA5: SLOT_BODY,
            SHADE: SLOT_SHADE, 0x009A7C: SLOT_SHADE,
            SHADOW: SLOT_SHADOW, 0x004538: SLOT_SHADOW, 0x006451: SLOT_SHADOW, 0x006652: SLOT_SHADOW,
            EYE: SLOT_EYE, EYE_ALT: SLOT_EYE,
        }

    def index(self, v: int, body_part: bool = True) -> int:
        if body_part and v in self.alias:
            return self.alias[v]
        try:
            return self.colors.index(v, 5)
        except ValueError:
            self.colors.append(v)
            if len(self.colors) > 255:
                raise SystemExit("palette overflow")
            return len(self.colors) - 1


PAL = Palette()


@dataclass
class Img:
    """Indexed image; 0 is transparent."""

    w: int
    h: int
    px: list[int]

    @staticmethod
    def blank(w: int, h: int) -> "Img":
        return Img(w, h, [0] * (w * h))

    def get(self, x: int, y: int) -> int:
        return self.px[y * self.w + x]

    def bbox(self):
        xs = [i % self.w for i, v in enumerate(self.px) if v]
        ys = [i // self.w for i, v in enumerate(self.px) if v]
        if not xs:
            return None
        return min(xs), min(ys), max(xs) + 1, max(ys) + 1

    def crop(self, x0: int, y0: int, x1: int, y1: int) -> "Img":
        return Img(x1 - x0, y1 - y0, [self.get(x, y) for y in range(y0, y1) for x in range(x0, x1)])


def load_indexed(path: str, recolor_body: bool = True) -> Img:
    im = Image.open(path).convert("RGBA")
    px = []
    for r, g, b, a in im.getdata():
        px.append(PAL.index((r << 16) | (g << 8) | b, recolor_body) if a else 0)
    return Img(im.width, im.height, px)


def sheet_frames(name: str, fw: int) -> list[Img]:
    img = load_indexed(os.path.join(ASSETS, name))
    return [img.crop(i * fw, 0, i * fw + fw, img.h) for i in range(img.w // fw)]


def has_baked_face(img: Img) -> bool:
    return any(v == SLOT_EYE for v in img.px)


# ---------------------------------------------------------------- moves


@dataclass
class Frame:
    body: Img
    ms: int
    track: str
    rig: int
    dx: int = 0
    dy: int = 0
    flip: bool = False
    gear: bool = True
    talk: bool = False  # mouth baked in eye color, eyes still come from the emote


@dataclass
class Move:
    name: str
    frames: list[Frame]
    w: int
    h: int


def rig_frame(track: str, i: int):
    """Mirror of chatPetAccessoryRig.ts: (pose, head, eye, mirror_head)."""
    head, eye, pose, mirror = DEFAULT_HEAD, DEFAULT_EYE, "upright", False
    spans = {
        "idle": [(0, 19, DEFAULT_HEAD, DEFAULT_EYE, None), (20, 49, (48, 36), (56, 60), None)],
        "sleep": [(0, 2, DEFAULT_HEAD, (56, 64), "sleeping"), (3, 7, (48, 36), (56, 64), "sleeping")],
        "waking": [(0, 2, (48, 36), (56, 64), "sleeping"), (3, 7, DEFAULT_HEAD, DEFAULT_EYE, "upright")],
        "love": [(0, 3, (48, 36), None, None), (4, 5, DEFAULT_HEAD, None, None)],
        "jump": [(0, 0, DEFAULT_HEAD, (56, 56), None), (1, 1, (48, 48), (56, 64), None),
                 (2, 2, DEFAULT_HEAD, (56, 48), None), (3, 3, DEFAULT_HEAD, (56, 40), None),
                 (4, 4, (48, 56), (56, 64), None), (5, 5, DEFAULT_HEAD, (56, 56), None)],
        "cool": [(0, 1, DEFAULT_HEAD, None, None), (2, 2, (48, 36), None, None), (3, 8, DEFAULT_HEAD, None, None)],
        "sing": [(0, 3, (48, 52), (56, 72), None)],
        "dizzy": [(0, 7, (48, 48), None, None)],
        "falling": [(0, 5, DEFAULT_HEAD, (48, 48), None)],
        "splat": [(0, 0, (48, 72), None, "splat"), (1, 1, (48, 64), None, "splat"),
                  (2, 2, (48, 48), None, "splat"), (3, 3, DEFAULT_HEAD, DEFAULT_EYE, "upright")],
    }.get(track, [])
    for a, b, h, e, p in spans:
        if a <= i <= b:
            head, eye = h, e
            pose = p or pose
    if track in ("sleep", "waking") and pose == "upright" and i <= 2:
        pose = "sleeping"
    if track == "worry" and i == 1:
        mirror = True
    if track in ("love", "cool", "speechless", "worry", "dizzy", "impact"):
        eye = None
    if track == "impact":
        pose = "impact"
    if track in ("love", "dizzy"):
        head = None
    if head is not None:
        head = (head[0], head[1] + WEAR_OFFSET)
    return pose, head, eye, mirror


def build_moves() -> list[Move]:
    S = sheet_frames
    idle = S("buddy-idle-stable-tracking-96.spritesheet.png", 96)
    rend = S("buddy-rendering-stable-tracking-96.spritesheet.png", 96)
    speech = S("buddy-speech-stable-96.spritesheet.png", 96)

    def seq(frames, ms, track, rigs=None, **kw):
        return [Frame(f, m, track, rigs[i] if rigs else i, **kw) for i, (f, m) in enumerate(zip(frames, ms))]

    def official(name, sheet, fw, ms, track):
        frames = S(sheet, fw)
        return Move(name, seq(frames, ms, track), fw, frames[0].h)

    def overlay(a: Img, b: Img) -> Img:
        return Img(a.w, a.h, [q or p for p, q in zip(a.px, b.px)])

    moves = [
        Move("Standby", [Frame(idle[0], 800, "idle", 0), Frame(idle[20], 1200, "idle", 20)], 96, 96),
        Move("Rendering", [Frame(rend[0], 400, "idle", 0), Frame(rend[20], 400, "idle", 20)], 96, 96),
        official("Clap for CI", "buddy-clapping-stable-tracking-96.spritesheet.png", 96,
                 [80, 40, 40, 40, 80, 40, 40, 40, 40, 80, 40, 40, 80], "idle0"),
        official("Vibe Coding", "buddy-typing-stable-96.spritesheet.png", 168, [320, 480], "idle0"),
        official("Diffusing", "buddy-painting-stable-96.spritesheet.png", 192,
                 [240, 160, 180, 220, 180, 160, 240, 320], "idle0"),
        official("Approve All", "buddy-press-button-stable-96.spritesheet.png", 160,
                 [500, 300, 350, 250, 450, 1000], "idle0"),
        official("Gradient Descent", "buddy-falling-stable-96.spritesheet.png", 96,
                 [120, 80, 80, 120, 80, 80], "falling"),
        official("Jump to Def", "buddy-jump-stable-96.spritesheet.png", 96, [70, 80, 90, 160, 100, 100], "jump"),
        official("Flatten", "buddy-splat-stable-96.spritesheet.png", 96, [120, 100, 100, 1200], "splat"),
        official("Cold Start", "buddy-respawn-stable-96.spritesheet.png", 96, [120, 100, 120, 240, 100, 120], "none"),
        official("Upvoted", "buddy-love-stable-96.spritesheet.png", 96, [200, 200, 380, 100, 80, 1980], "love"),
        official("Deal With It", "buddy-cool-stable-96.spritesheet.png", 96,
                 [600, 120, 120, 120, 160, 80, 80, 80, 1640], "cool"),
        official("Text to Speech", "buddy-sing-stable-124.spritesheet.png", 164, [180] * 4, "sing"),
        official("No Comment", "buddy-speechless-stable-96.spritesheet.png", 96, [400, 120, 1000, 120, 1080], "speechless"),
        official("Flaky Test", "buddy-worry-stable-96.spritesheet.png", 96, [600, 600], "worry"),
        official("Infinite Loop", "buddy-dizzy-stable-128.spritesheet.png", 96, [120] * 8, "dizzy"),
        official("Sleep Mode", "buddy-sleep-stable-96.spritesheet.png", 120, [300] * 8, "sleep"),
        official("Wake Word", "buddy-waking-stable-96.spritesheet.png", 120,
                 [160, 100, 80, 90, 90, 90, 100, 1600], "waking"),
        official("Verbose Mode", "buddy-yapping-stable-96.spritesheet.png", 96, [120] * 5, "idle0"),
        Move("Streaming", seq([overlay(idle[0], s) for s in speech], [220, 220, 220, 100, 160, 1180], "idle0"), 96, 96),
    ]
    # Jump into the top of the screen: the official impact sprite hugs the frame top.
    jump = S("buddy-jump-stable-96.spritesheet.png", 96)
    fall = S("buddy-falling-stable-96.spritesheet.png", 96)
    bonk = Frame(load_indexed(os.path.join(ASSETS, "buddy-wall-impact-stable-96.png")), 600, "impact", 0,
                 dy=96 - CANVAS_H)
    moves.append(Move("Context Limit", seq(jump[:4], [70, 80, 90, 120], "jump") + [bonk]
                      + seq(fall, [120, 80, 80, 120, 80, 80], "falling") + [Frame(idle[0], 1200, "idle", 0)], 96, 96))
    # Sequences built only from official frames.
    pace = []
    for step, dx in enumerate([0, 8, 16, 24, 32, 24, 16, 8]):
        pace.append(Frame(idle[0 if step % 2 == 0 else 20], 240, "idle", 0 if step % 2 == 0 else 20,
                          dx=dx - 16, flip=step >= 4))
    moves.append(Move("Waiting on CI", pace, 96, 96))
    moves.append(Move("Code Review", [Frame(idle[0], 1200, "idle", 0), Frame(idle[0], 900, "idle", 0, flip=True),
                                      Frame(idle[20], 400, "idle", 20, flip=True), Frame(idle[0], 900, "idle", 0)], 96, 96))
    fall = S("buddy-falling-stable-96.spritesheet.png", 96)
    splat = S("buddy-splat-stable-96.spritesheet.png", 96)
    seg = seq(fall, [120, 80, 80, 120, 80, 80], "falling") + seq(splat, [160, 300, 100, 1200], "splat")
    moves.append(Move("Segfault", seg, 96, 96))
    for m in moves:
        for i, f in enumerate(m.frames):
            if f.track == "idle0":
                f.track, f.rig = "idle", 0
            if f.track == "none":
                f.gear = False
            if m.name == "Verbose Mode":
                f.talk = True
    assert len(moves) == 24, len(moves)
    return moves


# ---------------------------------------------------------------- emotes
# Grid: 16 x 10 cells of 4px, origin = eye anchor + (-32, -8).
# Default eyes sit at columns 4-5 and 10-11, rows 4-7 (1x2 logical each).

EMOTE_COLS, EMOTE_ROWS = 16, 10
INK = {
    "#": SLOT_EYE, "B": SLOT_BODY, "S": SLOT_SHADE, "D": SLOT_SHADOW,
    "w": 0xFFFFFF, "h": 0xE8F9FF, "r": 0xED1C24, "p": 0xF5A7C5, "m": 0xE56BA0,
    "y": 0xFFBE30, "Y": 0xFFE780, "c": 0x71D3EE, "o": 0xCD9865,
}


class Grid:
    def __init__(self, w: int = EMOTE_COLS, h: int = EMOTE_ROWS) -> None:
        self.w, self.h = w, h
        self.cells = [["."] * w for _ in range(h)]

    def rect(self, c: str, x: int, y: int, w: int = 2, h: int = 2) -> "Grid":
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                self.cells[yy][xx] = c
        return self

    def sprite(self, x: int, y: int, rows: list[str]) -> "Grid":
        for j, row in enumerate(rows):
            for i, c in enumerate(row):
                if c != ".":
                    self.cells[y + j][x + i] = c
        return self

    def eyes(self, dx: int = 0, dy: int = 0, h: int = 4) -> "Grid":
        return self.rect("#", 4 + dx, 4 + dy, 2, h).rect("#", 10 + dx, 4 + dy, 2, h)


HEART = ["rr..rr", "rwrrrr", "rrrrrr", ".rrrr.", "..rr.."]
STAR = ["..yy..", "..yy..", "yyYYyy", "yyYYyy", "..yy..", "..yy.."]
COIN = [".yyyy.", "yYYyyy", "yYoyyy", "yyoyyy", ".yyyy."]


def build_emotes() -> list[tuple[str, Grid, bool]]:
    G = Grid
    e = [
        ("Neutral", G().eyes(), True),
        ("Content", G().rect("#", 2, 6, 4, 2).rect("#", 10, 6, 4, 2), False),
        ("Happy", G().rect("#", 3, 4).rect("#", 1, 5).rect("#", 5, 5)
         .rect("#", 11, 4).rect("#", 9, 5).rect("#", 13, 5), False),
        ("Wink", G().rect("#", 4, 4, 2, 4).rect("#", 9, 6, 4, 2), False),
        ("Heart Eyes", G().sprite(1, 3, HEART).sprite(9, 3, HEART), False),
        ("Starstruck", G().sprite(1, 2, STAR).sprite(9, 2, STAR), False),
        ("Overwhelmed", G().rect("#", 3, 3).rect("#", 5, 5).rect("#", 3, 7)
         .rect("#", 13, 3).rect("#", 11, 5).rect("#", 13, 7), False),
        ("Shook", G().rect("w", 3, 3, 4, 4).rect("#", 4, 4).rect("w", 9, 3, 4, 4).rect("#", 10, 4), False),
        ("Grumpy", G().rect("#", 2, 3, 4, 2).rect("#", 4, 5).rect("#", 9, 3, 4, 2).rect("#", 11, 5), False),
        ("Sparkly", G().eyes().rect("w", 4, 4, 1, 1).rect("w", 10, 4, 1, 1), True),
        ("Sleepy", G().rect("S", 3, 5, 4, 1).rect("S", 9, 5, 4, 1).rect("#", 4, 6).rect("#", 10, 6), False),
        ("Side-Eye", G().rect("S", 5, 3, 3, 1).rect("S", 11, 3, 3, 1).eyes(2, 0), True),
        ("Thinking Hard", G().eyes(1, -2), True),
        ("Crying", G().eyes().rect("c", 4, 8).rect("c", 10, 8).rect("h", 4, 8, 1, 1).rect("h", 10, 8, 1, 1), True),
        ("Blushing", G().eyes().rect("p", 1, 8, 2, 1).rect("p", 13, 8, 2, 1), True),
        ("Determined", G().eyes().rect("#", 2, 1, 2, 1).rect("#", 4, 2, 2, 1)
         .rect("#", 12, 1, 2, 1).rect("#", 10, 2, 2, 1), True),
        ("Token Eyes", G().sprite(2, 3, COIN).sprite(8, 3, COIN), False),
        ("Smile", G().eyes().rect("#", 6, 8, 1, 1).rect("#", 9, 8, 1, 1).rect("#", 7, 9, 2, 1), True),
        ("Gasp", G().eyes().rect("#", 7, 8), True),
        ("Unimpressed", G().rect("#", 3, 5, 4, 1).rect("#", 9, 5, 4, 1).rect("#", 4, 6).rect("#", 10, 6)
         .rect("#", 7, 9, 2, 1), False),
        ("Glitched", G().rect("c", 3, 3, 1, 4).rect("m", 6, 5, 1, 4).eyes()
         .rect("c", 9, 3, 1, 4).rect("m", 12, 5, 1, 4), True),
        ("Squint", G().rect("#", 3, 2).rect("#", 5, 4).rect("#", 3, 6).rect("#", 9, 6, 5, 2), False),
        ("Burnout", G().eyes(0, 1, 3).rect("D", 3, 8, 4, 1).rect("D", 9, 8, 4, 1), True),
        ("Overclocked", G().rect("r", 4, 4, 2, 4).rect("r", 10, 4, 2, 4)
         .rect("Y", 4, 4, 1, 1).rect("Y", 10, 4, 1, 1), True),
    ]
    assert len(e) == 24
    return e


def blink(g: Grid) -> Grid:
    out = Grid()
    out.cells = [row[:] for row in g.cells]
    for y in range(EMOTE_ROWS):
        for x in range(EMOTE_COLS):
            if out.cells[y][x] in "#rw" and y < 6:
                out.cells[y][x] = "."
    return out


def grid_img(g: Grid, scale: int = 4) -> Img:
    img = Img.blank(g.w * scale, g.h * scale)
    for y, row in enumerate(g.cells):
        for x, c in enumerate(row):
            if c == ".":
                continue
            v = INK[c]
            idx = v if v < 8 else PAL.index(v, body_part=False)
            for yy in range(scale):
                for xx in range(scale):
                    img.px[(y * scale + yy) * img.w + x * scale + xx] = idx
    return img


# ---------------------------------------------------------------- gear


@dataclass
class Gear:
    name: str
    covers: bool = True
    cells: dict = field(default_factory=dict)  # (pose, layer) -> Img (96x96, wide-atlas coords)
    eye: Img | None = None  # emote-grid coordinates
    eye_mirrors: bool = True


OFFICIAL_GEAR = [
    ("Cowboy Hat", "cowboy-hat"), ("Baseball Cap", "baseball-cap"), ("Hard Hat", "construction-hard-hat"),
    ("Crown", "crown"), ("Propeller Hat", "propeller-hat"), ("Top Hat & Monocle", "grand-top-hat-monocle"),
    ("Firefighter Helmet", "firefighter-helmet"), ("Dark Sailor Hat", "dark-sailor-hat"),
    ("Chef Hat", "white-chef-hat"), ("Bamboo Hat", "bamboo-hat"), ("Straw Hat", "straw-hat"),
    ("Pink Party Hat", "pink-party-hat"), ("Wizard Hat", "wizard-hat"), ("Light Sailor Hat", "sailor-hat"),
    ("Spinner Hat", "full-size-spinner-hat"), ("Leaning Party Hat", "leaning-party-hat"),
    ("Artist Beret", "artist-beret"),
]
POSES = ["upright", "sleeping", "impact", "splat"]
PIVOT = {"upright": (48, 40), "sleeping": (48, 40), "airborne": (48, 40), "impact": (48, 40), "splat": (48, 80)}
GEAR_INK = {
    "k": 0x383B3D, "K": 0x55595E, "g": 0x70777D, "G": 0x889096, "a": 0xE56BA0, "Y": 0xFFE780,
    "y": 0xFFBE30, "O": 0xFF921F, "e": 0x191A1B, "c": 0x71D3EE, "h": 0xE8F9FF, "w": 0xFFFFFF,
    "t": 0xFFCD0F, "b": 0x0A0B0C, "l": 0x669ABF,
}


def gear_from_rows(rows: list[str], scale: int) -> Img:
    img = Img.blank(96, 96)
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if c == ".":
                continue
            idx = PAL.index(GEAR_INK[c], body_part=False)
            for yy in range(scale):
                for xx in range(scale):
                    img.px[(y * scale + yy) * 96 + x * scale + xx] = idx
    return img


def eye_from_rows(rows: list[str]) -> Img:
    g = Grid()
    img = Img.blank(EMOTE_COLS * 4, EMOTE_ROWS * 4)
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if c == ".":
                continue
            idx = PAL.index(GEAR_INK[c], body_part=False)
            for yy in range(4):
                for xx in range(4):
                    img.px[(y * 4 + yy) * img.w + x * 4 + xx] = idx
    return img


NEW_GEAR = {
    # 8px logical rows in wide-atlas coordinates (upright pivot 48,40).
    "Headphones": (False, [
        "............",
        "............",
        "...kkkkkk...",
        "..k......k..",
        "..k......k..",
        ".gg......gg.",
        ".ga......ag.",
        ".gg......gg.",
    ]),
    "Rubber Duck": (True, [
        "............",
        "......YY....",
        "......YeO...",
        "...Y..YY....",
        "...YYYYYY...",
        "....yyyyy...",
    ]),
    "Halo": (True, [
        "...yYYYYy...",
        "..Y......Y..",
        "...yYYYYy...",
    ]),
    "Grad Cap": (True, [
        "............",
        "............",
        "kkkkkkkkkkkk",
        "..KkkkkkkKt.",
        "...kkkkkk.t.",
        "..........t.",
    ]),
    "Pilot Goggles": (False, [
        "............",
        "............",
        "............",
        "..kkkkkkkk..",
        "..kchkkchk..",
        "..kcckkcck..",
    ]),
}
NEW_EYE_GEAR = {
    # 4px rows on the emote grid.
    "Shades": [
        "................",
        "................",
        "................",
        "..bbbbbbbbbbbbb.",
        "..bbbbbbbbbbbbb.",
        "..bblbbb.bblbbb.",
        "..bbbbbb.bbbbbb.",
        "...bbbb...bbbb..",
    ],
    "Nerd Glasses": [
        "................",
        "................",
        "..kkkkkk.kkkkkk.",
        "..k....k.k....k.",
        "..k....kkk....k.",
        "..k....k.k....k.",
        "..k....k.k....k.",
        "..kkkkkk.kkkkkk.",
    ],
}


def build_gear() -> list[Gear]:
    gear: list[Gear] = []
    for label, atlas in OFFICIAL_GEAR:
        img = load_indexed(os.path.join(ASSETS, "accessories", atlas + ".png"), recolor_body=False)
        g = Gear(label)
        for col, pose in enumerate(POSES):
            for row, layer in enumerate(["back", "front"]):
                cell = img.crop(col * 96, row * 96, col * 96 + 96, row * 96 + 96)
                if cell.bbox():
                    g.cells[(pose, layer)] = cell
        eye = img.crop(0, 192, 96, 288)
        if eye.bbox():
            # Official eye cell is drawn at the right-eye anchor; shift to emote grid origin (-32, -8).
            shifted = Img.blank(EMOTE_COLS * 4, EMOTE_ROWS * 4)
            for y in range(shifted.h):
                for x in range(shifted.w):
                    sx, sy = x - 32, y - 8
                    if 0 <= sx < 96 and 0 <= sy < 96:
                        shifted.px[y * shifted.w + x] = eye.get(sx, sy)
            g.eye = shifted
            g.eye_mirrors = atlas != "grand-top-hat-monocle"
        gear.append(g)
    for label, (covers, rows) in NEW_GEAR.items():
        g = Gear(label, covers)
        g.cells[("upright", "front")] = gear_from_rows(rows, 8)
        gear.append(g)
    for label, rows in NEW_EYE_GEAR.items():
        g = Gear(label, False)
        g.eye = eye_from_rows(rows)
        gear.append(g)
    order = [18, 0, 17, 1, 2, 19, 3, 4, 20, 5, 6, 21, 7, 8, 22, 9, 10, 23, 11, 12, 13, 14, 15, 16]
    gear = [gear[i] for i in order]
    assert len(gear) == 24
    return gear


# ---------------------------------------------------------------- compositor (mirrors the C renderer)


def blit(dst: Img, src: Img, ox: int, oy: int, flip: bool = False, under: bool = False) -> None:
    for y in range(src.h):
        ty = oy + y
        if not 0 <= ty < dst.h:
            continue
        for x in range(src.w):
            v = src.px[y * src.w + (src.w - 1 - x if flip else x)]
            tx = ox + x
            if not v or not 0 <= tx < dst.w:
                continue
            i = ty * dst.w + tx
            if under and dst.px[i]:
                continue
            dst.px[i] = v


def compose(move: Move, fi: int, emote, gear: Gear | None, facing_left: bool = False, blinking: bool = False) -> Img:
    f = move.frames[fi]
    fw, fh = move.w, f.body.h
    frame = Img.blank(fw, fh)
    flip = f.flip != facing_left
    pose, head, eye, mirror_head = rig_frame(f.track, f.rig)
    if fh != 96 and f.track not in ("sing", "dizzy"):
        pass
    blit(frame, f.body, 0, 0)
    face_ok = emote is not None and f.gear and (f.talk or not has_baked_face(f.body))
    if face_ok and (eye is not None or f.track == "love"):
        anchor = eye or ((56, 60) if f.rig <= 3 else DEFAULT_EYE)
        grid = blink(emote[1]) if blinking and emote[2] else emote[1]
        blit(frame, grid_img(grid), anchor[0] - 32, anchor[1] - 8)
    if gear and f.gear:
        cells = head_cells(gear, pose)
        if head is not None and cells:
            back, front, (px, py) = cells
            ox, oy = head[0] - px, head[1] - py
            if gear.covers:
                if pose == "impact":
                    clear = (16, 24, 64, 8)
                else:
                    clear = (head[0] - 32, head[1] - 48, 64, 40)
                for y in range(max(0, clear[1]), min(fh, clear[1] + clear[3])):
                    for x in range(max(0, clear[0]), min(fw, clear[0] + clear[2])):
                        frame.px[y * fw + x] = 0
            hx = fw - 96 - ox if mirror_head else ox
            if back:
                blit(frame, back, hx, oy, flip=mirror_head, under=True)
            if front:
                blit(frame, front, hx, oy, flip=mirror_head)
        if gear.eye is not None and eye is not None:
            if flip and not gear.eye_mirrors:
                # Official: a non-mirroring eye cell stays unflipped and moves to the mirrored right eye.
                pre = Img.blank(fw, fh)
                blit(pre, gear.eye, eye[0] - 16 + fw - 96 - 32, eye[1] - 8)
                pre = Img(fw, fh, [pre.px[y * fw + (fw - 1 - x)] for y in range(fh) for x in range(fw)])
                blit(frame, pre, 0, 0)
            else:
                blit(frame, gear.eye, eye[0] - 32, eye[1] - 8)
    if flip:
        frame = Img(fw, fh, [frame.px[y * fw + (fw - 1 - x)] for y in range(fh) for x in range(fw)])
    canvas = Img.blank(CANVAS_W, CANVAS_H)
    blit(canvas, frame, (CANVAS_W - fw) // 2 + f.dx, CANVAS_H - fh + f.dy)
    return canvas


def head_cells(gear: Gear, pose: str):
    """(back, front, pivot) for a pose. Official atlases have every pose; new
    items reuse their upright art and sit out the ceiling bonk."""
    if any(k[0] == pose for k in gear.cells):
        return gear.cells.get((pose, "back")), gear.cells.get((pose, "front")), PIVOT[pose]
    if pose == "impact" or not gear.cells:
        return None
    return gear.cells.get(("upright", "back")), gear.cells.get(("upright", "front")), PIVOT["upright"]


def to_pil(img: Img, look, bg=(25, 47, 68)) -> Image.Image:
    body, shade, shadow, eye = look_colors(look)
    pal = PAL.colors[:]
    pal[1:5] = [body, shade, shadow, eye]
    out = Image.new("RGB", (img.w, img.h), bg)
    out.putdata([rgb(pal[v]) if v else bg for v in img.px])
    return out


# ---------------------------------------------------------------- preview


def preview(path: str) -> None:
    moves, emotes, gear = build_moves(), build_emotes(), build_gear()
    stable = "stable"
    tiles: list[tuple[str, list[tuple[str, Image.Image]]]] = []
    tiles.append(("Looks", [(n, to_pil(compose(moves[0], 0, emotes[0], None), c)) for n, c in LOOKS]))
    tiles.append(("Emotes (on Standby)", [(n, to_pil(compose(moves[0], 0, (n, g, b), None), stable)) for n, g, b in emotes]))
    tiles.append(("Accessories (on Standby)", [(g.name, to_pil(compose(moves[0], 0, emotes[0], g), stable)) for g in gear]))
    move_tiles = []
    for m in moves:
        key = {"Clap for CI": 4, "Vibe Coding": 1, "Diffusing": 3, "Approve All": 5, "Gradient Descent": 2,
               "Jump to Def": 3, "Flatten": 1, "Cold Start": 3, "Upvoted": 5, "Deal With It": 8,
               "Text to Speech": 0, "No Comment": 0, "Flaky Test": 1, "Infinite Loop": 2, "Sleep Mode": 3,
               "Wake Word": 6, "Verbose Mode": 2, "Streaming": 3, "Context Limit": 4, "Waiting on CI": 5,
               "Code Review": 1, "Segfault": 7}.get(m.name, 0)
        move_tiles.append((m.name, to_pil(compose(m, key, emotes[0], None), stable)))
    tiles.append(("Moves (key frame)", move_tiles))
    fit_moves = ["Standby", "Vibe Coding", "Jump to Def", "Sleep Mode", "Text to Speech", "Flatten", "Context Limit", "Flaky Test"]
    fits = []
    for gi, look, em in [(0, "insiders", 2), (1, 0xFF8C00, 13), (4, "stable", 4), (15, 0xA277E6, 7), (22, 0x000000, 17)]:
        for mn in fit_moves:
            m = next(x for x in moves if x.name == mn)
            key = {"Jump to Def": 3, "Sleep Mode": 3, "Flatten": 1, "Flaky Test": 1, "Context Limit": 4}.get(mn, 0)
            fits.append((f"{gear[gi].name} / {mn}", to_pil(compose(m, key, emotes[em], gear[gi], facing_left=mn == "Standby"), look)))
    tiles.append(("Fit check: mixed look + emote + accessory across moves", fits))

    scale, cols = 1, 8
    tw, th = CANVAS_W * scale, CANVAS_H * scale + 14
    height = 0
    for _, ts in tiles:
        height += 24 + ((len(ts) + cols - 1) // cols) * (th + 6)
    sheet = Image.new("RGB", (cols * (tw + 6) + 6, height + 6), (16, 22, 30))
    d = ImageDraw.Draw(sheet)
    y = 6
    for title, ts in tiles:
        d.text((8, y + 6), title, fill=(255, 255, 255))
        y += 24
        for i, (name, im) in enumerate(ts):
            x = 6 + (i % cols) * (tw + 6)
            yy = y + (i // cols) * (th + 6)
            sheet.paste(im.resize((tw, th - 14), Image.NEAREST), (x, yy))
            d.text((x + 2, yy + th - 13), name, fill=(200, 210, 220))
        y += ((len(ts) + cols - 1) // cols) * (th + 6)
    sheet.save(path)
    print(path, sheet.size, "palette", len(PAL.colors))


def frame_at(move: Move, t: int) -> int:
    total = sum(f.ms for f in move.frames)
    t %= total
    for i, f in enumerate(move.frames):
        if t < f.ms:
            return i
        t -= f.ms
    return 0


def animation(path: str, seconds: int = 6) -> None:
    """Every move playing at official timing, each with a different outfit."""
    moves, emotes, gear = build_moves(), build_emotes(), build_gear()
    cols, step = 6, 40
    cache: dict = {}
    frames = []
    for t in range(0, seconds * 1000, step):
        sheet = Image.new("RGB", (cols * 196, 4 * 146), (16, 22, 30))
        d = ImageDraw.Draw(sheet)
        for i, m in enumerate(moves):
            fi = frame_at(m, t)
            blinking = (t // step) % 60 in (0, 1, 2) and i % 3 == 0
            key = (i, fi, blinking)
            if key not in cache:
                g = gear[(i * 5) % 24] if i % 2 else None
                look = LOOKS[(i * 7) % 24][1]
                cache[key] = to_pil(compose(m, fi, emotes[(i * 11) % 24] if i % 2 == 0 else emotes[0], g,
                                            blinking=blinking), look)
            x, y = (i % cols) * 196 + 2, (i // cols) * 146 + 2
            sheet.paste(cache[key], (x, y))
            d.text((x + 2, y + 130), m.name, fill=(200, 210, 220))
        frames.append(sheet)
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=step, loop=0, optimize=True)
    print(path, len(frames))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview")
    ap.add_argument("--gif")
    args = ap.parse_args()
    if args.gif:
        animation(args.gif)
    if args.preview:
        preview(args.preview)
    if args.gif or args.preview:
        return 0
    emit(os.path.join(ROOT, "main", "blobby_sprites.c"))
    return 0


# ---------------------------------------------------------------- C output

NONE = 0xFFFF
F_FLIP, F_GEAR, F_FACE, F_MIRROR_HEAD, F_HEAD, F_EYE = 1, 2, 4, 8, 16, 32
G_COVERS, G_EYE_MIRRORS = 1, 2
POSE_INDEX = {"upright": 0, "sleeping": 1, "airborne": 0, "impact": 2, "splat": 3}


def rgb565(v: int) -> int:
    r, g, b = rgb(v)
    return ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)


class Encoder:
    def __init__(self) -> None:
        self.data = bytearray()
        self.imgs: list[tuple[int, int, int, int, int, int]] = []
        self.seen: dict[bytes, int] = {}

    def add(self, img: Img | None) -> int:
        if img is None or img.bbox() is None:
            return NONE
        key = bytes([img.w & 255, img.h & 255]) + bytes(img.px)
        if key in self.seen:
            return self.seen[key]
        bx0, by0, bx1, by1 = img.bbox()
        for g in (8, 4, 2, 1):
            x0, y0 = bx0 // g * g, by0 // g * g
            w, h = -(-(bx1 - x0) // g), -(-(by1 - y0) // g)

            def at(x: int, y: int) -> int:
                return img.get(x, y) if x < img.w and y < img.h else 0

            cells, ok = [], True
            for cy in range(h):
                for cx in range(w):
                    v = at(x0 + cx * g, y0 + cy * g)
                    if any(at(x0 + cx * g + i, y0 + cy * g + j) != v for j in range(g) for i in range(g)):
                        ok = False
                        break
                    cells.append(v)
                if not ok:
                    break
            if ok:
                break
        assert w < 256 and h < 256 and x0 < 256 and y0 < 256
        offset = len(self.data)
        i = 0
        while i < len(cells):
            run = 1
            while i + run < len(cells) and cells[i + run] == cells[i] and run < 255:
                run += 1
            self.data += bytes([run, cells[i]])
            i += run
        self.imgs.append((x0, y0, w, h, g, offset))
        self.seen[key] = len(self.imgs) - 1
        return len(self.imgs) - 1


def emit(path: str) -> None:
    moves, emotes, gear = build_moves(), build_emotes(), build_gear()
    enc = Encoder()
    frames, move_rows = [], []
    for m in moves:
        first = len(frames)
        for f in m.frames:
            pose, head, eye, mirror = rig_frame(f.track, f.rig)
            face = f.gear and (f.talk or not has_baked_face(f.body)) and (eye is not None or f.track == "love")
            fx, fy = eye or ((56, 60) if f.rig <= 3 else DEFAULT_EYE)
            flags = (F_FLIP if f.flip else 0) | (F_GEAR if f.gear else 0) | (F_FACE if face else 0) \
                | (F_MIRROR_HEAD if mirror else 0) | (F_HEAD if head else 0) | (F_EYE if eye else 0)
            hx, hy = head or (0, 0)
            ex, ey = eye or (0, 0)
            assert 40 <= f.ms <= 65535
            frames.append((enc.add(f.body), f.ms, f.dx, f.dy, flags, POSE_INDEX[pose], hx, hy, ex, ey, fx, fy))
        move_rows.append((m.w, m.frames[0].body.h, first, len(m.frames)))
    emote_rows = []
    for _, grid, blinkable in emotes:
        normal = enc.add(grid_img(grid))
        emote_rows.append((normal, enc.add(grid_img(blink(grid))) if blinkable else normal))
    gear_rows = []
    for g in gear:
        back, front, pivots = [], [], []
        for pose in POSES:
            cells = head_cells(g, pose)
            back.append(enc.add(cells[0]) if cells else NONE)
            front.append(enc.add(cells[1]) if cells else NONE)
            pivots.append(cells[2] if cells else (0, 0))
        flags = (G_COVERS if g.covers else 0) | (G_EYE_MIRRORS if g.eye_mirrors else 0)
        gear_rows.append((back, front, pivots, enc.add(g.eye), flags))

    def cstr(s: str) -> str:
        return '"' + s.replace('"', '\\"') + '"'

    out = ["/* Generated by tools/gen_blobby_sprites.py from assets/blobby. Do not edit. */",
           '#include "blobby_sprites.h"', ""]
    out.append(f"const uint16_t blobby_palette[{len(PAL.colors)}] = {{")
    out += ["    " + ", ".join(f"0x{rgb565(c):04x}" for c in PAL.colors[i:i + 12]) + ","
            for i in range(0, len(PAL.colors), 12)]
    out.append("};\n")
    out.append("const uint16_t blobby_look_colors[BLOBBY_ITEMS][4] = {")
    for name, look in LOOKS:
        out.append("    { " + ", ".join(f"0x{rgb565(c):04x}" for c in look_colors(look)) + f" }}, /* {name} */")
    out.append("};\n")
    out.append(f"const uint8_t blobby_pixels[{len(enc.data)}] = {{")
    for i in range(0, len(enc.data), 24):
        out.append("    " + ", ".join(str(b) for b in enc.data[i:i + 24]) + ",")
    out.append("};\n")
    out.append(f"const blobby_img_t blobby_imgs[{len(enc.imgs)}] = {{")
    out += [f"    {{ {x}, {y}, {w}, {h}, {g}, {o} }}," for x, y, w, h, g, o in enc.imgs]
    out.append("};\n")
    out.append(f"const blobby_frame_t blobby_frames[{len(frames)}] = {{")
    out += ["    { " + ", ".join(str(v) for v in row) + " }," for row in frames]
    out.append("};\n")
    out.append("const blobby_move_t blobby_moves[BLOBBY_ITEMS] = {")
    out += [f"    {{ {w}, {h}, {first}, {count} }}, /* {m.name} */" for (w, h, first, count), m in zip(move_rows, moves)]
    out.append("};\n")
    out.append("const uint16_t blobby_emotes[BLOBBY_ITEMS][2] = {")
    out += [f"    {{ {a}, {b} }}, /* {e[0]} */" for (a, b), e in zip(emote_rows, emotes)]
    out.append("};\n")
    out.append("const blobby_gear_t blobby_gear[BLOBBY_ITEMS] = {")
    for (back, front, pivots, eye, flags), g in zip(gear_rows, gear):
        out.append("    { { " + ", ".join(map(str, back)) + " }, { " + ", ".join(map(str, front)) + " }, { "
                   + ", ".join(f"{{ {x}, {y} }}" for x, y in pivots) + f" }}, {eye}, {flags} }}, /* {g.name} */")
    out.append("};\n")
    for var, names in [("blobby_look_names", [n for n, _ in LOOKS]), ("blobby_move_names", [m.name for m in moves]),
                       ("blobby_emote_names", [e[0] for e in emotes]), ("blobby_gear_names", [g.name for g in gear])]:
        out.append(f"const char *const {var}[BLOBBY_ITEMS] = {{")
        out += [f"    {cstr(n)}," for n in names]
        out.append("};\n")
    with open(path, "w", newline="\n") as fh:
        fh.write("\n".join(out))
    total = len(enc.data) + len(enc.imgs) * 8 + len(frames) * 16
    print(f"{path}: {len(enc.imgs)} images, {len(frames)} frames, {len(PAL.colors)} colors, ~{total // 1024} KB")


if __name__ == "__main__":
    sys.exit(main())
