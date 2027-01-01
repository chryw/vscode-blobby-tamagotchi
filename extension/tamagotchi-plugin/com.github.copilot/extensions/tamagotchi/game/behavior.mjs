// What Blobby does on its own. Every Closet Move and Emote has a rule saying when Blobby may play it unprompted:
// its mood, what the agents are doing, which room it is in, where it stands, and whether it can play while walking.
// A move or emote without conditions it matches only plays as a Closet demo. checks/behavior.mjs fails when a move
// or emote has no entry here, so anything new or unlocked has to say where it belongs before it ships.

// The states a rule can ask for. `status` is the agents' state; `spot` is a named place in a room.
export const CONTEXT = Object.freeze({
    mood: ['asleep', 'glitchy', 'sleepy', 'grumpy', undefined],
    status: ['quiet', 'running', 'needsInput', 'errors'],
    place: ['office', 'nook', 'lounge', 'greenhouse'],
    spot: ['desk', undefined],
    walking: [false, true],
});
// These moods take over Blobby: only rules written for them play.
const STRONG = new Set(['asleep', 'glitchy']);
const DEMO = 'demo';

// Keyed by the names in pet.cjs ITEM_NAMES, so the table reads like the Closet.
export const MOVE_RULES = Object.freeze({
    'Standby': { walking: true },
    'Rendering': DEMO, 'Clap for CI': DEMO,
    // Typing at the computer: only at the Office desk, while agents are working.
    'Vibe Coding': { status: 'running', place: 'office', spot: 'desk' },
    'Diffusing': DEMO, 'Approve All': DEMO, 'Gradient Descent': DEMO, 'Jump to Def': DEMO, 'Flatten': DEMO,
    'Cold Start': DEMO, 'Upvoted': DEMO, 'Deal With It': DEMO, 'Text to Speech': DEMO, 'No Comment': DEMO,
    'Flaky Test': DEMO,
    'Infinite Loop': { mood: 'glitchy', walking: true },
    // Asleep, Blobby only moves when it is carried back to the Office.
    'Sleep Mode': { mood: 'asleep', walking: true },
    'Wake Word': DEMO, 'Verbose Mode': DEMO, 'Streaming': DEMO, 'Context Limit': DEMO,
    // Waiting for your reply reads the same in every room.
    'Waiting on CI': { status: 'needsInput' },
    'Code Review': DEMO, 'Segfault': DEMO,
});

export const EMOTE_RULES = Object.freeze({
    'Neutral': { walking: true },
    'Content': { status: 'quiet', walking: true },
    'Happy': DEMO, 'Wink': DEMO, 'Heart Eyes': DEMO, 'Starstruck': DEMO, 'Overwhelmed': DEMO, 'Shook': DEMO,
    'Grumpy': [{ status: 'errors', walking: true }, { mood: 'grumpy', walking: true }],
    'Sparkly': DEMO,
    'Sleepy': [{ mood: 'sleepy', walking: true }, { mood: 'asleep', walking: true }],
    'Side-Eye': DEMO,
    'Thinking Hard': { status: 'needsInput', walking: true },
    'Crying': DEMO, 'Blushing': DEMO,
    'Determined': { status: 'running', place: 'office', spot: 'desk' },
    'Coin Eyes': DEMO, 'Smile': DEMO, 'Gasp': DEMO, 'Unimpressed': DEMO,
    'Glitched': { mood: 'glitchy', walking: true },
    'Squint': DEMO, 'Burnout': DEMO, 'Overclocked': DEMO,
});

const CONDITIONS = ['mood', 'status', 'place', 'spot'];
const rulesOf = rule => rule === DEMO ? [] : [rule].flat();

// Whether a rule allows playing in this context. A rule without `walking: true` only plays standing still.
export function matches(rule, context) {
    if (context.walking && !rule.walking) return false;
    if (STRONG.has(context.mood) && rule.mood !== context.mood) return false;
    return CONDITIONS.every(key => rule[key] === undefined || rule[key] === context[key]);
}

// The most specific rule that matches wins; between equals, the earlier one in the Closet.
function pick(table, names, context) {
    let best = -1, score = -1;
    names.forEach((name, index) => {
        for (const rule of rulesOf(table[name])) {
            const n = CONDITIONS.filter(key => rule[key] !== undefined).length;
            if (matches(rule, context) && n > score) [best, score] = [index, n];
        }
    });
    return best;
}

// Blobby's own move and emote for this moment. `names` is pet.cjs ITEM_NAMES.
export function idlePose(names, context) {
    return { move: pick(MOVE_RULES, names[1], context), emote: pick(EMOTE_RULES, names[2], context) };
}

// Where Blobby should head on its own, if anywhere: to the desk while agents work in the Office.
export function idleGoal({ status, place, mood }) {
    return status === 'running' && place === 'office' && !STRONG.has(mood) ? 'desk' : undefined;
}

export const agentStatus = agents => !agents || agents.error ? 'quiet'
    : agents.needsInput ? 'needsInput' : agents.errors ? 'errors' : agents.running ? 'running' : 'quiet';
