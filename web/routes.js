import { equipment, isMelee, pickupPrompt, resetPickup, syncPickup } from '../shared/campaign.js'
import { updatePickupModel } from './pickup-models.js'

export function resetSupplies(items, visible) {
  for (const p of items) {
    resetPickup(p)
    updatePickupModel(p, p.type)
    p.mesh.visible = visible
  }
}

export function supplies(ctx, actions, items) {
  const { state: s, input, camera, emit } = ctx
  s.prompt = s.grabbed ? 'SPACE · Shove' : ''
  let nearest = null, distance = 2
  for (const p of items) {
    p.mesh.visible = syncPickup(p, s.time)
    if (!p.mesh.visible) continue
    if (p.displayType !== p.type) updatePickupModel(p, p.type)
    if (s.grabbed || (p.type === 'health' && s.health >= 100)) continue
    if (isMelee(p.type) && s.inventory[p.type]) continue
    const d = Math.hypot(camera.position.x - p.x, camera.position.z - p.z)
    if (d >= distance || !ctx.visible(camera.position, p.mesh.position)) continue
    nearest = p
    distance = d
  }
  if (nearest) {
    // Preserve the item taken for feedback. A swap can immediately change
    // the node to the previous item before the pickup event reaches audio.
    const type = nearest.type
    s.prompt = pickupPrompt(s, type)
    if (input.pressed.has('KeyE')) {
      const refill = !!s.inventory[type]
      const amount = actions.collect(nearest)
      if (amount > 0) {
        nearest.mesh.visible = false
        emit('pickup', { type, amount, refill })
        s.prompt = ''
        if (type === 'health') return 'Medical kit used'
        if (type === 'ammo') return 'Ammo +' + amount
        const label = equipment[type].label
        return refill ? label + ' ammo +' + amount : label + ' acquired'
      }
      if (equipment[type] && !refill) return s.reloading ? 'Finish reloading' : 'Finish switching first'
      return 'Supplies full'
    }
  }
  if (!s.prompt && !isMelee(s.weapon) && !s.ammo && !s.reloading) {
    s.prompt = s.reserve ? 'R · Reload' : '3 · Melee'
  }
}
