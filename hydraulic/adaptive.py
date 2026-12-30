"""Per-machine calibration and temporal evidence from cloud feature windows."""
from copy import deepcopy
import numpy as np

from config.core import A, F, HASH, P, T, TH, interp, levels, viscosity
from hydraulic.context import recent
from hydraulic.runtime import EVENTS, LIMITS, PARTS, infer, severity, window

VERSION = 'calibration-v2'
REQUIRED = 8
# Node 1 is a short demonstration bench. It learns from overlapping windows, five seconds
# apart, so the first full window plus six more take one minute instead of about five.
REQUIRED_NODE1 = 7
# Coordinates in the simulator's healthy operating region, in the order of F.
# Temperature, leakage and vibration are corrected for the applied pressure.
REFERENCE = np.array([65., .0616, 16., 76., 1.455, P['clean_dp'], 0.])
NOISE = np.array([1., .012, .30, 1., .15, .09, 12.])
NAMES = ['heat', 'flow_loss', 'contamination', 'level_loss', 'vibration', 'restriction', 'pressure']
CHANNELS = {'pump': (1, 4, 0), 'filter': (5, 2, 1), 'oil': (2, 0, 3)}
MAX_GAP = 15000
# Seconds of clean readings before an alarm may start to clear.
CLEAR_S = 180
# Pressure swing (bar) in one window that means a work cycle, not a steady load.
CYCLE_BAR = 30
# Reference horizon (running hours) for a loss of condition of unknown or sudden origin.
REF_H = 250.
# An idle or light-load pause this long does not discard a baseline being learned.
PAUSE_MS = 300000
LIGHT = 'Waiting for a warm, loaded window'


def coordinates(values, cycles=False):
    t, q, c, level, vib, dp, p = values.astype(float).T
    load = p / P['relief']
    warm = 10 * load
    if cycles and np.ptp(p) > CYCLE_BAR:
        # A tank of oil cannot follow each bucket. Correct the temperature by the
        # average load unless it really does move with the pressure.
        spread = lambda v: np.median(abs(v - np.median(v)))
        if spread(t) < spread(t - warm):
            warm = np.full(len(p), 10 * load.mean())
    loss = (1 - q / interp(p, P['expected_flow'])) / load
    restriction = dp * P['viscosity'][0] * P['flow_ref'] / (q * viscosity(t))
    return np.column_stack((t - warm, loss, c, level, vib - .5 * load, restriction, p))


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


def check_pair(row):
    # A mismatch is a reason to verify the instrumentation, never a wear label.
    q, p = row.get('flow_lpm'), row.get('pump_dp_bar')
    if q is None or p is None:
        return None
    if p > P['relief']:
        return 'Pressure exceeds the machine profile. Check pressure, flow and units'
    if p == 0 and q >= 60:
        return 'Flow with zero pump pressure. Check both readings'
    if p >= 80 and q > 1.20 * interp(p, P['expected_flow']):
        return 'Flow exceeds the pressure profile. Check both readings and units'
    return None


def observations(batch):
    last = batch[-1]
    if last.get('profile_hash') != HASH or not last.get('stream'):
        return None, 'Unknown sensor profile'
    if last.get('sensor_ok',127)!=127:
        return None, 'Missing readings: '+', '.join(k for i,k in enumerate(F) if not last['sensor_ok']>>i&1)
    mismatch = check_pair(last)
    if mismatch:
        return None, mismatch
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
    if mode == 'excavator' and any(check_pair(dict(zip(F, v))) for v in data):
        return None, 'Collecting consistent pressure and flow'
    usable = (data[:, 0] >= 40) & (data[:, 1] >= 60) & (data[:, 6] >= 80)
    if not usable.all():
        # One light-load reading inside a work cycle is a missing slot, as in window().
        if last['asset_id'] == 'hicore-node-1' or (~usable).sum() > 1 or not usable[-1]:
            return None, LIGHT
        points = [r for r, ok in zip(points, usable) if ok]
        data = data[usable]
    obs, reason = window([dict(last, window7=points)])
    if (reason == 'Collecting a 30-second window' and mode == 'excavator'
            and last['asset_id'] == 'hicore-node-1' and last['stream'] == 'real/compact-7-v1'
            and not any(measured(v) for v in data)):
        return None, 'Collecting a complete Node 1 window'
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


def learn(profile, readings, times, z, quick=False):
    middle = np.median(z, axis=0)
    spread = 1.4826 * np.median(abs(z - middle), axis=0)
    # Reject pre-existing alarms and quiet but already badly restricted filters.
    if (any(measured(v) for v in readings) or middle[5] > 2 * P['clean_dp']
            or middle[5] <= 0 or not -.12 <= middle[1] <= .16
            or np.any(spread[:6] > 3 * NOISE[:6])):
        profile.clear()
        profile.update(samples=[], reason='Waiting for stable, fault-free operation')
        return
    if profile.get('through', 0) >= times[-1 if quick else 0]:
        return
    samples = profile.setdefault('samples', [])
    samples.append([middle.tolist(), spread.tolist()])
    profile.update(through=times[-1], reason='Learning normal operation')
    if len(samples) < (REQUIRED_NODE1 if quick else REQUIRED):
        return
    m, s = np.transpose(np.array(samples), (1, 0, 2))
    center = np.median(m, axis=0)
    shift = abs(np.median(m[4:], axis=0) - np.median(m[:4], axis=0))
    if np.any(shift[:6] > 2 * NOISE[:6]):
        if quick:
            # The pump was still settling. Forget only the oldest window and look again.
            samples.pop(0)
            profile['reason'] = 'Waiting for the readings to settle'
            return
        profile.clear()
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
    elif track['clear_s'] >= CLEAR_S and health < 100 - risk:
        health = min(100 - risk, health + dt / 20)
    track['health'] = round(health, 5)
    return round(health)


def support(key, change):
    heat, loss, dirt, level, vibration, restriction, _ = change
    # Heat and suspended particles are shared symptoms, not unique diagnoses.
    blocked = restriction >= 2
    pump = loss >= 2 and (vibration >= 2 or (heat >= 2 and not blocked))
    if key == 'filter':
        return bool(restriction >= 5 or (blocked and loss >= 2) or (restriction >= 3 and dirt >= 2))
    if key == 'pump':
        return bool(pump)
    return bool((level >= 2 and max(dirt, heat) >= 2) or
                (dirt >= 2 and heat >= 2 and not (blocked or pump)))


def smooth(track, ts, proposal, supported):
    """Median rejects isolated spikes. Blend the full interval and its risk scores."""
    series = track.setdefault('series', [])
    dt = (ts - track.get('at', ts)) / 1000
    if dt <= 0 or dt > MAX_GAP / 1000:
        series.clear()
        track.pop('smoothed', None)
    if not series or ts - series[-1][0] >= 4500:
        series.append([ts, proposal])
    series[:] = [entry for entry in series[-5:] if ts - entry[0] <= 25000]
    forecast = deepcopy(sorted((v for t, v in series), key=lambda v: v['rul']['q50'])[len(series)//2])
    prev = track.get('smoothed')
    # A corroborated terminal event takes precedence over the smoothing delay.
    if supported and proposal['rul']['q50'] == 0:
        forecast = deepcopy(proposal)
        series[:] = [[ts, proposal]]
    elif prev:
        falling = forecast['rul']['q50'] < prev['rul']['q50']
        # Three clean minutes end the hold. After that the forecast may catch up.
        cleared = not falling and track.get('clear_s', 0) >= CLEAR_S
        tau = 15 if falling and supported else 60 if falling else 20 if cleared else 120
        weight = float(-np.expm1(-dt / tau))
        for field in ('rul', 'probabilities'):
            for k, value in forecast[field].items():
                a = prev[field][k]
                if field == 'rul':
                    # The same monotone transform keeps q10 <= q50 <= q90.
                    v = np.log1p(a)
                    step = weight * (np.log1p(value) - v)
                    cap = dt * (.1 if cleared else .04 if supported and falling else .01)
                    value = float(np.expm1(v + np.clip(step, -cap, cap)))
                else:
                    value = a + weight * (value - a)
                forecast[field][k] = round(value, 5)
        for name, event in forecast['events'].items():
            for k in ('current_score', 'by_horizon_score'):
                old = prev['events'][name][k]
                event[k] = round(old + weight * (event[k] - old), 5)
            event['state'] = ('indicated' if event['current_score'] >= .5 else
                              'elevated' if event['by_horizon_score'] >= .5 else
                              'watch' if event['by_horizon_score'] >= .2 else 'low')
    track['smoothed'] = deepcopy(forecast)
    return forecast


def trends(profile, ts, change):
    """Compare separated medians of load-corrected windows. Never count stopped time."""
    recent_windows = profile.setdefault('recent_windows', [])
    if not recent_windows or ts - recent_windows[-1][0] >= 30000:
        recent_windows.append([ts, change[:6].round(4).tolist()])
    recent_windows[:] = [r for r in recent_windows[-120:] if ts-r[0] <= 3600000]
    found = {}
    for count in (8, 30, 120):
        if len(recent_windows) < count:
            continue
        values = np.array([v for _, v in recent_windows[-count:]])
        early, late = np.array_split(values, 2)
        base = np.median(early, axis=0)
        end = np.median(late, axis=0)
        rising = np.minimum(np.minimum(end, change[:6]), 2 * (end - base))
        # Two deteriorating signals must still be present in the newest window.
        for key, idx in CHANNELS.items():
            selected = [i for i in idx if rising[i] >= 1.5]
            if len(selected) < 2:
                continue
            if key == 'pump' and (1 not in selected or (4 not in selected and end[5] >= 2)):
                continue
            if key == 'filter' and 5 not in selected:
                continue
            if key == 'oil' and (2 not in selected or (3 not in selected and end[5] >= 2)):
                continue
            found[key] = dict(seconds=round((ts-recent_windows[-count][0])/1000),
                              signals=[NAMES[i] for i in selected])
    return found


def component(track, ts, key, result, change, trend=None, present=True):
    evidence = [NAMES[i] for i in CHANNELS[key] if change[i] >= 2]
    supported = present and (support(key, change) or bool(trend))
    if trend:
        evidence = sorted(set(evidence).union(trend['signals']))
    raw = result['components'][key]
    events = {k: result['events'][k] for k, (i, _, _) in EVENTS.items() if PARTS[i] == key}
    proposal = dict(rul=raw['rul'], events=events, probabilities=raw['probabilities'])
    forecast = smooth(track, ts, proposal, supported)
    probabilities = forecast['probabilities']
    risk = 100 * sum(w * probabilities[h] for h, w in
                     [('8', .45), ('50', .30), ('250', .20), ('1000', .05)])
    worst = max(e['by_horizon_score'] for e in forecast['events'].values())
    initial = track.setdefault('initial_hours', forecast['rul']['q50'])
    lost = 1 - forecast['rul']['q50'] / max(initial, 1)
    risk = max(risk, 50 * worst, 100 * lost)
    # Early evidence can change the score before a learned event becomes likely.
    if supported:
        strength = min(float(change[i]) for i in CHANNELS[key] if NAMES[i] in evidence)
        risk = max(risk, min(50., 10 * strength))
    if ts - track.get('at', ts) > MAX_GAP:
        track.pop('watch_until', None)
    health = stabilize(track, ts, risk, supported, not evidence and worst < .2)
    if track['adverse_s'] >= 20:
        track['watch_until'] = ts + 30000
        track['status'] = ('critical' if forecast['rul']['q50'] <= 8 or probabilities['8'] >= .5
                           else 'warning' if worst >= .5 or probabilities['50'] >= .5 else 'watch')
    elif track['clear_s'] >= CLEAR_S:
        track['status'] = 'healthy'
    return dict(forecast, health_score=health, evidence=evidence, trend=trend,
                recent_watch=ts < track.get('watch_until', 0),
                pattern_confirmed=track['adverse_s'] >= 20,
                status=track.get('status', 'healthy'), evidence_s=round(track['adverse_s'], 1))


def node1_evidence(values, z, profile, delta):
    """Separate pressure evidence from loss of flow and overheating on the compact rig."""
    center = np.asarray(profile['center'])
    scale = np.asarray(profile['scale'])
    pressure = values[:, 6]
    load = pressure / P['relief']
    healthy_flow = interp(pressure, P['expected_flow']) * (1 - center[1] * load)
    # Check measured differential at comparable load. A smaller denominator
    # from a hot or inefficient pump alone cannot corroborate filter damage.
    normal_factor = viscosity(center[0] + 10 * load) * healthy_flow / (P['viscosity'][0] * P['flow_ref'])
    if np.any(normal_factor <= 0):
        return []
    independent = (values[:, 5] / normal_factor - center[5]) / scale[5]
    delta[5] = min(delta[5], float(np.median(independent)))
    # Reject a short load step. Require a full window of paired residuals
    # for the early advisory. Direct threshold alarms remain independent.
    if len(z) < 7:
        return []
    full = (z - center) / scale
    residual = full[-5:]
    loss = residual[:, 1]
    if np.min(loss) < 1.5 or np.median(loss) < 2 or delta[1] < 1.5:
        return []
    for i in (4, 0):
        if i == 0 and (delta[5] >= 1.5 or delta[2] >= 2):
            continue
        if np.min(full[:, 1]) < 1 or np.min(full[:, i]) < .75:
            continue
        symptom = residual[:, i]
        if np.min(symptom) >= 1 and np.median(symptom) >= 1.5 and delta[i] >= 1:
            return ['flow_loss', NAMES[i]]
    return []


def node1_transitions(values, times, z, profile):
    """Short-range advisories and independently verified return to baseline."""
    center, scale = np.asarray(profile['center']), np.asarray(profile['scale'])
    residual = (z - center) / scale
    residual[:, 3] *= -1
    p = values[:, 6]
    flow = interp(p, P['expected_flow']) * (1-center[1]*p/P['relief'])
    factor = viscosity(center[0]+10*p/P['relief'])*flow/(P['viscosity'][0]*P['flow_ref'])
    residual[:, 5] = np.minimum(residual[:, 5], (values[:, 5]/factor-center[5])/scale[5])
    alerts = {}
    # Project only a short, consistent rise at comparable load. Do not infer a
    # slope from one spike, a step, a burst of queued samples or a load swing.
    def rising(series, noise, warning):
        x = series[-3:]
        dt = np.diff(times[-3:])/1000
        if min(dt) < 2 or max(dt) > 9 or np.ptp(p[-3:]) > 15:
            return False
        return bool(np.all(np.diff(x) > noise) and x[-1] < warning and
                    x[-1] + 15*min(np.diff(x)/dt) >= warning)
    heat, loss, dirt, level, vibration, restriction, _ = residual[-1]
    if restriction >= 3 and rising(values[:, 5], .04, T[F[5]][0]):
        alerts['filter'] = ['restriction']
    if dirt >= 2 and max(heat, level) >= 1.5 and rising(values[:, 2], .15, T[F[2]][0]):
        alerts['oil'] = ['contamination', 'heat' if heat >= level else 'level_loss']
    ineff = 1-values[:, 1]/interp(p, P['expected_flow'])
    steps = np.diff(residual[-3:, 4])
    vibrating = vibration >= 1.5 and np.all((steps > .25) & (steps <= 4))
    if (loss >= 1.5 and (vibrating or (heat >= 2 and restriction < 1.5))
            and rising(ineff, .003, 1-T['pump_vol_eff_index'][0])):
        alerts['pump'] = ['flow_loss', 'vibration' if vibrating else 'heat']
    # A near-limit pump can cross before a three-point slope is available.
    # Use a one-interval advisory only if independent signals agree and
    # the load is steady. This is never a confirmed diagnosis by itself.
    limit = 1 - T['pump_vol_eff_index'][0]
    if (limit > ineff[-1] >= .9*limit and 2 <= (times[-1]-times[-2])/1000 <= 9
            and 2*ineff[-1]-ineff[-2] >= limit and abs(p[-1]-p[-2]) < 5
            and loss >= 1 and vibration >= 2 and heat > 0
            and 1.5 <= residual[-1,4]-residual[-2,4] <= 4  # larger steps need persistence
            and residual[-1,0] > residual[-2,0] and restriction < 1.5):
        alerts['pump'] = ['flow_loss', 'vibration', 'heat']
    critical = [T[F[0]][1]-10*p[-1]/P['relief'],
                (1-T['pump_vol_eff_index'][1])*P['relief']/p[-1],
                T[F[2]][1], T[F[3]][1], T[F[4]][1]-.5*p[-1]/P['relief'],
                T[F[5]][1]/factor[-1]]
    info = {}
    for key, indices in {'pump': (1,4), 'filter': (5,), 'oil': (2,3,0)}.items():
        ranks = [severity(dict(zip(F, row), pump_on=True,
                               pump_vol_eff_index=1-ineff[j]), key)
                 for j, row in enumerate(values)]
        normal = (residual[:, indices] < 2).all(axis=1) & (np.array(ranks) == 0)
        margin = max(float(residual[-1,i]*scale[i]) /
                     max(scale[i], abs(critical[i]-center[i])) for i in indices)
        info[key] = dict(normal=bool(normal[-1]), clean=bool(normal.all()),
                         margin=max(0., min(1., margin)),
                         persistent=bool(min(ranks[-2:]) > 0), watch=alerts.get(key))
    return info


def assess(batch, folder, previous=None, *, live=False):
    """Return durable state and a separate report, without issuing alerts."""
    last = batch[-1]
    ts = last['observed_ms']
    asset = last['asset_id']
    scope = [asset, last.get('stream'), HASH, TH, VERSION]
    if previous and previous['scope'][0] == asset and previous['ts'] >= ts:
        return previous, None
    state = deepcopy(previous) if previous and previous['scope'] == scope else dict(scope=scope)
    report = dict(asset_id=asset, observed_ms=ts, version=VERSION, shadow=not live, field_validated=False,
                  measured_status=last.get('measured_status'), ready=False, components={})
    prior = state.get('ts', ts)
    # Completed calibration windows are independent. For the Node 1 compact
    # stream only, tolerate one window of transport delay, never stale sessions.
    compact = asset == 'hicore-node-1' and last.get('stream') == 'real/compact-7-v1'
    if ts - prior > MAX_GAP:
        timeline = [prior] + [r[0] for r in reversed(list(recent(batch))) if r[0] > prior and r[1]]
        interrupted = timeline[-1] != ts or any(b-a > MAX_GAP for a,b in zip(timeline, timeline[1:]))
        for profile in state.get('profiles', {}).values():
            if interrupted:
                profile.pop('recent_windows', None)
                if 'center' not in profile and (not compact or ts - prior > 30000):
                    profile.clear()
    state['ts'] = ts
    obs, reason = observations(batch)
    if reason:
        for name, profile in state.get('profiles', {}).items():
            profile.pop('recent_windows', None)
            if 'center' not in profile:
                if (compact and reason == 'Collecting a complete Node 1 window'
                        and name == 'excavator' and profile.get('samples')
                        and 0 < ts - profile['through'] <= 90000):
                    report.update(accepted=len(profile['samples']), required=REQUIRED_NODE1)
                    continue
                if (not compact and reason in (LIGHT, 'Collecting a 30-second window')
                        and profile.get('samples') and 0 < ts - profile['through'] <= PAUSE_MS):
                    report.update(accepted=len(profile['samples']), required=REQUIRED)
                    continue
                profile.clear()
            else:
                for track in profile.get('tracks', {}).values():
                    track.update(series=[], adverse_s=0, clear_s=0, at=ts)
                    track.pop('smoothed', None)
                    track.pop('margin_windows', None)
                    track.pop('margin_ts', None)
                    track.pop('watch_until', None)
        return state, dict(report, reason=reason)
    mode, times, values, data = obs
    z = coordinates(values, cycles=asset != 'hicore-node-1')
    profile = state.setdefault('profiles', {}).setdefault(mode, {})
    required = REQUIRED_NODE1 if compact else REQUIRED
    report.update(mode=mode, required=required)
    if 'center' not in profile:
        if last['stream'] in ('real/bench-v11-hybrid', 'real/bench-v12-hybrid'):
            reference = np.median(z, axis=0)
            if abs(reference[5] - P['clean_dp']) > 2 * NOISE[5] or abs(reference[1] - REFERENCE[1]) > 3 * NOISE[1]:
                profile.clear()
                return state, dict(report, reason='Waiting for neutral flow and filter restriction')
        learn(profile, data, times, z, compact)
        if 'center' not in profile:
            return state, dict(report, accepted=len(profile.get('samples', [])), reason=profile['reason'])
    delta = (np.median(z, axis=0) - profile['center']) / profile['scale']
    delta[3] *= -1
    pump_present = True
    if compact and mode == 'excavator':
        report['pump_watch'] = node1_evidence(values, z, profile, delta)
        report['transition'] = node1_transitions(values, times, z, profile)
        # A trailing median can stay elevated after a valve transient ends.
        # Require ongoing loss and an independent symptom before confirming.
        current = (z[-1] - profile['center']) / profile['scale']
        pump_present = bool(current[1] >= 1 and
                            (current[4] >= .75 or (current[0] >= .75 and delta[5] < 2)))
    adjusted = align(z, profile['center'])
    if last['stream'] in ('real/bench-v11-hybrid', 'real/bench-v12-hybrid'):
        # Remove the v11 filter's known secondary load loss from *pump evidence*
        # using normalized restriction, never the commanded knob or a fault label.
        restriction = max(0., np.median(z[:, 5]) - profile['center'][5])
        f2 = min(1., restriction / 17.5)
        load = np.median(z[:, 6]) / P['relief']
        delta[1] -= .022 * f2 * (1 - profile['center'][1] * load) / (load * profile['scale'][1])
        delta[4] -= .28 * np.sqrt(f2) / profile['scale'][4]
    forecast = predict_aligned(last, times, adjusted, folder)
    if not forecast:
        profile.pop('recent_windows', None)
        for track in profile.get('tracks', {}).values():
            track.update(series=[], adverse_s=0, clear_s=0, at=ts)
            track.pop('smoothed', None)
            track.pop('watch_until', None)
        return state, dict(report, reason='Outside calibrated model range')
    report.update(ready=True, calibrated_ms=profile['calibrated_ms'], model=forecast['model_version'],
                  deviations=dict(zip(NAMES, delta.round(3).tolist())))
    drift = trends(profile, ts, delta)
    tracks = profile.setdefault('tracks', {})
    for k in PARTS:
        track = tracks.setdefault(k, {})
        signal = report.get('transition', {}).get(k)
        present = k != 'pump' or pump_present
        if signal:
            present = present and not signal['normal']
            if not signal['normal'] or signal['watch']:
                track['disturbed'] = True
            elif signal['clean'] and track.pop('disturbed', False):
                # Re-evaluate from a complete clean window, retaining the learned
                # baseline, service meter and the published score's rate limit.
                for field in ('watch_until','smoothed','series','margin_windows','damage',
                              'urgent_seen','urgent_updated','confirmed_windows','margin_ts'):
                    track.pop(field, None)
                track.update(adverse_s=0, status='healthy')
        report['components'][k] = component(track, ts, k, forecast, delta,
                                             drift.get(k), present=present)
    report['health_score'] = min(v['health_score'] for v in report['components'].values())
    if live:
        report['approaching'] = approaching(times, z, profile)
        if asset != 'hicore-node-1':
            others = any(k in drift or support(k, delta) or k in report['approaching'] for k in ('pump', 'filter'))
            dirty = dirty_oil(tracks['oil'], ts, z, profile, others)
            if dirty:
                report['approaching'].setdefault('oil', dirty)
        report['forecast'] = forecast
        report['offset'] = (values[-1] - adjusted[-1]).tolist()
    return state, report


# Fleet inspection policy in operating hours. These are not failure labels.
# A verified service record can supply (UTC completion ms, known hours at handoff).
SERVICE_START = {}
# Hours each part had worked when monitoring began, from the hour meter and service book.
# {asset_id: {'pump': h, 'filter': h, 'oil': h}}. Leave a machine or part out when unknown.
# Example hours for the four simulated excavators, approved 2026-12-30. Not from real machines.
PART_HOURS = {
    'hicore-node-2': {'pump': 2500, 'filter': 150, 'oil': 600},
    'hicore-node-3': {'pump': 7200, 'filter': 420, 'oil': 1500},
    'hicore-node-4': {'pump': 5400, 'filter': 650, 'oil': 900},
    'hicore-node-5': {'pump': 8800, 'filter': 300, 'oil': 1900},
}
OIL_TARGET_H, OIL_UPPER_H = 250, 300
# Bench and simulator inspection intervals, never component lifetimes.
CHECK_TARGET_H = {'oil': OIL_TARGET_H, 'filter': 500, 'pump': 1000}
CHECK_WINDOW_H = 8
# Seconds of running time. Warn when a steady change would reach a limit this soon.
AHEAD_S = 45
# Time for hours, risks and score to agree with a limit that stays crossed.
CATCH_UP_S = 20


def running_ms(points, after):
    return sum(b[0] - a[0] for a, b in zip(points, points[1:])
               if a[0] >= after and a[1] and b[1] and 0 < b[0] - a[0] <= MAX_GAP)


def update_meter(state, previous, batch):
    last = batch[-1]
    start, age = SERVICE_START.get(last['asset_id'], (0, 0))
    prev = previous or {}
    meter = dict(prev.get('service_meter', {}))
    if meter.get('start') != start or prev.get('scope', [None])[0] != last['asset_id']:
        meter = dict(start=start, ms=round(age * 3600000), warnings={})
    points = list(reversed(list(recent(batch))))
    after = max(start, prev.get('ts', 0))
    meter['ms'] += running_ms(points, after)
    meter['warnings'] = dict(meter['warnings'])
    state['service_meter'] = meter
    return meter


def service_plan(meter, key, rank, median, early=None):
    """Next scheduled check or earlier condition-based action, never a replacement lifetime.

    `median` is the estimated life left. Half of all parts fail before it, so the check is
    due at `early`, the hours by which about one in ten would have reached the limit.
    """
    used = meter['ms'] / 3600000
    target = CHECK_TARGET_H[key]
    remaining = max(0, target - used)
    warnings = meter['warnings']
    if rank:
        first = warnings.setdefault(key, meter['ms'])
        check = max(0, CHECK_WINDOW_H - (meter['ms'] - first) / 3600000)
        if rank == 2:
            check = 0
    else:
        warnings.pop(key, None)
        check = float('inf')
    model = median if early is None else min(median, max(early, CHECK_WINDOW_H))
    hours, basis = min([(check, 'inspection'), (remaining, 'scheduled'), (model, 'model')],
                       key=lambda pair: pair[0])
    plan = dict(hours=round(hours, 4), basis=basis, tracked_h=round(used, 4),
                target_h=target, verified_start=bool(meter['start']),
                due=hours == 0, scheduled_due=remaining == 0)
    if key == 'oil':
        plan.update(upper_h=OIL_UPPER_H, engine_check_h=round(remaining, 4))
    return plan


def life_score(hours, reference):
    """Fraction of the component's calibrated remaining life, separate from alert severity."""
    if not reference or reference <= 0 or hours is None or hours < 0:
        return None
    return max(0, min(100, round(100 * hours / reference)))


def keep_urgent(track, ts, rank, measured, confirmed):
    """Bridge brief recrossings only during the same confirmed, abnormal episode."""
    at = track.pop('urgent_seen', None)
    last = track.pop('urgent_updated', None)
    if not confirmed or measured < 1:
        return False
    if rank == 2:
        track.update(urgent_seen=ts, urgent_updated=ts)
        return False
    if (rank == 1 and last is not None and at is not None and
            0 < ts - last <= MAX_GAP and 0 < ts - at <= 90000):
        track.update(urgent_seen=at, urgent_updated=ts)
        return True
    return False


def recovering(track, ts, rank):
    """Do not call a part healthy while its score and hours still show the damage.

    Only holds a status that was already shown. It never raises a new alarm.
    """
    at, shown, critical = track.get('shown', (0, 0, 0))
    if not 0 < ts - at <= MAX_GAP or rank >= shown:
        return rank
    score = track.get('published', (0, 100))[1]
    # One window can mix readings from before and after a sudden change.
    if shown == 2 and ts - critical <= 30000 and score < 40:
        return 2
    if score < 80 and track.get('clear_s', 0) < CLEAR_S + 120:
        return max(rank, 1)
    return rank


def show(track, ts, rank, real):
    critical = ts if real == 2 else track.get('shown', (0, 0, 0))[2]
    track['shown'] = [ts, rank, critical]


def recent_confirmation(track, ts, patterns, confirmed):
    """Preserve corroboration while the same measured anomaly remains continuous."""
    previous = track.pop('confirmed_windows', {})
    active = {}
    for hit in patterns:
        if hit['kind'] != 'sustained' or not hit['active']:
            continue
        field = hit['field']
        start = previous.get(field)
        if confirmed:
            active[field] = ts
        elif (start is not None and 0 < ts - start <= 90000 and
              hit['first_hit_ms'] <= start and hit['hits'] == hit['samples']):
            active[field] = start
    if active:
        track['confirmed_windows'] = active
        return max(active.values())
    return None


def baseline_limits(center, level):
    """Warning (0) or critical (1) limits in the coordinates of this machine's baseline."""
    p = max(80., center[6])
    load = p / P['relief']
    flow = interp(p, P['expected_flow']) * (1 - center[1]*load)
    return {0: T[F[0]][level]-10*load, 1: (1-T['pump_vol_eff_index'][level])/load,
            2: T[F[2]][level], 3: T[F[3]][level], 4: T[F[4]][level]-.5*load,
            5: T[F[5]][level]*46*P['flow_ref']/(flow*viscosity(center[0]+10*load))}


def approaching(times, z, profile):
    """Parts whose load-corrected signal is moving steadily towards its warning limit.

    One spike, a step or a load change cannot trigger this. Real wear over days moves far
    too slowly to trigger it, so it only shortens the wait during a fast change.
    """
    if len(times) < 6:
        return {}
    center, scale = np.asarray(profile['center']), np.asarray(profile['scale'])
    limits = baseline_limits(center, 0)
    t = np.array(times, float) / 1000
    a, b = np.triu_indices(len(t), 1)
    found = {}
    now = np.median(z[-3:], axis=0)
    away = (now - center) / scale
    away[3] *= -1
    for key, indices in {'pump': (1, 4), 'filter': (5,), 'oil': (2, 0, 3)}.items():
        for i in indices:
            sign = -1 if i == 3 else 1
            y = sign * z[:, i]
            gap = sign * limits[i] - y[-1]
            slopes = (y[b] - y[a]) / (t[b] - t[a])
            slope = np.median(slopes)
            # Nearly every pair of readings must agree on the direction.
            if (away[i] < 1.5 or slope <= 0 or np.mean(slopes > 0) < .85
                    or y[-3:].mean() - y[:3].mean() < 1.5 * scale[i] or gap > AHEAD_S * slope):
                continue
            # A worn pump and a blocked filter also heat the oil and disturb the flow.
            if i == 0 and (away[1] >= 1.5 or away[4] >= 1.5 or away[5] >= 1.5):
                continue
            if i == 1 and away[5] >= 2 and away[4] < 1.5:
                continue
            found.setdefault(key, []).append(NAMES[i])
    return found


# Share of the way from this machine's clean oil to the contamination limit, and how long.
DIRTY, DIRTY_S = .5, 60


def dirty_oil(track, ts, z, profile, others):
    """Oil that stays well on its way to the contamination limit, with nothing else wrong.

    Dirt is measured directly, so it needs no second symptom. A worn pump or a blocked filter
    also sheds dirt, so then this stays silent and leaves the finding to that part.
    """
    center, limit = profile['center'][2], baseline_limits(np.asarray(profile['center']), 0)[2]
    share = (np.median(z[:, 2]) - center) / max(limit - center, profile['scale'][2])
    dt = (ts - track.get('dirty_ts', ts)) / 1000
    track['dirty_ts'] = ts
    if not 0 <= dt <= MAX_GAP / 1000:
        track['dirty_s'] = dt = 0
    held = track.get('dirty_s', 0)
    # Once shown, keep it until the oil is clearly cleaner. It must not flicker at the line.
    enough = DIRTY - .15 if held >= DIRTY_S else DIRTY
    track['dirty_s'] = 0 if others or share < enough else min(600, held + dt)
    return ['contamination'] if track['dirty_s'] >= DIRTY_S else None


def deterioration(track, ts, key, change, profile, candidate, sustained, critical):
    """Estimate consumed margin at a comparable load, using operating time only."""
    center, scale = np.asarray(profile['center']), np.asarray(profile['scale'])
    limits = baseline_limits(center, 1)
    indices = {'pump': (1,4), 'filter': (5,), 'oil': (2,3,0)}[key]
    supported = candidate['pattern_confirmed']
    if key == 'oil' and change[2] < 2 and change[3] < 2 and F[0] not in sustained:
        indices = (2,3)
    margin = max(max(0., float(change[i])-1.) * scale[i] /
                 max(scale[i], abs(limits[i]-center[i])-scale[i]) for i in indices)
    samples = track.setdefault('margin_windows', [])
    dt = (ts - track.get('margin_ts', ts)) / 1000
    if not 0 < dt <= MAX_GAP/1000:
        samples.clear()
        track.pop('damage', None)
        dt = 0.
    track['margin_ts'] = ts
    if not samples or ts - samples[-1][0] >= 4500:
        samples.append([ts, round(min(1., float(margin)), 5)])
    samples[:] = [r for r in samples[-25:] if ts-r[0] <= 120000]
    # A median slope over separated observations rejects individual jumps.
    slopes = [(b[1]-a[1])*30000/(b[0]-a[0]) for i,a in enumerate(samples)
              for b in samples[i+1:] if b[0]-a[0]>=30000]
    rate = max(0., float(np.median(slopes))) if len(slopes)>=6 else 0.
    level = float(np.median([r[1] for r in samples[-3:]]))
    old = track.get('damage', 0.)
    if supported or sustained:
        # The remaining margin at constant load sets the scale. Project only
        # one window ahead. A threshold crossing still alerts immediately.
        reference = track.get('initial_hours') or 1.
        loss = max(0., 1.-candidate['rul']['q50']/reference)
        # Below .95 the 8 h risk stays under one half. Only a crossed limit or a
        # confirmed failure pattern may call for an inspection now.
        target = min(.95, max(loss, level + min(level, rate)))
        if critical:
            target = .99
        # A limit crossed on two readings in a row is not noise. Let the hours catch up.
        held = track['critical_s'] = track.get('critical_s', 0) + dt if critical else 0
        # Readings that hover at the limit must not make the forecast swing back.
        if target < old and level >= .8:
            target = old
        damage = old + np.clip(target-old, -dt/300, dt/(CATCH_UP_S if held >= 5 else 90))
    elif track['clear_s'] >= 60 or level < .05:
        damage = max(0., old - dt/180)
    else:
        damage = old
    track['damage'] = round(float(damage), 6)
    return track['damage']


def aged(candidate, key, asset, meter, reference, since=0.):
    """Remaining life of a part that has already worked a known number of hours.

    Life is uniform over the configured range. Surviving so far rules out shorter lives.
    A measured loss of condition shortens what was left when the baseline was learned,
    `since` running hours ago. Those hours are not counted twice. Never lengthens the
    learned estimate.
    """
    prior = PART_HOURS.get(asset, {}).get(key)
    if prior is None:
        return candidate, None
    used = prior + meter['ms'] / 3600000
    low, high = P['operating'][key + '_life_h']
    keep = max(.001, min(1., candidate['rul']['q50'] / reference)) if reference else 1.
    raw = candidate['rul']
    rul = dict(raw)
    probs = dict(candidate['probabilities'])
    for hours, share in ((used - since, keep), (used, 1.)):
        first = max(low, hours)
        # A part past the range is overdue, not certain to fail in the next hour.
        width = max(high - first, .05 * high)
        rul = {q: min(rul[q], (first - hours + v * width) * share)
               for q, v in (('q10', .1), ('q50', .5), ('q90', .9))}
        probs = {str(h): max(probs[str(h)], min(1., max(0., (h / share - (first - hours)) / width)))
                 for h in P['horizons']}
    return dict(candidate, rul=rul, probabilities=probs), used


def wear_hours(track, since, damage):
    """Running hours over which this loss of condition built up, judged from the worst recent rate.

    A slow loss keeps the average since the baseline. A sudden one, compared with any look
    in the last REF_H running hours, stays short however long the machine was healthy before.
    """
    log = track.setdefault('wear_log', [[0., 0.]])
    if since < log[-1][0]:
        log[:] = [[0., 0.]]
    if since - log[-1][0] >= 25:
        log.append([round(since, 2), round(damage, 4)])
    elif len(log) > 1:
        log[-1][1] = max(log[-1][1], round(damage, 4))
    # Keep the baseline, one look before the recent period and the recent period itself.
    old = [e for e in log[1:] if since - e[0] > REF_H]
    log[:] = log[:1] + old[-1:] + [e for e in log[1:] if since - e[0] <= REF_H]
    if damage <= 0:
        return since
    rate = max([damage / max(since, 1.)] +
               [(damage - d - .08) / max(since - h, 1.) for h, d in log[1:-1]])
    return min(since, damage / rate)


def horizon_curve(candidate, damage, since=0.):
    """Conservative CDF envelope of the trained and pattern-based lifetime models."""
    raw = candidate['rul']
    # Proportional odds at the reference horizon. T50 and all four probabilities
    # use the same scale. No service deadline or scheduled interval is a failure label.
    # Wear that took longer than that to appear also has longer left to run.
    ref = max(REF_H, since)
    median = ref*(1.-damage)/damage if damage else float('inf')
    rul = {k: round(min(raw[k], median*factor), 4)
           for k, factor in [('q10',1/9), ('q50',1.), ('q90',9.)]}
    probs = {}
    for h in P['horizons']:
        learned = candidate['probabilities'][str(h)]
        floor = max([0.] + [v for v,k in ((.1,'q10'),(.5,'q50'),(.9,'q90')) if rul[k] <= h])
        ceiling = min([1.] + [v for v,k in ((.1,'q10'),(.5,'q50'),(.9,'q90')) if rul[k] > h])
        risk = min(ceiling, max(floor, learned, h/(h+median)))
        probs[str(h)] = round(float(max([risk, *probs.values()])), 6)
    return rul, probs


def live_forecast(batch, folder, previous=None):
    """Use the live API schema. Baseline and diagnostic state stay private."""
    state, report = assess(batch, folder, previous, live=True)
    if report is None:
        return state, None
    meter = update_meter(state, previous, batch)
    last = batch[-1]
    if not report['ready']:
        reason = report['reason']
        if 'accepted' in report:
            reason += ' (%d/%d)' % (report['accepted'], report['required'])
        out = infer(batch, folder, hold=reason)
        mismatch = check_pair(last)
        if last.get('sensor_ok',127)!=127:
            mismatch=reason
        if mismatch:
            out['evidence'] = dict(kind='sensor_check', reason=mismatch)
            if out['status'] == 'healthy':
                out['status'] = 'warning'
        return state, out

    out = report['forecast']
    out['model_version'] += '-cal4' if 'transition' in report else '-cal3'
    # Keep real threshold warnings and their timestamps even during a transient.
    measured_only = infer(batch, folder, hold='Measured status')
    out['patterns'] = measured_only['patterns']
    out['events'] = {}
    evidence = np.array([report['deviations'][k] for k in NAMES])
    active = {k for k in PARTS if support(k, evidence) or report['components'][k]['trend']}
    # Running hours since this machine's baseline was learned.
    profile = state['profiles'][report['mode']]
    since = max(0., meter['ms'] - profile.setdefault('baseline_ms', meter['ms'])) / 3600000
    for key, part in out['components'].items():
        candidate = report['components'][key]
        confirmed = candidate['pattern_confirmed']
        rul = {k: round(v, 2) for k, v in candidate['rul'].items()}
        probs = candidate['probabilities']
        watch = report.get('pump_watch') if key == 'pump' else None
        signal = report.get('transition', {}).get(key)
        if signal:
            watch = signal['watch'] or watch
        else:
            watch = report['approaching'].get(key) or watch
        measured_rank = levels.index(measured_only['components'][key]['status'])
        events = candidate['events']
        # A shared symptom alone cannot corroborate another component's alarm.
        # Abstain on a conflicting estimate instead of inventing low probabilities.
        conflict = (not watch and active and key not in active and not measured_rank and
                    (rul['q50'] <= 50 or probs['50'] >= .5 or
                     any(e['by_horizon_score'] >= .5 for e in events.values())))
        rank = measured_rank
        if confirmed:
            rank = max(rank, 2 if candidate['status'] == 'critical' else
                       int(candidate['status'] == 'warning' or rul['q50'] <= 50))
        # Keep an advisory distinct from a learned failure or a threshold crossing.
        developing = candidate['recent_watch'] and not conflict and (not active or key in active)
        if watch and not confirmed:
            developing = True
            candidate['evidence'] = sorted(set(candidate['evidence']).union(watch))
        if developing:
            rank = max(1, rank)
        track = state['profiles'][report['mode']]['tracks'][key]
        corroborated = recent_confirmation(track, last['observed_ms'],
                                             out['patterns'].get(key, []), confirmed)
        held = keep_urgent(track, last['observed_ms'], rank, measured_rank, confirmed)
        if held:
            rank = 2
        for name, event in events.items():
            if ((not confirmed and corroborated is None) or conflict) and event['state'] in ('indicated', 'elevated'):
                event = dict(event, state='watch')
            out['events'][name] = event
        if conflict:
            part['evidence'] = dict(timing='withheld', confirmed=False, signals=[], conflict=True)
            part.update(measured_only['components'][key], inspect_now=False)
            if not signal:
                rank = recovering(track, last['observed_ms'], measured_rank)
                show(track, last['observed_ms'], rank, measured_rank)
                part.update(status=levels[rank], inspect_now=rank == 2)
            continue
        sustained = {h['field'] for h in out['patterns'].get(key, [])
                     if h['active'] and h['kind']=='sustained'}
        damage = deterioration(track, last['observed_ms'], key, evidence,
                               state['profiles'][report['mode']], candidate, sustained, rank==2)
        rul, probs = horizon_curve(candidate, damage)
        if damage:
            rank = max(rank, 2 if probs['8'] >= .5 else int(probs['50'] >= .5))
        real = rank
        if not signal:
            rank = recovering(track, last['observed_ms'], rank)
            show(track, last['observed_ms'], rank, real)
        # Hours worked change the estimate, never the alarm. Alarms follow the readings.
        older, used = aged(candidate, key, last['asset_id'], meter, track.get('initial_hours'), since)
        over = wear_hours(track, since, damage)
        if used is not None or over > REF_H:
            rul, probs = horizon_curve(older, damage, 0. if rank == 2 else over)
        limit = min((v['hours'] for v in events.values()), default=250) if rank else max(P['horizons'])
        timing = ('inspect' if rank == 2 else 'withheld' if rul['q50'] > limit or
                  (rank and not confirmed and probs['50'] < .5) else 'estimate')
        # Do not let a single frame swing the score or delay a measured alarm.
        reference = track.get('initial_hours')
        score = life_score(candidate['rul']['q50'], reference)
        if score is not None:
            raw_score = min(score, 100*(1-damage))
            continuing = signal and measured_rank and 0 < last['observed_ms'] - track.get('advisory_ms', 0) <= MAX_GAP
            if watch:
                track['advisory_ms'] = last['observed_ms']
            if signal and (signal['persistent'] or watch or continuing):
                # Severity belongs to the measured channel, not the probability.
                # Use the fraction of the calibrated operating margin consumed.
                raw_score = min(raw_score, 100*(1-signal['margin']))
            # The score must agree with the status shown beside it.
            raw_score = min(raw_score, {0: 100, 1: 79, 2: 39}[real if real == 0 else rank])
            prev = track.get('published')
            if prev and 0 < last['observed_ms']-prev[0] <= MAX_GAP:
                step = (last['observed_ms']-prev[0])/3000
                if not signal and (rank if raw_score < prev[1] else track.get('clear_s', 0) >= CLEAR_S):
                    # The same rate as Node 1, one point a second.
                    step *= 3
                if signal:
                    # Scores describe condition. Alert thresholds still act on
                    # the very first reading. Require persistence for acceleration.
                    if signal['normal'] and not signal['clean'] and not watch:
                        raw_score = prev[1]
                    elif signal['persistent'] or confirmed or watch or continuing:
                        step *= 3
                    elif signal['clean'] and raw_score > prev[1]:
                        step *= 3
                    if measured_rank and raw_score > prev[1]:
                        raw_score = prev[1]
                raw_score = float(np.clip(raw_score,prev[1]-step,prev[1]+step))
            track['published'] = [last['observed_ms'],raw_score]
            part['health_score'] = round(raw_score)
        plan = service_plan(meter, key, rank, rul['q50'], rul['q10'])
        if used is not None:
            plan['used_h'] = round(used, 1)
        if plan['due']:
            rank = max(rank, 1)
        part['evidence'] = dict(service=plan, score_basis='calibrated_condition', baseline_hours=reference,
                                signals=candidate['evidence'], trend=candidate['trend'],
                                seconds=candidate['evidence_s'], confirmed=confirmed, watch=developing,
                                measured=levels[measured_rank], timing=timing)
        if not confirmed and corroborated is not None:
            part['evidence']['confirmed_at_ms'] = corroborated
        if held:
            part['evidence']['critical_seen_ms'] = track['urgent_seen']
        part.update(rul=rul, rul_h=rul['q50'], probabilities=probs,
                    probability=probs['8'], inspect_now=rank == 2, status=levels[rank])
    # A component with conflicting evidence contributes no score.
    out['health_score'] = min((c['health_score'] for c in out['components'].values()
                               if 'health_score' in c), default=None)
    out['status'] = max((v['status'] for v in out['components'].values()), key=levels.index)
    # The forecast curve is displayed beside measured values. Anchor predicted
    # changes to the actual last reading rather than to the training reference.
    for point in out['curve']:
        for i, k in enumerate(F):
            point[k] = np.clip(np.asarray(point[k]) + report['offset'][i], *LIMITS[i]).round(5).tolist()
    return state, out
