// Read-only fleet delivery checks for the admin's Cloud data flow tool.
(() => {
  let busy=false;
  async function check() {
    const user=HC.auth.user();
    if(document.hidden || busy || user?.role!=='admin')return;
    busy=true;
    let detail=null;
    try {
      const response=await fetch('/api/data?kind=operations',{cache:'no-store',signal:AbortSignal.timeout(12000)});
      if(response.ok) {
        const snapshot=await response.json();
        const age=HC.api.now()-snapshot?.checked;
        if(age>=-10000 && age<360000 && Array.isArray(snapshot?.checks) && snapshot.checks.length===7)
          detail=snapshot;
      }
    } catch {} finally {busy=false;}
    if (HC.auth.user()!==user) return;
    window.dispatchEvent(new CustomEvent('hicore:operations',{detail}));
  }
  addEventListener('hashchange',check);
  document.addEventListener('visibilitychange',check);
  setInterval(check,30000);
  check();
})();
