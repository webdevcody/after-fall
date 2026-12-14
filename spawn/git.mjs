// Spawn's authoring protocol is git. Work on a temporary, bare snapshot of
// the dedicated world. Never check out or execute creator-authored code.
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { repository } from './api.mjs'
import { SpawnError } from './auth.mjs'

const helper = username => '!f() { if test "$1" = get; then printf "username=' + username + '\\npassword=%s\\n" "$SPAWN_TOKEN"; fi; }; f'
const objectId = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/

export function reviewed(hash) {
  if (!objectId.test(hash)) throw new SpawnError('Use the full reviewed Spawn main revision shown by status.')
  return hash
}

export function checkRevision(expected, actual) {
  if (reviewed(expected) !== reviewed(actual)) throw new SpawnError('Spawn main changed. Review the latest version first.')
}

function run(cwd, args, { token, username, input } = {}) {
  const env = {
    PATH: process.env.PATH, HOME: cwd, LC_ALL: 'C',
    GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_AUTHOR_NAME: 'Afterfall Codex', GIT_AUTHOR_EMAIL: 'afterfall@editor.invalid',
    GIT_COMMITTER_NAME: 'Afterfall Codex', GIT_COMMITTER_EMAIL: 'afterfall@editor.invalid'
  }
  if (token) env.SPAWN_TOKEN = token
  const gitOptions = ['-c', 'core.hooksPath=/dev/null', '-c', 'credential.helper=',
    '-c', 'http.followRedirects=false', '-c', 'protocol.allow=never', '-c', 'protocol.https.allow=always']
  if (token) gitOptions.push('-c', 'http.proactiveAuth=basic', '-c', 'credential.helper=' + helper(username))
  return new Promise((resolve, reject) => {
    const child = execFile('git', [...gitOptions, ...args], {
      timeout: 120000, env, cwd, maxBuffer: 4000000
    }, (error, stdout, stderr) => {
      if (!error) {
        if (args[0] === 'push') {
          // Print only the engine's authoring report, never transport details.
          const messages = stderr.split('\n').filter(line => line.startsWith('remote:'))
          for (const line of messages.slice(0, 32)) {
            if (line.includes(token) || /https?:|s[ab]k_|authorization/i.test(line)) continue
            console.log(line.replace(/[^\x20-\x7e]/g, '').slice(0, 350))
          }
        }
        return resolve(stdout)
      }
      const code = stderr.match(/\blaw\.[a-z0-9.-]{1,80}/)?.[0]
      reject(new SpawnError('Spawn git ' + args[0] + ' failed' + (code ? ' (' + code + ')' : '') + '. Check the world’s code page.'))
    })
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}

export async function withWorld(token, username, operation, exec = run) {
  if (!/^[a-z0-9_]{1,30}$/.test(username)) throw new SpawnError('Invalid editor identity.')
  const temp = await mkdtemp(join(tmpdir(), 'afterfall-world-'))
  const dir = join(temp, 'world.git')
  const git = (args, options) => exec(dir, args, options)
  try {
    await exec(temp, ['clone', '--bare', '--no-tags', '--single-branch', '--branch', 'main', repository, dir], { token, username })
    const head = reviewed((await git(['rev-parse', 'HEAD'])).trim())
    const entries = new Map()
    const tree = await git(['ls-tree', '-rz', head])
    for (const line of tree.split('\0').filter(Boolean)) {
      const tab = line.indexOf('\t')
      const [mode, type, hash] = line.slice(0, tab).split(' ')
      if (type !== 'blob' || !mode.startsWith('100')) throw new SpawnError('Unsupported link or submodule in world tree.')
      entries.set(line.slice(tab + 1), reviewed(hash))
    }
    const files = [...entries.keys()]
    async function read(path) {
      if (!entries.has(path)) return null
      return git(['cat-file', 'blob', entries.get(path)])
    }
    async function confirm() {
      const remote = await git(['ls-remote', '--refs', repository, 'refs/heads/main'], { token, username })
      checkRevision(head, remote.split(/\s/)[0])
    }
    async function push(changes) {
      await git(['read-tree', head])
      const rows = []
      for (const [path, content] of changes) {
        if (!/^[a-zA-Z0-9_-][a-zA-Z0-9._/-]*$/.test(path) || path.includes('..') || path.includes('/.')) {
          throw new SpawnError('Invalid world path.')
        }
        if (content === null) {
          if (!entries.has(path)) throw new SpawnError('Missing starter file.')
          rows.push('0 ' + '0'.repeat(head.length) + '\t' + path)
          continue
        }
        const hash = reviewed((await git(['hash-object', '-w', '--stdin'], { input: content })).trim())
        rows.push('100644 ' + hash + '\t' + path)
      }
      await git(['update-index', '--index-info'], { input: rows.join('\n') + '\n' })
      const nextTree = reviewed((await git(['write-tree'])).trim())
      if (nextTree === (await git(['rev-parse', head + '^{tree}'])).trim()) { await confirm(); return head }
      const next = reviewed((await git(['commit-tree', nextTree, '-p', head, '-m',
        'Survive escalating waves in Hollow Creek and scavenge supplies between attacks'])).trim())
      await confirm()
      // No force. Even a concurrent push after confirm() must win.
      await git(['push', repository, next + ':refs/heads/main'], { token, username })
      const remote = await git(['ls-remote', '--refs', repository, 'refs/heads/main'], { token, username })
      checkRevision(next, remote.split(/\s/)[0])
      return next
    }
    return await operation({ head, files, read, confirm, push })
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}
