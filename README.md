# Blobby Tamagotchi

<p align="center">
  <img src="assets/images/blobby/listing/blobby-cover.png" alt="Blobby sitting at its desk in a cozy pixel-art room" width="360">
</p>

Blobby grew from a FoloToy AI Passport game into a full pixel-art Tamagotchi
experience. Care for Blobby in its handheld Passport edition or in a VS Code
Copilot canvas. This repository contains both editions, their shared source
art, and the Bridge that connects Blobby to VS Code.

Feed, play with, bathe, and care for Blobby as it grows. In VS Code, Blobby's
rooms bring pet care together with optional GitHub tasks, developer news, and
local agent activity. The handheld edition works offline without an account.

Created by [@chryw](https://github.com/chryw). The Passport game is English-only
and supports Standard and Motion.

**Passport edition:** [Global store](https://ai-passport.folotoy.com/plays/community/?id=425)
· [中国站](https://ai-passport.folotoy.cn/plays/community/?id=3829)
· [Firmware releases](https://github.com/chryw/vscode-blobby-tamagotchi/releases)

| Passport: care and affection | Passport: room and settings | Passport: Closet | Passport: Field Notes |
| :---: | :---: | :---: | :---: |
| <img src="assets/images/blobby/listing/blobby-gestures.png" alt="Blobby getting a pat and taking a bubble bath" width="200"> | <img src="assets/images/blobby/listing/blobby-needs.png" alt="Blobby's room cues and settings" width="200"> | <img src="assets/images/blobby/listing/blobby-closet.png" alt="Closet previews of Blobby's looks and gear" width="200"> | <img src="assets/images/blobby/listing/blobby-earn-learn.png" alt="A Field Notes quiz and answer" width="200"> |

## What’s in the repository

| Project | What it includes |
| --- | --- |
| Passport firmware | An offline pet game with care activities, room decoration, unlockable looks, Field Notes, and persistent progress |
| VS Code companion | A Copilot canvas game with four rooms, plus a Bridge for chat backgrounds, an ambient panel, GitHub Tasks and searches, feeds, weather, and optional work XP |
| Shared materials | Source art, fonts, sounds, sprites, and tools for generating the device and canvas assets |
| Tests and documentation | Firmware and VS Code tests, hardware guidance, development workflow, and release information |

## Passport edition

Press **OK** five times to hatch Blobby. In the room:

| Button | Tap | Double-tap | Hold |
| --- | --- | --- | --- |
| **UP** | Pat | Play fetch | Hug |
| **DOWN** | Poke | Squash a bug | Turn lights off or on |
| **OK** | Open menu | Quick snack | Stats |

In menus, **UP / DOWN** choose, **OK** opens, and holding **OK** goes back.
Blobby can be cared for at its room props, decorated, and dressed from the
Closet. It never dies. See the [complete play guide](docs/development/release/blobby/how-to-play.en.txt)
for Wi-Fi, save export, and the full menu.

## VS Code edition

The companion includes the Tamagotchi canvas and the **Blobby Tamagotchi
Bridge** extension. The four rooms organize pet activities and developer
features. Connect GitHub from VS Code to show your tasks; customize issue and
pull-request searches, choose RSS/Atom feeds, or set a weather location.
Local session summaries and Work XP are optional. The canvas can also show its
room behind the chat or in a read-only ambient panel.

See the [Blobby development guide](docs/development/blobby-tamagotchi.md) for
the VS Code layout, local preview, integrations, and canvas conventions.

## Repository map

| Path | Contents |
| --- | --- |
| `main/` | Passport application |
| `components/bsp/` | Reusable board-support APIs and drivers |
| `assets/` | Source art and other reusable materials |
| `vscode/bridge/` | VS Code extension, integrations, and extension tests |
| `vscode/canvas/` | Copilot canvas game, preview, and design checks |
| `tools/` | Asset generation, firmware validation, and release tooling |
| `tests/` | Firmware host tests and simulator scenarios |
| `docs/` | Hardware, development, contribution, and release guides |
| `.github/copilot-instructions.md` | Repository-wide AI policies and task routing, linked from `AGENTS.md` |
| `.github/skills/` | Maintained AI-assisted development skills |

## Documentation

- [Development overview](docs/development/README.md)
- [AI development guide](docs/development/ai-guide.md)
- [Blobby development guide](docs/development/blobby-tamagotchi.md)
- [Build and test](docs/development/engineering/build-and-test.md)
- [Hardware guide](docs/hardware-design/AI_HARDWARE_DEVELOPMENT_GUIDE.md)
- [Community projects](docs/reference/README.md)
- [Contributing](.github/CONTRIBUTING.md)
- [License](LICENSE)

For a new application or hardware task, start with [`AGENTS.md`](AGENTS.md) and
follow its links to the relevant project guide.
