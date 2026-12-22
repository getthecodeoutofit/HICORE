import os
import unittest
from pathlib import Path
from unittest.mock import patch
import boto3
from moto import mock_aws
from cloud.lambdas.aggregate import summarize
from tests.test_adaptive import FOLDER, frame


@unittest.skipUnless(Path(FOLDER, 'meta.json').exists(), 'requires deployed 30-second weights')
class TrialStream(unittest.TestCase):
    @mock_aws
    @patch.dict(os.environ, AWS_DEFAULT_REGION='ap-southeast-2', Features='features', Trial='trial')
    def test_stream_isolation_restarts_and_history(self):
        from cloud.lambdas import app, calibration
        db = boto3.resource('dynamodb')
        for name in ['features', 'trial']:
            db.create_table(TableName=name, BillingMode='PAY_PER_REQUEST',
                            KeySchema=[dict(AttributeName='asset_id', KeyType='HASH'),
                                       dict(AttributeName='ts_epoch_ms', KeyType='RANGE')],
                            AttributeDefinitions=[dict(AttributeName='asset_id', AttributeType='S'),
                                                  dict(AttributeName='ts_epoch_ms', AttributeType='N')])
        features = db.Table('features')
        trial = db.Table('trial')
        asset = 'hicore-node-1'
        event = {'Records':[dict(eventName='MODIFY', dynamodb=dict(Keys=dict(asset_id={'S':asset})))]}
        with patch.object(app, 'db', db), patch.object(calibration, 'WEIGHTS', FOLDER), \
                patch.object(boto3, 'client', side_effect=AssertionError('unexpected client')):
            for i in range(6, 56, 7):
                values = summarize([frame(j) for j in range(i+1)])
                features.put_item(Item=app.item(values))
                answer = calibration.handler(event, None)
            self.assertEqual(answer[asset], 'scored')
            self.assertEqual(calibration.handler(event, None)[asset], 'already processed')
            self.assertEqual(trial.scan()['Count'], 9)
            record = app.native(trial.get_item(Key={'asset_id':asset, 'ts_epoch_ms':0})['Item'])
            self.assertTrue(record['reference']['trained'])
            self.assertEqual(record['candidate']['health_score'], 100)
            self.assertNotIn('expires', record)
            self.assertTrue(all('expires' in r for r in app.rows('Trial', asset)))
            self.assertEqual(features.scan()['Count'], 1)
            self.assertEqual(calibration.handler({'Records':[]}, None), {})
