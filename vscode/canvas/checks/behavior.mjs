// Blobby only does things that make sense where it is and in its state. These checks walk every context and every
// Closet Move and Emote, so a new or unlocked one can't ship without saying where it belongs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { CONTEXT, EMOTE_RULES, MOVE_RULES, agentStatus, idleGoal, idlePose, matches } from '../com.github.copilot/extensions/tamagotchi/game/behavior.mjs';

const P = createRequire(import.meta.url)('../../bridge/pet.cjs');
const contexts = () => CONTEXT.mood.flatMap(mood => CONTEXT.status.flatMap(status => CONTEXT.place.flatMap(place =>
    CONTEXT.spot.flatMap(spot => CONTEXT.walking.map(walking => ({ mood, status, place, spot, walking }))))))
    // The desk is in the Office.
    .filter(context => context.spot !== 'desk' || context.place === 'office');
const rulesFor = rule => rule === 'demo' ? [] : [rule].flat();

test('every Closet Move and Emote has a rule, and rules only use known conditions and values', () => {
    for (const [table, names] of [[MOVE_RULES, P.ITEM_NAMES[1]], [EMOTE_RULES, P.ITEM_NAMES[2]]]) {
        assert.deepEqual(Object.keys(table).sort(), [...names].sort(), 'rules match the Closet one to one');
        for (const [name, rule] of Object.entries(table)) for (const one of rulesFor(rule)) {
            for (const [key, value] of Object.entries(one)) {
                assert.ok(Object.hasOwn(CONTEXT, key), `${name}: unknown condition ${key}`);
                assert.ok(CONTEXT[key].includes(value), `${name}: ${key} can't be ${value}`);
            }
        }
    }
});

test('in every context Blobby plays a move and an emote whose rule holds there', () => {
    for (const context of contexts()) {
        const { move, emote } = idlePose(P.ITEM_NAMES, context);
        const label = JSON.stringify(context);
        assert.ok(move >= 0 && emote >= 0, `nothing to play in ${label}`);
        assert.ok(rulesFor(MOVE_RULES[P.ITEM_NAMES[1][move]]).some(rule => matches(rule, context)), `${P.ITEM_NAMES[1][move]} in ${label}`);
        assert.ok(rulesFor(EMOTE_RULES[P.ITEM_NAMES[2][emote]]).some(rule => matches(rule, context)), `${P.ITEM_NAMES[2][emote]} in ${label}`);
    }
});

test('coding happens only at the Office desk while agents work, and nothing but a plain walk plays on the move', () => {
    const coding = P.ITEM_NAMES[1].indexOf('Vibe Coding');
    for (const context of contexts()) {
        const { move } = idlePose(P.ITEM_NAMES, context);
        if (move === coding) assert.deepEqual([context.place, context.spot, context.status], ['office', 'desk', 'running']);
        if (context.walking && !['asleep', 'glitchy'].includes(context.mood)) assert.equal(P.ITEM_NAMES[1][move], 'Standby');
    }
    assert.equal(idlePose(P.ITEM_NAMES, { status: 'running', place: 'office', spot: 'desk', walking: false }).move, coding);
    assert.notEqual(idlePose(P.ITEM_NAMES, { status: 'running', place: 'nook', walking: false }).move, coding);
    assert.equal(P.ITEM_NAMES[1][idlePose(P.ITEM_NAMES, { mood: 'asleep', status: 'running', place: 'office', spot: 'desk' }).move], 'Sleep Mode');
});

test('working agents send Blobby to the desk only from the Office, and the status reads the agent counts', () => {
    assert.equal(idleGoal({ status: 'running', place: 'office' }), 'desk');
    assert.equal(idleGoal({ status: 'running', place: 'lounge' }), undefined);
    assert.equal(idleGoal({ status: 'running', place: 'office', mood: 'asleep' }), undefined);
    assert.equal(idleGoal({ status: 'quiet', place: 'office' }), undefined);
    assert.deepEqual([undefined, { error: 'x' }, { running: 1 }, { running: 1, needsInput: 1 }, { errors: 2 }].map(agentStatus),
        ['quiet', 'quiet', 'running', 'needsInput', 'errors']);
});

test('the game and the renderer take Blobby\'s own pose only from behavior.mjs', async () => {
    const dir = new URL('../com.github.copilot/extensions/tamagotchi/game/', import.meta.url);
    const [gameCode, render] = await Promise.all(['game.mjs', 'render.mjs'].map(name => readFile(new URL(name, dir), 'utf8')));
    assert.match(gameCode, /idlePose\(P\.ITEM_NAMES, idleContext\(/);
    // A move or emote picked by number outside the rules is how coding showed up away from the desk.
    for (const [name, code] of [['game.mjs', gameCode], ['render.mjs', render]]) {
        assert.doesNotMatch(code, /\[move, emote\]\s*=|\b(?:sleeping|mood === '\w+'|running|needsInput|errors)\s*\?\s*\[?\d+/,
            `${name} picks a move or emote by number`);
    }
});
