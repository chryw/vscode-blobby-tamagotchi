#ifdef ESP_PLATFORM
#include "sdkconfig.h"
#endif
#include "blobby_pet.h"

const blobby_food_t blobby_foods[BLOBBY_FOODS] = {
    { "Token Bites", 1, 1, 35, 0, 0 },
    { "Accept-All Cookie", 1, 1, 20, 10, 0 },
    { "Micro Chips", 2, 1, 25, 0, 10 },
    { "Java", 3, 1, 5, 0, 30 },
    { "Prompt Pizza", 4, 2, 60, 15, 0 },
};

static unsigned limit(unsigned quantity, unsigned cap)
{
    return quantity < cap ? quantity : cap;
}

static unsigned drain(unsigned value, unsigned amount)
{
    return value > amount ? value - amount : 0;
}

static void gain_xp(blobby_pet_t *pet, unsigned amount)
{
    pet->xp = (uint16_t)limit(pet->xp + amount, UINT16_MAX);
}

blobby_pet_t blobby_new_pet(void)
{
    return (blobby_pet_t){
        .fuel = 80, .joy = 70, .energy = 85, .tokens = 5, .hygiene = 90,
        .brightness = 70, .timeout = 3,
    };
}

#ifdef CONFIG_BLOBBY_DEV_MODE
blobby_pet_t blobby_dev_pet(blobby_dev_t scenario)
{
    blobby_pet_t pet = blobby_new_pet();
    pet.hatched = scenario != BLOBBY_DEV_HATCH;
    switch (scenario) {
    case BLOBBY_DEV_HEALTHY: pet.joy = 90; break;
    case BLOBBY_DEV_NO_TOKENS: pet.fuel = 5; pet.tokens = 0; break;
    case BLOBBY_DEV_STALE: pet.cache = 90; break;
    case BLOBBY_DEV_LOW_VIBES: pet.joy = 20; break;
    case BLOBBY_DEV_LOW_UPTIME: pet.energy = 20; break;
    case BLOBBY_DEV_PECKISH: pet.fuel = 25; break;
    case BLOBBY_DEV_CRATE_READY: pet.xp = BLOBBY_XP_PER_CRATE; break;
    case BLOBBY_DEV_ALL_UNLOCKED:
        pet.crates = BLOBBY_CRATES;
        pet.xp = BLOBBY_CRATES * BLOBBY_XP_PER_CRATE;
        pet.tokens = 99;
        break;
    case BLOBBY_DEV_STINKY: pet.hygiene = 15; break;
    case BLOBBY_DEV_MESSY: pet.cache = 70; break;
    case BLOBBY_DEV_LEVEL_UP: pet.xp = BLOBBY_XP_PER_LEVEL - 1; pet.crates = 1; pet.fuel = 40; break;
    default: break;
    }
    return pet;
}
#endif

unsigned blobby_level(unsigned xp)
{
    return 1 + limit(xp / BLOBBY_XP_PER_LEVEL, 98);
}

const char *blobby_rank(unsigned xp)
{
    return xp < 10 ? "Base Model" : xp < 30 ? "Fine-Tuned" : xp < 80 ? "Agentic" :
           xp < 200 ? "Frontier" : "Staff Blob";
}

bool blobby_food_unlocked(const blobby_pet_t *pet, unsigned food)
{
    return food < BLOBBY_FOODS && blobby_level(pet->xp) >= blobby_foods[food].level;
}

unsigned blobby_decor_level(blobby_spot_t spot, unsigned item)
{
    /* Beds unlock at levels 2, 4, 6 and rugs at 3, 5, 7, so every early level brings something. */
    return item ? 2 * item + (spot == BLOBBY_RUG) : 1;
}

bool blobby_decor_unlocked(const blobby_pet_t *pet, blobby_spot_t spot, unsigned item)
{
    return spot < BLOBBY_DECOR_SPOTS && item < BLOBBY_DECOR_ITEMS &&
           blobby_level(pet->xp) >= blobby_decor_level(spot, item);
}

bool blobby_set_decor(blobby_pet_t *pet, blobby_spot_t spot, unsigned item)
{
    if (!blobby_decor_unlocked(pet, spot, item)) return false;
    pet->decor[spot] = (uint8_t)item;
    return true;
}

bool blobby_unlocked(const blobby_pet_t *pet, blobby_slot_t slot, unsigned index)
{
    if (slot >= BLOBBY_SLOTS || index >= blobby_choices(slot)) return false;
    if (slot == BLOBBY_GEAR) {
        if (index == 0) return true;
        --index;
    }
    return index < BLOBBY_STARTERS || (index - BLOBBY_STARTERS) * BLOBBY_SLOTS + slot < pet->crates;
}

bool blobby_valid(const blobby_pet_t *pet)
{
    if (pet->crates > BLOBBY_CRATES) return false;
    for (unsigned slot = 0; slot < BLOBBY_SLOTS; ++slot)
        if (!blobby_unlocked(pet, (blobby_slot_t)slot, pet->outfit[slot])) return false;
    for (unsigned spot = 0; spot < BLOBBY_DECOR_SPOTS; ++spot)
        if (!blobby_decor_unlocked(pet, (blobby_spot_t)spot, pet->decor[spot])) return false;
    return pet->fuel <= 100 && pet->joy <= 100 && pet->energy <= 100 && pet->hygiene <= 100 &&
           pet->cache <= 100 && pet->tokens <= 99 && pet->hatched <= 1 && pet->sleeping <= 1 &&
           (pet->brightness == 40 || pet->brightness == 70 || pet->brightness == 100) &&
           (pet->timeout == 0 || pet->timeout == 2 || pet->timeout == 3 || pet->timeout == 5);
}

bool blobby_glitchy(const blobby_pet_t *pet)
{
    return pet->cache >= 80 || pet->fuel <= 10;
}

unsigned blobby_needs(const blobby_pet_t *pet)
{
    return (pet->fuel <= 30 ? BLOBBY_NEED_HUNGRY : 0) | (pet->hygiene <= 30 ? BLOBBY_NEED_DIRTY : 0) |
           (pet->cache >= 60 ? BLOBBY_NEED_MESSY : 0) | (pet->joy <= 30 ? BLOBBY_NEED_SAD : 0) |
           (pet->energy <= 25 ? BLOBBY_NEED_TIRED : 0) | (blobby_glitchy(pet) ? BLOBBY_NEED_SICK : 0);
}

void blobby_tick(blobby_pet_t *pet, unsigned hours)
{
    if (!pet->hatched || pet->sleeping || hours == 0) return;
    hours = limit(hours, 8);
    pet->fuel = (uint8_t)drain(pet->fuel, hours * 6);
    pet->joy = (uint8_t)drain(pet->joy, hours * 3);
    pet->energy = (uint8_t)drain(pet->energy, hours * 5);
    pet->hygiene = (uint8_t)drain(pet->hygiene, hours * 4);
    pet->cache = (uint8_t)limit(pet->cache + hours * 5, 100);
    if (hours == 8 || pet->energy <= 10 || pet->fuel <= 10) pet->sleeping = true;
}

bool blobby_feed(blobby_pet_t *pet, unsigned food)
{
    if (pet->sleeping || !blobby_food_unlocked(pet, food) || pet->fuel == 100) return false;
    const blobby_food_t *f = &blobby_foods[food];
    if (pet->tokens < f->cost) {
        /* Never strand an offline pet: an empty wallet still finds a few crumbs. */
        if (food) return false;
        pet->fuel = (uint8_t)limit(pet->fuel + 15, 100);
        return true;
    }
    pet->tokens -= f->cost;
    pet->fuel = (uint8_t)limit(pet->fuel + f->fuel, 100);
    pet->joy = (uint8_t)limit(pet->joy + f->joy, 100);
    pet->energy = (uint8_t)limit(pet->energy + f->energy, 100);
    gain_xp(pet, 1);
    return true;
}

bool blobby_care(blobby_pet_t *pet, blobby_care_t action)
{
    if (pet->sleeping && action != BLOBBY_REST && action != BLOBBY_CLEAN && action != BLOBBY_SQUASH) return false;
    switch (action) {
    case BLOBBY_CLEAN:
        if (pet->cache == 0) return false;
        pet->cache = 0;
        break;
    case BLOBBY_REST:
        if (pet->sleeping) {
            pet->sleeping = false;
            return true;
        }
        pet->sleeping = true;
        pet->energy = 100;
        return true;
    case BLOBBY_PLAY:
        if (pet->joy == 100 || pet->energy < 10) return false;
        pet->joy = (uint8_t)limit(pet->joy + 15, 100);
        pet->energy = (uint8_t)drain(pet->energy, 5);
        break;
    case BLOBBY_HEAL:
        if (!blobby_glitchy(pet)) return false;
        pet->fuel = pet->fuel < 25 ? 25 : pet->fuel;
        pet->cache = 0;
        break;
    case BLOBBY_BATH:
        if (pet->hygiene >= 90) return false;
        pet->hygiene = 100;
        pet->joy = (uint8_t)limit(pet->joy + 5, 100);
        break;
    case BLOBBY_WORK:
        if (pet->energy < 20) return false;
        pet->energy = (uint8_t)drain(pet->energy, 15);
        pet->fuel = (uint8_t)drain(pet->fuel, 5);
        pet->tokens = (uint8_t)limit(pet->tokens + 2U, 99);
        break;
    /* Gestures are quick affection, not a grind: no XP. */
    case BLOBBY_PAT: pet->joy = (uint8_t)limit(pet->joy + 1, 100); return true;
    case BLOBBY_HUG: pet->joy = (uint8_t)limit(pet->joy + 2, 100); return true;
    case BLOBBY_SQUASH:
        if (pet->cache < 20) return false;
        pet->cache -= 20;
        return true;
    default:
        return false;
    }
    gain_xp(pet, 1);
    return true;
}

void blobby_read(blobby_pet_t *pet)
{
    gain_xp(pet, 2);
    pet->tokens = (uint8_t)limit(pet->tokens + 2U, 99);
}

unsigned blobby_unlocked_count(const blobby_pet_t *pet)
{
    return BLOBBY_STARTERS * BLOBBY_SLOTS + pet->crates;
}

unsigned blobby_crates_waiting(const blobby_pet_t *pet)
{
    const unsigned earned = limit(pet->xp / BLOBBY_XP_PER_CRATE, BLOBBY_CRATES);
    return earned > pet->crates ? earned - pet->crates : 0;
}

bool blobby_open_crate(blobby_pet_t *pet, blobby_slot_t *slot, unsigned *index)
{
    if (!blobby_crates_waiting(pet)) return false;
    const unsigned crate = pet->crates++;
    *slot = (blobby_slot_t)(crate % BLOBBY_SLOTS);
    *index = BLOBBY_STARTERS + crate / BLOBBY_SLOTS + (*slot == BLOBBY_GEAR);
    return true;
}

bool blobby_equip(blobby_pet_t *pet, blobby_slot_t slot, unsigned index)
{
    if (!blobby_unlocked(pet, slot, index)) return false;
    pet->outfit[slot] = (uint8_t)index;
    return true;
}

blobby_outfit_t blobby_outfit(const blobby_pet_t *pet)
{
    blobby_outfit_t outfit = {
        pet->outfit[BLOBBY_LOOK], pet->outfit[BLOBBY_MOVE], pet->outfit[BLOBBY_EMOTE], pet->outfit[BLOBBY_GEAR],
    };
    if (pet->sleeping) {
        outfit.move = BLOBBY_MOVE_NAP;
        outfit.emote = BLOBBY_EMOTE_ASLEEP;
    } else if (blobby_glitchy(pet)) {
        outfit.move = BLOBBY_MOVE_DIZZY;
    } else if (pet->energy <= 25) {
        outfit.emote = BLOBBY_EMOTE_SLEEPY;
    } else if (pet->joy <= 30) {
        outfit.emote = BLOBBY_EMOTE_GRUMPY;
    }
    return outfit;
}
