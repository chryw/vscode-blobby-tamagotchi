idf_component_register(
    SRCS "blobby_app.c" "blobby_art.c" "blobby_net.c" "blobby_pet.c" "blobby_sprites.c" "blobby_room.c"
         "blobby_content.c" "blobby_sound.c" "blobby_save_export.c"
         "blobby_font_16.c" "blobby_font_20.c" "blobby_font_32.c"
    INCLUDE_DIRS "."
    EMBED_TXTFILES "field-notes.json"
    REQUIRES bsp esp_event esp_http_server esp_netif esp_timer esp_wifi json nvs_flash
)
