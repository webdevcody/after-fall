import { layout } from './assets.js'
import { createMatch } from '../run.js'
import { colors, stockTypes, command, writeSeat, writeEnemy, seatStride, enemyStride } from './wire.js'

// This property lives on the single encounter in match.yml. Only Spawn's
// room device writes it. Joining a running encounter reads a full frame,
// including the shared pickup clocks, without starting a second director.
export const server = true
export const schema = {
  blue: 'player', amber: 'player', green: 'player', pink: 'player',
  seats: 'f32[288]', infected: 'f32[1080]', stock: 'f32[16]', stockType: 'u8[16]',
  count: 'u8', round: 'u32', frame: 'u32'
}

const members = new Map()
// The server protects typed state from references crossing module boundaries.
// Serialize into scratch space, then commit only through this schema's owner.
const seatData = new Float32Array(4 * seatStride)
const enemyData = new Float32Array(30 * enemyStride)
let match, nextId = 1, invalid = 0

function occupants(dt) {
  const present = new Map(), occupied = new Set()
  for (const t of having('player', 'arena')) {
    if (t.player && t.arena.session) present.set(t.player, t.arena)
  }
  for (const [who, m] of members) {
    const panel = present.get(who)
    if (!panel || m.session !== panel.session) members.delete(who)
    else occupied.add(m.seat)
  }
  const inputs = new Map()
  for (const [who, panel] of present) {
    let m = members.get(who)
    if (!m) {
      let seat = 0
      while (occupied.has(seat)) seat++
      if (seat >= colors.length) continue
      occupied.add(seat)
      m = { seat, id: nextId++, session: panel.session, age: 0,
        heartbeat: panel.heartbeat, pulse: panel.pulse, extra: panel.extra }
      members.set(who, m)
    }
    // A device that stops submitting frames cannot leave sprint, fire or
    // zoom stuck. A disconnected device disappears from having entirely.
    m.age = m.heartbeat === panel.heartbeat ? m.age + dt : 0
    m.heartbeat = panel.heartbeat
    inputs.set(m.id, command(panel, m))
  }
  return inputs
}

export function step(t, dt) {
  const shared = t.matchState
  if (!match) match = createMatch(layout, Math.random)
  match.step(dt, occupants(dt))
  const seats = [null, null, null, null]
  for (const [who, m] of members) {
    const game = match.players.get(m.id)
    if (!game) continue
    seats[m.seat] = who
    writeSeat(seatData, m.seat, m.id, game)
  }
  for (let i = 0; i < seatData.length; i++) {
    const sample = seatData[i]
    if (Number.isFinite(sample) && sample !== shared.seats[i]) shared.seats[i] = sample
  }
  shared.blue = seats[0]
  shared.amber = seats[1]
  shared.green = seats[2]
  shared.pink = seats[3]
  const count = Math.min(30, match.enemies.length)
  for (let i = 0; i < count; i++) writeEnemy(enemyData, i, match.enemies[i])
  for (let i = 0; i < count * enemyStride; i++) {
    // A malformed sample must never interrupt the rest of a room update.
    // Hold its last valid value and retain the first failing channel for
    // developer-room diagnosis, even after the affected actor despawns.
    const sample = enemyData[i]
    if (!Number.isFinite(sample)) {
      if (!invalid) invalid = i + 1
      continue
    }
    if (sample !== shared.infected[i]) shared.infected[i] = sample
  }
  for (let i = 0; i < match.supplies.length; i++) {
    const p = match.supplies[i]
    if (Number.isFinite(p.readyAt)) shared.stock[i] = p.readyAt
    shared.stockType[i] = stockTypes.indexOf(p.type)
  }
  shared.stock[15] = invalid
  shared.count = count
  shared.round = match.round
  shared.frame = (shared.frame + 1) >>> 0
}
