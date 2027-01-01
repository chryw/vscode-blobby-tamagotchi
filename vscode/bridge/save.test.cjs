const assert = require('node:assert/strict');
const test = require('node:test');
const { validateSave, projectPassportChoices, createGist } = require('./save.cjs');

const data = {
    format: 'blobby-save', version: 1,
    pet: { xp: 5, tokens: 11, fuel: 80, joy: 90, energy: 75, cache: 10, hygiene: 88,
        hatched: true, sleeping: false, crates: 1, completedSlots: 4, outfit: [0, 0, 0, 0], decor: [0, 0] },
};
const bytes = value => Buffer.from(JSON.stringify(value));

test('only recognized progress fields survive export validation', () => {
    const input = { ...data, wifi: 'not progress', pet: { ...data.pet, unknown: 'not progress' } };
    assert.deepEqual(validateSave(bytes(input)), data);
    assert.throws(() => validateSave(bytes({ ...data, pet: { ...data.pet, outfit: [24, 0, 0, 0] } })), /outfit/);
    assert.throws(() => validateSave(bytes({ ...data, version: 9 })), /version/);
});

test('preserves new room choices while rejecting unknown variants', () => {
    const updated = { ...data, pet: { ...data.pet, roomDecor: [1, 0, 1, 1, 0, 1] } };
    assert.deepEqual(validateSave(bytes(updated)), updated);
    updated.pet.roomDecor[5] = 2;
    assert.throws(() => validateSave(bytes(updated)), /roomDecor/);
});

test('projects only the supported gear and plant choices from a Passport save', () => {
    const save = { ...data, pet: { ...data.pet, xp: 60, outfit: [0, 0, 0, 2], roomDecor: [0, 0, 0, 0, 1, 0] } };
    assert.deepEqual(projectPassportChoices(bytes(save)), {
        gear: 'gear.cowboy-hat',
        plant: 'plant.lime-in-clay',
    });
});

test('does not treat a floor choice as a plant or guess at unsupported gear', () => {
    const save = { ...data, pet: { ...data.pet, xp: 40, outfit: [0, 0, 0, 3], roomDecor: [0, 0, 1, 0, 0, 0] } };
    assert.deepEqual(projectPassportChoices(bytes(save)), { gear: undefined, plant: undefined });
    const legacy = { ...data, pet: { ...data.pet, outfit: [0, 0, 0, 2] } };
    assert.deepEqual(projectPassportChoices(bytes(legacy)), { gear: 'gear.cowboy-hat', plant: undefined });
    assert.throws(() => projectPassportChoices(bytes({ ...save, version: 2 })), /version 1/);
});

test('creates an unlisted gist with just the save and surfaces GitHub write failures', async () => {
    const url = await createGist(data, 'test', async (endpoint, request) => {
        assert.equal(endpoint, 'https://api.github.com/gists');
        assert.equal(request.method, 'POST');
        const body = JSON.parse(request.body);
        assert.equal(body.public, false);
        assert.deepEqual(Object.keys(body.files), ['blobby-save.json']);
        assert.deepEqual(JSON.parse(body.files['blobby-save.json'].content), data);
        return { ok: true, json: async () => ({ html_url: 'https://gist.github.com/person/example' }) };
    });
    assert.equal(url, 'https://gist.github.com/person/example');
    await assert.rejects(createGist(data, 'test', async () => ({ ok: false, status: 403 })), /403/);
});
