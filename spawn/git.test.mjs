import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkRevision, reviewed, withWorld } from './git.mjs'
import { repository } from './api.mjs'

const base = 'a'.repeat(40), next = 'b'.repeat(40), blob = 'c'.repeat(40)
const token = 'fixture-only-git-credential'
const changes = new Map([['scripts/player.js', 'export function update() {}']])

function fake({ race = false } = {}) {
  let pushed = false
  const calls = []
  async function exec(dir, args, opts = {}) {
    const command = args[0]
    calls.push(command)
    assert.ok(!args.join(' ').includes(token))
    if (['clone', 'ls-remote', 'push'].includes(command)) {
      assert.ok(args.includes(repository))
      assert.equal(opts.token, token)
    } else assert.equal(opts.token, undefined)
    if (command === 'ls-tree') return '100644 blob ' + blob + '\tAGENTS.md\0'
    if (command === 'cat-file') return 'Spawn project'
    if (command === 'commit-tree') return next
    if (command === 'ls-remote') return (pushed || race ? next : base) + '\trefs/heads/main\n'
    if (command === 'push') {
      assert.deepEqual(args, ['push', repository, next + ':refs/heads/main'])
      pushed = true
    }
    if (command === 'rev-parse') return base
    return blob
  }
  return { exec, calls }
}

test('reviewed Spawn source uses a private bare snapshot and one non-force push only', async () => {
  const fixture = fake()
  await withWorld(token, 'editor', async remote => {
    assert.equal(remote.head, base)
    assert.equal(await remote.read('AGENTS.md'), 'Spawn project')
    assert.equal(await remote.read('.env'), null)
    assert.equal(await remote.push(changes), next)
  }, fixture.exec)
  assert.equal(fixture.calls.filter(c => c === 'push').length, 1)
})

test('a stale review, changed upstream revision, or path traversal blocks the push', async () => {
  const fixture = fake({ race: true })
  assert.throws(() => reviewed('main'))
  assert.throws(() => checkRevision(base, next))
  await assert.rejects(withWorld(token, 'editor', remote => remote.push(changes), fixture.exec), /changed/)
  const invalid = new Map([['scripts/../../.git/config', 'x']])
  await assert.rejects(withWorld(token, 'editor', remote => remote.push(invalid), fixture.exec), /Invalid world path/)
  assert.ok(!fixture.calls.includes('push'))
})
