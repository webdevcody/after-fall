// Local-only feedback from already resolved hits. Each short cloud and
// pavement mark is one cached mesh, never an entity per particle.
export const schema = { kind: 'u8', power: 'f32' }
export const local = true
export const pointerEvents = 'none'
export const bounds = [7, 2, 7]

const { min, max, sin, cos, hypot, PI } = Math
const clouds = [], marks = []
let ring

export function mesh(m, lod, thing) {
  const kind = thing.traces.kind
  let seed = 371
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const tri = (a, b, c) => {
    m.vertex(...a)
    m.vertex(...b)
    m.vertex(...c)
  }
  if (kind === 0) {
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4, r = .09 + .25 * random()
      const x = sin(a) * r, y = (random() - .45) * .59, z = cos(a) * r
      const h = .006 + .013 * random()
      const tip = [x * 1.22, y * 1.24, z * 1.22]
      tri([x - h, y, z], [x + h, y, z], tip)
      tri([x, y - h, z - h], [x, y + h, z + h], tip)
    }
    return
  }
  if (kind === 1) {
    function speck(x, z, radius, n) {
      const edge = []
      for (let i = 0; i < n; i++) {
        const theta = i * 2 * PI / n, r = radius * (.61 + .39 * random())
        edge.push([x + cos(theta) * r, 0, z + sin(theta) * r])
      }
      for (let i = 0; i < n; i++) tri([x, 0, z], edge[(i + 1) % n], edge[i])
    }
    speck(0, 0, .24, 24)
    for (let i = 0; i < 13; i++) {
      const r = .18 + random() * .26
      speck(cos(i * 2.4) * r, sin(i * 2.4) * r, .012 + random() * .031, 6)
    }
    return
  }
  // The gaps expose the road markings under the warning ring.
  for (let i = 0; i < 96; i++) {
    const r = .483 + random() * .013, width = .004 + .005 * random()
    const point = (j, d) => [d * cos(j * PI / 48), 0, d * sin(j * PI / 48)]
    const a = point(i, r), b = point(i, r - width)
    const c = point(i + .86, r), d = point(i + .86, r - width)
    tri(a, b, c)
    tri(c, b, d)
  }
}

export const shader = `
fn fragment(c: VertexOutput) -> Lit {
  let mode = traces_kind(c.thing);
  let k = traces_power(c.thing);
  if (mode == 2.) {
    return Lit(vec3f(.24, .086, .017), c.at, c.normal, .78, .01, vec3f(1.45, .39, .023) * k);
  }
  let dark = mix(vec3f(.079, .002, .002), vec3f(.20, .005, .004), k);
  let glint = select(.10, .39, mode == 0.);
  return Lit(dark, c.at, c.normal, .47, .015, dark * k * glint);
}`

function trace(kind, x, y, z, yaw, size) {
  return spawn({
    at: [1, x, y, z], rotation: [0, yaw, 0], passable: true,
    size: [size, size, size], traces: { kind, power: 1 }
  })
}

function push(pool, limit, entry) {
  if (pool.length === limit) destroy(pool.shift().thing)
  pool.push(entry)
}

export function flashImpact(e, layout) {
  const { hitX: x, hitY: y, hitZ: z } = e
  if (!Number.isFinite(x + y + z)) return
  const yaw = e.id * 2.4 + e.hitCount * 4.53
  const inverse = .2 / max(.05, hypot(e.vx, e.vz))
  const dx = -e.vx * inverse, dz = -e.vz * inverse
  push(clouds, 8, {
    thing: trace(0, x, y, z, yaw, .09), x, y, z, dx, dz, age: 0
  })
  const u = x + dx * .35, v = z + dz * .35
  let floor = 0
  for (const [left, near, right, far, height] of layout.floors || []) {
    if (u >= left && u <= right && v >= near && v <= far) { floor = height; break }
  }
  push(marks, 16, {
    thing: trace(1, u, floor + .014, v, yaw, .003), age: 0,
    delay: min(.38, max(.08, (y - floor) * .22)), extent: e.hp > 0 ? .42 : .64
  })
}

export function showPulse(e, t) {
  if (!ring) ring = trace(2, e.x, e.y, e.z, 0, 6.1)
  ring.at.x = e.x
  ring.at.y = e.y + .025
  ring.at.z = e.z
  const strike = max(0, t - .92)
  ring.traces.power = strike ? max(0, 1 - strike / .33) : .19 + .43 * t + .087 * sin(t * 12)
  ring.size.x = ring.size.z = 6.1 + 1.65 * strike
}

function expire(pool, i) {
  destroy(pool[i].thing)
  pool.splice(i, 1)
}

export function updateTraces(dt, pulse) {
  if (!pulse && ring) {
    destroy(ring)
    ring = null
  }
  for (let i = clouds.length - 1; i >= 0; i--) {
    const c = clouds[i], o = c.thing
    c.age += dt
    if (c.age >= .24) { expire(clouds, i); continue }
    const t = c.age / .24
    o.at.x = c.x + t * c.dx
    o.at.z = c.z + t * c.dz
    o.at.y = c.y + .05 * t - .225 * t * t
    o.size.x = o.size.y = o.size.z = (.18 + .84 * t) * min(1, (1 - t) * 3)
    o.traces.power = 1 - t
  }
  for (let i = marks.length - 1; i >= 0; i--) {
    const p = marks[i], o = p.thing
    p.age += dt
    if (p.age >= 6) { expire(marks, i); continue }
    const f = min(1, max(.01, (p.age - p.delay) * 7), 6 - p.age)
    o.size.x = p.extent * f
    o.size.z = p.extent * f * .71
    o.traces.power = .64 * f
  }
}

export function resetTraces() {
  while (clouds.length) expire(clouds, clouds.length - 1)
  while (marks.length) expire(marks, marks.length - 1)
  updateTraces(0, false)
}
