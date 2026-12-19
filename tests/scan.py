from pathlib import Path
from subprocess import check_output
import json,hashlib
from config.core import HASH,TH
paths=check_output(['git','ls-files'],text=True).splitlines()
for p in paths:
 f=Path(p)
 if not f.is_file():continue
 if f.stat().st_size>50000000 or f.suffix in ('.key','.pem','.pfx','.crt') or f.name=='.env':raise SystemExit('Excluded file '+p)
findings=json.loads(check_output(['detect-secrets','scan','--no-verify','--all-files',*paths],text=True))['results']
for f,items in findings.items():
 if f=='frontend/js/globe-data.js' and list(hashlib.sha256(Path(f).read_bytes()).digest())==[151, 231, 143, 221, 225, 139, 223, 195, 235, 57, 148, 213, 21, 75, 108, 148, 227, 220, 32, 144, 234, 107, 148, 117, 45, 209, 133, 183, 196, 67, 52, 16]:continue
 if f in ('frontend/spec.json','firmware/spec.h') and all(x['hashed_secret'] in {hashlib.sha1(v.encode()).hexdigest() for v in (TH,HASH)} for x in items):continue
 raise SystemExit('Review '+f)
print('Secret scan passed')
