import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { identity, localToken } from './auth.mjs'

const sample = 'fixture-agent-token-1234'
const creator = { userId: 'test-id', username: 'test', handle: '@@test', actorClass: 'agent', linkedTo: 'webdevcody' }
const request = async (url, init) => {
  assert.equal(url, 'https://www.spawn.co/api/agent/v1/me')
  assert.equal(init.headers.authorization, 'Bearer ' + sample)
  assert.equal(init.redirect, 'error')
  return Response.json(creator)
}

async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'afterfall-test-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  return { home, request, env: {}, prompt: () => sample }
}

test('reuse the CLI credential from the user’s environment or private token file', async t => {
  const opts = await fixture(t)
  const path = join(opts.home, '.spawn/token')
  assert.equal(await localToken({}, opts.home), null)
  await mkdir(join(opts.home, '.spawn'), { mode: 0o700 })
  await writeFile(path, sample, { mode: 0o600 })
  assert.equal(await localToken({}, opts.home), sample)
  assert.equal((await identity(sample, request)).handle, '@@test')
  assert.equal(await localToken({ SPAWN_TOKEN_FILE: path }), sample)
  assert.equal(await localToken({ SPAWN_TOKEN: 'other-valid-secret' }, opts.home), 'other-valid-secret')
})

test('login refuses malformed tokens, invites, unlinked accounts and network failures without printing secrets', async t => {
  const opts = await fixture(t)
  for (const request of [
    async () => Response.json({ ...creator, linkedTo: null }),
    async () => Response.json({ error: sample }, { status: 401 }),
    async () => { throw new Error(sample) },
    async () => Response.json({ ...creator, username: sample, handle: '@' + sample })
  ]) {
    await assert.rejects(identity(sample, request), error => !error.message.includes(sample))
  }
  await assert.rejects(identity('sbk_' + sample, request), /Invite/)
  await assert.rejects(identity('too short', request), /credential/)
  assert.equal(await localToken({}, opts.home), null)
})

test('existing insecure credentials are refused and never overwritten', async t => {
  const { home } = await fixture(t)
  const path = join(home, 'existing')
  await writeFile(path, sample, { mode: 0o644 })
  await assert.rejects(localToken({ SPAWN_TOKEN_FILE: path }), /owner-only/)
  assert.equal(await readFile(path, 'utf8'), sample)
})

test('the default credential directory cannot redirect reads through a symlink', async t => {
  const opts = await fixture(t)
  await symlink(opts.home, join(opts.home, '.spawn'))
  await assert.rejects(localToken({}, opts.home), /symlinks/)
  await assert.rejects(stat(join(opts.home, 'token')), { code: 'ENOENT' })
})
