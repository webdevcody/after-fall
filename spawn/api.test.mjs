import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asset, connect, address, repository } from './api.mjs'

const token = 'fixture-only-agent-auth'
const id = '11111111-1111-1111-1111-111111111111'
const appId = '22222222-2222-2222-2222-222222222222'
const owner = { actorClass: 'agent', username: 'editor', handle: '@@editor', linkedTo: 'webdevcody', userId: 'fixture' }
const world = { appId, worldId: id, address, git: repository, standing: 'editor', engine: { core: 2 }, doors: {ref:'https://www.spawn.co/api/sdk/v1/' + id + '/agent/verb/ref'} }
const access = { ...owner, role: 'editor', world: { id, appId } }
const sdk = '/api/sdk/v1/' + id
const response = (obj, status = 200) => Response.json(obj, { status })
const fail = () => { throw new Error('Unexpected network mutation.') }

function client(route = fail, options = {}) {
  return connect(token, {
    async request(path, init) {
      const url = new URL(path)
      assert.equal(init.redirect, 'error')
      if (url.host === 'www.spawn.co') assert.equal(init.headers.authorization, 'Bearer ' + token)
      else assert.equal(init.headers.authorization, undefined)
      if (url.pathname === '/api/agent/v1/me') return response({ ...owner, worlds: [options.world ?? world] })
      if (url.pathname === '/api/agent/v1/access') {
        assert.equal(url.searchParams.get('slug'), address)
        return response(options.access ?? access)
      }
      return route(url, init)
    },
    wait: async () => {}, storageOrigin: 'https://store.invalid'
  })
}

test('token role, target slug, git host and app IDs must agree before any write', async () => {
  for (const wrong of [{ role: 'viewer' }, { world: { id, appId: id } }, { userId: 'other' }]) {
    await assert.rejects(client(fail, { access: { ...access, ...wrong } }), /editor access/)
  }
  for (const wrong of [{ address: '@webdevcody/unrelated' }, { git: 'https://other.invalid/repo.git' }]) {
    await assert.rejects(client(fail, { world: { ...world, ...wrong } }), /cannot edit/)
  }
})

test('only the pinned Spawn 7 project and its own reference are accepted', async () => {
  const api = await client(url => {
    assert.equal(url.pathname, sdk + '/agent/verb/ref')
    return response({ text: 'Game API', exit: 0 })
  })
  assert.deepEqual(await api.reference(), { text: 'Game API', exit: 0 })
  assert.equal(api.publish, undefined)
  await assert.rejects(client(fail, { world: { ...world, engine: { core: 3 } } }), /requires Spawn 7/)
  await assert.rejects(client(fail, { world: { ...world, doors: {} } }), /verified project/)
})

test('direct carry retries pending and busy responses, verifies returned content address', async () => {
  const bytes = Buffer.from('hello')
  const file = asset('ambient.wav', bytes)
  assert.equal(file.name, 'value.2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824.wav')
  const statuses = [503, 202, 200]
  const api = await client((url, init) => {
    assert.equal(url.pathname, sdk + '/assets/' + file.name)
    assert.equal(init.headers['content-type'], 'audio/wav')
    assert.deepEqual(init.body, bytes)
    return response({ status: 'exists', name: file.name.replace('.wav', '.mp3') }, statuses.shift())
  })
  assert.equal(await api.upload(file, bytes), file.cdn)
  await assert.rejects(api.upload(file, Buffer.from('expected different bytes')), /changed/)
  assert.equal(statuses.length, 0)
})

test('large assets carry by signed storage target with no Spawn credential sent to storage', async () => {
  const bytes = Buffer.alloc(4500001)
  const file = asset('town.glb', bytes)
  let calls = 0
  const api = await client((url, init) => {
    calls++
    if (url.pathname.endsWith('/upload-target')) {
      assert.deepEqual(JSON.parse(init.body), { name: file.name, sizeBytes: bytes.length })
      return response({ status: 'upload', name: file.name, maxBytes: bytes.length, contentType: file.mime, uploadUrl: 'https://store.invalid/signed', tempPath: 'user-uploads/test/carry/town' })
    }
    if (url.host === 'store.invalid') {
      assert.equal(init.body, bytes)
      assert.equal(init.headers['content-length'], String(bytes.length))
      return new Response()
    }
    assert.equal(url.pathname, sdk + '/assets/' + file.name)
    assert.deepEqual(JSON.parse(init.body), { tempPath: 'user-uploads/test/carry/town' })
    return response({ status: 'carried', name: file.name }, 201)
  })
  assert.equal(await api.upload(file, bytes), file.cdn)
  assert.equal(calls, 3)
})

test('gameplay check has no release action and never repeats a metered call', async () => {
  let calls = 0
  const api = await client((url, init) => {
    calls++
    assert.equal(url.pathname, sdk + '/agent/verb/play')
    assert.equal(init.method, 'POST')
    assert.equal(JSON.parse(init.body).stdin, 'check("a", true)')
    return response({ error: token }, 503)
  })
  await assert.rejects(api.play('check("a", true)'), err => err.message.includes('503') && !err.message.includes(token))
  assert.equal(calls, 1)
})
