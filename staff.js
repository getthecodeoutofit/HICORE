// The selected role controls navigation only. The server authorizes each shared request.
const staff = (()=>{
  let key='',level='';
  function clear(){
    key='';level='';workEpoch++;
    jobs=[];auditLog.clear();jobMessage='';workIssue='';
    if(source==='demo')jobs=withExamples(localJobs.filter(j=>j.source==='demo'));
  }
  function connect(requireAdmin=false){
    if(source==='demo'||local)return;
    document.body.classList.remove('open');
    workDialog.innerHTML='<form><div class="row"><h2>'+(requireAdmin?'Admin access':'Staff access')+
      '</h2><button type="button" data-close>Close</button></div>'+
      '<p>'+(requireAdmin?'Global processing changes require the administrator key.':'Shared jobs and reviews require a team or administrator key.')+'</p>'+
      '<label>HICORE staff key<input type="password" maxlength="512" autocomplete="off" required></label>'+
      '<small>Use only your HICORE staff key. It stays in this page’s memory until you disconnect or reload.</small>'+
      '<p role="alert"></p><button type="submit" class="primaryWork">Connect</button></form>';
    const form=workDialog.querySelector('form');
    const field=form.querySelector('input');
    const button=form.querySelector('[type=submit]');
    form.querySelector('[data-close]').onclick=()=>workDialog.close();
    workDialog.addEventListener('close',()=>{field.value=''}, {once:true});
    form.onsubmit=async e=>{
      e.preventDefault();
      if(button.disabled)return;
      button.disabled=true;
      try{
        const token=field.value;
        field.value='';
        const r=await fetch('/api/fleet?op=access',{
          method:'POST',headers:{'Content-Type':'application/json','x-hicore-access':token},
          body:'{}',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)
        });
        if(!r.ok)throw Error(r.status===403?'Shared access is disabled.':'Staff access unavailable. Check the key and Vercel setup.');
        const auth=await r.json();
        if(!['team','admin'].includes(auth.level)||requireAdmin&&auth.level!=='admin')throw Error('Administrator access required.');
        if(!workDialog.open||!form.isConnected)return;
        key=token;level=auth.level;workDialog.close();workIssue='';render();syncWork();
      }catch(error){
        form.querySelector('[role=alert]').textContent=error.message;
      }finally{button.disabled=false}
    };
    workDialog.showModal();
  }
  return {
    clear,connect,
    get level(){return level},
    headers:()=>key?{'x-hicore-access':key}:{}
  };
})();
function needsStaff(){
  return source!=='demo'&&!staff.level;
}
function staffPanel(){
  return '<section class="machineActions"><div><h2>Shared service records</h2>'+
    '<p>Connect as staff to view or change AWS bookings, inspection reports and costs. Demo profiles use this browser.</p></div>'+
    '<button data-staff="connect" class="primaryWork">Connect as staff</button></section>';
}
