#pragma once

#include <stdbool.h>

typedef enum {
    SOUND_TICK, SOUND_OK, SOUND_ERROR, SOUND_REWARD,
    SOUND_WARM, SOUND_PAT, SOUND_HUG, SOUND_POKE, SOUND_FETCH, SOUND_SQUASH,
    SOUND_EAT, SOUND_BURP, SOUND_BATH, SOUND_CLEAN, SOUND_PATCH, SOUND_SMILE,
} blobby_sound_t;

void blobby_sound_enable(bool enabled);
void blobby_sound_volume(unsigned percent);
void blobby_sound_play(blobby_sound_t sound);
