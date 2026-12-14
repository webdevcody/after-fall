import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { runInNewContext } from 'node:vm'
import { plan } from './build.mjs'
import { schema } from './native/arena.js'

// Execute exactly the staged entry point. Only platform primitives are
// replaced, so offline tests can catch wiring mistakes before an SDK play.
test('staged game binds the camera, input, HUD, monsters, audio and inventory together', async () => {
  const { files } = await plan()
  const result = await build({
    bundle: true, entryPoints: ['afterfall.js'], format: 'iife', globalName: 'entry',
    write: false, logLevel: 'silent', platform: 'neutral',
    plugins: [{
      name: 'world',
      setup(b) {
        b.onResolve({ filter: /.*/ }, ({ path }) => ({ path: path.replace(/^\.\//, ''), namespace: 'world' }))
        b.onLoad({ filter: /.*/ }, ({ path }) => {
          if (path === 'lib/sound') return { contents: 'export function sound(name) { return playSound(name) }' }
          if (path === 'lib/motion/stored') return { contents: 'export function stored(id) { return { id, motion: name => name } }' }
          if (path === 'lib/motion') return { contents: 'export function play() {} export function stop() {} export function playing() {return true}' }
          return { contents: files.get(path) }
        })
      }
    }]
  })
  const panel = { move: { right: 0, forward: 0 }, look: {}, bestScore: 0, bestWave: 0 }
  for (const [name, type] of Object.entries(schema)) if (type === 'button') panel[name] = {}
  const me = { fov: 0 }, person = { player: me, arena: panel, at: {}, rotation: {} }
  const nodes = new Set(), sounds = new Set()
  const scene = {
    room: {}, me, gpu: { writeBuffer() {}, writeTexture() {} },
    canvas: { width: 1280, height: 720, safeArea: [0, 0, 1280, 720] },
    pointer: { touch: false },
    having: () => [person],
    spawn(t) {
      if (Array.isArray(t.at)) t.at = { x: t.at[1], y: t.at[2], z: t.at[3] }
      if (Array.isArray(t.rotation)) t.rotation = { x: t.rotation[0], y: t.rotation[1], z: t.rotation[2] }
      nodes.add(t)
      return t
    },
    destroy(t) { nodes.delete(t) },
    playSound(name) { sounds.add(name); return { playing: true, stop() {} } }
  }
  runInNewContext(result.outputFiles[0].text + '\nMath.random = () => .47', scene)
  const tick = () => scene.entry.step(1 / 30)
  const tap = key => { panel[key].pressed = true; tick(); panel[key].pressed = false }
  tick()
  assert.equal(panel.mode, 'menu')
  tap('start')
  assert.equal(panel.remaining, 3)
  assert.equal([...nodes].filter(n => n.walker).length, 3)
  assert.ok([...nodes].some(n => n.eye && n.camera && n.at.y > 1.5))
  tap('fire')
  assert.equal(panel.ammo, 11)
  tap('reload')
  for (let i = 0; i < 60; i++) tick()
  assert.equal(panel.ammo, 12)
  tap('pause')
  assert.equal(panel.mode, 'paused')
  tap('pause')
  for (let i = 0; i < 480 && !panel.grabbed; i++) tick()
  assert.ok(panel.grabbed)
  tap('jump')
  assert.equal(panel.grabbed, false)
  assert.ok([...nodes].some(n => n.handpush))
  assert.ok(sounds.size > 4)
})
