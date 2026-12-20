# Seven-sensor hydraulic forecasts

Use the Test rig fleet and open an Excavator. The Hydraulic outlook page at /hydraulics.html?asset=2 uses the same status endpoint. The independent sample fleet has its own demonstration data.

## Telemetry

Publish JSON on hicore/hicore-node-N/telemetry. The topic selects the machine. Excavator 1 is the ESP32 bench. Excavators 2–5 are reserved for simulation. The AWS IoT rule sets topic_asset and received. The compact packet has exactly eight fields.

```json
{"ts_epoch_ms":1797752690000,"oil_temp_c":69.2,"flow_lpm":206.1,"oil_cleanliness_iso4um":17.6,"oil_level_pct":76.4,"vibration_rms_mms":2.9,"filter_dp_bar":0.84,"pump_dp_bar":175}
```

Use current UTC Unix milliseconds, °C, L/min, a calibrated 4 µm cleanliness code or clearly marked proxy, percent, mm/s RMS, bar and bar in the order shown. Both pressure values are differences. Only these seven measurements and their sequence enter the model. No engine speed, fuel, machine age or service labels are needed to score. Earlier instrumented packets remain readable.

Never substitute zero for a failed sensor. A null channel with recent history marks a held reading invalid and blocks prediction. Missing history, time gaps, out-of-profile values, stale readings, faults or insufficient load can prevent estimation. The ESP32 conversion uses the project bench profile. The optical and analog channels are proxies until checked against reference instruments.

## Prediction

Ingest validates and stores the readings. Aggregate adds a short tail to each five-minute feature bucket whenever readings arrive. Predict joins adjacent tails and samples the preceding 90 seconds in 19 five-second slots. It requires 16 valid slots across at least 80 seconds, a valid latest sample, and six or more warm loaded samples. Repeated snapshots are deduplicated with DynamoDB conditions. The latest record and prediction history feed the API. WebSocket notifications trigger refreshes. Physical rig alerts use measured limits only.

The XGBoost and LSTM blend estimates pump wear and failure within 250 operating hours, filter clogging and failure within 50 hours and hydraulic oil quality decline within 250 hours. It distinguishes current indications from future risks. Each component gets an operating-hour estimate, a simulated error range and a service-risk curve. Each signal gets future values at 8, 50, 250 and 1,000 hours under comparable duty. Oil hours refer to a modeled service limit. These results are trained on simulations and cannot establish a safe service interval. Confirm oil condition with sampling. Follow the machine's service manual and measured warnings.

## Deployment

Run npm test, node tests/health.mjs, node tests/proxy.mjs and node scripts/vercel-build.mjs for the site. The private training kit supplies package_model.py and the model files. The public tree contains no training data or hybrid weights. Build cloud/Dockerfile using the extracted private inference7.zip as the Docker context. It includes verify.py, hydraulic/weights, cloud and config. Do not run the old ONNX-only deployment job for this version. Publish the image by digest to Predict and telemetry7.zip to Aggregate and Ingest. Read, Push and the IoT rule retain their original configuration. Record the previous image digest, ZIP keys and revision IDs before switching versions. Restore the previous Ingest, Aggregate and Predict artifacts together if verification fails.

For a smoke test, use an idle simulator topic. Check /api/data?kind=status&machine=hicore-node-2 for a fresh live record, a trained hicore-7-xgb-lstm model, five events, three components and four forecast points. After readings expire the latest stored prediction is historical. The user interface pauses the current estimate.
