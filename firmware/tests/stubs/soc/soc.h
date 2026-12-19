#pragma once
#include <cstdint>
uint32_t sim_reg_read(uint32_t reg);
#define REG_READ(r) sim_reg_read(r)
