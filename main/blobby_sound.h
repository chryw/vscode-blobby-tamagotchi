#pragma once

#include <stdbool.h>

typedef enum { SOUND_TICK, SOUND_OK, SOUND_CARE, SOUND_ERROR, SOUND_REWARD } blobby_sound_t;

void blobby_sound_enable(bool enabled);
void blobby_sound_play(blobby_sound_t sound);
