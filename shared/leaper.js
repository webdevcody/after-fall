// Fixed support coordinates and one simulation clock for both presentations.
// A successful pounce reserves one player and one ground point. Movement
// after the warning can evade the landing. There is no midair steering.
import { move, visible } from './navigation.js'

const { hypot, sin, cos, atan2, min, max, abs, PI } = Math
const clamp = x => max(0, min(1, x))
const angle = a => atan2(sin(a), cos(a))
const distance = (a, b) => hypot(a.x - b.x, a.z - b.z)
const mix = (a, b, u) => a + (b - a) * u
const feet = p => ({ x: p[0], y: p[1], z: p[2] })
const body = p => ({ x: p.x, y: p.y + 1, z: p.z })

export const leapTiming = {
  climb: 2.5, watch: 16, acquire: 1.4, windup: .76, flight: .98,
  pounce: 1.74, land: 1.18, firstHurt: .98
}

function ease(start, end, t) {
  const u = clamp((t - start) / (end - start))
  return u * u * (3 - 2 * u)
}

function footing(level, x, z, radius = .34) {
  if (!Number.isFinite(x + z)) return null
  const p = move(level, { x, z }, 0, 0, radius)
  if (hypot(p.x - x, p.z - z) > .01) return null
  p.y = level.height(x, z)
  return Number.isFinite(p.y) ? p : null
}

function valid(level, roof) {
  if (!roof || ![roof.base, roof.edge, roof.normal, roof.lip].every((v, i) =>
      Array.isArray(v) && v.length === (i === 2 ? 2 : 3) && v.every(Number.isFinite))) return false
  if (roof.corridor != null && (!Array.isArray(roof.corridor) || !roof.corridor.every(box =>
      Array.isArray(box) && box.length === 6 && box.every(Number.isFinite)))) return false
  const { base, edge, normal, lip } = roof
  return abs(hypot(...normal) - 1) < .02 && edge[1] - base[1] > 1.8 &&
    abs(edge[1] - lip[1]) < .25 && abs(level.height(base[0], base[2]) - base[1]) < .25 &&
    !!footing(level, base[0], base[2])
}

// Choose an exposed edge over the street the player is actually using.
// A second rooftop cannot open on top of an existing threat or teammate.
export function roofEntries(level, players, occupied = []) {
  const list = []
  if (!Array.isArray(level.rooftops)) return list
  for (const roof of level.rooftops) {
    if (!valid(level, roof) || occupied.includes(roof)) continue
    const base = feet(roof.base)
    let score = Infinity, nearest = Infinity
    for (const p of players) {
      const d = distance(base, p)
      const front = ((p.x - base.x) * roof.normal[0] + (p.z - base.z) * roof.normal[1]) / max(.01, d)
      nearest = min(nearest, d)
      if (front <= 0 || d > 22) continue
      const exposed = visible(level, body(base), body(p))
      const lane = landingPlan(level, roof, p)
      score = min(score, abs(d - 7.2) + 4 * (1 - front) + (exposed ? 0 : 7) + (lane ? 0 : 4))
    }
    if (nearest >= 5.7 && Number.isFinite(score)) list.push({ roof, score })
  }
  return list.sort((a, b) => a.score - b.score).map(p => p.roof)
}

export function flightPoint(roof, end, u) {
  const [x, y, z] = roof.edge
  u = clamp(u)
  // The first push is upward to carry the boots over the parapet.
  const travel = max(0, (u - .15) / .85)
  return {
    x: mix(x, end.x, travel),
    y: mix(y, end.y, u * u) + 5.7 * u * (1 - u),
    z: mix(z, end.z, travel)
  }
}

function clearFlight(level, roof, end) {
  const { lip, normal } = roof
  for (let i = 1; i <= 32; i++) {
    const p = flightPoint(roof, end, i / 32)
    const outward = (p.x - lip[0]) * normal[0] + (p.z - lip[2]) * normal[1]
    for (const [x, y, z, right, top, far] of roof.corridor ?? []) {
      if (p.x + .25 >= x && p.x - .25 <= right && p.z + .25 >= z && p.z - .25 <= far &&
          p.y + 1.44 >= y && p.y + .11 <= top) return false
    }
    if (outward < .32 && p.y >= lip[1]) continue
    for (const [x, z, r, h] of level.obstacles) {
      if (hypot(p.x - x, p.z - z) < r + .3 &&
          (h == null || p.y < level.height(x, z) + h + .08)) return false
    }
    for (const [l, n, r, f, h] of level.walls) {
      if (p.x < l - .3 || p.x > r + .3 || p.z < n - .3 || p.z > f + .3) continue
      if (h == null || p.y < level.height(p.x, p.z) + h + .08) return false
    }
  }
  return true
}

export function landingPlan(level, roof, target) {
  const { lip, normal, base } = roof
  const dx = target.x - lip[0], dz = target.z - lip[2], d = hypot(dx, dz)
  if (!Number.isFinite(d) || d < 2.55 || d > 8.25 || dx * normal[0] + dz * normal[1] < .63 * d) return null
  const eye = { x: base[0], y: lip[1] + .92, z: base[2] }
  if (!visible(level, eye, body(target))) return null
  const end = footing(level, target.x - dx / d * .78, target.z - dz / d * .78)
  if (!end || !visible(level, body(end), body(target)) || !clearFlight(level, roof, end)) return null
  return end
}

// Visibility to a perched body is clipped at the physical roof edge. The
// street collision wall below that edge may have no finite height metadata.
export function roofVisible(level, roof, from, to) {
  const { lip, normal } = roof
  const side = p => (p.x - lip[0]) * normal[0] + (p.z - lip[2]) * normal[1]
  const near = side(from), far = side(to)
  if (near <= .02 || far > .05 || far >= near) return false
  const u = clamp((near - .02) / (near - far))
  const rim = { x: mix(from.x, to.x, u), y: mix(from.y, to.y, u), z: mix(from.z, to.z, u) }
  return rim.y >= lip[1] && visible(level, from, rim)
}

function dismount(level, roof) {
  const { normal, lip, base } = roof
  for (const d of [2.25, 1.55, 1, .68]) {
    const end = footing(level, lip[0] + d * normal[0], lip[2] + d * normal[1])
    if (end && clearFlight(level, roof, end)) return end
  }
  return feet(base)
}

export function beginLeap(roof) {
  return {
    roof, action: 'climb', elapsed: 0, yaw: atan2(-roof.normal[0], -roof.normal[1]),
    targetId: 0, armed: false, mark: null, end: null
  }
}

function climb(l, p) {
  const { base, edge, lip, normal } = l.roof
  const t = clamp(l.elapsed / leapTiming.climb)
  const pull = ease(.78, .975, t)
  const stroke = clamp((t - .05) / .60)
  // Three uneven pulls, each with a brief hold while the free arm reaches.
  const progress = stroke - .034 * sin(stroke * 6 * PI)
  p.x = mix(base[0], edge[0], pull)
  p.z = mix(base[2], edge[2], pull)
  p.y = mix(base[1], lip[1] - 1.35, progress) +
    1.39 * ease(.65, .90, t) + (edge[1] - lip[1] - .04) * ease(.9, 1, t)
  l.yaw = atan2(-normal[0], -normal[1]) + PI * ease(.86, 1, t)
}

function watch(l, level, players, dt) {
  const { base, normal } = l.roof
  let closest, nearest = Infinity, plan, victim, range = Infinity
  for (const player of players) {
    const p = player.feet, d = hypot(p.x - base[0], p.z - base[2])
    if (d < nearest) { nearest = d; closest = player }
    if (!player.ready || d >= range || l.elapsed >= leapTiming.watch) continue
    const point = landingPlan(level, l.roof, p)
    if (!point) continue
    plan = point
    victim = player
    range = d
  }
  const target = victim ?? closest
  const facing = atan2(normal[0], normal[1])
  if (target) {
    const heading = atan2(target.feet.x - base[0], target.feet.z - base[2])
    const aim = facing + max(-1.35, min(1.35, angle(heading - facing)))
    l.yaw += angle(aim - l.yaw) * (1 - Math.exp(-6 * dt))
    l.targetId = target.id
  }
  if (!victim && l.elapsed < leapTiming.watch) return
  if (victim && l.elapsed < leapTiming.acquire) return
  l.action = 'pounce'
  l.elapsed = 0
  l.end = plan ?? dismount(level, l.roof)
  l.armed = !!victim
  l.targetId = victim?.id ?? 0
  l.mark = victim ? { x: victim.feet.x, z: victim.feet.z } : null
  l.startYaw = l.yaw
  l.turn = angle(atan2(l.end.x - l.roof.edge[0], l.end.z - l.roof.edge[2]) - l.yaw)
}

// A player's ready flag excludes other pending attacks, grabs and grace.
// Return the action after moving the authoritative feet for this tick.
export function advanceLeap(level, l, dt, p, players) {
  l.elapsed += dt
  if (l.action === 'climb') {
    climb(l, p)
    if (l.elapsed >= leapTiming.climb) {
      l.action = 'watch'
      l.elapsed = 0
    }
  } else if (l.action === 'watch') {
    watch(l, level, players, dt)
  } else if (l.action === 'pounce') {
    const victim = players.find(g => g.id === l.targetId)
    if (!victim?.ready) l.armed = false
    l.yaw = l.startYaw + l.turn * ease(0, .34, l.elapsed)
    const u = (l.elapsed - leapTiming.windup) / leapTiming.flight
    Object.assign(p, flightPoint(l.roof, l.end, u))
    if (l.elapsed >= leapTiming.pounce) {
      const q = victim?.feet
      const hit = l.armed && q && distance(q, l.mark) < .85 && distance(p, q) < 1.34 &&
        distance(p, q) > .42 && abs(q.y - p.y) < .46 && visible(level, body(p), body(q))
      l.action = hit ? 'pin' : 'land'
      if (hit) l.yaw = atan2(q.x - p.x, q.z - p.z)
      l.elapsed = 0
    }
  }
  return l.action
}

// Interruptions release the target immediately. The body still has to
// reach the street before ordinary ground movement can resume.
export function beginDrop(level, l, p) {
  if (l.action === 'pounce' && l.elapsed > leapTiming.windup) {
    // Momentum carries the interrupted actor over the same surveyed lane,
    // including any cars or awnings underneath. Landing can no longer pin.
    return { roof: l.roof, end: l.end, elapsed: 0, duration: leapTiming.pounce - l.elapsed }
  }
  const end = feet(l.roof.base)
  end.y = level.height(end.x, end.z)
  const duration = max(.16, Math.sqrt(2 * max(0, p.y - end.y) / 13))
  return { start: { x: p.x, y: p.y, z: p.z }, end, elapsed: 0, duration }
}

export function advanceDrop(drop, dt, p) {
  drop.elapsed += dt
  if (drop.roof) {
    const t = 1 - (drop.duration - drop.elapsed) / leapTiming.flight
    Object.assign(p, flightPoint(drop.roof, drop.end, t))
    return drop.elapsed >= drop.duration
  }
  const u = clamp(drop.elapsed / drop.duration)
  p.x = mix(drop.start.x, drop.end.x, ease(0, .5, u))
  p.z = mix(drop.start.z, drop.end.z, ease(0, .5, u))
  p.y = mix(drop.start.y, drop.end.y, u * u)
  return u >= 1
}
