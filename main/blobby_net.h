#pragma once

#include <stdbool.h>

typedef enum {
    BLOBBY_NET_OFF,     /* no saved network */
    BLOBBY_NET_SETUP,   /* setup hotspot and page are open */
    BLOBBY_NET_JOINING,
    BLOBBY_NET_ONLINE,
    BLOBBY_NET_FAILED,  /* gave up for now; retried later */
} blobby_net_state_t;

/* Applies the saved timezone and joins the saved network, if any. Needs NVS initialized. */
void blobby_net_start(void);
/* Opens the setup hotspot. Fills its name and password for the screen. */
bool blobby_net_setup(const char **hotspot, const char **password);
bool blobby_net_export(const char *json, const char **hotspot, const char **password);
void blobby_net_cancel_setup(void);
void blobby_net_forget(void);
/* Runs deferred work from the app loop and returns the current state. */
blobby_net_state_t blobby_net_poll(void);
const char *blobby_net_ssid(void);
bool blobby_net_synced(void);
