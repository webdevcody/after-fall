// Camera-space animation shared by the live procedural hands and Spawn's
// static attachments. Positions in centimeters, rotations in radians.
// Non-uniform cubic Hermite curves keep velocity continuous through each
// beat and avoid overshooting a planted wrist when its direction reverses.
const {sin,cos,PI,exp}=Math
const clip=x=>Math.max(0,Math.min(1,x))
function ease(t,a,b){
  const x=clip((t-a)/(b-a))
  return x*x*(3-2*x)
}
function track(keys){
  const velocity=keys.map((row,i)=>row.map((value,j)=>{
    if(!i||i===keys.length-1)return 0
    const prev=keys[i-1],next=keys[i+1]
    const a=(value-prev[j])/(row[0]-prev[0])
    const b=(next[j]-value)/(next[0]-row[0])
    return a*b>0?2*a*b/(a+b):0
  }))
  return (time,out)=>{
    let i=0
    while(i<keys.length-2&&time>keys[i+1][0])i++
    const a=keys[i],b=keys[i+1],span=b[0]-a[0]
    const t=clip((time-a[0])/span),w=t*t*(3-2*t)
    for(let j=1;j<a.length;j++){
      out[j-1]=a[j]+(b[j]-a[j])*w+
        span*t*(1-t)*((1-t)*velocity[i][j]-t*velocity[i+1][j])
    }
  }
}

const rest=[19.4,-18.85,-45.1,-.49,-.21,.58]
const loose=[-15.83,-21.93,-42.3,.15,-.39,-.44]
// A point on the visible face passes through the screen center on the
// gameplay contact frame, including the alternate and heavy animations.
function center(roll,pitch,twist,z,d){
  const reach=d*cos(pitch)
  return [.19,reach*sin(roll),-reach*cos(roll),z,pitch,twist,roll]
}
function take(...poses){return track([[0,...rest],...poses,[.62,...rest]])}
function counter(...poses){return track([[0,...loose],...poses,[.62,...loose]])}

// Time, palm xyz, then pitch, twist and roll. The support side moves on
// a different clock so the body unwinds before the hand settles.
const right=[
  take(
    [.065,27.7,-12.1,-38.3,-.32,-.32,.15],
    [.102,27.4,-6.7,-41.2,-.36,-.27,-.06],
    [.144,22,-3.1,-49.9,-.43,-.12,.43],
    center(1.29,-.43,.11,-55.6,17.9),
    [.235,.7,-8.74,-53.5,-.34,-.31,1.76],
    [.297,-9.4,-9.7,-45.2,-.29,-.42,1.86],
    [.36,-6.67,-11.83,-42.87,-.38,-.41,1.79],
    [.457,6.37,-19.8,-39.7,-.54,-.19,1.27],
    [.556,20.8,-18.66,-43.94,-.46,-.23,.51]),
  take(
    [.049,11.1,-15.8,-39.62,-.5,-.29,1.04],
    [.102,-4.33,-10.42,-40.33,-.42,-.19,1.37],
    [.138,-9.65,-8.13,-45.23,-.37,-.13,.89],
    center(-.31,-.39,.13,-54.51,16.45),
    [.229,11.89,-12.7,-52.92,-.32,.19,-.65],
    [.274,24.2,-9.48,-45.15,-.38,-.06,-.4],
    [.338,26.87,-10.2,-39.77,-.45,-.28,-.13],
    [.423,22.72,-16.22,-40.84,-.53,-.35,.23],
    [.528,17.98,-21.17,-44.44,-.59,-.17,.73]),
  take(
    [.056,23.96,-11.5,-38.74,-.32,-.42,.33],
    [.115,21.61,-1.83,-41.15,-.44,-.21,.57],
    [.152,18,-4.12,-48.5,-.46,.02,.69],
    center(.82,-.51,.18,-56.15,17.22),
    [.25,4.28,-23.1,-52.82,-.55,.04,1.16],
    [.318,1.88,-25.9,-47.1,-.61,-.17,1.24],
    [.4,7.41,-23.76,-41.8,-.54,-.31,1.16],
    [.538,21.4,-17.57,-43.96,-.42,-.22,.46])
]
const left=[
  counter([.088,-13.77,-13.2,-47.11,.32,-.65,-.74],
    [.166,-19.1,-20.3,-42.37,.28,-.38,-.68],
    [.247,-25.4,-26.7,-35.57,.14,-.26,-.51],
    [.414,-22.5,-25.4,-36.2,.23,-.42,-.36],
    [.529,-15.76,-19.21,-42.8,.12,-.47,-.48]),
  counter([.091,-24.5,-23.4,-36.44,.19,-.22,-.52],
    [.15,-26.9,-25.3,-38.1,.15,-.24,-.37],
    [.261,-16.38,-13.24,-49.4,.32,-.62,-.83],
    [.36,-14.75,-15.82,-46.17,.19,-.5,-.58],
    [.51,-16.58,-22.03,-39.83,.11,-.34,-.39]),
  counter([.105,-13.5,-12.1,-47.54,.27,-.52,-.61],
    [.171,-17.04,-14.75,-43.71,.1,-.42,-.59],
    [.309,-21.53,-21.28,-39.18,.19,-.22,-.54],
    [.491,-16.14,-20.6,-41.72,.12,-.37,-.46])
]

export function knifePose(age,variant=0,hit=false,out={right:[],left:[]}){
  const t=.62*clip(age/.62)
  const impact=hit&&t>.19
  const since=t-.19
  // A short compression at contact, then a damped response. Recover the
  // lost animation time inside this action, never by changing the cooldown.
  const lag=impact?.028*ease(t,.19,.225)*(1-ease(t,.24,.455)):0
  const jolt=impact?sin(since*59)*exp(-since*24)*(1-ease(t,.3,.52)):0
  const v=variant%3
  const side=v===1?-1:1
  right[v](t-lag,out.right)
  left[v](t-lag*.46,out.left)
  out.right[2]+=4.6*jolt
  out.right[3]+=.19*jolt
  out.right[5]-=.22*jolt*side
  out.left[1]-=1.53*jolt
  out.drive=ease(t,0,.16)-ease(t,.273,.551)
  out.sway=side*(.55*ease(t,0,.086)-1.45*ease(t,.096,.227)+1.02*ease(t,.296,.495)-.12*ease(t,.495,.62))
  out.impact=impact?sin(PI*ease(t,.19,.297)):0
  out.travel=ease(t,.02,.165)-ease(t,.25,.45)
  return out
}
