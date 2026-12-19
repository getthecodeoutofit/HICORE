from subprocess import Popen
import sys
procs=[]
try:
 for i,case in enumerate(['normal','filter_clogging','pump_degradation','combined_faults'],2):
  procs.append(Popen([sys.executable,'-m','simulator.publish','--asset',f'hicore-node-{i}','--scenario',case,'--duration','300','--time-compression','12']))
 if max(p.wait() for p in procs):raise SystemExit('Publisher failed')
finally:
 for p in procs:
  if p.poll() is None:p.terminate()
