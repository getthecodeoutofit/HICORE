# HICORE V9 — ten-sensor contextual forecasting pilot

**Simulation only.** Not a field-validated diagnostic tool, OEM service limit, or authorization to continue operating machinery. Keep V7/V8 backups. Public frontend is intentionally read-only; never expose genuine customer data through it.

## Inputs (only approved sensors)
Oil temperature (°C), delivered oil flow (L/min), oil level (%), pump vibration RMS (mm/s), particles ≥4 µm/mL, filter inlet and outlet gauge pressure (bar), pump inlet and outlet gauge pressure (bar), pump case-drain flow (L/min). Operating hours, device timestamp, original dataset timestamp, machine ID, sequence and run ID are metadata. Locations and site descriptions are assigned in `model/contextual.py`. No TAN, viscosity, water, RPM, displacement or separate filter-flow sensor. No absolute volumetric efficiency claim.

## Model and data
64 independent synthetic 250-hour histories, 1001 readings each at 0.25 operating-hour steps (64,064 rows), plus five unlabeled replay CSVs. 8 runs each of healthy, pump, filter, oil condition, pump/filter, oil/pump, combined, heavy-duty healthy. 40/8/16 trajectory split; validation reserved, test held out. `datasets/manifest.csv` documents labels and split; the descriptive site assignments are not training inputs or observed geographical effects. Endpoints are generated simulation outcomes, with synthetic follow-up to 350 hours, not actual failure labels. Oil condition is contamination/thermal intervention risk, NOT chemical oil life.

`model/generate_train.py` trains 12 L2 logistic regressions (C=.5) on 22 engineered features (11 quantities × mean/trend), using five operating hours / 21 consecutive samples. Features include differential pressure and empirical flow/temperature-adjusted restriction and load/temperature-adjusted leakage proxies, not measured filter flow, viscosity or true pump efficiency. Separate Ridge regression (alpha=10) estimates current simulated wear; condition index = clipped 100×(1−predicted wear); overall = weakest monitored component. No exact countdown: 10,25,50,100-hour classifier scores yield first 50% crossing band, or abstain. Scores are not calibrated field probabilities. The bands are not confidence intervals. Oil displays a modeled intervention band, never chemical RUL. Inspect `model/evaluation.json` for misses and conditional errors. Current endpoint flag uses estimated health ≤5, not a verified physical limit.

Regional intelligence: demo machine assignments SIM-01 and SIM-03 Palakkad, SIM-02 and MVP-01 Kochi. Seeded earlier synthetic cases from training trajectories plus the last modeled endpoint event for each machine/component (7-day expiry). Compare another machine in the same area, same component and similar sensor-feature signature; require independent local uncertainty/warning/inspection evidence. Regional advisory may trigger inspection priority notification; does not overwrite logistic scores or RUL. No claim of causal geographic risk, learned regional model, or actual GPS. The site cost calculator uses user-entered hourly downtime cost and hours only. No autonomous component replacement; verify OEM tests first.

## Deploy: CloudShell, Sydney (ap-southeast-2)
1. Download complete ZIP, upload via CloudShell Actions > Upload file, extract:
```
cd ~
export AWS_DEFAULT_REGION=ap-southeast-2 AWS_PAGER=""
unzip -n HICORE_V9_Complete.zip
cd ~/HICORE_V9
aws sts get-caller-identity
```
Existing account expected 055896257746. Verify IoT rule SQL and Lambda handler before changing anything:
```
aws iot get-topic-rule --rule-name hicore_three_state_rule --query rule.sql --output text
aws lambda get-function-configuration --function-name hiCoreOilClassifier --query '{Handler:Handler,State:State,Table:Environment.Variables.TELEMETRY_TABLE_ARN}' --output table
```
Expect timestamp() AS received_at, topic(2) AS topic_machine_id, topic hicore/+/telemetry, handler lambda_function.lambda_handler, table hicore-telemetry. Stop old publishers for these machines. Old V7 controllers should be stopped before V9 replay (if installed: `cd ~/HICORE_Intelligence && python3 controller.py stop --machine all`). Do not delete old infrastructure. If V8 was deployed, its forecast stack is separate; avoid viewing its old dashboard during V9 replay.

2. Backup existing ingestion. Do not continue if either command fails:
```
mkdir -p ~/HICORE_Backup
curl -fLsS "$(aws lambda get-function --function-name hiCoreOilClassifier --query Code.Location --output text)" -o ~/HICORE_Backup/ingestion_before_v9.zip
unzip -t ~/HICORE_Backup/ingestion_before_v9.zip
```
Keep the backup privately in S3 if desired; do not commit it to GitHub.
```
cd ~/HICORE_V9/aws
aws lambda update-function-code --function-name hiCoreOilClassifier --zip-file fileb://ingestion.zip --query '{Name:FunctionName,Status:LastUpdateStatus}' --output table
aws lambda wait function-updated --function-name hiCoreOilClassifier
```
This preserves configuration, IAM and table. The V9 ingestion preserves original nine inputs and optionally accepts case drain and operating hours, adds schema marker, uses AWS receipt time. Old publisher remains compatible but V9 forecasts require new fields. Only use this replacement if the original handler and table match. Independently customized ingestion must be merged manually.

3. Deploy separate V9 stack:
```
cd ~/HICORE_V9/aws
bash deploy.sh
aws cloudformation describe-stacks --stack-name hicore-v9-forecast --query 'Stacks[0].StackStatus' --output text
```
Expect CREATE_COMPLETE or UPDATE_COMPLETE. Script uploads `worker.zip` to private bucket hicore-dataset-mvp, creates state table, Lambda, EventBridge one-minute schedule, IAM role, HTTP API. No model training or Docker needed. If it fails inspect CloudFormation Events. Keep generated token `~/.hicore-v9-token` private; do not reuse exposed V7 token. Back up source archive in private S3; token must not be included.

4. Replay in one terminal:
```
cd ~/HICORE_V9
python3 -c 'import boto3; print(boto3.__version__)'
python3 telemetry.py all --cloudshell --interval 1 --loop
```
If boto3 absent: `python3 -m pip install --user boto3`. Default machine/scenario: sim-01 pump, sim-02 filter, sim-03 combined, mvp-01 healthy. Each run is 250 operating hours (~17 minutes at one second per reading), loops reset run ID and operating hours; these are separate simulations, not repaired physical machines. Use Ctrl+C before changing scenario. For oil-only:
```
python3 telemetry.py sim-02 --cloudshell --dataset datasets/replay_oil.csv --interval 1 --loop
```
One publisher per machine. `--dataset` accepts custom CSV matching the replay schema. Do not use intervals >5 seconds with current five-minute TTL; at long intervals insufficient readings survive. Local PC optional: install/configure AWS credentials, use the same command without --cloudshell; IAM signature may fail on a severely skewed PC clock, so CloudShell preferred. Never publish credentials in chat/repo.

5. Verify in separate tab:
```
aws dynamodb query --table-name hicore-telemetry --key-condition-expression 'machine_id = :m' --expression-attribute-values '{":m":{"S":"sim-01"}}' --consistent-read --no-scan-index-forward --limit 1 --query 'Items[0].{Schema:telemetry_schema.S,Hour:operating_hours.N,Drain:pump_case_drain_flow_lpm.N,Time:timestamp.S,Seq:seq.N}' --output table
URL=$(aws cloudformation describe-stacks --stack-name hicore-v9-forecast --query 'Stacks[0].Outputs[?OutputKey==`ApiUrl`].OutputValue' --output text)
curl -fsS -H "Authorization: Bearer $(cat ~/.hicore-v9-token)" "$URL/machines/sim-01/forecast" | python3 -m json.tool
```
SUCCESS needs 21 continuous rows and scheduled processing. COLLECTING = missing history, UNAVAILABLE = stale/wrong schema. Forecasts every minute; browser polls 15 seconds. Inspect CloudWatch if necessary:
```
WORKER=$(aws cloudformation describe-stacks --stack-name hicore-v9-forecast --query 'Stacks[0].Outputs[?OutputKey==`Worker`].OutputValue' --output text)
aws logs tail "/aws/lambda/$WORKER" --since 10m
```
No live cloud deployment performed by the author. CLI requires adequate permissions and existing resources.

6. Vercel: Extract `HICORE_V9_Frontend.zip`, commit all files to a new GitHub repo (api/data.js inside api/). Root Directory = root, Framework preset = Other, build/install/output defaults. Set Production env variables `HICORE_V9_API_URL` = `$URL` and `HICORE_V9_TOKEN` = contents of private `~/.hicore-v9-token`. Add values in Vercel settings, not GitHub. Redeploy. Browser opens directly, no signup/token prompt. Test `/api/data?kind=forecast&machine=sim-01`, then website. For explicit offline preview open `/?preview=1`. Preview is a held-out synthetic snapshot, not live data. Alert acknowledge/restore is browser-session local, sound/browser notifications require permission, no background delivery. Four machines only in backend allowlist; list has search/filter/pagination, not verified 100-machine live scale. Role selector changes navigation/presentation only. Public API does not allow writes.

## Rollback
Stop V9 telemetry. Restore ingestion backup with `aws lambda update-function-code --function-name hiCoreOilClassifier --zip-file fileb://$HOME/HICORE_Backup/ingestion_before_v9.zip` then wait for function-updated. Start old compatible telemetry and V7 controllers only after restoring old input format; use previous Vercel project. Stop V9 schedule by disabling the CloudFormation Schedule physical rule via console if unused. Delete V9 stack only when sure you no longer need its state. Do not delete shared telemetry or bucket. Additional scheduled Lambda/API/DynamoDB/Vercel usage may incur costs.

## Optional local retraining
From full extracted root, `python -m pip install -r model/requirements.txt`, then `python model/generate_train.py`, `python model/build_context.py`, `python model/preview.py`. Rebuild worker.zip with `worker.py`, `forecast.py`, `contextual.py`, `model.json`, `regional_history.json` at archive root before redeploy. Training labels never enter publisher payload. Use real histories, maintenance records, equipment-specific baselines, field calibration and independent validation before commercial use.

## Verification performed
Python compilation, JS syntax, shell syntax, synthetic held-out model evaluation, 5 Python unit tests (healthy replay, schema, oil RUL abstention, same-area corroboration including exclusion of healthy/cross-area, mocked worker/API and missing history), one publisher dry-run. Interactive browser navigation was blocked by the environment; mobile/PC visual and live AWS/Vercel checks remain unverified. Current health timeline is sampled per forecast while a run is active and resets at replay restart. Model cannot know actual physical lifetime from synthetic sensors alone.
