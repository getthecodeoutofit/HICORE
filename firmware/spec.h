#pragma once
#define PROFILE "bench"
#define CADENCE 1000
#define HZ_FLOW 7.5
#define CLEAR_RAW 850
#define OPAQUE_RAW 120
#define INVERT 0
#define HEIGHT_CM 30
#define VIB_SCALE 0.05
#define FILTER_FS 4
#define PUMP_FS 10
const float scaleBy[]={1, 1, 1, 1, 1, 1, 1};
const float warnAt[]={70, 10, 40, 16, 1.8, 1.5, 4.5};
const float failAt[]={85, 7, 70, 10, 4.5, 2.5, 3.5};
const float directionBy[]={1, -1, 1, -1, 1, 1, -1};
const char* raw[]={"temp_ticks", "flow_pulses_per_s", "turbidity_raw", "echo_us", "vibration_raw_rms", "filter_dp_raw", "pump_dp_raw"};
const char* fields[]={"oil_temp_c", "flow_lpm", "turbidity_pct", "oil_level_cm", "vibration_rms_mms", "filter_dp_bar", "pump_dp_bar"};
