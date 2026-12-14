"""Author the carved wood, stitched wrap and soft leather of the game prop.

Run Blender headless with this file as the --python argument. The matching
Three.js module supplies all paint groups and the small case silhouette.
"""

import math
from pathlib import Path
import sys

import bpy

sys.dont_write_bytecode = True
here = Path(__file__).resolve()
sys.path.insert(0, str(here.parent))
from mesh import game, save_mesh


def blend(values, z):
    for a, b in zip(values, values[1:]):
        if z <= b[0]:
            t = max(0, (z-a[0])/(b[0]-a[0]))
            return [x+t*(y-x) for x, y in zip(a[1:], b[1:])]
    return values[-1][1:]


def soft(t, power):
    return math.copysign(abs(t)**power, t)


def layer(name, rows, segments=24, *, offset=None, lift=None, grain=1, pinch=0):
    # Wide foreground surfaces have a gently irregular cross-section and
    # a continuous UV path. Keep the angular seam on the hidden underside.
    mesh = bpy.data.meshes.new(name)
    points, coords, quads = [], [], []
    for i, row in enumerate(rows):
        for j in range(segments):
            a = j*math.tau/segments - math.pi/2
            c, s = math.cos(a), math.sin(a)
            z = row[0] + (offset(a) if offset else 0)
            mid, width, height, curvature = blend(rows, z) if not offset else blend(timber, z)
            extra = (lift(i, a) if lift else 0)
            # Run the narrower underside through the broad rounded shoulders.
            x = (width+extra)*soft(c, curvature)*(1-pinch*(s-.08)**2)
            y = mid+(height+extra)*soft(s, curvature)
            points.append(game(x, y, z))
            u = (j/segments*grain + .045*math.sin(2*a+.43*z)
                 + .029*math.sin(4*a+1.2*math.sin(.286*z)) + .013*math.sin(7*a-.38*z))
            v = .076*z + .073*math.cos(a+.21*z)
            coords.append((u, v))
            if i:
                k = (i-1)*segments+j
                e = (i-1)*segments+(j+1) % segments
                quads.append((k, e, e+segments, k+segments))
    mesh.from_pydata(points, [], quads)
    uv = mesh.uv_layers.new(name="Carved")
    for poly in mesh.polygons:
        poly.use_smooth = True
        for corner in poly.loop_indices:
            k = mesh.loops[corner].vertex_index
            u, v = coords[k]
            if k % segments == 0 and poly.index % segments == segments-1:
                u += grain
            uv.data[corner].uv = (u, v)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


# These profile sections match the camera's existing foreground sweep.
timber = [
    (3.81, 6.401, 1.691, 1.895, .76), (4.73, 6.484, 2.201, 2.151, .71),
    (5.46, 6.496, 2.37, 2.41, .69), (5.84, 6.48, 2.351, 2.392, .69),
    (6.44, 6.42, 2.173, 2.206, .81), (7.89, 6.249, 1.948, 2.12, .91),
    (9.141, 6.009, 1.871, 2.149, .94), (10.491, 5.741, 1.933, 2.227, .93),
    (11.73, 5.393, 2.074, 2.401, .86), (12.42, 5.225, 2.163, 2.529, .834),
    (13.28, 5.006, 2.286, 2.757, .831), (14.49, 4.72, 2.392, 3.153, .829),
    (15.84, 4.19, 2.432, 3.764, .804), (17.02, 3.794, 2.471, 4.113, .771),
    (18.29, 3.391, 2.494, 4.522, .754), (19.97, 3.012, 2.575, 4.907, .71),
    (20.83, 2.891, 2.613, 4.972, .69), (21.314, 2.82, 2.517, 4.713, .71),
]

shell = layer("Burnished ash", timber, 28, pinch=.078, grain=2)

near = layer("Quilted edge", [
    (20.42, 2.997, 2.536, 4.716, .713), (20.93, 2.982, 2.713, 5.019, .704),
    (21.26, 2.862, 2.761, 5.116, .726), (21.59, 2.632, 2.742, 5.117, .759),
    (22.56, 2.042, 2.627, 5.023, .771), (23.27, 1.319, 2.477, 5.001, .805),
    (24.43, -.123, 2.317, 5.014, .869), (26.72, -2.989, 2.203, 4.682, .871),
    (28.01, -4.219, 2.04, 4.572, .853), (29.78, -5.384, 1.813, 4.106, .821),
    (29.91, -5.441, .012, .011, .824)
], 28, grain=2, pinch=.026)

front = layer("Amber", [
    (-36.42, 5.23, 1.763, 1.841, .82), (-35.58, 5.202, 2.349, 2.24, .756),
    (-34.83, 5.152, 2.431, 2.319, .748), (-33.24, 5.133, 2.417, 2.287, .846),
    (-31.49, 5.097, 2.389, 2.269, .891), (-29.42, 5.08, 2.464, 2.348, .881),
    (-27.27, 5.082, 2.512, 2.413, .826), (-25.87, 5.095, 2.55, 2.461, .746),
    (-24.49, 5.112, 2.603, 2.496, .673), (-23.19, 5.123, 2.653, 2.612, .62),
    (-22.332, 5.165, 2.682, 2.673, .673), (-21.82, 5.179, 2.529, 2.593, .794),
    (-21.28, 5.168, 2.191, 2.201, .861)
], 20, pinch=.155, grain=2)

crest = layer("Resin", [
    (-35.72, 8.151, 1.497, 1.142, .762), (-35.03, 8.142, 1.795, 1.324, .702),
    (-33.49, 8.139, 1.809, 1.363, .756), (-31.28, 8.103, 1.824, 1.369, .838),
    (-27.459, 8.137, 1.932, 1.405, .806), (-25.96, 8.19, 1.986, 1.424, .713),
    (-25.014, 8.172, 1.879, 1.36, .676), (-24.61, 8.169, 1.691, 1.171, .731)
], 20, pinch=.07, grain=2)

# Folded overlapping fabric strips with shallow edge creases. Offsets are
# varied around the circumference so the silhouette also reads in a turn.
bands = []
for i, z in enumerate((13.539, 14.996, 16.535, 17.997)):
    rows = [(z+t,) for t in (-.822, -.803, -.683, -.529, -.287, .38, .612, .775, .837)]

    def diagonal(a):
        return .364*math.cos(a+.214*i)+.049*math.sin(3*a-.332*i)

    def folds(j, a):
        rim = (.009, .133, .193, .159, .166, .174, .196, .11, .009)[j]
        return rim + .027*math.sin(a*6+j*.6+i)+.019*math.sin(11*a+j*.17)

    bands.append(layer(f"Seam {i}", rows, 24, offset=diagonal, lift=folds, pinch=.078, grain=2))

dest = here.parents[2]/"shared/models/props/ak.mesh.js"
save_mesh(dest, {"shell": shell, "near": near, "front": front, "crest": crest,
                 "bands": [bands[0], bands[2], bands[3]], "light": bands[1]})
