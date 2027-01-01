const assert = require('node:assert/strict');
const test = require('node:test');
const P = require('./pet.cjs');
const { renderHouse, sceneFromSave, sceneKey } = require('./house.cjs');

const save = (changes = {}) => ({ pet: { ...P.newPet(), ...changes }, readNotes: ['a', 'b'] });

test('the hallway echoes canvas choices and lights, never care stats or Blobby', () => {
    const pet = { xp: 37, crates: 5, sleeping: true, cache: 70, fuel: 3, decor: [0, 2, 1, 1, 0, 1, 1, 0] };
    const scene = sceneFromSave(save(pet), P, { agents: 'waiting', now: new Date(2026, 0, 1, 22, 15) });
    assert.deepEqual(scene, { place: 'office', agents: 'waiting', sky: 'night', minutes: 1335, lightsOff: true, curtain: 1, wall: 1,
        floor: 0, clock: 1, plant: 1, rug: 2, drops: 2, messy: true, notes: 2, rank: 2 });
    const svg = renderHouse(scene);
    assert.doesNotMatch(svg.replace(' xmlns="http://www.w3.org/2000/svg"', ''), /<script|<image|href=|https?:|buddy|blobby/i);
    assert.equal(sceneFromSave(undefined, P, { agents: 'bogus', now: new Date(2026, 0, 1, 9) }).agents, 'rest');
});

test('the key ignores the clock minute, so the background is rewritten only when the picture changes', () => {
    const at = minute => sceneFromSave(save(), P, { now: new Date(2026, 0, 1, 10, minute) });
    assert.equal(sceneKey(at(1)), sceneKey(at(59)));
    assert.notEqual(sceneKey(at(1)), sceneKey(sceneFromSave(save({ sleeping: true }), P, { now: new Date(2026, 0, 1, 10, 1) })));
});

test('travel changes the panel label but not the background picture', () => {
    const now = new Date(2026, 0, 1, 21);
    const home = sceneFromSave(save(), P, { now });
    const away = sceneFromSave({ ...save({ outfit: [3, 0, 0, 0] }), place: 'greenhouse' }, P, { now });
    assert.equal(away.place, 'greenhouse');
    assert.equal(sceneKey(away), sceneKey(home));
    assert.equal(renderHouse(away), renderHouse(home));
});

test('reduced motion gets a still picture with the clock set to the drawn time', () => {
    const scene = sceneFromSave(save({ cache: 90 }), P, { agents: 'working', now: new Date(2026, 0, 1, 3, 30) });
    const still = renderHouse(scene, { motion: false });
    assert.doesNotMatch(still, /<style|animation/);
    assert.match(still, /rotate\(105 236 48\)/);
    assert.match(still, /width="900" height="332"/);
    assert.match(renderHouse(scene), /prefers-reduced-motion:reduce/);
    assert.throws(() => renderHouse({ ...scene, agents: 'bogus' }), /Unknown room scene/);
});
