import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { createMatch } from '../run.js'
import { enemyStride, readEnemy, writeEnemy } from '../native/wire.js'
import { mesh as traces } from '../native/traces.js'

// Run the real adapter. Stub just the native entity and motion interfaces.
async function adapter(me = {}) {
  const { outputFiles } = await build({
    bundle: true, write: false, platform: 'neutral', format: 'iife', globalName: 'actors',
    entryPoints: [fileURLToPath(new URL('../native/infected.js', import.meta.url))],
    plugins: [{
      name: 'motion',
      setup(b) {
        b.onResolve({ filter: /^lib\/motion/ }, a => ({ path: a.path, namespace: 'motion' }))
        b.onLoad({ filter: /.*/, namespace: 'motion' }, () => ({ contents: `
          export const stored = id => ({id, motion: name => name})
          export const play = (thing, name, options) => {
            thing.motion = name
            thing.rate = options.rate
            thing.starts = (thing.starts || 0) + 1
            thing.log ??= []
            thing.log.push({ name, rate: options.rate })
          }
          export const playing = (thing, name) => thing.motion === name
          export const stop = thing => {thing.motion = null}
        ` }))
      }
    }]
  })
  const visible = new Set()
  const ctx = {
    me,
    spawn(t) {
      t.at = { x: t.at[1], y: t.at[2], z: t.at[3] }
      t.rotation = { x: t.rotation[0], y: t.rotation[1], z: t.rotation[2] }
      t.size = { x: t.size[0], y: t.size[1], z: t.size[2] }
      visible.add(t)
      return t
    },
    destroy(t) { assert.ok(visible.delete(t)) }
  }
  runInNewContext(outputFiles[0].text, ctx)
  const game = { state: { time: 0, mode: 'playing' }, enemies: [] }
  function step(frames = 1) {
    for (let i = 0; i < frames; i++) {
      game.state.time += 1 / 60
      ctx.actors.infected(game, {}, 1 / 60)
    }
  }
  return { game, visible, step, show: (g, dt) => ctx.actors.infected(g, {}, dt),
    clear: () => ctx.actors.infected(null, {}, 0) }
}

function actor(id) {
  return {
    id, variant: '', phase: .15, scale: 1, speed: 1.1, mutant: id % 2 === 0,
    x: 0, y: 0, z: 0, vx: 0, vz: -1, yaw: 0, action: 'walk', actionAt: 0, severed: 0
  }
}

test('native pieces are independent and bounded, and restart clears actors and debris', async () => {
  const { game, step, visible, clear } = await adapter()
  game.enemies = Array.from({ length: 4 }, (_, i) => actor(i))
  step()
  assert.equal(visible.size, 4)
  for (const e of game.enemies) e.severed = 15
  step()
  assert.equal(visible.size, 12)
  for (const t of visible) {
    assert.ok(t.injury.lost === 15 || t.injury.piece > 0)
    assert.ok(Object.values(t.at).every(Number.isFinite))
  }
  step(225)
  assert.equal(visible.size, 12)
  step(60)
  assert.equal(visible.size, 4)
  clear()
  assert.equal(visible.size, 0)
})

test('standing jitter cannot interrupt motion, and the first lost leg immediately changes the pose', async () => {
  const { game, step, visible, clear } = await adapter()
  const e = actor(1)
  game.enemies.push(e)
  const action = name => {
    e.actionAt = game.state.time
    e.action = name
    step()
  }
  step()
  const [body] = visible
  for (let i = 0; i < 8; i++) action(i % 2 ? 'walk' : 'idle')
  assert.equal(body.starts, 1)
  e.crawling = true
  e.severed = 8
  e.crawlAt = game.state.time
  action('hit')
  assert.equal(body.motion, 'buckle2')
  assert.equal(body.injury.lost, 8)
  assert.equal(visible.size, 2)
  step(54)
  action('walk')
  assert.equal(body.motion, 'crawl2')
  action('lunge')
  assert.equal(body.motion, 'snatch2')
  action('grab')
  assert.equal(body.motion, 'struggle2')
  action('fall')
  assert.equal(body.motion, 'sprawl2')
  clear()
  assert.equal(visible.size, 0)
})

test('leaper proxies select the mantle, rooftop takes, shove, then an ordinary recoverable gait', async () => {
  const {game,step,visible,clear}=await adapter()
  const e={...actor(1),role:'leaper',action:'climb',scale:.98,variant:'2',hp:76}
  game.enemies.push(e)
  step()
  const [body]=visible
  assert.equal(body.injury.role,3)
  assert.equal(body.injury.style,9)
  for(const [action,clip,seconds] of [
    ['climb','climb',2.5],['watch','watch',2.35],['pounce','pounce',1.74],['pin','pin',1.15],
    ['shove','repel',.97],['walk','walk2',0],['land','land',1.18]
  ]){
    e.action=action
    e.actionAt=game.state.time
    step(8)
    assert.equal(body.motion,clip)
    if(seconds)assert.ok(Math.abs(body.rate*seconds-1)<.0001)
  }
  e.action='hit'
  e.actionAt=e.crawlAt=game.state.time
  e.severed=4
  e.crawling=true
  step()
  assert.equal(body.motion,'buckle')
  assert.equal(body.injury.lost,4)
  clear()
})

test('leaper preselected loops retain their clocks through packet boundaries and late joins', async () => {
  const {show,visible,clear}=await adapter()
  for(const fps of [15,24,30,45,60,120]){
    for(const [action,duration,next,clip,seconds] of [
      ['climb',2.5,'watch','watch',2.35],['pounce',1.74,'pin','pin',1.15],
      ['land',1.18,'idle','idle2',5.8],['shove',.97,'idle','idle2',5.8]
    ]){
      const e={...actor(1),role:'leaper',action,scale:.98,variant:'2',hp:76}
      const game={state:{mode:'playing',time:0},enemies:[e]}
      const dt=1/fps
      // The next authoritative packet can arrive before or after the
      // guard has selected a safe looping posture.
      for(let frame=0;frame<(duration+.25)*fps;frame++){
        game.state.time=frame*dt
        if(game.state.time>=duration){e.action=next;e.actionAt=duration}
        show(game,dt)
      }
      const [body]=visible
      assert.equal(body.motion,clip)
      assert.ok(Math.abs(body.rate*seconds-1)<.0001,action+' at '+fps+' Hz')
      assert.equal(body.starts,2)
      clear()
      // A stale event stays skipped after the first rendered frame.
      Object.assign(e,{action,actionAt:0})
      for(let i=0;i<3;i++){
        game.state.time=duration*.69+i*dt
        show(game,dt)
      }
      const [joined]=visible
      assert.equal(joined.motion,clip)
      assert.equal(joined.starts,1)
      clear()
    }
  }
})

test('a hit followed by death plays one collapse and holds the final pose through late snapshots', async () => {
  for (const crawling of [false, true]) {
    const { game, step, visible, clear } = await adapter()
    const e = { ...actor(1), crawling, crawlAt: 0, severed: crawling ? 8 : 0 }
    game.state.time = 7
    const send = () => {
      game.enemies = [Object.freeze({ ...e })]
      step()
    }
    send()
    const [thing] = visible
    assert.equal(visible.size, 1)
    Object.assign(e, { action: 'hit', actionAt: game.state.time, hitCount: 1 })
    send()
    const deathAt = game.state.time
    Object.assign(e, { action: 'fall', actionAt: deathAt, deathAt, until: deathAt + 2.3, hp: 0, hitCount: 2 })
    send()
    const fall = crawling ? 'sprawl2' : 'collapse2'
    const rest = crawling ? 'prone2' : 'rest2'
    assert.equal(thing.motion, fall)
    assert.equal(thing.rate, 1 / 2.3)
    for (let i = 0; i < 240; i++) {
      send()
      if (thing.motion === fall) assert.ok((game.state.time - deathAt) * thing.rate < 1)
      else assert.equal(thing.motion, rest)
    }
    assert.equal(thing.log.filter(x => x.name === fall).length, 1)
    assert.equal(thing.log.filter(x => x.name === rest).length, 1)
    game.enemies = [actor(e.id)]
    step()
    assert.equal(thing.motion, rest)
    game.enemies = []
    step()
    assert.equal(visible.size, 0)
    game.enemies = [actor(e.id)]
    step()
    assert.equal([...visible][0].motion, 'walk')
    clear()
  }
})

test('joining an active room skips old falls, limb debris, kneeling and attack windups', async () => {
  const { game, step, visible, clear } = await adapter()
  game.state.time = 16
  game.enemies = [
    { ...actor(1), action: 'fall', hp: 0, deathAt: 14.7, actionAt: 14.7, severed: 3 },
    { ...actor(2), crawling: true, crawlAt: 11, severed: 4 },
    { ...actor(3), action: 'lunge', actionAt: 15.44, until: 16.59 }
  ]
  step(3)
  assert.equal(visible.size, 3)
  const [body, crawler, standing] = visible
  assert.equal(body.motion, 'rest')
  assert.equal(body.injury.lost, 3)
  assert.equal(crawler.motion, 'crawl')
  assert.equal(standing.motion, 'idle')
  assert.equal(body.starts + crawler.starts + standing.starts, 3)
  clear()
})

test('one-shot timing follows the authority and expired events never rewind on stalled packets', async () => {
  const { game, visible, step, show, clear } = await adapter()
  const e = actor(1)
  game.enemies = [e]
  step()
  const [thing] = visible
  for (const [action, seconds] of [['hit', .37], ['shove', .97], ['lunge', 1.32]]) {
    const t = game.state.time += 2
    Object.assign(e, { action, actionAt: t, until: t + seconds })
    show(game, .01)
    assert.ok(Math.abs(thing.rate * seconds - 1) < .0001)
    const plays = thing.starts
    for (let i = 0; i < 160; i++) show(game, .016)
    assert.equal(thing.starts, plays + 1)
    assert.equal(thing.motion, 'idle')
  }
  clear()
})

test('room participants retain injuries through co-op pause or spectator state; a new round resets them', async () => {
  const { game, visible, step, show, clear } = await adapter()
  game.state.teamSize = game.state.teamActive = 3
  game.enemies = [actor(1), actor(3), actor(5)]
  step()
  assert.equal(new Set([...visible].map(t => t.injury.style)).size, 3)
  const [thing] = visible
  for (const mode of ['paused', 'dead']) {
    game.state.mode = mode
    const e = game.enemies[0]
    e.severed = mode === 'paused' ? 1 : 3
    e.severedAt = game.state.time
    e.x += .1
    step()
    assert.equal(thing.injury.lost, e.severed)
    assert.equal(thing.at.x, e.x)
  }
  assert.equal(visible.size, 5)
  const next = { enemies: [actor(1)], state: { mode: 'playing', time: 0 } }
  show(next, .01)
  assert.equal(visible.size, 1)
  assert.equal([...visible][0].injury.lost, 0)
  assert.ok(!visible.has(thing))
  clear()
})

test('two clients and a late join share one authoritative death over serialized snapshots', async () => {
  const town = JSON.parse(readFileSync(new URL('../arena/layout.json', import.meta.url)))
  const match = createMatch({ ...town, spawn: [0, 0, 0], walls: [], obstacles: [], floors: [] }, () => .47)
  const clients = await Promise.all([adapter(), adapter(), adapter()])
  let count = 2
  const data = new Float32Array(enemyStride)
  function tick(pressed = {}, pitch = 0) {
    match.step(.05, new Map(Array.from({ length: count }, (_, seat) => [
      seat + 1, { seat, pitch, pressed: seat ? { start: !match.players.has(seat + 1) } : pressed }
    ])))
  }
  tick({ start: true })
  const enemy = match.enemies[0]
  Object.assign(enemy, { x: 0, z: -4, scale: 1 })
  for (const other of match.enemies.slice(1)) Object.assign(other, { x: -15, z: -16 })
  function observe() {
    const present = match.enemies.includes(enemy)
    if (present) writeEnemy(data, 0, enemy)
    for (let i = 0; i < count; i++) {
      const { game, show } = clients[i]
      game.state = match.players.get(i + 1).state
      game.enemies = present ? [Object.freeze(readEnemy(data, 0))] : []
      show(game, .05)
    }
  }
  observe()
  tick({ fire: true }, Math.atan2(1.6 - match.players.get(1).camera.position.y, 4))
  assert.equal(enemy.action, 'fall')
  observe()
  const original = clients.slice(0, 2).map(c => [...c.visible][0])
  for (let i = 0; i < 16; i++) { tick(); observe() }
  count = 3
  tick()
  observe()
  const [late] = clients[2].visible
  assert.match(late.motion, /^rest2?$/)
  for (let i = 0; i < 33; i++) { tick(); observe() }
  for (const t of original) {
    assert.deepEqual([...t.log].map(m => m.name), ['walk', 'collapse', late.motion])
    assert.equal(t.injury.style, late.injury.style)
  }
  assert.equal(late.starts, 1)
  for (const [index,c] of clients.entries()) {
    assert.equal([...c.visible].filter(t => t.injury).length, 0)
    // Only those present at impact see its short-lived pavement mark.
    assert.equal([...c.visible].filter(t => t.traces?.kind === 1).length, index < 2 ? 1 : 0)
    c.clear()
    assert.equal(c.visible.size, 0)
  }
})

test('a pooled replacement inherits neither the wound nor the previous animation', async () => {
  const { game, visible, step, clear } = await adapter()
  game.enemies = Array.from({ length: 9 }, (_, i) => ({
    ...actor(i + 1), mutant: i === 8, generation: 1
  }))
  step()
  const [old] = visible
  assert.deepEqual([...visible].map(t => t.injury.style), [1, 2, 3, 4, 5, 6, 7, 0, 8])
  Object.assign(game.enemies[0], { severed: 2, action: 'fall', deathAt: game.state.time })
  step()
  assert.equal(old.injury.lost, 2)
  const piece = [...visible].find(t => t.injury.piece === 2)
  assert.equal(piece.injury.style, old.injury.style)
  game.enemies[0] = { ...actor(1), generation: 2 }
  step()
  assert.ok(!visible.has(old))
  const next = [...visible].find(t => t.injury.style === 1 && t !== piece)
  assert.equal(next.motion, 'walk')
  assert.equal(next.injury.lost, 0)
  clear()
})

test('native impact feedback deduplicates snapshots, caps entities and expires independently', async () => {
  const { game, visible, step, clear } = await adapter()
  const e = { ...actor(1), hitCount: 12, hitAt: 0, hp: 20, hitX: 2, hitY: 1.4, hitZ: -5 }
  game.enemies = [e]
  step()
  assert.equal(visible.size, 1)
  const hit = () => {
    e.hitAt = game.state.time
    e.hitCount++
    step()
  }
  hit()
  step(3)
  assert.equal(visible.size, 3)
  for (let i = 0; i < 30; i++) hit()
  assert.equal([...visible].filter(t=>t.traces?.kind === 0).length, 8)
  assert.equal([...visible].filter(t=>t.traces?.kind === 1).length, 16)
  for (const t of visible) assert.ok(Object.values(t.at).every(Number.isFinite))
  step(20)
  assert.equal(visible.size, 17)
  step(360)
  assert.equal(visible.size, 1)
  clear()
})

test('native runners change stride on the warning clock and an interrupted boss loses its ring', async () => {
  const { game, visible, step, clear } = await adapter()
  const runner = { ...actor(1), hp: 48, role: 'runner', rushAt: 0 }
  const boss = { ...actor(2), hp: 420, role: 'boss', style: 'shock', action: 'lunge', until: 2 }
  game.enemies = [runner,boss]
  step()
  const [fast,heavy,ring] = visible
  assert.equal(fast.injury.role, 1)
  assert.equal(fast.motion, 'jog')
  assert.equal(heavy.injury.role, 2)
  assert.equal(heavy.motion, 'shock')
  assert.equal(heavy.rate, .5)
  assert.equal(ring.traces.kind, 2)
  step(41)
  assert.equal(fast.motion, 'sprint')
  assert.ok(heavy.injury.charge > 1)
  Object.assign(boss, { action: 'hit', actionAt: game.state.time, until: game.state.time + .31 })
  step()
  assert.ok(!visible.has(ring))
  assert.ok(heavy.injury.charge < 1)
  step(55)
  assert.equal(fast.motion, 'jog')
  clear()
})

test('all five cached native trace meshes are finite and respect their local boxes', () => {
  for (const kind of [0,1,2,3,4]) {
    let count=0
    traces({ vertex(...p) {
      assert.ok(p.every(x=>Number.isFinite(x) && Math.abs(x)<=.5))
      count++
    } }, 0, { traces: { kind } })
    assert.equal(count % 3, 0)
    assert.ok(count > 0 && count <= 600)
  }
})

test('two peers share the first contact region and a late peer sees no replay', async () => {
  const peers = await Promise.all([adapter(), adapter(), adapter()])
  for (const [hitWeapon, hitPart, hitZone, hitSide, mask] of [
    ['ak',-1,'head',0,16], ['scatter',-1,'head',0,16],
    ['scatter',-1,'chest',-1,33], ['scatter',0,'chest',1,34],
    ['scatter',0,'waist',-1,97], ['scatter',0,'waist',1,98],
    ['scatter',0,'chest',0,51], ['scatter',0,'waist',0,115],
    ['pistol',0,'chest',0,0], ['scatter',4,'limb',-1,0]
  ]) {
    const enemy = { ...actor(1), hp: 46, hitCount: 1, severed: 2, generation: 8 }
    const data = new Float32Array(enemyStride)
    const send = (client, time) => {
      writeEnemy(data, 0, enemy)
      client.game.enemies = [Object.freeze(readEnemy(data, 0))]
      client.game.state.time = time
      client.show(client.game, .016)
      return [...client.visible]
    }
    for (const c of peers.slice(0,2)) send(c, 3.8)
    Object.assign(enemy, {
      hitWeapon, hitPart, hitZone, hitSide, hitBy: 3, hitCount: 2, hitAt: 4,
      hitX: 3, hitY: 1.31, hitZ: -4, hitTurn: 0, hp: 0, action: 'fall', actionAt: 4, deathAt: 4,
      severed: hitPart === 4 ? 6 : 2, severedAt: 4
    })
    for (const c of peers.slice(0,2)) {
      const [body, burst, mist, mark] = send(c, 4.01)
      assert.equal(body.injury.fracture, mask)
      assert.equal(body.injury.lost, enemy.severed)
      assert.equal(burst.traces.kind, mask || hitPart === 4 ? 4 : 0)
      assert.equal(mist.traces.kind, 3)
      assert.equal(mark.traces.kind, 1)
      if (hitSide) assert.equal(Math.sign(burst.at.x - enemy.hitX), -hitSide)
      send(c, 4.03)
      assert.equal(c.visible.size, 4)
      assert.ok(c.visible.has(mist))
      assert.ok(![...c.visible].some(t => t.injury?.piece))
    }
    const late = send(peers[2], 4.64)
    assert.equal(late.length, 1)
    assert.equal(late[0].injury.fracture, mask)
    assert.match(late[0].motion, /^rest2?$/)
    for (const peer of peers) peer.clear()
  }
})

test('local motion and flashing preferences retain gameplay but suppress secondary debris', async () => {
  for (const flashing of [false,true]) {
    const {game,step,visible,clear} = await adapter({reduceFlashing:flashing})
    game.state.reducedMotion = !flashing
    const e = { ...actor(1), hp: 20, hitCount: 1 }
    game.enemies = [e]
    step()
    Object.assign(e, { hp: 0, action: 'fall', hitCount: 2, hitAt: game.state.time,
      hitPart: -1, hitWeapon: 'ak', hitX: 0, hitY: 1.6, hitZ: -4, severed: 2 })
    step()
    const [body, puff] = visible
    assert.equal(body.injury.lost, 2)
    assert.equal(body.injury.fracture, 0)
    assert.equal(visible.size, 2)
    const location = {...puff.at}
    step(6)
    assert.deepEqual(puff.at, location)
    step(10)
    assert.equal(visible.size, 1)
    clear()
  }
})

test('dense impacts share fixed budgets, freeze on solo pause and clear on restart', async () => {
  const {game,step,visible,clear} = await adapter()
  game.enemies=Array.from({length:30}, (_,i)=>({...actor(i+1),hp:1000,hitCount:0}))
  step()
  for (let n=1;n<=12;n++) {
    for(const e of game.enemies) Object.assign(e, {
      hitCount:n, hitAt:game.state.time, hitPart:-1, hitWeapon:'ak',
      hitX:e.id, hitY:1.63, hitZ:-3, hitTurn:.28
    })
    step()
    assert.equal(visible.size,30+8+8+16)
  }
  const cloud=[...visible].find(t=>t.traces?.kind===3)
  const prior={...cloud.at}
  game.state.mode='paused'
  step(60)
  assert.deepEqual(cloud.at, prior)
  game.state.mode='playing'
  step(32)
  assert.equal(visible.size,30+16)
  step(360)
  assert.equal(visible.size,30)
  clear()
  assert.equal(visible.size,0)
})

test('solo pause and menu transitions cannot replay a one-shot event', async () => {
  const { game, visible, step } = await adapter()
  const e = actor(1)
  game.enemies = [e]
  step()
  const [body] = visible
  Object.assign(e, { action: 'lunge', actionAt: game.state.time, until: game.state.time + 1.15 })
  step()
  assert.equal(body.motion, 'reach')
  game.state.mode = 'paused'
  step()
  game.state.mode = 'playing'
  step(2)
  assert.equal(body.log.filter(m => m.name === 'reach').length, 1)
  game.state.mode = 'menu'
  step()
  assert.equal(visible.size, 0)
})
