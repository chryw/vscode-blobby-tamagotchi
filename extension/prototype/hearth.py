"""Generate the dual-screen study's office image (Pillow)."""
import argparse
import random
from pathlib import Path

from PIL import Image, ImageDraw


def room(office=False):
    w, h = (320, 180) if office else (640, 400)
    joint = 127 if office else 303
    im = Image.new("RGB", (w, h), "#1e2633")
    d = ImageDraw.Draw(im)
    rng = random.Random(19)
    r, p, line = d.rectangle, d.polygon, d.line
    r((0, 0, w, joint), "#252d3b")
    r((0, 0, w, 13), "#1b2432")
    r((0, 14, w, 15), "#39404b")
    for x in range(2, w, 25):
        line((x, 17, x, joint), "#29313e")
    r((0, joint - 39, w, joint), "#27343c")
    r((0, joint - 40, w, joint - 38), "#475051")
    for x in range(-9, w, 36):
        r((x, joint - 33, x + 30, joint - 8), "#344249")
        r((x + 2, joint - 32, x + 28, joint - 9), "#29383f")
    r((0, joint - 5, w, joint), "#454148")
    r((0, joint + 1, w, h), "#3d3337")
    y = joint + 1
    row = 0
    while y < h:
        high = 6 + row * 2
        for x in range(-92 + (row * 31) % 67, w, 93):
            r((x, y + 1, x + 91, y + high - 1), rng.choice(("#504040", "#4b3d3e", "#554341")))
            for _ in range(3):
                u, v = x + rng.randrange(5, 66), y + rng.randrange(2, high)
                line((u, v, u + rng.randrange(7, 24), v), "#554746")
        y += high
        row += 1
    return im


def window(d, x, y, w, h, drift=0):
    r, p, line = d.rectangle, d.polygon, d.line
    r((x - 5, y - 5, x + w + 5, y + h + 4), "#151d29")
    r((x - 2, y - 2, x + w + 2, y + h + 2), "#656263")
    r((x, y, x + w, y + h), "#303c59")
    r((x, y + h // 2, x + w, y + h), "#47576a")
    d.ellipse((x + w - 24, y + 8, x + w - 15, y + 17), fill="#b1b49f")
    for u, v in ((7, 12), (22, 9), (35, 18), (49, 6)):
        if u < w:
            r((x + u, y + v, x + u + 1, y + v), "#929baa")
    for u, v, size in ((8, 21, 13), (30, 29, 18), (49, 18, 10)):
        a = min(w - size - 1, u + drift) + x
        r((a, y + v, a + size, y + v + 1), "#5a657a")
        r((a + 2, y + v - 1, a + size - 3, y + v - 1), "#5a657a")
    ridge = [(x + i, y + h - 8 - (i * 7 % 13) // 2) for i in range(0, w + 1, 2)]
    p(ridge + [(x + w, y + h), (x, y + h)], "#293d48")
    line((x + w // 2, y, x + w // 2, y + h), "#68666d", width=3)
    line((x, y + h // 2, x + w, y + h // 2), "#68666d", width=3)
    r((x - 7, y + h + 2, x + w + 7, y + h + 5), "#756662")


def plant(d, x, y, size, tone):
    r, p = d.rectangle, d.polygon
    for dx, dy in ((-7, -10), (9, -14), (-9, -19), (2, -24), (7, -7)):
        d.line((x, y, x + dx * size // 10, y + dy * size // 10), "#49695e", width=2)
        u, v = x + dx * size // 10, y + dy * size // 10
        p([(u - 5, v - 2), (u + 2, v - 3), (u + 6, v), (u + 2, v + 3), (u - 3, v + 2)], tone)
    p([(x - 7, y), (x + 7, y), (x + 5, y + 10), (x - 5, y + 10)], "#816057")
    r((x - 8, y, x + 8, y + 2), "#a07862")


def office_scene():
    im = room(True)
    d = ImageDraw.Draw(im)
    r = d.rectangle
    window(d, 30, 32, 70, 50)
    r((11, 30, 17, 125), "#586168")
    r((15, 33, 26, 125), "#323e43")
    r((219, 92, 301, 98), "#8a6756")
    r((221, 98, 298, 106), "#594244")
    r((225, 105, 230, 140), "#554345")
    r((290, 105, 295, 140), "#554345")
    r((245, 70, 276, 87), "#151f29")
    r((248, 73, 273, 84), "#3a565d")
    r((257, 87, 262, 91), "#637476")
    r((249, 76, 270, 77), "#77a096")
    r((249, 80, 265, 80), "#609185")
    plant(d, 288, 82, 9, "#64877a")
    plant(d, 43, 113, 15, "#71907a")
    d.polygon([(114, 139), (211, 139), (233, 169), (87, 169)], "#32353e")
    d.polygon([(116, 141), (209, 141), (225, 164), (95, 164)], "#496963")
    d.line([(103, 161), (218, 161)], "#769084", 2)
    return im


if __name__ == "__main__":
    # The Agents background is the pixelcore scene in extension/prototype/blobby-house/main.js.
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    office_scene().save(args.output / "hearth-office.png")
