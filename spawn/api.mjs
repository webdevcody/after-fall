import { createHash } from 'node:crypto'
import { extname } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { identity, origin, SpawnError } from './auth.mjs'

// One permitted destination, checked both by name and by IDs from independent
// read-only endpoints. A fork cannot accidentally publish to another creator.
export const address = '@webdevcody/afterfall'
export const repository = 'https://git.spawn.co/' + address + '.git'
export const play = origin + '/' + address
export const dev = play + '@dev'
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i
const types = {
  glb: 'model/gltf-binary', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac',
  woff2: 'font/woff2'
}

export function asset(path, bytes) {
  const ext = extname(path).slice(1).toLowerCase()
  const mime = types[ext]
  if (!mime || !bytes.length) throw new SpawnError('Missing or unsupported Spawn asset: ' + path)
  const hash = createHash('sha256').update(bytes).digest('hex')
  const name = 'value.' + hash + '.' + ext
  const cdn = 'cdn/value.' + hash + '.' + (mime.startsWith('audio/') ? 'mp3' : ext)
  return { path, name, cdn, mime, size: bytes.length }
}

function rejected(response, result) {
  const reason = result?.code || result?.error
  const hints = {
    content_mismatch: 'Asset SHA-256 mismatch.',
    object_too_large: 'Compress this asset before uploading.'
  }
  throw new SpawnError('Spawn returned HTTP ' + response.status + '. ' + (Object.hasOwn(hints, reason) ? hints[reason] : 'Check your project and access.'))
}

export async function connect(token, { request = fetch, wait = sleep, storageOrigin = origin } = {}) {
  if (!token) throw new SpawnError('Sign in with the Spawn client first, using the Afterfall project invite.')
  const me = await identity(token, request)
  const world = me.worlds?.find(item => item.address === address)
  if (!world || world.git !== repository ||
      !uuid.test(world.worldId) || !uuid.test(world.appId)) {
    throw new SpawnError('This token cannot edit ' + address + ' or the project is unavailable.')
  }
  async function api(path, method = 'GET', body, mime) {
    if (!/^\/api\//.test(path)) throw new SpawnError('Invalid SDK path.')
    const headers = { authorization: 'Bearer ' + token }
    if (body) headers['content-type'] = mime || 'application/json'
    // Play requests count against a creator’s quota. Only retry idempotent calls.
    const retryable = method === 'PUT' || method === 'GET' || path.endsWith('/upload-target')
    for (let attempt = 0; ; attempt++) {
      const response = await request(origin + path, {
        method, headers, body: body && !mime ? JSON.stringify(body) : body,
        redirect: 'error', signal: AbortSignal.timeout(180000)
      }).catch(() => { throw new SpawnError('Spawn did not respond. Verify the remote state before retrying.') })
      const result = await response.json().catch(() => null)
      if (retryable && [202, 429, 503].includes(response.status)) {
        if (attempt >= 8) throw new SpawnError('Spawn is still processing this request. Retry later.')
        const delay = Number(response.headers.get('retry-after')) || Math.min(2 ** attempt, 10)
        await wait(1000 * Math.min(90, Math.max(1, delay)))
        continue
      }
      if (!response.ok || !result) rejected(response, result)
      return result
    }
  }
  const access = await api('/api/agent/v1/access?slug=' + encodeURIComponent(address))
  if (access.role !== 'editor' || access.userId !== me.userId || access.world?.id !== world.worldId ||
      access.world?.appId !== world.appId || world.standing !== 'editor') {
    throw new SpawnError('Afterfall editor access and matching world IDs are required.')
  }
  const sdk = '/api/sdk/v1/' + world.worldId
  const engine = world.engine
  if (engine?.core !== 2 || world.doors?.ref !== origin + sdk + '/agent/verb/ref') {
    throw new SpawnError('Afterfall requires Spawn 7 core 2 and the verified project API.')
  }

  async function upload(file, bytes) {
    const expected = asset(file.path, bytes)
    if (file.name !== expected.name || file.cdn !== expected.cdn) throw new SpawnError('Asset changed during staging.')
    const { name, size, mime, cdn } = expected
    const path = sdk + '/assets/' + name
    let receipt
    // Content-Length includes the request headers in the documented 4.5 MB limit.
    if (size <= 4400000) {
      receipt = await api(path, 'PUT', bytes, mime)
    } else {
      const target = await api(sdk + '/assets/upload-target', 'POST', { name, sizeBytes: size })
      if (target.status === 'exists') receipt = target
      else {
        let url
        try { url = new URL(target.uploadUrl) } catch { throw new SpawnError('Invalid storage address.') }
        if (target.status !== 'upload' || target.name !== name ||
          typeof target.tempPath !== 'string' || !/^user-uploads\/[a-zA-Z0-9_-]+\/carry\/[a-zA-Z0-9_-]+$/.test(target.tempPath) ||
          url.protocol !== 'https:' || url.username || url.password || url.port ||
          target.contentType !== mime || !Number.isSafeInteger(target.maxBytes) || target.maxBytes < size) {
          throw new SpawnError('Invalid upload target.')
        }
        if (url.origin !== storageOrigin) {
          throw new SpawnError('Verify Spawn storage origin ' + url.origin + ' and set SPAWN_STORAGE_ORIGIN before uploading large assets.')
        }
        // Storage receives the signed URL, not the account credential.
        const stored = await request(url, {
          method: 'PUT', headers: { 'content-type': target.contentType, 'content-length': String(size) },
          body: bytes, redirect: 'error', signal: AbortSignal.timeout(180000)
        }).catch(() => null)
        if (!stored?.ok) throw new SpawnError('Temporary upload failed. Request a fresh target.')
        receipt = await api(path, 'PUT', { tempPath: target.tempPath })
      }
    }
    if (!['carried', 'exists'].includes(receipt.status) || 'cdn/' + receipt.name !== cdn) {
      throw new SpawnError('The receipt does not match the expected content address.')
    }
    return cdn
  }

  async function verb(name, args, stdin) {
    const result = await api(sdk + '/agent/verb/' + name, 'POST', { args, stdin })
    if (!Number.isInteger(result.exit) || typeof result.text !== 'string') throw new SpawnError('Invalid Spawn verb response.')
    return result
  }

  return {
    username: me.username, engine, upload,
    async reference() { return verb('ref', []) },
    async play(script, pictures = false) {
      return verb('play', ['--glass', pictures ? '1280x720' : '800x450'], script)
    }
  }
}
