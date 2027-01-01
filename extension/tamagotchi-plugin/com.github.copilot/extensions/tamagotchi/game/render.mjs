import { careFrame, drawCare, drawVacuum, DOCK } from './care.mjs';
import { bakedOrder, createScene, decodeMask } from './scene.mjs';
import { PLATE, TOY_REST, GLASS } from './room-layout.mjs';
import { DECOR, decorLayers } from './decor.mjs';

function painter(ctx) {
    return (color, x, y, w, h) => {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
    };
}

// Stage images hold the room's own ceiling above it and a deep floor below. Taller views repeat the top beam bay
// (REPEAT_UP px) upward and whole floor rows (REPEAT_DOWN px, two staggered plank rows per period) downward.
const ROOM_H = 640, REPEAT_UP = 64, REPEAT_DOWN = 128;
// Objects the canvas draws itself, by room; everything else interactive is baked into the room art (assets/objects.json).
export const RUNTIME_OBJECTS = Object.freeze({
    office: ['test-board', 'plant', 'lamp', 'notebook', 'vacuum', 'dust', 'bug'],
    nook: ['newspaper'], lounge: ['plate'], greenhouse: ['weather-station', 'can', 'lamp', 'toy'],
});

function layer(ctx, image, view) {
    const x = (240 - image.width) / 2, top = -(image.height - ROOM_H), bottom = top + image.height;
    for (let y = top - REPEAT_UP; y + REPEAT_UP > view.top; y -= REPEAT_UP) {
        ctx.drawImage(image, 0, 0, image.width, REPEAT_UP, x, y, image.width, REPEAT_UP);
    }
    ctx.drawImage(image, x, top);
    for (let y = bottom; y < view.bottom; y += REPEAT_DOWN) {
        ctx.drawImage(image, 0, image.height - REPEAT_DOWN, image.width, REPEAT_DOWN, x, y, image.width, REPEAT_DOWN);
    }
}

function stage(ctx, image, view) {
    const { left, top, right, bottom } = view;
    painter(ctx)('#141a26', left, top, right - left, bottom - top);
    layer(ctx, image, view);
}

function clockHands(ctx, date) {
    const rect = painter(ctx), cx = 128, cy = 120;
    const minute = date.getMinutes();
    const hand = (angle, length, size, color) => {
        const radians = angle * Math.PI * 2;
        for (let i = 0; i <= length; i += .5) {
            rect(color, cx + Math.round(Math.sin(radians) * i), cy - Math.round(Math.cos(radians) * i), size, size);
        }
    };
    for (let i = 0; i < 12; i += 3) {
        const a = i * Math.PI / 6;
        rect('#636d79', cx + Math.round(Math.sin(a) * 10), cy - Math.round(Math.cos(a) * 10), 2, 2);
    }
    hand((date.getHours() % 12 + minute / 60) / 12, 5, 2, '#344252');
    hand(minute / 60, 8, 1, '#7b473c');
    rect('#344252', cx, cy, 2, 2);
}

async function png(name) {
    const image = new Image();
    image.src = `assets/${name}.png`;
    await image.decode();
    return image;
}

export async function loadArt() {
    const names = ['night', 'bug', 'dust', 'duck', 'ball', 'heart', 'tub', 'foam', 'stink', 'token', 'crate', 'cookie', 'chips', 'java', 'pizza',
        ...['', '-light'].flatMap(mode => [`room${mode}`,
            ...['nook', 'greenhouse', 'lounge'].flatMap(place => ['', '-night'].flatMap(night =>
                [`place-${place}${mode}${night}`, `light-${place}${mode}${night}`]))])];
    const images = Object.fromEntries(await Promise.all(names.map(async name => [name, await png(name)])));
    const decorResponse = await fetch('assets/decor.json');
    if (!decorResponse.ok) throw new Error('Room decor is unavailable.');
    const offsets = await decorResponse.json();
    const overlays = new Map();
    async function prepareDecor(place, decor) {
        const layers = new Set(['', '-light'].flatMap(mode => [false, true].flatMap(night => decorLayers(place, decor, mode, night))));
        await Promise.all([...layers].map(async name => {
            const image = overlays.get(name) ?? await png(name);
            overlays.delete(name);
            overlays.set(name, image);
        }));
        // Keep the previous room's layers for the outgoing transition as well as the new room's layers.
        while (overlays.size > 48) overlays.delete(overlays.keys().next().value);
    }
    const response = await fetch('assets/sprites.json');
    if (!response.ok) throw new Error('Pixel sprite data is unavailable.');
    const art = await response.json();
    const objectsResponse = await fetch('assets/objects.json');
    if (!objectsResponse.ok) throw new Error('Room objects are unavailable.');
    const layout = await objectsResponse.json();
    const decoded = new Map(), rendered = new Map();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');

    function blit(dst, w, h, src, ox, oy, flip = false, under = false) {
        if (!src) return;
        const [sw, sh, encoded] = src;
        if (!decoded.has(encoded)) decoded.set(encoded, Uint8Array.from(atob(encoded), c => c.charCodeAt(0)));
        const pixels = decoded.get(encoded);
        for (let y = Math.max(0, -oy); y < Math.min(sh, h - oy); y++) {
            for (let x = Math.max(0, -ox); x < Math.min(sw, w - ox); x++) {
                const v = pixels[y * sw + (flip ? sw - 1 - x : x)], i = (oy + y) * w + ox + x;
                if (v && (!under || !dst[i])) dst[i] = v;
            }
        }
    }

    function sprite(look, move, emote, gear, time) {
        const frames = art.moves[move];
        let remaining = reduced.matches ? 0 : time % frames.reduce((sum, f) => sum + f[1], 0);
        const fi = frames.findIndex(f => (remaining -= f[1]) < 0);
        const key = `${look}/${move}/${emote}/${gear}/${fi}`;
        if (rendered.has(key)) return rendered.get(key);
        const [body, , dx, dy, flip, pose, head, eye, mirror, face] = frames[fi];
        const [w, h] = body, out = new Uint8Array(w * h), hat = art.gear[gear];
        blit(out, w, h, body, 0, 0);
        if (face) blit(out, w, h, art.emotes[emote], face[0] - 32, face[1] - 8);
        const cell = hat?.poses[pose];
        if (head && cell) {
            const [back, front, [px, py]] = cell;
            if (hat.covers) {
                const [x, y, height] = pose === 'impact' ? [16, 24, 8] : [head[0] - 32, head[1] - 48, 40];
                for (let row = Math.max(0, y); row < Math.min(h, y + height); row++) {
                    out.fill(0, row * w + Math.max(0, x), row * w + Math.min(w, x + 64));
                }
            }
            const ox = head[0] - px, x = mirror ? w - 96 - ox : ox, y = head[1] - py;
            blit(out, w, h, back, x, y, mirror, true);
            blit(out, w, h, front, x, y, mirror);
        }
        if (eye && hat?.eye) blit(out, w, h, hat.eye, eye[0] - 32, eye[1] - 8);
        const palette = art.palette.slice();
        const color = typeof look === 'string' ? Number.parseInt(look.slice(1), 16) : undefined;
        const shift = factor => [16, 8, 0].reduce((v, bits) => v | (Math.round(((color >> bits) & 255) * factor) << bits), 0);
        palette.splice(1, 4, ...(color === undefined ? art.looks[look] :
            [color, shift(.72), shift(.44), color < 0x303030 ? 0xe8e8e8 : 0x191a1b]));
        const stamp = new OffscreenCanvas(w, h), ctx = stamp.getContext('2d'), pixels = ctx.createImageData(w, h);
        for (let i = 0; i < out.length; i++) {
            const v = out[i]; if (!v) continue;
            const ink = palette[v], x = i % w, j = (i - x + (flip ? w - 1 - x : x)) * 4;
            pixels.data.set([ink >> 16, ink >> 8 & 255, ink & 255, 255], j);
        }
        ctx.putImageData(pixels, 0, 0);
        if (rendered.size >= 96) rendered.clear();
        const value = { stamp, x: (192 - w) / 2 + dx, y: 128 - h + dy };
        rendered.set(key, value);
        return value;
    }

    // The office's wall and floor beyond the Passport room: a bookcase on the left, a door on the right, worn grain
    // along the seams. None of it is interactive, so it paints straight onto the room.
    function officeWalls(ctx, pet) {
        const rect = painter(ctx), wood = woodOf(pet);
        rect('#161e2a', -183, 87, 130, 102);
        rect(wood[0], -187, 84, 138, 108);
        rect(wood[2], -187, 84, 138, 3);
        rect('#233341', -181, 90, 126, 91);
        for (const y of [114, 147, 177]) {
            rect(wood[1], -181, y, 126, 5);
            rect('#ab916b', -181, y, 126, 1);
        }
        for (const [x, y, w, h, color] of [
            [-169, 97, 8, 17, '#6c8c85'], [-160, 101, 9, 13, '#927458'], [-148, 105, 12, 9, '#6d6c90'],
            [-109, 127, 22, 20, '#776657'], [-84, 135, 14, 12, '#587586'],
            [-157, 165, 28, 12, '#776554'], [-108, 157, 10, 20, '#7b906b'], [-95, 162, 10, 15, '#8e6970'],
        ]) {
            rect(color, x, y, w, h);
            rect('#141a263f', x + w - 3, y, 3, h);
        }
        rect('#1a2330', 281, 59, 114, 143);
        rect('#34494a', 290, 64, 96, 130);
        rect('#253842', 296, 72, 84, 75);
        rect('#455a5d', 296, 146, 84, 3);
        rect('#617368', 290, 191, 96, 4);
        for (const x of [300, 322, 344, 366]) rect('#233b3b', x, 159, 12, 24);
        rect('#a68760', 285, 200, 106, 3);
        // The vacuum's dock pad and charge light stay when the vacuum is out.
        rect('#2c3036', DOCK[0] - 2, DOCK[1] + 11, 44, 4);
    }

    const woodOf = pet => pet.decor[4] ? ['#463833', '#67504a', '#7c6358'] : ['#443330', '#685042', '#81624b'];

    function officePlant(ctx, pet) {
        const rect = painter(ctx);
        const leaves = pet.decor[6] ? ['#75946d', '#a4ad70'] : ['#407955', '#68a679'];
        rect('#322e32', 56, 204, 24, 3);
        rect(leaves[0], 66, 174, 2, 17);
        for (const [x, y, w] of [[59, 178, 7], [67, 173, 7], [62, 183, 6], [68, 180, 9], [63, 169, 4]]) {
            rect(leaves[0], x, y, w, 4); rect(leaves[1], x + 1, y, w - 2, 1);
        }
        rect('#a47357', 59, 190, 17, 3); rect('#794f40', 61, 193, 13, 11);
        rect('#aa7759', 62, 194, 2, 9);
    }

    // The desk's own details on top of the Passport desk: a ledge, edge grain, the status lamp and the screen.
    function desk(ctx, pet, needs, P, dark, working, agents, time) {
        const rect = painter(ctx), wood = woodOf(pet);
        rect('#473d3b', 156, 176, 72, 2);
        for (const [x, y, w] of [[151, 173, 15], [173, 175, 32], [204, 180, 32]]) rect(wood[2], x, y, w, 1);
        rect('#3a2b29', 166, 196, 53, 5);
        rect('#785746', 167, 196, 51, 1);
        rect(P.glitchy(pet) ? '#f85149' : needs ? '#d29922' : '#3fb950', 156, 156, 8, 8);
        if (working) {
            rect('#172f38', 168, 126, 45, 28);
            for (const [x, y, w] of [[172, 131, 12], [177, 136, 27], [177, 141, 18], [172, 147, 23]]) {
                rect(y === 131 ? '#eec185' : '#83bfa6', x, y, w, 2);
            }
        }
        if (!dark) monitor(ctx, agents, time);
    }

    function notebook(ctx) {
        const rect = painter(ctx);
        rect('#251f24', 171, 187, 20, 10);
        rect('#487274', 172, 186, 16, 8);
        rect('#a4b9aa', 175, 187, 10, 4);
        rect('#e1cd9e', 174, 193, 15, 2);
    }

    function taskLamp(ctx, off) {
        const rect = painter(ctx);
        rect('#54484b', 204, 89, 5, 15);
        rect('#b39262', 199, 93, 7, 3);
        rect('#806546', 193, 95, 8, 3);
        rect('#b39262', 190, 97, 6, 3);
        rect('#48655f', 182, 99, 11, 3);
        rect('#69877b', 179, 102, 14, 3);
        rect('#39554f', 176, 105, 18, 3);
        rect(off ? '#898274' : '#f3d9a1', 177, 108, 16, 2);
    }

    function stringLights(ctx, off) {
        const rect = painter(ctx);
        rect('#4e493e', 12, 24, 224, 2);
        for (let x = 3; x < 60; x += 5) {
            const y = 28 + (Math.floor(x / 5) % 2) * 4;
            rect('#655747', x * 4 + 1, 26, 2, y - 25);
            rect(off ? '#92856b' : '#d9ac69', x * 4, y, 4, 4);
            if (!off) rect('#ffe5a8', x * 4 + 1, y + 1, 2, 2);
        }
    }

    // The office monitor mirrors the Agents window: amber when a session needs a reply, red on an error,
    // scrolling code while agents work, and a green check when finished sessions are waiting to be read.
    function monitor(ctx, agents, time) {
        if (!agents || agents.error) return;
        const rect = painter(ctx), blink = Math.floor(time / 600) % 2;
        const { needsInput, errors, running, ready } = agents;
        if (needsInput) {
            rect('#3a2a12', 168, 126, 45, 28);
            rect(blink ? '#f2c084' : '#b98a4c', 188, 130, 5, 13);
            rect(blink ? '#f2c084' : '#b98a4c', 188, 146, 5, 4);
        } else if (errors) {
            rect('#3a1618', 168, 126, 45, 28);
            for (let i = 0; i < 5; i++) { rect('#f85149', 183 + i * 3, 129 + i * 4, 3, 4); rect('#f85149', 195 - i * 3, 129 + i * 4, 3, 4); }
        } else if (running) {
            rect('#172f38', 168, 126, 45, 28);
            const scroll = Math.floor(time / 350);
            for (let row = 0; row < 5; row++) {
                const n = (scroll + row) * 7919;
                rect(row === 4 && blink ? '#eec185' : '#83bfa6', 172 + (n % 3) * 4, 129 + row * 5, 10 + (n % 23), 2);
            }
        } else if (ready) {
            rect('#13301f', 168, 126, 45, 28);
            [[181, 139], [184, 142], [187, 145], [190, 142], [193, 139], [196, 136], [199, 133]]
                .forEach(([x, y]) => rect('#3fb950', x, y, 4, 4));
        }
    }

    const CAN = ['#8fbfb4', '#6c9e93', '#4f7a72', '#3a5a55'];
    const CAN_ROWS = ['..hhh......', '.h...h.....', 'cCccccc...s', 'cCcccccq.s.', 'cCccccccs..', 'cCcccccq...', '.qqqqqq....'];
    const CAN_INK = { h: CAN[1], c: CAN[1], C: CAN[0], q: CAN[3], s: CAN[2] };
    // The Patio's watering can, drawn by the canvas so Blobby can carry it: 4-px cells where it rests, 3-px in hand.
    const CAN_REST = [180, 240];
    function wateringCan(ctx, x, y, side, size = 3) {
        const rect = painter(ctx);
        CAN_ROWS.forEach((row, j) => [...row].forEach((ch, i) => {
            if (ch !== '.') rect(CAN_INK[ch], x + (side < 0 ? 10 - i : i) * size, y + j * size, size, size);
        }));
    }

    function water(ctx, activity, walk, time) {
        if (!activity.holding) return;
        const side = activity.side;
        const pouring = activity.stage === 'pour';
        const x = side < 0 ? walk.x - 47 : walk.x + 14, y = walk.y - (pouring ? 39 : 28);
        wateringCan(ctx, x, y, side);
        if (!pouring) return;
        const tipX = side < 0 ? x + 1 : x + 31, tipY = y + 9, fall = Math.max(6, activity.soil - tipY);
        const step = walk.still ? 2 : Math.floor(time / 90);
        for (let i = 0; i < 4; i++) {
            painter(ctx)('#8bd3e7', tipX + (i % 2) * side * 2, tipY + (step * 3 + i * Math.ceil(fall / 4)) % fall, 2, 3);
        }
    }

    function bbox(image) {
        const { width, height } = image, c = new OffscreenCanvas(width, height), g = c.getContext('2d');
        g.drawImage(image, 0, 0);
        const data = g.getImageData(0, 0, width, height).data;
        let x0 = width, y0 = height, x1 = -1, y1 = -1;
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
            if (data[(y * width + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        }
        return { data, width, x0, y0, x1, y1 };
    }

    function fitInto(source, sx, sy, sw, sh) {
        const size = 48, out = document.createElement('canvas'), g = out.getContext('2d');
        out.width = out.height = size;
        g.imageSmoothingEnabled = false;
        const scale = Math.min(size / sw, size / sh);
        const w = Math.round(sw * scale), h = Math.round(sh * scale);
        g.drawImage(source, sx, sy, sw, sh, (size - w) >> 1, (size - h) >> 1, w, h);
        return out.toDataURL();
    }

    const thumbs = new Map();
    function portrait(look, move, emote, gear) {
        const key = `p/${look}/${move}/${emote}/${gear}`;
        if (!thumbs.has(key)) {
            const frames = art.moves[move], total = frames.reduce((sum, f) => sum + f[1], 0);
            const { stamp } = sprite(look, move, emote, gear, Math.floor(total / 3));
            const { x0, y0, x1, y1 } = bbox(stamp);
            const side = Math.max(x1 - x0, y1 - y0) + 1;
            thumbs.set(key, fitInto(stamp, Math.round((x0 + x1 - side) / 2), Math.round((y0 + y1 - side) / 2), side, side));
        }
        return thumbs.get(key);
    }

    function decorThumb(spot, index) {
        const key = `d/${spot}/${index}`;
        if (thumbs.has(key)) return thumbs.get(key);
        if (spot === 7) {
            const image = images[index ? 'ball' : 'duck'];
            thumbs.set(key, fitInto(image, 0, 0, image.width, image.height));
            return thumbs.get(key);
        }
        const c = new OffscreenCanvas(16, 16), rect = painter(c.getContext('2d'));
        const finish = DECOR[spot][2];
        rect('#4b423f', 1, 2, 14, 12);
        rect(finish[index - 1] ?? '#b7a89c', 2, 3, 12, 9);
        rect('#ffffff33', 3, 4, 10, 2);
        thumbs.set(key, fitInto(c, 0, 0, c.width, c.height));
        return thumbs.get(key);
    }

    const foodSprite = name => images[name];

    // The room picture with the player's decor and the night window painted in, and every baked object cut out of it
    // through its cover mask, so an object can be drawn again on top of whatever stands behind it.
    const baked = Object.fromEntries(Object.entries(layout).map(([place, objects]) => [place, Object.fromEntries(
        bakedOrder(objects).map(object => [object.id, { ...object, mask: decodeMask(object.mask, object.box[2], object.box[3]) }]))]));
    const backdrops = new Map();
    // A room's lamps are a light layer of their own (glow and lit shades), drawn only while its lights are on, so
    // switching them off leaves the room as it is, lamps and all, without their light.
    function backdrop(place, dark, decor, mode, lit = true) {
        const office = place === 'office';
        const key = `${place}/${mode}/${dark}/${decor.join()}/${lit}`;
        if (backdrops.has(key)) return backdrops.get(key);
        const room = office ? images[`room${mode}`] : images[`place-${place}${mode}${dark ? '-night' : ''}`];
        const canvas = new OffscreenCanvas(room.width, room.height), g = canvas.getContext('2d', { willReadFrequently: true });
        const ox = (room.width - 240) / 2, oy = room.height - ROOM_H;
        g.drawImage(room, 0, 0);
        for (const name of decorLayers(place, decor, mode, dark)) g.drawImage(overlays.get(name), ...offsets[name]);
        const light = `light-${place}${mode}${dark ? '-night' : ''}`;
        if (lit && images[light]) g.drawImage(images[light], ...offsets[light]);
        if (office && dark) g.drawImage(images.night, 8 + ox, 16 + oy);
        const cutouts = {};
        for (const object of Object.values(baked[place] ?? {})) {
            const [x, y, w, h] = object.box, cut = new OffscreenCanvas(w, h), c = cut.getContext('2d');
            const pixels = g.getImageData(x + ox, y + oy, w, h);
            object.mask.forEach((on, i) => { if (!on) pixels.data[i * 4 + 3] = 0; });
            c.putImageData(pixels, 0, 0);
            cutouts[object.id] = cut;
        }
        if (backdrops.size >= 8) backdrops.clear();
        const value = { canvas, cutouts };
        backdrops.set(key, value);
        return value;
    }

    // The Lounge table keeps a plate; it has food on it while Blobby isn't hungry.
    function plate(ctx, hungry) {
        const rect = painter(ctx);
        rect('#d9d4c7', 104, 209, 20, 3);
        rect('#aaa597', 106, 211, 16, 1);
        if (hungry) return;
        rect('#bd8d5c', 108, 207, 11, 2);
        rect('#e0b779', 110, 206, 3, 1);
        rect('#e0b779', 115, 206, 2, 1);
    }

    function testBoard(ctx, issues) {
        const rect = painter(ctx);
        rect('#24303a', 0, 0, 44, 32);
        rect('#596b77', 0, 0, 44, 2);
        rect('#314c42', 3, 5, 38, 23);
        rect('#799385', 6, 8, 30, 2);
        for (let i = 0; i < 4; i++) {
            const x = 7 + (i % 2) * 16, y = 13 + Math.floor(i / 2) * 8;
            const queue = issues?.groups?.[i];
            rect(queue ? queue.count ? '#e5af6a' : '#9bcb91' : '#677c70', x, y, 4, 4);
            rect('#9eac9a', x + 6, y + 1, 7, 2);
        }
    }

    // A sheltered weather instrument when the Bridge shares local weather.
    const RAIN = code => (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
    const SNOW = code => (code >= 71 && code <= 77) || code === 85 || code === 86;
    function weatherStation(ctx, weather) {
        const rect = painter(ctx);
        rect('#513d35', 98, 193, 5, 35);
        rect('#513d35', 137, 193, 5, 35);
        rect('#564d3c', 96, 169, 48, 34);
        rect('#8c836a', 97, 171, 45, 28);
        rect('#243c42', 102, 175, 27, 21);
        rect('#497478', 104, 177, 23, 16);
        const wet = RAIN(weather.code) || SNOW(weather.code);
        if (wet || weather.code > 2) {
            rect('#c5d6cd', 109, 180, 13, 5);
            rect('#c5d6cd', 112, 178, 7, 3);
            if (wet) for (const x of [109, 115, 121]) rect('#8cc7d8', x, 187, 2, 3);
        } else {
            rect('#eacc82', 112, 179, 7, 9);
            rect('#eacc82', 110, 181, 11, 5);
        }
        rect('#c9c4a4', 133, 176, 5, 18);
        rect('#ac5950', 134, 184, 3, 11);
        rect('#b6a48a', 100, 163, 40, 4);
        rect('#657f70', 94, 167, 52, 4);
        rect('#405d53', 92, 170, 56, 3);
    }

    function windowPool(ctx, weather) {
        const rect = painter(ctx);
        // Clouds and rain leave no pane-shaped light; a clear sky lays the two panes on the floor, stepping and fading.
        if ((weather?.code ?? 0) > 2) return;
        const fade = ['30', '2a', '24', '1e', '18', '12', '0c'];
        for (let row = 0; row < fade.length * 2; row++) {
            if (row === fade.length) continue; // the transom's shadow
            const shift = row * 2;
            for (const left of [24, 56]) rect(`#ffe4ac${fade[row >> 1]}`, left + shift, 196 + row * 2, 24, 2);
        }
    }
    function glass(ctx, place, weather, time, still) {
        if (!weather?.on || weather.code === 0) return;
        const rect = painter(ctx), snow = SNOW(weather.code), wet = RAIN(weather.code) || snow;
        const step = still ? 0 : Math.floor(time / (snow ? 160 : 70));
        for (const [left, top, width, height] of GLASS[place] ?? []) {
            rect(weather.code >= 45 && weather.code <= 48 ? '#bdccd952' : '#56657d33', left, top, width, height);
            if (!wet) continue;
            const drop = snow ? 1 : 3;
            for (let i = 0; i < Math.max(1, Math.floor(width * height / 300)); i++) {
                const x = left + (i * 53 + top + (snow ? step : 0)) % width;
                const y = top + (i * 37 + left + step * (snow ? 2 : 6)) % (height - drop + 1);
                rect(snow ? '#f2f5f7c0' : '#d6eef8a0', x, y, 1, drop);
            }
        }
    }

    // A folded newspaper on the Library side table: today's news from the Bridge's feeds.
    function newspaper(ctx, unread) {
        const rect = painter(ctx);
        rect('#e9e2cf', 124, 186, 18, 6);
        rect('#cfc6ae', 124, 191, 18, 1);
        rect('#3a3a3a', 126, 187, 8, 1);
        for (const y of [189, 190]) rect('#8d8a80', 126, y, 14, 1);
        rect('#8d8a80', 135, 187, 5, 1);
        if (unread) rect('#f2c084', 139, 184, 3, 3);
    }

    const sized = (name, x, y) => [x, y, images[name].width, images[name].height];
    const ground = box => box[1] + box[3];

    // Everything in a room that is a thing of its own, back to front. Baked objects come from the room picture;
    // the rest are drawn here. `over` objects are in front of Blobby (the tub's front while it bathes).
    function objects({ place, pet, P, needs, dark, time, reaction, activity, agents, walk, extras }) {
        const { cutouts } = backdrop(place, extras.night, pet.decor, extras.mode, !extras.lightsOff), known = baked[place] ?? {};
        const at = (name, x, y) => g => g.drawImage(images[name], x, y);
        const cut = (id, extra) => ({ id, z: known[id].z, box: known[id].box,
            draw: g => {
                g.drawImage(cutouts[id], known[id].box[0], known[id].box[1]);
                extra?.(g);
            } });
        const on = id => known[id].z + .5;
        const items = Object.keys(known).map(id => cut(id));
        const replace = (id, extra) => { items[items.findIndex(item => item.id === id)] = cut(id, extra); };
        const add = (id, z, box, draw, more = {}) => items.push({ id, z, box, draw, ...more });
        if (place === 'office') {
            items.unshift({ z: -Infinity, draw: g => {
                officeWalls(g, pet);
                if (!extras.night) windowPool(g, extras.weather);
            } });
            replace('clock', g => clockHands(g, new Date()));
            replace('computer', g => desk(g, pet, needs, P, dark, activity?.kind === 'work', agents, time));
            const board = [112, 24, 44, 32];
            add('test-board', ground(board), board, g => {
                g.translate(board[0], board[1]);
                testBoard(g, extras.issues);
            });
            add('plant', 207, [56, 169, 24, 38], g => officePlant(g, pet));
            add('lamp', 110, [176, 89, 33, 21], g => taskLamp(g, extras.lightsOff || dark));
            add('notebook', on('computer'), [170, 185, 22, 13], notebook);
            const cleaning = extras.cleaning ?? (reaction?.kind === 'clean' ? reaction : undefined);
            if (extras.hidePet || time >= (cleaning?.until ?? 0))
                add('vacuum', DOCK[1] + 15, [DOCK[0] - 1, DOCK[1], 46, 16], g => drawVacuum(g, DOCK[0], DOCK[1], 0, 1));
            if (needs & P.NEED.messy) {
                const dust = sized('dust', 181, 251), bug = sized('bug', 144, 294);
                add('dust', ground(dust), dust, at('dust', 181, 251));
                add('bug', ground(bug), bug, at('bug', 144, 294));
            }
        }
        if (place === 'lounge') {
            add('plate', on('table'), [PLATE[0] - 10, PLATE[1], 20, 6], g => {
                g.translate(PLATE[0] - 114, PLATE[1] - 206);
                plate(g, !!(needs & P.NEED.hungry));
            });
        }
        if (place === 'nook') add('newspaper', on('side-table'), [124, 184, 18, 8], g => newspaper(g, extras.unreadNews));
        if (place === 'greenhouse') {
            add('lamp', 36, [12, 24, 224, 12], g => stringLights(g, extras.lightsOff));
            const toyName = extras.toy ?? 'duck';
            const toy = sized(toyName, ...TOY_REST);
            if (!(reaction?.kind === 'play' && time < reaction.until)) add('toy', ground(toy), toy, at(toyName, ...TOY_REST));
            if (extras.weather?.on) add('weather-station', 228, [92, 163, 56, 65], g => weatherStation(g, extras.weather));
            const held = activity?.kind === 'water' && activity.holding;
            if (!held) add('can', 268, [...CAN_REST, 44, 28], g => wateringCan(g, ...CAN_REST, 1, 4), { rest: activity?.kind !== 'water' });
        }
        const atSpot = ([x, y]) => walk.x === x && walk.y === y;
        const foreground = place === 'lounge' && extras.tub && atSpot(extras.tub.at) ? ['tub-front'] : [];
        return { items: items.filter(item => !foreground.includes(item.id)), over: items.filter(item => foreground.includes(item.id)) };
    }

    function blobby(ctx, pet, appearance, time, reaction, P, walk) {
        // The appearance already carries Blobby's own move and emote for this moment (behavior.mjs); care routines
        // play their own over it.
        const fx = careFrame(reaction, time);
        const { stamp, x: offsetX, y: offsetY } = sprite(appearance.look, fx?.move ?? appearance.move, fx?.emote ?? appearance.emote,
            appearance.gear, fx?.spriteTime ?? (walk.still ? 0 : time));
        ctx.save();
        ctx.translate(walk.x + (fx?.dx ?? 0), walk.y + (fx?.dy ?? 0));
        ctx.scale((walk.dir < 0 ? -1 : 1) * (fx?.scaleX ?? 1), fx?.scaleY ?? 1);
        ctx.drawImage(stamp, -48 + offsetX / 2, -64 + offsetY / 2, stamp.width / 2, stamp.height / 2);
        ctx.restore();
        return fx;
    }

    const interactiveScene = createScene(), backdropScene = createScene();

    // hover: ids of the objects lit by hover or focus. extras.hidePet leaves Blobby out, for the walk between rooms.
    function draw(ctx, pet, appearance, time, reaction, P, place, walk, view, dark, activity, hover, agents, extras = {}) {
        const scene = extras.hidePet ? backdropScene : interactiveScene;
        const needs = P.needs(pet);
        const at = (name, x = 0, y = 0) => ctx.drawImage(images[name], x, y);
        ctx.imageSmoothingEnabled = false;
        stage(ctx, backdrop(place, extras.night, pet.decor, extras.mode, !extras.lightsOff).canvas, view);
        glass(ctx, place, extras.weather, time, walk.still || extras.hidePet);
        const { items, over } = objects({ place, pet, P, needs, dark, time, reaction, activity, agents, walk, extras });
        scene.begin();
        scene.render(ctx, items, hover);
        if (!extras.hidePet) {
            const fx = careFrame(reaction, time);
            const vacuum = place === 'office' && careFrame(extras.cleaning, time);
            drawCare(ctx, fx, walk.x, walk.y, at, 'back');
            drawCare(ctx, vacuum, walk.x, walk.y, at, 'back');
            blobby(ctx, pet, appearance, time, reaction, P, walk);
            scene.render(ctx, over, hover);
            drawCare(ctx, fx, walk.x, walk.y, at, 'front');
            drawCare(ctx, vacuum, walk.x, walk.y, at, 'front');
            if (activity?.kind === 'water') water(ctx, activity, walk, time);
            if (needs & P.NEED.dirty) at('stink', walk.x - 24, walk.y - 40);
        } else {
            scene.render(ctx, over, hover);
        }
        if (extras.lightsOff || place === 'office' && dark)
            painter(ctx)(dark ? '#070d1b70' : '#070d1b52', Math.floor(view.left), Math.floor(view.top),
                Math.ceil(view.right) - Math.floor(view.left), Math.ceil(view.bottom) - Math.floor(view.top));
    }

    const { hit, box, rank, solid } = interactiveScene;
    return Object.assign(draw, { portrait, decorThumb, prepareDecor, foodSprite, blobby, hit, box, rank, solid });
}
