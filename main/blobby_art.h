#pragma once

#include <stdbool.h>
#include <stdint.h>

/* Blobby is composited from the official VS Code chat-pet sprites at 1:1 source pixels. */
#define BLOBBY_ART_W 192
#define BLOBBY_ART_H 128
#define BLOBBY_ITEMS 24

typedef enum { BLOBBY_LOOK, BLOBBY_MOVE, BLOBBY_EMOTE, BLOBBY_GEAR, BLOBBY_SLOTS } blobby_slot_t;

/* gear 0 means no gear; gear 1..BLOBBY_ITEMS are wearables. */
typedef struct {
    uint8_t look, move, emote, gear;
} blobby_outfit_t;

enum {
    BLOBBY_MOVE_DIZZY = 15, BLOBBY_MOVE_NAP = 16,
    BLOBBY_EMOTE_ASLEEP = 1, BLOBBY_EMOTE_GRUMPY = 8, BLOBBY_EMOTE_SPARKLY = 9, BLOBBY_EMOTE_SLEEPY = 10,
};

unsigned blobby_choices(blobby_slot_t slot);
const char *blobby_item_name(blobby_slot_t slot, unsigned index);
unsigned blobby_art_frames(unsigned move);
unsigned blobby_art_frame_ms(unsigned move, unsigned frame);
enum { BLOBBY_ART_BLINK = 1, BLOBBY_ART_LEFT = 2, BLOBBY_ART_SILHOUETTE = 4 };
#define BLOBBY_ART_BYTES(shift) ((BLOBBY_ART_W >> (shift)) * (BLOBBY_ART_H >> (shift)) * 3)

/* Fills an LVGL RGB565A8 buffer (colour plane, then alpha plane) of
   (BLOBBY_ART_W >> shift) x (BLOBBY_ART_H >> shift). Shift 1 maps the official
   8 px sprite cells to 4 px without dropping detail; uncovered pixels are transparent. */
void blobby_art_render(uint8_t *buffer, unsigned shift, blobby_outfit_t outfit, unsigned frame, unsigned flags);
