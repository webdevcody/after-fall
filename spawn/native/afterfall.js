import { layout } from './assets.js'
import { createRun } from '../run.js'
import { hud } from '../ui.js'
import { audio, mix } from './audio.js'
import { town } from './town.js'
import { weather } from './weather.js'
import { infected } from './infected.js'
import { hands } from './hands.js'

room.solo = true
const eye = spawn({ eye: true, camera: 1.19, at: [1, 1.15, 1.57, 22.82], rotation: [-.08, .245, 0] })
const buttons = ['start', 'pause', 'fire', 'aim', 'jump', 'sprint', 'crouch', 'light', 'reload',
  'collect', 'cycle', 'pistol', 'knife', 'scatter', 'carbine']
let game

function restart(panel) {
  game = createRun(layout, Math.random, audio, panel)
  panel.look.turn = game.camera.rotation.y
  panel.look.tilt = game.camera.rotation.x
}

function read(panel) {
  const signal = hud(game.state, panel)
  const pressed = {}, held = {}
  for (const key of buttons) {
    pressed[key] = panel[key].pressed || !!signal[key]
    held[key] = panel[key].held || !!signal.held[key]
  }
  if (pressed.start && game.state.mode === 'dead') restart(panel)
  return {
    pressed, held, axes: { moveX: panel.move.right, moveZ: panel.move.forward },
    yaw: panel.look.turn, pitch: panel.look.tilt
  }
}

function present(player) {
  const panel = player.arena, s = game.state
  panel.mode = s.mode
  panel.health = s.health
  panel.ammo = s.ammo
  panel.heldItem = s.weapon
  panel.grabbed = s.grabbed
  panel.reloading = s.reloading
  panel.remaining = s.remaining
  panel.wave = s.wave
  panel.kills = s.kills
  panel.score = s.score
  if (s.bestScore > panel.bestScore) panel.bestScore = s.bestScore
  if (s.bestWave > panel.bestWave) panel.bestWave = s.bestWave
  panel.look.locked = s.mode === 'playing' && !pointer.touch
  panel.look.sensitivity = s.aiming ? 1.94 : 3
  if (s.mode === 'playing') {
    panel.look.turn = game.camera.rotation.y
    panel.look.tilt = game.camera.basePitch
  }
  player.at.x = game.feet.x
  player.at.y = game.feet.y
  player.at.z = game.feet.z
  player.rotation.y = game.camera.rotation.y
  const p = game.camera.position, title = s.mode === 'menu'
  eye.at.x = title ? .35 : p.x
  eye.at.y = title ? 1.57 : p.y
  eye.at.z = title ? 23.92 : p.z
  eye.rotation.x = title ? .075 : game.camera.rotation.x
  eye.rotation.y = title ? .995 : game.camera.rotation.y
  eye.rotation.z = title ? 0 : game.camera.rotation.z
  eye.camera = (title ? 68 : game.camera.fov) * Math.PI / 180
}

export function step(dt) {
  if (!me) return
  for (const player of having('player', 'arena')) {
    if (player.player !== me) continue
    if (!game) restart(player.arena)
    const input = read(player.arena)
    game.state.reducedMotion = !!me.reduceMotion
    game.step(dt, input)
    present(player)
    town(game, layout, dt)
    weather(game, layout, dt)
    infected(game, layout, dt)
    hands(game, eye, dt)
    mix(game, dt)
    break
  }
}
