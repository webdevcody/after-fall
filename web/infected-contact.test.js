import test from 'node:test'
import assert from 'node:assert/strict'
import { encounter } from './test-support/encounter.js'
import { equipment, playerActions, playerState, swapDuration } from '../shared/campaign.js'

test('actual web melee contacts follow the equipped item and respect cover', async () => {
  for (const kind of ['sword', 'sledge', 'knife']) {
    const { group, ctx, events } = await encounter([
      [0, -1.53, 'zombie'], [.88, -1.4, 'zombie'], [-.9, -1.6, 'zombie']
    ], { walls: [[.32, -.87, .52, -.61]] })
    try {
      Object.assign(ctx.state, playerState())
      ctx.input = { pressed: new Set(), fire: false, aim: false }
      ctx.survivors = group
      const actions = playerActions(ctx)
      if (kind === 'knife') actions.select(3)
      else actions.collect({ type: kind })
      ctx.input.fire = true
      actions.update(swapDuration)
      ctx.input.fire = false
      actions.update(equipment[kind].contact - .01)
      assert.equal(events.filter(e => e.name === 'hit').length, 0)
      actions.update(.02)
      const hits = events.filter(e => e.name === 'hit')
      assert.equal(hits.length, kind === 'sword' ? 2 : 1)
      assert.ok(hits.every(e => e.weapon === kind && e.position.x <= 0))
      assert.equal(group.remaining(), kind === 'sword' ? 1 : kind === 'sledge' ? 2 : 3)
    } finally {
      group.dispose()
    }
  }
})

test('each new ranged pickup is usable in slot one, emits a single hit and preserves prior gear', async () => {
  for (const kind of ['ak', 'deagle']) {
    const { group, ctx, events } = await encounter([[0, -3, 'zombie'], [0, -5, 'mutant']])
    try {
      Object.assign(ctx.state, playerState())
      ctx.input = { pressed: new Set(), fire: true, aim: false }
      ctx.survivors = group
      ctx.camera.lookAt(0, 1.12, -3)
      const actions = playerActions(ctx)
      actions.collect({ type: kind })
      assert.deepEqual(ctx.state.slots, [kind, 'pistol', 'knife'])
      actions.update(swapDuration - .01)
      assert.equal(ctx.state.ammo, equipment[kind].capacity)
      actions.update(.02)
      assert.equal(ctx.state.ammo, equipment[kind].capacity - 1)
      const hits = events.filter(e => e.name === 'hit')
      assert.equal(hits.length, 1)
      assert.equal(hits[0].weapon, kind)
      assert.equal(hits[0].kind, 'zombie')
    } finally {
      group.dispose()
    }
  }
})
