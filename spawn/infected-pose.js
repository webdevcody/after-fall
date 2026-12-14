// Native animation adapter. Clip names, phases and stride distances come
// directly from the two GLBs. The room already integrates and collides the
// feet, so any visual offset here must be relative to that moving anchor.
const { sin, cos, exp, hypot, min, max, atan2, PI } = Math
const degrees = 180 / PI
const clamp = (v, lo, hi) => min(hi, max(lo, v))
const damp = (a, b, k, dt) => b + (a - b) * exp(-k * dt)
const wrap = angle => atan2(sin(angle), cos(angle))

function smooth(a, b, t) {
  const u = clamp((t - a) / (b - a), 0, 1)
  return u * u * (3 - 2 * u)
}

function floorAt(layout, x, z, fallback) {
  if (!layout?.floors) return fallback
  for (const [x0, z0, x1, z1, y] of layout.floors) {
    if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return y
  }
  return 0
}

function blocked(layout, x, z, r) {
  if (!layout) return false
  const b = layout.bounds
  if (b && (x < b[0] + r || z < b[1] + r || x > b[2] - r || z > b[3] - r)) return true
  for (const [x0, z0, x1, z1] of layout.walls || []) {
    const dx = x - clamp(x, x0, x1), dz = z - clamp(z, z0, z1)
    if (dx * dx + dz * dz < r * r) return true
  }
  for (const [cx, cz, radius] of layout.obstacles || []) {
    if ((x - cx) ** 2 + (z - cz) ** 2 < (r + radius) ** 2) return true
  }
  return false
}

// Both authored falls travel down local -Z. Probe the landing arc once,
// choosing the clear side of walls, door frames and parked cars. Retain the
// incoming turn and velocity, with a smaller deflection on the larger rig.
function landing(e, p, layout) {
  const scale = e.scale, radius = (e.mutant ? .28 : .22) * scale
  const depth = (p.take ? 1.39 : 1.52) * scale
  const dx = e.vx + .34 * p.mx, dz = e.vz + .34 * p.mz
  const angle = hypot(dx, dz) > .03 ? wrap(atan2(-dx, -dz) - e.yaw) : 0
  const wanted = clamp(angle * .66 + .06 * p.turn, -1.12, 1.12)
  // run.js exponentially damps the remaining velocity at 7/s.
  let x = e.x + e.vx / 7, z = e.z + e.vz / 7
  if (blocked(layout, x, z, radius)) { x = e.x; z = e.z }
  let clearance = 0, heading = wanted
  const side = p.side < 0 ? -1 : 1
  for (const offset of [0, .3, -.3, .62, -.62, 1, -1, 1.33, -1.33, 1.57, -1.57]) {
    const turn = clamp(wanted + offset * side, -1.61, 1.61)
    const sx = sin(e.yaw + turn), sz = cos(e.yaw + turn)
    let i = 1
    while (i <= 6 && !blocked(layout, x - sx * depth * i / 6, z - sz * depth * i / 6, radius)) i++
    if (i > clearance) { heading = turn; clearance = i }
    if (i === 7) break
  }
  const sx = sin(e.yaw + heading), sz = cos(e.yaw + heading)
  const distance = depth * .8
  const floor = floorAt(layout, x, z, e.y)
  const support = floorAt(layout, x - sx * distance, z - sz * distance, floor)
  p.heading = heading
  p.slope = atan2(support - floor, distance) * degrees
  p.rate = clamp(1 + p.force * .058 + hypot(p.mx, p.mz) * .035 - (e.mutant ? .1 : 0), .9, 1.36)
}

export function infectedPose(e, time, dt, layout, owner = e) {
  // Network snapshots can be replaced on every tick. The visual proxy owns
  // its history so neither a join nor interpolation mutates network data.
  const p = owner.pose ??= {
    x: e.x, z: e.z, yaw: e.yaw, mx: 0, mz: 0, turn: 0, footSpeed: e.speed,
    take: e.variant, hits: 0, force: 0, side: 0, front: 0, started: -1
  }
  const t = max(0, time - e.actionAt)
  const changed = p.action !== e.action || p.started !== e.actionAt
  if (changed) {
    p.action = e.action
    p.started = e.actionAt
    if (e.action === 'fall' || e.action === 'hit' || e.action === 'shove') {
      const c = cos(e.yaw), s = sin(e.yaw)
      const strength = max(.01, hypot(e.vx, e.vz))
      p.side = (e.vx * c - e.vz * s) / strength
      p.front = (e.vx * s + e.vz * c) / strength
      p.force = min(5, strength / e.scale)
      p.hits = e.hitCount || p.hits + 1
      p.take = e.action !== 'fall' && Math.abs(p.side) > .18 ? (p.side > 0 ? '2' : '') :
        (p.hits % 2 ? e.variant : e.variant ? '' : '2')
      if (e.action === 'fall') landing(e, p, layout)
    }
  }

  let clip = e.action + e.variant, rate = 1
  let yaw = e.yaw, pitch = 0, roll = 0, y = e.y
  if (e.crawling) {
    p.buckleAt ??= e.crawlAt >= 0 ? e.crawlAt : time
    p.proneTake ??= e.severed & 4 ? '' : '2'
    const elapsed = time - p.buckleAt
    const take = p.proneTake
    if (e.action === 'fall') clip = 'sprawl' + take
    else if (elapsed < .87) clip = 'buckle' + take
    else if (e.action === 'lunge') {
      const hand = e.style === 'swipeL' ? '' : e.style === 'swipeR' ? '2' : take
      clip = 'snatch' + (e.severed & 1 ? '2' : e.severed & 2 ? '' : hand)
    }
    else if (e.action === 'grab') clip = 'struggle' + take
    else if (e.action === 'shove') clip = 'retreat' + take
    else {
      clip = 'crawl' + take
      if (e.action === 'walk') {
        const velocity = dt > 0 ? hypot(e.x - p.x, e.z - p.z) / dt : 0
        rate = clamp(velocity * (e.mutant ? 1.08 : 1.43) / (.746 * e.scale), .38, 1.8)
      } else rate = .26
    }
    if (e.action === 'hit' || e.action === 'fall') {
      const impulse = min(5.2, p.force * 2) * exp(-9 * t) * sin(18 * t)
      roll = -p.side * impulse
      pitch = p.front * impulse
    }
    p.x = e.x; p.z = e.z; p.yaw = e.yaw
    return { feetPosition: { x: e.x, y, z: e.z }, rotation: { yaw: yaw * degrees, pitch, roll }, clip, rate }
  }
  if (e.role === 'leaper' && ['climb','watch','pounce','land','pin','shove'].includes(e.action)) {
    clip = e.action === 'shove' ? 'repel' : e.action
  } else if (e.action === 'walk') {
    if (dt > 0 && !changed) {
      p.mx = damp(p.mx, (e.x - p.x) / dt, 17, dt)
      p.mz = damp(p.mz, (e.z - p.z) / dt, 17, dt)
      p.turn = damp(p.turn, clamp(wrap(e.yaw - p.yaw) / dt, -5, 5), 14, dt)
      p.footSpeed = damp(p.footSpeed, hypot(e.x - p.x, e.z - p.z) / dt, 20, dt)
    }
    const stride = e.mutant ? 1.322 / .91 : 1.082 / 1.23
    rate = clamp(p.footSpeed / (stride * e.scale), .08, 2.5)
    if (e.role === 'runner') {
      const burst = time - e.rushAt
      const sprint = burst >= .53 && burst < 1.47
      clip = sprint ? 'sprint' : 'jog'
      rate = sprint ? 1.01 : burst >= 0 && burst < .4 ? .64 : 1.06
    }
    roll = -p.turn * 1.14
  } else if (e.action === 'lunge') {
    // The original one-arm takes use opposite leads on the mutant. Match
    // the side selected by the encounter and the arm still on the model.
    if (e.role === 'boss' && e.style === 'shock') clip = 'shock'
    else if (e.style === 'swipeL' || e.style === 'swipeR' || (e.severed & 3)) {
      const left = e.severed & 1 ? false : e.severed & 2 ? true : e.style === 'swipeL'
      clip = 'lunge' + (left !== e.mutant ? '2' : '')
    } else clip = 'reach' + e.variant
  } else if (e.action === 'grab') {
    // A 1.15 s two-handed struggle, including the bite at 0.9 s.
    roll = .72 * sin(t * 5 + e.phase)
  } else if (e.action === 'hit' || e.action === 'shove') {
    const shoved = e.action === 'shove'
    clip = shoved ? 'shove' + e.variant : 'hit' + p.take
    rate = shoved ? 1 : .35 / .28
    const kick = min(21, p.force * 7) * exp(-(shoved ? 5 : 10) * t) * sin((shoved ? 10 : 21) * t)
    pitch = p.front * kick
    roll = -p.side * kick
    yaw -= p.side * kick / degrees
  } else if (e.action === 'fall') {
    clip = 'collapse' + p.take
    rate = min(1, p.rate)
    const phase = t * rate / 1.14
    const impulse = min(13, p.force * 4) * exp(-6 * t) * sin(13 * t)
    yaw += p.heading * smooth(0, .65, phase)
    pitch = p.front * impulse + p.slope * smooth(.44, .79, phase)
    roll = -p.side * impulse
    // Hips land before shoulders. Small, rapidly damped secondary motion
    // keeps the settled mesh aligned with the pavement and raised sidewalk.
    const contact = max(0, phase - .54)
    y += e.scale * min(.042, p.force * .014) * exp(-15 * contact) * max(0, sin(contact * 29))
  }
  if (e.action !== 'walk') {
    p.mx *= exp(-9 * dt); p.mz *= exp(-9 * dt); p.turn *= exp(-12 * dt)
  }
  p.x = e.x; p.z = e.z; p.yaw = e.yaw
  return { feetPosition: { x: e.x, y, z: e.z }, rotation: { yaw: yaw * degrees, pitch, roll }, clip, rate }
}
