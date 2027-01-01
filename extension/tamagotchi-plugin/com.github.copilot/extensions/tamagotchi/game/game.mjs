const [{ loadArt }, { createCareSound, startCare, playCues, toyFor }, { agentStatus, idleGoal, idlePose }, { controlState, iconsThatHelp }] = await Promise.all(
    [import('./render.mjs'), import('./care.mjs'), import('./behavior.mjs'), import('./lists.mjs')]).catch(error => {
    document.getElementById('startup').textContent = 'Could not load Blobby Tamagotchi. Reload the extension and reopen the canvas.';
    throw error;
});
import { resolveShell, artMode, accentInk } from './palette.mjs';
import { DECOR } from './decor.mjs';
import { TUB, PLATE, DINING_SEAT, COFFEE_SPOT, COFFEE_SERVE, TOY_HOME, PLAY_SPOT, SLEEP_SPOTS, ENTRY, idleSpots, pickIdleSpot, legDuration, shutterEdge, outsideNight } from './room-layout.mjs';

const P = globalThis.BlobbyPet;
const $ = id => document.getElementById(id);
const deck = $('deck'), tabBar = $('tabs'), status = $('status'), petButton = $('pet'), canvas = $('room');
const ctx = canvas.getContext('2d');
const sound = createCareSound();
// Internal keys stay as they were for old saves; the names are what players see.
const PLACES = { office: 'Office', nook: 'Library', lounge: 'Lounge', greenhouse: 'Patio' };
const DESTINATIONS = Object.keys(PLACES);
const PLACE_ICONS = { office: 'laptop-minimal', nook: 'book-open', lounge: 'coffee', greenhouse: 'sprout' };
const SLOT_KEYS = ['look', 'move', 'emote', 'gear'];
const SLOT_ICONS = ['colors-swatch', 'human-arms-up', 'smile', 'crown'];
const FOOD_SPRITES = ['token', 'cookie', 'chips', 'java', 'pizza'];
// Library items by kind, so a release stands out among articles and videos.
const KIND_ICONS = { release: 'gift', article: 'newspaper', video: 'clapperboard' };
const BUG_GROUP_ICONS = ['flask-conical', 'check-check', 'bug', 'hourglass'];
// Where each activity happens, so Blobby goes to the toy, the table or the tub instead of acting wherever it stands.
const STAGE_SPOTS = { play: PLAY_SPOT, feed: DINING_SEAT, burp: DINING_SEAT, bath: TUB.at };
const COFFEE = 3; // Java Coffee in the shared food catalog.
const NEED_NAMES = [['hungry', 'Hungry'], ['dirty', 'Needs a bath'], ['messy', 'The room is messy'], ['sad', 'Bored'],
    ['tired', 'Tired'], ['sick', 'Glitchy']];
const WORK_LINES = [['started', 'sessions started', 'zap'], ['done', 'sessions marked done', 'check-check'],
    ['merged', 'pull requests merged', 'git-merge'], ['closed', 'issues closed', 'circle-dot'],
    ['reviewed', 'reviews given', 'git-pull-request'], ['waited', 'long waits, -3 Vibes each', 'hourglass']];
const AISLE = 312;

const PLANTS = {
    greenhouse: { stand: [102, 228], soil: 236, can: [202, 276] },
};
// Where each care activity happens. Matches STAGES in server.mjs, which moves Blobby there.
const STAGE_ROOMS = { play: 'greenhouse', clean: 'office', heal: 'office', squash: 'office', feed: 'lounge', bath: 'lounge' };


// Every room object is a place, a label, an action and the scene objects it stands for (see scene.mjs). The scene
// draws each object on its own layer, so the highlight follows the art and the pointer uses its bounds; an
// object that is moving or put away isn't drawn at rest, and its control disappears until it is back.
// Captions say what a click does in plain words; the same action reads the same in every room. Blobby's playful
// voice belongs to what Blobby says and does (the status line), not to the controls.
const LIGHTS = () => litHere() ? 'Turn the lights off' : 'Turn the lights on';
const PROP = [
    ['office', 'Vacuum the floor', 'clean', 'vacuum'],
    ['office', LIGHTS, 'lights', 'lamp'],
    ['office', 'Take a nap', 'nap', 'beanbag', () => !model.state.pet.sleeping],
    ['office', 'See active Agents sessions', 'agents', 'computer'],
    // The wall clock opens today's tally: the Work tab of Stats.
    ['office', 'See today’s work in Stats', () => { stat = 1; open('stats'); }, 'clock'],
    // The sticky notes come alive only when VS Code has a GitHub account signed in; otherwise they are just art.
    ['office', 'See your GitHub issues and PRs', 'sticky', 'corkboard', () => github?.connected === true],
    ['office', 'Check test results', 'bugs', 'test-board'],
    ['office', 'Squash the bug', () => care('squash'), 'bug'],
    ['office', 'Vacuum the floor', 'clean', 'dust'],
    ['nook', 'Browse tutorials', 'learn', 'desk'],
    ['nook', 'Read release notes', 'releases', 'catalog'],
    ['nook', 'Read developer news', 'news', ['newspaper', 'side-table']],
    ['nook', 'Take a nap', 'nap', 'armchair', () => !model.state.pet.sleeping],
    ['nook', LIGHTS, 'lights', 'lamp'],
    ['lounge', 'Make coffee', 'coffee', 'kettle'],
    ['lounge', 'Have a snack', 'feed', ['table', 'plate']],
    ['lounge', 'Take a bath', 'bath', ['tub', 'tub-front']],
    ['lounge', LIGHTS, 'lights', 'lamp'],
    ['lounge', 'Change Blobby’s outfit', 'closet', 'mirror'],
    // The watering can is the one way to water the Patio plants.
    ['greenhouse', 'Water the plants', 'water', 'can'],
    ['greenhouse', 'Check the weather', 'weather', 'weather-station'],
    ['greenhouse', 'Play with the toy', 'play', 'toy'],
    ['greenhouse', LIGHTS, 'lights', 'lamp'],
];
// The menu keeps panels and controls that may be cropped out of the scene, not ambient care actions.
const ROOM_ACTIONS = {
    office: [['Agents', 'laptop-minimal', 'agents'],
        ['Tasks', 'clipboard-list', 'sticky'], ['Tests', 'flask-conical', 'bugs'],
        ['Heal', 'briefcase-medical', 'heal', () => P.glitchy(model.state.pet)]],
    nook: [['News', 'newspaper', 'news'], ['Learn', 'clapperboard', 'learn'], ['Releases', 'scroll-text', 'releases']],
    lounge: [['Feed', 'cookie', 'feed'], ['Closet', 'shirt', 'closet']],
    greenhouse: [['Weather', 'cloud-sun', 'weather', () => weather?.on === true]],
};
const DO = {
    play: trip => care('play', undefined, trip), clean: trip => care('clean', undefined, trip), heal: () => care('heal'),
    lights: () => act('lights'),
    agents: workDesk, sticky: stickyNotes,
    news: trip => goTo(136, 256, () => { chime('read'); readNews(); }, trip),
    learn: trip => goTo(44, 252, () => { chime('read'); shelf('learn'); }, trip),
    releases: trip => goTo(100, 256, () => { chime('read'); open('releases'); }, trip),
    nap: trip => goTo(...SLEEP_SPOTS[model.state.place ?? 'office'], () => act('nap'), trip),
    feed: () => open('feed'),
    coffee: trip => act('feed', { index: COFFEE }, trip), bath: trip => care('bath', undefined, trip),
    closet: trip => goTo(210, 305, () => open('closet'), trip),
    water: trip => water(PLANTS.greenhouse, trip),
    bugs: bugBash,
    weather: trip => goTo(118, 244, () => open('weather'), trip),
};
const litHere = () => !!model && !model.state.pet.sleeping && !(model.state.unlitRooms ?? []).includes(model.state.place ?? 'office');
// Look follows native Blobby until the player picks one of their own (server.mjs appearance).
const synced = () => model.native && !model.state.overrides?.[0];
const PARENT = { wardrobe: 'closet', decor: 'room', connections: 'settings', releases: 'news' };
let draw, model, reaction, cleaning, activity, agents, github, news, learn, bugs, weather, demo, lastDrop, hovered, seenNews = 0, slide;
let connections;
let pendingAction;
let afterTransition;
let view = 'menu', index = 0, slot = 0, spot = 0, filter = 0, stat = 0, sticky = 0;
let rows = 320, cols = 240, originY = 0;
const request = (action, args) => fetch('play', { method: 'POST',
    headers: { 'content-type': 'application/json', 'x-blobby-game': '1' },
    body: JSON.stringify({ action, ...args }) });
const inView = () => !document.hidden && document.hasFocus();
const blocked = () => { status.textContent = 'VS Code blocked Blobby\'s sound. Click the room again to retry.'; };
const chime = kind => { if (inView()) sound.play(kind, sound.prepare(kind), blocked); };
// A sound cued partway through a reaction plays only if that reaction is still the current one.
const later = (owner, ms, kind) => setTimeout(() => { if (reaction === owner) chime(kind); }, ms);
const messy = () => !!(P.needs(model.state.pet) & P.NEED.messy);
window.addEventListener('blur', () => sound.cancel());
document.addEventListener('visibilitychange', () => { if (document.hidden) sound.cancel(); });

function element(tag, text, attrs = {}) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    return node;
}

async function pollConnections() {
    connections = await poll('connections');
    if (view === 'connections') render();
}

function act(action, args = {}, trip) {
    if (action === 'visit' && pendingAction) return pendingAction;
    const next = pendingAction ? pendingAction.then(() => performAction(action, args, trip)) : performAction(action, args, trip);
    pendingAction = next;
    void next.finally(() => { if (pendingAction === next) pendingAction = undefined; });
    return next;
}

async function performAction(action, args, trip) {
    const before = model?.state.place ?? 'office', previous = model;
    try {
        const previewSound = action === 'careSound' && args.enabled;
        const gesture = inView() ? sound.prepare(action, previewSound) : undefined;
        const response = await request(action, args);
        const data = await response.json();
        if (action === 'followLook' && response.status === 400 &&
            data.error === 'Unknown Blobby Tamagotchi action or invalid choice.') {
            throw new Error('To match Blobby’s VS Code color, run Developer: Restart Local Agent Host, then reopen Blobby Tamagotchi.');
        }
        if ((action === 'wake' && response.status === 400) ||
            (action === 'go' && data.message === 'Blobby is asleep. Turn the lights on first.')) {
            throw new Error('The canvas is still running older code. Restart the local Agent Host and reopen Blobby Tamagotchi.');
        }
        if (!response.ok) throw new Error(data.error);
        const place = data.state.place ?? 'office';
        await draw.prepareDecor(place, data.state.pet.decor);
        const changed = !model || action !== 'visit' || model.state.updated !== data.state.updated ||
            model.state.careSound !== data.state.careSound || model.nativeLook !== data.nativeLook;
        const moved = model?.state.place !== data.state.place;
        const sleepChanged = model?.state.pet.sleeping !== data.state.pet.sleeping;
        model = data;
        const java = data.food === COFFEE;
        const stage = data.state.pet.sleeping ? undefined : java ? COFFEE_SPOT : STAGE_SPOTS[data.reaction];
        // A room change plays as a walk out, a shutter to the next room and a walk in.
        let entering = false;
        if (moved || sleepChanged) {
            activity = undefined;
            const [x, y] = data.state.pet.sleeping ? SLEEP_SPOTS[place] : moved || !previous ? ENTRY[place] : [walk.x, walk.y];
            if (moved && action !== 'visit' && !data.state.pet.sleeping) {
                entering = !reduced.matches;
                enter(before, place, stage ?? [x, y], previous);
            } else settle(x, y);
        }
        if (!previous) applyShell(data.shell);
        sound.setEnabled(data.state.careSound === true);
        if (data.message) status.textContent = data.message;
        else if (action === 'visit' && status.textContent === 'Entering the room…') status.textContent =
            (data.state.place ?? 'office') === 'office' ? 'Blobby is home.' : `Blobby is in the ${PLACES[data.state.place]}.`;
        let cue = data.reaction;
        const begin = () => {
            const kind = data.reaction;
            activity = undefined;
            const toy = toyFor(data.state.pet.decor[7]).id;
            const serve = java ? COFFEE_SERVE : [PLATE[0] - 8, PLATE[1] - 14];
            const from = kind === 'play' ? [TOY_HOME[0] - walk.x, TOY_HOME[1] - walk.y]
                : kind === 'feed' || kind === 'burp' ? [serve[0] - walk.x, serve[1] - walk.y] : undefined;
            const next = startCare(kind, performance.now(), reduced.matches,
                { food: data.food, toy, from, inTub: kind === 'bath' && data.state.place === 'lounge' });
            if (next?.kind === 'clean') cleaning = next;
            else if (next) reaction = next;
            if (java) cue = 'coffee';
            // A toy's routine makes its own sounds as it goes: a roll, a squeak or bounce per bump, the catch.
            if (next?.kind === 'play') {
                cue = undefined;
                if (!next.reduced && inView()) for (const [ms, sfx] of playCues(toy)) later(next, ms, sfx);
                else if (inView()) chime('catch');
            }
            if (cue && inView()) sound.play(cue, gesture, blocked);
        };
        // Activities happen at their own spot: by the toy, at the table, in the tub, clear of the vacuum's lane.
        // Blobby walks there first, from the door when it just arrived, and the activity starts on arrival.
        if (!data.reaction || data.drop) { if (cue && inView()) sound.play(cue, gesture, blocked); }
        else if (entering && data.reaction !== 'clean') arrival = begin;
        else if (!stage || (walk.x === stage[0] && walk.y === stage[1])) begin();
        else if (reduced.matches) { settle(...stage); begin(); }
        else goTo(stage[0], stage[1], begin, trip);
        if (data.drop && view === 'rewards') lastDrop = data.drop;
        if (changed) render();
        return data;
    } catch (error) {
        status.textContent = error.message;
    }
}

const roomLightsOff = state => state.pet.sleeping || !!state.unlitRooms?.includes(state.place ?? 'office');
function paintRoom(target, state, time, hidePet) {
    draw(target, state.pet, pose(time), time, reaction, P, state.place ?? 'office', walk,
        { left: (240 - cols) / 2, top: -originY, right: (240 + cols) / 2, bottom: rows - originY },
        state.pet.sleeping, activity, hovered?.shown ? hovered.ids : [], agents, { toy: toyFor(state.pet.decor[7]).id, weather, tub: TUB,
            issues: bugs, unreadNews: (news?.items?.[0]?.published ?? 0) > seenNews, hidePet,
            lightsOff: roomLightsOff(state), night: outsideNight(weather), mode: artMode(shell), cleaning });
}

// Blobby Bridge puts this same room behind the chat: the canvas shares it without Blobby, hover or live status, as one
// wide picture at its own scale (the whole baked room, ceiling to a short run of floor). It is sent again only when
// the room itself changes, and never mid-slide.
const BACKDROP_VIEW = { left: -904, top: -256, right: 1144, bottom: 384 };
let plateShared = '', plateBusy = false;
async function sharePlate(state, time) {
    if (plateBusy || slide || !model.backdrop || state.workspaceBackdrop === false) return;
    const place = state.place ?? 'office', pet = state.pet;
    const night = outsideNight(weather), mode = artMode(shell);
    const key = JSON.stringify([place, mode, pet.sleeping, pet.decor, roomLightsOff(state), night, weather?.on ? weather.code : null]);
    if (key === plateShared) return;
    plateBusy = true;
    try {
        const plate = new OffscreenCanvas(BACKDROP_VIEW.right - BACKDROP_VIEW.left, BACKDROP_VIEW.bottom - BACKDROP_VIEW.top), g = plate.getContext('2d');
        g.setTransform(1, 0, 0, 1, -BACKDROP_VIEW.left, -BACKDROP_VIEW.top);
        draw(g, pet, pose(time), time, null, P, place, walk, BACKDROP_VIEW, pet.sleeping, null, [], null,
            { toy: toyFor(pet.decor[7]).id, weather, tub: TUB, issues: bugs, unreadNews: false, hidePet: true,
                lightsOff: roomLightsOff(state), night, mode });
        const body = await plate.convertToBlob({ type: 'image/png' });
        const answer = await fetch(`backdrop?place=${place}&scheme=${mode ? 'light' : 'dark'}`, { method: 'POST',
            headers: { 'content-type': 'image/png', 'x-blobby-game': '1' }, body });
        if (!answer.ok) throw new Error((await answer.json()).error);
        plateShared = key;
    } catch (error) {
        console.warn(`Could not share the chat background: ${error.message}`);
    } finally {
        plateBusy = false;
    }
}

function paintTransition(time) {
    const t = Math.min(1, (time - slide.start) / slide.ms);
    if (slide.fade) {
        ctx.globalAlpha = 1 - t;
        ctx.drawImage(slide.old, 0, 0);
        ctx.globalAlpha = 1;
    } else {
        const { dir } = slide, closing = t < .5, progress = Math.min(1, (closing ? t : 1 - t) / .42);
        if (closing) ctx.drawImage(slide.old, 0, 0);
        ctx.fillStyle = shell?.base ?? '#0a0f1a';
        for (let y = 0; y < rows; y += 8) {
            const w = shutterEdge(cols, progress, closing ? y : rows - y, rows);
            ctx.fillRect((dir > 0) === closing ? cols - w : 0, y, w, 8);
        }
    }
    if (t < 1) return;
    const { then } = slide;
    slide = undefined;
    walk.until = 0;
    placeProps();
    then();
    const queued = afterTransition;
    afterTransition = undefined;
    queued?.();
}

function fit() {
    const box = $('upper');
    const nextRows = Math.max(1, box.clientHeight);
    const nextCols = Math.max(2, box.clientWidth & ~1);
    if (nextRows !== rows || nextCols !== cols) {
        [canvas.width, canvas.height] = [cols, rows] = [nextCols, nextRows];
    }
    // Short panels keep the floor in view; taller ones centre the room within its own ceiling and floor.
    originY = Math.min(rows - 320, Math.round(rows / 2 - 160));
    placePet();
    placeProps();
}

function placePet() {
    if (!model) return;
    Object.assign(petButton.style, { left: `${walk.x - 20 + (cols - 240) / 2}px`, top: `${walk.y - 42 + originY}px`,
        width: '40px', height: '48px' });
}

const props = PROP.map(([place, label, action, ids, when]) => {
    const run = typeof action === 'function' ? action : DO[action];
    // A focusable twin of the object for keyboard and screen readers; the pointer is handled on the canvas itself.
    const button = element('button', null, { type: 'button', class: 'room-prop', tabindex: '0' });
    const prop = { place, get label() { return typeof label === 'function' ? label() : label; }, ids: [ids].flat(), when, button, run };
    button.onclick = () => run();
    button.onfocus = () => updateHover(prop);
    button.onblur = () => updateHover(null);
    $('room-props').append(button);
    return prop;
});

// A prop shows while it is in this room, wanted, and its object was drawn at rest in the last frame.
let placed = '', paintedRoom;
function placeProps() {
    const room = model?.state.place ?? 'office';
    const boxes = props.map(prop => paintedRoom === room && !slide && prop.place === room && (!prop.when || prop.when())
        ? prop.ids.map(id => draw.box(id)).filter(Boolean) : []);
    const key = JSON.stringify([boxes, cols, rows, originY, litHere()]);
    if (key === placed) return;
    placed = key;
    props.forEach((prop, i) => {
        const parts = boxes[i], { button } = prop;
        if (!parts.length) {
            prop.shown = false;
            button.hidden = true;
            return;
        }
        const x = Math.min(...parts.map(b => b[0])), y = Math.min(...parts.map(b => b[1]));
        const w = Math.max(...parts.map(b => b[0] + b[2])) - x, h = Math.max(...parts.map(b => b[1] + b[3])) - y;
        const left = x + (cols - 240) / 2, top = y + originY;
        button.hidden = left + w <= 0 || left >= cols || top + h <= 0 || top >= rows;
        prop.shown = !button.hidden;
        button.setAttribute('aria-label', prop.label);
        if (!button.hidden) Object.assign(button.style, { left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px` });
    });
}

// Only available room controls can claim their object's rectangular hot area.
const propAt = event => {
    if (!draw || !model || slide) return undefined;
    const rect = canvas.getBoundingClientRect();
    const place = model.state.place ?? 'office';
    const find = id => props.find(prop => prop.shown && prop.place === place && prop.ids.includes(id));
    const id = draw.hit(event.clientX - rect.left - (cols - 240) / 2, event.clientY - rect.top - originY, find);
    return id && find(id);
};
const caption = $('caption');
let pointer, controlHover;
function showCaption(text = '') {
    if (caption.textContent !== text) caption.textContent = text;
    caption.hidden = !text;
}
function updateHover(focused = props.find(prop => prop.button === document.activeElement)) {
    const prop = pointer && propAt(pointer);
    hovered = prop || (focused?.shown ? focused : undefined);
    canvas.style.cursor = prop ? 'pointer' : '';
    const control = controlHover ?? document.activeElement;
    const controlLabel = control.matches?.(':hover, :focus-visible') && control.dataset.caption;
    showCaption(controlLabel || hovered?.label);
}
function captionFor(button) {
    button.onpointerenter = event => {
        if (event.pointerType === 'touch') return;
        controlHover = button;
        updateHover();
    };
    button.onpointerleave = () => { controlHover = undefined; updateHover(); };
    button.onfocus = () => updateHover();
}
canvas.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    pointer = { clientX: event.clientX, clientY: event.clientY };
    updateHover();
});
canvas.addEventListener('pointerleave', () => {
    pointer = undefined;
    updateHover();
});
let objectClick;
canvas.addEventListener('click', event => {
    const prop = propAt(event);
    if (event.detail === 2 && objectClick && (objectClick.prop === prop ||
        (!prop && Math.hypot(event.clientX - objectClick.x, event.clientY - objectClick.y) <= 4))) {
        objectClick.fast = true;
        if (walk.trip === objectClick && walk.arrive) {
            const { target, arrive } = walk;
            settle(...target);
            arrive();
        }
        return;
    }
    if (prop && (event.detail <= 1 || objectClick?.prop !== prop)) {
        if (walk.trip && walk.trip === objectClick && walk.arrive) settle(walk.x, walk.y);
        objectClick = { prop, fast: false, x: event.clientX, y: event.clientY };
        prop.run(objectClick);
    } else objectClick = undefined;
});

function destination(by) {
    if (!model) return;
    const current = DESTINATIONS.indexOf(model.state.place ?? 'office');
    return DESTINATIONS[(current + by + DESTINATIONS.length) % DESTINATIONS.length];
}

// The rooms sit side by side in DESTINATIONS order, so Blobby leaves through the side facing the way it is going.
const DOOR = { [-1]: 6, [1]: 234 };
let leaving;
function heading(place) {
    const n = DESTINATIONS.length, from = DESTINATIONS.indexOf(model.state.place ?? 'office');
    return (DESTINATIONS.indexOf(place) - from + n) % n <= n / 2 ? 1 : -1;
}

// Walks Blobby out of the room toward the next one, then runs the request that moves it there.
function leave(place, then, dir = heading(place)) {
    // With reduced motion the rooms crossfade instead of walking out.
    if (model.state.pet.sleeping || reduced.matches) { leaving = undefined; void then(); return; }
    // A second choice on the way changes where Blobby is going, not whether it walks there.
    if (leaving) { Object.assign(leaving, { then }); status.textContent = `Blobby is heading to the ${PLACES[place]}.`; return; }
    const trip = leaving = { dir, then };
    activity = undefined;
    reaction = undefined;
    status.textContent = `Blobby is heading to the ${PLACES[place]}.`;
    goTo(DOOR[dir], AISLE, () => { if (leaving === trip) { leaving = undefined; void trip.then(); } }, trip);
}

function travel(by) {
    if (slide) { afterTransition = () => travel(by); return; }
    const place = destination(by);
    if (place) leave(place, () => act('go', { place }), by);
}

function go(place) {
    if (slide) { afterTransition = () => go(place); return; }
    if (place !== (model.state.place ?? 'office')) leave(place, () => act('go', { place }));
}

// Care from the menu: when the activity belongs to another room, Blobby walks there first and does it on arrival.
function care(action, args, trip) {
    const to = STAGE_ROOMS[action];
    if (!to || to === (model.state.place ?? 'office') || model.state.pet.sleeping) return void act(action, args, trip);
    leave(to, () => act(action, args, trip));
}

// The shutter covers the room swap; Blobby enters by the opposite door.
let arrival;
function enter(from, to, spot, previous) {
    const n = DESTINATIONS.length, step = (DESTINATIONS.indexOf(to) - DESTINATIONS.indexOf(from) + n) % n;
    const dir = leaving?.dir ?? (step <= n / 2 ? 1 : -1), fade = reduced.matches;
    leaving = undefined;
    arrival = undefined;
    hovered = undefined;
    // Keep the old scene stationary and leave Blobby at the doorway while it closes.
    const old = new OffscreenCanvas(canvas.width, canvas.height), g = old.getContext('2d');
    if (previous && !fade) {
        g.setTransform(1, 0, 0, 1, (cols - 240) / 2, originY);
        paintRoom(g, previous.state, performance.now(), false);
        g.setTransform(1, 0, 0, 1, 0, 0);
    } else g.drawImage(canvas, 0, 0);
    if (fade) {
        slide = { old, fade, start: performance.now(), ms: 320, then: () => {} };
        settle(...spot);
        return;
    }
    slide = { old, dir, start: performance.now(), ms: 620, then: () => goTo(spot[0], spot[1], () => {
        const next = arrival;
        arrival = undefined;
        next?.();
    }) };
    Object.assign(walk, { x: DOOR[-dir], y: AISLE, dir, trail: [], arrive: undefined, until: Infinity });
    placePet();
    placeProps();
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const walk = { x: 120, y: 288, dir: 0, trail: [], start: 0, until: 0, still: false, arrive: undefined };
function settle(x, y) {
    leaving = undefined;
    Object.assign(walk, { x, y, dir: 0, trail: [], arrive: undefined, trip: undefined, until: performance.now() + 4500 });
    placePet();
}

// Walks out to the open aisle, along it, then in to the spot, so Blobby never cuts through furniture.
function goTo(x, y, then, trip) {
    if (!litHere()) return wakeThen(() => goTo(x, y, then, trip));
    if (leaving && leaving !== trip) leaving = undefined;
    if (reduced.matches || trip?.fast || (walk.x === x && walk.y === y)) {
        const leaveTrip = leaving;
        settle(x, y);
        leaving = leaveTrip;
        then();
        return;
    }
    reaction = undefined;
    walk.trail = [[walk.x, walk.y, walk.x, AISLE], [walk.x, AISLE, x, AISLE], [x, AISLE, x, y]]
        .filter(([fx, fy, tx, ty]) => fx !== tx || fy !== ty);
    walk.arrive = then;
    walk.trip = trip;
    walk.target = [x, y];
    if (walk.trail.length) beginLeg(performance.now());
    else { walk.arrive = undefined; then(); }
}

function wakeThen(then) {
    void act('wake').then(data => { if (data && litHere()) then(); });
}

function water({ stand, soil, can }, trip) {
    if (!litHere()) return wakeThen(() => water({ stand, soil, can }, trip));
    const gesture = inView() ? sound.prepare('water') : undefined;
    const job = activity = { kind: 'water', stage: 'fetch', holding: !can, side: -1, soil };
    const live = () => activity === job;
    const done = () => {
        if (!live()) return;
        if (!can) { activity = undefined; return; }
        job.stage = 'carry';
        goTo(can[0], can[1], () => { if (live()) activity = undefined; });
    };
    const pour = () => {
        if (!live()) return;
        job.stage = 'pour';
        walk.dir = job.side;
        if (inView()) sound.play('water', gesture, blocked);
        status.textContent = 'Blobby watered the plants.';
        setTimeout(done, 1600);
    };
    const carry = () => {
        if (!live()) return;
        Object.assign(job, { holding: true, stage: 'carry' });
        goTo(stand[0], stand[1], pour, trip);
    };
    if (can) goTo(can[0], can[1], carry, trip); else carry();
}

// Real work paid off: say what earned XP, chime, and refresh the save.
function earned(list) {
    if (!Array.isArray(list) || !list.length) return;
    const xp = list.reduce((sum, item) => sum + item.xp, 0);
    const names = { started: 'session started', done: 'session done', merged: 'PR merged', closed: 'issue closed',
        reviewed: 'review given', waited: 'a session waited over 2 hours' };
    const what = [...new Set(list.map(item => names[item.kind]))].join(', ');
    status.textContent = xp ? `Work XP +${xp}: ${what}.` : `Blobby noticed: ${what}.`;
    if (xp) chime('earn');
    void act('visit');
}

async function pollAgents() {
    try {
        const response = await request('work');
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        agents = data;
        earned(data.earned);
    } catch (error) {
        agents = { error: error.message };
    }
    if (view === 'work') render();
}

async function poll(action) {
    try {
        const response = await request(action);
        return response.ok ? await response.json() : undefined;
    } catch {
        return undefined;
    }
}

async function pollFeeds() {
    [news, learn, bugs, weather] = await Promise.all(['news', 'learn', 'bugbash', 'weather'].map(poll));
    placeProps();
    if (['news', 'releases', 'learn', 'bugs', 'weather', 'connections', 'menu'].includes(view)) render();
}

let copilotUsage, usageBusy = false;
async function pollUsage() {
    if (usageBusy) return;
    usageBusy = true;
    try { copilotUsage = await poll('usage') ?? {}; }
    finally { usageBusy = false; }
    if (view === 'stats' && stat === 2) render();
}

async function readNews() {
    seenNews = news?.items?.[0]?.published ?? seenNews;
    open('news');
    const latest = await poll('news');
    if (!latest) return;
    news = latest;
    if (view === 'news') {
        seenNews = news.items[0]?.published ?? seenNews;
        render();
    }
}

async function shelf(which) {
    open(which);
    const latest = await poll(which);
    if (!latest) return;
    if (which === 'learn') learn = latest;
    if (view === which) render();
}

function bugBash() {
    chime('read');
    open('bugs');
}

// The canvas can't run VS Code commands, so it asks Blobby Bridge: connect GitHub, or open Blobby's settings.
async function ask(what) {
    try {
        const response = await request('bridge', { ask: what });
        const data = await response.json();
        status.textContent = response.ok ? data.message : response.status === 400 && what === 'syncTheme'
            ? 'The canvas is still running older code. Restart the local Agent Host and reopen Blobby Tamagotchi.'
            : data.error;
        return response.ok ? data : undefined;
    } catch (error) {
        status.textContent = error.message;
    }
}

function workDesk(trip) {
    chime('work');
    open('work');
    void pollAgents();
    activity = undefined;
    goTo(...DESK, () => { activity = { kind: 'work' }; }, trip);
}

async function pollGitHub() {
    try {
        const response = await request('github');
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        github = data;
        earned(data.earned);
    } catch (error) {
        github = { connected: false, error: error.message };
    }
    placeProps();
    if (['github', 'menu', 'connections'].includes(view)) render();
}

function stickyNotes() {
    sticky = 0;
    chime('read');
    open('github');
    void pollGitHub();
}

const PULL_STATUS = {
    draft: ['circle-dot', 'Draft'], open: ['git-pull-request', 'Open'], review: ['hourglass', 'Review requested'],
};
const noteItem = ({ title, repo, number, url, draft }, pull) => {
    const [statusIcon, label] = pull ? PULL_STATUS[draft ? 'draft' : pull] : [];
    return item(`#${number} ${title}`, null, undefined, { href: url, statusIcon, detail: label ? `${repo} · ${label}` : repo });
};
const feedItem = entry => item(entry.title, KIND_ICONS[entry.kind] ?? KIND_ICONS.article, undefined,
    { href: entry.url, kindIcon: true, detail: [entry.source, ago(entry.published)].filter(Boolean).join(' · ') });
const onGitHub = (label, href) => item(label, 'external-link', undefined, { href });
const STICKY_MORE = ['https://github.com/issues/assigned', 'https://github.com/pulls', 'https://github.com/pulls/review-requested'];
const ago = ms => {
    const hours = Math.floor((Date.now() - ms) / 3600000);
    return !ms ? '' : hours < 1 ? 'new' : hours < 48 ? `${hours} h ago` : `${Math.floor(hours / 24)} days ago`;
};

const waited = minutes => minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;

function agentRows() {
    if (!agents) return [{ line: 'Checking…', icon: 'hourglass' }];
    if (agents.error) return [{ line: agents.error, icon: 'bug' }];
    const { needsInput, errors, running, ready, waitMinutes } = agents, rows = [];
    if (needsInput) rows.push({ line: `${needsInput} sessions need your reply`, icon: 'hourglass', detail: `oldest ${waited(waitMinutes)}` });
    if (errors) rows.push({ line: `${errors} sessions stopped on an error`, icon: 'bug' });
    if (running) rows.push({ line: `${running} agents working`, icon: 'zap' });
    if (ready) rows.push({ line: `${ready} finished sessions to read`, icon: 'check-check' });
    if (!rows.length) return [{ line: 'All quiet. Every session is read.', icon: 'check' }];
    if (needsInput || errors || ready) rows.push({ line: 'Open them from the Agents sessions list.', icon: 'laptop-minimal' });
    return rows;
}

// Blobby's own pose follows its mood, real work, the room and where it stands (behavior.mjs); any other Closet Move
// or Emote only plays as a short demo.
const DESK = [146, 205];
const atDesk = () => (model.state.place ?? 'office') === 'office' && walk.x === DESK[0] && walk.y === DESK[1];
function idleContext(walking = walk.trail.length > 0) {
    return { mood: P.mood(model.state.pet), status: agentStatus(agents), place: model.state.place ?? 'office',
        spot: atDesk() ? 'desk' : undefined, walking };
}
function pose(time, walking) {
    const look = model.appearance;
    if (demo && time < demo.until) return { ...look, [SLOT_KEYS[demo.slot]]: demo.index, demo: true };
    demo = undefined;
    return { ...look, ...idlePose(P.ITEM_NAMES, idleContext(walking)) };
}

function preview(slotIndex, index) {
    if (!litHere()) return wakeThen(() => preview(slotIndex, index));
    settle(walk.x, walk.y);
    demo = { slot: slotIndex, index, until: performance.now() + 4000 };
    chime('equip');
    status.textContent = `Blobby shows off ${P.ITEM_NAMES[slotIndex][index]}.`;
}

function wander(time) {
    walk.still = reduced.matches;
    if (!slide && reduced.matches && walk.arrive && !model.state.pet.sleeping) {
        const { target, arrive, trip } = walk;
        const leaveTrip = leaving === trip ? leaving : undefined;
        settle(...target);
        leaving = leaveTrip;
        arrive();
    }
    if (slide || reduced.matches || model.state.pet.sleeping || reaction?.until > time) {
        walk.dir = activity?.stage === 'pour' ? activity.side : 0;
        if (!walk.arrive) walk.trail = [];
        return;
    }
    if (walk.trail.length) {
        const [fromX, fromY, toX, toY] = walk.trail[0];
        const t = Math.min(1, (time - walk.start) / walk.duration);
        walk.x = Math.round(fromX + (toX - fromX) * t);
        walk.y = Math.round(fromY + (toY - fromY) * t - Math.sin(Math.PI * t) * (fromY === toY ? 2 : 5));
        walk.dir = Math.sign(toX - fromX) || walk.dir;
        placePet();
        if (t === 1) {
            walk.trail.shift();
            if (walk.trail.length) beginLeg(time);
            else {
                walk.dir = 0;
                // A working pose holds longer, so Blobby settles in rather than pacing.
                walk.until = time + (pose(time).move ? 14000 : 4000) + Math.random() * 3500;
                const arrive = walk.arrive;
                walk.arrive = undefined;
                arrive?.();
            }
        }
    } else if (!activity && !demo && idleGoal(idleContext()) === 'desk') {
        // Agents are working: Blobby goes to the desk and stays there while they do.
        if (!atDesk()) goTo(DESK[0], DESK[1], () => {}, { idle: true });
    } else if (time >= walk.until && !activity && !demo) {
        const point = pickIdleSpot(idleSpots(draw.solid(),
            { left: 120 - cols / 2, right: 120 + cols / 2, top: -originY, bottom: rows - originY }), walk);
        if (!point) { walk.until = time + 4500; return; }
        goTo(point[0], point[1], () => {}, { idle: true });
    }
}

function beginLeg(time) {
    const [x, y, toX, toY] = walk.trail[0];
    walk.start = time;
    walk.duration = legDuration(Math.hypot(toX - x, toY - y), walk.trip?.idle);
}

function open(next) {
    if (view === 'rewards' && next !== 'rewards') lastDrop = undefined;
    view = next;
    index = 0;
    render(true);
    if (next === 'connections') void pollConnections();
    if (next === 'stats' && stat === 2) void pollUsage();
}

const item = (label, icon, run, extra = {}) => ({ label, icon, run, ...extra });
const nav = (label, icon, key, extra) => item(label, icon, () => open(key), extra);
function dropArt({ slot, index }) {
    const { look, move, emote, gear } = { ...model.appearance, move: 0, emote: 1, [SLOT_KEYS[slot]]: index };
    return draw.portrait(look, move, emote, gear);
}

function screen() {
    const { pet } = model.state;
    const waiting = P.cratesWaiting(pet), level = P.level(pet.xp);
    const here = model.state.place ?? 'office';
    switch (view) {
        // The room's own actions first, then what goes everywhere with Blobby.
        case 'menu': return { layout: 'tiles', items: [
            ...ROOM_ACTIONS[here].filter(([, , , when]) => !when || when()).map(([label, name, key]) =>
                item(label, name, () => DO[key]())),
            nav('Decor', 'sofa', 'room'), nav('Map', 'map', 'map'),
            nav('Rewards', 'gift', 'rewards', { badge: waiting || '' }),
            nav('Stats', 'chart-bar-big', 'stats'), nav('Settings', 'sliders', 'settings')] };
        case 'rewards': return !waiting && !lastDrop
            ? { title: 'Rewards', text: [`No rewards ready yet. ${P.XP_PER_CRATE - pet.xp % P.XP_PER_CRATE} more XP unlocks the next one. Care and work both earn XP.`] }
            : { title: 'Rewards', layout: 'rewards', waiting, reward: lastDrop };
        case 'feed': return { title: 'Feed', layout: 'cards', items: P.FOODS.map((food, i) => ({ food, i }))
            .sort((a, b) => a.food.level - b.food.level || a.food.cost - b.food.cost)
            .map(({ food, i }) => {
                const ok = P.foodUnlocked(pet, i);
                return ok ? item(food.name, null, () => care('feed', { index: i }),
                    { sprite: FOOD_SPRITES[i], cost: food.cost || undefined, detail: food.cost ? undefined : 'Free' })
                    : item(food.name, 'lock', undefined, { kindIcon: true, detail: `Lv ${food.level}` });
            }) };
        case 'closet': return { title: 'Closet', layout: 'cards', items: P.SLOT_NAMES.map((name, i) =>
            item(name, SLOT_ICONS[i], () => { slot = i; filter = 0; open('wardrobe'); },
                { detail: i === 1 || i === 2 ? undefined : i === 0 && synced() ? 'Match VS Code' : P.ITEM_NAMES[i][model.appearance[SLOT_KEYS[i]]] })) };
        case 'wardrobe': return { title: `Closet · ${P.SLOT_NAMES[slot]}`,
            tabs: ['Available', 'Locked'], tab: filter, setTab: i => { filter = i; }, layout: 'cards',
            items: [...slot === 0 && filter === 0 ? [item('Match VS Code', model.native ? null : 'colors-swatch',
                model.native ? () => act('followLook') : undefined, {
                thumb: model.native ? draw.portrait(model.nativeLook, 0, 1, model.appearance.gear) : undefined,
                detail: model.native ? undefined : 'VS Code Blobby unavailable',
                kindIcon: true, choice: synced(),
                aria: model.native ? 'Match VS Code, follows Blobby’s Change Color setting' : undefined })] : [], ...P.ITEM_NAMES[slot].flatMap((name, i) => {
                const ok = P.unlocked(pet, slot, i);
                const demoOnly = slot === 1 || slot === 2;
                const worn = !demoOnly && model.appearance[SLOT_KEYS[slot]] === i && !(slot === 0 && synced());
                if ((ok || worn) !== (filter === 0)) return [];
                const look = { ...model.appearance, move: 0, emote: 1, [SLOT_KEYS[slot]]: i };
                const run = !ok ? undefined : demoOnly ? () => preview(slot, i) : () => act('equip', { slot, index: i });
                return [item(name, null, run, { thumb: draw.portrait(look.look, slot === 1 ? i : 0, look.emote, look.gear),
                    choice: demoOnly ? undefined : worn, locked: !ok })];
            })] };
        case 'room': return { title: 'Decor', layout: 'cards', items: Object.entries(DECOR).map(([key, [name, variants, , glyph]]) => {
            const i = Number(key);
            return item(name, glyph, () => { spot = i; open('decor'); },
                { detail: variants[pet.decor[i]] });
        }) };
        case 'decor': return { title: DECOR[spot][0], layout: 'cards',
            items: DECOR[spot][1].map((name, i) => {
                const ok = P.decorUnlocked(pet, spot, i);
                return item(name, null, ok ? () => act('decor', { slot: spot, index: i }) : undefined,
                    { thumb: draw.decorThumb(spot, i), detail: ok ? '' : `Lv ${P.decorLevel(spot, i)}`, choice: pet.decor[spot] === i, locked: !ok });
            }) };
        case 'map': return { title: 'Map', layout: 'cards', items: Object.entries(PLACES).map(([key, label]) =>
            item(label, PLACE_ICONS[key], key === here ? () => { status.textContent = `Blobby is already in the ${label}.`; }
                : () => go(key), { destination: key === here })) };
        case 'news': {
            const items = news?.items ?? [], releases = items.filter(entry => entry.kind === 'release');
            if (!items.length) return { title: 'News', text: ['No news yet. Choose feeds in Settings › Connections.'],
                after: [item('Choose news feeds', 'newspaper', () => ask('chooseNews'))] };
            // What is new: the latest release, then posts and videos; earlier releases wait on their own shelf.
            return { title: 'News', layout: 'cards', items: [...releases.slice(0, 1).map(feedItem),
                ...items.filter(entry => entry.kind !== 'release').map(feedItem),
                ...releases.length > 1 ? [nav('Earlier releases', 'hourglass', 'releases', { detail: `${releases.length - 1} more` })] : []] };
        }
        case 'releases': {
            const releases = (news?.items ?? []).filter(entry => entry.kind === 'release');
            return releases.length ? { title: 'Release Notes', layout: 'cards', items: releases.map(feedItem) }
                : { title: 'Release Notes', text: ['No release notes yet. Turn on the VS Code feed in Settings › Connections.'] };
        }
        case 'learn': {
            const items = learn?.items ?? [];
            return items.length ? { title: 'Learn', layout: 'cards', items: items.map(feedItem) }
                : { title: 'Learn', text: ['No tutorials yet. Choose feeds in Settings › Connections.'],
                    after: [item('Choose learning feeds', 'clapperboard', () => ask('chooseLearn'))] };
        }
        case 'bugs': {
            const configure = item('Configure test searches', 'sliders', () => ask('chooseRepo'));
            if (!bugs?.groups?.length) return { title: 'Tests', text: ['No test results yet. Add GitHub searches for the issues or pull requests you want to track.'],
                after: [configure] };
            // Each list shows its newest few; the rest are one link away on github.com.
            return { title: 'Tests', layout: 'cards', items: [configure, ...bugs.groups.flatMap((group, i) => [
                { line: `${group.count} ${group.name.toLowerCase()}`, icon: BUG_GROUP_ICONS[i % BUG_GROUP_ICONS.length] },
                ...group.items.map(issue => item(`#${issue.number} ${issue.title}`, null, undefined, { href: issue.url, detail: issue.repo })),
                ...group.more && group.count > group.items.length ? [onGitHub(`All ${group.count} on GitHub`, group.more)] : []])] };
        }
        case 'weather': {
            if (!weather?.on) return { title: 'Weather', text: ['Set your location to see the local weather on the Patio.'],
                after: [item('Set the location', 'cloud-sun', () => ask('chooseWeather'))] };
            const temp = weather.unit === 'fahrenheit' ? `${Math.round(weather.tempC * 9 / 5 + 32)}°F` : `${Math.round(weather.tempC)}°C`;
            const sky = weather.code === 0 ? 'Clear' : weather.code <= 3 ? 'Some clouds' : weather.code <= 48 ? 'Foggy' : weather.code <= 67 ? 'Rain'
                : weather.code <= 77 ? 'Snow' : weather.code <= 82 ? 'Showers' : weather.code <= 86 ? 'Snow showers' : 'Thunderstorms';
            return { title: weather.place ? `Weather · ${weather.place.split(',')[0]}` : 'Weather', text: [`${sky}, ${temp}.`, weather.code >= 51 && weather.code <= 67 || weather.code >= 80
                ? 'A good day to stay in and close some issues.' : 'A good moment to step outside between sessions.'] };
        }
        case 'work': return { title: 'Agents', layout: 'rows', items: agentRows() };
        case 'github': {
            if (!github?.connected) return { title: 'GitHub Tasks',
                text: [github?.error ?? 'Connect GitHub to show your assigned issues, pull requests and review requests.'],
                after: [item('Connect GitHub', 'circle-dot', () => ask('connectGitHub'))] };
            const lists = [github.issues.map(issue => noteItem(issue)), github.pulls.map(pr => noteItem(pr, 'open')),
                (github.reviews ?? []).map(pr => noteItem(pr, 'review'))];
            const empty = ['No open issues assigned to you.', 'No open pull requests of yours.', 'No reviews waiting on you.'];
            const base = { title: `GitHub Tasks · ${github.login}`, tabs: ['Assigned', 'My PRs', 'Reviews'], tab: sticky, setTab: i => { sticky = i; } };
            return lists[sticky].length ? { ...base, layout: 'cards', items: [...lists[sticky], onGitHub('All on GitHub', STICKY_MORE[sticky])] }
                : { ...base, text: [empty[sticky]], after: [onGitHub('Open GitHub', STICKY_MORE[sticky])] };
        }
        // Blobby Bridge in VS Code keeps these up to date.
        case 'connections': {
            const configured = (value, empty = 'None configured') => connections && value ? { status: value }
                : { detail: connections ? empty : 'Unavailable' };
            const count = key => configured(connections?.[key] ? `${connections[key]} configured` : undefined);
            return { title: 'Connections', layout: 'cards', items: [
                item(github?.connected ? `GitHub · ${github.login}` : 'GitHub', 'git-pull-request', () => ask('connectGitHub'),
                    github?.connected ? { status: 'Connected' } : { detail: github?.error ? 'Unavailable' : 'Not connected' }),
                item('Test searches', 'clipboard-list', () => ask('chooseRepo'),
                    connections?.tests === undefined ? configured(connections?.repo) : count('tests')),
                item('News feeds', 'newspaper', () => ask('chooseNews'), count('news')),
                item('Learning feeds', 'clapperboard', () => ask('chooseLearn'), count('learn')),
                item('Weather', 'cloud-sun', () => ask('chooseWeather'), configured(connections?.weather, 'Not set')),
                item('All Blobby settings', 'sliders', () => ask('settings'))] };
        }
        case 'stats': {
            const base = { title: 'Stats', tabs: ['Blobby', 'Work', 'Usage', 'Help'], tab: stat, setTab: i => {
                stat = i;
                if (i === 2) void pollUsage();
            } };
            if (stat === 2) {
                if (!copilotUsage) return { ...base, text: ['Reading Copilot usage…'] };
                const { subscription, tokens } = copilotUsage;
                const num = n => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
                return { ...base, layout: 'rows', items: [
                    subscription?.unlimited ? { line: 'Plan allowance', icon: 'zap', detail: 'Unlimited' }
                        : subscription ? { meter: ['Plan left', 'zap', Math.round(subscription.remaining), `${Math.round(subscription.remaining)}%`] }
                            : { line: 'Plan allowance unavailable', icon: 'zap' },
                    ...subscription?.reset ? [{ line: 'Resets', icon: 'hourglass', detail: new Date(subscription.reset).toLocaleDateString() }] : [],
                    ...tokens ? [{ line: 'Session input tokens', icon: 'newspaper', detail: num(tokens.input) },
                        { line: 'Session output tokens', icon: 'scroll-text', detail: num(tokens.output) }]
                        : [{ line: 'Session tokens unavailable', icon: 'scroll-text' }],
                ] };
            }
            if (stat === 3) return { ...base, text: ['Click Blobby to pet it. Click things in a room to use them; the Menu lists what that room offers. Move between rooms with the arrows or the Map.',
                'Office: agents, GitHub tasks, test results, the vacuum and a nap on the beanbag. Library: news, tutorials, release notes and a nap in the armchair. Lounge: snacks, coffee, a bath and the outfit mirror. Patio: plants, the toy and the weather.',
                'Stink lines mean a bath. Dust and bugs mean the vacuum.',
                'Care earns XP, and so does real work once Work XP is on in Settings. Every 5 XP unlocks a reward for the Closet, and each level unlocks Decor.',
                'Page Up and Page Down turn pages. Escape goes back.'] };
            if (stat === 1) {
                const work = model.state.work;
                if (!work) return { ...base, text: ['Work XP is off. Turn it on in Settings and Blobby earns XP when you start and finish agent sessions, merge pull requests, close issues and review.',
                    'Nothing from before you turn it on counts, and real work earns at most 30 XP a day.'] };
                const today = work.day === new Date().toLocaleDateString('sv-SE') ? work.today : 0;
                return { ...base, layout: 'rows', items: [
                    { line: work.on ? `On since ${new Date(work.since).toLocaleDateString()}` : 'Off. Totals are kept.', icon: work.on ? 'check' : 'lightbulb-off' },
                    { meter: ['Today', 'zap', Math.round(today / 30 * 100), `${today}/30`] },
                    ...WORK_LINES.map(([key, label, icon]) => ({ line: `${work.totals[key]} ${label}`, icon })),
                    { line: `${work.totals.xp} XP from work in total`, icon: 'crown' }] };
            }
            const needs = P.needs(pet);
            const feeling = NEED_NAMES.filter(([key]) => needs & P.NEED[key]).map(([, label]) => label);
            // Level, then the five care meters read the same way; a prompt appears only when Blobby needs something.
            // Coins live in the HUD and reward progress on Rewards, so each number has one home.
            const into = pet.xp % P.XP_PER_LEVEL;
            return { ...base, layout: 'rows', items: [
                { line: `Level ${level} · ${P.rank(pet.xp)}`, icon: 'crown', detail: `${pet.xp} XP` },
                { meter: [`Level ${level + 1}`, 'chevron-up', into * 100 / P.XP_PER_LEVEL, `${P.XP_PER_LEVEL - into} XP to go`] },
                ...VITALS.map(([label, icon, value]) => ({ meter: [label, icon, value(pet)] })),
                ...feeling.length ? [{ line: feeling.join(', '), icon: 'hourglass' }] : [],
                ...P.glitchy(pet) ? [{ line: 'Heal in the Office.', icon: 'briefcase-medical' }] : []] };
        }
        default: return { title: 'Settings', layout: 'cards', items: [
            item('Sound', 'bell-ring', () => act('careSound', { enabled: !sound.enabled }), { toggle: sound.enabled }),
            item('Work XP', 'zap', () => act('workXp', { enabled: model.state.work?.on !== true }), { toggle: model.state.work?.on === true }),
            // With native Blobby around, Closet › Look › Native is the way back to its look.
            ...model.native ? [] : [item('Reset appearance', 'shirt', () => act('reset'))],
            nav('Connections', 'plug', 'connections'),
            item('Match VS Code theme', 'colors-swatch', syncTheme),
            item('Chat background', 'home', () => act('workspaceBackdrop', { enabled: model.state.workspaceBackdrop === false }),
                { toggle: model.state.workspaceBackdrop !== false })] };
    }
}

function segments(value, count) {
    const seg = element('span', null, { class: 'seg' });
    const lit = Math.round(value / (100 / count));
    seg.append(...Array.from({ length: count }, (_, i) => element('i', null, i < lit ? {} : { class: 'off' })));
    return seg;
}

function icon(name) {
    const node = element('i', null, { class: 'icon', 'aria-hidden': 'true' });
    node.style.setProperty('--icon', `url(assets/icon-${name}.png)`);
    return node;
}

// VS Code's theme and product color arrive as three tokens; the stylesheet derives every other color from them.
let shell;
const systemScheme = matchMedia('(prefers-color-scheme: light)');
let bridgeShell;
systemScheme.addEventListener('change', () => applyShell(bridgeShell));
window.addEventListener('focus', () => void refreshPalette());
async function refreshPalette() {
    if (!document.hidden) {
        const report = await poll('shell');
        if (report) applyShell(report.shell);
    }
}
async function syncTheme() {
    const result = await ask('syncTheme');
    if (!result) return;
    for (let attempt = 0; attempt < 10; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 500));
        const report = await poll('shell');
        if (report?.shell && report.syncedAt >= result.at) {
            applyShell(report.shell);
            status.textContent = 'Theme matches VS Code.';
            return;
        }
    }
    status.textContent = 'VS Code did not confirm the theme. Check Blobby Tamagotchi Bridge and try again.';
}
function applyShell(tokens) {
    bridgeShell = tokens;
    const next = resolveShell(tokens, systemScheme.matches);
    if (JSON.stringify(next) === JSON.stringify(shell)) return;
    shell = next;
    const style = document.documentElement.style;
    for (const key of ['base', 'fg', 'accent']) style.setProperty(`--${key}`, next[key]);
    style.setProperty('--accent-ink', accentInk(next));
    document.documentElement.dataset.kind = next.kind;
}

function build(entry, kind) {
    if (entry.meter) {
        const [label, name, value, text = value] = entry.meter;
        const row = element('div', null, { class: value < 35 && name !== 'chevron-up' ? 'meter low' : 'meter', role: 'meter',
            'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': value });
        row.append(icon(name), element('span', label), segments(value, 10), element('span', text, { class: 'num' }));
        return row;
    }
    if (entry.line) {
        const row = element('div', null, { class: 'line' });
        if (entry.icon) row.append(icon(entry.icon));
        row.append(element('span', entry.line));
        if (entry.detail) row.append(element('small', entry.detail));
        return row;
    }
    if (entry.href) {
        // Notes open the item on github.com; the host decides whether that's the browser or VS Code.
        const link = element('a', null, { class: 'card wide link', href: entry.href, target: '_blank', rel: 'noopener noreferrer',
            title: entry.label });
        if (entry.statusIcon || entry.icon) link.append(icon(entry.statusIcon ?? entry.icon));
        const text = element('span', null, { class: 'two' });
        text.append(element('span', entry.label));
        if (entry.detail) text.append(element('small', entry.detail));
        link.append(text);
        if (entry.run) link.onclick = entry.run;
        return link;
    }
    const state = controlState(entry);
    const button = element('button', null, {
        type: 'button', class: kind === 'tiles' ? 'tile' : kind === 'wide' ? 'card wide' : 'card',
        ...state.attrs,
    });
    if (entry.thumb) button.append(element('img', null, { alt: '', src: entry.thumb, class: entry.locked ? 'thumb locked' : 'thumb' }));
    else if (entry.sprite) button.append(element('img', null, { alt: '', src: `assets/${entry.sprite}.png`, class: 'sprite' }));
    else if (entry.letter) button.append(element('b', entry.letter, { class: 'letter' }));
    else if (state.icon ?? entry.icon) button.append(icon(state.icon ?? entry.icon));
    button.append(element('span', entry.label, { class: 'control-label' }));
    if (entry.detail) button.append(element('small', entry.detail));
    if (entry.badge) button.append(element('small', String(entry.badge), {
        class: 'tile-adornment badge', 'aria-label': `${entry.badge} rewards ready`,
    }));
    if (state.text) button.append(element('small', state.text, {
        class: 'tile-adornment control-state', ...(state.active ? { 'data-active': '' } : {}),
        ...(typeof entry.toggle === 'boolean' ? { 'aria-hidden': 'true' } : {}),
    }));
    if (entry.cost) button.append(element('small', String(entry.cost), { class: 'cost', 'aria-label': `${entry.cost} tokens` }));
    if (entry.aria) button.setAttribute('aria-label', entry.aria);
    button.disabled = !entry.run;
    if (entry.run) button.onclick = entry.run;
    return button;
}

// Long labels get the full row instead of an ellipsis.
const needs = entry => 44 + (entry.label ?? entry.line).length * 9 + (entry.cost ? 30 : 0) +
    [entry.detail, entry.status ?? (typeof entry.toggle === 'boolean' && !entry.toggleIcons ? 'Off' : typeof entry.choice === 'boolean' ? 'In use' : '')]
        .reduce((width, text) => width + (text ? 10 + text.length * 7.5 : 0), 0);

function itemPages(s) {
    const tiles = s.layout === 'tiles', list = s.layout === 'rows';
    const links = !tiles && s.items.some(entry => entry.href);
    const [w, h] = tiles ? [74, 54] : list ? [0, 26] : [150, links ? 40 : 34];
    deck.style.gridAutoRows = links ? '40px' : '';
    let columns = list ? 1 : Math.max(1, Math.min(tiles ? 4 : 3, Math.floor((deck.clientWidth + 4) / (w + 4))));
    if (!tiles && !list && columns > 1) {
        const width = Math.min(180, (deck.clientWidth - (columns - 1) * 4) / columns);
        if (links || s.items.some(entry => entry.line || needs(entry) > width)) columns = 1;
    }
    const per = columns * Math.max(1, Math.floor((deck.clientHeight + 4) / (h + 4)));
    if (tiles && s.items.length && s.items.length <= per) columns = Math.ceil(s.items.length / Math.ceil(s.items.length / columns));
    deck.style.gridTemplateColumns = tiles ? `repeat(${columns}, ${w}px)` :
        list ? 'minmax(0, 1fr)' : `repeat(${columns}, minmax(0, ${columns === 1 ? 360 : 180}px))`;
    if (!s.items.length) return [() => deck.append(element('p', 'Nothing here yet.'))];
    const pages = [];
    for (let i = 0; i < s.items.length || !pages.length; i += per) pages.push(s.items.slice(i, i + per));
    return pages.map(page => () => deck.append(...page.map(entry => build(entry, s.layout))));
}

// Text flows word by word into pages the size of the screen; words never break and nothing scrolls.
function textPages(s) {
    deck.style.gridTemplateColumns = '';
    const tail = element('div');
    tail.append(...iconsThatHelp(s.after ?? []).map(entry => build(entry, 'wide')));
    deck.append(tail);
    const room = deck.clientHeight - tail.offsetHeight - 4;
    deck.replaceChildren();
    const probe = element('div');
    deck.append(probe);
    const pages = [];
    let current = [];
    for (const paragraph of s.text.filter(Boolean)) {
        let line = [], p = element('p');
        probe.append(p);
        for (const word of paragraph.split(' ')) {
            p.textContent = [...line, word].join(' ');
            if (probe.offsetHeight > room && (line.length || current.length)) {
                if (line.length) current.push(line.join(' '));
                pages.push(current);
                current = [];
                probe.replaceChildren(p = element('p', word));
                line = [word];
            } else line.push(word);
        }
        current.push(line.join(' '));
    }
    pages.push(current);
    probe.remove();
    return pages.map((page, i) => () => {
        deck.append(...page.map(text => element('p', text)));
        if (i === pages.length - 1) deck.append(tail);
    });
}

function renderTabs(s) {
    tabBar.replaceChildren();
    tabBar.hidden = !s.tabs;
    if (!s.tabs) return;
    tabBar.setAttribute('role', 'tablist');
    const choose = i => { s.setTab(i); index = 0; render(); };
    s.tabs.forEach((name, i) => {
        const b = element('button', name, { type: 'button', role: 'tab', 'aria-selected': i === s.tab, 'data-tab': i });
        b.onclick = () => { choose(i); tabBar.querySelector(`[data-tab="${i}"]`)?.focus(); };
        tabBar.append(b);
    });
}

const VITALS = [['Fullness', 'cookie', p => p.fuel], ['Vibes', 'smile', p => p.joy], ['Energy', 'zap', p => p.energy],
    ['Hygiene', 'waves', p => p.hygiene], ['Tidy', 'brush-cleaning', p => 100 - p.cache]];

function render(focusTitle = false) {
    if (!model) return;
    const { pet } = model.state, place = model.state.place ?? 'office';
    $('place').textContent = PLACES[place].toUpperCase();
    const level = $('level');
    level.replaceChildren(element('span', `LV ${P.level(pet.xp)}`), icon('coins'), element('span', String(pet.tokens)));
    level.disabled = false;
    level.setAttribute('aria-label', `Open Stats: level ${P.level(pet.xp)}, ${pet.tokens} coins`);
    canvas.setAttribute('aria-label', `Blobby's pixel ${PLACES[place]}`);
    placeProps();
    const [prev, next] = [$('room-prev'), $('room-next')];
    for (const [button, by] of [[prev, -1], [next, 1]]) {
        const target = destination(by);
        button.disabled = !target;
        const label = target ? `${by < 0 ? 'Previous' : 'Next'} room: ${PLACES[target]}` : 'Travel between rooms';
        button.setAttribute('aria-label', label);
        button.dataset.caption = target ? `${by < 0 ? 'Previous' : 'Next'} room: ${PLACES[target]}` : '';
    }
    petButton.setAttribute('aria-label', pet.sleeping ? 'Blobby is asleep. Pet Blobby' : 'Pet Blobby');
    petButton.dataset.caption = pet.sleeping ? 'Wake Blobby' : 'Pet Blobby';
    placePet();
    const buttons = () => [...deck.querySelectorAll('button')];
    const focused = deck.contains(document.activeElement) ? buttons().indexOf(document.activeElement) : -1;
    const s = screen();
    if (s.items) s.items = iconsThatHelp(s.items);
    $('title').textContent = s.title ?? '';
    $('title').parentElement.hidden = !s.title;
    $('back').hidden = view === 'menu';
    $('back').textContent = PARENT[view] ? 'Back' : 'Menu';
    renderTabs(s);
    deck.className = `deck ${s.text ? 'text' : s.layout}`;
    deck.style.gridTemplateColumns = '';
    deck.replaceChildren();
    const pages = s.layout === 'rewards' ? [() => {
        if (s.waiting) deck.append(build(item('Open reward', 'gift', () => act('drop'), { detail: `${s.waiting} ready` }), 'wide'));
        if (s.reward) {
            const reveal = element('figure');
            reveal.append(element('img', null, { src: dropArt(s.reward), alt: '' }),
                element('figcaption', P.ITEM_NAMES[s.reward.slot][s.reward.index]));
            deck.append(reveal);
        }
    }] : s.text ? textPages(s) : itemPages(s);
    index = Math.max(0, Math.min(index, pages.length - 1));
    pages[index]();
    $('page').textContent = pages.length > 1 ? `${index + 1} / ${pages.length}` : '';
    $('prev').disabled = index === 0;
    $('next').disabled = index === pages.length - 1;
    $('prev').style.visibility = $('next').style.visibility = pages.length > 1 ? '' : 'hidden';
    const focusTarget = s.title ? $('title') : deck;
    if (focusTitle) focusTarget.focus({ preventScroll: true });
    else if (focused >= 0) (buttons()[focused] ?? buttons().at(-1) ?? focusTarget).focus({ preventScroll: true });
}

function turn(by) {
    const button = by < 0 ? $('prev') : $('next');
    if (button.disabled || button.style.visibility) return;
    index += by;
    render();
}

$('prev').onclick = () => { turn(-1); ($('prev').disabled ? $('next') : $('prev')).focus(); };
$('next').onclick = () => { turn(1); ($('next').disabled ? $('prev') : $('next')).focus(); };
$('room-prev').onclick = () => travel(-1);
$('room-next').onclick = () => travel(1);
$('back').onclick = () => open(PARENT[view] ?? 'menu');
petButton.onclick = () => void act('pet');
const statsButton = $('level');
statsButton.dataset.caption = 'Open Stats';
statsButton.onclick = () => open('stats');
for (const button of [statsButton, petButton, $('room-prev'), $('room-next')]) captionFor(button);
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && view !== 'menu') { event.preventDefault(); $('back').click(); }
    else if (event.key === 'PageUp' || event.key === 'PageDown') { event.preventDefault(); turn(event.key === 'PageUp' ? -1 : 1); }
    else if ($('upper').contains(event.target) && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
        event.preventDefault();
        travel(event.key === 'ArrowLeft' ? -1 : 1);
    }
});
let pending = 0;
const layoutObserver = new ResizeObserver(() => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => { fit(); render(); });
});
layoutObserver.observe(document.body);
layoutObserver.observe($('status').parentElement);

try {
    draw = await loadArt();
    await act('visit');
    if (!model) throw new Error(status.textContent);
    $('startup').hidden = true;
    document.querySelector('.game').hidden = false;
    fit();
    render();
    document.addEventListener('visibilitychange', refreshPalette);
    setInterval(refreshPalette, 1500);
    setInterval(() => { if (!document.hidden) void act('visit'); }, 60000);
    void pollAgents();
    setInterval(() => { if (!document.hidden) void pollAgents(); }, 30000);
    setInterval(() => {
        if (document.hidden) return;
        if (view === 'stats' && stat === 2) void pollUsage();
        if (view === 'connections') void pollConnections();
    }, 30000);
    // Both read local files the Bridge keeps up to date, so a new connection shows up within a minute.
    void pollGitHub();
    setInterval(() => { if (!document.hidden) void pollGitHub(); }, 30000);
    void pollFeeds();
    setInterval(() => { if (!document.hidden) void pollFeeds(); }, 300000);
    let last = -100, plateChecked = -Infinity;
    const frame = time => {
        if (model && time - last >= 45) {
            last = time;
            ctx.setTransform(1, 0, 0, 1, (cols - 240) / 2, originY);
            wander(time);
            paintRoom(ctx, model.state, time, false);
            paintedRoom = model.state.place ?? 'office';
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            placeProps();
            updateHover();
            if (slide) paintTransition(time);
            if (time - plateChecked > 2000) {
                plateChecked = time;
                void sharePlate(model.state, time);
            }
        }
        requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
} catch (error) {
    $('startup').textContent = `Could not open Blobby Tamagotchi: ${error.message}`;
}
