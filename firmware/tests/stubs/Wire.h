// I2C with a simulated ADXL345 at 0x53. Not part of the firmware.
#pragma once
#include "Arduino.h"
class TwoWire {
 public:
  bool begin() { return true; }
  bool begin(int, int, uint32_t = 0) { return true; }
  void setClock(uint32_t) {}
  void beginTransmission(uint8_t a) { addr_ = a; tx_.clear(); }
  void beginTransmission(int a) { beginTransmission((uint8_t)a); }
  size_t write(uint8_t b) { tx_.push_back(b); return 1; }
  uint8_t endTransmission(bool stop = true);
  uint8_t requestFrom(int addr, int n);
  int available() { return (int)(rx_.size() - rxi_); }
  int read() { return rxi_ < rx_.size() ? rx_[rxi_++] : -1; }
 private:
  uint8_t addr_ = 0; std::vector<uint8_t> tx_, rx_; size_t rxi_ = 0; uint8_t reg_ = 0;
};
extern TwoWire Wire;
