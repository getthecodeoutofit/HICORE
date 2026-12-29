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

    def test_rapid_ramps_and_recovery(self):
        from hydraulic.runtime import severity
        for key in ('pump', 'filter', 'oil'):
            with self.subTest(key=key):
                rows, state = self.rows.copy(), self.initial
                first_alert = first_limit = None
                scores = []
                for i in range(1, 32):
                    r = frame(59+i, p=180)
                    v = [r[k] for k in F]
                    z = min(1, i/12) if i <= 17 else 0
                    if key == 'pump':
                        v[1] -= 48*z
                        v[4] += 3.6*z
                        v[0] += 7*z
                    elif key == 'filter':
                        v[5] += 3.6*z
                    else:
                        v[2] += 5.7*z
                        v[0] += 7*z
                        v[3] -= 4*z
                    t = r['ts_epoch_ms']
                    event = dict(zip(F, v), topic_asset='hicore-node-1', ts_epoch_ms=t, received=t)
                    rows.append(compact(event, rows[-31:]))
                    state, result = live_forecast(batch(rows[-22:]), FOLDER, state)
                    part = result['components'][key]
                    if severity(rows[-1], key):
                        first_limit = first_limit or i
                        self.assertNotEqual(part['status'], 'healthy')
                    if part['status'] != 'healthy':
                        first_alert = first_alert or i
                    scores.append(part['health_score'])
                    for k, c in result['components'].items():
                        if k != key:
                            self.assertEqual(c['status'], 'healthy')
                self.assertLess(first_alert, first_limit)
                self.assertLess(scores[16], 75)
                self.assertGreater(scores[-1], scores[16])
                self.assertEqual(scores[16:], sorted(scores[16:]))
                self.assertEqual(part['status'], 'healthy')
                self.assertFalse(part['evidence']['confirmed'])

    def test_short_valve_step_does_not_predict_pump_failure(self):
        from unittest.mock import patch
        import node1_benchmark as bench
        with patch.object(bench, 'base', self.rows, create=True), \
             patch.object(bench, 'initial', self.initial, create=True):
            for seed in (43101, 55704, 55706):
                with self.subTest(seed=seed):
                    result = bench.trial(('transient', seed))
                    self.assertEqual(result['threshold'], {})
                    self.assertEqual(result['alert'], {})
                    self.assertEqual(result['confirmed'], {})
