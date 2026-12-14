import { placeLights } from './townLight.js'

// The native model and collision map are both emitted from createTown.
export const schema = 'bool'
export const local = true
export const model = '@asset:spawn/arena/town.glb'
export const pointerEvents = 'none'
export const bounds = [110, 72, 110]

let scenery
let activeLayout
const fixtures = []

// Spawn colors use OKLCH. The procedural level stores standard sRGB hex.
function linear(v) {
  const a = v / 255
  return a <= .04045 ? a / 12.92 : ((a + .055) / 1.055) ** 2.4
}

function lampColor(hex) {
  const r = linear(hex >> 16), g = linear((hex >> 8) & 255), b = linear(hex & 255)
  const l = Math.cbrt(.41222147 * r + .53633254 * g + .05144599 * b)
  const m = Math.cbrt(.2119035 * r + .68069955 * g + .10739696 * b)
  const s = Math.cbrt(.08830246 * r + .28171884 * g + .6299787 * b)
  const a = 1.9779985 * l - 2.4285922 * m + .4505937 * s
  const c = .02590404 * l + .78277177 * m - .80867581 * s
  return [.21045426 * l + .79361779 * m - .00407205 * s, Math.hypot(a, c),
    (360 + Math.atan2(c, a) * 180 / Math.PI) % 360]
}

function install(layout) {
  if (scenery) destroy(scenery)
  for (const fixture of fixtures) destroy(fixture.thing)
  fixtures.length = 0
  activeLayout = layout
  placeLights(layout)
  const [a, b] = layout.modelBounds
  // The core anchors GLBs at the middle of the bottom face. Preserve the
  // original offset of the forest and the slope beneath the road.
  scenery = spawn({
    town: true, rotation: [0, Math.PI, 0], at: [1, (a.x + b.x) * .5, a.y, (a.z + b.z) * .5],
    size: [b.x - a.x, b.y - a.y, b.z - a.z], passable: false
  })
  for (const lamp of layout.lights) {
    const fixture = { intensity: lamp.power, range: lamp.range, castShadow: false }
    if (lamp.beam) fixture.intensity *= 1.22
    const thing = spawn({
      townLight: true, at: [1, lamp.x, lamp.y, lamp.z], rotation: [-Math.PI / 2, 0, 0],
      color: lampColor(lamp.color), 'light/lamp': fixture, passable: true
    })
    fixtures.push({ thing, lamp })
  }
}

export function town(game, layout) {
  if (activeLayout !== layout) install(layout)
  const t = game ? game.state.time : 0
  for (const { thing, lamp } of fixtures) {
    if (lamp.mode === 'steady') continue
    const strength = me.reduceFlashing ? 1 : lamp.mode === 'beacon' ? .2 + .8 * (.5 + .5 * Math.sin(t * 3.8)) ** 3 :
      Math.sin(t * 3.48) + Math.cos(t * 7.9) > 1.51 ? .13 + .62 * Math.max(0, Math.sin(t * 71)) : 1
    thing['light/lamp'].intensity = lamp.power * strength
  }
}
