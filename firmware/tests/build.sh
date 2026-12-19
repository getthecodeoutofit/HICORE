#!/bin/sh
# Builds every sketch against the simulated world. Usage: sh build.sh  (from firmware/tests)
set -e
CXX="g++ -std=gnu++17 -O1 -Wall -Wextra -Wno-unused-parameter -Wno-unused-function -Istubs"
mkdir -p out
$CXX -DBOARD_UNO -DSKETCH='"../uno_machine_node/uno_machine_node.ino"' -x c++ harness.cpp stubs/sim.cpp -o out/uno
for B in A B; do
  rm -rf out/esp32_$B out/rtos_$B && cp -r ../esp32_hicore out/esp32_$B && cp -r ../esp32_hicore_rtos out/rtos_$B
  sed -i "s/#define RIG_BUILD 'B'/#define RIG_BUILD '$B'/" out/esp32_$B/config.h out/rtos_$B/config.h
  $CXX -DBOARD_ESP32 -DSKETCH="\"out/esp32_$B/esp32_hicore.ino\"" -x c++ harness.cpp stubs/sim.cpp -o out/esp32_$B.bin
  $CXX -DBOARD_ESP32 -DSKETCH="\"out/rtos_$B/esp32_hicore_rtos.ino\"" -x c++ harness.cpp stubs/sim.cpp -o out/rtos_$B.bin
  $CXX -DBOARD_ESP32 -DESP_ARDUINO_VERSION_MAJOR=2 -DSKETCH="\"out/esp32_$B/esp32_hicore.ino\"" -x c++ harness.cpp stubs/sim.cpp -o out/esp32_${B}_core2.bin
done
echo "built: uno, esp32 A/B (core 3 and core 2 LEDC API), rtos A/B"
