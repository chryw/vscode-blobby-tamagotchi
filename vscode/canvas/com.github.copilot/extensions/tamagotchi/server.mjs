import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('./game/', import.meta.url);
const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.cjs': 'text/javascript',
    '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ttf': 'font/ttf' };
const checked = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;

// Internal keys stay stable for old saves; the names are what players see.
export const PLACE_NAMES = Object.freeze({ office: 'Office', nook: 'Library', lounge: 'Lounge', greenhouse: 'Patio' });
const PLACES = Object.keys(PLACE_NAMES);
// Each activity has a home: the toy and the vacuum live in the office, the table and the tub in the Lounge.
export const STAGES = Object.freeze({ play: 'greenhouse', clean: 'office', heal: 'office', squash: 'office', feed: 'lounge', bath: 'lounge' });

// XP from real work. Each event pays once, only after the player opts in, and at most `dailyCap` XP a day.
export const WORK = Object.freeze({
    dailyCap: 30,
    started: { xp: 1, perDay: 3, energy: -2 },
    done: { xp: 4, joy: 5 },
    merged: { xp: 5, joy: 8, tokens: 1 },
    closed: { xp: 3, tidy: 5 },
    reviewed: { xp: 2 },
    waited: { xp: 0, joy: -3, minutes: 120 },
});
const WORK_KINDS = ['started', 'done', 'merged', 'closed', 'reviewed', 'waited'];
// Agent Host session status bits: 16 means a turn waits on the user, 64 means archived, which the Agents window
// calls "Mark as Done".
const NEEDS_INPUT = 16, DONE = 64;
const SESSION_KEY = /^[a-f0-9]{16}$/;
const dayOf = now => new Date(now).toLocaleDateString('sv-SE');
const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 16);

function validWork(w) {
    return w && typeof w === 'object' && typeof w.on === 'boolean' && checked(w.since, Number.MAX_SAFE_INTEGER) &&
        typeof w.day === 'string' && checked(w.today, 65535) && checked(w.started, 255) && typeof w.synced === 'boolean' &&
        w.totals && [...WORK_KINDS, 'xp'].every(k => checked(w.totals[k], Number.MAX_SAFE_INTEGER)) &&
        w.sessions && typeof w.sessions === 'object' && !Array.isArray(w.sessions) &&
        Object.entries(w.sessions).every(([k, v]) => SESSION_KEY.test(k) && checked(v, 3)) &&
        Array.isArray(w.paid) && w.paid.every(id => typeof id === 'string' && SESSION_KEY.test(id));
}

function freshWork(now, totals) {
    return { on: true, since: now, day: dayOf(now), today: 0, started: 0, synced: false,
        totals: totals ?? Object.fromEntries([...WORK_KINDS, 'xp'].map(k => [k, 0])), sessions: {}, paid: [] };
}

function award(state, kind, now) {
    const w = state.work, p = state.pet, rule = WORK[kind];
    if (w.day !== dayOf(now)) Object.assign(w, { day: dayOf(now), today: 0, started: 0 });
    let xp = Math.max(0, Math.min(rule.xp, WORK.dailyCap - w.today));
    if (kind === 'started') {
        if (w.started >= rule.perDay) xp = 0;
        else w.started++;
    }
    const clamp = v => Math.max(0, Math.min(100, v));
    p.xp = Math.min(65535, p.xp + xp);
    if (rule.joy) p.joy = clamp(p.joy + rule.joy);
    if (rule.energy) p.energy = clamp(p.energy + rule.energy);
    if (rule.tidy) p.cache = clamp(p.cache - rule.tidy);
    if (rule.tokens) p.tokens = Math.min(99, p.tokens + rule.tokens);
    w.today += xp;
    w.totals.xp += xp;
    w.totals[kind]++;
    return { kind, xp };
}

// Compares the local Agent Host sessions with what the save last saw. The first look after opting in only records
// what exists, so nothing from before counts.
export function earnFromSessions(state, sessions, now = Date.now()) {
    const w = state.work;
    if (!w?.on || !Array.isArray(sessions)) return [];
    const earned = [], known = w.sessions, baseline = !w.synced;
    for (const s of sessions.slice(0, 500)) {
        if (!SESSION_KEY.test(s?.key ?? '') || !checked(s.status, 0xffff)) continue;
        const done = (s.status & DONE) !== 0;
        if (!Object.hasOwn(known, s.key)) {
            known[s.key] = done ? 1 : 0;
            if (baseline) continue;
            earned.push(award(state, 'started', now));
            if (done) earned.push(award(state, 'done', now));
            continue;
        }
        if (done && !(known[s.key] & 1)) {
            known[s.key] |= 1;
            earned.push(award(state, 'done', now));
        }
        const modified = checked(s.modifiedAt, Number.MAX_SAFE_INTEGER) ? s.modifiedAt : 0;
        if (!done && (s.status & NEEDS_INPUT) && !(known[s.key] & 2) && modified >= w.since &&
            now - modified > WORK.waited.minutes * 60000) {
            known[s.key] |= 2;
            earned.push(award(state, 'waited', now));
        }
    }
    w.synced = true;
    const keys = Object.keys(known);
    for (const key of keys.slice(0, Math.max(0, keys.length - 500))) delete known[key];
    return earned;
}

// Merged PRs, closed issues and reviews from the signed-in account, each paid once and only if it happened after opt-in.
export function earnFromGitHub(state, done, now = Date.now()) {
    const w = state.work;
    if (!w?.on || !done) return [];
    const earned = [];
    for (const kind of ['merged', 'closed', 'reviewed']) {
        for (const { url, at } of done[kind] ?? []) {
            const id = hash(`${kind} ${url}`);
            if (at < w.since || w.paid.includes(id)) continue;
            w.paid.push(id);
            earned.push(award(state, kind, now));
        }
    }
    if (w.paid.length > 400) w.paid.splice(0, w.paid.length - 400);
    return earned;
}

// Look and Gear follow native Blobby until the player picks their own; Move and Emote are game-owned.
export function appearance(state, native) {
    const [look, move, emote, gear] = state.pet.outfit;
    return {
        look: state.overrides[0] ? look : native?.look ?? look,
        move,
        emote,
        gear: state.overrides[3] ? gear : native?.gear ?? gear,
    };
}

export function createSave(file) {
    let memory;
    async function read() {
        const { default: P } = await import('./game/assets/pet.cjs');
        const fresh = () => ({ format: 'blobby-canvas', version: 1, pet: P.newPet(),
            overrides: [false, false, false, false], readNotes: [], updated: Date.now() });
        if (!file) return structuredClone(memory ??= fresh());
        let text;
        try {
            text = await readFile(file, 'utf8');
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            return fresh();
        }
        const s = JSON.parse(text), p = s?.pet;
        if (s?.format !== 'blobby-canvas' || s.version !== 1 || !p ||
            !['fuel', 'joy', 'energy', 'cache', 'hygiene'].every(k => checked(p[k], 100)) ||
            !checked(p.xp, 65535) || !checked(p.tokens, 99) || !checked(p.crates, P.CRATES) ||
            typeof p.sleeping !== 'boolean' || p.hatched !== true ||
            !Array.isArray(p.outfit) || p.outfit.length !== 4 || !p.outfit.every((n, i) => checked(n, i === 3 ? 24 : 23)) ||
            !Array.isArray(p.decor) || p.decor.length !== 8 || !p.decor.every((n, i) => checked(n, P.decorCount(i) - 1)) ||
            !Array.isArray(s.overrides) || s.overrides.length !== 4 || !s.overrides.every(x => typeof x === 'boolean') ||
            !Array.isArray(s.readNotes) || !s.readNotes.every(id => typeof id === 'string') ||
            !(s.readDocs === undefined || Array.isArray(s.readDocs) && s.readDocs.every(id => typeof id === 'string')) ||
            !(s.place === undefined || PLACES.includes(s.place)) ||
            !(s.work === undefined || validWork(s.work)) ||
            !(s.careSound === undefined || typeof s.careSound === 'boolean') ||
            !(s.workspaceBackdrop === undefined || typeof s.workspaceBackdrop === 'boolean') ||
            !(s.nativeSync === undefined || typeof s.nativeSync === 'boolean') ||
            !(s.lightsOff === undefined || typeof s.lightsOff === 'boolean') ||
            !(s.unlitRooms === undefined || Array.isArray(s.unlitRooms) && s.unlitRooms.length <= PLACES.length &&
                s.unlitRooms.every(room => PLACES.includes(room))) ||
            !checked(s.updated, Number.MAX_SAFE_INTEGER)) throw new Error('Unrecognized Blobby Tamagotchi save. Back it up, then remove it to start fresh.');
        return s;
    }
    async function update(change) {
        if (!file) {
            const state = structuredClone(memory ?? await read());
            const message = change(state);
            memory = state;
            return { state, message };
        }
        await mkdir(dirname(file), { recursive: true });
        const save = async () => {
            const lock = `${file}.lock`;
            const handle = await open(lock, 'wx', 0o600);
            try {
                const state = await read();
                const message = change(state);
                const temporary = `${file}.${randomUUID()}.tmp`;
                try {
                    await writeFile(temporary, JSON.stringify(state), { flag: 'wx', mode: 0o600 });
                    await rename(temporary, file);
                } finally {
                    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
                }
                return { state, message };
            } finally {
                await handle.close();
                await unlink(lock);
            }
        };
        const mutation = queue.then(save);
        queue = mutation.catch(() => {});
        return mutation;
    }
    let queue = Promise.resolve();
    return { read, update };
}

const nope = message => ({ message, reaction: 'nope' });

// Every accepted action names its cue; a refusal answers with a short "nope".
function play(P, state, { action, slot, index, place, enabled }) {
    const p = state.pet;
    const room = state.place ?? 'office';
    const unlit = state.unlitRooms ?? [];
    const wake = () => {
        p.sleeping = false;
        state.lightsOff = false;
        state.unlitRooms = unlit.filter(place => place !== room && place !== state.place);
    };
    const restFeedback = () => p.sleeping ? { message: 'Lights off. Good night, Blobby.', reaction: 'rest' }
        : { message: 'Lights on. Blobby is up.', reaction: 'wake' };
    if (action === 'workXp' && typeof enabled === 'boolean') {
        if (enabled) state.work = freshWork(Date.now(), state.work?.totals);
        else if (state.work) state.work.on = false;
        return { message: enabled ? 'Work XP on. Sessions, merged PRs, closed issues and reviews from now on earn XP.'
            : 'Work XP off. Earlier totals stay in Stats.', reaction: 'toggle' };
    }
    if (action === 'careSound' && typeof enabled === 'boolean') {
        state.careSound = enabled;
        return { message: `Sound ${enabled ? 'on' : 'off'}.`, reaction: 'toggle' };
    }
    if (action === 'followLook') {
        state.overrides[0] = false;
        return { message: 'Look matches VS Code.', reaction: 'equip' };
    }
    // Older clients sync the look, gear, and chat backdrop together (the Bridge
    // follows it and matches the Agents window tint). Picking a look or gear here turns it off again.
    if (action === 'nativeSync' && typeof enabled === 'boolean') {
        state.nativeSync = enabled;
        if (!enabled) return { message: 'Match VS Code off. Blobby keeps its current look.', reaction: 'toggle' };
        for (const slot of [0, 3]) state.overrides[slot] = false;
        state.workspaceBackdrop = true;
        return { message: 'Matching VS Code: look, gear and chat background.', reaction: 'toggle' };
    }
    if (action === 'workspaceBackdrop' && typeof enabled === 'boolean') {
        state.workspaceBackdrop = enabled;
        return { message: `Chat background ${enabled ? 'on' : 'off'}.`, reaction: 'toggle' };
    }
    if (action === 'go' && PLACES.includes(place)) {
        state.place = place;
        wake();
        return { message: place === 'office' ? 'Blobby is back in the Office.' : `Blobby wandered to the ${PLACE_NAMES[place]}.`,
            reaction: 'travel' };
    }
    if (action === 'reset') {
        for (const slot of [0, 3]) state.overrides[slot] = false;
        return { message: 'Look and Gear match VS Code again.', reaction: 'equip' };
    }
    if (action === 'visit') {
        const hours = Math.floor((Date.now() - state.updated) / 3600000);
        if (hours > 0) {
            P.tick(p, hours);
            state.lightsOff = p.sleeping;
            state.updated += hours * 3600000;
        }
        return '';
    }
    if (action === 'feed' && checked(index, P.FOODS.length - 1)) {
        const full = p.fuel === 100 && P.FOODS[index].cost !== 0;
        if (!P.feed(p, index)) return nope('Locked, or not enough coins.');
        state.place = STAGES.feed;
        wake();
        return full ? { message: `${P.FOODS[index].name} nibbled. Blobby is stuffed.`, reaction: 'burp', food: index }
            : { message: `${P.FOODS[index].name} served.`, reaction: 'feed', food: index };
    }
    if (action === 'drop') {
        const drop = P.openCrate(p);
        if (drop) wake();
        return drop ? { message: `New ${P.SLOT_NAMES[drop.slot]}: ${P.itemName(drop.slot, drop.index)}!`, reaction: 'drop', drop }
            : nope('No rewards ready.');
    }
    if (action === 'equip' && checked(slot, 3) && checked(index, slot === 3 ? 24 : 23)) {
        if (!P.equip(p, slot, index)) return nope('Locked. Open more rewards to unlock it.');
        wake();
        state.overrides[slot] = true;
        if (slot === 0 || slot === 3) state.nativeSync = false;
        return { message: `${P.itemName(slot, index)} on.`, reaction: 'equip' };
    }
    if (action === 'decor' && checked(slot, 7) && checked(index, P.decorCount(slot) - 1)) {
        if (!P.setDecor(p, slot, index)) return nope('Reach the listed level first.');
        wake();
        return { message: `${P.DECOR_NAMES[slot][index]} placed.`, reaction: 'decor' };
    }
    if (action === 'pet') {
        const joy = Math.min(100 - p.joy, 4);
        p.joy += joy;
        wake();
        return { message: joy ? `Blobby loves that. +${joy} Vibes.` : 'Blobby loves that.', reaction: 'pet' };
    }
    if (action === 'wake') {
        if (!p.sleeping && !unlit.includes(room)) return '';
        wake();
        return restFeedback();
    }
    if (action === 'lights') {
        const turningOn = p.sleeping || unlit.includes(room);
        if (turningOn) {
            wake();
        } else {
            state.unlitRooms = [...unlit, room];
            P.care(p, 'rest');
        }
        state.lightsOff = p.sleeping;
        return restFeedback();
    }
    if (action === 'nap') {
        // A nap on the room's seat: Blobby sleeps where it is.
        if (p.sleeping) return nope('Blobby is already asleep.');
        P.care(p, 'rest');
        state.lightsOff = p.sleeping;
        return { message: 'Blobby is napping.', reaction: 'rest' };
    }
    if (action === 'rest') {
        P.care(p, 'rest');
        state.lightsOff = p.sleeping;
        if (p.sleeping) state.place = 'office';
        else wake();
        return restFeedback();
    }
    if (['play', 'bath', 'clean', 'heal', 'squash'].includes(action)) {
        // Like the Passport, care still plays out when a meter is already full.
        const helped = P.care(p, action);
        if (!helped && action === 'play') return nope('Blobby is too tired to play.');
        if (!helped && action === 'heal') return nope('Blobby feels fine.');
        state.place = STAGES[action];
        wake();
        const message = ({
            play: `Blobby played with the ${P.DECOR_NAMES[7][p.decor[7]].toLowerCase()}.`, bath: 'Bath time in the Lounge!', heal: 'Blobby is patched up.',
            clean: helped ? 'The vacuum tidied up.' : 'The vacuum did a lap. Already spotless.',
            squash: 'Bug squashed.',
        })[action];
        return { message, reaction: action };
    }
    throw new TypeError('Unknown Blobby Tamagotchi action or invalid choice.');
}

// The Bridge extension shares the VS Code theme and product color as three tokens; anything else is ignored.
const TOKEN = /^#[\da-f]{6}$/;
export function shellTokens(p) {
    if (!p || !['dark', 'light', 'contrast'].includes(p.kind) || !['base', 'fg', 'accent'].every(key => TOKEN.test(p[key]))) return;
    return { kind: p.kind, base: p.base, fg: p.fg, accent: p.accent };
}

// GitHub work the Bridge read with the account signed in to VS Code. Only links back to github.com issues and pull
// requests pass; anything stale, malformed or from elsewhere leaves the sticky notes disconnected.
const NOTE_URL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(issues|pull)\/(\d{1,9})$/;
export const NOTES_MAX_AGE = 24 * 3600000;
export function githubNotes(data, now = Date.now()) {
    if (data?.connected === false && data.error === 'Could not load assigned issues and pull requests from GitHub.') {
        return { connected: false, error: data.error };
    }
    if (!data || data.connected !== true || typeof data.login !== 'string' || !/^[A-Za-z\d-]{1,39}$/.test(data.login) ||
        !checked(data.fetched, Number.MAX_SAFE_INTEGER) || now - data.fetched > NOTES_MAX_AGE) return { connected: false };
    const items = (list, kind) => (Array.isArray(list) ? list : []).flatMap(item => {
        const match = typeof item?.url === 'string' && NOTE_URL.exec(item.url);
        if (!match || match[1] !== kind || typeof item.title !== 'string') return [];
        const title = item.title.replace(/\s+/g, ' ').trim().slice(0, 120);
        const repo = item.url.split('/').slice(3, 5).join('/');
        return title ? [{ title, repo, number: Number(match[2]), url: item.url, ...kind === 'pull' ? { draft: item.draft === true } : {} }] : [];
    }).slice(0, 8);
    const done = kind => (Array.isArray(data.done?.[kind]) ? data.done[kind] : []).flatMap(item => {
        const match = typeof item?.url === 'string' && NOTE_URL.exec(item.url);
        if (!match || match[1] !== (kind === 'closed' ? 'issues' : 'pull') || !checked(item.at, Number.MAX_SAFE_INTEGER)) return [];
        return [{ url: item.url, at: item.at }];
    }).slice(0, 20);
    return { connected: true, login: data.login, fetched: data.fetched, issues: items(data.issues, 'issues'), pulls: items(data.pulls, 'pull'),
        reviews: items(data.reviews, 'pull'), done: { merged: done('merged'), closed: done('closed'), reviewed: done('reviewed') } };
}

const text = (value, max) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const https = value => {
    try { return typeof value === 'string' && value.length <= 500 && new URL(value).protocol === 'https:'; } catch { return false; }
};

// A Library shelf the Bridge read from the configured feeds: news and release notes, or learning. Anything older than
// a week or not https is dropped; each item keeps its kind (release, video or article) for its shelf and icon.
const KINDS = ['release', 'video', 'article'];
export function newsFeed(data, now = Date.now()) {
    if (!data || !checked(data.fetched, Number.MAX_SAFE_INTEGER) || now - data.fetched > 7 * 24 * 3600000 || !Array.isArray(data.items)) return { items: [] };
    return { fetched: data.fetched, items: data.items.flatMap(item => {
        const title = text(item?.title, 140);
        return title && https(item.url) ? [{ title, url: item.url, source: text(item.source, 40),
            published: checked(item.published, Number.MAX_SAFE_INTEGER) ? item.published : 0,
            kind: KINDS.includes(item.kind) ? item.kind : 'article' }] : [];
    }).slice(0, 20), sources: (Array.isArray(data.sources) ? data.sources : []).map(name => text(name, 40)).filter(Boolean).slice(0, 10) };
}

// The Office test board: counts and a few links per configured query, from one GitHub repository.
export function bugBash(data, now = Date.now()) {
    const repo = typeof data?.repo === 'string' && /^[\w.-]+\/[\w.-]+$/.test(data.repo) ? data.repo : undefined;
    if (!checked(data?.fetched, Number.MAX_SAFE_INTEGER) || now - data.fetched > 24 * 3600000 || !Array.isArray(data.groups)) return { groups: [] };
    const link = /^https:\/\/github\.com\/([a-z0-9-]+\/[\w.-]+)\/(?:issues|pull)\/\d{1,9}$/i;
    return { repo, fetched: data.fetched, groups: data.groups.flatMap(group => {
        const name = text(group?.name, 40), query = text(group?.query, 200);
        const search = text(group?.search, 350);
        if (!name || !checked(group.count, 10_000_000) || !search && !repo) return [];
        const items = (Array.isArray(group.items) ? group.items : []).flatMap(item => {
            const title = text(item?.title, 120);
            const issueRepo = typeof item?.url === 'string' ? link.exec(item.url)?.[1] : undefined;
            return title && issueRepo && (search || issueRepo.toLowerCase() === repo.toLowerCase()) && checked(item.number, 999_999_999)
                ? [{ title, number: item.number, url: item.url, ...(search ? { repo: issueRepo } : {}) }] : [];
        }).slice(0, 5);
        const type = /(?:^|\s)(?:is|type):pr(?:\s|$)/i.test(search) ? 'pullrequests' : 'issues';
        const more = search ? `https://github.com/search?q=${encodeURIComponent(search)}&type=${type}`
            : query ? `https://github.com/${repo}/issues?q=${encodeURIComponent(query)}` : undefined;
        return [{ name, count: group.count, items, ...more ? { more } : {} }];
    }).slice(0, 4) };
}

// Patio weather, only when the player set a location in the Bridge. Stale readings switch the rain gauge off.
export function weatherReport(data, now = Date.now()) {
    if (!data || !checked(data.fetched, Number.MAX_SAFE_INTEGER) || now - data.fetched > 3 * 3600000 ||
        typeof data.tempC !== 'number' || !(data.tempC > -90 && data.tempC < 70) || !checked(data.code, 99) ||
        typeof data.day !== 'boolean') return { on: false };
    return { on: true, fetched: data.fetched, tempC: Math.round(data.tempC * 10) / 10, code: data.code, day: data.day,
        unit: data.unit === 'fahrenheit' ? 'fahrenheit' : 'celsius',
        ...typeof data.place === 'string' && data.place.trim() ? { place: data.place.trim().slice(0, 80) } : {} };
}

export function usageReport(quota, metrics) {
    const snapshot = quota?.snapshots?.premium_models ?? quota?.snapshots?.premium_interactions ?? quota?.snapshots?.chat;
    const subscription = snapshot?.isUnlimitedEntitlement === true ? { unlimited: true }
        : Number.isFinite(snapshot?.remainingPercentage) && snapshot.remainingPercentage >= 0 && snapshot.remainingPercentage <= 100
            ? { remaining: snapshot.remainingPercentage, ...checked(snapshot.resetDateEpochMs, 8640000000000000)
                ? { reset: snapshot.resetDateEpochMs } : {} } : undefined;
    const models = Object.values(metrics?.modelMetrics ?? {});
    const tokens = models.flatMap(model => {
        const usage = model?.usage;
        return checked(usage?.inputTokens, Number.MAX_SAFE_INTEGER) && checked(usage?.outputTokens, Number.MAX_SAFE_INTEGER)
            ? [usage] : [];
    });
    const sum = key => tokens.reduce((total, model) => total + model[key], 0);
    const input = sum('inputTokens'), output = sum('outputTokens');
    return { subscription, ...tokens.length && tokens.length === models.length && Number.isSafeInteger(input) &&
        Number.isSafeInteger(output) ? { tokens: { input, output } } : {} };
}

// What the canvas may ask Blobby Bridge to do in VS Code, and what it tells the player while VS Code handles it.
export const BRIDGE_ASKS = Object.freeze({
    connectGitHub: 'Check VS Code: it asks to share your GitHub account with Blobby Tamagotchi Bridge.',
    settings: 'Blobby\'s settings are open in VS Code.',
    chooseRepo: 'Test search settings are open in VS Code.',
    chooseNews: 'Pick the news feeds in VS Code.',
    chooseLearn: 'Pick the learning feeds in VS Code.',
    chooseWeather: 'Set the Patio weather location in VS Code.',
    syncNative: 'VS Code now shows Blobby\'s room behind the chat, in the Agents window tint.',
    syncTheme: 'Asked VS Code for its current theme.',
});

// The room picture the canvas shares for the chat backdrop: a PNG of exactly the backdrop's size, kept small.
export const PLATE_SIZE = Object.freeze([2048, 640]);
const PLATE_BYTES = 2 * 1024 * 1024;
export function plateOk(data) {
    return data.length >= 24 && data.length <= PLATE_BYTES && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        && data.toString('latin1', 12, 16) === 'IHDR' && data.readUInt32BE(16) === PLATE_SIZE[0] && data.readUInt32BE(20) === PLATE_SIZE[1];
}

export async function createGameServer({ save = createSave(), native, work, shell, github, news, learn, bugbash, weather, connections, usage, bridge, backdrop,
    preview = false, port = 0, log = () => {} } = {}) {
    await access(fileURLToPath(new URL('assets/pet.cjs', root)));
    await save.read();
    const { default: P } = await import('./game/assets/pet.cjs');
    const source = async from => typeof from === 'function' ? Promise.resolve().then(from).catch(() => undefined) : from;
    // Applies work XP only when something new happened, so polling doesn't rewrite the save.
    async function earn(apply) {
        try {
            const current = await save.read(), trial = structuredClone(current);
            if (!current.work?.on) return [];
            apply(trial);
            if (JSON.stringify(trial) === JSON.stringify(current)) return [];
            return (await save.update(apply)).message;
        } catch (error) {
            log(`Could not record work XP: ${error.message}`);
            return [];
        }
    }
    const allowedHost = () => `127.0.0.1:${server.address().port}`;
    const server = createServer(async (req, res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Security-Policy',
            "default-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'");
        const send = (status, body) => {
            res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
        };
        try {
            if (req.headers.host !== allowedHost()) return send(421, { error: 'Expected the local Blobby Tamagotchi origin.' });
            if (req.method === 'POST' && req.url === '/play') {
                if (req.headers['content-type'] !== 'application/json' || req.headers['x-blobby-game'] !== '1') {
                    return send(415, { error: 'Expected a Blobby Tamagotchi game request.' });
                }
                let raw = '';
                for await (const chunk of req) {
                    raw += chunk;
                    if (raw.length > 512) return send(413, { error: 'Game request is too large.' });
                }
                let input;
                try { input = JSON.parse(raw); } catch { return send(400, { error: 'Invalid game request.' }); }
                if (!input || typeof input.action !== 'string') return send(400, { error: 'Invalid game action.' });
                try {
                    if (input.action === 'github') {
                        // Work items stay out of the pet save; only one-way hashes of paid items are kept there.
                        const { done, ...notes } = githubNotes(await source(github));
                        const earned = notes.connected ? await earn(s => earnFromGitHub(s, done)) : [];
                        return send(200, { ...notes, ...earned.length ? { earned } : {} });
                    }
                    if (input.action === 'bridge') {
                        if (!Object.hasOwn(BRIDGE_ASKS, input.ask)) return send(400, { error: 'Unknown Blobby Tamagotchi Bridge request.' });
                        // The Bridge writes shell.json whenever it runs, so its absence means VS Code can't answer.
                        if (typeof bridge !== 'function' || (!preview && !await source(shell))) {
                            return send(503, { error: 'Blobby Tamagotchi Bridge isn\'t running in VS Code. Install or enable it, then try again.' });
                        }
                        const at = Date.now();
                        await bridge({ ask: input.ask, at });
                        return send(200, { message: BRIDGE_ASKS[input.ask], ...input.ask === 'syncTheme' ? { at } : {} });
                    }
                    if (input.action === 'news') return send(200, newsFeed(await source(news)));
                    if (input.action === 'learn') return send(200, newsFeed(await source(learn)));
                    if (input.action === 'bugbash') return send(200, bugBash(await source(bugbash)));
                    if (input.action === 'weather') return send(200, weatherReport(await source(weather)));
                    if (input.action === 'connections') {
                        const settings = await source(connections);
                        if (!settings || !['news', 'learn'].every(key => checked(settings[key], Number.MAX_SAFE_INTEGER)) ||
                            !['repo', 'weather'].every(key => typeof settings[key] === 'string'))
                            return send(503, { error: 'Connection settings are unavailable. Check Blobby Tamagotchi Bridge.' });
                        return send(200, { news: settings.news, learn: settings.learn,
                            repo: text(settings.repo, 120), weather: text(settings.weather, 120),
                            ...(checked(settings.tests, 4) ? { tests: settings.tests } : {}) });
                    }
                    if (input.action === 'shell') {
                        const palette = await source(shell), tokens = shellTokens(palette);
                        return send(200, { shell: tokens,
                            ...tokens && checked(palette.syncedAt, Number.MAX_SAFE_INTEGER) ? { syncedAt: palette.syncedAt } : {} });
                    }
                    if (input.action === 'usage') {
                        const report = await usage?.();
                        return send(200, usageReport(report?.quota, report?.metrics));
                    }
                    if (input.action === 'work') {
                        if (!work) return send(503, { error: 'Local Agent Host activity is unavailable here.' });
                        try {
                            // Aggregate counts only; titles and content never reach the canvas.
                            const counts = await work(), out = {};
                            for (const key of ['running', 'needsInput', 'errors', 'ready', 'waitMinutes']) {
                                out[key] = checked(counts[key], Number.MAX_SAFE_INTEGER) ? counts[key] : 0;
                            }
                            const earned = await earn(s => earnFromSessions(s, counts.sessions));
                            if (earned.length) out.earned = earned;
                            return send(200, out);
                        } catch (error) {
                            log(error.message);
                            return send(503, { error: 'Could not read local Agent Host activity.' });
                        }
                    }
                    const { state, message: result } = await save.update(s => play(P, s, input));
                    const feedback = typeof result === 'string' ? { message: result } : result;
                    // Re-read each time so a color or hat changed in VS Code shows on the next action.
                    const look = typeof native === 'function' ? await native().catch(error => { log(error.message); }) : native;
                    const tokens = shellTokens(await source(shell));
                    return send(200, { state, appearance: appearance(state, look), native: !!look, nativeLook: look?.look ?? null, shell: tokens,
                        backdrop: typeof backdrop === 'function', ...feedback });
                } catch (error) {
                    if (error instanceof TypeError) return send(400, { error: error.message });
                    if (error.code === 'EEXIST') return send(409, { error: 'Another game is saving. Try again. If this persists, check for an abandoned save lock.' });
                    throw error;
                }
            }
            if (req.method === 'POST' && req.url.startsWith('/backdrop?')) {
                if (req.headers['content-type'] !== 'image/png' || req.headers['x-blobby-game'] !== '1')
                    return send(415, { error: 'Expected a Blobby Tamagotchi room picture.' });
                const params = new URL(req.url, 'http://x').searchParams;
                const place = params.get('place'), scheme = params.get('scheme') ?? 'dark';
                if (!PLACES.includes(place)) return send(400, { error: 'Unknown room.' });
                if (!['light', 'dark'].includes(scheme)) return send(400, { error: 'Unknown room palette.' });
                if (typeof backdrop !== 'function') return send(503, { error: 'Nothing here shows the chat background.' });
                const chunks = [];
                let size = 0;
                for await (const chunk of req) {
                    size += chunk.length;
                    if (size > PLATE_BYTES) return send(413, { error: 'Room picture is too large.' });
                    chunks.push(chunk);
                }
                const data = Buffer.concat(chunks);
                if (!plateOk(data)) return send(400, { error: 'Invalid room picture.' });
                await backdrop(place, data, scheme);
                return send(200, {});
            }
            if (preview && req.method === 'GET' && req.url === '/state') return send(200, await save.read());
            if (preview && req.method === 'GET' && req.url.startsWith('/house.svg?')) {
                // Stands in for the file the VS Code extension would write for the chat background setting.
                const { default: house } = await import('./game/assets/house.cjs');
                const q = new URL(req.url, 'http://x').searchParams, now = new Date();
                if (q.has('hour')) now.setHours(Number(q.get('hour')) || 0);
                const scene = house.sceneFromSave(await save.read(), P, { agents: q.get('agents'), now });
                res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
                return res.writeHead(200, { 'Content-Type': MIME['.svg'] }).end(house.renderHouse(scene,
                    { motion: q.get('motion') !== '0' }));
            }
            const name = req.url === '/' ? 'index.html' : req.url.slice(1);
            if (name === 'assets/sources.cjs' || req.method !== 'GET' || (!/^(?:index\.html|(?:game|render|care|hover|scene|lists|behavior|room-layout|palette|decor)\.mjs|game\.css|assets\/[\w.-]+)$/.test(name) &&
                    !(preview && /^(?:preview|house)\.(?:html|mjs|css)$/.test(name)))) return send(404, { error: 'Not found.' });
            const type = MIME[extname(name)];
            if (!type) return send(404, { error: 'Not found.' });
            const data = await readFile(new URL(name, root));
            res.writeHead(200, { 'Content-Type': type }).end(data);
        } catch (error) {
            log(error.message);
            send(error.code === 'ENOENT' ? 404 : 500, { error: 'Could not load the game resource or save.' });
        }
    });
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', resolve);
    });
    return { server, url: `http://127.0.0.1:${server.address().port}/` };
}
