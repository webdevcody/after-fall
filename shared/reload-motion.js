// Normalized animation beats. Audio uses the same cues as the two renderers.
// The game clock remains authoritative for the duration and completion.
export const reloadCues={
  pistol:[.155,.658,.806],
  deagle:[.178,.681,.827],
  ak:[.168,.663,.802],
  carbine:[.157,.624,.782],
  scatter:[.193,.694,.834]
}

// One bit per finished appearance. The seat publishes this on completion.
export const insertBits={pistol:1,deagle:2,ak:4,carbine:8,scatter:16}

// The two painted props share this local center when joined. On separation
// the empty silhouette and incoming hand are animated independently.
export const insertCenter={
  pistol:[0,-7.24,.96], deagle:[0,-7.24,.96],
  ak:[0,-8.28,-21.2], carbine:[0,-6.9,-16.3], scatter:[0,-4.38,-11.47]
}
const timing={
  // rise, lateral drift, turn, bank and relative weight
  pistol:[12.4,-1.6,.55,-.65,.84],
  deagle:[13.08,-1.84,.59,-.69,1.02],
  ak:[10.79,-1.43,.41,-.535,1],
  carbine:[10.4,-1.18,.368,-.47,.91],
  scatter:[10.62,-.84,.29,-.403,1.21]
}
const ease=(u,a,b)=>{
  const t=Math.max(0,Math.min(1,(u-a)/(b-a)))
  return t*t*(3-2*t)
}
const arc=(u,a,b)=>Math.sin(Math.PI*ease(u,a,b))
const blend=(a,b,t)=>a+(b-a)*t

export function exchange(id,u,out={}){
  const [leave,join,settle]=reloadCues[id]
  const [x,y,z]=insertCenter[id]
  const [height,drift,turn,tilt,weight]=timing[id]
  const short=id==='pistol'||id==='deagle'
  const wide=id==='scatter',wood=id==='ak'
  const swing=ease(u,0,leave+.057)-ease(u,settle-.03,1)
  const give=arc(u,.09,join+.023)
  const tap=arc(u,join-.017,join+.056)
  const catchUp=arc(u,settle-.084,settle+.103)
  const reset=arc(u,settle,.995)
  const a=out.body??={}
  a.x=drift*swing+give*1.66-.61*tap
  a.y=height*swing-1.04*give+.86*tap+catchUp*.79-reset*.48
  a.z=-(short?1.6:3.25)*swing-.48*give
  a.pitch=.032*swing-.043*give+.048*tap-.05*catchUp+.027*reset
  a.yaw=turn*swing-.061*give+.028*catchUp
  a.roll=tilt*swing-.058*give+.029*tap+.081*catchUp-.049*reset

  const old=out.old??={},fresh=out.fresh??={}
  const part=ease(u,leave,.325)
  const drag=arc(u,leave,.32)
  const fall=Math.max(0,Math.min(1,(u-.312)/.224))
  const tumble=fall*fall
  old.visible=u<.536
  old.x=x-(wide?12.48:short?11.3:15.8)*part-(short?12:17)*tumble
  old.y=y-(short?13.2:10.8)*part-71*tumble
  old.z=z+(wood?-1.32:1.8)*part-4.21*tumble
  old.pitch=-.16*part-.51*tumble
  old.yaw=(wide?.43:.23)*part-.61*fall
  old.roll=-.23*part-.12*drag-1.83*tumble

  // The second paint scheme enters from a different part of the frame.
  // It clears the retiring silhouette before the two trajectories cross.
  const arrive=ease(u,.301,.387)
  const settleIn=ease(u,.472,join)
  const driftIn=arc(u,.398,join)
  const pull=1-settleIn
  fresh.visible=u>=.327
  fresh.x=x+(8.8*(1-arrive)+(short?2.2:1.7)*arrive)*pull-2.52*driftIn
  const pickup=y-blend(28,(short?13.6:12.44)*weight,ease(u,.306,.438))*pull-1.09*driftIn
  fresh.y=pickup-29*(1-ease(u,.327,.357))
  fresh.z=z+blend(-.2,short?1.4:3.5,arrive)*pull
  fresh.pitch=.18*pull-.13*driftIn
  fresh.yaw=(short?-.16:-.25)*pull+.15*driftIn
  fresh.roll=(wide?.34:wood?.24:.18)*pull-.11*driftIn

  // Reach the departing piece, let it fall, then carry the fresh piece.
  // The same trajectory drives both the glove and its contact point.
  const h=out.hand??={}
  const transfer=ease(u,.228,.397)
  const bring=ease(u,0,leave)-ease(u,join+.014,settle+.083)
  const pass=arc(u,.018,leave)+arc(u,join+.007,settle+.06)
  const crossing=arc(u,.228,.397)
  const from=1-transfer
  h.amount=bring
  h.x=old.x*from+fresh.x*transfer-(short?2.37:.46)-3.06*pass-3.21*crossing
  h.y=old.y*from+pickup*transfer-(short?1.44:1.09)-.77*pass-9.18*crossing
  h.z=old.z*from+fresh.z*transfer+(short?1.72:wood?.36:1.82)+.39*crossing
  h.pitch=old.pitch*from+fresh.pitch*transfer+(wood?.38:short?-.095:.135)-.23*pass
  h.yaw=old.yaw*from+fresh.yaw*transfer+(short?-.41:-1.22)-.22*pass
  h.roll=old.roll*from+fresh.roll*transfer+(short?.063:.084)+.18*pass
  return out
}
