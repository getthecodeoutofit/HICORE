// Read-only fleet delivery checks for the admin's Cloud data flow tool.
(() => {
  async function check() {
    if(document.hidden || HC.auth.user()?.role!=='admin')return;
    let detail=null;
    try {
      const response=await fetch('/api/data?kind=operations',{cache:'no-store',signal:AbortSignal.timeout(12000)});
      if(response.ok)detail=await response.json();
    } catch {}
    window.dispatchEvent(new CustomEvent('hicore:operations',{detail}));
  }
  addEventListener('hashchange',check);
  document.addEventListener('visibilitychange',check);
  setInterval(check,30000);
  check();
})();
