#pragma once
#include <cstdint>
typedef uint32_t canid_t;
struct can_frame { canid_t can_id; uint8_t can_dlc; uint8_t data[8] __attribute__((aligned(8))); };
