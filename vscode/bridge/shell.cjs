// The VS Code shell's palette, reduced to the few tokens Blobby's canvas and wallpaper derive every color from.
const fs = require('node:fs/promises');
const path = require('node:path');

// Product accent by SKU: Stable blue, Insiders green, Exploration orange. Code - OSS keeps the game's gold.
const SKU_ACCENT = { vscode: '#4daafc', 'vscode-insiders': '#24bfa5', 'vscode-exploration': '#f0883e' };
const GAME_ACCENT = '#f2c084';
const DEFAULTS = {
    dark: { base: '#181818', fg: '#cccccc' },
    light: { base: '#f8f8f8', fg: '#3b3b3b' },
    contrast: { base: '#000000', fg: '#ffffff' },
};
const HEX = /^#[\da-f]{6}$/;

const hex = value => typeof value === 'string' && /^#[\da-f]{6}([\da-f]{2})?$/i.test(value) ? value.slice(0, 7).toLowerCase() : undefined;

// Theme files are JSON with comments and trailing commas.
function parseJsonc(text) {
    const plain = text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, string) => string ?? '')
        .replace(/,(\s*[}\]])/g, '$1');
    return JSON.parse(plain);
}

async function themeColors(file, depth = 0) {
    if (depth > 4) return {};
    const theme = parseJsonc(await fs.readFile(file, 'utf8'));
    const included = typeof theme.include === 'string'
        ? await themeColors(path.resolve(path.dirname(file), theme.include), depth + 1).catch(() => ({})) : {};
    return { ...included, ...theme.colors };
}

function kindOf(themeKind) {
    // ColorThemeKind: Light 1, Dark 2, HighContrast 3, HighContrastLight 4.
    return themeKind === 1 || themeKind === 4 ? 'light' : themeKind === 3 ? 'contrast' : 'dark';
}

function shellPalette({ kind = 'dark', colors = {}, uriScheme } = {}) {
    const fallback = DEFAULTS[kind] ?? DEFAULTS.dark;
    return {
        kind: DEFAULTS[kind] ? kind : 'dark',
        base: hex(colors['sideBar.background']) ?? hex(colors['editor.background']) ?? fallback.base,
        fg: hex(colors.foreground) ?? hex(colors['editor.foreground']) ?? fallback.fg,
        accent: SKU_ACCENT[uriScheme] ?? GAME_ACCENT,
    };
}

// Reads the active theme's own colors, then the user's customizations, without touching either.
async function readShell(vscode) {
    const workbench = vscode.workspace.getConfiguration('workbench');
    const active = vscode.window.activeColorTheme?.kind;
    const automatic = active >= 3 && vscode.workspace.getConfiguration('window').get('autoDetectHighContrast')
        ? active === 4 ? 'preferredHighContrastLightColorTheme' : 'preferredHighContrastColorTheme'
        : vscode.workspace.getConfiguration('window').get('autoDetectColorScheme') === true
            ? active === 1 || active === 4 ? 'preferredLightColorTheme' : 'preferredDarkColorTheme' : undefined;
    const id = (automatic && workbench.get(automatic)) || workbench.get('colorTheme');
    let kind = kindOf(active);
    let colors = {};
    for (const extension of vscode.extensions?.all ?? []) {
        const theme = extension.packageJSON?.contributes?.themes?.find(t => t.id === id || t.label === id);
        if (theme?.path) {
            const themeKind = { 'vs': 'light', 'vs-dark': 'dark', 'hc-black': 'contrast', 'hc-light': 'light' }[theme.uiTheme];
            if (themeKind && !automatic) kind = themeKind;
            if (!themeKind || themeKind === kind) colors = await themeColors(path.join(extension.extensionPath, theme.path)).catch(() => ({}));
            break;
        }
    }
    const setting = workbench.get('colorCustomizations'), custom = setting && typeof setting === 'object' ? setting : {};
    colors = { ...colors, ...custom, ...custom[`[${id}]`] };
    return shellPalette({ kind, colors, uriScheme: vscode.env?.uriScheme });
}

const isPalette = p => !!p && DEFAULTS[p.kind] !== undefined && ['base', 'fg', 'accent'].every(key => HEX.test(p[key]));

function mix(a, b, t) {
    const channel = (value, i) => parseInt(value.slice(1 + i * 2, 3 + i * 2), 16);
    return `#${[0, 1, 2].map(i => Math.round(channel(a, i) * (1 - t) + channel(b, i) * t).toString(16).padStart(2, '0')).join('')}`;
}

module.exports = { SKU_ACCENT, GAME_ACCENT, parseJsonc, themeColors, kindOf, shellPalette, readShell, isPalette, mix };
