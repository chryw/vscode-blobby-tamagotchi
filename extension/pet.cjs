// Blobby's care rules, ported from main/blobby_pet.c so VS Code plays by the Passport's rules.
// shortcut: hand-copied names and numbers; generate them from the firmware sources if they start to drift.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.BlobbyPet = factory();
})(typeof self !== 'undefined' ? self : this, () => {
    const ITEMS = 24, STARTERS = 3, SLOTS = 4;
    const XP_PER_CRATE = 5, XP_PER_LEVEL = 10;
    const CRATES = (ITEMS - STARTERS) * SLOTS;
    const SLOT_NAMES = ['Look', 'Move', 'Emote', 'Gear'];
    const SPOTS = ['bed', 'rug', 'curtain', 'wall', 'floor', 'clock', 'plant', 'toy'];
    const CATEGORY_NAMES = ['Bean bag', 'Rug', 'Curtains', 'Wallpaper', 'Floor', 'Clock', 'Plant', 'Toy'];
    const FOODS = [
        { name: 'Token Bites', level: 1, cost: 1, fuel: 35, joy: 0, energy: 0 },
        { name: 'Accept-All Cookie', level: 1, cost: 1, fuel: 20, joy: 10, energy: 0 },
        { name: 'Micro Chips', level: 2, cost: 1, fuel: 25, joy: 0, energy: 10 },
        { name: 'Java Coffee', level: 1, cost: 0, fuel: 5, joy: 0, energy: 30 },
        { name: 'Prompt Pizza', level: 4, cost: 2, fuel: 60, joy: 15, energy: 0 },
    ];
    const DECOR_NAMES = [
        ['Purple Beanbag', 'Mint Beanbag', 'Sunset Beanbag', 'Rose Beanbag'],
        ['Oatmeal Rug', 'Dark Mode Rug', 'Merge Green Rug', 'Hotfix Rug'],
        ['Brick Curtains', 'Sea Glass'],
        ['Midnight Dot', 'Seafoam Dot'],
        ['Warm Oak', 'Smoked Planks'],
        ['Silver Clock', 'Mint Clock'],
        ['Desk Fern', 'Lime in Clay'],
        ['Rubber Duck', 'Pixel Ball'],
    ];
    const ITEM_NAMES = [
        ['Stable', 'Insiders', 'Exploration', 'Hotfix', 'Warning', 'All Green', 'Purple Prose', 'Rose-Tinted',
            'Light Mode', 'Dark Mode', 'Deep Research', 'Hallucination', 'Deprecated', 'Cold Brew', 'Legacy Code',
            'Latent Space', 'Terminal', 'Prompt Cache', 'Fuzz Test', 'Embeddings', 'Sandbox', 'Rewrite in Rust',
            'Fresh Clone', 'Overfit'],
        ['Standby', 'Rendering', 'Clap for CI', 'Vibe Coding', 'Diffusing', 'Approve All', 'Gradient Descent',
            'Jump to Def', 'Flatten', 'Cold Start', 'Upvoted', 'Deal With It', 'Text to Speech', 'No Comment',
            'Flaky Test', 'Infinite Loop', 'Sleep Mode', 'Wake Word', 'Verbose Mode', 'Streaming', 'Context Limit',
            'Waiting on CI', 'Code Review', 'Segfault'],
        ['Neutral', 'Content', 'Happy', 'Wink', 'Heart Eyes', 'Starstruck', 'Overwhelmed', 'Shook', 'Grumpy',
            'Sparkly', 'Sleepy', 'Side-Eye', 'Thinking Hard', 'Crying', 'Blushing', 'Determined', 'Coin Eyes',
            'Smile', 'Gasp', 'Unimpressed', 'Glitched', 'Squint', 'Burnout', 'Overclocked'],
        ['No Gear', 'Rubber Duck', 'Cowboy Hat', 'Headphones', 'Baseball Cap', 'Hard Hat', 'Halo', 'Crown',
            'Propeller Hat', 'Grad Cap', 'Top Hat & Monocle', 'Firefighter Helmet', 'Pilot Goggles',
            'Dark Sailor Hat', 'Chef Hat', 'Shades', 'Bamboo Hat', 'Straw Hat', 'Nerd Glasses', 'Pink Party Hat',
            'Wizard Hat', 'Light Sailor Hat', 'Spinner Hat', 'Leaning Party Hat', 'Artist Beret'],
    ];
    const NEED = { hungry: 1, dirty: 2, messy: 4, sad: 8, tired: 16, sick: 32 };
    const clamp = (value, max) => Math.max(0, Math.min(value, max));

    function newPet() {
        return {
            xp: 0, fuel: 80, joy: 70, energy: 85, cache: 0, tokens: 5, hygiene: 90,
            hatched: true, sleeping: false, crates: 0, outfit: [0, 0, 0, 0], decor: [0, 0, 0, 0, 0, 0, 0, 0],
        };
    }

    const level = xp => 1 + Math.min(Math.floor(xp / XP_PER_LEVEL), 98);
    const rank = xp => xp < 10 ? 'Base Model' : xp < 30 ? 'Fine-Tuned' : xp < 80 ? 'Agentic' : xp < 200 ? 'Frontier' : 'Staff Blob';
    const gainXp = (pet, amount) => { pet.xp = clamp(pet.xp + amount, 65535); };
    const glitchy = pet => pet.cache >= 80 || pet.fuel <= 10;
    const foodUnlocked = (pet, food) => food >= 0 && food < FOODS.length && level(pet.xp) >= FOODS[food].level;
    const choices = slot => slot === 3 ? ITEMS + 1 : ITEMS;
    const decorCount = spot => spot <= 1 ? 4 : 2;

    function needs(pet) {
        return (pet.fuel <= 30 ? NEED.hungry : 0) | (pet.hygiene <= 30 ? NEED.dirty : 0) |
            (pet.cache >= 60 ? NEED.messy : 0) | (pet.joy <= 30 ? NEED.sad : 0) |
            (pet.energy <= 25 ? NEED.tired : 0) | (glitchy(pet) ? NEED.sick : 0);
    }

    function tick(pet, hours) {
        if (!pet.hatched || pet.sleeping || hours <= 0) return;
        hours = Math.min(hours, 8);
        pet.fuel = clamp(pet.fuel - hours * 6, 100);
        pet.joy = clamp(pet.joy - hours * 3, 100);
        pet.energy = clamp(pet.energy - hours * 5, 100);
        pet.hygiene = clamp(pet.hygiene - hours * 4, 100);
        pet.cache = clamp(pet.cache + hours * 5, 100);
        if (hours === 8 || pet.energy <= 10 || pet.fuel <= 10) pet.sleeping = true;
    }

    function feed(pet, food) {
        if (!foodUnlocked(pet, food)) return false;
        const f = FOODS[food];
        if (pet.fuel === 100 && f.cost) { pet.sleeping = false; return true; }
        if (pet.tokens < f.cost) {
            // Never strand an offline pet: an empty wallet still finds a few crumbs.
            if (food) return false;
            pet.sleeping = false;
            pet.fuel = clamp(pet.fuel + 15, 100);
            return true;
        }
        pet.tokens -= f.cost;
        pet.sleeping = false;
        pet.fuel = clamp(pet.fuel + f.fuel, 100);
        pet.joy = clamp(pet.joy + f.joy, 100);
        pet.energy = clamp(pet.energy + f.energy, 100);
        if (f.cost) gainXp(pet, 1);
        return true;
    }

    // Accepted actions may be cosmetic; rejected actions leave the pet unchanged.
    function care(pet, action) {
        switch (action) {
            case 'clean':
                if (pet.cache === 0) return false;
                pet.cache = 0;
                break;
            case 'rest':
                if (pet.sleeping) { pet.sleeping = false; return true; }
                pet.sleeping = true;
                pet.energy = 100;
                return true;
            case 'play':
                if (pet.joy === 100) { pet.sleeping = false; return true; }
                if (pet.energy < 10) return false;
                pet.joy = clamp(pet.joy + 15, 100);
                pet.energy = clamp(pet.energy - 5, 100);
                break;
            case 'heal':
                if (!glitchy(pet)) return false;
                pet.fuel = Math.max(pet.fuel, 25);
                pet.cache = 0;
                break;
            case 'bath':
                if (pet.hygiene === 100) { pet.sleeping = false; return true; }
                pet.hygiene = 100;
                pet.joy = clamp(pet.joy + 5, 100);
                break;
            // Gestures are quick affection, not a grind: no XP.
            case 'pat': case 'hug':
                pet.joy = clamp(pet.joy + (action === 'pat' ? 1 : 2), 100);
                pet.sleeping = false;
                return true;
            case 'squash':
                if (pet.cache < 20) return false;
                pet.cache -= 20;
                return true;
            default:
                return false;
        }
        pet.sleeping = false;
        gainXp(pet, 1);
        return true;
    }

    function read(pet) {
        gainXp(pet, 2);
        pet.tokens = clamp(pet.tokens + 2, 99);
    }

    function unlocked(pet, slot, index) {
        if (slot < 0 || slot >= SLOTS || index < 0 || index >= choices(slot)) return false;
        if (slot === 3) {
            if (index === 0) return true;
            --index;
        }
        return index < STARTERS || (index - STARTERS) * SLOTS + slot < pet.crates;
    }

    const cratesWaiting = pet => Math.max(0, Math.min(Math.floor(pet.xp / XP_PER_CRATE), CRATES) - pet.crates);

    function openCrate(pet) {
        if (!cratesWaiting(pet)) return undefined;
        const crate = pet.crates++;
        const slot = crate % SLOTS;
        return { slot, index: STARTERS + Math.floor(crate / SLOTS) + (slot === 3 ? 1 : 0) };
    }

    function equip(pet, slot, index) {
        if (!unlocked(pet, slot, index)) return false;
        pet.outfit[slot] = index;
        return true;
    }

    function decorLevel(spot, item) {
        if (!item) return 1;
        if (spot <= 1) return 2 * item + (spot === 1 ? 1 : 0);
        return 3 + spot - 2;
    }

    const decorUnlocked = (pet, spot, item) => item >= 0 && item < decorCount(spot) && level(pet.xp) >= decorLevel(spot, item);

    function setDecor(pet, spot, item) {
        if (!decorUnlocked(pet, spot, item)) return false;
        pet.decor[spot] = item;
        return true;
    }

    // The mood that takes over the drawn pet, in the Passport's order of precedence.
    const mood = pet => pet.sleeping ? 'asleep' : glitchy(pet) ? 'glitchy' : pet.energy <= 25 ? 'sleepy' : pet.joy <= 30 ? 'grumpy' : undefined;

    return {
        ITEMS, SLOTS, CRATES, XP_PER_CRATE, XP_PER_LEVEL, SLOT_NAMES, SPOTS, CATEGORY_NAMES, FOODS, DECOR_NAMES, ITEM_NAMES, NEED,
        newPet, level, rank, glitchy, needs, tick, feed, care, read, foodUnlocked, unlocked, cratesWaiting, openCrate,
        equip, decorLevel, decorCount, decorUnlocked, setDecor, mood, itemName: (slot, index) => ITEM_NAMES[slot][index] ?? '',
    };
});
