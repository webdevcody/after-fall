// Editor-only API client. Never import into the web application.
import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const origin = 'https://www.spawn.co'

export class SpawnError extends Error {}

function credential(value) {
  const token = value.trim()
  if (!/^[A-Za-z0-9._~+/-]{16,1024}={0,2}$/.test(token) || token.startsWith('sbk_')) {
    throw new SpawnError('Use the linked Spawn CLI credential. Invite codes are not bearer tokens.')
  }
  return token
}

async function privateDirectory(dir) {
  const info = await lstat(dir)
  if (!info.isDirectory() || (info.mode & 0o022) || (process.getuid && info.uid !== process.getuid())) {
    throw new SpawnError('Use an owned ~/.spawn directory without symlinks or group/world write permissions.')
  }
}

export async function localToken(env = process.env, home = homedir()) {
  if (env.SPAWN_TOKEN) return credential(env.SPAWN_TOKEN)
  const path = env.SPAWN_TOKEN_FILE || join(home, '.spawn', 'token')
  let file
  try {
    if (!env.SPAWN_TOKEN_FILE) await privateDirectory(join(home, '.spawn'))
    file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    const info = await file.stat()
    if (!info.isFile() || info.size > 1050 || (info.mode & 0o077) ||
        (process.getuid && info.uid !== process.getuid())) {
      throw new SpawnError('Use a private, owner-only credential file (mode 0600).')
    }
    return credential(await file.readFile('utf8'))
  } catch (error) {
    if (error.code === 'ENOENT' && !env.SPAWN_TOKEN_FILE) return null
    if (error instanceof SpawnError) throw error
    throw new SpawnError('Could not read the configured Spawn credential file.')
  } finally {
    await file?.close()
  }
}

export async function identity(token, request = fetch) {
  const auth = credential(token)
  const res = await request(origin + '/api/agent/v1/me', {
    headers: { authorization: 'Bearer ' + auth }, redirect: 'error',
    signal: AbortSignal.timeout(20000)
  }).catch(() => { throw new SpawnError('Could not reach Spawn to check your account. Try again.') })
  if (!res.ok) throw new SpawnError('Spawn could not verify the editor credential (HTTP ' + res.status + ').')
  const me = await res.json().catch(() => null)
  if (me?.actorClass !== 'agent' || me.linkedTo !== 'webdevcody' ||
      typeof me.userId !== 'string' || !me.userId || !/^[a-z0-9_]{1,30}$/.test(me.username || '') ||
      me.handle !== '@@' + me.username || me.username.includes(auth)) {
    throw new SpawnError('Use a Spawn editor credential linked to the Afterfall creator.')
  }
  return me
}
