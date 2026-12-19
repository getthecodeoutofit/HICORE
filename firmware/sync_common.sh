#!/bin/sh

set -e
cd "$(dirname "$0")"
cp common/hicore_rig.h uno_machine_node/
cp common/phm_profile.h common/hicore_rig.h common/hicore_unit.h esp32_hicore/
cp common/phm_profile.h common/hicore_rig.h common/hicore_unit.h esp32_hicore/config.h esp32_hicore_rtos/
echo "shared files copied into uno_machine_node, esp32_hicore and esp32_hicore_rtos"
