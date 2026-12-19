// Settings for the ESP32 HICORE unit. The same file sits in esp32_hicore (one loop) and esp32_hicore_rtos
// (FreeRTOS tasks): if you change one, copy it to the other, or run firmware/sync_common.sh.
#pragma once

// ---------------- which build ----------------
// 'A': the Uno + CAN shield reads the sensors and sends CAN frames; this board listens through an SN65HVD230.
// 'B': this board reads the sensors itself (the quick demo: no Uno, no CAN).
#define RIG_BUILD 'B'

// ---------------- identity (must match the dashboard and the cloud) ----------------
#define MACHINE_ID "HCL-0001"
#define UNIT_SERIAL "HCU-2612-0001"     // the HICORE unit's serial; also its name in AWS IoT Core
#define CUSTOMER_CODE "HCL"

// ---------------- how frames leave the board ----------------
#define FRAME_SECONDS 10                // one frame per 10 s, on the wall clock (:00, :10, :20 ...)
#define UPLINK_SERIAL 1                 // JSON lines on USB; the "Connect board" page on the flow site forwards them
#define UPLINK_MQTT 0                   // straight to AWS IoT Core over Wi-Fi: needs secrets.h (copy secrets.example.h)

// ---------------- pins: GPIO numbers ----------------
// GPIO numbers are the same on the 30-pin micro-USB board and the 38-pin Type-C board; only where they sit on the
// header differs (see firmware/README.md). Never use GPIO 0, 2, 5, 12, 15 (read at boot) or 6-11 (flash).
#define PIN_LED_R 16
#define PIN_LED_G 17
#ifndef HC_MCP2515
#define HC_MCP2515 0
#endif
#if HC_MCP2515 && RIG_BUILD == 'A'
#define PIN_LED_B 25
#else
#define PIN_LED_B 18
#endif
#define PIN_CAN_TX 13                   // Build A: to the SN65HVD230's CTX (D)
#define PIN_CAN_RX 35                   // Build A: from its CRX (R); an input-only pin is enough for receive
#define PIN_SDA 21                      // Build B: ADXL345, straight at 3.3 V
#define PIN_SCL 22
#define PIN_ADXL_INT1 19                // Build B: FIFO watermark interrupt (the FreeRTOS version waits on it)
#define PIN_ONEWIRE 4                   // Build B: DS18B20 data, 4.7 kOhm to 3V3
#define PIN_FLOW 27                     // Build B: YF-S201 pulses through level-converter channel 2
#define PIN_SONAR_TRIG 26               // Build B: HC-SR04 TRIG through converter channel 3
#define PIN_SONAR_ECHO 25               // Build B: HC-SR04 ECHO through converter channel 1
#define PIN_LDR 34                      // Build B: photoresistor divider tap (ADC1, works with Wi-Fi on)
#define PIN_PUMP_PWM 23                 // Build B: L298N ENA, 10 kOhm to GND

// ---------------- pump (Build B; in Build A the Uno runs the pump) ----------------
#define PUMP_MIN_DUTY 45                // %: lowest duty at which your pump still starts (measure it)
#define PUMP_PWM_HZ 500                 // the L298's enable input switches cleanly only up to about 1 kHz
#define AUTO_PRIME_AT_BOOT 0            // 1 = run the priming routine on power-up, then hold this duty:
#define AUTO_DUTY 70

// ---------------- conversions to the cloud's units ----------------
#define FLOW_PULSES_PER_LITRE 450.0f    // YF-S201 datasheet value; replace with your jug calibration
#define ADXL_RATE_HZ 800                // Build B reads the accelerometer at 800 samples a second
#define TANK_SENSOR_TO_FLOOR_MM 105.0f  // ultrasonic face to container floor. Also settable: tank <to_floor> <full>
#define TANK_FULL_DEPTH_MM 75.0f        // water depth that counts as 100 % level
#define PART_BASE_PER_ML 180.0f         // particles reported at the clean-water light level (the fleet's normal)
#define PART_DOUBLING_PCT 4.0f          // every 4 % of light lost doubles the particle estimate
#define AIR_BASE_INDEX 1.5f             // air index with steady, bubble-free water
#define AIR_PER_FLICKER_PCT 2.0f        // air index added per 1 % of extra light flicker
#define RPM_IDLE 1000                   // engine-speed stand-in: lowest running duty maps to this ...
#define RPM_FULL 1850                   // ... and 100 % duty to this (the simulated fleet's digging speed)

#ifndef HC_EQUIVALENT
#define HC_EQUIVALENT 0
#endif
#define HC_CAN_CS 21
#define HC_CAN_CLOCK MCP_8MHZ
#define HC_LOCAL_INVERT 0
