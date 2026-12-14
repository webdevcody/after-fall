// Both audio adapters use the same relative levels. The hit sounds add to
// the quieter existing contact layer, never to a missed swing.
export const cueGain = {
  gear:.53, ammo:.55, aid:.49, swap:.38,
  sword:.57, sledge:.64, ak:.54, deagle:.65,
  swordhit:.41, sledgehit:.48,
  rush:.5, arrival:.36, windup:.43, shock:.57
}
const pitch = {sword:1.09, sledge:.82, knife:1.18, scatter:.91, carbine:1.05, ak:.97, deagle:1.14}

export function pickupCue(type) {
  return type === 'health' ? 'aid' : type === 'ammo' ? 'ammo' : 'gear'
}

export function equipmentPitch(type) {
  return pitch[type] ?? 1
}

export const impactCue = {sword:'swordhit', sledge:'sledgehit'}
