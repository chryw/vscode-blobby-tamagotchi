const test = require('node:test');
const assert = require('node:assert/strict');
const pet = require('./pet.cjs');

test('gestures wake Blobby and add Vibes, never XP', () => {
    const p = { ...pet.newPet(), sleeping: true, joy: 99 };
    assert.equal(pet.care(p, 'pat'), true);
    assert.equal(pet.care(p, 'hug'), true);
    assert.deepEqual([p.joy, p.xp, p.sleeping], [100, 0, false]);
});

test('care that has nothing to fix is rejected without changing the pet', () => {
    const p = pet.newPet();
    assert.equal(pet.care(p, 'clean'), false);
    assert.equal(pet.care(p, 'heal'), false);
    assert.deepEqual(p, pet.newPet());
});

test('an empty wallet still finds crumbs, but only for Token Bites', () => {
    const p = { ...pet.newPet(), tokens: 0, fuel: 20, xp: 40 };
    assert.equal(pet.feed(p, 4), false);
    assert.equal(pet.feed(p, 0), true);
    assert.deepEqual([p.fuel, p.xp], [35, 40]);
});

test('Java is a free energy boost even with a full stomach, not a way to farm XP', () => {
    const p = { ...pet.newPet(), tokens: 0, xp: 0, fuel: 100, energy: 15 };
    assert.equal(pet.feed(p, 3), true);
    assert.deepEqual([p.energy, p.fuel, p.tokens, p.xp], [45, 100, 0, 0]);
});

test('a long absence drains care, then Blobby falls asleep and stops draining', () => {
    const p = pet.newPet();
    pet.tick(p, 12);
    assert.deepEqual([p.fuel, p.energy, p.cache, p.sleeping], [32, 45, 40, true]);
    pet.tick(p, 3);
    assert.equal(p.fuel, 32);
});

test('crates rotate through the closet slots and skip No Gear', () => {
    const p = { ...pet.newPet(), xp: 20 };
    const drops = [1, 2, 3, 4].map(() => pet.openCrate(p));
    assert.deepEqual(drops, [{ slot: 0, index: 3 }, { slot: 1, index: 3 }, { slot: 2, index: 3 }, { slot: 3, index: 4 }]);
    assert.equal(pet.openCrate(p), undefined);
    assert.equal(pet.itemName(3, 4), 'Baseball Cap');
    assert.equal(pet.equip(p, 3, 5), false);
});

test('room choices unlock at the Passport levels', () => {
    assert.equal(pet.decorLevel(6, 1), 7);
    assert.equal(pet.decorLevel(1, 3), 7);
    const p = { ...pet.newPet(), xp: 59 };
    assert.equal(pet.setDecor(p, 6, 1), false);
    p.xp = 60;
    assert.equal(pet.setDecor(p, 6, 1), true);
});

test('sleep outranks glitchy, which outranks low energy and low Vibes', () => {
    assert.equal(pet.mood({ ...pet.newPet(), sleeping: true, cache: 90 }), 'asleep');
    assert.equal(pet.mood({ ...pet.newPet(), cache: 90, energy: 5 }), 'glitchy');
    assert.equal(pet.mood({ ...pet.newPet(), energy: 20, joy: 10 }), 'sleepy');
    assert.equal(pet.mood(pet.newPet()), undefined);
});
