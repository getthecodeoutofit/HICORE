"""Keep time-compressed PC tests separate from ordinary five-minute telemetry."""
from config.core import F, HASH

FIELDS = F + ['pump_vol_eff_index', 'filter_dp_norm', 'viscosity_cst', 'dp_ratio']
NODES = {f'hicore-node-{i}' for i in range(2, 6)}


def session(row):
    fw = row.get('fw_version', '')
    if (row.get('asset_id') in NODES and row.get('source') == 'sim'
            and fw.startswith('pc-ramp-v1-') and row.get('time_compression') == 60):
        return fw


def pack(rows, out):
    run = session(rows[-1])
    if not run:
        return
    points = []
    for r in reversed(rows[-90:]):
        if session(r) != run:
            break
        valid = r['pump_on'] and r['sensor_ok'] == 127 and not r.get('can_fault') and not r.get('issues')
        points.append([r['seq'], r['ts_epoch_ms'], bool(valid), *[r[k] for k in FIELDS]])
    out.update(ramp_session=run, ramp_points=points[::-1])


def expand(batch):
    """One ordered PC frame represents one operating interval. Never bridge runs or gaps."""
    last = batch[-1]
    run = last.get('ramp_session')
    if not run or last['asset_id'] not in NODES:
        return batch
    window = []
    for row in reversed(batch):
        if row.get('ramp_session') != run or row['asset_id'] != last['asset_id']:
            break
        for seq, ms, ok, *values in reversed(row['ramp_points']):
            if window and (seq + 1 != prev_seq or not 0 < prev_ms - ms <= 120000):
                return window[::-1]
            point = dict(zip(FIELDS, values), asset_id=last['asset_id'], observed_ms=ms,
                         ts_epoch_ms=seq * 300000, profile_hash=HASH, pressure_ripple=0,
                         pump_on=row['pump_on'], test_input=True, valid_input=ok)
            window.append(point)
            if not ok or not seq:
                return window[::-1]
            prev_seq, prev_ms = seq, ms
    return window[::-1]
