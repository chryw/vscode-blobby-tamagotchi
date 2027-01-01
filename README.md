# Blobby

<p align="center">
  <img src="assets/images/blobby/listing/blobby-cover.png" alt="Blobby sitting at its desk in a cozy pixel-art room" width="360">
</p>

Hatch Blobby, the VS Code chat pet, and raise it in a cozy pixel room. Feed it
tokens, give it baths, squash the bugs on its floor, and pat, hug, or play
fetch with three buttons. There are no meters to watch: the room shows when
Blobby is hungry, grubby, or glitchy. Watch it wander to the desk, read
bite-size Field Notes about AI agents for XP and tokens, and open crates to fill a closet
of 96 looks, moves, emotes, and gear. Blobby never dies; it just sulks a little.

Created by [@chryw](https://github.com/chryw). English only, for FoloToy AI
Passport (Standard and Motion). No network or account is required to hatch and
care for Blobby.

**Get it:** [AI Passport app store](https://ai-passport.folotoy.com/plays/community/?id=425)
· [中国站](https://ai-passport.folotoy.cn/plays/community/?id=3829)
· [Firmware releases](https://github.com/chryw/vscode-blobby-tamagotchi/releases)

| Care and affection | Room cues and settings | Closet | Field Notes |
| :---: | :---: | :---: | :---: |
| <img src="assets/images/blobby/listing/blobby-gestures.png" alt="Blobby getting a pat with a pixel heart, and taking a bubble bath" width="200"> | <img src="assets/images/blobby/listing/blobby-needs.png" alt="Room cues for hunger and glitches, a room customization picker, and the Settings screen" width="200"> | <img src="assets/images/blobby/listing/blobby-closet.png" alt="Closet previews of a purple look and a pink party hat" width="200"> | <img src="assets/images/blobby/listing/blobby-earn-learn.png" alt="A Field Notes quiz about MCP, its answer, and a joke punchline" width="200"> |

## Quick start

- On first start, set the clock: **UP** and **DOWN** change the hour, **OK**
  moves to minutes, and **OK** again saves. To sync the time over Wi-Fi
  instead, hold **OK** and press **OK** on **Set up Wi-Fi**. Join the hotspot
  shown on screen with a phone using its password, open `192.168.4.1`, and save
  a 2.4 GHz network. A Wi-Fi icon appears at the top once Blobby is online.
- Tap **OK** five times to hatch the egg.
- In the room, **UP** pats Blobby, a double-tap plays fetch, and a hold gives a
  hug. A double-tap on **DOWN** squashes a bug, and a hold turns the lights off
  or on. Double-tap **OK** for a snack, or hold **OK** for Stats.
- Tap **OK** for the menu: **UP** and **DOWN** choose, **OK** opens, and holding
  **OK** goes back. An empty bowl means Feed, stink lines mean Bath, bugs mean
  Clean, and a red desk lamp means Patch.
- Field Notes earn tokens and XP, and every 5 XP can drop a crate of new looks.
  Blobby visits the desk on its own and never dies, so take your time.
- You can play offline. To set up Wi-Fi later, open **Settings → Wi-Fi → Set up
  Wi-Fi**. Wait for the Wi-Fi icon; if setup times out or shows **No luck**,
  reopen it and try again. On the egg screen, hold **OK** for Help.

## On the device

Blobby starts as an egg. Tap **OK** five times to hatch it, or hold **OK** to
read the manual while it's still in the shell.

The home screen is just Blobby's room: no text, no meters. Blobby wanders
between the rug, window, desk, bean bag, and toy. The room shows how it is doing.

| Blobby needs | What you see |
| --- | --- |
| Food | A thought bubble with a token; the bowl runs empty |
| A bath | Stink lines and smudges |
| Cleaning | Bugs and dust bunnies on the floor |
| Fun | A grumpy face |
| Rest | A sleepy face |
| Repair | Glitch bars and a red desk lamp |

The desk lamp has one job: tell you how Blobby is doing. Green means all good.
Yellow means something needs care. Red means Blobby is glitching. The window
follows local time: dawn at 05:00, morning at 08:00, afternoon at noon, dusk at
17:00, and night at 20:00. A Wi-Fi icon appears when Blobby is online.

| Button | Tap | Double-tap | Hold |
| --- | --- | --- | --- |
| UP | Pat | Fetch the toy | Hug |
| DOWN | Poke | Squash a bug | Lights off / on |
| OK | Menu | Quick snack | Stats |

The **OK** menu is a carousel along the bottom. **UP / DOWN** choose, **OK**
opens, and holding **OK** closes it. Blobby moves up so it stays visible.

- **Feed** offers five snacks. Each costs tokens, and better snacks unlock at
  higher levels. If Blobby is full, feeding gets a smile and costs nothing.
- **Play**, **Bath**, **Clean**, and **Patch** each play their own scene in
  the room. In Play, the toy rolls over, Blobby bumps it into the air three
  times and catches it on its head; in Clean, a robot vacuum about Blobby's
  size sweeps up the dust. You can play and bathe at full stats, too. Starting care wakes
  Blobby; just browsing menus or Settings leaves it asleep.
- **Lights** puts Blobby to bed.
- **Field Notes** has short readings, untimed quizzes, puzzles, and jokes.
  Complete a reading or puzzle to earn XP and tokens once, even if you skip
  the question. Jokes just have a punchline.
- **Drops** opens a crate for every 5 XP. A parachute brings in the next Look,
  Move, Emote, or Gear item.
- **Closet** mixes the four slots freely: 24 items each, with 3 unlocked from
  the start. Colors are Looks. Locked items show a silhouette.
- **Room** changes the bean bag, rug, curtains, wallpaper, floor, clock, plant,
  and toy. New variants unlock as Blobby levels up.
- **Stats** has three pages: meters and level, the Agent desk, and gestures.
- **Help** has a four-page play guide and About. Before hatching, hold **OK**
  to open it. Yellow highlights mark buttons, menu items, and cues to look
  for in the room. Use **UP / DOWN** to read, and hold **OK** to go back.
- **Settings** offers brightness (30/50/70/100%), screen-off (1/2/5 minutes
  or Never) and volume (50/100%), alongside the clock, Wi-Fi and save export.
  **Sound** mutes the short menu and activity sounds, including the little burp after a meal.

### Save and export

The Passport saves progress automatically. To take a copy without moving the
pet (or its furniture):

1. Open **Settings → Export save** and press **OK**. Join the temporary Wi-Fi
   shown on-screen and open `http://192.168.4.1` to download `blobby-save.json`.
2. Hold **OK** on the Passport to close the hotspot, then reconnect your
   computer to its usual Wi-Fi.
The export contains pet progress, not network credentials or work stats. Downloading
requires no account. This version exports snapshots; it does not restore them
or sync progress between devices.

The [Blobby Bridge extension](extension/) also has a local test that maps a
synthetic Passport save's Cowboy Hat and Lime in Clay to Blobby choice IDs.
It doesn't import saves, equip the native chat pet, or change VS Code
achievements or appearance.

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

## Community listing

The top of this README mirrors the store page: the opening paragraph is the
listing description, **Blobby** is the title, and the Quick start matches
[`how-to-play.en.txt`](docs/development/release/blobby/how-to-play.en.txt).
Keep them in sync. Blobby is listed on the
[China site](https://ai-passport.folotoy.cn/plays/community/?id=3829) (play 3829)
and syncs to the [Global site](https://ai-passport.folotoy.com/plays/community/?id=425)
(play 425). Both use `standard` compatibility, since every action uses the
three buttons; the game itself is English-only.

The [cover](assets/images/blobby/listing/blobby-cover.png) shows Blobby at its
desk. Four gallery images show care reactions, room cues and settings, the
Closet, and Field Notes. They use current emulator captures in
[`assets/images/blobby/listing/screens/`](assets/images/blobby/listing/screens/),
without added captions. Regenerate them with
`python tools/gen_blobby_listing.py`. The
[build pipeline](docs/development/ci/CI-build-and-release.md#community-preview)
packages the firmware, copy, and images together.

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
one XP from a level-up, all unlocks, a sleeping Blobby with full care stats,
and a desk visit. **Advance 1 hour**
runs the normal care timer and moves the clock forward without replacing your
test pet. The Dev image boots at 09:41 until Wi-Fi syncs the real time. Loading a preset replaces the entire test run, and
restarting the emulator starts at the hatch screen.

The **DEV** badge distinguishes this build. Its console uses UART0 so the
simulator can show test state in the Debug inspector. The Dev image does not
read or write pet saves; the regular firmware does not include this menu.
Use the Dev image in the emulator, not as the device release image.

For the automated Help, settings, export, Field Notes, care, and room scenarios,
run `node tests/blobby-simulator.cjs path/to/dev-full.bin` with the local
simulator running. Set `PLAYWRIGHT_MODULE` to your installed Playwright module
and optionally set `PASSPORT_SIM_URL` and `BLOBBY_SCREENSHOTS`. The scenario
fails if visible text bounds intersect, and names the screen and labels involved.

## Blobby's house in VS Code

**Blobby Tamagotchi: Workspace Appearance…** groups the Bridge's visual options:

- **Show Blobby chat background** places the room Blobby is in behind the
  session, once, as one scene: the same pixel art at the same scale as the
  Tamagotchi canvas, standing on the bottom of the chat. Wider panels show
  more of the room instead of enlarging it. Depth comes from atmosphere in
  your theme's own surface color: the ceiling dissolves into the conversation,
  the back wall stays quiet, and the floor in front is the clearest part. On
  supported Agents builds it also matches the surrounding window colors.
- **Restore previous chat background** returns your previous layout, image,
  and tint. The Bridge asks before replacing a custom image and steps aside
  if you pick a different one.
- **Open ambient panel** shows a separate read-only view of the house, current
  room, lighting, and local agent status. **Hide ambient panel** removes it
  and its status-bar shortcut.
- **Connect GitHub sticky notes** (also **Blobby: Connect GitHub Sticky
  Notes**) pins your open issues, your pull requests and the reviews
  requested from you in public repositories to the office corkboard, using
  the GitHub account signed in to VS Code. Click the corkboard in the canvas
  to see them under **Assigned**, **My PRs** and **Reviews**, and open each
  one on GitHub. Pull requests show an icon and label for open, draft or
  review requested.
  While no account is connected, the corkboard is decoration only.
  **Disconnect GitHub sticky notes** clears them. Only titles, numbers and
  links are kept, in a local file next to the canvas save, never in the pet
  save.

In Code - OSS, being signed in to GitHub in the window is not enough on its
own: each extension needs your permission to use that account. Use **Notes →
Connect GitHub** in the Office menu, or choose **Connect GitHub sticky notes**
under **Blobby Tamagotchi: Workspace Appearance…** in the profile that hosts the game.
Choose **Allow** when VS Code asks to share
your GitHub account with Blobby Bridge. If you missed the prompt, the
Accounts menu in the activity bar shows a sign-in request for Blobby Bridge.
Signing in to GitHub in a terminal does not authorize the Bridge. If the command is missing, check that Blobby Bridge is installed
and enabled in that profile. If VS Code reports that the GitHub provider is
unavailable, check that the built-in **GitHub Authentication** extension is
enabled. Once the Bridge confirms the connection, the canvas picks it up
within about 30 seconds.

You can also start from the canvas: **Settings → Connections** lists what
GitHub, Test searches, the news and learning feeds, and Weather are using.
GitHub starts sign-in; **Test searches** opens the search settings; the feed
pickers let you tick preset feeds or add your own RSS or Atom URL. For Weather,
enter a city or postal code. Choose a matching place only if there's more than
one, or clear the location to turn weather off. Change Celsius or Fahrenheit
separately in **All Blobby settings**. News, Learn and Tests also link to
their setup. These buttons need the Bridge installed in
the window that hosts the canvas.

To refresh an existing Code - OSS review window on Windows, point the script
at that window’s installed Blobby Bridge:

```powershell
.\tools\review-blobby-oss.ps1 -InstalledBridge 'C:\path\to\extensions\chryw.blobby-bridge-0.1.0'
```

The command regenerates both sets of art and refreshes the Bridge and canvas
sources. In the same window, run **Developer: Reload Window** for the Bridge.
If the update changes the canvas server, also run **Developer: Restart Local
Agent Host** when no sessions are running, then reopen **Tamagotchi**. Reloading
the window alone can leave the older canvas server running. If **Match VS Code**
asks for an Agent Host restart, use the same restart step before trying it again.
Your GitHub sign-in stays in that profile.

Only when there is no suitable window, use `-OssRepo` with an already-built
checkout and pass both `-SourceUserDataDir` and `-SourceSharedDataDir` from the
same signed-in Code - OSS instance. The managed launcher seeds an isolated
profile without changing the source. It refreshes older Blobby wallpaper and
keeps personal wallpaper and the canvas's backdrop opt-out.

The Bridge also feeds the Office, Library and Patio. These settings control them:

| Setting | Default | Used for |
| --- | --- | --- |
| `blobby.library.feeds` | `https://code.visualstudio.com/feed.xml` (VS Code blog and release notes) | Library newspaper: news and release notes, from any RSS or Atom feeds |
| `blobby.library.learnFeeds` | VS Code on YouTube | Library bookcase: videos and tutorials to learn from, from any RSS or Atom feeds |
| `blobby.patio.repo` | `microsoft/vscode` | Default repository when a Test search doesn't specify its own scope; blank removes this fallback |
| `blobby.patio.queries` | failing checks, pending checks, open bugs | Up to four named GitHub issue or pull request searches; an empty list clears the test board |
| `blobby.patio.weatherLocation` | empty (off) | Weather and daylight in all four rooms: a ZIP or postal code, a city, or a place such as `Redmond, Washington, US` |
| `blobby.patio.temperatureUnit` | `celsius` | Rain gauge temperature |

**Tests** is a GitHub search board, not a test runner. Each list can search a
different repository, multiple repositories, or an entire organization. For
example, `org:my-team is:pr is:open status:failure` tracks failing checks without
labels. `repo:team/app repo:team/sdk is:issue is:open regression in:title` tracks
unlabeled regression issues by title. A `repo:`, `org:` or `user:` qualifier
overrides the default repository. The board only shows what each search matches;
it doesn't infer which issues are about testing.

The canvas checks for new items every 5 minutes while it is open; the Bridge refreshes test queues every 30 minutes. Weather comes from
Open-Meteo, which also finds the place (no account or key), and is off until
you set a location. Only the place's coordinates, rounded to about a kilometre,
go with each forecast request. With a location set, every room’s windows
follow that location’s daylight and weather. Otherwise they use the computer’s
local day/night cycle. Turning off a fixture does not change the sky outside.

The background has no pet or click targets. The room fades into the shell
behind the transcript and recedes again near the composer; this does not dim
the game canvas. While agents work, the office
monitor (or the room) glows softly in the product accent (blue for Stable,
green for Insiders, orange for Exploration), and it turns warm amber while a
session waits for you, from local session counts only. The canvas shares its
current room with the Bridge, without Blobby, hover or live status, whenever
the room or its decor changes, so the backdrop always matches the game. Until
the canvas has run, the Bridge uses its own day and night pictures of each room
from `extension/backdrop/`, which `prepare.py` generates. Motion is subdued and respects reduced motion;
high contrast hides chat backgrounds. The Bridge also shares the theme's
surface, text and product colors with the Tamagotchi canvas, whose menus,
icons and room tint follow them; without the Bridge the canvas follows the
system light or dark scheme.
For matching editor chrome, select **Blobby Tamagotchi** in the Color Theme picker.
The theme is a separate opt-in.
After connecting a VS Code profile, use **Settings → Chat background** inside
the canvas to turn the chat background on or off. This affects connected profiles
only. VS Code does not let extensions add items to the native pet menu.

### Tamagotchi canvas (prototype)

The optional canvas is a separate Copilot plugin. It runs the Passport-style
pixel game, including care, Rewards, Closet, Decor and Stats, without
a Passport device. The native session remains a work surface: the extension
only supplies the ambient background, which never draws Blobby. To play with
just one Blobby in VS Code today, hide the native pet from its context menu
before opening the canvas and re-enable it with `/vscode-pet` when done.

```sh
python -B extension/tamagotchi-plugin/prepare.py
node extension/tamagotchi-plugin/preview.mjs
```

The preparation step requires Pillow and generates the plugin's local asset
bundle from the Passport's source art. Open <http://127.0.0.1:4193/preview.html>
for the right-panel fixture, <http://127.0.0.1:4193/house.html> for the
interactive office-to-house design study, or <http://127.0.0.1:4193/> for
the game alone. The canvas uses two pixel screens, like a DS. The top screen
shows the Office, Library, Lounge or Patio at a fixed pixel scale. A larger
panel reveals more wall and floor instead of zooming the scene or controls.
Each room continues into its own architecture: the Office, Library and Lounge
show their wallpaper, cornice and beamed ceiling, and the Patio shows its glass
roof.
Taller panels repeat whole ceiling bays and floor rows, so the room stays
centered without stretched or fading edges.
Use the room arrows (or Left/Right while focused in the room) to travel:
Blobby walks to the door, a stepped pixel wipe covers the room change, and
Blobby walks in from the other side. With reduced motion the rooms crossfade instead. Travel only
happens from the room arrows or the Map.
If clicking the canvas makes the Agents side panel jump wider, drag its
divider slightly above the minimum width. In builds that support experimental
layout edge tabs, enabling `sessions.layoutEdgeTabs.enabled` also keeps the
narrow width when the canvas receives focus.
Click Blobby to pet it. Double-click an interactive object to skip the walk
and open its menu or start its activity. The mirror in the Lounge opens the
Closet. The Office beanbag is for naps; turning off any fixture lets Blobby
sleep in that room. Starting an activity or traveling wakes Blobby and turns
the lights back on automatically; just browsing menus leaves it asleep.
Hover or focus an object to see what it does in the caption strip. The
object's own pixels highlight, not its bounding box. Click the level and
coins badge to open Stats. Each room has a job:

- **Office:** the computer shows agent activity. The corkboard opens GitHub
  **Tasks**, and the wall board beside it opens **Tests**, with queue counts and
  links to GitHub. The beanbag is for naps, and the robot vacuum docks in the corner.
- **Library:** the newspaper shows News: the latest release first, then
  articles and videos from your feeds, with older releases one step away
  under **Earlier releases**. The bookcase opens **Learn**, videos and
  tutorials from your learning feeds, and the docs shelf lists past release
  notes. The armchair is a reading seat for Blobby.
- **Lounge:** the kettle makes Java coffee, free from level 1. The table opens
  Feed on the kitchen side, and the tub, mat and Closet mirror sit on the bath side.
- **Patio:** Play starts on the outdoor mat and the watering can waters the
  plants. The weather station appears once weather is set up.

Activities happen at their own spot: Play on the Patio, Clean in the Office,
and Feed and Bath in the Lounge. Pet, Sit and other ambient activities start
from the scene. Selecting a room object makes Blobby walk there faster than
its usual pace. Settings → Connections shows what's saved even when a feed
or forecast is unavailable. The menu keeps essential panels alongside Decor,
Map, Rewards, Stats and Settings. **Settings → Match VS Code theme** asks the
Bridge to resend the active palette if the canvas no longer matches. Open
**Rewards** to see rewards earned every 5 XP. Opening a reward reveals the unlocked
artwork on the same page without equipping it or interrupting the room scene.
With no rewards ready, the page says how much XP the next one needs.
In Play, Blobby chases,
bounces and catches its current toy. Toys are a registry with their own size,
bounce and sounds, so new toys drop into the same routine. The vacuum leaves
its dock as soon as you start cleaning, sweeps a lane behind the rug and returns, passing behind Blobby
rather than over it.

Pocket Menu tiles use one-word action labels. Use longer names in detail
views if needed. Selected controls use their icon or color, not an extra
indicator column. Counts sit beside the icon without shifting the label.
The canvas design checks enforce the top-level labels and selection layout.

While the canvas is visible it polls aggregate counts from standard local
VS Code profiles every 30 seconds: sessions waiting for a reply (and the
longest wait), running agents, errors, and finished sessions not yet read.
The office monitor shows the most urgent state, the computer opens the
details, and Blobby's idle pose follows it. Every move and emote has a rule
in `game/behavior.mjs` saying where and when it makes sense: while agents run,
Blobby walks to the desk and Vibe Codes there, never in the middle of the
floor; walking uses a neutral pose; sleeping and glitchy poses follow the
mood. `checks/behavior.mjs` fails if a new move or emote has no rule, or if
any room and status could produce a pose whose rule does not hold. Titles and content are never read into the canvas, and no work activity
goes into the save.

**Stats → Usage** shows the current Copilot session’s input and output tokens
and, when Copilot reports it, the plan allowance remaining and its reset date.
The allowance is not a token counter. The canvas uses the Copilot SDK’s
session usage and quota data, does not store it in the pet save, and shows
unavailable when the host does not supply it.

Care plays out even when a meter is full: Clean sends the vacuum on a lap, and
feeding a full Blobby ends in a burp. Enable sound from Settings; it is off by
default and stays local to the canvas. Effects are soft and short and fit the
activity: a crunch and gulp for food, a pour for coffee, bubbles for bath,
rolls and squeaks for toys, and key clicks for the computer. Effects play only on the click that caused
them; switching away stops the current one, and returning never replays it.

The bottom screen holds the Pocket Menu. Feed lists food by unlock level,
then by coin cost, so free Java Coffee comes first. Stats has the full detail: the
**Blobby** tab shows the level and rank, one bar to the next level, and the
five care meters in one style; a need prompt appears only when Blobby needs
something. Coins stay in the top bar and reward progress on **Rewards**, so
each number has one home. **Work** shows work XP. In Closet, choose an
appearance slot, then browse available or locked items. Looks and gear stay on;
Blobby performs Moves and Emotes for a moment instead of keeping them, because Blobby's everyday pose reflects
its mood and your sessions. Choose **Closet → Look → Match VS Code** to follow
the Agents window's native Blobby **Change Color** selection, including custom
colors. This choice does not change gear or the chat backdrop. **Hotfix** and
**Warning** are game names for the native **Red** and **Yellow** swatches.
Pick another Look to set the color yourself. **Decor** picks rug, fabric,
wall, floor and plant finishes for all four rooms, plus the shared toy. Each
room keeps its own furnishings and patterns; on the Patio, the wall finish
colors the glass frames. **Map** changes rooms. Lists turn pages
with the page arrows or Page Up and Page Down. In the house study, the session
background is served from the same renderer the extension uses. Traveling to
another room moves Blobby in the canvas only.

Each interactive room object owns one complete silhouette. Mark every painted
part of the object with the same ID, even across source plates: a pendant's
cord, shade, and bulb belong together; light spill and surrounding surfaces do
not. `prepare.py` merges those fragments into one room-space mask in
`assets/objects.json`. Runtime props likewise draw all their parts onto one
transparent layer. Use its rectangular bounds for an easy pointer target
and its painted pixels for highlighting. When targets overlap, visible art
takes priority over empty space in a rectangle. The outline is visual only:
it doesn't enlarge the target or show through foreground objects. A moving prop doesn't
highlight or accept clicks until it comes to rest. `checks/hover.mjs` guards
these rules; don't add a second hand-drawn hit or highlight shape.

Lists follow one icon rule: an icon must help tell items apart. When every
item in a list would show the same icon, `game/lists.mjs` drops them;
`checks/lists.mjs` also fails on code that maps a list onto one literal icon.

Top-level actions use one word, like a handheld menu: **Clean**, **Tests**,
**Closet**. Longer wording goes in the object's own label, the screen title or
the detail line. `checks/copy.mjs` fails if a room action or a global menu
entry has more than one word.

Each thing has one name everywhere players read it: the canvas, server
messages, the Bridge and its settings. Use **Rewards** for what XP unlocks,
**Tasks** for GitHub issues and pull requests, **Tests** for the Office test
board, **coins** for snack money (tokens mean Copilot usage only), **Match VS
Code** for following VS Code, **chat background** for the Bridge wallpaper,
and the room names **Office**, **Library**, **Lounge** and **Patio**. The
`TERMS` glossary in `checks/copy.mjs` lists each term with the synonyms it
retired and fails on any retired word. Add a new feature's term there before
its copy ships.

Room materials have hand-picked pixel palettes. Light mode uses blue-gray
paint and oak in the Office, lavender and wood in the Library, sage and
ceramic in the Lounge, and green trim and terracotta on the Patio. Light and
dark assets share room geometry and sprite colors; the renderer never
recolors the finished scene. The chat background uses the same art and fades
to transparency near the ceiling.

A room's switchable lights are art of their own. Each room picture holds
daylight only. `prepare.py` exports the lamps' glow and lit shades as
`light-<room>` layers, and the canvas draws them only while that room's lights
are on. Switching off removes the light itself; don't paint over a lit lamp or
mask its glow.

The walkable floor carries only marks that mean something in play, such as dust
and bugs the vacuum cleans. Grain and wear belong to the plank art, aligned
with its seams. Never scatter loose marks across the floor.

#### Work XP

Turn on **Settings → Work XP** to let real work level Blobby up. Only work
that happens after you turn it on counts; nothing is backfilled.

| Event | XP | Also |
| --- | --- | --- |
| Agent session started | +1 (first 3 a day) | -2 Energy |
| Session marked as done | +4 | +5 Vibes |
| Your pull request merged | +5 | +8 Vibes, +1 coin |
| Issue assigned to you closed as completed | +3 | +5 Tidy |
| Someone else's pull request you reviewed | +2 | |
| Session waiting on you for over 2 hours | none | -3 Vibes |

Work XP is capped at 30 a day. Session events come from local session counts
and the GitHub events from GitHub Tasks, so those need the Bridge connection.
The save keeps only counts and one-way hashes of what was already paid, never
titles or links. The Stats **Work** tab shows today's progress and the totals.
The fixture simulates the native **Tamagotchi** menu entry, right-panel placement,
appearance and open/close handoff; it uses an in-memory save.

`extension/tamagotchi-plugin` is an Agent Plugins directory: a root
`plugin.json` and the canvas extension under
`com.github.copilot/extensions/tamagotchi/`. Run the preparation step before
loading it, because the generated art is not committed. For local development
in the Agents window, link the extension directory into a workspace's
`.github/extensions/blobby-tamagotchi` and reload extensions. The extension stays
dormant until the canvas opens. It advertises **Tamagotchi** and
registers `/blobby-tamagotchi` as a Copilot session command; asking the agent to
open the Blobby Tamagotchi canvas works too. The native Blobby context menu
has no extension contribution point; adding an entry there requires a VS Code
host change. The installed plugin
stores its own save under `extension-data/chryw-blobby-tamagotchi/` in Copilot
home. The native menu contribution and automatic visibility handoff need host
support; the plugin does not change native pet state. Native appearance reads
are read-only. Exclusive presence across VS Code and Passport is not yet synced.

#### Canvas controls

Treat rooms as navigation categories. Give each room a clear purpose, and keep
actions that people use in the same workflow together. Choose props that make
sense in the room and suggest the action they open. Walk through common
sequences when reviewing a layout: keep frequent lookups one action away from
the room menu or prop, and save travel and walking for changes of context or
activities where moving Blobby is part of the play. `checks/hover.mjs` lists
each workflow's actions (work, reading, care) and fails if one is split across
rooms in the scene or the menu; add a new action to its workflow there.

Give essential or time-sensitive tasks a predictable menu entry. Optional room
gestures belong to their objects: a lamp, toy, or vacuum should reward exploration
without competing with the menu's main actions.

When an action opens native VS Code UI, identify its source outside the canvas.
Use **Blobby Tamagotchi: [task]** as the picker or input title, not as placeholder
text that disappears while typing. Start notifications and confirmation dialogs
with **Blobby Tamagotchi:**. Lead with the task rather than a room name that
may mean something else in VS Code.

Put persistent state where the related content would appear. An empty destination
explains what's missing and how it becomes available, in the page itself. Use
the footer for contextual help and the result of an action, never as the only
place to discover a destination's contents or empty state.

Match the state cue to what the control does. The accent underline marks
**where you are**: the selected tab or current destination. A switch keeps its
label and shows its state without relying on color. Use a distinct icon for each
state when the pair is self-explanatory (such as a bulb and a crossed-out bulb);
otherwise show **On** or **Off**. Don't show both. Keep the accessible switch
state in either case. An appearance choice shows **In use**. Enabled, selected
and positively configured values use the same accent treatment; unset values
and informational details stay muted. Keep the meaning in the text, and don't
use selection or switch semantics for a connection status. An ordinary action
does not show a persistent state. Use the shared
canvas list renderer rather than styling these states per screen. Keyboard focus
is a separate outline and should remain visible in every state.

Secondary information must not reposition a control's icon or label. Give a
compact tile one corner adornment outside its layout (for example, a count or a
switch state), not a new column beside the icon. In list rows, budget for the
longest state label so changing state doesn't change the number of columns.
Category lists use monochrome icons and show the current variant as secondary
text. Option lists preview the actual art and mark the active choice **In use**.
Reserve accent ink for state and focus: it must contrast against the surface and
hover face and remain distinct from neutral text. Status and help text wrap in
the footer; the content area repaginates rather than embedding a scrollbar there.

## Art

Give every floor obstruction its own geometry in the room art. Idle destinations
require clearance across the body and at floor contact, using the original object
masks rather than hit rectangles or hover effects. An authored activity may use
a seat or prop; ordinary wandering must settle on open floor.

Design Agents backgrounds in the full chat composition, not as standalone
banners. Keep the area behind solid chat bubbles quiet, put recognizable
features at opposite edges and different heights, and use perspective and
light spill for depth before adding detail. Animate only small environmental
areas and check the result behind a busy transcript at narrow and wide sizes.
Never put the pet into background media.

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
([MIT](assets/icons/LICENSE)) and [Lucide](https://lucide.dev/)
([license](assets/icons/LICENSE-lucide)). Text uses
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
image is `build/blobby-full.bin` (an identical copy of the tooling's
`build/FoloToy-AI-Passport-full.bin`). For a full install it is written
at `0x0`; this can reset stored data. See the upstream
[flashing policy](docs/development/engineering/firmware-layout.md#flashing-and-stored-data).

Use the [Blobby Quiz Curator](skills/blobby-quiz-curator/SKILL.md) to create and
review new cards. In this build, the reviewed pack is bundled as
[`main/field-notes.json`](main/field-notes.json). To import a reviewed pack,
validate it with the curator's script, copy it over the bundled JSON, and
rebuild. Keep each card ID and reward slot stable across versions. Reordering
cards does not reset earned XP. The firmware supports 16 active or retired
reward slots; it does not fetch packs over the network.
