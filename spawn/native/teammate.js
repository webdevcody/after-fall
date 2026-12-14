// One shared skin. Material slots match spawn/allies/generate.mjs.
export const schema = { seat: 'u8', lamp: 'u8' }
export const local = true
export const model = '@asset:spawn/allies/responder.glb'
export const bounds = [3, 3, 3]
export const pointerEvents = 'none'

// The generator and native cycle rates use the same duration in seconds.
export const durations = {
  idle: 3.8, ready: 2.6, walk: .82, run: .619, back: .82, left: .74, right: .74,
  low: 2.9, sneak: .85, air: 1.4, trapped: 1.15, escape: .48, sweep: .62,
  check: 1.65, pulse: .23, down: 2.25
}

export const shader = `
fn fragment(c: VertexOutput) -> Lit {
  let surface = u32(c.slot);
  let seat = u32(teammate_seat(c.thing));
  var stripe = vec3f(.238, .680, 1.);
  var mark = 29850u;
  if (seat == 1u) { stripe = vec3f(.863, .397, .056); mark = 29671u; }
  if (seat == 2u) { stripe = vec3f(.565, .784, .279); mark = 31207u; }
  if (seat == 3u) { stripe = vec3f(.823, .323, .456); mark = 18925u; }
  let eye = normalize(camera.at - c.at);
  let facing = clamp(dot(c.normal, eye), 0., 1.);
  let edge = (1. - facing) * (1. - facing);
  var cloth = painted(c).rgb;
  var light = vec3f(0.);
  var rough = .8;
  var metal = .018;
  if (surface == 1u) {
    cloth = mix(cloth, cloth.r * stripe, .55);
  } else if (surface == 2u) {
    cloth = cloth * stripe;
    light = stripe * (.38 + .55 * facing);
    rough = .39;
  } else if (surface == 3u) {
    rough = .58;
  } else if (surface == 4u) {
    let shine = smoothstep(.05, .43, reflect(-eye, c.normal).y);
    light = vec3f(.079, .12, .16) * (shine + edge);
    rough = .19;
    metal = .42;
  } else if (surface == 5u) {
    let q = (vec2f(c.uv.x, 1. - c.uv.y) - vec2f(.5)) * vec2f(7., 5.4) + vec2f(1.5, 2.5);
    let cell = vec2u(clamp(floor(q), vec2f(0.), vec2f(2., 4.)));
    let digit = all(q >= vec2f(0.)) && all(q < vec2f(3., 5.)) &&
      ((mark >> (cell.x + 3u * cell.y)) & 1u) == 1u;
    cloth = select(vec3f(.013), stripe, digit);
    light = select(vec3f(0.), stripe * .82, digit);
  } else if (surface == 6u) {
    light = stripe * (.14 + 1.25 * teammate_lamp(c.thing));
  }
  let fill = (cloth * vec3f(.143, .159, .178) +
    (cloth + vec3f(.08)) * vec3f(.11, .15, .24) * edge) * (.77 + .23 * c.normal.y);
  return Lit(cloth, c.at, c.normal, rough, metal, fill + light);
}`
