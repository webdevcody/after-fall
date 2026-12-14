export const schema = { lost: 'u8', piece: 'u8', style: 'u8', role: 'u8', charge: 'f32', fracture: 'u8' }
export const local = true
export const textures = { afWear: { source: '@asset:spawn/creatures/weathering.png' } }

export function styleOf(e) {
  return e.mutant ? 8 : e.role === 'leaper' ? 9 : e.role === 'runner' ? (e.id % 2 ? 6 : 2) : e.id & 7
}

// Stored models are scaled against the whole file, including hidden outfits.
export const modelHeight = e => e.mutant ? 2.02043 : 1.87128

export function appearance(e, lost = 0, piece = 0) {
  const role = e.role === 'leaper' ? 3 : e.role === 'boss' ? 2 : e.role === 'runner' ? 1 : 0
  return { lost, piece, role, charge: 0, style: styleOf(e), fracture: 0 }
}

// One GLB per species. The material mask shows just the removed part on a
// short-lived, independently tumbling copy. No extra model downloads.
const fragments = []
const { sin, cos, min, max, exp } = Math

export function clearParts() {
  for (const part of fragments) destroy(part.thing)
  fragments.length = 0
}

export function detach(e, bit, time) {
  if (fragments.length >= 8) destroy(fragments.shift().thing)
  const arm = bit < 4, side = (bit === 1 || bit === 4) ? 1 : -1
  const scale = e.scale
  const data = {
    at: [1, e.x, e.y, e.z], size: [.72 * scale, scale * modelHeight(e), .65 * scale],
    rotation: [0, Math.PI + e.yaw, 0], passable: true, injury: appearance(e, 0, bit)
  }
  const thing = e.mutant ? spawn({ ...data, mutant: true }) : spawn({ ...data, walker: true })
  const outward = side * (arm ? .41 : .16) * scale
  const cs = cos(e.yaw), sn = sin(e.yaw)
  const nearGround = e.crawling && time - e.crawlAt > .56
  fragments.push({
    thing, arm, side, scale, height: modelHeight(e), yaw: e.yaw, elapsed: 0,
    x: e.x + cs * outward, y: e.y + (nearGround ? .25 : arm ? 1.08 : .38) * scale,
    z: e.z - sn * outward, vx: e.vx * .38 + side * .73 * cs,
    vy: arm ? 1.7 : 1.2, vz: e.vz * .38 - side * .73 * sn,
    pivot: [side * (arm ? e.mutant ? .566 : .511 : .167), arm ? 1.075 : .314, arm ? .028 : .008]
  })
}

function ground(layout, x, z) {
  for (const [x0, z0, x1, z1, height] of layout.floors || []) {
    if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return height
  }
  return 0
}

export function updateParts(layout, dt) {
  for (let i = fragments.length - 1; i >= 0; i--) {
    const p = fragments[i], { thing, pivot, side, arm } = p
    p.elapsed += dt
    if (p.elapsed > 4.2) {
      destroy(thing)
      fragments.splice(i, 1)
      continue
    }
    const f = min(1, max(.01, (4.2 - p.elapsed) * 2.5))
    const s = p.scale * f
    const tumble = 1 - exp(-3.9 * p.elapsed)
    const yaw = p.yaw + side * .86 * tumble
    const pitch = (arm ? 1.29 : 1.48) * tumble
    const roll = side * (arm ? -3.04 : 3.14) * tumble
    p.x += p.vx * dt
    p.z += p.vz * dt
    p.vy -= dt * 9.81
    p.y += p.vy * dt
    const floor = ground(layout, p.x, p.z) + (arm ? .109 : .132) * s
    if (p.y < floor) {
      p.y = floor
      p.vy = max(0, -.21 * p.vy)
      p.vx *= exp(-13 * dt)
      p.vz *= exp(-13 * dt)
    }
    // Recenter the model on the isolated limb before applying YXZ rotation.
    const x = pivot[0] * cos(roll) - pivot[1] * sin(roll)
    const zy = pivot[0] * sin(roll) + pivot[1] * cos(roll)
    const y = zy * cos(pitch) - pivot[2] * sin(pitch)
    const z = zy * sin(pitch) + pivot[2] * cos(pitch)
    thing.at.x = p.x - s * (x * cos(yaw) + z * sin(yaw))
    thing.at.y = p.y - s * y
    thing.at.z = p.z - s * (z * cos(yaw) - x * sin(yaw))
    thing.rotation.x = -pitch
    thing.rotation.y = Math.PI + yaw
    thing.rotation.z = -roll
    if (f < 1) thing.size.y = s * p.height
  }
}
