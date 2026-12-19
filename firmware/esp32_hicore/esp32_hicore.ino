// HICORE unit on an ESP32 DevKit, the regular Arduino way: one loop that visits every job in turn.
//
// Works on both boards you have (30-pin micro-USB DOIT DevKit and 38-pin Type-C DevKitC): in the Arduino IDE pick
// Tools > Board > "ESP32 Dev Module". Build A or B is chosen in config.h. Read firmware/README.md for wiring.
//
// Libraries (Library Manager): "OneWire" and "DallasTemperature" (Build B), "PubSubClient" (only if UPLINK_MQTT).
// Serial monitor: 115200 baud, line ending "Newline". Type help.
//
// How one loop shares the time: nothing here waits for long, so each pass takes well under a millisecond and every
// job gets its turn often enough. The weak spots, which the FreeRTOS version (esp32_hicore_rtos) removes:
//   - a Wi-Fi/MQTT connect (only with UPLINK_MQTT) blocks for 1-3 s, and sampling pauses meanwhile;
//   - timing is "at least every 10 ms", not "exactly every 10 ms".
#include "hicore_unit.h"

void setup() { unit::begin(); }

void loop() {
  static uint32_t t1s = 0;
  static unit::Frame frame;
  static char json[2304];
  uint32_t now = millis();

#if RIG_BUILD == 'B'
  static uint32_t t10 = 0, t100 = 0, t200 = 0;
  unit::vibPoll(now);                                   // accelerometer FIFO: holds 40 ms of samples at 800 Hz
  if (now - t10 >= 10) { t10 = now; unit::ldrSample(); }            // light, 100 samples a second
  if (now - t200 >= 200) { t200 = now; unit::sonarPing(); }         // ultrasonic, 5 pings a second
  if (now - t100 >= 100) { t100 += 100; if (now - t100 > 1000) t100 = now; unit::tick100(now); }   // flow, pump
  if (now - t1s >= 1000) {
    t1s += 1000; if (now - t1s > 5000) t1s = now;
    unit::light1s(now); unit::slow1s(now); unit::hours1s();
  }
#else
  unit::canPoll(0);                                     // take whatever CAN frames have arrived, don't wait
  if (now - t1s >= 1000) { t1s += 1000; if (now - t1s > 5000) t1s = now; unit::hours1s(); }
#endif

  if (unit::windowDue()) {                              // every 10 s on the wall clock
    unit::closeWindow(frame);
    if (unit::frameToJson(frame, json, sizeof json) > 0) unit::sendFrame(json, frame);
  }
  unit::uplinkService();
  unit::serialService();
  unit::ledTick(now);
}
