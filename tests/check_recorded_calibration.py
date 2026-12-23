"""Offline assertions on a private export of existing readings. No clients or publishing."""
import json
import sys
from pathlib import Path

import numpy as np

from config.core import F, HASH, TH, P, interp
from cloud.lambdas.seven import stalled
from hydraulic.adaptive import (
    VERSION, NOISE, PARTS, REFERENCE, coordinates, learn, live_forecast, support, smooth
)
from hydraulic.runtime import EVENTS, infer


def baseline(asset, record):
    return dict(scope=[asset, record['scope'], HASH, TH, VERSION],
                ts=int(record['profiles']['excavator']['calibrated_ms']),
                profiles=record['profiles'])


def check(export, folder=None):
    # The export projects the raw window only. Reconstruct the last two
    # derived fields with the same conversion as the production aggregator.
    for batch in export['batch'].values():
        for b in batch:
            last = b['window7'][-1]
            assert last[0] == b['observed_ms']
            b.update(zip(F, last[2:]))
            q = interp(b[F[6]], P['expected_flow'])
            b['pump_vol_eff_index'] = b[F[1]]/q if q else 0.
    node = 'hicore-node-2'
    profile = {}
    rows = export['neutral']
    assert all(r[1] for r in rows) and all(0 < b[0]-a[0] <= 5500 for a,b in zip(rows, rows[1:]))
    for start in range(0, 56, 7):
        group = rows[start:start+7]
        data = np.asarray([v[2:] for v in group])
        learn(profile, data, [v[0] for v in group], coordinates(data))
    saved = export['states'][node]['profiles']['excavator']
    assert profile['calibrated_ms'] == saved['calibrated_ms']
    np.testing.assert_allclose(profile['center'], saved['center'], atol=1e-5)
    print('PASS: eight recorded windows reproduce the stored per-machine center')

    # Compare attribution on archived extremes, without relabeling them as field outcomes.
    for n, name in [('3', 'filter'), ('4', 'pump'), ('5', 'oil')]:
        values = export['faults']['hicore-node-'+n]['rows']
        z = coordinates(np.asarray([r[2:] for r in values]))
        change = (np.median(z, axis=0) - REFERENCE) / NOISE
        change[3] *= -1
        assert {k for k in PARTS if support(k, change)} == {name}
    print('PASS: isolated restriction, loss with vibration, and oil evidence on archived readings')

    x = export['bench']
    rows = [dict(zip(x['names']+['pump_on','issues'], row)) for row in x['rows']]
    steady = 0
    for i in range(20, len(rows)):
        group = rows[i-20:i+1]
        if len({r['echo_us'] for r in group}) == 1 and len({r['flow_lpm'] for r in group}) > 1:
            assert 'oil_level_pct' not in stalled(group[-1], group[:-1])
            steady += 1
    assert steady > 0
    print('Recorded steady level windows checked:', steady)
    asset = 'hicore-node-1'
    batch = export['batch'][asset]
    state, out = live_forecast(batch, folder)
    assert not out['trained'] and not out['components']['pump']['rul_h']
    assert live_forecast(batch, folder, state)[1] is None
    print('PASS: archived stopped pump withheld and duplicate ignored')
    # Use original timestamps to check the non-corroborated smoothing path.
    track, before, after = {}, [], []
    for ts, part, events in export['tracks']:
        raw = part['rul']['q50']
        v = smooth(track, ts, dict(part, events=events), False)
        q = v['rul']
        assert q['q10'] <= q['q50'] <= q['q90']
        if 'at' in track and 0 < ts-track['at'] <= 15000:
            before.append(abs(track['raw']-raw))
            after.append(abs(track['out']-q['q50']))
        track.update(at=ts, raw=raw, out=q['q50'])
    assert after and sum(after) <= sum(before)
    print('PASS: adjacent pump estimates', len(after), 'total variation in hours',
          round(sum(before), 2), round(sum(after), 2))
    if not folder:
        return
    for asset, batch in export['batch'].items():
        if asset.endswith('-1'):
            continue
        saved = export['states'][asset]
        state = baseline(asset, saved)
        original = infer(batch, folder)
        updated, current = live_forecast(batch, folder, state)
        assert current['trained'] and current['stream'] == saved['scope']
        assert original.keys() == current.keys() and set(current['events']) == set(EVENTS)
        for part, v in current['components'].items():
            assert v.keys() == original['components'][part].keys()
            assert 0 <= v['rul']['q10'] <= v['rul_h'] <= v['rul']['q90']
            assert v['rul_h'] == v['rul']['q50']
        assert updated['profiles']['excavator']['center'] == state['profiles']['excavator']['center']
        assert live_forecast(batch, folder, updated)[1] is None
        assert json.dumps([current,updated], allow_nan=False)
        print('PASS:', asset, 'calibrated model, time range, schema and duplicate protection')


if __name__ == '__main__':
    check(json.loads(Path(sys.argv[1]).read_text()), sys.argv[2] if len(sys.argv)>2 else None)
