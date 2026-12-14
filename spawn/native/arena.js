// Native input bindings and the player's persisted best run. The simulation
// itself resets for each attempt. These fields also drive Spawn play checks.
export const schema = {
  move: 'stick', look: 'aim', start: 'button', pause: 'button', fire: 'button', aim: 'button',
  jump: 'button', sprint: 'button', crouch: 'button', status: 'button', light: 'button',
  reload: 'button', collect: 'button', cycle: 'button',
  pistol: 'button', knife: 'button', scatter: 'button', carbine: 'button',
  mode: ['menu', 'playing', 'paused', 'dead'], health: 'u8', ammo: 'u8',
  heldItem: ['pistol', 'knife', 'scatter', 'carbine'], reloading: 'bool', grabbed: 'bool',
  remaining: 'u8', wave: 'u32', kills: 'u32', score: 'u32', bestScore: 'u32', bestWave: 'u32'
}
export const starts = {
  start: ['Enter', 'PadStart'], pause: ['KeyP', 'PadBack'], fire: ['Mouse0', 'PadRT'],
  aim: ['Mouse2', 'PadLT'], jump: ['Space', 'PadA'], sprint: ['ShiftLeft', 'ShiftRight', 'PadL3'],
  crouch: ['KeyC', 'ControlLeft', 'ControlRight', 'PadB'], status: 'KeyH',
  light: ['KeyF', 'PadUp'], reload: ['KeyR', 'PadX'], collect: ['KeyE', 'PadY'],
  cycle: ['KeyQ', 'PadRB'], pistol: 'Digit1', knife: 'Digit2', scatter: 'Digit3', carbine: 'Digit4'
}
