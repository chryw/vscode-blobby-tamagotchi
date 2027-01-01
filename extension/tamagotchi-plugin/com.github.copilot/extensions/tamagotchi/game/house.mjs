const win = document.getElementById('window');
const session = document.getElementById('session'), frame = document.getElementById('game');
const caption = document.getElementById('caption');
const view = { agents: 'rest', hour: '', motion: !matchMedia('(prefers-reduced-motion: reduce)').matches, tint: true, house: true };
let stateKey = '', version = 0;

const CAPTIONS = {
    rest: 'Idle: the reading lamp is off. Send Blobby to a room from the canvas, then watch the session background.',
    working: 'An agent is working: the reading lamp glows blue.',
    waiting: 'A session needs input: the lamp turns amber, matching the session list.',
};

// Native base colors (Dark Modern) and the strengths VS Code uses for Tint Window to Match Background.
const SURFACES = { titlebar: ['#181818', 0.12], sidebar: ['#181818', 0.12], session: ['#181818', 0.08], editor: ['#1f1f1f', 0.06], input: ['#313131', 0.1] };
const hex = n => n.toString(16).padStart(2, '0');
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

function toHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, s, l];
}
function toRgb([h, s, l]) {
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return [r, g, b].map(v => Math.round((v + m) * 255));
}

// shortcut: skips VS Code's final contrast-protecting lightness step; fine on Dark Modern, port it before light themes.
async function tintFrom(url) {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: 96, height: 48 });
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, 96, 48);
    const data = ctx.getImageData(0, 0, 96, 48).data;
    let r = 0, g = 0, b = 0, a = 0;
    for (let i = 0; i < data.length; i += 4) { const w = data[i + 3]; r += data[i] * w; g += data[i + 1] * w; b += data[i + 2] * w; a += w; }
    if (!a) return;
    const [h, s] = toHsl([r / a, g / a, b / a]), tint = toRgb([h, Math.min(s, 0.6), 0.5]), alpha = a / (255 * data.length / 4);
    if (url !== svgUrl(false) || !view.house || !view.tint) return;
    for (const [name, [base, strength]] of Object.entries(SURFACES)) {
        const k = strength * alpha;
        win.style.setProperty(`--${name}`, `#${rgb(base).map((v, i) => hex(Math.round(v + (tint[i] - v) * k))).join('')}`);
    }
}

function svgUrl(motion) {
    const q = new URLSearchParams({ agents: view.agents, motion: motion ? '1' : '0', v: version });
    if (view.hour) q.set('hour', view.hour);
    return `/house.svg?${q}`;
}

async function paint() {
    version++;
    // The extension writes a new file name per change, since VS Code does not watch the background file.
    session.style.backgroundImage = view.house ? `url("${svgUrl(view.motion)}")` : 'none';
    for (const name of Object.keys(SURFACES)) win.style.removeProperty(`--${name}`);
    if (view.house && view.tint) {
        try { await tintFrom(svgUrl(false)); }
        catch (error) { console.error('Could not tint the house preview:', error); }
    }
}

async function poll() {
    try {
        const response = await fetch('/state');
        if (!response.ok) throw new Error(`Preview state unavailable (${response.status})`);
        const s = await response.json(), p = s.pet;
        const key = JSON.stringify([p.decor, s.lightsOff ?? p.sleeping, p.cache >= 60, p.crates, p.xp,
            s.readNotes.length, new Date().getHours()]);
        if (key !== stateKey) { stateKey = key; await paint(); }
    } catch (error) { console.error(error); }
    setTimeout(poll, 1000);
}

function press(selector, button) { document.querySelectorAll(selector).forEach(b => b.setAttribute('aria-pressed', b === button)); }
for (const button of document.querySelectorAll('[data-agents]')) button.onclick = () => {
    view.agents = button.dataset.agents;
    press('[data-agents]', button);
    const glyph = { rest: ['○', ''], working: ['◌', 'blue'], waiting: ['◆', 'amber'] }[view.agents];
    const peer = document.getElementById('peer-status');
    peer.textContent = glyph[0]; peer.className = glyph[1];
    caption.textContent = CAPTIONS[view.agents];
    paint();
};
for (const button of document.querySelectorAll('[data-hour]')) button.onclick = () => { view.hour = button.dataset.hour; press('[data-hour]', button); paint(); };
const toggle = (id, key, invert = false, onChange = () => {}) => {
    const button = document.getElementById(id);
    button.setAttribute('aria-pressed', invert ? !view[key] : view[key]);
    button.onclick = () => { view[key] = !view[key]; button.setAttribute('aria-pressed', invert ? !view[key] : view[key]); onChange(); paint(); };
};
toggle('motion', 'motion', true);
toggle('tint', 'tint');
toggle('house', 'house');

for (const button of document.querySelectorAll('[data-place]')) button.onclick = () =>
    fetch('/play', { method: 'POST', headers: { 'content-type': 'application/json', 'x-blobby-game': '1' },
        body: JSON.stringify({ action: 'go', place: button.dataset.place }) })
        .then(() => frame.contentWindow.location.reload());

caption.textContent = CAPTIONS.rest;
poll();
