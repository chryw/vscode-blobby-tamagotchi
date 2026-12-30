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

static void play_task(void *arg)
{
    (void)arg;
    esp_err_t err = bsp_audio_init();
    if (err == ESP_OK) err = bsp_audio_set_format(16000, 16, 1);
    if (err == ESP_OK) bsp_audio_set_volume(35);
    if (err != ESP_OK) ESP_LOGW("blobby-sound", "Sound unavailable: %s", esp_err_to_name(err));
    static const unsigned pitches[][3] = {
        [SOUND_TICK] = { 660 }, [SOUND_OK] = { 880 }, [SOUND_CARE] = { 523, 784 },
        [SOUND_ERROR] = { 330, 220 }, [SOUND_REWARD] = { 523, 659, 1047 },
    };
    blobby_sound_t cue;
    while (xQueueReceive(sounds, &cue, portMAX_DELAY) == pdTRUE) {
        if (err != ESP_OK || !atomic_load(&enabled)) continue;
        int16_t pcm[160];
        const unsigned blocks = cue == SOUND_TICK ? 2 : 5;
        for (unsigned n = 0; n < 3 && pitches[cue][n] && atomic_load(&enabled); ++n) {
            for (unsigned b = 0; b < blocks && atomic_load(&enabled); ++b) {
                for (unsigned i = 0; i < 160; ++i) {
                    unsigned t = b * 160 + i;
                    int amplitude = 1200 * (int)(blocks * 160 - t) / (int)(blocks * 160);
                    pcm[i] = (t * pitches[cue][n] / 8000) % 2 ? amplitude : -amplitude;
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

void blobby_sound_play(blobby_sound_t sound)
{
    if (sounds && atomic_load(&enabled)) {
        xQueueOverwrite(sounds, &sound);
#ifdef CONFIG_BLOBBY_DEV_MODE
        ESP_LOGI("blobby-dev", "Sound cue=%d", sound);
#endif
    }
}
