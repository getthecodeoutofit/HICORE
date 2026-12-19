// hicore_unit.h: everything the ESP32 HICORE unit does, without deciding WHEN it happens.
//
// esp32_hicore (one loop) and esp32_hicore_rtos (FreeRTOS tasks) both include this file and differ only in how they
// call these jobs. Master copy: firmware/common/hicore_unit.h (firmware/sync_common.sh copies it into both folders).
//
// The jobs:
//   Build B (this board reads the sensors)       Build A (the Uno reads them and sends CAN frames)
//     vibPoll(now)   empty the ADXL345 FIFO         canPoll(waitMs)  take CAN frames off the receive queue
//     ldrSample()    one photoresistor sample
//     tick100(now)   flow, pump, duty
//     light1s(now)   light and flicker for the second
//     sonarPing()    start a ping (result read on the next call, 200 ms later)
//     slow1s(now)    temperature, distance median
//   Both builds:
//     hours1s()      hour meter               windowDue()/closeWindow(f)  one 10 s frame
//     frameToJson()  the cloud's telemetry v1 message      sendFrame()   USB serial and/or MQTT
//     uplinkService()  Wi-Fi and MQTT upkeep  serialService()  commands from the serial monitor or the bridge page
//     ledTick(now)   the status light
//
// Anything that could not be measured goes to the cloud as null. The cloud stores null as "no reading", never as 0.
#pragma once
#include <Arduino.h>
#include <Preferences.h>
#include <stdarg.h>
#include <sys/time.h>
#include <time.h>
#include "esp_timer.h"
#include "soc/gpio_reg.h"
#include "soc/soc.h"
#include "config.h"

#define RIG_SENSORS (RIG_BUILD == 'B')
#include "hicore_rig.h"
#include "phm_profile.h"
#if RIG_BUILD == 'A'
#if HC_MCP2515
#include <SPI.h>
#include <mcp2515.h>
#else
#include "driver/twai.h"
#endif
#endif
#if UPLINK_MQTT
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include "secrets.h"
#endif

// The FreeRTOS sketch defines these with mutexes before including this file. In one loop nothing runs at the same
// time, so they do nothing.
#ifndef HC_LOCK
#define HC_LOCK() do {} while (0)
#define HC_UNLOCK() do {} while (0)
#endif
#ifndef HC_OUT_LOCK
#define HC_OUT_LOCK() do {} while (0)
#define HC_OUT_UNLOCK() do {} while (0)
#endif

namespace unit {

// ------------------------------------------------------------------------------------------------ output
// Every line goes out whole: in the FreeRTOS version several tasks print, and half-lines would mix.
static void say(const char *s) { HC_OUT_LOCK(); Serial.println(s); HC_OUT_UNLOCK(); }
static void sayf(const char *fmt, ...) {
  char b[240]; va_list a; va_start(a, fmt); vsnprintf(b, sizeof b, fmt, a); va_end(a); say(b);
}
class LinePrint : public Print {        // collects a line, then hands it to say()
 public:
  size_t write(uint8_t c) override {
    if (c == '\n') { buf_[n_] = 0; say(buf_); n_ = 0; }
    else if (c != '\r' && n_ < sizeof(buf_) - 1) buf_[n_++] = (char)c;
    return 1;
  }
 private:
  char buf_[220]; size_t n_ = 0;
};
static LinePrint linePrint;

// ------------------------------------------------------------------------------------------------ PWM
// The LEDC API changed in the Arduino-ESP32 core 3.x (pin-based); 2.x is channel-based. Both are handled.
#if defined(ESP_ARDUINO_VERSION_MAJOR) && ESP_ARDUINO_VERSION_MAJOR >= 3
static void pwmAttach(uint8_t pin, uint8_t, uint32_t hz, uint8_t bits) { ledcAttach(pin, hz, bits); }
static void pwmWrite(uint8_t pin, uint8_t, uint32_t v) { ledcWrite(pin, v); }
#else
static void pwmAttach(uint8_t pin, uint8_t ch, uint32_t hz, uint8_t bits) { ledcSetup(ch, hz, bits); ledcAttachPin(pin, ch); }
static void pwmWrite(uint8_t, uint8_t ch, uint32_t v) { ledcWrite(ch, v); }
#endif
// Core 2.x pairs channels on timers (0+1, 2+3, 4+5): the pump (500 Hz) gets timer 0 alone, the LED (5 kHz) 2, 3, 4.
static const uint8_t CH_PUMP = 0, CH_R = 2, CH_G = 3, CH_B = 4;

// ------------------------------------------------------------------------------------------------ state
struct Samples {
  float x[3]={}; uint8_t n=0;
  double total=0; uint16_t count=0;
  void add(float v,bool square=false) {
    if(!isfinite(v))return;
    x[n%3]=v; n++;
    if(n<3)return;
    double m=x[0]+x[1]+x[2]-fmin(x[0],fmin(x[1],x[2]))-fmax(x[0],fmax(x[1],x[2]));
    total+=square?m*m:m;count++;
  }
  double mean(int minimum=3) const {return count>=minimum?total/count:NAN;}
};
struct Acc {
  Samples aux[4],q,t,v,l,k;                    // sums for the 10 s window being collected
  double flow = 0; uint16_t flowN = 0;
  double vibSq = 0; uint16_t vibN = 0;
  float dist[100]; uint8_t distN = 0;
  double temp = 0; uint16_t tempN = 0;
  double light = 0, flick = 0; uint16_t lightN = 0;
  double duty = 0; uint16_t dutyN = 0;
  uint8_t flags = 0;
};
struct Frame {
  phm::Result eq;
  phm::Raw raw;
  double growth=NAN,dose=NAN;
  uint32_t seq; bool tsOk; char ts[24];
  const char *state;
  double opHours;
  float temp, flow, level, vib, particles, air, rpm;     // NAN = null
  float duty, dist, light, flick;                        // the rig's own diagnostics
  uint8_t flags; uint8_t nulls;                          // nulls = measured values missing in this frame
};

static Acc acc;
static phm::Profile profile;
static double doseHours=0;
#if HC_EQUIVALENT && RIG_BUILD == 'A'
static double lastParticle=NAN,lastOp=NAN;
#endif
static Preferences prefs;
static uint32_t bootCount = 0, seq = 0;
static double opHours = 0, opSaved = 0;
static float tankToFloor = TANK_SENSOR_TO_FLOOR_MM, tankFull = TANK_FULL_DEPTH_MM;
static float lightBase = NAN, flickBase = 0, autoLight = 0, autoFlick = 0;
static uint16_t autoN = 0;
static volatile float dutyNow = 0;                         // latest pump duty, for the hour meter
static volatile uint8_t liveFlags = 0;                     // latest status flags, for the light and "status"
static char verdict[12] = "";                              // the cloud's condition, written back by the bridge
static volatile uint32_t lastAckMs = 0, lastMqttOkMs = 0;
static uint32_t framesOut = 0;
static Frame last = {};
static bool haveLast = false;
static volatile bool clockJumped = false;
static time_t winBoundary = 0;
static uint32_t winStartMs = 0;

static inline bool timeOk() { return time(nullptr) > 1700000000; }   // after Nov 2023 = the clock has been set

// ------------------------------------------------------------------------------------------------ helpers
static void noteLight(float lightPct, float flickPct) {   // also learns the clean-water light level
  HC_LOCK(); acc.l.add(lightPct); acc.k.add(flickPct); acc.light += lightPct; acc.flick += flickPct; acc.lightN++; HC_UNLOCK();
  if (isnan(lightBase) && autoN < 30) {                  // no stored baseline: use the first 30 s after start
    autoLight += lightPct; autoFlick += flickPct;
    if (++autoN == 30) { lightBase = autoLight / 30; flickBase = autoFlick / 30; say("# light baseline learned from the first 30 s (store one with: cal clean)"); }
  }
}

#if RIG_BUILD == 'B'
// ================================================================================================ Build B sensors
static OneWire oneWire(PIN_ONEWIRE);
static DallasTemperature ds(&oneWire);
static TempProbe probe;
static FlowMeter flow;
static LightStats lightStats;
static VibRms vib;
static Pump pump;
static bool adxlOk = false;
static uint32_t adxlRetryAt = 0, vibTakeAt = 0;
static volatile int64_t echoRise = 0;
static volatile int32_t echoUs = -1;
static volatile bool echoDone = false;
static bool pingPending = false;
static uint8_t pings = 0, echoes = 0;
static float pingMm[8]; static uint8_t pingN = 0;
static float tempLast = 0; static bool tempOk = false; static uint32_t tempAt = 0;
static volatile int pendingDuty = -1;                    // commands are applied by tick100, not by the command task
static volatile bool pendingPrime = false;

static_assert(PIN_SONAR_ECHO < 32, "the echo interrupt reads GPIO_IN_REG, which covers GPIO 0-31");
static void IRAM_ATTR flowIsr() { flow.pulses++; }
// Echo timing by interrupt, not pulseIn(): pulseIn busy-waits, and in the FreeRTOS version a higher-priority task
// can interrupt it mid-pulse and stretch the reading. Here the edges are time-stamped the moment they happen.
static void IRAM_ATTR echoIsr() {
  int64_t t = esp_timer_get_time();
  if (REG_READ(GPIO_IN_REG) & (1UL << PIN_SONAR_ECHO)) echoRise = t;
  else if (echoRise) { echoUs = (int32_t)(t - echoRise); echoDone = true; echoRise = 0; }
}
static void pumpSet(float pct) { pwmWrite(PIN_PUMP_PWM, CH_PUMP, (uint32_t)(pct * 10.23f + 0.5f)); }

void vibPoll(uint32_t now) {
  if (!adxlOk) {
    if (now - adxlRetryAt >= 5000) { adxlRetryAt = now; adxlOk = adxl::begin(adxl::RATE_800HZ); if (adxlOk) { vib.reset(true); say("# ADXL345 found"); } }
  } else {
    int n = adxl::fifoCount();
    int16_t x, y, z;
    if (n < 0) adxlOk = false;
    for (int i = 0; adxlOk && i < n; i++) {
      if (!adxl::readSample(x, y, z)) { adxlOk = false; break; }
      vib.add(x * adxl::MM_S2_PER_LSB, y * adxl::MM_S2_PER_LSB, z * adxl::MM_S2_PER_LSB);
    }
    if (!adxlOk) say("# ADXL345 stopped answering");
  }
  if (now - vibTakeAt >= 100) {                          // one RMS value per 100 ms block
    vibTakeAt = now;
    float r;
    if (adxlOk && vib.take(r, ADXL_RATE_HZ / 20)) { HC_LOCK(); acc.vibSq += (double)r * r; acc.vibN++; HC_UNLOCK(); }
  }
}

void ldrSample() { float v=analogReadMilliVolts(PIN_LDR); lightStats.add(HC_LOCAL_INVERT?3300-v:v); }

void tick100(uint32_t now) {
  int d = pendingDuty; if (d >= 0) { pendingDuty = -1; pump.cmdDuty(d); }
  if (pendingPrime) { pendingPrime = false; pump.cmdPrime(); }
  flow.tick100(now);
  bool flowing = now - flow.lastPulseMs < 1000;
  pump.tick100(now, flowing, flow.lastPulseMs);
  float duty = pump.dutyNow();
  dutyNow = duty;
  bool silent = flow.suspect(now, duty > 0);
  HC_LOCK();
  if (!silent) { acc.flow += flow.lpm(); acc.flowN++; } else acc.flags |= rigcan::F_FLOW_SILENT;
  acc.duty += duty; acc.dutyN++;
  acc.flags |= pump.flags();
  HC_UNLOCK();
  uint8_t f = (liveFlags & ~(rigcan::F_FLOW_SILENT | rigcan::F_DRYRUN_STOP | rigcan::F_PRIMING | rigcan::F_PUMP_ON)) | pump.flags();
  if (silent) f |= rigcan::F_FLOW_SILENT;
  if (!adxlOk) f |= rigcan::F_ADXL_MISSING; else f &= ~rigcan::F_ADXL_MISSING;
  liveFlags = f;
}

void light1s(uint32_t) {
  float m, k;
  // 11 dB attenuation reads about 0.15-2.45 V most linearly; 3300 mV is taken as 100 %. A floating input tends to
  // jump wildly, so a flicker above 30 % is treated as "not connected" rather than as bubbles.
  bool ok = lightStats.take(3300.0f, m, k) && m > 1.5f && m < 98.0f && k < 30.0f;
  if (ok) noteLight(m, k);
  else { HC_LOCK(); acc.flags |= rigcan::F_LIGHT_INVALID; HC_UNLOCK(); }
  liveFlags = ok ? (liveFlags & ~rigcan::F_LIGHT_INVALID) : (liveFlags | rigcan::F_LIGHT_INVALID);
}

void sonarPing() {
  if (pingPending) {                                     // collect the previous ping (sent 200 ms ago)
    pingPending = false;
    if (echoDone) {
      float mm = echoUs * 0.1715f;                       // 343 m/s, there and back: 0.1715 mm per microsecond
      if (mm >= 20.0f && mm <= 2000.0f) { echoes++; if (pingN < 8) pingMm[pingN++] = mm; }
    }
  }
  echoDone = false; echoUs = -1; echoRise = 0;
  digitalWrite(PIN_SONAR_TRIG, HIGH); delayMicroseconds(10); digitalWrite(PIN_SONAR_TRIG, LOW);
  pingPending = true; pings++;
}

void slow1s(uint32_t now) {
  float t;
  if (probe.service(now, t)) { tempLast = t; tempOk = true; tempAt = now; }   // a new reading every other second
  if (now - tempAt > 3000) tempOk = false;
  if (tempOk) { HC_LOCK(); acc.temp += tempLast; acc.tempN++; HC_UNLOCK(); }
  else { HC_LOCK(); acc.flags |= rigcan::F_TEMP_MISSING; HC_UNLOCK(); }
  // Distance: median of this second's echoes, so one odd echo off the pipe or a ripple is thrown out.
  bool noEcho = pings > 0 && echoes == 0;
  if (pingN) {
    for (uint8_t i = 1; i < pingN; i++) for (uint8_t j = i; j > 0 && pingMm[j - 1] > pingMm[j]; j--) { float k = pingMm[j]; pingMm[j] = pingMm[j - 1]; pingMm[j - 1] = k; }
    float med = pingMm[pingN / 2];
    HC_LOCK(); if (acc.distN < 100) acc.dist[acc.distN++] = med; HC_UNLOCK();
  }
  if (noEcho) { HC_LOCK(); acc.flags |= rigcan::F_SONAR_NO_ECHO; HC_UNLOCK(); }
  pings = echoes = pingN = 0;
  uint8_t f = liveFlags;
  f = noEcho ? (f | rigcan::F_SONAR_NO_ECHO) : (f & ~rigcan::F_SONAR_NO_ECHO);
  f = tempOk ? (f & ~rigcan::F_TEMP_MISSING) : (f | rigcan::F_TEMP_MISSING);
  liveFlags = f;
}

#else
// ================================================================================================ Build A: CAN
static bool canStarted = false;
static uint32_t lastFastMs = 0, canFrames = 0, canGaps = 0;
static uint8_t fastCtr = 0; static bool fastCtrOk = false;

#if HC_MCP2515
static MCP2515 hcBus(HC_CAN_CS);
static void canBegin(){
  SPI.begin();
  canStarted=hcBus.reset()==MCP2515::ERROR_OK && hcBus.setBitrate(CAN_250KBPS,HC_CAN_CLOCK)==MCP2515::ERROR_OK && hcBus.setNormalMode()==MCP2515::ERROR_OK;
}
#else
static void canBegin() {
  twai_general_config_t g = TWAI_GENERAL_CONFIG_DEFAULT((gpio_num_t)PIN_CAN_TX, (gpio_num_t)PIN_CAN_RX, TWAI_MODE_NORMAL);
  g.rx_queue_len = 32;
  twai_timing_config_t t = TWAI_TIMING_CONFIG_250KBITS();
  twai_filter_config_t f;
  f.acceptance_code = rigcan::ID_FAST << 21;             // standard ID sits in bits 31..21
  f.acceptance_mask = ~((uint32_t)0x7FC << 21);
  f.single_filter = true;
  canStarted = twai_driver_install(&g, &t, &f) == ESP_OK && twai_start() == ESP_OK;
}
#endif
static void onFast(const rigcan::Fast &x, uint32_t now) {
  if (fastCtrOk && (uint8_t)(fastCtr + 1) != x.counter) canGaps++;
  fastCtr = x.counter; fastCtrOk = true; lastFastMs = now; canFrames++;
  HC_LOCK();
  if (x.flowOk && x.flowLpm>0 && x.flowLpm<=30) acc.q.add(x.flowLpm);
  if (x.vibOk && x.vibMmS<=50) acc.v.add(x.vibMmS,true);
  if (x.flowOk) { acc.flow += x.flowLpm; acc.flowN++; }
  if (x.vibOk) { acc.vibSq += (double)x.vibMmS * x.vibMmS; acc.vibN++; }
  if (x.distOk && acc.distN < 100) acc.dist[acc.distN++] = x.distMm;
  if (x.dutyOk) { acc.duty += x.dutyPct; acc.dutyN++; }
  HC_UNLOCK();
  if (x.dutyOk) dutyNow = x.dutyPct;
}
static void onSlow(const rigcan::Slow &x) {
  canFrames++;
  HC_LOCK();
  if (x.tempOk && x.tempC>=-40 && x.tempC<=125) acc.t.add(x.tempC);
  if (x.tempOk) { acc.temp += x.tempC; acc.tempN++; }
  acc.flags |= x.flags;
  HC_UNLOCK();
  if (x.lightOk && x.flickOk) noteLight(x.lightPct, x.flickPct);
  liveFlags = x.flags;
}
// Takes every frame waiting in the receive queue. waitMs = how long to wait for the first one (0 = don't wait).
static void onAux(const uint8_t *d){
  HC_LOCK();
  for(int i=0;i<4;i++){
    uint16_t v=rigcan::getU16(d+2*i);
    if(i<2 && v>0 && v<1023)acc.aux[i].add(v);
    if(i>=2 && v>100 && v<9900)acc.aux[i].add(v*.01f);
  }
  HC_UNLOCK();
}
void canPoll(uint32_t waitMs) {
  if (!canStarted) { if (waitMs) delay(waitMs); return; }
#if HC_MCP2515
  struct can_frame packet;
  while(hcBus.readMessage(&packet)==MCP2515::ERROR_OK){
    if(packet.can_dlc!=8)continue;
    if(packet.can_id==rigcan::ID_FAST){rigcan::Fast x;if(rigcan::decodeFast(packet.data,8,x))onFast(x,millis());}
    if(packet.can_id==rigcan::ID_SLOW){rigcan::Slow x;if(rigcan::decodeSlow(packet.data,8,x))onSlow(x);}
    if(packet.can_id==rigcan::ID_AUX)onAux(packet.data);
  }
  if(waitMs)delay(1);
#else
  twai_message_t m;
  while (twai_receive(&m, pdMS_TO_TICKS(waitMs)) == ESP_OK) {
    waitMs = 0;
    if (m.extd || m.rtr) continue;
    uint32_t now = millis();
    if (m.identifier == rigcan::ID_AUX && m.data_length_code==8)onAux(m.data);
    else if (m.identifier == rigcan::ID_FAST) { rigcan::Fast x; if (rigcan::decodeFast(m.data, m.data_length_code, x)) onFast(x, now); }
    else if (m.identifier == rigcan::ID_SLOW) { rigcan::Slow x; if (rigcan::decodeSlow(m.data, m.data_length_code, x)) onSlow(x); }
  }
  twai_status_info_t st;
  if (twai_get_status_info(&st) == ESP_OK) {
    if (st.state == TWAI_STATE_BUS_OFF) twai_initiate_recovery();     // too many errors: rejoin the line
    else if (st.state == TWAI_STATE_STOPPED) twai_start();
  }
#endif
}
static bool canLinkUp() { return millis() - lastFastMs < 1000; }
#endif

// ------------------------------------------------------------------------------------------------ hour meter
void hours1s() {
  if (dutyNow > 0) opHours += 1.0 / 3600.0;
  if (opHours - opSaved >= 0.1 || (dutyNow == 0 && opHours != opSaved)) { prefs.putDouble("dose",doseHours); prefs.putDouble("hours", opHours); opSaved = opHours; }
}

// ------------------------------------------------------------------------------------------------ frames
// Returns true for a real step (first setting, or more than 2 s off). The bridge also re-sends the time every
// 10 minutes; those small drift corrections are applied quietly.
static bool setTimeMs(uint64_t ms) {
  bool wasOk = timeOk();
  struct timeval now; gettimeofday(&now, nullptr);
  int64_t step = (int64_t)ms - ((int64_t)now.tv_sec * 1000 + now.tv_usec / 1000);
  struct timeval tv; tv.tv_sec = (time_t)(ms / 1000); tv.tv_usec = (suseconds_t)((ms % 1000) * 1000);
  settimeofday(&tv, nullptr);
  bool jump = !wasOk || step > 2000 || step < -2000;
  if (jump) clockJumped = true;                          // the window being collected no longer has a true start time
  return jump;
}
// After a clock step the half-collected window has no true start time. Rather than send it with a wrong time,
// drop it and start again; the next frame closes on the next whole 10 s mark of the wall clock.
static void restartWindow() {
  clockJumped = false;
  time_t n = time(nullptr);
  winBoundary = timeOk() ? n - n % FRAME_SECONDS : 0;
  winStartMs = millis();
  HC_LOCK(); acc = Acc(); HC_UNLOCK();
}
bool windowDue() {
  if (clockJumped) { restartWindow(); return false; }
  if (timeOk() && winBoundary) { time_t n = time(nullptr); return n - n % FRAME_SECONDS != winBoundary; }
  return millis() - winStartMs >= FRAME_SECONDS * 1000UL;
}
uint32_t msToNextWindow() {
  if (clockJumped) return 0;
  if (timeOk() && winBoundary) {
    struct timeval tv; gettimeofday(&tv, nullptr);
    long into = (long)(tv.tv_sec % FRAME_SECONDS) * 1000L + tv.tv_usec / 1000;
    return (uint32_t)(FRAME_SECONDS * 1000L - into + 2);
  }
  uint32_t el = millis() - winStartMs;
  return el >= FRAME_SECONDS * 1000UL ? 0 : FRAME_SECONDS * 1000UL - el;
}

static float levelPct(float distMm) {
  float pct = 100.0f * (tankToFloor - distMm) / tankFull;
  if (pct < -10.0f || pct > 110.0f) return NAN;          // far off: an echo off something else, not the water
  return pct < 0 ? 0 : pct > 100 ? 100 : pct;
}

// Closes the window: averages what came in and turns it into the cloud's units.
bool closeWindow(Frame &f) {
  bool tsOk = timeOk() && winBoundary && !clockJumped;
  time_t start = winBoundary;
  clockJumped = false;
  time_t n = time(nullptr);
  winBoundary = timeOk() ? n - n % FRAME_SECONDS : 0;
  winStartMs = millis();

  HC_LOCK();
  Acc a = acc;
  acc = Acc();
  HC_UNLOCK();

  const float NA = NAN;
  f.seq = ++seq;
  f.tsOk = tsOk;
  if (tsOk) { struct tm tmv; gmtime_r(&start, &tmv); strftime(f.ts, sizeof f.ts, "%Y-%m-%dT%H:%M:%SZ", &tmv); } else f.ts[0] = 0;
  // A value counts only if enough of the window had it: a sensor that drops out half the time is not trusted.
  // Flow is null for the whole frame if the sensor was suspect at any moment of it (see FlowMeter::suspect).
  f.flow = (a.flowN >= 20 && !(a.flags & rigcan::F_FLOW_SILENT)) ? (float)(a.flow / a.flowN) : NA;
  f.vib = a.vibN >= 20 ? sqrtf((float)(a.vibSq / a.vibN)) : NA;
  f.temp = a.tempN >= 3 ? (float)(a.temp / a.tempN) : NA;
  f.duty = a.dutyN >= 20 ? (float)(a.duty / a.dutyN) : NA;
  if (a.distN >= 5) {
    for (uint8_t i = 1; i < a.distN; i++) for (uint8_t j = i; j > 0 && a.dist[j - 1] > a.dist[j]; j--) { float k = a.dist[j]; a.dist[j] = a.dist[j - 1]; a.dist[j - 1] = k; }
    f.dist = a.dist[a.distN / 2];
  } else f.dist = NA;
  f.level = isnan(f.dist) ? NA : levelPct(f.dist);
  if (a.lightN >= 3) { f.light = (float)(a.light / a.lightN); f.flick = (float)(a.flick / a.lightN); } else f.light = f.flick = NA;
  // Particles and air are proxies from the laser cell: light lost against the clean-water level, and flicker.
  if (!isnan(f.light) && !isnan(lightBase) && lightBase > 1.0f) {
    float lost = 100.0f * (1.0f - f.light / lightBase);
    if (lost < 0) lost = 0;
    f.particles = roundf(PART_BASE_PER_ML * powf(2.0f, lost / PART_DOUBLING_PCT));
    float ex = f.flick - flickBase; if (ex < 0) ex = 0;
    f.air = AIR_BASE_INDEX + AIR_PER_FLICKER_PCT * ex;
  } else f.particles = f.air = NA;
  // Engine-speed stand-in: the pump's duty. Off = 0 rpm.
  if (isnan(f.duty)) { f.rpm = NA; f.state = nullptr; }
  else if (f.duty < 1.0f) { f.rpm = 0; f.state = "off"; }
  else {
    float k = (f.duty - PUMP_MIN_DUTY) / (100.0f - PUMP_MIN_DUTY);
    k = k < 0 ? 0 : k > 1 ? 1 : k;
    f.rpm = roundf(RPM_IDLE + (RPM_FULL - RPM_IDLE) * k);
    f.state = f.rpm >= 1750 ? "dig" : f.rpm >= 1450 ? "travel" : "idle";
  }
  f.opHours = opHours;
  f.flags = a.flags;
  f.raw={f.temp,f.flow,f.duty,f.dist,f.vib,f.light,f.flick,a.aux[2].mean(),a.aux[3].mean(),a.aux[0].mean(),a.aux[1].mean()};
  f.growth=f.dose=NAN;
#if HC_EQUIVALENT && RIG_BUILD == 'A'
  f.raw.temp=a.t.mean(); f.raw.flow=a.q.mean(20); f.raw.vib=sqrt(a.v.mean(20)); f.raw.light=a.l.mean(); f.raw.flick=a.k.mean();
  f.eq=phm::convert(f.raw,a.flags,profile);
  const auto &o=f.eq;
  f.temp=o.temp; f.flow=o.flow; f.vib=o.vib; f.level=o.level; f.rpm=o.rpm; f.particles=o.particles; f.air=o.air;
  f.state=!isfinite(o.rpm)?nullptr:o.rpm>=1750?"dig":o.rpm>=1450?"travel":"idle";
  if(isfinite(o.particles)&&isfinite(lastParticle)&&f.opHours>lastOp)f.growth=(o.particles-lastParticle)/(f.opHours-lastOp);
  lastParticle=o.particles;lastOp=f.opHours;
  if(isfinite(o.rate)){doseHours+=o.rate*FRAME_SECONDS/3600.;f.dose=doseHours;}
#endif
  uint8_t nulls = 0;
  float measured[] = {f.temp, f.flow, f.level, f.vib, f.particles, f.air, f.rpm};
  for (float v : measured) if (isnan(v)) nulls++;
  f.nulls = nulls;
  return true;
}

// JSON writer that never overruns its buffer.
struct J {
  char *p, *end; bool ok = true;
  J(char *b, size_t n) : p(b), end(b + n) {}
  void raw(const char *fmt, ...) {
    if (!ok) return;
    va_list a; va_start(a, fmt); int n = vsnprintf(p, end - p, fmt, a); va_end(a);
    if (n < 0 || n >= end - p) { ok = false; return; }
    p += n;
  }
  void num(const char *key, float v, int dp) { if (isnan(v) || isinf(v)) raw(",\"%s\":null", key); else raw(",\"%s\":%.*f", key, dp, (double)v); }
  void nul(const char *key) { raw(",\"%s\":null", key); }
};

// The cloud's telemetry v1 message with one frame (field names and units as cloud/lambdas/ingest/ingest.py).
int frameToJson(const Frame &f, char *buf, size_t n) {
  J j(buf, n);
  j.raw("{\"v\":1,\"machine_id\":\"%s\",\"unit\":\"%s\",\"source\":\"rig\",\"boot\":%lu,\"build\":\"%c\",\"frames\":[{",
        MACHINE_ID, UNIT_SERIAL, (unsigned long)bootCount, (char)RIG_BUILD);
  if (f.tsOk) j.raw("\"ts\":\"%s\"", f.ts); else j.raw("\"ts\":null");
  j.raw(",\"seq\":%lu", (unsigned long)f.seq);
  if (f.state) j.raw(",\"state\":\"%s\"", f.state); else j.raw(",\"state\":null");
  j.raw(",\"op_hours\":%.3f", f.opHours);
  j.num("oil_temperature_c", f.temp, 2);
  j.num("oil_flow_lpm", f.flow, 2);
  j.num("oil_level_pct", f.level, 1);
  j.num("pump_vibration_rms_mm_s", f.vib, 2);
  j.nul("pump_case_drain_flow_lpm");                      // not fitted on the rig
  j.num("oil_particles_ge_4um_per_ml", f.particles, 0);
  j.num("pump_inlet_pressure_bar_g",isfinite(f.eq.pump)?0:NAN,3);
  j.num("pump_outlet_pressure_bar_g",f.eq.pump,3);
  j.num("filter_inlet_pressure_bar_g",f.eq.filter,4);
  j.num("filter_outlet_pressure_bar_g",isfinite(f.eq.filter)?0:NAN,4);
  j.num("oil_colour_index",f.eq.colour,6);
  j.num("viscosity_cst",f.eq.viscosity,5);
  j.num("viscosity_drift",f.eq.drift,6);
  j.num("filter_resistance",f.eq.resistance,10);
  j.num("volumetric_efficiency",f.eq.eff,6);
  j.num("vibration_energy",f.eq.energy,6);
  j.num("particle_growth",f.growth,5);
  j.num("thermal_dose_h",f.dose,7);
  j.nul("oil_water_saturation_pct");                      // no water sensor
  j.num("oil_air_index", f.air, 2);
  j.num("engine_speed_rpm", f.rpm, 0);
  j.raw(",\"rig\":{\"flags\":%u", (unsigned)f.flags);
  j.num("temp_c",f.raw.temp,3); j.num("flow_lpm",f.raw.flow,4);
  j.num("filter_adc",f.raw.filter,2); j.num("pump_adc",f.raw.pump,2);
  j.num("red_pct",f.raw.red,3); j.num("green_pct",f.raw.green,3);
  j.num("vibration_mm_s",f.raw.vib,4); j.num("light_loss_pct",f.eq.loss,3);
  j.num("duty_pct", f.duty, 1);
  j.num("distance_mm", f.dist, 1);
  j.num("light_pct", f.light, 2);
  j.num("flicker_pct", f.flick, 2);
#if RIG_BUILD == 'A'
  j.raw(",\"link\":%s,\"can_frames\":%lu,\"can_gaps\":%lu", canLinkUp() ? "true" : "false", (unsigned long)canFrames, (unsigned long)canGaps);
#endif
  j.raw("}}]}");
  return j.ok ? (int)(j.p - buf) : -1;
}

// ------------------------------------------------------------------------------------------------ uplink
#if UPLINK_MQTT
static WiFiClientSecure net;
static PubSubClient mqtt(net);
static uint32_t wifiAt = 0, mqttAt = 0;
static bool ntpStarted = false;
static void mqttBegin() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  net.setCACert(AWS_ROOT_CA); net.setCertificate(DEVICE_CERT); net.setPrivateKey(DEVICE_KEY);
  mqtt.setServer(AWS_IOT_ENDPOINT, 8883);
  mqtt.setBufferSize(2560);
}
#endif
// Keeps Wi-Fi and MQTT up. In one loop a TLS connect blocks here for 1-3 s; in the FreeRTOS version this runs in
// its own low-priority task, so sampling carries on meanwhile.
void uplinkService() {
#if UPLINK_MQTT
  uint32_t now = millis();
  if (WiFi.status() != WL_CONNECTED) {
    if (now - wifiAt > 15000) { wifiAt = now; WiFi.disconnect(); WiFi.begin(WIFI_SSID, WIFI_PASS); }
    return;
  }
  if (!ntpStarted) { configTime(0, 0, "pool.ntp.org", "time.google.com"); ntpStarted = true; }
  if (!mqtt.connected()) {
    if (now - mqttAt > 10000) { mqttAt = now; if (mqtt.connect(UNIT_SERIAL)) say("# MQTT connected to AWS IoT Core"); else sayf("# MQTT connect failed, state %d", mqtt.state()); }
    return;
  }
  mqtt.loop();
#endif
}
void sendFrame(const char *json, const Frame &f) {
  framesOut++;
#if UPLINK_SERIAL
  HC_OUT_LOCK(); Serial.print("@HICORE "); Serial.println(json); HC_OUT_UNLOCK();
#endif
#if UPLINK_MQTT
  // IoT Core stores frames by their time stamp, so a frame without one (clock not set yet) is not sent this way.
  if (f.tsOk && mqtt.connected() && mqtt.publish("hicore/" CUSTOMER_CODE "/" MACHINE_ID "/telemetry", json)) lastMqttOkMs = millis();
#endif
  last = f; haveLast = true;
}

// ------------------------------------------------------------------------------------------------ status light
// Blue: no word from the cloud for a minute. Green, amber, red: the cloud's verdict (normal, plan a service,
// inspect now). Breathing blue: data reaches the cloud but it has no verdict yet (still learning this machine).
// Red blinking: the dry-run guard stopped the pump. Two short dark blinks every 4 s: a sensor gives no reading.
static void ledBegin() {
  pwmAttach(PIN_LED_R, CH_R, 5000, 8); pwmAttach(PIN_LED_G, CH_G, 5000, 8); pwmAttach(PIN_LED_B, CH_B, 5000, 8);
}
void ledTick(uint32_t now) {
  uint8_t r = 0, g = 0, b = 0;
  bool cloud = now - lastAckMs < 60000 || now - lastMqttOkMs < 60000;
  if (lastAckMs == 0 && lastMqttOkMs == 0) cloud = false;
  if (liveFlags & rigcan::F_DRYRUN_STOP) { r = (now / 250) % 2 ? 255 : 0; }
  else if (!cloud) { b = 255; }
  else if (!strcmp(verdict, "ok")) { g = 255; }
  else if (!strcmp(verdict, "plan")) { r = 255; g = 70; }
  else if (!strcmp(verdict, "act")) { r = 255; }
  else { float k = 0.5f - 0.5f * cosf((now % 3000) * (6.2831853f / 3000.0f)); b = (uint8_t)(25 + 230 * k); }
  if (haveLast && last.nulls && (now % 4000) < 400 && ((now % 4000) / 100) % 2 == 0) r = g = b = 0;
  pwmWrite(PIN_LED_R, CH_R, r); pwmWrite(PIN_LED_G, CH_G, g); pwmWrite(PIN_LED_B, CH_B, b);
}

// ------------------------------------------------------------------------------------------------ commands
static void printHello() {
  sayf("@HELLO {\"machine_id\":\"%s\",\"unit\":\"%s\",\"build\":\"%c\",\"boot\":%lu,\"time_ok\":%s,\"frame_s\":%d,\"uplink\":\"%s\"}",
       MACHINE_ID, UNIT_SERIAL, (char)RIG_BUILD, (unsigned long)bootCount, timeOk() ? "true" : "false", FRAME_SECONDS,
       UPLINK_MQTT ? (UPLINK_SERIAL ? "serial+mqtt" : "mqtt") : "serial");
}
static void printFlags(uint8_t fl) {
  char b[200] = "# flags:";
  if (!fl) strcat(b, " none");
  if (fl & rigcan::F_FLOW_SILENT) strcat(b, " flow-silent");
  if (fl & rigcan::F_ADXL_MISSING) strcat(b, " accelerometer-missing");
  if (fl & rigcan::F_SONAR_NO_ECHO) strcat(b, " ultrasonic-no-echo");
  if (fl & rigcan::F_TEMP_MISSING) strcat(b, " temperature-missing");
  if (fl & rigcan::F_LIGHT_INVALID) strcat(b, " light-invalid");
  if (fl & rigcan::F_DRYRUN_STOP) strcat(b, " pump-stopped-by-guard");
  if (fl & rigcan::F_PRIMING) strcat(b, " priming");
  if (fl & rigcan::F_PUMP_ON) strcat(b, " pump-on");
  say(b);
}
#ifndef HC_STATUS_EXTRA
#define HC_STATUS_EXTRA()
#endif
static void printStatus() {
  sayf("# %s, Build %c, boot %lu, clock %s, frames sent %lu, cloud verdict %s", MACHINE_ID, (char)RIG_BUILD,
       (unsigned long)bootCount, timeOk() ? "set" : "NOT set", (unsigned long)framesOut, verdict[0] ? verdict : "none yet");
  if (haveLast) {
    char b[220];
    auto v = [](char *o, size_t n, float x, int dp) { if (isnan(x)) snprintf(o, n, "null"); else snprintf(o, n, "%.*f", dp, (double)x); };
    char t[12], fl[12], lv[12], vb[12], pa[12], ai[12], rp[12];
    v(t, 12, last.temp, 2); v(fl, 12, last.flow, 2); v(lv, 12, last.level, 1); v(vb, 12, last.vib, 2); v(pa, 12, last.particles, 0); v(ai, 12, last.air, 2); v(rp, 12, last.rpm, 0);
    snprintf(b, sizeof b, "# last frame: temp %s C | flow %s L/min | level %s %% | vib %s mm/s | particles %s /mL | air %s | rpm %s | hours %.3f",
             t, fl, lv, vb, pa, ai, rp, last.opHours);
    say(b);
  }
  printFlags(liveFlags);
#if RIG_BUILD == 'B'
  sayf("# pump %s, duty %.0f %%, guard %s", pump.mode() == Pump::RUN ? "running" : pump.mode() == Pump::PRIMING ? "priming" : pump.mode() == Pump::GUARD_STOP ? "STOPPED BY GUARD" : "off", (double)pump.dutyNow(), pump.guard ? "on" : "off");
  sayf("# sensors: accelerometer %s, temperature %s", adxlOk ? "ok" : "missing", probe.present() ? "ok" : "missing");
#else
  sayf("# CAN %s, frames %lu, gaps %lu, link %s", canStarted ? "started" : "NOT started", (unsigned long)canFrames, (unsigned long)canGaps, canLinkUp() ? "up" : "DOWN");
#endif
  sayf("# light baseline %s, tank %.0f mm to floor, %.0f mm = 100 %%", isnan(lightBase) ? "not learned yet" : "set", (double)tankToFloor, (double)tankFull);
  HC_STATUS_EXTRA();
}
static void help() {
  say("# commands: status | hello | cal clean | cal reset | tank <to_floor_mm> <full_mm> | hours <h> | help");
#if RIG_BUILD == 'B'
  say("#   pump: duty <0-100> | prime | stop | guard on|off");
#else
  say("#   the pump is run from the Uno's serial monitor in Build A");
#endif
  say("#   from the bridge page: time <unix_ms> | state <ok|plan|act|nodata|learning> | ack <seq>");
}
static void handle(char *s) {
  char low[96]; size_t n = strlen(s); if (n >= sizeof low) n = sizeof low - 1;
  for (size_t i = 0; i < n; i++) low[i] = (char)tolower((unsigned char)s[i]);
  low[n] = 0;
  uint32_t now = millis();
  if (!strncmp(low, "time ", 5)) {
    uint64_t ms = strtoull(low + 5, nullptr, 10);
    if (ms > 1700000000000ULL) { if (setTimeMs(ms)) say("# clock set from the bridge; frames now close on whole 10 s marks"); lastAckMs = now; }
  } else if (!strncmp(low, "state ", 6)) {
    strncpy(verdict, low + 6, sizeof verdict - 1); verdict[sizeof verdict - 1] = 0; lastAckMs = now;
  } else if (!strncmp(low, "ack", 3)) {
    lastAckMs = now;
  } else if (!strcmp(low, "hello")) printHello();
  else if (!strcmp(low, "status")) printStatus();
  else if (!strcmp(low, "cal clean")) {
    if (haveLast && !isnan(last.light)) {
      lightBase = last.light; flickBase = isnan(last.flick) ? 0 : last.flick;
      prefs.putFloat("light_base", lightBase); prefs.putFloat("flick_base", flickBase);
      sayf("# clean-water light stored: %.2f %% (flicker %.2f %%)", (double)lightBase, (double)flickBase);
    } else say("# no valid light reading in the last frame: check the laser and photoresistor first");
  } else if (!strcmp(low, "cal reset")) {
    prefs.remove("light_base"); prefs.remove("flick_base"); lightBase = NAN; autoN = 0; autoLight = autoFlick = 0;
    say("# light baseline cleared; it is learned again from the next 30 s");
  } else if (!strncmp(low, "tank ", 5)) {
    float a = 0, b = 0;
    if (sscanf(low + 5, "%f %f", &a, &b) == 2 && a > b && b > 10) {
      tankToFloor = a; tankFull = b; prefs.putFloat("tank_floor", a); prefs.putFloat("tank_full", b);
      sayf("# tank stored: %.0f mm to the floor, %.0f mm deep = 100 %%", (double)a, (double)b);
    } else say("# usage: tank <sensor face to floor mm> <full water depth mm>, e.g. tank 105 75");
  } else if (!strncmp(low, "hours ", 6)) {
    opHours = atof(low + 6); prefs.putDouble("dose",doseHours); prefs.putDouble("hours", opHours); opSaved = opHours; sayf("# hour meter set to %.3f h", opHours);
  }
#if RIG_BUILD == 'B'
  else if (!strncmp(low, "duty ", 5)) { pendingDuty = atoi(low + 5); sayf("# duty %d %% requested", pendingDuty); }
  else if (!strcmp(low, "prime")) pendingPrime = true;
  else if (!strcmp(low, "stop")) pendingDuty = 0;
  else if (!strcmp(low, "guard on")) { pump.guard = true; say("# dry-run guard on"); }
  else if (!strcmp(low, "guard off")) { pump.guard = false; say("# dry-run guard OFF: watch the pump yourself"); }
#endif
  else help();
}
void serialService() {
  static char line[96]; static uint8_t n = 0;
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c == '\n') { line[n] = 0; if (n) handle(line); n = 0; }
    else if (n < sizeof line - 1) line[n++] = c;
  }
}

// ------------------------------------------------------------------------------------------------ start
void begin() {
  Serial.setTxBufferSize(2048);          // a whole frame fits, so printing it never stalls the sampling
  Serial.begin(115200);
  prefs.begin("hicore", false);
  doseHours=prefs.getDouble("dose",0);
  bootCount = prefs.getUInt("boot", 0) + 1; prefs.putUInt("boot", bootCount);
  opHours = opSaved = prefs.getDouble("hours", 0.0);
  tankToFloor = prefs.getFloat("tank_floor", TANK_SENSOR_TO_FLOOR_MM);
  tankFull = prefs.getFloat("tank_full", TANK_FULL_DEPTH_MM);
  float b = prefs.getFloat("light_base", NAN);
  if (!isnan(b)) { lightBase = b; flickBase = prefs.getFloat("flick_base", 0); }
  ledBegin();
  winStartMs = millis();
#if RIG_BUILD == 'B'
  pinMode(PIN_SONAR_TRIG, OUTPUT); digitalWrite(PIN_SONAR_TRIG, LOW);
  pinMode(PIN_SONAR_ECHO, INPUT);
  attachInterrupt(digitalPinToInterrupt(PIN_SONAR_ECHO), echoIsr, CHANGE);
  pinMode(PIN_FLOW, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(PIN_FLOW), flowIsr, FALLING);
  flow.begin(FLOW_PULSES_PER_LITRE);
  pwmAttach(PIN_PUMP_PWM, CH_PUMP, PUMP_PWM_HZ, 10);
  pump.begin(pumpSet, &linePrint, PUMP_MIN_DUTY);
  Wire.begin(PIN_SDA, PIN_SCL, 400000);
  adxlOk = adxl::begin(adxl::RATE_800HZ);
  vib.begin(ADXL_RATE_HZ);
  probe.begin(&ds);
#if AUTO_PRIME_AT_BOOT
  pendingPrime = true;
  pendingDuty = AUTO_DUTY;
#endif
#else
  canBegin();
#endif
#if UPLINK_MQTT
  mqttBegin();
#endif
  delay(50);
  sayf("# HICORE unit %s ready: Build %c (%s)", UNIT_SERIAL, (char)RIG_BUILD, RIG_BUILD == 'A' ? "CAN from the Uno" : "sensors on this board");
#if RIG_BUILD == 'B'
  sayf("# accelerometer %s, temperature probe %s; pump OFF until you type prime or duty 70", adxlOk ? "ok" : "not found", probe.present() ? "ok" : "not found");
#else
#if HC_MCP2515
  sayf("# MCP2515 %s at 250 kbit/s on CS GPIO%d", canStarted ? "started" : "FAILED to start", HC_CAN_CS);
#else
  sayf("# CAN controller %s at 250 kbit/s on GPIO%d (TX) and GPIO%d (RX)", canStarted ? "started" : "FAILED to start", PIN_CAN_TX, PIN_CAN_RX);
#endif
#endif
  printHello();
}

}  // namespace unit
