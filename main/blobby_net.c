#include "blobby_net.h"
#include "esp_event.h"
#include "esp_http_server.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_netif_sntp.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "nvs.h"
#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>
#include <time.h>

#define RETRY_LIMIT 5
#define RETRY_AFTER_US (5LL * 60 * 1000 * 1000)
#define SETUP_FOR_US (10LL * 60 * 1000 * 1000)
#define SAVE_GRACE_US (2LL * 1000 * 1000) /* let the browser receive its reply before the hotspot closes */
#define TIME_VALID 1700000000LL

static const char *TAG = "blobby-net";
static volatile blobby_net_state_t s_state;
static volatile bool s_synced, s_saved;
static volatile int s_retries;
static volatile int64_t s_since, s_saved_at;
static bool s_ready, s_sntp;
static httpd_handle_t s_http;
static char s_ssid[33], s_pass[64], s_hotspot[16], s_hotspot_pass[9];
static char s_new_ssid[33], s_new_pass[64], s_new_tz[48];

/* The browser fills tz with a POSIX rule derived from its own timezone, and t with its clock. */
static const char page_html[] =
    "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
    "<title>Blobby Wi-Fi</title><style>body{font:17px system-ui;max-width:22em;margin:2em auto;padding:0 1em;"
    "background:#0f1722;color:#e8f1ff}input,button{display:block;width:100%;box-sizing:border-box;margin:.3em 0 1em;"
    "padding:.6em;font:inherit;border-radius:6px;border:1px solid #34465c}button{background:#ffcc66;border:0}"
    "p{color:#9fb3c8}</style><h1>Blobby Wi-Fi</h1><p>Pick a 2.4 GHz network so Blobby can set its clock. "
    "The moon has a shift to cover.</p><form method=post action=/save onsubmit='z()'><label>Network name"
    "<input name=ssid maxlength=32 required autocapitalize=off></label><label>Password"
    "<input name=password type=password maxlength=63></label><input type=hidden name=tz id=tz>"
    "<input type=hidden name=t id=t><button>Save</button></form><script>"
    "function z(){var y=new Date().getFullYear(),q=9e5,o=function(t){return -new Date(t).getTimezoneOffset()},"
    "f=function(m){m=-m;var s=m<0?'-':'';m=Math.abs(m);return s+Math.floor(m/60)+(m%60?':'+('0'+m%60).slice(-2):'')},"
    "a=o(Date.UTC(y,0,1)),b=o(Date.UTC(y,6,1)),s=Math.min(a,b),d=Math.max(a,b),c=[],r;"
    "for(var t=Date.UTC(y,0,1);a!=b&&t<Date.UTC(y+1,0,1);t+=q)if(o(t)!=o(t-q))c.push(t);"
    "function u(t){var l=new Date(t+o(t-q)*6e4),m=l.getUTCMonth(),n=l.getUTCDate(),"
    "e=new Date(Date.UTC(y,m+1,0)).getUTCDate();return 'M'+(m+1)+'.'+(n+7>e?5:Math.ceil(n/7))+'.'+l.getUTCDay()+"
    "'/'+l.getUTCHours()+(l.getUTCMinutes()?':'+('0'+l.getUTCMinutes()).slice(-2):'')}"
    "if(c.length==2){var on=o(c[0])==d?c[0]:c[1],off=on==c[0]?c[1]:c[0];r='LOC'+f(s)+'DST'+f(d)+','+u(on)+','+u(off)}"
    "else r='LOC'+f(o(Date.now()));"
    "document.getElementById('tz').value=r;document.getElementById('t').value=Math.floor(Date.now()/1e3)}</script>";

static const char done_html[] =
    "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
    "<title>Blobby Wi-Fi</title><body style='font:17px system-ui;max-width:22em;margin:2em auto;padding:0 1em;"
    "background:#0f1722;color:#e8f1ff'><h1>Saved</h1><p>Blobby is joining your network now. "
    "You can switch back to your usual Wi-Fi.</p>";

static void on_sync(struct timeval *tv)
{
    (void)tv;
    s_synced = true;
}

static void on_event(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    (void)arg;
    (void)data;
    if (base == IP_EVENT) {
        s_retries = 0;
        s_state = BLOBBY_NET_ONLINE;
        if (!s_sntp) {
            esp_sntp_config_t cfg = ESP_NETIF_SNTP_DEFAULT_CONFIG("pool.ntp.org");
            cfg.sync_cb = on_sync;
            s_sntp = esp_netif_sntp_init(&cfg) == ESP_OK;
            if (!s_sntp) ESP_LOGE(TAG, "Time sync unavailable");
        }
    } else if (id == WIFI_EVENT_STA_START && s_state == BLOBBY_NET_JOINING) {
        esp_wifi_connect();
    } else if (id == WIFI_EVENT_STA_DISCONNECTED && (s_state == BLOBBY_NET_JOINING || s_state == BLOBBY_NET_ONLINE)) {
        if (++s_retries <= RETRY_LIMIT) {
            s_state = BLOBBY_NET_JOINING;
            esp_wifi_connect();
        } else {
            s_since = esp_timer_get_time();
            s_state = BLOBBY_NET_FAILED;
            ESP_LOGW(TAG, "Cannot join the saved network; retrying later");
        }
    }
}

static bool init(void)
{
    if (s_ready) return true;
    esp_err_t err = esp_netif_init();
    if (err == ESP_OK) {
        err = esp_event_loop_create_default();
        if (err == ESP_ERR_INVALID_STATE) err = ESP_OK;
    }
    if (err == ESP_OK) {
        esp_netif_create_default_wifi_sta();
        esp_netif_create_default_wifi_ap();
        wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
        err = esp_wifi_init(&cfg);
    }
    if (err == ESP_OK) err = esp_wifi_set_storage(WIFI_STORAGE_RAM);
    if (err == ESP_OK) err = esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, on_event, NULL);
    if (err == ESP_OK) err = esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, on_event, NULL);
    if (err != ESP_OK) ESP_LOGE(TAG, "Wi-Fi unavailable: %s", esp_err_to_name(err));
    s_ready = err == ESP_OK;
    return s_ready;
}

static void join(void)
{
    if (!s_ssid[0] || !init()) {
        s_state = BLOBBY_NET_OFF;
        return;
    }
    wifi_config_t cfg = { 0 };
    memcpy(cfg.sta.ssid, s_ssid, strlen(s_ssid));
    memcpy(cfg.sta.password, s_pass, strlen(s_pass));
    s_retries = 0;
    s_state = BLOBBY_NET_JOINING;
    esp_wifi_stop();
    esp_err_t err = esp_wifi_set_mode(WIFI_MODE_STA);
    if (err == ESP_OK) err = esp_wifi_set_config(WIFI_IF_STA, &cfg);
    if (err == ESP_OK) err = esp_wifi_start();
    memset(&cfg, 0, sizeof(cfg));
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Cannot start Wi-Fi: %s", esp_err_to_name(err));
        s_since = esp_timer_get_time();
        s_state = BLOBBY_NET_FAILED;
    }
}

void blobby_net_start(void)
{
    nvs_handle_t h;
    if (nvs_open("wifi", NVS_READONLY, &h) != ESP_OK) return;
    char tz[sizeof(s_new_tz)];
    size_t n = sizeof(tz);
    if (nvs_get_str(h, "tz", tz, &n) == ESP_OK) {
        setenv("TZ", tz, 1);
        tzset();
    }
    n = sizeof(s_ssid);
    if (nvs_get_str(h, "ssid", s_ssid, &n) != ESP_OK) s_ssid[0] = 0;
    n = sizeof(s_pass);
    if (nvs_get_str(h, "password", s_pass, &n) != ESP_OK) s_pass[0] = 0;
    nvs_close(h);
    join();
}

/* Reads one form field and URL-decodes it; false if missing or too long. */
static bool field(const char *body, const char *key, char *out, size_t size)
{
    char raw[200];
    if (httpd_query_key_value(body, key, raw, sizeof(raw)) != ESP_OK) return false;
    size_t n = 0;
    for (const char *p = raw; *p; ++p) {
        char c = *p;
        if (c == '+') {
            c = ' ';
        } else if (c == '%' && isxdigit((unsigned char)p[1]) && isxdigit((unsigned char)p[2])) {
            const char hex[3] = { p[1], p[2], 0 };
            c = (char)strtol(hex, NULL, 16);
            p += 2;
        }
        if (!c || n + 1 >= size) return false;
        out[n++] = c;
    }
    out[n] = 0;
    return true;
}

static bool tz_ok(const char *tz)
{
    const size_t n = strlen(tz);
    if (n < 4) return false;
    for (const char *p = tz; *p; ++p)
        if (!isalnum((unsigned char)*p) && !strchr("<>+-:,./", *p)) return false;
    return true;
}

static esp_err_t on_page(httpd_req_t *req)
{
    return httpd_resp_send(req, page_html, HTTPD_RESP_USE_STRLEN);
}

static esp_err_t on_save(httpd_req_t *req)
{
    char body[512];
    if (req->content_len >= sizeof(body)) return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "Form too long");
    size_t got = 0;
    while (got < req->content_len) {
        const int r = httpd_req_recv(req, body + got, req->content_len - got);
        if (r == HTTPD_SOCK_ERR_TIMEOUT) continue;
        if (r <= 0) return ESP_FAIL;
        got += (size_t)r;
    }
    body[got] = 0;
    char ssid[sizeof(s_new_ssid)], pass[sizeof(s_new_pass)], tz[sizeof(s_new_tz)], t[16];
    const bool ok = field(body, "ssid", ssid, sizeof(ssid)) && field(body, "password", pass, sizeof(pass)) && ssid[0] &&
                    (!pass[0] || strlen(pass) >= 8);
    if (!field(body, "tz", tz, sizeof(tz)) || !tz_ok(tz)) tz[0] = 0;
    char *end = t;
    const long long now = field(body, "t", t, sizeof(t)) ? strtoll(t, &end, 10) : 0;
    memset(body, 0, sizeof(body));
    if (!ok) {
        memset(pass, 0, sizeof(pass));
        return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "Check the network name and the password (8+ characters).");
    }
    if (now >= TIME_VALID && !*end) settimeofday(&(struct timeval){ .tv_sec = (time_t)now }, NULL);
    if (!s_saved) {
        memcpy(s_new_ssid, ssid, sizeof(ssid));
        memcpy(s_new_pass, pass, sizeof(pass));
        memcpy(s_new_tz, tz, sizeof(tz));
        s_saved_at = esp_timer_get_time();
        s_saved = true;
    }
    memset(pass, 0, sizeof(pass));
    return httpd_resp_send(req, done_html, HTTPD_RESP_USE_STRLEN);
}

static void close_setup(void)
{
    if (s_http) httpd_stop(s_http);
    s_http = NULL;
    esp_wifi_stop();
}

static esp_err_t on_download(httpd_req_t *req)
{
    httpd_resp_set_type(req, "application/json");
    httpd_resp_set_hdr(req, "Content-Disposition", "attachment; filename=\"blobby-save.json\"");
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");
    return httpd_resp_send(req, req->user_ctx, HTTPD_RESP_USE_STRLEN);
}

static bool open_hotspot(const char *json, const char **hotspot, const char **password)
{
    if (s_state != BLOBBY_NET_SETUP) {
        if (!init()) return false;
        snprintf(s_hotspot, sizeof(s_hotspot), "Blobby-%04X", (unsigned)(esp_random() & 0xffff));
        for (int i = 0; i < 8; ++i) s_hotspot_pass[i] = (char)('0' + esp_random() % 10);
        s_hotspot_pass[8] = 0;
        wifi_config_t cfg = { .ap = { .channel = 6, .max_connection = 2, .authmode = WIFI_AUTH_WPA2_PSK } };
        cfg.ap.ssid_len = (uint8_t)strlen(s_hotspot);
        memcpy(cfg.ap.ssid, s_hotspot, cfg.ap.ssid_len);
        memcpy(cfg.ap.password, s_hotspot_pass, 8);
        s_state = BLOBBY_NET_SETUP;
        s_saved = false;
        esp_wifi_stop();
        esp_err_t err = esp_wifi_set_mode(WIFI_MODE_AP);
        if (err == ESP_OK) err = esp_wifi_set_config(WIFI_IF_AP, &cfg);
        if (err == ESP_OK) err = esp_wifi_start();
        if (err == ESP_OK) {
            httpd_config_t http = HTTPD_DEFAULT_CONFIG();
            err = httpd_start(&s_http, &http);
        }
        if (err == ESP_OK) {
            const httpd_uri_t get = { .uri = "/", .method = HTTP_GET,
                .handler = json ? on_download : on_page, .user_ctx = (void *)json };
            const httpd_uri_t post = { .uri = "/save", .method = HTTP_POST, .handler = on_save };
            err = httpd_register_uri_handler(s_http, &get);
            if (err == ESP_OK && !json) err = httpd_register_uri_handler(s_http, &post);
        }
        if (err != ESP_OK) {
            ESP_LOGE(TAG, "Cannot open the setup hotspot: %s", esp_err_to_name(err));
            close_setup();
            s_state = BLOBBY_NET_OFF;
            join();
            return false;
        }
        s_since = esp_timer_get_time();
    }
    *hotspot = s_hotspot;
    *password = s_hotspot_pass;
    return true;
}

bool blobby_net_setup(const char **hotspot, const char **password)
{
    return open_hotspot(NULL, hotspot, password);
}

bool blobby_net_export(const char *json, const char **hotspot, const char **password)
{
    return open_hotspot(json, hotspot, password);
}

void blobby_net_cancel_setup(void)
{
    if (s_state != BLOBBY_NET_SETUP) return;
    close_setup();
    s_state = BLOBBY_NET_OFF;
    join();
}

static void store(void)
{
    memcpy(s_ssid, s_new_ssid, sizeof(s_ssid));
    memcpy(s_pass, s_new_pass, sizeof(s_pass));
    memset(s_new_pass, 0, sizeof(s_new_pass));
    if (s_new_tz[0]) {
        setenv("TZ", s_new_tz, 1);
        tzset();
    }
    nvs_handle_t h;
    esp_err_t err = nvs_open("wifi", NVS_READWRITE, &h);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Cannot save Wi-Fi settings: %s", esp_err_to_name(err));
        return;
    }
    err = nvs_set_str(h, "ssid", s_ssid);
    if (err == ESP_OK) err = nvs_set_str(h, "password", s_pass);
    if (err == ESP_OK && s_new_tz[0]) err = nvs_set_str(h, "tz", s_new_tz);
    if (err == ESP_OK) err = nvs_commit(h);
    nvs_close(h);
    if (err != ESP_OK) ESP_LOGE(TAG, "Cannot save Wi-Fi settings: %s", esp_err_to_name(err));
}

void blobby_net_forget(void)
{
    if (s_state == BLOBBY_NET_SETUP) return;
    s_state = BLOBBY_NET_OFF;
    if (s_ready) esp_wifi_stop();
    s_ssid[0] = 0;
    memset(s_pass, 0, sizeof(s_pass));
    nvs_handle_t h;
    esp_err_t err = nvs_open("wifi", NVS_READWRITE, &h);
    if (err == ESP_OK) {
        nvs_erase_key(h, "ssid");
        nvs_erase_key(h, "password");
        err = nvs_commit(h);
        nvs_close(h);
    }
    if (err != ESP_OK) ESP_LOGE(TAG, "Cannot clear Wi-Fi settings: %s", esp_err_to_name(err));
}

blobby_net_state_t blobby_net_poll(void)
{
    const int64_t now = esp_timer_get_time();
    if (s_state == BLOBBY_NET_SETUP) {
        if (s_saved && now - s_saved_at >= SAVE_GRACE_US) {
            close_setup();
            store();
            s_saved = false;
            join();
        } else if (!s_saved && now - s_since >= SETUP_FOR_US) {
            blobby_net_cancel_setup();
        }
    } else if (s_state == BLOBBY_NET_FAILED && s_ssid[0] && now - s_since >= RETRY_AFTER_US) {
        join();
    }
    return s_state;
}

const char *blobby_net_ssid(void)
{
    return s_ssid;
}

bool blobby_net_synced(void)
{
    return s_synced;
}
