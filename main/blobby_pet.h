#pragma once

#include "blobby_art.h"
#include <stdbool.h>
#include <stdint.h>

#define BLOBBY_STARTERS 3
#define BLOBBY_CRATES ((BLOBBY_ITEMS - BLOBBY_STARTERS) * BLOBBY_SLOTS)
#define BLOBBY_XP_PER_CRATE 5
#define BLOBBY_XP_PER_LEVEL 10
#define BLOBBY_FOODS 5

typedef enum {
    BLOBBY_CLEAN, BLOBBY_REST, BLOBBY_PLAY, BLOBBY_HEAL, BLOBBY_BATH,
    BLOBBY_PAT, BLOBBY_HUG, BLOBBY_SQUASH,
} blobby_care_t;

typedef enum {
    BLOBBY_BED, BLOBBY_RUG, BLOBBY_CURTAIN, BLOBBY_WALL, BLOBBY_FLOOR,
    BLOBBY_CLOCK, BLOBBY_PLANT, BLOBBY_TOY, BLOBBY_DECOR_SPOTS,
} blobby_spot_t;
typedef enum {
    BLOBBY_DAWN, BLOBBY_MORNING, BLOBBY_AFTERNOON, BLOBBY_DUSK, BLOBBY_NIGHT, BLOBBY_SKY_COUNT,
} blobby_sky_t;

/* What the room art should show; zero means all needs are met. */
enum {
    BLOBBY_NEED_HUNGRY = 1, BLOBBY_NEED_DIRTY = 2, BLOBBY_NEED_MESSY = 4,
    BLOBBY_NEED_SAD = 8, BLOBBY_NEED_TIRED = 16, BLOBBY_NEED_SICK = 32,
};

typedef struct {
    const char *name;
    uint8_t level, cost, fuel, joy, energy;
} blobby_food_t;

typedef struct {
    uint16_t xp;
    uint16_t notes;
    uint8_t fuel, joy, energy, cache, tokens;
    uint8_t brightness, timeout, volume;
    uint8_t hatched, sleeping;
    uint8_t outfit[BLOBBY_SLOTS];
    uint8_t crates;
    uint8_t hygiene;
    uint8_t decor[BLOBBY_DECOR_SPOTS];
} blobby_pet_t;

extern const blobby_food_t blobby_foods[BLOBBY_FOODS];

blobby_pet_t blobby_new_pet(void);
bool blobby_valid(const blobby_pet_t *pet);
bool blobby_glitchy(const blobby_pet_t *pet);
unsigned blobby_needs(const blobby_pet_t *pet);
void blobby_tick(blobby_pet_t *pet, unsigned hours);
/* An accepted care action may be cosmetic; rejected actions leave the pet unchanged. */
bool blobby_care(blobby_pet_t *pet, blobby_care_t action);
bool blobby_feed(blobby_pet_t *pet, unsigned food);
void blobby_read(blobby_pet_t *pet);

unsigned blobby_level(unsigned xp);
const char *blobby_rank(unsigned xp);
bool blobby_food_unlocked(const blobby_pet_t *pet, unsigned food);
unsigned blobby_decor_level(blobby_spot_t spot, unsigned item);
unsigned blobby_decor_count(blobby_spot_t spot);
blobby_sky_t blobby_sky(int hour);
void blobby_upgrade_settings(blobby_pet_t *pet);
bool blobby_decor_unlocked(const blobby_pet_t *pet, blobby_spot_t spot, unsigned item);
bool blobby_set_decor(blobby_pet_t *pet, blobby_spot_t spot, unsigned item);

bool blobby_unlocked(const blobby_pet_t *pet, blobby_slot_t slot, unsigned index);
unsigned blobby_unlocked_count(const blobby_pet_t *pet);
unsigned blobby_crates_waiting(const blobby_pet_t *pet);
/* Unlocks the next item; returns false when no crate is waiting. */
bool blobby_open_crate(blobby_pet_t *pet, blobby_slot_t *slot, unsigned *index);
/* Equips an unlocked item; returns false and leaves the outfit unchanged otherwise. */
bool blobby_equip(blobby_pet_t *pet, blobby_slot_t slot, unsigned index);
/* The outfit to draw, with sleep, glitch, and low-mood states taking over the pose or face. */
blobby_outfit_t blobby_outfit(const blobby_pet_t *pet);

#ifdef CONFIG_BLOBBY_DEV_MODE
typedef enum {
    BLOBBY_DEV_HATCH, BLOBBY_DEV_HEALTHY, BLOBBY_DEV_NO_TOKENS, BLOBBY_DEV_STALE,
    BLOBBY_DEV_LOW_VIBES, BLOBBY_DEV_LOW_UPTIME, BLOBBY_DEV_PECKISH,
    BLOBBY_DEV_CRATE_READY, BLOBBY_DEV_ALL_UNLOCKED, BLOBBY_DEV_STINKY, BLOBBY_DEV_MESSY,
    BLOBBY_DEV_LEVEL_UP, BLOBBY_DEV_FULL_ASLEEP, BLOBBY_DEV_DESK, BLOBBY_DEV_COUNT,
} blobby_dev_t;

blobby_pet_t blobby_dev_pet(blobby_dev_t scenario);
#endif
