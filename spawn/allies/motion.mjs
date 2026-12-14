// One hierarchy, shared by the skin writer and all baked animation takes.
import {Vector3, Quaternion, Euler} from 'three'
import {durations} from '../native/teammate.js'

const {sin,cos,PI,max,min,sqrt}=Math
const V=(...n)=>new Vector3(...n)
const Q=(x=0,y=0,z=0)=>new Quaternion().setFromEuler(new Euler(x,y,z,'YXZ'))
const bone={}
export const joints=[]
function joint(name,parent,origin){
  const index=joints.length
  const at=parent?origin.map((v,i)=>v-bone[parent].origin[i]):origin.slice()
  const b={name,at,origin,parent:parent?bone[parent].index:null,index,
    position:V(),rotation:Q(),world:Q(),rest:V(...at)}
  joints.push(b)
  bone[name]=b
}
joint('Pelvis',null,[0,.915,0])
joint('Spine','Pelvis',[0,1.069,0])
joint('Chest','Spine',[0,1.249,.004])
joint('Neck','Chest',[0,1.49,.021])
joint('Head','Neck',[0,1.58,.028])
for(const side of [-1,1]){
  const k=side>0?'L':'R'
  joint('UpperArm'+k,'Chest',[side*.222,1.404,0])
  joint('LowerArm'+k,'UpperArm'+k,[side*.256,1.114,0])
  joint('Hand'+k,'LowerArm'+k,[side*.265,.852,.018])
  joint('Thigh'+k,'Pelvis',[side*.105,.915,0])
  joint('Shin'+k,'Thigh'+k,[side*.105,.51,0])
  joint('Foot'+k,'Shin'+k,[side*.105,.104,0])
}

function turn(b,q,absolute=false){
  const parent=joints[b.parent]
  if(parent){
    b.position.copy(b.rest).applyQuaternion(parent.world).add(parent.position)
    b.rotation.copy(absolute?parent.world.clone().invert().multiply(q):q)
    b.world.copy(parent.world).multiply(b.rotation)
  }else{
    b.world.copy(q)
    b.rotation.copy(q)
  }
}

// Solve the two links in the bend plane, keeping the palm and boot
// rotations independent of the elbow and knee. All targets are actor-local.
function chain(a,b,c,target,pole,rotation){
  turn(a,Q())
  const path=target.sub(a.position), A=b.rest.length(), B=c.rest.length()
  const d=max(.04,min(A+B-.001,path.length()))
  path.normalize()
  const along=(A*A-B*B+d*d)/(2*d)
  const bend=pole.addScaledVector(path,-pole.dot(path)).normalize()
  const first=path.clone().multiplyScalar(along).addScaledVector(bend,sqrt(max(0,A*A-along*along)))
  const next=path.multiplyScalar(d).sub(first)
  turn(a,new Quaternion().setFromUnitVectors(b.rest.clone().normalize(),first.normalize()),true)
  turn(b,new Quaternion().setFromUnitVectors(c.rest.clone().normalize(),next.normalize()),true)
  turn(c,rotation||b.world.clone(),true)
}
function sample(name,t){
  const cycle=t*2*PI
  const down=name==='down',low=name==='low'||name==='sneak'||down
  const sprint=name==='run',air=name==='air',held=name==='trapped'
  const sidestep=name==='left'||name==='right'
  const moving=!!(['walk','run','back','sneak','left','right'].includes(name))
  const foot=moving?sin(cycle):0
  const swing=moving?cos(cycle):0
  const breathe=moving?0:sin(cycle)
  const pace=sprint?.377:low?.225:sidestep?.146:.305
  const recoil=name==='pulse'?sin(PI*t)*(1-t):0
  const swat=name==='sweep'?sin(PI*t)**2:0
  const press=name==='escape'?sin(PI*t)**2:0
  const work=name==='check'?sin(PI*t)**2:0
  const hips=down?.463:low?.593:sprint?.808:.889
  const y=hips+(moving?.02-.08*foot*foot:0)+breathe*.004
  bone.Pelvis.position.set(.026*swing,y,low?-.063:0)
  turn(bone.Pelvis,Q(0,-.106*foot,-.035*swing))
  turn(bone.Spine,Q((down?.58:low?.24:sprint?.233:.083)+.013*breathe-.1*held-.09*recoil, .147*foot,.02*swing))
  turn(bone.Chest,Q((down?.31:.029)+.05*swat-.19*held, .12*foot-.133+.48*swat,.05*swat))
  turn(bone.Neck,Q(-.089,-.078*foot,0))
  turn(bone.Head,Q((down?.38:sprint?-.14:low?-.18:.013)+work*.25,
    .116-.074*foot+.104*breathe,.031*breathe))
  for(const s of [-1,1]){
    const k=s>0?'L':'R'
    const rising=max(0,s*swing)
    const step=pace*foot*s
    const z=down?(s>0?.286:-.251):air?(s>0?.166:-.163):
      sidestep?.072*s:name==='back'?-step:moving?step:.069*s
    const x=s*.133+(sidestep?step*(name==='right'?-1:1):.009*foot)
    const ankle=.104+(air?(s>0?.254:.139):rising*rising*(sprint?.227:.12))
    chain(bone['Thigh'+k],bone['Shin'+k],bone['Foot'+k],
      V(x,ankle,z),V(.21*s,0,1),Q(.16*rising,.104*s,0))
    let palm=V(s*(sprint?.24:.243),1.016-.062*(s<0)+.012*breathe,
      .237-s*foot*(sprint?.149:.095))
    if(low)palm.y-=.264
    if(sprint)palm.y+=.133
    if(air)palm.set(s*.39,1.212,.252)
    const raised=name==='ready'||name==='pulse'||name==='check'
    if(raised)palm.set(s*.074,1.342-.098*recoil,.412-.127*recoil)
    if(name==='check'){
      palm.x+=s*work*.064
      palm.y-=work*(s>0?.292:.17)
      palm.z-=work*.119
    }
    if(held||name==='escape')palm.set(s*.162,1.399+.056*sin(cycle+2*s),.318+.295*press)
    if(name==='sweep'){
      palm.set(s*.222+(s<0?.376:0)*swat,1.105+(s<0?.37:.16)*swat,.23+(s<0?.289:.02)*swat)
    }
    if(down)palm.set(s*.233,.492,.371)
    chain(bone['UpperArm'+k],bone['LowerArm'+k],bone['Hand'+k],
      palm,V(.57*s,-.75,-1),null)
  }
}

export function clips(){
  return Object.entries(durations).map(([name,duration])=>{
    const count=max(13,Math.ceil(duration*18)+1)
    const times=new Float32Array(count)
    const tracks=[{joint:0,path:'translation',frames:new Float32Array(count*3)},
      ...joints.map(b=>({joint:b.index,path:'rotation',frames:new Float32Array(count*4)}))]
    for(let i=0;i<count;i++){
      const t=i/(count-1)
      times[i]=t*duration
      sample(name,t)
      bone.Pelvis.position.toArray(tracks[0].frames,i*3)
      for(const b of joints)b.rotation.toArray(tracks[b.index+1].frames,i*4)
    }
    return {name,tracks,times}
  })
}
