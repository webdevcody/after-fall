import { crawlDriver } from '../../shared/actors/crawl.js'

// Record the same pose controller used by live enemies. Every clip starts
// with a posed rig, including the falling transition from a walking stride.
export function recordCrawl(r, id, name, duration) {
  const { actor, bones } = r
  const dt = 1 / 60
  const driver = crawlDriver(actor, bones, () => 0)
  r.action('walk', 1)
  for (let i = 0; i < 18; i++) r.sample(0)
  actor.lost = id ? 8 : 4
  driver.begin()
  const action = {
    buckle: 'hit', crawl: 'walk', snatch: 'lunge', struggle: 'grab',
    retreat: 'shove', sprawl: 'fall'
  }[name]
  if (name !== 'buckle') {
    r.action('walk', 1)
    for (let i = 0; i < 75; i++) driver.pose(dt)
  }
  r.action(action, duration)
  if (action === 'grab') for (let i = 0; i < 22; i++) driver.pose(dt)
  const frames = []
  const n = Math.round(duration * 60)
  for (let i = 0; i <= n; i++) {
    actor.elapsed = i * duration / n
    if (action === 'walk') actor.gait = i / n + (id ? .5 : 0)
    if (i > 0 || action !== 'hit') driver.pose(dt)
    const state = {}
    for (const [joint, b] of Object.entries(bones)) {
      state[joint] = { p: b.position.clone(), q: b.quaternion.clone().normalize() }
    }
    frames.push(state)
  }
  if (action === 'walk' || action === 'grab') {
    // Correct only the small breathing offset at the wrap. The crawl hand
    // phase is already periodic, so it keeps its ground speed through a loop.
    for (let i = 0; i <= n; i++) {
      const t = i / n
      for (const key in frames[i]) {
        const start = frames[0][key], end = frames[n][key], frame = frames[i][key]
        const delta = end.q.clone().invert().multiply(start.q)
        const amount = t * t * (3 - 2 * t)
        frame.q.multiply(delta.clone().identity().slerp(delta, amount))
        frame.p.addScaledVector(start.p.clone().sub(end.p), amount)
      }
    }
  }
  return frames.filter((_, i) => i === n || i % 2 === 0)
}
