import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

// Run the real adapter. Stub just the native entity and motion interfaces.
async function adapter() {
  const { outputFiles } = await build({
    bundle: true, write: false, platform: 'neutral', format: 'iife', globalName: 'actors',
    entryPoints: [fileURLToPath(new URL('../native/infected.js', import.meta.url))],
    plugins: [{
      name: 'motion',
      setup(b) {
        b.onResolve({ filter: /^lib\/motion/ }, a => ({ path: a.path, namespace: 'motion' }))
        b.onLoad({ filter: /.*/, namespace: 'motion' }, () => ({ contents: `
          export const stored = id => ({id, motion: name => name})
          export const play = (thing, name, options) => {
            thing.motion = name
            thing.rate = options.rate
            thing.starts = (thing.starts || 0) + 1
          }
          export const playing = (thing, name) => thing.motion === name
          export const stop = thing => {thing.motion = null}
        ` }))
      }
    }]
  })
  const visible = new Set()
  const ctx = {
    spawn(t) {
      t.at = { x: t.at[1], y: t.at[2], z: t.at[3] }
      t.rotation = { x: t.rotation[0], y: t.rotation[1], z: t.rotation[2] }
      t.size = { x: t.size[0], y: t.size[1], z: t.size[2] }
      visible.add(t)
      return t
    },
    destroy(t) { assert.ok(visible.delete(t)) }
  }
  runInNewContext(outputFiles[0].text, ctx)
  const game = { state: { time: 0, mode: 'playing' }, enemies: [] }
  function step(frames = 1) {
    for (let i = 0; i < frames; i++) {
      game.state.time += 1 / 60
      ctx.actors.infected(game, {}, 1 / 60)
    }
  }
  return { game, visible, step, clear: () => ctx.actors.infected(null, {}, 0) }
}

function actor(id) {
  return {
    id, variant: '', phase: .15, scale: 1, speed: 1.1, mutant: id % 2 === 0,
    x: 0, y: 0, z: 0, vx: 0, vz: -1, yaw: 0, action: 'walk', actionAt: 0, severed: 0
  }
}

test('native pieces are independent and bounded, and restart clears actors and debris', async () => {
  const { game, step, visible, clear } = await adapter()
  game.enemies = Array.from({ length: 4 }, (_, i) => actor(i))
  step()
  assert.equal(visible.size, 4)
  for (const e of game.enemies) e.severed = 15
  step()
  assert.equal(visible.size, 12)
  for (const t of visible) {
    assert.ok(t.injury.lost === 15 || t.injury.piece > 0)
    assert.ok(Object.values(t.at).every(Number.isFinite))
  }
  step(225)
  assert.equal(visible.size, 12)
  step(60)
  assert.equal(visible.size, 4)
  clear()
  assert.equal(visible.size, 0)
})

test('standing jitter cannot interrupt motion, and the first lost leg immediately changes the pose', async () => {
  const { game, step, visible, clear } = await adapter()
  const e = actor(1)
  game.enemies.push(e)
  const action = name => {
    e.actionAt = game.state.time
    e.action = name
    step()
  }
  step()
  const [body] = visible
  for (let i = 0; i < 8; i++) action(i % 2 ? 'walk' : 'idle')
  assert.equal(body.starts, 1)
  e.crawling = true
  e.severed = 8
  e.crawlAt = game.state.time
  action('hit')
  assert.equal(body.motion, 'buckle2')
  assert.equal(body.injury.lost, 8)
  assert.equal(visible.size, 2)
  step(54)
  action('walk')
  assert.equal(body.motion, 'crawl2')
  action('lunge')
  assert.equal(body.motion, 'snatch2')
  action('grab')
  assert.equal(body.motion, 'struggle2')
  action('fall')
  assert.equal(body.motion, 'sprawl2')
  clear()
  assert.equal(visible.size, 0)
})
