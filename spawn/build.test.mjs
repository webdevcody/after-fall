import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parse } from 'yaml'
import { equipment } from '../shared/campaign.js'
import { plan, diff, starter } from './build.mjs'
import { media, projectFile } from './files.mjs'

test('build is deterministic, references exactly the shipped media, and contains no web runtime or credentials', async () => {
  const first = await plan()
  assert.equal(first.hash, (await plan()).hash)
  const game = [...first.files.values()].join('\n')
  const display = first.files.get('hud.js')
  for (const item of Object.values(equipment)) {
    assert.ok(!display.includes(item.label), 'Equipment in HUD module ' + item.label)
  }
  assert.doesNotMatch(game, /['"](?:Carbine|Pistol|Scattergun|Arc thrower|Digit4)['"]/)
  assert.match(first.files.get('arena.js'), /['"]KeyQ['"]/)
  assert.match(first.files.get('run.js'), /['"]KeyQ['"]/)
  assert.doesNotMatch(first.files.get('ui.js'), /s\.(?:ammo|reserve|weapon|reloading)|AMMO COLLECTED|RELOADING/)
  assert.ok(first.assets.length >= 31)
  assert.equal(new Set(first.assets.map(file => file.cdn)).size, first.assets.length)
  for (const file of first.assets) {
    assert.ok(game.includes(file.cdn))
    assert.ok(file.size > 0)
  }
  assert.doesNotMatch(game, /SPAWN_TOKEN|localhost|import .* from ['"]three|localStorage|@asset:/)
  assert.ok(parse(first.files.get('world.yml')).tools.includes('afterfall'))
  assert.equal(parse(first.files.get('you.yml')).you.per, 'player')
  assert.doesNotMatch(game, /room\.solo\s*=\s*true/)
  assert.match(first.files.get('afterfall.js'), /room\.maxPlayers\s*=\s*4/)
  assert.ok(parse(first.files.get('match.yml')).encounter.matchState)
  assert.match(first.files.get('matchState.js'), /export const server = true/)
  assert.doesNotMatch(game, /from\s*['"](?:\.\.\/)+shared\//)
  const mediaPaths = new Set(first.assets.map(asset => asset.path))
  assert.ok(mediaPaths.has('spawn/allies/responder.glb'))
  assert.ok(mediaPaths.has('spawn/arms/cradle.glb'))
  assert.ok(first.files.has('hold-motion.js'))
  assert.ok(first.files.has('reload-motion.js'))
  const inserts = [...mediaPaths].filter(path => path.includes('-insert')).sort()
  const expectedInserts = Object.entries(equipment)
    .filter(([, item]) => item.reload > 0)
    .flatMap(([name]) => ['', '-alt'].map(suffix => 'spawn/arms/' + name + '-insert' + suffix + '.glb'))
  assert.deepEqual(inserts, expectedInserts.sort())
  await assert.rejects(media('spawn/arms/knife-insert.glb'), /Unrecognized/)
  for (const cue of ['scrabble', 'perch', 'pounce', 'slam', 'reload', 'draw', 'latch', 'rack']) {
    assert.ok(mediaPaths.has('spawn/audio/' + cue + '.mp3'), 'Missing presentation cue ' + cue)
  }
  assert.equal((await media('public/interface/barlow-condensed-600.woff2')).mime, 'font/woff2')
  await assert.rejects(media('public/interface/afterfall.svg'), /Unrecognized/)
  await assert.rejects(media('spawn/allies/unreviewed.glb'), /Unrecognized/)
  await assert.rejects(media('spawn/auth.mjs'), /Unrecognized/)
  await assert.rejects(projectFile('../outside'), /Invalid/)
})

test('only the reviewed starter and pristine generated files may be updated', async () => {
  const { files } = await plan()
  const base = { head: starter, files: ['world.yml', 'land/ground.js'], read: async name => name === 'world.yml' ? 'original' : null }
  const initial = await diff(base, files)
  assert.equal(initial.get('land/ground.js'), null)
  assert.equal(initial.has('world.config.yaml'), false)
  const saved = { files: [...files.keys()], head: 'a'.repeat(40), read: async name => files.get(name) }
  assert.equal((await diff(saved, files)).size, 0)
  await assert.rejects(diff({ ...saved, files: [] }, files), /missing/)
  await assert.rejects(diff({ ...saved, read: async name => files.get(name) + 'extra' }, files), /creator/)
})
