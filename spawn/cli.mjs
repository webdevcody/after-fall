import { connect, dev } from './api.mjs'
import { localToken, SpawnError } from './auth.mjs'
import { plan, diff } from './build.mjs'
import { checkRevision, reviewed, withWorld } from './git.mjs'
import { projectFile } from './files.mjs'

const usage = 'Usage: npm run spawn -- plan | status | sync <reviewed-main-revision> | verify'
const [command = 'plan', revision, extra] = process.argv.slice(2)

async function main() {
  if (extra || !['plan', 'status', 'sync', 'verify'].includes(command) ||
      (command === 'sync') !== Boolean(revision)) throw new SpawnError(usage)
  if (command === 'sync') reviewed(revision)
  const build = await plan()
  const size = build.assets.reduce((n, file) => n + file.size, 0)
  console.log(dev)
  console.log(build.files.size + ' native files, ' + build.assets.length + ' assets, ' + size + ' bytes')
  console.log('Build ' + build.hash)
  if (command === 'plan') return
  const token = await localToken()
  const api = await connect(token, { storageOrigin: process.env.SPAWN_STORAGE_ORIGIN })
  await withWorld(token, api.username, async world => {
    console.log('Spawn 7 core ' + api.engine.core + ' at ' + world.head)
    if (command === 'sync') checkRevision(revision, world.head)
    const changes = await diff(world, build.files)
    console.log('Pending developer changes: ' + changes.size)
    if (command === 'status') {
      for (const [name, text] of changes) console.log(text === null ? '-' : world.files.includes(name) ? '~' : '+', name)
      return
    }
    if (command === 'verify') {
      if (changes.size) throw new SpawnError('The developer world differs from this build. Check status.')
      const script = (await projectFile('spawn/check.play')).toString('utf8')
      await world.confirm()
      const result = await api.play(script)
      const lines = result.text.split('\n').filter(line => !line.includes(token) && !/https?:|s[ab]k_|authorization/i.test(line))
      for (const line of lines.slice(0, 50)) console.log(line.replace(/[\x00-\x1f]/g, '').slice(0, 300))
      if (result.exit !== 0) throw new SpawnError('The Spawn gameplay checks failed.')
      await world.confirm()
      return
    }
    await world.confirm()
    if (!changes.size) return
    // Immutable CDN names already present in the verified developer scripts
    // were carried by a previous sync. Avoid retransmitting the whole town.
    const existing = new Set()
    if (process.env.SPAWN_RECHECK_ASSETS !== '1') {
      for (const name of build.files.keys()) {
        if (!world.files.includes(name)) continue
        const source = await world.read(name)
        for (const [, cdn] of source.matchAll(/['"](cdn\/value\.[a-f0-9]{64}\.(?:glb|mp3))['"]/g)) existing.add(cdn)
      }
    }
    const queue = build.assets.filter(file => !existing.has(file.cdn))
    let failure
    async function upload() {
      try {
        while (!failure && queue.length) {
          const file = queue.shift()
          await api.upload(file, await projectFile(file.path))
        }
      } catch (error) { failure ??= error }
    }
    await Promise.all([upload(), upload(), upload()])
    if (failure) throw failure
    const head = await world.push(changes)
    console.log('Development revision ' + head)
    console.log('Run npm run spawn -- verify to test this build.')
  })
}

main().catch(error => {
  console.error(error instanceof SpawnError ? error.message : 'Could not prepare the Spawn build. Review the files and try again.')
  process.exitCode = 1
})
