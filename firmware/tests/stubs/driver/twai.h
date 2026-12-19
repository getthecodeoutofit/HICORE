// Simulated ESP-IDF TWAI driver: receive pops frames from sim.canInbox. Not part of the firmware.
#pragma once
#include "Arduino.h"
typedef int esp_err_t;
#define ESP_OK 0
#define ESP_ERR_TIMEOUT 0x107
typedef int gpio_num_t;
typedef uint32_t TickType_t;
#ifndef pdMS_TO_TICKS
#define pdMS_TO_TICKS(ms) ((TickType_t)(ms))
#endif
typedef enum { TWAI_MODE_NORMAL, TWAI_MODE_NO_ACK, TWAI_MODE_LISTEN_ONLY } twai_mode_t;
typedef enum { TWAI_STATE_STOPPED, TWAI_STATE_RUNNING, TWAI_STATE_BUS_OFF, TWAI_STATE_RECOVERING } twai_state_t;
typedef struct { twai_mode_t mode; gpio_num_t tx_io, rx_io, clkout_io, bus_off_io; uint32_t tx_queue_len, rx_queue_len, alerts_enabled, clkout_divider; int intr_flags; } twai_general_config_t;
typedef struct { uint32_t brp, tseg_1, tseg_2, sjw; bool triple_sampling; } twai_timing_config_t;
typedef struct { uint32_t acceptance_code, acceptance_mask; bool single_filter; } twai_filter_config_t;
typedef struct { union { struct { uint32_t extd : 1, rtr : 1, ss : 1, self : 1, dlc_non_comp : 1, reserved : 27; }; uint32_t flags; }; uint32_t identifier; uint8_t data_length_code; uint8_t data[8]; } twai_message_t;
typedef struct { twai_state_t state; uint32_t msgs_to_tx, msgs_to_rx, tx_error_counter, rx_error_counter; } twai_status_info_t;
#define TWAI_GENERAL_CONFIG_DEFAULT(tx, rx, op) { op, tx, rx, -1, -1, 5, 5, 0, 0, 0 }
#define TWAI_TIMING_CONFIG_250KBITS() { 16, 15, 4, 3, false }
esp_err_t twai_driver_install(const twai_general_config_t *, const twai_timing_config_t *, const twai_filter_config_t *);
esp_err_t twai_start();
esp_err_t twai_receive(twai_message_t *m, TickType_t wait);
esp_err_t twai_get_status_info(twai_status_info_t *s);
esp_err_t twai_initiate_recovery();
extern twai_filter_config_t sim_twai_filter;
