#!/usr/bin/env python3
"""Generate Blobby's room scene, props, and HUD icons as LVGL images.

The room is drawn on a 4 px logical grid (60 x 80 cells on the 240 x 320 panel)
to match Blobby, whose official 8 px sprite cells render at half scale. Layers
behind the play area fade toward the room's shadow colour (FOG) so Blobby and
the gameplay signals stay the most saturated things on screen.

Outputs main/blobby_room.c and main/blobby_room.h:
  * the base room (opaque RGB565) with the default decor, day window, unlit lamp;
  * opaque crops of the room for every variant that changes (window at night,
    lit CI lamps, bed and rug decor), so the firmware only swaps rectangles;
  * props with alpha (RGB565A8);
  * Pixelarticons (MIT, assets/icons) as A8 masks that LVGL recolours.

Usage: python3 tools/gen_blobby_room.py [--preview out.png]
"""

import argparse
import os
import random
import sys

from PIL import Image, ImageChops, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICON_DIR = os.path.join(ROOT, "assets", "icons")
W, H, S = 240, 320, 4


def hexc(v):
    return ((v >> 16) & 255, (v >> 8) & 255, v & 255)


def ramp(*hexes):
    return [hexc(h) for h in hexes]


P = {k: hexc(v) for k, v in dict(
    star=0xdfe9ff, moon=0xf5e6a8, cloud=0xffffff, screen=0x1e1e1e,
    c1=0x569cd6, c2=0xce9178, c3=0x6a9955, c4=0xdcdcaa, c5=0xc586c0, c6=0x4ec9b0,
    bowl=0xe6ebf0, bowl_lo=0x9aa5b1, coin=0xffbe30, coin_hi=0xffe780, coin_lo=0xc7851a,
    bug=0xf14c4c, bug_lo=0xa32626, dust=0x8b93a1, dust_lo=0x5f6774, ink=0x0f1722, white=0xffffff,
    gold=0xffcc33, gold_lo=0xb8860b, coffee=0x6b4423, note_y=0xffe066, note_p=0xff9ecb, note_c=0x7fdcff,
    duck=0xffd23f, duck_lo=0xe0a800, beak=0xff8c1a, tub=0xf2f5f8, tub_lo=0xb9c3cd, foot=0xc9a227,
    crate=0xb07a45, crate_lo=0x7a5230, crate_hi=0xd09a5f, chute=0xf14c4c, chute2=0xffffff,
    egg=0xf4efe2, egg_lo=0xd6cdb5, egg_hi=0xffffff, spot=0x2a9df4, crack=0x4a3b2a,
    cookie=0xd4974e, chip_dot=0x6b3f1d, cookie_hi=0xe9b874,
    pizza=0xffcf4a, crust=0xd28a3c, pep=0xd9412b, cpu=0x2f3846, pin=0xc0c8d0,
    bot=0x3a3f47, bot_hi=0x5a616c, led=0x3ac7ff, bubble=0x9cdcfe,
    lamp_g=0x3fb950, lamp_r=0xf85149, lamp_y=0xd29922, nest=0xb0804a, nest_lo=0x825c34,
).items()}

FOG = (17, 25, 40)  # room shadow colour; background layers fade toward it

R = dict(  # light -> deep
    wall=ramp(0x24354d, 0x1e2d42, 0x192638, 0x141f2e),
    panel=ramp(0x2a3c55, 0x223249, 0x1b293c),
    wood=ramp(0xa77350, 0x8c5c3c, 0x744a30, 0x5c3a25, 0x452b1b),
    frame=ramp(0x8a9bb0, 0x66788f, 0x4a5a6e, 0x34404f),
    curtain=ramp(0xe57a6e, 0xc9504f, 0xa13d40, 0x772c33),
    sky_day=ramp(0xbfe6ff, 0x8fd0fb, 0x63b8f5, 0x4a9fe0),
    sky_night=ramp(0x2a3f7a, 0x1d2f63, 0x14224d, 0x0d1736),
    leaf=ramp(0x9be29d, 0x5cbf60, 0x3e9a45, 0x2a6e33),
    pot=ramp(0xe39a63, 0xc9733e, 0xa15a2f, 0x7a4223),
    cork=ramp(0xd9b47a, 0xc29a5e, 0xa47f48, 0x7d5f34),
    metal=ramp(0x5c6370, 0x454b55, 0x30353d, 0x202429),
)
LIGHT_WALL = ramp(0xc9d9db, 0xb5c9d0, 0xa2bac3, 0x8ea9b7)
LIGHT_PANEL = ramp(0x9db6bf, 0x708e9e, 0x608192)
LIGHT_OAK = ramp(0xd0a47c, 0xb58a63, 0xa47b58, 0x926b4b, 0x6c5141)

# Room decor: index 0 is the starter. Warm or neutral rugs keep blue Blobby readable.
BEDS = [
    ("Purple Beanbag", ramp(0xb7a1f0, 0x9478df, 0x7458c2, 0x553e97)),
    ("Mint Beanbag", ramp(0xa8ecd2, 0x6fd1ad, 0x48ad8a, 0x307d64)),
    ("Sunset Beanbag", ramp(0xffc48a, 0xf59a52, 0xd4743a, 0x9e522a)),
    ("Rose Beanbag", ramp(0xf7b3cf, 0xe882ac, 0xc65d8b, 0x924266)),
]
# The canvas Office's own rug (it spreads the furniture and lays this one in the open floor).
SPREAD_RUG = ramp(0x807b90, 0x48475f, 0x575568, 0x646078, 0x38384f)
RUGS = [
    ("Oatmeal Rug", ramp(0xf1e6cc, 0xd8c7a3, 0xc2ae86, 0xa8936b, 0x8a7552)),
    ("Dark Mode Rug", ramp(0x9aa3ae, 0x6c7581, 0x545c67, 0x40464f, 0x2e333a)),
    ("Merge Green Rug", ramp(0xc9e8b8, 0x9fcf88, 0x7fb267, 0x62924c, 0x4a7238)),
    ("Hotfix Rug", ramp(0xf3c0b5, 0xe0907f, 0xc96f5e, 0xa55547, 0x7e3f35)),
]


class Canvas:
    def __init__(self, w=W, h=H, fill=(0, 0, 0, 0)):
        self.im = Image.new("RGBA", (w, h), fill)
        self.d = ImageDraw.Draw(self.im)
        self.depth = 0.0  # 0 = foreground; higher values fade into FOG
        self.ox = 0  # cells the room sits right of the canvas edge on wide canvases
        # Room objects: every pixel drawn after mark(name) also lands in that object's cover mask, so the canvas can
        # layer, stack and highlight each object on its own. Objects in `skip` are left out of the picture entirely.
        self.obj, self.objects, self.skip = None, {}, set()

    def mark(self, name=None):
        self.obj = name
        if name and name not in self.objects:
            mask = Image.new("1", self.im.size)
            self.objects[name] = (mask, ImageDraw.Draw(mask))

    def col(self, c):
        c = P[c] if isinstance(c, str) else c
        k = self.depth
        return tuple(round(a + (b - a) * k) for a, b in zip(c[:3], FOG)) if k else c[:3]

    def box(self, box, fill):
        if self.obj in self.skip:
            return
        self.d.rectangle(box, fill=fill)
        if self.obj:
            self.objects[self.obj][1].rectangle(box, fill=1)

    def r(self, x, y, w, h, c, s=S):
        if w > 0 and h > 0:
            x += self.ox * S // s
            self.box([x * s, y * s, (x + w) * s - 1, (y + h) * s - 1], self.col(c))

    def spr(self, rows, ink, x, y, s=S):
        for j, row in enumerate(rows):
            for i, ch in enumerate(row):
                if ch not in ". ":
                    x0 = x + self.ox * S + i * s
                    self.box([x0, y + j * s, x0 + s - 1, y + (j + 1) * s - 1], self.col(ink[ch]))

    def done(self):
        """The picture, carrying its objects in drawing order as (name, cover mask)."""
        self.mark()
        self.im.objects = [(name, mask) for name, (mask, _) in self.objects.items()]
        return self.im


def gradient_rows(c, y0, y1, colors, x0=0, w=60):
    n = y1 - y0
    for i in range(n):
        t = i / max(1, n - 1) * (len(colors) - 1)
        a, b = colors[int(t)], colors[min(len(colors) - 1, int(t) + 1)]
        f = t - int(t)
        c.r(x0, y0 + i, w, 1, tuple(round(x + (y - x) * f) for x, y in zip(a, b)))


# ---------------------------------------------------------------- geometry shared with the firmware
CLOCK = (28, 26)          # 8 x 8 cells
MONITOR = (42, 31, 12, 8)  # screen cells
LAMP = (38, 39)            # 4 x 4 cells
BOWL_COINS = [(6, 70), (8, 69), (10, 70), (7, 71), (9, 71)]
MESS = [(28, 63), (47, 64), (20, 77), (34, 76), (52, 76)]
CROPS = dict(window=(2, 4, 22, 22), lamp=(36, 37, 8, 8), bed=(0, 55, 18, 10), rug=(12, 68, 36, 8),
             wall=(0, 0, 60, 34), floor=(0, 48, 60, 32), plant=(0, 40, 7, 13))

SKIES = {
    "dawn": ramp(0x4f547d, 0x7c638d, 0xbf7c91, 0xebac8b),
    "afternoon": ramp(0x3577a9, 0x4d95c4, 0x6cb2d5, 0x89c2de),
    "dusk": ramp(0x403b70, 0x77556f, 0xc36a64, 0xf5a356),
}
MONITOR_DEPTH = 0.3
CLOCK_DEPTH = 0.38


def first(start, lo, step):
    """The first x >= lo on the grid start + k * step, so wide canvases keep the room's own pattern phase."""
    return start - (start - lo) // step * step


def window_light(draw, o, x0, x1, top, depth, lean, alpha, panes=2):
    """Sunlight on the floor as whole art pixels: pane-shaped rows that step sideways and fade, never a smooth wedge."""
    gap = (x1 - x0) // panes
    for i in range(depth):
        a = round(alpha * (1 - i / depth))
        if a <= 0 or i == depth // 2:  # the transom's shadow crosses the patch once
            continue
        shift = (i * lean) // depth
        for p in range(panes):
            left, right = x0 + p * gap + shift + 1, x0 + (p + 1) * gap + shift - 1
            draw.rectangle([o + left * S, (top + i) * S, o + right * S - 1, (top + i + 1) * S - 1], fill=(255, 240, 200, a))


def woven_mat(c, x, y, w, h, colors):
    thread, hem, center, border, edge = colors
    c.r(x + 1, y + 1, w - 2, h, edge)
    c.r(x, y + 1, w, h - 2, hem)
    c.r(x + 1, y, w - 2, h - 1, border)
    c.r(x + 3, y + 2, w - 6, h - 4, center)
    for i in range(x + 4, x + w - 3, 3):
        c.r(i, y + 1, 1, 1, thread)
        c.r(i, y + h - 2, 1, 1, thread)


def room(night=False, lamp=None, bed=0, rug=0, cols=60, ox=0, extra_floor=0, vignette=True, spread=False, window_pool=True, **colors):
    """The room; `cols` > 60 widens the canvas, continuing wall, wainscot and floor around the room at cell `ox`.

    `spread` is the canvas layout: the beanbag moves to the front corner, a smaller rug lies on the open floor between
    the closet and the desk, and the food bowl stays in the Lounge, so the middle of the floor is left for Blobby.
    The Passport keeps the default layout, which its crops depend on."""
    height = H + extra_floor * S
    c = Canvas(w=cols * S, h=height, fill=FOG + (255,))
    c.ox = ox
    lo, hi = -ox, cols - ox
    wl = colors.get("wall", R["wall"])
    gradient_rows(c, 0, 34, [wl[3], wl[2], wl[1]], lo, cols)
    for y in range(2, 34, 4):
        for x in range(first((y // 4) % 2 * 2, lo, 4), hi, 4):
            c.r(x, y, 1, 1, tuple(v + 6 for v in wl[2]))
    panel = colors.get("panel", R["panel"])
    c.r(lo, 34, cols, 1, panel[0])
    c.r(lo, 35, cols, 11, panel[1])
    for x in range(first(2, lo, 8), hi, 8):
        c.r(x, 36, 6, 9, panel[2])
        c.r(x, 36, 6, 1, panel[0])
    c.depth = 0.38
    fr = R["frame"]
    skyc = R["sky_night"] if night else colors.get("sky_day", R["sky_day"])
    c.r(4, 6, 18, 18, fr[2])
    c.r(4, 6, 18, 1, fr[0])
    c.r(4, 6, 1, 18, fr[1])
    for i, col in enumerate(skyc):
        c.r(5, 7 + i * 4, 16, 4, col)
    if not night:
        c.spr(["..ww...", ".wwwwW.", "wwwwwwWW"], {"w": "cloud", "W": skyc[0]}, 6 * S, 16 * S)
        c.spr([".ww.", "wwwW"], {"w": "cloud", "W": skyc[0]}, 15 * S, 10 * S)
    else:
        c.spr([".mm", "mM.", "mM.", ".mm"], {"m": "moon", "M": (220, 200, 140)}, 15 * S, 9 * S)
        for sx, sy in ((7, 9), (11, 17), (17, 19), (8, 21), (13, 12)):
            c.r(sx * 2, sy * 2, 1, 1, "star", s=2)
    c.r(12, 7, 2, 16, fr[1])
    c.r(13, 7, 1, 16, fr[2])
    c.r(5, 14, 16, 1, fr[1])
    c.r(3, 24, 20, 1, fr[0])
    c.r(3, 25, 20, 1, fr[3])
    cu = colors.get("curtain", R["curtain"])
    for x0, folds in ((2, (0, 1, 2, 1)), (20, (1, 2, 1, 3))):
        for i, k in enumerate(folds):
            c.r(x0 + i, 5, 1, 21, cu[k])
        c.r(x0, 15, 4, 1, cu[3])
    c.r(2, 4, 22, 1, cu[2])
    c.r(2, 5, 22, 1, cu[3])
    w = R["wood"]
    c.r(26, 21, 12, 1, w[1])
    c.r(26, 22, 12, 1, w[3])
    c.r(27, 23, 1, 1, w[4])
    c.r(36, 23, 1, 1, w[4])
    for i, (dark, light) in enumerate(((0xa34c4c, 0xd16969), (0x2f8f80, 0x4ec9b0), (0xa8a86e, 0xdcdcaa), (0x8e5a8c, 0xc586c0))):
        h = 5 - (i % 2)
        c.r(27 + i * 2, 21 - h, 2, h, hexc(light))
        c.r(28 + i * 2, 21 - h, 1, h, hexc(dark))
    c.spr(["gggG", ".gG.", ".gG.", "BBBB"], {"g": "gold", "G": "gold_lo", "B": w[3]}, 34 * S, 17 * S)
    c.mark("clock")  # clock face; the firmware draws the hands from the real time
    c.spr(["..ffff..", ".fwwwwF.", "fwwwwwwF", "fwwwwwwF", "fwwwwwwF", "fwwwwwwF", ".FwwwwF.", "..FFFF.."],
          {"f": colors.get("clock", fr[0]), "F": fr[2], "w": (214, 222, 232)}, CLOCK[0] * S, CLOCK[1] * S)
    c.mark("corkboard")
    ck = R["cork"]
    c.r(41, 6, 16, 12, w[3])
    c.r(41, 6, 16, 1, w[1])
    c.r(42, 7, 14, 10, ck[1])
    c.r(42, 7, 14, 1, ck[2])
    for x, y, col in ((43, 8, "note_y"), (48, 9, "note_c"), (52, 8, "note_p"), (44, 12, "note_p"), (50, 13, "note_y")):
        c.r(x + 1, y + 1, 3, 3, ck[3])
        c.r(x, y, 3, 3, col)
        c.r(x + 1, y, 1, 1, "bug")
    c.mark()
    c.depth = 0.3
    c.r(lo, 46, cols, 1, fr[1])
    c.r(lo, 47, cols, 1, fr[3])
    floor = colors.get("floor", w)
    for row, y in enumerate(range(48, 80 + extra_floor, 4)):
        c.depth = max(0.0, 0.42 - row * 0.06)
        rnd, wide = random.Random(row * 7), random.Random(row * 7 + 1)
        off = 7 if row % 2 else 0
        tones = {x: floor[1 + rnd.randrange(3)] for x in range(off - 14, 60, 14)}
        for x in range(first(off - 14, lo - 13, 14), hi, 14):
            tone = tones[x] if x in tones else floor[1 + wide.randrange(3)]
            x0, span = max(lo, x), min(14, hi - x) if x >= lo else 14 + x - lo
            c.r(x0, y, span, 4, tone)
            c.r(x0, y, span, 1, floor[0] if tone == floor[1] else floor[1])
            if x >= lo:
                c.r(x, y, 1, 4, floor[4])
        c.r(lo, y + 3, cols, 1, floor[4])
    c.depth = 0.0
    sh = Image.new("RGBA", c.im.size)
    sd = ImageDraw.Draw(sh)
    o = ox * S
    sd.rectangle([0, 48 * S, cols * S, 50 * S - 1], fill=FOG + (120,))
    sd.rectangle([0, 50 * S, cols * S, 52 * S - 1], fill=FOG + (50,))
    if not night and window_pool:
        window_light(sd, o, 4, 22, 49, 14, 6, 34)
    sd.rectangle([o + 37 * S, 48 * S, o + 60 * S, 55 * S], fill=FOG + (80,))
    bx, by = (44, 70) if spread else (2, 56)
    sd.ellipse([o + (bx - 1) * S, (by + 4) * S, o + (bx + 15) * S, (by + 8) * S], fill=FOG + (110,))
    sd.ellipse([o, 52 * S, o + 7 * S, 54 * S], fill=FOG + (90,))
    c.im.alpha_composite(sh)
    if spread:
        rg = RUGS[rug][1] if rug else SPREAD_RUG
        woven_mat(c, 27, 66, 26, 10, rg)
    c.mark("computer")  # desk, monitor, mug and status lamp
    c.depth = 0.22
    for y, k in ((43, 0), (44, 1), (45, 2), (46, 3)):
        c.r(37, y, 23, 1, w[k])
    for x in (38, 57):
        c.r(x, 47, 2, 8, w[3])
        c.r(x + 1, 47, 1, 8, w[4])
    mt = R["metal"]
    c.r(41, 30, 14, 11, mt[1])
    c.r(41, 30, 14, 1, mt[0])
    c.r(54, 30, 1, 11, mt[2])
    c.r(*MONITOR, "screen")
    c.r(47, 41, 2, 2, mt[2])
    c.r(45, 42, 6, 1, mt[1])
    c.r(56, 39, 3, 4, (214, 222, 232))
    c.r(58, 39, 1, 4, (160, 170, 182))
    c.r(56, 39, 3, 1, "coffee")
    c.mark()
    c.depth = 0.16
    lf, pt = colors.get("leaf", R["leaf"]), colors.get("pot", R["pot"])
    c.spr(["..b.c..", ".abcbc.", "cabacbd", "bcbcadc", ".dcbcd.", "..dcd.."],
          {"a": lf[0], "b": lf[1], "c": lf[2], "d": lf[3]}, 0, 40 * S)
    c.r(1, 46, 5, 1, pt[0])
    c.r(1, 47, 5, 6, pt[1])
    c.r(1, 47, 1, 6, pt[0])
    c.r(5, 47, 1, 6, pt[2])
    c.r(1, 52, 5, 1, pt[3])
    c.mark("beanbag")
    bg = BEDS[bed][1]
    c.spr(["...bbbbbbb...", ".baabbbbbbcc.", "babbbbbbbbccd", "bbbbbbbbbccdd", "cbbbbbbbcccdd", ".ddddddddddd."],
          {"a": bg[0], "b": bg[1], "c": bg[2], "d": bg[3]}, bx * S, by * S)
    c.mark("computer")
    c.depth = 0.0
    lampc = {"green": "lamp_g", "red": "lamp_r", "yellow": "lamp_y"}.get(lamp)
    if lampc:
        glow = Image.new("RGBA", c.im.size)
        ImageDraw.Draw(glow).ellipse([o + 36 * S, 37 * S, o + 44 * S, 45 * S], fill=P[lampc] + (40,))
        c.im.alpha_composite(glow)
        c.spr([".LL.", "LhLL", "LLLL", "bbbb"], {"L": lampc, "h": "white", "b": mt[2]}, LAMP[0] * S, LAMP[1] * S)
    else:
        c.depth = 0.22
        c.spr([".LL.", "LLLL", "LLLL", "bbbb"], {"L": mt[1], "b": mt[2]}, LAMP[0] * S, LAMP[1] * S)
        c.depth = 0.0
    c.mark()
    if not spread:
        rg = RUGS[rug][1]
        x0, y0, rw = 12, 68, 36
        c.r(x0 + 2, y0, rw - 4, 8, rg[1])
        c.r(x0, y0 + 1, rw, 6, rg[1])
        c.r(x0 + 3, y0 + 1, rw - 6, 6, rg[3])
        c.r(x0 + 1, y0 + 2, rw - 2, 4, rg[3])
        c.r(x0 + 3, y0 + 2, rw - 6, 1, rg[2])
        c.r(x0 + 3, y0 + 4, rw - 6, 1, rg[2])
        c.r(x0 + 1, y0 + 6, rw - 2, 1, rg[4])
        c.r(x0 + 2, y0 + 7, rw - 4, 1, rg[4])
        for x in range(x0 + 5, x0 + rw - 4, 4):
            c.r(x, y0 + 3, 1, 1, rg[0])
            c.r(x + 2, y0 + 5, 1, 1, rg[4])
        c.r(5, 72, 8, 1, "bowl")
        c.r(6, 73, 6, 2, "bowl")
        c.r(6, 74, 6, 1, "bowl_lo")
    if vignette:  # the device frame's edge; wide canvases continue the room instead
        vg = Image.new("RGBA", c.im.size)
        vd = ImageDraw.Draw(vg)
        for i in range(6):
            vd.rectangle([i * 4, i * 4, cols * S - 1 - i * 4, height - 1 - i * 4], outline=FOG + (60 - i * 10,), width=4)
        c.im.alpha_composite(vg)
    return c.done()


def fogged(name_or_rgb, depth):
    c = Canvas(1, 1)
    c.depth = depth
    return c.col(name_or_rgb)


# ---------------------------------------------------------------- props (RGBA, drawn at full saturation)
def sprite(rows, ink, s=S):
    c = Canvas(len(rows[0]) * s, len(rows) * s)
    c.spr(rows, ink, 0, 0, s)
    return c.im


COIN = sprite([".yy.", "yYyy", "yyyo", ".oo."], {"y": "coin", "Y": "coin_hi", "o": "coin_lo"})
PROPS = {
    "coin": COIN,
    "token": sprite(["Yy", "yo"], {"y": "coin", "Y": "coin_hi", "o": "coin_lo"}),
    "bug": sprite(["a..a", ".bb.", "bBBb", ".bb."], {"a": "ink", "b": "bug", "B": "bug_lo"}),
    "dust": sprite([".dd..", "dDddd", ".dDd."], {"d": "dust", "D": "dust_lo"}),
    "duck": sprite(["..dd.", ".dddk", "dddd.", "dDDd."], {"d": "duck", "D": "duck_lo", "k": "beak"}),
    "cookie": sprite([".hcc.", "hcdcc", "ccccd", "cdccc", ".ccc."], {"c": "cookie", "h": "cookie_hi", "d": "chip_dot"}),
    "chips": sprite([".p.p.", "pCCCp", ".CgC.", "pCCCp", ".p.p."], {"p": "pin", "C": "cpu", "g": "coin"}),
    "java": sprite(["wcccw.", "wwwwmm", "wwwwwm", "wwwwm.", ".www.."], {"w": "bowl", "c": "coffee", "m": "bowl"}),
    "pizza": sprite(["rrrrrr", "ypyyyy", ".yypy.", ".yyy..", "..y..."], {"r": "crust", "y": "pizza", "p": "pep"}),
    "crate": sprite(["hhhhhh", "hcCCch", "hCccCh", "hCccCh", "hcCCch", "hhhhhh"],
                    {"h": "crate_hi", "c": "crate", "C": "crate_lo"}),
    "nest": sprite(["..nnnnnnnnnn..", ".nNnnNnnNnnNn.", "nnNNnnNNnnNNnn", ".nnnnnnnnnnnn."], {"n": "nest", "N": "nest_lo"}),
    "shell_l": sprite([".e.e", "eeee", "eeE."], {"e": "egg", "E": "egg_lo"}),
    "shell_r": sprite(["e.e.e.e.", "eeeeeeee", ".EeeeeE.", "..EEEE.."], {"e": "egg", "E": "egg_lo"}),
    "heart": sprite(["rr.rr", "rwrrr", "rrrrr", ".rrr.", "..r.."], {"r": (237, 28, 36), "w": "white"}, s=2),
    "tub": sprite(["tttttttttttttttt", "TtttttttttttttTT", ".tttttttttttttT.", ".TtttttttttttTT.", "..TTTTTTTTTTTT..",
                   "..f..........f.."], {"t": "tub", "T": "tub_lo", "f": "foot"}),
    "foam": sprite([".ww..ww..ww..ww.", "wwwwwwwwwwwwwwww"], {"w": "white"}),
    "bot": sprite([".bbbbb.", "bBBlBBb", "bbbbbbb"], {"b": "bot", "B": "bot_hi", "l": "led"}),
    "bubble": sprite([".bb.", "b..b", "b..b", ".bb."], {"b": "bubble"}, s=2),
    "sparkle": sprite(["..w..", "..w..", "wwwww", "..w..", "..w.."], {"w": "white"}, s=2),
    "stink": sprite([".g", "g.", ".g", "g."], {"g": (130, 170, 90)}, s=2),
}
EGG_ROWS = ["...e....", "..eeehh.", ".eeeeeh.", ".eseeeee", "eesseeee", "eeeeesse", "eeeeesse",
            "eseeeeee", "esseeeee", ".eeeesse", ".Eeeeee.", "..EEEE.."]
EGG_INK = {"e": "egg", "h": "egg_hi", "s": "spot", "E": "egg_lo", "a": "spot"}


def egg(cracks):
    c = Canvas(32, 56)
    c.spr(["a......a", ".a....a."], EGG_INK, 0, 0)
    c.spr(EGG_ROWS, EGG_INK, 0, 8)
    lines = [[(4, 28), (12, 24), (16, 30), (24, 26)], [(6, 38), (14, 34), (20, 40), (28, 35)]]
    for pts in lines[:cracks]:
        c.d.line(pts, fill=P["crack"], width=2)
    return c.im


PROPS.update({"egg0": egg(0), "egg1": egg(1), "egg2": egg(2)})


def thought():
    im = Image.new("RGBA", (40, 46))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, 36, 30], radius=8, fill=P["white"], outline=P["ink"], width=2)
    d.ellipse([4, 32, 10, 38], fill=P["white"], outline=P["ink"])
    d.ellipse([0, 40, 4, 44], fill=P["white"], outline=P["ink"])
    im.alpha_composite(COIN.resize((16, 16)), (10, 7))
    return im


def chute():
    im = Image.new("RGBA", (64, 52))
    d = ImageDraw.Draw(im)
    d.chord([2, 0, 62, 40], 180, 360, fill=P["chute"])
    for i in range(2, 62, 12):
        d.chord([i, 10, i + 12, 30], 180, 360, fill=P["chute2"])
    d.line([(2, 20), (22, 48)], fill=P["white"])
    d.line([(62, 20), (42, 48)], fill=P["white"])
    return im


PROPS.update({"thought": thought(), "chute": chute()})


# ---------------------------------------------------------------- C emission
def rgb565(c):
    r, g, b = c[:3]
    return ((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3)


def flatten(im):
    """Composite an image over nothing: returns opaque RGB tuples."""
    return list(zip(*[iter(im.convert("RGB").tobytes())] * 3))


class Emitter:
    def __init__(self):
        self.c = []
        self.h = []

    def data(self, name, data):
        out, cur = [], ""
        for tok in (f"0x{b:02x}" for b in data):
            if len(cur) + len(tok) + 1 > 118:
                out.append(cur)
                cur = ""
            cur += tok + ","
        if cur:
            out.append(cur)
        self.c.append(f"static const uint8_t {name}_data[] = {{\n" + "\n".join("    " + ln for ln in out) + "\n};")

    def image(self, name, w, h, cf, data, stride, extern=True):
        self.data(name, data)
        self.c.append(
            f"const lv_image_dsc_t {name} = {{\n"
            f"    .header = {{ .magic = LV_IMAGE_HEADER_MAGIC, .cf = {cf}, .w = {w}, .h = {h}, .stride = {stride} }},\n"
            f"    .data_size = sizeof({name}_data),\n    .data = {name}_data,\n}};")
        if extern:
            self.h.append(f"extern const lv_image_dsc_t {name};")

    def rgb565(self, name, im):
        px = [rgb565(p) for p in flatten(im)]
        self.image(name, im.width, im.height, "LV_COLOR_FORMAT_RGB565",
                   [b for v in px for b in (v & 255, v >> 8)], im.width * 2)

    def rgb565a8(self, name, im):
        im = im.convert("RGBA")
        px = list(zip(*[iter(im.tobytes())] * 4))
        color = [b for p in px for v in (rgb565(p) if p[3] else 0,) for b in (v & 255, v >> 8)]
        alpha = [p[3] for p in px]
        self.image(name, im.width, im.height, "LV_COLOR_FORMAT_RGB565A8", color + alpha, im.width * 2)

    def a8(self, name, im):
        alpha = [255 if a > 127 else 0 for a in im.convert("RGBA").getchannel("A").tobytes()]
        self.image(name, im.width, im.height, "LV_COLOR_FORMAT_A8", alpha, im.width)


ICONS = ["cake", "gamepad", "waves", "brush", "potion", "lightbulb", "briefcase", "book-open", "gift", "shirt",
         "sofa", "chart-bar-big", "sliders", "colors-swatch", "human-arms-up", "smile", "crown", "bell-ring",
         "battery-full", "battery-medium", "battery-low", "wifi", "lock", "chevron-up", "chevron-down", "heart",
         "zap", "coins", "home", "check", "bug", "git-merge",
         "cookie", "brush-cleaning", "briefcase-medical", "hard-hat", "laptop-minimal"]


def crop(im, key, ox=0):
    x, y, w, h = CROPS[key]
    x += ox
    return im.crop((x * S, y * S, (x + w) * S, (y + h) * S))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview")
    ap.add_argument("--art-dir", help="Optional directory containing replacement prop PNGs")
    args = ap.parse_args()
    props = dict(PROPS)
    if args.art_dir:
        if not os.path.isdir(args.art_dir):
            ap.error("--art-dir must be a directory")
        for filename in sorted(os.listdir(args.art_dir)):
            if not filename.lower().endswith(".png"):
                continue
            name = os.path.splitext(filename)[0]
            if name not in props:
                ap.error(f"unknown prop: {filename}")
            with Image.open(os.path.join(args.art_dir, filename)) as replacement:
                if replacement.size != props[name].size:
                    ap.error(f"{filename} must be {props[name].width}x{props[name].height}")
                props[name] = replacement.convert("RGBA")
    e = Emitter()
    base = room()
    e.rgb565("blobby_img_room", base)
    e.rgb565("blobby_img_window_night", crop(room(night=True), "window"))
    for phase, sky in SKIES.items():
        e.rgb565("blobby_img_window_" + phase, crop(room(sky_day=sky), "window"))
    variants = {
        "curtain": ("window", dict(curtain=ramp(0x456f69, 0x579585, 0x83ad93, 0x355d5b))),
        "wall": ("wall", dict(wall=ramp(0x2f4546, 0x293f45, 0x22343d, 0x182732))),
        "floor": ("floor", dict(floor=ramp(0x977965, 0x785c51, 0x674f48, 0x533f40, 0x382e34))),
        "plant": ("plant", dict(leaf=ramp(0xb7d18a, 0x91ba79, 0x649668, 0x4c715a),
                                pot=ramp(0xc19b7c, 0xaf8a72, 0x835e55, 0x544452))),
    }
    for name, (key, colors) in variants.items():
        overlay = crop(room(**colors), key)
        red, green, blue = ImageChops.difference(overlay.convert("RGB"), crop(base, key).convert("RGB")).split()
        overlay.putalpha(ImageChops.lighter(red, ImageChops.lighter(green, blue)).point(lambda p: 255 if p else 0))
        e.rgb565a8("blobby_img_" + name + "_alt", overlay)
    cx, cy = CLOCK
    for label, colors in (("face", dict(clock=hexc(0x7dbaa9))),
                          ("wall", variants["wall"][1]),
                          ("both", dict(variants["wall"][1], clock=hexc(0x7dbaa9)))):
        e.rgb565("blobby_img_clock_" + label, room(**colors).crop((cx*S, cy*S, (cx+8)*S, (cy+8)*S)))
    e.rgb565a8("blobby_img_toy_alt", sprite(["..ll..", ".llll.", "lHlLLL", "lLLLLL", ".LLLL.", "..LL.."],
                                           {"H": hexc(0xe4c6ff), "l": hexc(0xb48adc), "L": hexc(0x8358ac)}, s=3))
    e.rgb565a8("blobby_img_stool", sprite(["bbbbbbbbbbbb", "lbbbbbbbbbbl", ".d........d.", ".d........d.",
                                          ".d........d."],
                                         {"b": hexc(0x8d665a), "l": hexc(0xa17b6e), "d": hexc(0x523d3a)}, s=3))
    for i, lamp in enumerate(("green", "yellow", "red")):
        e.rgb565(f"blobby_img_lamp_{lamp}", crop(room(lamp=lamp), "lamp"))
    for i in range(len(BEDS)):
        e.rgb565(f"blobby_img_bed_{i}", crop(room(bed=i), "bed"))
    for i in range(len(RUGS)):
        e.rgb565(f"blobby_img_rug_{i}", crop(room(rug=i), "rug"))
    for name, im in props.items():
        e.rgb565a8(f"blobby_img_{name}", im)
    for name in ICONS:
        e.a8("blobby_icon_" + name.replace("-", "_"), Image.open(os.path.join(ICON_DIR, name + ".png")))

    def define(name, value):
        e.h.append(f"#define {name} {value}")

    for key, (x, y, w, h) in CROPS.items():
        define(f"BLOBBY_CROP_{key.upper()}_X", x * S)
        define(f"BLOBBY_CROP_{key.upper()}_Y", y * S)
    define("BLOBBY_CLOCK_X", CLOCK[0] * S)
    define("BLOBBY_CLOCK_Y", CLOCK[1] * S)
    define("BLOBBY_CLOCK_HAND", f"0x{rgb565(fogged('ink', CLOCK_DEPTH)):04x}")
    for k, v in zip("XYWH", MONITOR):
        define(f"BLOBBY_MONITOR_{k}", v * S)
    for i in range(1, 7):
        define(f"BLOBBY_CODE_{i}", "0x%02x%02x%02x" % fogged(f"c{i}", MONITOR_DEPTH))
    e.h.append("static const uint16_t blobby_bowl_coins[][2] = { %s };" %
               ", ".join(f"{{ {x * S}, {y * S} }}" for x, y in BOWL_COINS))
    e.h.append("static const uint16_t blobby_mess_spots[][2] = { %s };" %
               ", ".join(f"{{ {x * S}, {y * S} }}" for x, y in MESS))
    e.h.append("static const char *const blobby_bed_names[] = { %s };" % ", ".join(f'"{n}"' for n, _ in BEDS))
    e.h.append("static const char *const blobby_rug_names[] = { %s };" % ", ".join(f'"{n}"' for n, _ in RUGS))
    e.h.append("extern const lv_image_dsc_t *const blobby_img_beds[], *const blobby_img_rugs[];")
    e.c.append("const lv_image_dsc_t *const blobby_img_beds[] = { %s };" %
               ", ".join(f"&blobby_img_bed_{i}" for i in range(len(BEDS))))
    e.c.append("const lv_image_dsc_t *const blobby_img_rugs[] = { %s };" %
               ", ".join(f"&blobby_img_rug_{i}" for i in range(len(RUGS))))

    banner = "/* Generated by tools/gen_blobby_room.py. Do not edit. */\n"
    with open(os.path.join(ROOT, "main", "blobby_room.h"), "w", newline="\n") as f:
        f.write(banner + "#pragma once\n\n#include \"lvgl.h\"\n\n" + "\n".join(e.h) + "\n")
    with open(os.path.join(ROOT, "main", "blobby_room.c"), "w", newline="\n") as f:
        f.write(banner + "#include \"blobby_room.h\"\n\n" + "\n\n".join(e.c) + "\n")
    if args.preview:
        base.save(args.preview)
    print("room assets:", len(e.h), "declarations")
    return 0


if __name__ == "__main__":
    sys.exit(main())
