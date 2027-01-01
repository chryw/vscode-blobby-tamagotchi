import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { accentInk, artMode, contrastRatio, resolveShell } from '../com.github.copilot/extensions/tamagotchi/game/palette.mjs';
import { DECOR, decorLayers } from '../com.github.copilot/extensions/tamagotchi/game/decor.mjs';

const game = new URL('../com.github.copilot/extensions/tamagotchi/game/', import.meta.url);
const read = file => readFile(new URL(file, game));

test('a light host with stale dark tokens picks light controls and the authored light art', () => {
    const dark = { kind: 'dark', base: '#191a1b', fg: '#bfbfbf', accent: '#f2c084' };
    const light = resolveShell({ ...dark, kind: 'light' }, false);
    assert.deepEqual(light, { ...dark, kind: 'light', base: '#f8f8f8', fg: '#3b3b3b' });
    assert.equal(artMode(light), '-light');
    assert.equal(artMode(resolveShell(undefined, true)), '-light');
    assert.deepEqual(resolveShell(dark, true), dark, 'system preference does not override VS Code');
});

test('accent text and icons stay legible on a Solarized Light button, with product hue reserved for decoration', () => {
    const light = resolveShell({ kind: 'light', base: '#eee8d5', fg: '#586e75', accent: '#f2c084' }, false);
    const ink = accentInk(light);
    assert.equal(light.accent, '#f2c084');
    assert.ok(contrastRatio(light.accent, '#c8c3b3') < 4.5, 'the original accent fails on the hovered button');
    assert.ok(contrastRatio(ink, light.base) >= 4.5);
    assert.ok(contrastRatio(ink, '#c8c3b3') >= 4.5);
    for (const palette of [light, resolveShell({ kind: 'light', base: '#f8f8f8', fg: '#3b3b3b', accent: '#3b3b3b' }, false)]) {
        const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
        const rgb = channels(accentInk(palette));
        assert.ok(Math.max(...rgb) - Math.min(...rgb) >= 48, 'accent still has a visible hue');
        assert.ok(Math.hypot(...channels(palette.fg).map((value, i) => value - rgb[i])) >= 60,
            'accent and neutral text stay visually distinct');
    }
    const dark = resolveShell({ kind: 'dark', base: '#1f1f1f', fg: '#cccccc', accent: '#f2c084' }, true);
    assert.equal(accentInk(dark), dark.accent, 'keep the original accent where it already works');
});

test('every room has separate painted light art, without a finished-frame recolor', async () => {
    for (const [room, night] of [['room', ''], ...['nook', 'lounge', 'greenhouse'].flatMap(place =>
        ['', '-night'].map(night => [`place-${place}`, night]))]) {
        const [dark, light] = await Promise.all([read(`assets/${room}${night}.png`), read(`assets/${room}-light${night}.png`)]);
        assert.deepEqual(light.subarray(16, 24), dark.subarray(16, 24), `${room} keeps its layout size`);
        assert.notDeepEqual(light, dark, `${room} has independent artwork`);
    }
    const code = (await read('game.mjs')).toString();
    assert.doesNotMatch(code, /\b(?:getImageData|putImageData|themeFrame)\b|globalCompositeOperation/);
});

test('every material option has an authored patch in each room and light state', async () => {
    const offsets = JSON.parse(await read('assets/decor.json'));
    for (const place of ['office', 'nook', 'lounge', 'greenhouse']) {
        for (const mode of ['', '-light']) for (const night of [false, true]) {
            for (const [slot, [, variants]] of Object.entries(DECOR)) {
                if (slot === '7') continue; // The toy is a shared sprite, not a room patch.
                for (let index = 1; index < variants.length; index++) {
                    const decor = Array(8).fill(0);
                    decor[slot] = index;
                    const layers = decorLayers(place, decor, mode, night);
                    assert.equal(layers.length, 1, `${place}: ${variants[index]}`);
                    const [layer] = layers;
                    const [x, y] = offsets[layer];
                    const png = await read(`assets/${layer}.png`);
                    const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
                    assert.ok(x >= 0 && y >= 0 && x + width <= 2048 && y + height <= 896, layer);
                    assert.ok(x < 1144 && x + width > 904 && y < 576 && y + height > 256,
                        `${layer} must reach the room, not just its margins`);
                }
            }
        }
    }
});
