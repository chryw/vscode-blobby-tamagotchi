#pragma once

#include <stdbool.h>

#define BLOBBY_CARD_LIMIT 16

typedef enum { CARD_NOTE, CARD_PUZZLE, CARD_JOKE } blobby_card_kind_t;

typedef struct {
    const char *title, *body, *tip, *explain, *question, *choices[3];
    blobby_card_kind_t kind;
    unsigned slot, answer;
} blobby_card_t;

bool blobby_content_load(void);
unsigned blobby_content_count(void);
const blobby_card_t *blobby_content_card(unsigned index);

typedef struct { const char *title, *body; } blobby_help_page_t;
enum { BLOBBY_HELP_PAGES = 4 };
extern const blobby_help_page_t blobby_help[BLOBBY_HELP_PAGES];
extern const char blobby_about[];
