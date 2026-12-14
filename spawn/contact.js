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

export function contact(e, p, yaw, pitch, time, melee, reach = 1.93) {
  const ux = -sin(yaw) * cos(pitch), uy = sin(pitch), uz = -cos(yaw) * cos(pitch)
  const dx = p.x - e.x, dy = p.y - e.y, dz = p.z - e.z
  const aim = dy - (e.crawling ? .32 : 1.17) * e.scale
  const projection = -(ux * dx + uy * aim + uz * dz)
  if (melee) {
    const range = hypot(dx, dz)
    if (range > reach || projection < .5 * hypot(dx, aim, dz)) return null
    return { distance: range, point: { x: e.x, z: e.z,
      y: e.y + (e.crawling ? .34 * e.scale : max(.48, min(1.49 * e.scale, dy + uy * range))) }, part: 0 }
  }
  if (projection < -.04 || dx * dx + aim * aim + dz * dz - projection * projection > 2.65) return null
  const c = cos(e.yaw), s = sin(e.yaw), k = 1 / e.scale
  const px = (dx * c - dz * s) * k, py = dy * k, pz = (dx * s + dz * c) * k
  const vx = (ux * c - uz * s) * k, vy = uy * k, vz = (ux * s + uz * c) * k
  const t = e.crawling ? max(0, min(1, (time - e.crawlAt - .07) / .62)) : 0
  const prone = t * t * (3 - 2 * t)
  let nearest = Infinity, part = 0
  for (const z of zones) {
    if (z[0] > 0 && (e.severed & z[0])) continue
    const head = e.mutant && z[0] === -1
    const width = e.mutant ? z[0] === 1 ? 1.69 : 1.16 : 1
    const a = mix(z[4], z[10], prone) * width
    const b = mix(z[5], z[11], prone)
    const d = mix(z[6], z[12], prone) * (head ? 1.16 : 1)
    const x = (px - mix(z[1], z[7], prone)) / a
    const y = (py - mix(z[2], head ? .414 : z[8], prone)) / b
    const z0 = (pz - mix(z[3], head ? .44 : z[9], prone)) / d
    const rx = vx / a, ry = vy / b, rz = vz / d
    const ray = rx * rx + ry * ry + rz * rz
    const dot = x * rx + y * ry + z0 * rz
    const discriminant = dot * dot - ray * (x * x + y * y + z0 * z0 - 1)
    if (discriminant < 0 || dot >= 0) continue
    const distance = max(.04, (-dot - sqrt(discriminant)) / ray)
    if (distance < nearest) { nearest = distance; part = z[0] }
  }
  if (!Number.isFinite(nearest)) return null
  return { distance: nearest, part, point: {
    x: p.x + ux * nearest, y: p.y + uy * nearest, z: p.z + uz * nearest
  } }
}
