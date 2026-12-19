// Minimal Arduino API for host tests (Uno and ESP32 flavours). Not part of the firmware.
#pragma once
#include <cstdint>
#include <cstddef>
#include <cstring>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cctype>
#include <cstdarg>
#include <string>
#include "sim.h"
using std::isnan; using std::isinf;
typedef bool boolean; typedef uint8_t byte;
#define HIGH 1
#define LOW 0
#define INPUT 0x01
#define OUTPUT 0x03
#define INPUT_PULLUP 0x05
#define INPUT_PULLDOWN 0x09
#define RISING 0x01
#define FALLING 0x02
#define CHANGE 0x03
#define HEX 16
#define DEC 10
#define A0 14
#define A1 15
#define A2 16
#define A3 17
#define A4 18
#define A5 19
#define IRAM_ATTR
class __FlashStringHelper;
#define F(s) (reinterpret_cast<const __FlashStringHelper *>(s))
#ifndef ESP_ARDUINO_VERSION_MAJOR
#define ESP_ARDUINO_VERSION_MAJOR 3
#endif
uint32_t millis(); uint32_t micros(); void delay(uint32_t ms); void delayMicroseconds(uint32_t us);
void pinMode(uint8_t p, uint8_t m); void digitalWrite(uint8_t p, uint8_t v); int digitalRead(uint8_t p);
int analogRead(uint8_t p); void analogWrite(uint8_t p, int v); uint32_t analogReadMilliVolts(uint8_t p);
unsigned long pulseIn(uint8_t p, uint8_t state, unsigned long timeout);
inline int digitalPinToInterrupt(int p) { return p; }
void attachInterrupt(int irq, void (*fn)(), int mode);
void noInterrupts(); void interrupts();
// ESP32 LEDC (both API generations)
bool ledcAttach(uint8_t pin, uint32_t freq, uint8_t bits); bool ledcWrite(uint8_t pinOrCh, uint32_t duty);
uint32_t ledcSetup(uint8_t ch, uint32_t freq, uint8_t bits); void ledcAttachPin(uint8_t pin, uint8_t ch);
class Print {
 public:
  virtual ~Print() {}
  virtual size_t write(uint8_t c) = 0;
  size_t write(const char *s) { size_t n = 0; while (*s) n += write((uint8_t)*s++); return n; }
  size_t print(const char *s) { return write(s); }
  size_t print(const __FlashStringHelper *s) { return write(reinterpret_cast<const char *>(s)); }
  size_t print(char c) { return write((uint8_t)c); }
  size_t print(int v, int base = DEC) { char b[24]; snprintf(b, sizeof b, base == HEX ? "%X" : "%d", v); return write(b); }
  size_t print(unsigned v, int base = DEC) { char b[24]; snprintf(b, sizeof b, base == HEX ? "%X" : "%u", v); return write(b); }
  size_t print(long v, int base = DEC) { char b[24]; snprintf(b, sizeof b, base == HEX ? "%lX" : "%ld", v); return write(b); }
  size_t print(unsigned long v, int base = DEC) { char b[24]; snprintf(b, sizeof b, base == HEX ? "%lX" : "%lu", v); return write(b); }
  size_t print(double v, int dp = 2) { char b[40]; snprintf(b, sizeof b, "%.*f", dp, v); return write(b); }
  size_t println() { return write((uint8_t)'\n'); }
  template <typename T> size_t println(T v) { size_t n = print(v); return n + println(); }
  template <typename T> size_t println(T v, int x) { size_t n = print(v, x); return n + println(); }
};
class HardwareSerial : public Print {
 public:
  void begin(unsigned long) {}
  void setTxBufferSize(size_t) {}
  int available() { return (int)sim.serialIn.size(); }
  int read() { if (sim.serialIn.empty()) return -1; char c = sim.serialIn.front(); sim.serialIn.pop_front(); return (unsigned char)c; }
  size_t write(uint8_t c) override { sim.serialOut.push_back((char)c); return 1; }
  using Print::write;
};
extern HardwareSerial Serial;
struct EspClass { uint32_t getFreeHeap() { return 200000; } };
extern EspClass ESP;

// ---- FreeRTOS, as the ESP32 Arduino core provides it (declarations only: the FreeRTOS sketch is compile-checked) ----
typedef void *SemaphoreHandle_t; typedef void *QueueHandle_t; typedef void *TaskHandle_t;
typedef uint32_t TickType_t; typedef int BaseType_t; typedef unsigned UBaseType_t;
#define pdTRUE 1
#define pdFALSE 0
#define portMAX_DELAY 0xFFFFFFFFu
#define pdMS_TO_TICKS(ms) ((TickType_t)(ms))
SemaphoreHandle_t xSemaphoreCreateMutex(); BaseType_t xSemaphoreTake(SemaphoreHandle_t, TickType_t); BaseType_t xSemaphoreGive(SemaphoreHandle_t);
QueueHandle_t xQueueCreate(UBaseType_t len, UBaseType_t size); BaseType_t xQueueSend(QueueHandle_t, const void *, TickType_t);
BaseType_t xQueueReceive(QueueHandle_t, void *, TickType_t); UBaseType_t uxQueueMessagesWaiting(QueueHandle_t);
BaseType_t xTaskCreatePinnedToCore(void (*fn)(void *), const char *, uint32_t stackBytes, void *, UBaseType_t prio, TaskHandle_t *, BaseType_t core);
void vTaskDelay(TickType_t); void vTaskDelayUntil(TickType_t *, TickType_t); TickType_t xTaskGetTickCount();
uint32_t ulTaskNotifyTake(BaseType_t, TickType_t); void vTaskNotifyGiveFromISR(TaskHandle_t, BaseType_t *);
#define portYIELD_FROM_ISR(x) (void)(x)
UBaseType_t uxTaskGetStackHighWaterMark(TaskHandle_t); void vTaskDelete(TaskHandle_t);
