export const TUB = { at: [175, 258] };
export const PLATE = [86, 242];
export const DINING_SEAT = [48, 265];
export const COFFEE_SPOT = [48, 226];
export const COFFEE_SERVE = [48, 192];
export const TOY_REST = [107, 276];
export const TOY_HOME = [113, 288];
export const PLAY_SPOT = [80, 298];

// Where Blobby walks in when it enters a room, and where it falls asleep there.
export const ENTRY = { office: [87, 293], nook: [124, 284], lounge: [94, 318], greenhouse: [155, 306] };
export const SLEEP_SPOTS = { office: [202, 296], nook: [190, 218], lounge: ENTRY.lounge, greenhouse: ENTRY.greenhouse };

// Body above the feet, plus a small floor-contact margin below to rule out perching on props.
export const BODY = { half: 16, height: 22 };
export const FLOOR = { top: 206, bottom: 320 };

export function legDuration(distance, idle = false) {
    return idle ? Math.max(180, distance * 28) : Math.max(75, distance * 7);
}

// Whether Blobby can settle with its feet at (x, y): no object's own pixels under its body, whatever the room.
export function clearOf(solid, x, y) {
    for (let dy = -4; dy <= BODY.height; dy++)
        for (let dx = -BODY.half; dx <= BODY.half; dx++) if (solid(x + dx, y - dy)) return false;
    return true;
}

// Every room uses the same rule for idle stops: open floor in view, judged against the objects actually drawn this
// frame (furniture, props, the vacuum, a toy left out). Seats and activity spots are reached only through their
// actions; Blobby may still walk past or over things on the way.
export function idleSpots(solid, { left, right, top, bottom }, step = 8) {
    const spots = [];
    for (let y = Math.max(FLOOR.top, top + 54); y <= Math.min(FLOOR.bottom, bottom - 4); y += step)
        for (let x = Math.ceil((left + 22) / step) * step; x <= right - 22; x += step)
            if (clearOf(solid, x, y)) spots.push([x, y]);
    return spots;
}

// A stop some way off, so an idle Blobby crosses the room instead of shuffling in place.
export function pickIdleSpot(spots, current, random = Math.random) {
    const far = spots.filter(([x, y]) => Math.hypot(x - current.x, y - current.y) >= 32);
    const pool = far.length ? far : spots;
    return pool[Math.floor(random() * pool.length)];
}

export function outsideNight(weather, hour = new Date().getHours()) {
    return weather?.on ? !weather.day : hour < 6 || hour >= 19;
}

// Exposed glass only: leave mullions, curtains and plant shelves dry.
export const GLASS = {
    office: [[24, 28, 24, 28], [56, 28, 24, 28], [24, 60, 24, 32], [56, 60, 24, 32]],
    nook: [[100, 48, 20, 40], [124, 48, 20, 40], [100, 92, 20, 32], [124, 92, 20, 32]],
    lounge: [[96, 24, 16, 28], [116, 24, 16, 28]],
    greenhouse: Array.from({ length: 6 }, (_, i) => [8 + 40 * i, 40, 32, i === 2 || i === 3 ? 12 : 40]),
};

export function shutterEdge(width, progress, row, height) {
    const step = 8, stagger = 32;
    return Math.max(0, Math.min(width, Math.floor(
        (progress * (width + stagger + step) - stagger * row / height) / step
    ) * step));
}
