#!/usr/bin/env python3
"""Draw Blobby's other rooms: the Reading Nook, the Glasshouse, and the Lounge.

The scenes share the office's 4 px cell grid, palette ramps, depth fog, and
wide-canvas convention from gen_blobby_room.py: `cols` widens the canvas and
`ox` places the 60 x 80 cell room inside it, with walls, shelves and floors
continuing into the wings. Blobby stands on the clear floor around (120, 288).

Usage: python3 tools/gen_blobby_places.py [--out DIR]
"""

import argparse
import os
import random
import sys
import tempfile

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_blobby_room as room  # noqa: E402
from gen_blobby_room import FOG, H, P, R, S, Canvas, first, gradient_rows, hexc, ramp  # noqa: E402

NOOK_WALL = ramp(0x3a2c3c, 0x332638, 0x2b2131, 0x231a29)
NOOK_PANEL = ramp(0x45334a, 0x3a2b40, 0x302336)
TERRACOTTA = ramp(0xc98a5e, 0xa86b45, 0x93603f, 0x7e5238, 0x5a3a29)
LIGHT_NOOK = ramp(0xd6c6d6, 0xc3b2ca, 0xb4a1bf, 0xa18cac)
LIGHT_LOUNGE = ramp(0xdce1c3, 0xc5d1ac, 0xb2c498, 0x9db488)
LIGHT_TERRACOTTA = ramp(0xce9b77, 0xb78260, 0xa67355, 0x976548, 0x785643)
LIGHT_GLASS_FRAME = ramp(0xc3cbb0, 0xa2af96, 0x788e78, 0x536e61)
CREAM = ramp(0xf1e6cc, 0xd8c7a3, 0xa8936b)
MINT = ramp(0xa8ecd2, 0x6fd1ad, 0x48ad8a, 0x307d64)
LILAC = ramp(0xb7a1f0, 0x9478df, 0x7458c2)
CAN = ramp(0x8fbfb4, 0x6c9e93, 0x4f7a72, 0x3a5a55)
BOOKS = [(0xd16969, 0xa34c4c), (0x4ec9b0, 0x2f8f80), (0xdcdcaa, 0xa8a86e), (0xc586c0, 0x8e5a8c),
         (0x569cd6, 0x3b6e9c), (0xce9178, 0x9c6650), (0xd8c7a3, 0xa8936b), (0x6a9955, 0x4a7238)]
SHADE = ramp(0xece0c4, 0xfff4d6, 0xc8a06e)
SHADE_LIT = ramp(0xffe2aa, 0xfff6dc, 0xd6aa74)
LAMP_LIGHT = (255, 214, 150)
# Each room's own copy of a shared material, so the canvas decor can recolor one material without touching another
# that happens to start from the same colors (the Library's planks and the furniture wood, the bench and the mint).
NOOK_FLOOR = list(R["wood"])
NOOK_RUNNER = ramp(0xb78a78, 0x805752, 0x895d57, 0xa47465, 0x654646)
PATIO_MAT = ramp(0xa6a181, 0x615e47, 0x726f55, 0x8c8663, 0x534c3e)
BENCH_CUSHION = ramp(0xa8ecd2, 0x6fd1ad, 0x48ad8a)
BATH_MAT = ramp(0x6fd1ad, 0x48ad8a)
MONSTERA = ["...aab...", "..aabbb..", ".aabbbbc.", "abbbcbbcc", "abbcbbbc.", ".bcbbbcc.", "..cbcccd.", "....cdd.."]


# ---------------------------------------------------------------- shared helpers
def canvas(cols, ox, extra_floor, skip=()):
    c = Canvas(w=cols * S, h=H + extra_floor * S, fill=FOG + (255,))
    c.ox = ox
    c.skip = set(skip)
    return c, -ox, cols - ox


def layer(c):
    im = Image.new("RGBA", c.im.size)
    return im, ImageDraw.Draw(im)


def blob(c, x, y, w, h, col):
    """A rounded cluster: small ones lose their corner cells, larger ones follow an ellipse."""
    if h <= 2 or w <= 2:
        c.r(x, y, w, h, col)
    elif w < 6 or h < 5:
        c.r(x + 1, y, w - 2, 1, col)
        c.r(x, y + 1, w, h - 2, col)
        c.r(x + 1, y + h - 1, w - 2, 1, col)
    else:
        for j in range(h):
            t = (j + 0.5 - h / 2) / (h / 2)
            inset = round(w / 2 * (1 - (1 - t * t) ** 0.5))
            c.r(x + inset, y + j, w - 2 * inset, 1, col)


def foliage(c, x, y, w, h, lf, flower=None, seed=0):
    rnd = random.Random(seed)
    blob(c, x, y, w, h, lf[2])
    c.r(x + 2, y + h - 1, w - 4, 1, lf[3])
    blob(c, x, y, max(2, w - 2), max(2, h - 1), lf[1])
    blob(c, x + 1, y, max(1, w // 2 - 1), max(1, h // 2), lf[0])
    for _ in range(max(1, w * h // 12)):
        c.r(x + 2 + rnd.randrange(max(1, w - 4)), y + 2 + rnd.randrange(max(1, h - 4)), 1, 1, lf[2])
    if flower:
        for _ in range(max(1, w // 2)):
            c.r(x + 1 + rnd.randrange(max(1, w - 2)), y + rnd.randrange(max(1, h - 1)), 1, 1, flower)


def pot(c, x, yb, w, h, pt=None):
    pt = pt or R["pot"]
    c.r(x - 1, yb - h, w + 2, 1, pt[0])
    c.r(x, yb - h + 1, w, h - 1, pt[1])
    c.r(x, yb - h + 1, 1, h - 1, pt[0])
    c.r(x + w - 1, yb - h + 1, 1, h - 1, pt[2])
    c.r(x, yb - h + 1, w, 1, pt[3])
    c.r(x, yb - 1, w, 1, pt[3])


def potted(c, x, yb, w, rnd, flower_odds=0.4):
    """A small pot with a plant on a shelf or the floor; varied by the caller's RNG."""
    lf = R["leaf"]
    ph = rnd.choice((2, 3, 3))
    lw, lh = w + rnd.choice((0, 2, 2)), rnd.choice((3, 4, 4))
    kind = rnd.random()
    pot(c, x, yb, w, ph)
    top = yb - ph
    if kind < 0.2:  # cactus
        cw = max(1, w - 2)
        cx = x + (w - cw) // 2
        c.r(cx, top - lh, cw, lh, lf[2])
        c.r(cx, top - lh, 1, lh, lf[1])
        if rnd.random() < 0.5:
            c.r(cx + cw, top - lh + 1, 1, 2, lf[2])
    elif kind < 0.35:  # spiky snake plant
        for k in range(w):
            h = lh + 1 - (k % 2) * 2
            c.r(x + k, top - h, 1, h, lf[1] if k % 2 else lf[2])
            c.r(x + k, top - h, 1, 1, lf[0])
    else:
        flower = rnd.choice(("note_p", "note_y", "c2", "c5")) if rnd.random() < flower_odds else None
        foliage(c, x - (lw - w) // 2, top - lh, lw, lh, lf, flower, rnd.randrange(999))


def planks(c, lo, hi, cols, floor, seed=0):
    """The office's 14-cell planks in staggered 4-cell rows, fading with distance."""
    for row, y in enumerate(range(48, c.im.height // S, 4)):
        c.depth = max(0.0, 0.42 - row * 0.06)
        off = 7 if row % 2 else 0
        for x in range(first(off, lo - 13, 14), hi, 14):
            tone = floor[1 + random.Random(x * 31 + row + seed).randrange(3)]
            x0 = max(lo, x)
            span = min(x + 14, hi) - x0
            c.r(x0, y, span, 4, tone)
            c.r(x0, y, span, 1, floor[0] if tone == floor[1] else floor[1])
            if x >= lo:
                c.r(x, y, 1, 4, floor[4])
        c.r(lo, y + 3, cols, 1, floor[4])
    c.depth = 0.0


def tiles(c, lo, hi, cols, fl):
    """Terracotta tiles, 8 x 4 cells, in a soft checker with a grout line, fading with distance."""
    for row, y in enumerate(range(48, c.im.height // S, 4)):
        c.depth = max(0.0, 0.42 - row * 0.06)
        for x in range(first(0, lo - 7, 8), hi, 8):
            k = (x // 8 + row) % 2
            c.r(x, y, 8, 3, fl[1 + k])
            c.r(x, y, 7, 1, fl[0] if k == 0 else fl[1])
            c.r(x + 7, y, 1, 3, fl[4])
            if random.Random(x * 13 + row).random() < 0.25:
                c.r(x + 2 + (x // 8) % 4, y + 1, 2, 1, fl[2] if k == 0 else fl[3])
        c.r(lo, y + 3, cols, 1, fl[4])
    c.depth = 0.0


def floor_shadow(c, cols):
    sh, sd = layer(c)
    sd.rectangle([0, 48 * S, cols * S, 50 * S - 1], fill=FOG + (120,))
    sd.rectangle([0, 50 * S, cols * S, 52 * S - 1], fill=FOG + (50,))
    return sh, sd


def finish(c, cols, night, glow=None, darken=80, vignette=True, lamp_glow=None, lit=None):
    """Night dims the room toward FOG, daylight lands on it, then the office's 6-step vignette.

    The room's switchable lights never enter the picture: `lamp_glow` and the lit shades drawn by `lit` go on the
    picture's `light` layer, which the canvas draws only while that room's lights are on."""
    if night:
        dk, dd = layer(c)
        dd.rectangle([0, 0, cols * S, c.im.height], fill=FOG + (darken,))
        c.im.alpha_composite(dk)
    if glow:
        c.im.alpha_composite(glow)
    if vignette:
        vg, vd = layer(c)
        for i in range(6):
            vd.rectangle([i * 4, i * 4, cols * S - 1 - i * 4, c.im.height - 1 - i * 4], outline=FOG + (60 - i * 10,), width=4)
        c.im.alpha_composite(vg)
    light, _ = layer(c)
    if lamp_glow:
        light.alpha_composite(lamp_glow)
    if lit:
        im, d, obj = c.im, c.d, c.obj
        c.im, c.d = light, ImageDraw.Draw(light)
        lit()
        c.im, c.d, c.obj = im, d, obj
    out = c.done()
    out.light = light
    return out


def sky(c, x, y, w, h, night, seed):
    """Sky bands with stars at night, as in the office window."""
    skyc = R["sky_night"] if night else R["sky_day"]
    band = max(1, h // 4)
    for i, col in enumerate(skyc):
        c.r(x, y + i * band, w, band if i < 3 else h - 3 * band, col)
    if night:
        rnd = random.Random(seed)
        for _ in range(max(1, w * h // 40)):
            sx, sy = x + rnd.randrange(w), y + rnd.randrange(max(1, h - 4))
            px = (sx + c.ox) * S + rnd.choice((0, 2))
            c.d.rectangle([px, sy * S + 1, px + 1, sy * S + 2], fill=c.col("star"))
    return skyc


MOON = ([".mm", "mM.", "mM.", ".mm"], {"m": "moon", "M": (220, 200, 140)})


# ---------------------------------------------------------------- Reading Nook
def books(c, x0, x1, yb, seed, hmax=6):
    rnd = random.Random(seed)
    x = x0
    while x < x1:
        r, left = rnd.random(), x1 - x
        if r < 0.07 and left >= 3:
            x += rnd.choice((1, 2))
            continue
        if r < 0.15 and left >= 4:  # a lying stack
            for j in range(rnd.choice((2, 3))):
                hi, lo = rnd.choice(BOOKS)
                c.r(x, yb - 1 - j, 4 - (j % 2), 1, hexc(hi if j % 2 else lo))
                c.r(x, yb - 1 - j, 1, 1, hexc(hi))
            x += 4
            continue
        if r < 0.19 and left >= 3:  # a little treasure
            if rnd.random() < 0.5:
                pot(c, x, yb, 2, 2)
                c.r(x - 1, yb - 4, 4, 2, R["leaf"][1])
                c.r(x, yb - 4, 2, 1, R["leaf"][0])
            else:
                c.r(x, yb - 3, 2, 3, CREAM[0])
                c.r(x + 1, yb - 3, 1, 3, CREAM[2])
                c.r(x, yb - 3, 2, 1, "coffee")
            x += 3
            continue
        w = min(left, rnd.choice((1, 1, 2)))
        h = rnd.randint(hmax - 2, hmax)
        hi, lo = (hexc(v) for v in rnd.choice(BOOKS))
        if w == 1:
            c.r(x, yb - h, 1, h, hi if rnd.random() < 0.5 else lo)
        else:
            c.r(x, yb - h, 1, h, hi)
            c.r(x + 1, yb - h, 1, h, lo)
            if rnd.random() < 0.5:
                c.r(x, yb - h + 1, 2, 1, "gold_lo")
        x += w


def bookcase(c, x, y, w, h, seed, shelves=8):
    """A built-in bookcase from wall cell y down to the skirting, filled shelf by shelf."""
    wd = R["wood"]
    c.r(x - 1, y - 1, w + 2, 1, wd[1])
    c.r(x - 1, y, w + 2, 1, wd[3])
    c.r(x, y + 1, w, h - 1, wd[4])
    c.r(x - 1, y + 1, 1, h - 1, wd[2])
    c.r(x + w, y + 1, 1, h - 1, wd[3])
    sy, i = y + 1 + shelves, 0
    while sy <= y + h - 2:
        books(c, x, x + w, sy, seed * 31 + i, hmax=shelves - 2)
        c.r(x, sy, w, 1, wd[1])
        c.r(x, sy + 1, w, 1, wd[3])
        sy += shelves
        i += 1
    c.r(x, y + h - 2, w, 2, wd[3])
    c.r(x, y + h - 2, w, 1, wd[2])


def frame_art(c, x, y, w, h, colors):
    fr = R["wood"]
    c.r(x, y, w, h, fr[3])
    c.r(x, y, w, 1, fr[1])
    band = (h - 2) // len(colors)
    for i, col in enumerate(colors):
        c.r(x + 1, y + 1 + i * band, w - 2, band if i < len(colors) - 1 else h - 2 - i * band, col)


def book_stack(c, x, yb, n, seed):
    rnd = random.Random(seed)
    for j in range(n):
        hi, lo = (hexc(v) for v in rnd.choice(BOOKS))
        dx, w = rnd.choice((0, 0, 1)), 6 - (j % 2)
        c.r(x + dx, yb - 1 - j, w, 1, hi)
        c.r(x + dx + w - 1, yb - 1 - j, 1, 1, lo)
        c.r(x + dx, yb - 1 - j, 1, 1, CREAM[1])


def nook(night=False, cols=60, ox=0, extra_floor=0, vignette=True, skip=(), light=False, **colors):
    """The Reading Nook: a window seat between built-in bookcases, an armchair, a lamp, and tea."""
    c, lo, hi = canvas(cols, ox, extra_floor, skip)
    o = ox * S
    wl, wd, cu, ck, fr, mt = NOOK_WALL, R["wood"], R["curtain"], R["cork"], R["frame"], R["metal"]
    panel = NOOK_PANEL
    if light:
        wl, panel = LIGHT_NOOK, ramp(0xaa8fb1, 0x8d7595, 0x7b6487)
    wl, panel, cu = colors.get("wall", wl), colors.get("panel", panel), colors.get("fabric", cu)
    gradient_rows(c, 0, 34, [wl[3], wl[2], wl[1]], lo, cols)
    for y in range(4, 34, 6):  # soft wallpaper diamonds
        for x in range(first((y // 6) % 2 * 3, lo, 6), hi, 6):
            c.r(x, y, 1, 1, tuple(v + 7 for v in wl[2]))
    c.r(lo, 34, cols, 1, panel[0])
    c.r(lo, 35, cols, 11, panel[1])
    for x in range(first(1, lo, 8), hi, 8):
        c.r(x, 36, 6, 9, panel[2])
        c.r(x, 36, 6, 1, panel[0])
    c.depth = 0.3
    c.r(lo, 46, cols, 1, wd[3])
    c.r(lo, 47, cols, 1, wd[4])

    # window alcove with an arched top
    c.depth = 0.36
    c.r(23, 8, 15, 30, wd[3])
    c.r(24, 10, 13, 26, fr[2])
    c.r(26, 9, 9, 1, fr[2])
    skyc = sky(c, 25, 11, 11, 24, night, 7)
    c.r(25, 11, 1, 1, fr[2])
    c.r(35, 11, 1, 1, fr[2])
    c.r(27, 10, 7, 1, skyc[0])
    if night:
        c.spr(*MOON, 31 * S, 13 * S)
    else:
        c.spr(["..ww..", ".wwwwW", "wwwwWW"], {"w": "cloud", "W": skyc[0]}, 26 * S, 23 * S)
        c.spr([".ww.", "wwwW"], {"w": "cloud", "W": skyc[0]}, 31 * S, 15 * S)
    roofs = skyc[3] if night else (88, 118, 150)
    for x, h in zip(range(25, 36), (2, 3, 3, 2, 4, 4, 4, 2, 3, 3, 2)):  # distant rooftops
        c.r(x, 35 - h, 1, h, roofs)
    c.r(30, 11, 1, 24, fr[1])
    c.r(25, 22, 11, 1, fr[1])
    c.r(24, 35, 13, 1, fr[0])
    for x0, folds in ((22, (1, 2, 3)), (36, (3, 2, 1))):  # curtains tied back
        for i, k in enumerate(folds):
            c.r(x0 + i, 8, 1, 14, cu[k])
        c.r(x0 + (0 if x0 < 30 else 1), 22, 2, 1, cu[3])
        c.r(x0 + (0 if x0 < 30 else 2), 23, 1, 6, cu[2])
    c.r(21, 7, 19, 1, wd[2])
    # window seat: cushion, pillows, drawers
    c.mark("seat")
    c.depth = 0.26
    c.r(22, 38, 17, 9, wd[2])
    c.r(22, 38, 17, 1, wd[1])
    for x in (23, 31):
        c.r(x, 41, 7, 4, wd[3])
        c.r(x + 3, 42, 1, 1, "gold_lo")
    c.r(22, 36, 17, 2, ck[1])
    c.r(22, 36, 17, 1, ck[0])
    c.spr([".pp.", "pPpp", "pppq", ".qq."], {"p": MINT[1], "P": MINT[0], "q": MINT[2]}, 23 * S, 32 * S)
    c.spr([".ppp.", "pPppp", "ppppq", ".qqq."], {"p": LILAC[1], "P": LILAC[0], "q": LILAC[2]}, 33 * S, 32 * S)
    c.r(28, 35, 3, 1, hexc(0xd16969))  # a book left open on the seat
    c.r(28, 34, 3, 1, CREAM[0])
    c.mark()

    # built-in bookcases flank the alcove and run on into the wings
    c.depth = 0.32
    # The bookcases are the room's quiet backdrop; the things Blobby uses stand on the floor in front of them.
    for args in ((2, 9, 19, 38, 1), (41, 9, 17, 38, 2), (-21, 11, 17, 36, 3), (68, 11, 17, 36, 4),
                 (90, 13, 14, 34, 5), (-45, 13, 14, 34, 6)):
        bookcase(c, *args)
    c.depth = 0.38
    frame_art(c, 61, 14, 5, 7, [hexc(0x5a7090) if night else skyc[1], hexc(0x6a9955), hexc(0x4a7238)])
    frame_art(c, -28, 15, 6, 6, [hexc(0xce9178), hexc(0xdcdcaa)])
    frame_art(c, -27, 23, 4, 5, [hexc(0x569cd6), hexc(0x3b6e9c)])
    c.r(87, 22, 1, 3, mt[1])  # wall sconce in the right wing
    c.spr(["sSs", "qqq"], {"s": SHADE[0], "S": SHADE[1], "q": SHADE[2]}, 86 * S, 20 * S)

    planks(c, lo, hi, cols, colors.get("floor", room.LIGHT_OAK if light else NOOK_FLOOR), seed=3)
    sh, sd = floor_shadow(c, cols)
    sd.rectangle([o + 1 * S, 48 * S, o + 22 * S, 51 * S], fill=FOG + (60,))
    for x0, y0, x1, y1, a in ((39, 56, 58, 59, 110), (2, 55, 20, 58, 100), (19, 57, 31, 60, 100), (30, 57, 39, 59, 90),
                              (1, 62, 10, 64, 80), (7, 61, 15, 63, 80),
                              (69, 58, 77, 60, 80), (84, 57, 94, 59, 80), (-18, 56, -5, 59, 90),
                              (-29, 58, -20, 60, 80)):
        sd.ellipse([o + x0 * S, y0 * S, o + x1 * S, y1 * S], fill=FOG + (a,))
    c.im.alpha_composite(sh)

    # A runner leads up to the reading chair instead of floating in the middle of the room.
    room.woven_mat(c, 32, 57, 24, 18, colors.get("rug_palette", NOOK_RUNNER))

    # floor lamp behind the armchair
    c.mark("lamp")
    c.depth = 0.2
    c.r(56, 21, 1, 31, mt[1])
    c.r(54, 51, 5, 1, mt[2])
    c.r(54, 52, 5, 1, mt[3])
    shade_rows = ["..ssss..", ".sSSssq.", "sSsssssq", "qqqqqqqq"]
    c.spr(shade_rows, {"s": SHADE[0], "S": SHADE[1], "q": SHADE[2]}, 52 * S, 17 * S)

    # armchair, upholstered in the curtain red
    c.mark("armchair")
    c.depth = 0.1
    c.r(42, 40, 13, 12, cu[2])
    c.r(43, 39, 11, 1, cu[1])
    c.r(42, 40, 13, 1, cu[1])
    for x in (45, 48, 51):
        c.r(x, 43, 1, 1, cu[3])
        c.r(x + 1, 47, 1, 1, cu[3])
    c.r(43, 41, 2, 9, cu[1])
    c.spr(["..cccc", ".cCCccc", "cCcccccd", "cccccccd", ".cccccdd", "..dddd."],
          {"c": ck[1], "C": ck[0], "d": ck[3]}, 45 * S, 43 * S)
    c.r(48, 45, 2, 1, ck[2])
    c.r(45, 49, 8, 2, cu[0])  # seat
    c.r(45, 51, 8, 4, cu[1])
    c.r(45, 54, 8, 1, cu[2])
    for x in (40, 53):  # arms
        c.r(x, 46, 4, 10, cu[1] if x < 50 else cu[2])
        c.r(x, 46, 4, 1, cu[0])
        c.r(x + (0 if x < 50 else 3), 47, 1, 9, cu[0] if x < 50 else cu[3])
    c.r(40, 55, 17, 1, cu[3])
    c.r(41, 56, 1, 2, wd[4])
    c.r(55, 56, 1, 2, wd[4])
    for j in range(7):  # plaid throw over the right arm
        c.r(54, 46 + j, 3, 1, MINT[1] if j % 3 else MINT[3])
    c.r(55, 46, 1, 7, MINT[2])

    # News: the side table by the armchair, tea on one end; the canvas lays today's paper on the other
    c.mark("side-table")
    c.depth = 0.06
    c.r(31, 48, 8, 1, wd[0])
    c.r(31, 49, 8, 1, wd[2])
    c.r(32, 50, 1, 8, wd[3])
    c.r(37, 50, 1, 8, wd[4])
    c.r(32, 54, 6, 1, wd[3])
    c.r(36, 45, 3, 3, CREAM[0])
    c.r(38, 45, 1, 3, CREAM[2])
    c.r(36, 45, 3, 1, "coffee")
    c.r(35, 47, 5, 1, CREAM[1])  # saucer
    c.r(37, 43, 1, 1, (200, 200, 210))  # steam
    c.r(38, 42, 1, 1, (200, 200, 210))

    # Learn: a study desk with a laptop playing a tutorial
    c.mark("desk")
    c.depth = 0.1
    c.r(3, 46, 16, 1, wd[0])
    c.r(3, 47, 16, 1, wd[2])
    c.r(4, 48, 14, 2, wd[3])
    c.r(12, 48, 5, 2, wd[2])
    c.r(14, 49, 1, 1, "gold_lo")
    c.r(4, 50, 1, 7, wd[3])
    c.r(17, 50, 1, 7, wd[4])
    c.r(7, 39, 6, 6, mt[2])
    c.r(8, 40, 4, 4, "screen")
    c.r(9, 41, 1, 3, CREAM[0])
    c.r(10, 42, 1, 1, CREAM[0])
    c.r(6, 45, 8, 1, mt[1])
    c.r(15, 44, 2, 2, hexc(0x569cd6))  # pencil cup
    c.r(15, 43, 1, 1, "gold")

    # Releases: a low archive cabinet, one labelled drawer per release, the latest notes rolled on top
    c.mark("catalog")
    c.depth = 0.1
    c.r(19, 49, 12, 1, wd[1])
    c.r(20, 50, 10, 7, wd[2])
    c.r(29, 50, 1, 7, wd[3])
    for col in range(3):
        for row in range(2):
            x, y = 21 + col * 3, 51 + row * 3
            c.r(x, y, 2, 2, wd[1])
            c.r(x, y, 2, 1, CREAM[1])
    c.r(20, 57, 10, 1, wd[4])
    c.r(21, 47, 6, 2, CREAM[0])
    c.r(21, 48, 6, 1, CREAM[2])
    c.r(23, 47, 1, 2, hexc(0x4ec9b0))
    c.r(27, 48, 2, 1, "gold")
    c.mark()

    # foreground book stacks, a pouf and a yarn basket, a plant
    c.depth = 0.0
    for args in ((2, 64, 4, 11), (8, 63, 2, 14), (-18, 61, 3, 12), (70, 60, 5, 13)):
        book_stack(c, *args)
    c.depth = 0.08
    c.spr(["..pppppp..", ".pPPppppq.", "pppppppppq", "pppppppppq", ".qqqqqqqq."],
          {"p": hexc(0xd4743a), "P": hexc(0xf59a52), "q": hexc(0x9e522a)}, -16 * S, 53 * S)
    c.r(-28, 55, 7, 4, ck[2])
    c.r(-28, 55, 7, 1, ck[1])
    c.r(-27, 53, 2, 2, hexc(0xc586c0))
    c.r(-25, 53, 2, 2, hexc(0x569cd6))
    c.mark("plant")
    potted(c, -4, 58, 5, random.Random(4), 0)
    c.mark()

    # daylight through the window stays in the picture; the lamps' own light is the room's switchable light layer
    gl, gd = layer(c)
    lg, ld = layer(c)
    a = 18 if night else 10
    for cx, cy, rad in ((56, 19, 1.0), (87.5, 21, 0.6)):
        for k in (3, 2, 1):
            rx, ry = rad * (4 + 3 * k), rad * (3 + 2 * k)
            ld.ellipse([o + (cx - rx) * S, (cy - ry) * S, o + (cx + rx) * S, (cy + ry) * S], fill=LAMP_LIGHT + (a,))
    ld.ellipse([o + 38 * S, 50 * S, o + 68 * S, 62 * S], fill=LAMP_LIGHT + (a,))
    if not night:  # daylight from the window
        room.window_light(gd, o, 24, 37, 49, 14, 4, 26)

    def lamps():
        c.mark("lamp")
        c.depth = 0.2
        c.spr(shade_rows, {"s": SHADE_LIT[0], "S": SHADE_LIT[1], "q": SHADE_LIT[2]}, 52 * S, 17 * S)
        c.mark()
        c.depth = 0.32
        c.spr(["sSs", "qqq"], {"s": SHADE_LIT[0], "S": SHADE_LIT[1], "q": SHADE_LIT[2]}, 86 * S, 20 * S)
        c.depth = 0.0

    return finish(c, cols, night, gl, darken=0 if light else 80, vignette=vignette, lamp_glow=lg, lit=lamps)


# ---------------------------------------------------------------- Glasshouse
def glasshouse(night=False, cols=60, ox=0, extra_floor=0, vignette=True, skip=(), light=False, **colors):
    """The Glasshouse: a pane-grid conservatory with plant shelves, a hanging plant, a bench, and tiles."""
    c, lo, hi = canvas(cols, ox, extra_floor, skip)
    o = ox * S
    fr, wd, pt, lf = R["frame"], R["wood"], R["pot"], R["leaf"]
    brick = pt[2:4]
    mortar = (70, 50, 44)
    if light:
        fr = LIGHT_GLASS_FRAME
        brick, mortar = ramp(0xb78a73, 0xa37a67), (122, 91, 77)
    fr = colors.get("frame", fr)
    c.depth = 0.3
    skyc = sky(c, lo, 6, cols, 30, night, ox * 17 + cols)
    for bx in range(first(3, lo - 20, 23), hi, 23):  # clouds keyed to absolute cells
        if not night:
            rnd = random.Random(bx * 7 + 1)
            y, w = 9 + rnd.randrange(12), 4 + rnd.randrange(4)
            c.r(bx + 1, y, w, 1, "cloud")
            c.r(bx, y + 1, w + 3, 1, "cloud")
            c.r(bx + w, y + 1, 3, 1, skyc[0])
    if night:
        c.spr(*MOON, 46 * S, 11 * S)
    c.depth = 0.5  # distant hedges
    for x in range(lo, hi):
        h = 3 + random.Random(x // 3 * 5 + 2).randrange(3) + (2 if (x // 9) % 3 == 0 else 0)
        c.r(x, 36 - h, 1, h, (20, 40, 46) if night else lf[3])
        if not night and h > 3:
            c.r(x, 36 - h, 1, 1, lf[2])
    c.depth = 0.3  # glass glints, mullions and transoms
    for x in range(first(1, lo - 10, 10), hi, 10):
        if random.Random(x).random() < 0.5:
            for k in range(3):
                c.r(x + 2 + k, 12 - k, 1, 1, skyc[1] if night else skyc[0])
    for x in range(first(0, lo - 1, 10), hi, 10):
        c.r(x, 6, 1, 30, fr[1])
        c.r(x + 1, 6, 1, 30, fr[2])
    for x in range(first(5, lo, 10), hi, 10):
        c.r(x, 21, 1, 15, fr[2])
    c.r(lo, 20, cols, 1, fr[1])
    c.r(lo, 21, cols, 1, fr[2])
    c.depth = 0.45  # roof beam, kept calm under the HUD
    c.r(lo, 0, cols, 4, fr[3])
    c.r(lo, 4, cols, 2, fr[2])
    for x in range(first(0, lo - 1, 10), hi, 10):
        c.r(x, 0, 2, 6, fr[2])
    c.depth = 0.38  # brick knee wall
    c.r(lo, 36, cols, 1, fr[0])
    c.r(lo, 37, cols, 1, fr[2])
    for row, y in enumerate(range(38, 46, 2)):
        for x in range(first(row % 2 * 2, lo - 3, 4), hi, 4):
            c.r(x, y, 3, 1, brick[0] if random.Random(x * 3 + row).random() < 0.7 else brick[1])
            c.r(x, y + 1, 3, 1, brick[1])
            c.r(x + 3, y, 1, 2, mortar)
    c.depth = 0.3
    c.r(lo, 46, cols, 1, fr[1])
    c.r(lo, 47, cols, 1, fr[3])

    # potting shelves against the glass, centre and wings
    c.depth = 0.28
    for x0, x1, y, seed in ((1, 17, 27, 1), (1, 19, 36, 2), (42, 59, 30, 3), (-26, -6, 30, 4), (64, 84, 28, 5),
                            (-50, -32, 28, 6), (92, 110, 30, 7)):
        c.mark("planters" if x0 == 1 else None)
        c.r(x0, y, x1 - x0, 1, wd[1])
        c.r(x0, y + 1, x1 - x0, 1, wd[3])
        c.r(x0 + 1, y + 2, 1, 2, wd[4])
        c.r(x1 - 2, y + 2, 1, 2, wd[4])
        rnd = random.Random(seed)
        x = x0 + 1
        while x < x1 - 3:
            w = rnd.choice((2, 3, 3, 4))
            potted(c, x + 1, y, w, rnd)
            x += w + 2 + rnd.randrange(2)
    c.mark("planters")
    c.r(2, 38, 1, 9, wd[3])  # plant stand legs under the left shelves
    c.r(17, 38, 1, 9, wd[3])
    c.mark()

    # hanging plant from the transom
    c.depth = 0.22
    c.r(30, 6, 1, 5, fr[0])
    c.r(28, 11, 5, 1, fr[1])
    c.r(27, 12, 7, 1, pt[0])
    c.r(28, 13, 5, 3, pt[1])
    c.r(28, 13, 1, 3, pt[0])
    c.r(32, 13, 1, 3, pt[2])
    c.r(29, 16, 3, 1, pt[3])
    foliage(c, 26, 9, 9, 4, lf, None, 5)
    for x, ln in ((26, 9), (28, 12), (31, 7), (33, 11), (34, 5)):
        for j in range(ln):
            c.r(x + (j // 4) % 2, 13 + j, 1, 1, lf[1] if j % 3 else lf[2])
        c.r(x + (ln // 4) % 2, 12 + ln, 1, 1, lf[0])

    tiles(c, lo, hi, cols, colors.get("floor", LIGHT_TERRACOTTA if light else TERRACOTTA))
    sh, sd = floor_shadow(c, cols)
    for x0, y0, x1, y1, a in ((40, 56, 60, 59, 110), (0, 64, 15, 67, 120), (45, 65, 55, 67, 90),
                              (63, 62, 77, 65, 120), (79, 60, 88, 63, 100), (-28, 56, -4, 59, 100),
                              (-36, 65, -24, 68, 110)):
        sd.ellipse([o + x0 * S, y0 * S, o + x1 * S, y1 * S], fill=FOG + (a,))
    if not night:  # sunlight falling through the panes
        for x in range(first(0, lo - 20, 20), hi, 20):
            room.window_light(sd, o, x + 2, x + 12, 51, 24, 6, 20)
    c.im.alpha_composite(sh)

    # bench with a cushion and a snake plant
    c.mark("bench")
    c.depth = 0.12
    c.r(41, 39, 16, 1, wd[2])  # backrest slats
    for y in (40, 43):
        c.r(40, y, 18, 2, wd[1])
        c.r(40, y + 1, 18, 1, wd[2])
    c.r(41, 42, 1, 7, wd[3])
    c.r(56, 42, 1, 7, wd[3])
    c.r(40, 49, 18, 1, wd[0])
    c.r(40, 50, 18, 2, wd[1])
    c.r(40, 52, 18, 1, wd[3])
    for x in (41, 56):
        c.r(x, 53, 1, 5, wd[3])
    c.r(41, 55, 16, 1, wd[4])
    cushion = colors.get("fabric", BENCH_CUSHION)
    c.r(42, 47, 9, 2, cushion[1])
    c.r(43, 47, 7, 1, cushion[0])
    c.r(42, 48, 9, 1, cushion[2])
    pot(c, 52, 49, 4, 3)
    for k, (dx, h) in enumerate(((-1, 3), (0, 5), (1, 6), (2, 4), (3, 5), (4, 2))):
        c.r(52 + dx, 46 - h, 1, h, lf[1] if k % 2 else lf[2])
        c.r(52 + dx, 46 - h, 1, 1, lf[0])

    # big floor pot with a monstera
    c.mark("monstera")
    c.depth = 0.04
    for x, y0 in ((3, 55), (5, 50), (7, 52), (9, 50), (11, 55)):  # stems
        c.r(x, y0, 1, 59 - y0, lf[3])
    for x, y, flip in ((-2, 49, False), (1, 42, False), (8, 43, True), (10, 49, True), (4, 51, False)):
        c.spr([r[::-1] if flip else r for r in MONSTERA], {"a": lf[0], "b": lf[1], "c": lf[2], "d": lf[3]},
              x * S, y * S)
    pot(c, 3, 66, 9, 7)

    # watering can beside the bench (the canvas draws it, so Blobby can carry it), small pots and a trowel
    c.mark("can")
    c.depth = 0.0
    c.spr(["..hhh......", ".h...h.....", "cCccccc...s", "cCcccccq.s.", "cCccccccs..", "cCcccccq...",
           ".qqqqqq...."], {"h": CAN[1], "c": CAN[1], "C": CAN[0], "q": CAN[3], "s": CAN[2]}, 45 * S, 60 * S)
    c.mark()
    pot(c, 12, 64, 4, 3)
    pot(c, 13, 61, 3, 2)
    c.r(15, 65, 3, 1, R["metal"][0])
    c.r(18, 65, 2, 1, wd[2])
    room.woven_mat(c, 15, 69, 18, 10, colors.get("rug_palette", PATIO_MAT))

    # wings: a citrus tree and stacked pots on the right, a potting table and a flowering shrub on the left
    c.depth = 0.06
    c.r(70, 44, 1, 13, wd[3])
    c.r(71, 44, 1, 13, wd[4])
    foliage(c, 62, 31, 17, 15, lf, None, 41)
    foliage(c, 64, 27, 12, 9, lf, None, 42)
    for x, y in ((66, 36), (71, 32), (74, 40), (68, 42), (73, 36), (64, 40)):
        c.r(x, y, 2, 2, "coin")
        c.r(x, y, 1, 1, "coin_hi")
    pot(c, 66, 64, 9, 7)
    for x, yb, w, h in ((80, 62, 6, 4), (81, 58, 5, 3), (82, 55, 4, 2)):
        pot(c, x, yb, w, h)
    c.r(-28, 45, 24, 1, wd[0])
    c.r(-28, 46, 24, 2, wd[2])
    for x in (-27, -6):
        c.r(x, 48, 1, 10, wd[3])
    c.r(-27, 54, 22, 1, wd[4])
    rnd = random.Random(9)
    for x in (-25, -18, -11):
        potted(c, x, 45, 3, rnd, 0.8)
    pot(c, -24, 58, 6, 3)
    pot(c, -33, 67, 7, 5)
    foliage(c, -36, 51, 13, 12, lf, "note_p", 51)

    gl, gd = layer(c)
    bulbs = [(x, 7 + (x // 5) % 2) for x in range(first(3, lo, 5), hi, 5)]

    def lights(on=False):
        c.depth = 0.0
        c.r(lo, 6, cols, 1, fr[3] if on else fr[2])
        for x, y in bulbs:
            c.r(x, y, 1, 1, "coin_hi" if on else (150, 140, 110))

    lights()
    if night:  # fairy lights strung along the beam, on the switchable light layer
        for x, y in bulbs:
            gd.ellipse([o + (x - 1) * S, (y - 1) * S, o + (x + 2) * S, (y + 2) * S], fill=P["coin_hi"] + (40,))
        gd.rectangle([0, 50 * S, cols * S, H], fill=P["coin_hi"] + (6,))
    return finish(c, cols, night, darken=0 if light else 80, vignette=vignette,
                  lamp_glow=gl, lit=(lambda: lights(True)) if night else None)


# ---------------------------------------------------------------- Lounge
LOUNGE_WALL = ramp(0x3e4a44, 0x36423d, 0x2e3935, 0x262f2d)
SUBWAY = ramp(0xe8dfca, 0xd3c8ae, 0xb0a48a, 0x8c8170)
AQUA = ramp(0xd2efea, 0xa9d8d1, 0x86bcb5, 0x5f918c)
CABINET = ramp(0x8fb3ad, 0x6f9893, 0x567e7a, 0x3e5e5c)
COPPER = ramp(0xf6c08e, 0xdc8f56, 0xb2683a, 0x7c4527)
BRASS = ramp(0xf0cd7a, 0xd9ac55, 0xa8823a)
PENDANT = 44  # the Lounge pendant shade's top row, a hand's width above the café table
PENDANT_MOUNT = -44  # an upper beam, below the repeating ceiling strip


def pendant_cord(c, frame, start, end, offset=0):
    c.mark("lamp")
    c.depth = 0.2
    c.r(21, start + offset, 1, end - start, frame[3])
TUB = ramp(0xffffff, 0xf2f5f8, 0xd5dde4, 0xb9c3cd, 0x8b97a3)
CHECKER = ((0xc9bc9c, 0xb2a587), (0x7f9589, 0x6a8076), 0x56635d)  # (top, body) per tile, then grout
LIGHT_CHECKER = ((0xd9c4a4, 0xc3ac8b), (0x9cad94, 0x839781), 0x6b796b)
KETTLE = ["...hhhh....", "..h....h...", "..h.kk.h..t", "...lLLl...g", "..bBbbbd..g", ".bBbbbbbd.g",
          ".bBbbbbbdg.", ".bbbbbbbdg.", "..dddddd..."]


def checker(c, lo, hi, cols, fl):
    """Cream and sage floor tiles, 8 x 4 cells, in a checker with grout lines, fading with distance."""
    tops = [(hexc(a), hexc(b)) for a, b in fl[:2]]
    for row, y in enumerate(range(48, c.im.height // S, 4)):
        c.depth = max(0.0, 0.42 - row * 0.06)
        for x in range(first(0, lo - 7, 8), hi, 8):
            top, body = tops[(x // 8 + row) % 2]
            c.r(x, y, 8, 3, body)
            c.r(x, y, 7, 1, top)
            c.r(x + 7, y, 1, 3, tuple(v - 14 for v in body))
            if random.Random(x * 17 + row).random() < 0.2:
                c.r(x + 2 + (x // 8) % 4, y + 1, 2, 1, top)
        c.r(lo, y + 3, cols, 1, hexc(fl[2]))
    c.depth = 0.0


def mug(c, x, yb, col, handle=True):
    c.r(x, yb - 2, 2, 2, col)
    c.r(x, yb - 2, 1, 2, tuple(min(255, v + 40) for v in col))
    if handle:
        c.r(x + 2, yb - 2, 1, 1, col)


def lounge(night=False, cols=60, ox=0, extra_floor=0, vignette=True, skip=(), light=False, **colors):
    """The Lounge: a kitchenette with a coffee kettle, a café table under a pendant, and a tiled bath alcove."""
    c, lo, hi = canvas(cols, ox, extra_floor, skip)
    o = ox * S
    wl, wd, fr, mt, cu, lf = LOUNGE_WALL, R["wood"], R["frame"], R["metal"], R["curtain"], R["leaf"]
    if light:
        wl = LIGHT_LOUNGE
    wl, cu = colors.get("wall", wl), colors.get("fabric", cu)
    gradient_rows(c, 0, 34, [wl[3], wl[2], wl[1]], lo, cols)
    for y in range(2, 34, 4):  # the office's dotted wallpaper, in sage
        for x in range(first((y // 4) % 2 * 2, lo, 4), hi, 4):
            c.r(x, y, 1, 1, tuple(v + 6 for v in wl[2]))
    c.depth = 0.38  # subway-tile wainscot
    c.r(lo, 34, cols, 1, SUBWAY[0])
    for row, y in enumerate(range(35, 46, 2)):
        for x in range(first(row % 2 * 2, lo - 3, 4), hi, 4):
            c.r(x, y, 3, 1, SUBWAY[1])
            c.r(x, y + 1, 3, 1, SUBWAY[2])
            c.r(x + 3, y, 1, 2, SUBWAY[3])
    c.depth = 0.3
    c.r(lo, 46, cols, 1, wd[3])
    c.r(lo, 47, cols, 1, wd[4])

    # window over the café table, with a gingham café curtain
    c.depth = 0.38
    c.r(23, 5, 11, 20, fr[2])
    c.r(23, 5, 11, 1, fr[0])
    c.r(23, 5, 1, 20, fr[1])
    skyc = sky(c, 24, 6, 9, 18, night, 21)
    if night:
        c.spr(*MOON, 25 * S, 7 * S)
    else:
        c.spr([".ww.", "wwwW"], {"w": "cloud", "W": skyc[0]}, 29 * S, 8 * S)
    c.r(28, 6, 1, 18, fr[1])
    c.r(24, 13, 9, 1, fr[1])
    c.depth = 0.3
    c.r(23, 15, 11, 1, wd[2])
    for x0 in (24, 29):
        for j in range(8):
            for i in range(4):
                if j == 7 and i % 2:
                    continue
                k = (i % 2 == 0) + (j % 2 == 0)
                c.r(x0 + i, 16 + j, 1, 1, (CREAM[0], hexc(0xeab3a6), cu[1])[k])
    c.r(22, 24, 13, 1, fr[0])
    c.r(22, 25, 13, 1, fr[3])
    rnd = random.Random(12)
    potted(c, 24, 24, 2, rnd, 0)
    potted(c, 31, 24, 2, rnd, 0)

    # open shelves over the counter: jars and plates above, mugs below
    c.depth = 0.3
    for y in (17, 25):
        c.r(8, y, 14, 1, wd[1])
        c.r(8, y + 1, 14, 1, wd[3])
        c.r(9, y + 2, 1, 1, wd[4])
        c.r(20, y + 2, 1, 1, wd[4])
    for x, h, fill in ((9, 4, "coffee"), (12, 3, CREAM[1]), (15, 4, R["pot"][1])):
        c.r(x, 17 - h, 2, h, (176, 198, 200))
        c.r(x, 18 - h, 2, h - 1, fill)
        c.r(x, 17 - h, 2, 1, wd[2])
    c.r(18, 12, 3, 5, TUB[1])  # plates on edge
    c.r(18, 12, 3, 1, TUB[0])
    c.r(19, 13, 1, 3, TUB[3])
    for i, (hi_, _) in enumerate(BOOKS[:4]):
        mug(c, 9 + i * 3, 25, hexc(hi_))

    # bath alcove: aqua tiles, shower, curtain rail and towel
    c.depth = 0.32
    c.r(36, 7, 26, 1, wl[0])
    c.r(36, 8, 1, 40, wl[0])
    c.r(61, 8, 1, 40, wl[0])
    for row, y in enumerate(range(8, 48, 2)):
        for x in range(37 - row % 2 * 2, 61, 4):
            x0, x1 = max(37, x), min(x + 3, 61)
            c.r(x0, y, x1 - x0, 1, AQUA[1])
            c.r(x0, y + 1, x1 - x0, 1, AQUA[2])
            if 37 <= x + 3 < 61:
                c.r(x + 3, y, 1, 2, AQUA[3])
    c.r(37, 8, 24, 1, AQUA[3])  # shadow under the lintel
    c.r(37, 8, 1, 40, AQUA[3])
    c.depth = 0.24
    c.r(40, 14, 1, 10, mt[0])  # shower pipe, head and taps
    c.r(40, 14, 3, 1, mt[0])
    c.spr(["hhhh", ".HH."], {"h": mt[0], "H": mt[1]}, 42 * S, 15 * S)
    for x, y in ((42, 18), (44, 18), (43, 20), (45, 20)):
        c.r(x, y, 1, 1, AQUA[0])
    c.r(39, 23, 3, 1, mt[0])
    c.mark("mirror")
    c.r(48, 21, 7, 16, AQUA[3])
    c.r(49, 20, 5, 1, BRASS[1])
    c.r(48, 21, 7, 15, BRASS[2])
    c.r(49, 21, 5, 14, AQUA[0])
    c.r(49, 22, 5, 13, AQUA[2])
    c.r(50, 23, 3, 5, AQUA[1])
    c.r(51, 24, 2, 1, AQUA[0])
    c.r(50, 25, 2, 1, AQUA[0])
    c.r(49, 35, 5, 1, BRASS[0])
    c.mark()
    c.r(42, 27, 6, 1, mt[0])  # towel bar and a striped towel
    c.r(43, 27, 4, 11, cu[1])
    c.r(43, 27, 4, 1, cu[0])
    c.r(43, 28, 1, 10, cu[0])
    c.r(46, 28, 1, 10, cu[2])
    for y in (34, 36):
        c.r(43, y, 4, 1, CREAM[0])
    c.r(37, 10, 24, 1, mt[0])  # curtain rail and rings
    c.r(37, 11, 24, 1, mt[2])
    shower = colors.get("fabric", MINT)
    stripes = (CREAM[0], shower[1], CREAM[1], shower[1], CREAM[0], shower[2])
    for i, col in enumerate(stripes):
        c.r(55 + i, 11, 1, 43, col)
    for x in range(55, 61, 2):
        c.r(x, 10, 1, 1, mt[3])

    c.depth = 0.0
    checker(c, lo, hi, cols, colors.get("floor", LIGHT_CHECKER if light else CHECKER))
    sh, sd = floor_shadow(c, cols)
    for x0, y0, x1, y1, a in ((-1, 48, 9, 52, 120), (7, 48, 23, 52, 110), (31, 69, 56, 76, 120),
                              (15, 71, 28, 76, 100), (8, 72, 16, 76, 80), (-12, 58, -1, 62, 100),
                              (63, 49, 70, 52, 90), (69, 58, 79, 62, 90), (-34, 48, -19, 52, 100)):
        sd.ellipse([o + x0 * S, y0 * S, o + x1 * S, y1 * S], fill=FOG + (a,))
    c.im.alpha_composite(sh)

    # retro fridge with a fruit bowl
    c.mark("fridge")
    c.depth = 0.12
    fz = CREAM
    c.r(1, 21, 6, 1, fz[1])
    c.r(0, 22, 8, 27, fz[1])
    c.r(1, 21, 5, 1, fz[0])
    c.r(0, 22, 1, 27, fz[0])
    c.r(7, 22, 1, 27, fz[2])
    c.r(0, 30, 8, 1, fz[2])
    c.r(6, 24, 1, 4, mt[0])
    c.r(6, 32, 1, 7, mt[0])
    c.r(2, 34, 2, 2, "note_y")
    c.r(4, 36, 1, 1, "note_p")
    c.r(2, 25, 1, 1, "c1")
    c.r(0, 49, 8, 1, mt[2])
    c.r(1, 50, 1, 1, mt[3])
    c.r(6, 50, 1, 1, mt[3])
    c.r(1, 20, 5, 1, wd[2])
    c.r(2, 19, 1, 1, "pep")
    c.r(3, 18, 2, 2, "coin")
    c.r(3, 18, 1, 1, "coin_hi")
    c.r(5, 19, 1, 1, lf[1])

    # kitchenette counter: butcher-block top, teal cabinets, the kettle and a mug
    c.mark("counter")
    c.r(8, 38, 14, 1, wd[0])
    c.r(8, 39, 14, 1, wd[2])
    c.r(8, 40, 14, 8, CABINET[1])
    for x in (9, 15):
        c.r(x, 41, 5, 6, CABINET[2])
        c.r(x, 41, 5, 1, CABINET[0])
        c.r(x + (4 if x < 12 else 0), 43, 1, 1, "gold_lo")
    c.r(8, 40, 1, 8, CABINET[0])
    c.r(8, 48, 14, 2, CABINET[3])
    c.mark("kettle")
    c.depth = 0.06
    c.r(9, 37, 9, 1, mt[2])  # hob plate
    c.spr(KETTLE, {"h": wd[1], "k": wd[4], "l": COPPER[2], "L": COPPER[1], "b": COPPER[1], "B": COPPER[0],
                   "d": COPPER[3], "g": COPPER[2], "t": COPPER[3]}, 8 * S, 28 * S)
    mug(c, 19, 38, TUB[1])
    c.r(19, 36, 2, 1, "coffee")
    c.r(20, 34, 1, 1, (200, 200, 210))
    c.r(19, 33, 1, 1, (200, 200, 210))

    floor_rect = c.r
    def furniture(dx, dy):
        return lambda x, y, *args: floor_rect(x + dx, y + dy, *args)

    # The bath mat and tub form one foreground zone at the mouth of the tiled alcove.
    c.r = furniture(-5, 7)
    c.mark()
    mat = colors.get("rug_palette", BATH_MAT)
    c.r(42, 66, 14, 4, mat[1])
    c.r(43, 69, 12, 1, mat[0])
    c.mark("tub")
    c.depth = 0.04
    c.r(39, 52, 19, 1, TUB[1])
    c.r(38, 53, 21, 3, TUB[3])
    c.r(39, 53, 19, 1, TUB[4])
    c.r(38, 53, 1, 3, TUB[1])
    c.r(58, 53, 1, 3, TUB[2])
    c.mark("tub-front")
    c.r(37, 56, 23, 1, TUB[0])
    c.r(37, 57, 23, 1, TUB[2])
    c.r(38, 58, 21, 5, TUB[1])
    c.r(38, 58, 1, 5, TUB[0])
    c.r(57, 58, 2, 5, TUB[2])
    c.r(39, 63, 19, 1, TUB[2])
    c.r(41, 64, 15, 1, TUB[3])
    for x in (40, 55):
        c.r(x, 65, 2, 1, "foot")
        c.r(x + (0 if x < 50 else 1), 66, 1, 1, "gold_lo")
    c.mark("tub")
    c.r(40, 51, 2, 1, CREAM[0])  # candles on the far rim
    c.r(40, 50, 1, 1, "gold" if night else CREAM[2])
    c.mark()

    # The table belongs to the kitchenette, with open floor between it and the bath.
    c.r = furniture(-7, 9)
    c.mark("table")
    c.depth = 0.08
    c.r(26, 50, 5, 1, wd[1])  # the far stool, half hidden
    c.r(26, 51, 5, 1, wd[3])
    c.r(27, 52, 1, 2, mt[2])
    c.r(29, 52, 1, 2, mt[2])
    c.depth = 0.04
    c.r(23, 53, 11, 1, wd[0])
    c.r(22, 54, 13, 1, wd[1])
    c.r(22, 55, 13, 1, wd[3])
    c.r(25, 56, 7, 1, wd[4])
    c.r(28, 56, 1, 8, mt[1])
    c.r(26, 63, 5, 1, mt[1])
    c.r(25, 64, 7, 1, mt[2])
    c.r(32, 51, 1, 2, MINT[1])  # bud vase
    c.r(32, 50, 1, 1, "note_p")
    c.r(16, 57, 6, 1, wd[0])
    c.r(16, 58, 6, 1, wd[2])
    for x in (16, 21):
        c.r(x, 59, 1, 7, mt[2])
    c.r(17, 62, 4, 1, mt[2])
    c.mark()
    c.r = floor_rect

    # wings: an open pantry, a floor plant and a print on the left; a towel ladder, laundry and a plant on the right
    c.depth = 0.12
    c.r(-34, 20, 1, 30, wd[3])
    c.r(-20, 20, 1, 30, wd[3])
    rnd = random.Random(31)
    for y in (27, 35, 43):
        c.r(-34, y, 15, 1, wd[1])
        c.r(-34, y + 1, 15, 1, wd[3])
        for x in range(-32, -21, 3):
            if rnd.random() < 0.5:
                mug(c, x, y, hexc(rnd.choice(BOOKS)[0]), handle=False)
            else:
                c.r(x, y - 3, 2, 3, (176, 198, 200))
                c.r(x, y - 2, 2, 2, rnd.choice(("coffee", CREAM[1], R["pot"][1])))
    frame_art(c, -14, 12, 8, 10, [hexc(0xce9178), hexc(0xdcdcaa), hexc(0x6a9955)])
    c.mark("pantry-planter")
    pot(c, -10, 60, 7, 6)
    foliage(c, -13, 43, 13, 12, lf, None, 33)
    c.mark("towel-ladder")
    c.depth = 0.1
    for x in (64, 68):
        c.r(x, 26, 1, 25, wd[2])
    for y in range(29, 50, 5):
        c.r(64, y, 5, 1, wd[3])
    c.r(64, 30, 5, 6, AQUA[1])
    c.r(64, 30, 5, 1, AQUA[0])
    c.r(65, 41, 3, 5, cu[1])
    frame_art(c, 74, 14, 7, 8, [hexc(0x569cd6), hexc(0x4ec9b0)])
    c.mark("laundry")
    c.r(70, 53, 8, 7, wd[1])
    for x in range(70, 78, 2):
        c.r(x, 53, 1, 7, wd[2])
    c.r(70, 52, 8, 1, wd[0])
    c.r(71, 51, 3, 1, CREAM[0])
    c.r(74, 50, 3, 2, MINT[1])
    c.mark("laundry-planter")
    potted(c, 84, 60, 5, random.Random(8), 0)
    c.mark()

    shade_rows = ["..sss..", ".sSsss.", "sSssssq", "qqqqqqq"]
    pendant_cord(c, fr, 0, PENDANT)
    c.r(20, PENDANT - 1, 3, 1, BRASS[2])
    c.spr(shade_rows, {"s": BRASS[1], "S": BRASS[0], "q": BRASS[2]}, 18 * S, PENDANT * S)
    c.r(21, PENDANT + 4, 1, 1, BRASS[2])
    c.mark()

    # daylight through the window stays in the picture; the pendant's own light is the room's switchable light layer
    gl, gd = layer(c)
    lg, ld = layer(c)
    a = 20 if night else 10
    for k in (3, 2, 1):
        rx, ry = 4 + 3 * k, 3 + 2 * k
        ld.ellipse([o + (21.5 - rx) * S, (PENDANT + 3 - ry) * S, o + (21.5 + rx) * S, (PENDANT + 3 + ry) * S], fill=LAMP_LIGHT + (a,))
    ld.ellipse([o + 10 * S, 58 * S, o + 31 * S, 72 * S], fill=LAMP_LIGHT + (a,))
    if night:
        ld.ellipse([o + 37 * S, 47 * S, o + 45 * S, 53 * S], fill=LAMP_LIGHT + (24,))
        ld.rectangle([o + 8 * S, 27 * S, o + 22 * S, 38 * S], fill=LAMP_LIGHT + (12,))  # under-shelf strip
    else:  # daylight from the window
        room.window_light(gd, o, 22, 34, 49, 14, 3, 26)

    def lamps():
        c.mark("lamp")
        c.depth = 0.2
        c.spr(shade_rows, {"s": BRASS[0], "S": SHADE_LIT[1], "q": SHADE_LIT[0]}, 18 * S, PENDANT * S)
        c.depth = 0.0
        c.r(21, PENDANT + 4, 1, 1, SHADE_LIT[1])
        if night:  # the pendant's glint on the tub
            c.mark("tub")
            c.r(40, 50, 1, 1, "gold")
        c.mark()

    return finish(c, cols, night, gl, darken=0 if light else 80, vignette=vignette, lamp_glow=lg, lit=lamps)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(tempfile.gettempdir(), "blobby-places"))
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    for name, fn in (("nook", nook), ("glasshouse", glasshouse), ("lounge", lounge)):
        for night in (False, True):
            path = os.path.join(args.out, name + ("-night" if night else "") + ".png")
            fn(night=night, cols=120, ox=30).save(path)
            print(path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
