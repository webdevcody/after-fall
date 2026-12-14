"""Bake the fictional field journal leatherwork used on the Scatter prop.

Run with Blender in background mode and the factory startup scene. The
stitched fold, canvas edging and loose thread use one shared curved surface.
"""

from math import copysign, cos, sin, tau
from pathlib import Path
import sys

import bpy

folder = Path(__file__).resolve().parent
sys.path.insert(0, str(folder))
from mesh import game, save_mesh


# Depth, crown, lower edge, width and roundness of each leather fold.
# The lifted, flared lip gives way to a slumped, rain-darkened back.
fold = [
    (19.88, 7.07, -2.19, 2.36, .66),
    (20.13, 7.31, -2.54, 2.54, .63),
    (20.55, 7.45, -2.81, 2.66, .62),
    (21.26, 7.42, -3.06, 2.68, .63),
    (21.67, 7.29, -3.31, 2.66, .65),
    (22.04, 7.15, -3.54, 2.65, .68),
    (22.56, 6.93, -3.82, 2.66, .69),
    (23.17, 6.42, -4.31, 2.63, .74),
    (23.86, 5.72, -4.84, 2.55, .77),
    (24.43, 5.06, -5.41, 2.46, .81),
    (25.36, 3.84, -6.32, 2.38, .81),
    (26.15, 2.94, -7.09, 2.33, .83),
    (26.72, 2.22, -7.71, 2.29, .82),
    (27.61, 1.16, -8.43, 2.14, .78),
    (28.72, .03, -9.34, 2.06, .76),
    (29.46, -.94, -9.99, 1.88, .74),
    (29.76, -1.56, -10.17, 1.79, .71),
    (29.91, -1.85, -10.05, 1.66, .73),
]


def sample(z):
    for a, b in zip(fold, fold[1:]):
        if z <= b[0]:
            u = (z - a[0]) / (b[0] - a[0])
            return [av + (bv - av) * u for av, bv in zip(a[1:], b[1:])]
    return fold[-1][1:]


def point(u, z, lift=0):
    top, bottom, w, e = sample(z)
    right = (1 - abs(u) ** (2/e)) ** (e/2)
    y = top + (bottom-top) * (1-right) * .5
    return (w*u, y+lift, z)


def form(name, verts, faces, uv, solid=0):
    geo = bpy.data.meshes.new(name)
    geo.from_pydata([game(*p) for p in verts], [], faces)
    geo.update()
    layer = geo.uv_layers.new(name='Material')
    for face in geo.polygons:
        face.use_smooth = True
        ids = face.loop_indices
        values = [uv[geo.loops[i].vertex_index] for i in ids]
        seam = max(p[0] for p in values)-min(p[0] for p in values) > .86
        for i, (u, v) in zip(ids, values):
            layer.data[i].uv = (u + (1 if seam and u < .2 else 0), v)
    obj = bpy.data.objects.new(name, geo)
    bpy.context.collection.objects.link(obj)
    if solid:
        lining = obj.modifiers.new('Turned under', 'SOLIDIFY')
        lining.thickness = solid
        lining.offset = -1
        bevel = obj.modifiers.new('Worn piping', 'BEVEL')
        bevel.width = solid * .36
        bevel.segments = 2
        bevel.angle_limit = .8
        bevel.harden_normals = True
        obj.modifiers.new('Soft highlights', 'WEIGHTED_NORMAL')
    return obj


def shell(name, bands, count=24):
    verts, faces, uv = [], [], []
    for k, (z, lift) in enumerate(bands):
        top, bottom, w, e = sample(z)
        for j in range(count):
            a = tau*j/count
            x = (w+lift)*copysign(abs(sin(a))**e, sin(a))
            y = (top+bottom)*.5+((top-bottom)*.5+lift)*copysign(abs(cos(a))**e, cos(a))
            # Folds settle unevenly across the face without changing width.
            y += .023*sin(2.3*x+.57*z)*cos(3.17*z+x)*cos(a)**2
            verts.append((x, y, z))
            uv.append((j/count, (z-20)*.117))
            if k:
                lo = (k-1)*count
                a, b = lo+j, lo+(j+1)%count
                faces.append((a, a+count, b+count, b))
    faces.append(tuple(range(count)))
    faces.append(tuple(range(len(verts)-1, len(verts)-count-1, -1)))
    obj = form(name, verts, faces, uv)
    for face in list(obj.data.polygons)[-2:]:
        face.use_smooth = False
    return obj


def flap(name, left, right, rows, lift, thickness):
    verts, faces, uv = [], [], []
    cols = 13
    for k, z in enumerate(rows):
        for j in range(cols):
            u = left + (right-left)*j/(cols-1)
            edge = (.12*u + .068*sin(3.9*u+1.77))*(1-k/(len(rows)-1))
            x, y, d = point(u, z+edge, lift)
            verts.append((x, y+.019*sin(9*u+d*.78)+.014*cos(3*d+3*u), d))
            uv.append((x*.154, d*.146))
            if k and j:
                i = k*cols+j
                faces.append((i-cols-1, i-1, i, i-cols))
    return form(name, verts, faces, uv, thickness)


def stitches():
    verts, faces, uv = [], [], []
    for side in (-1, 1):
        for stitch in range(15):
            if side == -1 and stitch == 7:
                continue
            start = 22.74 + stitch*.393+.026*cos(stitch*17)
            for k, (v, r) in enumerate(((0,.55),(.074,1),(.215,1),(.294,.42))):
                for j in range(5):
                    a = tau*j/5
                    u = side*(.609+.008*sin(stitch*7)-.023*v)+.019*r*sin(a)
                    d = start+v+.073*side
                    height = .125+.033*r*cos(a)+(.042 if k in (1, 2) else -.04)
                    verts.append(point(u, d, height))
                    uv.append((j/5, v))
                    if k:
                        i = len(verts)-1
                        other = i-j+(j+1)%5
                        faces.append((i-5, i, other, other-5))
    return form('Linen thread', verts, faces, uv)


def bake():
    pieces = {
        'leather': shell('Oilskin', [(z, 0) for z, *_ in fold], 32),
        'edge': shell('Waxed binding', [(20.1, -.03), (20.23, .055), (20.31, .076),
                                        (20.81, .088), (20.97, .06), (21.07, -.026)]),
        'welt': shell('Rubbed seam', [(20.74, .048), (20.83, .121),
                                      (20.91, .107), (20.98, .047)]),
        'patch': flap('Leather patch', -.71, .71,
                      [22.28, 22.57, 23.17, 23.86, 24.43, 25.36, 26.15,
                       26.72, 27.61, 28.72, 29.39], .103, .093),
        'thread': stitches(),
    }
    save_mesh(folder.parent.parent / 'shared/models/props/scatter.mesh.js', pieces)


if __name__ == '__main__':
    bake()
