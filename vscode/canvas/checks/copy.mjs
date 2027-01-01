import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';

// Player-facing text should state what is, plainly. These patterns catch the defensive and formulaic phrasing
// ("It's X, not Y", "No prompts, no transcripts", "One plug, four servers") that reads like a disclaimer or a slogan.
const NUMBER = '(?:one|two|three|four|five|six|seven|eight|nine|ten|\\d+)';
export const RULES = [
    ['contrast with a negation', /\b(?:not|never|no longer|isn['’]t|aren['’]t|doesn['’]t|don['’]t|won['’]t|can['’]t)\b[^.!?;]*\b(?:but|instead|rather)\b/i],
    ['"X, not Y"', /(?:,|—|–|\s-)\s*not\s+\w/i],
    ['hedged comparison', /\b(?:instead of|rather than|not just|not only|not merely|more than just|not necessarily)\b/i],
    ['privacy or safety reassurance', /\b(?:no|never|nothing|not|nor)\b[^.!?]*\b(?:saved|stored|sent|shared|collected|tracked|uploaded|overwritten|touched|leaves)\b/i],
    ['"X only." disclaimer', /\bonly\.(?:\s|$)/i],
    ['list of negatives', /\bno\s+[a-z]+(?:\s+[a-z]+)?\s*,\s*(?:no\s+)?[a-z]+/i],
    ['number slogan', new RegExp(`\\b${NUMBER}\\s+[a-z]+\\s*[,;:]\\s*${NUMBER}\\s+[a-z]+`, 'i')],
    ['"X: One Y" slogan', /:\s*one\s+[a-z]+/i],
    ['reassurance phrase', /\b(?:don['’]t worry|rest assured|no worries|nothing to worry|always safe|without (?:ever )?(?:asking|needing|sending|saving))\b/i],
];

export function problems(text) {
    return RULES.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

// String literals of a JS module, with comments skipped and template expressions blanked.
export function literals(source) {
    const out = [];
    for (let i = 0; i < source.length; i++) {
        const ch = source[i];
        if (ch === '/' && source[i + 1] === '/') { i = source.indexOf('\n', i); if (i < 0) break; continue; }
        if (ch === '/' && source[i + 1] === '*') { i = source.indexOf('*/', i + 2) + 1; continue; }
        if (ch !== '\'' && ch !== '"' && ch !== '`') continue;
        let text = '', depth = 0;
        for (i++; i < source.length; i++) {
            const c = source[i];
            if (c === '\\') { text += source[++i]; continue; }
            if (ch === '`' && c === '$' && source[i + 1] === '{') { depth++; i++; text += 'N'; continue; }
            if (depth) { if (c === '}') depth--; continue; }
            if (c === ch) break;
            if (c === '\n' && ch !== '`') break;
            text += c;
        }
        out.push(text);
    }
    return out;
}

const html = source => [...source.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '')
    .matchAll(/>([^<]+)<|(?:aria-label|title|alt)="([^"]+)"/g)].map(m => (m[1] ?? m[2]).trim());

function jsonText(value, key = '') {
    if (typeof value === 'string') return ['id', 'url', 'kind', 'topic', 'pack', 'generated', 'checked'].includes(key) ? [] : [value];
    if (Array.isArray(value)) return value.flatMap(v => jsonText(v, key));
    if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => jsonText(v, k));
    return [];
}

const prose = text => /[a-z]{2,}\s+[a-z]{2,}/i.test(text);

test('the copy rules catch defensive and formulaic phrasing and allow plain statements', () => {
    for (const bad of ['Local counts only. No prompts, transcripts, or work details are saved.', 'It is a pause, not a failure.',
        'A question is not a crash, but a request.', 'MCP: One Plug', 'One plug, four servers.', 'Check it instead of guessing.',
        'Your data never leaves this machine.', 'Unrecognized save; it was not overwritten.', 'Don\'t worry, Blobby is fine.']) {
        assert.ok(problems(bad).length, bad);
    }
    for (const good of ['Blobby watered the plant.', 'Locked, or not enough coins.', 'Not quite.', 'Nothing here yet.',
        'Every 5 XP unlocks a reward. Care and Study both earn XP.', 'Blobby is too tired to play.', 'Two Green Checks']) {
        assert.deepEqual(problems(good), [], good);
    }
});

test('no defensive or formulaic copy anywhere in the game', async () => {
    const root = new URL('../com.github.copilot/extensions/tamagotchi/', import.meta.url);
    const game = new URL('game/', root);
    const files = [new URL('server.mjs', root), ...(await readdir(game)).filter(name => /\.(?:mjs|html)$/.test(name)).map(name => new URL(name, game))];
    const strings = [];
    for (const file of files) {
        const source = await readFile(file, 'utf8');
        const found = file.pathname.endsWith('.html') ? html(source) : literals(source);
        strings.push(...found.map(text => [file.pathname.split('/').slice(-2).join('/'), text]));
    }
    const failures = strings.filter(([, text]) => prose(text)).flatMap(([file, text]) =>
        problems(text).map(rule => `${file}: ${rule}: ${JSON.stringify(text)}`));
    assert.deepEqual(failures, []);
});

// One name per thing, everywhere players read it: canvas, server messages, the Bridge and its manifest. Each entry is
// the term to use and the synonyms it retired; a new feature adds its term here before the copy ships.
export const TERMS = [
    ['Rewards (what XP unlocks)', /\b(?:crates?|drops?|loot)\b/i],
    ['Tasks (GitHub issues and pull requests on the corkboard)', /\bsticky\b|(?<!\brelease )\bnotes?\b/i],
    ['Tests (the Office test board)', /\bbug bash\b|\bclipboard\b/i],
    ['coins (snack money); tokens are Copilot usage only', /(?<!\b(?:input|output|Session) )\btokens?\b/i],
    ['Match VS Code (following VS Code’s Blobby and theme)', /\bnative(?:ly)?\b|\bsync(?:s|ed|ing)?\b/i],
    ['chat background and room', /\bbackdrops?\b|\bhouse\b/i],
    ['vacuum', /\broomba\b/i],
    ['Blobby Tamagotchi and Blobby Tamagotchi Bridge', /(?<!Blobby )\bTamagotchi\b|\bBlobby (?:Bridge|Ambient)\b/],
    // Room names are proper nouns: retired names in any case, the current ones only when lowercase.
    ['Office, Library, Lounge and Patio', /\b(?:[Nn]ook|[Gg](?:reen|lass)house|[Bb]reak room|office|library|lounge|patio)\b/],
    ['the item’s own name (no demo wording)', /\bdemos?\b/i],
];
export function retired(text) {
    text = text.replace(/`[^`]*`|#[\w.]+#/g, '');  // code spans and setting IDs name code, not things
    return TERMS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

async function playerText() {
    const root = new URL('../com.github.copilot/extensions/tamagotchi/', import.meta.url);
    const game = new URL('game/', root), bridge = new URL('../../bridge/', import.meta.url);
    // house.* is the wallpaper design study the Bridge grew out of and preview.* simulates VS Code for development;
    // players reach neither.
    const files = [new URL('server.mjs', root), ...(await readdir(game)).filter(name => /\.(?:mjs|html)$/.test(name) && !/^(?:house|preview)\.(?:html|mjs)$/.test(name))
        .map(name => new URL(name, game)), ...['extension.cjs', 'sources.cjs', 'house.cjs'].map(name => new URL(name, bridge))];
    const strings = [];
    for (const file of files) {
        const source = await readFile(file, 'utf8');
        const found = file.pathname.endsWith('.html') ? html(source) : literals(source);
        strings.push(...found.map(text => [file.pathname.split('/').slice(-2).join('/'), text]));
    }
    for (const file of [new URL('extension.json', root), new URL('package.json', bridge)])
        strings.push(...jsonText(JSON.parse(await readFile(file, 'utf8'))).map(text => [file.pathname.split('/').slice(-2).join('/'), text]));
    return strings.filter(([, text]) => prose(text) && !/^[\w-]+(?:\.[\w-]+)+$/.test(text));
}

test('the glossary catches retired synonyms and allows the chosen terms', () => {
    for (const bad of ['No crates ready.', 'Open more Drops.', 'Connect GitHub sticky notes', 'Pick the bug bash repository',
        'Not enough tokens.', 'Synced with native Blobby', 'Chat backdrop on.', 'The roomba did a lap.', 'Unknown Tamagotchi action',
        'Check Blobby Bridge.', 'Blobby is back in the office.', 'The reading nook', 'Demo: Wave']) assert.ok(retired(bad).length, bad);
    for (const good of ['No rewards ready.', 'Read release notes', 'Session input tokens', 'Not enough coins.', 'Match VS Code theme',
        'Chat background on.', 'Check Blobby Tamagotchi Bridge.', 'Blobby is back in the Office.', 'Blobby shows off Wave.'])
        assert.deepEqual(retired(good), [], good);
});

test('every player-facing string uses the glossary terms', async () => {
    const failures = (await playerText()).flatMap(([file, text]) => retired(text).map(term => `${file}: use ${term}: ${JSON.stringify(text)}`));
    assert.deepEqual(failures, []);
});

// Top-level actions are one word, like a handheld's menu: the room menus, the menu's global entries and the room tabs.
// Longer wording belongs in the object's label, the screen title or the detail line.
export const oneWord = label => /^[A-Z][A-Za-z]*$/.test(label);

test('every top-level menu action is a single word', async () => {
    const source = (await readFile(new URL('../com.github.copilot/extensions/tamagotchi/game/game.mjs', import.meta.url), 'utf8'))
        .replace(/\r\n/g, '\n');
    const actions = source.slice(source.indexOf('const ROOM_ACTIONS = {'), source.indexOf('};', source.indexOf('const ROOM_ACTIONS = {')));
    const menu = source.slice(source.indexOf("case 'menu':"), source.indexOf('case ', source.indexOf("case 'menu':") + 12));
    const labels = [...actions.matchAll(/\[\s*'([^']+)',\s*'[\w-]+',\s*'\w+'/g), ...menu.matchAll(/\b(?:item|nav)\('([^']+)'/g)]
        .map(match => match[1]);
    assert.ok(labels.length >= 10, `found ${labels.length} labels`);
    assert.deepEqual(labels.filter(label => !oneWord(label)), []);
    assert.doesNotMatch(`${actions}\n${menu}`, /'(?:Pet|Sit|Clean|Play|Water|Bath|Coffee)'/);
    assert.ok(!oneWord('Bug Bash') && !oneWord('Check Drops') && oneWord('Tests'));
});
