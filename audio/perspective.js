// One slow intake, then a more immediate release. The rig drives both chest
// movement and airflow, so pausing or varying the frame rate cannot split them.
const clamp = x => Math.max(0, Math.min(1,x))
export function breathEnvelope(phase, exertion, health, aiming) {
  const cycle = phase / Math.PI % 2
  const inhale = Math.sin(Math.PI * clamp((cycle-.045)/.86)) ** 2
  const exhale = Math.sin(Math.PI * clamp((cycle-1.025)/.88) ** .66) ** 2
  const injury = clamp((54 - health)/45)
  const effort = clamp(exertion + .58*injury)
  const strength = (.31 + .69*effort) * (aiming ? .48 : 1)
  return {inhale:inhale*strength, exhale:exhale*strength, effort}
}

// The microphone travels with the player. Keep fabric, straps, breath and
// wind against the recorder near the centre and out of the room reflections.
export function createPerspective(ctx, audio, play) {
  const {state, camera} = ctx
  const layer = (hz,q,pan) => play(hz,0,{loop:true, bed:true, q, pan})
  const chest = layer(315,2,-.025)
  const mouth = layer(769,2.1,.035)
  const throat = layer(1490,3.5,-.065)
  const air = layer(2890,1.35,.028)
  let side = 1, yaw, cooldown, phase, exertion, nextTick

  function reset() {
    yaw = undefined
    phase = exertion = cooldown = nextTick = 0
    for (const gain of [chest,mouth,throat,air]) {
      gain.setTargetAtTime(0, audio.currentTime, .012)
    }
  }
  reset()

  function move(data, landing = false) {
    side *= -1
    const force = landing ? 1.5 : data.crouching ? .25 : data.running ? 1 : .62
    const pan = .16*side
    const rate = .9 + Math.random()*.24
    // First the strap presses the housing, then the loose buckle catches.
    play(196*rate, .26*force, {q:1.1, to:63, duration:.29, pan, delay:.025, bed:true})
    if (landing || side > 0 || data.running) {
      play('cloth', .165*force, {take:side>0 ? 0 : 1, rate, pan:-pan, delay:.044, bed:true})
    }
    if (landing || Math.random() < force*.23) {
      play('metal', .094*force, {pan:.29, delay:.111, rate:.81*rate, bed:true})
    }
  }

  function update(dt, time) {
    const now = audio.currentTime
    const effort = state.running ? 1 : state.moving ? .24 : 0
    exertion = state.exertion ?? exertion + (effort-exertion)*(1-Math.exp(-dt*.63))
    phase = state.breathPhase ?? (phase + dt*(1.55 + 1.85*exertion)) % (2*Math.PI)

    const heading = camera.rotation.y
    const delta = heading - (yaw ?? heading)
    const turn = Math.atan2(Math.sin(delta), Math.cos(delta)) / Math.max(.005,dt)
    yaw = heading
    cooldown -= dt
    if (Math.abs(turn) > 3.4 && cooldown <= 0 && !state.grabbed && !state.aiming) {
      const pan = Math.sign(turn)*.24
      play(460, .21, {q:.84, to:108, duration:.37, attack:.088, pan, bed:true})
      play('cloth', .123, {take:2, rate:1.3, pan:-pan, bed:true})
      cooldown = .48
    }

    if (now < nextTick) return
    nextTick = now + .023
    // Irregular turbulence across several resonances gives the exhale a
    // grainier, lower colour. A grab has its own urgent, short gasps.
    const b = breathEnvelope(phase,exertion,state.health,state.aiming)
    const flutter = .91+.085*Math.sin(time*26.7)+.058*Math.sin(time*11.2)
    const gain = state.grabbed ? 0 : flutter
    chest.setTargetAtTime(gain*b.exhale*(.18+.15*b.effort), now, .025)
    mouth.setTargetAtTime(gain*(.076*b.inhale+.174*b.exhale), now, .033)
    throat.setTargetAtTime(gain*(.125*b.inhale+.073*b.exhale), now, .026)
    air.setTargetAtTime(gain*(.047*b.inhale+.027*b.exhale), now, .021)
  }
  return {move, update, reset}
}
