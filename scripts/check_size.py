from pathlib import Path
import subprocess
for name in subprocess.check_output(['git','ls-files','-z']).decode().split(chr(0)):
 if name and Path(name).is_file() and Path(name).stat().st_size>=50000000:raise SystemExit('Oversized file '+name)
