# HICORE • 3 MechMinds

A water-loop demonstration for synthetic hydraulic condition monitoring. Bench and full-scale profiles represent proxies. No conversion establishes real oil contamination, certified vibration velocity or remaining service life. Use calibrated instrumentation and an independent protection system for physical equipment.

```mermaid
flowchart TD
 UNO[UNO sensors] -->|500 kbps CAN| GW[ESP32 TWAI]
 GW -->|MQTT or HTTPS| IoT[AWS IoT Core]
 Sim[Python simulator] --> IoT
 IoT --> Rule --> Ingest
 Ingest --> Live[(Live 24 h)]
 Ingest --> History[(History)]
 Ingest --> Rejects[SQS]
 History -->|Stream| ML[Lambda ONNX]
 ML --> Forecast[(Predictions)]
 ML -->|IoT alerts| GW
 Live --> API[REST]
 History --> API
 Forecast --> API
 Live --> Push[WebSocket invalidation]
 Forecast --> Push
 Push --> UI[Dashboard]
 API --> Vercel --> UI
```

## Inspecting the supplied dashboard

The ZIP root is a static HTML, CSS and JavaScript application with ES module Vercel functions. Preserved under frontend. Login, home globe, today, sites, machine, jobs, calendar, mechanics, alerts, service, costs, history, savings, units and data views share index.html. js/app.js renders the health SVG, site and fleet summaries, cost charts, service cards and navigation. js/globe.js and globe-data.js render the map. js/sample-data.js supplies demo assets and channel metadata. js/auth.js provides demo role selection. js/api.js fetches fleet and status from /api/data, estimates clock offset and maps the response to machines. api/data.js and api/_cloud.js previously used HICORE_CLOUD_URL, HICORE_CLOUD_TOKEN, AWS_ROLE_ARN, VERCEL_OIDC_TOKEN and HICORE_MACHINE_IDS. No browser AWS SDK. No CSV reader or CSV existed in the ZIP. The separately uploaded 01_healthy.csv is a schema example. The replacement frontend/01_healthy.csv is an offline compatibility export. Empty particle counts mean unmeasured. Gauge pairs use a hypothetical zero reference for differential values. Never interpret them as four physical sensors.

Original fields include machine_id, assessed_at, last_reading_at, condition, health, health_daily, problem, service_hours, inspect_now, part_scores, evidence, sensor_fault, learning, component_risk, readings, normal, engine_hours, queued_readings, signal and note. The adapter maps available measurements into oil_temperature_c, oil_flow_lpm, oil_level_pct, pump_vibration_rms_mm_s, filter_delta_p_bar, pump_pressure_rise_bar, turbidity_ldr, oil_level_cm and vibration. There is no case drain, RPM, particle, air or water-in-oil measurement. Five rig assets are visible to admin and the SEM demo owner under Today. Sample fleet remains separate. Machine view reuses the same chart, splits observed and forecast x scales at Latest and shows the selected channel, alerts and component panels. Past points are equally spaced by sample index. Forecast points use elapsed minutes. Live health is 100 times one minus the highest one-hour event probability. The chart is a sensor forecast, not a long-term health guarantee.

## Connections

| Part | Connection | Supply and notes |
|---|---|---|
| UNO, shield | D2 INT, D10 CS, D11 MOSI, D12 MISO, D13 SCK | 5 V, 16 MHz MCP2515, check jumper for D10 |
| DS18B20 | D4 data | 5 V with 4.7 kΩ to 5 V |
| YF-S201 | D3 rising interrupt | 5 V, shared ground |
| LDR | AO to A0 | 5 V, DO unused |
| HC-SR04 | D5 TRIG, D6 ECHO | 5 V |
| Filter and pump pots | A1 and A2 wipers respectively | ends to GND and 5 V |
| Analog vibration | A3 biased analog output | 0–5 V only, AC RMS after centering 256 samples |
| ESP32 and SN65HVD230 | TX GPIO13 to D, RX GPIO35 from R, Rs to GND | 3.3 V transceiver, never feed 5 V into GPIO |
| Bus | CANH to CANH and CANL to CANL twisted, common signal GND | one 120 Ω across H/L at each end, include onboard terminations |
| Blue | GPIO25 through 220 Ω to anode, cathode to GND | solid MQTT, blink joining with Wi-Fi, off offline |
| Yellow | GPIO26 through 220 Ω, cathode to GND | local or cloud warning, CAN gap, timeout, buffer or sensor fault |
| Red | GPIO27 through 220 Ω, cathode to GND | critical overrides yellow, blue independent |

The original UNO build used ADXL345 I²C. This version requires the specified analog A3 sensor instead. No digital SW-420 conversion is implied. Keep pump power and switching external. The sketch infers run state from pulses or pressure. Disconnect power before rewiring. Use the separate power rails with common signal reference. CAN frame definitions are in [CAN_MAP.md](CAN_MAP.md).

## Measurement contract

Set profile in config/sensor_specs.json to bench or full-scale, then run python -m scripts.configure, regenerate, validate, retrain and reflash both boards. One deployment accepts one profile. Thresholds in config/thresholds.json are bench values. Both values and thresholds scale by the same multiplier.

| Field | Raw measurement | Conversion | Warning / critical | Full multiplier |
|---|---|---|---|---|
| oil_temp_c | temp_ticks −880…2000 | ticks / 16 °C, 750 ms conversion, 1 Hz | ≥70 / 85 | 1 |
| flow_lpm | flow_pulses_per_s 0 or 8…225 | divide by 7.5, 450 pulses/L | ≤10 / 7 running | 12 |
| turbidity_pct | turbidity_raw 0…1023 | clamp 100 × (850 − count) / 730, optional inversion | ≥40 / 70 | 1 |
| oil_level_cm | echo_us, 2…400 cm valid | 30 − echo × (331.3 + 0.606 T) / 20000, floor zero | ≤16 / 10 | 4 |
| vibration_rms_mms | vibration_raw_rms 0…512 | 0.05 mm/s per count, uncalibrated | ≥1.8 / 4.5 | 1 |
| filter_dp_bar | filter_dp_raw 0…1023 | ×4/1023 | ≥1.5 / 2.5 running | 2 |
| pump_dp_bar | pump_dp_raw 0…1023 | ×10/1023 | ≤4.5 / 3.5 running | 30 |

Noise and resolution arrays follow field order. Noise is in engineering units for temperature, flow and level and counts for ADC channels. Oil temperature approximates air temperature for sonar. Timeout is a zero sentinel with a cleared health bit. The viscosity proxy is log-linear through 46, 23 and 6.8 cSt at 40, 60 and 100 °C. It is an assumption for this synthetic grade. Replace the curve for a different oil.

MQTT topic prefix is hicore/{asset_id}/. Telemetry at telemetry uses QoS 1. Device status uses status. Cloud alerts use alerts. cmd and CAN 0x1F0 are reserved. HTTPS fallback publishes to the same telemetry topic at 8443 with mutual TLS. MQTT is needed for incoming alerts. The firmware buffers up to 128 RAM and 512 LittleFS packets with oldest-first replay. It drops new samples at capacity and indicates a fault. Time before first NTP sync is reconstructed using uptime, unreliable across a power cycle. Old replay beyond ±300 seconds is re-timestamped with device_ms retained. Same-asset same-ms collisions keep the first sample. Skewed duplicates use an extra 24 h idempotency marker.

Payload includes asset_id, machine_id, device_id, timestamp (UTC), ts_epoch_ms, seq, fw_version, source (real or sim), scaling_profile, pump_on, all table columns, dp_ratio (filter / pump, zero if denominator zero), sensor_ok, fault_flag and status. The rule adds topic_asset and received. The server recalculates values, flags mismatches and flatlines, and substitutes prior valid samples for marked dropouts and isolated optical, sonar or vibration outliers. Original invalid counts are retained under original. Unrecoverable records go to SQS. A conservative flatline flag may also fire on a genuinely stable potentiometer. /assets, /thresholds, /fleet, /status, /live, /history and /predictions use GET with x-api-key and query asset. History and predictions support before in epoch ms. The dashboard proxy adds the API key. WebSocket messages invalidate cached data and the dashboard re-fetches via REST. Polling continues as a fallback.


## Local installation and model replacement

Use Python 3.12 in a fresh environment, Node 20+, PlatformIO, Docker, SAM CLI, AWS CLI and Vercel CLI. Use Linux or WSL for the following commands. If using the repository root, link Vercel to the existing dashboard project with frontend as the deployment directory. Do not expose certs or the project root to static hosting.

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m scripts.configure
python -m ml.generate_datasets
python -m scripts.dictionary
python -m ml.validate_datasets
OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 python -m ml.train
python -m unittest -v tests.test_system
playwright install chromium
python tests/browser.py
pio run
```

The supplied synthetic models use 12 files with three 8 h runs each and 10 s cadence. Short raw_1s runs exercise the transport separately. Run lists in ml/datasets separate train, validation and later test episodes. Each CSV includes labels and coupled noise. See ml/data_dictionary.csv and config/prices.csv. Health decreases toward the 0.2 critical point. RUL is −1 when no crossing is scheduled. RUL models fit uncensored degradation runs only. The dashboard suppresses healthy RUL. These are synthetic operating hours, not a field service commitment. The future curve uses 15 and 60 min. No 24 h extrapolation from 8 h runs. Time compression advances simulation physics, not UTC. Window features depend on cadence. For closest alignment use one sample per 10 simulated seconds. Firmware 1 Hz windows have a different duration.

The pipeline uses current channels, causal window summaries, slopes, EWMA, ratio and viscosity. A linear ridge baseline, random forest, XGBoost, LightGBM and MLP on temporal features compete on validation loss. Status uses rounded ordinal scores. Event risk uses clipped binary regression. Calibration checks compare event frequency with mean predicted risk and Brier score. Intervals use the 90th percentile of absolute validation residuals after selection, so field coverage is unproven. Test metrics are in ml/models/metrics.csv, metrics.png and metadata.json. No labels enter the feature matrix. Replace the entire ml/models folder atomically, including scaler parameters and metadata, run the tests, then redeploy. Model metadata hashes the profile and thresholds. Prediction records carry model_version. Keep the prior directory for rollback. The runtime loads ONNX only.

```bash
mkdir -p raw
python -m scripts.export hicore-node-1 raw/normal.csv
python -m scripts.export hicore-node-1 raw/history.parquet
python -m ml.calibrate_from_real raw/normal.csv
python -m ml.train
```

Only calibrate on 10–30 minutes of stable, clean, fully instrumented operation. It updates baselines and noise, clear calibration and nominal flow and regenerates data. Labels for real failures must come from verified maintenance events. Calibration alone does not train on real failures.

## Deployment

```bash
aws sts get-caller-identity
vercel whoami
(cd frontend && vercel link)
export ALERT_EMAIL='replace-with-your-notification-address'
export ORIGIN='https://hicore.vercel.app'
python -m scripts.deploy
```

Use your actual production origin without a trailing slash. The deployment command uses the configured AWS region or ap-southeast-2. It builds and validates, deploys SAM with managed packaging, provisions an individual private certificate per thing, writes public outputs to cloud-config.json and .env.example, updates Vercel production settings through stdin and deploys the linked frontend. Keep the same certs directory between runs. Confirm SNS email subscription. The five node names are hicore-node-1 through hicore-node-5. Table names have the hicore-rig-v2 prefix. Each device policy limits client ID and topics. The REST API key and socket signing key stay server-side. The demo role picker and publicly readable Vercel proxy provide no tenant security. Restrict Vercel access before connecting private equipment. Protect local keys with filesystem permissions. Provision flash encryption and secure boot before field use.

```bash
python -m simulator.publish --asset hicore-node-2 --scenario normal_operation --duration 5 --dry-run
python -m simulator.publish --asset hicore-node-2 --scenario filter_clogging --rate 1 --time-compression 60 --duration 480 &
python -m simulator.publish --asset hicore-node-3 --scenario pump_degradation --rate 1 --time-compression 60 --duration 480 &
python -m simulator.publish --asset hicore-node-4 --scenario oil_degradation --rate 1 --time-compression 60 --duration 480 &
python -m simulator.publish --asset hicore-node-5 --scenario combined_faults --rate 1 --time-compression 60 --duration 480 &
wait
```

Other scenarios are overheating, sensor_noise_variants, spikes, dropout and bad-data. Use bad-data only for deliberate rejection tests. With no duration, publishing continues until interrupted.

```bash
read -r -p 'Wi-Fi SSID ' WIFI_SSID
read -rs -p 'Wi-Fi password ' WIFI_PASSWORD
export WIFI_SSID WIFI_PASSWORD
python -m scripts.device
unset WIFI_PASSWORD
pio device list
pio run -e uno -t upload --upload-port /dev/ttyACM0
pio run -e gateway -t uploadfs --upload-port /dev/ttyUSB0
pio run -e gateway -t upload --upload-port /dev/ttyUSB0
pio device monitor -b 115200 --port /dev/ttyUSB0
```

Replace port names using the device list. Filesystem upload overwrites queued data. Keep the rig stopped until CAN and sensor readings have been checked. Keep 1 s cadence for cloud use.

**Destructive teardown** with `python -m scripts.deploy destroy` deactivates and deletes the generated AWS certificates and removes the SAM stack including history. Export history first. Shared SAM packaging resources and the existing Vercel project are deliberately preserved. Remove stale Vercel settings or restore the prior production deployment separately. Disconnect devices before teardown.

## Inference and operating costs

- EC2 or Fargate keeps model state warm with steady latency but requires a running service, patching or container management and capacity planning.
- SageMaker real-time offers managed capacity with idle cost. Serverless introduces cold starts. Both need a separate endpoint and trigger.
- Selected Lambda container with ONNX. DynamoDB Streams batches changes up to 30 s, scales across shards and reads state from history. Cold start plus batching is acceptable for a demonstration. CloudWatch alarms monitor errors and rejected messages.

Illustrative planning estimate only. At 5 Hz total for 30 days there are 12.96 million samples. Two transactional 1 KB writes per sample consume about 51.84 million write units before larger items or retries. At an assumed USD 1 per million units this alone is USD 52. A rough continuous allowance is USD 80–180/month before heavy dashboard use, log volume or growing history. At 2 h/day allow roughly USD 7–20/month under those assumptions. These are planning rates, not a Sydney quote. The account-wide USD 40 budget alerts at 80% and does not stop charges. TTL is asynchronous. History and predictions persist until removed. Turn off idle publishers.

## Verification checklist

1. Run the validator, both firmware builds, local unit and browser tests. Confirm ml/models/metadata.json matches the config.
2. Measure the bus and check pin assignments, sensor data, four-frame sequence, lost frames and timeout indication on hardware.
3. Watch hicore/+/telemetry in IoT Core. Compare topic identity and UTC. Check invalid packets in SQS and duplicate suppression in both tables.
4. Confirm live TTL, history retention, prediction timestamps and latest sort key zero. Watch hicore/+/alerts. Compare the browser's values and interval with a prediction item.
5. Select all five assets. Disconnect WebSocket to check REST fallback. Disconnect Wi-Fi and verify local LEDs, flash replay, HTTPS fallback and reconnect. Confirm red preempts yellow.
6. Run teardown only in the intended account after exporting needed data.


Run `python -m scripts.verify_cloud` after deployment with the Node 2 publisher stopped. It takes the same client ID, sends a synthetic filter episode to the real account, waits for an alert and verifies fresh live, historical and predicted data through the production proxy and Chromium. It does not exercise physical Node 1 LEDs. Set CHROME for a custom Chromium executable. The deployment script itself checks the two read endpoints and reports data availability without injecting a fault into production.
