import os,json,shutil
from pathlib import Path
os.umask(0o077)
d=Path('data');d.mkdir(exist_ok=True)
for p in ['root.pem','hicore-node-1/cert.pem','hicore-node-1/private.key']:shutil.copy(Path('certs')/p,d)
(d/'settings.json').write_text(json.dumps(dict(endpoint=json.load(open('cloud-config.json'))['Endpoint'],ssid=os.environ['WIFI_SSID'],password=os.environ['WIFI_PASSWORD'])))
