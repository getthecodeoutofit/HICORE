import json
import os
import unittest
from copy import deepcopy
from pathlib import Path

import numpy as np

from cloud.lambdas.seven import compact, pack7
from config.core import A, F, P, interp, viscosity
from hydraulic.adaptive import approaching, assess, baseline_limits, live_forecast, stabilize, REQUIRED, REQUIRED_NODE1, PARTS
from hydraulic.runtime import boosted, model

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
        _, r = run([frame(i, node=2, offset=i/48) for i in range(56)])
        self.assertEqual(r[-1]['reason'], 'Drift during calibration')

    def test_node1_waits_until_the_pump_settles(self):
        # The bench reads higher every second while its pump starts, then holds.
        s, r = run([frame(i, offset=min(i, 10)*.35) for i in range(11)])
        self.assertFalse(any(v['ready'] for v in r))
        self.assertNotIn('center', s['profiles']['excavator'])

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
        # Node 1: the first 30-second window and six more, five seconds apart, in one minute.
        first = next(i for i, v in enumerate(self.out) if v['ready'])
        self.assertEqual(first, REQUIRED_NODE1-1)
        self.assertEqual(self.out[first]['observed_ms'], START + 60000)
        self.assertEqual(self.out[first-1]['accepted'], REQUIRED_NODE1-1)
        shown = live_forecast(batch([frame(i) for i in range(7)]), FOLDER)[1]['reason']
        self.assertTrue(shown.endswith('(1/%d)' % REQUIRED_NODE1), shown)
        # Every other machine still needs eight separate windows.
        _, other = run([frame(i, node=2) for i in range(56)])
        self.assertEqual(sum(v['ready'] for v in other), 1)
        self.assertEqual(other[-2]['accepted'], REQUIRED-1)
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
        self.assertEqual(service_plan(meter, 'filter', 0, 545.54)['hours'], 500)
        self.assertEqual(service_plan(meter, 'oil', 0, 1700.92)['upper_h'], 300)
        self.assertEqual(service_plan(deepcopy(meter), 'pump', 0, 7529.47)['hours'], 1000)
        meter['ms'] = 3600000
        self.assertEqual(service_plan(meter, 'pump', 1, 5508.14)['hours'], 7)
        self.assertEqual(service_plan(meter, 'pump', 2, 5508.14)['hours'], 0)
        self.assertEqual(service_plan(meter, 'oil', 0, 1700.92)['engine_check_h'], 249)
        self.assertEqual(service_plan(meter, 'filter', 0, 23)['hours'], 23)
        # The check comes well before the estimated end of life, never on it.
        self.assertEqual(service_plan(meter, 'filter', 0, 343.42, 68.68)['hours'], 68.68)
        self.assertEqual(service_plan(meter, 'filter', 0, 343.42, 0)['hours'], 8)
        self.assertEqual(service_plan(meter, 'filter', 0, 5, 1)['hours'], 5)
        self.assertEqual(service_plan(meter, 'pump', 0, 5500, 3900)['basis'], 'scheduled')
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


class HorizonRisk(unittest.TestCase):
    def test_clock_drift_needs_advancing_pc_data(self):
        for node in range(1,6):
            for skew in (-604800000,604800000):
                rows = []
                for i in range(3):
                    r = frame(i, node=node)
                    t = r['ts_epoch_ms']
                    packet = dict({k:r[k] for k in F}, topic_asset=r['asset_id'],
                                  ts_epoch_ms=t+skew, received=t)
                    if node == 1:
                        with self.assertRaises(ValueError):
                            compact(packet, rows)
                        continue
                    value = compact(packet, rows)
                    self.assertEqual(value['ts_epoch_ms'], t)
                    self.assertEqual(value['device_ms'], t+skew)
                    self.assertEqual('clock_sync' in value['issues'], i<2)
                    rows.append(value)
                if rows:
                    stalled = compact(dict(packet, received=t+5000), rows)
                    self.assertIn('clock_sync', stalled['issues'])

    def test_one_curve_for_hours_and_risk(self):
        from hydraulic.adaptive import horizon_curve
        raw = dict(rul=dict(q10=4000, q50=7000, q90=9000),
                   probabilities=dict.fromkeys(('8','50','250','1000'),0.))
        for damage in (0., .2, .5, .8, .99):
            rul, risks = horizon_curve(raw, damage)
            self.assertEqual(list(risks.values()), sorted(risks.values()))
            self.assertAlmostEqual(risks['250'],damage)
            for h,v in risks.items():
                self.assertEqual(v>=.5, int(h)>=rul['q50'])
        raw['probabilities']['50'] = .75
        raw['rul'].update(q10=5, q50=32, q90=240)
        rul, risks = horizon_curve(raw,.25)
        self.assertEqual(rul['q50'],32)
        self.assertEqual(risks['50'],.75)
        self.assertGreaterEqual(risks['250'],.9)

    def test_deterioration_rate_at_equal_recent_readings(self):
        from hydraulic.adaptive import deterioration, REFERENCE, NOISE
        center = REFERENCE.copy()
        center[6] = 180.
        profile = dict(center=center,scale=NOISE)
        part = dict(pattern_confirmed=True,rul=dict(q50=7000))
        def feed(ramping):
            track = dict(initial_hours=7000,clear_s=0)
            for i in range(25):
                change = np.zeros(7)
                change[4] = min(9.,2+i/3) if ramping else 9.
                result = deterioration(track,START+i*5000,'pump',change,profile,part,set(),False)
            return result
        self.assertGreater(feed(True),feed(False))

    @unittest.skipUnless(Path(FOLDER, 'meta.json').exists(), 'requires deployed weights')
    def test_live_condition_and_alerts(self):
        from hydraulic.adaptive import live_forecast
        for node in range(1,6):
            state, rows, scores = None, [], []
            for i in range(99):
                rows.append(frame(i,node=node,pump=min(1.,max(0,(i-57)/35))))
                state, p = live_forecast(batch(rows[-20:]), FOLDER, state)
                if i==56:
                    self.assertTrue(p['trained'])
                    self.assertEqual(p['status'],'healthy')
                    initial=p['components']['pump']['probabilities']
                if p['trained']:
                    scores.append(p['health_score'])
                    self.assertEqual(p['health_score'],min(c['health_score'] for c in p['components'].values() if 'health_score' in c))
            # Every node can move one point per second under corroborated
            # deterioration. The published score uses the same rate on all five.
            steps = [abs(b-a) for a,b in zip(scores,scores[1:])]
            self.assertLessEqual(max(steps), 5)
            if node == 1:
                self.assertGreater(max(steps), 2)
            pump = p['components']['pump']
            self.assertEqual(pump['status'],'critical')
            self.assertEqual(pump['evidence']['service']['hours'],0)
            self.assertTrue(all(v>initial[h] for h,v in pump['probabilities'].items()))
            self.assertEqual(pump['probability'],pump['probabilities']['8'])



class SteadyTrend(unittest.TestCase):
    profile = {'center': [20, 1, 2, 95, 2, .5, 160, 50], 'scale': [1., .05, .1, 1., .1, .1, 5., 2.]}

    def rows(self, move):
        z = np.tile(np.array(self.profile['center'], float), (7, 1))
        z[:, 5] += move
        return z

    def test_only_a_steady_approach_counts(self):
        times = [i*5000 for i in range(7)]
        limit = baseline_limits(np.array(self.profile['center'], float), 0)[5]
        ramp = np.linspace(0, limit-self.profile['center'][5], 7)*.9
        self.assertIn('filter', approaching(times, self.rows(ramp), self.profile))
        self.assertEqual(approaching(times, self.rows(0), self.profile), {})
        spike = np.zeros(7)
        spike[5] = ramp[-1]
        self.assertEqual(approaching(times, self.rows(spike), self.profile), {})
        self.assertEqual(approaching(times[:4], self.rows(ramp)[:4], self.profile), {})


class Recovery(unittest.TestCase):
    def test_status_score_and_hours_recover_together(self):
        from hydraulic.adaptive import live_forecast
        state, rows, seen = None, [], []
        for i in range(260):
            wear = min(1., max(0, (i-57)/35)) if i < 110 else 0
            rows.append(frame(i, node=3, pump=wear))
            state, p = live_forecast(batch(rows[-20:]), FOLDER, state)
            if i > 60 and p['trained']:
                pump = p['components']['pump']
                seen.append((i, pump['status'], pump.get('health_score'), pump['probabilities']['8']))
        self.assertIn('critical', {s for i, s, *_ in seen if i < 110})
        after = [s for s in seen if s[0] >= 112]
        order = ['critical', 'warning', 'healthy']
        ranks = [order.index(s) for _, s, *_ in after]
        self.assertEqual(ranks, sorted(ranks))
        self.assertEqual(ranks[-1], 2)
        for _, status, score, risk in after:
            if status == 'healthy':
                self.assertGreaterEqual(score, 80)
                self.assertLess(risk, .5)


class PackedTrees(unittest.TestCase):
    def test_same_scores_as_walking_each_tree(self):
        _, m, trees, *_ = model(FOLDER)
        rng = np.random.default_rng(0)
        size = max(max(t[2]) for head in trees() for t in head) + 1
        for _ in range(5):
            f = rng.normal(size=max(size, 1)).astype('f')*50
            want = []
            for j, head in enumerate(trees()):
                score = np.zeros([5, 5, 3][j] if j < 3 else 1, 'f')
                for i, (left, right, indices, values) in enumerate(head):
                    k = 0
                    while left[k] != -1:
                        k = left[k] if f[indices[k]] < np.float32(values[k]) else right[k]
                    score[i % len(score)] += values[k]
                want.extend(score)
            np.testing.assert_allclose(boosted(FOLDER, f), want, rtol=1e-5, atol=1e-5)


class NodeOneContinuity(unittest.TestCase):
    def test_transport_pause_does_not_add_a_window_or_erase_clean_samples(self):
        rows = [frame(i) for i in range(7)]
        state, report = assess(batch(rows), FOLDER)
        self.assertEqual(report['accepted'], 1)
        for i in range(12, 19):
            rows.append(frame(i))
            state, report = assess(batch(rows), FOLDER, state)
            self.assertFalse(report['ready'])
            self.assertEqual(report.get('accepted'), 1 if i < 18 else 2)
        for i in range(19, 61):
            rows.append(frame(i))
            state, report = assess(batch(rows), FOLDER, state)
        self.assertTrue(report['ready'])
        self.assertIn('health_score', report)

    def test_stale_and_invalid_windows_reset(self):
        rows = [frame(i) for i in range(7)]
        state, _ = assess(batch(rows), FOLDER)
        for row in [frame(13), dict(frame(12), sensor_ok=63), dict(frame(12), pump_on=False),
                    dict(frame(12), issues=['clock_sync']), frame(12, oil=1)]:
            new, report = assess(batch(rows + [row]), FOLDER, state)
            self.assertFalse(report['ready'])
            self.assertFalse(new['profiles']['excavator'].get('samples'))

if __name__ == '__main__':
    unittest.main()
