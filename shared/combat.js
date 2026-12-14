// Shared by both simulations. Only the part of a frame after the quiet
// period heals. Never revive a dead player by running the recovery clock.
export function regain(health, sinceDamage, dt) {
  if (health <= 0) return 0
  const healing = Math.max(0, Math.min(dt, sinceDamage - 5))
  return Math.min(100, health + healing * 6)
}

export const strikeGrace = .8

// No mutable RNG stream. Each infected has its own cadence, including one
// grab per five attacks, with a change of rhythm when it starts crawling.
const beats = ['grab', 'swipeL', 'maul', 'swipeR', 'swipeL']
export function attackStyle(enemyId, attempt = 0, crawling = false) {
  const seed = Math.max(0, enemyId - 1)
  const step = crawling ? 2 : 1
  const beat = beats[(seed + attempt * (seed % 2 ? 5 - step : step)) % beats.length]
  if (beat === 'swipeL' || beat === 'swipeR') {
    const mirror = Math.floor((seed + attempt) / beats.length) % 2
    if (mirror) return beat === 'swipeL' ? 'swipeR' : 'swipeL'
  }
  return beat
}

// Start range and follow-through are separate. Lock heading at the windup,
// then check actual position at contact so a sidestep can always evade it.
const attacks = {
  grab:   [1.15, 10, 16, .42, 1.19, .61],
  swipeL: [1,    14, 20, .45, 1.23, .83],
  swipeR: [1.1,  18, 23, .51, 1.25, .89],
  maul:   [1.32, 24, 30, .65, 1.16, .69]
}
export function attackProfile(style, mutant = false) {
  const [duration, light, heavy, recovery, reach] = attacks[style]
  return { duration, contact: .46 * duration, damage: mutant ? heavy : light, recovery, reach }
}

export function strikeLands(style, forward, sideways, scale = 1, crawling = false) {
  const [, , , , reach, width] = attacks[style]
  const radius = (reach + .16 - (crawling ? .07 : 0)) * scale
  return forward > 0 && Math.abs(sideways) <= Math.min(width * scale, forward * 1.22) &&
    forward * forward + sideways * sideways <= radius * radius
}
