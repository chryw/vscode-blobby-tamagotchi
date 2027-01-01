// Blobby's room as a still chat background. The native chat pet is Blobby, so the room never draws a second one.
const STATES = ['rest', 'working', 'waiting'];

const PALETTES = {
    dark: {
        trim: '#30364f', sky: '#141b33', star: '#5d6b99',
        desk: '#4a3c36', deskTop: '#5d4a40', frame: '#3a405a', screenOff: '#151826', screenOn: '#22405f',
        code: '#6f9fcf', lamp: '#a88a5c', glow: '#ffd98a', accent: '#e3bd57', bag: '#5c4878', bagShade: '#4a3a62',
        pot: '#8a5236', fern: '#4c8a57', lime: '#9cc653',
    },
    light: {
        trim: '#d4d9e6', sky: '#cfe0f3', star: '#ffffff',
        desk: '#b9987a', deskTop: '#c9aa8c', frame: '#a9b0c4', screenOff: '#7b8299', screenOn: '#d5e6f8',
        code: '#5d86b6', lamp: '#9a7d52', glow: '#ffcf6a', accent: '#c99a1e', bag: '#b4a3cf', bagShade: '#9f8cbf',
        pot: '#b5704c', fern: '#5f9e66', lime: '#9cc653',
    },
};

function roomState({ running = 0, needsInput = 0 } = {}) {
    return needsInput > 0 ? 'waiting' : running > 0 ? 'working' : 'rest';
}

function renderRoom(state, { dark = true, plant } = {}) {
    if (!STATES.includes(state)) throw new Error(`Unknown room state: ${state}.`);
    const c = PALETTES[dark ? 'dark' : 'light'];
    const r = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
    const lit = state !== 'rest';
    const leaves = plant === 'plant.lime-in-clay'
        ? [r(24, 28, 6, 4, c.lime), r(25, 26, 4, 2, c.lime), r(23, 30, 8, 2, c.lime)]
        : [r(26, 25, 1, 7, c.fern), r(24, 27, 2, 1, c.fern), r(27, 26, 2, 1, c.fern),
            r(23, 29, 3, 1, c.fern), r(28, 29, 3, 1, c.fern), r(24, 31, 2, 1, c.fern), r(28, 31, 2, 1, c.fern)];
    const screen = state === 'working'
        ? [r(40, 18, 6, 1, c.code), r(41, 20, 7, 1, c.code), r(41, 22, 4, 1, c.code)]
        : state === 'waiting' ? [r(44, 18, 1, 3, c.accent), r(44, 22, 1, 1, c.accent)] : [];
    const parts = [
        // No wall fill, so the room sits on the theme's own chat background.
        r(2, 40, 56, 1, c.trim),
        // Window: night stars while resting, plain sky while agents work.
        r(6, 6, 14, 12, c.frame), r(7, 7, 12, 10, c.sky), r(12, 7, 1, 10, c.frame), r(7, 11, 12, 1, c.frame),
        ...(lit ? [] : [r(9, 9, 1, 1, c.star), r(16, 8, 1, 1, c.star), r(15, 14, 1, 1, c.star)]),
        // Bean bag: Blobby's empty spot, since Blobby is docked above the composer.
        r(5, 36, 12, 4, c.bag), r(6, 34, 10, 2, c.bag), r(7, 39, 9, 1, c.bagShade),
        r(24, 36, 6, 4, c.pot), r(23, 36, 8, 1, c.pot), `<g transform="translate(0 4)">${leaves.join('')}</g>`,
        r(32, 26, 25, 2, c.deskTop), r(33, 28, 1, 12, c.desk), r(55, 28, 1, 12, c.desk),
        r(38, 16, 12, 9, c.frame), r(39, 17, 10, 7, lit ? c.screenOn : c.screenOff), ...screen,
        r(43, 25, 2, 1, c.frame),
        ...(lit ? [`<polygon points="51,19 47,26 57,26" fill="${c.glow}" opacity="0.22"/>`] : []),
        r(52, 25, 3, 1, c.lamp), r(53, 19, 1, 6, c.lamp), r(51, 18, 4, 1, lit ? c.glow : c.lamp),
    ];
    return '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="225" viewBox="0 0 60 45" '
        + `shape-rendering="crispEdges"><g opacity="0.55">${parts.join('')}</g></svg>\n`;
}

module.exports = { STATES, roomState, renderRoom };
