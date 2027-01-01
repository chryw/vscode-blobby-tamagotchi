"""Bundle the existing Passport art and care rules for the local canvas plugin."""
import base64
from contextlib import contextmanager
import json
from pathlib import Path
import random
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import gen_blobby_places as places
import gen_blobby_room as room
import gen_blobby_sprites as sprites
from PIL import Image, ImageChops

target = Path(__file__).with_name("com.github.copilot") / "extensions" / "tamagotchi" / "game" / "assets"
target.mkdir(parents=True, exist_ok=True)

# The canvas shows more of the room on wide screens: the Passport room sits at cell OX of a COLS-cell canvas.
COLS, OX = 512, 226
stage = dict(cols=COLS, ox=OX, extra_floor=80, vignette=False)
# The Office spreads its furniture to the edges on the canvas, leaving the middle of the floor open.
office_stage = dict(stage, spread=True, window_pool=False)
# Wall, cornice and ceiling above each room, so tall panels reveal the room's own architecture. The renderer repeats
# the top REPEAT cells (one beam bay, or one glass bay) for anything taller and the last floor rows for anything deeper.
UP, REPEAT = 64, 16


def upper(kind, night=False, wall=None, light=False, frame=None):
    S, wd, fr = room.S, room.R["wood"], room.R["frame"]
    if light and kind == "greenhouse":
        fr = places.LIGHT_GLASS_FRAME
    fr = frame or fr
    c = room.Canvas(w=COLS * S, h=UP * S, fill=room.FOG + (255,))
    c.ox, lo = OX, -OX
    row = lambda y: UP + y  # room cell row (negative above the room) to a row of this strip
    if kind == "greenhouse":
        sky = room.R["sky_night"] if night else room.R["sky_day"]
        c.depth = 0.3
        c.r(lo, 0, COLS, UP, sky[0])
        rnd = random.Random(11)
        for _ in range(COLS // 3):
            x, y = lo + rnd.randrange(COLS), rnd.randrange(UP - 6)
            c.r(x, y, 1, 1, "star" if night else sky[1])
        for y in range(-63, 0, REPEAT):  # transoms one glass bay apart
            c.r(lo, row(y), COLS, 1, fr[1])
            c.r(lo, row(y) + 1, COLS, 1, fr[2])
        for x in range(room.first(0, lo - 1, 10), COLS - OX, 10):  # mullions continue the walls'
            c.r(x, 0, 1, UP, fr[1])
            c.r(x + 1, 0, 1, UP, fr[2])
    else:
        nook = kind == "nook"
        wl = wall or (places.NOOK_WALL if nook else room.R["wall"])
        c.r(lo, row(-14), COLS, 14, wl[3])
        step, period, ink = (6, 6, 7) if nook else (4, 4, 6)
        for y in range(-2, -15, -period):  # the wallpaper's own pattern, in phase with the room below
            for x in range(room.first((y // period) % 2 * (3 if nook else 2), lo, step), COLS - OX, step):
                c.r(x, row(y), 1, 1, tuple(v + ink for v in wl[2]))
        c.depth = 0.35
        c.r(lo, row(-14), COLS, 2, wl[3])
        for y, k in ((-18, 4), (-17, 1), (-16, 2), (-15, 3)):  # cornice
            c.depth = 0.2
            c.r(lo, row(y), COLS, 1, wd[k])
        c.depth = 0.5
        c.r(lo, 0, COLS, row(-18), wl[3])
        # Beams recede toward the wall: thinner and closer together near the cornice.
        for depth, (top, thick) in zip((0.42, 0.34, 0.26, 0.18), ((-23, 2), (-32, 3), (-44, 4), (-59, 5))):
            c.depth = depth
            c.r(lo, row(top), COLS, thick, wd[3])
            c.r(lo, row(top), COLS, 1, wd[4])
            c.r(lo, row(top + thick - 1), COLS, 1, wd[1])
        c.depth = 0.2  # a pendant lamp over the middle of the room
        if kind == "lounge":
            places.pendant_cord(c, fr, places.PENDANT_MOUNT, 0, UP)
            c.mark()
        else:
            c.r(30, 0, 1, row(-27), fr[3])
            c.r(28, row(-27), 4, 1, "gold_lo")
            c.r(27, row(-26), 6, 1, "gold")
            c.r(26, row(-25), 8, 1, "gold_lo")
        if not night and kind != "lounge":
            c.depth = 0.0
            c.r(29, row(-24), 2, 1, (255, 230, 170))
    c.depth = 0.0
    if night and kind != "office" and not light:
        dark = Image.new("RGBA", c.im.size, room.FOG + (80,))
        c.im.alpha_composite(dark)
    return c.done()


def tall(image, kind, **options):
    top = upper(kind, **options)
    out = Image.new("RGBA", (image.width, top.height + image.height))
    out.paste(top, (0, 0))
    out.paste(image, (0, top.height))
    light = getattr(image, "light", None)
    if light:  # the room's switchable lights, placed like the room and kept off the picture
        out.light = Image.new("RGBA", out.size)
        out.light.paste(light, (0, top.height))
    return out


def lit(plate):
    out = plate.copy()
    if getattr(plate, "light", None):
        out.alpha_composite(plate.light)
    return out




def objects(image, kind, skip=()):
    """Pack painted fragments of the same object into one room-space cover mask."""
    fragments = {}
    for plate, dy in ((image, 0), (upper(kind), -UP * room.S)):
        for name, mask in plate.objects:
            if name in skip:
                continue
            x0, y0, x1, y1 = mask.getbbox()
            fragments.setdefault(name, []).append((mask.crop((x0, y0, x1, y1)), x0, y0 + dy))
    out = []
    for name, parts in fragments.items():
        left, top = min(x for _, x, _ in parts), min(y for _, _, y in parts)
        width = max(x + part.width for part, x, _ in parts) - left
        height = max(y + part.height for part, _, y in parts) - top
        mask = Image.new("1", (width, height))
        for part, x, y in parts:
            mask.paste(part, (x - left, y - top), part)
        out.append({"id": name, "box": [left - OX * room.S, top, width, height],
                    "mask": base64.b64encode(mask.tobytes()).decode("ascii")})
    return out


OFFICE_LIGHT = dict(wall=room.LIGHT_WALL, panel=room.LIGHT_PANEL, floor=room.LIGHT_OAK)


def office_art(light=False, **options):
    return room.room(**((OFFICE_LIGHT if light else {}) | options))


def wall_for(key, light):
    if light:
        return {"office": room.LIGHT_WALL, "nook": places.LIGHT_NOOK, "lounge": places.LIGHT_LOUNGE}.get(key)
    return places.LOUNGE_WALL if key == "lounge" else None


SEA_GLASS = room.ramp(0x9bd3c2, 0x6da998, 0x4c8276, 0x355d5b)
PLANTS = dict(leaf=room.ramp(0xb7d18a, 0x91ba79, 0x649668, 0x4c715a),
              pot=room.ramp(0xc19b7c, 0xaf8a72, 0x835e55, 0x544452))


@contextmanager
def plants_for(slot):
    # The shared plant helpers read these ramps, including small plants painted into furniture.
    original = {key: room.R[key] for key in PLANTS} if slot == 6 else {}
    if original:
        room.R.update(PLANTS)
    try:
        yield
    finally:
        room.R.update(original)


def place_decor(key, light):
    for index, (_, palette) in enumerate(room.RUGS[1:], 1):
        yield 1, index, dict(rug_palette=palette)
    yield 2, 1, dict(fabric=SEA_GLASS)
    wall = (room.ramp(0xcddecf, 0xb9cdbf, 0xa5bcaf, 0x8eaa9b) if light
            else room.ramp(0x2f4546, 0x293f45, 0x22343d, 0x182732))
    if key == "greenhouse":
        frame = (room.ramp(0xdac6a7, 0xc3a980, 0x9d8160, 0x715940) if light
                 else room.ramp(0x907864, 0x72594c, 0x56443e, 0x403334))
        yield 3, 1, dict(frame=frame)
    else:
        yield 3, 1, dict(wall=wall, panel=wall[1:])
    if key == "lounge":
        floor = (((0xcbaaa4, 0xb79491), (0xa6a7b3, 0x9092a3), 0x727385) if light
                 else ((0xac8d80, 0x98786f), (0x7d7b8a, 0x6a6777), 0x555364))
    elif key == "greenhouse":
        floor = (room.ramp(0xc8afa0, 0xb59a8b, 0xa5897d, 0x91786d, 0x705952) if light
                 else room.ramp(0xa1867a, 0x8c7065, 0x785f57, 0x674f48, 0x4f3d37))
    else:
        floor = (room.ramp(0xc3a3a2, 0xae8b89, 0x9b7777, 0x8a676a, 0x684d50) if light
                 else room.ramp(0x977965, 0x785c51, 0x674f48, 0x533f40, 0x382e34))
    yield 4, 1, dict(floor=floor)
    yield 6, 1, {}


decor_bounds = {}


def save_overlay(base, image, name):
    r, g, b = ImageChops.difference(base.convert("RGB"), image.convert("RGB")).split()
    mask = ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda p: 255 if p else 0)
    box = mask.getbbox()
    if not box:
        raise ValueError(f"{name} does not change any room pixels")
    crop = Image.new("RGBA", (box[2] - box[0], box[3] - box[1]))
    crop.paste(image.crop(box), mask=mask.crop(box))
    crop.save(target / f"{name}.png")
    decor_bounds[name] = box[:2]


office = room.room(**office_stage)
layout = {"office": objects(office, "office")}
base = tall(office, "office")
base.save(target / "room.png")
variants = [
    [dict(bed=i) for i in range(1, 4)], [dict(rug=i) for i in range(1, 4)],
    [dict(curtain=SEA_GLASS)],
    [dict(wall=room.ramp(0x2f4546, 0x293f45, 0x22343d, 0x182732))],
    [dict(floor=room.ramp(0x977965, 0x785c51, 0x674f48, 0x533f40, 0x382e34))],
    [dict(clock=room.hexc(0x7dbaa9))],
    [PLANTS],
]
for light in (False, True):
    suffix = "-light" if light else ""
    matching_base = base
    if light:
        matching_base = tall(office_art(light=True, **office_stage), "office", wall=room.LIGHT_WALL)
        matching_base.save(target / "room-light.png")
    for slot, choices in enumerate(variants):
        for index, options in enumerate(choices, 1):
            if light and slot == 3:
                options = dict(wall=room.ramp(0xcddecf, 0xb9cdbf, 0xa5bcaf, 0x8eaa9b))
            if light and slot == 4:
                options = dict(floor=room.ramp(0xc3a3a2, 0xae8b89, 0x9b7777, 0x8a676a, 0x684d50))
            image = tall(office_art(light=light, **office_stage, **options), "office",
                         wall=options.get("wall", wall_for("office", light)))
            save_overlay(matching_base, image, f"decor-{slot}-{index}{suffix}")

for name in ("duck", "bug", "dust", "crate", "heart", "tub", "foam", "stink", "token", "cookie", "chips", "pizza"):
    room.PROPS[name].save(target / f"{name}.png")
room.sprite(["occco.", "owwwoo", "owwwow", "owwwoo", ".ooo.."],
            {"o": (135, 95, 73), "w": "bowl", "c": "coffee"}).save(target / "java.png")
room.sprite([".ll.", "llll", "lHLL", ".LL."],
            {"H": (228, 198, 255), "l": (180, 138, 220), "L": (131, 88, 172)}).save(target / "ball.png")
night_window = room.crop(room.room(night=True, **office_stage), "window", OX)
day_window = room.crop(office, "window", OX)
r, g, b = ImageChops.difference(day_window.convert("RGB"), night_window.convert("RGB")).split()
night_window.putalpha(ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda p: 255 if p else 0))
night_window.save(target / "night.png")
# Things Blobby picks up are drawn by the canvas, so they can leave their spot without a hole in the art.
MOVABLE = {"greenhouse": ("can",)}
PLACES = (("nook", places.nook), ("greenhouse", places.glasshouse), ("lounge", places.lounge))
for key, scene in PLACES:
    skip = MOVABLE.get(key, ())
    day = scene(**stage, skip=skip)
    layout[key] = objects(day, key, skip)
    for light in (False, True):
        for night in (False, True):
            art = scene(night=night, light=light, **stage, skip=skip) if light or night else day
            suffix = ("-light" if light else "") + ("-night" if night else "")
            plate = tall(art, key, night=night, light=light, wall=wall_for(key, light))
            plate.save(target / f"place-{key}{suffix}.png")
            box = plate.light.getbbox() or (0, 0, 1, 1)  # the Patio's daytime string lights are drawn by the canvas
            plate.light.crop(box).save(target / f"light-{key}{suffix}.png")
            decor_bounds[f"light-{key}{suffix}"] = box[:2]
            for slot, index, options in place_decor(key, light):
                palette = {name: options[name] for name in ("wall", "frame") if name in options}
                with plants_for(slot):
                    variant = tall(scene(night=night, light=light, **stage, skip=skip, **options),
                                   key, night=night, light=light, **(dict(wall=wall_for(key, light)) | palette))
                save_overlay(plate, variant, f"decor-{key}-{slot}-{index}{suffix}")
(target / "objects.json").write_text(json.dumps(layout, separators=(",", ":")), encoding="utf-8")
(target / "decor.json").write_text(json.dumps(decor_bounds, separators=(",", ":")), encoding="utf-8")

# Blobby Bridge's chat backdrop: each room as one full scene at the canvas's own scale (1 room pixel per CSS pixel),
# ceiling to a short run of floor, by day and by night.
backdrop = ROOT / "vscode" / "bridge" / "backdrop"
backdrop.mkdir(exist_ok=True)
scene_stage = dict(cols=COLS, ox=OX, extra_floor=16, vignette=False)
for key, scene in (("office", lambda **o: office_art(spread=True, **o)), *PLACES):
    for light in (False, True):
        for night in (False, True):
            suffix = ("-light" if light else "") + ("-night" if night else "")
            plate = lit(tall(scene(night=night, light=light, **scene_stage), key, night=night, light=light,
                             wall=wall_for(key, light))).convert("RGB")
            plate.save(backdrop / f"{key}{suffix}.png", optimize=True)


def image(img):
    return [img.w, img.h, base64.b64encode(bytes(img.px)).decode("ascii")]


def animation(move):
    result = []
    for frame in move.frames:
        pose, head, eye, mirror = sprites.rig_frame(frame.track, frame.rig)
        face = frame.gear and (frame.talk or not sprites.has_baked_face(frame.body))
        emote_at = (eye or ([56, 60] if frame.rig <= 3 else sprites.DEFAULT_EYE)) if face and (eye or frame.track == "love") else None
        result.append([image(frame.body), frame.ms, frame.dx, frame.dy, frame.flip,
                       pose, head if frame.gear else None, eye if frame.gear else None, mirror, emote_at])
    return result


moves_source = sprites.build_moves()
emotes_source = sprites.build_emotes()
gear_source = sprites.build_gear()
moves = [animation(move) for move in moves_source]
emotes = [image(sprites.grid_img(grid)) for _, grid, _ in emotes_source]
gear = [None] + [{
    "covers": item.covers,
    "eye": image(item.eye) if item.eye else None,
    "eyeMirrors": item.eye_mirrors,
    "poses": {pose: [image(back) if back else None, image(front) if front else None, pivot]
              for pose in sprites.POSES if (cells := sprites.head_cells(item, pose))
              for back, front, pivot in [cells]},
} for item in gear_source]
(target / "sprites.json").write_text(json.dumps({
    "moves": moves, "emotes": emotes, "gear": gear, "palette": sprites.PAL.colors,
    "looks": [sprites.look_colors(color) for _, color in sprites.LOOKS],
}, separators=(",", ":")), encoding="utf-8")

for source in ("vscode/bridge/pet.cjs", "vscode/bridge/house.cjs", "vscode/bridge/sources.cjs", "assets/fonts/VT323-Regular.ttf",
               "assets/fonts/OFL.txt", "assets/blobby/NOTICE.md", "assets/icons/LICENSE-lucide", "LICENSE"):
    shutil.copyfile(ROOT / source, target / Path(source).name)
ws = Path(subprocess.check_output(
    ["node", "-p", "require.resolve('ws/package.json')"], cwd=ROOT / "vscode" / "bridge", text=True).strip()).parent
ws_target = target / "node_modules" / "ws"
shutil.copytree(ws / "lib", ws_target / "lib", dirs_exist_ok=True)
for name in ("package.json", "index.js", "LICENSE"):
    shutil.copyfile(ws / name, ws_target / name)
for name in room.ICONS:
    shutil.copyfile(ROOT / "assets" / "icons" / f"{name}.png", target / f"icon-{name}.png")
# Canvas-only Lucide icons, rasterized 1-bit at 24 px like the firmware set.
for icon in Path(__file__).with_name("icons").glob("*.png"):
    shutil.copyfile(icon, target / f"icon-{icon.name}")

for state in ("rest", "working", "waiting"):
    art = subprocess.check_output(["node", "-e",
        "process.stdout.write(require('./vscode/bridge/room.cjs').renderRoom(process.argv[1]))", state], cwd=ROOT)
    (target / f"ambient-{state}.svg").write_bytes(art)

frame = sprites.compose(moves_source[0], 0, emotes_source[2], gear_source[1])
preview = sprites.to_pil(frame, "insiders").convert("RGBA")
alpha = preview.getchannel("A")
alpha.putdata([255 if pixel else 0 for pixel in frame.px])
preview.putalpha(alpha)
preview.save(target / "native-sample.png")
