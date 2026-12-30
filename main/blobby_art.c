#include "blobby_art.h"
#include "blobby_sprites.h"
#include <string.h>

/* Mirrors drawChatPetComposite in VS Code: body, emote, antennae clear, hat back
   (under), hat front, eye accessory. Coordinates are frame-local, then the
   frame is mirrored if needed and bottom-centered in the canvas. */

static uint16_t *out;
static uint8_t *alpha;
static unsigned shift, out_w;
static bool silhouette;
static uint8_t covered[BLOBBY_ART_W * BLOBBY_ART_H / 8];
static uint16_t look[4];
static int origin_x, origin_y, frame_w, frame_h;
static bool flipped;

unsigned blobby_choices(blobby_slot_t slot)
{
    return slot == BLOBBY_GEAR ? BLOBBY_ITEMS + 1 : slot < BLOBBY_SLOTS ? BLOBBY_ITEMS : 0;
}

const char *blobby_item_name(blobby_slot_t slot, unsigned index)
{
    if (index >= blobby_choices(slot)) return "";
    switch (slot) {
    case BLOBBY_LOOK: return blobby_look_names[index];
    case BLOBBY_MOVE: return blobby_move_names[index];
    case BLOBBY_EMOTE: return blobby_emote_names[index];
    case BLOBBY_GEAR: return index ? blobby_gear_names[index - 1] : "No Gear";
    default: return "";
    }
}

static const blobby_move_t *move_at(unsigned move)
{
    return &blobby_moves[move < BLOBBY_ITEMS ? move : 0];
}

unsigned blobby_art_frames(unsigned move)
{
    return move_at(move)->count;
}

unsigned blobby_art_frame_ms(unsigned move, unsigned frame)
{
    const blobby_move_t *m = move_at(move);
    return blobby_frames[m->first + frame % m->count].ms;
}

static bool place(int fx, int fy, unsigned *index)
{
    if (fx < 0 || fy < 0 || fx >= frame_w || fy >= frame_h) return false;
    const int x = origin_x + (flipped ? frame_w - 1 - fx : fx), y = origin_y + fy;
    if (x < 0 || y < 0 || x >= BLOBBY_ART_W || y >= BLOBBY_ART_H) return false;
    *index = (unsigned)(y * BLOBBY_ART_W + x);
    return true;
}

static void plot(int fx, int fy, uint16_t color, bool under)
{
    unsigned i;
    if (!place(fx, fy, &i)) return;
    if (under && (covered[i >> 3] & (1U << (i & 7)))) return;
    covered[i >> 3] |= (uint8_t)(1U << (i & 7));
    const unsigned x = i % BLOBBY_ART_W, y = i / BLOBBY_ART_W, mask = (1U << shift) - 1;
    if ((x | y) & mask) return;
    const unsigned o = (y >> shift) * out_w + (x >> shift);
    out[o] = silhouette ? 0x4b10 : color;
    alpha[o] = 0xff;
}

static void erase(int x0, int y0, int w, int h)
{
    for (int fy = y0; fy < y0 + h; ++fy)
        for (int fx = x0; fx < x0 + w; ++fx) {
            unsigned i;
            if (!place(fx, fy, &i)) continue;
            covered[i >> 3] &= (uint8_t)~(1U << (i & 7));
            const unsigned x = i % BLOBBY_ART_W, y = i / BLOBBY_ART_W, mask = (1U << shift) - 1;
            if (!((x | y) & mask)) alpha[(y >> shift) * out_w + (x >> shift)] = 0;
        }
}

static uint16_t ink(uint8_t index)
{
    return index >= 1 && index <= 4 ? look[index - 1] : blobby_palette[index];
}

static void draw(uint16_t id, int ox, int oy, bool mirror, bool under)
{
    if (id == BLOBBY_NO_IMG) return;
    const blobby_img_t *img = &blobby_imgs[id];
    const uint8_t *run = &blobby_pixels[img->data];
    const unsigned cells = (unsigned)img->w * img->h, g = img->g;
    for (unsigned cell = 0; cell < cells; run += 2) {
        const unsigned count = run[0];
        if (run[1]) {
            const uint16_t color = ink(run[1]);
            for (unsigned k = cell; k < cell + count; ++k) {
                const int cx = ox + img->x + (int)((k % img->w) * g), cy = oy + img->y + (int)((k / img->w) * g);
                for (unsigned j = 0; j < g; ++j)
                    for (unsigned i = 0; i < g; ++i) {
                        const int fx = cx + (int)i;
                        plot(mirror ? frame_w - 1 - fx : fx, cy + (int)j, color, under);
                    }
            }
        }
        cell += count;
    }
}

void blobby_art_render(uint8_t *buffer, unsigned shift_by, blobby_outfit_t outfit, unsigned frame, unsigned flags)
{
    shift = shift_by;
    out_w = BLOBBY_ART_W >> shift;
    const unsigned cells = out_w * (BLOBBY_ART_H >> shift);
    out = (uint16_t *)buffer;
    alpha = buffer + cells * 2;
    silhouette = flags & BLOBBY_ART_SILHOUETTE;
    const bool blink = flags & BLOBBY_ART_BLINK;
    memset(buffer, 0, cells * 3);
    memset(covered, 0, sizeof(covered));
    memcpy(look, blobby_look_colors[outfit.look < BLOBBY_ITEMS ? outfit.look : 0], sizeof(look));
    const blobby_move_t *move = move_at(outfit.move);
    const blobby_frame_t *f = &blobby_frames[move->first + frame % move->count];
    frame_w = move->w;
    frame_h = move->h;
    flipped = !(f->flags & BLOBBY_F_FLIP) != !(flags & BLOBBY_ART_LEFT);
    origin_x = (BLOBBY_ART_W - frame_w) / 2 + f->dx;
    origin_y = BLOBBY_ART_H - frame_h + f->dy;

    draw(f->body, 0, 0, false, false);
    if ((f->flags & BLOBBY_F_FACE) && outfit.emote < BLOBBY_ITEMS)
        draw(blobby_emotes[outfit.emote][blink ? 1 : 0], f->face_x - 32, f->face_y - 8, false, false);
    if (!(f->flags & BLOBBY_F_GEAR) || !outfit.gear || outfit.gear > BLOBBY_ITEMS) return;

    const blobby_gear_t *g = &blobby_gear[outfit.gear - 1];
    const unsigned pose = f->pose;
    if ((f->flags & BLOBBY_F_HEAD) && (g->back[pose] != BLOBBY_NO_IMG || g->front[pose] != BLOBBY_NO_IMG)) {
        const int ox = f->head_x - g->pivot[pose][0], oy = f->head_y - g->pivot[pose][1];
        if (g->flags & BLOBBY_G_COVERS) {
            if (pose == BLOBBY_POSE_IMPACT) erase(16, 24, 64, 8);
            else erase(f->head_x - 32, f->head_y - 48, 64, 40);
        }
        const bool mirror = f->flags & BLOBBY_F_MIRROR_HEAD;
        draw(g->back[pose], ox, oy, mirror, true);
        draw(g->front[pose], ox, oy, mirror, false);
    }
    if ((f->flags & BLOBBY_F_EYE) && g->eye != BLOBBY_NO_IMG) {
        if (flipped && !(g->flags & BLOBBY_G_EYE_MIRRORS))
            draw(g->eye, f->eye_x - 16 + frame_w - 96 - 32, f->eye_y - 8, true, false);
        else
            draw(g->eye, f->eye_x - 32, f->eye_y - 8, false, false);
    }
}
