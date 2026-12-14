import {injuryLevel} from './trauma.js'

// All shader coefficients below are positive decimal numbers. Keeping them in
// one profile makes each renderer compile its own native shader language while
// matching the optical center, falloff, adaptation range and sensor response.
export const duskTime=155
export const iris={middle:.024,power:.45,min:.62,max:1.58,close:6,open:1.75}
export const lens={radiusY:1.55,barrel:.096,inset:.131,split:.0037,shutter:.008,trail:.041,
  knee:.99,edge:1.36,falloff:.32,contrast:1.067,black:.015,grain:.031,attenuation:.014}
export const beam={range:28,halfAngle:.342,x:.108,y:-.09,yaw:.046,pitch:-.059,aim:.22,follow:13,lag:.24}

// The first wound needs to read against a dark street. Hold the tint at
// the current injury level and ease out even when a medical kit heals at once.
export function injuryVeil(current,s,dt,steady=s.reducedMotion){
  if(s.mode==='menu'||s.mode==='loading')return 0
  if(s.mode==='paused'&&!(s.teamSize>1))return current
  const wound=injuryLevel(s.health??100)
  const target=.65*Math.sqrt(wound)+.35*wound
  const rate=target<current?3.4:steady?7:15
  const next=target+(current-target)*Math.exp(-Math.max(0,dt)*rate)
  return next<.0001?0:next
}

export function faultActive(t){
  return Math.sin(t*3.48)+Math.cos(t*7.9)>1.51
}
export function lampStrength(mode,t,steady=false){
  if(steady)return 1
  if(mode==='beacon')return .2+.8*(.5+.5*Math.sin(t*3.8))**3
  if(mode==='fault'&&faultActive(t))return .13+.62*Math.max(0,Math.sin(t*71))
  return 1
}
