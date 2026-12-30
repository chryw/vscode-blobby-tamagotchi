#!/usr/bin/env python3
"""Frame native Blobby emulator captures without adding in-game text or art."""

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / "assets" / "images" / "blobby" / "listing"
SIZE = (1152, 1536)
GAP = 40


def screen(name, scale, crop=None, *, dev_badge=False):
    with Image.open(OUT / "screens" / f"{name}.png") as source:
        image = source.convert("RGB")
    if image.size != (240, 320):
        raise ValueError(f"{name}: expected a native 240x320 capture")
    if dev_badge:
        # Replace the Dev badge with the adjacent repeating wall texture.
        image.paste(image.crop((62, 0, 86, 16)), (110, 0))
    if crop:
        image = image.crop(crop)
    return image.resize((image.width * scale, image.height * scale), Image.Resampling.NEAREST)


def sheet(name, *rows):
    canvas = Image.new("RGB", SIZE, (15, 23, 34))
    draw = ImageDraw.Draw(canvas)
    heights = [max(image.height for image in row) for row in rows]
    y = (canvas.height - sum(heights) - GAP * (len(rows) - 1)) // 2
    for row, height in zip(rows, heights):
        x = (canvas.width - sum(image.width for image in row) - GAP * (len(row) - 1)) // 2
        for image in row:
            top = y + (height - image.height) // 2
            draw.rectangle((x - 6, top - 6, x + image.width + 5, top + image.height + 5), fill=(52, 70, 92))
            canvas.paste(image, (x, top))
            x += image.width + GAP
        y += height + GAP
    canvas.save(OUT / f"blobby-{name}.png", optimize=True)


if __name__ == "__main__":
    sheet("cover", (screen("room-desk", 4, dev_badge=True),))
    sheet("gestures", (screen("room-petting", 2, dev_badge=True), screen("room-bath", 2, dev_badge=True)),
          (screen("room-full-smile", 4, (0, 168, 240, 320)),))
    sheet("needs", (screen("room-starved", 2, dev_badge=True), screen("room-stinky", 2, dev_badge=True)),
          (screen("room-decor-2", 2), screen("room-settings", 2)))
    sheet("closet", (screen("closet-look", 3, (0, 36, 240, 274)),),
          (screen("closet-gear", 3, (0, 36, 240, 274)),))
    sheet("earn-learn", (screen("quiz-pick", 2), screen("takeaway", 2)),
          (screen("punchline", 4, (0, 0, 240, 146)),))
