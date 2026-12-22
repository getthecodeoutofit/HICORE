"""Per-machine calibration trial. Operates on Features, never on dashboard state."""
from copy import deepcopy
import numpy as np

from config.core import A, F, HASH, P, TH, interp, levels, viscosity
from hydraulic.context import recent
from hydraulic.runtime import EVENTS, LIMITS, PARTS, infer, severity, window

VERSION = 'calibration-v1'
REQUIRED = 8
# Coordinates in the simulator's healthy operating region, in the order of F.
# Temperature, leakage and vibration are corrected for the applied pressure.
REFERENCE = np.array([65., .0616, 16., 76., 1.455, P['clean_dp'], 0.])
NOISE = np.array([1., .012, .30, 1., .15, .09, 12.])
NAMES = ['heat', 'flow_loss', 'contamination', 'level_loss', 'vibration', 'restriction', 'pressure']
CHANNELS = {'pump': (1, 4, 0), 'filter': (5, 2, 1), 'oil': (2, 0, 3)}
MAX_GAP = 15000


def coordinates(values):
    t, q, c, level, vib, dp, p = values.astype(float).T
    load = p / P['relief']
    loss = (1 - q / interp(p, P['expected_flow'])) / load
    restriction = dp * P['viscosity'][0] * P['flow_ref'] / (q * viscosity(t))
    return np.column_stack((t - 10 * load, loss, c, level, vib - .5 * load, restriction, p))


def align(z, center):
    # Use the same physical units as the frozen XGBoost and LSTM weights.
    # Pressure remains the actual load context. Preserve within-window motion.
    t, loss, c, level, vib, restriction, _ = (z - center + REFERENCE).T
    p = z[:, 6]
    load = p / P['relief']
    t = t + 10 * load
    q = interp(p, P['expected_flow']) * (1 - loss * load)
    dp = restriction * viscosity(t) * q / (P['viscosity'][0] * P['flow_ref'])
    return np.column_stack((t, q, c, level, vib + .5 * load, dp, p))


def observations(batch):
    last = batch[-1]
    if last.get('profile_hash') != HASH or not last.get('stream'):
        return None, 'Unknown sensor profile'
    if not last.get('valid_input') or not last.get('pump_on'):
        return None, 'Waiting for valid running data'
    points = [list(r) for r in recent(batch) if last['observed_ms'] - r[0] <= 32000][::-1]
    if not points or any(len(r) != 9 or not r[1] for r in points):
        return None, 'Sensor or operating gap'
    if any(a[0] >= b[0] for a, b in zip(points, points[1:])):
        return None, 'Out-of-order samples'
    data = np.array([r[2:] for r in points], dtype=float)
    if not np.isfinite(data).all() or ((data < LIMITS[:, 0]) | (data > LIMITS[:, 1])).any():
        return None, 'Invalid sensor values'
    mode = 'excavator'
    if (last['asset_id'] == 'hicore-node-1' and last['stream'] == 'real/compact-7-v1'
            and (data[:, 6] <= 10).all() and (data[:, 1] <= 30).all()):
        # Only the known water-loop envelope. ISO code and level already use
        # their final units. Full firmware packets are scaled upstream.
        mode = 'bench-equivalent'
        for j in (0, 1, 4, 5, 6):
            if (data[:, j] > A[F[j]][-1][0]).any():
                return None, 'Outside bench range'
            data[:, j] = interp(data[:, j], A[F[j]])
        for r, vals in zip(points, data):
            r[2:] = vals.tolist()
    if np.any(data[:, 0] < 40) or np.any(data[:, 1] < 60) or np.any(data[:, 6] < 80):
        return None, 'Waiting for a warm, loaded window'
    obs, reason = window([dict(last, window7=points)])
    if reason:
        return None, reason
    x, mask = obs
    # Keep actual timestamps, including a possible missing interior slot.
    times = [min(points, key=lambda r: abs(r[0] - last['observed_ms'] + (6-i)*5000))[0]
             for i in np.flatnonzero(mask)]
    return (mode, times, x[mask].astype(float), data), None


def measured(v):
    d = dict(zip(F, v), pump_on=True)
    d['pump_vol_eff_index'] = v[1] / interp(v[6], P['expected_flow'])
    return max(severity(d, part) for part in PARTS)


def learn(profile, readings, times, z):
    if profile.get('through', 0) >= times[0]:
        return
    middle = np.median(z, axis=0)
    spread = 1.4826 * np.median(abs(z - middle), axis=0)
    # Reject pre-existing alarms and quiet but already badly restricted filters.
    if (any(measured(v) for v in readings) or middle[5] > 2 * P['clean_dp']
            or middle[5] <= 0 or not -.12 <= middle[1] <= .16
            or np.any(spread[:6] > 3 * NOISE[:6])):
        profile.update(samples=[], reason='Waiting for stable, fault-free operation')
        return
    samples = profile.setdefault('samples', [])
    samples.append([middle.tolist(), spread.tolist()])
    profile.update(through=times[-1], reason='Learning normal operation')
    if len(samples) < REQUIRED:
        return
    m, s = np.transpose(np.array(samples), (1, 0, 2))
    center = np.median(m, axis=0)
    shift = abs(np.median(m[4:], axis=0) - np.median(m[:4], axis=0))
    if np.any(shift[:6] > 2 * NOISE[:6]):
        profile.update(samples=[], reason='Drift during calibration')
        return
    scale = np.maximum.reduce((NOISE, np.median(s, axis=0),
                               1.4826 * np.median(abs(m - center), axis=0)))
    profile.update(center=center.tolist(), scale=scale.tolist(), calibrated_ms=times[-1])
    del profile['samples'], profile['reason']


def predict_aligned(last, times, x, folder):
    # Never publish the aligned sensor curve as a physical observation.
    if ((x < LIMITS[:, 0]) | (x > LIMITS[:, 1])).any():
        return None
    rows = [[t, True, *v.tolist()] for t, v in zip(times, x)]
    end = dict(last, **dict(zip(F, rows[-1][2:])), window7=rows)
    end['pump_vol_eff_index'] = end[F[1]] / interp(end[F[6]], P['expected_flow'])
    out = infer([end], folder)
    return out if out['trained'] else None


def stabilize(track, ts, risk, corroborated, normal):
    """Use elapsed running time. A restart or missing period earns no recovery."""
    dt = (ts - track.get('at', ts)) / 1000
    if not 0 < dt <= MAX_GAP / 1000:
        dt = 0
        track.update(adverse_s=0, clear_s=0)
    track['at'] = ts
    track['adverse_s'] = min(600, track.get('adverse_s', 0) + dt) if corroborated else 0
    track['clear_s'] = min(600, track.get('clear_s', 0) + dt) if normal else 0
    health = track.get('health', 100.)
    if track['adverse_s'] >= 20 and health > 100 - risk:
        health = max(100 - risk, health - dt / 6)
    elif track['clear_s'] >= 180 and health < 100 - risk:
        health = min(100 - risk, health + dt / 20)
    track['health'] = round(health, 5)
    return round(health)


def component(track, ts, key, result, change):
    indices = CHANNELS[key]
    evidence = [NAMES[i] for i in indices if change[i] >= 2]
    # A pump needs evidence of vibration or flow loss, a filter needs restriction.
    supported = (len(evidence) >= 2 and (key != 'filter' or change[5] >= 2))
    # Large persistent restriction is itself compensated for temperature and flow.
    if key == 'filter' and change[5] >= 5:
        supported = True
    raw = result['components'][key]
    events = {k: result['events'][k] for k, (i, _, _) in EVENTS.items() if PARTS[i] == key}
    proposal = dict(rul=raw['rul'], events=events, probabilities=raw['probabilities'])
    series = track.setdefault('series', [])
    if ts - track.get('at', ts) > MAX_GAP:
        series.clear()
    if not series or ts - series[-1][0] >= 4500:
        series.append([ts, proposal])
    del series[:-5]
    # Select an actual model output so intervals, event scores and RUL agree.
    forecast = sorted((v for t, v in series), key=lambda v: v['rul']['q50'])[len(series)//2]
    probabilities = forecast['probabilities']
    risk = 100 * sum(w * probabilities[h] for h, w in
                     [('8', .45), ('50', .30), ('250', .20), ('1000', .05)])
    worst = max(e['by_horizon_score'] for e in forecast['events'].values())
    initial = track.setdefault('initial_hours', forecast['rul']['q50'])
    lost = 1 - forecast['rul']['q50'] / max(initial, 1)
    risk = max(risk, 50 * worst, 100 * lost)
    health = stabilize(track, ts, risk, supported, not evidence and worst < .2)
    if track['adverse_s'] >= 20:
        track['status'] = ('critical' if forecast['rul']['q50'] <= 8 or probabilities['8'] >= .5
                           else 'warning' if worst >= .5 or probabilities['50'] >= .5 else 'watch')
    elif track['clear_s'] >= 180:
        track['status'] = 'healthy'
    return dict(forecast, health_score=health, evidence=evidence,
                pattern_confirmed=track['adverse_s'] >= 20,
                status=track.get('status', 'healthy'), evidence_s=round(track['adverse_s'], 1))


def assess(batch, folder, previous=None):
    """Return durable state and an isolated, non-operational trial result."""
    last = batch[-1]
    ts = last['observed_ms']
    asset = last['asset_id']
    scope = [asset, last.get('stream'), HASH, TH, VERSION]
    if previous and previous['scope'][0] == asset and previous['ts'] >= ts:
        return previous, None
    state = deepcopy(previous) if previous and previous['scope'] == scope else dict(scope=scope)
    report = dict(asset_id=asset, observed_ms=ts, version=VERSION, shadow=True, field_validated=False,
                  measured_status=last.get('measured_status'), ready=False, components={})
    prior = state.get('ts', ts)
    if ts - prior > MAX_GAP:
        timeline = [prior] + [r[0] for r in reversed(list(recent(batch))) if r[0] > prior and r[1]]
        interrupted = timeline[-1] != ts or any(b-a > MAX_GAP for a,b in zip(timeline, timeline[1:]))
        for profile in state.get('profiles', {}).values():
            if interrupted and 'center' not in profile:
                profile.clear()
    state['ts'] = ts
    obs, reason = observations(batch)
    if reason:
        for profile in state.get('profiles', {}).values():
            if 'center' not in profile:
                profile.clear()
        return state, dict(report, reason=reason)
    mode, times, values, data = obs
    z = coordinates(values)
    profile = state.setdefault('profiles', {}).setdefault(mode, {})
    report.update(mode=mode, required=REQUIRED)
    if 'center' not in profile:
        learn(profile, data, times, z)
        if 'center' not in profile:
            return state, dict(report, accepted=len(profile.get('samples', [])), reason=profile['reason'])
    delta = (np.median(z, axis=0) - profile['center']) / profile['scale']
    delta[3] *= -1
    adjusted = align(z, profile['center'])
    forecast = predict_aligned(last, times, adjusted, folder)
    if not forecast:
        return state, dict(report, reason='Outside calibrated model range')
    report.update(ready=True, calibrated_ms=profile['calibrated_ms'], model=forecast['model_version'],
                  deviations=dict(zip(NAMES, delta.round(3).tolist())))
    tracks = profile.setdefault('tracks', {})
    for k in PARTS:
        report['components'][k] = component(tracks.setdefault(k, {}), ts, k, forecast, delta)
    report['health_score'] = min(v['health_score'] for v in report['components'].values())
    return state, report
