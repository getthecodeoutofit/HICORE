// hicore_rig.h: the parts of the HICORE rig firmware that the Uno (machine node) and the ESP32 (HICORE unit)
// share. The master copy is firmware/common/hicore_rig.h; firmware/sync_common.sh copies it into each sketch folder,
// because the Arduino IDE only compiles files that sit next to the .ino. Edit the master, then run the script.
//
// What is here, and why it is shared:
//   rigcan   the CAN frame map of Build A. The Uno packs frames with it and the ESP32 unpacks them with the
//            same code, so the two ends can never disagree about a byte or a scale.
//   VibRms   vibration velocity RMS (mm/s) from accelerometer samples (the cloud's pump_vibration_rms_mm_s).
//   adxl     the ADXL345 accelerometer over I2C, in FIFO stream mode.
//   Pump     pump control with a priming routine and a dry-run guard.
//   FlowMeter, LightStats, TempProbe, sonar: one small helper per sensor, each able to say "no valid reading".
//
// Before including this file define RIG_SENSORS 1 if the sketch reads the sensors (Uno, ESP32 Build B), 0 if not.
#pragma once
#include <Arduino.h>
#include <math.h>
#include <string.h>

#ifndef RIG_SENSORS
#define RIG_SENSORS 1
#endif
#if RIG_SENSORS
#include <Wire.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#endif

// ------------------------------------------------------------------------------------------------------------
// CAN frame map (Build A): two frames, standard 11-bit IDs, 8 data bytes, lowest byte first (both chips are
// little-endian, so neither end swaps bytes). A value the sender could not measure is sent as its "not available"
// pattern, and the receiver turns that pattern back into "no reading", never into a number.
// ------------------------------------------------------------------------------------------------------------
namespace rigcan {
static const uint32_t ID_AUX = 0x122;
static const uint32_t ID_FAST = 0x120;   // every 100 ms; the lower ID wins arbitration, so the fast frame gets it
static const uint32_t ID_SLOW = 0x121;   // every 1000 ms
static const uint16_t NA_U16 = 0xFFFF;
static const int16_t NA_I16 = 0x7FFF;
static const uint8_t NA_U8 = 0xFF;

// Status flags, SLOW byte 6. The ESP32 copies them into the frame's "rig" section and the bridge page shows them.
enum : uint8_t {
  F_FLOW_SILENT = 0x01,    // pump ran 3 s with no flow pulse (sensor unplugged, or no water moving); held until a pulse
  F_ADXL_MISSING = 0x02,   // accelerometer did not answer (wrong ID or no I2C reply)
  F_SONAR_NO_ECHO = 0x04,  // ultrasonic sensor gave no echo for a whole second
  F_TEMP_MISSING = 0x08,   // no DS18B20 found, or it read -127 C (disconnected)
  F_LIGHT_INVALID = 0x10,  // photoresistor tap floating, or the reading is stuck at a rail
  F_DRYRUN_STOP = 0x20,    // the dry-run guard stopped the pump
  F_PRIMING = 0x40,        // priming routine running
  F_PUMP_ON = 0x80         // pump commanded on
};

struct Fast {               // 0x120: bytes 0-1 flow, 2-3 vibration, 4-5 ultrasonic distance, 6 duty, 7 counter
  bool flowOk; float flowLpm;     // 0.01 L/min per step
  bool vibOk; float vibMmS;       // 0.01 mm/s per step
  bool distOk; float distMm;      // 0.1 mm per step: transducer face to water surface
  bool dutyOk; float dutyPct;     // 0.5 % per step
  uint8_t counter;
};
struct Slow {               // 0x121: bytes 0-1 temperature, 2-3 light, 4-5 flicker, 6 flags, 7 counter
  bool tempOk; float tempC;       // 0.01 C per step, signed
  bool lightOk; float lightPct;   // 0.01 % of full scale per step
  bool flickOk; float flickPct;   // 0.01 % per step: spread of the light reading within one second
  uint8_t flags;
  uint8_t counter;
};

static inline void putU16(uint8_t *b, uint16_t v) { b[0] = (uint8_t)(v & 0xFF); b[1] = (uint8_t)(v >> 8); }
static inline uint16_t getU16(const uint8_t *b) { return (uint16_t)(b[0] | ((uint16_t)b[1] << 8)); }

// Value -> steps. Anything not valid, negative, NaN or too big becomes "not available".
static inline uint16_t toU16(bool ok, float v, float step) {
  if (!ok) return NA_U16;
  float q = v / step + 0.5f;
  if (!(q >= 0.0f) || q > 65534.0f) return NA_U16;     // !(q >= 0) is also true for NaN
  return (uint16_t)q;
}
static inline int16_t toI16(bool ok, float v, float step) {
  if (!ok) return NA_I16;
  float q = v / step;
  if (!(q > -32767.0f && q < 32766.0f)) return NA_I16;
  return (int16_t)(q >= 0 ? q + 0.5f : q - 0.5f);
}
static inline uint8_t toU8(bool ok, float v, float step) {
  if (!ok) return NA_U8;
  float q = v / step + 0.5f;
  if (!(q >= 0.0f) || q > 254.0f) return NA_U8;
  return (uint8_t)q;
}

static inline void encodeFast(const Fast &f, uint8_t out[8]) {
  putU16(out + 0, toU16(f.flowOk, f.flowLpm, 0.01f));
  putU16(out + 2, toU16(f.vibOk, f.vibMmS, 0.01f));
  putU16(out + 4, toU16(f.distOk, f.distMm, 0.1f));
  out[6] = toU8(f.dutyOk, f.dutyPct, 0.5f);
  out[7] = f.counter;
}
static inline void encodeSlow(const Slow &s, uint8_t out[8]) {
  int16_t t = toI16(s.tempOk, s.tempC, 0.01f);
  putU16(out + 0, (uint16_t)t);
  putU16(out + 2, toU16(s.lightOk, s.lightPct, 0.01f));
  putU16(out + 4, toU16(s.flickOk, s.flickPct, 0.01f));
  out[6] = s.flags;
  out[7] = s.counter;
}
static inline bool decodeFast(const uint8_t *in, uint8_t len, Fast &f) {
  if (len != 8) return false;
  uint16_t a = getU16(in), b = getU16(in + 2), c = getU16(in + 4);
  f.flowOk = a != NA_U16; f.flowLpm = a * 0.01f;
  f.vibOk = b != NA_U16;  f.vibMmS = b * 0.01f;
  f.distOk = c != NA_U16; f.distMm = c * 0.1f;
  f.dutyOk = in[6] != NA_U8; f.dutyPct = in[6] * 0.5f;
  f.counter = in[7];
  return true;
}
static inline bool decodeSlow(const uint8_t *in, uint8_t len, Slow &s) {
  if (len != 8) return false;
  int16_t t = (int16_t)getU16(in);
  uint16_t l = getU16(in + 2), k = getU16(in + 4);
  s.tempOk = t != NA_I16;  s.tempC = t * 0.01f;
  s.lightOk = l != NA_U16; s.lightPct = l * 0.01f;
  s.flickOk = k != NA_U16; s.flickPct = k * 0.01f;
  s.flags = in[6];
  s.counter = in[7];
  return true;
}
}  // namespace rigcan

// ------------------------------------------------------------------------------------------------------------
// Vibration velocity RMS. A machine-health vibration reading is the RMS of velocity (mm/s) in a band of about
// 10 Hz to 1 kHz (ISO 10816), but an accelerometer measures acceleration. Velocity is the time integral of
// acceleration, so per axis:   a -> high-pass (removes gravity and offset) -> integrate -> high-pass (removes the
// drift that integrating any leftover offset produces) -> square and average.
// The high-pass is a one-pole "DC blocker":  y[n] = g * (x[n] - x[n-1]) + R * y[n-1],  R = 1 - 2*pi*fc/fs,
// g = (1 + R) / 2 so that its gain is exactly 1 at high frequencies (without g it would read 6-8 % high per stage).
// ------------------------------------------------------------------------------------------------------------
class VibRms {
 public:
  void begin(float fsHz, float cornerHz = 10.0f) {
    dt_ = 1.0f / fsHz;
    r_ = 1.0f - 6.2831853f * cornerHz / fsHz;
    if (r_ < 0.5f) r_ = 0.5f;
    g_ = 0.5f * (1.0f + r_);
    reset(true);
  }
  // Acceleration in mm/s^2 on three axes.
  void add(float ax, float ay, float az) {
    float a[3] = {ax, ay, az}, s = 0;
    for (int i = 0; i < 3; i++) {
      Axis &q = ax_[i];
      if (!primed_) { q.x1 = a[i]; q.y1 = 0; q.v = 0; q.vx1 = 0; q.vy1 = 0; }
      float y = g_ * (a[i] - q.x1) + r_ * q.y1;   // acceleration, gravity removed
      q.x1 = a[i]; q.y1 = y;
      q.v += y * dt_;                         // integrate to velocity (mm/s)
      float vy = g_ * (q.v - q.vx1) + r_ * q.vy1;  // remove integration drift
      q.vx1 = q.v; q.vy1 = vy;
      s += vy * vy;
    }
    primed_ = true;
    if (settle_ < 64) { settle_++; return; }  // let the filters settle before counting
    sumSq_ += s;
    n_++;
  }
  // RMS of the combined velocity vector since the last take(). False if fewer than minSamples arrived.
  bool take(float &rmsMmS, uint16_t minSamples) {
    bool ok = n_ >= minSamples;
    if (ok) rmsMmS = sqrtf((float)(sumSq_ / n_));
    sumSq_ = 0; n_ = 0;
    return ok;
  }
  void reset(bool full) { sumSq_ = 0; n_ = 0; if (full) { primed_ = false; settle_ = 0; } }
 private:
  struct Axis { float x1, y1, v, vx1, vy1; } ax_[3] = {};
  float dt_ = 0.0025f, r_ = 0.84f, g_ = 0.92f;
  double sumSq_ = 0;
  uint32_t n_ = 0;
  bool primed_ = false;
  uint16_t settle_ = 0;
};

#if RIG_SENSORS
// ------------------------------------------------------------------------------------------------------------
// ADXL345 over I2C (address 0x53 with SDO to GND; CS held high selects I2C). Stream-mode FIFO: the chip keeps the
// newest 32 samples, so the code only has to visit it before 32 samples pile up (80 ms at 400 Hz, 40 ms at 800 Hz).
// Each read of the six data registers pops one sample; a longer burst would run into other registers.
// ------------------------------------------------------------------------------------------------------------
namespace adxl {
static const uint8_t ADDR = 0x53;
static const uint8_t RATE_400HZ = 0x0C, RATE_800HZ = 0x0D;
static const float MM_S2_PER_LSB = 0.0039f * 9806.65f;   // full resolution: 3.9 mg per step

static inline bool write8(uint8_t reg, uint8_t v) {
  Wire.beginTransmission(ADDR); Wire.write(reg); Wire.write(v);
  return Wire.endTransmission() == 0;
}
static inline int read8(uint8_t reg) {
  Wire.beginTransmission(ADDR); Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return -1;
  if (Wire.requestFrom((int)ADDR, 1) != 1) return -1;
  return Wire.read();
}
// True only if a real ADXL345 answered (its ID register always reads 0xE5).
static inline bool begin(uint8_t rateCode) {
  if (read8(0x00) != 0xE5) return false;
  write8(0x2D, 0x00);            // POWER_CTL: standby while configuring
  write8(0x31, 0x09);            // DATA_FORMAT: full resolution, +/-4 g, INT active high
  write8(0x2C, rateCode);        // BW_RATE: output data rate
  write8(0x38, 0x80 | 16);       // FIFO_CTL: stream mode, watermark at 16 samples
  write8(0x2F, 0x00);            // INT_MAP: every interrupt on INT1
  write8(0x2E, 0x02);            // INT_ENABLE: watermark
  return write8(0x2D, 0x08);     // POWER_CTL: measure
}
static inline int fifoCount() { int s = read8(0x39); return s < 0 ? -1 : (s & 0x3F); }
static inline bool readSample(int16_t &x, int16_t &y, int16_t &z) {
  Wire.beginTransmission(ADDR); Wire.write(0x32);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((int)ADDR, 6) != 6) return false;
  uint8_t b[6];
  for (int i = 0; i < 6; i++) b[i] = (uint8_t)Wire.read();
  x = (int16_t)(b[0] | (b[1] << 8)); y = (int16_t)(b[2] | (b[3] << 8)); z = (int16_t)(b[4] | (b[5] << 8));
  return true;
}
}  // namespace adxl

// ------------------------------------------------------------------------------------------------------------
// YF-S201 flow sensor: F (Hz) = 7.5 x Q (L/min), i.e. 450 pulses per litre. The interrupt only counts; every
// 100 ms tick100() stores the new pulses in a 1 s ring, so the flow is always "pulses in the last second".
// At 3 L/min that is 22 pulses, a resolution of about 4 %.
// ------------------------------------------------------------------------------------------------------------
class FlowMeter {
 public:
  volatile uint32_t pulses = 0;                  // incremented by the sketch's interrupt routine
  void begin(float pulsesPerLitre) { k_ = 60.0f / pulsesPerLitre; }
  void tick100(uint32_t nowMs) {
    noInterrupts(); uint32_t p = pulses; interrupts();   // a 32-bit read is not atomic on the Uno's 8-bit CPU
    uint32_t d = p - last_;
    last_ = p;
    sum_ -= ring_[i_]; ring_[i_] = (uint16_t)(d > 65535 ? 65535 : d); sum_ += ring_[i_];
    i_ = (uint8_t)((i_ + 1) % 10);
    if (d) lastPulseMs = nowMs;
  }
  float lpm() const { return sum_ * k_; }        // pulses in the last 1 s x 60 s/min / pulses per litre
  uint32_t lastPulseMs = 0;
  // Can the reading be trusted? A stopped sensor and an unplugged one look the same (no pulses), so the only test is
  // "the pump has run for 3 s and not one pulse came". That marks the sensor suspect, and it stays suspect - its
  // reading goes out as null - until a pulse arrives, even after the pump stops. Call once per tick100.
  bool suspect(uint32_t nowMs, bool pumpOn) {
    if (pumpOn && !wasOn_) onSince_ = nowMs;      // the pump just started: give the water 3 s to get moving
    wasOn_ = pumpOn;
    if (suspect_ && lastPulseMs != suspectAt_) suspect_ = false;              // a pulse since: the sensor is alive
    uint32_t ref = (int32_t)(lastPulseMs - onSince_) > 0 ? lastPulseMs : onSince_;
    if (!suspect_ && pumpOn && nowMs - ref > 3000) { suspect_ = true; suspectAt_ = lastPulseMs; }
    return suspect_;
  }
 private:
  bool wasOn_ = false, suspect_ = false;
  uint32_t onSince_ = 0, suspectAt_ = 0;
  uint32_t last_ = 0, sum_ = 0;
  uint16_t ring_[10] = {};
  uint8_t i_ = 0;
  float k_ = 60.0f / 450.0f;
};

// ------------------------------------------------------------------------------------------------------------
// Photoresistor statistics over one second: mean light (as % of full scale) and flicker (standard deviation as %
// of the mean). Cloudy water lowers the mean; bubbles passing the beam make it flicker.
// ------------------------------------------------------------------------------------------------------------
class LightStats {
 public:
  void add(float v) { if(!n_) first_=v; else if(v!=first_) changed_=true; s_ += v; ss_ += (double)v * v; n_++; }
  // full = the reading that means 100 %. False if too few samples.
  bool take(float full, float &meanPct, float &flickPct) {
    bool ok = n_ >= 20 && changed_; changed_=false;
    if (ok) {
      double m = s_ / n_, var = ss_ / n_ - m * m;
      if (var < 0) var = 0;
      meanPct = (float)(100.0 * m / full);
      flickPct = m > 1e-6 ? (float)(100.0 * sqrt(var) / m) : 0.0f;
    }
    s_ = ss_ = 0; n_ = 0;
    return ok;
  }
 private:
  float first_=0; bool changed_=false;
  double s_ = 0, ss_ = 0;
  uint16_t n_ = 0;
};

// ------------------------------------------------------------------------------------------------------------
// DS18B20 without waiting: start a conversion, come back 800 ms later for the result (a 12-bit conversion takes up
// to 750 ms). A missing probe is looked for again every 5 s, so it can be plugged in while running.
// ------------------------------------------------------------------------------------------------------------
class TempProbe {
 public:
  void begin(DallasTemperature *ds) { ds_ = ds; scan(0); }
  bool present() const { return present_; }
  // Call often. Returns true when a new valid reading is in tempC.
  bool service(uint32_t nowMs, float &tempC) {
    if (!present_) { if (nowMs - scanAt_ >= 5000) scan(nowMs); return false; }
    if (!busy_) { ds_->requestTemperatures(); busy_ = true; t0_ = nowMs; return false; }
    if (nowMs - t0_ < 800) return false;
    busy_ = false;
    float t = ds_->getTempCByIndex(0);
    if (t == DEVICE_DISCONNECTED_C || t < -40.0f || t > 125.0f) { present_ = false; scanAt_ = nowMs; return false; }
    if (first_ && t == 85.0f) { first_ = false; return false; }    // 85 C is the power-on value, not a reading
    first_ = false;
    tempC = t;
    return true;
  }
 private:
  void scan(uint32_t nowMs) {
    scanAt_ = nowMs;
    ds_->begin();
    present_ = ds_->getDeviceCount() > 0;
    if (present_) { ds_->setResolution(12); ds_->setWaitForConversion(false); first_ = true; busy_ = false; }
  }
  DallasTemperature *ds_ = nullptr;
  bool present_ = false, busy_ = false, first_ = true;
  uint32_t t0_ = 0, scanAt_ = 0;
};
#endif  // RIG_SENSORS

// ------------------------------------------------------------------------------------------------------------
// Pump control. The pump is centrifugal and not self-priming: it only moves water once its casing is full.
// The rig feeds it by gravity from the container's bottom outlet (flooded suction), so priming only has to push
// out air caught in the casing:
//   prime: run at full speed up to 5 s; if no flow appears, stop for 3 s so the trapped air rises up the outlet
//          line, and try again, at most 4 times. Flow seen = primed: continue at the set duty.
//   dry-run guard: while running, no flow pulses for 5 s means the pump is turning in air (or the flow sensor is
//          unplugged). Either way it stops, so it can never run dry for long. "guard off" disables it for tests
//          without a flow sensor.
// The sketch passes a function that sets the PWM output (0..100 %), because the Uno and the ESP32 do it differently.
// ------------------------------------------------------------------------------------------------------------
class Pump {
 public:
  enum Mode : uint8_t { OFF, PRIMING, RUN, GUARD_STOP };
  void begin(void (*setPct)(float), Print *log, uint8_t minDuty) {
    set_ = setPct; log_ = log; minDuty_ = minDuty; out_ = 0; set_(0);
  }
  Mode mode() const { return mode_; }
  float dutyNow() const { return out_; }
  uint8_t target() const { return target_; }
  bool guard = true;
  // duty 0 stops. 1..minDuty-1 is raised to minDuty, because the pump's own driver may not start lower.
  void cmdDuty(int pct) {
    if (pct <= 0) { cmdStop(); return; }
    if (pct > 100) pct = 100;
    if (pct < minDuty_) pct = minDuty_;
    target_ = (uint8_t)pct;
    if (mode_ == OFF || mode_ == GUARD_STOP) { mode_ = RUN; runSince_ = lastTick_; }
  }
  void cmdPrime() { mode_ = PRIMING; attempt_ = 0; phaseOn_ = true; phaseAt_ = lastTick_; if (!target_) target_ = 70; say(F("# pump: priming")); }
  void cmdStop() { mode_ = OFF; target_ = 0; say(F("# pump: stopped")); }
  // Every 100 ms. flowing = flow pulses seen in the last second.
  void tick100(uint32_t nowMs, bool flowing, uint32_t lastPulseMs) {
    lastTick_ = nowMs;
    float want = 0;
    switch (mode_) {
      case OFF: case GUARD_STOP: want = 0; break;
      case PRIMING:
        if (phaseOn_) {
          want = 100;
          if (flowing && nowMs - phaseAt_ > 1000) { mode_ = RUN; runSince_ = nowMs; say(F("# pump: primed, flow seen")); }
          else if (nowMs - phaseAt_ >= 5000) { phaseOn_ = false; phaseAt_ = nowMs; attempt_++; }
        } else {
          want = 0;
          if (attempt_ >= 4) { mode_ = GUARD_STOP; say(F("# pump: no flow after 4 tries. Check the water level, the outlet valve and the suction hose. Type prime to try again.")); }
          else if (nowMs - phaseAt_ >= 3000) { phaseOn_ = true; phaseAt_ = nowMs; }
        }
        break;
      case RUN:
        want = target_;
        if (guard && nowMs - runSince_ > 5000 && nowMs - lastPulseMs > 5000) {
          mode_ = GUARD_STOP;
          say(F("# pump: no flow for 5 s, stopped (air in the pump, no water, or flow sensor unplugged). Type prime, or guard off to run without the flow sensor."));
        }
        break;
    }
    // Ramp 10 % per 100 ms (1 s from stop to full) so the start surge stays small.
    if (want > out_ + 10) out_ += 10; else if (want < out_ - 10) out_ -= 10; else out_ = want;
    if (out_ > 0 && out_ < minDuty_ && want > 0) out_ = minDuty_;
    set_(out_);
  }
  uint8_t flags() const {
    uint8_t f = 0;
    if (mode_ == GUARD_STOP) f |= rigcan::F_DRYRUN_STOP;
    if (mode_ == PRIMING) f |= rigcan::F_PRIMING;
    if (out_ > 0) f |= rigcan::F_PUMP_ON;
    return f;
  }
 private:
  void say(const __FlashStringHelper *s) { if (log_) log_->println(s); }
  void (*set_)(float) = nullptr;
  Print *log_ = nullptr;
  Mode mode_ = OFF;
  uint8_t target_ = 0, minDuty_ = 45, attempt_ = 0;
  bool phaseOn_ = false;
  float out_ = 0;
  uint32_t phaseAt_ = 0, runSince_ = 0, lastTick_ = 0;
};
