import { PAD, paint } from './hover.mjs';

// A room is a stack of objects drawn back to front by z, the ground line they stand on; something resting on
// another object sits just above it. Each object draws itself onto its own transparent layer, which is what makes
// the highlight follows the art and objects in front still cover it. The pointer can also use the object's
// rectangular bounds, without painting that rectangle.
// An object that is moving (a toy in play, the vacuum on its lap, a can in Blobby's hands) isn't at rest: it is
// never highlighted or clickable until it is back in its place.
//
// item: { id, z, box: [x, y, w, h] in room pixels, draw(g), rest = true, hit = true }
// Items without a box are painted straight onto the room, for floor and wall details that are never interactive.
export function createScene(make = (w, h) => new OffscreenCanvas(w, h)) {
    const layers = new Map();
    let stack = [];

    function layer(key, w, h) {
        let canvas = layers.get(key);
        if (!canvas || canvas.width !== w || canvas.height !== h) layers.set(key, canvas = make(w, h));
        const g = canvas.getContext('2d', { willReadFrequently: true });
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, w, h);
        g.imageSmoothingEnabled = false;
        return [canvas, g];
    }

    return {
        // Starts a frame: hit testing then sees only what this frame draws.
        begin() { stack = []; },
        // hover: the ids lit this frame (a Set or array).
        render(ctx, items, hover = []) {
            const lit = new Set(hover);
            const order = items.map((item, i) => [item, i]).sort(([a, i], [b, j]) => a.z - b.z || i - j);
            order.forEach(([item], n) => {
                if (!item.box) { item.draw(ctx); return; }
                const [x, y, w, h] = item.box.map(Math.round);
                const [canvas, g] = layer(item.id ?? `#${n}`, w + 2 * PAD, h + 2 * PAD);
                g.setTransform(1, 0, 0, 1, PAD - x, PAD - y);
                item.draw(g);
                const resting = item.rest !== false;
                let original;
                if (resting && lit.has(item.id)) {
                    const image = g.getImageData(0, 0, canvas.width, canvas.height);
                    original = image.data.slice();
                    paint(image.data, canvas.width, canvas.height);
                    g.putImageData(image, 0, 0);
                }
                ctx.drawImage(canvas, x - PAD, y - PAD);
                if (resting && item.hit !== false) stack.push({ id: item.id, canvas, x: x - PAD, y: y - PAD, original });
            });
        },
        // Prefer visible art where targets overlap; otherwise use the frontmost eligible rectangle.
        hit(x, y, eligible = () => true) {
            let target;
            for (let i = stack.length - 1; i >= 0; i--) {
                const { id, canvas, x: left, y: top, original } = stack[i];
                const px = Math.floor(x - left), py = Math.floor(y - top);
                if (px < PAD || py < PAD || px >= canvas.width - PAD || py >= canvas.height - PAD) continue;
                const active = eligible(id);
                if (active) target ??= id;
                if (original ? original[(py * canvas.width + px) * 4 + 3]
                    : canvas.getContext('2d', { willReadFrequently: true }).getImageData(px, py, 1, 1).data[3]) return active ? id : target;
            }
            return target;
        },
        // Where an object was drawn this frame, without the outline padding; undefined if it isn't at rest.
        box(id) {
            const entry = stack.find(item => item.id === id);
            return entry && [entry.x + PAD, entry.y + PAD, entry.canvas.width - 2 * PAD, entry.canvas.height - 2 * PAD];
        },
        // Front-to-back rank of an object this frame, for ordering the focusable buttons that mirror it.
        rank(id) { return stack.findIndex(item => item.id === id); },
        // Whether any resting object has its own pixel at a room point. Each layer is read once, so a question that
        // tests many points (where Blobby may settle) stays cheap.
        solid() {
            const layers = stack.map(({ canvas, x, y, original }) => ({ x, y, w: canvas.width, h: canvas.height,
                data: original ?? canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height).data }));
            return (px, py) => layers.some(({ x, y, w, h, data }) => {
                const ix = Math.floor(px - x), iy = Math.floor(py - y);
                return ix >= 0 && iy >= 0 && ix < w && iy < h && data[(iy * w + ix) * 4 + 3] > 0;
            });
        },
    };
}

// The build's cover masks: 8 pixels to a byte, rows byte-aligned, most significant bit first.
export function decodeMask(base64, width, height) {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0)), stride = Math.ceil(width / 8);
    const mask = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        mask[y * width + x] = (bytes[y * stride + (x >> 3)] >> (7 - (x & 7))) & 1;
    }
    return mask;
}

// Objects baked into a room picture keep their drawing order; z never goes back down, so a kettle drawn on a counter
// stays in front of it even though its own ground line is higher up the wall.
export function bakedOrder(objects) {
    let z = -Infinity;
    return objects.map(object => ({ ...object, z: z = Math.max(z, object.box[1] + object.box[3]) }));
}
