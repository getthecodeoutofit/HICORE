// Runs one sketch in the simulated world. Build with -DSKETCH='"path/to/sketch.ino"' -DBOARD_UNO or -DBOARD_ESP32.
#include <sys/time.h>
#include <time.h>
#include <fstream>
#include <iostream>
#include <algorithm>
#include <sstream>
#include "Arduino.h"
time_t sim_time(time_t *t);
int sim_settimeofday(const struct timeval *tv, const void *tz);
int sim_gettimeofday(struct timeval *tv, void *tz);
void simAdvanceUs(uint64_t dus);
extern int SIM_PIN_FLOW, SIM_PIN_TRIG, SIM_PIN_ECHO, SIM_PIN_PUMP, SIM_PIN_LDR;
extern bool SIM_ESP32;
extern std::vector<std::string> simTasks;
#define time(x) sim_time(x)
#define settimeofday sim_settimeofday
#define gettimeofday sim_gettimeofday
#include SKETCH

// Scenario from argv: seconds=N, cmd@T=text, set@T=key:value, canin=file, canout=file, jsonl=file, log=file
int main(int argc, char **argv) {
#ifdef BOARD_ESP32
  SIM_ESP32 = true; SIM_PIN_FLOW = 27; SIM_PIN_TRIG = 26; SIM_PIN_ECHO = 25; SIM_PIN_PUMP = 23; SIM_PIN_LDR = 34;
#else
  SIM_ESP32 = false; SIM_PIN_FLOW = 3; SIM_PIN_TRIG = 5; SIM_PIN_ECHO = 6; SIM_PIN_PUMP = 9; SIM_PIN_LDR = A0;
#endif
  double seconds = 30; std::string canin, canout, jsonl = "frames.jsonl", logf = "serial.log";
  struct Ev { uint64_t t_ms; std::string kind, val; };
  std::vector<Ev> evs;
  for (int i = 1; i < argc; i++) {
    std::string a = argv[i];
    auto eq = a.find('='); std::string k = a.substr(0, eq), v = eq == std::string::npos ? "" : a.substr(eq + 1);
    if (k == "seconds") seconds = atof(v.c_str());
    else if (k == "canin") canin = v; else if (k == "canout") canout = v; else if (k == "jsonl") jsonl = v; else if (k == "log") logf = v;
    else if (k.rfind("cmd@", 0) == 0 || k.rfind("set@", 0) == 0) evs.push_back({(uint64_t)(atof(k.substr(4).c_str()) * 1000), k.substr(0, 3), v});
  }
  if (!canin.empty()) { std::ifstream f(canin); uint32_t t, id, dlc; while (f >> t >> id >> dlc) { SimCanFrame c; c.t_ms = t; c.id = id; c.dlc = (uint8_t)dlc; for (int j = 0; j < 8; j++) { int b; f >> b; c.d[j] = (uint8_t)b; } sim.canInbox.push_back(c); } }
  auto applySet = [](const std::string &val) {
    auto c = val.find(':'); std::string k = val.substr(0, c); double x = atof(val.substr(c + 1).c_str());
    if (k == "adxl") sim.adxlPresent = x; else if (k == "temp") sim.tempPresent = x; else if (k == "sonar") sim.sonarPresent = x;
    else if (k == "ldr") sim.ldrConnected = x; else if (k == "flow") sim.flowPresent = x; else if (k == "water") sim.waterInPump = x;
    else if (k == "ldrfrac") sim.ldrFrac = x; else if (k == "ldrnoise") sim.ldrNoise = x; else if (k == "vib") sim.vibVelRmsMmS = x;
    else if (k == "dist") sim.sonarMm = x; else if (k == "tempc") sim.tempC = x; else if (k == "lpm") sim.flowLpm = x;
    else if (k == "can") sim.canShieldPresent = x;
  };
  for (auto &e : evs) if (e.kind == "set" && e.t_ms == 0) applySet(e.val);      // wiring as it is at power-up
  setup();
  std::cerr << "tasks created: " << simTasks.size() << "\n";
  uint64_t endUs = (uint64_t)(seconds * 1e6);
  size_t ei = 0;
  std::sort(evs.begin(), evs.end(), [](const Ev &a, const Ev &b) { return a.t_ms < b.t_ms; });
  while (sim.us < endUs) {
    while (ei < evs.size() && evs[ei].t_ms <= millis()) {
      const Ev &e = evs[ei++];
      if (e.kind == "cmd") { std::string v = e.val; size_t p; while ((p = v.find("NOW")) != std::string::npos) { uint64_t ms = 1797400000000ULL + millis(); v.replace(p, 3, std::to_string(ms)); } for (char c : v) sim.serialIn.push_back(c == '_' ? ' ' : c); sim.serialIn.push_back('\n'); }
      else applySet(e.val);
    }
    loop();
    simAdvanceUs(250);
  }
  std::ofstream lf(logf); lf << sim.serialOut;
  std::ofstream jf(jsonl);
  std::istringstream ss(sim.serialOut); std::string line; int n = 0;
  while (std::getline(ss, line)) if (line.rfind("@HICORE ", 0) == 0) { jf << line.substr(8) << "\n"; n++; }
  if (!canout.empty()) { std::ofstream cf(canout); for (auto &c : sim.canSent) { cf << c.t_ms << " " << c.id << " " << (int)c.dlc; for (int j = 0; j < 8; j++) cf << " " << (int)c.d[j]; cf << "\n"; } }
  std::cerr << "frames out: " << n << ", CAN frames sent: " << sim.canSent.size() << ", pump " << sim.pumpPct << " %\n";
  return 0;
}
