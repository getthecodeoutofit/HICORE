"""Controlled bench sweeps. Explicit failure endpoints are synthetic, not service labels."""
from config.core import A, F, P, R, S, convert, interp, iso
import math

PART = {2: 'oil', 3: 'filter', 4: 'pump', 5: 'oil'}
WARM = 12
STEPS = 32

def frame(node, i, ms, run, *, load=160, speed=60, control=False):
    if node not in PART or not 0 <= i <= WARM + STEPS:
        raise ValueError('Only simulated nodes 2 through 5 are supported')
    wear = 0 if control else max(0, i - WARM) / STEPS
    # Fixed duty cycle with small repeatable pressure and sensor variations.
    pressure = load + 4 * math.sin(i * .7)
    efficiency = .96 - (.16 * wear if node == 4 else 0)
    flow = interp(pressure, P['expected_flow']) * efficiency
    temp = 68 + (35 * wear if node == 2 else 0) + .2 * math.sin(i * .4)
    vibration = 1.8 + (6 * wear**1.6 if node == 4 else 0) + .14 * math.cos(i * .62)
    code = 16 + (6.5 * wear if node == 5 else 0) + .04 * math.sin(i)
    drop = .36 + (3.54 * wear**1.5 if node == 3 else 0) + .02 * math.sin(i * .8)
    level = 76 + .4 * math.sin(i * .45)
    vals = [temp, flow, code, level, vibration, drop, pressure]
    t, q, c, l, v, f, p = (interp(x, A[k], True) for x, k in zip(vals, F))
    raw = [t * 16, q * S['hz'], S['clear'] - c * (S['clear'] - S['opaque']) / 100,
           (S['height'] * (1 - l / 100) + S['full_gap']) * 20000 / (331.3 + .606 * t),
           v / S['mm_s'], f * 1023 / S['filter_fs'], p * 1023 / S['pump_fs']]
    asset = f'hicore-node-{node}'
    return convert(dict(zip(R, map(round, raw)), asset_id=asset, machine_id=asset,
                        device_id=asset, source='sim', fw_version='pc-ramp-v1-' + run,
                        seq=i, sensor_ok=127, pump_on=True, time_compression=speed,
                        ts_epoch_ms=ms, timestamp=iso(ms)))


def main():
    import argparse
    import json
    import time
    from uuid import uuid4

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--publish', action='store_true', help='Publish to the HICORE AWS test rig')
    parser.add_argument('--control', action='store_true', help='Run at healthy duty throughout')
    args = parser.parse_args()
    run = uuid4().hex[:12]
    if args.publish:
        import boto3
        region = 'ap-southeast-2'
        stack = 'hicore-rig-v2'
        cf = boto3.client('cloudformation', region_name=region)
        ids = {r['LogicalResourceId']: r['PhysicalResourceId']
               for page in cf.get_paginator('list_stack_resources').paginate(StackName=stack)
               for r in page['StackResourceSummaries']}
        live = boto3.resource('dynamodb', region_name=region).Table(ids['Live'])
        from boto3.dynamodb.conditions import Key
        for n in PART:
            name = f'hicore-node-{n}'
            if ids[f'Node{n}'] != name:
                raise ValueError('Unexpected test rig')
            rows = live.query(KeyConditionExpression=Key('asset_id').eq(name),
                              ScanIndexForward=False, ConsistentRead=True, Limit=1)['Items']
            if rows and rows[0]['ts_epoch_ms'] >= int(time.time()*1000)-120000:
                raise RuntimeError(f'{name} already has a publisher')
        endpoint = boto3.client('iot', region_name=region).describe_endpoint(endpointType='iot:Data-ATS')
        client = boto3.client('iot-data', region_name=region, endpoint_url='https://' + endpoint['endpointAddress'])
    for i in range(WARM + STEPS + 1):
        ms = time.time_ns() // 1000000
        for n in PART:
            data = frame(n, i, ms, run, control=args.control)
            print(data['fw_version'], i, data['asset_id'], data['status'], flush=True)
            if args.publish:
                client.publish(topic='hicore/' + data['asset_id'] + '/telemetry',
                               qos=1, payload=json.dumps(data).encode())
        if args.publish and i < WARM + STEPS:
            # Allow the existing 30-second inference batch to finish at checkpoints.
            time.sleep(45 if i in (12, 20, 24, 30, 36) else 5)


if __name__ == '__main__':
    main()
