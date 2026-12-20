"""Train the dashboard event forecaster on the seven-channel excavator profile.

Run from the repository root with python -m ml.hydraulic_events. The existing
cloud service model and its artifacts remain independent of this preview.
"""
from pathlib import Path
import json
import numpy as np
from sklearn.tree import DecisionTreeClassifier
from sklearn.metrics import average_precision_score, roc_auc_score

from config.core import F, HASH, TH, P, interp, viscosity
from simulator.physics import sample

# An event is evaluated before the next replacement. Wear begins at the
# simulator's warning boundary (health 0.44), failure at end of simulated life.
HORIZON = {'pump': 250, 'filter': 50, 'oil': 250}
FEATURES = ['relative_flow', 'temperature', 'filter_restriction', 'pressure',
            'level', 'adjusted_vibration', 'contamination']
WINDOW = 19


def states(labels, component):
    """Ordered, exclusive targets. An active event is never counted as a future onset."""
    rul = labels[component + '_rul_h']
    warn = rul - .30 * labels[component + '_life_h']
    horizon = HORIZON[component]
    stage = np.where(rul < 0, 0, np.where(warn <= 0, 2, (warn <= horizon).astype(int)))
    if component != 'oil':
        stage = np.where(rul == 0, 4, np.where((rul > 0) & (rul <= horizon), 3, stage))
    return stage


def features(data, dropout=None):
    """Match the gateway's loaded, warm medians. No label or future data in inputs."""
    t, q, code, level, vib, dp, pressure = (data[k].reshape(-1, WINDOW) for k in F)
    good = ((data['sensor_ok'].reshape(t.shape) == 127) & data['pump_on'].reshape(t.shape))
    qualified = good & (pressure >= 80) & (q >= 60) & (t >= 40)
    if dropout is not None:
        qualified &= ~dropout
    take = good.all(axis=1) & (qualified.sum(axis=1) >= 6)
    flow = q / np.maximum(1, interp(pressure, P['expected_flow']))
    restriction = dp * P['viscosity'][0] * P['flow_ref'] / (viscosity(t) * np.maximum(q, 1))
    values = [flow, t, restriction, pressure, level, vib - .5 * pressure / 350, code]
    x = np.stack([np.nanmedian(np.where(qualified[take], v[take], np.nan), axis=1)
                  for v in values], axis=1)
    return x, take


def dataset(nodes, runs, count):
    xs, ys = [], []
    for node in nodes:
        for i, case in enumerate(runs):
            # One independent run per node/scenario. Past 90 s, with disjoint windows.
            seed = 2100 + 100 * i + node
            rng = np.random.default_rng(seed)
            end = np.arange(count) * 13 + rng.uniform(.1, 12, count)
            h = (end[:, None] + np.arange(1-WINDOW, 1) * 5 / 3600).ravel()
            data, labels = sample(h, node, case, seed)
            # Include sparse uploads. Keep the newest frame and omit two
            # bursts of up to three frames, matching the rig's delivery cadence.
            offsets = np.arange(WINDOW)[None, :]
            starts = rng.integers(0, 7, size=(count, 1))
            gap = rng.integers(0, 4, size=(count, 1))
            drop = ((offsets-starts) % 9 < gap) & (offsets < WINDOW-1)
            x, take = features(data, drop)
            y = np.stack([states(labels, k).reshape(-1, WINDOW) for k in HORIZON], axis=2)[take]
            # A reset is a service boundary, never evidence of recovery within the window.
            keep = (y[:, -1] >= y[:, 0]).all(axis=1)
            xs.append(x[keep])
            ys.append(y[keep, -1])
    return np.concatenate(xs), np.concatenate(ys)


def export(tree, i=0):
    """An internal split is [column, threshold, left, right]. A leaf holds frequencies."""
    if tree.children_left[i] == -1:
        v = tree.value[i, 0]
        return (v / v.sum()).round(7).tolist()
    return [int(tree.feature[i]), float(tree.threshold[i]),
            export(tree, tree.children_left[i]), export(tree, tree.children_right[i])]


def main():
    runs = ['normal', 'pump_degradation', 'filter_clogging', 'oil_degradation',
            'combined_faults', 'overheating', 'combined_faults', 'sensor_noise_variants']
    x, y = dataset([1, 2, 3], runs, 1000)
    test, truth = dataset([4, 5], runs + ['cold_climate', 'hot_climate', 'heavy_duty_load', 'light_duty_load'], 900)
    artifact = dict(version='hydraulic-events-v1', profile=HASH, thresholds=TH,
                    fields=F, features=FEATURES, horizon=HORIZON, trees={},
                    flow=P['expected_flow'], viscosity=P['viscosity'], flowRef=P['flow_ref'])
    print('Windows (train / held out)', len(x), len(test))
    for i, k in enumerate(HORIZON):
        clf = DecisionTreeClassifier(max_depth=6, min_samples_leaf=16, random_state=423)
        clf.fit(x, y[:, i])
        assert list(clf.classes_) == list(range(3 if k == 'oil' else 5))
        artifact['trees'][k] = export(clf.tree_)
        probs = clf.predict_proba(test)
        for stage in ([1] if k == 'oil' else [1, 3]):
            # Evaluate future transitions only. Exclude already-active targets.
            mask = truth[:, i] <= stage
            event = truth[mask, i] == stage
            scores = probs[mask, stage:].sum(axis=1)
            print(k, stage, int(event.sum()), len(event), 'AUROC %.4f AP %.4f' %
                  (roc_auc_score(event, scores), average_precision_score(event, scores)))
    path = Path('frontend/api/_hydraulic_model.js')
    path.write_text('// Generated by python -m ml.hydraulic_events from synthetic runs.\nexport default ' +
                    json.dumps(artifact, separators=(',', ':'), allow_nan=False) + ';\n')


if __name__ == '__main__':
    main()
