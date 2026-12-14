// Keep a generous culling volume for the outstretched arm and fallen pose.
export const schema = 'bool'
export const local = true
export const model = '@asset:spawn/creatures/walker.glb'
export const bounds = [4, 4, 4]
export const pointerEvents = 'none'
// Cool edge bounce lifts wet clothing out of the dark street. The scene
// still supplies the main light, shadows, lamp response and fog.
export const shader = `
fn keep(c: VertexOutput) -> bool {
  let slot = u32(c.slot);
  let lost = u32(injury_lost(c.thing));
  let piece = u32(injury_piece(c.thing));
  let style = u32(injury_style(c.thing));
  let mask = u32(injury_fracture(c.thing));
  if (mask != 0u && piece == 0u) {
    if (slot == 0u) {
      // This branch is cold for all live actors. A nearest, base-mip
      // sample keeps each seam locked to the original animated skin.
      let uv = clamp(c.uv, vec2f(.00049), vec2f(.99951));
      let p = vec2f(uv.x, uv.y * .5 + select(0., .5, style == 8u));
      let rgb = textureSampleLevel(afWear, nearestSampler, p, 0.).rgb;
      let panel = u32(dot(step(vec3f(.5), rgb), vec3f(1.,2.,4.)));
      if (panel == 1u) { return (mask & 16u) == 0u; }
      if (panel == 2u) { return (mask & 35u) != 35u; }
      if (panel >= 3u) {
        let side = select(2u, 1u, (panel & 1u) != 0u);
        let row = select(32u, 64u, panel >= 5u);
        return (mask & (row | side)) != (row | side);
      }
    } else if (slot >= 9u && style != 8u) {
      let row = select(32u, 16u, c.uv.x >= .5);
      if ((mask & row) != 0u) { return false; }
    } else if ((slot == 9u || slot == 10u || slot == 11u) && (mask & 33u) == 33u) {
      return false;
    } else if (slot >= 1u && slot <= 8u && (mask & 32u) != 0u) {
      let side = 1u << ((slot - 1u) % 4u);
      if ((mask & side) != 0u) { return false; }
    }
  }
  // Walker slots 9..15 hold workwear, 16 the leaper mantle. Mutants
  // retain their original growth surfaces at 9 and 10. A loose arm or leg
  // never gets a copy of the upper-body garment or headwear.
  if (slot == 16u) { return piece == 0u && style == 9u; }
  if (slot >= 9u && style != 8u) {
    return piece == 0u && slot == 8u + style;
  }
  if (slot == 11u) { return piece == 0u && injury_role(c.thing) == 2.; }
  if (slot == 0u || slot == 9u) { return piece == 0u; }
  let bit = select(1u << ((slot - 1u) % 4u), 1u, slot == 10u);
  if (piece != 0u) { return piece == bit; }
  let cap = slot >= 5u && slot <= 8u;
  return ((lost & bit) != 0u) == cap;
}
fn fragment(c: VertexOutput) -> Lit {
  var cloth = painted(c).rgb;
  let style = u32(injury_style(c.thing));
  let slot = u32(c.slot);
  if (style > 0u && style < 8u) {
    if (slot >= 9u) {
      // Edge scuff, fine weave and dark rain stains follow the panel UVs.
      let panelUV = vec2f(fract(c.uv.x * 2.), c.uv.y);
      let grain = afNoise(panelUV * vec2f(4.8, 1.94));
      let stains = afNoise(panelUV * vec2f(.28, .089) + vec2f(.062 * f32(style), .32));
      let mud = smoothstep(.53, .84, stains.r * .67 + grain.y * .33);
      let pattern = .68 + .41 * grain.r + .16 * sin(panelUV.x * 1730.) * grain.b;
      cloth = mix(cloth, cloth * vec3f(.29, .09, .055), mud * .76) * pattern;
    } else if (slot <= 4u) {
      // Keep the worker's wrinkles, old bloodstains and face detail.
      let shades = array<vec3f,8>(
        vec3f(1.), vec3f(.048,.078,.09), vec3f(.18,.133,.043), vec3f(.114,.254,.227),
        vec3f(.029,.053,.09), vec3f(.275,.233,.161), vec3f(.069,.081,.056), vec3f(.077,.031,.037));
      let skin = array<vec3f,8>(
        vec3f(1.), vec3f(.83,.74,.67), vec3f(.78,.85,.69), vec3f(.71,.85,.87),
        vec3f(.69,.59,.53), vec3f(1.,.91,.72), vec3f(.69,.78,.6), vec3f(.79,.66,.74));
      let rust = smoothstep(1.26, 1.88, cloth.r / (.002 + cloth.g));
      let dye = rust * smoothstep(.95, 1.32, cloth.g / (.001 + cloth.b)) *
        (1. - smoothstep(.062, .13, cloth.g)) * smoothstep(.016, .053, cloth.r);
      let denim = smoothstep(1.09, 1.61, cloth.b / (.003 + cloth.r)) *
        (1. - smoothstep(.08, .17, cloth.r));
      let fabric = shades[style] * (.47 + cloth.r * 1.83);
      cloth = mix(cloth * skin[style], fabric, dye * .94);
      cloth *= mix(vec3f(1.), vec3f(.6) + 3.1 * shades[style], denim);
    }
  }
  let role = injury_role(c.thing);
  let warning = injury_charge(c.thing);
  var glow = vec3f(0.);
  if (role == 3.) {
    if (slot <= 4u) {
      let stain = smoothstep(.018, .1, cloth.r - cloth.g) * (1. - smoothstep(.063,.135,cloth.g));
      cloth = mix(cloth * vec3f(.75,.86,.91), vec3f(.056,.111,.148) * (.29 + cloth.r * 1.9), stain * .72);
      let bounce = smoothstep(.024,.097,cloth.g + .18 * cloth.r);
      glow = cloth * vec3f(.31,.396,.438) * warning * (.21 + .79 * bounce);
    } else if (slot == 16u) {
      let fibres = afNoise(vec2f(fract(c.uv.x * 2.), c.uv.y) * vec2f(2.9, 1.1));
      cloth *= .68 + .56 * fibres.g;
      glow = cloth * vec3f(.047, .099, .115) * (.48 + warning);
    }
  }
  if (slot >= 5u && slot <= 8u) { cloth = vec3f(.109, .014, .009); }
  if (style == 8u && (slot == 9u || slot == 10u)) {
    // Keep the darker cavities even under a bright lamp. Only the fine
    // amber filaments brighten during a windup, never the entire shoulder.
    let coarse = afNoise(c.uv * vec2f(.24, .17));
    let fine = afNoise(c.uv * vec2f(1.9, 1.1) + coarse.yz * .027);
    let ridge = .58 * coarse.r + .26 * coarse.b + .16 * fine.g;
    let vein = 1. - smoothstep(.003, .027, abs(.56 - ridge));
    let horn = smoothstep(.35, .76, ridge + .13 * (fine.r - .5));
    let amber = vein * smoothstep(.32, .75, fine.b);
    let skin = mix(vec3f(.049,.01,.008), vec3f(.34,.159,.085), horn);
    cloth = mix(skin, vec3f(.46,.093,.013), amber * .71) * (.58 + .69 * fine.r);
    glow = vec3f(.73,.094,.006) * amber * (.21 + warning);
  }
  if (role == 1. && slot >= 9u) {
    cloth = mix(cloth, vec3f(.69, .077, .024) * (cloth.r + cloth.g + cloth.b), .73);
    glow = vec3f(.113, .018, .002) * warning;
  }
  if (role == 2.) {
    if (slot == 11u) {
      let ridges = afNoise(c.uv * vec2f(2.9, 1.42));
      let patina = afNoise(c.uv * vec2f(.35, .81));
      let rough = ridges.x * .48 + ridges.y * .16 + patina.z * .36;
      let seam = 1. - smoothstep(.004, .035, abs(.5 - patina.r));
      let vein = smoothstep(.36, .93, c.uv.y) * (1. - abs(c.uv.x - .5)) * (.11 + .74 * rough) +
        .21 * seam * smoothstep(.34, .69, patina.g);
      let shell = mix(vec3f(.054, .012, .009), vec3f(.4, .19, .061),
        smoothstep(.23, .93, .46 * c.uv.x + .54 * rough));
      cloth = mix(shell, vec3f(.58, .14, .021), vein) * (.2 + rough * 1.35);
      glow = vec3f(1.21, .31, .026) * vein * warning;
    } else if (slot == 9u || slot == 10u) {
      cloth *= vec3f(.93, .78, .58);
      glow += cloth * vec3f(.33, .13, .014) * warning;
    }
  }
  let view = normalize(camera.at - c.at);
  let rim = 1. - clamp(dot(c.normal, view), 0., 1.);
  let sky = .65 + .35 * c.normal.y;
  let fill = (cloth * vec3f(.115, .141, .164) +
    (cloth + vec3f(.064)) * vec3f(.113, .171, .229) * rim * rim) * sky;
  return Lit(cloth, c.at, c.normal, .69, 0., fill + glow);
}`
