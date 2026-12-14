import { play, playing, stop } from 'lib/motion'
import { stored } from 'lib/motion/stored'
import { model as worker } from './walker.js'
import { model as mutation } from './mutant.js'
import { infectedPose } from '../infected-pose.js'
import { detach, clearParts, updateParts, appearance, modelHeight } from './injury.js'
import { flashImpact, impactProfile, showPulse, updateTraces, resetTraces } from './traces.js'

// One pair of stored rigs is shared by all the local render proxies. The
// server owns health, timing and movement. Nothing here writes its snapshots.
const walker = stored(worker, { arms: true })
const mutant = stored(mutation, { arms: true })
const actors = new Map()
const radians = Math.PI / 180
const perchRate = 1 / 2.35, pinRate = 1 / 1.15
let current = null
let frame = 0

function create(e) {
  const rig = e.mutant ? mutant : walker
  const height = modelHeight(e) * e.scale
  // A late join sees missing limbs but never replays their debris.
  const lost = e.severed || 0
  const body = {
    at: [1, e.x, e.y, e.z], rotation: [0, e.yaw + Math.PI, 0],
    size: [.72 * e.scale, height, .65 * e.scale],
    'motion/body': { rig: rig.id }, injury: appearance(e, lost), passable: true
  }
  const thing = e.mutant ? spawn({ ...body, mutant: true }) : spawn({ ...body, walker: true })
  const slot = {
    thing, rig, lost, mutant: e.mutant, role: e.role, hits: e.hitCount || 0, generation: e.generation,
    clip: '', active: null, action: '', started: -1, age: 0, seen: frame
  }
  actors.set(e.id, slot)
  return slot
}

function setMotion(slot, clip, rate, fade, cycle, restart) {
  const { thing, rig, active } = slot
  if (clip === slot.clip && !restart && (!cycle || playing(thing, active))) return
  const motion = rig.motion(clip)
  if (motion == null) return
  if (active != null) stop(thing, active, active === motion ? 0 : fade)
  play(thing, motion, { fade, rate, here: true })
  slot.clip = clip
  slot.active = motion
}

// Spawn's rate is cycles per second. A 2.3 s collapse played at rate 1
// wraps twice before the authoritative corpse expires. Enter a static take
// once the limbs settle so no clock stall or co-op pause can replay the fall.
function animate(slot, e, pose, time, dt, frozen) {
  const dead = e.action === 'fall'
  const buckle = pose.clip === 'buckle' || pose.clip === 'buckle2'
  const start = dead && e.deathAt >= 0 ? e.deathAt : buckle ? slot.pose.buckleAt : e.actionAt
  const action = buckle ? 'buckle' : e.action
  const step = action === 'idle' || action === 'walk'
  // Tiny bumps at the arrival radius should not interrupt the current step.
  if (step && (slot.action === 'idle' || slot.action === 'walk') &&
      action !== slot.action && time - start < .082) return
  const event = action !== slot.action || start !== slot.started
  const age = Math.max(0, time - start, event ? 0 : slot.age + dt)
  const first = slot.active == null
  slot.age = age
  slot.action = action
  slot.started = start

  if (dead) {
    slot.deathAt ??= start
    slot.fall ??= pose.clip
    const prone = slot.fall === 'sprawl' || slot.fall === 'sprawl2'
    // A corpse present when a client joins should not stand up at its feet
    // while the rig loads. Play the exact last key of the appropriate take.
    if (age >= 1.28 || (first && age > .26) || frozen) slot.settled = true
    const rest = (prone ? 'prone' : 'rest') + (slot.fall.endsWith('2') ? '2' : '')
    setMotion(slot, slot.settled ? rest : slot.fall, slot.settled ? 1 : 1 / 2.3,
      first ? 0 : slot.settled ? .045 : .1, false, false)
    return
  }

  const crawling = pose.clip === 'crawl' || pose.clip === 'crawl2'
  if (e.role === 'leaper' && !e.crawling) {
    if (action === 'watch' || action === 'pin') {
      setMotion(slot, pose.clip, action === 'pin' ? pinRate : perchRate, first ? 0 : .125, true, false)
      return
    }
    if (action === 'climb' || action === 'pounce' || action === 'land' || action === 'shove') {
      const duration = action === 'climb' ? 2.5 : action === 'pounce' ? 1.74 : action === 'land' ? 1.18 : .97
      // The server supplies the exact feet position. Late joins need an
      // appropriate airborne pose, never an upright replay at the ledge.
      if (event) slot.skip = first && age > duration * .58
      if (frozen) slot.skip = true
      if (age >= duration - .025 || slot.skip) {
        // If the next packet names this same loop, setMotion preserves
        // its playback clock. Start at the final rate even one tick early.
        const next = action === 'climb' ? 'watch' : action === 'pounce' ? 'pin' : 'idle' + e.variant
        const rate = next === 'watch' ? perchRate : next === 'pin' ? pinRate : 1 / (e.variant ? 5.8 : 5.1)
        setMotion(slot, next, rate, first ? 0 : .077, true, false)
      } else {
        setMotion(slot, pose.clip, 1 / duration, first ? 0 : .071, false, event)
      }
      return
    }
  }
  const held = action === 'grab'
  if (step || held || crawling) {
    const seconds = pose.clip === 'jog' ? .7 : pose.clip === 'sprint' ? .4 :
      held ? 1.15 : crawling ? (e.mutant ? 1.08 : 1.43) :
      action === 'walk' ? (e.mutant ? .91 : 1.23) : (e.variant ? 5.8 : 5.1)
    setMotion(slot, pose.clip, pose.rate / seconds, held ? .035 : .135, true, false)
    return
  }
  const hit = action === 'hit', shove = action === 'shove'
  const duration = buckle ? .87 : e.until > start ? e.until - start :
    hit ? (e.mutant ? .31 : .37) : shove ? .97 : 1.15
  // Stop a one-shot before its wrap even if the next packet is overdue.
  // Do not restart an old reaction when first observing a running match.
  if (event) slot.skip = first && age > .32 * duration
  if (frozen) slot.skip = true
  if (age >= duration - .036 || slot.skip) {
    const neutral = e.crawling ? 'crawl' + slot.pose.proneTake : 'idle' + e.variant
    setMotion(slot, neutral, e.crawling ? .23 : .19, .09, true, false)
    return
  }
  setMotion(slot, pose.clip, 1 / duration, hit || shove ? .065 : .105, false, event)
}

function clear() {
  for (const slot of actors.values()) destroy(slot.thing)
  actors.clear()
  clearParts()
  resetTraces()
}

export function infected(game, layout, dt) {
  if (game !== current) {
    clear()
    current = game
  }
  if (!game) return
  if (game.state.mode === 'menu') {
    clear()
    return
  }
  const { mode, time, teamSize, teamActive } = game.state
  const frozen = mode === 'paused' && !(teamSize > 1) || mode === 'dead' && !teamActive
  const reduced = !!game.state.reducedMotion || (typeof me !== 'undefined' && !!me?.reduceFlashing)
  frame++
  let pulse = false
  for (const e of game.enemies) {
    let slot = actors.get(e.id)
    if (slot && (slot.mutant !== e.mutant || slot.role !== e.role || slot.generation !== e.generation)) {
      destroy(slot.thing)
      slot = null
    }
    if (!slot) slot = create(e)
    slot.seen = frame
    // Ignore a delayed movement snapshot after an authoritative death.
    if (slot.deathAt != null && e.action !== 'fall') continue
    const hit = e.hitCount > slot.hits
    if (hit || slot.reduced !== reduced) {
      slot.reduced = reduced
      // Late arrivals and viewers changing preferences get the settled
      // silhouette only. The room never sees a client-side cosmetic mask.
      const effect = impactProfile(e, reduced)
      slot.thing.injury.fracture = !reduced && e.hitWeapon && effect.mask >= 16 ? effect.mask : 0
      if (hit && !frozen && time - e.hitAt < .2) flashImpact(e, layout, effect, reduced)
      slot.hits = e.hitCount
    }
    const lost = e.severed || 0
    const changed = lost & ~slot.lost
    if (changed) {
      // New snapshots use the bounded cloth fragments. Only older rooms
      // without impact metadata need the original debris fallback.
      if (!e.hitWeapon && !reduced && !frozen && (e.severedAt == null || time - e.severedAt < .25)) {
        for (const bit of [1, 2, 4, 8]) if (bit & changed) detach(e, bit, time)
      }
      slot.lost |= lost
      slot.thing.injury.lost = slot.lost
    }
    const pose = infectedPose(e, time, dt, layout, slot)
    const { feetPosition: p, rotation: r } = pose
    const thing = slot.thing
    thing.at.x = p.x
    thing.at.y = p.y
    thing.at.z = p.z
    // Room rules address the source rig's +Z. Spawn presents a stored
    // model facing -Z at yaw zero. Its built-in rotation uses YXZ radians.
    thing.rotation.y = Math.PI + r.yaw * radians
    thing.rotation.x = -r.pitch * radians
    thing.rotation.z = -r.roll * radians
    animate(slot, e, pose, time, dt, frozen)
    if (e.role === 'leaper') {
      thing.injury.charge = e.hp <= 0 ? 0 : e.action === 'pin' ? 1 :
        e.action === 'pounce' ? Math.min(1, Math.max(0, (time-e.actionAt-.74)*1.25)) : .21
    } else if (e.role === 'runner') {
      const t = time - e.rushAt
      thing.injury.charge = e.hp > 0 && t >= 0 && t < 1.47 ? (t < .4 ? 1 : .43) : 0
    } else if (e.role === 'boss') {
      const active = e.action === 'lunge' && e.style === 'shock'
      const t = Math.max(0, time - e.actionAt)
      thing.injury.charge = e.hp <= 0 ? 0 : active ? .52 + Math.exp(-8 * (t - .8) ** 2) * 2.4 :
        .41 + .12 * Math.sin(time * 2)
      if (active && t < 1.25) {
        showPulse(e, t)
        pulse = true
      }
    }
  }
  if (!frozen) updateParts(layout, dt)
  updateTraces(frozen ? 0 : dt, pulse)
  for (const [id, slot] of actors) {
    if (slot.seen === frame) continue
    destroy(slot.thing)
    actors.delete(id)
  }
}
