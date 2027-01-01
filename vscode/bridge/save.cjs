const FILE = 'blobby-save.json';

function validateSave(bytes) {
    if (bytes.length > 2048) throw new Error('That file is larger than a Blobby save.');
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (data?.format !== 'blobby-save' || data.version !== 1 || !data.pet || typeof data.pet !== 'object') {
        throw new Error('Choose a version 1 Blobby save downloaded from the Passport.');
    }
    const pet = {};
    for (const [key, max] of Object.entries({
        xp: 65535, tokens: 99, fuel: 100, joy: 100, energy: 100, hygiene: 100,
        cache: 100, crates: 84, completedSlots: 65535,
    })) {
        const n = data.pet[key];
        if (!Number.isInteger(n) || n < 0 || n > max) throw new Error(`Invalid save field: ${key}.`);
        pet[key] = n;
    }
    for (const key of ['hatched', 'sleeping']) {
        if (typeof data.pet[key] !== 'boolean') throw new Error(`Invalid save field: ${key}.`);
        pet[key] = data.pet[key];
    }
    for (const [key, length, max] of [['outfit', 4, 23], ['decor', 2, 3], ['roomDecor', 6, 1]]) {
        const values = data.pet[key];
        if (key === 'roomDecor' && values === undefined) continue;
        if (!Array.isArray(values) || values.length !== length ||
            values.some(n => !Number.isInteger(n) || n < 0 || n > max)) {
            throw new Error(`Invalid save field: ${key}.`);
        }
        pet[key] = values;
    }
    return { format: data.format, version: data.version, pet };
}

function projectPassportChoices(bytes) {
    const { pet } = validateSave(bytes);
    // shortcut: only two choices for the proof; expand from the Passport catalog when more choices are needed.
    // In the v1 export, gear is outfit[3] and plant is roomDecor[4] (bed and rug are separate).
    return {
        gear: pet.outfit[3] === 2 ? 'gear.cowboy-hat' : undefined,
        plant: pet.roomDecor?.[4] === 1 ? 'plant.lime-in-clay' : undefined,
    };
}

async function createGist(save, token, fetcher = fetch) {
    const response = await fetcher('https://api.github.com/gists', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
            'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({
            description: 'Blobby progress',
            public: false,
            files: { [FILE]: { content: JSON.stringify(save, null, 2) + '\n' } },
        }),
    });
    if (!response.ok) throw new Error(`GitHub returned ${response.status}.`);
    const result = await response.json();
    const url = new URL(result.html_url);
    if (url.origin !== 'https://gist.github.com') throw new Error('GitHub returned an unexpected gist URL.');
    return url.toString();
}

module.exports = { validateSave, projectPassportChoices, createGist };
