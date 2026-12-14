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

// Camera art only. A sharp angular attack is followed by the weight of
// the palm, with a small counter-motion in the last part of the return.
// Values are [peak time, settle time, angle, lift, pressure] in rig space.
const strokes={
  pistol: [.027,.211,.318,3.97,3.63],
  deagle: [.032,.236,.409,5.12,4.31],
  carbine:[.018,.112,.14,2.31,1.78],
  ak:     [.021,.155,.196,3.18,2.38],
  scatter:[.033,.338,.277,4.29,3.18]
}
function impulse(t,crest,end){
  if(t<crest){
    const u=t/crest
    return u*(2-u)
  }
  return 1-ease(t,crest+.008,end)
}

export function shotPose(id,age,focus,reduced,out={}){
  const track=strokes[id]
  if(!track||age<=0||age>=track[1]){
    out.pitch=out.y=out.z=0
    return out
  }
  const [crest,end,angle,height,push]=track
  const strength=(1-.24*focus)*(reduced?.28:1)
  const follow=impulse(age,crest*1.41,end*.92)
  const recoil=impulse(age,crest,end*.8)
  const settle=Math.sin(Math.PI*ease(age,end*.62,end))**2
  out.pitch=angle*strength*(.86*recoil+.14*follow-.073*settle)
  out.y=height*strength*(.37*recoil+.63*follow-.048*settle)
  out.z=push*strength*impulse(age,crest*.8,end*.72)
  return out
}
