// Room objects are drawn, stacked and highlighted as separate layers (scene.mjs), so a highlight follows the object's
// own pixels, objects in front still cover it, and a moving object is never lit or clickable. These checks keep the
// mechanism honest: the layer painter, the stacking, the hit test, the one hover path, the stylesheet guard, and that
// every room control names objects the scene really draws.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { PAD, paint } from '../com.github.copilot/extensions/tamagotchi/game/hover.mjs';
import { bakedOrder, createScene, decodeMask } from '../com.github.copilot/extensions/tamagotchi/game/scene.mjs';
import { COFFEE_SERVE, COFFEE_SPOT, DINING_SEAT, ENTRY, GLASS, PLATE, SLEEP_SPOTS, TUB, clearOf, idleSpots, legDuration, outsideNight } from '../com.github.copilot/extensions/tamagotchi/game/room-layout.mjs';

const game = new URL('../com.github.copilot/extensions/tamagotchi/game/', import.meta.url);
const source = async name => (await readFile(new URL(name, game), 'utf8')).replace(/\r\n/g, '\n');

// Just enough of a 2D canvas for the scene: opaque rectangles, layer compositing, pixel reads and writes.
class FakeCanvas {
    constructor(width, height) { Object.assign(this, { width, height, data: new Uint8ClampedArray(width * height * 4) }); }
    getContext() { return this.context ??= new FakeContext(this); }
    at(x, y) { return [...this.data.subarray((y * this.width + x) * 4, (y * this.width + x) * 4 + 4)]; }
}
class FakeContext {
    constructor(canvas) { Object.assign(this, { canvas, dx: 0, dy: 0, fillStyle: [0, 0, 0, 255] }); }
    setTransform(a, b, c, d, e, f) { [this.dx, this.dy] = [e, f]; }
    clearRect() { this.canvas.data.fill(0); }
    set(x, y, rgba) {
        const { width, height, data } = this.canvas;
        if (x >= 0 && y >= 0 && x < width && y < height) data.set(rgba, (y * width + x) * 4);
    }
    fillRect(x, y, w, h) {
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i + this.dx, y + j + this.dy, this.fillStyle);
    }
    drawImage(image, x, y) {
        for (let j = 0; j < image.height; j++) for (let i = 0; i < image.width; i++) {
            const pixel = image.at(i, j);
            if (pixel[3]) this.set(x + i + this.dx, y + j + this.dy, pixel);
        }
    }
    getImageData(x, y, w, h) {
        const data = new Uint8ClampedArray(w * h * 4);
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data.set(this.canvas.at(x + i, y + j), (j * w + i) * 4);
        return { data, width: w, height: h };
    }
    putImageData({ data, width, height }, x, y) {
        for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) this.set(x + i, y + j, data.subarray((j * width + i) * 4, (j * width + i) * 4 + 4));
    }
}
const box = (id, z, [x, y, w, h], color, extra = {}) => ({ id, z, box: [x, y, w, h], draw: g => { g.fillStyle = color; g.fillRect(x, y, w, h); }, ...extra });
const RED = [180, 40, 40, 255], BLUE = [40, 60, 180, 255], WALL = [30, 30, 30, 255];

function room(items, hover) {
    const scene = createScene((w, h) => new FakeCanvas(w, h)), screen = new FakeCanvas(40, 40), g = screen.getContext();
    g.fillStyle = WALL;
    g.fillRect(0, 0, 40, 40);
    scene.begin();
    scene.render(g, items, hover);
    return { scene, screen };
}

test('the layer painter lifts the object and outlines it, and leaves empty layer pixels empty', () => {
    const [w, h] = [8, 8], data = new Uint8ClampedArray(w * h * 4);
    for (let y = 3; y < 5; y++) for (let x = 3; x < 5; x++) data.set([100, 40, 40, 255], (y * w + x) * 4);
    paint(data, w, h);
    const alpha = (x, y) => data[(y * w + x) * 4 + 3];
    assert.ok(data[(3 * w + 3) * 4] > 100, 'the object is lifted');
    assert.ok(alpha(2, 3) && alpha(5, 4) && alpha(3, 2) && alpha(4, 5), 'one pixel of outline hugs the object');
    assert.equal(alpha(0, 0) + alpha(7, 7) + alpha(1, 3), 0, 'nothing beyond the outline is touched');
});

test('an object in front covers the hovered object and its outline; the rest of the outline shows', () => {
    const { screen } = room([box('bookcase', 10, [5, 5, 10, 20], RED), box('lamp', 30, [12, 8, 8, 20], BLUE)], ['bookcase']);
    assert.deepEqual(screen.at(14, 15), BLUE, 'the lamp stays on top of the lit bookcase');
    assert.deepEqual(screen.at(18, 26), BLUE, 'the lamp covers the outline too');
    assert.notDeepEqual(screen.at(4, 10), WALL, 'the bookcase outline shows where nothing covers it');
    assert.notDeepEqual(screen.at(6, 6), RED, 'the bookcase itself is lifted');
    assert.deepEqual(screen.at(30, 30), WALL, 'nothing else changes');
});

test('hover lights only the object, never its box: the empty corners of an L-shaped object stay untouched', () => {
    const shape = { id: 'table', z: 1, box: [5, 5, 10, 10], draw: g => {
        g.fillStyle = RED;
        g.fillRect(5, 5, 10, 3);
        g.fillRect(5, 5, 3, 10);
    } };
    const { scene, screen } = room([shape], ['table']);
    assert.deepEqual(screen.at(12, 12), WALL, 'no square fill behind an object');
    assert.notDeepEqual(screen.at(8, 8), WALL, 'the inner corner gets its one pixel of outline');
    assert.equal(scene.hit(12, 12), 'table', 'the empty corner is clickable without being painted');
    assert.equal(scene.hit(4, 5), undefined, 'the outside outline does not enlarge the rectangle');
    assert.equal(scene.solid()(8, 8), false, 'hover does not change room geometry');
});

test('an object that is not at rest is never lit or hit, and comes back once it is', () => {
    const can = rest => box('can', 5, [10, 10, 6, 6], RED, { rest });
    const moving = room([can(false)], ['can']);
    assert.deepEqual(moving.screen.at(9, 12), WALL, 'no outline while the can is in use');
    assert.equal(moving.scene.hit(12, 12), undefined);
    assert.equal(moving.scene.box('can'), undefined);
    const home = room([can(true)], ['can']);
    assert.notDeepEqual(home.screen.at(9, 12), WALL);
    assert.equal(home.scene.hit(12, 12), 'can');
    assert.deepEqual(home.scene.box('can'), [10, 10, 6, 6]);
});

test('visible art wins over an overlapping hot rectangle, and decorative art gets no hot rectangle', () => {
    const chair = { id: 'chair', z: 20, box: [0, 0, 20, 20], draw: g => {
        g.fillStyle = BLUE;
        g.fillRect(0, 0, 20, 4);
        g.fillRect(0, 0, 3, 20);
    } };
    const { scene } = room([box('rug', 5, [0, 0, 11, 30], RED), chair]);
    assert.equal(scene.hit(1, 10), 'chair');
    assert.equal(scene.hit(10, 10), 'rug', 'between the chair legs the rug is what you point at');
    assert.equal(scene.hit(15, 10), 'chair', 'empty space inside the chair is an easy target');
    assert.equal(scene.hit(15, 10, id => id === 'rug'), undefined);
    assert.equal(scene.hit(35, 35), undefined);
    assert.ok(scene.rank('chair') > scene.rank('rug'));
});

test('baked objects keep the build\'s drawing order', () => {
    const order = bakedOrder([{ id: 'counter', box: [0, 150, 50, 50] }, { id: 'kettle', box: [0, 110, 40, 40] }]);
    assert.ok(order[1].z >= order[0].z, 'a kettle drawn on the counter stays in front of it');
});

// Stylesheet rules: nothing about a room object's focus twin may ever be visible, in any state.
function rules(css) {
    return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .map(([, selector, body]) => ({ selector: selector.trim(), body }));
}

test('room object buttons are invisible focus twins that never take the pointer', async () => {
    const css = rules(await source('game.css'));
    const props = css.filter(({ selector }) => /room-prop|#room-props|#pet\b/.test(selector));
    assert.ok(props.length, 'expected rules for room objects');
    for (const { selector, body } of props) {
        for (const [, prop, value] of body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)) {
            const v = value.trim();
            if (/^background(-color|-image)?$/.test(prop)) assert.match(v, /^(transparent|none)$/, `${selector} sets ${prop}`);
            if (prop === 'box-shadow' || prop === 'filter') assert.equal(v, 'none', `${selector} sets ${prop}`);
            if (prop === 'outline' && !selector.includes('#pet')) assert.match(v, /^(none|0)$/, `${selector} sets an outline`);
            if (/^border(-(top|bottom|left|right))?(-width)?$/.test(prop)) assert.match(v, /^(0|none)/, `${selector} sets ${prop}`);
            if (prop === 'pointer-events' && /room-prop/.test(selector)) assert.equal(v, 'none', `${selector} takes the pointer`);
        }
    }
    const guard = props.find(({ selector }) => ['hover', 'active', 'focus-visible'].every(state =>
        selector.split(',').some(part => part.includes('#room-props') && part.includes(`:${state}`))));
    assert.ok(guard, 'expected one #room-props rule for :hover, :active and :focus-visible');
});

test('every highlight goes through the scene: no other module paints hover or reads the room back', async () => {
    // The room's modules; house.mjs is the separate chat backdrop preview page.
    const files = (await readdir(game)).filter(name => name.endsWith('.mjs') && name !== 'house.mjs' && name !== 'preview.mjs');
    for (const name of files) {
        const code = (await source(name)).replace(/\/\/[^\n]*/g, '');
        if (name !== 'scene.mjs' && name !== 'hover.mjs') {
            assert.doesNotMatch(code, /from '\.\/hover\.mjs'/, `${name} paints hover itself`);
            // Load-time work (sprite bounds, cutting baked objects out with the build's masks) is fine; reading the
            // drawn room back to guess an object's shape is what made square and cut-off highlights.
            assert.doesNotMatch(code, /\bctx\.getImageData/, `${name} reads the room back; objects are layers, not guesses`);
        }
    }
    const render = await source('render.mjs');
    assert.match(render, /createScene\(\)/);
    assert.match(render, /scene\.render\(ctx, items, hover\)/);
});

test('every room control names objects the scene draws, never a hand-made box', async () => {
    const [gameCode, render] = await Promise.all([source('game.mjs'), source('render.mjs')]);
    const table = gameCode.slice(gameCode.indexOf('const PROP = ['), gameCode.indexOf('];', gameCode.indexOf('const PROP = [')));
    const rows = [...table.matchAll(/\['(office|nook|lounge|greenhouse)', '([^']+)', ([^\n]+)\],?\n/g)];
    assert.equal(new Set(rows.map(([, place]) => place)).size, 4);
    const runtime = Function(`return ${render.match(/RUNTIME_OBJECTS = Object\.freeze\((\{[\s\S]*?\})\);/)[1]}`)();
    let baked;
    try { baked = JSON.parse(await source('assets/objects.json')); } catch { baked = undefined; }
    for (const [, place, label, rest] of rows) {
        assert.doesNotMatch(rest, /\[\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\]/, `${label} declares a box`);
        const ids = [...rest.matchAll(/'([\w-]+)'/g)].map(m => m[1]);
        const known = new Set([...runtime[place] ?? [], ...(baked?.[place] ?? []).map(object => object.id)]);
        if (!baked) continue;
        assert.ok(ids.some(id => known.has(id)), `${label} (${place}) names no object in that room`);
    }
});

// Rooms are navigation categories. Actions people use in one workflow share a room, in both the scene and the menu,
// so switching between them never costs a trip. Add a new action to its workflow here.
const WORKFLOWS = { work: ['agents', 'sticky', 'bugs'], reading: ['news', 'learn', 'releases'], care: ['feed', 'coffee', 'bath', 'closet'] };

test('actions from one workflow share a room in the scene and the menu', async () => {
    const gameCode = await source('game.mjs');
    const slice = name => gameCode.slice(gameCode.indexOf(name), gameCode.indexOf('};', gameCode.indexOf(name)) + 2);
    const rooms = new Map();
    for (const [, place, key] of slice('const PROP = [').matchAll(/\['(\w+)', [^\n]*?, '(\w+)', (?:'[\w-]+'|\[)/g))
        rooms.set(key, new Set([...rooms.get(key) ?? [], place]));
    for (const [, place, body] of slice('const ROOM_ACTIONS = {').matchAll(/(\w+): \[([\s\S]*?)\]\],?\n/g))
        for (const [, key] of body.matchAll(/'[A-Z]\w*', '[\w-]+', '(\w+)'/g)) rooms.set(key, new Set([...rooms.get(key) ?? [], place]));
    for (const [flow, keys] of Object.entries(WORKFLOWS)) {
        const places = new Set(keys.flatMap(key => [...rooms.get(key) ?? []]));
        assert.ok(keys.every(key => rooms.has(key)), `${flow}: every action has a room`);
        assert.equal(places.size, 1, `${flow} is split across ${[...places].join(', ')}`);
    }
});

test('every room has exposed glass and follows the configured place’s daylight over the host clock', async () => {
    const objects = JSON.parse(await source('assets/objects.json'));
    for (const room of Object.keys(objects)) assert.ok(GLASS[room]?.length, `no panes for ${room}`);
    assert.equal(outsideNight({ on: true, day: false }, 12), true);
    assert.equal(outsideNight({ on: true, day: true }, 22), false);
    assert.equal(outsideNight({ on: false }, 22), true);
    assert.equal(outsideNight(undefined, 12), false);
});

test('the build\'s cover masks decode to the object pixels inside each box', async t => {
    let baked;
    try { baked = JSON.parse(await source('assets/objects.json')); } catch { t.skip('run prepare.py to generate the room art'); return; }
    for (const [place, objects] of Object.entries(baked)) for (const { id, box: [, , w, h], mask } of objects) {
        const bits = decodeMask(mask, w, h);
        const lit = bits.reduce((sum, v) => sum + v, 0);
        assert.ok(lit > 0 && lit <= w * h, `${place}/${id}`);
        assert.ok(bits.slice(0, w).some(Boolean) && bits.slice(-w).some(Boolean), `${place}/${id} box is tight`);
    }
    assert.equal(PAD, 1);
});

test('the Lounge care stages stay attached to their furniture without crowding each other', async t => {
    let baked;
    try { baked = JSON.parse(await source('assets/objects.json')); } catch { t.skip('run prepare.py to generate the room art'); return; }
    const box = id => baked.lounge.find(object => object.id === id).box;
    const inside = ([x, y], [left, top, w, h]) => x >= left && x < left + w && y >= top && y < top + h;
    const table = box('table'), tub = box('tub-front');
    assert.ok(inside(PLATE, table) && inside(DINING_SEAT, table));
    assert.ok(DINING_SEAT[0] + 30 < PLATE[0] && DINING_SEAT[1] > PLATE[1], 'seat Blobby on the near stool, not behind the plate');
    assert.ok(inside(TUB.at, tub));
    assert.ok(inside(COFFEE_SERVE, box('counter')) && !inside(COFFEE_SPOT, table));
    assert.ok(table[0] + table[2] + 8 <= tub[0], 'leave floor between the kitchen and bath zones');
});

test('a requested walk crosses the room promptly without speeding up idle wandering', () => {
    const legs = [42, 140, 62];
    assert.ok(legs.reduce((ms, distance) => ms + legDuration(distance), 0) < 1800);
    assert.ok(legDuration(140, true) >= 3 * legDuration(140));
});

test('one Lounge lamp owns the ceiling mount, cord across the plate seam, shade, and bulb', async () => {
    const { lounge } = JSON.parse(await source('assets/objects.json'));
    const lamps = lounge.filter(({ id }) => id === 'lamp');
    assert.equal(lamps.length, 1);
    const [lamp] = lamps;
    const [, top, width, height] = lamp.box;
    const pixels = decodeMask(lamp.mask, width, height);
    const row = y => pixels.subarray((y - top) * width, (y - top + 1) * width);
    assert.ok(top < 0 && top + height > 176, `expected one ceiling-to-bulb object, got ${lamp.box}`);
    assert.deepEqual(row(-1), row(0), 'the same cord crosses the ceiling/room seam');
    assert.ok(row(0).some(Boolean) && row(0).some(bit => !bit), 'the cable is hit-testable but the surrounding wall is not');
    for (let y = top; y < top + height; y++) assert.ok(row(y).some(Boolean), `lamp silhouette has a gap at ${y}`);
    assert.ok(row(182).filter(Boolean).length > row(0).filter(Boolean).length, 'the shade is wider than the cord');
    assert.deepEqual(row(top + height - 1), row(0), 'the bulb is part of the same painted object');
});

const SEATS = new Set(['beanbag', 'armchair', 'bench', 'seat']);

test('idle Blobby settles only on open floor, by one rule judged against each room\u2019s own object pixels', async t => {
    let baked;
    try { baked = JSON.parse(await source('assets/objects.json')); } catch { t.skip('run prepare.py to generate the room art'); return; }
    const view = { left: -100, right: 380, top: 0, bottom: 320 };
    for (const [room, objects] of Object.entries(baked)) {
        const masks = objects.map(({ id, box: [x, y, w, h], mask }) => ({ id, x, y, w, h, bits: decodeMask(mask, w, h) }));
        const solidIn = layers => (px, py) => layers.some(({ x, y, w, h, bits }) => {
            const ix = Math.floor(px - x), iy = Math.floor(py - y);
            return ix >= 0 && iy >= 0 && ix < w && iy < h && bits[iy * w + ix] === 1;
        });
        const solid = solidIn(masks);
        const spots = idleSpots(solid, view);
        assert.ok(spots.length >= 12, `${room} has room to roam (${spots.length} stops)`);
        const xs = spots.map(([x]) => x);
        assert.ok(Math.max(...xs) - Math.min(...xs) >= 96, `${room} stops spread across the floor`);
        for (const [x, y] of spots) assert.ok(clearOf(solid, x, y), `${room} stop ${x},${y} is clear`);
        assert.ok(clearOf(solid, ...ENTRY[room]), `${room} entry spot keeps Blobby off the furniture`);
        // Sleep is the one idle stop that may be on furniture, and then only on something made to lie on.
        const [sx, sy] = SLEEP_SPOTS[room], bed = objects.find(({ id, box: [x, y, w, h] }) =>
            SEATS.has(id) && sx >= x && sx < x + w && sy >= y && sy <= y + h);
        assert.ok(bed || clearOf(solid, sx, sy), `${room} sleep spot is open floor or a seat`);
        if (room === 'lounge') {
            assert.ok(clearOf(solid, ...COFFEE_SPOT), 'the body fits in front of the counter');
            assert.ok(!clearOf(solid, ...DINING_SEAT), 'the dining seat is for an activity, not idle wandering');
            const withoutPlanter = idleSpots(solidIn(masks.filter(({ id }) => id !== 'pantry-planter')), view);
            assert.ok(withoutPlanter.some(([x, y]) => x < 0 && !clearOf(solid, x, y)),
                'the wing planter removes otherwise plausible idle destinations on its silhouette');
        }
    }
});

test('idle stops reject single painted pixels under the body and at floor contact', () => {
    assert.equal(clearOf((x, y) => x === 101 && y === 222, 100, 230), false);
    assert.equal(clearOf((x, y) => x === 100 && y === 233, 100, 230), false);
    assert.equal(clearOf((x, y) => x === 120 && y === 233, 100, 230), true);
});

test('the game picks idle stops from the drawn scene, not from a per-room list', async () => {
    const game = await source('game.mjs');
    assert.match(game, /idleSpots\(draw\.solid\(\)/);
    assert.doesNotMatch(game, /IDLE_SPOTS|visibleIdleSpots/);
});
