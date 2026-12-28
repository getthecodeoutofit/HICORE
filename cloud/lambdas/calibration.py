"""Read-only consumer of the production feature stream. Writes to Trial only."""
import os
import time

from botocore.exceptions import ClientError
from cloud.lambdas.app import assets, changed, item, native, rows, table
from hydraulic.adaptive import assess
from hydraulic.runtime import infer

WEIGHTS = os.environ.get('HICORE_MODEL_PATH', '/var/task/hydraulic/weights')


def reference(batch):
    hold = None if batch[-1].get('valid_input') else 'Waiting for valid readings'
    live = infer(batch, WEIGHTS, hold=hold)
    result = dict(status=live['status'], trained=live['trained'], model=live['model_version'])
    if live['trained']:
        result['components'] = {key: {k: part[k] for k in ('status', 'rul_h', 'probabilities')}
                                for key, part in live['components'].items()}
        result['events'] = live['events']
    return result


def process(asset):
    trial = table('Trial')
    key = dict(asset_id=asset, ts_epoch_ms=0)
    for _ in range(3):
        old = native(trial.get_item(Key=key, ConsistentRead=True).get('Item', {}))
        batch = rows('Features', asset, 3)
        if not batch or 'window7' not in batch[-1]:
            return 'no window'
        state, report = assess(batch, WEIGHTS, old.get('state'))
        if report is None:
            return 'already processed'
        ts = report['observed_ms']
        record = dict(key, observed_ms=ts, candidate=report, reference=reference(batch))
        condition = dict(ConditionExpression='attribute_not_exists(asset_id)')
        if old:
            condition = dict(ConditionExpression='observed_ms = :old',
                             ExpressionAttributeValues={':old': old['observed_ms']})
        try:
            trial.put_item(Item=item(dict(record, state=state)), **condition)
        except ClientError as exc:
            if exc.response['Error']['Code'] == 'ConditionalCheckFailedException':
                continue
            raise
        if ts // 30000 != old.get('observed_ms', 0) // 30000:
            trial.put_item(Item=item(dict(record, ts_epoch_ms=ts,
                                          expires=int(time.time()) + 14 * 86400)))
        return 'scored' if report['ready'] else report['reason']
    raise RuntimeError('Concurrent updates to calibration state')


def handler(event, context):
    selected = set(assets) if event == {'check_latest': True} else changed(event)
    return {asset: process(asset) for asset in sorted(selected)}
