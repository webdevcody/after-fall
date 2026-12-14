// Pure timing and rules. No renderer, platform API or wall clock.
import { scheduledKind } from './threats.js'

export const waveDuration=45
export const maxEnemies=22

export function waveAt(seconds){
  const elapsed=Math.max(0,seconds)
  const index=Math.floor(elapsed/waveDuration)
  const waveTime=elapsed-index*waveDuration
  const waveProgress=waveTime/waveDuration
  const base=.225+1.38*(1-Math.exp(-index*.23))
  const peak=1.08+3.32*(1-Math.exp(-index*.225))
  return {
    wave:index+1,waveTime,waveProgress,waveDuration,
    spawnsPerSecond:base+(peak-base)*Math.pow(waveProgress,1.36),
    capacity:Math.min(maxEnemies,8+6*index+Math.floor(waveProgress*6)),
    mutantChance:Math.min(.47,Math.max(0,(waveProgress-.56)*.27)+.068*index)
  }
}

export function waveBonus(completedWave){
  return completedWave*250
}

export function pointsForKill({kind,role,points,headshot},weapon){
  const base=points??(role==='boss'?750:role==='leaper'?185:role==='runner'?125:kind==='mutant'?175:100)
  const melee=weapon==='knife'||weapon==='sword'||weapon==='sledge'
  return base+(headshot?50:0)+(melee?75:0)
}

// Credit accumulates across wave boundaries. A full arena banks at most one
// spawn so a kill immediately opens a spot without building an unbounded queue.
export function director(random=Math.random){
  let credit=3,last=0,serial=0,wave=0,entry=0,retryAt=0
  return function update(seconds,living,spawn,onWave){
    const pace=waveAt(seconds)
    credit+=Math.min(.1,Math.max(0,seconds-last))*pace.spawnsPerSecond
    last=seconds
    if(wave!==pace.wave){wave=pace.wave;entry=0;onWave(pace)}
    if(!living)credit=Math.max(credit,1)
    while(credit>=1&&seconds>=retryAt){
      const species=serial>=3&&random()<pace.mutantChance?'mutant':'zombie'
      const kind=scheduledKind(species,wave,entry)
      const recycle=living>=pace.capacity
      if(!spawn(kind,serial,recycle)){
        // No safe entry or all actors are in view. Do not spin on a failed
        // attempt every frame, nor dump a long queue on the next opening.
        credit=1
        retryAt=seconds+(recycle?.45:.18)
        break
      }
      if(!recycle)living++
      serial++
      entry++
      credit--
    }
    if(seconds<retryAt)credit=Math.min(1,credit)
    return pace
  }
}

// Prefer visible threats in the opening seconds, then draw from multiple
// streets with enough warning distance to avoid materializing beside a player.
export function spawnPicker(ctx,random=Math.random){
  const last=new Map()
  return (kind,serial,recycle=false)=>{
    const {level,camera,state,survivors}=ctx
    if(kind==='leaper'){
      // Missing, exhausted or occupied rooftops cannot hold up the queue.
      if(survivors.rooftop?.(recycle))return true
      kind='zombie'
    }
    const p=camera.position,yaw=camera.rotation.y
    const options=[]
    for(const [i,[x,z]] of level.spawnPoints.entries()){
      const dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz)
      if(d<6.5)continue
      const front=-(dx*Math.sin(yaw)+dz*Math.cos(yaw))/d
      const target={x,y:level.height(x,z)+1.3,z}
      const exposed=front>.48&&ctx.visible(p,target)
      if(exposed&&serial>=3&&(d<10||recycle))continue
      if(recycle&&d>15)continue
      const recent=state.time-(last.get(i)??-99)<7
      const desirability=random()*6-Math.abs(d-13)*.27-(recent?12:0)
        +(serial<3?front*6+(exposed?7:0):exposed?-7:0)
      options.push({i,x,z,desirability})
    }
    options.sort((a,b)=>b.desirability-a.desirability)
    for(const {i,x,z} of options){
      if(recycle?survivors.recycle?.(x,z,kind):survivors.spawn(x,z,kind)){
        last.set(i,state.time)
        return true
      }
    }
    return false
  }
}
