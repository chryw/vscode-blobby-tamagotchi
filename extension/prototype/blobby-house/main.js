// @ts-check
// Blobby's house at night: the Agents chat background. Built for VS Code's 'bottom' layout at 4x (2400x1560). The middle
// 150 px column sits behind messages, so what must read lives in the gutters: the window, chair and lamp on the left, the
// fireplace, portrait and cat on the right, the hall door, bookcase and agent desk past them. Taller panels show the beams
// and high shelves. Only light and small things move: fire, snow beyond the glass, tea steam, the cat's tail, the cursor.
import { createApp, setFrame, setStyle, layerStack, bakeScene, buildPalette, registerPalette, hexToLinear, rampFrom, hash2, Z,
  shapeRect, shapePoly, shapeEllipse, formBevel, formRelief, formRound, formPlane, patternOf, paintSurface, createWind, createLife,
  paintTree } from './engine/pixelcore.js';
import { PALETTE } from './palette.js';
import { createLobes } from './engine/lobes.js'; import { rise } from './engine/lobes/rise.js'; import { veil } from './engine/lobes/veil.js'; import { tongues } from './engine/lobes/tongues.js';

const W = 600, H = 390, T = 12, SEED = 5;
setFrame(W, H); setStyle({ seed: SEED });
const WALL = rampFrom([0x161b26, 0x232b3a, 0x323c4e, 0x465166], 7), PANEL = rampFrom([0x14201f, 0x223434, 0x33494a, 0x4b6463], 7);
const WOOD = rampFrom([0x170f10, 0x34231f, 0x5a3e30, 0x8a6446, 0xb88d62], 9), BRICK = rampFrom([0x1c1214, 0x3e2a2a, 0x6a4038, 0x9a6050], 8);
const STONE = rampFrom([0x1a1a20, 0x34343c, 0x5a5a62, 0x8a8a90], 7), CLOTH = rampFrom([0x1a1420, 0x3a2a3a, 0x5e3e4e, 0x8a5a66], 7);
const SEAT = rampFrom([0x141c20, 0x26363a, 0x3e5654, 0x64807a], 7), LEAF = rampFrom([0x0e1a14, 0x1e3a2a, 0x36603e, 0x5e8a56], 7);
const NIGHT = rampFrom([0x0c1228, 0x1a2444, 0x34406a, 0x6878a4, 0xc8d4ec], 9), SNOW = rampFrom([0x5c6a8c, 0x9aa8c8, 0xe4ecf8], 5);
const FIRE = [0x8c3020, 0xd06038, 0xf8a050, 0xffd890, 0xfff4d0], PAPER = rampFrom([0x7a4422, 0xd08848, 0xf8c880, 0xfff0d0], 6);
const MINT = rampFrom([0x1e5a48, 0x3e9a7a, 0x6cd0aa, 0xb4f0d4], 6), FUR = rampFrom([0x101014, 0x26262e, 0x44444e, 0x6c6c78], 6);
const SCREEN = rampFrom([0x0c1c22, 0x1e4048, 0x4a8a88, 0xa4e0d0], 6), MIST = rampFrom([0x8a90a0, 0xc8ccd8, 0xf0f0f4], 4);
registerPalette('house', PALETTE);
const stack = layerStack({ planes: 1, near: 0, haze: { color: 0x2a3450, from: 0.3, to: 0.3, daylight: false } });

const FLOOR = 330, WIN = [150, 214, 62, 78], HEARTH = [384, 270, 64, 60], LAMP = [226, 254], TEA = [210, 306], DESK = [470, 290];
const point = (/** @type {number[]} */ at, /** @type {number} */ r, /** @type {number} */ c, i = 1, extra = {}) => ({ x: at[0], y: at[1], radius: r, color: hexToLinear(c), intensity: i, kind: 'point', ...extra });
const LIGHTS = [point([LAMP[0], LAMP[1] + 4], 140, 0xffc27a, 0.9), point([WIN[0] + 31, WIN[1] + 40], 110, 0x8ea6ff, 0.35, { soft: true }),
  point([516, 278], 40, 0x7ad0c0, 0.35), point([36, 262], 60, 0xffb468, 0.45)];

/** @param {any} app */
const scene = (app) => {
  const wind = createWind({ x: 4, gust: 3, seed: SEED, loop: T }), life = createLife({ wind, view: [W, H], seed: SEED, loop: T, layers: stack });
  const fireLight = { ...point([HEARTH[0] + 32, HEARTH[1] + 46], 170, 0xff9a50, 1.2) };
  life.add(createLobes({ moves: rise({ from: [HEARTH[0] + 32, HEARTH[1] + 54], w: 26, len: 22, speed: 20 }), look: tongues(), colors: FIRE }));
  life.add(createLobes({ moves: rise({ from: [TEA[0], TEA[1] - 1], len: 12, speed: 4, size: [1, 1, 2], sway: 1 }), look: veil({ ramp: 'MIST', alphas: [0.12, 0.22, 0.32] }), colors: MIST.slice(1, 4) }));
  let tick = 0;
  return {
    camera: { x: 0, y: 0 },
    enter() {
      const put = (/** @type {any} */ L, /** @type {any} */ s, /** @type {any} */ form, /** @type {number[]} */ ramp, /** @type {number} */ body, /** @type {string} */ kind, z = Z.SURFACE, cell = 6, wear = 0.15) =>
        paintSurface(L, s, form, { ramp, body, pattern: patternOf(kind, { cell, seed: 3 }), wear, seed: 3 }, { z });
      const box = (/** @type {any} */ L, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {number[]} */ ramp, /** @type {number} */ body, kind = 'grain', z = Z.PROP, bevel = 2, cell = 5) => {
        const s = shapeRect(x, y, w, h); put(L, s, formBevel(s, { width: bevel }), ramp, body, kind, z, cell);
      };
      const baked = bakeScene({ seed: SEED, view: [W, H], size: [W, H], layers: stack.layers, stages: [{ name: 'all', paint(/** @type {any} */ { layers: L }) {
        // Beyond the glass: snowy garden under the moon, on its own plane so snow falls only there.
        const out = L.bg1;
        out.brush({ z: 0.66, occ: 0 }).rect(0, 0, W, 300, NIGHT[2]).rect(0, 120, W, 180, NIGHT[3]);
        const yard = shapeRect(0, 280, W, 40); put(out, yard, formPlane({ origin: [300, 280], pitch: 75 }), SNOW, 2, 'none', 0.66);
        for (const [x, h] of [[150, 34], [168, 24], [190, 40], [208, 28], [30, 30]]) paintTree(out, { x, y: 284, h, kind: 'spruce', ramp: rampFrom([0x0e1622, 0x1c2a3a, 0x34485a], 5), snow: SNOW, snowy: 0.7, detail: 0.5, seed: x });
        out.brush({ z: 0.66, emis: 60 }).disc(196, 226, 5, SNOW[4]);
        // The room: wall, wainscot, floor. Holes are left where the window and the hall door open.
        const S = L.surface, wall = shapePoly([[0, 0], [W, 0], [W, FLOOR], [0, FLOOR]]);
        S.brush({ z: Z.WALL, occ: 0 });
        put(S, wall, formPlane({ origin: [300, 0], pitch: 0 }), WALL, 3, 'none', Z.WALL, 14, 0.04);
        S.brush({ z: Z.WALL - 0.001 }); for (let x = 9; x < W; x += 18) S.rect(x, 8, 1, FLOOR - 62, WALL[2]);
        box(S, 0, FLOOR - 52, W, 52, PANEL, 3, 'none', Z.WALL - 0.002, 2, 12);
        for (let x = 4; x < W - 20; x += 34) box(S, x, FLOOR - 46, 28, 38, PANEL, 2, 'none', Z.WALL - 0.003, 2);
        box(S, 0, FLOOR - 54, W, 4, WOOD, 4, 'grain', Z.WALL - 0.004, 1);
        box(S, 0, FLOOR - 4, W, 4, WOOD, 2, 'grain', Z.WALL - 0.004, 1);
        const floor = shapeRect(0, FLOOR, W, H - FLOOR); put(S, floor, formPlane({ origin: [300, FLOOR], pitch: 70 }), WOOD, 3, 'boards', Z.WALL, 6);
        for (const x of [60, 200, 340, 480]) box(S, x, 0, 18, 16, WOOD, 2, 'grain', Z.WALL - 0.006, 2);
        box(S, 0, 0, W, 6, WOOD, 1, 'grain', Z.WALL - 0.005, 1);
        for (let y = WIN[1]; y < WIN[1] + WIN[3]; y++) for (let x = WIN[0]; x < WIN[0] + WIN[2]; x++) S.erase(x, y);
        // Hall door, far left: warm light beyond.
        box(S, 8, 232, 6, 98, WOOD, 3); box(S, 58, 232, 6, 98, WOOD, 3); box(S, 8, 226, 56, 8, WOOD, 3);
        S.brush({ z: Z.WALL - 0.001, occ: 0 }).rect(14, 234, 44, 96, WALL[1]).rect(14, 300, 44, 30, WOOD[2]);
        box(S, 30, 250, 14, 18, WOOD, 3, 'grain', Z.WALL - 0.002, 1);
        S.brush({ z: Z.WALL - 0.003 }).rect(33, 253, 8, 12, NIGHT[1]);
        const leaf = shapePoly([[58, 234], [68, 240], [68, 334], [58, 330]]); put(S, leaf, formPlane({ origin: [63, 234], pitch: 0 }), WOOD, 3, 'grain', Z.PROP - 0.004, 4);
        // Bookcase.
        box(S, 76, 210, 62, 120, WOOD, 3, 'grain', Z.PROP, 3);
        for (const y of [238, 266, 294, 322]) {
          box(S, 80, y, 54, 3, WOOD, 4, 'grain', Z.PROP - 0.004, 1);
          for (let x = 82, i = 0; x < 130; i++) { const w = 3 + Math.round(3 * hash2(i, y, 1)), h = 14 + Math.round(9 * hash2(i, y, 2)); if (hash2(i, y, 3) > 0.12) box(S, x, y - h, w, h, [CLOTH, SEAT, BRICK, LEAF][i % 4], 3, 'none', Z.PROP - 0.006, 1); x += w + 1; }
        }
        // Window: frame, mullions, sill and curtains.
        const [wx, wy, ww, wh] = WIN;
        box(S, wx - 5, wy - 5, ww + 10, 5, WOOD, 3); box(S, wx - 5, wy + wh, ww + 10, 5, WOOD, 4); box(S, wx - 5, wy, 5, wh, WOOD, 3); box(S, wx + ww, wy, 5, wh, WOOD, 3);
        box(S, wx + ww / 2 - 1, wy, 3, wh, WOOD, 3, 'grain', Z.PROP, 1); box(S, wx, wy + wh / 2 - 1, ww, 3, WOOD, 3, 'grain', Z.PROP, 1);
        box(S, wx - 9, wy + wh + 4, ww + 18, 4, WOOD, 4, 'grain', Z.PROP - 0.002, 1);
        for (const x of [wx - 15, wx + ww + 3]) { const c = shapePoly([[x, wy - 9], [x + 12, wy - 9], [x + 10, wy + wh + 14], [x + 2, wy + wh + 14]]); put(S, c, formRound({ box: [x, wy - 9, 12, wh + 23], of: 'cylinder' }), CLOTH, 3, 'streaks', Z.PROP - 0.01, 3); }
        box(S, wx - 18, wy - 12, ww + 36, 3, WOOD, 2, 'grain', Z.PROP - 0.012, 1);
        // Armchair, side table with tea, floor lamp.
        const back = shapePoly([[150, 330], [152, 282], [160, 274], [190, 274], [198, 282], [198, 330]]); put(S, back, formRelief({ shape: back, round: 6, seed: 2 }), SEAT, 3, 'none', Z.PROP - 0.02, 3);
        box(S, 144, 300, 60, 18, SEAT, 3, 'none', Z.PROP - 0.03, 3, 3); box(S, 142, 292, 10, 28, SEAT, 3, 'none', Z.PROP - 0.035, 3, 3); box(S, 196, 292, 10, 28, SEAT, 3, 'none', Z.PROP - 0.035, 3, 3);
        for (const x of [146, 198]) box(S, x, 318, 4, 12, WOOD, 2, 'grain', Z.PROP - 0.03, 1);
        box(S, 204, 312, 18, 3, WOOD, 4, 'grain', Z.PROP - 0.04, 1); box(S, 211, 315, 4, 15, WOOD, 3, 'grain', Z.PROP - 0.04, 1);
        box(S, TEA[0] - 3, TEA[1], 7, 6, STONE, 5, 'none', Z.PROP - 0.045, 1);
        box(S, LAMP[0] - 1, LAMP[1] + 10, 3, 66, WOOD, 3, 'grain', Z.PROP - 0.05, 1); box(S, LAMP[0] - 6, 326, 13, 4, WOOD, 2, 'grain', Z.PROP - 0.05, 1);
        const shade = shapePoly([[LAMP[0] - 7, LAMP[1] - 6], [LAMP[0] + 7, LAMP[1] - 6], [LAMP[0] + 11, LAMP[1] + 10], [LAMP[0] - 11, LAMP[1] + 10]]);
        paintSurface(S, shade, formRound({ box: [LAMP[0] - 11, LAMP[1] - 6, 22, 16], of: 'cylinder' }), { ramp: PAPER, body: 3, emis: 100 }, { z: Z.PROP - 0.055 });
        // Rug in the quiet middle.
        const rug = shapePoly([[236, 340], [364, 340], [384, 368], [216, 368]]); put(S, rug, formPlane({ origin: [300, 340], pitch: 75 }), CLOTH, 3, 'weave', Z.WALL - 0.008, 4);
        // Fireplace: brick breast to the beams, stone hearth, mantel with Blobby's portrait.
        const [fx, fy, fw, fh] = HEARTH;
        box(S, fx + 8, 6, fw - 16, fy, BRICK, 3, 'courses', Z.WALL - 0.01, 2, 4);
        box(S, fx, fy, fw, fh, BRICK, 3, 'courses', Z.PROP, 2, 4);
        S.brush({ z: Z.PROP - 0.001, occ: 0 }).rect(fx + 14, fy + 24, fw - 28, fh - 24, 0x120c0c);
        box(S, fx - 6, fy - 6, fw + 12, 6, WOOD, 4, 'grain', Z.PROP - 0.01, 2);
        box(S, fx - 8, FLOOR, fw + 16, 6, STONE, 4, 'none', Z.PROP - 0.01, 2);
        box(S, fx + 20, fy + 50, fw - 40, 4, WOOD, 2, 'grain', Z.PROP - 0.012, 1);
        box(S, fx + 18, fy - 30, 28, 24, WOOD, 3, 'grain', Z.PROP - 0.012, 2);
        S.brush({ z: Z.PROP - 0.013 }).rect(fx + 21, fy - 27, 22, 18, NIGHT[1]);
        const blob = shapeEllipse(fx + 32, fy - 14, 7, 6); put(S, blob, formRound({ box: [fx + 25, fy - 20, 14, 12], of: 'sphere' }), MINT, 3, 'none', Z.PROP - 0.014);
        S.brush({ z: Z.PROP - 0.015 }).rect(fx + 29, fy - 15, 1, 2, NIGHT[0]).rect(fx + 34, fy - 15, 1, 2, NIGHT[0]);
        box(S, fx + 50, fy - 16, 5, 10, STONE, 5, 'none', Z.PROP - 0.012, 1);
        // Desk, monitor and plant, far right.
        box(S, DESK[0], DESK[1], 96, 5, WOOD, 4, 'grain', Z.PROP, 1); box(S, DESK[0] + 2, DESK[1] + 5, 92, 8, WOOD, 2, 'grain', Z.PROP, 1);
        for (const x of [DESK[0] + 3, DESK[0] + 88]) box(S, x, DESK[1] + 13, 5, FLOOR - DESK[1] - 13, WOOD, 3, 'grain', Z.PROP, 1);
        box(S, 496, 258, 40, 28, STONE, 2, 'none', Z.PROP - 0.01, 2); box(S, 514, 286, 5, 4, STONE, 3, 'none', Z.PROP - 0.01, 1);
        S.brush({ z: Z.PROP - 0.011, emis: 70 }).rect(500, 262, 32, 20, SCREEN[2]); S.brush({ z: Z.PROP - 0.012, emis: 90 });
        for (const [y, w] of [[266, 18], [270, 24], [274, 12]]) S.rect(503, y, w, 1, SCREEN[5]);
        box(S, 540, 282, 10, 8, STONE, 4, 'none', Z.PROP - 0.01, 1);
        paintTree(S, { x: 575, y: 316, h: 44, kind: 'juniper', ramp: LEAF, seed: 3 });
        box(S, 566, 316, 18, 14, BRICK, 3, 'none', Z.PROP - 0.02, 2);
        // High shelf with plants and a pendant, seen on tall panels.
        box(S, 470, 200, 90, 4, WOOD, 4, 'grain', Z.PROP, 1);
        for (const x of [480, 510, 545]) { box(S, x - 5, 190, 10, 10, BRICK, 3, 'none', Z.PROP - 0.01, 1); paintTree(S, { x, y: 190, h: 16, kind: 'juniper', ramp: LEAF, seed: x }); }
        // The cat, curled on the hearth rug.
        const rugR = shapeEllipse(fx + 30, FLOOR + 12, 26, 5); put(S, rugR, formPlane({ origin: [fx + 30, FLOOR + 12], pitch: 80 }), CLOTH, 4, 'weave', Z.WALL - 0.008, 3);
        // A grey cat loafs on the hearth rug, its back to the fire: a dark silhouette with a warm rim.
        const cat = shapePoly([[fx + 10, FLOOR + 11], [fx + 12, FLOOR + 3], [fx + 20, FLOOR], [fx + 32, FLOOR + 1], [fx + 37, FLOOR + 6], [fx + 37, FLOOR + 11]]);
        put(S, cat, formRelief({ shape: cat, round: 4, seed: 6 }), FUR, 2, 'none', Z.PROP - 0.03);
        const head = shapePoly([[fx + 4, FLOOR + 11], [fx + 4, FLOOR + 3], [fx + 6, FLOOR - 1], [fx + 8, FLOOR + 2], [fx + 11, FLOOR + 2], [fx + 13, FLOOR - 1], [fx + 15, FLOOR + 3], [fx + 15, FLOOR + 11]]);
        put(S, head, formRelief({ shape: head, round: 3, seed: 8 }), FUR, 3, 'none', Z.PROP - 0.035);
        S.brush({ z: Z.PROP - 0.036, emis: 40 }).rect(fx + 6, FLOOR + 5, 2, 1, 0x9ad070).rect(fx + 11, FLOOR + 5, 2, 1, 0x9ad070);      } }] });
      app.renderer.registerRamps({ MIST, SNOW });
      app.renderer.setEnvironment(stack.apply({ palette: 'house', loop: T, sky: { top: hexToLinear(0x0c1228), bottom: hexToLinear(0x2c3658) },
        ambient: { near: [0.09, 0.1, 0.15], far: [0.18, 0.2, 0.3] }, sun: { dir: [0.5, 0.8], color: hexToLinear(0x8ea6ff), intensity: 0.15 }, bloom: { halo: 0 }, lights: { dither: 0.02 } }));
      app.renderer.preloadPalette('house'); app.setLayers(baked.layers);
      this.fire = fireLight;
    },
    update(/** @type {number} */ dt) { tick++; life.update(dt, this.camera); },
    render(/** @type {any} */ r) {
      life.draw(r.batch, 0, r.camera); life.draw(r.batch, 1); life.drawFx(r.fx);
      // The fire breathes in held steps of 6 ticks, a loop of 12 steps: whole px of reach, never sub-pixel.
      const breath = [0, 2, 1, 3, 1, 0, 2, 4, 2, 1, 3, 1][Math.floor(tick / 6) % 12];
      r.addLight({ ...fireLight, intensity: 1.1 + breath * 0.03, radius: 168 + breath * 2 });
      for (const l of LIGHTS) r.addLight(l);
      // Snow beyond the glass: each flake makes whole trips per loop, so frame 0 and frame T match.
      r.batch.style({ z: 0.665, emis: 40 });
      for (let i = 0; i < 16; i++) {
        const trips = 1 + (i % 3), y = Math.floor((hash2(i, 1, 9) + trips * tick / (T * 60)) * WIN[3]) % WIN[3];
        const x = WIN[0] + Math.floor(hash2(i, 2, 9) * (WIN[2] - 2) + 1.5 * Math.sin(2 * Math.PI * (2 * tick / (T * 60) + hash2(i, 3, 9))));
        r.batch.rect(x, WIN[1] + y, i % 4 ? 1 : 2, i % 4 ? 1 : 2, SNOW[4]);
      }
      // The agent desk cursor blinks once a second.
      if (Math.floor(tick / 30) % 2) r.batch.style({ z: Z.PROP - 0.013, emis: 120 }).rect(524, 274, 2, 4, SCREEN[5]);
    },
    time(/** @type {number} */ t) { life.reset(); tick = 0; for (let i = 0, n = Math.round(t * 60); i < n; i++) { tick++; life.update(1 / 60, this.camera); } },
    inspect: () => ({ loop: T, lamps: LIGHTS.length + 1 }),
    boxes: () => [{ name: 'cat', x: HEARTH[0] + 7, y: FLOOR, w: 27, h: 11 }],
  };
};
const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), width: W, height: H, seed: SEED, rendererOptions: { depth: stack.depth }, scenes: { main: scene }, initial: 'main' });
app.start();
