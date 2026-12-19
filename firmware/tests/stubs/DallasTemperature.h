// Simulated DS18B20. Not part of the firmware.
#pragma once
#include "OneWire.h"
#define DEVICE_DISCONNECTED_C -127
class DallasTemperature {
 public:
  explicit DallasTemperature(OneWire *) {}
  void begin() {}
  uint8_t getDeviceCount() { return sim.tempPresent ? 1 : 0; }
  bool setResolution(uint8_t) { return true; }
  void setWaitForConversion(bool) {}
  void requestTemperatures() { firstRead_ = firstRead_; }
  float getTempCByIndex(uint8_t) { if (!sim.tempPresent) return DEVICE_DISCONNECTED_C; if (firstRead_) { firstRead_ = false; return 85.0f; } return (float)sim.tempC; }
 private:
  bool firstRead_ = true;
};
