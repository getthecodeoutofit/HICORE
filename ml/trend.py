"""Short-horizon regression for rapidly deteriorating, loaded test machines."""
from config.core import F, K, T


def crossing(rows, signal):
    # Eight five-minute samples. Require repeatable movement compared to the
    # warning-to-critical span and reject poorly fitted or one-step changes.
    warn, critical, direction = T[signal]
    span = abs(critical - warn)
    y = [direction * (r[signal] - warn) for r in rows]
    if max(y) >= 0 or y[-1] - y[0] < .2 * span:
        return False
    mean = sum(y) / 8
    slope = sum((i - 3.5) * v for i, v in enumerate(y)) / 42
    if slope <= 0 or y[-1] <= y[-3]:
        return False
    residual = sum((v - mean - (i - 3.5) * slope) ** 2 for i, v in enumerate(y))
    variance = sum((v - mean) ** 2 for v in y)
    return residual <= .12 * variance and mean + 9.5 * slope >= 0


def approaching(batch, signals):
    if len(batch) < 12:
        return False
    rows = batch[-9:]
    if any(r[F[6]] < 80 or r[F[0]] < 40 for r in rows):
        return False
    for sig in signals:
        if sig in (K[1], F[4], F[5]):
            load = [r[F[6]] for r in rows]
            if max(load) - min(load) > .15 * min(load):
                continue
        if crossing(rows[:-1], sig) and crossing(rows[1:], sig):
            return True
    return False
