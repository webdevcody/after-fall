import { play, playing, stop } from 'lib/motion'
import { stored } from 'lib/motion/stored'
import { model as worker } from './walker.js'
import { model as mutation } from './mutant.js'
import { infectedPose } from '../infected-pose.js'
import { detach, clearParts, updateParts } from './injury.js'

// Load the authored skins and animation takes once for the whole crowd.
const walker = stored(worker, { arms: true })
const mutant = stored(mutation, { arms: true })
const actors = new Map()
const radians = Math.PI / 180
let current = null
let frame = 0

function create(e) {
  const rig = e.mutant ? mutant : walker
  const height = (e.mutant ? 1.811 : 1.8) * e.scale
  const body = {
    at: [1, e.x, e.y, e.z], rotation: [0, e.yaw + Math.PI, 0],
    size: [.72 * e.scale, height, .65 * e.scale],
    'motion/body': { rig: rig.id }, injury: { lost: 0, piece: 0 }, passable: true
  }
  const thing = e.mutant ? spawn({ ...body, mutant: true }) : spawn({ ...body, walker: true })
  const slot = { thing, rig, clip: '', active: null, started: -1, action: '', lost: 0, seen: frame }
  actors.set(e.id, slot)
  return slot
}

function animate(slot, e, pose, time) {
  const { thing, rig } = slot
  const cycle = e.action === 'idle' || e.action === 'walk'
  // Neighbours can push each other a few millimetres either side of the
  // arrival radius. Ignore a transient gait change, never a combat action.
  if (cycle && (slot.action === 'idle' || slot.action === 'walk') &&
      e.action !== slot.action && time - e.actionAt < .082) return
  const hit = e.action === 'hit' || e.action === 'shove'
  const held = e.action === 'grab'
  const restart = hit && e.actionAt !== slot.started
  const changed = e.action !== slot.action || pose.clip !== slot.clip
  if (!changed && !restart && slot.active && (!(cycle || held) || playing(thing, slot.active))) return

  const motion = rig.motion(pose.clip)
  if (!motion) return
  const fade = held ? .035 : hit ? .065 : e.action === 'fall' ? .1 : .135
  if (slot.active && slot.active !== motion) stop(thing, slot.active, fade)
  play(thing, motion, { fade, rate: pose.rate, here: true, start: 0 })
  slot.clip = pose.clip
  slot.started = e.actionAt
  slot.action = e.action
  slot.active = motion
}

export function infected(game, layout, dt) {
  if (game !== current) {
    for (const slot of actors.values()) destroy(slot.thing)
    actors.clear()
    clearParts()
    current = game
  }
  if (!game || game.state.mode !== 'playing') return
  frame++
  for (const e of game.enemies) {
    const slot = actors.get(e.id) || create(e)
    slot.seen = frame
    const lost = e.severed || 0
    if (slot.lost !== lost) {
      const changed = lost & ~slot.lost
      for (const bit of [1, 2, 4, 8]) if (bit & changed) detach(e, bit)
      slot.thing.injury.lost = slot.lost = lost
    }
    const pose = infectedPose(e, game.state.time, dt, layout)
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
    animate(slot, e, pose, game.state.time)
  }
  updateParts(layout, dt)
  for (const [id, slot] of actors) {
    if (slot.seen === frame) continue
    destroy(slot.thing)
    actors.delete(id)
  }
}
