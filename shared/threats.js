// Only the director requests a special. Unscheduled co-op reinforcements use
// the base species so adding a friend cannot create a second boss or rush.
export function scheduledKind(kind, wave, entry) {
  if (wave < 2) return kind
  const bossWave = wave % 4 === 0
  if (bossWave && entry === 0) return 'boss'
  if (wave >= 5 && entry % (wave < 8 ? 20 : 16) === 1) return 'leaper'
  const cycle = wave < 4 ? 6 : wave < 8 ? 5 : 4
  const offset = bossWave ? 2 : 0
  return entry >= offset && (entry - offset) % cycle === 0 ? 'runner' : kind
}

export function threatProfile(kind, wave = 1, serial = 0, teammates = 0, random = Math.random) {
  const role = kind === 'zombie' ? 'walker' : kind
  const mutant = role === 'mutant' || role === 'boss'
  // Vary the stride separately from height. A fixed seed is useful when
  // replaying a room and the serial keeps two neighbouring runners distinct.
  const speed = (random() - .5) * .288
  const scale = .965 + .07 * random()
  if (role === 'leaper') {
    return { role, mutant: false, hp: 76, scale: .98,
      speed: 1.56 + speed, damageScale: 1, points: 185 }
  }
  if (role === 'boss') {
    const allies = Math.max(0, Math.min(3, teammates))
    const tier = Math.max(0, Math.min(4, Math.floor(wave / 4) - 1))
    return { role, mutant, hp: 420 + 105 * allies + 45 * tier,
      scale: 1.36, speed: 1.39 + .045 * tier, damageScale: 1.05, points: 750 }
  }
  if (role === 'runner') {
    return { role, mutant, hp: 48, scale: .94 * scale,
      speed: 2.04 + speed + .04 * (serial % 3), damageScale: .82, points: 125 }
  }
  return { role, mutant, hp: mutant ? 132 : 64, scale: mutant ? 1.116 * scale : scale,
    speed: (mutant ? 1.58 : 1.26) + speed, damageScale: 1, points: mutant ? 175 : 100 }
}

function smooth(x) {
  x = Math.min(1, Math.max(0, x))
  return x * x * (3 - 2 * x)
}

// The timestamp is the warning, not peak velocity. The smaller runner
// compresses for .4 s, accelerates, and has to recover between attempts.
export function runnerPace(e, time, distance, clearPath) {
  if (e.role !== 'runner' || e.crawling) return e.speed
  if (clearPath && distance > 4.1 && distance < 9.5 && time >= (e.rushReady ?? 0) &&
      time - e.rushAt >= 4.25) e.rushAt = time
  const age = time - e.rushAt
  if (age < 0 || age > 1.97) return e.speed
  if (age < .4) return e.speed * (.48 + .52 * (1 - smooth(age / .13)))
  const burst = smooth((age - .4) / .24) * (1 - smooth((age - 1.23) / .36))
  const brake = clearPath ? smooth((distance - 1.4) / .95) : 0
  const recovery = 1 - .31 * smooth((age - 1.32) / .24) * (1 - smooth((age - 1.56) / .41))
  return recovery * (e.speed + (3.94 - e.speed) * burst * brake)
}

export const shock = {
  duration: 2, contact: .92, recovery: .76, cooldown: 6, radius: 3.05
}

export function canShock(e, time, distance) {
  return e.role === 'boss' && !e.crawling && ((e.severed ?? e.lost) & 3) !== 3 &&
    time >= e.shockReady && distance <= 2.55
}

// A short jump, cover or a couple of running steps during the windup
// avoids the ground pulse. Callers own the visibility and grace checks.
export function shockDamage(distance, height) {
  if (distance >= shock.radius || Math.abs(height) > .47) return 0
  return Math.round(34 - 18 * smooth((distance - .9) / (shock.radius - .9)))
}
