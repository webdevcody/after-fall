// Controls are local to their player. Only input intentions cross into the
// referee. Display counters below are mirrors for play checks, never read to
// settle an encounter. Spawn keeps the personal best on the player's thing.
export const schema = {
  move: 'stick', look: 'aim', start: 'button', pause: 'button', fire: 'button', aim: 'button',
  jump: 'button', sprint: 'button', crouch: 'button', status: 'button', light: 'button',
  reload: 'button', collect: 'button', cycle: 'button', invite: 'button', alternate: 'button',
  pistol: 'button', knife: 'button', scatter: 'button', carbine: 'button',
  horizontal: 'f32', forward: 'f32', heading: 'f32', pitch: 'f32', reduced: 'bool',
  pulse: 'u32', extra: 'u32', down: 'u16', session: 'u32', heartbeat: 'u16',
  mode: ['menu', 'playing', 'paused', 'dead'], health: 'f32', ammo: 'u8', aiming: 'bool',
  heldItem: ['pistol', 'knife', 'scatter', 'carbine'], reloading: 'bool', grabbed: 'bool',
  remaining: 'u8', wave: 'u32', kills: 'u32', score: 'u32', bestScore: 'u32', bestWave: 'u32',
  teamSize: 'u8', teamActive: 'u8', teamKills: 'u32', respawnIn: 'f32'
}
export const starts = {
  start: ['Enter', 'PadStart'], pause: ['KeyP', 'PadBack'], fire: ['Mouse0', 'PadRT'],
  aim: ['Mouse2', 'AltLeft', 'AltRight', 'PadLT'], alternate: 'KeyZ', invite: 'KeyI',
  jump: ['Space', 'PadA'], sprint: ['ShiftLeft', 'ShiftRight', 'PadL3'],
  crouch: ['KeyC', 'ControlLeft', 'ControlRight', 'PadB'], status: 'KeyH',
  light: ['KeyF', 'PadUp'], reload: ['KeyR', 'PadX'], collect: ['KeyE', 'PadY'],
  cycle: ['KeyQ', 'PadRB'], pistol: 'Digit1', knife: 'Digit2', scatter: 'Digit3', carbine: 'Digit4'
}
