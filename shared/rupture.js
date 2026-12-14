// Visual events only. A surviving infected can lose exactly the limb
// removed by simulation. Fatal masks never alter collision or scoring.
const bits = {armL:1,armR:2,legL:4,legR:8}
export function rupture({weapon,killed,headshot,limb,region,side=0,reduced=false}) {
  const bit = typeof limb==='number' ? limb&15 : bits[limb]||0
  const zone = bit ? 'limb' : region || (headshot?'head':'chest')
  side=bit ? (bit&5 ? -1 : 1) : Math.sign(side)
  const wide=weapon==='scatter', critical=zone==='head'
  const smash=wide||weapon==='ak'||weapon==='deagle'||weapon==='sledge'
  let mask=bit
  if(killed&&!bit) {
    if(critical&&smash)mask=16
    else if(wide){
      // A side hit takes the nearest shoulder. A centered break also
      // removes everything supported by the missing portion of the trunk.
      mask=side ? 32|(side<0?1:2) : 32|16|3
      if(zone==='waist')mask|=64
    }
  }
  const power=(mask ? (wide?1.45:1.15) : wide?.92:critical?.77:.52)*(reduced?.48:1)
  return {zone,side,mask,power,pieces:Math.round(power*(mask?19:6)),mist:Math.round(power*78)}
}
