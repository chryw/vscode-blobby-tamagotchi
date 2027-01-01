const AGENTS = ['rest', 'working', 'waiting'];
const SKIES = {
    dawn: ['#392e4c', '#65435b', '#96655e'], day: ['#243c54', '#3b5a6a', '#638785'],
    dusk: ['#302e50', '#594358', '#a76d58'], night: ['#151e34', '#232d45', '#394358'],
};
const phase = hour => hour >= 5 && hour < 8 ? 'dawn' : hour >= 8 && hour < 17 ? 'day' : hour >= 17 && hour < 20 ? 'dusk' : 'night';

const PLACES = ['office', 'nook', 'lounge', 'greenhouse'];

function sceneFromSave(save, rules, { agents = 'rest', now = new Date() } = {}) {
    const pet = save?.pet;
    const decor = Array.isArray(pet?.decor) ? pet.decor : [];
    const place = PLACES.includes(save?.place) && pet?.sleeping !== true ? save.place : 'office';
    return {
        place,
        agents: AGENTS.includes(agents) ? agents : 'rest', sky: phase(now.getHours()),
        minutes: now.getHours() * 60 + now.getMinutes(), lightsOff: pet?.sleeping === true ||
            (Array.isArray(save?.unlitRooms) && save.unlitRooms.includes(place)),
        curtain: decor[2] === 1 ? 1 : 0, wall: decor[3] === 1 ? 1 : 0, floor: decor[4] === 1 ? 1 : 0,
        clock: decor[5] === 1 ? 1 : 0, plant: decor[6] === 1 ? 1 : 0, rug: [1, 2, 3].includes(decor[1]) ? decor[1] : 0,
        drops: pet && rules ? Math.min(rules.cratesWaiting(pet), 2) : 0,
        messy: (pet?.cache ?? 0) >= 60, notes: Math.min(Array.isArray(save?.readNotes) ? save.readNotes.length : 0, 5),
        rank: pet ? [10, 30, 80, 200].filter(xp => pet.xp >= xp).length : 0,
    };
}

const sceneKey = ({ minutes, place, ...appearance }) => JSON.stringify(appearance);

function ambientLabels(scene) {
    const [activity, icon] = {
        rest: ['Agents idle', 'home'],
        working: ['Agents working', 'pulse'],
        waiting: ['Session needs input', 'bell'],
    }[scene.agents];
    return {
        place: { office: 'Office', nook: 'Library', lounge: 'Lounge', greenhouse: 'Patio' }[scene.place],
        activity, icon, light: scene.lightsOff ? 'Lights off' : 'Lights on',
    };
}

function renderHouse(scene, { motion = true } = {}) {
    if (!AGENTS.includes(scene.agents) || !SKIES[scene.sky]) throw new Error('Unknown room scene.');
    const out = [];
    const rect = (x, y, w, h, fill) => out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`);
    const path = (d, fill) => out.push(`<path d="${d}" fill="${fill}"/>`);
    const group = (attr, draw) => { out.push(`<g ${attr}>`); draw(); out.push('</g>'); };
    const sky = SKIES[scene.sky], wall = scene.wall ? '#30453f' : '#24344a';
    const wood = scene.floor ? ['#463833', '#67504a', '#7c6358'] : ['#443330', '#685042', '#81624b'];
    const books = ['#9a6b58', '#547973', '#807e58', '#5b6b86', '#876172'];

    // 450 × 166 art cells, shown at 2×. Keep the top quiet and the walk plane clear at y=108.
    rect(0, 0, 450, 116, wall);
    group('clip-path="url(#glass)"', () => {
        sky.forEach((color, i) => rect(8, 22 + i * 24, 147, 24, color));
        if (scene.sky === 'night') {
            path('M38 35h7v2h3v8h-3v3h-7v-2h-3v-8h3z', '#b1ad86');
            for (const [x, y] of [[18, 33], [59, 47], [80, 29], [119, 38], [141, 51]]) rect(x, y, 1, 1, '#8396aa');
        }
        group('class="cloud"', () => path('M13 49h19v-3h13v-4h19v4h18v3h13v2H13z', scene.sky === 'day' ? '#789096' : '#525271'));
        path('M8 79h12v-5h14v-6h9v-6h10v-4h12v6h8v6h18v-7h14v-8h14v-4h9v7h13v11h14v25H8z', '#384b56');
        path('M8 92h15v-6h18v-8h9v-4h8v5h15v7h18v-5h12v-6h13v-5h8v4h12v6h19v16H8z', '#293f3e');
        for (let i = 0; i < 13; i++) {
            const x = 11 + i * 11, h = 4 + (i * 7) % 13;
            path(`M${x} 96v-${h - 3}h2v-3h2v3h2v${h - 3}z`, i % 3 ? '#2b4541' : '#40564a');
        }
    });
    path('M8 94V40h3V31h4v-5h8v-3h116v3h8v5h4v9h3v54h-4V40h-4v-8h-8v-4H24v4h-8v8h-4v54z', '#677568');
    for (const x of [32, 63, 96, 128]) rect(x, 28, 2, 68, '#536458');
    rect(9, 56, 143, 2, '#657365');
    rect(4, 94, 157, 3, '#566250'); rect(7, 97, 148, 6, '#3e4d43');

    rect(163, 94, 287, 19, '#263241'); rect(161, 93, 289, 2, '#53616a');
    for (let x = 170; x < 410; x += 31) {
        rect(x, 97, 27, 13, '#374656'); rect(x + 1, 98, 25, 11, '#293744');
    }
    for (let y = 112, row = 0; y < 166; y += 8, row++) {
        rect(0, y, 450, 8, wood[1]); rect(0, y, 450, 1, wood[0]);
        for (let x = (row * 19) % 42; x < 450; x += 42) {
            rect(x, y, 1, 8, wood[0]); rect(x + 3, y + 2, 21 + (x % 9), 1, wood[2]);
            rect(x + 12, y + 5, 9, 1, wood[0]);
        }
    }
    rect(0, 108, 450, 4, wood[0]); rect(0, 108, 450, 1, wood[2]);
    const rug = ['#8c7959', '#617889', '#647d62', '#985e55'][scene.rug];
    path('M209 115h111l11 12H198z', '#483b39');
    path('M211 116h107l9 9H202z', rug);
    path('M216 118h97l4 4H212zm3 1-2 2h96l-2-2z', '#b59b70');

    // Pots in distinct silhouettes; glass, bench and paving stay on separate depth bands.
    const plant = (x, y, size, tone) => group(`transform="translate(${x} ${y}) scale(${size})"`, () => {
        rect(-1, -15, 2, 16, '#648567');
        path('M0-7h-5v-2h-4v-4h4v1h3zm0-5 2-5h3v-3h4v5H6v3zM0-3h4v-3h7v3H8v2H0z', tone);
        path('M-6 0H7v3H5v7h-9V3h-2z', '#9b684f'); rect(-4, 3, 2, 6, '#b98260');
    });
    rect(18, 97, 58, 3, '#827058'); rect(21, 100, 51, 3, wood[0]);
    rect(23, 102, 3, 9, wood[0]); rect(68, 102, 3, 9, wood[0]);
    plant(30, 84, 1.2, '#7a966a'); plant(49, 87, 1, '#658c76'); plant(64, 88, 0.8, '#a2a375');
    plant(120, 93, 1.5, scene.plant ? '#8da977' : '#63957c');
    path('M79 104h13v2h3v4h-19v-4h3z', '#848d77'); rect(84, 102, 4, 3, '#a8a38a');

    rect(164, 40, 5, 68, wood[0]); rect(165, 40, 1, 68, wood[2]);
    rect(180, 55, 68, 43, wood[0]); rect(182, 57, 64, 39, '#262b37');
    for (const y of [74, 94]) {
        rect(180, y, 68, 3, wood[2]); rect(181, y + 2, 65, 1, wood[0]);
        for (let i = 0; i < 10; i++) {
            if (i === 5 || (i > 6 && y === 74 && i - 7 >= scene.notes)) continue;
            const h = 7 + i * 7 % 10, x = 184 + i * 6;
            rect(x, y - h, 4, h, books[(i + y) % books.length]); rect(x, y - h + 2, 4, 1, '#ad9978');
        }
    }
    rect(189, 42, 15, 10, wood[2]); rect(190, 43, 13, 8, '#424453');
    rect(196, 45, 2, 4, books[scene.rank]);
    rect(230, 42, 12, 12, wood[0]); rect(231, 43, 10, 10, scene.clock ? '#91a798' : '#a3a091');
    for (const [len, angle] of [[3, scene.minutes % 720 / 2], [4, scene.minutes % 60 * 6]]) {
        group(`transform="rotate(${angle} 236 48)"`, () => rect(236, 48 - len, 1, len, '#373746'));
    }
    path('M258 86h6v-8h26v8h7v9h-3v12h-4v-4h-25v4h-4V95h-3z', '#3e5360');
    path('M263 88h6v-7h17v7h7v7h-30z', '#687783'); rect(263, 95, 30, 6, '#4d626c');
    path('M271 84h9v2h5v8h-15v-8z', '#9b745d'); rect(271, 91, 13, 1, '#b4876b');
    rect(307, 97, 21, 3, wood[2]); rect(309, 100, 2, 8, wood[0]); rect(324, 100, 2, 8, wood[0]);
    rect(315, 93, 6, 4, '#a28a69'); rect(321, 94, 2, 2, '#a28a69');
    const lamp = scene.agents === 'working' ? '#7facbd' : scene.agents === 'waiting' ? '#e9af68' : '#776e61';
    group('class="lamp"', () => {
        if (scene.agents !== 'rest') path('M314 71h9l14 26h-37z', scene.agents === 'waiting' ? '#8c6d4355' : '#52788e55');
        path('M313 68h10l3 6h-16z', lamp);
    });
    rect(318, 74, 1, 17, '#a58c64'); rect(315, 91, 7, 2, '#a58c64');
    for (let i = 0; i < scene.drops; i++) {
        rect(347 + i * 13, 101, 11, 8, '#9a704a'); rect(351 + i * 13, 101, 2, 8, '#c4a474');
    }
    if (scene.messy) group('class="dust"', () => path('M143 122h3v-2h3v1h2v3h-8zm226-3h3v-2h3v4h-6z', '#a1a09a'));

    // Office threshold touches the right crop; the hall doesn't redraw the office.
    path('M390 109V47h4v-5h6v-3h50v70z', wood[0]);
    path('M395 108V49h4v-5h51v64z', scene.lightsOff ? '#202938' : '#34494a');
    rect(404, 73, 46, 2, '#5d6b60');
    for (const x of [408, 424, 440]) rect(x, 76, 8, 15, '#233b3b');
    rect(399, 51, 5, 48, scene.curtain ? '#54796b' : '#8c5854');
    rect(400, 51, 1, 48, scene.curtain ? '#719382' : '#a36a60');
    if (scene.lightsOff) group('class="nightlight"', () => rect(429, 98, 3, 3, '#89a9ad'));
    else path('M401 109h49v21h-80z', '#c8985544');
    rect(0, 0, 450, 166, 'url(#shade)');
    const style = motion ? `<style>
.cloud{animation:drift 48s steps(24) infinite alternate}
.lamp{animation:breathe 7s steps(8) infinite alternate}
.dust{animation:drift 12s steps(12) infinite alternate}
@keyframes drift{to{transform:translateX(24px)}}
@keyframes breathe{to{opacity:.68}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
</style>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="332" viewBox="0 0 450 166" shape-rendering="crispEdges">${style}
<defs><clipPath id="glass"><path d="M8 94V40h3V31h4v-5h8v-3h116v3h8v5h4v9h3v54z"/></clipPath>
<linearGradient id="fade" x2="0" y2="1"><stop stop-color="#000"/><stop offset=".23" stop-color="#fff"/><stop offset=".76" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
<linearGradient id="shade" x2="0" y2="1"><stop stop-color="#15181d"/><stop offset=".55" stop-color="#15181d" stop-opacity="${scene.lightsOff ? '.55' : '.18'}"/><stop offset="1" stop-color="#15181d" stop-opacity=".18"/></linearGradient>
<mask id="edge"><rect width="450" height="166" fill="url(#fade)"/></mask></defs>
<g mask="url(#edge)" opacity=".83">${out.join('')}</g></svg>\n`;
}

// The chat backdrop is one scene, not a pattern: the room Blobby is in, at the canvas's own scale (1 room pixel per CSS
// pixel), shown once at the bottom of the chat. Wider panels reveal more of the same room instead of enlarging it. Depth
// comes from a low-opacity silhouette around the furniture, with quieter walls behind text and floor behind the composer.
// Agent activity is light in the room: a glow in the product color while agents work, amber while a session waits.
const GLOW = { office: [1094, 396, 120, 70], other: [1024, 470, 220, 90] };

function renderBackdrop(scene, { motion = true, art, palette = { kind: 'dark', base: '#181818', fg: '#cccccc', accent: '#f2c084' } } = {}) {
    if (!AGENTS.includes(scene.agents)) throw new Error('Unknown room scene.');
    if (!art || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(art.href) || !(art.width > 0 && art.height > 0)) {
        throw new Error('The chat background needs a room picture.');
    }
    const { width: W, height: H } = art, light = palette.kind === 'light';
    const waiting = scene.agents === 'waiting', working = scene.agents === 'working';
    const glow = waiting ? (light ? '#b7791f' : '#e9af68') : palette.accent;
    const [gx, gy, rx, ry] = GLOW[scene.place === 'office' ? 'office' : 'other'];
    const active = (working || waiting) && motion;
    const stop = (offset, opacity, color = palette.base) => `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`;
    const style = active ? `<style>
.breathe{animation:breathe ${waiting ? '2.4s' : '4.8s'} ease-in-out infinite alternate}
@keyframes breathe{to{opacity:.4}}
@media(prefers-reduced-motion:reduce){.breathe{animation:none}}
</style>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${style}
<defs><linearGradient id="depth" x2="0" y2="1">${stop(0, 0, '#fff')}${stop(.32, 0, '#fff')}${stop(.66, .36, '#fff')}${stop(1, .19, '#fff')}</linearGradient>
<mask id="room-edge" mask-type="alpha"><rect width="${W}" height="${H}" fill="url(#depth)"/></mask>
<radialGradient id="glow">${stop(0, light ? .22 : .18, glow)}${stop(1, 0, glow)}</radialGradient></defs>
<g mask="url(#room-edge)">
<image href="${art.href}" width="${W}" height="${H}" style="image-rendering:pixelated"/>
${working || waiting ? `<ellipse${active ? ' class="breathe"' : ''} cx="${gx}" cy="${gy}" rx="${rx}" ry="${ry}" fill="url(#glow)"/>\n` : ''}</g>
</svg>\n`;
}
module.exports = { AGENTS, PLACES, phase, sceneFromSave, sceneKey, ambientLabels, renderHouse, renderBackdrop };