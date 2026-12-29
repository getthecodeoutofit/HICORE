"""Regression tests for the Node 1 compact stream. Use unittest discovery."""
import math
import unittest

from test_adaptive import frame, batch, FOLDER, F
from hydraulic.adaptive import live_forecast
from cloud.lambdas.seven import compact


class Diagnosis(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = [frame(i) for i in range(60)]
        cls.initial = None
        for i in range(60):
            cls.initial, result = live_forecast(batch(cls.rows[:i+1]), FOLDER, cls.initial)
        assert result['trained']

    def simulate(self, mode):
        rows = self.rows.copy()
        state = self.initial
        alerts = {}
        for i in range(1, 32):
            r = frame(59+i, p=160+15*math.sin(i*.4))
            t = r['ts_epoch_ms']
            values = [r[k] for k in F]
            if mode == 'valve' and 4 <= i <= 9:
                values[1] -= 12
                values[4] += .55
            if mode == 'abrupt' and i >= 9:
                values[1] -= 45
                values[4] += 3
            if mode == 'drift':
                values[1] -= .42*i
                values[4] += .019*i
            if mode == 'coincident':
                values[1] -= i
                values[4] += .09*i
                values[5] += .035*i
            if mode == 'sensor' and i == 10:
                values[1] = None
            event = dict(zip(F, values), topic_asset='hicore-node-1', ts_epoch_ms=t, received=t)
            rows.append(compact(event, rows[-31:]))
            state, result = live_forecast(batch(rows[-22:]), FOLDER, state)
            if mode == 'sensor' and i == 10:
                self.assertIsNone(result.get('health_score'))
                self.assertIn('flow_lpm', result['reason'])
            for key, part in result['components'].items():
                if part['status'] != 'healthy':
                    alerts.setdefault(key, i*5)
        return alerts

    def test_no_component_alarm_on_transient_or_dropout(self):
        self.assertEqual(self.simulate('valve'), {})
        self.assertEqual(self.simulate('sensor'), {})

    def test_immediate_threshold_and_early_drift(self):
        self.assertEqual(self.simulate('abrupt'), {'pump': 45})
        drift = self.simulate('drift')
        self.assertEqual(set(drift), {'pump'})
        self.assertLess(drift['pump'], 110)

    def test_both_faults_remain_visible(self):
        self.assertEqual(set(self.simulate('coincident')), {'pump', 'filter'})
