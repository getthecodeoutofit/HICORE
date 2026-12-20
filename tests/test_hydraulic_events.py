"""Cross-check the deployed JS features against the Python training pipeline."""
import json
import subprocess
import unittest
import numpy as np

from config.core import F
from ml.hydraulic_events import WINDOW, features, states
from simulator.physics import sample


class HydraulicEvents(unittest.TestCase):
    def test_targets_are_future_events(self):
        # With life=2,000 h the warning boundary occurs 600 h before failure.
        labels = {'pump_life_h': 2000, 'pump_rul_h': np.array([-1, 851, 850, 600, 251, 250, 1, 0])}
        self.assertEqual(states(labels, 'pump').tolist(), [0, 0, 1, 2, 2, 3, 3, 4])
        labels = {'filter_life_h': 500, 'filter_rul_h': np.array([201, 200, 150, 51, 50, 0])}
        self.assertEqual(states(labels, 'filter').tolist(), [0, 1, 2, 2, 3, 4])
        labels = {'oil_life_h': 2000, 'oil_rul_h': np.array([-1, 851, 850, 601, 600, 0])}
        self.assertEqual(states(labels, 'oil').tolist(), [0, 0, 1, 1, 2, 2])

    def test_features_match_gateway(self):
        h = np.arange(40 * WINDOW) * 5 / 3600 + 33
        data, _ = sample(h, 5, 'combined_faults', 1502)
        expected, mask = features(data)
        self.assertGreater(len(expected), 10)
        rows = [{k: float(data[k][i]) for k in F} for i in range(len(h))]
        inputs = [rows[i*WINDOW:(i+1)*WINDOW] for i in np.flatnonzero(mask)]
        code = """import {features} from './frontend/api/_hydraulic.js';
        import {readFileSync} from 'node:fs';
        console.log(JSON.stringify(JSON.parse(readFileSync(0,'utf8')).map(features)))"""
        actual = subprocess.check_output(['node', '--input-type=module', '-e', code],
                                         input=json.dumps(inputs), text=True)
        np.testing.assert_allclose(json.loads(actual), expected.astype('float32'), rtol=1e-6)
