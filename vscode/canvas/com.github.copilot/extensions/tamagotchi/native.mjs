// Reads native Blobby's color and hat from VS Code's own storage, read-only. Native has no lasting expression to read.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';

// Native accessory id → Passport Gear index (main/blobby_pet.c item order; 0 is No Gear).
export const GEAR = {
    cowboyHat: 2, baseballCap: 4, constructionHardHat: 5, crown: 7, propellerHat: 8, topHatMonocle: 10,
    firefighterHelmet: 11, darkSailorHat: 13, whiteChefHat: 14, bambooHat: 16, strawHat: 17, pinkPartyHat: 19,
    wizardHat: 20, sailorHat: 21, spinnerHat: 22, partyHat: 23, artistBeret: 24,
};

// Without a Bridge profile, probe Insiders and then Stable in their default data folders.
export function nativeStores(home = homedir(), platform = process.platform, appData = process.env.APPDATA) {
    const config = platform === 'win32' ? appData ?? join(home, 'AppData', 'Roaming')
        : platform === 'darwin' ? join(home, 'Library', 'Application Support') : process.env.XDG_CONFIG_HOME ?? join(home, '.config');
    return [['Code - Insiders', '.vscode-insiders-shared', 'insiders'], ['Code', '.vscode-shared', 'stable']].map(([app, shared, quality]) => ({
        quality,
        application: join(config, app, 'User', 'globalStorage', 'state.vscdb'),
        shared: join(home, shared, 'sharedStorage', 'state.vscdb'),
    }));
}

export function activeNativeStores(shell, defaults = nativeStores()) {
    const { nativeProfile, nativeQuality } = shell ?? {};
    if (typeof nativeProfile !== 'string' || !isAbsolute(nativeProfile) ||
        !['stable', 'insiders'].includes(nativeQuality)) return defaults;
    const application = join(nativeProfile, 'User', 'globalStorage', 'state.vscdb');
    return [defaults.find(store => relative(store.application, application) === '') ?? { application, quality: nativeQuality }];
}

async function readKeys(file, keys) {
    if (!file || !existsSync(file)) return {};
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(file, { readOnly: true });
    try {
        const query = db.prepare('SELECT CAST(value AS TEXT) AS value FROM ItemTable WHERE key = ?');
        return Object.fromEntries(keys.map(key => [key, query.get(key)?.value]).filter(([, value]) => value !== undefined));
    } finally {
        db.close();
    }
}

// Same precedence as ChatPetService: Agents-window override, then all-window choice, then the product default.
export async function readNativeBlobby(stores = nativeStores()) {
    for (const store of stores) {
        if (!existsSync(store.application)) continue;
        const app = await readKeys(store.application, ['chat.vscodePet.enabled', 'chat.vscodePet.color.agents',
            'chat.vscodePet.color', 'chat.vscodePet.variant', 'chat.vscodePet.accessory']);
        if (Object.keys(app).length === 0) continue;
        const shared = await readKeys(store.shared, ['chat.vscodePet.accessory.agents', 'chat.vscodePet.accessory']);
        const color = [app['chat.vscodePet.color.agents'], app['chat.vscodePet.color'], app['chat.vscodePet.variant'], store.quality]
            .find(value => value === 'stable' || value === 'insiders' || /^#[\da-f]{6}$/i.test(value ?? ''));
        // shortcut: trusts a stored hat as unlocked, since native only stores hats it unlocked.
        const accessory = shared['chat.vscodePet.accessory.agents'] ?? shared['chat.vscodePet.accessory'] ?? app['chat.vscodePet.accessory'];
        return {
            look: color === 'stable' ? 0 : color === 'insiders' ? 1 : color.toLowerCase(),
            gear: GEAR[accessory] ?? 0,
            hat: accessory && accessory !== 'none' && !(accessory in GEAR) ? accessory : undefined,
        };
    }
    return undefined;
}
