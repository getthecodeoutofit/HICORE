// Simulated world for host tests: time, pins, sensors. Not part of the firmware.
#pragma once
#include <cstdint>
#include <cmath>
#include <vector>
#include <map>
#include <string>
#include <deque>
struct SimCanFrame { uint32_t t_ms; uint32_t id; uint8_t dlc; uint8_t d[8]; };
struct Sim {
  uint64_t us = 0;                  // simulated time
  // sensors
  bool adxlPresent = true; double vibFreqHz = 50, vibVelRmsMmS = 1.5; double gravityZ = 9806.65;
  bool tempPresent = true; double tempC = 27.5;
  bool sonarPresent = true; double sonarMm = 41.0;
  bool ldrConnected = true; double ldrFrac = 0.62; double ldrNoise = 0.003;   // fraction of full scale
  bool flowPresent = true; double flowLpm = 4.2; bool waterInPump = true;
  bool canShieldPresent = true;
  // outputs
  std::map<int, int> analogOut; std::map<int, int> pinMode_; std::map<int, int> digitalOut;
  std::vector<SimCanFrame> canSent;
  std::deque<SimCanFrame> canInbox;  // frames the ESP32 Build A will receive
  std::string serialOut;
  std::deque<char> serialIn;
  double pumpPct = 0;
  int64_t clockOffsetMs = 0; bool clockSet = false;   // simulated wall clock
};
extern Sim sim;
