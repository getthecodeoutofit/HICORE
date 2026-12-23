"""Static contract and missing-value checks. No telemetry, inference or device I/O."""
import unittest
from config.core import F, R
from cloud.lambdas.clean import mask_missing, V12
from hydraulic.runtime import severity
from hydraulic.adaptive import observations
from config.core import HASH

class ChannelContract(unittest.TestCase):
    def test_mask_preserves_neighbors(self):
        # Symbolic field names only. No generated sensor data.
        for mask in range(128):
            row = {k:k for k in F+R}
            row.update(sensor_ok=mask)
            flags=[]
            mask_missing(row,flags)
            for i,k in enumerate(F):
                valid=bool(mask & (1<<i))
                self.assertEqual(row[k],k if valid else None)
                self.assertEqual(row[R[i]],R[i] if valid else None)
                self.assertEqual('invalid:'+k in flags,not valid)
            for key,bits in [('filter_dp_norm',35),('pump_vol_eff_index',66),('dp_ratio',96)]:
                self.assertEqual(key in row,mask & bits != bits)

    def test_gate_before_window(self):
        for fw in V12:
            for mask in range(127):
                obs,reason=observations([dict(profile_hash=HASH,stream='real/'+fw,sensor_ok=mask)])
                self.assertIsNone(obs)
                self.assertTrue(reason.startswith('Missing readings:'))

    def test_absence_cannot_trigger_low_level_or_flow(self):
        row={k:None for k in F+['pump_vol_eff_index']}
        for part in ('pump','filter','oil'):
            self.assertEqual(severity(row,part),0)

if __name__=='__main__':
    unittest.main()
