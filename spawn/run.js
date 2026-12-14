// Authoritative room simulation. Only membership and controls come from the
// bridge. Progression, hit tests, placement and all clocks are shared here.
import { director, maxEnemies, pointsForKill, spawnPicker, waveAt, waveBonus } from '../shared/director.js'
import { attackProfile, attackStyle, strikeLands } from '../shared/combat.js'
import { canShock, runnerPace, shock, shockDamage, threatProfile } from '../shared/threats.js'
import { advanceDrop, advanceLeap, beginDrop, beginLeap, leapTiming, roofEntries, roofVisible } from '../shared/leaper.js'
import { move, visible } from '../shared/navigation.js'
import { animate, chest, createSeat, distance } from './seat.js'
import { contact } from './contact.js'
import { isMelee, meleeContacts, resetPickup, syncPickup, weaponDamage } from '../shared/campaign.js'
export { equipment, isMelee, swapDuration, pickupPrompt } from '../shared/campaign.js'
export { rupture } from '../shared/rupture.js'

const { sin, cos, min, max, hypot, exp, atan2 } = Math
const spread = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [.8, .8], [.8, -.8], [-.8, .8], [-.8, -.8]]
const respawnDelay = 10
const corpseLimit = 8

export function createMatch(layout, random = Math.random, emit = () => {}) {
  function height(x, z) {
    for (const [left, near, right, far, y] of layout.floors) {
      if (x >= left && x <= right && z >= near && z <= far) return y
    }
    return 0
  }
  const level = { ...layout, height }
  const clear = (a, b) => visible(level, a, b)
  const players = new Map(), enemies = []
  const supplies = layout.pickups.map(p => ({ ...p, readyAt: 0 }))
  const context = { level, clear, enemies, supplies, attack, emit }
  const target = {
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this },
    copy(p) { return this.set(p.x, p.y, p.z) }
  }
  let living = [], time = 0, round = 0, score = 0, kills = 0, serial = 0
  let schedule, pace = waveAt(0), arrivals, extraCredit, retryAt, previousCount, ambienceAt

  function reset() {
    time = score = kills = arrivals = extraCredit = retryAt = previousCount = ambienceAt = 0
    round++
    schedule = director(random)
    pace = waveAt(0)
    enemies.length = 0
    for (const p of supplies) resetPickup(p)
    for (const g of players.values()) {
      g.reset(0)
      g.pick = picker(g)
    }
  }

  function picker(g) {
    return spawnPicker({
      level, camera: g.camera, state: g.state, visible: clear,
      survivors: { spawn, rooftop, recycle: (x, z, kind) => spawn(x, z, kind, true) }
    }, random)
  }

  function connect(id, command) {
    const g = createSeat(id, command.seat, command, context)
    players.set(id, g)
    g.pick = picker(g)
  }

  // Prefer open ground within sight of a squadmate. Penalize exposed entries
  // near infected before distance to the team, even late in a crowded wave.
  function entry() {
    if (!living.length) return level.spawn
    let best = level.spawn, quality = -Infinity
    function consider(x, z, anchor) {
      const p = move(level, { x, z }, 0, 0, .36)
      p.y = height(p.x, p.z) + 1.35
      if (hypot(p.x - x, p.z - z) > .1) return
      let ally = Infinity, threat = 7
      for (const g of living) ally = min(ally, distance(p, g.feet))
      if (ally < 1.25) return
      for (const e of enemies) if (e.hp > 0) threat = min(threat, distance(p, e))
      const rank = 4 * threat - min(ally, 12) - (anchor && clear(p, anchor.camera.position) ? 0 : 3)
      if (rank > quality) {
        quality = rank
        best = [p.x, p.z, anchor ? anchor.camera.rotation.y : level.spawn[2]]
      }
    }
    for (const g of living) {
      for (const radius of [1.8, 3.8, 6]) for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4
        consider(g.feet.x + cos(angle) * radius, g.feet.z + sin(angle) * radius, g)
      }
    }
    consider(level.spawn[0], level.spawn[1])
    for (const [x, z] of level.spawnPoints) consider(x, z)
    return best
  }

  function deploy(g, respawn = false) {
    g.reset(time, entry(), respawn)
    living.push(g)
  }

  function detach(e) {
    const g = players.get(e.targetId)
    if (g?.holder === e) g.release()
    if (g?.windup === e) g.windup = null
  }

  function disconnect(id, g) {
    g.release()
    g.windup = null
    for (const e of enemies) if (e.targetId === id) {
      e.targetId = 0
      if (e.leap) {
        e.leap.targetId = 0
        e.leap.armed = false
        e.impact = 0
      } else if (e.action === 'lunge') {
        animate(e, 'idle', time)
        e.attackAt = time + .5
      }
    }
    players.delete(id)
  }

  function rooftop(recycle) {
    const occupied = enemies.filter(e => e.leap).map(e => e.leap.roof)
    if (occupied.length >= (living.length > 1 ? 2 : 1)) return false
    for (const roof of roofEntries(level, living.map(g => g.feet), occupied)) {
      if (spawn(roof.base[0], roof.base[2], 'leaper', recycle, roof)) return true
    }
    return false
  }

  function spawn(x, z, kind, recycle = false, roof = null) {
    if (enemies.some(e => e.hp > 0 && hypot(e.x - x, e.z - z) < .8)) return false
    let closest, range = Infinity
    const point = { x, y: height(x, z) + 1.3, z }
    for (const g of living) {
      const d = distance(g.feet, point), yaw = g.camera.rotation.y
      if (d < (roof ? 5.7 : 6.5)) return false
      if (!roof && arrivals >= 3 && (d < 10 || recycle) &&
          (g.feet.x - x) * sin(yaw) + (g.feet.z - z) * cos(yaw) > .48 * d &&
          clear(g.camera.position, point)) return false
      if (d < range) { closest = g; range = d }
    }
    if (recycle) {
      const stale = enemies.findIndex(e => e.role !== 'boss' && e.action === 'walk' && e.hp === e.maxHp &&
        living.every(g => distance(e, g.feet) > 18 && !clear(g.camera.position, chest(e))))
      if (stale < 0) return false
      enemies.splice(stale, 1)
    }
    const profile = threatProfile(kind, waveAt(time).wave, ++serial, living.length - 1, random)
    const phase = random() * 6.28
    const e = {
      severed: 0, severedPart: 0, severedAt: -100, crawling: false, crawlAt: -100,
      id: serial, generation: round, x, z, y: height(x, z), phase, ...profile,
      kind: profile.mutant ? 'mutant' : 'zombie', maxHp: profile.hp,
      rushAt: -100, rushReady: 0, shockReady: 0, braceUntil: 0,
      action: 'walk', actionAt: time, until: 0, attackAt: 0, impact: 0, vx: 0, vz: 0,
      yaw: atan2(closest.feet.x - x, closest.feet.z - z), variant: phase < 3.14 ? '' : '2',
      targetId: closest.id, style: 'grab', attempts: 0, resolved: false, deathAt: -100,
      hitAt: -100, hitCount: 0, hitX: 0, hitY: 0, hitZ: 0, hitPart: 0, hitBy: 0
    }
    if (roof) {
      e.leap = beginLeap(roof)
      e.y = roof.base[1]
      e.yaw = e.leap.yaw
      e.targetId = 0
      animate(e, 'climb', time, leapTiming.climb)
      emit('leaperClimb', chest(e), 0, e.id)
    }
    enemies.push(e)
    if (e.role === 'boss') emit('bossArrival', chest(e), closest.id, e.id)
    arrivals++
    return true
  }

  // Preserve the single-player director exactly. Extra seats contribute a
  // bounded parallel stream of entries against the same arena capacity.
  function advance(dt) {
    let count = enemies.reduce((n, e) => n + (e.hp > 0), 0)
    const friends = living.length - 1
    const capacity = min(maxEnemies, Math.ceil(waveAt(time).capacity * (1 + .38 * friends)))
    function place(kind) {
      if (kind === 'boss' && enemies.some(e => e.role === 'boss' && e.hp > 0)) return true
      for (let offset = 0; offset < living.length; offset++) {
        const g = living[(arrivals + offset) % living.length]
        if (g.pick(kind, arrivals, count >= capacity)) {
          count = min(capacity, count + 1)
          return true
        }
      }
      return false
    }
    pace = schedule(time, count, place, ({ wave }) => {
      score += waveBonus(wave - 1)
      emit('wave')
    })
    if (friends) {
      extraCredit += max(0, friends - previousCount) + dt * pace.spawnsPerSecond * friends * .5
      while (extraCredit >= 1 && time >= retryAt) {
        if (count >= capacity || !place(random() < pace.mutantChance ? 'mutant' : 'zombie')) {
          retryAt = time + .25
          extraCredit = 1
          break
        }
        extraCredit--
      }
      pace.capacity = capacity
      pace.spawnsPerSecond *= 1 + friends * .5
    } else extraCredit = 0
    previousCount = friends
  }

  // Sample the same nine scatter directions as the web game. A hit tests
  // the room's exported cover as well as the nearest infected silhouette.
  function attack(game, weapon) {
    const { camera, state: s } = game
    const melee = isMelee(weapon), wide = weapon === 'scatter'
    const hits = new Map(), p = camera.position
    const visibleHit = (e, point) => clear(p, point) || (e.leap && roofVisible(level, e.leap.roof, p, point))
    if (melee) {
      const swept = meleeContacts(enemies, weapon, (e, reach) => {
        const hit = contact(e, p, camera.rotation.y, camera.rotation.x, time, true, reach)
        return hit && visibleHit(e, hit.point) ? hit : null
      })
      for (const [e, hit] of swept) hits.set(e, { ...hit, count: 1 })
    }
    const samples = melee ? 0 : wide ? spread.length : 1
    for (let i = 0; i < samples; i++) {
      const yaw = camera.rotation.y + spread[i][0] * .058
      const pitch = camera.rotation.x + spread[i][1] * .058
      let candidate, nearest
      for (const e of enemies) {
        if (e.hp <= 0) continue
        const hit = contact(e, p, yaw, pitch, time, false)
        if (!hit || hit.distance >= (nearest?.distance ?? 70) || !visibleHit(e, hit.point)) continue
        nearest = hit
        candidate = e
      }
      if (candidate) {
        const hit = hits.get(candidate) || { count: 0, ...nearest }
        hit.count++
        // A secondary critical sample may upgrade damage, but the burst
        // stays on the first surface instead of jumping to that sample.
        if (nearest.part === -1 && !hit.part) hit.part = -1
        hits.set(candidate, hit)
      }
    }
    for (const [e, hit] of hits) {
      e.hitAt = time
      e.hitBy = game.id
      e.hitPart = hit.part
      e.hitZone = hit.zone
      e.hitSide = hit.side
      e.hitWeapon = weapon
      // Keep the world-space direction on the confirmed hit. Another
      // player can switch equipment or leave before this frame is drawn.
      e.hitTurn = camera.rotation.y
      e.hitCount++
      e.hitX = hit.point.x
      e.hitY = hit.point.y
      e.hitZ = hit.point.z
      if (melee) s.knifeHit = true
      const h = hit.part === -1, limb = hit.part > 0
      e.hp -= weaponDamage(weapon, hit.count, h, limb)
      // Small torso hits do not repeatedly cancel the boss's warning.
      const armored = e.role === 'boss' && (e.action === 'lunge' || time < e.braceUntil) &&
        e.hp > 0 && !h && !limb && weapon !== 'sledge'
      // Free a grabbed teammate before reacting so the release cannot
      // overwrite a stagger or a death animation.
      if (!armored) detach(e)
      if (e.leap) {
        emit('leaperCancel', chest(e), e.targetId, e.id)
        e.drop = beginDrop(level, e.leap, e)
        e.leap = null
        e.impact = 0
        e.attackAt = time + e.drop.duration + .9
      }
      if (e.role === 'runner') {
        e.rushAt = -100
        e.rushReady = time + 1.45
      }
      const dropped = hit.part >= 4 && !e.crawling && e.hp > 0
      if (limb) {
        e.severed |= hit.part
        e.severedAt = s.time
        e.severedPart = hit.part
        if (dropped) {
          e.crawling = true
          e.crawlAt = s.time
          e.attackAt = max(e.attackAt, s.time + 1.02)
        }
      }
      s.hitAt = s.time
      const force = (armored ? 0 : weapon === 'sledge' ? 5.1 : wide ? 3.8 : 1.65) * (e.mutant ? .7 : 1)
      e.vx = -force * sin(camera.rotation.y)
      e.vz = -force * cos(camera.rotation.y)
      if (e.hp <= 0) {
        animate(e, 'fall', time, 2.3)
        e.deathAt = time
        s.killAt = time
        s.kills++
        kills++
        score += pointsForKill({ kind: e.kind, role: e.role, points: e.points, headshot: h }, weapon)
        emit('kill', hit.point, game.id, e.id)
      } else {
        if (!armored) {
          animate(e, 'hit', time, max(e.drop ? e.drop.duration + .21 : 0, dropped ? .87 : e.mutant ? .31 : .37))
          if (e.role === 'boss') e.braceUntil = time + 1.35
        }
        emit('hit', hit.point, game.id, e.id)
      }
    }
  }

  function select(e) {
    let choice, best = Infinity
    for (const g of living) {
      if (!g.alive) continue
      const d = distance(e, g.feet)
      const cover = living.length > 1 && !clear(chest(e), g.camera.position) ? 4 : 0
      const pressure = g.holder ? 3 : g.windup ? 1 : 0
      const cost = d + cover + pressure - (e.targetId === g.id ? .95 : 0)
      if (cost < best) { best = cost; choice = g }
    }
    if (choice) e.targetId = choice.id
    return choice
  }

  function strike(e, g) {
    if (e.resolved || time < e.impact) return
    e.resolved = true
    g.windup = null
    if (e.style === 'shock') {
      emit('bossShock', chest(e), g.id, e.id)
      for (const player of living) {
        if (!player.alive || player.holder || time < player.protectedUntil) continue
        const damage = shockDamage(distance(e, player.feet), player.feet.y - e.y)
        if (damage > 0 && clear(chest(e), player.camera.position)) player.hurt(damage)
      }
      return
    }
    if (g.holder || time < g.protectedUntil) return
    const dx = g.feet.x - e.x, dz = g.feet.z - e.z
    const forward = dx * sin(e.yaw) + dz * cos(e.yaw)
    const side = dx * cos(e.yaw) - dz * sin(e.yaw)
    if (!strikeLands(e.style, forward, side, e.scale, e.crawling) ||
        g.camera.position.y - e.y >= (e.crawling ? 1.91 : 2.18) ||
        !clear(chest(e), g.camera.position)) return
    if (e.style === 'grab') g.grab(e)
    else g.hurt(Math.round(attackProfile(e.style, e.mutant).damage * e.damageScale))
  }

  function traverse(e, dt) {
    const l = e.leap
    const candidates = living.filter(g => g.alive).map(g => ({
      id: g.id, feet: g.feet,
      ready: !g.holder && (!g.windup || g.windup === e) && time >= g.protectedUntil
    }))
    const action = advanceLeap(level, l, dt, e, candidates)
    e.yaw = l.yaw
    e.targetId = l.targetId
    const g = players.get(e.targetId)
    if (e.action === 'pounce' && !l.armed && e.impact > 0) {
      detach(e)
      e.impact = 0
      emit('leaperCancel', chest(e), e.targetId, e.id)
    }
    if (e.action === action) return
    if (action === 'watch') {
      animate(e, action, time, leapTiming.watch)
      emit('leaperWatch', chest(e), e.targetId, e.id)
    } else if (action === 'pounce') {
      animate(e, action, time, leapTiming.pounce)
      if (l.armed && g) {
        g.windup = e
        e.impact = e.until
        emit('leaperPounce', chest(e), g.id, e.id)
      }
    } else {
      detach(e)
      e.leap = null
      e.impact = 0
      emit('leaperLand', chest(e), e.targetId, e.id)
      if (action === 'pin' && g?.alive) g.grab(e, true)
      else {
        animate(e, 'land', time, leapTiming.land)
        e.attackAt = e.until + .6
      }
    }
  }

  function chase(e, dt) {
    if (e.leap) return traverse(e, dt)
    if (e.drop) {
      if (advanceDrop(e.drop, dt, e)) e.drop = null
      return
    }
    if (e.action === 'land' && time < e.until) return
    if (e.hp <= 0 || ((e.action === 'hit' || e.action === 'shove') && time < e.until)) {
      move(level, e, e.vx * dt, e.vz * dt, .26)
      const drag = exp(-(e.action === 'shove' ? 3.8 : 7) * dt)
      e.vx *= drag
      e.vz *= drag
      e.y = height(e.x, e.z)
      return
    }
    let g = players.get(e.targetId)
    if (g?.holder === e) {
      if (time >= e.attackAt) {
        e.attackAt = time + 1.15
        g.hurt(Math.round(attackProfile('grab', e.mutant).damage * e.damageScale))
      }
      return
    }
    if (e.action === 'lunge' && time < e.until) {
      if (g?.alive) strike(e, g)
      else animate(e, 'idle', time)
      return
    }
    g = select(e)
    if (!g) return
    const { feet, camera, state: s } = g
    const d = distance(e, feet)
    if (d < 13 && time >= g.nextGrowl) {
      s.growlAt = time
      s.growlId = e.id
      emit('growl', chest(e), g.id)
      g.nextGrowl = time + 2 + 2 * random()
    }
    // A committed swipe cannot swivel to follow a dodge, steal a different
    // target or stack with another attack on the same tick.
    const slam = canShock(e, time, d)
    if ((slam || d < 1.3 * e.scale) && !g.holder && !g.windup && time >= e.attackAt &&
        time >= g.protectedUntil && clear(chest(e), camera.position)) {
      let style = slam ? 'shock' : attackStyle(e.id, e.attempts, e.crawling)
      if (style === 'grab' && (e.role === 'runner' || e.role === 'boss' || e.role === 'leaper')) style = 'maul'
      if ((e.severed & 3) === 3) style = 'maul'
      else if (style === 'swipeL' && (e.severed & 1)) style = 'swipeR'
      else if (style === 'swipeR' && (e.severed & 2)) style = 'swipeL'
      const profile = slam ? shock : attackProfile(style, e.mutant)
      const dx = feet.x - e.x, dz = feet.z - e.z
      if ((slam || d < (profile.reach - (e.crawling ? .07 : 0)) * e.scale) &&
          dx * sin(e.yaw) + dz * cos(e.yaw) >= d * .91) {
        e.yaw = atan2(dx, dz)
        e.style = style
        if (slam) {
          e.shockReady = time + shock.cooldown
          emit('bossWindup', chest(e), g.id, e.id)
        } else e.attempts++
        e.resolved = false
        animate(e, 'lunge', time, profile.duration)
        e.impact = time + profile.contact
        e.attackAt = e.until + profile.recovery
        g.windup = e
        return
      }
    }
    g.route(e, feet, target)
    const angle = atan2(target.x - e.x, target.z - e.z)
    const turn = atan2(sin(angle - e.yaw), cos(angle - e.yaw))
    e.yaw += turn * (1 - exp(-dt * 11))
    const stagger = sin(time * (4.2 + e.speed) + e.phase)
    const ramp = min(1, (pace.wave - 1 + pace.waveProgress) / 8)
    let speed = e.crawling
      ? ((e.mutant ? .69 : .52) + .1 * ramp - .067 * ((e.severed & 1) + ((e.severed >> 1) & 1))) * (1 + .34 * stagger)
      : (e.speed + min(.43, .06 * (pace.wave - 1) + pace.waveProgress * .1)) * (1 + .14 * stagger)
    if (e.role === 'runner' && !e.crawling) {
      const before = e.rushAt
      const lane = Math.abs(turn) < .5 && target.x === feet.x && target.z === feet.z &&
        clear(chest(e), camera.position) && !enemies.some(other =>
          e !== other && other.hp > 0 && !other.leap && !other.drop && distance(e, other) < 1.15 &&
          (other.x - e.x) * sin(e.yaw) + (other.z - e.z) * cos(e.yaw) > 0)
      speed = runnerPace(e, time, d, lane)
      if (before !== e.rushAt) emit('runnerRush', chest(e), g.id, e.id)
    }
    const step = min(max(0, d - .74), dt * speed)
    const heading = angle + .17 * stagger
    let dx = sin(heading) * step, dz = cos(heading) * step
    for (const other of enemies) {
      if (other === e || other.hp <= 0 || other.leap || other.drop) continue
      const gap = distance(e, other)
      if (gap < .7) {
        const separate = (.7 - gap) * min(.5, 9 * dt) / max(.001, gap)
        dx += (e.x - other.x) * separate
        dz += (e.z - other.z) * separate
      }
    }
    move(level, e, dx, dz, .26)
    e.y = height(e.x, e.z)
    animate(e, step ? 'walk' : 'idle', time)
  }

  function retire() {
    let corpses = 0
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i]
      if (e.hp > 0) continue
      if (time >= e.until) enemies.splice(i, 1)
      else corpses++
    }
    while (corpses > corpseLimit) {
      let oldest = -1
      for (const [i, e] of enemies.entries()) {
        if (e.hp <= 0 && (oldest < 0 || e.deathAt < enemies[oldest].deathAt)) oldest = i
      }
      enemies.splice(oldest, 1)
      corpses--
    }
  }

  function step(dt, inputs) {
    dt = Number.isFinite(dt) ? min(.1, max(dt, 0)) : 0
    for (const [id, g] of players) if (!inputs.has(id)) disconnect(id, g)
    for (const [id, command] of inputs) {
      if (!players.has(id) && players.size < 4) connect(id, command)
    }
    const all = [...players.values()]
    living = all.filter(g => g.alive)
    // A restart requires an explicit start from a connected seat after a
    // wipe. Concurrent starts initialize the world once, not once per seat.
    if (!living.length && all.some(g => inputs.get(g.id).pressed?.start)) reset()
    for (const g of all) {
      const cmd = inputs.get(g.id)
      if (cmd.reducedMotion !== undefined) g.state.reducedMotion = !!cmd.reducedMotion
      if (g.state.mode === 'menu' && cmd.pressed?.start) deploy(g)
      else if (cmd.pressed?.pause) g.pause()
    }
    const teamSize = all.filter(g => g.state.mode !== 'menu').length
    const running = living.length && (teamSize > 1 || living[0].state.mode === 'playing')
    if (running && dt) {
      time += dt
      if (time >= ambienceAt) { emit('ambience'); ambienceAt += 20 }
      for (const g of all) {
        if (g.state.mode === 'dead' && time >= g.state.deathAt + respawnDelay) deploy(g, true)
        g.state.time = time
      }
      for (const p of supplies) syncPickup(p, time)
      for (const g of living) g.update(dt, inputs.get(g.id))
      retire()
      advance(dt)
      for (const e of enemies) chase(e, dt)
      living = living.filter(g => g.alive)
    }
    const remaining = enemies.reduce((n, e) => n + (e.hp > 0), 0)
    for (const g of all) {
      const s = g.state
      if (dt && (running || s.mode === 'dead')) g.finish(dt, inputs.get(g.id).pressed)
      Object.assign(s, pace)
      s.time = time
      s.score = score
      s.remaining = remaining
      s.progress = min(1, time / 155)
      s.teamKills = kills
      s.teamActive = living.length
      s.teamSize = teamSize
      s.teamWave = living.length ? pace.wave : 0
      s.respawnIn = s.mode === 'dead' && living.length ? max(0, s.deathAt + respawnDelay - time) : 0
      if (s.mode !== 'menu') {
        s.bestScore = max(s.score, s.bestScore)
        s.bestWave = max(s.wave, s.bestWave)
      }
    }
  }

  return { players, enemies, supplies, step, get time() { return time }, get round() { return round } }
}

// Keep the standalone harness on the exact same authoritative path.
export function createRun(layout, random, emit, best = {}) {
  const match = createMatch(layout, random, emit)
  const inputs = new Map([[1, { ...best, seat: 0 }]])
  match.step(0, inputs)
  const { state, feet, camera } = match.players.get(1)
  return {
    state, feet, camera, enemies: match.enemies, supplies: match.supplies,
    step(dt, command = {}) {
      inputs.set(1, command)
      match.step(dt, inputs)
    }
  }
}
