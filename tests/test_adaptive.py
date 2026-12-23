import json
import os
import unittest
from copy import deepcopy
from pathlib import Path

import numpy as np

from cloud.lambdas.seven import compact, pack7
from config.core import A, F, P, interp, viscosity
from hydraulic.adaptive import assess, stabilize, REQUIRED, PARTS

FOLDER = os.environ.get('HICORE_MODEL_PATH', 'hydraulic/weights')
START = 1797942000000


def frame(i, node=1, offset=0, pump=0, clog=0, oil=0, spike=0, bench=False, p=None):
    ms = START + i * 5000
    pressure = p or 180 + (i % 5 - 2) * 2
    load = pressure / 350
    t = 65 + offset * 6 + 10 * load + 8 * pump + 6 * oil + .05 * (i % 3)
    q = interp(pressure, P['expected_flow']) * (1 - (.0616 + .018 * offset + .22 * pump) * load)
    v = 1.455 + .5 * load + offset * .6 + 5.5 * pump ** 2 + spike
    dp = (.78 + offset * .1 + 7.8 * clog**2) * viscosity(t) / 46 * q / 300
    values = [t, q, 16 + offset + 6 * oil, 76 - 3 * offset - 5 * oil, v, dp, pressure]
    if bench:
        for j in (0, 1, 4, 5, 6):
            values[j] = interp(values[j], A[F[j]], True)
    return compact(dict(zip(F, values), ts_epoch_ms=ms, topic_asset='hicore-node-'+str(node),
                        received=ms), [])


def batch(rows):
    last = rows[-1]
    out = dict(last, observed_ms=last['ts_epoch_ms'], valid_input=not last['issues'])
    pack7(rows, out)
    return [out]


def run(rows, state=None, start=6):
    outputs = []
    for i in range(start, len(rows)):
        state, report = assess(batch(rows[max(0,i-19):i+1]), FOLDER, state)
        state = json.loads(json.dumps(state, allow_nan=False))
        if report:
            outputs.append(report)
    return state, outputs


class Calibration(unittest.TestCase):
    def test_invalid_pump_off_constant_and_mixed_streams(self):
        rows = [frame(i) for i in range(7)]
        for update in [dict(pump_on=False), dict(sensor_ok=63), dict(issues=['spike']),
                       dict(can_fault=True), dict(fw_version='other')]:
            changed = deepcopy(rows)
            changed[4].update(update)
            _, r = assess(batch(changed), FOLDER)
            self.assertFalse(r['ready'])
            self.assertNotIn('health_score', r)
        for r in rows:
            r.update({k:rows[0][k] for k in F})
        self.assertIn('Unchanging', assess(batch(rows), FOLDER)[1]['reason'])

    def test_no_unhealthy_or_degrading_baseline(self):
        for kwargs in [dict(pump=.92), dict(oil=.95), dict(clog=.8)]:
            s, r = run([frame(i, **kwargs) for i in range(61)])
            self.assertFalse(any(v['ready'] for v in r))
            self.assertNotIn('center', s['profiles']['excavator'])
        _, r = run([frame(i, offset=i/48) for i in range(56)])
        self.assertEqual(r[-1]['reason'], 'Drift during calibration')

    def test_score_rate_and_no_rebound_on_chatter(self):
        track = {}
        scores = [stabilize(track, 5000*i, risk, risk > 0, not risk) for i, risk in
                  enumerate([0]*12 + [100]*12 + [0]*12 + [100]*12 + [0]*80)]
        self.assertGreaterEqual(min(scores[:48]), 80)
        self.assertEqual(scores[23], scores[35])
        self.assertLess(scores[47], scores[-1])
        self.assertLessEqual(np.abs(np.diff(scores)).max(), 1)
        before = scores[-1]
        self.assertEqual(stabilize(track, 3000000, 0, False, True), before)


@unittest.skipUnless(Path(FOLDER, 'meta.json').exists(), 'requires deployed 30-second weights')
class ModelReplay(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = [frame(i) for i in range(56)]
        cls.state, cls.out = run(cls.rows)

    def test_baseline_maps_distinct_initial_values_and_bench(self):
        self.assertEqual(sum(v['ready'] for v in self.out), 1)
        self.assertEqual(self.out[-2]['accepted'], REQUIRED-1)
        for kw in [dict(node=2, offset=1), dict(node=5, offset=-1), dict(bench=True)]:
            state, r = run([frame(i, **kw) for i in range(56)])
            self.assertTrue(r[-1]['ready'])
            for key in PARTS:
                a = self.out[-1]['components'][key]
                b = r[-1]['components'][key]
                self.assertEqual(b['status'], 'healthy')
                self.assertAlmostEqual(a['rul']['q50'], b['rul']['q50'], delta=2)
            self.assertEqual(r[-1]['mode'], 'bench-equivalent' if 'bench' in kw else 'excavator')

    def test_duplicate_restart_profile_and_gap(self):
        s, r = assess(batch(self.rows), FOLDER, self.state)
        self.assertIsNone(r)
        self.assertEqual(s, self.state)
        for rows in [[frame(i, node=2) for i in range(56,63)],
                     [dict(frame(i), fw_version='new') for i in range(56,63)]]:
            s, r = assess(batch(rows), FOLDER, self.state)
            self.assertEqual(r['accepted'], 1)
        _, r = assess(batch(self.rows+[frame(109)]), FOLDER, self.state)
        self.assertFalse(r['ready'])
        s, r = assess(batch([frame(i) for i in range(110,117)]), FOLDER, self.state)
        self.assertEqual(r['calibrated_ms'], self.out[-1]['calibrated_ms'])

    def test_spike_keeps_measured_alarm_and_no_health_jump(self):
        rows = self.rows + [frame(i, spike=7 if i == 57 else 0) for i in range(56,69)]
        _, r = run(rows, self.state, 56)
        self.assertEqual(r[1]['measured_status'], 'critical')
        self.assertTrue(all(v['health_score'] == 100 for v in r))
        self.assertTrue(all(v['components']['pump']['status']=='healthy' for v in r))

    def test_sustained_pump_filter_oil_degradation(self):
        for field, key in [('pump','pump'), ('clog','filter'), ('oil','oil')]:
            rows = self.rows + [frame(i, **{field:min(.89, (i-55)*.07)}) for i in range(56,81)]
            state, r = run(rows, self.state, 56)
            last = r[-1]['components'][key]
            self.assertIn(last['status'], ('warning','critical'), key)
            self.assertLess(last['rul']['q50'], self.out[-1]['components'][key]['rul']['q50'])
            self.assertLess(last['health_score'], 100)
            self.assertLessEqual(max(abs(a['health_score'] - b['health_score']) for a,b in zip(r,r[1:])),1)
            self.assertEqual(self.state['profiles']['excavator']['center'],state['profiles']['excavator']['center'])
            self.assertTrue(last['evidence'])

    def test_realistic_load_changes_do_not_move_health(self):
        _, r = run(self.rows + [frame(i,p=[105,175,280,320][i%4]) for i in range(56,70)], self.state, 56)
        self.assertTrue(all(v['health_score']==100 for v in r))


class ServiceTiming(unittest.TestCase):
    def test_recorded_node2_times(self):
        from cloud.lambdas.seven import clock_evidence, pc_clock
        samples = [(1797997396843, 1797997435000), (1797997399834, 1797997438000),
                   (1797997402822, 1797997441000)]
        record = {}
        for n, (t, receipt) in enumerate(samples, 1):
            record = clock_evidence([{'evidence': {'clock': record}}], t, receipt)
            self.assertEqual(record['consecutive'], n)
        for i in range(1, 6):
            self.assertEqual(pc_clock(dict(topic_asset='hicore-node-'+str(i),
                                           ts_epoch_ms=t, received=receipt)), i != 1)
        self.assertEqual(clock_evidence([{'evidence': {'clock': record}}], t, receipt)['consecutive'], 1)

    def test_service_is_separate_from_failure(self):
        from hydraulic.adaptive import life_score, service_plan
        meter = dict(ms=0, warnings={}, start=0)
        self.assertEqual(life_score(5508.14, 7529.47), 73)
        self.assertEqual(service_plan(meter, 'pump', 1, 5508.14)['hours'], 8)
        self.assertEqual(service_plan(meter, 'oil', 0, 1700.92)['hours'], 250)
        self.assertEqual(service_plan(meter, 'filter', 0, 545.54)['basis'], 'scheduled')
        meter['ms'] = 3600000
        self.assertEqual(service_plan(meter, 'pump', 1, 5508.14)['hours'], 7)
        self.assertEqual(service_plan(meter, 'pump', 2, 5508.14)['hours'], 0)
        self.assertEqual(service_plan(meter, 'oil', 0, 1700.92)['engine_check_h'], 249)
        self.assertEqual(service_plan(meter, 'filter', 0, 23)['hours'], 23)
        meter['ms'] *= 250
        self.assertTrue(service_plan(meter, 'oil', 0, 1700.92)['due'])

    def test_urgent_warning_recrossing(self):
        from hydraulic.adaptive import keep_urgent
        for key in ('pump', 'filter', 'oil'):
            with self.subTest(component=key):
                track = {}
                self.assertFalse(keep_urgent(track, 0, 2, 2, True))
                for t in range(5000, 90001, 5000):
                    self.assertTrue(keep_urgent(track, t, 1, 1, True))
                self.assertFalse(keep_urgent(track, 95000, 1, 1, True))
                self.assertEqual(track, {})

    def test_urgent_clears_on_recovery_gap_or_unconfirmed_spike(self):
        from hydraulic.adaptive import keep_urgent
        for elapsed, rank, measured, confirmed in [(5000, 0, 0, True), (5000, 1, 0, True),
                                                   (16000, 1, 1, True), (5000, 1, 1, False)]:
            track = {}
            keep_urgent(track, 0, 2, 2, True)
            self.assertFalse(keep_urgent(track, elapsed, rank, measured, confirmed))
            self.assertFalse(keep_urgent(track, elapsed+5000, 1, 1, True))
        track = {}
        keep_urgent(track, 0, 2, 2, False)
        self.assertFalse(keep_urgent(track, 5000, 1, 1, True))

    def test_event_needs_prior_confirmation_and_continuous_same_sensor(self):
        from hydraulic.adaptive import recent_confirmation
        hit = dict(field='oil_cleanliness_iso4um', active=True, kind='sustained',
                   hits=19, samples=19, first_hit_ms=0)
        for invalid in [[], [dict(hit, hits=18)], [dict(hit, field='oil_level_pct')],
                        [dict(hit, first_hit_ms=5000)], [dict(hit, active=False)]]:
            track = {}
            self.assertIsNone(recent_confirmation(track, 0, [hit], False))
            self.assertEqual(recent_confirmation(track, 0, [hit], True), 0)
            self.assertEqual(recent_confirmation(track, 60000, [hit], False), 0)
            self.assertIsNone(recent_confirmation(track, 65000, invalid, False))
            self.assertIsNone(recent_confirmation(track, 70000, [hit], False))
        recent_confirmation(track, 0, [hit], True)
        self.assertIsNone(recent_confirmation(track, 95000, [hit], False))

    def test_valid_runtime_only(self):
        from hydraulic.adaptive import running_ms
        times = [(1797997396843, True), (1797997399834, True), (1797997402822, True)]
        self.assertEqual(running_ms(times, times[1][0]), 2988)
        self.assertEqual(running_ms(times[1:] + [(1797997441000, True)], 0), 2988)
        self.assertEqual(running_ms([times[0], (times[1][0], False), times[2]], 0), 0)


if __name__ == '__main__':
    unittest.main()
