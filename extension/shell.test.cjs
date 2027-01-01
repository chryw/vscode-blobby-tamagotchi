const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SKU_ACCENT, GAME_ACCENT, themeColors, kindOf, shellPalette, readShell, isPalette, mix } = require('./shell.cjs');
const { renderBackdrop } = require('./house.cjs');

test('the palette takes surface and text from the theme and the accent from the product', () => {
    const colors = { 'sideBar.background': '#1E1E1E80', foreground: '#D4D4D4' };
    assert.deepEqual(shellPalette({ kind: 'dark', colors, uriScheme: 'vscode-insiders' }),
        { kind: 'dark', base: '#1e1e1e', fg: '#d4d4d4', accent: SKU_ACCENT['vscode-insiders'] });
    assert.equal(shellPalette({ uriScheme: 'vscode' }).accent, SKU_ACCENT.vscode);
    assert.equal(shellPalette({ uriScheme: 'vscode-exploration' }).accent, SKU_ACCENT['vscode-exploration']);
    assert.equal(shellPalette({ uriScheme: 'code-oss' }).accent, GAME_ACCENT);
    const light = shellPalette({ kind: kindOf(1), colors: { 'editor.background': 'red' } });
    assert.deepEqual([light.kind, light.base], ['light', '#f8f8f8'], 'invalid theme colors fall back to the kind default');
    assert.equal(kindOf(3), 'contrast');
    assert.ok(isPalette(light));
    assert.ok(!isPalette({ ...light, accent: 'url(x)' }));
    assert.equal(mix('#000000', '#ffffff', .5), '#808080');
});

test('theme colors follow the include chain, then user customizations win', async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blobby-theme-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.writeFileSync(path.join(dir, 'base.json'), '{ // base\n "colors": { "foreground": "#111111", "sideBar.background": "#222222", }, }');
    fs.writeFileSync(path.join(dir, 'theme.json'), '{ "include": "./base.json", /* own */ "colors": { "foreground": "#333333" } }');
    assert.deepEqual(await themeColors(path.join(dir, 'theme.json')), { foreground: '#333333', 'sideBar.background': '#222222' });
    const vscode = {
        workspace: { getConfiguration: () => ({ get: key => key === 'colorTheme' ? 'Mine'
            : { '[Mine]': { 'sideBar.background': '#444444' } } }) },
        extensions: { all: [{ extensionPath: dir, packageJSON: { contributes: { themes: [{ id: 'Mine', path: 'theme.json' }] } } }] },
        window: { activeColorTheme: { kind: 2 } },
        env: { uriScheme: 'vscode' },
    };
    assert.deepEqual(await readShell(vscode), { kind: 'dark', base: '#444444', fg: '#333333', accent: SKU_ACCENT.vscode });
    fs.writeFileSync(path.join(dir, 'light.json'), '{"colors":{"agents.background":"#ececf5","foreground":"#353545"}}');
    const themes = vscode.extensions.all[0].packageJSON.contributes.themes;
    themes.push({ id: 'Day', path: 'light.json', uiTheme: 'vs' });
    themes[0].uiTheme = 'vs-dark';
    const settings = { colorTheme: 'Mine', autoDetectColorScheme: true, preferredLightColorTheme: 'Day',
        colorCustomizations: { '[Day]': { 'editor.background': '#ececf5' } } };
    vscode.workspace.getConfiguration = () => ({ get: key => settings[key] });
    vscode.window.activeColorTheme.kind = 1;
    assert.deepEqual(await readShell(vscode), { kind: 'light', base: '#ececf5', fg: '#353545', accent: SKU_ACCENT.vscode });
    settings.autoDetectColorScheme = false;
    assert.equal((await readShell(vscode)).kind, 'dark', 'an explicit theme wins over a lagging extension host theme kind');
});

test('the backdrop is one scene of Blobby\u2019s room, dissolving into the theme, and its light shows agent activity', () => {
    const palette = { kind: 'dark', base: '#181818', fg: '#cccccc', accent: '#24bfa5' };
    const art = { href: 'data:image/png;base64,iVBORw0KGgo=', width: 2048, height: 640 };
    const scene = (agents, more) => ({ agents, place: 'office', lightsOff: false, ...more });
    const rest = renderBackdrop(scene('rest'), { palette, art });
    assert.match(rest, /^<svg[^>]*width="2048" height="640" viewBox="0 0 2048 640"/, 'one picture at the canvas\u2019s own scale');
    assert.equal([...rest.matchAll(/<image /g)].length, 1, 'the room appears once: a scene, not a repeat');
    assert.match(rest, /<image href="data:image\/png;base64,[^"]+"[^>]*image-rendering:pixelated/, 'pixels stay crisp');
    assert.doesNotMatch(rest, /<script|href="(?!data:)|<style|class=|<pattern/, 'no scripts, outside files, tiles or idle animation');
    assert.throws(() => renderBackdrop(scene('rest'), { palette, art: { ...art, href: 'https://example.com/room.png' } }), /room picture/);
    assert.match(rest, /<g mask="url\(#room-edge\)">/);
    const light = renderBackdrop(scene('rest'), { palette: { ...palette, kind: 'light' }, art });
    for (const backdrop of [rest, light]) {
        const depth = backdrop.match(/<linearGradient id="depth"[^]*?<\/linearGradient>/)[0];
        const stops = [...depth.matchAll(/offset="([\d.]+)"[^>]*stop-opacity="([\d.]+)"/g)].map(([, offset, opacity]) =>
            [Number(offset), Number(opacity)]);
        assert.ok(stops.some(([offset, opacity]) => offset >= .3 && opacity === 0), 'upper transcript has no artwork');
        const peak = Math.max(...stops.map(([, opacity]) => opacity));
        assert.ok(peak >= .25 && peak <= .4, 'furniture stays recognizable without competing with text');
        assert.ok(stops.at(-1)[1] < peak, 'the floor recedes again behind the composer');
    }
    assert.doesNotMatch(light, /feColorMatrix|<rect[^>]*fill="url\(#depth\)"\/><\/svg>/, 'do not wash over the painted image');
    assert.doesNotMatch(rest, /<ellipse/, 'no glow while nothing is happening');
    const working = renderBackdrop(scene('working'), { palette, art });
    assert.match(working, /<ellipse class="breathe"/);
    assert.match(working, /id="glow"><stop offset="0" stop-color="#24bfa5"/, 'working agents light the room in the product color');
    assert.match(renderBackdrop(scene('waiting'), { palette, art }), /id="glow"><stop offset="0" stop-color="#e9af68"/, 'a waiting session turns it amber');
    assert.doesNotMatch(renderBackdrop(scene('working'), { palette, art, motion: false }), /<style|class=/);
});
