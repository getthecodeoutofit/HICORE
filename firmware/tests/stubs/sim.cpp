// The simulated world behind the stubs: time, interrupts, ADXL345, flow sensor, ultrasonic echo, light, pump.
#include "Arduino.h"
#include "Wire.h"
#include "SPI.h"
#include "esp_timer.h"
#include "soc/soc.h"
#include "soc/gpio_reg.h"
#include "driver/twai.h"
#include <sys/time.h>
#include <random>
Sim sim;
HardwareSerial Serial;
TwoWire Wire;
SPIClass SPI;
EspClass ESP;
twai_filter_config_t sim_twai_filter;
static std::mt19937 rng(42);
static double noise(double sd) { std::normal_distribution<double> n(0, sd); return n(rng); }

// ---------------------------------------------------------------- interrupts and pins
struct Isr { void (*fn)(); int mode; };
static std::map<int, Isr> isrs;
static std::map<int, int> level;           // simulated input levels
int SIM_PIN_FLOW = 3, SIM_PIN_TRIG = 15, SIM_PIN_ECHO = 16, SIM_PIN_PUMP = 9, SIM_PIN_LDR = 14;
bool SIM_ESP32 = false;
void attachInterrupt(int irq, void (*fn)(), int mode) { isrs[irq] = {fn, mode}; }
void noInterrupts() {}
void interrupts() {}
static void setLevel(int pin, int v) {
  int old = level.count(pin) ? level[pin] : 0;
  level[pin] = v;
  auto it = isrs.find(pin);
  if (it == isrs.end() || old == v) return;
  int m = it->second.mode;
  if (m == CHANGE || (m == RISING && v) || (m == FALLING && !v)) it->second.fn();
}

// ---------------------------------------------------------------- scheduled events (flow pulses, echo edges)
static uint64_t nextFlowEdgeUs = 0; static int flowLevel = 1;
static int64_t echoRiseAt = -1, echoFallAt = -1;
static double pumpMinPct = 45;
static double flowHz() {
  return (sim.flowPresent && sim.waterInPump && sim.pumpPct >= pumpMinPct) ? 7.5 * sim.flowLpm * sim.pumpPct / 100.0 : 0;
}
static void advanceTo(uint64_t t) {
  for (;;) {
    double hz = flowHz();
    if (hz <= 0) nextFlowEdgeUs = 0;
    else if (nextFlowEdgeUs == 0) nextFlowEdgeUs = sim.us + (uint64_t)(5e5 / hz);
    uint64_t ev = UINT64_MAX; int which = 0;
    if (nextFlowEdgeUs && nextFlowEdgeUs <= t) { ev = nextFlowEdgeUs; which = 1; }
    if (echoRiseAt >= 0 && (uint64_t)echoRiseAt <= t && (uint64_t)echoRiseAt < ev) { ev = (uint64_t)echoRiseAt; which = 2; }
    if (echoRiseAt < 0 && echoFallAt >= 0 && (uint64_t)echoFallAt <= t && (uint64_t)echoFallAt < ev) { ev = (uint64_t)echoFallAt; which = 3; }
    if (!which) { sim.us = t; return; }
    sim.us = ev;
    if (which == 1) { flowLevel = !flowLevel; setLevel(SIM_PIN_FLOW, flowLevel); nextFlowEdgeUs = ev + (uint64_t)(5e5 / hz); }
    else if (which == 2) { echoRiseAt = -1; setLevel(SIM_PIN_ECHO, 1); }
    else { echoFallAt = -1; setLevel(SIM_PIN_ECHO, 0); }
  }
}
void simAdvanceUs(uint64_t dus) { advanceTo(sim.us + dus); }
uint32_t millis() { return (uint32_t)(sim.us / 1000); }
uint32_t micros() { return (uint32_t)sim.us; }
int64_t esp_timer_get_time() { return (int64_t)sim.us; }
void delay(uint32_t ms) { simAdvanceUs((uint64_t)ms * 1000); }
void delayMicroseconds(uint32_t us) { simAdvanceUs(us); }
void pinMode(uint8_t p, uint8_t m) { sim.pinMode_[p] = m; }
void digitalWrite(uint8_t p, uint8_t v) {
  int old = sim.digitalOut.count(p) ? sim.digitalOut[p] : 0;
  sim.digitalOut[p] = v;
  if (SIM_ESP32 && p == SIM_PIN_TRIG && old == 1 && v == 0 && sim.sonarPresent) {     // trigger falling edge: echo follows
    echoRiseAt = (int64_t)sim.us + 450;
    echoFallAt = echoRiseAt + (int64_t)(sim.sonarMm / 0.1715 * (1.0 + noise(0.002)));
  }
}
int digitalRead(uint8_t p) { return level.count(p) ? level[p] : 0; }
uint32_t sim_reg_read(uint32_t reg) { return reg == GPIO_IN_REG ? (digitalRead((uint8_t)SIM_PIN_ECHO) ? (1UL << SIM_PIN_ECHO) : 0) : 0; }
unsigned long pulseIn(uint8_t p, uint8_t, unsigned long timeout) {      // Uno: blocking echo measurement
  (void)p;
  if (!sim.sonarPresent) { simAdvanceUs(timeout); return 0; }
  unsigned long us = (unsigned long)(sim.sonarMm / 0.1715 * (1.0 + noise(0.002)));
  simAdvanceUs(us + 450);
  return us;
}
int analogRead(uint8_t p) {                       // Uno 10-bit
  if (p != SIM_PIN_LDR) return 0;
  bool pulled = sim.pinMode_.count(p) && sim.pinMode_[p] == INPUT_PULLUP;
  if (!sim.ldrConnected) return pulled ? 1023 : 300 + (int)(rng() % 400);
  double v = sim.ldrFrac + noise(sim.ldrNoise);
  if (pulled) v = v + (1 - v) * 0.15;             // a connected divider barely moves with the pull-up on
  int r = (int)lround(v * 1023); return r < 0 ? 0 : r > 1023 ? 1023 : r;
}
uint32_t analogReadMilliVolts(uint8_t p) {        // ESP32
  if (p != SIM_PIN_LDR) return 0;
  if (!sim.ldrConnected) return rng() % 3300;
  double v = sim.ldrFrac + noise(sim.ldrNoise);
  return (uint32_t)(v < 0 ? 0 : v * 3300);
}
void analogWrite(uint8_t p, int v) { sim.analogOut[p] = v; if (p == SIM_PIN_PUMP) sim.pumpPct = v / 2.55; }
static std::map<int, int> chToPin; static std::map<int, int> bitsOf;
bool ledcAttach(uint8_t pin, uint32_t, uint8_t bits) { bitsOf[pin] = bits; return true; }
bool ledcWrite(uint8_t pinOrCh, uint32_t duty) {
  int pin = chToPin.count(pinOrCh) && ESP_ARDUINO_VERSION_MAJOR < 3 ? chToPin[pinOrCh] : pinOrCh;
  int bits = bitsOf.count(pin) ? bitsOf[pin] : 8;
  sim.analogOut[pin] = (int)duty;
  if (pin == SIM_PIN_PUMP) sim.pumpPct = 100.0 * duty / ((1 << bits) - 1);
  return true;
}
uint32_t ledcSetup(uint8_t ch, uint32_t, uint8_t bits) { bitsOf[1000 + ch] = bits; return 1; }
void ledcAttachPin(uint8_t pin, uint8_t ch) { chToPin[ch] = pin; bitsOf[pin] = bitsOf[1000 + ch]; }

// ---------------------------------------------------------------- ADXL345 on I2C
static uint8_t regs[64]; static uint64_t produced0 = 0, consumed = 0; static bool measuring = false;
static int rateHz() { switch (regs[0x2C] & 0x0F) { case 0x0D: return 800; case 0x0C: return 400; case 0x0B: return 200; default: return 100; } }
static uint64_t produced() { return measuring ? (sim.us * (uint64_t)rateHz()) / 1000000ULL - produced0 : 0; }
static int fifoEntries() { uint64_t p = produced(); if (p - consumed > 32) consumed = p - 32; return (int)(p - consumed); }
uint8_t TwoWire::endTransmission(bool) {
  if (addr_ != 0x53 || !sim.adxlPresent) return 2;            // NACK
  if (!tx_.empty()) reg_ = tx_[0];
  if (tx_.size() >= 2) {
    regs[reg_] = tx_[1];
    if (reg_ == 0x2D) { bool m = tx_[1] & 0x08; if (m && !measuring) { produced0 = (sim.us * (uint64_t)rateHz()) / 1000000ULL; consumed = 0; } measuring = m; }
  }
  return 0;
}
uint8_t TwoWire::requestFrom(int addr, int n) {
  rx_.clear(); rxi_ = 0;
  if (addr != 0x53 || !sim.adxlPresent) return 0;
  if (reg_ == 0x00 && n == 1) rx_.push_back(0xE5);
  else if (reg_ == 0x39 && n == 1) rx_.push_back((uint8_t)fifoEntries());
  else if (reg_ == 0x32 && n == 6) {
    if (fifoEntries() > 0) consumed++;
    double t = (double)(produced0 + consumed) / rateHz();
    double w = 2 * M_PI * sim.vibFreqHz, amp = sim.vibVelRmsMmS * std::sqrt(2.0);
    double ax = amp * w * std::cos(w * t) + noise(4), ay = noise(4), az = sim.gravityZ + noise(4);   // mm/s^2
    int16_t v[3] = {(int16_t)lround(ax / 38.2459), (int16_t)lround(ay / 38.2459), (int16_t)lround(az / 38.2459)};
    for (int i = 0; i < 3; i++) { rx_.push_back((uint8_t)(v[i] & 0xFF)); rx_.push_back((uint8_t)((uint16_t)v[i] >> 8)); }
  } else for (int i = 0; i < n; i++) rx_.push_back(regs[(reg_ + i) & 63]);
  return (uint8_t)rx_.size();
}

// ---------------------------------------------------------------- TWAI (ESP32 CAN controller)
esp_err_t twai_driver_install(const twai_general_config_t *, const twai_timing_config_t *, const twai_filter_config_t *f) { sim_twai_filter = *f; return ESP_OK; }
esp_err_t twai_start() { return ESP_OK; }
esp_err_t twai_receive(twai_message_t *m, TickType_t) {
  while (!sim.canInbox.empty() && sim.canInbox.front().t_ms <= millis()) {
    SimCanFrame f = sim.canInbox.front(); sim.canInbox.pop_front();
    uint32_t code = sim_twai_filter.acceptance_code, mask = sim_twai_filter.acceptance_mask;
    if (((f.id << 21) ^ code) & ~mask) continue;                       // the hardware filter drops it
    memset(m, 0, sizeof *m); m->identifier = f.id; m->data_length_code = f.dlc; memcpy(m->data, f.d, 8);
    return ESP_OK;
  }
  return ESP_ERR_TIMEOUT;
}
esp_err_t twai_get_status_info(twai_status_info_t *s) { s->state = TWAI_STATE_RUNNING; return ESP_OK; }
esp_err_t twai_initiate_recovery() { return ESP_OK; }

// ---------------------------------------------------------------- wall clock
time_t sim_time(time_t *t) { time_t v = (time_t)((sim.clockSet ? sim.clockOffsetMs + (int64_t)millis() : (int64_t)millis()) / 1000); if (t) *t = v; return v; }
int sim_settimeofday(const struct timeval *tv, const void *) { sim.clockOffsetMs = (int64_t)tv->tv_sec * 1000 + tv->tv_usec / 1000 - (int64_t)millis(); sim.clockSet = true; return 0; }
int sim_gettimeofday(struct timeval *tv, void *) { int64_t ms = sim.clockSet ? sim.clockOffsetMs + (int64_t)millis() : (int64_t)millis(); tv->tv_sec = ms / 1000; tv->tv_usec = (ms % 1000) * 1000; return 0; }

// ---- FreeRTOS stand-ins: enough to run setup() of the FreeRTOS sketch (tasks are recorded, not run) ----
#include <vector>
#include <deque>
struct SimQ { size_t size, len; std::deque<std::vector<uint8_t>> items; };
std::vector<std::string> simTasks;
SemaphoreHandle_t xSemaphoreCreateMutex() { return new int(0); }
BaseType_t xSemaphoreTake(SemaphoreHandle_t, TickType_t) { return pdTRUE; }
BaseType_t xSemaphoreGive(SemaphoreHandle_t) { return pdTRUE; }
QueueHandle_t xQueueCreate(UBaseType_t len, UBaseType_t size) { return new SimQ{size, len, {}}; }
BaseType_t xQueueSend(QueueHandle_t q, const void *p, TickType_t) { auto *s = (SimQ *)q; if (s->items.size() >= s->len) return pdFALSE; s->items.emplace_back((const uint8_t *)p, (const uint8_t *)p + s->size); return pdTRUE; }
BaseType_t xQueueReceive(QueueHandle_t q, void *p, TickType_t) { auto *s = (SimQ *)q; if (s->items.empty()) return pdFALSE; memcpy(p, s->items.front().data(), s->size); s->items.pop_front(); return pdTRUE; }
UBaseType_t uxQueueMessagesWaiting(QueueHandle_t q) { return (UBaseType_t)((SimQ *)q)->items.size(); }
BaseType_t xTaskCreatePinnedToCore(void (*)(void *), const char *n, uint32_t, void *, UBaseType_t, TaskHandle_t *h, BaseType_t) { simTasks.push_back(n); if (h) *h = new int(1); return pdTRUE; }
void vTaskDelay(TickType_t t) { delay(t); }
void vTaskDelayUntil(TickType_t *w, TickType_t t) { *w += t; }
TickType_t xTaskGetTickCount() { return millis(); }
uint32_t ulTaskNotifyTake(BaseType_t, TickType_t) { return 0; }
void vTaskNotifyGiveFromISR(TaskHandle_t, BaseType_t *w) { if (w) *w = pdFALSE; }
UBaseType_t uxTaskGetStackHighWaterMark(TaskHandle_t) { return 1234; }
void vTaskDelete(TaskHandle_t) {}
