import {iris as exposure,lens as optics,beam,duskTime,injuryVeil} from '../../shared/lighting.js'
// The flashlight is a single shadow-casting lamp. Its transform and the
// suspended moisture in the shader use the very same lagged direction.
export const schema = 'bool'
export const local = true

const weatherData = new Float32Array(24)
export const buffers = { weatherFrame: weatherData }

const flecks = new Uint8Array(128 * 128 * 4)
for (let i = 0, seed = 87; i < flecks.length; i++) {
  seed = (Math.imul(1664525, seed) + 1013904223) | 0
  flecks[i] = seed >>> 24
}
export const textures = { weatherNoise: { source: flecks, size: [128, 128], format: 'rgba8unorm' } }

let activeRun, torch, pitch = 0, yaw = 0, brightness = 0
let lastPitch, lastYaw, lastRoll, lastMode, grainTime = 0, iris = 1, pinRecovery = 0
const { atan2, cos, sin, exp, min, max } = Math

// Walkable roof footprints, in metres. Fade the visible drops across
// the last half metre of cover to avoid a pop at each entrance.
const roofs = [
  [-12.3, -3.7, 5.4, 14.6], // fuel stop
  [15.83, 20.68, -17.2, -9.48], // service tunnel
  [-17.4, -12.3, 5, 15], // market
  [14.425, 19.207, 12.655, 17.927] // triage
]
function rainExposure(x, z) {
  let coverage = 1
  for (const [west, east, north, south] of roofs) {
    const distance = max(west - x, x - east, north - z, z - south)
    coverage = min(coverage, distance + .45)
  }
  return max(0, coverage)
}

function skyFlash(t) {
  // The distant thunder track follows the light by 1.4 seconds.
  if (t < 15.2) return 0
  const age = (t - 15.2) % 24.7
  if (age > 2) return 0
  return (1 - exp(-age * 24)) * exp(-age * 4.2) + .28 * exp(-((age - .37) ** 2) * 37)
}

// Meter the visible lighting once for the whole exposure. Sampling a gain
// from the unwarped pixel leaves a dark second image of bright fixtures
// after the barrel transform. The cone weighting also ignores lights behind
// the camera and brightens gradually when leaving the forecourt.
function meter(layout, position, rotation, dt, instant) {
  const x = -sin(rotation.y) * cos(rotation.x)
  const y = sin(rotation.x)
  const z = -cos(rotation.y) * cos(rotation.x)
  let fixtures = 0
  if (layout.lights) for (const light of layout.lights) {
    const dx = light.x - position.x, dy = light.y - position.y, dz = light.z - position.z
    const d2 = dx * dx + dy * dy + dz * dz
    if (d2 > 400) continue
    const facing = (dx * x + dy * y + dz * z) / Math.sqrt(max(.01, d2))
    const weight = max(0, (facing - .53) / .47)
    fixtures += light.power * weight * weight / (8 + d2)
  }
  const ambient = .0121 - .0028 * weatherData[21]
  const light = ambient + .0029 * brightness + .055 * weatherData[1] + min(.014, .0018 * fixtures)
  const goal = min(exposure.max, max(exposure.min, (exposure.middle / light) ** exposure.power))
  const rate = goal < iris ? exposure.close : exposure.open
  iris = instant ? goal : iris + (goal - iris) * (1 - exp(-dt * rate))
  return iris
}

export function weather(game, layout, dt) {
  if (activeRun !== game) {
    if (torch) destroy(torch)
    activeRun = game
    torch = null
    lastMode = null
    brightness = grainTime = pinRecovery = 0
    weatherData.fill(0)
    if (!game) {
      gpu.writeBuffer(weatherData)
      return
    }
    pitch = game.camera.rotation.x
    yaw = game.camera.rotation.y
    torch = spawn({
      weather: true, at: [1, 0, 0, 0], rotation: [0, 0, 0], passable: true,
      color: [.949, .029, 248],
      'light/lamp': { intensity: 0, range: beam.range, angle: 2 * beam.halfAngle, castShadow: true }
    })
  }
  if (!torch) return
  const s = game.state, p = game.camera.position, r = game.camera.rotation
  const t = s.time, step = max(0, min(dt, .1))
  const previous = lastMode === 'dead' && s.mode === 'playing' ? 0 : weatherData[11]
  weatherData[11] = injuryVeil(previous, s, step, me.reduceFlashing || me.reduceMotion)
  if (s.mode === 'paused') {
    // Opening options in a live squad still leaves this player exposed.
    if (s.teamSize > 1) gpu.writeBuffer(weatherData)
    return
  }

  const moving = me.reduceMotion ? 0 : s.moving ? (s.running ? 1 : .54) : .11
  const cadence = s.running ? 11.6 : 7.5
  const bias = s.aiming ? beam.aim : 1
  const targetPitch = r.x + bias * (beam.pitch + moving * .019 * sin(t * cadence))
  const targetYaw = r.y + bias * (-beam.yaw + moving * .023 * cos(t * cadence * .5))
  const turn = atan2(sin(targetYaw - yaw), cos(targetYaw - yaw))
  const follow = me.reduceMotion ? 1 : 1 - exp(-step * (s.aiming ? 22 : beam.follow))
  const lagPitch = (targetPitch - pitch) * (1 - follow)
  const lagYaw = turn * (1 - follow)
  const lag = min(1, beam.lag / max(.0001, Math.hypot(lagPitch, lagYaw)))
  pitch = targetPitch - lagPitch * lag
  yaw += turn - lagYaw * lag
  const on = s.mode === 'playing' && s.flashlight
  brightness += ((on ? 1 : 0) - brightness) * (1 - exp(-step * 34))
  if (!on && brightness < .002) brightness = 0
  const x = -sin(yaw) * cos(pitch), y = sin(pitch), z = -cos(yaw) * cos(pitch)
  const lx = p.x + beam.x * cos(r.y)
  const ly = p.y + beam.y
  const lz = p.z - beam.x * sin(r.y)
  torch.at = [1, lx, ly, lz]
  torch.rotation = [pitch, yaw, 0]
  torch['light/lamp'].intensity = 116 * brightness

  weatherData[0] = t
  weatherData[1] = me.reduceFlashing ? 0 : skyFlash(t)
  weatherData[2] = s.aiming ? 1 : 0
  weatherData[3] = rainExposure(p.x, p.z) * (me.reduceMotion ? .35 : 1)
  weatherData[4] = x
  weatherData[5] = y
  weatherData[6] = z
  weatherData[7] = brightness
  weatherData[8] = lx
  weatherData[9] = ly
  weatherData[10] = lz
  weatherData[12] = r.x
  weatherData[13] = r.y
  const death = min(1, max(0, ((s.deathElapsed ?? 0) - .5) / 1.05))
  weatherData[14] = s.mode === 'dead' ? death * death * (3 - 2 * death) * .86 : 0
  weatherData[15] = s.grabbed ? 1 : 0

  // The shutter trails actual camera pitch, yaw and roll. Keep the history
  // local, reset on restarts, and wrap yaw across the ±pi seam.
  const roll = r.z || 0
  const shutter = lastMode === s.mode && !me.reduceMotion && step ? optics.shutter / max(step, .005) : 0
  const deltaYaw = lastYaw === undefined ? 0 : r.y - lastYaw
  weatherData[16] = atan2(sin(deltaYaw), cos(deltaYaw)) * shutter
  weatherData[17] = (r.x - (lastPitch ?? r.x)) * shutter
  weatherData[18] = (roll - (lastRoll ?? roll)) * shutter
  // The forced pitch can reach the shader's ordinary trail limit. Scale
  // after that limit, then let the shutter reopen as the player gets up.
  pinRecovery = s.pinned ? .25 : max(0, pinRecovery - step)
  if (pinRecovery > 0 && shutter) {
    const length = Math.hypot(weatherData[16] * canvas.height / max(1, canvas.width), weatherData[17], weatherData[18])
    const scale = (1 - 3 * pinRecovery) * min(1, optics.trail / max(.0001, length))
    for (let i = 16; i <= 18; i++) weatherData[i] *= scale
  }
  weatherData[19] = s.mode === 'menu' ? .58 : 1
  if (!me.reduceMotion) grainTime = (grainTime + 37.19) % 700
  weatherData[20] = grainTime
  // Match the 155-second descent into night used by the standalone level.
  weatherData[21] = min(1, max(0, t / duskTime))
  weatherData[22] = roll
  weatherData[23] = meter(layout, p, r, step, lastMode !== s.mode)
  lastYaw = r.y
  lastPitch = r.x
  lastRoll = roll
  lastMode = s.mode
  gpu.writeBuffer(weatherData)
}

export const shader = `
struct AFWeather { clock: vec4f, beam: vec4f, source: vec4f, view: vec4f, shutter: vec4f, sensor: vec4f }
var<uniform> weatherFrame: AFWeather;

fn afNoise(uv: vec2f) -> vec3f {
  return textureSampleLevel(weatherNoise, repeatSampler, uv, 0.).rgb;
}
fn afHorizon() -> vec3f {
  let dusk = 1. - .214 * weatherFrame.sensor.y;
  return vec3f(.0091, .0144, .0307) * dusk + weatherFrame.clock.y * vec3f(.047, .076, .133);
}
fn environment(direction: vec3f) -> vec3f {
  let low = mix(vec3f(.0023, .0031, .0046), afHorizon(), smoothstep(-.5, .01, direction.y));
  let ceiling = vec3f(.0035, .0065, .014) + weatherFrame.clock.y * vec3f(.05, .073, .105);
  return mix(low, ceiling, smoothstep(.04, .88, direction.y));
}

// The sky lights the same blue haze that separates the roofs at street
// level. A moving front dims the broad halo more than the moon's core.
fn sky(direction: vec3f) -> vec3f {
  let moon = max(0., dot(direction, sunDirection()));
  let offset = 1. - moon;
  let plane = direction.xz / max(.15, direction.y + .12);
  let t = weatherFrame.clock.x;
  let cloudUV = plane * vec2f(.0124, .0178) + vec2f(.00025, .00017) * t;
  let bank = afNoise(cloudUV).r * .64 + afNoise(cloudUV * 2.8).g * .27 + afNoise(cloudUV * 8.2).b * .09;
  let cover = smoothstep(.24, .79, bank) * smoothstep(.025, .39, direction.y);
  let halo = exp(-offset * 28.) * .043 + exp(-offset * 470.) * .099;
  let disk = 1. - smoothstep(.000052, .000113, offset);
  return environment(direction) * (1. - .42 * cover) +
    vec3f(.63, .78, 1.) * (halo * (1. - .84 * cover) + disk * (1.12 - .64 * cover)) +
    townLightVolume(camera.at + direction * 74., vec3f(0.), vec3f(0.), 0.);
}

struct Lit { color: vec3f, at: vec3f, normal: vec3f, roughness: f32, metalness: f32, emissive: vec3f }
fn lit(s: Lit) -> vec4f {
  let path = s.at - camera.at;
  let d = length(path);
  let ray = path / max(.001, d);
  let storm = weatherFrame.clock.y;
  let lamp = lamplight(s.at, s.normal);
  // Roll off direct light on a face beside the lens without brightening
  // the rest of the street. The actual beam still tests shadow visibility.
  let close = (1. - smoothstep(.32, 2.55, d)) * weatherFrame.beam.w;
  let beamRay = s.at - weatherFrame.source.xyz;
  let cone = dot(beamRay / max(.001, length(beamRay)), weatherFrame.beam.xyz);
  let hotspot = (1. - smoothstep(.45, 1.54, d)) * weatherFrame.beam.w;
  // Project the off-centre reflector and faint concentric ridges onto
  // the same cone as the dynamic lamp. Soften the hard spot boundary.
  let forward = weatherFrame.beam.xyz;
  let right = normalize(vec3f(-forward.z, 0., forward.x) + vec3f(.00001, 0., 0.));
  let vertical = cross(right, forward);
  let beamUV = vec2f(dot(beamRay, right), dot(beamRay, vertical)) /
    max(.002, .356 * dot(beamRay, forward));
  let radius = length(beamUV + vec2f(.043, -.027));
  let core = exp(-6. * radius * radius);
  let rim = exp(-185. * (radius - .63) * (radius - .63));
  let profile = (.46 + .54 * core + .16 * rim + .029 * cos(39. * radius))
    * (1. - smoothstep(.54, 1., radius));
  let projected = weatherFrame.beam.w * smoothstep(.919, .939, cone);
  let fringe = mix(1., .036 + 1.014 * profile, projected);
  let key = lamp * fringe / (1. + (.21 * close + 1.36 * hotspot) * max(lamp.r, max(lamp.g, lamp.b)));
  let dusk = 1. - .358 * weatherFrame.sensor.y;
  let moon = sunlight(s.at, s.normal) * (dusk + storm * 3.58);
  // Soft skylight wraps into the unlit side of the street and catches
  // nearby fabric, independent of whether the flashlight is on.
  let up = max(0., s.normal.y);
  let near = 1. - smoothstep(.53, 1.26, d);
  let face = max(0., dot(-ray, s.normal));
  let wrap = (.32 + .7 * face) * (1. - smoothstep(4., 14., d));
  let sky = mix(vec3f(.171, .141, .168), vec3f(.418, .54, .855), .5 + .5 * s.normal.y);
  let gloves = 1. - smoothstep(.21, .48, d);
  let bounce = sky * (.2 - .055 * weatherFrame.sensor.y) * (.35 + .51 * wrap)
    + near * vec3f(.225, .188, .153) + gloves * vec3f(.143, .121, .097) * (1. + .55 * weatherFrame.clock.z);
  let albedo = s.color * (1. - s.metalness);
  // Preserve local detail when a face crosses the beam, including during
  // the return from a shove. Compress only reflected lamp energy, leaving
  // the moon, static fill and self-illuminated surfaces independent.
  let direct = albedo * key;
  let recovery = 1. - smoothstep(3.2, 6.34, d);
  let limit = projected * recovery * (5.3 + 5.6 * close + 2.8 * weatherFrame.view.w);
  let soft = direct / (1. + limit * max(direct.r, max(direct.g, direct.b)));
  let diffuse = albedo * (moon + ambient(s.at, s.normal) + bounce) + soft;
  var shine = vec3f(0.);
  var wet = 0.;
  if (s.at.y < .26 && up > .77) {
    let patches = afNoise(s.at.xz * .014);
    let streak = afNoise(s.at.xz * vec2f(.036, .15)).r;
    wet = smoothstep(.27, .76, patches.x * .54 + patches.y * .25 + streak * .21)
      * smoothstep(.77, .96, up) * (1. - smoothstep(.13, .26, s.at.y));
    let grazing = 1. - clamp(dot(-ray, s.normal), 0., 1.);
    shine = afHorizon() * (.11 + .58 * grazing * grazing) * (.57 + .43 * streak) * wet;
  }
  if (s.roughness < 1. || s.metalness > 0. || wet > 0.) {
    let f0 = mix(vec3f(.04), s.color, s.metalness);
    let surface = mix(s.roughness, .253, wet * .86);
    shine += specular(s.at, s.normal, max(.075, surface), f0);
    shine = shine * fringe / (1. + (close * .45 + 7. * hotspot + limit * .83) * max(shine.r, max(shine.g, shine.b)));
  }
  let drift = vec2f(.00067, .0004) * weatherFrame.clock.x;
  var mist = 0.;
  let extent = min(34., d);
  for (var i = 0; i < 4; i++) {
    let p = camera.at + ray * extent * (f32(i) + .5) * .25;
    let veil = afNoise(p.xz * .0027 + drift + .003 * p.y).g;
    let fall = p.y - 1.1 * veil - .4 * sin(p.z * .34);
    mist += smoothstep(.23, .85, veil) * exp(-fall * fall * .57);
  }
  let glow = max(0., dot(ray, sunDirection()));
  let air = 1. - exp(-d * d * .0016 - .01725 * mist * extent);
  let fog = vec3f(.007, .0103, .0203) * (.57 + .43 * dusk + storm * 6.);
  let shafts = (.105 * dusk + storm * .42) * extent * .004 * (.3 + 2.62 * pow(glow, 6.));
  let haze = smoothstep(.94, .992, cone) * weatherFrame.beam.w * (1. - exp(-d * .14));
  let surface = (diffuse + shine) * townOcclusion(s.at, s.normal, s.roughness, s.metalness) + s.emissive;
  let light = mix(surface, fog, air) + vec3f(.69, .82, .89) * shafts + vec3f(.008, .011, .015) * haze;
  return vec4f(light + townLightVolume(s.at, s.normal, s.color, wet), 1.);
}
fn pbr(color: vec3f, at: vec3f, normal: vec3f, roughness: f32, metalness: f32, emissive: vec3f) -> vec3f {
  return lit(Lit(color, at, normal, roughness, metalness, emissive)).rgb;
}

// Keep the source linear until the optical path has resampled the scene,
// including the near-field first-person geometry.
fn exposure(luminance: f32) -> f32 { return 1.; }
fn tonemap(color: vec3f) -> vec3f { return color; }
fn afFilm(linear: vec3f) -> vec3f {
  let c = max(vec3f(0.), linear);
  let y = dot(c, vec3f(.22, .68, .1));
  let washed = mix(vec3f(y), c, .68 + .26 * smoothstep(.06, .36, c.r - c.g));
  let grade = washed * vec3f(.9, 1.02, 1.01) + vec3f(.001, .002, .0025);
  // The same ACES fitted input/output transforms as the standalone lens.
  let inputMat = mat3x3f(vec3f(.59719,.076,.02840), vec3f(.35458,.90834,.13383), vec3f(.04823,.01566,.83777));
  let outputMat = mat3x3f(vec3f(1.60475,-.10208,-.00327), vec3f(-.53108,1.10813,-.07276), vec3f(-.07367,-.00605,1.07602));
  let v = inputMat * grade * 1.75;
  let num = v * (v + .0245786) - .000090537;
  let den = v * (.983729 * v + .432951) + .238081;
  return clamp(outputMat * (num / den), vec3f(0.), vec3f(1.));
}

// Two fields of narrow, wind-swept drops. Each cell has its own width,
// length and brightness. Depth keeps the nearer layer behind the hands.
fn afRain(q: vec2f) -> f32 {
  let seed = afNoise((floor(q) + .5) / 128.);
  let within = fract(q);
  let line = 1. - smoothstep(.007, .094, abs(within.x - (.13 + .74 * seed.x)));
  let tail = 1. - smoothstep(.01, .075 + .13 * seed.y, abs(within.y - .5));
  return line * tail * smoothstep(.823, 1., seed.z);
}
// Opposed pairs reject a flat surface, even on a slope.
fn afContact(uv: vec2f, delta: vec2f, z: f32) -> f32 {
  let a = z - depth(uv + delta);
  let b = z - depth(uv - delta);
  let bias = .002 * z + .005;
  return smoothstep(bias, bias + .055, a + b) * (1. - smoothstep(.18,.58,max(abs(a),abs(b))));
}
fn post(c: vec3f, uv: vec2f) -> vec3f {
  let offset = uv - .5;
  let radius = offset * vec2f(2., ${optics.radiusY});
  let rr = dot(radius, radius);
  let strength = weatherFrame.shutter.w;
  let lens = .5 + offset * (1. + strength * (${optics.barrel} * rr - ${optics.inset}));
  let split = strength * offset * rr * ${optics.split};
  let resolution = vec2f(camera.resolution);
  let angular = weatherFrame.shutter.xyz * vec3f(resolution.y / max(1., resolution.x), 1., 1.);
  let velocity = angular * min(1., ${optics.trail} / max(.0001, length(angular)));
  let trail = velocity.xy + velocity.z * vec2f(-offset.y, offset.x);
  let raw = scene(lens).rgb;
  var col = vec3f(scene(lens + split).r, raw.g, scene(lens - split).b);
  if (dot(angular, angular) > .0000004) {
    let blur = scene(lens - trail*.5).rgb + scene(lens + trail*.5).rgb +
      scene(lens - trail*.175).rgb + scene(lens + trail*.175).rgb;
    col = mix(col, blur*.25, .73);
  }
  let weights = vec3f(.22, .68, .1);
  let iris = weatherFrame.sensor.w;
  let d = depth(lens);
  col = townWetImage(col, lens, d);
  let delta = clamp(15. / max(.15, d), 1., 10.) / resolution;
  let contact = afContact(lens, delta * vec2f(.92, .41), d) +
    afContact(lens, delta * vec2f(-.63, 1.42), d) +
    afContact(lens, delta * vec2f(.24, -.41), d);
  let t = weatherFrame.clock.x;
  let look = weatherFrame.view.xy;
  let tilt = weatherFrame.sensor.z;
  let air = vec2f(lens.x + (.068 + tilt) * lens.y - look.y * .42, lens.y - look.x * .61);
  let drops = afRain(air * vec2f(124., 17.) - vec2f(0., 13.6 * t)) * smoothstep(1.45, 2.8, d)
    + .58 * afRain(air * vec2f(173., 29.) - vec2f(0., t * 17.7)) * smoothstep(4.4, 6.1, d);
  let beam = weatherFrame.beam.w * exp(-dot(offset, offset) * 16.);
  let wet = weatherFrame.clock.w * drops * (.021 + beam * .07 + weatherFrame.clock.y * .07);
  let capture = col * iris * (1. - contact*.13) + wet * vec3f(.56, .73, .79);
  let film = pow(afFilm(capture), vec3f(1. / 2.2));
  let pixel = uv * resolution;
  let grain = afNoise((floor(pixel)+weatherFrame.sensor.x) / 128.).r -
    afNoise((floor(pixel.yx)-weatherFrame.sensor.x - 72.) / 128.).g;
  let negative = film * ${optics.contrast} - ${optics.black} + grain * (${optics.grain} - ${optics.attenuation} * dot(film, weights));
  let injury = weatherFrame.source.w;
  let veil = injury * (.59 * smoothstep(.09, 1.08, 4. * dot(offset, offset)) + .09 * injury);
  let tinted = mix(negative, negative * vec3f(.85, .23, .18) + vec3f(.36, .005, .008), veil);
  let vignette = (1. - smoothstep(${optics.knee}, ${optics.edge}, rr)) * (1. - ${optics.falloff} * rr);
  let optical = mix(1., vignette, strength) * (1. - weatherFrame.view.z);
  return pow(max(tinted * optical, vec3f(0.)), vec3f(2.2));
}
`
