"""An early oil warning from contamination alone."""
import unittest

import numpy as np

from hydraulic.adaptive import DIRTY_S, baseline_limits, dirty_oil

CENTER = np.array([66., .06, 16., 76., 1.45, .78, 180.])
PROFILE = dict(center=CENTER, scale=np.array([1., .01, .2, .8, .1, .05, 5.]))
WAY = baseline_limits(CENTER, 0)[2] - CENTER[2]


def run(shares, others=lambda i: False):
    track, seen = {}, []
    for i, share in enumerate(shares):
        z = np.tile(CENTER, (7, 1))
        z[:, 2] += share * WAY
        seen.append(dirty_oil(track, 1000 + 5000 * i, z, PROFILE, others(i)))
    return seen


class DirtyOil(unittest.TestCase):
    def test_warns_when_dirt_stays_halfway(self):
        seen = run([.55] * 20)
        self.assertEqual(seen.index(['contamination']) * 5, DIRTY_S)

    def test_ignores_small_rises_and_short_bursts(self):
        self.assertEqual(set(map(str, run([.45] * 60))), {'None'})
        self.assertEqual(set(map(str, run([.1] * 10 + [.9] * 11 + [.1] * 20))), {'None'})

    def test_does_not_flicker_and_clears(self):
        seen = run([.55] * 20 + [.42, .5] * 10 + [.1] * 3)
        self.assertTrue(all(seen[12:40]))
        self.assertIsNone(seen[-1])

    def test_leaves_a_worn_pump_or_filter_to_that_part(self):
        self.assertEqual(set(map(str, run([.9] * 30, lambda i: True))), {'None'})


if __name__ == '__main__':
    unittest.main()
