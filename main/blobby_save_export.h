#pragma once

#include "blobby_pet.h"
#include <stddef.h>

#define BLOBBY_EXPORT_CAPACITY 512
bool blobby_save_export(char *out, size_t size, const blobby_pet_t *pet);
