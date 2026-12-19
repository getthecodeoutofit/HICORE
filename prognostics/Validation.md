# Model and evidence

## Endpoints

The predicted outcome is first service failure. All simultaneous crossings use the deterministic order filter, pump, oil. Each competing endpoint is censored at the first event. A survivor is censored at hour 300. Blank time-to-failure means unknown, never zero.

| Mode | First observed endpoint | Meaning |
|---|---|---|
| Filter | Positive filter pressure drop reaches 3.5 bar | Bypass from cloud/lambdas/sim/hicore_sim.py. Confirm the fitted valve. The state estimator tracks resistance relative to 0.4 bar reference loading. |
| Pump | η ≤ 0.85 | CALIBRATE_PUMP_LIMIT. Placeholder for synthetic experiments. Measure delivery against displacement and speed at specified load and temperature. Replace with the pump maker's limit. |
| Oil | ≥10,000 particles ≥4 µm/mL or absolute viscosity drift ≥20% | CALIBRATE_PARTICLE_LIMIT and CALIBRATE_DRIFT_LIMIT. Synthetic single-channel proxy, not a full ISO 4406 code. Use lab counts, viscometry and the oil and machine suppliers’ condemnation criteria. |

The estimator turns the first 50 valid operating-hour samples into a machine reference. A local level and velocity Kalman filter uses baseline variance and propagates covariance to approximate a monotone crossing distribution. The filter, efficiency and oil states track accumulated damage. Oil also has log particle growth, calibrated colour change and incremental thermal dose as sequence inputs. A 32-hour GRU with 24 hidden units learns conditional probabilities for survival or each of three first events in 60 future five-hour bins. Only observed exposure contributes to the loss. Prediction inputs never include future life, event labels, severity, scenario or split.

An average in log probability space gives physics and learned hazards a validation-selected weight. This keeps each conditional distribution normalised without assuming independent evidence. Isotonic regression on the calibration machines recalibrates pooled all-cause cumulative incidence. New probability mass retains the within-bin shares of competing causes. Mode-specific calibration must still be tested. Confidence here is the calibrated probability of any event within 50 h. It is not an accuracy guarantee. All filter tuning, hazard bins, GRU architecture and fusion weights are modelling choices, not measured machine constants.

The technical predict function returns mode-specific cumulative probabilities at 10/25/50/100 operating hours, first-event q10/q50/q90 and per-mode quantiles conditional on that mode occurring first within the 300-hour horizon. A missing quantile means insufficient mass inside the horizon. The service window uses first-event q10 and q90. Calendar conversion uses the machine’s median observed operating-hour span on previous active days, excluding today. No usable history means no calendar estimate. Calendar dates are approximate. A new service cycle needs a fresh commissioning baseline. Check commissioning data for pre-existing faults before use.

Cloud scoring accepts one complete running observation per operating hour. Missing an entire hour restarts the contiguous baseline. The offline pipeline forward-fills up to two missing input hours for context only and excludes missing anchors. Check transfer under dropout before deployment. The adapter maps 50-hour mode probability to existing part_scores in [0,1], health to 100 × (1 − highest mode probability), and keeps the existing 40/70 health boundaries and inspect-below-25 rule. This health mapping is provisional. It must be validated before customer use. No new dashboard fields. Costs stay in HC.COST with owner-editable rates.

## Dataset and dictionary

The supplied episodes.csv.gz contains **42,087 rows, 61 columns, 192 synthetic machines**. Each row represents one sampled 10-second frame per operating hour. The first 50 hours are baseline. There are 24 machines for each of three single, three pair, one triple and one survivor scenario. Conditions change degradation exposure. First crossings depend on observed proxies, so a simulated component can be deteriorating without reaching its limit before censoring. No data came from a physical rig.

| Machine split | Filter | Pump | Oil | Censored | Total |
|---|---:|---:|---:|---:|---:|
| Fit | 15 | 33 | 30 | 18 | 96 |
| Validation | 5 | 13 | 10 | 4 | 32 |
| Calibration | 5 | 12 | 10 | 5 | 32 |
| Test | 4 | 11 | 10 | 7 | 32 |

Sensor defaults are synthetic. Device resolution follows the linked references. Dispersion, dropout frequency and environmental effects are simulation choices. Verify the actual device variants and measured distributions.

| Raw columns | Defaults and decoding |
|---|---|
| temp_ticks | [DS18B20](https://www.analog.com/media/en/technical-documentation/data-sheets/DS18B20.pdf), 12-bit 1/16 °C. Divide by 16, −127 °C invalid. |
| flow_pulses_10s | [YF-S201](https://wiki.seeedstudio.com/Water-Flow-Sensor/), nominal 450 pulses/L. Divide by 75 for L/min. 4.2 L/min full bench flow in simulation. Validate by collecting a known volume at each duty. |
| echo_us | [HC-SR04](https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf), round-trip µs ×0.1715 mm at nominal room temperature. Zero means no echo. 20 mm lower bound, 105 mm floor and 75 mm depth. Timing resolution exceeds the approximate 3 mm accuracy. Check against measured fill levels. |
| vib_counts_rms | [ADXL345](https://www.analog.com/media/en/technical-documentation/data-sheets/adxl345.pdf), nominal 3.9 mg/count. Synthetic 50 Hz RMS equivalent uses ×3.9×9.80665/(2π×50) mm/s. A simplified spectral proxy. Verify sensor scale and mounting with a reference vibration meter. |
| white_adc, red_adc, green_adc, filter_adc, pump_adc | [Uno ADC](https://docs.arduino.cc/tutorials/uno-rev3/AnalogInput), 0…1023. Divide optical values by 10.23 for percent. Clean synthetic W/R/G references 75/70/72%, dark 5%. |
| flicker_pct, flags | White coefficient of variation in percent. Fault bits 1 flow, 2 vibration, 4 echo, 8 temperature, 16 light, 32 dry run, 64 prime, 128 running. 1,387 rows have injected faults. |

| Remaining columns | Definition |
|---|---|
| machine_id, scenario, split, source | Episode ID, planned stressors, immutable machine partition, synthetic origin |
| op_hours, hours_per_day, rated_lpm, ambient_c, duty_pct | Operating clock, nominal utilisation, pump size, ambient temperature and PWM |
| heat, cavitation, water | Dimensionless condition variables, never target labels |
| Converted fields | See the reconciliation and equations in README.md. Blank values indicate missing data. light_loss_pct is attenuation and dose_rate is equivalent hours per operating hour. |
| filter_resistance, volumetric_efficiency, vibration_energy | bar/(cSt·L/min), delivery fraction and normalised (mm/s)² |
| thermal_dose_h, particle_growth | Cumulative equivalent exposure and count change per mL per hour |
| filter_reference_bar, pump_index, oil_index | Resistance at reference flow and 30 cSt, efficiency and maximum relative oil damage |
| first_event, followup_h, censored | Observed first cause, remaining observable hours and overall survival flag |
| {filter,pump,oil}_ttf_h, _censored, _severity | Remaining observed hours for winner, event unobserved indicator, simulated latent progress capped at 1. Exclude these from features. |

### Dashboard rates in rupees

HC.R0 defaults are downtime/day 18,000, oil 45,000, filter 4,500, overhaul 110,000, pump replacement 320,000, cooler service 3,000 and top-up 2,500. HC.COST applied to these examples gives the following amounts.

| Component | Fix now | Breakdown |
|---|---:|---:|
| Pump | 128,000 | 455,000 |
| Filter | 9,000 | 85,500 |
| Oil | 54,000 | 209,000 |

## Verification

Host tests passed for firmware/tests/run_tests.sh, the v1 push and ingest handlers against mock storage and a calibrated synthetic CAN replay with 7 stored frames. The MCP2515 receiver compiled against stubs. Actual bus reception used simulated TWAI. No hardware or AWS write was tested. Cross-language parity passed 4,374 cases including 4,096 random inputs, 256 flag combinations, sensor bounds and the simultaneous disconnected LDR, missing probe and silent flow test. All affected fields were null. All 301 clean frames passed VALID and 272 rolling sensor checks in rig mode. Unfitted torch and NumPy GRU outputs agreed. Probability bounds, nondecreasing incidence, censor labels, missing/stale reads and the existing customer JSON field allowlist passed. No optimisation or calibration fit was run.

### Controlled sweep

Each row below is the mean of nine ideal inverse-physics inputs at 60/80/100% duty and 32/35/38 °C water temperature. The within-row range was below 10⁻⁹. Each indicator changed monotonically across the imposed stress sweep. This verifies cancellation under the assumed equations, not real-world invariance.

| Stress | Resistance ×10⁶ | η | Energy | Colour | Drift | Particles/mL |
|---:|---:|---:|---:|---:|---:|---:|
| 0 | 133.33 | .9091 | 1.960 | 0 | 0 | 207 |
| .25 | 200 | .8941 | 3.186 | .25 | .05 | 550 |
| .50 | 266.67 | .8791 | 4.709 | .50 | .10 | 1,465 |
| .75 | 333.33 | .8641 | 6.528 | .75 | .15 | 3,900 |
| 1 | 400 | .8491 | 8.644 | 1 | .20 | 10,382 |

Thermal dose intentionally grows faster when hotter. Growth is a derivative and can be negative under noise. Neither is expected to be flat or monotonic in every noisy window. A physical independence claim remains unverified.

### Ablation status

No accuracy, ECE, interval coverage, reliability plot or improvement over baseline has been measured. Run evaluate.py after training. It compares raw endpoint margins with 25-hour linear extrapolation, indicators only, Kalman only, GRU only and calibrated fusion. It selects each 50-hour alarm threshold on validation machines under a common false-start budget. It reports realised test false starts per 1,000 eligible hours, mean first correct warning lead including misses as zero, median RUL MAE, double penalty for late estimates, observed and scored counts, interval coverage, per-mode Brier and ten-bin ECE. Censoring before a horizon excludes that observation. Scores are descriptive for the observed subset. Compare actual alarm rates before claiming improvement.

## Small real validation set

On a low-pressure water bench only, follow the exact pump manual, keep a relief/bypass path open, protect against dry running, and stop at equipment limits, leaks, excessive current or loss of flow. Isolate power before changes. Never deadhead the pump or contaminate an excavator. Use an independent gauge, flow reference and temperature check. Record machine ID, calibration, elapsed and operating times, duty, stress step and measured reference in a separate log.

1. Repeat the clean baseline at several duties on different days. Keep at least one full run per condition untouched for comparison.
2. Increase restriction gradually in a bypass-equipped test branch. Record differential pressure at each stable step and set the filter pot to the independently measured scaled value. A hand-set pot alone cannot validate a physical pressure relationship.
3. Simulate delivery loss with a controlled return bypass at fixed commanded duty. Under-drive only within the rated envelope. Merely reducing commanded duty should normalise away. Record delivered flow and vibration independently.
4. Use an isolated optical cell with measured increments of compatible dye and fine particle standard, separately then together. Keep abrasives out of the pump. Flush and repeat clean controls. Record a stopped run as censored unless an independently defined end condition occurred.
5. Capture one telemetry v1 JSON message per line and compare a matching scenario with `python prognostics/compare_rig.py rig.jsonl --machine SIM-0001`. The script aligns percentage of observed operating time and exports trajectories, differences and RMSE. SIM-0001/2/3 are filter/pump/oil respectively. A synthetic self-comparison passed within 2×10⁻¹³. This tests shape comparison only. No real rig validation or lifetime scaling has been performed.

