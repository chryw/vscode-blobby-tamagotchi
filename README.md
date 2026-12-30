# Blobby

An English-language pixel pet for FoloToy AI Passport (Standard and Motion).
Created by [@chryw](https://github.com/chryw).
No network or account is required to hatch and care for Blobby.

## On the device

Blobby starts as an egg. Tap **OK** five times to hatch it, or hold **OK** to
read the manual while it's still in the shell.

The home screen is just Blobby's room: no text, no meters. Blobby wanders the
rug, and the room shows how it is doing.

| Blobby needs | What you see |
| --- | --- |
| Food | A thought bubble with a token; the bowl runs empty |
| A bath | Stink lines and smudges |
| Cleaning | Bugs and dust bunnies on the floor |
| Fun | A grumpy face |
| Rest | A sleepy face |
| Repair | Glitch bars and a red desk lamp |

The desk lamp has one job: tell you how Blobby is doing. Green means all good.
Yellow means something needs care. Red means Blobby is glitching. The wall clock shows the real local
time, and the window turns to night between 19:00 and 07:00. A Wi-Fi icon
appears at the top while Blobby is online.

| Button | Tap | Double-tap | Hold |
| --- | --- | --- | --- |
| UP | Pat | Fetch the duck | Hug |
| DOWN | Poke | Squash a bug | Lights off / on |
| OK | Menu | Quick snack | Stats |

The **OK** menu is a carousel along the bottom. **UP / DOWN** choose, **OK**
opens, and holding **OK** closes it. Blobby moves up so it stays visible.

- **Feed** offers five snacks. Each costs tokens, and better snacks unlock at
  higher levels.
- **Play**, **Bath**, **Clean**, and **Patch** each play their own scene in
  the room.
- **Lights** puts Blobby to bed.
- **Side gig** sends Blobby to the desk to earn tokens.
- **Field Notes** has short readings, untimed quizzes, puzzles, and jokes.
  Complete a reading or puzzle to earn XP and tokens once, even if you skip
  the question. Jokes just have a punchline.
- **Drops** opens a crate for every 5 XP. A parachute brings in the next Look,
  Move, Emote, or Gear item.
- **Closet** mixes the four slots freely: 24 items each, with 3 unlocked from
  the start. Colors are Looks. Locked items show a silhouette.
- **Room** changes the bed and rug. A new piece unlocks at each level from 2
  to 7.
- **Stats** has three pages: meters and level, the Agent desk, and gestures.
- **Help** has a four-page play guide and About. Before hatching, hold **OK**
  to open it. Yellow highlights mark buttons, menu items, and cues to look
  for in the room. Use **UP / DOWN** to read, and hold **OK** to go back.
- **Settings** has brightness, screen-off timeout, the clock, Wi-Fi, sound,
  and save export. **Sound** mutes the short menu and gameplay sounds.

### Save and export

The Passport saves progress automatically. To take a copy without moving the
pet (or its furniture):

1. Open **Settings → Export save** and press **OK**. Join the temporary Wi-Fi
   shown on-screen and open `http://192.168.4.1` to download `blobby-save.json`.
2. Hold **OK** on the Passport to close the hotspot, then reconnect your
   computer to its usual Wi-Fi.
3. Optional: in desktop VS Code with the Blobby companion loaded, run
   **Blobby: Export Save to GitHub**. Select the file, review the data, and
   confirm the GitHub account and upload.

Anyone with the unlisted gist link can read the save. The export contains pet
progress, not network credentials, GitHub tokens, or work stats. Downloading
requires no account. This version exports snapshots; it does not restore them
or sync progress between devices.

### Real time over Wi-Fi

The device has no battery-backed clock. Set up Wi-Fi once and Blobby fetches
the real time from `pool.ntp.org` at every boot and every hour after that:

1. Open **Settings → Wi-Fi → Set up Wi-Fi**. The screen shows a temporary
   hotspot name, an 8-digit password, and `192.168.4.1`.
2. On a phone or laptop, join that hotspot and open `http://192.168.4.1`.
3. Enter a 2.4 GHz network name and password, then **Save**.

The browser also sends its own clock and time zone, including daylight-saving
rules, so the time is right before the first sync. The hotspot closes after
saving, or after 10 minutes. Hold **OK** to cancel it. If the network cannot be
reached after 5 tries, the status shows **No luck** and Blobby tries again every
5 minutes. **Forget network** clears the saved name and password. The password
is never shown or logged.

Without Wi-Fi, the clock page opens on the first boot so you can set the time by
hand. After that, the last saved time is restored at boot. A manual change also
works while online and lasts until the next sync. Progress and settings survive
a reboot. Care timers run only while the device is on. Blobby never dies. After
the screen turns off, the first press only wakes it.

Wi-Fi is used for the clock and the local save download. The Agent desk does
not yet sync live stats; online rewards and on-device pack updates are not part
of this build.

## Emulator Dev Mode

Build a separate emulator image with ESP-IDF 5.5.3:

```text
idf.py -B build/dev -D SDKCONFIG=build/dev/sdkconfig -D "SDKCONFIG_DEFAULTS=sdkconfig.defaults;sdkconfig.dev" build
idf.py -B build/dev merge-bin -o build/dev/FoloToy-AI-Passport-full.bin
python tools/verify_firmware.py build/dev
```

Run the [Passport simulator](https://github.com/VOID001/FoloToy-Passport-Simulator)
locally with `EMULATOR_ALLOW_LOCAL_FIRMWARE_UPLOAD=1`. Upload the Dev image,
hatch Blobby, then open
**Settings → Dev Mode**. Presets cover a fresh egg, each need, a ready crate,
one XP from a level-up, and the fully unlocked Closet. **Advance 1 hour**
runs the normal care timer and moves the clock forward without replacing your
test pet. The Dev image boots at 09:41 until Wi-Fi syncs the real time. Loading a preset replaces the entire test run, and
restarting the emulator starts at the hatch screen.

The **DEV** badge distinguishes this build. Its console uses UART0 so the
simulator can show test state in the Debug inspector. The Dev image does not
read or write pet saves; the regular firmware does not include this menu.
Use the Dev image in the emulator, not as the device release image.

For the automated Help, gameplay content, mute, and export navigation scenario,
run `node tests/blobby-simulator.cjs path/to/dev-full.bin` with the local
simulator running. Set `PLAYWRIGHT_MODULE` to your installed Playwright module
and optionally set `PASSPORT_SIM_URL` and `BLOBBY_SCREENSHOTS`.

## Work stats preview

The desktop VS Code extension in `extension/` has a manual
**Blobby: Preview Work Stats** command. It previews local AHP session counts or
read-only GitHub counts for one public repository in an Output channel. It
does not transmit data to the Passport. Run `npm ci` in `extension/`, then
launch the directory as a VS Code extension development path. Run `npm test`
in the same directory for the adapter checks.

## Art

Blobby is the VS Code chat pet, drawn from the official sprites rather than
redrawn. [`assets/blobby/`](assets/blobby/) holds the unchanged stable sprite
sheets and hat atlases from microsoft/vscode (MIT; see its
[NOTICE](assets/blobby/NOTICE.md)).
[`tools/gen_blobby_sprites.py`](tools/gen_blobby_sprites.py) turns them into
[`main/blobby_sprites.c`](main/blobby_sprites.c): lossless run-length frames,
official frame timing, and the accessory rig.

- **Looks**: the 10 VS Code color presets plus 14 more, recolored with the
  same body, shade, shadow, and eye rule as `chatPetColors.ts`.
- **Moves**: 21 official animations plus 3 sequences made only of official
  frames (Waiting on CI, Code Review, Segfault).
- **Emotes**: eye overlays on the official 1x2 eye sockets. Moves with a baked
  face, such as Sleep Mode or Deal With It, keep that face.
- **Gear**: the 17 official hats placed with the VS Code rig, plus 7 new
  items on the same 8px grid. As in VS Code, hats sit out Upvoted and
  Infinite Loop, and eyewear sits out moves with a baked face.

[`main/blobby_art.c`](main/blobby_art.c) composites in the same order as
VS Code's `drawChatPetComposite`: body, face, hat back, hat front, then
eyewear. In the room it draws at half scale, facing either way. The Closet
shows the same pixels at 2x. Edit the generator, not the generated file, then
run:

```text
python tools/gen_blobby_sprites.py                     # regenerate main/blobby_sprites.c
python tools/gen_blobby_sprites.py --preview sheet.png # review sheet
python tools/gen_blobby_sprites.py --gif moves.gif     # every move, animated
```

The room, furniture, props, and position constants come from
[`tools/gen_blobby_room.py`](tools/gen_blobby_room.py). Its palette is based on
Blobby's colors, and the background is fogged so Blobby stands out:

```text
python tools/gen_blobby_room.py                       # regenerate main/blobby_room.c/.h
python tools/gen_blobby_room.py --preview room.png    # review sheet
```

UI icons are [Pixelarticons](https://github.com/halfmage/pixelarticons)
([MIT](assets/icons/LICENSE)). Text uses
[VT323](https://github.com/phoikoi/VT323) ([OFL](assets/fonts/OFL.txt)),
converted with `npx lv_font_conv@1.5.3` into `main/blobby_font_{16,20,32}.c`
(ASCII only).

Both generators need Pillow.

Menu colors live in [`main/blobby_theme.h`](main/blobby_theme.h). To replace
room props, put same-size, transparent PNGs named after the props (for example
`duck.png`) under an asset directory and run
`python tools/gen_blobby_room.py --art-dir assets/my-props`. The generator
rejects unknown prop names and changed dimensions, so game layouts stay intact.

## Build

Activate ESP-IDF 5.5.3 and run `./tools/validate.sh`. The verified merged
image is `build/FoloToy-AI-Passport-full.bin`. For a full install it is written
at `0x0`; this can reset stored data. See the upstream
[flashing policy](docs/development/engineering/firmware-layout.md#flashing-and-stored-data).

Use the [Blobby Quiz Curator](skills/blobby-quiz-curator/SKILL.md) to create and
review new cards. In this build, the reviewed pack is bundled as
[`main/field-notes.json`](main/field-notes.json). To import a reviewed pack,
validate it with the curator's script, copy it over the bundled JSON, and
rebuild. Keep each card ID and reward slot stable across versions. Reordering
cards does not reset earned XP. The firmware supports 16 active or retired
reward slots; it does not fetch packs over the network.
