// HICORE rig, Build A: the machine node (Arduino Uno R3 + Seeed CAN-BUS shield v1.0).
//
// It plays the excavator's own electronics: reads the rig's sensors, runs the pump, and puts every reading on
// HICORE's CAN line for the HICORE unit (the ESP32) to pick up. It knows nothing about the cloud.
//
//   0x120 every 100 ms: flow, vibration, ultrasonic distance, pump duty
//   0x121 every second: oil temperature, light, light flicker, status flags
//   CAN line: 250 kbit/s, standard IDs; the shield's MCP2515 runs from a 16 MHz crystal.
//
// Wiring (Build A pin map; the circuit is on the rig build sheet):
//   D2  CAN shield INT (fixed by the shield, unused here)     D10-D13  CAN shield SPI (CS on D10 on v1.0)
//   D3  YF-S201 SIG (hardware interrupt)                       D4       DS18B20 DQ, 4.7 kOhm to 5V
//   D9  L298N ENA, 10 kOhm to GND (Timer1 PWM, about 490 Hz)   A0       photoresistor divider tap
//   A1  HC-SR04 TRIG     A2  HC-SR04 ECHO                       A4/A5    ADXL345 SDA/SCL through the level converter
//   Sensors take 5 V from bench CH2; the Uno itself runs from USB. All grounds join at one breadboard row.
//
// Libraries (Arduino IDE > Library Manager): "autowp-mcp2515", "OneWire", "DallasTemperature".
// Serial monitor at 115200 baud, line ending "Newline". Type help for the commands.
#include <SPI.h>
#include <mcp2515.h>
#define RIG_SENSORS 1
#include "hicore_rig.h"

// ---------------- settings ----------------
const uint8_t PIN_CAN_CS = 10;         // Seeed shield v1.0. From v1.1 Seeed moved it to D9: check the pads under it
const uint8_t PIN_FLOW = 3;
const uint8_t PIN_ONEWIRE = 4;
const uint8_t PIN_PUMP = 9;
const uint8_t PIN_LDR = A0;
const uint8_t PIN_TRIG = 5;
const uint8_t PIN_ECHO = 6;
const uint8_t PUMP_MIN_DUTY = 45;      // %: the lowest duty at which your pump still starts (measure it)
const float PULSES_PER_LITRE = 450.0f; // YF-S201; calibrate with a measuring jug
const uint16_t ADXL_RATE_HZ = 400;     // I2C runs at 100 kHz through the level converter, so 400 Hz is the most
                                       // the Uno reads comfortably (about a third of its time)

// ---------------- state ----------------
MCP2515 can(PIN_CAN_CS);
OneWire oneWire(PIN_ONEWIRE);
DallasTemperature ds(&oneWire);
TempProbe temp;
FlowMeter flow;
LightStats light;
VibRms vib;
Pump pump;

bool canOk = false, loopback = false, adxlOk = false;
uint8_t fastCount = 0, slowCount = 0;
uint16_t canFails = 0;
float vib100 = 0; bool vib100Ok = false;          // vibration RMS of the last 100 ms
float distBuf[5]; uint8_t distN = 0, pingsThisSecond = 0, echoesThisSecond = 0;
float distLast = 0; bool distOk = false;
float tempLast = 0; bool tempOk = false; uint32_t tempAt = 0;
float lightPct = 0, flickPct = 0; bool lightOk = false;
uint8_t flagsLast = 0;
bool flowSuspect = false;
uint32_t tAdxl = 0, tLdr = 0, tFast = 0, tSlow = 0, tPing = 0, tAdxlRetry = 0;

void flowIsr() { flow.pulses++; }
void setPump(float pct) { analogWrite(PIN_PUMP, (int)(pct * 2.55f + 0.5f)); }

// One ultrasonic ping. Distance in mm, or -1 when no echo came back within 20 ms (about 3.4 m).
// With the echo pin pulled up, an unplugged sensor reads "always high", which pulseIn reports as no echo.
float ping() {
  digitalWrite(PIN_TRIG, LOW); delayMicroseconds(3);
  digitalWrite(PIN_TRIG, HIGH); delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  unsigned long us = pulseIn(PIN_ECHO, HIGH, 20000UL);
  if (us == 0) return -1;
  float mm = us * 0.1715f;                       // sound at 343 m/s, there and back: 0.343 / 2 mm per microsecond
  return (mm >= 20.0f && mm <= 2000.0f) ? mm : -1;
}

const bool LDR_INVERT=false;
const uint8_t lamps[]={7,8,A3};
LightStats redLight,greenLight;
uint8_t phase=0;
void illuminate(uint8_t channel){
  for(uint8_t i=0;i<3;i++)digitalWrite(lamps[i],i==channel?HIGH:LOW);
}
uint16_t optical(LightStats &l) {
  float mean,k;
  if(!l.take(1023,mean,k)||mean<=1||mean>=99)return rigcan::NA_U16;
  return rigcan::toU16(true,mean,.01f);
}

void sendCan(uint32_t id, const uint8_t *d) {
  if (!canOk) return;
  struct can_frame f;
  f.can_id = id; f.can_dlc = 8;
  memcpy(f.data, d, 8);
  if (can.sendMessage(&f) != MCP2515::ERROR_OK) canFails++;
}

void readLoopback() {                          // in loopback mode the MCP2515 hands our own frames back
  struct can_frame f;
  while (can.readMessage(&f) == MCP2515::ERROR_OK) {
    if (f.can_id == rigcan::ID_FAST) {
      rigcan::Fast x;
      if (!rigcan::decodeFast(f.data, f.can_dlc, x)) continue;
      if (x.counter % 10 == 0) {
        Serial.print(F("# loopback 0x120 flow ")); x.flowOk ? Serial.print(x.flowLpm, 2) : Serial.print(F("null"));
        Serial.print(F(" vib ")); x.vibOk ? Serial.print(x.vibMmS, 2) : Serial.print(F("null"));
        Serial.print(F(" dist ")); x.distOk ? Serial.print(x.distMm, 1) : Serial.print(F("null"));
        Serial.print(F(" duty ")); Serial.println(x.dutyPct, 1);
      }
    } else if (f.can_id == rigcan::ID_SLOW) {
      rigcan::Slow x;
      if (!rigcan::decodeSlow(f.data, f.can_dlc, x)) continue;
      Serial.print(F("# loopback 0x121 temp ")); x.tempOk ? Serial.print(x.tempC, 2) : Serial.print(F("null"));
      Serial.print(F(" light ")); x.lightOk ? Serial.print(x.lightPct, 2) : Serial.print(F("null"));
      Serial.print(F(" flags 0x")); Serial.println(x.flags, HEX);
    }
  }
}

bool canStart(bool lb) {
  can.reset();
  if (can.setBitrate(CAN_250KBPS, MCP_16MHZ) != MCP2515::ERROR_OK) return false;
  return (lb ? can.setLoopbackMode() : can.setNormalMode()) == MCP2515::ERROR_OK;
}

void printValue(const __FlashStringHelper *name, bool ok, float v, uint8_t dp, const __FlashStringHelper *unit) {
  Serial.print(name);
  if (ok) { Serial.print(v, dp); Serial.print(unit); } else Serial.print(F("null"));
}

void status() {
  printValue(F("flow "), (flagsLast & rigcan::F_FLOW_SILENT) == 0, flow.lpm(), 2, F(" L/min"));
  printValue(F(" | vib "), vib100Ok, vib100, 2, F(" mm/s"));
  printValue(F(" | dist "), distOk, distLast, 1, F(" mm"));
  printValue(F(" | temp "), tempOk, tempLast, 2, F(" C"));
  printValue(F(" | light "), lightOk, lightPct, 1, F(" %"));
  printValue(F(" flicker "), lightOk, flickPct, 2, F(" %"));
  Serial.print(F(" | duty ")); Serial.print(pump.dutyNow(), 0);
  Serial.print(F(" % | CAN ")); Serial.print(!canOk ? F("not found") : loopback ? F("loopback") : canFails > 20 ? F("no ack") : F("ok"));
  Serial.print(F(" | flags 0x")); Serial.println(flagsLast, HEX);
}

void help() {
  Serial.println(F("# commands: duty <0-100> | prime | stop | guard on|off | loop on|off | status | help"));
  Serial.println(F("#   duty 70   run the pump at 70 % (0 stops; below the minimum is raised to the minimum)"));
  Serial.println(F("#   prime     push trapped air out of the pump, then run at the set duty"));
  Serial.println(F("#   loop on   CAN loopback: test the frames without the ESP32 (the chip hears itself)"));
}

char line[40]; uint8_t lineN = 0;
void command(char *s) {
  for (char *p = s; *p; p++) *p = tolower(*p);
  if (!strncmp(s, "duty ", 5)) { pump.cmdDuty(atoi(s + 5)); Serial.print(F("# duty target ")); Serial.println(pump.target()); }
  else if (!strcmp(s, "prime")) pump.cmdPrime();
  else if (!strcmp(s, "stop")) pump.cmdStop();
  else if (!strcmp(s, "guard on")) { pump.guard = true; Serial.println(F("# dry-run guard on")); }
  else if (!strcmp(s, "guard off")) { pump.guard = false; Serial.println(F("# dry-run guard OFF: watch the pump yourself")); }
  else if (!strcmp(s, "loop on") || !strcmp(s, "loop off")) {
    loopback = s[6] == 'n';
    canOk = canStart(loopback);
    Serial.println(canOk ? (loopback ? F("# CAN loopback on") : F("# CAN normal mode")) : F("# CAN shield not answering"));
  }
  else if (!strcmp(s, "status")) status();
  else help();
}

void setup() {
  for(uint8_t pin:lamps)pinMode(pin,OUTPUT);
  illuminate(0);
  Serial.begin(115200);
  pinMode(PIN_PUMP, OUTPUT); analogWrite(PIN_PUMP, 0);       // pump off before anything else
  pinMode(PIN_TRIG, OUTPUT); pinMode(PIN_ECHO, INPUT_PULLUP);
  pinMode(PIN_FLOW, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(PIN_FLOW), flowIsr, FALLING);
  flow.begin(PULSES_PER_LITRE);
  pump.begin(setPump, &Serial, PUMP_MIN_DUTY);
  Wire.begin(); Wire.setClock(100000);
  adxlOk = adxl::begin(adxl::RATE_400HZ);
  vib.begin(ADXL_RATE_HZ);
  temp.begin(&ds);
  SPI.begin();
  canOk = canStart(false);
  Serial.println(F("# HICORE machine node (Build A) ready"));
  Serial.print(F("# CAN shield ")); Serial.println(canOk ? F("ok, 250 kbit/s") : F("NOT FOUND: check the shield and the CS pin"));
  Serial.print(F("# ADXL345 ")); Serial.println(adxlOk ? F("ok") : F("not found"));
  Serial.print(F("# DS18B20 ")); Serial.println(temp.present() ? F("ok") : F("not found"));
  Serial.println(F("# pump is OFF. Type prime, then duty 70."));
  help();
}

void loop() {
  uint32_t now = millis();

  // Accelerometer: empty the FIFO every 10 ms (at 400 Hz it holds 80 ms, so there is plenty of margin).
  if (adxlOk && now - tAdxl >= 10) {
    tAdxl = now;
    int n = adxl::fifoCount();
    if (n < 0) adxlOk = false;
    int16_t x, y, z;
    for (int i = 0; i < n; i++) {
      if (!adxl::readSample(x, y, z)) { adxlOk = false; break; }
      vib.add(x * adxl::MM_S2_PER_LSB, y * adxl::MM_S2_PER_LSB, z * adxl::MM_S2_PER_LSB);
    }
  } else if (!adxlOk && now - tAdxlRetry >= 5000) {       // look for it again (it may have been plugged in)
    tAdxlRetry = now;
    adxlOk = adxl::begin(adxl::RATE_400HZ);
    if (adxlOk) vib.reset(true);
  }

  if (now - tLdr >= 10) { tLdr = now;
    int v=analogRead(PIN_LDR);
    if(LDR_INVERT)v=1023-v;
    if(phase>=3 && phase<40)light.add(v);
    else if(phase>=43 && phase<70)redLight.add(v);
    else if(phase>=73)greenLight.add(v);
    phase=(phase+1)%100;
    if(phase==40 || phase==70 || phase==0)illuminate(phase==40?1:phase==70?2:0);
   }      // 100 samples a second

  if (now - tPing >= 200) {                                // 5 pings a second, median of them once a second
    tPing = now; pingsThisSecond++;
    float d = ping();
    if (d > 0 && distN < 5) { distBuf[distN++] = d; echoesThisSecond++; }
  }

  float t;
  if (temp.service(now, t)) { tempLast = t; tempOk = true; tempAt = now; }
  if (tempOk && now - tempAt > 3000) tempOk = false;

  if (now - tFast >= 100) {
    tFast += 100;
    if (now - tFast > 1000) tFast = now;                    // after a long stall, don't try to catch up
    flow.tick100(now);
    bool flowing = now - flow.lastPulseMs < 1000;
    pump.tick100(now, flowing, flow.lastPulseMs);
    vib100Ok = adxlOk && vib.take(vib100, (uint16_t)(ADXL_RATE_HZ / 20));   // at least half a 100 ms block
    bool silent = flow.suspect(now, pump.dutyNow() > 0);
    flowSuspect = silent;
    rigcan::Fast f;
    f.flowOk = !silent; f.flowLpm = flow.lpm();
    f.vibOk = vib100Ok; f.vibMmS = vib100;
    f.distOk = distOk; f.distMm = distLast;
    f.dutyOk = true; f.dutyPct = pump.dutyNow();
    f.counter = fastCount++;
    uint8_t d[8]; rigcan::encodeFast(f, d);
    sendCan(rigcan::ID_FAST, d);
    if (silent) flagsLast |= rigcan::F_FLOW_SILENT;
  }

  if (now - tSlow >= 1000) {
    tSlow += 1000;
    if (now - tSlow > 5000) tSlow = now;
    // Distance: median of this second's echoes (an odd echo off the pipe or a ripple is thrown out).
    if (distN) {
      for (uint8_t i = 1; i < distN; i++) for (uint8_t j = i; j > 0 && distBuf[j - 1] > distBuf[j]; j--) { float k = distBuf[j]; distBuf[j] = distBuf[j - 1]; distBuf[j - 1] = k; }
      distLast = distBuf[distN / 2]; distOk = true;
    } else distOk = false;
    bool noEcho = pingsThisSecond > 0 && echoesThisSecond == 0;
    distN = 0; pingsThisSecond = 0; echoesThisSecond = 0;
    // Light: valid only if the tap is connected and the reading is off both rails (0 and 1023).

    lightOk = light.take(1023.0f, lightPct, flickPct) && lightPct > 1.0f && lightPct < 99.0f;
    uint8_t flags = pump.flags();
    if (flowSuspect) flags |= rigcan::F_FLOW_SILENT;
    if (!adxlOk) flags |= rigcan::F_ADXL_MISSING;
    if (noEcho) flags |= rigcan::F_SONAR_NO_ECHO;
    if (!tempOk) flags |= rigcan::F_TEMP_MISSING;
    if (!lightOk) flags |= rigcan::F_LIGHT_INVALID;
    flagsLast = flags;
    rigcan::Slow s;
    s.tempOk = tempOk; s.tempC = tempLast;
    s.lightOk = lightOk; s.lightPct = lightPct;
    s.flickOk = lightOk; s.flickPct = flickPct;
    s.flags = flags; s.counter = slowCount++;
    uint8_t d[8]; rigcan::encodeSlow(s, d);
    sendCan(rigcan::ID_SLOW, d);
    rigcan::putU16(d,analogRead(A1));
    rigcan::putU16(d+2,analogRead(A2));
    rigcan::putU16(d+4,optical(redLight));
    rigcan::putU16(d+6,optical(greenLight));
    sendCan(rigcan::ID_AUX,d);
    phase=0; illuminate(0);
    if (canFails > 20 && !loopback && slowCount % 10 == 0) Serial.println(F("# CAN: frames not acknowledged. Is the HICORE unit (ESP32 + SN65HVD230) on the line and powered?"));
    if (slowCount % 5 == 0) status();
    if (canFails > 0 && canFails < 1000) canFails = canFails > 2 ? canFails - 2 : 0;   // let it recover once acks return
  }

  if (loopback) readLoopback();

  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\r') continue;
    if (c == '\n') { line[lineN] = 0; if (lineN) command(line); lineN = 0; }
    else if (lineN < sizeof(line) - 1) line[lineN++] = c;
  }
}
