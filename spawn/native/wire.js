import { equipment, pickupPrompt } from '../run.js'

// Numeric, bounded snapshots keep player messages out of the game protocol.
// Field order on both ends comes from these tables. The room sends deltas,
// so fixed slots do not need per-frame JSON or separate enemy RPCs.
export const colors = ['blue', 'amber', 'green', 'pink']
export const buttons = ['start', 'pause', 'fire', 'aim', 'jump', 'sprint', 'crouch', 'light', 'reload',
  'collect', 'slot1', 'slot2', 'slot3', 'quick']
const modes = ['menu', 'playing', 'paused', 'dead']
const items = ['pistol', 'knife', 'scatter', 'carbine', 'ak', 'deagle', 'sword', 'sledge']
export const stockTypes = ['', 'health', 'ammo', ...items]
const roles = ['walker', 'mutant', 'runner', 'boss', 'leaper']
const actions = ['idle', 'walk', 'lunge', 'grab', 'shove', 'hit', 'fall', 'climb', 'watch', 'pounce', 'land', 'pin']
const strikes = ['grab', 'swipeL', 'swipeR', 'maul', 'shock']
const scalars = ['time', 'health', 'ammo', 'capacity', 'reserve', 'wave', 'waveTime', 'waveDuration',
  'waveProgress', 'score', 'kills', 'remaining', 'bestWave', 'bestScore', 'teamKills', 'teamWave',
  'teamActive', 'teamSize', 'respawnIn', 'speed', 'reloadDuration', 'roll', 'eye', 'deathElapsed',
  'exertion', 'breathPhase', 'growlId']
const events = ['hurtAt', 'swingAt', 'weaponAt', 'shotAt', 'shoveAt', 'hitAt', 'reloadAt', 'deathAt',
  'pickupAt', 'growlAt', 'killAt', 'respawnAt']
const flags = ['moving', 'running', 'grounded', 'aiming', 'crouching', 'grabbed', 'lowGrab', 'reloading',
  'flashlight', 'knifeHit', 'reducedMotion', 'pinned']
// Keep the original twelve flags at their fixed offsets. The upper five
// bits track per-item paint and are zero in snapshots from older rooms.
// The entire 17-bit value is exactly representable in a Float32 channel.
const paintShift = 12
const paintMask = 31
const inertia = ['x', 'y', 'z', 'roll', 'low', 'alert', 'activity']
const infected = ['id', 'x', 'y', 'z', 'vx', 'vz', 'yaw', 'hp', 'phase', 'scale', 'speed',
  'impact', 'actionAt', 'attackAt', 'until', 'severed', 'severedAt', 'severedPart', 'crawlAt',
  'targetId', 'hitX', 'hitY', 'hitZ', 'hitPart', 'hitCount', 'hitBy', 'hitAt', 'deathAt', 'generation']
const lastLimb = infected.indexOf('severedPart')
export const seatStride = 72
export const enemyStride = 36

// Each edge has a four-bit serial. A press followed by a release between
// snapshots is still observed once, and a held button cannot repeat a shove.
export function sample(panel, signal) {
  let pulse = panel.pulse, extra = panel.extra, down = 0
  // Never carry an action from a menu or a pause/resume click into play.
  const blocked = signal.playing === false || signal.pause || panel.pause?.pressed
  for (let i = 0; i < buttons.length; i++) {
    const key = buttons[i], button = panel[key]
    if (!button || (blocked && key !== 'start' && key !== 'pause')) continue
    if (button.held || signal.held[key] || key === 'aim' && panel.alternate.held) down |= 1 << i
    if (!button.pressed && !signal[key]) continue
    // A fresh tap which already ended still has a press edge. Ignore key
    // repeats while held, even when they arrive after the swap completes.
    if (key === 'quick' && button.held && (panel.down & (1 << i))) continue
    const shift = i % 8 * 4
    let word = i < 8 ? pulse : extra
    word = (word & ~(15 << shift)) | ((((word >>> shift) + 1) & 15) << shift)
    if (i < 8) pulse = word
    else extra = word
  }
  panel.pulse = pulse >>> 0
  panel.extra = extra >>> 0
  panel.down = down
  panel.horizontal = panel.move.right
  panel.forward = panel.move.forward
  panel.heading = panel.look.turn
  panel.pitch = panel.look.tilt
}

const bound = (v, n) => Number.isFinite(v) ? Math.min(n, Math.max(-n, v)) : 0
export function command(panel, member) {
  const pressed = {}, held = {}
  const stale = member.age > .6
  for (let i = 0; i < buttons.length; i++) {
    const delta = i < 8 ? panel.pulse ^ member.pulse : panel.extra ^ member.extra
    pressed[buttons[i]] = !stale && !!((delta >>> (i % 8 * 4)) & 15)
    held[buttons[i]] = !stale && buttons[i] !== 'quick' && !!(panel.down & (1 << i))
  }
  member.pulse = panel.pulse
  member.extra = panel.extra
  return {
    pressed, held, stale, seat: member.seat,
    axes: { moveX: stale ? 0 : bound(panel.horizontal, 1), moveZ: stale ? 0 : bound(panel.forward, 1) },
    yaw: bound(panel.heading, 100000), pitch: bound(panel.pitch, 1.48),
    reducedMotion: panel.reduced, bestWave: panel.bestWave, bestScore: panel.bestScore
  }
}

export function writeSeat(data, seat, id, game) {
  const { state: s, feet, camera: c } = game
  let i = seat * seatStride
  data[i++] = id
  data[i++] = feet.x
  data[i++] = feet.y
  data[i++] = feet.z
  data[i++] = c.position.y
  data[i++] = c.rotation.y
  data[i++] = c.rotation.x
  data[i++] = c.rotation.z
  data[i++] = c.basePitch
  data[i++] = c.fov
  data[i++] = modes.indexOf(s.mode)
  data[i++] = items.indexOf(s.weapon)
  data[i++] = stockTypes.indexOf(s.promptType || '')
  for (const name of scalars) data[i++] = s[name] ?? 0
  for (const name of events) data[i++] = s[name] ?? -100
  let mask = (s.insertMask & paintMask) << paintShift
  for (let j = 0; j < flags.length; j++) if (s[flags[j]]) mask |= 1 << j
  data[i++] = mask
  for (const name of inertia) data[i++] = s.inertia?.[name] ?? 0
  // A selected empty slot reserves a destination but does not swap hands.
  // The authority therefore sends the three slots separately from s.weapon.
  data[i++] = s.selectedSlot
  data[i++] = s.lastGunSlot
  data[i++] = stockTypes.indexOf(s.pickupType || '')
  for (const item of s.slots) {
    data[i++] = items.indexOf(item)
    data[i++] = s.inventory[item]?.ammo ?? 0
    data[i++] = s.inventory[item]?.reserve ?? 0
  }
}

export function readSeat(data, seat, s) {
  let i = seat * seatStride
  s.seat = seat
  s.id = data[i++]
  s.x = data[i++]
  s.y = data[i++]
  s.z = data[i++]
  s.cameraY = data[i++]
  s.yaw = data[i++]
  s.pitch = data[i++]
  s.tilt = data[i++]
  s.basePitch = data[i++]
  s.fov = data[i++]
  s.mode = modes[data[i++]]
  s.weapon = items[data[i++]]
  s.promptType = stockTypes[data[i++]] || ''
  for (const name of scalars) s[name] = data[i++]
  for (const name of events) s[name] = data[i++]
  const mask = data[i++]
  for (let j = 0; j < flags.length; j++) s[flags[j]] = !!(mask & (1 << j))
  s.insertMask = (mask >>> paintShift) & paintMask
  s.inertia ??= {}
  for (const name of inertia) s.inertia[name] = data[i++]
  s.selectedSlot = data[i++]
  s.lastGunSlot = data[i++]
  s.pickupType = stockTypes[data[i++]] || ''
  s.slots = []
  s.inventory = {}
  for (let slot = 0; slot < 3; slot++) {
    const item = items[data[i++]] || null
    const ammo = data[i++], reserve = data[i++]
    s.slots.push(item)
    if (item) s.inventory[item] = { ammo, reserve, capacity: equipment[item].capacity }
  }
  s.prompt = s.grabbed ? 'SPACE · Shove' : s.promptType ? pickupPrompt(s, s.promptType) : ''
  return s
}

export function writeEnemy(data, index, e) {
  let i = index * enemyStride
  for (const name of infected) data[i++] = e[name] ?? (name.endsWith('At') ? -100 : 0)
  // This channel's low nibble is the original last-limb value. The upper
  // bits never affect simulation. 20 bits are exact on the f32 transport.
  if (e.hitWeapon) {
    const side = e.hitSide < 0 ? 1 : e.hitSide > 0 ? 2 : 0
    const turn = Math.round((e.hitTurn || 0) * (128 / Math.PI)) & 255
    data[index * enemyStride + lastLimb] = (e.severedPart & 15) |
      ((items.indexOf(e.hitWeapon) + 1) << 4) | (e.hitZone === 'waist' ? 256 : 0) |
      (side << 9) | (turn << 11) | (e.hitZone === 'chest' ? 1 << 19 : 0)
  }
  data[i++] = e.mutant ? 1 : 0
  data[i++] = e.crawling ? 1 : 0
  data[i++] = e.variant ? 1 : 0
  data[i++] = actions.indexOf(e.action)
  data[i++] = strikes.indexOf(e.style)
  data[i++] = roles.indexOf(e.role || (e.mutant ? 'mutant' : 'walker'))
  data[i++] = e.rushAt ?? -100
}

export function readEnemy(data, index) {
  const e = {}
  let i = index * enemyStride
  for (const name of infected) e[name] = data[i++]
  const stamp = e.severedPart
  e.severedPart = stamp & 15
  e.hitWeapon = items[((stamp >>> 4) & 15) - 1]
  e.hitZone = stamp & 256 ? 'waist' : stamp & (1 << 19) ? 'chest' :
    e.hitPart < 0 ? 'head' : e.hitPart ? 'limb' : 'chest'
  e.hitSide = stamp & 512 ? -1 : stamp & 1024 ? 1 : 0
  if (e.hitWeapon) e.hitTurn = ((stamp >>> 11) & 255) * (Math.PI / 128)
  e.mutant = !!data[i++]
  e.kind = e.mutant ? 'mutant' : 'zombie'
  e.crawling = !!data[i++]
  e.variant = data[i++] ? '2' : ''
  e.action = actions[data[i++]]
  e.style = strikes[data[i++]] || 'grab'
  e.role = roles[data[i++]] || (e.mutant ? 'mutant' : 'walker')
  e.rushAt = data[i++]
  return e
}
