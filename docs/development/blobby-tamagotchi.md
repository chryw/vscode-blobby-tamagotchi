<p align="right">
  <a href="blobby-tamagotchi.zh_CN.md">简体中文</a> · <strong>English</strong>
</p>

# Blobby Tamagotchi Development

This page describes the Blobby firmware and its VS Code companion. Use the
[AI development guide](ai-guide.md) for the repository workflow and
[Build and Test](engineering/build-and-test.md) for firmware validation.

## Repository map

| Path | Responsibility |
| --- | --- |
| `main/` | Passport application: pet state, care, menus, and device UI; remains at the repository root for ESP-IDF |
| `components/bsp/` | Reusable display, buttons, audio, battery, and board support |
| `assets/` | Source art, fonts, sounds, and product images |
| `tools/gen_blobby_*.py` | Generate firmware sprites and room assets |
| `vscode/bridge/` | VS Code extension, data sources, and Bridge tests |
| `vscode/canvas/` | Copilot canvas game, local preview, and canvas checks |
| `vscode/prototype/` | Early design studies for the VS Code companion |
| `tests/` | Firmware host tests and simulator scenarios |

The Passport app stays at the repository root because ESP-IDF expects `main/`
and `components/` there. The VS Code app is grouped under `vscode/`, with its
Bridge and canvas separated. Both editions share Blobby's source art and care
rules, but keep separate saves and runtimes. The Bridge connects VS Code
services to the canvas; it does not control or modify VS Code's native chat pet.

## VS Code companion

The Copilot canvas provides the room-based Tamagotchi game. The Bridge can add a
matching chat background, an ambient panel, local session summaries, GitHub
Tasks and searches, RSS/Atom feeds, and optional weather. GitHub access uses
VS Code's authentication flow. Weather uses Open-Meteo and needs no API key.
Work XP is opt-in.

Session summaries contain counts, not session titles. The pet save contains no
work details. GitHub task display data is kept separately from the pet save.
See `vscode/bridge/package.json` for connection settings and defaults.

### Run the canvas locally

From the repository root, use Node.js and Python with Pillow installed. Install
the Bridge dependencies, generate the local art bundle, then start the preview:

```sh
npm --prefix vscode/bridge ci
python -B vscode/canvas/prepare.py
node vscode/canvas/preview.mjs
```

Open `http://127.0.0.1:4193/` for the game,
`http://127.0.0.1:4193/preview.html` for the Agents-panel layout, or
`http://127.0.0.1:4193/house.html` for the room-background study. Art generated
under `vscode/canvas/.../game/assets/` is local build output and is not
committed.

For Code OSS, prefer `-InstalledBridge` to refresh an existing signed-in
window. Use the `-OssRepo` parameter set only when no suitable window exists;
it requires the source profile's user-data and shared-data directories. Both
options are available in
[`tools/review-blobby-oss.ps1`](../../tools/review-blobby-oss.ps1).

## Canvas design and behavior

- Keep room actions grouped by workflow; room choice should reflect how people
  navigate between related activities.
- Room objects own their art masks and rectangular pointer targets. Highlight
  the painted object, not its hit-box; wandering destinations must be clear of
  furniture.
- Keep activity locations stable and specific to their props. Travel for a
  selected object should be quicker than idle wandering.
- Build each room's daylight art separately from its lamp-light layer. The
  lights-off state must remove the lamp glow, not cover it with a mask.
- Use one shared list renderer for menu states and hover behavior. The checks
  in `vscode/canvas/checks/` protect interaction, room layout, copy, and list
  conventions.
- Keep player-facing terminology aligned with the `TERMS` glossary in
  `vscode/canvas/checks/copy.mjs`.

## Validation

Run Bridge tests and canvas checks from the repository root:

```sh
node --test vscode/bridge/*.test.cjs vscode/canvas/checks/*.mjs
```

Run `./tools/validate.sh --static` for the repository gate and firmware host
tests. Use `./tools/validate.sh --firmware` for the ESP-IDF build and merged
image checks. Neither command establishes on-device behavior; see the
[hardware guide](../hardware-design/AI_HARDWARE_DEVELOPMENT_GUIDE.md) for
device acceptance.

The VS Code preview and firmware emulator are development aids. Do not report
their results as tests on a Passport device.
