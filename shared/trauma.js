// Both renderers use the local player's current injury, including recovery.
export function injuryLevel(health) {
  return Math.max(0, Math.min(1, 1 - health / 100))
}

// One complete lub-dub cue per beat. Integrating phase keeps the rhythm
// continuous under repeated hits, healing and network health updates.
export function createPulse() {
  let phase = 0, active = false
  function reset() {
    active = false
    phase = 0
  }
  function advance(health, dt) {
    const injury = injuryLevel(health)
    if (!(health > 0 && injury > 0)) {
      reset()
      return 0
    }
    const bpm = 78 + 76 * Math.sqrt(injury)
    // Let the immediate impact through before the first heartbeat.
    if (!active) {
      active = true
      phase = 1 - .135 * bpm / 60
    }
    phase += Math.min(.15, dt) * bpm / 60
    if (phase < 1) return 0
    phase -= 1
    return .11 * Math.min(1, injury * 14) + .155 * Math.sqrt(injury)
  }
  return { advance, reset }
}
