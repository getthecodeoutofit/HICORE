# Dashboard monitoring and recovery

The Sydney stack hicore-rig-v2-ui-operations owns the Lambda, schedule, Lambda-only SNS subscription, journal and dashboard read policy. Use the deployed stack template as the source of the environment bindings. Keep its inline index.py in sync with monitor.py. The base stack generator has different batching defaults from production. Do not redeploy the base stack over the live stack.

A notification refreshes all seven metric alarms. The two-minute schedule reconciles state even when no notification arrives. The dashboard reads only the ui partition. Checks older than six minutes are unavailable. An OK alarm indicates infrastructure status only. Check each machine's timestamp separately.

## Recovery

1. Inspect the archive partition in hicore-rig-v2-operations. Each original SQS body is keyed by message ID. Open messages stay in SQS for its retention period. DynamoDB keeps the copy. A prediction failure contains stream metadata, not the original feature values.
2. Compare stream, time range, batch size and affected assets against the history and prediction tables. Reconstruct missing windows in time order with the matching model and calibration. Preserve gaps and warm-up periods. Never send historical alerts to devices.
3. Keep reconstructions in replay#<asset_id> keyed by the original timestamp as a string. Store the labelled model response in forecast. Use conditional writes, read back every result, and compare timestamps with source records. Do not replace live forecasts or the calibration state.
4. Only after the affected range is accounted for, mark those archive rows recovered with an explanation. Quarantine malformed data with a reason. The monitor removes a queue message only after matching its ID and body with a resolved archive record. Future unresolved batches require review. Verify queue depth, archive counts, and the dashboard. Never purge the queue.
