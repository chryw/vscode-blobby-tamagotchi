#include "blobby_content.h"
#include "cJSON.h"
#include <string.h>

extern const char field_notes[] asm("_binary_field_notes_json_start");
static cJSON *pack;
static blobby_card_t cards[BLOBBY_CARD_LIMIT];
static unsigned count;

#define EMPHASIS(s) "#ffcc66 " s "#"

const blobby_help_page_t blobby_help[BLOBBY_HELP_PAGES] = {
    { "Meet your egg", "Five OK taps hatch Blobby. That's one cold start worth celebrating.\n\n"
      "OK opens the room menu; UP and DOWN browse, OK picks an activity.\n\n"
      "Curious about the numbers? Hold OK for " EMPHASIS("Stats") "." },
    { "Read the room", "An empty bowl means Blobby's hungry. Double-tap OK for a quick snack, or choose "
      EMPHASIS("Feed") " for the full menu.\n\n"
      "Stink lines call for " EMPHASIS("Bath") "; dust bunnies and bugs are "
      EMPHASIS("Clean") "'s department. The bugs have excellent job security.\n\n"
      "A red desk lamp means the code needs " EMPHASIS("Patch") ". Hold OK for the full readout in Stats." },
    { "Play & rest", "UP is the friendly side: pat with a tap, play fetch with two, or give a hug by holding it.\n\n"
      "DOWN handles mischief: poke once, squash a bug with two taps, or hold to tuck Blobby in or wake them.\n\n"
      "Care wakes a sleeping Blobby. Looking through Settings won't disturb the nap." },
    { "Earn & unlock", "Read a " EMPHASIS("Field Note") " for XP and tokens. The Quick Check is optional; no pop-quiz panic.\n\n"
      "Blobby visits the desk on their own. Apparently, the duck doesn't have office hours.\n\n"
      "Every 5 XP earns a crate while prizes remain. Open it in " EMPHASIS("Drops")
      ", then try your new look in " EMPHASIS("Closet") "." },
};

const char blobby_about[] =
    "Meet Blobby, VS Code's chat companion in pocket-pet form. Hatch, help, and furnish a room with questionable office hours.\n\n"
    "The window follows local time from dawn to night. Blobby keeps their own hours.\n\n"
    "Created by @chryw\nPet: VS Code\nIcons: Pixelarticons, Lucide\nFont: VT323";

static const char *str(const cJSON *obj, const char *key)
{
    return cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(obj, key));
}

bool blobby_content_load(void)
{
    if (pack) return true;
    pack = cJSON_Parse(field_notes);
    const cJSON *schema = cJSON_GetObjectItemCaseSensitive(pack, "schema");
    if (!cJSON_IsNumber(schema) || schema->valueint != 2) goto invalid;
    const cJSON *list = cJSON_GetObjectItemCaseSensitive(pack, "cards");
    const cJSON *item;
    unsigned used = 0;
    cJSON_ArrayForEach(item, list) {
        const char *kind = str(item, "kind");
        const cJSON *slot = cJSON_GetObjectItemCaseSensitive(item, "slot");
        if (count == BLOBBY_CARD_LIMIT || !kind || !cJSON_IsNumber(slot) ||
            slot->valueint < 0 || slot->valueint >= BLOBBY_CARD_LIMIT ||
            (used & (1U << slot->valueint))) goto invalid;
        blobby_card_t *c = &cards[count];
        c->slot = slot->valueint;
        used |= 1U << c->slot;
        if (!strcmp(kind, "note")) c->kind = CARD_NOTE;
        else if (!strcmp(kind, "puzzle")) c->kind = CARD_PUZZLE;
        else if (!strcmp(kind, "joke")) c->kind = CARD_JOKE;
        else goto invalid;
        c->title = str(item, "title");
        c->body = str(item, "body");
        c->tip = str(item, "tip");
        c->explain = str(item, "explain");
        if (!c->title || !c->body || !c->explain || (c->kind == CARD_NOTE && !c->tip)) goto invalid;
        if (c->kind != CARD_JOKE) {
            const cJSON *quiz = cJSON_GetObjectItemCaseSensitive(item, "quiz");
            const cJSON *list = cJSON_GetObjectItemCaseSensitive(quiz, "choices");
            const cJSON *answer = cJSON_GetObjectItemCaseSensitive(quiz, "answer");
            c->question = str(quiz, "q");
            if (!c->question || !cJSON_IsNumber(answer) || answer->valueint < 0 || answer->valueint > 2) goto invalid;
            c->answer = answer->valueint;
            for (int i = 0; i < 3; ++i) {
                c->choices[i] = cJSON_GetStringValue(cJSON_GetArrayItem(list, i));
                if (!c->choices[i]) goto invalid;
            }
        }
        ++count;
    }
    if (count) return true;
invalid:
    cJSON_Delete(pack);
    pack = NULL;
    count = 0;
    return false;
}

unsigned blobby_content_count(void)
{
    return count;
}

const blobby_card_t *blobby_content_card(unsigned index)
{
    return index < count ? &cards[index] : NULL;
}
