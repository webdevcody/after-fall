import { Vector3, Quaternion, MathUtils } from 'three'

// Local target choreography shared by live IK and the stored animation
// exporter. Distances are metres in the +Z bind frame. The room supplies
// root travel, including the ballistic arc and the shove's backward slide.
const {PI,sin,cos,min,max,sqrt}=Math
const {smoothstep}=MathUtils
const tau=2*PI
export const leapClips={climb:2.5,watch:2.35,pounce:1.74,land:1.18,pin:1.15,shove:.97}

// Each pose is [pelvis xyz, spine lean, twist, eye pitch, head turn,
// left/right ankle xyz + boot pitch, left/right wrist xyz + grasp pitch].
const perch=[
  .028,.498,-.157,.78,.105,.37,-.064,
  .22,.104,.071,0, -.258,.106,-.188,0,
  .31,.51,.4,-.89, -.365,.344,.212,-1.08
]
const coil=[
  -.025,.423,-.202,.981,-.12,.23,.085,
  .22,.104,.071,0, -.258,.106,-.188,0,
  .396,.39,.081,-1.13, -.301,.19,.22,-.85
]
const strike=[
  .02,.691,-.149,.811,.115,.197,-.084,
  .23,.125,.058,.12, -.202,.212,-.345,.716,
  .309,.696,.68,-.42, -.249,.823,.66,-.33
]
const press=[
  .022,.389,-.131,1.177,-.046,.512,.065,
  .292,.207,-.335,.99, -.276,.21,-.484,1.036,
  .314,.228,.606,-.474, -.353,.279,.536,-.689
]
const risen=[
  .019,.868,-.075,.401,-.088,.064,.087,
  .183,.104,.103,0, -.2,.104,-.113,0,
  .332,.882,.25,-.85, -.381,.96,.38,-.702
]
const launch=[
  .014,.792,-.102,.628,.11,.14,-.09,
  .219,.104,.058,0, -.255,.152,-.2,.317,
  .52,1.09,.563,.12, -.382,.93,.586,.24
]
const soar=[
  -.03,.679,-.126,.944,-.11,.297,.048,
  .296,.328,-.45,1.1, -.205,.419,-.734,1.24,
  .52,.908,.709,-.418, -.462,1.05,.682,-.37
]
const brace=[
  .053,.382,-.134,1.16,.164,.623,.038,
  .231,.104,.04,0, -.219,.189,-.411,.815,
  .34,.182,.497,-.52, -.393,.247,.373,-.982
]
const flung=[
  -.01,.755,-.129,-.183,.097,-.199,.159,
  .2,.104,.072,0, -.209,.162,-.352,.436,
  .62,1.24,.197,.268, -.571,1.287,.294,.437
]
const pull=[
  .022,.526,-.062,.679,.081,-.201,-.022,
  .233,.503,.228,-.68, -.238,.135,.253,-.704,
  .268,.901,.396,-.045, -.242,.887,.405,.052
]
const reach=[
  .015,.838,-.104,.26,.033,-.38,.045,
  .207,.104,.069,0, -.212,.267,.206,-.472,
  .296,1.344,.38,.84, -.31,1.205,.407,.48
]
const vault=[
  -.044,.346,.023,.942,-.132,.272,.22,
  .28,.165,.25,-.041, -.266,.077,-.087,.631,
  .373,.216,.427,-.51, -.33,.243,.414,-.368
]
const poleUp=new Vector3(0,0,1)
const poleDown=new Vector3(0,-1,0)

function chain(upper,lower,end,ref) {
  const a=lower.position.length(),b=end.position.length()
  const top=new Quaternion(),bottom=new Quaternion(),q=new Quaternion()
  const offsetA=new Quaternion().setFromUnitVectors(lower.position.clone().normalize(),ref)
  const offsetB=new Quaternion().setFromUnitVectors(end.position.clone().normalize(),ref)
  const start=new Vector3(),axis=new Vector3(),bend=new Vector3(),target=new Vector3()
  return (p,parent,x,y,z,bx,by,bz,tip)=>{
    start.copy(upper.position).applyQuaternion(parent).add(p)
    axis.set(x,y,z).sub(start)
    // Ease into full extension to avoid the elbow popping straight as
    // the next wall hold or the landing point enters reaching distance.
    const distance=max(axis.length(),Math.abs(a-b)+.008)
    const soft=ref===poleUp?.087:.022
    const limit=a+b-.002-soft
    const d=distance<limit?distance:limit+soft*(1-Math.exp((limit-distance)/soft))
    axis.normalize()
    bend.set(bx,by,bz)
    bend.addScaledVector(axis,-axis.dot(bend)).normalize()
    const along=(a*a-b*b+d*d)/(2*d)
    const height=sqrt(max(0,a*a-along*along))
    target.copy(axis).multiplyScalar(along).addScaledVector(bend,height).normalize()
    top.setFromUnitVectors(ref,target).multiply(offsetA)
    target.copy(axis).multiplyScalar(d-along).addScaledVector(bend,-height).normalize()
    bottom.setFromUnitVectors(ref,target).multiply(offsetB)
    upper.quaternion.copy(q.copy(parent).invert()).multiply(top)
    lower.quaternion.copy(top).invert().multiply(bottom)
    end.quaternion.copy(bottom).invert().multiply(tip)
  }
}

export function leaperMotion(actor,bones) {
  const {Pelvis,Spine,Chest,Neck,Head,Jaw}=bones
  const limbs=['L','R'].map(k=>({
    leg:chain(bones['Thigh'+k],bones['Shin'+k],bones['Foot'+k],poleDown),
    arm:chain(bones['UpperArm'+k],bones['LowerArm'+k],bones['Hand'+k],poleUp),
    fingers:bones['Fingers'+k],
    hand:new Quaternion().setFromUnitVectors(bones['Fingers'+k].position.clone().normalize(),poleUp)
  }))
  const g=new Float64Array(perch.length)
  const q=new Quaternion(),end=new Quaternion(),pitch=new Quaternion(),chestPoint=new Vector3(),offset=new Vector3()
  const blend=(a,b,t,from,to)=>{
    const u=smoothstep(t,from,to)
    for(let i=0;i<g.length;i++)g[i]=a[i]+(b[i]-a[i])*u
  }
  function climb(t) {
    // Three alternating pulls on the facade. During the final pull both
    // hands hook the lip, the lead knee comes over, then the rear foot.
    const phase=MathUtils.clamp((t-.05)/.6,0,1)*3*tau
    const load=sin(phase)
    g.set([.038*load,.719+.032*cos(phase*2),-.061,.245,-.178*load,-.47,.092*load])
    for(let i=0;i<2;i++){
      const s=i?-1:1
      const reach=sin(phase+.18)*s,forward=s*cos(phase+.18)
      g.set([s*(.245+.041*reach),.382-.256*reach,.263+.053*forward,-.72],7+4*i)
      g.set([s*(.26-.032*reach),1.308+.283*reach,.394-.066*forward,.92],15+4*i)
    }
    if(t<.093)blend(reach,g,t,0,.093)
    if(t>.543){
      const u=smoothstep(t,.543,.65)
      for(let i=0;i<15;i++)g[i]+=(pull[i]-g[i])*u*.47
      for(let i=15;i<23;i++)g[i]+=((i===16||i===20?1.394:pull[i])-g[i])*u
    }
    if(t>.65){
      blend(g,pull,t,.65,.749)
      if(t>.749)blend(pull,vault,t,.749,.869)
      if(t>.869)blend(vault,perch,t,.869,1)
    }
  }
  return ()=>{
    if(actor.role!=='leaper'||actor.crawling||actor.hp<=0)return false
    const {action,elapsed:t}=actor
    let bite=0,spread=0
    if(action==='climb') {
      climb(t/leapClips.climb)
      spread=1-smoothstep(t,1.94,2.396)
    } else if(action==='watch'){
      const phase=t/leapClips.watch*tau
      g.set(perch)
      g[0]+=.023*sin(phase)
      g[1]+=.017*sin(phase*2)
      g[3]+=.047*sin(phase*2)
      g[6]+=.23*sin(phase)+.058*sin(phase*3)
      g[16]+=.027*sin(phase*2)
    } else if(action==='pounce'){
      if(t<.594)blend(perch,coil,t,0,.58)
      else if(t<.795)blend(coil,launch,t,.594,.795)
      else if(t<1.173)blend(launch,soar,t,.795,1.173)
      else blend(soar,strike,t,1.173,1.74)
    } else if(action==='pin'){
      const phase=t/leapClips.pin*tau
      bite=((1+cos(phase-.85*tau))*.5)**9
      g.set(press)
      g[0]+=.021*sin(phase)
      g[1]+=.017*sin(phase)-.052*bite
      g[2]+=.038*bite
      g[3]+=.05*bite
      g[4]+=.072*sin(phase)
      g[5]+=.147*bite
      g[6]-=.118*sin(phase)
      // A fresh impact compresses into the looping struggle. Stored clips
      // blend across the same interval in the native motion player.
      if(!actor.bakingLoop&&t<.125)blend(strike,g,t,0,.125)
    } else if(action==='land'){
      if(t<.18)blend(strike,brace,t,0,.18)
      else if(t<.59)blend(brace,perch,t,.18,.59)
      else blend(perch,risen,t,.59,1.18)
    } else if(action==='shove'){
      if(t<.238)blend(press,flung,t,0,.238)
      else blend(flung,risen,t,.238,.918)
    } else return false
    const lean=g[3],twist=g[4]
    Pelvis.position.fromArray(g)
    Pelvis.rotation.set(.47*lean,-.29*twist,-g[0]*.6)
    Spine.rotation.set(.42*lean,.65*twist,g[0]*.74)
    Chest.rotation.set(.11*lean,.64*twist,g[0]*1.32)
    Neck.rotation.set((g[5]-lean)*.57,-.27*twist,-.068)
    Head.rotation.set((g[5]-lean)*.43,g[6]-.73*twist,.15)
    Jaw.rotation.x=.19+.284*bite
    q.copy(Pelvis.quaternion)
    chestPoint.copy(Spine.position).applyQuaternion(q).add(Pelvis.position)
    q.multiply(Spine.quaternion)
    chestPoint.add(offset.copy(Chest.position).applyQuaternion(q))
    q.multiply(Chest.quaternion)
    for(let i=0;i<2;i++){
      const {arm,leg,hand,fingers}=limbs[i],s=i?-1:1
      const f=7+i*4,h=15+i*4
      end.setFromAxisAngle(poleDown,-s*.17)
      end.multiply(pitch.setFromAxisAngle(offset.set(1,0,0),g[f+3]))
      leg(Pelvis.position,Pelvis.quaternion,g[f],g[f+1],g[f+2],s*(.46+spread*.84),0,1-.63*spread,end)
      offset.set(-s*.29,sin(g[h+3]),cos(g[h+3])).normalize()
      end.setFromUnitVectors(poleUp,offset).multiply(hand)
      arm(chestPoint,q,g[h],g[h+1],g[h+2],s*.813,-.38,-.823,end)
      fingers.rotation.set(.252+.39*bite,0,-s*.23)
    }
    return true
  }
}
