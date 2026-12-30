#include "sdkconfig.h"
#include "blobby_sound.h"
#include "bsp_audio.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include <stdatomic.h>

static QueueHandle_t sounds;
static atomic_bool enabled;
static atomic_uint volume = 50;

static void play_task(void *arg)
{
    (void)arg;
    esp_err_t err = bsp_audio_init();
    if (err == ESP_OK) err = bsp_audio_set_format(16000, 16, 1);
    if (err == ESP_OK) bsp_audio_set_volume(35);
    if (err != ESP_OK) ESP_LOGW("blobby-sound", "Sound unavailable: %s", esp_err_to_name(err));
    static const struct { unsigned blocks; unsigned pitches[3]; } cues[] = {
        [SOUND_TICK] = { 2, { 660 } }, [SOUND_OK] = { 5, { 880 } },
        [SOUND_ERROR] = { 5, { 330, 220 } }, [SOUND_REWARD] = { 5, { 523, 659, 1047 } },
        [SOUND_WARM] = { 4, { 392, 523 } }, [SOUND_PAT] = { 4, { 698, 880 } },
        [SOUND_HUG] = { 7, { 392, 494, 587 } }, [SOUND_POKE] = { 3, { 880, 440 } },
        [SOUND_FETCH] = { 4, { 523, 1047, 784 } }, [SOUND_SQUASH] = { 3, { 440, 175 } },
        [SOUND_EAT] = { 3, { 294, 220, 294 } }, [SOUND_BURP] = { 6, { 196, 139, 110 } },
        [SOUND_BATH] = { 4, { 784, 988, 1175 } }, [SOUND_CLEAN] = { 3, { 554, 370, 740 } },
        [SOUND_PATCH] = { 5, { 440, 660, 880 } }, [SOUND_SMILE] = { 4, { 587, 784 } },
    };
    blobby_sound_t cue;
    while (xQueueReceive(sounds, &cue, portMAX_DELAY) == pdTRUE) {
        if (err != ESP_OK || !atomic_load(&enabled)) continue;
        int16_t pcm[160];
        const unsigned blocks = cues[cue].blocks;
        const int peak = (int)atomic_load(&volume) * 12;
        for (unsigned n = 0; n < 3 && cues[cue].pitches[n] && atomic_load(&enabled); ++n) {
            for (unsigned b = 0; b < blocks && atomic_load(&enabled); ++b) {
                for (unsigned i = 0; i < 160; ++i) {
                    unsigned t = b * 160 + i;
                    int amplitude = peak * (int)(blocks * 160 - t) / (int)(blocks * 160);
                    pcm[i] = (t * cues[cue].pitches[n] / 8000) % 2 ? amplitude : -amplitude;
                }
                esp_err_t write = bsp_audio_write(pcm, sizeof(pcm));
                if (write != ESP_OK) {
                    ESP_LOGW("blobby-sound", "Playback failed: %s", esp_err_to_name(write));
                    break;
                }
            }
        }
    }
}

void blobby_sound_enable(bool on)
{
    if (on && !sounds) {
        sounds = xQueueCreate(1, sizeof(blobby_sound_t));
        if (!sounds || xTaskCreate(play_task, "blobby-sound", 3072, NULL, 5, NULL) != pdPASS) {
            if (sounds) vQueueDelete(sounds);
            sounds = NULL;
            ESP_LOGW("blobby-sound", "Cannot start audio worker");
        }
    }
    atomic_store(&enabled, on && sounds);
    if (!on && sounds) xQueueReset(sounds);
}

void blobby_sound_volume(unsigned percent)
{
    atomic_store(&volume, percent);
}

void blobby_sound_play(blobby_sound_t sound)
{
    if (sounds && atomic_load(&enabled)) {
        xQueueOverwrite(sounds, &sound);
#ifdef CONFIG_BLOBBY_DEV_MODE
        ESP_LOGI("blobby-dev", "Sound cue=%d", sound);
#endif
    }
}
