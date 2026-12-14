// The cupped glove is its own skin. Each pose is in the local frame of
// the prop, so turns, footfall and the display tilt move both together.
export const cradleWrist=[-4.44,-3.41,7.62]
const palm={ak:[-.04,5.08,-29.42],scatter:[0,3.77,-29.86],carbine:[0,6.43,-29.43]}
export function cupped(id){return !!palm[id]}
const ease=(t,a,b)=>{
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)))
  return u*u*(3-2*u)
}
const arc=(u,a,b)=>Math.sin(Math.PI*ease(u,a,b))
export function cradlePose(id,u,out={}){
  const [x,y,z]=palm[id]
  const broad=id==='scatter',wood=id==='ak'
  const onset=wood?.068:broad?.106:.09
  const tuck=ease(u,onset,.31)-ease(u,.615,.842)
  const overshoot=arc(u,.49,.641)
  const orbit=arc(u,onset,.303)+arc(u,.615,.842)
  // Each motion touches a second silhouette landmark, then returns to the
  // initial contact. A longer horizontal stroke keeps the broad form low.
  if(broad){
    const draw=arc(u,.12,.575)-.32*arc(u,.575,.814)
    out.x=x-.14*draw
    out.y=y-.17*draw-.11*orbit
    out.z=z+4.66*draw
    out.pitch=-.033*draw
    out.yaw=-.028*draw
    out.roll=-.076*draw
  }else{
    const lift=arc(u,.29,.575)
    out.x=x-(wood?.29:.53)*tuck-(wood?2.97:4.81)*orbit-.86*lift
    out.y=y-(wood?15.47:14.51)*tuck-.86*lift+.66*overshoot
    out.z=z+(wood?5.39:12.42)*tuck+1.01*lift-.23*overshoot
    out.pitch=(wood?.39:.169)*tuck-.19*orbit
    out.yaw=-.24*orbit+.044*lift
    out.roll=.08*tuck+.16*orbit-.066*lift
  }
  return out
}

// Brief asymmetric dip on the pin, maintaining an open center for the face.
// Blend the wrist pressure into the shove, which still uses the same cue.
export function bracePose(age,push,reduced){
  const settle=(1-ease(age,.14,.43))*(reduced?.19:1)
  return (1-push)*(.53+.46*settle+.14*settle*Math.sin(23*age))
}
