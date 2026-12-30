"""Learning during a digging cycle, and hours left for slow against sudden wear."""
import unittest

import numpy as np

from config.core import F, P, interp, viscosity
from cloud.lambdas.seven import compact
from hydraulic.adaptive import CYCLE_BAR, assess, coordinates, horizon_curve, wear_hours
from test_adaptive import START, batch


def digging(i, node=2, idle=False):
    """Bucket cycle of 21 s. The oil keeps its temperature, unlike the load."""
    x = (i * 5 % 21) / 21
    p = 35 if idle else 205 - 115 * np.cos(14 * (x - .05)) if x < .5 else 230 if x < .7 else 120
    t = 70 + .1 * (i % 3)
    q = interp(p, P['expected_flow']) * (1 - .0616 * p / 350) * (.35 if idle else 1)
    dp = .78 * viscosity(t) / 46 * q / 300
    row = [float(v) for v in (t, q, 16, 76, 1.455 + .5 * p / 350 + .01 * (i % 2), dp, p)]
    ms = START + i * 5000
    return compact(dict(zip(F, row), ts_epoch_ms=ms, topic_asset='hicore-node-%d' % node, received=ms), [])


def learned(rows):
    state = None
    for i in range(len(rows)):
        state, report = assess(batch(rows[max(0, i - 7):i + 1]), None, state)
        if 'center' in state.get('profiles', {}).get('excavator', {}):
            return i * 5
    return None


class RealisticRunning(unittest.TestCase):
    def test_learns_while_digging(self):
        import hydraulic.adaptive as adaptive
        real, adaptive.predict_aligned = adaptive.predict_aligned, lambda *a: None
        try:
            self.assertLessEqual(learned([digging(i) for i in range(90)]), 330)
            # A one-minute idle break must not throw the learned part away.
            self.assertLessEqual(learned([digging(i, idle=30 <= i < 42) for i in range(110)]), 480)
        finally:
            adaptive.predict_aligned = real

    def test_steady_load_coordinates_are_unchanged(self):
        v = np.array([[70 + .1*i, 320, 16, 76, 1.7, .3, 180 + i] for i in range(7)], float)
        self.assertLess(np.ptp(v[:, 6]), CYCLE_BAR)
        np.testing.assert_array_equal(coordinates(v), coordinates(v, cycles=True))

    def test_temperature_that_follows_load_keeps_the_instant_correction(self):
        p = np.array([100, 300, 150, 280, 90, 200, 310], float)
        v = np.column_stack([65 + 10*p/350, 300 + 0*p, 16 + 0*p, 76 + 0*p, 1.7 + 0*p, .3 + 0*p, p])
        np.testing.assert_allclose(coordinates(v, cycles=True)[:, 0], 65)

    def test_slow_wear_keeps_long_hours_and_sudden_wear_does_not(self):
        raw = dict(rul=dict(q10=5000., q50=8000., q90=10000.),
                   probabilities={str(h): 0. for h in P['horizons']})
        slow, sudden = {}, {}
        for h in range(0, 3001, 20):
            over_slow = wear_hours(slow, h, .4 * h / 3000)
            over_sudden = wear_hours(sudden, h, 0. if h < 2990 else .4)
        self.assertGreater(horizon_curve(raw, .4, over_slow)[0]['q50'], 3500)
        self.assertLess(horizon_curve(raw, .4, over_sudden)[0]['q50'], 500)
        self.assertLessEqual(len(slow['wear_log']), 14)
        # Until 250 running hours are known the curve is the earlier, cautious one.
        self.assertEqual(horizon_curve(raw, .4, 200.), horizon_curve(raw, .4))


if __name__ == '__main__':
    unittest.main()
