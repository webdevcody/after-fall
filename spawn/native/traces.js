import { rupture } from '../run.js'

// Local-only feedback from already resolved hits. Each short cloud and
// pavement mark is one cached mesh, never an entity per particle.
export const schema = { kind: 'u8', power: 'f32' }
export const local = true
export const pointerEvents = 'none'
export const bounds = [7, 2, 7]

const { min, max, sin, cos, PI } = Math
const clouds = [], marks = [], haze = []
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
  if (kind === 3) {
    // A dense centre and ragged edges read as mist even on dark pavement.
    // Leave air between the specks instead of covering the view with cards.
    for (let i=0; i<88; i++) {
      const a = i*2.4, b = (random()-.5)*PI, r = .065 + .355*random()
      const x = r*sin(a)*cos(b), y = r*sin(b), z = r*cos(a)*cos(b)
      const size = (.046 - .062*r) * (.41 + .59*random())
      const u = size*sin(i*1.91), v = size*cos(i*1.91)
      const p = [x-u,y,z-v], q = [x+u,y,z+v]
      tri(p,q,[x,y+size,z])
      tri(q,p,[x+v*.5,y-size*.68,z-u*.5])
    }
    return
  }
  if (kind === 4) {
    // Silhouette chips, never additional skinned body copies.
    for (let i=0; i<21; i++) {
      const a=i*2.4, r=.13+.26*random(), size=.011+.028*random()
      const x=sin(a)*r, y=random()*.66-.27, z=cos(a)*r
      const p=[x-size,y,z], q=[x+size*.4,y-size,z+size]
      const tip=[x*1.16,y*1.16,z*1.16], back=[x+size,y+size,z-size]
      tri(p,q,tip)
      tri(q,back,tip)
      tri(back,p,tip)
    }
    return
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
  if (mode == 3.) {
    let dust = mix(vec3f(.038,.018,.012), vec3f(.21,.028,.013), k);
    return Lit(dust, c.at, c.normal, .9, 0., dust * (.31 + .21*k));
  }
  if (mode == 4.) {
    let edge = pow(abs(c.normal.y), 3.);
    let patina = mix(vec3f(.047,.012,.007), vec3f(.25,.114,.042), edge);
    return Lit(patina, c.at, c.normal, .72, 0., patina * (.25 + .32*k));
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

export function impactProfile(e, reduced) {
  return rupture({ weapon: e.hitWeapon, killed: e.hp <= 0, headshot: e.hitPart < 0,
    limb: e.hitPart > 0 ? e.hitPart : 0, region: e.hitZone, side: e.hitSide, reduced })
}

export function flashImpact(e, layout, effect, reduced) {
  const { hitX: x, hitY: y, hitZ: z } = e
  if (!Number.isFinite(x + y + z)) return
  const yaw = e.id * 2.4 + e.hitCount * 4.53
  const { power, zone, side } = effect
  const high = zone === 'head', low = zone === 'waist'
  const turn = e.hitTurn ?? Math.atan2(e.vx, e.vz)
  const pushBack = .094 + .172*power
  const lateral = -side * (.07 + .15*power)
  const dx = cos(e.yaw)*lateral - sin(turn)*pushBack
  const dz = -sin(e.yaw)*lateral - cos(turn)*pushBack
  const kind = !reduced && e.hitWeapon && effect.pieces > 10 ? 4 : 0
  const lift = high ? .23 : low ? .035 : .112
  push(clouds, 8, {
    thing: trace(kind, x, y, z, yaw, .09), x, y, z, dx, dz, age: 0, reduced,
    life: kind === 4 ? .36 : .24, spread: min(1.36,.44+.7*power), lift
  })
  if (reduced) return
  if (e.hitWeapon) {
    // An ordinary impact still has a small puff. A large event has a
    // separate upward drift and a slower fade behind the tumbling flecks.
    push(haze, 8, {
      thing: trace(3, x, y, z, yaw + 1, .13), x, y, z, dx, dz, age: 0,
      life: .21+.15*power, spread: .28+min(.85,effect.mist*.0076),
      aspect: high ? 1.13 : low ? .48 : .78, lift: .07+.77*lift
    })
  }
  const u = x + dx * .35, v = z + dz * .35
  let floor = 0
  for (const [left, near, right, far, height] of layout.floors || []) {
    if (u >= left && u <= right && v >= near && v <= far) { floor = height; break }
  }
  push(marks, 16, {
    thing: trace(1, u, floor + .014, v, yaw, .003), age: 0,
    delay: min(.38, max(.08, (y - floor) * .22)), extent: min(.64,.28+.26*power)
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
    if (c.age >= c.life) { expire(clouds, i); continue }
    const t = c.age / c.life
    if (!c.reduced) {
      o.at.x = c.x + t * c.dx
      o.at.z = c.z + t * c.dz
      o.at.y = c.y + c.lift * t - 4.9 * c.age * c.age
      o.rotation.z = .72*t
    }
    const radius = c.reduced ? .28 : c.spread * (.19 + 1.19 * t)
    o.size.x = o.size.y = o.size.z = radius * min(1, (1 - t) * 4)
    o.traces.power = 1 - t
  }
  for (let i = haze.length - 1; i >= 0; i--) {
    const c = haze[i], o = c.thing
    c.age += dt
    if (c.age >= c.life) { expire(haze,i); continue }
    const t = c.age / c.life, drift = t * (2-t)
    o.at.x = c.x + drift*c.dx*.5
    o.at.z = c.z + drift*c.dz*.5
    o.at.y = c.y + c.lift*t
    const size = c.spread * (.26+.89*drift) * min(1,(1-t)*2.1)
    o.size.x = o.size.z = size
    o.size.y = size * c.aspect
    o.traces.power = (1-t)**2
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
  while (haze.length) expire(haze, haze.length - 1)
  while (clouds.length) expire(clouds, clouds.length - 1)
  while (marks.length) expire(marks, marks.length - 1)
  updateTraces(0, false)
}
