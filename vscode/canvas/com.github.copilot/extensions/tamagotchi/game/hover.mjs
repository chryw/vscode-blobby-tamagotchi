// Hover and focus for a room object. The scene draws every object on its own transparent layer, so the object is
// exactly the layer's opaque pixels: those are lifted, and a one-pixel outline is drawn on the transparent pixels
// around them. The layer then goes back into its place in the stack, so whatever stands in front still covers it.
// Nothing here reads the flattened room, so a highlight can never spill onto the floor, the wall or a neighbor.

export const PAD = 1;
const LIFT = [77, 70, 54];
const EDGE = [255, 243, 200, 220];

// data: RGBA pixels of one object's layer, with PAD transparent pixels around the object. Returns the pixels lifted.
export function paint(data, width, height) {
    const solid = new Uint8Array(width * height);
    for (let i = 0; i < solid.length; i++) solid[i] = data[i * 4 + 3] > 0 ? 1 : 0;
    let lit = 0;
    for (let i = 0; i < solid.length; i++) {
        const p = i * 4;
        if (solid[i]) {
            lit++;
            for (let c = 0; c < 3; c++) data[p + c] = 255 - Math.round((255 - data[p + c]) * (255 - LIFT[c]) / 255);
            continue;
        }
        const x = i % width, y = (i - x) / width;
        if (!((x > 0 && solid[i - 1]) || (x < width - 1 && solid[i + 1]) || (y > 0 && solid[i - width]) ||
            (y < height - 1 && solid[i + width]))) continue;
        data.set(EDGE, p);
    }
    return lit;
}
