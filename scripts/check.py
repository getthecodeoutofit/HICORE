import subprocess,sys
for cmd in ['python -m scripts.configure','python -m tests.parity','python -m unittest tests.test_system tests.leakage','node tests/proxy.mjs','node tests/health.mjs','npm test','node scripts/vercel-build.mjs','python tests/dashboard_browser.py','python cloud/template.py','cfn-lint template.json','pio run','python -m ml.validate_datasets','python -m ml.train --smoke','python -m ml.export --smoke','python -m tests.models']:
 print(cmd,flush=True)
 subprocess.run(cmd.split(),check=True)
