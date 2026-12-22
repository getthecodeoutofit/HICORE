import * as T from './three/three.module.min.js'
import {makeRig} from './rig-model.js'

const V=(...v)=>new T.Vector3(...v)
const clamp=T.MathUtils.clamp
// Softbox reflections for the machined and acrylic surfaces.
function studio(renderer){
  const room=new T.Scene()
  room.background=new T.Color(0x596573)
  for(const [x,y,z,w,h,intensity] of [[0,6,1,12,4,4],[-6,1,0,1.8,8,3],[5,4,-3,3,9,6],[1,1,7,6,1.5,2]]){
    const tile=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(intensity,intensity,intensity)}))
    tile.position.set(x,y,z);tile.lookAt(0,0,0);room.add(tile)
  }
  const pm=new T.PMREMGenerator(renderer)
  const env=pm.fromScene(room,.04)
  room.children.forEach(a=>{a.geometry.dispose();a.material.dispose()});pm.dispose()
  return env
}
export function scene(canvas,pins,choose){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.04
  const camera=new T.PerspectiveCamera(31,1,.035,110),world=new T.Scene()
  const env=studio(renderer)
  world.environment=env.texture
  world.environmentIntensity=.78
  world.add(new T.HemisphereLight(0xe3f3ff,0xbca17c,.79))
  const sun=new T.DirectionalLight(0xfff4e1,2.35)
  sun.position.set(-4,9,5);sun.castShadow=true
  Object.assign(sun.shadow.camera,{top:7,bottom:-7,left:-7,right:7,near:.4,far:25})
  sun.shadow.mapSize.set(1536,1536);sun.shadow.normalBias=.012;sun.shadow.bias=-.00019;sun.shadow.radius=3
  const fill=new T.DirectionalLight(0xaddaff,1.25)
  fill.position.set(3,4,-5)
  world.add(sun,fill)
  const kit=makeRig(world)
  const highlight=new T.MeshBasicMaterial({color:0x0aafff,transparent:true,opacity:.16,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1})
  const glows=kit.parts.map(g=>{
    const mask=g.clone()
    mask.traverse(a=>{if(a.isMesh){a.material=highlight;a.castShadow=false;a.renderOrder=6}})
    mask.visible=false;world.add(mask);return mask
  })
  const defaults=V(0,1.04,0),aim=defaults.clone(),target=defaults.clone()
  const centers=kit.parts.map(g=>new T.Box3().setFromObject(g).getCenter(V()))
  const reduced=matchMedia('(prefers-reduced-motion:reduce)')
  const controller=new AbortController(),on=(el,event,fn)=>el.addEventListener(event,fn,{signal:controller.signal,passive:false})
  let width=0,height=0,focus=-1,hover=-1,isolated=false,running=false,dirty=true,disposed=false
  let yaw=-.106, pitch=.43, distance=0,az=yaw,el=pitch,goal=0,raf=0,previous=0
  function framing(){
    const aspect=camera.aspect
    if(focus<0)return Math.max(23.4/aspect,13.35)
    const span=[3.66,2.45,1.66,2.25,2.37,1.72,1.72][focus]
    return (isolated ? .85 : 1.18)*span*1.84/Math.min(1,aspect)
  }
  function draw(){dirty=true;if(!raf&&!disposed)raf=requestAnimationFrame(tick)}
  function resize(){
    width=canvas.clientWidth;height=canvas.clientHeight
    if(!width||!height)return
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.8,1900/width))
    renderer.setSize(width,height,false)
    camera.aspect=width/height;camera.updateProjectionMatrix()
    goal=framing();distance=goal
    renderer.shadowMap.needsUpdate=true;draw()
  }
  const observer=new ResizeObserver(resize);observer.observe(canvas);resize()
  function select(i,solo){
    focus=i;hover=-1;isolated=solo
    for(const child of kit.frame.children)child.visible=!solo||child===kit.parts[i]
    target.copy(i<0?defaults:centers[i])
    az=i<0?-.106:[-.38,.18,-.45,.39,.25,-.29,.29][i]
    az+=Math.round((yaw-az)/(2*Math.PI))*2*Math.PI
    el=i<0?.43:[.25,.79,.34,.58,.34,.85,.85][i]
    goal=framing()
    renderer.shadowMap.needsUpdate=true;draw()
  }
  function zoom(factor){
    goal=clamp(goal*factor,focus<0?6:1.4,Math.max(30,framing()*1.7));draw()
  }
  function orbit(dx,dy){
    az-=dx;el=clamp(el+dy,isolated?-1.55:-.24,1.55);draw()
  }
  const caster=new T.Raycaster()
  function hit(e){
    const r=canvas.getBoundingClientRect()
    caster.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/width-1,1-2*(e.clientY-r.top)/height),camera)
    const a=caster.intersectObjects(kit.parts.filter(g=>g.visible),true)[0]
    if(!a)return -1
    let g=a.object
    while(g.parent!==kit.frame)g=g.parent
    return g.userData.index
  }
  function setHover(value){if(hover!==value){hover=value;draw()}}
  const pointers=new Map(),gap=()=>{const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y)}
  let moved=false
  on(canvas,'pointerdown',e=>{
    if(e.button!==0)return
    canvas.setPointerCapture(e.pointerId);setHover(-1)
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,travel:0})
    moved=pointers.size>1
  })
  on(canvas,'pointermove',e=>{
    const p=pointers.get(e.pointerId)
    if(!p){
      if(e.pointerType==='mouse'){
        setHover(hit(e));canvas.style.cursor=hover<0?'grab':'pointer'
      }
      return
    }
    const prev=pointers.size===2?gap():0
    const x=e.clientX-p.x,y=e.clientY-p.y
    p.x=e.clientX;p.y=e.clientY;p.travel+=Math.hypot(x,y)
    if(p.travel>4)moved=true
    if(prev>0)zoom(prev/Math.max(1,gap()))
    else if(moved)orbit(x*.009,y*.009)
  })
  on(canvas,'pointerleave',()=>setHover(-1))
  on(canvas,'pointercancel',e=>pointers.delete(e.pointerId))
  on(canvas,'lostpointercapture',e=>pointers.delete(e.pointerId))
  on(canvas,'pointerup',e=>{
    if(!pointers.delete(e.pointerId)||moved||isolated)return
    const i=hit(e);if(i>=0)choose(i)
  })
  on(canvas,'wheel',e=>{e.preventDefault();zoom(Math.exp(clamp(e.deltaY*.0014,-.33,.33)))})
  on(canvas,'keydown',e=>{
    const action={ArrowLeft:()=>orbit(-.18,0),ArrowRight:()=>orbit(.18,0),ArrowUp:()=>orbit(0,.13),ArrowDown:()=>orbit(0,-.13),'+':()=>zoom(.8),'=':()=>zoom(.8),'-':()=>zoom(1.25),Escape:()=>choose(-1)}[e.key]
    if(action){e.preventDefault();action()}
  })
  on(reduced,'change',draw)
  // Markers follow the sensor, and separate when two controls project to the same position.
  function project(){
    const taken=[]
    pins.forEach((pin,i)=>{
      const point=kit.parts[i].localToWorld(kit.points[i].clone()).project(camera)
      pin.hidden=isolated||focus>=0&&focus!==i||Math.abs(point.x)>1||Math.abs(point.y)>1||Math.abs(point.z)>1
      if(pin.hidden)return
      const px=(1+point.x)*width/2,py=(1-point.y)*height/2
      const offset=width<530 && i>=5?(i===5?-7:7):0
      const x=clamp(px+offset,17,width-17)
      let y=clamp(py-(focus===i?48:width<530?24:34),19,height-22)
      if(x>width-150)y=Math.max(78,y)
      if(focus===i)y=clamp(y,50,height-48)
      const start=y
      for(let k=1;k<=14&&taken.some(a=>Math.hypot(x-a.x,y-a.y)<33);k++){
        y=clamp(start+(k%2?1:-1)*Math.ceil(k/2)*35,x>width-150?78:19,height-22)
      }
      pin.style.setProperty('--turn',Math.atan2(x-px,py-y)+'rad')
      pin.style.setProperty('--stem',Math.max(0,Math.hypot(x-px,y-py)-13)+'px')
      taken.push({x,y})
      pin.style.transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px) translate(-50%,-50%)'
    })
  }
  function tick(now){
    raf=0
    if(disposed||!width||!height||document.hidden)return
    const step=Math.min(.165,Math.max(.004,(now-previous)/1000))
    if(!dirty&&step<.03){raf=requestAnimationFrame(tick);return}
    previous=now;dirty=false
    const diff=Math.abs(goal-distance)+Math.abs(az-yaw)+Math.abs(el-pitch)+target.distanceTo(aim)
    const tween=!reduced.matches&&diff>.001
    const f=tween?1-Math.exp(-step*9):1
    yaw+=(az-yaw)*f;pitch+=(el-pitch)*f;distance+=(goal-distance)*f;aim.lerp(target,f)
    camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(distance).add(aim)
    camera.lookAt(aim);camera.updateMatrixWorld()
    const lit=isolated?-1:hover>=0?hover:focus
    highlight.opacity=reduced.matches ? .18 : .18+.095*Math.sin(now*.0046)
    glows.forEach((g,i)=>{g.visible=i===lit;g.rotation.copy(kit.parts[i].rotation)})
    const flowing=running&&!isolated&&!reduced.matches
    if(flowing)kit.circulate(step)
    project()
    renderer.render(world,camera)
    if(tween||flowing||lit>=0&&!reduced.matches)raf=requestAnimationFrame(tick)
  }
  on(document,'visibilitychange',draw)
  return {select,hover:setHover,zoom,
    read(values,flow){kit.read(values,flow);running=flow;draw()},
    dispose(){
      disposed=true;cancelAnimationFrame(raf);controller.abort();observer.disconnect()
      const resources=new Set()
      world.traverse(a=>{if(a.isMesh){resources.add(a.geometry);resources.add(a.material);if(a.material.map)resources.add(a.material.map)}})
      resources.forEach(r=>r.dispose());env.dispose();sun.shadow.dispose();renderer.dispose();renderer.forceContextLoss()
    }}
}
