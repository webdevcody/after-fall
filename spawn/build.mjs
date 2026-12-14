import { createHash } from 'node:crypto'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { build, transform } from 'esbuild'
import { parse } from 'yaml'
import { media, projectFile, root } from './files.mjs'
import { SpawnError } from './auth.mjs'

export const starter = '4f540f20192d5fc4cd39148839bcd910838a1c73'
const replaced = ['eye.js', 'sun.yml', 'world.yml', 'you.yml']
const retired = ['follow.js', 'geometry/scatter.js', 'land/ground.js', 'look.js', 'pad.js', 'walk.js']
const digest = text => createHash('sha256').update(text).digest('hex')

function managed(name, text) {
  const comment = name.endsWith('.js') ? '//' : '#'
  return comment + ' Afterfall ' + digest(text) + '\n' + text
}

// Bundle the portable rules and HUD separately. The HUD can use shared
// equipment labels without shipping the full simulation to every viewer.
const portable = new Set([
  'spawn/run.js', 'spawn/seat.js', 'spawn/contact.js',
  'shared/campaign.js', 'shared/navigation.js', 'shared/director.js', 'shared/pursuit.js',
  'shared/motion.js', 'shared/hand-motion.js', 'shared/combat.js', 'shared/threats.js',
  'shared/rupture.js', 'shared/hud.js', 'shared/cues.js', 'shared/leaper.js', 'shared/reload-motion.js'
])
async function bundle(entry) {
  const result = await build({
    absWorkingDir: root, entryPoints: [entry], write: false, bundle: true, treeShaking: true,
    platform: 'neutral', format: 'esm', target: 'es2022', metafile: true, logLevel: 'silent'
  })
  for (const path of Object.keys(result.metafile.inputs)) {
    if (!portable.has(path)) throw new SpawnError('Unreviewed module in native gameplay bundle.')
    await projectFile(path)
  }
  return result.outputFiles[0].text
}

export async function plan() {
  const paths = await readdir(join(root, 'spawn/native'))
  const sources = new Map()
  for (const name of paths.sort()) {
    if (name === '.DS_Store') continue
    if (!/^[a-zA-Z][a-zA-Z0-9]*\.(js|yml)$/.test(name)) throw new SpawnError('Unexpected file in spawn/native.')
    sources.set(name, 'spawn/native/' + name)
  }
  sources.set('pose.js', 'spawn/arms/pose.js')
  sources.set('knife-motion.js', 'shared/knife-motion.js')
  // Audio references this module through a relative import from shared/cues.
  sources.set('reload-motion.js', 'shared/reload-motion.js')
  sources.set('lighting.js', 'shared/lighting.js')
  sources.set('trauma.js', 'shared/trauma.js')
  sources.set('infected-pose.js', 'spawn/infected-pose.js')
  sources.set('ui.js', 'spawn/ui.js')
  const files = new Map()
  const assets = new Map()
  const text = async path => (await projectFile(path)).toString('utf8')
  for (const [name, path] of sources) {
    let body = (await text(path))
      .replace(/(['"])\.\.\/(?:arms\/)?(pose|infected-pose|ui|run)\.js\1/g, "'./$2.js'")
      .replace(/(['"])(?:\.\.\/){1,2}shared\/(knife-motion|hold-motion|reload-motion|lighting|trauma|cues|case-marks|threats|leaper|rupture|hud)\.js\1/g,
        (_, quote, module) => {
          const filename = module + '.js'
          if (module !== 'hud') sources.set(filename, 'shared/' + filename)
          return quote + './' + filename + quote
        })
    for (const [, assetPath] of body.matchAll(/@asset:([a-zA-Z0-9_./-]+)/g)) {
      if (!assets.has(assetPath)) assets.set(assetPath, await media(assetPath))
    }
    body = body.replace(/@asset:([a-zA-Z0-9_./-]+)/g, (_, path) => assets.get(path).cdn)
    files.set(name, body)
  }
  const layout = JSON.parse(await text('spawn/arena/layout.json'))
  const poses = JSON.parse(await text('spawn/arms/poses.json'))
  files.set('assets.js', 'export const layout = ' + JSON.stringify(layout) +
    '\nexport const poses = ' + JSON.stringify(poses) + '\n')
  files.set('run.js', await bundle('spawn/run.js'))
  if (files.get('ui.js').includes('./hud.js')) files.set('hud.js', await bundle('shared/hud.js'))
  for (const [name, body] of files) {
    if (/\b(?:document|localStorage|sessionStorage|process\.env|SPAWN_TOKEN|XMLHttpRequest)\b|@asset:|\b(?:sak|sbk)_[\w-]{12,}/.test(body)) {
      throw new SpawnError('Disallowed platform input in ' + name)
    }
    if (name.endsWith('.js')) {
      await transform(body, { loader: 'js', target: 'es2022', logLevel: 'silent' })
      for (const [, dep] of body.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g)) {
        if (!dep.startsWith('lib/') && (!dep.startsWith('./') || !files.has(dep.slice(2)))) {
          throw new SpawnError('Unresolved platform import ' + dep + ' in ' + name)
        }
      }
    } else parse(body)
    files.set(name, managed(name, body))
  }
  if (!files.has('afterfall.js') || !files.has('world.yml') || !files.has('you.yml') ||
      !assets.has('spawn/arena/town.glb')) throw new SpawnError('Incomplete native tree.')
  return { files, assets: [...assets.values()], hash: digest(JSON.stringify([...files])) }
}

// Match the reviewed, unmodified starter or files written by this tool. A
// creator's subsequent manual changes must be merged before another sync.
export async function diff(world, files) {
  if (world.head !== starter && !world.files.includes('world.yml')) {
    throw new SpawnError('Review the missing world.yml before syncing.')
  }
  const changes = new Map()
  for (const [name, content] of files) {
    if (world.files.some(path => path.startsWith(name + '/'))) throw new SpawnError('Path conflict in world tree.')
    const prior = await world.read(name)
    if (prior === content) continue
    if (prior !== null && !(world.head === starter && replaced.includes(name))) {
      const source = prior.slice(prior.indexOf('\n') + 1)
      if (managed(name, source) !== prior) throw new SpawnError('Review the creator’s changes in ' + name + ' before syncing.')
    }
    changes.set(name, content)
  }
  // Retire only the untouched stock grass field and stock controller on the
  // approved starter commit. Earlier content remains in the world history.
  if (world.head === starter) {
    for (const name of retired) if (world.files.includes(name)) changes.set(name, null)
  }
  return changes
}
