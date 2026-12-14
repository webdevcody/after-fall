import { readFile, realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { asset } from './api.mjs'
import { SpawnError } from './auth.mjs'

export const root = fileURLToPath(new URL('../', import.meta.url))
// Allow only authored public media. Never accept arbitrary paths from
// generated source, directory listings or the game account's local state.
const allowed = [
  /^public\/interface\/barlow-condensed-600\.woff2$/,
  /^spawn\/interface\/afterfall\.png$/,
  /^spawn\/creatures\/weathering\.png$/,
  /^spawn\/allies\/responder\.glb$/,
  /^spawn\/arena\/town\.glb$/,
  /^spawn\/arms\/(?:free|shove|cradle|support|left|right|(?:pistol|knife|carbine|scatter|sword|sledge|ak|deagle)(?:-world)?)\.glb$/,
  /^spawn\/arms\/(?:pistol|scatter|carbine|ak|deagle)-insert(?:-alt)?\.glb$/,
  /^spawn\/audio\/[a-z]+\.mp3$/,
  /^(?:public|spawn)\/creatures\/(?:mutant|walker)\.glb$/
]

export async function projectFile(path) {
  const local = join(root, path)
  if (!local.startsWith(root) || await realpath(local) !== local) throw new SpawnError('Invalid source path or symlink.')
  const bytes = await readFile(local)
  if (/\b(?:sak|sbk)_[0-9a-zA-Z_-]{12,}|PRIVATE KEY-----/.test(bytes.toString('latin1'))) {
    throw new SpawnError('A project file contains credential-like data. No upload.')
  }
  return bytes
}

export async function media(path) {
  if (!allowed.some(pattern => pattern.test(path))) throw new SpawnError('Unrecognized asset in Spawn project.')
  const bytes = await projectFile(path)
  if (path.endsWith('.png') && bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new SpawnError('Invalid PNG asset.')
  }
  if (path.endsWith('.woff2') && bytes.toString('ascii', 0, 4) !== 'wOF2') {
    throw new SpawnError('Invalid WOFF2 asset.')
  }
  if (path.endsWith('.glb') && (bytes.toString('ascii', 0, 4) !== 'glTF' ||
      bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length)) {
    throw new SpawnError('Invalid GLB asset.')
  }
  if (path.endsWith('.mp3') && bytes.toString('ascii', 0, 3) !== 'ID3' &&
      (bytes[0] !== 255 || (bytes[1] & 224) !== 224)) throw new SpawnError('Invalid MP3 asset.')
  return asset(path, bytes)
}
