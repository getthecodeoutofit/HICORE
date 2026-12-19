# HICORE · telemetry v1 prognosis

## Reconciliation

| Signal | Telemetry v1 | Evidence |
|---|---|---|
| Oil temperature | oil_temperature_c | Measured water temperature, mapped oil proxy |
| Particles ≥4 µm per mL | oil_particles_ge_4um_per_ml | White transmission proxy, no particle counter |
| Viscosity | viscosity_cst, viscosity_drift | Derived Walther value and optical proxy for fractional change |
| Pressure | filter_inlet_pressure_bar_g, filter_outlet_pressure_bar_g, pump_inlet_pressure_bar_g, pump_outlet_pressure_bar_g | Two pots simulate signed pressure differences, zero gauge references |
| Flow | oil_flow_lpm | Measured pulse rate, mapped delivery proxy |
| Colour | oil_colour_index | Red and green transmission proxy |
| Bubbles | oil_air_index | White flicker proxy |
| Level | oil_level_pct | Derived from measured echo distance |
| Vibration | pump_vibration_rms_mm_s | Band-limited acceleration integrated to RMS velocity |
| Speed | engine_speed_rpm | PWM duty proxy |
| Case drain, water saturation | pump_case_drain_flow_lpm, oil_water_saturation_pct | Uninstrumented, always null |

## What changes

The telemetry v1 code in cloud/lambdas/ml learns a normal baseline from 50 operating hours. Its residuals, Mahalanobis distance and drift-based health are condition indicators. Daily softmax and closest examples classify existing patterns. The slope extrapolation in assess._hours_to and assumed spread in _risk are heuristics. No v1 classifier learns failure times. The separate five-node pipeline under root ml already has optional horizon and quantile estimators. Its untrained persistence fallback has no learned RUL. Its schema, device IDs, model files and deployment are separate. Do not interchange payloads or weights.

The new v1 target is hours to the first service endpoint. There is **no real run-to-failure dataset, fitted model or field accuracy result**. No AWS setting changes on checkout. All example limits and conversions are for bench experiments.

## Run locally from the repository root

Use Python 3.11 or 3.12, a C++17 compiler, Node 20+ and a POSIX shell. Set up an isolated environment. The gzip CSV is included. Regeneration with the fixed seed replaces that local CSV.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r prognostics/requirements.txt
sh firmware/tests/run_tests.sh
python firmware/tests/check_cloud_contract.py firmware/tests/out/a.jsonl firmware/tests/out/b.jsonl
python prognostics/edge_test.py
python prognostics/parity.py
python prognostics/generate.py
python prognostics/check.py
```

Only when you decide to train, choose epochs and a maximum false alarm budget per 1,000 operating hours. These values are examples.

```sh
python prognostics/train.py --epochs 20
python prognostics/evaluate.py --max-fa 5
```

The scripts write prognosis.json, ablation.csv, horizons.csv and reliability.png beside this file. They do not upload them. Keep the test split locked until the design is final. For synthetic experiments only, place the parsed contents of prognosis.json under the prognosis key of a **copy** of the v1 models/<version>/bundle.json. Include prognosis.py with assess.py and NumPy. The v1 assessor loads its bundle at cold start. Set PHM_RIG_ID=HCL-0001 only on a dedicated v1 assessor with permission to read that rig. Run with isolated state and status tables before any rollout. The special rig path supports a machine outside the seeded 22. No model leaves legacy behaviour intact. For a missing rig baseline, invalid signals or stale frames this path withholds the prediction. Use direct v1 MQTT or v1 push for new fields. The legacy USB bridge fixture only tests legacy forwarding. The production dashboard’s separate five-node lab view uses hicore-node-1. It will not start receiving HCL-0001 from these files.

## Wiring and calibration

Use Uno + ESP32 Build A. In firmware/esp32_hicore/config.h set RIG_BUILD to 'A', HC_EQUIVALENT to 1 and HC_MCP2515 to 1 for the external controller. The default is Build B, raw demo, serial only. Use autowp arduino-mcp2515 on both boards. Retain the existing sensor libraries. Set the actual clocks from the crystals, 16 MHz Uno and 8 MHz receiver are the build defaults. Use 250 kbit/s on both. The Uno uses shield CS D10, SPI D11–D13, flow D3, probe D4, sonar D5/D6, white/red/green D7/D8/A3 via appropriate current limiting, pump PWM D9, ADXL345 A4/A5 with appropriate logic levels. Check shield revisions for D9 CS conflicts before powering. A1 filter and A2 pump use separate wipers between GND and the Uno analog reference supply. Keep them away from either rail. A floating wiper may still produce plausible counts.

Classic ESP32 external MCP2515 uses hardware SPI 18/19/23 (clock, MISO, MOSI), CS 21 and blue status LED 25. Use a compatible transceiver and voltage translation for 5 V logic. Verify board pinout and CAN termination. This mapping is not an ESP32-S3 pin assignment. Use a common ground. Keep water away from electrical connections. The existing TWAI option remains available. CAN 0x120/121 stay intact. Optional 0x122 carries four little-endian unsigned 16-bit values in order, filter ADC, pump ADC, red and green hundredths of percent.

**Four-pin module.** VCC per module rating, GND common, AO to Uno A0 within ADC range. Leave DO disconnected. Set LDR_INVERT true only if brighter light reduces counts. No pull-up test. Sample at 10 ms in a one-second cycle, white 40 slots then red and green 30 each. Discard the first three of each segment after switching. Require 20 samples with nonzero variance and a mean strictly between 1% and 99%. Check settling with the actual cell. A noisy disconnected AO can still pass.

1. Shield the cell. Record dark AO for all lamp paths. Enter the common dark percent only if the offsets agree. Otherwise correct the optics first.
2. At stable clean flow record separate white, red and green reference percentages and white flicker. Repeat across duty and temperature, verify polarity, stable baselines and no clipping.
3. In a separate optical sample cell use measured progressive dye and compatible particle standards. Verify decreasing white transmission and increasing log red/green ratio. Independently compare viscosity and particle-counter samples. Leave ageGain unset without paired viscosity measurements. A colour change alone does not measure viscosity.

Edit CALIBRATE values in firmware/common/phm_profile.h and run `sh firmware/sync_common.sh`. Missing settings default to NaN. Record idle temperature, full-load rise after stabilisation, site ambient, measured clean flow at 45% and 100% duty and independent pump efficiency. Verify intermediate duties. Check tank dimensions. Fit Ea in J/mol and reference temperature from the oil supplier's ageing data or the slope of log life against inverse Kelvin. The numeric scenario in reference.scenario is synthetic only. For direct MQTT, use private local secrets.h with WIFI_SSID, WIFI_PASS, AWS_IOT_ENDPOINT, AWS_ROOT_CA, DEVICE_CERT and DEVICE_KEY, then set UPLINK_MQTT to 1. Do not commit that file.

## Conversion specification

The executable source is firmware/common/phm_profile.h. reference.py reads its constants and mirrors its equations for vectorised generation. parity.py checks them against compiled C++. Both operate on cleaned frame inputs. The simulator samples representative 10-second windows at hourly spacing rather than emulating every CAN packet. Original raw data remains in rig. Flow and vibration need 20 valid contributions, distance five, temperature and optical channels three. Build A uses a sliding three-sample median for analogue signals before aggregation, median distance and RMS vibration. Priming or dry-run anywhere invalidates the converted window. A missing or flagged sensor invalidates its dependent outputs. Invalid fields are null on the wire, absent in DynamoDB and blank in the CSV. The existing logging path stays unchanged.

| Parameter | Equation, valid domain and source |
|---|---|
| Duty, speed | u=(duty−45)/55 for 45–100%, n=1000+850u rpm, r=n/1850. Sim STATES and rig settings. |
| Temperature | T=ambient+(probe−idle)×32/(1.15×rise). Nominal heat and cooling from hicore_sim.py. Positive rise required. Input −40…125 °C, mapped −40…130 °C. |
| Flow and efficiency | Q=rig flow/linear clean flow(u) × rated × r × calibrated efficiency. SIZE gives 77/110/220 L/min, default 110. Input (0,30], output [0,600]. η=Q/(rated×r) within [0,1]. |
| Pressures | Valid counts 1…1022. Filter inlet=3.5×A1/1022, outlet=0. Outlet minus inlet is the signed negative drop. v1 uses positive inlet minus outlet for resistance. Pump inlet=0, outlet=205×A2/1023. Sim bypass and digging demand in bar. Verify against gauges before use. |
| White | Loss L=100(clean−white)/(clean−dark), 0…100%. Count=round(180×2^(L/4)), 0…1,000,000. Air=1.5+2×positive excess flicker, 0…100. Existing rig proxies. |
| Colour and viscosity | Colour=ln(red transmission/green transmission) using each dark-corrected clean reference, positive transmissions only. Drift=ageGain×colour. Viscosity=Walther(T)×(1+drift), positive only. ISO VG46 repo anchors 46 and 6.8 cSt at 40 and 100 °C. |
| Indicators | Resistance=positive drop/(viscosity×Q). Vibration energy=RMS²/[r³×(0.6+0.4×rise/205)²] from simulator amplitude law. Growth=change in count per operating hour. No initial growth estimate. |
| Dose | Sum Δh×exp[(Ea/8.314462618)×(1/Tref−1/T)] in Kelvin using the molar gas constant. Only valid running exposure counts. Synthetic 80 kJ/mol and 60 °C are CALIBRATE assumptions. This is accumulated exposure, not measured oil life. |

The synthetic settings for optical offsets, flow, efficiency, noise, wear speed and duty distributions are experimental inputs, not catalogue claims. Update the matching generator assumptions and regenerate all data after calibration.


See [Validation.md](Validation.md) for the data dictionary, sensor references, service prices, fault injection, acceptance results and evaluation criteria.
