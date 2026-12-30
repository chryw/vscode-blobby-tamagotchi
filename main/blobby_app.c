#include "sdkconfig.h"
#include "blobby_art.h"
#include "blobby_content.h"
#include "blobby_net.h"
#include "blobby_pet.h"
#include "blobby_room.h"
#include "blobby_save_export.h"
#include "blobby_sound.h"
#include "blobby_theme.h"
#include "bsp_battery.h"
#include "bsp_button.h"
#include "bsp_display.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "lvgl.h"
#include "nvs_flash.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>
#include <time.h>

LV_FONT_DECLARE(blobby_font_16);
LV_FONT_DECLARE(blobby_font_20);
LV_FONT_DECLARE(blobby_font_32);

#define MINUTE_US (60LL * 1000 * 1000)
#define SAVE_VERSION 3
#define TICK_MS 80
#define FLOOR 288      /* Blobby's feet on the rug */
#define MENU_FLOOR 248 /* Blobby steps up so the bottom panel never hides it */
#define CLOCK_VALID 1700000000LL
#define PET_W (BLOBBY_ART_W / 2)
#define PET_H (BLOBBY_ART_H / 2)

typedef enum {
    HOME, STATS, NOTES, READ, QUIZ, TAKEAWAY, CLOSET, DECOR, SETTINGS, CLOCK, WIFI,
#ifdef CONFIG_BLOBBY_DEV_MODE
    DEV,
#endif
    HELP, HOW_TO, ABOUT, EXPORT,
} screen_t;
typedef enum { PANEL_NONE, PANEL_MENU, PANEL_FOOD } panel_t;
typedef enum {
    ACT_NONE, ACT_WARM, ACT_HATCH, ACT_PAT, ACT_HUG, ACT_POKE, ACT_FETCH, ACT_SQUASH, ACT_EAT, ACT_BATH,
    ACT_CLEAN, ACT_PATCH, ACT_WORK, ACT_DROP, ACT_LEVEL, ACT_REFUSE, ACT_COUNT,
} act_t;
/* Official move and emote indices used by activities. */
enum { M_STANDBY = 0, M_CLAP = 2, M_VIBE = 3, M_APPROVE = 5, M_JUMP = 7, M_FLATTEN = 8, M_COLD_START = 9,
       M_UPVOTED = 10, M_DEAL = 11, M_NO_COMMENT = 13, M_VERBOSE = 18 };
enum { E_CONTENT = 1, E_HAPPY = 2, E_SHOOK = 7, E_DETERMINED = 15, E_GASP = 18 };
enum { WARMTH_TO_HATCH = 5, FX_MAX = 32 };

typedef struct { bsp_btn_t button; bsp_btn_ev_t event; } blobby_key_t;
typedef struct {
    uint8_t version;
    blobby_pet_t pet;
    uint8_t last_note;
    uint8_t last_choice;
    int64_t clock;
} save_t;
typedef struct {
    uint16_t xp, notes;
    uint8_t fuel, joy, energy, cache, tokens, brightness, timeout, hatched, sleeping;
    uint8_t outfit[BLOBBY_SLOTS];
    uint8_t crates;
} pet_v2_t;
typedef struct {
    uint8_t version;
    pet_v2_t pet;
    uint8_t last_note;
    uint8_t last_choice;
} save_v2_t;
typedef struct {
    uint16_t xp, notes;
    uint8_t fuel, joy, energy, cache, tokens, brightness, timeout, accessory, hatched, sleeping;
} pet_v1_t;
typedef struct {
    uint8_t version;
    pet_v1_t pet;
    uint8_t last_note;
    uint8_t last_choice;
} save_v1_t;

static const uint16_t act_ms[ACT_COUNT] = {
    [ACT_WARM] = 600, [ACT_HATCH] = 2400, [ACT_PAT] = 2000, [ACT_HUG] = 1600, [ACT_POKE] = 900,
    [ACT_FETCH] = 2800, [ACT_SQUASH] = 1000, [ACT_EAT] = 2800, [ACT_BATH] = 3200, [ACT_CLEAN] = 3600,
    [ACT_PATCH] = 2000, [ACT_WORK] = 6000, [ACT_DROP] = 4200, [ACT_LEVEL] = 2800, [ACT_REFUSE] = 1200,
};
#ifdef CONFIG_BLOBBY_DEV_MODE
static const char *const act_names[ACT_COUNT] = {
    "none", "warm", "hatch", "pat", "hug", "poke", "fetch", "squash", "eat", "bath",
    "clean", "patch", "work", "drop", "level", "refuse",
};
#endif

static const char *TAG = "blobby";
static QueueHandle_t keys;
#ifndef CONFIG_BLOBBY_DEV_MODE
static nvs_handle_t storage;
#endif
static save_t state;
static unsigned card_count;
static bool muted, export_failed;
static char export_json[BLOBBY_EXPORT_CAPACITY];
static screen_t screen;
static panel_t panel;
static unsigned selected, note, menu_sel, tab, spot, warmth;
static unsigned stats_page;
static int edit_h, edit_m;
static bool clock_first_run;
static lv_obj_t *reading;
static bool answered_correctly;
static bool suppress_click;
static int brightness_stage;
static int battery_soc = -1;
static blobby_net_state_t net;
static const char *hotspot, *hotspot_pass;
static int64_t last_tick;

/* Activity in progress: started on a key, animated by update(), cleaned up by finish(). */
static act_t activity;
static int64_t act_start, act_end;
static unsigned act_arg;
static bool level_pending;
static char act_title[32], act_line[40];

/* Blobby's sprite buffer and the official frame/blink clock. */
static uint8_t pet_buf[BLOBBY_ART_BYTES(1)] __attribute__((aligned(4)));
static blobby_outfit_t drawn;
static unsigned drawn_flags, drawn_frame = UINT32_MAX, frame;
static bool blinking;
static int64_t next_frame_at, next_blink_at;
static int pet_x = 120, target_x = 120;
static bool facing_left;
static int64_t pause_until;

/* Objects the per-tick animation moves; reset on every full render. */
static struct {
    lv_obj_t *pet, *shadow, *clock, *egg, *hint, *bell, *dim;
    lv_obj_t *code[4], *bubble, *stink[4], *smudge[3], *glitch[5], *zs[3], *mess[5], *outline;
    lv_obj_t *fx[FX_MAX];
    int clock_minute;
} sc;
static uint16_t clock_buf[32 * 32] __attribute__((aligned(4)));

static const char *const slot_names[] = { "Look", "Move", "Emote", "Gear" };
static const lv_image_dsc_t *const slot_icons[] = {
    &blobby_icon_colors_swatch, &blobby_icon_human_arms_up, &blobby_icon_smile, &blobby_icon_crown,
};
typedef enum {
    MENU_FEED, MENU_PLAY, MENU_BATH, MENU_CLEAN, MENU_PATCH, MENU_LIGHTS, MENU_WORK, MENU_LEARN,
    MENU_DROPS, MENU_CLOSET, MENU_ROOM, MENU_STATS, MENU_SETTINGS, MENU_HELP, MENU_COUNT,
} menu_t;
static const struct { const lv_image_dsc_t *icon; const char *name; } menu_items[MENU_COUNT] = {
    { &blobby_icon_cake, "Feed" }, { &blobby_icon_gamepad, "Play" }, { &blobby_icon_waves, "Bath" },
    { &blobby_icon_brush, "Clean" }, { &blobby_icon_potion, "Patch" }, { &blobby_icon_lightbulb, "Lights" },
    { &blobby_icon_briefcase, "Side gig" }, { &blobby_icon_book_open, "Field Notes" }, { &blobby_icon_gift, "Drops" },
    { &blobby_icon_shirt, "Closet" }, { &blobby_icon_sofa, "Room" }, { &blobby_icon_chart_bar_big, "Stats" },
    { &blobby_icon_sliders, "Settings" }, { &blobby_icon_book_open, "Help" },
};
static const lv_image_dsc_t *const food_imgs[BLOBBY_FOODS] = {
    &blobby_img_coin, &blobby_img_cookie, &blobby_img_chips, &blobby_img_java, &blobby_img_pizza,
};

static bool clock_known(void)
{
    return time(NULL) >= CLOCK_VALID;
}

static void save(void)
{
    state.clock = clock_known() ? time(NULL) : 0;
#ifndef CONFIG_BLOBBY_DEV_MODE
    if (!storage) return;
    esp_err_t err = nvs_set_blob(storage, "pet", &state, sizeof(state));
    if (err == ESP_OK) err = nvs_commit(storage);
    if (err != ESP_OK) ESP_LOGE(TAG, "Cannot save progress: %s", esp_err_to_name(err));
#endif
}

#ifndef CONFIG_BLOBBY_DEV_MODE
static bool migrate(const void *blob, size_t size)
{
    pet_v2_t p;
    uint8_t last_note, last_choice;
    if (size == sizeof(save_v2_t) && ((const save_v2_t *)blob)->version == 2) {
        const save_v2_t *old = blob;
        p = old->pet;
        last_note = old->last_note;
        last_choice = old->last_choice;
    } else if (size == sizeof(save_v1_t) && ((const save_v1_t *)blob)->version == 1) {
        const save_v1_t *old = blob;
        const pet_v1_t *o = &old->pet;
        p = (pet_v2_t){
            .xp = o->xp, .notes = o->notes, .fuel = o->fuel, .joy = o->joy, .energy = o->energy,
            .cache = o->cache, .tokens = o->tokens, .brightness = o->brightness, .timeout = o->timeout,
            .hatched = o->hatched, .sleeping = o->sleeping,
        };
        /* The old Duck Pin becomes the Rubber Duck, a starter item. */
        if (o->accessory) p.outfit[BLOBBY_GEAR] = 1;
        last_note = old->last_note;
        last_choice = old->last_choice;
    } else {
        return false;
    }
    state = (save_t){ .version = SAVE_VERSION, .last_note = last_note, .last_choice = last_choice };
    state.pet = (blobby_pet_t){
        .xp = p.xp, .notes = p.notes, .fuel = p.fuel, .joy = p.joy, .energy = p.energy, .cache = p.cache,
        .tokens = p.tokens, .brightness = p.brightness, .timeout = p.timeout, .hatched = p.hatched,
        .sleeping = p.sleeping, .crates = p.crates, .hygiene = 90,
    };
    memcpy(state.pet.outfit, p.outfit, sizeof(p.outfit));
    return true;
}
#endif

static void load(void)
{
#ifndef CONFIG_BLOBBY_DEV_MODE
    esp_err_t err = nvs_open("blobby", NVS_READWRITE, &storage);
    if (err != ESP_OK) ESP_LOGE(TAG, "Progress storage unavailable: %s", esp_err_to_name(err));
    if (storage) {
        uint8_t value = 0;
        err = nvs_get_u8(storage, "muted", &value);
        if (err == ESP_OK) muted = value != 0;
        else if (err != ESP_ERR_NVS_NOT_FOUND) ESP_LOGW(TAG, "Cannot read sound setting: %s", esp_err_to_name(err));
        union { save_t now; save_v2_t v2; save_v1_t v1; } blob;
        size_t size = sizeof(blob);
        err = nvs_get_blob(storage, "pet", &blob, &size);
        bool ok = false, migrated = false;
        if (err == ESP_OK && size == sizeof(save_t) && blob.now.version == SAVE_VERSION) {
            state = blob.now;
            ok = true;
        } else if (err == ESP_OK) {
            ok = migrated = migrate(&blob, size);
        }
        if (ok && blobby_valid(&state.pet) && state.last_note < BLOBBY_CARD_LIMIT && state.last_choice <= 3) {
            /* No RTC battery: resume from the last saved time until the clock is set again. */
            if (!clock_known() && state.clock >= CLOCK_VALID)
                settimeofday(&(struct timeval){ .tv_sec = (time_t)state.clock }, NULL);
            if (migrated) {
                ESP_LOGI(TAG, "Progress upgraded to save version %d", SAVE_VERSION);
                save();
            }
            return;
        }
        if (err != ESP_ERR_NVS_NOT_FOUND)
            ESP_LOGW(TAG, "Invalid progress record; using a new pet (%s)", esp_err_to_name(err));
    }
#endif
    state = (save_t){ .version = SAVE_VERSION, .pet = blobby_new_pet() };
}

/* ---------------------------------------------------------------- widgets */

static lv_obj_t *label(lv_obj_t *parent, int x, int y, const char *value, uint32_t color, const lv_font_t *font)
{
    lv_obj_t *obj = lv_label_create(parent);
    lv_obj_set_pos(obj, x, y);
    lv_label_set_long_mode(obj, LV_LABEL_LONG_MODE_WRAP);
    lv_obj_set_width(obj, 216 - x > 40 ? 216 - x : 40);
    lv_obj_set_style_text_color(obj, lv_color_hex(color), 0);
    lv_obj_set_style_text_font(obj, font, 0);
    lv_obj_set_style_text_line_space(obj, 4, 0);
    lv_label_set_text(obj, value);
    return obj;
}

static lv_obj_t *rect(lv_obj_t *parent, int x, int y, int w, int h, uint32_t color)
{
    lv_obj_t *obj = lv_obj_create(parent);
    lv_obj_remove_style_all(obj);
    lv_obj_set_pos(obj, x, y);
    lv_obj_set_size(obj, w, h);
    lv_obj_set_style_bg_color(obj, lv_color_hex(color), 0);
    lv_obj_set_style_bg_opa(obj, LV_OPA_COVER, 0);
    return obj;
}

static lv_obj_t *image(lv_obj_t *parent, const lv_image_dsc_t *src, int x, int y)
{
    lv_obj_t *obj = lv_image_create(parent);
    lv_image_set_src(obj, src);
    lv_obj_set_pos(obj, x, y);
    return obj;
}

/* Pixelarticons are A8 masks; scale 2 keeps their pixel grid crisp. */
static lv_obj_t *icon(lv_obj_t *parent, const lv_image_dsc_t *src, int x, int y, uint32_t color, int scale)
{
    lv_obj_t *obj = image(parent, src, x, y);
    lv_obj_set_style_image_recolor(obj, lv_color_hex(color), 0);
    lv_obj_set_style_image_recolor_opa(obj, LV_OPA_COVER, 0);
    if (scale > 1) {
        lv_obj_set_size(obj, 24 * scale, 24 * scale);
        lv_image_set_inner_align(obj, LV_IMAGE_ALIGN_STRETCH);
        lv_image_set_antialias(obj, false);
    }
    return obj;
}

static void place(lv_obj_t *obj, int x, int y, bool show)
{
    if (!obj) return;
    if (show) {
        lv_obj_set_pos(obj, x, y);
        if (lv_obj_has_flag(obj, LV_OBJ_FLAG_HIDDEN)) lv_obj_remove_flag(obj, LV_OBJ_FLAG_HIDDEN);
    } else if (!lv_obj_has_flag(obj, LV_OBJ_FLAG_HIDDEN)) {
        lv_obj_add_flag(obj, LV_OBJ_FLAG_HIDDEN);
    }
}

static lv_obj_t *hidden(lv_obj_t *obj)
{
    lv_obj_add_flag(obj, LV_OBJ_FLAG_HIDDEN);
    return obj;
}

static lv_obj_t *reading_view(lv_obj_t *root, int y, int height)
{
    reading = lv_obj_create(root);
    lv_obj_set_pos(reading, 12, y);
    lv_obj_set_size(reading, 216, height);
    lv_obj_set_style_pad_all(reading, 0, 0);
    lv_obj_set_style_border_width(reading, 0, 0);
    lv_obj_set_style_bg_opa(reading, LV_OPA_TRANSP, 0);
    lv_obj_set_scroll_dir(reading, LV_DIR_VER);
    return reading;
}

static void page(lv_obj_t *root, const char *title, const char *footer)
{
    lv_obj_set_style_bg_color(root, lv_color_hex(C_PANEL), 0);
    if (title) lv_obj_set_width(label(root, 12, 6, title, C_SEL, &blobby_font_32), 216);
    rect(root, 0, 292, 240, 2, C_EDGE);
    lv_obj_t *foot = label(root, 0, 298, footer, C_SUB, &blobby_font_20);
    lv_obj_set_width(foot, 240);
    lv_obj_set_style_text_align(foot, LV_TEXT_ALIGN_CENTER, 0);
}

static void rows(lv_obj_t *root, const char *const *items, const char *const *values, unsigned count,
                 unsigned visible, int y, int height)
{
    const unsigned start = selected >= visible ? selected - visible + 1 : 0;
    for (unsigned i = start; i < count && i < start + visible; ++i) {
        const bool active = i == selected;
        lv_obj_t *row = rect(root, 12, y, 216, height - 4, active ? C_SEL : C_PANEL2);
        lv_obj_t *name = label(row, 8, (height - 4 - 16) / 2, items[i], active ? C_PANEL : C_TEXT, &blobby_font_20);
        lv_label_set_long_mode(name, LV_LABEL_LONG_MODE_DOTS);
        lv_obj_set_width(name, values ? 120 : 200);
        if (values && values[i]) {
            lv_obj_t *value = label(row, 120, (height - 4 - 16) / 2, values[i], active ? C_PANEL : C_SUB, &blobby_font_20);
            lv_obj_set_width(value, 88);
            lv_obj_set_style_text_align(value, LV_TEXT_ALIGN_RIGHT, 0);
        }
        y += height;
    }
}

/* ---------------------------------------------------------------- Blobby sprite */

static blobby_outfit_t worn(void)
{
    const uint8_t *o = state.pet.outfit;
    return (blobby_outfit_t){ o[BLOBBY_LOOK], o[BLOBBY_MOVE], o[BLOBBY_EMOTE], o[BLOBBY_GEAR] };
}

/* Advances the official frame timing and the 1.4-3.4 s blink, repainting only on change. */
static void pose(blobby_outfit_t outfit, unsigned flags, int64_t now)
{
    if (!sc.pet) return;
    if (outfit.move != drawn.move) {
        frame = 0;
        next_frame_at = now + blobby_art_frame_ms(outfit.move, 0) * 1000LL;
    } else if (now >= next_frame_at) {
        frame = (frame + 1) % blobby_art_frames(outfit.move);
        next_frame_at = now + blobby_art_frame_ms(outfit.move, frame) * 1000LL;
    }
    if (now >= next_blink_at) {
        blinking = !blinking;
        next_blink_at = now + (blinking ? 120 : 1400 + (int64_t)(esp_random() % 2000)) * 1000LL;
    }
    if (blinking) flags |= BLOBBY_ART_BLINK;
    if (!memcmp(&outfit, &drawn, sizeof(outfit)) && flags == drawn_flags && frame == drawn_frame) return;
    drawn = outfit;
    drawn_flags = flags;
    drawn_frame = frame;
    blobby_art_render(pet_buf, 1, outfit, frame, flags);
    lv_obj_invalidate(sc.pet);
}

static lv_obj_t *pet_canvas(lv_obj_t *root, int x, int y, int scale)
{
    sc.pet = lv_canvas_create(root);
    lv_canvas_set_buffer(sc.pet, pet_buf, PET_W, PET_H, LV_COLOR_FORMAT_RGB565A8);
    lv_obj_set_pos(sc.pet, x, y);
    if (scale > 1) {
        lv_obj_set_size(sc.pet, PET_W * scale, PET_H * scale);
        lv_image_set_inner_align(sc.pet, LV_IMAGE_ALIGN_STRETCH);
        lv_image_set_antialias(sc.pet, false);
    }
    drawn_frame = UINT32_MAX;
    return sc.pet;
}

/* ---------------------------------------------------------------- room */

static int hour_now(void)
{
    const time_t t = time(NULL);
    struct tm tm;
    localtime_r(&t, &tm);
    return tm.tm_hour;
}

static bool night(void)
{
    const int h = hour_now();
    return h < 7 || h >= 19;
}

static void draw_clock(void)
{
    const uint16_t *room = (const uint16_t *)blobby_img_room.data;
    for (int y = 0; y < 32; ++y)
        memcpy(&clock_buf[y * 32], &room[(BLOBBY_CLOCK_Y + y) * 240 + BLOBBY_CLOCK_X], 64);
    const time_t t = time(NULL);
    struct tm tm;
    localtime_r(&t, &tm);
    const float minute = tm.tm_min * 6.2831853f / 60, hour = (tm.tm_hour % 12 + tm.tm_min / 60.0f) * 6.2831853f / 12;
    const struct { float angle; int length; } hands[] = { { minute, 10 }, { hour, 6 } };
    for (unsigned h = 0; h < 2; ++h)
        for (int r = 0; r <= hands[h].length; ++r) {
            /* Snap to the room's 2 px detail grid so the hands stay pixel art. */
            const int x = (16 + (int)lroundf(r * sinf(hands[h].angle))) & ~1;
            const int y = (16 - (int)lroundf(r * cosf(hands[h].angle))) & ~1;
            for (int j = 0; j < 2; ++j)
                for (int i = 0; i < 2; ++i) clock_buf[(y + j) * 32 + x + i] = BLOBBY_CLOCK_HAND;
        }
    sc.clock_minute = tm.tm_hour * 60 + tm.tm_min;
    if (sc.clock) lv_obj_invalidate(sc.clock);
}

static unsigned mess_count(void)
{
    unsigned n = state.pet.cache / 20;
    if (activity == ACT_CLEAN && act_arg > n) n = act_arg;
    return n > 5 ? 5 : n;
}

static void build_room(lv_obj_t *root, unsigned bed, unsigned rug)
{
    const blobby_pet_t *p = &state.pet;
    image(root, &blobby_img_room, 0, 0);
    if (night()) image(root, &blobby_img_window_night, BLOBBY_CROP_WINDOW_X, BLOBBY_CROP_WINDOW_Y);
    if (p->hatched) {
        /* Offline the desk lamp reports Blobby's own build: green fine, yellow needs care, red glitching. */
        const unsigned needs = blobby_needs(p);
        image(root, needs & BLOBBY_NEED_SICK ? &blobby_img_lamp_red : needs ? &blobby_img_lamp_yellow :
              &blobby_img_lamp_green, BLOBBY_CROP_LAMP_X, BLOBBY_CROP_LAMP_Y);
    }
    if (bed) image(root, blobby_img_beds[bed], BLOBBY_CROP_BED_X, BLOBBY_CROP_BED_Y);
    if (rug) image(root, blobby_img_rugs[rug], BLOBBY_CROP_RUG_X, BLOBBY_CROP_RUG_Y);
    sc.clock = lv_canvas_create(root);
    lv_canvas_set_buffer(sc.clock, clock_buf, 32, 32, LV_COLOR_FORMAT_RGB565);
    lv_obj_set_pos(sc.clock, BLOBBY_CLOCK_X, BLOBBY_CLOCK_Y);
    draw_clock();
    if (p->hatched)
        for (unsigned i = 0; i < 4; ++i) sc.code[i] = rect(root, BLOBBY_MONITOR_X + 2, BLOBBY_MONITOR_Y + 2 + i * 8, 8, 3, BLOBBY_CODE_1);
    const unsigned tokens = p->hatched ? p->fuel / 20 : 0;
    for (unsigned i = 0; i < tokens && i < 5; ++i)
        image(root, &blobby_img_token, blobby_bowl_coins[i][0], blobby_bowl_coins[i][1]);
    for (unsigned i = 0; i < mess_count(); ++i)
        sc.mess[i] = image(root, i % 2 ? &blobby_img_dust : &blobby_img_bug, blobby_mess_spots[i][0], blobby_mess_spots[i][1]);
    const unsigned crates = p->hatched ? blobby_crates_waiting(p) : 0;
    for (unsigned i = 0; i < crates && i < 3; ++i) image(root, &blobby_img_crate, 208 - (int)i * 4, 272 - (int)i * 24);
    if (night() && !p->sleeping) lv_obj_set_style_bg_opa(rect(root, 0, 0, 240, 320, 0x060a1c), 50, 0);
}

static lv_obj_t *fx(unsigned i, lv_obj_t *obj)
{
    if (i < FX_MAX) sc.fx[i] = obj;
    return obj;
}

static lv_obj_t *toast(lv_obj_t *root, int y, const char *title, const char *line, const char *extra)
{
    lv_obj_t *box = rect(root, 24, y, 192, extra && *extra ? 86 : 64, C_PANEL);
    lv_obj_set_style_border_color(box, lv_color_hex(C_SEL), 0);
    lv_obj_set_style_border_width(box, 3, 0);
    lv_obj_t *t = label(box, 0, 4, title, C_SEL, &blobby_font_32);
    lv_obj_set_width(t, 186);
    lv_obj_set_style_text_align(t, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_t *l = label(box, 0, 36, line, C_TEXT, &blobby_font_20);
    lv_obj_set_width(l, 186);
    lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_CENTER, 0);
    if (extra && *extra) {
        lv_obj_t *e = label(box, 0, 58, extra, C_SUB, &blobby_font_20);
        lv_obj_set_width(e, 186);
        lv_obj_set_style_text_align(e, LV_TEXT_ALIGN_CENTER, 0);
    }
    return box;
}

/* Props for the running activity; update() animates them by index. */
static void build_activity(lv_obj_t *root)
{
    static const uint32_t confetti[] = { C_SEL, 0x569cd6, 0xc586c0, 0x4ec9b0, 0xf14c4c };
    switch (activity) {
    case ACT_PAT:
        fx(0, hidden(image(root, &blobby_img_glove, 0, 0)));
        /* fall through */
    case ACT_HUG:
        for (unsigned i = 1; i <= 3; ++i) fx(i, hidden(image(root, &blobby_img_heart, 0, 0)));
        break;
    case ACT_FETCH: fx(0, hidden(image(root, &blobby_img_duck, 0, 0))); break;
    case ACT_SQUASH: case ACT_PATCH: case ACT_HATCH:
        for (unsigned i = 0; i < 4; ++i) fx(i, hidden(image(root, &blobby_img_sparkle, 0, 0)));
        if (activity == ACT_HATCH) {
            fx(4, image(root, &blobby_img_shell_l, 72, 272));
            fx(5, image(root, &blobby_img_shell_r, 104, 268));
        }
        break;
    case ACT_EAT:
        lv_image_set_inner_align(fx(0, hidden(image(root, food_imgs[act_arg], 0, 0))), LV_IMAGE_ALIGN_TOP_LEFT);
        for (unsigned i = 1; i <= 6; ++i) fx(i, hidden(rect(root, 0, 0, 2, 2, 0xd4974e)));
        break;
    case ACT_BATH:
        for (unsigned i = 2; i < 8; ++i) fx(i, hidden(image(root, &blobby_img_bubble, 0, 0)));
        break;
    case ACT_CLEAN: fx(0, hidden(image(root, &blobby_img_bot, 0, 0))); break;
    case ACT_WORK:
        for (unsigned i = 0; i < 3; ++i) fx(i, hidden(image(root, &blobby_img_coin, 0, 0)));
        break;
    case ACT_DROP:
        fx(0, hidden(image(root, &blobby_img_chute, 0, 0)));
        fx(1, hidden(image(root, &blobby_img_crate, 0, 0)));
        fx(2, hidden(toast(root, 44, act_title, act_line, NULL)));
        for (unsigned i = 3; i < 6; ++i) fx(i, hidden(image(root, &blobby_img_sparkle, 0, 0)));
        break;
    case ACT_LEVEL:
        for (unsigned i = 0; i < 24; ++i) fx(i, hidden(rect(root, 0, 0, 4, 4, confetti[i % 5])));
        fx(24, toast(root, 44, "LEVEL UP", act_title, act_line));
        break;
    default: break;
    }
}

/* Tub and foam go over Blobby; built after the sprite. */
static void build_activity_front(lv_obj_t *root)
{
    if (activity == ACT_BATH) {
        fx(0, hidden(image(root, &blobby_img_tub, 0, 0)));
        fx(1, hidden(image(root, &blobby_img_foam, 0, 0)));
    }
}

static void build_home(lv_obj_t *root, unsigned bed, unsigned rug)
{
    const blobby_pet_t *p = &state.pet;
    build_room(root, bed, rug);
    if (!p->hatched) {
        if (activity != ACT_HATCH) {
            image(root, &blobby_img_nest, 92, 284);
            sc.egg = image(root, warmth >= 4 ? &blobby_img_egg2 : warmth >= 2 ? &blobby_img_egg1 : &blobby_img_egg0, 104, 236);
            if (!warmth) {
                sc.hint = rect(root, 100, 196, 40, 22, C_PANEL2);
                lv_obj_set_style_border_color(sc.hint, lv_color_hex(C_SEL), 0);
                lv_obj_set_style_border_width(sc.hint, 2, 0);
                lv_obj_set_style_radius(sc.hint, 5, 0);
                lv_obj_t *ok = label(sc.hint, 0, 0, "OK", C_SEL, &blobby_font_20);
                lv_obj_set_width(ok, 36);
                lv_obj_set_style_text_align(ok, LV_TEXT_ALIGN_CENTER, 0);
            }
        } else {
            image(root, &blobby_img_nest, 92, 284);
        }
    }
    build_activity(root);
    if (p->hatched || activity == ACT_HATCH) {
        sc.shadow = rect(root, 0, 0, 36, 6, 0x000000);
        lv_obj_set_style_radius(sc.shadow, LV_RADIUS_CIRCLE, 0);
        lv_obj_set_style_bg_opa(sc.shadow, 70, 0);
        pet_canvas(root, 0, 0, 1);
    }
    build_activity_front(root);
    if (p->hatched) {
        sc.bubble = hidden(image(root, &blobby_img_thought, 0, 0));
        for (unsigned i = 0; i < 4; ++i) sc.stink[i] = hidden(image(root, &blobby_img_stink, 0, 0));
        for (unsigned i = 0; i < 3; ++i) sc.smudge[i] = hidden(rect(root, 0, 0, 4, 4, 0x50463a));
        for (unsigned i = 0; i < 5; ++i) sc.glitch[i] = hidden(rect(root, 0, 0, 8, 2, 0xf14c4c));
    }
    if (p->sleeping) {
        sc.dim = rect(root, 0, 0, 240, 320, 0x060a1c);
        lv_obj_set_style_bg_opa(sc.dim, 170, 0);
        for (unsigned i = 0; i < 3; ++i) sc.zs[i] = label(root, 0, 0, "z", 0xdfe9ff, i % 2 ? &blobby_font_20 : &blobby_font_16);
    }
    if (p->hatched && blobby_needs(p)) sc.bell = icon(root, &blobby_icon_bell_ring, 6, 4, C_SEL, 1);
    if (battery_soc >= 0)
        icon(root, battery_soc >= 60 ? &blobby_icon_battery_full : battery_soc >= 25 ? &blobby_icon_battery_medium :
             &blobby_icon_battery_low, 210, 4, battery_soc >= 25 ? C_TEXT : C_RED, 1);
    if (net == BLOBBY_NET_ONLINE) icon(root, &blobby_icon_wifi, 184, 4, C_TEXT, 1);
}

static void build_menu(lv_obj_t *root)
{
    rect(root, 0, 246, 240, 74, C_PANEL);
    rect(root, 0, 246, 240, 2, C_EDGE);
    char name[32];
    const char *title = menu_items[menu_sel].name;
    if (menu_sel == MENU_LIGHTS) title = state.pet.sleeping ? "Lights on" : "Lights off";
    if (menu_sel == MENU_DROPS && !blobby_crates_waiting(&state.pet)) {
        if (state.pet.crates >= BLOBBY_CRATES) {
            title = "Drops: all claimed";
        } else {
            snprintf(name, sizeof(name), "Next drop: %u XP",
                     (state.pet.crates + 1) * BLOBBY_XP_PER_CRATE - state.pet.xp);
            title = name;
        }
    }
    lv_obj_t *t = label(root, 0, 252, title, C_TEXT, &blobby_font_20);
    lv_obj_set_width(t, 240);
    lv_obj_set_style_text_align(t, LV_TEXT_ALIGN_CENTER, 0);
    for (int k = -2; k <= 2; ++k) {
        const unsigned i = (menu_sel + MENU_COUNT + k) % MENU_COUNT;
        const int x = 96 + k * 48;
        if (!k) {
            rect(root, x, 274, 48, 46, C_PANEL2);
            rect(root, x, 274, 48, 3, C_SEL);
            icon(root, menu_items[i].icon, x, 276, C_SEL, 2);
        } else {
            icon(root, menu_items[i].icon, x + 12, 288, C_DIM, 1);
        }
    }
}

static void build_food(lv_obj_t *root)
{
    const blobby_pet_t *p = &state.pet;
    const blobby_food_t *f = &blobby_foods[selected];
    rect(root, 0, 246, 240, 74, C_PANEL);
    rect(root, 0, 246, 240, 2, C_EDGE);
    char title[32];
    const bool open = blobby_food_unlocked(p, selected);
    if (open) snprintf(title, sizeof(title), "%s", f->name);
    else snprintf(title, sizeof(title), "Unlocks at Lv %u", f->level);
    lv_obj_t *t = label(root, 0, 252, title, open ? C_TEXT : C_SUB, &blobby_font_20);
    lv_obj_set_width(t, 240);
    lv_obj_set_style_text_align(t, LV_TEXT_ALIGN_CENTER, 0);
    for (int k = -2; k <= 2; ++k) {
        const unsigned i = (selected + BLOBBY_FOODS + k) % BLOBBY_FOODS;
        const int x = 96 + k * 48;
        const lv_image_dsc_t *src = food_imgs[i];
        const int w = src->header.w, h = src->header.h;
        if (!k) {
            rect(root, x, 274, 48, 46, C_PANEL2);
            rect(root, x, 274, 48, 3, C_SEL);
            lv_obj_t *img = image(root, src, x + 24 - w, 278);
            lv_obj_set_size(img, w * 2, h * 2);
            lv_image_set_inner_align(img, LV_IMAGE_ALIGN_STRETCH);
            lv_image_set_antialias(img, false);
            if (!open) icon(root, &blobby_icon_lock, x + 12, 284, C_SEL, 1);
            /* Cost in coins, not digits. */
            for (unsigned c = 0; c < f->cost; ++c) image(root, &blobby_img_token, x + 36 - (int)c * 10, 308);
        } else {
            lv_obj_set_style_image_opa(image(root, src, x + 24 - w / 2, 296 - h / 2),
                                       blobby_food_unlocked(p, i) ? LV_OPA_COVER : LV_OPA_40, 0);
        }
    }
}

/* ---------------------------------------------------------------- pages */

static void build_stats(lv_obj_t *root)
{
    const blobby_pet_t *p = &state.pet;
    char buffer[200];
    static const char *const titles[] = { "Blobby", "Agent desk", "Gestures" };
    page(root, titles[stats_page], "Up/Down: page  Hold OK: back");
    snprintf(buffer, sizeof(buffer), "%u/3", stats_page + 1);
    lv_obj_t *n = label(root, 180, 14, buffer, C_DIM, &blobby_font_20);
    lv_obj_set_width(n, 48);
    lv_obj_set_style_text_align(n, LV_TEXT_ALIGN_RIGHT, 0);
    if (stats_page == 0) {
        pet_canvas(root, 112, 40 - PET_H, 1);
        const unsigned level = blobby_level(p->xp), into = p->xp % BLOBBY_XP_PER_LEVEL;
        snprintf(buffer, sizeof(buffer), "Lv %u  %s", level, blobby_rank(p->xp));
        label(root, 12, 42, buffer, C_TEXT, &blobby_font_20);
        rect(root, 12, 64, 128, 6, C_PANEL2);
        if (level < 99) rect(root, 12, 64, 128 * into / BLOBBY_XP_PER_LEVEL, 6, 0x569cd6);
        snprintf(buffer, sizeof(buffer), "%u XP", p->xp);
        label(root, 148, 58, buffer, C_SUB, &blobby_font_16);
        const struct { const lv_image_dsc_t *icon; const char *name; int value; } bars[] = {
            { &blobby_icon_cake, "Fullness", p->fuel }, { &blobby_icon_heart, "Vibes", p->joy },
            { &blobby_icon_zap, "Energy", p->energy }, { &blobby_icon_waves, "Hygiene", p->hygiene },
            { &blobby_icon_brush, "Tidy", 100 - p->cache },
        };
        int y = 80;
        for (unsigned i = 0; i < 5; ++i, y += 26) {
            icon(root, bars[i].icon, 12, y, C_SUB, 1);
            label(root, 42, y + 4, bars[i].name, C_TEXT, &blobby_font_20);
            rect(root, 124, y + 9, 64, 8, C_PANEL2);
            const int v = bars[i].value;
            if (v) rect(root, 124, y + 9, 64 * v / 100, 8, v > 50 ? C_GREEN : v > 25 ? C_YELLOW : C_RED);
            snprintf(buffer, sizeof(buffer), "%d", v);
            lv_obj_t *value = label(root, 192, y + 4, buffer, C_SUB, &blobby_font_20);
            lv_obj_set_width(value, 36);
            lv_obj_set_style_text_align(value, LV_TEXT_ALIGN_RIGHT, 0);
        }
        char tokens[8], closet[16];
        snprintf(tokens, sizeof(tokens), "%u", p->tokens);
        snprintf(closet, sizeof(closet), "%u/%u", blobby_unlocked_count(p), BLOBBY_SLOTS * BLOBBY_ITEMS);
        const struct { const lv_image_dsc_t *icon; const char *name, *value; } facts[] = {
            { &blobby_icon_potion, "Health", blobby_glitchy(p) ? "Glitchy" : "OK" },
            { &blobby_icon_coins, "Tokens", tokens },
            { &blobby_icon_shirt, "Closet", closet },
        };
        for (unsigned i = 0; i < 3; ++i, y += 26) {
            icon(root, facts[i].icon, 12, y, C_SUB, 1);
            label(root, 42, y + 4, facts[i].name, C_TEXT, &blobby_font_20);
            lv_obj_t *value = label(root, 120, y + 4, facts[i].value, C_SUB, &blobby_font_20);
            lv_obj_set_width(value, 108);
            lv_obj_set_style_text_align(value, LV_TEXT_ALIGN_RIGHT, 0);
        }
    } else if (stats_page == 1) {
        icon(root, &blobby_icon_wifi, 12, 50, C_DIM, 1);
        label(root, 42, 54, "No agent link", C_TEXT, &blobby_font_20);
        lv_obj_t *body = label(root, 12, 86,
            "This desk tracks Blobby, not your agents. Even the lamp has a job:\n\n"
            "Green: all good.\nYellow: check Stats.\nRed: use Patch.", C_SUB, &blobby_font_20);
        lv_obj_set_width(body, 216);
    } else {
        static const char *const gestures[][3] = {
            { "UP", "tap", "Pat" }, { "UP", "x2", "Fetch duck" }, { "UP", "hold", "Hug" },
            { "DOWN", "tap", "Poke" }, { "DOWN", "x2", "Squash a bug" }, { "DOWN", "hold", "Lights" },
            { "OK", "tap", "Menu" }, { "OK", "x2", "Snack" }, { "OK", "hold", "Stats" },
        };
        int y = 46;
        for (unsigned i = 0; i < 9; ++i, y += 26) {
            lv_obj_t *key = rect(root, 12, y, 52, 22, C_PANEL2);
            lv_obj_set_style_border_color(key, lv_color_hex(C_DIM), 0);
            lv_obj_set_style_border_width(key, 1, 0);
            lv_obj_set_style_radius(key, 4, 0);
            lv_obj_t *k = label(key, 0, 2, gestures[i][0], C_SEL, &blobby_font_20);
            lv_obj_set_width(k, 50);
            lv_obj_set_style_text_align(k, LV_TEXT_ALIGN_CENTER, 0);
            label(root, 72, y + 3, gestures[i][1], C_SUB, &blobby_font_20);
            label(root, 118, y + 3, gestures[i][2], C_TEXT, &blobby_font_20);
        }
    }
}

static void build_closet(lv_obj_t *root)
{
    const blobby_pet_t *p = &state.pet;
    page(root, NULL, "OK: next tab   Hold: done");
    for (unsigned i = 0; i < BLOBBY_SLOTS; ++i) {
        const int x = 24 + (int)i * 52;
        const bool on = i == tab;
        if (on) {
            rect(root, x, 6, 40, 30, C_PANEL2);
            rect(root, x, 33, 40, 3, C_SEL);
        }
        icon(root, slot_icons[i], x + 8, 8, on ? C_SEL : C_DIM, 1);
    }
    lv_obj_t *frame_obj = rect(root, 44, 42, 152, 184, 0xb8860b);
    lv_obj_set_style_radius(frame_obj, 60, 0);
    lv_obj_t *glass = rect(root, 50, 48, 140, 172, 0x243549);
    lv_obj_set_style_radius(glass, 54, 0);
    pet_canvas(root, 24, 214 - PET_H * 2, 2);
    const bool open = blobby_unlocked(p, (blobby_slot_t)tab, selected);
    if (!open) icon(root, &blobby_icon_lock, 96, 112, C_SEL, 2);
    lv_obj_t *name = label(root, 0, 232, blobby_item_name((blobby_slot_t)tab, selected), open ? C_TEXT : C_SUB, &blobby_font_20);
    lv_obj_set_width(name, 240);
    lv_obj_set_style_text_align(name, LV_TEXT_ALIGN_CENTER, 0);
    char status[32];
    if (open) snprintf(status, sizeof(status), "%s  %u of %u", slot_names[tab], selected + 1, blobby_choices((blobby_slot_t)tab));
    else snprintf(status, sizeof(status), "Locked: open more drops");
    lv_obj_t *s = label(root, 0, 256, status, open ? C_SUB : C_SEL, &blobby_font_20);
    lv_obj_set_width(s, 240);
    lv_obj_set_style_text_align(s, LV_TEXT_ALIGN_CENTER, 0);
    icon(root, &blobby_icon_chevron_up, 8, 236, C_DIM, 1);
    icon(root, &blobby_icon_chevron_down, 8, 258, C_DIM, 1);
}

static void build_decor(lv_obj_t *root)
{
    const blobby_pet_t *p = &state.pet;
    const unsigned bed = spot == BLOBBY_BED ? selected : p->decor[BLOBBY_BED];
    const unsigned rug = spot == BLOBBY_RUG ? selected : p->decor[BLOBBY_RUG];
    build_home(root, bed, rug);
    if (spot == BLOBBY_BED) sc.outline = rect(root, BLOBBY_CROP_BED_X + 4, BLOBBY_CROP_BED_Y, 64, 40, 0);
    else sc.outline = rect(root, BLOBBY_CROP_RUG_X, BLOBBY_CROP_RUG_Y - 4, 144, 36, 0);
    lv_obj_set_style_bg_opa(sc.outline, LV_OPA_TRANSP, 0);
    lv_obj_set_style_border_color(sc.outline, lv_color_hex(C_SEL), 0);
    lv_obj_set_style_border_width(sc.outline, 2, 0);
    rect(root, 0, 262, 240, 58, C_PANEL);
    rect(root, 0, 262, 240, 2, C_EDGE);
    const bool open = blobby_decor_unlocked(p, (blobby_spot_t)spot, selected);
    char line[48];
    snprintf(line, sizeof(line), "%s", spot == BLOBBY_BED ? blobby_bed_names[selected] : blobby_rug_names[selected]);
    lv_obj_t *t = label(root, 0, 268, line, open ? C_TEXT : C_SUB, &blobby_font_20);
    lv_obj_set_width(t, 240);
    lv_obj_set_style_text_align(t, LV_TEXT_ALIGN_CENTER, 0);
    if (open) snprintf(line, sizeof(line), "%u of %u   OK: next spot", selected + 1, BLOBBY_DECOR_ITEMS);
    else snprintf(line, sizeof(line), "Unlocks at Lv %u", blobby_decor_level((blobby_spot_t)spot, selected));
    lv_obj_t *s = label(root, 0, 292, line, open ? C_SUB : C_SEL, &blobby_font_20);
    lv_obj_set_width(s, 240);
    lv_obj_set_style_text_align(s, LV_TEXT_ALIGN_CENTER, 0);
}

static const char *const settings_items[] = {
    "Brightness", "Screen off", "Clock", "Wi-Fi",
#ifdef CONFIG_BLOBBY_DEV_MODE
    "Dev Mode",
#endif
    "Sound", "Export save",
};
#define SETTINGS_COUNT (sizeof(settings_items) / sizeof(*settings_items))
#define SET_SOUND (SETTINGS_COUNT - 2)
#define SET_EXPORT (SETTINGS_COUNT - 1)

static const char *const help_items[] = { "How to play", "About" };

#ifdef CONFIG_BLOBBY_DEV_MODE
static const char *const dev_items[BLOBBY_DEV_COUNT + 1] = {
    [BLOBBY_DEV_HATCH] = "Fresh egg",
    [BLOBBY_DEV_HEALTHY] = "Thriving",
    [BLOBBY_DEV_NO_TOKENS] = "Starved / no tokens",
    [BLOBBY_DEV_STALE] = "Stale cache",
    [BLOBBY_DEV_LOW_VIBES] = "Low vibes",
    [BLOBBY_DEV_LOW_UPTIME] = "Low energy",
    [BLOBBY_DEV_PECKISH] = "Peckish",
    [BLOBBY_DEV_CRATE_READY] = "Crate ready",
    [BLOBBY_DEV_ALL_UNLOCKED] = "All items unlocked",
    [BLOBBY_DEV_STINKY] = "Needs a bath",
    [BLOBBY_DEV_MESSY] = "Messy room",
    [BLOBBY_DEV_LEVEL_UP] = "One XP to level up",
    [BLOBBY_DEV_COUNT] = "Advance 1 hour",
};
#endif

static unsigned choices(void)
{
    switch (screen) {
    case NOTES: return card_count;
    case QUIZ: return 4;
    case SETTINGS: return SETTINGS_COUNT;
    case WIFI: return blobby_net_ssid()[0] ? 2 : 1;
    case HELP: return 2;
#ifdef CONFIG_BLOBBY_DEV_MODE
    case DEV: return BLOBBY_DEV_COUNT + 1;
#endif
    default: return 0;
    }
}

static const char *net_status(blobby_net_state_t s)
{
    switch (s) {
    case BLOBBY_NET_SETUP: return "Setup";
    case BLOBBY_NET_JOINING: return "Joining";
    case BLOBBY_NET_ONLINE: return "Online";
    case BLOBBY_NET_FAILED: return "No luck";
    default: return "Off";
    }
}

static void build_settings(lv_obj_t *root)
{
    char bright[8], off[12], clock[8];
    snprintf(bright, sizeof(bright), "%u%%", state.pet.brightness);
    if (state.pet.timeout) snprintf(off, sizeof(off), "%u min", state.pet.timeout);
    else snprintf(off, sizeof(off), "Never");
    if (clock_known()) {
        const time_t t = time(NULL);
        struct tm tm;
        localtime_r(&t, &tm);
        snprintf(clock, sizeof(clock), "%02d:%02d", tm.tm_hour, tm.tm_min);
    } else {
        snprintf(clock, sizeof(clock), "--:--");
    }
    const char *const values[SETTINGS_COUNT] = { bright, off, clock, net_status(net),
        [SET_SOUND] = muted ? "Off" : "On" };
    page(root, "Settings", "OK: change  Hold OK: back");
    rows(root, settings_items, values, SETTINGS_COUNT, SETTINGS_COUNT, 52, 34);
}

static void build_clock(lv_obj_t *root)
{
    page(root, "Set clock", "Up/Down: adjust   OK: next");
    label(root, 12, 52,
          blobby_net_synced() ? "Synced over Wi-Fi.\nA manual change lasts\nuntil the next sync."
          : clock_first_run   ? "No Wi-Fi time yet. Set\nit here, or hold OK to\nset up Wi-Fi."
                              : "No Wi-Fi time yet. Set\nit here, or set up\nWi-Fi for exact time.",
          C_SUB, &blobby_font_20);
    label(root, 12, 140, "Night: 19:00 to 07:00", C_DIM, &blobby_font_20);
    char part[4];
    for (int i = 0; i < 2; ++i) {
        const int x = 52 + i * 76;
        lv_obj_t *box = rect(root, x, 184, 60, 52, (int)selected == i ? C_SEL : C_PANEL2);
        snprintf(part, sizeof(part), "%02d", i ? edit_m : edit_h);
        lv_obj_t *v = label(box, 0, 10, part, (int)selected == i ? C_PANEL : C_TEXT, &blobby_font_32);
        lv_obj_set_width(v, 60);
        lv_obj_set_style_text_align(v, LV_TEXT_ALIGN_CENTER, 0);
    }
    lv_obj_t *colon = label(root, 112, 194, ":", C_TEXT, &blobby_font_32);
    lv_obj_set_width(colon, 16);
}

static void build_hotspot(lv_obj_t *root, const char *title, const char *hint)
{
    page(root, title, "Hold OK: close");
    label(root, 12, 52, "On a phone or laptop,\njoin this Wi-Fi:", C_SUB, &blobby_font_20);
    label(root, 12, 96, hotspot, C_SEL, &blobby_font_32);
    label(root, 12, 136, "Password", C_SUB, &blobby_font_20);
    label(root, 12, 156, hotspot_pass, C_TEXT, &blobby_font_32);
    label(root, 12, 200, hint, C_SUB, &blobby_font_20);
    label(root, 12, 220, "192.168.4.1", C_SEL, &blobby_font_32);
}

static void build_wifi(lv_obj_t *root)
{
    if (net == BLOBBY_NET_SETUP) {
        build_hotspot(root, "Wi-Fi setup", "Then open this page:");
        return;
    }
    page(root, "Wi-Fi", "OK: choose  Hold OK: back");
    const char *ssid = blobby_net_ssid();
    char line[48];
    snprintf(line, sizeof(line), "%s", ssid[0] ? ssid : "No network saved");
    lv_obj_t *name = label(root, 12, 52, line, C_TEXT, &blobby_font_20);
    lv_obj_set_width(name, 216);
    lv_label_set_long_mode(name, LV_LABEL_LONG_MODE_DOTS);
    snprintf(line, sizeof(line), "Status: %s", net_status(net));
    label(root, 12, 76, line, net == BLOBBY_NET_FAILED ? C_RED : C_SUB, &blobby_font_20);
    label(root, 12, 100, blobby_net_synced() ? "Clock: synced" : "Clock: not synced yet", C_SUB, &blobby_font_20);
    if (net == BLOBBY_NET_FAILED)
        label(root, 12, 128, "Check the password, or\nrun setup again.", C_SEL, &blobby_font_20);
    static const char *const items[] = { "Set up Wi-Fi", "Forget network" };
    rows(root, items, NULL, choices(), 2, 184, 38);
}

static void build_help(lv_obj_t *root)
{
    if (screen == HELP) {
        page(root, "Help", "OK: open  Hold OK: room");
        rows(root, help_items, NULL, 2, 2, 52, 38);
        return;
    }
    const bool guide = screen == HOW_TO;
    page(root, guide ? blobby_help[selected].title : "About", "Up/Down: page  Hold OK: Help");
    char index[24];
    snprintf(index, sizeof(index), "How to play  %u / %u", selected + 1, (unsigned)BLOBBY_HELP_PAGES);
    label(root, 12, 46, guide ? index : "BLOBBY / AI PASSPORT", C_SUB, &blobby_font_20);
    lv_obj_t *body = label(reading_view(root, 72, 216), 0, 0,
                           guide ? blobby_help[selected].body : blobby_about, C_TEXT, &blobby_font_20);
    lv_label_set_recolor(body, true);
    lv_obj_set_width(body, 204);
    lv_obj_update_layout(reading);
}

static void build_export(lv_obj_t *root)
{
    if (net == BLOBBY_NET_SETUP) {
        build_hotspot(root, "Download save", "Download from:");
        return;
    }
    page(root, "Export save", "OK: start  Hold OK: back");
    label(root, 12, 56, "Your pet stays put. Take a copy of its progress.\n\n"
          "Join Blobby's temporary Wi-Fi to download the file. Use the VS Code companion to make a gist.", C_TEXT, &blobby_font_20);
    if (export_failed) label(root, 12, 240, "Could not start. Try again.", C_RED, &blobby_font_20);
}

static void build_notes(lv_obj_t *root)
{
    const blobby_card_t *card = blobby_content_card(note);
    switch (screen) {
    case NOTES: {
        page(root, "Field Notes", "OK: read  Hold OK: back");
        const char *names[BLOBBY_CARD_LIMIT];
        for (unsigned i = 0; i < card_count; ++i) names[i] = blobby_content_card(i)->title;
        if (card_count) rows(root, names, NULL, card_count, 6, 52, 38);
        else label(root, 12, 60, "Field Notes unavailable.", C_SEL, &blobby_font_20);
        break;
    }
    case READ: case TAKEAWAY: {
        page(root, NULL, "Up/Down: page   OK: next");
        lv_obj_t *title = label(root, 12, 6, screen == READ ? card->title : card->kind == CARD_JOKE ? "Punchline" :
                                answered_correctly ? "Checks pass!" : "Here's why", C_SEL, &blobby_font_32);
        lv_obj_set_width(title, 216);
        lv_obj_update_layout(title);
        const int top = 10 + lv_obj_get_height(title);
        lv_obj_t *content = label(reading_view(root, top, 288 - top), 0, 0, "", C_TEXT, &blobby_font_20);
        lv_obj_set_width(content, 204);
        if (screen == READ) {
            if (card->tip) lv_label_set_text_fmt(content, "%s\n\nTip: %s\n\nOK: Quick Check", card->body, card->tip);
            else lv_label_set_text_fmt(content, "%s\n\nOK: %s", card->body,
                                       card->kind == CARD_JOKE ? "Reveal" : "Solve");
            lv_obj_update_layout(reading);
            for (unsigned i = 0; i < state.last_choice; ++i) lv_obj_scroll_by(reading, 0, -160, LV_ANIM_OFF);
        } else {
            const char *next = note + 1 < card_count ? "Next card" : "Back to list";
            if (card->tip) lv_label_set_text_fmt(content, "%s\n\nTip: %s\n\nOK: %s", card->explain, card->tip, next);
            else lv_label_set_text_fmt(content, "%s\n\nOK: %s", card->explain, next);
        }
        break;
    }
    case QUIZ: {
        page(root, card->kind == CARD_PUZZLE ? "Puzzle" : "Quick Check", "Up/Down: choose   OK: answer");
        lv_obj_t *view = reading_view(root, 46, 242);
        lv_obj_t *question = label(view, 0, 0, card->question, C_TEXT, &blobby_font_20);
        lv_obj_set_width(question, 204);
        lv_obj_update_layout(view);
        int y = lv_obj_get_height(question) + 10;
        lv_obj_t *focused = NULL;
        for (unsigned i = 0; i < 4; ++i) {
            const bool active = i == selected;
            const char *value = i == 3 ? "Skip to takeaway" : card->choices[i];
            lv_obj_t *row = rect(view, 0, y, 206, 30, active ? C_SEL : C_PANEL2);
            lv_obj_t *answer = label(row, 8, 5, value ? value : "", active ? C_PANEL : C_TEXT, &blobby_font_20);
            lv_obj_set_width(answer, 190);
            lv_obj_update_layout(view);
            int height = lv_obj_get_height(answer) + 10;
            if (height < 30) height = 30;
            lv_obj_set_height(row, height);
            y += height + 4;
            if (active) focused = row;
        }
        if (selected && focused) {
            lv_obj_update_layout(view);
            lv_obj_scroll_to_view(focused, LV_ANIM_OFF);
        }
        break;
    }
    default: break;
    }
}

static void update_blobby(int64_t now, int t, int *bx_out, int *base_out);

/* Position the new pet before the lock is released so no frame shows it at (0,0). */
static void place_pet_now(void)
{
    if (!sc.pet) return;
    const int64_t now = esp_timer_get_time();
    int bx, base;
    update_blobby(now, (int)((now - act_start) / 1000), &bx, &base);
}

static bool render(void)
{
    if (!bsp_lvgl_lock(1000)) {
        ESP_LOGE(TAG, "Cannot acquire display lock");
        return false;
    }
    lv_obj_t *root = lv_screen_active();
    lv_obj_clean(root);
    lv_obj_set_style_bg_color(root, lv_color_hex(C_PANEL), 0);
    lv_obj_remove_flag(root, LV_OBJ_FLAG_SCROLLABLE);
    reading = NULL;
    memset(&sc, 0, sizeof(sc));
    switch (screen) {
    case HOME:
        build_home(root, state.pet.decor[BLOBBY_BED], state.pet.decor[BLOBBY_RUG]);
        if (panel == PANEL_MENU) build_menu(root);
        else if (panel == PANEL_FOOD) build_food(root);
        place_pet_now();
        break;
    case STATS: build_stats(root); break;
    case NOTES: case READ: case QUIZ: case TAKEAWAY: build_notes(root); break;
    case CLOSET: build_closet(root); break;
    case DECOR: build_decor(root); place_pet_now(); break;
    case SETTINGS: build_settings(root); break;
    case CLOCK: build_clock(root); break;
    case WIFI: build_wifi(root); break;
    case HELP: case HOW_TO: case ABOUT: build_help(root); break;
    case EXPORT: build_export(root); break;
#ifdef CONFIG_BLOBBY_DEV_MODE
    case DEV:
        page(root, "Dev Mode", "OK: load  Hold OK: back");
        rows(root, dev_items, NULL, BLOBBY_DEV_COUNT + 1, 6, 52, 34);
        label(root, 12, 260, "Presets replace this test run.", C_SEL, &blobby_font_20);
        break;
#endif
    }
#ifdef CONFIG_BLOBBY_DEV_MODE
    if (screen == HOME || screen == DECOR) {
        lv_obj_t *dev = label(root, 96, 4, "DEV", C_SEL, &blobby_font_16);
        lv_obj_set_width(dev, 48);
        lv_obj_set_style_text_align(dev, LV_TEXT_ALIGN_CENTER, 0);
    }
    const blobby_pet_t *p = &state.pet;
    const time_t now_s = time(NULL);
    struct tm tm;
    localtime_r(&now_s, &tm);
    ESP_LOGI("blobby-dev", "page=%d sel=%u panel=%d menu=%u tab=%u spot=%u stats=%u act=%s hatch=%u warm=%u xp=%u lv=%u "
             "tokens=%u fuel=%u joy=%u energy=%u hyg=%u cache=%u sleep=%u crates=%u outfit=%u/%u/%u/%u decor=%u/%u "
             "needs=%u bright=%u timeout=%u clock=%02d:%02d correct=%u net=%s synced=%u muted=%u card=%u scroll=%ld",
             screen, selected, panel, menu_sel, tab, spot, stats_page, act_names[activity], p->hatched, warmth, p->xp,
             blobby_level(p->xp), p->tokens, p->fuel, p->joy, p->energy, p->hygiene, p->cache, p->sleeping, p->crates,
             p->outfit[0], p->outfit[1], p->outfit[2], p->outfit[3], p->decor[0], p->decor[1], blobby_needs(p),
             p->brightness, p->timeout, tm.tm_hour, tm.tm_min, screen == TAKEAWAY && answered_correctly,
             net_status(net), blobby_net_synced(), muted, note,
             reading ? (long)lv_obj_get_scroll_bottom(reading) : 0L);
#endif
    bsp_lvgl_unlock();
    return true;
}

/* ---------------------------------------------------------------- per-tick animation */

static int wave(int64_t t, int period, int amplitude)
{
    return (int)(amplitude * sinf((float)(t % period) * 6.2831853f / period));
}

static void update_blobby(int64_t now, int t, int *bx_out, int *base_out)
{
    const blobby_pet_t *p = &state.pet;
    blobby_outfit_t o = blobby_outfit(p);
    unsigned flags = 0;
    int bx = pet_x, base = panel != PANEL_NONE || screen == DECOR ? MENU_FLOOR : FLOOR, hop = 0;
    if (screen == DECOR) bx = 150;
    if (activity == ACT_HATCH) {
        bx = 120;
        base = 272;
        o = (blobby_outfit_t){ 0, M_COLD_START, BLOBBY_EMOTE_SPARKLY, 0 };
    } else if (p->sleeping) {
        bx = 34;
        base = 256;
    } else if (activity == ACT_WORK) {
        bx = 186;
        base = 240;
        o.move = M_VIBE;
        o.emote = E_DETERMINED;
    } else if (activity != ACT_NONE) {
        static const uint8_t moves[ACT_COUNT] = {
            [ACT_PAT] = M_UPVOTED, [ACT_HUG] = M_FLATTEN, [ACT_POKE] = M_STANDBY, [ACT_FETCH] = M_JUMP,
            [ACT_SQUASH] = M_CLAP, [ACT_EAT] = M_VERBOSE, [ACT_BATH] = M_STANDBY, [ACT_CLEAN] = M_CLAP,
            [ACT_PATCH] = M_APPROVE, [ACT_DROP] = M_STANDBY, [ACT_LEVEL] = M_DEAL, [ACT_REFUSE] = M_NO_COMMENT,
        };
        o.move = moves[activity];
        if (activity == ACT_POKE) {
            o.emote = E_SHOOK;
            hop = t < 300 ? -6 : 0;
        } else if (activity == ACT_FETCH || activity == ACT_EAT) {
            o.emote = E_HAPPY;
        } else if (activity == ACT_BATH) {
            o.emote = E_CONTENT;
            base -= 8;
        } else if (activity == ACT_DROP) {
            o.emote = t < 2000 ? E_GASP : E_HAPPY;
            if (t >= 2000) o.move = M_CLAP;
        }
    } else if (panel == PANEL_NONE && screen == HOME && !blobby_glitchy(p)) {
        /* Wander the rug: walk with a hop, then idle in the worn move for a few seconds. */
        if (pet_x != target_x && now >= pause_until) {
            const int step = target_x > pet_x ? 2 : -2;
            pet_x += abs(target_x - pet_x) < 2 ? target_x - pet_x : step;
            facing_left = step < 0;
            o.move = M_STANDBY;
            hop = (now / 240000) % 2 ? -4 : 0;
            if (pet_x == target_x) pause_until = now + (2000 + (int64_t)(esp_random() % 4000)) * 1000;
        } else if (now >= pause_until) {
            target_x = 72 + (int)(esp_random() % 97);
        }
        bx = pet_x;
    }
    if (screen == HOME && activity == ACT_NONE && panel == PANEL_NONE) flags |= facing_left ? BLOBBY_ART_LEFT : 0;
    pose(o, flags, now);
    place(sc.pet, bx - PET_W / 2, base - PET_H + hop, true);
    place(sc.shadow, bx - 18, base - 3, !p->sleeping);
    *bx_out = bx;
    *base_out = base;
}

static void update(int64_t now)
{
    if (brightness_stage == 2) return;
    if (screen == CLOSET || screen == STATS) {
        if (!sc.pet) return;
        if (!bsp_lvgl_lock(100)) return;
        blobby_outfit_t o = screen == STATS ? blobby_outfit(&state.pet) : worn();
        unsigned flags = 0;
        if (screen == CLOSET) {
            ((uint8_t *)&o)[tab] = (uint8_t)selected;
            if (!blobby_unlocked(&state.pet, (blobby_slot_t)tab, selected)) flags = BLOBBY_ART_SILHOUETTE;
        }
        pose(o, flags, now);
        bsp_lvgl_unlock();
        return;
    }
    if (screen != HOME && screen != DECOR) return;
    if (!bsp_lvgl_lock(100)) return;
    const blobby_pet_t *p = &state.pet;
    const int t = (int)((now - act_start) / 1000), ms = (int)(now / 1000);
    const time_t clock_now = time(NULL);
    struct tm tm;
    localtime_r(&clock_now, &tm);
    if (tm.tm_hour * 60 + tm.tm_min != sc.clock_minute) draw_clock();

    /* Monitor: code scrolls at the desk; during a side gig it turns into a busy dashboard. */
    static const uint8_t lines[5][2] = { { 0, 6 }, { 1, 4 }, { 2, 8 }, { 1, 5 }, { 0, 3 } };
    static const uint32_t code_colors[] = { BLOBBY_CODE_1, BLOBBY_CODE_4, BLOBBY_CODE_2, BLOBBY_CODE_3, BLOBBY_CODE_5 };
    const unsigned scroll = (unsigned)(ms / (activity == ACT_WORK ? 150 : 400));
    for (unsigned i = 0; i < 4 && sc.code[i]; ++i) {
        const unsigned l = (i + scroll) % 5;
        lv_obj_set_x(sc.code[i], BLOBBY_MONITOR_X + 2 + lines[l][0] * 4);
        lv_obj_set_width(sc.code[i], lines[l][1] * 4 - 2);
        const uint32_t color = activity == ACT_WORK ? (l == 4 ? C_RED : C_GREEN) : code_colors[l];
        lv_obj_set_style_bg_color(sc.code[i], lv_color_hex(color), 0);
    }

    if (!p->hatched && sc.egg) {
        const int wob = activity == ACT_WARM ? wave(t, 160, 3) : 0;
        place(sc.egg, 104 + wob, 236, true);
        if (sc.hint) place(sc.hint, 100, 196 + ((ms / 500) % 2) * 2, true);
    }
    int bx = 120, base = FLOOR;
    if (sc.pet) update_blobby(now, t, &bx, &base);

    /* Needs drawn as art: thought bubble, stink lines, smudges, glitch bars. */
    const unsigned needs = blobby_needs(p);
    const bool calm = activity == ACT_NONE && panel == PANEL_NONE && screen == HOME && !p->sleeping;
    place(sc.bubble, bx + 18, base - 104 + ((ms / 500) % 2) * 2, calm && (needs & BLOBBY_NEED_HUNGRY));
    for (unsigned i = 0; i < 4; ++i)
        place(sc.stink[i], bx + (i % 2 ? 14 : -18) + wave(ms + i * 200, 900, 2), base - 50 - (int)(i / 2) * 10,
              !p->sleeping && (needs & BLOBBY_NEED_DIRTY) && activity != ACT_BATH);
    static const int8_t smudges[3][2] = { { -12, -18 }, { 6, -10 }, { -2, -28 } };
    for (unsigned i = 0; i < 3; ++i)
        place(sc.smudge[i], bx + smudges[i][0], base + smudges[i][1],
              !p->sleeping && (needs & BLOBBY_NEED_DIRTY) && activity != ACT_BATH);
    for (unsigned i = 0; i < 5; ++i) {
        const bool on = calm && (needs & BLOBBY_NEED_SICK) && esp_random() % 3;
        if (on) lv_obj_set_width(sc.glitch[i], 8 + (int)(esp_random() % 16));
        place(sc.glitch[i], bx - 30 + (int)(esp_random() % 50), base - 50 + (int)(esp_random() % 48), on);
    }
    if (sc.bell) lv_obj_set_style_image_recolor(sc.bell, lv_color_hex((ms / 400) % 2 ? C_YELLOW : C_SEL), 0);
    for (unsigned i = 0; i < 3 && sc.zs[i]; ++i) {
        const int ph = (ms + (int)i * 500) % 1500;
        place(sc.zs[i], 54 + ph * 24 / 1500, 210 - ph * 40 / 1500, true);
    }
    if (sc.outline) place(sc.outline, lv_obj_get_x(sc.outline), lv_obj_get_y(sc.outline), (ms / 300) % 2);

    switch (activity) {
    case ACT_PAT:
        place(sc.fx[0], bx - 14, base - 84 + ((t / 260) % 2) * 6, true);
        /* fall through */
    case ACT_HUG:
        for (unsigned i = 1; i <= 3; ++i) {
            const int ph = (t + (int)i * 300) % 900;
            place(sc.fx[i], bx - 24 + (int)i * 12 + wave(ph, 900, 3), base - 52 - ph * 34 / 900, ph < 800);
        }
        break;
    case ACT_FETCH: {
        const int ph = t % 1400;
        place(sc.fx[0], 20 + (bx - 30) * ph / 1400, base - 24 - 480 * ph / 1400 * (1400 - ph) / 1400, true);
        break;
    }
    case ACT_SQUASH: case ACT_PATCH: case ACT_HATCH: {
        int cx = bx, cy = base - 40;
        if (activity == ACT_SQUASH) {
            cx = blobby_mess_spots[act_arg][0] + 8;
            cy = blobby_mess_spots[act_arg][1] + 4;
        }
        static const int8_t at[4][2] = { { -26, -10 }, { 22, -18 }, { 14, 12 }, { -18, 16 } };
        for (unsigned i = 0; i < 4; ++i)
            place(sc.fx[i], cx + at[i][0] - 5, cy + at[i][1] - 5, ((t / 200) + i) % 3 != 0);
        break;
    }
    case ACT_EAT: {
        const lv_image_dsc_t *src = food_imgs[act_arg];
        const int bite = t / 700 > 3 ? 3 : t / 700, w = src->header.w;
        place(sc.fx[0], bx - 44, base - 24, bite < 3);
        if (bite < 3) lv_obj_set_width(sc.fx[0], w - w * bite / 4);
        for (unsigned i = 1; i <= 6; ++i)
            place(sc.fx[i], bx - 44 + (int)i * 5, base - 2 + (int)(i % 2) * 3, (int)i <= bite * 2);
        break;
    }
    case ACT_BATH:
        place(sc.fx[0], bx - 32, base - 12, true);
        place(sc.fx[1], bx - 32, base - 18, true);
        for (unsigned i = 2; i < 8; ++i) {
            const int ph = (t / 40 + (int)i * 37) % 80;
            place(sc.fx[i], bx - 30 + (int)((i * 23) % 56), base - 24 - ph, true);
        }
        break;
    case ACT_CLEAN: {
        const int x = -28 + t * 268 / act_ms[ACT_CLEAN];
        place(sc.fx[0], x, 296, true);
        for (unsigned i = 0; i < 5; ++i)
            if (sc.mess[i]) place(sc.mess[i], blobby_mess_spots[i][0], blobby_mess_spots[i][1], blobby_mess_spots[i][0] > x + 14);
        break;
    }
    case ACT_WORK:
        for (unsigned i = 0; i < 3; ++i) {
            const int ph = (t + (int)i * 300) % 900;
            place(sc.fx[i], 150 + (int)i * 10, 200 - ph * 60 / 900, true);
        }
        break;
    case ACT_DROP: {
        const int ph = t > 2000 ? 2000 : t, y = -40 + ph * (256 + 40) / 2000;
        place(sc.fx[0], 88, y - 50, t < 2000);
        place(sc.fx[1], 108, y, true);
        place(sc.fx[2], 24, 44, t >= 2200);
        for (unsigned i = 3; i < 6; ++i)
            place(sc.fx[i], 96 + (int)(i - 3) * 22, 240 - (int)((i * 7) % 3) * 12, t >= 2000 && ((t / 200) + i) % 3);
        break;
    }
    case ACT_LEVEL:
        for (unsigned i = 0; i < 24; ++i) {
            const int x = (int)((i * 97 + 13) % 236), y = (int)((i * 53 + 7) % 240 + t / 10) % 240;
            place(sc.fx[i], x, y, true);
        }
        break;
    default: break;
    }
    bsp_lvgl_unlock();
}

/* ---------------------------------------------------------------- actions */

static void start(act_t act, unsigned arg)
{
    activity = act;
    act_arg = arg;
    act_start = esp_timer_get_time();
    act_end = act_start + act_ms[act] * 1000LL;
    blobby_sound_play(act == ACT_REFUSE ? SOUND_ERROR :
        act == ACT_HATCH || act == ACT_LEVEL || act == ACT_DROP ? SOUND_REWARD : SOUND_CARE);
}

static void unlocked_at(unsigned level, char *out, size_t size)
{
    *out = 0;
    for (unsigned f = 0; f < BLOBBY_FOODS; ++f)
        if (blobby_foods[f].level == level) snprintf(out, size, "New food: %s", blobby_foods[f].name);
    for (unsigned i = 1; i < BLOBBY_DECOR_ITEMS; ++i) {
        if (blobby_decor_level(BLOBBY_BED, i) == level) snprintf(out, size, "New: %s", blobby_bed_names[i]);
        if (blobby_decor_level(BLOBBY_RUG, i) == level) snprintf(out, size, "New: %s", blobby_rug_names[i]);
    }
}

/* Runs a care action, then plays its scene or a polite refusal. */
static void act(bool done, act_t scene, unsigned arg)
{
    start(done ? scene : ACT_REFUSE, arg);
    save();
}

static void care(blobby_care_t action, act_t scene)
{
    const unsigned level = blobby_level(state.pet.xp), cache = state.pet.cache / 20;
    const bool done = blobby_care(&state.pet, action);
    act(done, scene, action == BLOBBY_SQUASH ? state.pet.cache / 20 : cache);
    level_pending |= blobby_level(state.pet.xp) > level;
}

static void feed(unsigned food)
{
    const unsigned level = blobby_level(state.pet.xp);
    act(blobby_feed(&state.pet, food), ACT_EAT, food);
    level_pending |= blobby_level(state.pet.xp) > level;
}

static void open_drop(void)
{
    blobby_slot_t slot;
    unsigned index;
    if (!blobby_open_crate(&state.pet, &slot, &index)) {
        start(ACT_REFUSE, 0);
        return;
    }
    snprintf(act_title, sizeof(act_title), "New %s", slot_names[slot]);
    snprintf(act_line, sizeof(act_line), "%s", blobby_item_name(slot, index));
    start(ACT_DROP, 0);
    save();
}

/* Returns true if the screen needs a full rebuild. */
static bool finish(void)
{
    const act_t done = activity;
    activity = ACT_NONE;
    if (done == ACT_HATCH) {
        state.pet.hatched = true;
        warmth = 0;
        save();
    }
    if (level_pending && done != ACT_LEVEL) {
        level_pending = false;
        const unsigned level = blobby_level(state.pet.xp);
        snprintf(act_title, sizeof(act_title), "Lv %u  %s", level, blobby_rank(state.pet.xp));
        unlocked_at(level, act_line, sizeof(act_line));
        start(ACT_LEVEL, 0);
    }
    return true;
}

static void open_screen(screen_t page_id, unsigned focus)
{
    screen = page_id;
    selected = focus;
    panel = PANEL_NONE;
    if (page_id == HOME) clock_first_run = false;
}

static void open_note(unsigned index)
{
    note = index;
    const unsigned slot = blobby_content_card(index)->slot;
    if (state.last_note != slot) state.last_choice = 0;
    state.last_note = slot;
    open_screen(READ, 0);
    save();
}

static void open_clock(bool first_run)
{
    const time_t t = clock_known() ? time(NULL) : 0;
    struct tm tm;
    localtime_r(&t, &tm);
    edit_h = clock_known() ? tm.tm_hour : 12;
    edit_m = clock_known() ? tm.tm_min : 0;
    clock_first_run = first_run;
    open_screen(CLOCK, 0);
}

static void set_clock(int hour, int minute)
{
    struct tm tm = { .tm_year = 125, .tm_mday = 1 }; /* 2025-01-01 when the date is unknown */
    if (clock_known()) {
        const time_t now = time(NULL);
        localtime_r(&now, &tm);
    }
    tm.tm_hour = hour;
    tm.tm_min = minute;
    tm.tm_sec = 0;
    tm.tm_isdst = -1;
    settimeofday(&(struct timeval){ .tv_sec = mktime(&tm) }, NULL);
}

static int step(blobby_key_t key)
{
    const int n = key.event == BSP_BTN_DOUBLE ? 2 : 1;
    return key.button == BSP_BTN_DOWN ? n : -n;
}

static unsigned wrap(unsigned value, int delta, unsigned count)
{
    return (unsigned)(((int)value + delta % (int)count + (int)count) % (int)count);
}

static bool home_key(blobby_key_t key)
{
    blobby_pet_t *p = &state.pet;
    const bool tap = key.event == BSP_BTN_CLICK, twice = key.event == BSP_BTN_DOUBLE, hold = key.event == BSP_BTN_LONG;
    if (!p->hatched) {
        if (key.button == BSP_BTN_OK && hold) {
            open_screen(HELP, 0);
            return true;
        }
        if (key.button != BSP_BTN_OK || !(tap || twice)) return false;
        warmth += twice ? 2 : 1;
        start(warmth >= WARMTH_TO_HATCH ? ACT_HATCH : ACT_WARM, 0);
        return true;
    }
    if (panel == PANEL_MENU) {
        if (key.button == BSP_BTN_OK && hold) {
            panel = PANEL_NONE;
            return true;
        }
        if (key.button != BSP_BTN_OK) {
            menu_sel = wrap(menu_sel, step(key), MENU_COUNT);
            return true;
        }
        if (!tap) return false;
        panel = PANEL_NONE;
        switch ((menu_t)menu_sel) {
        case MENU_FEED: panel = PANEL_FOOD; selected = 0; break;
        case MENU_PLAY: care(BLOBBY_PLAY, ACT_FETCH); break;
        case MENU_BATH: care(BLOBBY_BATH, ACT_BATH); break;
        case MENU_CLEAN: care(BLOBBY_CLEAN, ACT_CLEAN); break;
        case MENU_PATCH: care(BLOBBY_HEAL, ACT_PATCH); break;
        case MENU_LIGHTS: blobby_care(p, BLOBBY_REST); save(); break;
        case MENU_WORK: care(BLOBBY_WORK, ACT_WORK); break;
        case MENU_LEARN: open_screen(NOTES, note); break;
        case MENU_DROPS: open_drop(); break;
        case MENU_CLOSET: tab = BLOBBY_LOOK; open_screen(CLOSET, p->outfit[BLOBBY_LOOK]); break;
        case MENU_ROOM: spot = BLOBBY_BED; open_screen(DECOR, p->decor[BLOBBY_BED]); break;
        case MENU_STATS: stats_page = 0; open_screen(STATS, 0); break;
        case MENU_SETTINGS: open_screen(SETTINGS, 0); break;
        case MENU_HELP: open_screen(HELP, 0); break;
        default: break;
        }
        return true;
    }
    if (panel == PANEL_FOOD) {
        if (key.button == BSP_BTN_OK && hold) {
            panel = PANEL_MENU;
            return true;
        }
        if (key.button != BSP_BTN_OK) {
            selected = wrap(selected, step(key), BLOBBY_FOODS);
            return true;
        }
        if (!tap) return false;
        panel = PANEL_NONE;
        feed(selected);
        return true;
    }
    if (key.button == BSP_BTN_OK) {
        if (tap) panel = PANEL_MENU;
        else if (twice) feed(0);
        else if (hold) {
            stats_page = 0;
            open_screen(STATS, 0);
        }
        return true;
    }
    if (p->sleeping) {
        if (key.button != BSP_BTN_DOWN || !hold) return false;
        blobby_care(p, BLOBBY_REST);
        save();
        return true;
    }
    if (key.button == BSP_BTN_UP) {
        if (tap) care(BLOBBY_PAT, ACT_PAT);
        else if (twice) care(BLOBBY_PLAY, ACT_FETCH);
        else care(BLOBBY_HUG, ACT_HUG);
    } else {
        if (tap) start(ACT_POKE, 0);
        else if (twice) care(BLOBBY_SQUASH, ACT_SQUASH);
        else {
            blobby_care(p, BLOBBY_REST);
            save();
        }
    }
    return true;
}

static bool page_key(blobby_key_t key)
{
    const bool tap = key.event == BSP_BTN_CLICK || key.event == BSP_BTN_DOUBLE, hold = key.event == BSP_BTN_LONG;
    blobby_pet_t *p = &state.pet;
    switch (screen) {
    case HOW_TO: case ABOUT:
        if (key.button == BSP_BTN_OK) {
            if (!hold) return false;
            open_screen(HELP, screen == ABOUT ? 1 : 0);
            return true;
        }
        if (!bsp_lvgl_lock(1000)) {
            ESP_LOGE(TAG, "Cannot page Help");
            return false;
        }
        const bool down = key.button == BSP_BTN_DOWN;
        const bool can_scroll = reading && (down ? lv_obj_get_scroll_bottom(reading) > 0 : lv_obj_get_scroll_y(reading) > 0);
        if (can_scroll) lv_obj_scroll_by(reading, 0, down ? -160 : 160, LV_ANIM_OFF);
        bsp_lvgl_unlock();
        if (can_scroll) {
            blobby_sound_play(SOUND_TICK);
            return false;
        }
        if (screen == ABOUT || (down ? selected + 1 == BLOBBY_HELP_PAGES : selected == 0)) return false;
        selected = down ? selected + 1 : selected - 1;
        return true;
    case EXPORT:
        if (key.button != BSP_BTN_OK) return false;
        if (hold) {
            if (net == BLOBBY_NET_SETUP) blobby_net_cancel_setup();
            net = blobby_net_poll();
            open_screen(SETTINGS, SET_EXPORT);
        } else if (net != BLOBBY_NET_SETUP) {
            export_failed = !blobby_save_export(export_json, sizeof(export_json), p) ||
                            !blobby_net_export(export_json, &hotspot, &hotspot_pass);
            if (export_failed) ESP_LOGW(TAG, "Cannot offer save download");
            net = blobby_net_poll();
        } else return false;
        return true;
    case STATS:
        if (key.button == BSP_BTN_OK) {
            if (!hold) return false;
            open_screen(HOME, 0);
        } else {
            stats_page = wrap(stats_page, key.button == BSP_BTN_DOWN ? 1 : -1, 3);
        }
        return true;
    case CLOSET:
        if (key.button == BSP_BTN_OK) {
            if (hold) {
                open_screen(HOME, 0);
            } else {
                tab = (tab + 1) % BLOBBY_SLOTS;
                selected = p->outfit[tab];
            }
            return true;
        }
        selected = wrap(selected, step(key), blobby_choices((blobby_slot_t)tab));
        if (blobby_equip(p, (blobby_slot_t)tab, selected)) save();
        return true;
    case DECOR:
        if (key.button == BSP_BTN_OK) {
            if (hold) {
                open_screen(HOME, 0);
            } else {
                spot = (spot + 1) % BLOBBY_DECOR_SPOTS;
                selected = p->decor[spot];
            }
            return true;
        }
        selected = wrap(selected, step(key), BLOBBY_DECOR_ITEMS);
        if (blobby_set_decor(p, (blobby_spot_t)spot, selected)) save();
        return true;
    case CLOCK:
        if (key.button == BSP_BTN_OK) {
            if (hold) {
                if (clock_first_run) open_screen(WIFI, 0);
                else open_screen(SETTINGS, 2);
            } else if (selected == 0) {
                selected = 1;
            } else {
                set_clock(edit_h, edit_m);
                save();
                if (clock_first_run) open_screen(HOME, 0);
                else open_screen(SETTINGS, 2);
            }
            return true;
        }
        if (selected == 0) edit_h = (int)wrap((unsigned)edit_h, step(key) < 0 ? 1 : -1, 24);
        else edit_m = (int)wrap((unsigned)edit_m, (step(key) < 0 ? 1 : -1) * (key.event == BSP_BTN_DOUBLE ? 10 : 1), 60);
        return true;
    case WIFI:
        if (net == BLOBBY_NET_SETUP) {
            if (key.button != BSP_BTN_OK || !hold) return false;
            blobby_net_cancel_setup();
            net = blobby_net_poll();
        } else if (key.button != BSP_BTN_OK) {
            selected = wrap(selected, step(key), choices());
        } else if (hold) {
            if (!clock_first_run) open_screen(SETTINGS, 3);
            else if (clock_known()) open_screen(HOME, 0);
            else open_clock(true);
        } else if (selected == 0) {
            if (blobby_net_setup(&hotspot, &hotspot_pass)) net = BLOBBY_NET_SETUP;
        } else {
            blobby_net_forget();
            net = blobby_net_poll();
            selected = 0;
        }
        return true;
    default: break;
    }

    if (key.button == BSP_BTN_OK && hold) {
        if (screen == READ || screen == QUIZ || screen == TAKEAWAY) open_screen(NOTES, note);
#ifdef CONFIG_BLOBBY_DEV_MODE
        else if (screen == DEV) open_screen(SETTINGS, 4);
#endif
        else open_screen(HOME, 0);
        return true;
    }
    if (key.button != BSP_BTN_OK) {
        if (reading && screen != QUIZ) {
            if (bsp_lvgl_lock(1000)) {
                lv_obj_scroll_by(reading, 0, key.button == BSP_BTN_DOWN ? -160 : 160, LV_ANIM_OFF);
                int32_t offset = lv_obj_get_scroll_y(reading);
                bsp_lvgl_unlock();
                if (screen == READ) {
                    const int pages = offset > 0 ? (offset + 159) / 160 : 0;
                    state.last_choice = pages > 3 ? 3 : pages;
                    save();
                }
            } else {
                ESP_LOGE(TAG, "Cannot page the Field Note");
            }
            return false;
        }
        const unsigned count = choices();
        if (count < 2) return false;
        selected = wrap(selected, step(key), count);
        return true;
    }
    if (!tap) return false;
    switch (screen) {
    case HELP: open_screen(selected == 0 ? HOW_TO : ABOUT, 0); break;
    case NOTES: if (card_count) open_note(selected); break;
    case READ:
        if (blobby_content_card(note)->kind == CARD_JOKE) open_screen(TAKEAWAY, 0);
        else open_screen(QUIZ, 0);
        break;
    case QUIZ: {
        const blobby_card_t *card = blobby_content_card(note);
        const unsigned bit = 1U << card->slot;
        answered_correctly = selected == card->answer;
        if (!(p->notes & bit)) {
            p->notes |= bit;
            const unsigned level = blobby_level(p->xp);
            blobby_read(p);
            level_pending |= blobby_level(p->xp) > level;
        }
        state.last_choice = 0;
        save();
        open_screen(TAKEAWAY, 0);
        break;
    }
    case TAKEAWAY:
        if (note + 1 < card_count) open_note(note + 1);
        else open_screen(NOTES, note);
        break;
    case SETTINGS:
        if (selected == 0) {
            p->brightness = p->brightness == 100 ? 40 : p->brightness + 30;
            bsp_display_backlight(p->brightness);
        } else if (selected == 1) {
            switch (p->timeout) {
            case 2: p->timeout = 3; break;
            case 3: p->timeout = 5; break;
            case 5: p->timeout = 0; break;
            default: p->timeout = 2; break;
            }
        } else if (selected == 2) {
            open_clock(false);
            break;
        } else if (selected == 3) {
            open_screen(WIFI, 0);
            break;
        } else if (selected == SET_SOUND) {
            const bool next = !muted;
#ifndef CONFIG_BLOBBY_DEV_MODE
            esp_err_t err = storage ? nvs_set_u8(storage, "muted", next) : ESP_ERR_INVALID_STATE;
            if (err == ESP_OK) err = nvs_commit(storage);
            if (err != ESP_OK) {
                ESP_LOGW(TAG, "Cannot save sound setting: %s", esp_err_to_name(err));
                blobby_sound_play(SOUND_ERROR);
                return false;
            }
#endif
            muted = next;
            blobby_sound_enable(!muted);
            break;
        } else if (selected == SET_EXPORT) {
            export_failed = false;
            open_screen(EXPORT, 0);
            break;
        }
#ifdef CONFIG_BLOBBY_DEV_MODE
        else {
            open_screen(DEV, 0);
            break;
        }
#endif
        save();
        break;
#ifdef CONFIG_BLOBBY_DEV_MODE
    case DEV:
        if (selected == BLOBBY_DEV_COUNT) {
            blobby_tick(p, 1);
            settimeofday(&(struct timeval){ .tv_sec = time(NULL) + 3600 }, NULL);
        } else {
            state = (save_t){ .version = SAVE_VERSION, .pet = blobby_dev_pet((blobby_dev_t)selected) };
            note = 0;
            warmth = 0;
            level_pending = false;
            answered_correctly = false;
            bsp_display_backlight(state.pet.brightness);
        }
        last_tick = esp_timer_get_time();
        open_screen(HOME, 0);
        break;
#endif
    default: return false;
    }
    return true;
}

static bool process_key(blobby_key_t key)
{
    if (key.event == BSP_BTN_PRESS || key.event == BSP_BTN_RELEASE) return false;
    if (key.button == BSP_BTN_OK && key.event == BSP_BTN_LONG) suppress_click = true;
    else if (key.button == BSP_BTN_OK && suppress_click) return false;
    if (activity != ACT_NONE) return false; /* let the scene finish */
    const bool changed = screen == HOME ? home_key(key) : page_key(key);
    if (changed && activity == ACT_NONE) blobby_sound_play(key.button == BSP_BTN_OK ? SOUND_OK : SOUND_TICK);
    return changed;
}

static void on_key(bsp_btn_t button, bsp_btn_ev_t event, void *context)
{
    (void)context;
    const blobby_key_t key = { button, event };
    xQueueSend(keys, &key, 0);
}

static bool animated(void)
{
    return screen == HOME || screen == DECOR || screen == CLOSET || (screen == STATS && stats_page == 0);
}

void app_main(void)
{
    const esp_err_t nvs = nvs_flash_init();
    if (nvs != ESP_OK) ESP_LOGE(TAG, "Storage unavailable: %s", esp_err_to_name(nvs));
    load();
    blobby_net_start();
    net = blobby_net_poll();
#ifdef CONFIG_BLOBBY_DEV_MODE
    if (!clock_known()) set_clock(9, 41); /* emulator runs start at a fixed daytime */
#endif
    if (!blobby_content_load()) ESP_LOGE(TAG, "Bundled Field Notes pack is unreadable");
    card_count = blobby_content_count();
    for (unsigned i = 0; i < card_count; ++i)
        if (blobby_content_card(i)->slot == state.last_note) note = i;
    bool battery_ready = bsp_battery_init() == ESP_OK;
    if (!battery_ready) ESP_LOGW(TAG, "Battery indicator unavailable");
    if (bsp_display_init() != ESP_OK || !bsp_lvgl_init()) {
        ESP_LOGE(TAG, "Display initialization failed");
        return;
    }
    keys = xQueueCreate(24, sizeof(blobby_key_t));
    if (!keys || bsp_button_init(on_key, NULL) != ESP_OK) {
        ESP_LOGE(TAG, "Button initialization failed");
        return;
    }
    bsp_display_backlight(state.pet.brightness);
    blobby_sound_enable(!muted);
    if (!clock_known()) open_clock(true);
    battery_soc = battery_ready ? bsp_battery_soc() : -1;
    render();
    int64_t last_input = esp_timer_get_time();
    last_tick = last_input;
    bool wake_press = false, synced = false, dark = night();
    for (;;) {
        blobby_key_t key;
        const TickType_t wait = pdMS_TO_TICKS(animated() && brightness_stage != 2 ? TICK_MS : 1000);
        bool got_key = xQueueReceive(keys, &key, wait) == pdTRUE;
        const int64_t now = esp_timer_get_time();
        unsigned hours = (now - last_tick) / (60 * MINUTE_US);
        bool changed = false;
        if (hours) {
            last_tick += hours * 60 * MINUTE_US;
            if (state.pet.hatched && !state.pet.sleeping) {
                blobby_tick(&state.pet, hours);
                save();
                changed = screen == HOME;
            }
        }
        if (got_key) {
            if (key.event == BSP_BTN_PRESS) {
                suppress_click = false;
                wake_press = brightness_stage == 2;
            }
            last_input = now;
            if (brightness_stage) {
                brightness_stage = 0;
                bsp_display_backlight(state.pet.brightness);
                if (wake_press && screen != READ && screen != TAKEAWAY) changed = true;
            }
            if (!wake_press) changed = process_key(key) || changed;
        } else if (state.pet.timeout && now - last_input >= state.pet.timeout * MINUTE_US && activity == ACT_NONE) {
            if (brightness_stage != 2) {
                bsp_display_backlight(0);
#ifdef CONFIG_BLOBBY_DEV_MODE
                ESP_LOGI("blobby-dev", "Screen off");
#endif
            }
            brightness_stage = 2;
        } else if (!brightness_stage && now - last_input >= 45 * MINUTE_US / 60 && activity == ACT_NONE) {
            bsp_display_backlight(18);
            brightness_stage = 1;
        }
        if (activity != ACT_NONE && now >= act_end) changed = finish() || changed;
        const blobby_net_state_t was = net;
        net = blobby_net_poll();
        if (net != was && (screen == HOME || screen == SETTINGS || screen == WIFI || screen == EXPORT)) changed = true;
        if (night() != dark) {
            dark = !dark;
            changed = changed || screen == HOME || screen == DECOR;
        }
        if (blobby_net_synced() && !synced) {
            synced = true;
            save();
            if (screen == CLOCK && clock_first_run) open_screen(HOME, 0);
            changed = changed || screen == HOME || screen == SETTINGS || screen == WIFI || screen == CLOCK;
        }
        if (changed && brightness_stage != 2) {
            battery_soc = battery_ready ? bsp_battery_soc() : -1;
            render();
        }
        update(now);
    }
}
