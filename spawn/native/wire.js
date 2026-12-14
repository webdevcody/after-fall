// Numeric, bounded snapshots keep player messages out of the game protocol.
// Field order on both ends comes from these tables. The room sends deltas,
// so fixed slots do not need per-frame JSON or separate enemy RPCs.
export const colors = ['blue', 'amber', 'green', 'pink']
export const buttons = ['start', 'pause', 'fire', 'aim', 'jump', 'sprint', 'crouch', 'light', 'reload',
  'collect', 'cycle', 'pistol', 'knife', 'scatter', 'carbine']
const modes = ['menu', 'playing', 'paused', 'dead']
const items = ['pistol', 'knife', 'scatter', 'carbine']
const prompts = ['', 'SPACE · Shove', 'E · Medical kit', 'E · Ammo', 'E · Scattergun', 'E · Carbine',
  'E · Scattergun ammo', 'E · Carbine ammo']
const actions = ['idle', 'walk', 'lunge', 'grab', 'shove', 'hit', 'fall']
const strikes = ['grab', 'swipeL', 'swipeR', 'maul']
const scalars = ['time', 'health', 'ammo', 'capacity', 'reserve', 'wave', 'waveTime', 'waveDuration',
  'waveProgress', 'score', 'kills', 'remaining', 'bestWave', 'bestScore', 'teamKills', 'teamWave',
  'teamActive', 'teamSize', 'respawnIn', 'speed', 'reloadDuration', 'roll', 'eye', 'deathElapsed',
  'exertion', 'breathPhase', 'growlId']
const events = ['hurtAt', 'swingAt', 'weaponAt', 'shotAt', 'shoveAt', 'hitAt', 'reloadAt', 'deathAt',
  'pickupAt', 'growlAt', 'killAt', 'respawnAt']
const flags = ['moving', 'running', 'grounded', 'aiming', 'crouching', 'grabbed', 'lowGrab', 'reloading',
  'flashlight', 'knifeHit', 'reducedMotion']
const inertia = ['x', 'y', 'z', 'roll', 'low', 'alert', 'activity']
const infected = ['id', 'x', 'y', 'z', 'vx', 'vz', 'yaw', 'hp', 'phase', 'scale', 'speed',
  'impact', 'actionAt', 'attackAt', 'until', 'severed', 'severedAt', 'severedPart', 'crawlAt',
  'targetId', 'hitX', 'hitY', 'hitZ', 'hitPart', 'hitCount', 'hitBy', 'hitAt', 'deathAt', 'generation']
export const seatStride = 72
export const enemyStride = 36

// Each edge has a four-bit serial. A press followed by a release between
// snapshots is still observed once, and a held button cannot repeat a shove.
export function sample(panel, signal) {
  let pulse = panel.pulse, extra = panel.extra, down = 0
  for (let i = 0; i < buttons.length; i++) {
    const key = buttons[i], button = panel[key]
    if (button.held || signal.held[key] || key === 'aim' && panel.alternate.held) down |= 1 << i
    if (!button.pressed && !signal[key]) continue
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
    pressed[buttons[i]] = !!((delta >>> (i % 8 * 4)) & 15)
    held[buttons[i]] = !stale && !!(panel.down & (1 << i))
  }
  member.pulse = panel.pulse
  member.extra = panel.extra
  return {
    pressed, held, seat: member.seat,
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
  data[i++] = prompts.indexOf(s.prompt)
  for (const name of scalars) data[i++] = s[name] ?? 0
  for (const name of events) data[i++] = s[name] ?? -100
  let mask = 0
  for (let j = 0; j < flags.length; j++) if (s[flags[j]]) mask |= 1 << j
  data[i++] = mask
  for (const name of inertia) data[i++] = s.inertia?.[name] ?? 0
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
  s.prompt = prompts[data[i++]] || ''
  for (const name of scalars) s[name] = data[i++]
  for (const name of events) s[name] = data[i++]
  const mask = data[i++]
  for (let j = 0; j < flags.length; j++) s[flags[j]] = !!(mask & (1 << j))
  s.inertia ??= {}
  for (const name of inertia) s.inertia[name] = data[i++]
  return s
}

export function writeEnemy(data, index, e) {
  let i = index * enemyStride
  for (const name of infected) data[i++] = e[name] ?? (name.endsWith('At') ? -100 : 0)
  data[i++] = e.mutant ? 1 : 0
  data[i++] = e.crawling ? 1 : 0
  data[i++] = e.variant ? 1 : 0
  data[i++] = actions.indexOf(e.action)
  data[i++] = strikes.indexOf(e.style)
}

export function readEnemy(data, index) {
  const e = {}
  let i = index * enemyStride
  for (const name of infected) e[name] = data[i++]
  e.mutant = !!data[i++]
  e.kind = e.mutant ? 'mutant' : 'walker'
  e.crawling = !!data[i++]
  e.variant = data[i++] ? '2' : ''
  e.action = actions[data[i++]]
  e.style = strikes[data[i++]] || 'grab'
  return e
}
