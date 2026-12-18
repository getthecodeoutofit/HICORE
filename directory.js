/* Sample profiles only. No account or credential is sent to AWS. */
const Directory = (() => {
  const locations = ['Chennai','Mumbai','Paradip','Keonjhar','Jaisalmer','Leh','Guwahati'];
  const customers = [
    ['Jason','Sample Earthmovers','sem',[0,1,2]],
    ['Aravind','Sample Mining','smn',[3]],
    ['Srihari','Sample Infra','sip',[4,5,6]]
  ].map(([name,company,short,sites])=>({
    name,company,sites,id:name.toLowerCase(),type:'Customer',
    email:name.toLowerCase()+'@'+short+'.example',
    detail:company+' · '+sites.map(i=>locations[i]).join(', ')
  }));
  const mechanics = [
    ['Shyam Sundar',[0]],['Karthik Subramanian',[1]],['Arun Murugan',[2,3]],
    ['Ghanshyam',[3,2]],['Divya Sinha',[3]],['Shubham Gopal',[4]],
    ['Thomas Varghese',[5]],['Ravi Mahar',[6]]
  ].map(([name,sites])=>{
    const id=name.split(' ')[0].toLowerCase();
    return {id,name,sites,type:'Mechanic',email:id+'@mech.hicore.example',
      detail:'Covers '+sites.map(i=>locations[i]).join(', ')};
  });
  const admin={id:'admin',name:'HICORE admin',type:'Admin',email:'admin@hicore.example',
    sites:locations.map((_,i)=>i),detail:'Every customer and mechanic'};
  const all=[...customers,...mechanics,admin];
  const byId=id=>all.find(p=>p.id===id);
  const company=i=>customers.find(c=>c.sites.includes(i)).company;
  const covers=i=>mechanics.filter(m=>m.sites.includes(i));
  return {locations,customers,mechanics,admin,all,byId,company,covers};
})();

const ColorMode=(()=>{
  const match=matchMedia('(prefers-color-scheme: light)');
  let choice='dark';
  try {choice=localStorage.getItem('hicore-theme')||'dark'} catch {}
  function apply(value){
    choice=['light','dark','system'].includes(value)?value:'dark';
    document.documentElement.dataset.theme=choice==='system'?(match.matches?'light':'dark'):choice;
  }
  apply(choice);
  match.addEventListener?.('change',()=>apply(choice));
  document.addEventListener('DOMContentLoaded',()=>{
    const input=document.getElementById('colorMode');
    if(!input)return;
    input.value=choice;
    input.addEventListener('change',()=>{
      apply(input.value);
      try{localStorage.setItem('hicore-theme',choice)}catch{}
    });
  });
  return {apply};
})();
