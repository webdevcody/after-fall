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

// Longer silhouettes use their own center pass, recovery, hand spacing
// and shoulder lag. The rig stays camera-relative in both renderers.
function crossing(at,d,pitch,roll,twist,z){
  const reach=d*cos(pitch)
  return [at,reach*sin(roll),-reach*cos(roll),z,pitch,twist,roll]
}
function swings(duration,ready){
  return (...poses)=>track([[0,...ready],...poses,[duration,...ready]])
}
const sweep=swings(.77,[21.4,-18.7,-45.9,-.97,-.39,.24])
const weight=swings(1.18,[26.6,-24.1,-45.8,-.68,.22,.274])
const sword=[
  sweep(
    [.082,26.9,-12.9,-37.1,-.68,-.54,-.14],
    [.149,30.3,-5.2,-40.1,-.73,-.27,-.37],
    [.196,26.2,-3.6,-47.3,-.89,.03,.31],
    crossing(.245,43.5,-1.02,1.18,.23,-52.9),
    [.307,-3.4,-8.4,-53.3,-.83,-.22,1.67],
    [.383,-14.1,-13.8,-39.4,-.65,-.64,2.23],
    [.465,-8.89,-18.62,-36.6,-.66,-.79,2.17],
    [.573,9.57,-23.8,-38.1,-.97,-.52,1.61],
    [.702,22.75,-18.3,-44.1,-1.03,-.31,.11]),
  sweep(
    [.076,12.1,-17.2,-39.91,-.87,-.6,1.08],
    [.137,-9.2,-12.3,-37.2,-.73,-.31,1.71],
    [.186,-17.2,-10.92,-42.31,-.92,-.11,1.2],
    crossing(.245,43.5,-1.05,-.42,.29,-52.2),
    [.305,21.41,-14.8,-48.36,-.89,.18,-.93],
    [.388,30.1,-8.67,-37.9,-.51,-.49,-.62],
    [.49,28.77,-13.7,-35.9,-.61,-.59,-.27],
    [.68,19.9,-21.31,-43.1,-1.04,-.35,.4]),
  sweep(
    [.091,28.96,-10.88,-40.16,-.73,-.5,.08],
    [.162,23.5,4.86,-43.2,-.48,-.29,.21],
    [.206,19.87,-1.29,-48.79,-.79,.07,.44],
    crossing(.245,43.5,-1.01,.61,.22,-53.47),
    [.315,3.68,-24.41,-50.73,-1.17,-.27,1.2],
    [.409,-2.46,-28.46,-42.09,-1.45,-.42,1.47],
    [.542,9.56,-24.3,-39.67,-1.39,-.31,.96],
    [.681,23.13,-17.63,-43.71,-.93,-.41,.13])
]
const sledge=[
  weight(
    [.105,25.46,-18.62,-42.11,-.64,.2,.33],
    [.258,23.63,-13.91,-45.45,-.5,.39,-.11],
    [.317,22.31,-9.67,-45.72,-.61,.48,.18],
    [.365,18.23,-3.44,-44.41,-.84,.31,.52],
    crossing(.41,46.7,-1.09,.65,.16,-50.4),
    [.502,5.38,-24.7,-50.71,-1.23,.02,.79],
    [.603,3.53,-28.24,-45.58,-1.47,-.19,1.12],
    [.73,6.14,-26.08,-40.2,-1.43,-.24,1.19],
    [.936,19.26,-27.86,-40.96,-1.04,.16,.79],
    [1.087,27.79,-23.6,-44.6,-.67,.24,.21]),
  weight(
    [.129,21.95,-17.23,-38.39,-.58,.19,.11],
    [.27,28.35,-10.37,-36.73,-.56,.07,-.34],
    [.348,30.91,-8.9,-41.43,-.79,-.07,.17],
    crossing(.41,46.7,-1.03,1.2,.19,-49.21),
    [.48,-1.67,-13.33,-48.66,-.94,.07,1.85],
    [.628,-11.24,-16.31,-37.91,-.72,-.43,2.18],
    [.772,-6.19,-20.02,-35.23,-.76,-.64,2.1],
    [.92,8.15,-26.64,-37.54,-1.06,-.12,1.58],
    [1.094,27.19,-23.2,-44.2,-.65,.23,.22]),
  weight(
    [.168,14.07,-17.52,-37.51,-.61,.17,1.26],
    [.291,-4.31,-15.92,-35.95,-.47,-.34,1.49],
    [.354,-12.39,-15.72,-40.11,-.79,-.26,.88],
    crossing(.41,46.7,-1.03,-.14,.14,-49.2),
    [.515,20.36,-21.12,-45.23,-.87,.21,-.46],
    [.655,29.8,-19.15,-40.49,-.57,.37,-.24],
    [.815,25.4,-18.42,-34.83,-.64,.31,-.15],
    [1.07,25.2,-25.38,-43.7,-.76,.1,.39])
]

export function meleePose(id,age,variant=0,hit=false,out={right:[],left:[]}){
  if(id==='knife')return knifePose(age,variant,hit,out)
  const heavy=id==='sledge'
  const contact=heavy?.41:.245,duration=heavy?1.18:.77
  const t=duration*clip(age/duration),v=variant%3
  const side=v===(heavy?2:1)?-1:1
  const tau=t-contact
  const jolt=hit&&tau>0?sin(tau*(heavy?48:59))*exp(-tau*(heavy?15:21))*
    (1-ease(tau,.18,.41)):0
  const lag=hit&&tau>0?(heavy?.046:.031)*ease(tau,0,heavy?.057:.041)*
    (1-ease(tau,.081,heavy?.52:.34)):0
  const phase=(t-lag)/contact
  const returnAge=(tau-lag)/(duration-contact)
  const motion=heavy?sledge:sword
  motion[v](t-lag,out.right)
  left[v](t/duration*.62,out.left)
  out.right[2]+=(heavy?7.53:4.7)*jolt
  out.right[3]+=(heavy?.24:.16)*jolt
  out.right[5]-=side*(heavy?.12:.19)*jolt
  out.left[1]-=2.1*jolt
  out.travel=ease(phase,.07,.82)-ease(returnAge,.21,.73)
  out.drive=ease(phase,.22,.97)-ease(returnAge,.19,.84)
  out.sway=side*(.59*ease(phase,.02,.68)-1.51*ease(phase,.66,1.29)
    +1.07*ease(returnAge,.34,.82)-.15*ease(returnAge,.82,1))
  out.impact=hit?sin(PI*ease(tau,0,heavy?.156:.123)):0
  // Slide the support glove along its own local axis. Both the wrist and
  // sleeve inherit this frame, including impact deflection.
  out.grip=17.3+5.9*ease(phase,.09,.61)-9.15*ease(phase,.7,1.2)+3.25*ease(returnAge,.32,.94)
  out.gripTurn=-.72+.32*out.sway-.18*out.drive
  return out
}
