// Water-loop demonstrator. Y is up, positive Z faces the operator.
import * as T from './three/three.module.min.js'
import {RoundedBoxGeometry} from './three/RoundedBoxGeometry.js'
const pi=Math.PI, V=(...v)=>new T.Vector3(...v)
function painted(w,h,draw){
  const c=document.createElement('canvas')
  c.width=w;c.height=h;draw(c.getContext('2d'),w,h)
  const map=new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  return map
}
function oak(){
  return painted(1024,512,(p,w,h)=>{
    let seed=9
    const rand=()=>((seed=Math.imul(seed,16807)>>>0)%65536)/65536
    p.fillStyle='#dfad76';p.fillRect(0,0,w,h)
    for(let y=0;y<h;y+=32){
      p.fillStyle='rgba(255,243,201,'+rand()*.41+')'
      p.fillRect(0,y,w,32)
      for(let i=0;i<160;i++){
        const x=rand()*w,v=y+rand()*32
        p.lineWidth=.3+rand()*.9;p.strokeStyle=rand()>.5?'#80471215':'#ffefc322'
        p.beginPath();p.moveTo(x-200,v)
        p.bezierCurveTo(x,v+rand()*7-3,x+rand()*40,v-2,x+200,v)
        p.stroke()
      }
      p.fillStyle='#94633940';p.fillRect(0,y,w,1)
    }
  })
}
export function makeRig(world){
  const group=(parent,x=0,y=0,z=0)=>{
    const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g
  }
  const frame=group(world), parts=[], points=[], hoses=[], rotors=[]
  function part(i,x,y,z,pin){
    const g=group(frame,x,y,z)
    g.userData.index=i;parts[i]=g;points[i]=V(...pin);return g
  }
  const mat=(color,metalness=0,roughness=.42,params={})=>new T.MeshStandardMaterial({color,metalness,roughness,...params})
  const black=mat(0x182232,.24,.38),rubber=mat(0x0c1420,0,.5),graphite=mat(0x354354,.65,.27),
    white=mat(0xdce5ec,.28,.28),alu=mat(0xbecfdb,.79,.23),steel=mat(0xd8e0e4,.95,.19),
    brass=mat(0xe7a448,.77,.24),gold=mat(0xffc76e,.68,.26),blue=mat(0x1260b5,.3,.33),
    cyan=mat(0x1189b6,.15),red=mat(0xbd382a),green=mat(0x038063),yellow=mat(0xffb628),
    enamel=mat(0x152e55,.4), wireBlue=mat(0x3179ff),sapphire=mat(0x034bc1,.19,.29),
    resin=mat(0xc5f1ff,.17,.14,{transparent:true,opacity:.17,depthWrite:false,side:T.DoubleSide}),
    edge=mat(0x93c4e0,.34,.19,{transparent:true,opacity:.65,depthWrite:false})
  const geom=new Map()
  function mesh(parent,shape,material,x,y,z){
    const obj=new T.Mesh(shape,material)
    obj.position.set(x,y,z);obj.castShadow=!material.transparent;obj.receiveShadow=!material.transparent
    parent.add(obj);return obj
  }
  function box(p,m,x,y,z,w,h,d,r=0){
    const k=[w,h,d,r].join('/')
    if(!geom.has(k))geom.set(k,r?new RoundedBoxGeometry(w,h,d,r>=.04?6:3,r):new T.BoxGeometry(w,h,d))
    return mesh(p,geom.get(k),m,x,y,z)
  }
  function cyl(p,m,x,y,z,r,len,axis='y',n=r>=.2?96:64,r2=r){
    const k='c'+[r,len,n,r2].join('/')
    if(!geom.has(k))geom.set(k,new T.CylinderGeometry(r,r2,len,n))
    const a=mesh(p,geom.get(k),m,x,y,z)
    if(axis==='x')a.rotation.z=-pi/2
    if(axis==='z')a.rotation.x=pi/2
    return a
  }
  function screw(p,x,y,z,axis='y',size=.052){
    cyl(p,steel,x,y,z,size,.03,axis,36)
    cyl(p,graphite,x,y+(axis==='y'?.017:0),z+(axis==='z'?.017:0),size*.49,.009,axis,6)
  }
  function line(p,m,pts,r=.022,smooth=false){
    const path=new T.CatmullRomCurve3(pts.map(q=>V(...q)),false,'centripetal')
    const steps=pts.length===2?2:Math.max(36,(pts.length-1)*(smooth?22:10))
    const a=mesh(p,new T.TubeGeometry(path,steps,r,smooth?48:16,false),m,0,0,0)
    if(!smooth)a.castShadow=false
    return a
  }
  function label(p,text,x,y,z,w,h,ink='#edf5ff',surface=null,top=false){
    const map=painted(512,96,(c,W,H)=>{
      if(surface){c.fillStyle=surface;c.fillRect(0,0,W,H)}
      c.fillStyle=ink;c.font='bold 76px Arial, sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(text,W/2,53,W-18)
    })
    const a=mesh(p,new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}),x,y,z)
    if(top)a.rotation.x=-pi/2
    a.renderOrder=5;return a
  }
  const shade=painted(128,128,c=>{
    const f=c.createRadialGradient(64,64,0,64,64,64)
    f.addColorStop(0,'#07152bef');f.addColorStop(.55,'#07152b91');f.addColorStop(1,'#07152b00')
    c.fillStyle=f;c.fillRect(0,0,128,128)
  })
  function shadow(x,z,w,d,y=.012){
    const a=mesh(frame,new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false,opacity:.56}),x,y,z)
    a.rotation.x=-pi/2
  }
  // Bevelled plywood base, rubber feet and powder-coated perimeter.
  box(frame,mat(0xffffff,0,.54,{map:oak()}),0,-.16,0,10.6,.32,5.55,.115)
  box(frame,graphite,0,-.34,0,10.51,.13,5.48,.06)
  for(const x of [-4.85,4.85])for(const z of [-2.3,2.3])cyl(frame,rubber,x,-.46,z,.2,.18)
  for(const x of [-5.13,5.13])box(frame,black,x,.07,0,.17,.16,5.36,.052)
  for(const z of [-2.58,2.58])box(frame,black,0,.07,z,10.28,.16,.17,.035)
  for(const x of [-5.1,5.1,-1.6,1.6])for(const z of [-2.58,2.58])screw(frame,x,.153,z)
  shadow(0,.2,14.8,8.2,-.57)
  // Acrylic reservoir with an independent water volume, ruler and lid.
  const tank=group(frame,-3.12,.11,-.81),tw=3.03,td=2.45,th=2.81
  shadow(-3.1,-.7,5,3.8)
  box(tank,enamel,0,0,0,tw+.13,.18,td+.14,.055)
  box(tank,resin,0,th/2,0,tw,th,td,.045).renderOrder=3
  for(const x of [-tw/2,tw/2])for(const z of [-td/2,td/2])box(tank,edge,x,th/2,z,.075,th,.075,.02)
  for(const y of [.11,th-.06]){
    for(const x of [-tw/2,tw/2])box(tank,edge,x,y,0,.08,.09,td)
    for(const z of [-td/2,td/2])box(tank,edge,0,y,z,tw,.09,.075)
  }
  box(tank,resin,0,th+.02,0,tw+.14,.095,td+.14,.028)
  for(const x of [-1.42,1.42])for(const z of [-1.1,1.1])screw(tank,x,th+.07,z)
  const water=group(tank,0,.1,0)
  const liquid=mat(0x0798d6,.1,.18,{transparent:true,opacity:.57,depthWrite:false,side:T.DoubleSide})
  box(water,liquid,0,.5,0,2.96,1,2.39,.018).renderOrder=1
  const plane=new T.PlaneGeometry(2.96,2.39,96,64)
  const v=plane.attributes.position
  for(let i=0;i<v.count;i++)v.setZ(i,.006*(Math.sin(v.getX(i)*23+v.getY(i)*9)+Math.cos(v.getY(i)*17)+Math.sin(i*17.1)))
  plane.computeVertexNormals()
  const surface=mesh(water,plane,mat(0x52cfff,.32,.16,{transparent:true,opacity:.81,side:T.DoubleSide}),0,1,0)
  surface.rotation.x=-pi/2;surface.renderOrder=2
  for(let i=0;i<21;i++){
    const w=i%5===0?.24:.12
    box(tank,white,1.4-w/2,.14+i*.124,1.239,w,.018,.015)
    if(i%5===0)label(tank,''+(5*i),1.02,.14+i*.124,1.248,.2,.123,'#132c49','#fff')
  }
  label(tank,'HICORE   /   WATER',-.25,.41,1.26,1.46,.232,'#fff','#133a63')
  // Stainless immersion probe, compression gland and lead.
  const temp=part(0,-3.95,2.15,-.14,[0,.44,.06])
  cyl(temp,steel,0,-.1,0,.08,1.98)
  cyl(temp,black,0,.71,0,.14,.43)
  cyl(temp,brass,0,.865,0,.193,.135,'y',6)
  cyl(temp,rubber,0,1,0,.115,.22)
  for(let i=0;i<4;i++)cyl(temp,graphite,0,.965+i*.04,0,.125,.015)
  cyl(temp,red,0,.5,0,.099,.12)
  line(temp,rubber,[[0,1.1,0],[0,1.34,-.1],[.08,1.43,-.36],[.27,1.39,-.56]],.044)
  line(frame,rubber,[[-3.68,3.54,-.7],[-3.29,3.34,-1.2],[-2.99,2.95,-2.23],[-2.51,.35,-2.27],[.9,.16,-2.33],[2,.6,-1.85]],.044)
  // HC-SR04 facing into the reservoir.
  const level=part(1,-2.43,3.12,-.78,[0,.11,.04])
  box(level,blue,0,0,0,1.22,.065,.62,.024)
  for(const x of [-.305,.305]){
    cyl(level,alu,x,-.22,0,.25,.39)
    cyl(level,black,x,-.42,0,.205,.02)
    for(let a=-3;a<=3;a++)box(level,steel,x+a*.047,-.434,0,.012,.009,.27)
  }
  for(const x of [-.5,.5])for(const z of [-.22,.22]){
    cyl(level,brass,x,-.09,z,.045,.16);screw(level,x,.044,z,'y',.04)
  }
  for(let i=0;i<3;i++)box(level,black,-.38+i*.355,.06,-.045,.25,.06,.145)
  label(level,'HC-SR04',0,.039,.208,.62,.12,'#fff',null,true)
  for(let i=0;i<4;i++){
    const x=-2.58+i*.09
    box(level,brass,x+2.43,.115,-.27,.04,.2,.04)
    line(frame,[red,rubber,yellow,green][i],[[x,3.31,-1.05],[x+.23,3.34,-1.3],[x+1,3.15,-1.76],[x+1.4,.7,-1.9],[.71,.13,-2.01+.06*i],[1.84,.76,-1.4]],.018)
  }
  // Pump casing, cooling fins, motor end cap and mounting feet.
  const pump=group(frame,-3.11,.65,1.65)
  shadow(-3.1,1.65,3.65,1.65)
  box(pump,black,0,-.56,0,2.06,.17,1.19,.048)
  for(const x of [-.86,.86])for(const z of [-.48,.48])screw(pump,x,-.46,z)
  cyl(pump,black,-.18,0,0,.49,1.39,'x')
  for(let j=0;j<22;j++){
    const a=pi*j/11
    box(pump,graphite,-.18,.48*Math.cos(a),.48*Math.sin(a),1.17,.09,.047,.014).rotation.x=a
  }
  for(const x of [-.89,.48,.94])cyl(pump,graphite,x,0,0,.535,.09,'x')
  cyl(pump,black,-1,0,0,.427,.19,'x')
  cyl(pump,enamel,.72,0,0,.53,.39,'x')
  cyl(pump,alu,1,0,0,.32,.1,'x')
  cyl(pump,brass,1.06,0,0,.23,.16,'x',6)
  for(let i=0;i<8;i++)cyl(pump,alu,1.002,.43*Math.sin(pi*i/4),.43*Math.cos(pi*i/4),.044,.045,'x',6)
  box(pump,blue,-.18,.03,.52,1,.39,.06,.02)
  label(pump,'DC  12V',-.18,.035,.555,.82,.22)
  const vib=part(2,-3.28,1.29,1.65,[0,.27,0])
  box(vib,alu,0,-.045,0,.67,.11,.46,.022)
  cyl(vib,brass,0,.07,0,.199,.16,'y',6)
  cyl(vib,steel,0,.24,0,.157,.23)
  cyl(vib,blue,0,.33,0,.17,.105)
  cyl(vib,rubber,0,.43,0,.091,.14)
  for(const x of [-.27,.27])screw(vib,x,.022,0)
  line(frame,black,[[-3.28,1.785,1.65],[-3.19,1.89,1.4],[-2.51,1.65,.95],[-2.12,.17,.81],[.9,.07,.6],[2.5,.19,-.5]],.027)
  // Flow meter with a radial pickup and threaded hose couplings.
  const flow=part(3,-.69,.65,1.65,[0,.52,.0])
  shadow(-.69,1.65,1.5,1.1)
  cyl(flow,brass,0,0,0,.235,1.07,'x')
  cyl(flow,gold,0,.055,0,.379,.45,'y',8)
  cyl(flow,graphite,0,.32,0,.394,.14)
  cyl(flow,black,0,.448,0,.324,.165)
  cyl(flow,blue,0,.536,0,.28,.025)
  label(flow,'YF-S201',0,.554,0,.445,.105,'white',null,true)
  for(let i=0;i<4;i++)screw(flow,.33*Math.cos(i*pi/2),.398,.33*Math.sin(i*pi/2),'y',.037)
  box(flow,black,0,-.38,0,.2,.5,.3)
  box(flow,black,0,-.59,0,.66,.084,.56,.03)
  for(const x of [-.44,.44])cyl(flow,brass,x,0,0,.285,.18,'x',6)
  // Optical test cell: emitter and receiver on opposite faces.
  const optic=part(4,1.44,.65,1.65,[0,.52,.04])
  shadow(1.44,1.65,1.85,1.52)
  box(optic,brass,0,0,0,1.04,.83,.845,.074)
  for(const x of [-.394,.394])for(const y of [-.286,.286])screw(optic,x,y,.434,'z',.04)
  for(const x of [-.596,.596])cyl(optic,graphite,x,0,0,.278,.175,'x',6)
  box(optic,black,0,-.524,0,.88,.198,.75,.035)
  box(optic,sapphire,0,.539,0,.73,.299,.62,.06)
  box(optic,cyan,0,.544,0,.746,.039,.634,.01)
  cyl(optic,graphite,0,0,.442,.231,.08,'z')
  cyl(optic,steel,0,0,.49,.192,.038,'z')
  cyl(optic,cyan,0,0,.514,.154,.028,'z')
  label(optic,'OPTICAL',0,.698,0,.64,.15,'#fff',null,true)
  for(const x of [-.69,1.44])for(let i=0;i<3;i++)line(frame,[rubber,red,yellow][i],[[x+.041*i,x<0?1.08:1.21,1.45],[x+.06*i,1.28,1.2],[x+.12*i,.29,.63],[x+.44,.09,.24-.06*i],[2.24,.12,.2-.067*i],[2.31+i*.06,.12,-.35],[2.27+i*.06,.3,-.88]],.019)
  // Transparent hoses and retaining clips.
  const tubing=mat(0xccedff,.09,.15,{transparent:true,opacity:.44,depthWrite:false,side:T.DoubleSide})
  const core=mat(0x148ed6,.22,.17,{transparent:true,opacity:.67,depthWrite:false})
  function hose(pts){
    const shell=line(frame,tubing,pts,.132,true)
    shell.renderOrder=4
    line(frame,core,pts,.086,true).renderOrder=2
    const path=shell.geometry.parameters.path
    const n=Math.max(1,Math.floor(path.getLength()/1.28))
    const arrows=[]
    for(let i=0;i<n;i++){
      const a=group(frame)
      cyl(a,sapphire,0,0,0,.17,.21,'y',24,.025).rotation.z=pi
      a.children[0].castShadow=false
      arrows.push(a)
    }
    hoses.push({path,arrows})
    for(const u of [.037,.963]){
      const collar=group(frame)
      collar.position.copy(path.getPointAt(u))
      collar.quaternion.setFromUnitVectors(V(0,1,0),path.getTangentAt(u))
      cyl(collar,steel,0,0,0,.163,.125)
      box(collar,graphite,.155,0,0,.082,.12,.12,.012)
    }
  }
  cyl(frame,graphite,-2.39,.65,.42,.24,.14,'z',6)
  cyl(frame,alu,-2.39,.65,.55,.174,.2,'z')
  hose([[-2.39,.65,.605],[-2.39,.65,.89],[-2.39,.65,1.23]])
  hose([[-2.02,.65,1.65],[-1.23,.65,1.65]])
  hose([[-.16,.65,1.65],[.783,.65,1.65]])
  cyl(frame,graphite,-1.56,2.45,-.51,.207,.16,'x',6)
  cyl(frame,steel,-1.41,2.45,-.51,.163,.244,'x')
  hose([[2.1,.65,1.65],[2.47,.65,1.65],[2.65,.65,1.48],[2.65,.65,.9],[2.4,.65,.54],[1.15,.65,.41],[.91,.72,.16],[.83,.98,-.43],[.83,2.01,-.51],[.7,2.33,-.51],[.4,2.45,-.51],[-1.33,2.45,-.51]])
  const pod=group(frame,3.89,.339,1.38)
  shadow(3.9,1.4,2.7,1.95)
  box(pod,graphite,0,0,0,2.01,.66,1.45,.102)
  box(pod,alu,0,.32,0,2,.095,1.41,.043)
  label(pod,'PRESSURE    /    SIM',0,.012,.734,1.62,.25)
  for(let i=0;i<2;i++){
    const x=i===0?-.48:.48
    const knob=part(i+5,3.89+x,.97,1.38,[0,.27,0])
    cyl(knob,brass,0,-.19,0,.206,.14,'y',6)
    cyl(knob,steel,0,-.1,0,.119,.19)
    cyl(knob,black,0,.075,0,.286,.34)
    for(let k=0;k<24;k++){
      const a=k*pi/12
      cyl(knob,graphite,.285*Math.sin(a),.066,.285*Math.cos(a),.018,.31,'y',16)
    }
    cyl(knob,i?blue:yellow,0,.247,0,.23,.025)
    box(knob,white,0,.264,-.135,.041,.01,.2)
    rotors.push(knob)
    for(let j=-6;j<=6;j++){
      const a=j*pi/8
      box(pod,black,x+.38*Math.sin(a),.373,-.38*Math.cos(a),.023,.01,.07).rotation.y=-a
    }
    label(pod,i?'A2   PUMP':'A1   FILTER',x,.38,.515,.81,.173,'#0b1d32',null,true)
  }
  // Electronics enclosure with UNO, CAN shield, edge module and cable harness.
  const box1=group(frame,3.07,.08,-1.39)
  shadow(3.07,-1.32,4.62,2.77)
  box(box1,white,0,1.6,-.25,3.85,3.19,.52,.155)
  box(box1,graphite,0,1.74,.004,3.44,2.46,.084,.071)
  for(const x of [-1.82,1.82])box(box1,white,x,1.66,.292,.166,2.89,.65,.068)
  box(box1,white,0,3.081,.283,3.79,.198,.69,.08)
  box(box1,white,0,.29,.269,3.82,.565,.81,.085)
  for(const x of [-1.81,1.81])for(const y of [.455,3.038])screw(box1,x,y,.648,'z',.068)
  label(box1,'HICORE',0,.285,.682,1.85,.395,'#15345b')
  for(const [x,w,col] of [[-.75,1.49,blue],[.897,1.012,black]]){
    const pcb=group(box1,x,1.81,.204)
    for(const sign of [-1,1])for(const side of [-1,1]){
      const sx=side*(w/2-.096),sy=sign*.809
      cyl(pcb,brass,sx,sy,-.095,.061,.18,'z')
      screw(pcb,sx,sy,.052,'z',.044)
    }
    box(pcb,col,0,0,0,w,1.835,.075,.041)
    for(const sign of [-1,1]){
      const xpos=(w/2-.112)*sign
      box(pcb,rubber,xpos,0,.083,.129,1.406,.13,.012)
      for(let i=0;i<15;i++)box(pcb,gold,xpos,-.639+i*.091,.158,.046,.041,.033)
    }
    if(x<0){
      box(pcb,alu,-.263,.765,.128,.415,.405,.22,.02)
      cyl(pcb,rubber,.32,.776,.134,.125,.346)
      box(pcb,black,.048,.22,.086,.38,.561,.108,.018)
      for(let i=0;i<7;i++)for(const side of [-1,1])box(pcb,alu,.048+.207*side,.455-i*.08,.072,.07,.04,.053)
      box(pcb,enamel,0,-.49,.19,1.064,.557,.1,.018)
      box(pcb,green,-.3,-.52,.309,.36,.294,.207,.02)
      for(const u of [-.39,-.21])screw(pcb,u,-.5,.417,'z',.055)
      label(pcb,'UNO   /   CAN',.047,-.155,.15,.84,.189)
      label(pcb,'MCP2515',.186,-.512,.246,.51,.138)
    } else {
      box(pcb,alu,0,.204,.083,.59,.695,.086,.025)
      label(pcb,'ESP32',0,.239,.137,.479,.186,'#142430')
      for(let i=0;i<4;i++)box(pcb,gold,0,.61+i*.056,.045,.44,.025,.019)
      box(pcb,alu,0,-.81,.076,.29,.26,.164,.021)
      box(pcb,black,0,-.406,.081,.21,.21,.066)
    }
    for(let i=0;i<5;i++)box(pcb,i===0?green:i===4?red:alu,x<0?-.364:.19,-.04-.087*i,.069,.063,.04,.047)
  }
  for(let i=0;i<5;i++){
    const m=[red,yellow,wireBlue,green,black][i]
    line(box1,m,[[-1.34,1.56+.08*i,.37],[-1.62+.047*i,1.41,.322],[-1.58+.062*i,.745+.06*i,.23],[-.26,.66+.057*i,.189],[.441,1.17+.084*i,.233],[.492,1.35+.079*i,.37]],.024)
    line(box1,m,[[-1.012,2.18+.056*i,.328],[-1.19,2.724+.049*i,.246],[-.471,2.752+.047*i,.172],[.325,2.66+.061*i,.163],[.51,2.46-.07*i,.37]],.022)
  }
  for(let i=0;i<3;i++)line(frame,[rubber,red,wireBlue][i],[[3.39+i*.4,.41,.78],[3.38+i*.4,.38,.362],[3.42+i*.4,.14,.1],[3.4+i*.4,.14,-.88]],.039)
  // Instrument indicators respond only to a valid sample. Light intensity is illustrative.
  const indicator=()=>new T.MeshStandardMaterial({color:0x18283a,metalness:.25,roughness:.22})
  const heat=indicator(),motion=indicator(),optical=indicator(),power=indicator()
  for(const [p,m,y,r] of [[temp,heat,.68,.152],[vib,motion,.315,.176],[flow,power,.44,.334]]){
    cyl(p,m,0,y,0,r,.056)
  }
  cyl(optic,optical,0,0,.535,.127,.024,'z')
  const dial=group(flow,0,.556,0)
  for(let k=0;k<12;k++){
    const a=k*pi/6
    box(dial,white,.243*Math.cos(a),0,.243*Math.sin(a),.047,.009,.014).rotation.y=-a
  }
  box(dial,power,0,.003,-.238,.042,.014,.074)
  // A translucent graduated sight glass, with the same level as the main tank.
  const sight=group(tank,-1.3,.11,1.253)
  box(sight,enamel,0,1.265,0,.18,2.59,.04,.02)
  const gauge=box(sight,mat(0x44d9ff,.18,.16),0,0,.03,.104,1,.03)
  for(let n=0;n<=10;n++)box(sight,white,.046,n*.25,.055,n%5?.065:.11,.015,.01)
  const up=V(0,1,0)
  let distance=0,speed=0,lastNode,targets=[],now=[],advancing=false
  function circulate(delta){
    distance+=delta*speed
    dial.rotation.y=-distance*1.65
    // A small surface ripple follows measured circulation, frozen at standstill.
    for(let i=0;i<v.count;i++){
      const x=v.getX(i),y=v.getY(i)
      v.setZ(i,.006*(Math.sin(x*19+y*6-distance*4)+Math.cos(y*16+distance*3)+Math.sin(8*x+12*y-distance*2)))
    }
    v.needsUpdate=true;plane.computeVertexNormals()
    for(const {path,arrows} of hoses){
      arrows.forEach((arrow,i)=>{
        const t=(distance/path.getLength()+(i+.5)/arrows.length)%1
        arrow.position.copy(path.getPointAt(t))
        arrow.quaternion.setFromUnitVectors(up,path.getTangentAt(t))
      })
    }
  }
  circulate(0)
  function lamp(m,colour,brightness){
    m.color.set(brightness==null?0x203344:colour)
    m.emissive.set(colour);m.emissiveIntensity=brightness??0
  }
  function step(delta,move,still){
    if(advancing){
      advancing=false
      const blend=still?1:1-Math.exp(-delta*6)
      targets.forEach((value,i)=>{
        if(value==null||now[i]==null||Math.abs(value-now[i])<.001)now[i]=value
        else{now[i]+=(value-now[i])*blend;advancing=true}
      })
      const [temp,fill,vib,flow,oil]=now
      water.visible=gauge.visible=Number.isFinite(fill)&&fill>0
      gauge.scale.y=water.scale.y=2.53*Math.max(.001,Math.min(1,(fill||0)/100))
      gauge.position.y=gauge.scale.y/2
      lamp(heat,0xff8727,temp==null?null:Math.max(0,temp/100))
      lamp(motion,0x22bfff,vib==null?null:Math.min(1,vib/5))
      lamp(optical,0x13e8d5,oil==null?null:T.MathUtils.clamp((25-oil)/10,.04,1))
      speed=move?Math.min(1.55,.28+flow/360):0
      lamp(power,0x18ceff,move ? .78 : null)
      rotors.forEach((knob,i)=>{
        const value=now[i+5],max=i?400:6
        knob.rotation.y=value==null?0:(.5-Math.max(0,Math.min(1,value/max)))*pi*1.5
      })
    }
    if(move&&!still)circulate(delta)
    return advancing
  }
  function read(values,node){
    targets=values
    if(lastNode!==node){now=values.slice();lastNode=node;distance=0;circulate(0)}
    advancing=true
  }
  return {frame,parts,points,read,step}
}
