const linear = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
const luminance = color => [.2126, .7152, .0722].reduce((sum, weight, i) =>
    sum + weight * linear(parseInt(color.slice(1 + i * 2, 3 + i * 2), 16)), 0);

export function contrastRatio(a, b) {
    const [x, y] = [luminance(a), luminance(b)];
    return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}

const mix = (a, b, weight) => `#${[1, 3, 5].map(i => {
    const channel = color => parseInt(color.slice(i, i + 2), 16);
    return Math.round(channel(a) * (1 - weight) + channel(b) * weight).toString(16).padStart(2, '0');
}).join('')}`;
const controlFace = (base, fg) => mix(base, fg, .16);
const legible = (color, base, face) => Math.min(contrastRatio(color, base), contrastRatio(color, face)) >= 4.55;
const rgb = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
const chroma = channels => Math.max(...channels) - Math.min(...channels);

export const artMode = shell => shell?.kind === 'light' ? '-light' : '';

export function resolveShell(tokens, prefersLight) {
    const kind = tokens?.kind ?? (prefersLight ? 'light' : 'dark');
    const light = kind === 'light';
    const defaults = light ? ['#f8f8f8', '#3b3b3b'] : kind === 'contrast' ? ['#000000', '#ffffff'] : ['#1f1f1f', '#cccccc'];
    let { base, fg } = tokens ?? {};
    if (base && fg) {
        const surface = luminance(base);
        if (light ? surface <= .18 : surface > .18) [base, fg] = defaults;
        else if (!legible(fg, base, controlFace(base, fg))) fg = light ? '#000000' : '#ffffff';
    }
    base ??= defaults[0];
    fg ??= defaults[1];
    if (!legible(fg, base, controlFace(base, fg))) [base, fg] = defaults;
    return { kind, base, fg, accent: tokens?.accent ?? (light ? '#005fb8' : '#f2c084') };
}

export function accentInk({ base, fg, accent }) {
    const face = controlFace(base, fg);
    const text = rgb(fg), shade = luminance(base) > .18 ? '#000000' : '#ffffff';
    const candidates = [accent, '#005fb8', '#a65300', '#007d68', '#8a42ae'].flatMap(hue =>
        Array.from({ length: 41 }, (_, step) => mix(hue, shade, step / 40)));
    const valid = candidates.filter(ink => legible(ink, base, face));
    for (const ink of valid) {
        const channels = rgb(ink);
        if (chroma(channels) >= 48 && Math.hypot(...channels.map((value, i) => value - text[i])) >= 60) return ink;
    }
    // At the contrast limit keep as much color as the surfaces allow.
    return valid.reduce((best, ink) => chroma(rgb(ink)) > chroma(rgb(best)) ? ink : best, shade);
}
