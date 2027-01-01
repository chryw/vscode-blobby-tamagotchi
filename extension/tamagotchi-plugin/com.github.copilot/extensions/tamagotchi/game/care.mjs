const cues = {
    pet:    { duration: 1100, move: 0,  emote: 4 },
    feed:   { duration: 1100, move: 0,  emote: 2 },
    play:   { duration: 2700, move: 0,  emote: 2 },
    bath:   { duration: 1450, move: 0,  emote: 1 },
    clean:  { duration: 3600, move: 0,  emote: 2 },
    heal:   { duration: 1080, move: 0,  emote: 1 },
    rest:   { duration: 1460, move: 16, emote: 10 },
    wake:   { duration: 880,  move: 0,  emote: 2 },
    squash: { duration: 650,  move: 8,  emote: 15 },
    burp:   { duration: 1100, move: 0,  emote: 2 },
};

const FOODS = ['token', 'cookie', 'chips', 'java', 'pizza'];

// Play routines are toy-agnostic timelines. A routine poses Blobby and the toy over time and names the moments that
// make a sound; `sound` keys are filled in per toy, so a squeaky duck and a bouncy ball share one routine.
const HEAD = -30, APEX = -70, SIDE = 18;
export const ROUTINES = Object.freeze({
    // The toy rolls over, Blobby winds up, bumps it into the air a few times, then catches it on its head.
    keepyUp: Object.freeze({
        roll: 520, windUp: 760, bump: 500, bumps: 3, catch: 2260, duration: 2700,
        cues(toy) {
            return [[0, toy.sounds.roll], ...Array.from({ length: this.bumps }, (_, i) => [this.windUp + i * this.bump, toy.sounds.bump]),
                [this.catch, toy.sounds.catch]];
        },
        pose(elapsed, reduced, from) {
            if (reduced || elapsed >= this.catch) {
                const settle = reduced ? 0 : Math.min(1, (elapsed - this.catch) / 300);
                return { phase: 'catch', ball: [0, HEAD - 2], dy: 0, scaleX: 1 + .1 * Math.sin(settle * Math.PI), scaleY: 1 - .1 * Math.sin(settle * Math.PI) };
            }
            if (elapsed < this.roll) {
                const u = elapsed / this.roll, ease = 1 - (1 - u) ** 2;
                return { phase: 'roll', ball: [from[0] + (SIDE - from[0]) * ease, from[1] * (1 - ease)], spin: Math.floor(elapsed / 70), dy: 0, scaleX: 1, scaleY: 1 };
            }
            if (elapsed < this.windUp) {
                const u = (elapsed - this.roll) / (this.windUp - this.roll);
                return { phase: 'windUp', ball: [SIDE, 0], dy: 0, scaleX: 1 + .14 * u, scaleY: 1 - .16 * u };
            }
            const local = elapsed - this.windUp, i = Math.floor(local / this.bump), u = (local % this.bump) / this.bump;
            const [x0, y0] = i === 0 ? [SIDE, 0] : [(i % 2 ? -4 : 4), HEAD];
            const x1 = i % 2 ? 4 : -4;
            // Blobby springs up on each contact and lands back as the toy reaches its peak.
            const hop = u < .35 ? Math.sin(u / .35 * Math.PI) : 0;
            return { phase: 'bump', bump: i, ball: [x0 + (x1 - x0) * u, y0 + (HEAD - y0) * u - (HEAD - APEX) * 4 * u * (1 - u)],
                spin: Math.floor(local / 90), dy: -6 * hop, scaleX: u < .08 ? 1.1 : 1 - .06 * hop, scaleY: u < .08 ? .9 : 1 + .08 * hop };
        },
    }),
});
// The keepy-up timings, kept as the default routine's public shape.
export const PLAY = ROUTINES.keepyUp;

// Every toy Blobby can own, in Room > Toy order. A new toy is one entry here plus its sprite: name it, size it, pick a
// routine and the sounds its moments make. `half` is half the sprite width, used to center it on its path.
export const TOYS = Object.freeze([
    Object.freeze({ id: 'duck', name: 'duck', half: 10, routine: 'keepyUp', sounds: { roll: 'roll', bump: 'squeak', catch: 'catch' } }),
    Object.freeze({ id: 'ball', name: 'ball', half: 8, routine: 'keepyUp', sounds: { roll: 'roll', bump: 'bounce', catch: 'catch' } }),
]);
export const toyFor = index => TOYS[index] ?? TOYS[0];
const toyById = id => TOYS.find(toy => toy.id === id) ?? TOYS[0];

// The sounds a play routine makes, as [ms after the start, cue], for the toy being played with.
export const playCues = id => {
    const toy = toyById(id);
    return ROUTINES[toy.routine].cues(toy);
};

// The robot vacuum's dock in the office's front corner, as the top-left of the parked vacuum, in room pixels.
export const DOCK = Object.freeze([8, 298]);
// Clean drives the vacuum off its dock, along the open floor between the rug and the beanbag, and back, so it never
// crosses the rug, the beanbag or Blobby. `path` is the vacuum's top-left at each turn; `dust` lies along the lane.
export const CLEAN_LANE = Object.freeze({ path: [DOCK, [8, 248], [170, 248], [8, 248], DOCK],
    dust: [[50, 256], [96, 258], [140, 254], [188, 257]] });

// Where along a lane the vacuum is after `distance` px, and how far it has to go before its front reaches x.
function along(path, distance) {
    let left = distance;
    for (let i = 1; i < path.length; i++) {
        const [x0, y0] = path[i - 1], [x1, y1] = path[i], length = Math.hypot(x1 - x0, y1 - y0);
        if (left <= length || i === path.length - 1) {
            const u = length ? Math.min(1, left / length) : 1;
            return { at: [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u], dir: Math.sign(x1 - x0) || 0 };
        }
        left -= length;
    }
}
function reach(path, x) {
    let distance = 0;
    for (let i = 1; i < path.length; i++) {
        const [x0, y0] = path[i - 1], [x1, y1] = path[i], length = Math.hypot(x1 - x0, y1 - y0);
        if (y0 === y1 && x1 > x0 && x <= x1 + ROOMBA_W) return distance + Math.max(0, x - ROOMBA_W - x0);
        distance += length;
    }
    return 0;
}
const laneLength = path => path.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - path[i][0], y - path[i][1]), 0);

// `toy` is a toy id and `from` is where it starts, relative to Blobby, so Play begins by rolling it over. Feed's
// `from` is where the food is served from. `lane` is Clean's route, and `inTub` means the room has its own tub.
export function startCare(kind, time, reduced, { food, toy, from, lane, inTub } = {}) {
    if (!Object.hasOwn(cues, kind)) return;
    const played = toyById(toy);
    const duration = kind === 'play' ? ROUTINES[played.routine].duration : cues[kind].duration;
    return { kind, start: time, until: time + duration, reduced, food: FOODS[food] ?? 'token',
        toy: played.id, from: Array.isArray(from) ? from : kind === 'feed' || kind === 'burp' ? [-42, -35] : [64, 0],
        lane: lane ?? CLEAN_LANE, inTub: inTub === true };
}

export function careFrame(reaction, time) {
    if (!reaction || time >= reaction.until) return;
    const { kind, start, until, reduced, food, toy, from, lane, inTub } = reaction;
    const spriteTime = reduced ? 0 : Math.max(0, time - start);
    const progress = reduced ? .55 : spriteTime / (until - start);
    const pulse = reduced ? 0 : Math.sin(progress * Math.PI);
    const { move, emote } = cues[kind];
    if (kind === 'play') {
        const played = toyById(toy);
        const pose = ROUTINES[played.routine].pose(spriteTime, reduced, from);
        return { kind, move, emote: pose.phase === 'windUp' ? 15 : emote, progress, spriteTime, toy: played.id, half: played.half,
            play: pose, dy: pose.dy, scaleX: pose.scaleX, scaleY: pose.scaleY };
    }
    if (kind === 'clean') {
        // Dust is gone once the vacuum's front has reached it on the way out.
        const travelled = laneLength(lane.path) * progress, { at, dir } = along(lane.path, travelled);
        return { kind, move, emote, progress, spriteTime, lane, vacuum: at.map(Math.round), dir,
            swept: x => travelled >= reach(lane.path, x), dy: 0, scaleX: 1, scaleY: 1 };
    }
    return {
        kind, move, emote, progress, spriteTime, food, from, inTub,
        dy: 0,
        scaleX: kind === 'pet' ? 1 + .14 * pulse : 1,
        scaleY: kind === 'pet' ? 1 - .13 * pulse : 1,
    };
}

// A robot vacuum about as wide as Blobby, in a three-quarter view: a pale lid with a center button, a dark bumper,
// wheels and a side brush.
export const ROOMBA = [
    ['#dfe4ea', 10, 0, 20, 1], ['#c9cfd6', 5, 1, 30, 1], ['#c9cfd6', 2, 2, 36, 2], ['#eef2f5', 8, 2, 12, 1],
    ['#b4bbc4', 1, 4, 38, 3], ['#8b939e', 15, 2, 10, 3], ['#a3abb5', 17, 3, 6, 1], ['#8b939e', 0, 7, 40, 1],
    ['#4a515b', 0, 8, 40, 3], ['#2a2f36', 1, 11, 38, 2], ['#15181d', 3, 13, 34, 1], ['#0e1014', 6, 13, 6, 1], ['#0e1014', 28, 13, 6, 1]];
const ROOMBA_W = 40, ROOMBA_H = 14;

// The vacuum at its top-left (rx, ry); `t` animates the light and brush, and `dir` puts the brush on its leading side.
export function drawVacuum(ctx, rx, ry, t, dir) {
    const pixel = (x, y, w, h) => ctx.fillRect(Math.round(x), Math.round(y), w, h);
    const front = dir < 0 ? rx : rx + ROOMBA_W;
    ctx.fillStyle = '#0b0e1430';
    pixel(rx + 2, ry + ROOMBA_H, ROOMBA_W - 4, 1);
    for (const [color, dx, dy, w, h] of ROOMBA) { ctx.fillStyle = color; pixel(rx + dx, ry + dy, w, h); }
    ctx.fillStyle = Math.floor(t * 10) % 2 ? '#3ac7ff' : '#1d6f8f';
    pixel(rx + 28, ry + 5, 3, 1);
    // The side brush spins between two poses.
    ctx.fillStyle = '#e3d7a8';
    if (Math.floor(t * 24) % 2) { pixel(front - 2, ry + 12, 5, 1); pixel(front, ry + 10, 1, 4); }
    else { pixel(front - 1, ry + 10, 1, 1); pixel(front + 1, ry + 13, 1, 1); pixel(front - 2, ry + 13, 1, 1); pixel(front + 1, ry + 10, 1, 1); }
}

function vacuum(ctx, fx) {
    const { vacuum: [rx, ry], lane, progress: t } = fx;
    const pixel = (x, y, w, h) => ctx.fillRect(Math.round(x), Math.round(y), w, h);
    // Dust waits on the lane until the vacuum's front reaches it; a glint marks where it was.
    for (const [dx, dy] of lane.dust) {
        if (!fx.swept(dx)) {
            ctx.fillStyle = '#8d857a';
            pixel(dx, dy, 6, 2); pixel(dx + 2, dy - 1, 3, 1); pixel(dx + 7, dy + 1, 2, 1);
            ctx.fillStyle = '#b3aa9c';
            pixel(dx + 1, dy, 2, 1);
        } else if (dx >= rx - 16) {
            ctx.fillStyle = '#e3f6eb';
            pixel(dx + 2, dy - 3, 3, 1); pixel(dx + 3, dy - 4, 1, 3);
        }
    }
    drawVacuum(ctx, rx, ry, t, fx.dir);
}

export function drawCare(ctx, fx, x, y, at, layer) {
    if (!fx) return;
    const { kind, progress: t } = fx;
    // The vacuum keeps to its lane: behind Blobby when the lane is further back, in front when it is nearer.
    if (kind === 'clean') {
        if ((fx.vacuum[1] + ROOMBA_H <= y) === (layer === 'back')) vacuum(ctx, fx);
        return;
    }
    if (layer === 'back') {
        if (kind === 'bath') at('foam', x - 32, y - 27);
        if (kind === 'play') {
            // The toy's shadow stays on the floor and shrinks as the toy rises.
            const [bx, by] = fx.play.ball, w = Math.max(4, 12 + Math.round(by / 6));
            ctx.fillStyle = '#0b0e1440';
            ctx.fillRect(x + Math.round(bx - w / 2), y + 1, w, 2);
        }
        return;
    }

    const stamp = (name, dx, dy) => at(name, x + Math.round(dx), y + Math.round(dy));
    const pixel = (dx, dy, w, h) => ctx.fillRect(x + Math.round(dx), y + Math.round(dy), w, h);
    const twinkle = (dx, dy, size = 5) => {
        const half = Math.floor(size / 2);
        pixel(dx - half, dy, size, 1);
        pixel(dx, dy - half, 1, size);
    };
    const scatter = (color, count, rise, mark) => {
        ctx.fillStyle = color;
        for (let i = 0; i < count; i++) {
            const dx = (i % 2 ? 1 : -1) * (18 + i * 3 + t * 9);
            mark(dx, -28 - (i % 3) * 7 - t * rise);
        }
    };
    switch (kind) {
        case 'pet':
            stamp('heart', -35 - 8 * t, -36 - 19 * t);
            stamp('heart', 18 + 7 * t, -48 - 19 * t);
            break;
        case 'feed': case 'burp': {
            // The food comes over from where it was served, then crumbs of it fall away.
            const [fx0, fy0] = fx.from, u = Math.min(1, t / .45), ease = 1 - (1 - u) ** 2;
            if (t < .45) stamp(fx.food, fx0 + (-14 - fx0) * ease, fy0 + (-34 - fy0) * ease - 6 * Math.sin(u * Math.PI));
            else scatter('#edb766', 4, 5, (dx, dy) => pixel(dx * .6, dy + 17, 2, 2));
            break;
        }
        case 'play': {
            const { phase, ball: [bx, by], spin = 0 } = fx.play;
            // A rolling or spinning toy wobbles a pixel, so it reads as moving rather than sliding.
            const wobble = phase === 'roll' || phase === 'bump' ? spin % 2 : 0;
            stamp(fx.toy, bx - fx.half, by - 16 - wobble);
            if (phase === 'bump' && fx.play.dy < -1) {
                ctx.fillStyle = '#f8df86';
                twinkle(-12, -34, 5);
                twinkle(12, -34, 5);
            }
            if (phase === 'roll') {
                ctx.fillStyle = '#c9b58a';
                for (let i = 1; i <= 2; i++) pixel(bx + i * 5 * Math.sign(fx.play.ball[0] - 18 || 1), -2 - i, 2, 1);
            }
            if (phase === 'catch') scatter('#f8df86', 5, 14, (dx, dy) => twinkle(dx, dy - 6, 5));
            break;
        }
        case 'bath':
            // In the Lounge Blobby sits in the room's own tub; the portable tub is only for places without one.
            if (!fx.inTub) at('tub', x - 32, y - 15);
            scatter('#b1e6f4', 5, 18, (dx, dy) => pixel(dx, dy, 2, 2));
            break;
        case 'heal':
            scatter('#9df1b9', 3, 17, (dx, dy) => {
                pixel(dx - 3, dy, 8, 2);
                pixel(dx, dy - 3, 2, 8);
            });
            break;
        case 'rest':
            ctx.fillStyle = '#c4bcf1';
            for (let i = 0; i < 2; i++) {
                const dx = 13 + i * 10 + t * 7, dy = -35 - i * 10 - t * 11;
                pixel(dx, dy, 5, 1);
                for (let j = 1; j < 4; j++) pixel(dx + 4 - j, dy + j, 1, 1);
                pixel(dx, dy + 4, 5, 1);
            }
            break;
        case 'wake':
            scatter('#ffdb96', 4, 11, (dx, dy) => pixel(dx, dy, 2, 5));
            break;
        case 'squash':
            scatter('#e8c68b', 5, 6, (dx, dy) => pixel(dx, dy + 26, 3, 2));
            break;
    }
}

// Soft chip sounds for a cosy room rather than an arcade: rounded triangle tones and quiet noise for textures such as
// crunching, pouring, splashing and footsteps. No square-wave leads, fanfares or impacts. Each step is
// [voice, from Hz, to Hz, ms, volume]; `rest` is silence.
const tri = (from, to, ms, volume = 1) => ['triangle', from, to, ms, volume];
const noise = (from, to, ms, volume = 1) => ['noise', from, to, ms, volume];
const rest = ms => ['rest', 0, 0, ms, 0];
export const SFX = Object.freeze({
    pet:    [tri(330, 392, 70, .7), tri(392, 349, 60, .6), rest(30), tri(784, 880, 60, .5)],         // a content coo, then a chirp
    feed:   [noise(2400, 1800, 40, .35), rest(70), noise(2200, 1600, 40, .35), rest(70), noise(2000, 1500, 40, .3), rest(40),
        tri(392, 247, 110, .7)],                                                                         // munch, munch, munch, gulp
    coffee: [noise(1100, 900, 220, .25), rest(40), tri(294, 349, 90, .6), tri(349, 330, 80, .5)],    // pour, then a contented sip
    burp:   [noise(2200, 1600, 40, .35), rest(60), tri(165, 110, 240, .8), noise(700, 500, 40, .2)],  // one nibble, then a burp
    roll:   [noise(420, 360, 140, .25), rest(20), noise(380, 330, 140, .22), rest(20), noise(350, 300, 120, .2)], // a toy rolls over
    squeak: [tri(988, 1319, 55, .6), tri(1319, 1047, 45, .5)],                                        // the rubber duck squeaks
    bounce: [tri(220, 440, 45, .7), tri(440, 392, 35, .5)],                                           // a soft rubber bop
    catch:  [tri(523, 523, 60, .5), tri(659, 659, 60, .5), tri(784, 880, 140, .5)],                   // caught it
    bath:   [noise(1600, 700, 140, .3), rest(20), tri(523, 784, 40, .5), rest(30), tri(587, 880, 40, .5), rest(30),
        tri(659, 988, 50, .5)],                                                                          // splash, bubbles rise
    clean:  [tri(880, 880, 40, .45), rest(30), noise(500, 650, 300, .2), rest(20), tri(1047, 1047, 40, .45)], // beep, whirr, beep
    heal:   [tri(392, 392, 60, .5), tri(523, 523, 60, .5), tri(659, 784, 140, .5)],                   // a gentle get-well chime
    rest:   [noise(3200, 3200, 10, .3), rest(30), tri(523, 262, 320, .6)],                            // switch click, wind down
    wake:   [noise(3200, 3200, 10, .3), rest(30), tri(262, 523, 220, .6)],                            // switch click, wind up
    squash: [tri(330, 196, 80, .6), noise(900, 600, 50, .2)],                                         // a soft boop as the bug is shooed
    water:  [noise(1200, 1000, 300, .25), tri(988, 988, 25, .5), rest(40), tri(880, 880, 25, .5)],   // pour, then drips
    work:   [noise(6000, 6000, 14, .45), rest(45), noise(5200, 5200, 14, .45), rest(35), noise(6200, 6200, 14, .45), rest(55),
        noise(5600, 5600, 14, .45), rest(40), noise(6000, 6000, 14, .45), rest(30), tri(1047, 1047, 30, .5)], // typing, enter
    read:   [noise(2600, 5200, 80, .4), rest(20), tri(660, 784, 60, .6)],                             // page turn
    sit:    [noise(1200, 500, 110, .4), tri(196, 150, 90, .6)],                                       // cushion poof
    travel: [noise(900, 900, 18, .35), rest(110), noise(800, 800, 18, .35), rest(110), noise(900, 900, 18, .35), rest(40),
        tri(523, 659, 70, .45)],                                                                         // footsteps, a door chime
    drop:   [noise(700, 400, 90, .3), rest(30), tri(659, 659, 50, .5), tri(784, 784, 50, .5), tri(1047, 1047, 100, .5)], // the lid creaks, a sparkle
    earn:   [tri(587, 587, 50, .45), tri(880, 880, 50, .45), tri(1175, 1175, 90, .4)],                // real work paid off
    equip:  [noise(3000, 1800, 60, .3), tri(660, 990, 80, .6)],                                       // swish into place
    decor:  [tri(147, 110, 70, .8), rest(25), tri(523, 523, 50, .5)],                                 // set down, settle
    toggle: [tri(880, 880, 16, .5), rest(25), tri(660, 660, 16, .5)],                                 // UI click
    nope:   [tri(150, 140, 90, .6), rest(30), tri(140, 130, 130, .6)],                                // a soft "uh-uh"
});
const RATE = 22050, PEAK = 22;

// A tiny 8-bit WAV per cue. Media elements either start on the click or fail at once; unlike a Web Audio clock that a
// host suspends, they never hold notes back to release later when the window regains focus.
export function sfxWav(steps) {
    const total = steps.reduce((sum, [, , , ms]) => sum + Math.round(ms / 1000 * RATE), 0) + Math.round(.01 * RATE);
    const bytes = new Uint8Array(44 + total), view = new DataView(bytes.buffer);
    const text = (at, value) => [...value].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
    text(0, 'RIFF'); view.setUint32(4, 36 + total, true); text(8, 'WAVEfmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, RATE, true); view.setUint32(28, RATE, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
    text(36, 'data'); view.setUint32(40, total, true);
    bytes.fill(128, 44);
    let at = 44, lfsr = 1;
    for (const [voice, from, to, ms, volume, duty = .5] of steps) {
        const count = Math.round(ms / 1000 * RATE);
        let phase = 0, bit = 1, clock = 0;
        for (let i = 0; i < count; i++) {
            const t = i / count, f = from + (to - from) * t;
            const envelope = Math.min(1, i / (.004 * RATE)) * (voice === 'square' && ms > 150 ? 1 - t * .6 : 1 - t);
            phase = (phase + f / RATE) % 1;
            let wave = 0;
            if (voice === 'square') wave = phase < duty ? 1 : -1;
            else if (voice === 'triangle') wave = 4 * Math.abs(phase - .5) - 1;
            else if (voice === 'noise') {
                // A 15-bit LFSR clocked at the step's rate, as on the NES noise channel.
                clock += f / RATE;
                while (clock >= 1) { clock--; bit = ((lfsr ^ (lfsr >> 1)) & 1); lfsr = (lfsr >> 1) | (bit << 14); }
                wave = lfsr & 1 ? 1 : -1;
            }
            bytes[at + i] = 128 + Math.round(wave * envelope * volume * PEAK);
        }
        at += count;
    }
    return bytes;
}

const notesFor = kind => SFX[kind];
export const CUES = SFX;

export function createCareSound(scope = globalThis) {
    let enabled = false, active, generation = 0;
    const urls = new Map();
    function cancel() {
        generation++;
        if (active) {
            active.pause();
            active = undefined;
        }
    }
    function url(kind) {
        if (!urls.has(kind)) urls.set(kind, scope.URL.createObjectURL(new scope.Blob([sfxWav(notesFor(kind))], { type: 'audio/wav' })));
        return urls.get(kind);
    }
    return {
        get enabled() { return enabled; },
        cancel,
        setEnabled(value) {
            enabled = value === true;
            if (!enabled) cancel();
        },
        // Called synchronously from the click, so playback after the server reply still counts as user-initiated.
        prepare(action, enabling = false) {
            if ((!enabled && !enabling) || action === 'visit' || !scope.Audio) return;
            return generation;
        },
        play(kind, gesture, blocked) {
            if (!enabled || gesture !== generation || !notesFor(kind) || !scope.Audio) return false;
            cancel();
            try {
                const clip = new scope.Audio(url(kind));
                clip.volume = .6;
                active = clip;
                clip.addEventListener?.('ended', () => { if (active === clip) active = undefined; });
                clip.play()?.catch?.(error => {
                    if (active === clip) active = undefined;
                    scope.console?.warn('Blobby sound was blocked.', error);
                    blocked?.();
                });
                generation = gesture + 1;
                return true;
            } catch (error) {
                scope.console?.warn('Blobby sound is unavailable.', error);
                return false;
            }
        },
    };
}
