import {reloadCues} from './reload-motion.js'

// Both audio adapters use the same relative levels. The hit sounds add to
// the quieter existing contact layer, never to a missed swing.
export const cueGain = {
  gear:.53, ammo:.55, aid:.49, swap:.38,
  sword:.57, sledge:.64, ak:.54, deagle:.65,
  swordhit:.41, sledgehit:.48,
  rush:.5, arrival:.36, windup:.43, shock:.57,
  scrabble:.31, perch:.28, pounce:.5, slam:.41
}
const pitch = {sword:1.09, sledge:.82, knife:1.18, scatter:.91, carbine:1.05, ak:.97, deagle:1.14}

export function pickupCue(type) {
  return type === 'health' ? 'aid' : type === 'ammo' ? 'ammo' : 'gear'
}

export function equipmentPitch(type) {
  return pitch[type] ?? 1
}

export const impactCue = {sword:'swordhit', sledge:'sledgehit'}

// The first takes in foley.json and their Spawn excerpts have these delays
// to the strongest transient. Account for pitch before matching the picture.
const reloadPitch = {pistol:1, scatter:.78, carbine:1.14, ak:.93, deagle:.84}
const accents = ['draw', 'latch', 'rack']
const peaks = [.0225, .1225, .0475]

export function reloadFoley(weapon, duration) {
  const beats = reloadCues[weapon]
  if (!beats || !(duration > 0)) return
  const rate = reloadPitch[weapon]
  const starts = beats.map((beat, i) => duration * beat - peaks[i] / rate)
  let index = 0
  function next(elapsed) {
    // Consume each crossing once. Never play a backlog after a stalled frame.
    while (index < starts.length && elapsed >= starts[index]) {
      const i = index++
      if (elapsed - starts[i] < .12) return accents[i]
    }
  }
  return {rate, next}
}

// One directional leaper sound at a time. The rooftop warning must win
// over an incidental scuff even if a second actor is closer to the player.
const roofCalls = {
  climb:  {clip:'scrabble', priority:1, gap:1.15, range:8},
  watch:  {clip:'perch',    priority:2, gap:.68,  range:8},
  land:   {clip:'slam',     priority:3, gap:.26,  range:5},
  pounce: {clip:'pounce',   priority:4, gap:.76,  range:12},
  pin:    {clip:'slam',     priority:5, gap:.28,  range:5, rate:.78}
}

export function rooftopSounds(start) {
  let active, pending
  const next = new Map()
  function offer(action, id, source, listener) {
    const cue = roofCalls[action]
    if (!cue) return
    const distance = Math.hypot(listener.x-source.x, listener.y-source.y, listener.z-source.z)
    if (distance > cue.range*2) return
    if (pending && (pending.cue.priority > cue.priority ||
      pending.cue.priority === cue.priority && pending.distance <= distance)) return
    pending = {action, id, source, distance, cue}
  }
  function cancel(id) {
    if (pending?.id === id) pending = null
    if (active && active.id === id) {
      active.stop()
      active = null
    }
  }
  function flush(time) {
    if (!pending) return
    const {action,id,source,cue} = pending
    pending = null
    if (time < next.get(action)) return
    if (active && time < active.until && active.priority > cue.priority) return
    active?.stop()
    const until = time + cue.gap
    next.set(action,until)
    const stop = start(cue.clip,cueGain[cue.clip],cue.rate ?? 1,source,cue.range)
    active = {id,stop,until,priority:cue.priority}
  }
  function reset() {
    active?.stop()
    pending = active = null
    next.clear()
  }
  return {offer, cancel, flush, reset}
}
