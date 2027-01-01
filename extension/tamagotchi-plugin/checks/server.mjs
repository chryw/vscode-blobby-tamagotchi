import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { activeNativeStores, readNativeBlobby } from '../com.github.copilot/extensions/tamagotchi/native.mjs';
import { createGameServer, createSave, PLATE_SIZE } from '../com.github.copilot/extensions/tamagotchi/server.mjs';
import { shutterEdge } from '../com.github.copilot/extensions/tamagotchi/game/room-layout.mjs';
import petRules from '../com.github.copilot/extensions/tamagotchi/game/assets/pet.cjs';

async function start(t, options) {
    const { server, url } = await createGameServer(options);
    t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
    return async (action, args) => {
        const response = await fetch(`${url}play`, { method: 'POST',
            headers: { 'content-type': 'application/json', 'x-blobby-game': '1' },
            body: JSON.stringify({ action, ...args }) });
        assert.equal(response.status, 200);
        return response.json();
    };
}

test('Copilot usage separates the plan allowance from session tokens and exposes no model identifiers', async t => {
    const act = await start(t, { usage: async () => ({
        quota: { snapshots: { premium_interactions: { remainingPercentage: 27.5, resetDateEpochMs: 1800000000000 } } },
        metrics: { modelMetrics: {
            a: { usage: { inputTokens: 140, outputTokens: 20, cacheReadTokens: 25 } },
            b: { usage: { inputTokens: 31, outputTokens: 8 } },
        } },
    }) });
    assert.deepEqual(await act('usage'), { subscription: { remaining: 27.5, reset: 1800000000000 },
        tokens: { input: 171, output: 28 } });
    const missing = await start(t);
    assert.deepEqual(await missing('usage'), {});
});

test('inherits native look by slot, overrides locally, and resets without losing gameplay', async t => {
    const native = Object.freeze({ look: '#24bfa5', gear: 8 });
    const action = await start(t, { native });
    const loaded = await action('visit');
    assert.deepEqual(loaded.appearance, { look: '#24bfa5', move: 0, emote: 0, gear: 8 });
    const changed = await action('equip', { slot: 0, index: 2 });
    assert.deepEqual(changed.appearance, { ...loaded.appearance, look: 2 });
    await action('equip', { slot: 1, index: 1 });
    const fed = await action('feed', { index: 0 });
    const reset = await action('reset');
    assert.deepEqual(reset.appearance, { ...loaded.appearance, move: 1 });
    assert.deepEqual(reset.state.pet, fed.state.pet);
    assert.equal(reset.state.pet.xp, 1);
    const isolated = await start(t);
    assert.deepEqual((await isolated('visit')).appearance, { look: 0, move: 0, emote: 0, gear: 0 });
});

test('Match VS Code follows VS Code Blobby and the chat background until another look is picked', async t => {
    const action = await start(t, { native: { look: '#24bfa5', gear: 8 } });
    await action('workspaceBackdrop', { enabled: false });
    await action('equip', { slot: 0, index: 2 });
    const synced = await action('nativeSync', { enabled: true });
    assert.equal(synced.nativeLook, '#24bfa5');
    assert.equal(synced.appearance.look, '#24bfa5');
    assert.equal(synced.state.workspaceBackdrop, true);
    const picked = await action('equip', { slot: 0, index: 2 });
    assert.equal(picked.state.nativeSync, false);
    assert.equal(picked.appearance.look, 2);
});

test('Match VS Code follows a changing native color without changing gear or the chat backdrop', async t => {
    let look = '#24bfa5';
    const action = await start(t, { native: async () => ({ look, gear: 8 }) });
    await action('workspaceBackdrop', { enabled: false });
    await action('equip', { slot: 0, index: 2 });
    await action('equip', { slot: 3, index: 0 });
    const synced = await action('followLook');
    assert.equal(synced.appearance.look, look);
    assert.equal(synced.appearance.gear, 0);
    assert.equal(synced.state.workspaceBackdrop, false);
    assert.equal(synced.state.pet.outfit[0], 2);
    look = '#e6536f';
    assert.equal((await action('visit')).appearance.look, look);
});

test('Pet is the one affection gesture, and full meters still let care play out', async t => {
    const save = createSave();
    const action = await start(t, { save });
    const initial = await action('visit');
    assert.equal(initial.reaction, undefined);
    const pet = await action('pet');
    assert.equal(pet.reaction, 'pet');
    assert.equal(pet.state.pet.joy, initial.state.pet.joy + 4);
    assert.equal(pet.state.pet.energy, initial.state.pet.energy);
    await assert.rejects(action('hug'));

    await save.update(s => { Object.assign(s.pet, { cache: 0, hygiene: 100, joy: 100 }); });
    const before = (await action('visit')).state.pet;
    for (const care of ['clean', 'bath', 'play']) {
        const result = await action(care);
        assert.equal(result.reaction, care, `${care} still animates when its meter is full`);
        assert.equal(result.state.pet.xp, before.xp, `${care} with a full meter gives no XP`);
    }
    await save.update(s => { s.pet.energy = 4; s.pet.joy = 50; });
    assert.equal((await action('play')).reaction, 'nope');
    await save.update(s => { s.pet.fuel = 100; });
    const stuffed = await action('feed', { index: 0 });
    assert.deepEqual([stuffed.reaction, stuffed.food], ['burp', 0], 'feeding a full Blobby still plays, ending in a burp');
});

test('the Lights switch is sleep: off puts Blobby to bed in the office, on wakes it', async t => {
    const action = await start(t);
    await action('go', { place: 'nook' });
    const off = await action('rest');
    assert.equal(off.reaction, 'rest');
    assert.deepEqual([off.state.pet.sleeping, off.state.lightsOff, off.state.place], [true, true, 'office']);
    const on = await action('rest');
    assert.equal(on.reaction, 'wake');
    assert.deepEqual([on.state.pet.sleeping, on.state.lightsOff], [false, false]);
    await assert.rejects(action('light'));
});

test('every action the game sends answers with a cue that has notes', async t => {
    const { CUES, TOYS, playCues } = await import('../com.github.copilot/extensions/tamagotchi/game/care.mjs');
    const source = await readFile(new URL('../com.github.copilot/extensions/tamagotchi/game/game.mjs', import.meta.url), 'utf8');
    const sent = new Set([...source.matchAll(/\b(?:act|care)\('(\w+)'/g)].map(m => m[1]).filter(name => name !== 'visit'));
    const chimed = [...source.matchAll(/\b(?:chime|sound\.prepare)\('(\w+)'/g)].map(m => m[1]);
    const args = { feed: { index: 0 }, equip: { slot: 0, index: 0 }, decor: { slot: 0, index: 0 }, go: { place: 'nook' },
        careSound: { enabled: true }, workspaceBackdrop: { enabled: false }, workXp: { enabled: true }, nativeSync: { enabled: true } };
    const action = await start(t);
    assert.ok(sent.size >= 15, 'the scan found the game actions');
    for (const name of sent) {
        if (name === 'wake') {
            await action('go', { place: 'office' });
            await action('lights');
        }
        const { reaction } = await action(name, args[name]);
        // Play's sounds come from the toy's routine instead of one cue.
        const known = reaction === 'play' ? TOYS.every(toy => playCues(toy.id).every(([, cue]) => CUES[cue])) : CUES[reaction];
        assert.ok(known, `${name} answers with a known cue, got ${reaction}`);
    }
    for (const name of chimed) assert.ok(CUES[name], `${name} has notes`);
});

test('work activity is fetched only on demand as aggregate counts, never added to the pet save', async t => {
    let queries = 0;
    const action = await start(t, { work: async () => {
        queries++;
        return { running: 2, needsInput: 1, errors: 0, ready: 3, waitMinutes: 12, details: ['not for the canvas'] };
    } });
    const { state } = await action('visit');
    assert.equal(queries, 0);
    assert.deepEqual(await action('work'), { running: 2, needsInput: 1, errors: 0, ready: 3, waitMinutes: 12 });
    assert.equal(queries, 1);
    assert.deepEqual((await action('visit')).state, state);
});

test('sound remains opt-in when the canvas reopens on a different local origin', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'blobby-sound-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const file = join(dir, 'canvas.json');
    const first = await start(t, { save: createSave(file) });
    const initial = await first('visit');
    assert.notEqual(initial.state.careSound, true);
    assert.equal((await first('careSound', { enabled: true })).state.careSound, true);
    const second = await start(t, { save: createSave(file) });
    const reopened = await second('visit');
    assert.equal(reopened.state.careSound, true);
    assert.deepEqual(reopened.state.pet, initial.state.pet);
    assert.equal((await second('careSound', { enabled: false })).state.careSound, false);
});

test('GitHub tasks are connected only by fresh GitHub links from the Bridge, and never enter the pet save', async t => {
    const now = Date.now();
    let notes;
    const action = await start(t, { github: () => { if (notes === 'broken') throw new Error('unreadable'); return notes; } });
    const { state } = await action('visit');
    assert.deepEqual(await action('github'), { connected: false }, 'no Bridge file leaves the notes as art');
    notes = 'broken';
    assert.deepEqual(await action('github'), { connected: false }, 'an unreadable file leaves the notes as art');
    notes = { connected: true, login: 'octo', fetched: now, token: 'never shared',
        issues: [{ title: '  Crash\non start ', number: 7, url: 'https://github.com/o/r/issues/7' },
            { title: 'Phish', number: 8, url: 'https://evil.example/o/r/issues/8' },
            { title: 'Mislabeled', number: 9, url: 'https://github.com/o/r/pull/9' }],
        pulls: [{ title: 'Tidy docs', number: 3, url: 'https://github.com/o/r/pull/3', draft: true }] };
    assert.deepEqual(await action('github'), { connected: true, login: 'octo', fetched: now,
        issues: [{ title: 'Crash on start', repo: 'o/r', number: 7, url: 'https://github.com/o/r/issues/7' }],
        pulls: [{ title: 'Tidy docs', repo: 'o/r', number: 3, url: 'https://github.com/o/r/pull/3', draft: true }], reviews: [] });
    notes = { ...notes, fetched: now - 25 * 3600000 };
    assert.deepEqual(await action('github'), { connected: false }, 'day-old notes count as disconnected');
    notes = { ...notes, fetched: now, login: '<script>' };
    assert.deepEqual(await action('github'), { connected: false });
    assert.deepEqual((await action('visit')).state, state);
});

test('the chat backdrop switch changes only the local workspace preference', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'blobby-backdrop-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const file = join(dir, 'canvas.json');
    const action = await start(t, { save: createSave(file) });
    const { state: before } = await action('visit');
    await action('workspaceBackdrop', { enabled: false });
    assert.deepEqual(await createSave(file).read(), { ...before, workspaceBackdrop: false });
    assert.deepEqual((await action('workspaceBackdrop', { enabled: true })).state,
        { ...before, workspaceBackdrop: true });
});

test('successful care reports its reaction and a refusal answers nope', async t => {
    const { server, url } = await createGameServer();
    t.after(() => new Promise(resolve => server.close(resolve)));
    const module = await fetch(`${url}care.mjs`);
    assert.equal(module.status, 200);
    assert.equal(module.headers.get('content-type'), 'text/javascript');
    await module.arrayBuffer();
    const action = (action, index) => fetch(`${url}play`, { method: 'POST',
        headers: { 'content-type': 'application/json', 'x-blobby-game': '1' },
        body: JSON.stringify({ action, index }),
    }).then(response => response.json());
    assert.equal((await action('feed', 4)).reaction, 'nope');
    assert.equal((await action('heal')).reaction, 'nope');
    assert.equal((await action('feed', 0)).reaction, 'feed');
    assert.equal((await action('rest')).reaction, 'rest');
    assert.equal((await action('rest')).reaction, 'wake');
});

test('reads native color and hat read-only, preferring the Agents window and skipping unused installs', async t => {
    const { DatabaseSync } = await import('node:sqlite');
    const dir = await mkdtemp(join(tmpdir(), 'blobby-native-'));
    t.after(() => rm(dir, { recursive: true }));
    const db = (name, rows) => {
        const file = join(dir, name);
        const store = new DatabaseSync(file);
        store.exec('CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)');
        for (const [key, value] of rows) store.prepare('INSERT INTO ItemTable VALUES (?, ?)').run(key, value);
        store.close();
        return file;
    };
    const unused = { quality: 'insiders', application: db('unused.vscdb', [['other', '1']]), shared: join(dir, 'none') };
    const stable = { quality: 'stable', shared: db('shared.vscdb', [['chat.vscodePet.accessory', 'cowboyHat'],
        ['chat.vscodePet.accessory.agents', 'sailorHat']]),
    application: db('app.vscdb', [['chat.vscodePet.enabled', 'true'], ['chat.vscodePet.color', '#FF8C00']]) };
    const before = await readFile(stable.application);
    assert.deepEqual(await readNativeBlobby([unused, stable]), { look: '#ff8c00', gear: 21, hat: undefined });
    assert.deepEqual(await readFile(stable.application), before);
    const defaults = { ...stable, shared: join(dir, 'none'), application: db('default.vscdb', [['chat.vscodePet.enabled', 'false']]) };
    assert.deepEqual(await readNativeBlobby([defaults]), { look: 0, gear: 0, hat: undefined });
    assert.equal(await readNativeBlobby([unused]), undefined);
    const profile = join(dir, 'isolated-oss');
    const storage = join(profile, 'User', 'globalStorage');
    await mkdir(storage, { recursive: true });
    db(join('isolated-oss', 'User', 'globalStorage', 'state.vscdb'), [
        ['chat.vscodePet.color', '#e6536f'], ['chat.vscodePet.color.agents', '#e6c94d']]);
    const stores = activeNativeStores({ nativeProfile: profile, nativeQuality: 'insiders' }, [unused, stable]);
    assert.deepEqual(await readNativeBlobby(stores), { look: '#e6c94d', gear: 0, hat: undefined });
});

test('the hallway follows Lights off and is served only by the preview', async t => {
    const { server, url } = await createGameServer({ preview: true });
    t.after(() => new Promise(resolve => server.close(resolve)));
    const svg = () => fetch(`${url}house.svg?agents=waiting&hour=12&motion=0`).then(r => r.text());
    const lit = await svg();
    const send = action => fetch(`${url}play`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-blobby-game': '1' },
        body: JSON.stringify({ action }) }).then(response => response.json());
    const lightsOff = await send('rest');
    assert.equal(lightsOff.state.lightsOff, true);
    const dark = await svg();
    assert.doesNotMatch(lit, /nightlight/);
    assert.match(dark, /nightlight/);
    assert.doesNotMatch(dark, /<style>/);
    const go = place => fetch(`${url}play`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-blobby-game': '1' },
        body: JSON.stringify({ action: 'go', place }) }).then(r => r.json());
    const travel = await go('nook');
    assert.deepEqual([travel.reaction, travel.state.place, travel.state.pet.sleeping, travel.state.lightsOff],
        ['travel', 'nook', false, false]);
    assert.doesNotMatch(await svg(), /class="visit"|<image/);
    const act = action => fetch(`${url}play`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-blobby-game': '1' },
        body: JSON.stringify({ action }) }).then(r => r.json());
    assert.equal((await act('pet')).state.place, 'nook');
    assert.equal((await act('bath')).state.place, 'lounge', 'bath happens in the Lounge tub');
    assert.equal((await act('play')).state.place, 'greenhouse', 'play happens by the toy on the Patio');
    assert.equal((await go('lounge')).message, 'Blobby wandered to the Lounge.');
    assert.equal((await go('attic')).error, 'Unknown Blobby Tamagotchi action or invalid choice.');
    const { server: plain, url: plainUrl } = await createGameServer();
    t.after(() => new Promise(resolve => plain.close(resolve)));
    assert.equal((await fetch(`${plainUrl}house.svg?agents=rest`)).status, 404);
    assert.equal((await fetch(`${plainUrl}state`)).status, 404);
});

test('switching off a fixture starts a nap in that room, and either the light or a pet wakes Blobby', async t => {
    const act = await start(t);
    await act('go', { place: 'nook' });
    const library = await act('lights');
    assert.deepEqual([library.reaction, library.state.place, library.state.pet.sleeping, library.state.unlitRooms],
        ['rest', 'nook', true, ['nook']]);
    const wake = await act('lights');
    assert.deepEqual([wake.reaction, wake.state.place, wake.state.pet.sleeping, wake.state.unlitRooms],
        ['wake', 'nook', false, []]);
    assert.equal((await act('go', { place: 'lounge' })).state.place, 'lounge');
    assert.deepEqual((await act('lights')).state.unlitRooms, ['lounge']);
    const pet = await act('pet');
    assert.deepEqual([pet.state.place, pet.state.pet.sleeping, pet.state.unlitRooms], ['lounge', false, []]);
});

test('care and room interactions wake Blobby and restore the lights without a separate toggle', async t => {
    const act = await start(t);
    await act('lights');
    assert.equal((await act('visit')).state.pet.sleeping, true, 'passive refresh does not wake Blobby');
    const clean = await act('clean');
    assert.deepEqual([clean.reaction, clean.state.pet.sleeping, clean.state.unlitRooms], ['clean', false, []]);
    await act('lights');
    const bath = await act('bath');
    assert.deepEqual([bath.reaction, bath.state.place, bath.state.pet.sleeping, bath.state.unlitRooms, bath.state.lightsOff],
        ['bath', 'lounge', false, [], false]);
    await act('lights');
    const wake = await act('wake');
    assert.deepEqual([wake.reaction, wake.state.place, wake.state.pet.sleeping, wake.state.unlitRooms],
        ['wake', 'lounge', false, []]);
    assert.equal((await act('wake')).state.pet.sleeping, false, 'wake never toggles the lights back off');
});

test('the stepped wipe fully covers the scene swap, including at a narrow width', () => {
    const width = 218, height = 341;
    for (let y = 0; y < height; y += 8) {
        assert.equal(shutterEdge(width, 0, y, height), 0);
        assert.equal(shutterEdge(width, 1, y, height), width);
        assert.equal(shutterEdge(width, .5, y, height) % 8, 0);
    }
    assert.ok(shutterEdge(width, .5, 0, height) > shutterEdge(width, .5, 320, height));
});

test('reopening a provider preserves care; corrupt saves survive', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'blobby-canvas-'));
    const file = join(dir, 'pet.json');
    t.after(() => rm(dir, { recursive: true }));
    const initial = await start(t, { save: createSave(file) });
    const { state } = await initial('pet');
    const reopened = await start(t, { save: createSave(file) });
    assert.equal((await reopened('visit')).state.pet.joy, state.pet.joy);
    await assert.rejects(reopened('read', { index: 0 }), 'Study is gone from the canvas');
    await writeFile(file, '{"version":2}');
    await assert.rejects(createGameServer({ save: createSave(file) }), /Unrecognized Blobby Tamagotchi save/);
    assert.equal(await readFile(file, 'utf8'), '{"version":2}');
});

test('the shell palette reaches the game only as three validated color tokens', async t => {
    const good = { kind: 'light', base: '#f8f8f8', fg: '#3b3b3b', accent: '#24bfa5', extra: 'ignored' };
    let tokens = good;
    const action = await start(t, { shell: async () => tokens });
    assert.deepEqual((await action('visit')).shell, { kind: 'light', base: '#f8f8f8', fg: '#3b3b3b', accent: '#24bfa5' });
    tokens = { ...good, kind: 'dark', base: '#1f1f1f', fg: '#cccccc' };
    assert.deepEqual(await action('shell'), { shell: { kind: 'dark', base: '#1f1f1f', fg: '#cccccc', accent: '#24bfa5' } });
    const hostile = await start(t, { shell: async () => ({ ...good, accent: 'red;background:url(x)' }) });
    assert.equal((await hostile('visit')).shell, undefined);
    const missing = await start(t, { shell: async () => { throw new Error('no Bridge'); } });
    assert.equal((await missing('visit')).shell, undefined);
});

test('theme sync confirms the matching Bridge update and returns the new palette', async t => {
    let shell = { kind: 'light', base: '#f8f8f8', fg: '#3b3b3b', accent: '#24bfa5' };
    const action = await start(t, { shell: () => shell, bridge: ({ ask, at }) => {
        assert.equal(ask, 'syncTheme');
        shell = { kind: 'dark', base: '#1f1f1f', fg: '#cccccc', accent: '#24bfa5', syncedAt: at };
    } });
    const { at } = await action('bridge', { ask: 'syncTheme' });
    assert.ok(at > 0);
    const { syncedAt, ...colors } = shell;
    assert.deepEqual(await action('shell'), { shell: colors, syncedAt: at });
});

test('Rewards identifies the actual newly unlocked reward without equipping it', async t => {
    const save = createSave();
    await save.update(state => { state.pet.xp = 10; });
    const action = await start(t, { save });
    const before = await action('visit');
    const result = await action('drop');
    const { slot, index } = result.drop;
    assert.equal(result.state.pet.crates, before.state.pet.crates + 1);
    assert.equal(petRules.unlocked(before.state.pet, slot, index), false);
    assert.equal(petRules.unlocked(result.state.pet, slot, index), true);
    assert.deepEqual(result.appearance, before.appearance);
});

test('real work earns XP once each, only after opting in, capped per day, and the save keeps only hashes', async t => {
    const now = Date.now();
    let sessions = [{ key: 'a'.repeat(16), status: 1, modifiedAt: now }];
    let github = { connected: true, login: 'octo', fetched: now, issues: [], pulls: [], done: { merged: [], closed: [], reviewed: [] } };
    const action = await start(t, { work: async () => ({ running: 0, needsInput: 0, errors: 0, ready: 0, waitMinutes: 0, sessions }),
        github: () => github });
    const { state } = await action('visit');
    assert.equal((await action('work')).earned, undefined, 'nothing counts before opting in');
    assert.equal(state.work, undefined);
    const on = await action('workXp', { enabled: true });
    assert.equal(on.state.work.on, true);
    assert.equal((await action('work')).earned, undefined, 'sessions that already existed are the baseline');
    sessions = [...sessions, { key: 'b'.repeat(16), status: 8, modifiedAt: now }];
    assert.deepEqual((await action('work')).earned, [{ kind: 'started', xp: 1 }]);
    sessions = sessions.map(s => ({ ...s, status: s.status | 64 }));
    assert.deepEqual((await action('work')).earned, [{ kind: 'done', xp: 4 }, { kind: 'done', xp: 4 }], 'Mark as Done pays');
    assert.equal((await action('work')).earned, undefined, 'and only once');
    github = { ...github, done: { merged: [{ url: 'https://github.com/o/r/pull/1', at: now - 7 * 86400000 },
        { url: 'https://github.com/o/r/pull/2', at: now + 1000 }], closed: [{ url: 'https://github.com/o/r/issues/3', at: now + 1000 }],
        reviewed: [{ url: 'https://github.com/o/r/pull/4', at: now + 1000 }] } };
    const paid = await action('github');
    assert.deepEqual(paid.earned.map(e => e.kind), ['merged', 'closed', 'reviewed'], 'a PR merged before opting in does not count');
    assert.equal(paid.done, undefined, 'completed work stays on the server');
    assert.equal((await action('github')).earned, undefined);
    const { state: after } = await action('visit');
    assert.equal(after.pet.xp, state.pet.xp + 1 + 8 + 5 + 3 + 2);
    assert.deepEqual(after.work.totals, { started: 1, done: 2, merged: 1, closed: 1, reviewed: 1, waited: 0, xp: 19 });
    assert.doesNotMatch(JSON.stringify(after), /github\.com/, 'only hashes of paid items are kept');
    sessions = Array.from({ length: 40 }, (_, i) => ({ key: i.toString(16).padStart(16, 'c'), status: 72, modifiedAt: now }));
    await action('work');
    const capped = (await action('visit')).state;
    assert.equal(capped.work.today, 30, 'real work earns at most 30 XP a day');
    assert.equal(capped.work.started, 3, 'and at most 3 sessions started count');
    assert.equal((await action('workXp', { enabled: false })).state.work.on, false);
});

test('Library news, the Office test board and the rain gauge accept only fresh, well-formed Bridge data', async t => {
    const now = Date.now();
    const action = await start(t, {
        news: () => ({ fetched: now, sources: ['Visual Studio Code', 7], items: [{ title: ' VS Code 1.120 ', url: 'https://code.visualstudio.com/updates/v1_120',
            source: 'Visual Studio Code', published: now, kind: 'release' }, { title: 'Sneaky', url: 'javascript:alert(1)' }] }),
        learn: () => ({ fetched: now, items: [{ title: 'Agent tips', url: 'https://www.youtube.com/watch?v=x', source: 'Visual Studio Code', published: now, kind: 'movie' }] }),
        bugbash: () => ({ fetched: now, repo: 'microsoft/vscode', groups: [{ name: 'Test plan items', count: 4, query: 'is:issue is:open label:testplan-item',
            items: [{ title: 'Test: grouping', number: 1, url: 'https://github.com/microsoft/vscode/issues/1' },
                { title: 'Elsewhere', number: 2, url: 'https://github.com/other/repo/issues/2' }] }] }),
        weather: () => ({ fetched: now - 4 * 3600000, tempC: 12, code: 61, day: true }),
    });
    assert.deepEqual(await action('news'), { fetched: now, sources: ['Visual Studio Code'], items: [{ title: 'VS Code 1.120',
        url: 'https://code.visualstudio.com/updates/v1_120', source: 'Visual Studio Code', published: now, kind: 'release' }] });
    assert.equal((await action('learn')).items[0].kind, 'article', 'unknown kinds read as articles');
    const [group] = (await action('bugbash')).groups;
    assert.deepEqual(group.items.map(i => i.number), [1], 'links stay within the configured repository');
    assert.equal(group.more, 'https://github.com/microsoft/vscode/issues?q=is%3Aissue%20is%3Aopen%20label%3Atestplan-item', 'the whole list is one link away');
    assert.deepEqual(await action('weather'), { on: false }, 'stale weather switches the rain gauge off');
    const named = await start(t, { weather: () => ({ fetched: now, tempC: 12, code: 61, day: true, place: ' Redmond, Washington, US ' }) });
    assert.equal((await named('weather')).place, 'Redmond, Washington, US', 'the rain gauge names the place');
    const empty = await start(t);
    assert.deepEqual(await empty('news'), { items: [] });
    assert.deepEqual(await empty('bugbash'), { groups: [] });
});

test('the Tests board can link to pull requests from more than one repository without a default repo', async t => {
    const search = 'org:example is:pr status:failure';
    const action = await start(t, { bugbash: () => ({ fetched: Date.now(), repo: '', groups: [
        { name: 'Failing checks', search, count: 4, items: [
            { title: 'App checks', number: 2, url: 'https://github.com/example/app/pull/2' },
            { title: 'SDK checks', number: 2, url: 'https://github.com/example/sdk/pull/2' },
            { title: 'Elsewhere', number: 1, url: 'https://github.com.example.org/example/app/pull/1' },
        ] },
    ] }), connections: () => ({ repo: '', tests: 1, news: 0, learn: 0, weather: '' }) });
    const [group] = (await action('bugbash')).groups;
    assert.deepEqual(group.items.map(i => i.repo), ['example/app', 'example/sdk']);
    const more = new URL(group.more);
    assert.equal(more.searchParams.get('q'), search);
    assert.equal(more.searchParams.get('type'), 'pullrequests');
    assert.equal((await action('connections')).tests, 1);
});

test('the canvas shares its room for the chat backdrop only as a room picture of the backdrop\u2019s size', async t => {
    const saved = [];
    const { server, url } = await createGameServer({ backdrop: async (place, png, scheme) => { saved.push([place, png.length, scheme]); } });
    t.after(() => new Promise(resolve => server.close(resolve)));
    const png = (width, height) => {
        const data = Buffer.alloc(64);
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]).copy(data);
        data.write('IHDR', 12, 'latin1');
        data.writeUInt32BE(width, 16);
        data.writeUInt32BE(height, 20);
        return data;
    };
    const send = (query, body, type = 'image/png') => fetch(`${url}backdrop?${query}`, { method: 'POST',
        headers: { 'content-type': type, 'x-blobby-game': '1' }, body });
    assert.equal((await send('place=nook', png(...PLATE_SIZE))).status, 200);
    assert.equal((await send('place=nook&scheme=light', png(...PLATE_SIZE))).status, 200);
    assert.deepEqual(saved, [['nook', 64, 'dark'], ['nook', 64, 'light']]);
    assert.equal((await send('place=nook&scheme=unknown', png(...PLATE_SIZE))).status, 400);
    assert.equal((await send('place=attic', png(...PLATE_SIZE))).status, 400, 'only known rooms');
    assert.equal((await send('place=office', png(240, 320))).status, 400, 'only the backdrop\u2019s size');
    assert.equal((await send('place=office', Buffer.from('<svg/>'), 'image/svg+xml')).status, 415, 'only PNG pictures');
    assert.equal((await send('place=office', Buffer.alloc(3 * 1024 * 1024))).status, 413);
    assert.equal(saved.length, 2);
    const { server: alone, url: aloneUrl } = await createGameServer();
    t.after(() => new Promise(resolve => alone.close(resolve)));
    assert.equal((await fetch(`${aloneUrl}backdrop?place=office`, { method: 'POST',
        headers: { 'content-type': 'image/png', 'x-blobby-game': '1' }, body: png(...PLATE_SIZE) })).status, 503);
});

test('the canvas asks Blobby Bridge only for known requests, and only when the Bridge is running', async t => {
    const sent = [];
    const post = async (url, ask) => {
        const response = await fetch(`${url}play`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-blobby-game': '1' },
            body: JSON.stringify({ action: 'bridge', ask }) });
        return { status: response.status, body: await response.json() };
    };
    const shell = { kind: 'dark', base: '#1e1e1e', fg: '#cccccc', accent: '#0078d4' };
    const running = await createGameServer({ shell, bridge: request => { sent.push(request); } });
    const missing = await createGameServer({ shell: () => Promise.reject(new Error('no shell.json')), bridge: request => { sent.push(request); } });
    t.after(() => { running.server.close(); missing.server.close(); });
    const ok = await post(running.url, 'connectGitHub');
    assert.equal(ok.status, 200);
    assert.match(ok.body.message, /GitHub/);
    assert.equal((await post(running.url, 'settings')).status, 200);
    assert.equal((await post(running.url, 'runCommand')).status, 400);
    assert.equal((await post(missing.url, 'connectGitHub')).status, 503);
    assert.deepEqual(sent.map(request => request.ask), ['connectGitHub', 'settings']);
    assert.ok(sent.every(request => typeof request.at === 'number' && Object.keys(request).length === 2));
});
