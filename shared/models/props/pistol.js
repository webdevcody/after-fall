import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Shape } from 'three'
import { skin, surface } from './art.js'

// Local artwork for the compact camera prop. The player rig adds the paint
// marks, hand and independently moving solids after this shell is merged.
const { PI, abs, max, min, sin, cos } = Math
const graphite = 0x747a7c, dark = 0x202628, slate = 0x434a4c
const composite = 0x4d5655, edge = 0x898a81
const crown = [[1, 0], [.999, .38], [.997, .63], [.99, .765], [.971, .824],
  [.874, .951], [.84, .984], [.807, .996], [.65, .999], [0, 1]]
const mould = [[1, 0], [.994, .433], [.968, .67], [.92, .79],
  [.854, .902], [.754, .976], [.498, .997], [0, 1]]
const vertical = [PI / 2, 0, 0]

// Draw a swept silhouette in a local plane. The small bevel gives worn
// corners a moving highlight instead of painting a line along the edge.
function relief(part, detail, finish, paint, path, depth, bevel, at, rot) {
  const shape = new Shape()
  shape.moveTo(...path[0])
  for (const v of path.slice(1)) {
    if (v.length === 2) shape.lineTo(...v)
    else shape.quadraticCurveTo(...v)
  }
  shape.closePath()
  const g = new ExtrudeGeometry(shape, {
    depth, curveSegments: detail ? 5 : 2, bevelEnabled: detail && bevel > 0,
    bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2
  })
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * .131, uv.getY(i) * .131)
  skin(part, detail, finish, paint, g, at, rot)
}

// Both bands of scallops are actual hollows in the continuous outer
// surface. The centreline stays fixed when the light crests a ridge.
function jacket(part) {
  const rows = [[-18.03, 6.89, 1.76, 1.255], [-17.99, 6.89, 1.88, 1.42],
    [-17.8, 6.89, 2.065, 1.572], [-17.59, 6.89, 2.156, 1.634]]
  const full = (z, dip = 0) => rows.push([z, 6.89, 2.195 - dip, 1.655])
  function flutes(start, count, spacing, depth) {
    for (let i = 0; i < count; i++) {
      const z = start + spacing * i
      full(z)
      full(z + .039, .013)
      full(z + .093, depth)
      full(z + .229, depth)
      full(z + .287, .015)
      full(z + .325)
    }
  }
  full(-17.27)
  flutes(-16.35, 4, .645, .098)
  full(-13)
  full(-9.82)
  full(-6.03)
  full(-2.45)
  flutes(-1.84, 8, .661, .148)
  full(3.73)
  full(4.03)
  rows.push([4.195, 6.89, 2.147, 1.59], [4.291, 6.89, 2.068, 1.48],
    [4.318, 6.89, 2.001, 1.415])
  surface(part, true, 'frame', graphite, crown, rows)
  const { position: p, normal: n, color: c } = part.buckets.get('frame').at(-1).attributes
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    // Tilt the pattern slightly toward the glove. Keep the end caps
    // straight and the broad top free of noisy specular bands.
    const slope = .127 * min(1, max(0, min(z + 17.6, 4.03 - z) * 1.65))
    p.setZ(i, z + (y - 6.89) * slope)
    const nx = n.getX(i), ny = n.getY(i) - n.getZ(i) * slope, nz = n.getZ(i)
    const len = Math.hypot(nx, ny, nz)
    n.setXYZ(i, nx / len, ny / len, nz / len)
    const face = max(0, min(1, (2.195 - abs(x)) * 7.6)) * max(0, 1 - abs(y - 6.89) * .39)
    const recess = z > -16.39 && z < -13.83 || z > -1.88 && z < 3.15
    const stain = recess ? 1 - .66 * face : 1
    const polish = abs(ny) > .93 ? .009 * max(0, sin(x * 39 + z * .13)) : 0
    c.setXYZ(i, c.getX(i) * stain + polish, c.getY(i) * stain + polish, c.getZ(i) * stain + polish)
  }
}

// One ribbed skin curves around the near face. Broad vertical bevels
// frame short alternating valleys, with the polish strongest at the lip.
function backPanel(part) {
  const rows = [[5.457, 1.222, -.08, .48], [5.555, 1.347, .076, .83],
    [5.59, 1.49, .095, 1.22], [5.78, 1.51, .096, .97]]
  for (let i = 0; i < 7; i++) {
    const y = 5.865 + i * .255
    rows.push([y, 1.505, .095, .77], [y + .041, 1.503, .12, 1.22],
      [y + .082, 1.502, .117, 1.03], [y + .192, 1.501, .048, .47])
  }
  rows.push([7.72, 1.49, .059, .68], [7.842, 1.475, .071, .82],
    [7.954, 1.393, .056, 1], [8.012, 1.238, -.101, .42])
  const cols = [-1, -.958, -.898, -.84, -.765, -.538, -.25, 0, .25, .538, .765, .84, .898, .958, 1]
  const xyz = [], uv = [], indices = []
  for (const [j, [y, w, offset]] of rows.entries()) {
    for (const [i, u] of cols.entries()) {
      const a = abs(u), inset = min(1, max(0, (.91 - a) / .16))
      const z = 4.595 + offset * (offset < 0 ? 1 : inset) + .035 * (1 - u * u) - .148 * a ** 31
      xyz.push(w * u, y, z)
      uv.push((u + 1) * .34, y * .245)
      const k = xyz.length / 3 - 1
      if (i && j) indices.push(k - cols.length - 1, k - cols.length, k, k, k - 1, k - cols.length - 1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  skin(part, true, 'rubber', 0x565852, g)
  const color = part.buckets.get('rubber').at(-1).attributes.color
  for (let i = 0; i < color.count; i++) {
    const row = Math.floor(indices[i] / cols.length), u = cols[indices[i] % cols.length]
    const crest = 1 - .2 * (u * u) + .047 * sin(row * 9 + u * 8)
    const shade = abs(u) > .84 ? .49 : rows[row][3] * crest
    color.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade, color.getZ(i) * shade)
  }
}

// The foreshortened end gets a stepped surround, not a featureless cap.
// Narrow rims pick up cool sky and the warm light bouncing off the wrist.
function collar(part) {
  surface(part, true, 'frame', 0x777e7e, crown, [
    [4.185, 6.89, 2.01, 1.507], [4.281, 6.89, 2.049, 1.515],
    [4.348, 6.89, 2.006, 1.475], [4.401, 6.89, 1.934, 1.411]
  ])
  surface(part, true, 'rubber', dark, mould, [
    [4.37, 6.803, 1.874, 1.435], [4.47, 6.803, 1.858, 1.425],
    [4.556, 6.803, 1.739, 1.388]
  ])
  backPanel(part)
  for (const side of [-1, 1]) {
    const x = side * 1.705
    surface(part, true, 'frame', 0x555d5c, mould, [
      [4.273, 6.769, .32, 1.253, x], [4.429, 6.766, .215, 1.186, x],
      [4.512, 6.75, .157, 1.071, x], [4.556, 6.743, .122, 1.025, x]
    ])
  }
  surface(part, true, 'rubber', 0x393d39, mould, [
    [3.47, 5.061, 1.857, .36], [4.16, 5.079, 1.905, .312],
    [4.56, 5.032, 1.76, .237], [4.76, 5.063, 1.529, .121]
  ])
}

// Paint is supplied by the adapter. These shoulders follow the same
// outline in the held and floor versions.
function shoulders(part, detail) {
  if (!detail) {
    part.box('trim', slate, [0, 8.887, -15.09], [.696, 1.11, 1.66])
    for (const d of [-1, 1]) part.box('trim', dark, [d * 1.36, 8.876, 2.47], [1.15, 1.09, 2.1])
    return
  }
  surface(part, true, 'frame', 0x393e41, crown, [
    [-16.522, 8.51, .223, .055], [-16.32, 8.626, .363, .205],
    [-15.459, 8.91, .37, .531], [-14.466, 8.906, .387, .557],
    [-14.317, 8.934, .332, .516]
  ])
  surface(part, true, 'rubber', dark, mould, [
    [1.098, 8.362, 1.285, .143], [1.591, 8.426, 1.811, .206],
    [3.281, 8.489, 1.893, .202], [3.552, 8.492, 1.757, .143]
  ])
  for (const side of [-1, 1]) {
    const x = 1.36 * side
    surface(part, true, 'frame', 0x494e50, crown, [
      [1.25, 8.449, .386, .147, x], [1.51, 8.672, .486, .367, x],
      [2.07, 8.872, .563, .537, x], [2.349, 8.922, .58, .552, x],
      [3.37, 8.922, .612, .549, x], [3.514, 8.943, .553, .473, x]
    ])
    part.disc('rubber', 0x191b1c, [x, 8.98, 3.526], .242, .067)
    part.disc('frame', 0x777770, [x, 8.98, 3.56], .193, .031)
  }
}

// Rounded top corners and a broad central rub worn through the graphite.
function crownPlate(part) {
  surface(part, true, 'rubber', 0x282d30, crown, [
    [-9.71, 8.501, .71, .05, .128], [-9.47, 8.5, 1.322, .088, .128],
    [-9.105, 8.49, 1.515, .104, .128], [-4.39, 8.49, 1.53, .106, .128],
    [-4.11, 8.497, 1.442, .086, .128], [-3.9, 8.51, .883, .05, .128]
  ])
  surface(part, true, 'steel', 0x828687, crown, [
    [-9.509, 8.539, .71, .054, .128], [-9.256, 8.54, 1.174, .091, .128],
    [-8.901, 8.54, 1.344, .112, .128], [-4.584, 8.54, 1.34, .124, .128],
    [-4.336, 8.55, 1.23, .095, .128], [-4.099, 8.55, .796, .045, .128]
  ])
  const { uv, position } = part.buckets.get('steel').at(-1).attributes
  for (let i = 0; i < uv.count; i++) {
    const x = position.getX(i), z = position.getZ(i)
    uv.setXY(i, .189 * x - .035 * z, .056 * x + .194 * z)
  }
}

function arch(part, detail) {
  // The underside in profile leaves a shaped gap below the flat flank.
  const path = [[-7.31, 3.54], [-7.17, 2.72], [-7.03, .462, -6.515, .323],
    [-5.76, -.026, -4.52, -.064], [-3.19, -.08, -2.558, .256],
    [-1.795, 1.134], [-2.405, 1.471], [-2.95, .55, -4.421, .54],
    [-5.85, .54, -6.162, .97], [-6.43, 1.478, -6.37, 2.445],
    [-6.33, 2.98, -5.758, 3.517]]
  relief(part, detail, 'rubber', 0x414642, path, 1.92, .136, [.96, 0, 0], [0, -PI / 2, 0])
}

function lower(part, detail) {
  const base = [[-17.612, 4.716, 1.382, .573], [-16.97, 4.302, 1.733, 1.019],
    [-14.74, 4.206, 1.85, 1.136], [-8.18, 4.184, 1.88, 1.143],
    [-6.74, 4.08, 1.91, 1.32], [-2.151, 4.015, 2.03, 1.402],
    [1.781, 4.202, 2.076, 1.212], [3.62, 4.687, 1.975, .677],
    [4.399, 4.918, 1.596, .174]]
  const hand = [[-4.66, -.27, 1.626, 3.17], [-3.856, -.209, 1.859, 3.428],
    [-3.417, -.31, 1.827, 3.11], [-2.53, -.438, 1.675, 2.708],
    [-1.65, -.36, 1.654, 2.533], [-.374, -.154, 1.716, 2.562],
    [1.124, .046, 1.776, 2.651], [3.63, .419, 1.812, 2.738],
    [5.72, .742, 1.803, 2.771], [6.341, .784, 1.916, 2.911],
    [6.554, .8, 1.928, 2.919], [6.779, .82, 1.791, 2.839]]
  surface(part, detail, 'rubber', composite, mould, detail ? base : base.filter((_, i) => ![1, 3, 7].includes(i)))
  surface(part, detail, 'rubber', detail ? 0x383c38 : 0x444844, mould,
    detail ? hand : hand.filter((_, i) => [0, 2, 4, 7, 9, 11].includes(i)), vertical)
  arch(part, detail)
  if (!detail) {
    surface(part, false, 'trim', dark, mould, [[6.59, .91, 1.882, 2.918],
      [7.19, 1, 2.01, 2.939], [8.47, 1.056, 1.99, 2.858]], vertical)
    return
  }
  surface(part, true, 'rubber', dark, 'fold', [
    [-17.525, 5.193, 1.713, .108], [-17.147, 5.21, 1.94, .153],
    [-10, 5.182, 1.99, .164], [-3.715, 5.17, 2.096, .167],
    [2.396, 5.159, 2.081, .172], [4.181, 5.148, 1.811, .172]
  ])
  surface(part, true, 'rubber', 0x525752, mould, [
    [5.86, .76, 1.803, 2.802], [6.29, .78, 1.956, 2.944],
    [6.53, .8, 1.971, 2.95], [6.68, .818, 1.907, 2.888],
    [6.818, .851, 1.782, 2.807]
  ], vertical)
}

// Follow the curved side of the hand contact with a pebbled patch. Its
// border rolls into the underlying mould, including the lower flare.
function stipple(part, side) {
  const xyz = [], uv = [], indices = []
  const nx = 15, ny = 34
  for (let j = 0; j <= ny; j++) {
    const v = j / ny, y = -5.89 + 6.55 * v
    const radius = 1.94 - .45 * v - .33 * abs(2 * v - 1) ** 8
    for (let i = 0; i <= nx; i++) {
      const u = 2 * i / nx - 1
      const z = .028 - y * .153 + radius * u
      const grain = .021 * sin(i * 3.11 + 9.4 * j) + .012 * cos(j * 4.134 + i * 2.51)
      const border = !j || !i || i === nx || j === ny
      const x = 1.89 - .17 * max(0, (y + 1.82) / 2.48) - .079 * u ** 4 + (border ? -.156 : grain)
      xyz.push(side * x, y, z)
      uv.push(z * .211 + y * .054, y * .29)
      if (!i || !j) continue
      const k = xyz.length / 3 - 1, l = k - nx - 1
      if (side < 0) indices.push(l - 1, l, k, k, k - 1, l - 1)
      else indices.push(l - 1, k, l, k, l - 1, k - 1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  skin(part, true, 'rubber', 0x51524c, g)
}

// A shallow pressed cartouche shares the solid side surface. Leave
// broken gaps in the worn paint, so it catches light on a turn only.
function cartouche(part, s) {
  const direction = [0, s * PI / 2, 0]
  const reliefAt = (path, x, y, z, depth, tint, bevel = 0) =>
    relief(part, true, 'frame', tint, path, depth, bevel, [x * s, y, z], direction)
  reliefAt([[-2.272, -.376], [-2.108, .304], [-1.932, .437], [1.99, .437],
    [2.199, .31], [2.31, -.316], [2.171, -.443], [-2.187, -.443]],
    2.156, 6.956, -7.562, .066, 0x333a3c, .024)
  const tint = 0xb1aa91
  reliefAt([[-.464, -.283], [-.168, .277], [.004, .277], [-.238, -.283]],
    2.211, 6.978, -8.888, .051, tint)
  reliefAt([[-.117, -.283], [.096, .277], [.24, .277], [.482, -.283], [.286, -.283],
    [.161, .041], [.054, -.283]], 2.211, 6.978, -8.888, .051, tint)
  for (let i = 0; i < 4; i++) {
    const w = [.248, .118, .722, .438][i]
    const z = [-7.884, -7.562, -6.974, -6.264][i]
    reliefAt([[-w / 2, -.086], [w / 2, -.086], [w / 2, .086], [-w / 2, .086]],
      2.211, 6.971, z, .049, i === 3 ? 0x8b8576 : tint)
  }
}

// Faint interrupted nickel wear follows real corners, including the
// rubbed lower-right corner of the plated surround. No overlay geometry.
function wear(part) {
  for (const piece of part.buckets.get('frame')) {
    const { position, color, normal } = piece.attributes
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
      if (z < -2 || y < 5.17 || y > 8.49) continue
      const edge = min(abs(normal.getX(i)), abs(normal.getY(i)) + abs(normal.getZ(i)))
      if (edge < .21) continue
      const patch = sin(21 * x + 7 * y - 3 * z) * cos(2.8 * x - 10 * z)
      const weight = .156 * max(0, patch - .33) * edge * (z > 3.9 ? 1.9 : .82)
      color.setXYZ(i, color.getX(i) + weight, color.getY(i) + weight, color.getZ(i) + weight * .91)
    }
  }
}

function flanks(part) {
  for (const s of [-1, 1]) {
    stipple(part, s)
    cartouche(part, s)
    surface(part, true, 'steel', 0x8b8f88, 'fold', [
      [-15.694, 5.122, .056, .045, 1.892 * s], [-12.263, 5.127, .128, .052, 1.928 * s],
      [-5.13, 5.137, .119, .064, 2.026 * s], [-2.476, 5.157, .061, .021, 2.048 * s]
    ])
    // A dark pressed line and narrow raised border arc through the lower
    // silhouette. Their ends disappear into the curved face.
    surface(part, true, 'rubber', dark, 'fold', [
      [-16.93, 4.383, .116, .133, 1.728 * s], [-15.817, 4.146, .166, .303, 1.746 * s],
      [-12.19, 4.123, .129, .318, 1.818 * s], [-8.87, 4.181, .117, .238, 1.841 * s],
      [-7.98, 4.535, .138, .069, 1.829 * s]
    ])
    surface(part, true, 'frame', 0x6a6d6d, 'fold', [
      [-16.235, 4.515, .071, .08, 1.822 * s], [-15.615, 4.499, .121, .114, 1.828 * s],
      [-10.773, 4.518, .112, .113, 1.886 * s], [-8.338, 4.603, .075, .046, 1.879 * s]
    ])
    surface(part, true, 'frame', 0x50595a, mould, [
      [-2.419, 4.56, .16, .125, 1.947 * s], [-1.853, 4.459, .247, .342, 1.996 * s],
      [.244, 4.409, .257, .386, 2.062 * s], [1.039, 4.352, .308, .333, 2.084 * s],
      [1.537, 4.306, .241, .199, 2.056 * s]
    ])
    for (const z of [-5.314, 2.641]) {
      const x = z < 0 ? 1.935 : 2.016
      part.disc('rubber', 0x171c1d, [s * x, 4.359, z], .241, .22, [0, 0, PI / 2])
      part.disc('steel', edge, [s * (x + .101), 4.359, z], .169, .067, [0, 0, PI / 2])
      part.disc('frame', 0x363a37, [s * (x + .131), 4.359, z], .106, .031, [0, 0, PI / 2], 10)
    }
  }
}

function miniature(part) {
  surface(part, false, 'frame', 0x7d868c, crown, [
    [-18.078, 6.89, 1.773, 1.227], [-17.451, 6.89, 2.195, 1.655],
    [-12, 6.89, 2.195, 1.655], [-1.89, 6.89, 2.195, 1.655],
    [4.025, 6.89, 2.195, 1.655], [4.417, 6.89, 1.818, 1.366]
  ])
  lower(part, false)
  shoulders(part, false)
  // The case is viewed from above, exposing the negative X face after
  // the adapter rolls it flat. Both sides carry the same worn pattern.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      part.box('trim', dark, [s * 2.153, 6.9, -1.544 + i * .745], [.146, 2.293, .304], 0, [.115, 0, 0])
    }
    part.box('trim', 0x383c3d, [s * 2.154, 6.959, -7.562], [.143, .88, 4.55])
    part.box('trim', 0x303436, [s * 1.716, -2.734, .41], [.321, 6.892, 3.876], 0, [-.157, 0, 0])
  }
}

export function draw(part, detail) {
  if (!detail) return miniature(part)
  jacket(part)
  collar(part)
  crownPlate(part)
  shoulders(part, true)
  lower(part, true)
  flanks(part)
  wear(part)
}
