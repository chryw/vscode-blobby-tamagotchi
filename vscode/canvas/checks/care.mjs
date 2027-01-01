import assert from 'node:assert/strict';
import test from 'node:test';
import { DOCK, PLAY, ROOMBA, ROUTINES, SFX, TOYS, sfxWav, careFrame, createCareSound, drawCare, drawVacuum, playCues, startCare, toyFor } from '../com.github.copilot/extensions/tamagotchi/game/care.mjs';

test('Pet squeezes with hearts, Feed brings the chosen food from where it was served; reduced motion freezes', () => {
    const render = fx => {
        const calls = [];
        drawCare({ fillRect: (...args) => calls.push(args) }, fx, 120, 288, (...args) => calls.push(args), 'front');
        return calls;
    };
    const pet = startCare('pet', 100, false);
    const squeeze = careFrame(pet, 600);
    assert.ok(squeeze.scaleY < 1);
    assert.deepEqual(render(squeeze).map(([stamp]) => stamp), ['heart', 'heart']);
    assert.equal(careFrame(pet, pet.until), undefined);
    assert.equal(startCare('visit', 100, false), undefined);
    assert.equal(startCare('hug', 100, false), undefined);
    const foods = [0, 4].map(food => render(careFrame(startCare('feed', 100, false, { food }), 200))[0][0]);
    assert.deepEqual(foods, ['token', 'pizza']);
    const served = render(careFrame(startCare('feed', 0, false, { food: 3, from: [-80, -160] }), 0))[0];
    assert.deepEqual([served[0], served[1], served[2]], ['java', 40, 128], 'coffee starts at the kettle');
    const reduced = startCare('pet', 100, true);
    const first = careFrame(reduced, 100);
    assert.deepEqual(careFrame(reduced, 900), first);
    assert.deepEqual([first.dy, first.scaleX, first.scaleY], [0, 1, 1]);
});

test('the robot vacuum leaves its dock, cleans the bare-floor lane behind Blobby, and comes back', () => {
    const clean = startCare('clean', 0, false);
    const at = t => careFrame(clean, t).vacuum;
    assert.deepEqual(at(0), [...DOCK], 'it starts on the dock');
    assert.deepEqual(at(clean.until - clean.start - 1).map(Math.round), [...DOCK], 'and parks there again');
    const lane = Array.from({ length: 40 }, (_, i) => at(i * 90));
    // The Office floor plan (gen_blobby_room.py spread layout): rug at y 204-236, beanbag from y 280 at x 176-228.
    assert.ok(lane.every(([x, y]) => y + 16 <= 320 && x >= DOCK[0] && x + 46 <= 240), 'it stays on the floor in view');
    const out = lane.filter(([, y]) => y < DOCK[1] - 8);
    assert.ok(out.length && out.every(([x, y]) => y >= 236 && (x + 46 <= 176 || y + 16 <= 280)),
        'out on the lane it passes between the rug and the beanbag');
    const draws = (t, layer) => {
        const calls = [];
        drawCare({ fillRect: (...args) => calls.push(args), set fillStyle(v) {} }, careFrame(clean, t), 120, 300, () => {}, layer);
        return calls;
    };
    const mid = clean.start + 1500;
    assert.ok(draws(mid, 'back').length > ROOMBA.length && draws(mid, 'front').length === 0, 'out on the lane it passes behind Blobby');
    const body = draws(mid, 'back').filter(([, , w, h]) => !(w === 6 && h === 2)).slice(-ROOMBA.length - 3);
    assert.ok(body.length >= ROOMBA.length);
    const dust = t => draws(t, 'back').filter(([, , w, h]) => w === 6 && h === 2).length;
    assert.ok(dust(300) > dust(2400), 'dust disappears once the vacuum reaches it');
    assert.equal(dust(2400), 0);
    const calls = [];
    drawVacuum({ fillRect: (...args) => calls.push(args), set fillStyle(v) {} }, 0, 0, 0, 1);
    const width = Math.max(...calls.map(([x, , w]) => x + w)) - Math.min(...calls.map(([x]) => x));
    assert.ok(width >= 34 && width <= 44, `vacuum is ${width} px wide; Blobby is about 40 px`);
});

test('Play runs the toy routine: it rolls over, Blobby bumps it up three times, then catches it', () => {
    const play = startCare('play', 0, false, { toy: 'duck', from: [70, 4] });
    const frame = t => careFrame(play, t);
    assert.equal(frame(0).play.phase, 'roll');
    assert.ok(frame(400).play.ball[0] < frame(0).play.ball[0], 'the toy rolls toward Blobby');
    assert.ok(frame(PLAY.windUp - 10).scaleY < .9, 'Blobby winds up');
    const bumps = Array.from({ length: PLAY.bumps }, (_, i) => frame(PLAY.windUp + i * PLAY.bump + 60));
    assert.ok(bumps.every(f => f.play.phase === 'bump' && f.dy < 0), 'Blobby hops on every bump');
    const peak = frame(PLAY.windUp + PLAY.bump + PLAY.bump / 2).play.ball[1];
    assert.ok(peak < frame(PLAY.catch + 100).play.ball[1] - 20, 'the toy flies well above Blobby');
    assert.equal(frame(PLAY.catch + 100).play.phase, 'catch');
    assert.equal(play.until - play.start, PLAY.duration);
    const stamps = [];
    drawCare({ fillRect() {}, fillStyle: '' }, frame(PLAY.windUp + 200), 120, 288, name => stamps.push(name), 'front');
    assert.deepEqual(stamps, ['duck'], 'the toy itself is drawn');
    const still = startCare('play', 0, true, { toy: 'ball' });
    assert.equal(careFrame(still, 10).play.phase, 'catch', 'reduced motion shows the catch');
    assert.deepEqual(careFrame(still, 10), careFrame(still, 2000));
});

test('toys are data: each names a routine and its sounds, so a new toy needs no new animation code', () => {
    assert.deepEqual(TOYS.map(toy => toy.id), ['duck', 'ball'], 'in Room > Toy order');
    assert.equal(toyFor(1).id, 'ball');
    assert.equal(toyFor(99).id, 'duck', 'an unknown toy falls back to the first');
    for (const toy of TOYS) {
        assert.ok(ROUTINES[toy.routine], `${toy.id} uses a known routine`);
        const cues = playCues(toy.id);
        assert.ok(cues.every(([ms, sfx]) => ms >= 0 && ms < ROUTINES[toy.routine].duration && SFX[sfx]), `${toy.id} sounds exist`);
    }
    assert.ok(playCues('duck').some(([, sfx]) => sfx === 'squeak') && playCues('ball').some(([, sfx]) => sfx === 'bounce'),
        'the duck squeaks and the ball bounces');
    const frame = careFrame(startCare('play', 0, false, { toy: 'ball' }), 100);
    assert.equal(frame.half, TOYS[1].half);
});

test('sound effects are soft and short: triangle tones and quiet noise only, each one distinct', () => {
    const effects = Object.entries(SFX);
    assert.ok(effects.length >= 24);
    for (const [kind, steps] of effects) {
        assert.ok(steps.every(([voice]) => ['triangle', 'noise', 'rest'].includes(voice)), `${kind} has no harsh square lead`);
        assert.ok(steps.every(([voice, from, to]) => voice !== 'triangle' || (from >= 60 && to >= 60 && from <= 1400 && to <= 1400)),
            `${kind} keeps its tones in the shared range`);
        assert.ok(steps.every(([voice, , , , volume]) => voice !== 'noise' || volume <= .45), `${kind} keeps noise in the background`);
        const wav = sfxWav(steps);
        assert.equal(String.fromCharCode(...wav.subarray(0, 4)), 'RIFF');
        assert.equal(new DataView(wav.buffer).getUint32(24, true), 22050, `${kind} uses the shared rate`);
        assert.ok((wav.length - 44) / 22050 <= .55, `${kind} is short`);
        assert.ok(Math.max(...wav.subarray(44).map(s => Math.abs(s - 128))) <= 22, `${kind} is as quiet as the rest`);
        assert.equal(wav.at(-1), 128, `${kind} ends in silence`);
    }
    assert.equal(new Set(effects.map(([, steps]) => JSON.stringify(steps))).size, effects.length, 'no two effects sound the same');
});

test('each activity sounds like what it does', () => {
    const voices = kind => SFX[kind].map(([voice]) => voice);
    const tones = kind => SFX[kind].filter(([v]) => v === 'triangle');
    assert.ok(voices('feed').filter(v => v === 'noise').length >= 3 && SFX.feed.at(-1)[2] < SFX.feed.at(-1)[1], 'feed munches, then gulps down');
    assert.ok(voices('coffee')[0] === 'noise' && SFX.coffee[0][3] >= 200, 'coffee pours before the sip');
    assert.ok(tones('burp').some(([, from, to]) => from <= 170 && to < from), 'a full Blobby burps low');
    assert.ok(voices('work').filter(v => v === 'noise').length >= 4, 'work is a run of key clicks');
    assert.ok(voices('bath')[0] === 'noise' && tones('bath').every(([, from, to]) => to > from), 'bath splashes, bubbles rise');
    assert.ok(tones('squeak').some(([, from]) => from >= 900), 'the duck squeaks high');
    assert.ok(tones('bounce')[0][2] > tones('bounce')[0][1], 'the ball bops upward');
    assert.ok(voices('roll').every(v => v !== 'triangle'), 'a rolling toy is a soft rumble');
    assert.ok(SFX.clean.some(([v, from, , ms]) => v === 'noise' && from < 800 && ms >= 200), 'the vacuum whirrs');
    assert.ok(SFX.rest.at(-1)[2] < SFX.rest.at(-1)[1] && SFX.wake.at(-1)[2] > SFX.wake.at(-1)[1], 'lights off winds down, on winds up');
    assert.ok(voices('travel').filter(v => v === 'noise').length >= 3, 'travel is footsteps');
    const pitched = Object.values(SFX).flat().filter(([v]) => v === 'triangle').map(([, from]) => from);
    assert.ok(tones('nope').every(([, from]) => from <= Math.min(...pitched) + 60), 'a refusal is a low, soft "uh-uh"');
});

test('only opt-in care plays a quiet clip on the click, and blur or muting stops it', () => {
    const clips = [];
    let made = 0;
    class Audio {
        volume = 1;
        paused = false;
        constructor(src) { this.src = src; clips.push(this); }
        play() { return Promise.resolve(); }
        pause() { this.paused = true; }
    }
    const scope = { Audio, Blob, URL: { createObjectURL: () => `blob:${++made}` } };
    const sound = createCareSound(scope);
    assert.equal(sound.play('pet', sound.prepare('pet')), false);
    assert.equal(clips.length, 0);
    sound.setEnabled(true);
    assert.equal(sound.prepare('visit'), undefined);
    const first = sound.prepare('pet');
    assert.equal(sound.play('pet', first), true);
    assert.equal(clips.length, 1);
    assert.ok(clips[0].volume < 1);
    assert.equal(sound.play('pet', first), false, 'a click plays once');
    sound.cancel();
    assert.equal(clips[0].paused, true);
    assert.equal(sound.play('water', sound.prepare('water')), true, 'room activities have sounds too');
    assert.equal(sound.play('pet', sound.prepare('pet')), true);
    assert.equal(made, 2, 'clips are rendered once per cue');
    sound.setEnabled(false);
    assert.equal(clips.at(-1).paused, true);
});
