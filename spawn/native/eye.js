// The camera lives only on the viewing device.
export const schema = 'bool'
export const local = true

// Prepare geometry on the route from the title view to the two main streets.
// The engine streams embedded model textures independently of this hint.
export const buffers = { preload: new Int32Array([1, 1, 2, 23, 1, -8, 2, 10, 1, 18, 2, -9, 0, 0, 0, 0]) }
