See [the telemetry v1 guide](../prognostics/README.md) for calibrated conversion, wiring, target limits and the optional MCP2515 receiver. The settings below describe the default USB demonstration.

# HICORE rig firmware

Three sketches, one shared set of rules:

| Folder | Board | What it does |
|---|---|---|
| `uno_machine_node` | Arduino Uno R3 + Seeed CAN-BUS shield | **Build A, the machine.** Reads the rig's sensors, runs the pump, puts every reading on the CAN (Controller Area Network) line. Knows nothing about the cloud. |
| `esp32_hicore` | either ESP32 board | **The HICORE unit, one loop.** Build A: listens to the Uno's CAN frames. Build B: reads the sensors itself. Turns readings into cloud frames every 10 s. |
| `esp32_hicore_rtos` | either ESP32 board | The same HICORE unit, with every job in its own FreeRTOS task. Same files, same output. |

`common/` holds the shared files. Each sketch folder carries its own copy (the Arduino IDE only sees files inside the
sketch folder), so after changing anything in `common/` or `esp32_hicore/config.h`, run `sh sync_common.sh`.

## 1. Arduino IDE (Integrated Development Environment) setup

1. Uno: board **Arduino Uno**. Libraries (Sketch > Include Library > Manage Libraries): **autowp-mcp2515**, **OneWire**, **DallasTemperature**.
2. ESP32: add the Espressif board package (File > Preferences > Additional boards manager URLs:
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json`, then Tools > Board > Boards Manager > "esp32").
   Pick **ESP32 Dev Module** for *both* of your boards. Libraries: **OneWire**, **DallasTemperature** (Build B), **PubSubClient** (only for the Wi-Fi route).
   The code works with both the newer and the older ESP32 board package.
3. Serial Monitor: **115200 baud**, line ending **Newline**. Type `help` on either board.

**Office network:** the ESP32 board package downloads from GitHub, which the office blocks. If the Boards Manager
fails: install it once on a machine with normal internet and copy the `Arduino15/packages/esp32` folder across, or ask
IT to allow `espressif.github.io` and `github.com/espressif`. The Uno needs nothing from GitHub.

**Uploading to the ESP32:** if the upload stops at `Connecting....`, hold the **BOOT** button until it starts writing.

## 2. Choose the build

`esp32_hicore/config.h` (and the same file in `esp32_hicore_rtos`):

```c
#define RIG_BUILD 'B'   // 'A' = Uno + CAN shield reads the sensors; 'B' = this ESP32 reads them (quick demo)
```

Same code on both ESP32 boards: the GPIO (General-Purpose Input/Output) numbers are identical, only their place on the header differs.

## 3. Wiring

Power: bench supply CH1 12 V to the L298N motor input; CH2 5 V to the sensor rail. The boards run from USB.
**All grounds join at one breadboard row.** The L298N's 5 V regulator jumper stays on; its 5 V pin is not used.

### Build B: ESP32 reads everything

| Part | Part pin | ESP32 GPIO | Through | Notes |
|---|---|---|---|---|
| ADXL345 (GY-291) | VCC / GND | 3V3 / GND | | runs at 3.3 V straight |
| | SDA / SCL | 21 / 22 | | module has its own pull-ups |
| | INT1 | 19 | | FIFO (first-in, first-out buffer) interrupt; used by the FreeRTOS version |
| | CS / SDO | 3V3 / GND | | CS high = I²C (Inter-Integrated Circuit) mode; SDO low = address 0x53 |
| DS18B20 probe | red / black | 3V3 / GND | | |
| | yellow (DQ) | 4 | | **4.7 kΩ from DQ to 3V3** |
| YF-S201 flow | red / black | 5 V rail / GND | | needs 5 V |
| | yellow (pulse) | 27 | level converter ch 2 | 5 V pulses must not reach the ESP32 |
| HC-SR04 | VCC / GND | 5 V rail / GND | | needs 5 V |
| | TRIG | 26 | level converter ch 3 | |
| | ECHO | 25 | level converter ch 1 | ECHO is a 5 V output |
| Level converter | HV / LV / GND | 5 V rail / 3V3 / GND | | |
| Four-pin LDR | AO | 34 | | Use 3.3 V compatible AO. Leave DO open |
| L298N | ENA | 23 | | **remove the ENA jumper; 10 kΩ from ENA to GND** keeps the pump off while the ESP32 boots |
| | IN1 / IN2 | 3V3 / GND | | one direction only |
| | OUT1 / OUT2 | pump + / − | | |
| RGB LED (common cathode) | R / G / B | 16 / 17 / 18 | 220 Ω each | long leg to GND |

### Build A: Uno + CAN shield is the machine, ESP32 listens

| Part | Part pin | Uno pin | Notes |
|---|---|---|---|
| CAN-BUS shield | stacked on the Uno | D10 (CS), D11–D13 (SPI, Serial Peripheral Interface), D2 (INT) | shield **v1.0** uses D10. A later shield uses D9, which clashes with the pump: check the label |
| YF-S201 | yellow | D3 | red to 5 V rail |
| DS18B20 | yellow | D4 | **4.7 kΩ to 5 V** |
| L298N | ENA | D9 | 10 kΩ to GND, IN1/IN2 to 5 V/GND |
| Four-pin LDR | AO | A0 | DO unconnected, common ground |
| Filter / pump pots | wipers | A1 / A2 | Ends to GND and Uno ADC reference supply |
| White / red / green LEDs | current-limited inputs | D7 / D8 / A3 | See calibration guide |
| HC-SR04 | TRIG / ECHO | D5 / D6 | direct, both run at 5 V |
| ADXL345 | SDA / SCL | A4 / A5 | through the level converter (Uno is 5 V, ADXL is 3.3 V); INT1 not used |

| ESP32 GPIO | SN65HVD230 CAN transceiver | Notes |
|---|---|---|
| 3V3 / GND | 3V3 / GND | the transceiver runs at 3.3 V |
| 13 | CTX (D) | |
| 35 | CRX (R) | GPIO 35 is input-only, fine for receiving |
| | CANH / CANL | to the shield's CANH / CANL, twisted pair, 120 Ω at each end (shield and transceiver boards both have one) |
| 16 / 17 / 18 | | RGB LED, as in Build B |

### Where those GPIOs sit on your two boards (antenna up, USB down)

| GPIO | 30-pin micro-USB board (DOIT) | 38-pin Type-C board (DevKitC layout) |
|---|---|---|
| 34, 35 | left side, 4th and 5th from top | left side, 5th and 6th from top |
| 25, 26, 27 | left side, 8th–10th | left side, 9th–11th |
| 13 | left side, 13th (above GND) | left side, 15th (below GND) |
| 23, 22 | right side, 1st and 2nd | right side, 2nd and 3rd (below GND) |
| 21 | right side, 5th | right side, 6th |
| 19, 18 | right side, 6th and 7th | right side, 8th and 9th |
| 17, 16 | right side, 9th and 10th (printed TX2, RX2) | right side, 11th and 12th |
| 4 | right side, 11th | right side, 13th |

Go by the printed labels; positions are a guide. **If the metal can on the 38-pin board says WROVER**, GPIO 16
and 17 are wired to its extra memory: move the LED's red and green to GPIO 32 and 33 in `config.h`.
Never use GPIO 0, 2, 5, 12, 15 (read at power-up) or 6–11 (wired to the flash memory).

## 4. Bring-up order

1. Flash with **nothing connected** to the sensor pins, open the Serial Monitor: it must boot and print frames with
   every sensor value `null`. That is the cloud path working on its own.
2. Plug the sensors in one by one. Each one's value turns from `null` to a number within 10 s
   (the temperature probe within 5 s, it is searched for every 5 s).
3. Type `prime`, then `duty 70` (Build B on the ESP32, Build A on the Uno).
4. Open **hicore-flow.vercel.app/bridge** in Chrome or Edge on the lab PC, Connect board, choose the board's port.

## 5. What goes to the cloud

Every 10 s, on the wall clock (:00, :10, :20 …), one line on USB:

```
@HICORE {"v":1,"machine_id":"HCL-0001","unit":"HCU-2612-0001","source":"rig","boot":3,"build":"B","frames":[{
  "ts":"2026-12-18T05:47:00Z","seq":41,"state":"travel","op_hours":1.214,
  "oil_temperature_c":27.5,"oil_flow_lpm":3.36,"oil_level_pct":85.3,"pump_vibration_rms_mm_s":1.44,
  "oil_particles_ge_4um_per_ml":180,"oil_air_index":1.5,"engine_speed_rpm":1541,
  "pump_case_drain_flow_lpm":null,"pump_inlet_pressure_bar_g":null, ... (sensors the rig doesn't have: always null)
  "rig":{"flags":128,"duty_pct":80.0,"distance_mm":41.0,"light_pct":61.99,"flicker_pct":0.46}}]}
```

The bridge page forwards it; the cloud stores numbers and skips every `null` (a missing sensor is never stored as 0).
`rig` is diagnostics for the bridge page; the cloud ignores it.

| Cloud field | From | Becomes `null` when |
|---|---|---|
| `oil_temperature_c` | DS18B20 | probe not found (searched every 5 s), or it reads −127 / 85 °C at power-up |
| `oil_flow_lpm` | YF-S201, 450 pulses per litre | the pump ran 3 s without one pulse (sensor unplugged, or no water moving); stays `null` until a pulse arrives |
| `oil_level_pct` | HC-SR04, median of 5 pings a second | no echo (an unplugged sensor's ECHO reads "always high"), or a distance far outside the container |
| `pump_vibration_rms_mm_s` | ADXL345 at 800 (ESP32) / 400 (Uno) samples a second | the chip does not answer on I²C |
| `oil_particles_ge_4um_per_ml` | photoresistor: light lost against clean water | light reading stuck at a rail or with zero variance, or no clean-water level yet |
| `oil_air_index` | photoresistor flicker | same as particles |
| `engine_speed_rpm`, `state` | pump duty (stand-in for engine speed) | Build A with no CAN from the Uno |
| case drain, water | not fitted on the rig | always |
| Four gauge pressures | two potentiometers on Build A | default mode, rails or missing readings |

A value counts for a frame only if the sensor gave enough good readings in those 10 s, so a loose wire that
works half the time reads `null`, not a misleading number.

**Clean-water level:** the first 30 s after power-up are taken as clean water. To store it for good, type
`cal clean` with clean water flowing. **Tank:** `tank 105 75` = sensor face 105 mm above the floor, 75 mm of water = 100 %.

## 6. Status light

| Light | Meaning |
|---|---|
| blue, steady | no answer from the cloud for 60 s (bridge page closed, or cloud disconnected) |
| blue, breathing | cloud reached; it is still learning this machine's normal (its first 50 pump-hours), or has no grade yet |
| green / amber / red | the cloud's grade: ok / plan / act |
| two dark blinks every 4 s | at least one sensor value is `null` |
| red, fast blink | the pump stopped itself: no flow for 5 s |

## 7. Pump priming (no disconnecting anything)

The container outlet is in its floor, the suction hose slopes **down** to the pump, and the pump's outlet points **up**.
Filling the container floods the pump; air rises out of the outlet by itself. `prime` then runs the pump at full
speed for up to 5 s, waits 3 s for trapped air to rise, and tries again (4 tries). Flow pulses = primed.
**Dry-run guard:** while running, 5 s without a flow pulse stops the pump. `guard off` disables it (only for tests
without the flow sensor).

## 8. Is FreeRTOS needed here?

The ESP32's Arduino core already *is* FreeRTOS: `setup()` and `loop()` run as one task, Wi-Fi runs in its own tasks
on the other core. The question is only whether our jobs get their own tasks.

For this rig the one-loop sketch is enough: the fastest job (emptying the accelerometer's 32-sample buffer, which
fills in 40 ms) needs a visit every few milliseconds, and every job returns in well under a millisecond.
The FreeRTOS version earns its keep when something can block: a Wi-Fi reconnect or a TLS (Transport Layer Security)
handshake stalls a single loop for 1–3 s, so sampling stops; in its own task on the other core it doesn't, and
frames queue (up to 5 minutes) until the link is back. It also gives exact periods (`vTaskDelayUntil`) and lets the
accelerometer wake its task by interrupt instead of being polled. The price: shared readings need a mutex, and
anything with tight timing must not rely on not being interrupted (which is why the echo is timed by an interrupt).

## 9. Tests without hardware

`tests/run_tests.sh` builds all three sketches on a normal PC against a simulated rig (pins, interrupts,
accelerometer, flow pulses, echoes, CAN), runs them (both builds, sensors present, unplugged at power-up,
unplugged and replugged while running, Build A fed by the Uno's own CAN frames), and passes every frame through the
cloud's own storing code to prove it is accepted.
