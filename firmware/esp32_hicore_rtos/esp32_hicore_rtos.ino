// HICORE unit on an ESP32 DevKit, scheduled by FreeRTOS tasks.
//
// Same jobs, same files (hicore_unit.h, hicore_rig.h, config.h) as esp32_hicore; only the scheduling differs.
// The Arduino core already runs on FreeRTOS: setup() and loop() are one task ("loopTask", priority 1, core 1) and
// Wi-Fi runs in tasks on core 0. This sketch makes the jobs separate tasks, each at the priority its timing needs:
//
//   task     prio core  wakes                              does
//   vib        4    1   ADXL345 FIFO interrupt (20 ms)     reads the accelerometer, integrates vibration  (Build B)
//   can        4    1   a CAN frame arriving               decodes the Uno's frames                       (Build A)
//   fast       3    1   every 10 ms, exactly               light sample; flow and pump every 100 ms       (Build B)
//   slow       2    1   every 200 ms                       ultrasonic ping; temperature each second       (Build B)
//   frame      2    1   the next 10 s mark                 closes the window, queues the frame
//   uplink     1    0   a frame in the queue               prints it / publishes it (may block on the network)
//   cmd        1    1   every 20 ms                        serial commands, hour meter
//   led        1    1   every 20 ms                        status light
//
// What this buys: a blocked uplink (Wi-Fi reconnecting, TLS handshake) no longer pauses sampling; the queue keeps
// up to 30 frames (5 minutes) until it recovers. What it costs: shared data needs a mutex (HC_LOCK below), and
// output a second one, so lines from different tasks never mix. Type status to see each task's spare stack.
#include <Arduino.h>

static SemaphoreHandle_t dataMutex, outMutex;
#define HC_LOCK() xSemaphoreTake(dataMutex, portMAX_DELAY)
#define HC_UNLOCK() xSemaphoreGive(dataMutex)
#define HC_OUT_LOCK() xSemaphoreTake(outMutex, portMAX_DELAY)
#define HC_OUT_UNLOCK() xSemaphoreGive(outMutex)
static void printTasks();
#define HC_STATUS_EXTRA() printTasks()
#include "hicore_unit.h"

static QueueHandle_t frameQ;
static TaskHandle_t hVib = nullptr, hFast = nullptr, hSlow = nullptr, hCan = nullptr, hFrame = nullptr, hUp = nullptr, hCmd = nullptr, hLed = nullptr;

#if RIG_BUILD == 'B'
// The ADXL345 raises INT1 when its FIFO holds 16 samples. The interrupt only wakes the vib task.
static void IRAM_ATTR adxlIsr() {
  BaseType_t woken = pdFALSE;
  if (hVib) vTaskNotifyGiveFromISR(hVib, &woken);
  portYIELD_FROM_ISR(woken);
}
static void taskVib(void *) {
  for (;;) {
    ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(25));      // the interrupt, or 25 ms if INT1 is not wired
    unit::vibPoll(millis());
  }
}
static void taskFast(void *) {
  TickType_t wake = xTaskGetTickCount();
  uint16_t k = 0;
  for (;;) {
    vTaskDelayUntil(&wake, pdMS_TO_TICKS(10));         // exactly every 10 ms, however long the last pass took
    unit::ldrSample();
    if (++k % 10 == 0) unit::tick100(millis());
    if (k >= 100) { k = 0; unit::light1s(millis()); }
  }
}
static void taskSlow(void *) {
  TickType_t wake = xTaskGetTickCount();
  uint8_t k = 0;
  for (;;) {
    vTaskDelayUntil(&wake, pdMS_TO_TICKS(200));
    unit::sonarPing();
    if (++k >= 5) { k = 0; unit::slow1s(millis()); }
  }
}
#else
static void taskCan(void *) {
  for (;;) unit::canPoll(1000);                        // sleeps in the CAN driver's queue until a frame arrives
}
#endif

static void taskFrame(void *) {
  static unit::Frame f;
  for (;;) {
    uint32_t ms = unit::msToNextWindow();
    vTaskDelay(pdMS_TO_TICKS(ms ? ms : 1));
    if (!unit::windowDue()) continue;
    unit::closeWindow(f);
    if (xQueueSend(frameQ, &f, 0) != pdTRUE) {          // 5 minutes of frames waiting: drop the oldest
      unit::Frame old;
      xQueueReceive(frameQ, &old, 0);
      xQueueSend(frameQ, &f, 0);
    }
  }
}
static void taskUplink(void *) {
  static unit::Frame f;
  static char json[2304];
  for (;;) {
    unit::uplinkService();
    if (xQueueReceive(frameQ, &f, pdMS_TO_TICKS(200)) == pdTRUE && unit::frameToJson(f, json, sizeof json) > 0)
      unit::sendFrame(json, f);
  }
}
static void taskCmd(void *) {
  uint32_t t1s = millis();
  for (;;) {
    unit::serialService();
    if (millis() - t1s >= 1000) { t1s += 1000; unit::hours1s(); }
    vTaskDelay(pdMS_TO_TICKS(20));
  }
}
static void taskLed(void *) {
  for (;;) { unit::ledTick(millis()); vTaskDelay(pdMS_TO_TICKS(20)); }
}

static void printTasks() {
  struct { const char *name; TaskHandle_t h; } t[] = {{"vib", hVib}, {"can", hCan}, {"fast", hFast}, {"slow", hSlow},
                                                     {"frame", hFrame}, {"uplink", hUp}, {"cmd", hCmd}, {"led", hLed}};
  for (auto &x : t)
    if (x.h) unit::sayf("# task %-6s spare stack %u bytes", x.name, (unsigned)uxTaskGetStackHighWaterMark(x.h));
  unit::sayf("# frames waiting %u, free heap %u bytes", (unsigned)uxQueueMessagesWaiting(frameQ), (unsigned)ESP.getFreeHeap());
}

void setup() {
  dataMutex = xSemaphoreCreateMutex();
  outMutex = xSemaphoreCreateMutex();
  frameQ = xQueueCreate(30, sizeof(unit::Frame));
  unit::begin();
#if RIG_BUILD == 'B'
  xTaskCreatePinnedToCore(taskVib, "vib", 4096, nullptr, 4, &hVib, 1);
  pinMode(PIN_ADXL_INT1, INPUT_PULLDOWN);              // the ADXL345 drives INT1 high; pulled down if unplugged
  attachInterrupt(digitalPinToInterrupt(PIN_ADXL_INT1), adxlIsr, RISING);
  xTaskCreatePinnedToCore(taskFast, "fast", 4096, nullptr, 3, &hFast, 1);
  xTaskCreatePinnedToCore(taskSlow, "slow", 4096, nullptr, 2, &hSlow, 1);
#else
  xTaskCreatePinnedToCore(taskCan, "can", 4096, nullptr, 4, &hCan, 1);
#endif
  xTaskCreatePinnedToCore(taskFrame, "frame", 6144, nullptr, 2, &hFrame, 1);
  xTaskCreatePinnedToCore(taskUplink, "uplink", UPLINK_MQTT ? 12288 : 6144, nullptr, 1, &hUp, 0);
  xTaskCreatePinnedToCore(taskCmd, "cmd", 6144, nullptr, 1, &hCmd, 1);
  xTaskCreatePinnedToCore(taskLed, "led", 2048, nullptr, 1, &hLed, 1);
}

void loop() { vTaskDelete(nullptr); }    // every job lives in a task above, so the Arduino loop task ends itself
