from itertools import groupby
import unittest

from cloud.lambdas.accelerated import expand
from cloud.lambdas.aggregate import summarize
from cloud.lambdas.clean import clean
from config.core import F, K
from ml.infer import pilot_window
from ml.trend import approaching
from simulator.ramp import frame, PART, WARM, STEPS


def history(n, *, control=False, load=160):
    rows = []
    for i in range(WARM + STEPS + 1):
        ms = 1797752494322 + i * 5000
        r = frame(n, i, ms, 'test', control=control, load=load)
        rows.append(clean(dict(r, received=ms, topic_asset=r['asset_id']), rows[-21:]))
    return rows


def features(rows):
    return [summarize(list(group)) for _, group in groupby(rows, lambda r: r['ts_epoch_ms'] // 300000)]


class TestEarlyWarning(unittest.TestCase):
    def test_fixed_mode_only(self):
        readings = history(2)
        name = 'hicore-node-1'
        sample = dict(readings[0], topic_asset=name, asset_id=name, device_id=name, source='real',
                      received=readings[0]['ts_epoch_ms'], fw_version='hardcoded-test-1')
        # Repeated timestamps are duplicates, not a consecutive 20-sample window.
        def prior(row):
            return [dict(row, ts_epoch_ms=row['ts_epoch_ms'] - i*5000) for i in range(20, 0, -1)]
        self.assertEqual(clean(sample, prior(sample))['issues'], [])
        with self.assertRaises(ValueError):
            frame(1, 0, 1, 'test')
        for version in ['esp32', 'pc-ramp-v1-test']:
            live = dict(sample, fw_version=version)
            self.assertIn('flat:flow_lpm', clean(live, prior(live))['issues'])
        invalid = dict(sample, sensor_ok=125)
        self.assertIn('invalid:flow_lpm', clean(invalid, prior(sample))['issues'])

    def test_session_boundary(self):
        rows = history(4)
        self.assertEqual(len(pilot_window(expand(features(rows)))), len(rows))
        self.assertEqual(len(pilot_window(expand(features(rows[:-2] + rows[-1:])))), 1)
        for patch in (dict(fw_version='pc-ramp-v1-other'), dict(issues=['flat:oil_temp_c'])):
            previous = dict(rows[-2], **patch)
            self.assertEqual(len(pilot_window(expand(features(rows[:-2] + [previous, rows[-1]])))), 1)
        self.assertFalse(pilot_window(expand(features([dict(rows[-1], sensor_ok=0)]))))

    def test_regression_lead(self):
        signals = {2: [F[0]], 3: [F[5]], 4: [K[1], F[4]], 5: [F[2]]}
        for n in PART:
            rows = history(n)
            self.assertTrue(all(not r['issues'] for r in rows))
            self.assertEqual(rows[-1]['status'], 'critical')
            limit = next(i for i,r in enumerate(rows) if r['status'] != 'healthy')
            hits = [i for i in range(limit) if approaching(expand(features(rows[:i+1])), signals[n])]
            self.assertTrue(hits)
            self.assertGreaterEqual(hits[0], WARM)
            self.assertTrue(all(i in hits for i in range(hits[0],limit)))

    def test_controls(self):
        for load in [120, 160, 210, 260]:
            history_rows = history(4, control=True, load=load)
            for i in range(12, len(history_rows)+1):
                rows = expand(features(history_rows[:i]))
                self.assertFalse(approaching(rows, [K[1], F[4], F[0], F[2], F[3], F[5]]))
        rows = expand(features(history(4)[:22]))
        rows[-2][F[6]] = 250
        self.assertFalse(approaching(rows, [K[1], F[4]]))
