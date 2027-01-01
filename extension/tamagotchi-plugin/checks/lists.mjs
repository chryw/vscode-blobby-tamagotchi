// Icons in a list tell items apart. A list where every item shows the same icon is noise; these checks keep the rule
// in force at runtime and keep the game from building such lists in the first place.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { controlState, iconsThatHelp } from '../com.github.copilot/extensions/tamagotchi/game/lists.mjs';

test('duplicate decorative icons and thumbnails disappear even in mixed lists; kinds and statuses stay', () => {
    const same = [{ label: 'a', icon: 'book-open' }, { label: 'b', icon: 'book-open' }, { label: 'c' }];
    assert.deepEqual(iconsThatHelp(same).map(entry => entry.icon), [undefined, undefined, undefined]);
    const mixed = [{ label: 'Rug', thumb: 'same-swatch' }, { label: 'Fabric', thumb: 'same-swatch' }, { label: 'Toy', thumb: 'duck' }];
    assert.deepEqual(iconsThatHelp(mixed).map(entry => entry.thumb), [undefined, undefined, 'duck']);
    const food = [{ label: 'Cookie', sprite: 'cookie' }, ...['Pizza', 'Cake'].map(label => ({ label, icon: 'lock', kindIcon: true }))];
    assert.deepEqual(iconsThatHelp(food), food);
    const color = [{ label: 'Match VS Code', thumb: 'green', kindIcon: true }, { label: 'Insiders', thumb: 'green' }];
    assert.deepEqual(iconsThatHelp(color), color, 'the current host-color preview conveys the followed value');
    assert.deepEqual(iconsThatHelp([{ label: 'one', icon: 'gift' }]), [{ label: 'one', icon: 'gift' }]);
});

test('every screen goes through the rule, and no list gives each of its items the same literal icon', async () => {
    const code = (await readFile(new URL('../com.github.copilot/extensions/tamagotchi/game/game.mjs', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
    assert.match(code, /if \(s\.items\) s\.items = iconsThatHelp\(s\.items\);/);
    // An item built per element of a list with a fixed icon string is the repeating-icon mistake.
    const offenders = code.split('\n').filter(line => /\.(?:flatMap|map)\(.*=>.*\bitem\([^,]+,\s*'[\w-]+'/.test(line));
    assert.deepEqual(offenders, []);
});

test('switches expose a stable on/off role instead of looking like navigation or actions', () => {
    assert.deepEqual(controlState({ toggle: true }), { attrs: { role: 'switch', 'aria-checked': true }, text: 'On', active: true });
    assert.deepEqual(controlState({ toggle: false }), { attrs: { role: 'switch', 'aria-checked': false }, text: 'Off', active: false });
    assert.deepEqual(controlState({}), {});
});

test('a switch with distinct state icons does not repeat the state as visible text', () => {
    const toggleIcons = ['lightbulb-off', 'lightbulb'];
    for (const [index, icon] of toggleIcons.entries()) {
        const toggle = Boolean(index);
        assert.deepEqual(controlState({ toggle, toggleIcons }), { attrs: { role: 'switch', 'aria-checked': toggle }, icon, active: toggle });
    }
});

test('equipped choices and current destinations expose different cues', () => {
    assert.deepEqual(controlState({ choice: true }), { attrs: { 'aria-current': 'true' }, text: 'In use', active: true });
    assert.deepEqual(controlState({ destination: true }), { attrs: { 'aria-current': 'location' } });
    assert.deepEqual(controlState({ choice: false, destination: false }), {});
});

test('configured connections share the selected accent without being announced as selections', () => {
    const connected = controlState({ status: 'Connected' });
    assert.equal(connected.active, controlState({ choice: true }).active);
    assert.equal(connected.text, 'Connected');
    assert.equal(connected.attrs, undefined);
    assert.equal(controlState({ detail: 'Not connected' }).active, undefined);
});

test('only navigation selectors can paint the selection underline', async () => {
    const css = await readFile(new URL('../com.github.copilot/extensions/tamagotchi/game/game.css', import.meta.url), 'utf8');
    const navigation = new Set(['.tabs [role=tab][aria-selected=true]', '.deck button[aria-current=location]']);
    const underlined = new Set();
    for (const [, selectors, body] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
        if (!/border-bottom(?:-color)?\s*:[^;]*--accent|box-shadow\s*:[^;]*inset\s+0\s+-|text-decoration[^:]*:[^;]*underline/.test(body)) continue;
        // A non-control's surface shadow is not a selection cue.
        if (!/aria-|button|\.tile|\.card|\.tabs|\.deck/.test(selectors) && !body.includes('--accent')) continue;
        for (const selector of selectors.split(',').map(s => s.trim())) {
            assert.ok(navigation.has(selector), `Selection underline on a non-navigation selector: ${selector}`);
            underlined.add(selector);
        }
    }
    assert.deepEqual(underlined, navigation);
    const code = await readFile(new URL('../com.github.copilot/extensions/tamagotchi/game/game.mjs', import.meta.url), 'utf8');
    assert.doesNotMatch(code, /\baria-pressed\b|\bpressed\s*:/, 'Use the shared switch, choice or destination state');
});

test('tile adornments stay out of flow and state selectors do not rearrange tile content', async () => {
    const root = new URL('../com.github.copilot/extensions/tamagotchi/game/', import.meta.url);
    const [css, code] = await Promise.all(['game.css', 'game.mjs'].map(file => readFile(new URL(file, root), 'utf8')));
    assert.match(css, /\.tile\s*>\s*\.tile-adornment\s*\{[^}]*\bposition:\s*absolute\b/);
    for (const kind of ['badge', 'control-state']) assert.ok(code.includes(`class: 'tile-adornment ${kind}'`));
    for (const [, selector, body] of css.matchAll(/([^{}\n]*\.tile[^{}\n]*)\{([^}]+)\}/g)) {
        if (/\[(?:role|aria-[\w-]+)|:(?:has|not)\(|\.control-state|\.badge|\.tile-adornment/.test(selector)) {
            assert.doesNotMatch(body, /(?:^|;)\s*(?:display|grid[\w-]*|(?:justify|align|place)-[\w-]+|(?:row-|column-)?gap)\s*:/, selector);
        }
    }
});
