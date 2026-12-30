#include "blobby_save_export.h"
#include <stdio.h>

bool blobby_save_export(char *out, size_t size, const blobby_pet_t *p)
{
    int n = snprintf(out, size,
        "{\n  \"format\": \"blobby-save\",\n  \"version\": 1,\n"
        "  \"pet\": {\"xp\": %u, \"tokens\": %u, \"fuel\": %u, \"joy\": %u, "
        "\"energy\": %u, \"hygiene\": %u, \"cache\": %u,\n"
        "    \"hatched\": %s, \"sleeping\": %s, \"crates\": %u, "
        "\"completedSlots\": %u,\n    \"outfit\": [%u, %u, %u, %u], \"decor\": [%u, %u],\n"
        "    \"roomDecor\": [%u, %u, %u, %u, %u, %u]}\n}\n",
        p->xp, p->tokens, p->fuel, p->joy, p->energy, p->hygiene, p->cache,
        p->hatched ? "true" : "false", p->sleeping ? "true" : "false", p->crates, p->notes,
        p->outfit[0], p->outfit[1], p->outfit[2], p->outfit[3], p->decor[BLOBBY_BED], p->decor[BLOBBY_RUG],
        p->decor[BLOBBY_CURTAIN], p->decor[BLOBBY_WALL], p->decor[BLOBBY_FLOOR],
        p->decor[BLOBBY_CLOCK], p->decor[BLOBBY_PLANT], p->decor[BLOBBY_TOY]);
    return n >= 0 && (size_t)n < size;
}
