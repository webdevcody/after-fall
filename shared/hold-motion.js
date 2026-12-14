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

// Brief asymmetric dip on the pin, maintaining an open center for the face.
// Blend the wrist pressure into the shove, which still uses the same cue.
export function bracePose(age,push,reduced){
  const settle=(1-ease(age,.14,.43))*(reduced?.19:1)
  return (1-push)*(.53+.46*settle+.14*settle*Math.sin(23*age))
}
