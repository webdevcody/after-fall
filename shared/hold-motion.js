// The cupped glove is its own skin. Each pose is in the local frame of
// the prop, so turns, footfall and the display tilt move both together.
export const cradleWrist=[-4.44,-3.41,7.62]
const palm={ak:[-.04,5.08,-29.42],scatter:[0,3.77,-29.86],carbine:[0,6.43,-29.43]}
export function cupped(id){return !!palm[id]}
const ease=(t,a,b)=>{
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)))
  return u*u*(3-2*u)
}
const side=[-1.55,-1.13,-1.19,.04,-.07,-.07]
const blend=(rest,value,amount)=>rest+(value-rest)*amount
export function supportingPose(id,h,out={}){
  const [x,y,z,pitch=0,yaw=0,roll=0]=palm[id]||side
  out.x=blend(x,h.x,h.amount)
  out.y=blend(y,h.y,h.amount)
  out.z=blend(z,h.z,h.amount)
  out.pitch=blend(pitch,h.pitch,h.amount)
  out.yaw=blend(yaw,h.yaw,h.amount)
  out.roll=blend(roll,h.roll,h.amount)
  return out
}

// The jacket widens rapidly behind the fitted glove. A camera-fixed elbow
// cuts through the prop when the foreground rotates for the exchange.
// Keep the wrist fixed and bias the arm down and outward in prop space.
// The original elbow direction still supplies a little independent motion.
export function sleeveDirection(x,y,z,out={}){
  const length=Math.hypot(x,y,z)||1
  out.x=.54+.082*x/length
  out.y=-.475+.089*y/length
  out.z=1
  return out
}

// Brief asymmetric dip on the pin, maintaining an open center for the face.
// Blend the wrist pressure into the shove, which still uses the same cue.
export function bracePose(age,push,reduced){
  const settle=(1-ease(age,.14,.43))*(reduced?.19:1)
  return (1-push)*(.53+.46*settle+.14*settle*Math.sin(23*age))
}

// Keep the glove, paint and separate insert on a common pivot. The
// exchange opens the framing just enough to show both moving pieces.
export function cameraHold(id,aim,low,run,alert,raise,out={}){
  const long=cupped(id),sway=1-aim
  const space=ease(raise,0,9)
  out.x=((long?9.1:8.17)-2.28*alert+8.63*low+1.62*run+(long?2.35:.87)*space)*sway
  if(long)out.x*=sway
  out.y=((long?-4.55:-8.16)-(long?2.63:1.18)*space-4.27*run)*sway-low*(long?30.4:29.18)
  out.z=blend(long?-24.5:-44.7,long?-31.6:-39.42,aim)+2.8*run*sway+2.66*low-(long?1.4:4.88)*space
  // Leave the horizon clear during the ready hold after a switch or shot.
  // The taller silhouette needs more clearance. Fade into the existing
  // exploration, exchange and focus poses without scaling the artwork.
  const ready=(1-low)*(1-space)*sway
  out.x-=(long?.92*sway:.48)*ready
  const drop=id==='carbine'?4.15:long?3.35:2.36
  out.y-=(drop-(long?2.38:.98)*run)*ready
  if(long)out.z-=2.38*ready
  // Reduce foreshortening so the far silhouette and the watch descend
  // with the nearer hand. Both renderers use this same inverse length.
  out.convergence=blend(1/112,-1/118,low)-(long?.009:0)*ready
  return out
}

// Depth leads the movement. A smaller, delayed angular pulse and a
// short counter-motion keep the foreground from expanding like a zoom.
// Values are [peak time, settle time, angle, lift, pressure] in rig space.
const strokes={
  pistol: [.027,.161,.052,.38,6.42],
  deagle: [.032,.236,.071,.42,8.21],
  carbine:[.018,.083,.025,.21,4.83],
  ak:     [.021,.113,.033,.24,5.95],
  scatter:[.033,.338,.054,.37,7.46]
}
function impulse(t,crest,end,hold=.008){
  if(t<crest){
    const u=t/crest
    return u*(2-u)
  }
  return 1-ease(t,crest+hold,end)
}

export function shotPose(id,age,focus,reduced,out={}){
  const track=strokes[id]
  if(!track||age<=0||age>=track[1]){
    out.pitch=out.y=out.z=0
    return out
  }
  const [crest,end,angle,height,push]=track
  const strength=(1-.12*focus)*(reduced?.28:1)
  const follow=impulse(age,crest*1.62,end*.92)
  // Keep a readable peak on slow displays even for the shortest clips.
  const recoil=end<.12?impulse(age,crest,end,.03):impulse(age,crest,end*.8)
  const settle=Math.sin(Math.PI*ease(age,end*.62,end))**2
  out.pitch=angle*strength*(.14*recoil+.86*follow-.073*settle)
  out.y=height*strength*(.37*recoil+.63*follow-.048*settle)
  out.z=push*strength*(.93*recoil+.07*follow-.052*settle)
  return out
}
