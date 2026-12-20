# HICORE • 3 MechMinds

## What is running

Open [Excavator 2](https://hicore.vercel.app/#m-hicore-node-2) or select a machine in Today. The dashboard displays Excavator 1–5 and keeps the connection IDs `hicore-node-1` through `hicore-node-5`. Excavator 1 is reserved for the test gateway. Excavators 2–5 use separate simulated streams. Readings become stale after two minutes without a publisher.

The hydraulic dashboard uses oil flow, oil temperature, filter differential pressure, pump differential pressure, hydraulic oil level, pump vibration and oil contamination. See [Excavator simulation and event forecasts](EXCAVATORS.md) for the synthetic model, validation results and limitations. The existing cloud service estimator remains independent.

The water loop cannot physically reach the displayed excavator pressures or temperatures. The values are excavator equivalents for a synthetic demonstration. LDR cleanliness is an estimated ISO 4406 4 μm proxy only. Analog RMS depends on transducer calibration. Pressure comes from potentiometers. None of these proxies establishes a maintenance deadline or a safe operating limit. Do not use this MVP to protect machinery.

The active AWS region is Sydney (ap-southeast-2). The existing stack is hicore-rig-v2. Its tables end in live_readings, history_readings, features_5min, predictions and connections. Run python -m scripts.discover in a Git checkout to regenerate the non-secret outputs and ARN inventory in cloud-config.json and .env.example. They are populated in the private handoff.

~~~mermaid
flowchart TD
 UNO[UNO sensors] -->|CAN| ESP[ESP32]
 ESP -->|MQTT or HTTPS| IOT[AWS IoT Core]
 SIM[PC simulators] --> IOT
 IOT --> RULE[Topic rule]
 RULE --> IN[Ingest Lambda]
 IN --> DLQ[SQS rejects]
 IN --> LIVE[(Live readings)]
 IN --> HIST[(History)]
 HIST --> AGG[Aggregate Lambda]
 AGG --> FEAT[(Five-minute features)]
 FEAT --> ML[Prediction Lambda]
 ML --> PRED[(Forecast history and latest)]
 ML -->|Alerts via IoT| ESP
 HIST --> REST[REST API]
 LIVE --> REST
 PRED --> REST
 LIVE --> PUSH[WebSocket push]
 PRED --> PUSH
 REST --> PROXY[Vercel proxy]
 PROXY --> UI[Dashboard]
 PUSH --> UI
~~~

## Inspecting the supplied dashboard

The ZIP root is a static HTML, CSS and JavaScript application with ES module Vercel functions. Preserved under frontend. Login, home globe, today, sites, machine, jobs, calendar, mechanics, alerts, service, costs, history, savings, units and data views share index.html. js/app.js renders the health SVG, site and fleet summaries, cost charts, service cards and navigation. js/globe.js and globe-data.js render the map. js/sample-data.js supplies demo assets and channel metadata. js/auth.js provides demo role selection. js/api.js fetches fleet and status from /api/data, estimates clock offset and maps the response to machines. api/data.js and api/_cloud.js previously used HICORE_CLOUD_URL, HICORE_CLOUD_TOKEN, AWS_ROLE_ARN, VERCEL_OIDC_TOKEN and HICORE_MACHINE_IDS. No browser AWS SDK. No CSV reader or CSV existed in the ZIP. The separately uploaded 01_healthy.csv is a schema example. The replacement frontend/01_healthy.csv is an offline compatibility export. Empty particle counts mean unmeasured. Gauge pairs use a hypothetical zero reference for differential values. Never interpret them as four physical sensors.

Original fields include machine_id, assessed_at, last_reading_at, condition, health, health_daily, problem, service_hours, inspect_now, part_scores, evidence, sensor_fault, learning, component_risk, readings, normal, engine_hours, queued_readings, signal and note. The adapter maps available measurements into oil_temperature_c, oil_flow_lpm, oil_level_pct, pump_vibration_rms_mm_s, filter_delta_p_bar, pump_pressure_rise_bar, turbidity_ldr, oil_level_cm and vibration. There is no case drain, RPM, particle, air or water-in-oil measurement. Five rig assets are visible to admin and the SEM demo owner under Today. Sample fleet remains separate. Machine view reuses the same chart, splits observed and forecast x scales at Latest and shows the selected channel, alerts and component panels. Chart observations use sample order. Four equal-width forecast steps have explicit operating-hour labels. The shaded persistence range uses recent spread and has no calibrated coverage. With trained models it displays an 80% residual interval. The optional Raw bench checkbox removes the future segment. Filter and efficiency forecasts use normalized channels. The health display uses the strongest eight-hour risk only when a trained model exists. No RUL or event probabilities are invented in baseline mode.

Modified relative to the GitHub dashboard are frontend/index.html, frontend/js/rig.js, frontend/api/_cloud.js, frontend/api/_rig.js, frontend/spec.json and frontend/01_healthy.csv. The existing GitHub version already included integration in frontend/config.js, frontend/js/app.js, frontend/js/api.js, frontend/api/data.js and supporting role checks. The root deployment retains legacy routes. The source archive provides a standalone frontend folder. Use the Git branch to redeploy with the legacy root routes.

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


The build target is the original ESP32 DevKit with native TWAI, matching the uploaded firmware. An ESP32-S3 or a gateway-side MCP2515 needs different pins or a different driver. Check the actual board first. See the [TI transceiver data sheet](https://www.ti.com/lit/ds/symlink/sn65hvd230.pdf). The UNO library dependencies are installed by PlatformIO.

## Conversion contract

The generator computes operating conditions, inverse maps them to the bench, applies sensor effects, then maps measured counts forward. config/sensor_specs.json defines raw limits. config/excavator_profile.json defines the equivalent machine, anchor tables and flow reference. config/thresholds.json sets thresholds. scripts.configure generates header constants and the browser spec. The profile hash covers canonical profile and sensor JSON. The threshold hash is separate. The gateway transmits both. Ingest flags hash differences and recalculates from raw. The UI hides incompatible data. The ONNX loader rejects incompatible metadata.

| Channel | Stage 1 | Stage 2 anchors | Warning / critical |
|---|---|---|---|
| Temperature | ticks divided by 16 °C | 20→25, 35→60, 45→80, 55→95, 65→110 | 85 / 95 °C |
| Flow | pulses per second divided by 7.5 | 0→0, 30→450 L/min | assessed through efficiency |
| Pump ΔP | ADC × 10/1023 bar | 0→0, 10→400 bar | efficiency ≤0.90 / ≤0.85 under load |
| Filter ΔP | ADC × 4/1023 bar | 0→0, 4→6 bar | 2 / 3.5 bar, cold warning suppressed below 40 °C |
| Vibration | centered RMS × 0.05 | 0→0, 0.7→2.8, 1.8→4.5, 4.5→7.1, 10→15 | 4.5 / 7.1 mm/s |
| Level | 100 × (38 − gap in cm) / 30 | percent passes through, equivalent height 70 cm | ≤35 / ≤25% |
| LDR cleanliness proxy | 100 × (850 − count) / 730 | 0→14, 20→16, 40→18, 60→20, 80→22, 100→24 | 19 / 21 |

Interpolation clamps at the endpoints. A 10-bit pump ADC step is 10/1023 bench bar and 400/1023 equivalent bar. Sonar gap uses echo microseconds × (331.3 + 0.606 × bench temperature)/20000. Oil temperature approximates air temperature. The VG 46 reference viscosity interpolates logarithmically through 46, 23 and 6.8 cSt at 40, 60 and 100 °C. Filter normalization multiplies ΔP by 46/viscosity and 300/flow. Pump efficiency divides observed flow by the configured pressure-bin command. The ratio is filter ΔP over pump ΔP. Zero denominators return zero. Pressure ripple uses sample dispersion in the cloud. The machine reference assumes a 250 L tank, two axial-piston main pumps, return bypass at 3.5 bar and relief at 350 bar.

The telemetry topic is hicore/{asset_id}/telemetry with MQTT QoS 1 over TLS on 8883 or the same topic via HTTPS with client certificate on 8443. The adjacent suffixes are status, alerts and optional cmd. Each client uses its thing name. See CAN_MAP.md for frame layout including the eight-bit counter. The gateway packages UTC timestamp, ts_epoch_ms, asset_id, machine_id, device_id, seq, fw_version, source, pump_on, units_profile, scaling_profile, profile_hash, thresholds_hash, temp_ticks, bench_temp_c, flow_pulses_per_s, turbidity_raw, echo_us, vibration_raw_rms, filter_dp_raw, pump_dp_raw, all equivalent channels, viscosity_cst, filter_dp_norm, pump_vol_eff_index, dp_ratio, sensor_ok, fault_flag and status. The 24-hour live TTL expires asynchronously. An exact asset/timestamp collision is first-write-wins. For clock skew beyond five minutes ingest keeps device_ms and an extra sequence marker. Invalid counts without a baseline go to SQS. Optical, sonar and vibration spikes use a rolling median test. Replacement samples retain the original raw count. The aggregate updates the current UTC five-minute bucket as samples arrive. Model input includes the latest representative point and pressure ripple. It treats each bucket as five operating minutes and assumes continuous service. Pauses and compressed simulations can distort that time base.

## PC setup

Use Python 3.12 on Linux or WSL, Node 20+ and an AWS CLI profile authorized for your Sydney stack. Unzip both dataset archives into the project root, keeping the ml/datasets directory. Alternatively generate them locally. The CPU PyTorch index below avoids installing CUDA on CPU-only computers. For a compatible GPU use the matching PyTorch build instead.

~~~bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu
python -m pip install -r requirements.txt
export AWS_DEFAULT_REGION=ap-southeast-2
aws sts get-caller-identity
python -m scripts.discover
python -m scripts.credentials 2 3 4 5
python -m simulator.publish --asset hicore-node-2 --scenario normal --duration 5 --dry-run
python -m scripts.demo
~~~

The credentials utility downloads only the requested devices into ignored certs/ folders. It needs ListThingPrincipals, DescribeCertificate and GetParameter with decryption under /hicore/rig-v2/devices/ for the named devices. It downloads Amazon Root CA 1. Keep each private key restricted to the host or device it belongs to. No key is included here. A full demo lasts five wall minutes. For individual publishers run one line per terminal.

~~~bash
python -m simulator.publish --asset hicore-node-2 --scenario normal --rate 1 --time-compression 12 --duration 300
python -m simulator.publish --asset hicore-node-3 --scenario filter_clogging --rate 1 --time-compression 12 --duration 300
python -m simulator.publish --asset hicore-node-4 --scenario pump_degradation --rate 1 --time-compression 12 --duration 300
python -m simulator.publish --asset hicore-node-5 --scenario combined_faults --rate 1 --time-compression 12 --duration 300
~~~

Additional scenarios include overheating, oil_degradation, cold_climate, hot_climate, sensor_noise_variants, heavy_duty_load, light_duty_load, maintenance, dropout, spikes and bad-data. Bad-data deliberately violates the schema. Time compression accelerates the physical scenario and keeps actual UTC. Never use the same client ID twice.

## Flashing the boards

~~~bash
python -m scripts.credentials 1
python -m scripts.configure
read -r -p 'Wi-Fi SSID ' WIFI_SSID
read -rs -p 'Wi-Fi password ' WIFI_PASSWORD
export WIFI_SSID WIFI_PASSWORD
python -m scripts.device
unset WIFI_PASSWORD WIFI_SSID
pio device list
pio run -e uno -t upload --upload-port /dev/ttyACM0
pio run -e gateway -t uploadfs --upload-port /dev/ttyUSB0
pio run -e gateway -t upload --upload-port /dev/ttyUSB0
pio device monitor -b 115200 --port /dev/ttyUSB0
~~~

Replace the example serial ports. Filesystem upload overwrites queued packets. The gateway uses LittleFS, NTP, reconnection backoff, a watchdog and local LED logic. It buffers 128 RAM entries and up to 512 flash packets and signals overflow. Pre-sync timestamps inferred from uptime are unreliable across resets. HTTPS publish cannot receive alerts. Check isolation and indicator priority on the bench before use.

## Datasets and ML

~~~bash
python -m ml.generate_datasets --size standard --seeds 2 --format parquet
python -m ml.extended
python -m scripts.dictionary
python -m ml.validate_datasets
python -m unittest tests.leakage
python -m ml.train --resume
python -m ml.evaluate
python -m ml.export
~~~

The two sets together contain 969,600 synthetic rows. See ml/datasets/manifest.csv, extended.csv and ml/data_dictionary.csv. Base sessions have 10-second spacing, 1 hour per run. Life runs span 500 hours, and the supplement spans 1,500 hours to support 1,000-hour targets. Each simulated five-minute row aggregates ten raw-domain samples. Its raw and mapped values are the final point. For longer experiments use --size full for 10,000 h, --step 1 for denser sessions and --format both for CSV plus Parquet. Use a fresh output directory when changing variants. Re-run ml.extended after generation. Files split at 50 MB. The 200-row demo is a preview and duplicates source data. The compatibility CSV has 360 rows. Cleanliness is a proxy and particle counts are empty.

Training uses Nodes 1–2, validation Node 3, test Node 4, unseen Node 5. Separate climate and load challenges cover all assets while excluding those scenarios from training. No run is split by row. Future targets stop at run boundaries. The feature test changes future rows and truth columns and checks past inputs. RUL is hours to simulated critical health of 0.2. A value of −1 denotes no scheduled crossing. The log-time candidate fits uncensored events with empirical residual quantiles. It does not estimate censoring hazards. ML estimates depend on simplified simulated duty cycles and maintenance schedules. Synthetic scores establish pipeline behavior only. Validate on independent real failures before using predictions for service decisions.

Optuna searches boosting parameters using rolling origins and grouped episodes. Candidate families include EWMA inputs with ridge, two tree ensembles, weighted voting, three boosting libraries, GRU, LSTM and temporal convolution. Sequence models use a 12-step window and detect CUDA. Standalone selection minimizes validation loss per task. Isotonic calibration and absolute residual forecast bands reuse validation. Macro-F1, recall, event PR-AUC, false alarms, lead time, interval coverage and RUL errors are written after evaluation. Only the untouched test split gates the listed checks. Stress tests run separate perturbations. Look in ml/work/metrics.md and ml/models/active for the model card, metadata, feature order, scaler, native artifacts and ONNX. No trained weights ship in this handoff. Old v2 files in a Git checkout are ignored. Smoke outputs stay in build/.

Plan on 16–32 GB RAM for the standard experiments, more for long runs, 4–8 GB VRAM for optional CUDA and hours to days for all searches. These are planning estimates. For a smaller PC try --candidates linear,extra,lgb --trials 3. Use --resume only for unchanged runs. Clear or archive ml/work when changing calibration or data. The full-size experiment may require much more memory.

## Real measurements and deployment

~~~bash
python -m scripts.export hicore-node-1 raw/history.parquet
python -m scripts.export hicore-node-1 raw/normal.csv
python -m ml.calibrate_from_real raw/normal.csv
python -m ml.calibrate_from_real raw/normal.csv --references raw/known.json --apply
python -m scripts.label_real raw/history.parquet raw/verified.csv raw/labeled.parquet
python -m ml.train --real raw/labeled.parquet
python -m ml.evaluate
python -m ml.export
~~~

Use at least ten minutes of stable, clean readings for calibration. Only --apply updates the files. Supply trusted equivalent references as a JSON object keyed by the signal names. It rejects non-monotonic anchors. Calibration changes the profile, requiring redeployment, new data, regenerated headers and reflashing. Label new data only after that transition. Verified CSV columns are ts_epoch_ms at five-minute boundaries, run_id and the suffixes _status, _rul_h and _life_h for each of filter, pump and oil. Split any missing intervals into separate runs. Never use model decisions as truth. Use a separate field validation set for final acceptance.

The existing Sydney stack uses the exact deployed SAM template on upgrades to retain its OIDC role and budget. Install AWS CLI, Docker, SAM CLI and Vercel CLI. For redeployments use the Git branch with the legacy root pages, select the existing hicore project, keep the profile version fixed and archive ml/models/active for rollback. Always review the evaluation before swapping in a model. Deploy packages the selected ONNX files into the Lambda image. With no active export, deployment uses persistence. The current deployment used the connected AWS, GitHub and Vercel integrations.

~~~bash
vercel link
python -m scripts.deploy
~~~

A separate new stack needs ALERT_EMAIL, an unused set of thing names and a linked Vercel project. Its SAM definition is generated by cloud/template.py. Production credentials stay in AWS or server-only environment variables. The demo account buttons and browser role checks do not secure tenant data. The same-origin read proxy is publicly callable. Protect the deployment and add real server-side authorization before connecting confidential equipment. GET routes use /assets, /thresholds, /fleet, /status, /live, /history and /predictions with asset query parameter. WebSocket messages trigger a fresh fetch with polling as fallback.

To remove the rig stack, use python -m scripts.deploy destroy only after exporting records. This removes the stack, live cache and managed device credentials. History, features and predictions have deletion protection and are retained separately. Import them into a replacement stack before reusing the same table names. It leaves the existing dashboard project, separate packaging stack and its images in place. Roll back Vercel separately. This destructive command was not run.

## Runtime choice and costs

- EC2 or Fargate gives warm state and predictable latency with continuous capacity and maintenance cost.
- SageMaker offers managed scaling with an extra endpoint, idle charges or cold starts.
- Lambda containers with ONNX load once per warm instance, scale by DynamoDB shard and reconstruct state from the features table. Two stream batching windows of up to 30 seconds plus cold starts are acceptable for this demo.

At five total samples per second, 30 uninterrupted days generate 12.96 million samples. Two transactional 1 KB puts would already use about 51.84 million write units. Size rounding, aggregation queries, inference, connections, logs, storage and retries add cost. An illustrative allowance of USD 100–250 per continuous month, or roughly USD 8–25 at two hours daily, is a planning assumption only. Measure actual billed usage. The existing USD 40 monthly budget is an alert, not a spending cap. The alarm topic currently has no subscribers. Attach and confirm a notification destination before unattended runs. Stop publishers between demos.

## Checks

~~~bash
playwright install chromium
python -m scripts.check
python -m tests.cloud_contract
python -m scripts.verify_cloud
~~~

The first test command runs local checks including smoke models only. The second reads production. The last publishes a synthetic exercise and uses the Node 2 identity. Stop the other Node 2 publisher first. Verify both CAN endpoints and termination, DS18B20 accuracy, echo timeout, raw-to-equivalent parity, the 24-hour expiry, rejects, WebSocket delivery, simulated disconnection, queued replay, Wi-Fi recovery and physical LED priority separately.
