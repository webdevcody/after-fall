import { leapTiming } from '../shared/leaper.js'

// Spawn renders stored motion on the GPU. The simulation uses compact local
// ellipsoids fitted to the standing and prone poses of the two exported rigs.
// Each row is [part, standing center + radii, crawling center + radii] in metres.
// +X is the infected's left arm, +Z is forward. Match injury.js slot bits.
const zones = [
  [-1, 0, 1.625, .08, .167, .193, .177, 0, .455, .375, .17, .175, .145],
  [0, 0, 1.202, .032, .228, .338, .189, 0, .27, .24, .23, .196, .33],
  [0, 0, .887, 0, .212, .223, .164, 0, .145, -.135, .227, .151, .247],
  ...[1, -1].flatMap(side => [
    [side === 1 ? 1 : 2, .317 * side, 1.097, .13, .126, .337, .178,
      .37 * side, .15, .31, .123, .148, .24],
    [side === 1 ? 4 : 8, .119 * side, .395, 0, .123, .404, .149,
      .23 * side, .115, -.68, .128, .121, .39]
  ])
]

const { cos, sin, max, min, sqrt, hypot } = Math
const mix = (a, b, t) => a + (b - a) * t

// Sampled from the same local poses as the stored clips. Each key holds
// [clip second, head centre height, forward reach]. The room already moves
// the root, including elevation during the mantle and the ballistic arc.
const poses = {
  climb: [[0, 1.51, .18], [.18, 1.37, .11], [1.55, 1.37, .11], [2, 1, .38], [leapTiming.climb, 1.02, .26]],
  watch: [[0, 1.02, .26]],
  pounce: [[0, 1.02, .26], [.58, .88, .28], [.79, 1.34, .24], [1.08, 1.18, .34],
    [1.44, 1.06, .39], [leapTiming.pounce, .96, .43]],
  pin: [[0, .75, .41]],
  land: [[0, .96, .43], [.18, .75, .4], [.59, 1.02, .26], [leapTiming.land, 1.51, .18]],
  shove: [[0, .75, .41], [.23, 1.46, -.1], [.92, 1.51, .18]]
}

function posture(e, time) {
  const keys = poses[e.action]
  if (!keys) return [1.5, .13]
  const t = max(0, time - e.actionAt)
  let prev = keys[0]
  for (let i = 1; i < keys.length; i++) {
    const next = keys[i]
    if (t <= next[0]) {
      const u = (t - prev[0]) / (next[0] - prev[0])
      return [mix(prev[1], next[1], u), mix(prev[2], next[2], u)]
    }
    prev = next
  }
  return [prev[1], prev[2]]
}

export function contact(e, p, yaw, pitch, time, melee, reach = 1.93) {
  const ux = -sin(yaw) * cos(pitch), uy = sin(pitch), uz = -cos(yaw) * cos(pitch)
  const dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z
  const leaping = e.role === 'leaper' && !e.crawling
  const pose = leaping ? posture(e, time) : null
  const crouch = pose ? pose[0] / 1.625 : 1
  const aim = dy - (e.crawling ? .32 : 1.17 * crouch) * e.scale
  const projection = -(ux * dx + uy * aim + uz * dz)
  if (melee) {
    const range = hypot(dx, dz)
    if (range > reach || ((e.leap || e.drop) && hypot(dx, aim, dz) > reach) || projection < .5 * hypot(dx, aim, dz)) return null
    const y = e.crawling ? .34 * e.scale : max(.48, min(1.49 * e.scale, dy + uy * range))
    return { distance: range, point: { x: e.x, z: e.z, y: e.y + y }, part: 0,
      zone: e.crawling || y > 1.02 * e.scale * crouch ? 'chest' : 'waist', side: 0 }
  }
  if (projection < -.04 || dx * dx + aim * aim + dz * dz - projection * projection > 2.65) return null
  const c = cos(e.yaw), s = sin(e.yaw), k = 1 / e.scale
  const px = (dx * c - dz * s) * k, py = dy * k, pz = (dx * s + dz * c) * k
  const vx = (ux * c - uz * s) * k, vy = uy * k, vz = (ux * s + uz * c) * k
  const t = e.crawling ? max(0, min(1, (time - e.crawlAt - .07) / .62)) : 0
  const prone = t * t * (3 - 2 * t)
  let nearest = Infinity, shape
  for (const z of zones) {
    if (z[0] > 0 && (e.severed & z[0])) continue
    const head = e.mutant && z[0] === -1
    const width = e.mutant ? z[0] === 1 ? 1.69 : 1.16 : leaping ? .87 : 1
    const a = mix(z[4], z[10], prone) * width
    const b = mix(z[5], z[11], prone) * (z[0] === -1 ? 1 : max(.62, crouch))
    const d = mix(z[6], z[12], prone) * (head ? 1.16 : 1)
    const x = (px - mix(z[1], z[7], prone)) / a
    const y = (py - mix(z[2] * crouch, head ? .414 : z[8], prone)) / b
    const lean = pose ? (pose[1] - .08) * (z[2] / 1.625) ** 2 : 0
    const z0 = (pz - mix(z[3] + lean, head ? .44 : z[9], prone)) / d
    const rx = vx / a, ry = vy / b, rz = vz / d
    const ray = rx * rx + ry * ry + rz * rz
    const dot = x * rx + y * ry + z0 * rz
    const discriminant = dot * dot - ray * (x * x + y * y + z0 * z0 - 1)
    if (discriminant < 0 || dot >= 0) continue
    const distance = max(.04, (-dot - sqrt(discriminant)) / ray)
    if (distance < nearest) { nearest = distance; shape = z }
  }
  if (!Number.isFinite(nearest)) return null
  // Preserve the winning ellipsoid while the pose is known. Heights alone
  // cannot distinguish a prone character's jacket from its waistband.
  const part = shape[0], sideX = px + vx * nearest
  const zone = part < 0 ? 'head' : part ? 'limb' : shape === zones[2] ? 'waist' : 'chest'
  const side = part > 0 ? (part & 5 ? -1 : 1) : Math.abs(sideX) > .064 ? -Math.sign(sideX) : 0
  return { distance: nearest, part, zone, side, point: {
    x: p.x + ux * nearest, y: p.y + uy * nearest, z: p.z + uz * nearest
  } }
}
