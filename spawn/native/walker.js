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
  if (slot == 0u || slot == 9u) { return piece == 0u; }
  let bit = select(1u << ((slot - 1u) % 4u), 1u, slot == 10u);
  if (piece != 0u) { return piece == bit; }
  let cap = slot >= 5u && slot <= 8u;
  return ((lost & bit) != 0u) == cap;
}
fn fragment(c: VertexOutput) -> Lit {
  let cloth = painted(c).rgb;
  let view = normalize(camera.at - c.at);
  let rim = 1. - clamp(dot(c.normal, view), 0., 1.);
  let sky = .65 + .35 * c.normal.y;
  let fill = (cloth * vec3f(.115, .141, .164) +
    (cloth + vec3f(.064)) * vec3f(.113, .171, .229) * rim * rim) * sky;
  return Lit(cloth, c.at, c.normal, .69, 0., fill);
}`
