// Direct light is supplied by native lamps. The second pass integrates
// light in the mist and its reflection from the rain film on the street.
export const schema = 'bool'
export const local = true
const lights = new Float32Array(26 * 4)
export const buffers = { afStreetLights: lights }

const dim = 1024, span = 56
const field = new Uint8Array(dim * dim * 4)
export const textures = {
  afStreetField: { source: field, size: [dim, dim], format: 'rgba8unorm' }
}

// Recreate contact shadows from the source level's oriented footprints.
// Collision silhouettes also let wet pavement reflect the dark shape of
// the building opposite, and shelter the road from the low moon.
function bakeField(layout) {
  field.fill(0)
  const k = dim / span
  function stamp(cx, cz, rx, rz, h, angle, ellipse) {
    const c = Math.cos(angle), s = Math.sin(angle)
    const w = Math.abs(c * rx) + Math.abs(s * rz) + .48
    const d = Math.abs(c * rz) + Math.abs(s * rx) + .48
    const a = Math.max(0, Math.floor((cx - w) * k + dim * .5))
    const b = Math.min(dim, Math.ceil((cx + w) * k + dim * .5))
    const u = Math.max(0, Math.floor((cz - d) * k + dim * .5))
    const v = Math.min(dim, Math.ceil((cz + d) * k + dim * .5))
    for (let j = u; j < v; j++) {
      const z = (j + .5 - dim * .5) / k - cz
      for (let i = a; i < b; i++) {
        const x = (i + .5 - dim * .5) / k - cx
        const dx = Math.abs(x * c + z * s), dz = Math.abs(z * c - x * s)
        const bin = (i + j * dim) * 4
        const q = ellipse ? Math.hypot(dx / rx, dz / rz) : 0
        if (!h) {
          if (q < 1) field[bin] = Math.max(field[bin], 223 * (1 - q * q) ** 2)
          continue
        }
        const gap = ellipse ? (q - 1) * rx : Math.max(dx - rx, dz - rz)
        if (gap < 0) field[bin + 1] = Math.max(field[bin + 1], Math.min(255, h * 24))
        const falloff = Math.max(0, 1 - Math.max(0, gap) * 2.1)
        field[bin + 2] = Math.max(field[bin + 2], falloff * falloff * 167)
      }
    }
  }
  for (const [x, z, u, v, angle] of layout.contacts)
    stamp(x, z, u, v, 0, angle, true)
  for (const [a, b, c, d, h] of layout.walls)
    stamp((a + c) * .5, (b + d) * .5, (c - a) * .5, (d - b) * .5, h, 0, false)
  for (const [x, z, r, h] of layout.obstacles)
    stamp(x, z, r, r, h, 0, true)
  gpu.writeTexture(field, [0, 0, 0], [dim, dim, 1])
}

export function placeLights(layout) {
  lights.fill(0)
  let beam = 0, accent = 0, vault = 0
  for (const l of layout.lights) {
    if (l.beam) {
      if (beam < 8) lights.set([l.x, l.y, l.z, Math.sqrt(l.power / 100)], 4 * beam++)
    } else if (l.color === 0xffc381 && vault < 2) {
      // Reserve both service bulbs, even when all street accents are lit.
      lights.set([l.x, l.y, l.z, Math.sqrt(l.power / 5)], 96 + 4 * vault++)
    } else if (accent < 8 && ((l.color >> 16) === 255 && (l.y < 2.5 || (l.y > 5 && l.y < 6)) || l.power > 9)) {
      // Vehicle lamps, shop sign and strip lights.
      const rgb = [l.color >> 16, (l.color >> 8) & 255, l.color & 255]
      const strength = l.y > 5 ? .64 : l.y < 1 ? .94 : .49
      lights.set([l.x, l.y, l.z, strength], 32 + 4 * accent)
      lights.set([...rgb.map(c => (c / 255) ** 2), l.y > 5 ? .137 : .037], 64 + 4 * accent++)
    }
  }
  gpu.writeBuffer(lights)
  bakeField(layout)
}

export const shader = `
struct AFStreetLightData {
  fixture: array<vec4f, 8>,
  accent: array<vec4f, 8>,
  hue: array<vec4f, 8>,
  vault: array<vec4f, 2>
}
var<uniform> afStreetLights: AFStreetLightData;

fn townField(at: vec2f) -> vec3f {
  return textureSampleLevel(afStreetField, linearSampler, at / 56. + vec2f(.5), 0.).rgb;
}

fn townOcclusion(at: vec3f, normal: vec3f, roughness: f32, metalness: f32) -> f32 {
  let plane = smoothstep(.44, .92, normal.y);
  let ground = (1. - smoothstep(.148, .54, at.y)) * plane;
  let close = distance(at, camera.at);
  var light = 1.;
  if (ground > 0.) {
    let tile = townField(at.xz);
    let y = at.y + .031;
    let near = townField(at.xz + vec2f(.375, -.71)).g * 10.625;
    let far = townField(at.xz + vec2f(1.40, -2.64)).g * 10.625;
    let shade = max(smoothstep(.36, .51, near - y), smoothstep(1.51, 2., far - y));
    let contact = min(.88, max(tile.x, tile.z) + .18 * min(tile.x, tile.z));
    light = mix(1., (1. - contact) * (1. - .29 * shade), ground);
    // The portable level has thin paint geometry eight millimeters above
    // the tar. Let exposed aggregate break up the edges of worn stripes.
    if (abs(at.y - .008) < .0015 && abs(at.x) < 3.58 && close < 22.) {
      let groove = afNoise(at.xz * vec2f(.105, .071)).r;
      let grit = afNoise(at.xz * vec2f(.54, .52));
      let border = min(abs(abs(at.x) - .113), abs(abs(at.x) - 3.498));
      let wear = groove * .57 + grit.x * .24 + grit.z * .19
        + .095 * smoothstep(.027, .044, border);
      let rough = smoothstep(.49, .68, wear);
      let fade = 1. - smoothstep(14., 22., close);
      light *= 1. - fade * (.72 * rough + .08 * grit.y);
    }
  }
  if (plane < .98 && close > 1. && at.y < 10.) {
    let uv = vec2f(at.x + at.z, at.y);
    let streak = afNoise(uv * vec2f(.117, .006)).r;
    let soot = afNoise(uv * vec2f(.018, .022)).b;
    let stain = smoothstep(.29, .74, streak * .36 + soot * .64);
    let dirt = (1. - plane) * smoothstep(1., 2., close);
    light *= 1. - dirt * (.31 * stain + .33 * (1. - smoothstep(.12, .68, at.y)));
  }
  // Respect the PBR channels of the kit’s tinted glass and enamel.
  // The browser shaders suppress the specular hotspot on glass too.
  if (at.y > .18 && at.y < 2.4 && close > 1.) {
    let glass = 1. - smoothstep(.012, .042, abs(metalness - .075) + abs(roughness - .517));
    let enamel = 1. - smoothstep(.012, .052, abs(metalness - .22) + abs(roughness - .45));
    light *= 1. - smoothstep(1., 2., close) * (.87 * glass + .38 * enamel);
  }
  return light;
}

// The asphalt mirror lobe is much narrower across the reflection than
// along it. A shallow view elongates the glint towards the viewer.
fn townGlint(ray: vec3f, toLight: vec3f, width: f32) -> f32 {
  let distance2 = max(.001, dot(toLight, toLight));
  let delta = ray - toLight * inverseSqrt(distance2);
  let r = dot(delta.xz, delta.xz) / (width * width) + delta.y * delta.y * 54.;
  return 1. / ((1. + r) * (1. + r) * (1. + distance2 * .003));
}

fn townLightVolume(at: vec3f, normal: vec3f, base: vec3f, wet: f32) -> vec3f {
  let path = at - camera.at;
  let depthToHit = max(.001, length(path));
  let dir = path / depthToHit;
  let inv = 1. / max(.03, dot(dir.xz, dir.xz));
  var glow = vec3f(0.);
  var film = 0.;
  var ray = vec3f(dir.x, -dir.y, dir.z);
  if (wet > .01 && depthToHit < 19.) {
    let grain = afNoise(at.xz * vec2f(.254, .37));
    let ripples = afNoise(at.xz * vec2f(.053, .46));
    ray += (grain - vec3f(.5)) * .059 + (ripples - vec3f(.5)) * vec3f(.022, .092, .022);
    let contact = townField(at.xz);
    film = smoothstep(.09, .86, wet) * (.44 + .56 * smoothstep(.16, .84, grain.g)) * (1. - smoothstep(11., 19., depthToHit))
      * (1. - max(contact.r, contact.b));
    var open = 1.;
    for (var j = 1; j < 6; j++) {
      let dist = f32(j * j) * .47;
      let silhouette = townField(at.xz + ray.xz * dist).g * 10.625;
      open *= 1. - .74 * smoothstep(.0, .36, silhouette - at.y - ray.y * dist);
    }
    glow += vec3f(.012, .017, .022) * film * open * (1. - ray.y);
    film *= .6 + .4 * open;
    for (var i = 0; i < 8; i++) {
      let lamp = afStreetLights.accent[i];
      if (lamp.w <= 0.) { break; }
      let hue = afStreetLights.hue[i];
      glow += hue.rgb * lamp.w * film * townGlint(ray, lamp.xyz - at, hue.w);
    }
  }
  for (var i = 0; i < 8; i++) {
    let lamp = afStreetLights.fixture[i];
    if (lamp.w <= 0.) { break; }
    let offset = lamp.xyz - camera.at;
    let t = dot(dir, offset);
    if (t < -.25 || t > 34. || (film == 0. && t > depthToHit + 6.)) { continue; }
    let distanceFade = 1. - smoothstep(12., 34., t);
    let strength = lamp.w * distanceFade;
    let tint = vec3f(.63, .76, 1.) * strength;
    let axis = clamp(dot(offset.xz, dir.xz) * inv, .0, depthToHit);
    let q = camera.at + axis * dir - lamp.xyz;
    let h = clamp(-q.y / lamp.y, 0., 1.);
    let radius = .13 + h * lamp.y * .575;
    let side = length(q.xz) / radius;
    let shaft = (1. - smoothstep(.04, 1., side)) * smoothstep(.0, .1, h)
      * (1. - .83 * h) * smoothstep(.05, 1., axis);
    let dist = length(offset + vec3f(0., .16, 0.) - dir * t);
    let veil = .34 / (1. + dist * dist * 5.9) + .47 / (1. + dist * dist * 37.);
    let clear = smoothstep(-.37, .02, depthToHit - t);
    glow += tint * (.082 * shaft + veil * clear);
    let delta = at - lamp.xyz;
    let pool = (1. - smoothstep(.18, 3.86, length(delta.xz))) * max(.0, normal.y)
      * (1. - smoothstep(.35, 1.44, at.y));
    glow += tint * pool * (base * .28 + vec3f(.006));
    if (film > 0.) { glow += strength * vec3f(.907, .944, 1.) * 2.96 * film * townGlint(ray, -delta, .047); }
  }
  // The lamps under the ribbed arch have much shorter halos and warmer
  // spill than open-air streetlights. Stop each halo at the first surface.
  if (afStreetLights.vault[0].w > 0. && distance(camera.at.xz, afStreetLights.vault[0].xz) < 28.) {
    let amber = vec3f(1., .544, .239);
    for (var i = 0; i < 2; i++) {
      let lamp = afStreetLights.vault[i];
      let source = lamp.xyz + vec3f(0., .04, 0.);
      let t = dot(source - camera.at, dir);
      if (t <= 0.) { continue; }
      let p = camera.at + dir * t - source;
      let r2 = dot(p, p);
      let fade = 1. - smoothstep(10., 21., t);
      let unblocked = smoothstep(-.107, .013, depthToHit - t);
      let veil = (.011 / (.018 + r2) + .009 / (.17 + r2)) * (1. - smoothstep(.23, .83, r2));
      glow += amber * lamp.w * fade * unblocked * veil;
      if (film > 0.) { glow += amber * .82 * lamp.w * film * townGlint(ray, source - at, .042); }
    }
    let label = abs(vec3f(at.x - 18.26, at.y - 3.499, abs(at.z + 13.34) - 4.086));
    if (all(label < vec3f(.801, .267, .014))) {
      let falloff = (1. - smoothstep(7., 19., depthToHit)) * (1. - label.x * .53);
      glow += amber * base * .33 * falloff;
    }
  }
  return glow;
}

// Reflect visible facades, signs and moving silhouettes across puddles.
// The field and lamp lobes in townLightVolume also cover offscreen sources.
fn townWetImage(src: vec3f, uv: vec2f, depthToRoad: f32) -> vec3f {
  if (depthToRoad < .84 || depthToRoad > 17.) { return src; }
  let res = vec2f(camera.resolution);
  let scale = tan(.5 * camera.fov) * vec2f(2. * res.x / res.y, -2.);
  let ndc = (uv - vec2f(.5)) * scale;
  let ray = normalize(camera.forward + ndc.x * camera.right + ndc.y * camera.up);
  let road = camera.at + ray * depthToRoad;
  if (abs(road.y - .062) > .115 || ray.y > -.04) { return src; }

  let patches = afNoise(road.xz * .014);
  let streak = afNoise(road.xz * vec2f(.036, .15)).r;
  let puddle = patches.x * .54 + patches.y * .25 + streak * .21;
  if (puddle < .379) { return src; }
  let wet = smoothstep(.379, .67, puddle);
  let ripple = afNoise(road.xz * vec2f(.293, .57)) - vec3f(.5);
  let wave = vec3f(.003, .018, .003) * sin(86. * road.z + 4.6 * sin(road.x * 8.) + weatherFrame.clock.x * 2.4);
  let reflected = normalize(vec3f(ray.x, -ray.y, ray.z) + wave +
    ripple * mix(vec3f(.036, .1, .036), vec3f(.009, .032, .009), wet));

  // Project once into view space. Perspective divide along the segment is
  // then two multiply-adds; samples use radial depth, in metres.
  let start = ray * depthToRoad;
  let va = vec3f(dot(start, camera.right), dot(start, camera.up), dot(start, camera.forward));
  let vr = vec3f(dot(reflected, camera.right), dot(reflected, camera.up), dot(reflected, camera.forward));
  var low = .04;
  var lowGap = -1.;
  var span = .224;
  var result = src;
  for (var i = 0; i < 10; i++) {
    var high = low + span;
    let local = va + vr * high;
    if (local.z < .1) { break; }
    let p = .5 + local.xy / (local.z * scale);
    if (any(abs(p - .5) > vec2f(.497))) { break; }
    let obstacle = depth(p);
    let gap = length(local) - obstacle;
    if (obstacle > depthToRoad + .033 && gap > .013 && gap < span * 1.21 + .136) {
      var hit = p;
      var highGap = gap;
      for (var j = 0; j < 3; j++) {
        let mid = .5 * (low + high);
        let q = va + vr * mid;
        let probe = .5 + q.xy / (q.z * scale);
        let sampleDepth = depth(probe);
        let difference = length(q) - sampleDepth;
        if (sampleDepth > depthToRoad && difference > 0.) {
          high = mid;
          highGap = difference;
          hit = probe;
        } else {
          low = mid;
          lowGap = -difference;
        }
      }
      // Interpolate the signed depth crossing to avoid stair-stepping on
      // reflected signs and fixtures. At silhouettes keep the known hit.
      let spread = lowGap + highGap;
      if (lowGap > 0. && spread < 2.5 * (high - low)) {
        let crossing = va + vr * mix(low, high, lowGap / spread);
        hit = .5 + crossing.xy / (crossing.z * scale);
      }
      let edge = 1. - smoothstep(.435, .497, max(abs(hit.x - .5), abs(hit.y - .5)));
      let brightness = min(scene(hit).rgb, vec3f(2.5));
      let fresnel = .19 + .5 * pow(clamp(1. + ray.y, .0, 1.), 2.);
      let opacity = wet * edge * (1. - smoothstep(9., 17., depthToRoad)) * fresnel;
      result = src + (brightness - src * .65) * opacity;
      break;
    }
    low = high;
    lowGap = -gap;
    span *= 1.42;
  }
  return result;
}
`
