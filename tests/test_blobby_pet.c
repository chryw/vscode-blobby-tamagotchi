#include "blobby_pet.h"
#include "blobby_save_export.h"
#include <assert.h>
#include <string.h>

static void test_care(void)
{
    blobby_pet_t pet = blobby_new_pet();
    assert(blobby_valid(&pet));
    blobby_tick(&pet, 12);
    assert(pet.fuel == 80);

    pet.hatched = true;
    blobby_tick(&pet, 500);
    assert(pet.sleeping && pet.fuel == 32 && pet.hygiene == 58 && !blobby_glitchy(&pet));
    blobby_tick(&pet, 500);
    assert(pet.fuel == 32 && pet.hatched);
    assert(!blobby_feed(&pet, 4) && pet.sleeping);
    assert(blobby_feed(&pet, 0) && !pet.sleeping);
    assert(pet.fuel == 67 && pet.tokens == 4 && pet.xp == 1);
    blobby_feed(&pet, 0);
    pet.sleeping = true;
    assert(blobby_feed(&pet, 0) && !pet.sleeping);
    assert(pet.fuel == 100 && pet.tokens == 3 && pet.xp == 2);

    pet.fuel = 1;
    assert(blobby_glitchy(&pet) && (blobby_needs(&pet) & BLOBBY_NEED_SICK));
    assert(blobby_care(&pet, BLOBBY_HEAL) && !blobby_glitchy(&pet));
    assert(!blobby_care(&pet, BLOBBY_HEAL));
    blobby_read(&pet);
    assert(pet.xp == 5 && pet.tokens == 5);
    pet.tokens = 0;
    assert(blobby_feed(&pet, 0) && pet.fuel == 40 && pet.tokens == 0 && pet.xp == 5);
    assert(!blobby_feed(&pet, 1));

    assert(blobby_care(&pet, BLOBBY_BATH) && pet.hygiene == 100 && pet.xp == 6);
    pet.sleeping = true;
    assert(blobby_care(&pet, BLOBBY_BATH) && !pet.sleeping && pet.xp == 6);
    pet.cache = 45;
    assert(blobby_care(&pet, BLOBBY_SQUASH) && blobby_care(&pet, BLOBBY_SQUASH) && pet.cache == 5);
    assert(!blobby_care(&pet, BLOBBY_SQUASH) && pet.xp == 6);
    pet.energy = 9;
    pet.sleeping = true;
    assert(!blobby_care(&pet, BLOBBY_PLAY) && pet.sleeping);
    pet.joy = 99;
    assert(blobby_care(&pet, BLOBBY_PAT) && pet.joy == 100 && !pet.sleeping);
    pet.sleeping = true;
    assert(blobby_care(&pet, BLOBBY_PLAY) && !pet.sleeping && pet.energy == 9 && pet.xp == 6);
}

static void test_unlocks(void)
{
    blobby_pet_t pet = blobby_new_pet();
    assert(blobby_level(0) == 1 && blobby_level(BLOBBY_XP_PER_LEVEL) == 2 && blobby_level(UINT16_MAX) == 99);
    assert(blobby_food_unlocked(&pet, 1) && !blobby_food_unlocked(&pet, 2) && !blobby_food_unlocked(&pet, BLOBBY_FOODS));
    assert(!blobby_set_decor(&pet, BLOBBY_BED, 1) && pet.decor[BLOBBY_BED] == 0);
    pet.xp = BLOBBY_XP_PER_LEVEL;
    assert(blobby_set_decor(&pet, BLOBBY_BED, 1) && !blobby_set_decor(&pet, BLOBBY_RUG, 1));
    assert(blobby_decor_level(BLOBBY_RUG, 3) == 7 && blobby_valid(&pet));
    assert(!blobby_set_decor(&pet, BLOBBY_CURTAIN, 1));
    pet.xp = 20;
    assert(blobby_set_decor(&pet, BLOBBY_CURTAIN, 1) && blobby_valid(&pet));
    assert(!blobby_set_decor(&pet, BLOBBY_CURTAIN, 2));
    pet.xp = 0;
    assert(!blobby_valid(&pet));

    /* Every level from 2 to 7 unlocks at least one food or decor item. */
    for (unsigned level = 2; level <= 7; ++level) {
        bool found = false;
        for (unsigned f = 0; f < BLOBBY_FOODS; ++f) found |= blobby_foods[f].level == level;
        for (unsigned s = 0; s < BLOBBY_DECOR_SPOTS; ++s)
            for (unsigned i = 0; i < blobby_decor_count((blobby_spot_t)s); ++i)
                found |= blobby_decor_level((blobby_spot_t)s, i) == level;
        assert(found);
    }
}

static void test_sky_and_legacy_settings(void)
{
    assert(blobby_sky(-1) == BLOBBY_MORNING);
    assert(blobby_sky(4) == BLOBBY_NIGHT && blobby_sky(5) == BLOBBY_DAWN);
    assert(blobby_sky(7) == BLOBBY_DAWN && blobby_sky(8) == BLOBBY_MORNING);
    assert(blobby_sky(11) == BLOBBY_MORNING && blobby_sky(12) == BLOBBY_AFTERNOON);
    assert(blobby_sky(16) == BLOBBY_AFTERNOON && blobby_sky(17) == BLOBBY_DUSK);
    assert(blobby_sky(19) == BLOBBY_DUSK && blobby_sky(20) == BLOBBY_NIGHT);
    blobby_pet_t old = blobby_new_pet();
    old.brightness = 40;
    old.timeout = 3;
    old.volume = 0;
    blobby_upgrade_settings(&old);
    assert(blobby_valid(&old) && old.brightness == 50 && old.timeout == 2 && old.volume == 50);
    old.brightness = 100;
    old.timeout = 0;
    blobby_upgrade_settings(&old);
    assert(old.brightness == 100 && old.timeout == 0);
}

static void test_crates(void)
{
    blobby_pet_t pet = blobby_new_pet();
    blobby_slot_t slot;
    unsigned index;
    assert(blobby_unlocked(&pet, BLOBBY_GEAR, 0) && blobby_unlocked(&pet, BLOBBY_GEAR, 3));
    assert(!blobby_unlocked(&pet, BLOBBY_GEAR, 4) && !blobby_unlocked(&pet, BLOBBY_LOOK, 3));
    assert(!blobby_equip(&pet, BLOBBY_LOOK, 3) && pet.outfit[BLOBBY_LOOK] == 0);
    assert(!blobby_open_crate(&pet, &slot, &index));

    pet.xp = 9;
    assert(blobby_crates_waiting(&pet) == 1);
    assert(blobby_open_crate(&pet, &slot, &index) && slot == BLOBBY_LOOK && index == 3);
    assert(!blobby_open_crate(&pet, &slot, &index));
    assert(blobby_equip(&pet, BLOBBY_LOOK, 3) && blobby_valid(&pet));

    pet.xp = 4;
    pet.crates = 3;
    assert(blobby_crates_waiting(&pet) == 0);
    pet.xp = 20;
    assert(blobby_open_crate(&pet, &slot, &index) && slot == BLOBBY_GEAR && index == 4);

    pet.xp = UINT16_MAX;
    pet.crates = 0;
    bool seen[BLOBBY_SLOTS][BLOBBY_ITEMS + 1] = { { false } };
    while (blobby_open_crate(&pet, &slot, &index)) {
        assert(!seen[slot][index]);
        seen[slot][index] = true;
    }
    assert(pet.crates == BLOBBY_CRATES && blobby_unlocked_count(&pet) == BLOBBY_SLOTS * BLOBBY_ITEMS);
    for (unsigned s = 0; s < BLOBBY_SLOTS; ++s)
        for (unsigned i = 0; i < blobby_choices((blobby_slot_t)s); ++i)
            assert(blobby_unlocked(&pet, (blobby_slot_t)s, i));

    pet.outfit[BLOBBY_GEAR] = BLOBBY_ITEMS + 1;
    assert(!blobby_valid(&pet));
}

static void test_outfit_states(void)
{
    blobby_pet_t pet = blobby_new_pet();
    pet.outfit[BLOBBY_MOVE] = 1;
    pet.sleeping = true;
    blobby_outfit_t outfit = blobby_outfit(&pet);
    assert(outfit.move == BLOBBY_MOVE_NAP && outfit.emote == BLOBBY_EMOTE_ASLEEP);
    pet.sleeping = false;
    pet.cache = 90;
    outfit = blobby_outfit(&pet);
    assert(outfit.move == BLOBBY_MOVE_DIZZY && outfit.emote == pet.outfit[BLOBBY_EMOTE]);
    pet.cache = 0;
    pet.joy = 20;
    assert(blobby_outfit(&pet).emote == BLOBBY_EMOTE_GRUMPY && blobby_needs(&pet) == BLOBBY_NEED_SAD);
    pet.energy = 20;
    assert(blobby_outfit(&pet).emote == BLOBBY_EMOTE_SLEEPY);
}

#ifdef CONFIG_BLOBBY_DEV_MODE
static void test_dev_scenarios(void)
{
    for (unsigned i = 0; i < BLOBBY_DEV_COUNT; ++i) {
        blobby_pet_t pet = blobby_dev_pet((blobby_dev_t)i);
        assert(blobby_valid(&pet));
        assert(pet.hatched == (i != BLOBBY_DEV_HATCH));
        assert(pet.notes == 0 && pet.sleeping == (i == BLOBBY_DEV_FULL_ASLEEP));
    }
    blobby_pet_t stinky = blobby_dev_pet(BLOBBY_DEV_STINKY), messy = blobby_dev_pet(BLOBBY_DEV_MESSY);
    assert(blobby_needs(&stinky) == BLOBBY_NEED_DIRTY && blobby_needs(&messy) == BLOBBY_NEED_MESSY);
    blobby_pet_t level = blobby_dev_pet(BLOBBY_DEV_LEVEL_UP);
    assert(blobby_feed(&level, 0) && blobby_level(level.xp) == 2);

    blobby_pet_t pet = blobby_dev_pet(BLOBBY_DEV_NO_TOKENS);
    assert(blobby_glitchy(&pet) && pet.tokens == 0);
    blobby_care(&pet, BLOBBY_HEAL);
    assert(!blobby_glitchy(&pet));
    blobby_feed(&pet, 0);
    assert(pet.fuel == 40 && pet.tokens == 0);

    pet = blobby_dev_pet(BLOBBY_DEV_CRATE_READY);
    assert(blobby_crates_waiting(&pet) == 1 && !blobby_unlocked(&pet, BLOBBY_LOOK, 3));
    pet = blobby_dev_pet(BLOBBY_DEV_ALL_UNLOCKED);
    assert(blobby_crates_waiting(&pet) == 0);
    assert(blobby_equip(&pet, BLOBBY_GEAR, BLOBBY_ITEMS));
    pet = blobby_dev_pet(BLOBBY_DEV_HATCH);
    assert(pet.crates == 0 && pet.outfit[BLOBBY_GEAR] == 0);
}
#endif

static uint8_t a[BLOBBY_ART_BYTES(0)], b[BLOBBY_ART_BYTES(0)];

static bool differs(blobby_outfit_t one, blobby_outfit_t other, unsigned frame)
{
    blobby_art_render(a, 0, one, frame, 0);
    blobby_art_render(b, 0, other, frame, 0);
    return memcmp(a, b, sizeof(a)) != 0;
}

static void test_art(void)
{
    for (unsigned slot = 0; slot < BLOBBY_SLOTS; ++slot) {
        for (unsigned i = 0; i < blobby_choices((blobby_slot_t)slot); ++i) {
            const char *name = blobby_item_name((blobby_slot_t)slot, i);
            assert(*name && strlen(name) <= 18);
            for (unsigned j = 0; j < i; ++j) {
                blobby_outfit_t one = { 0, 0, 0, 0 }, other = { 0, 0, 0, 0 };
                ((uint8_t *)&one)[slot] = (uint8_t)i;
                ((uint8_t *)&other)[slot] = (uint8_t)j;
                bool distinct = false;
                for (unsigned frame = 0; frame < 24 && !distinct; ++frame) distinct = differs(one, other, frame);
                assert(distinct);
            }
        }
    }
    for (unsigned m = 0; m < BLOBBY_ITEMS; ++m)
        for (unsigned f = 0; f < blobby_art_frames(m); ++f) assert(blobby_art_frame_ms(m, f) >= 40);

    /* Every wearable shows up in every move, except where VS Code hides it:
       hats sit out Upvoted and Infinite Loop, eyewear sits out baked-face moves,
       and nothing rides along during Cold Start. */
    enum { COLD_START = 9, UPVOTED = 10, DEAL_WITH_IT = 11, NO_COMMENT = 13, FLAKY_TEST = 14 };
    for (unsigned g = 1; g <= BLOBBY_ITEMS; ++g) {
        const char *name = blobby_item_name(BLOBBY_GEAR, g);
        const bool eyewear = !strcmp(name, "Shades") || !strcmp(name, "Nerd Glasses");
        for (unsigned m = 0; m < BLOBBY_ITEMS; ++m) {
            const bool hidden = m == COLD_START ||
                (!eyewear && (m == UPVOTED || m == BLOBBY_MOVE_DIZZY)) ||
                (eyewear && (m == UPVOTED || m == DEAL_WITH_IT || m == NO_COMMENT || m == FLAKY_TEST ||
                             m == BLOBBY_MOVE_DIZZY));
            bool seen = false;
            for (unsigned f = 0; f < blobby_art_frames(m) && !seen; ++f)
                seen = differs((blobby_outfit_t){ 0, (uint8_t)m, 0, 0 }, (blobby_outfit_t){ 0, (uint8_t)m, 0, (uint8_t)g }, f);
            assert(seen != hidden);
        }
    }

    /* Emotes only replace eyes on eyeless frames; baked faces such as Sleep Mode keep theirs. */
    assert(differs((blobby_outfit_t){ 0, 0, 0, 0 }, (blobby_outfit_t){ 0, 0, 4, 0 }, 0));
    for (unsigned f = 0; f < blobby_art_frames(BLOBBY_MOVE_NAP); ++f)
        assert(!differs((blobby_outfit_t){ 0, BLOBBY_MOVE_NAP, 0, 0 }, (blobby_outfit_t){ 0, BLOBBY_MOVE_NAP, 4, 0 }, f));

    /* Blinking closes the default eyes; untouched pixels stay transparent. */
    const blobby_outfit_t plain = { 0, 0, 0, 0 };
    const unsigned cells = BLOBBY_ART_W * BLOBBY_ART_H;
    blobby_art_render(a, 0, plain, 0, 0);
    blobby_art_render(b, 0, plain, 0, BLOBBY_ART_BLINK);
    assert(memcmp(a, b, sizeof(a)) != 0 && a[cells * 2] == 0);

    /* Half scale keeps every 2x2 block of the full render; facing left mirrors the whole sprite. */
    static uint8_t half[BLOBBY_ART_BYTES(1)];
    blobby_art_render(half, 1, plain, 0, 0);
    const unsigned hw = BLOBBY_ART_W / 2, hcells = hw * (BLOBBY_ART_H / 2);
    unsigned opaque = 0;
    for (unsigned y = 0; y < BLOBBY_ART_H / 2; ++y)
        for (unsigned x = 0; x < hw; ++x) {
            const unsigned full = 2 * y * BLOBBY_ART_W + 2 * x;
            assert(half[hcells * 2 + y * hw + x] == a[cells * 2 + full]);
            if (a[cells * 2 + full])
                assert(((uint16_t *)half)[y * hw + x] == ((uint16_t *)a)[full]);
            opaque += half[hcells * 2 + y * hw + x] != 0;
        }
    assert(opaque > 300);
    blobby_art_render(b, 0, plain, 0, BLOBBY_ART_LEFT);
    for (unsigned y = 0; y < BLOBBY_ART_H; ++y)
        for (unsigned x = 0; x < BLOBBY_ART_W; ++x)
            assert(a[cells * 2 + y * BLOBBY_ART_W + x] == b[cells * 2 + y * BLOBBY_ART_W + BLOBBY_ART_W - 1 - x]);
    blobby_art_render(b, 0, plain, 0, BLOBBY_ART_SILHOUETTE);
    assert(!memcmp(a + cells * 2, b + cells * 2, cells));
}

static void test_save_export(void)
{
    blobby_pet_t pet = blobby_new_pet();
    pet.hatched = true;
    pet.xp = 10;
    pet.notes = 1U << 3;
    pet.decor[BLOBBY_BED] = 1;
    char json[BLOBBY_EXPORT_CAPACITY];
    assert(!blobby_save_export(json, 20, &pet));
    assert(blobby_save_export(json, sizeof(json), &pet));
    assert(strstr(json, "\"format\": \"blobby-save\""));
    assert(strstr(json, "\"xp\": 10"));
    assert(strstr(json, "\"hatched\": true"));
    assert(strstr(json, "\"completedSlots\": 8"));
    assert(strstr(json, "\"decor\": [1, 0]"));
    assert(!strstr(json, "clock") && !strstr(json, "password") && !strstr(json, "ssid"));
}

int main(void)
{
    test_care();
    test_unlocks();
    test_sky_and_legacy_settings();
    test_crates();
    test_outfit_states();
#ifdef CONFIG_BLOBBY_DEV_MODE
    test_dev_scenarios();
#endif
    test_art();
    test_save_export();
}
