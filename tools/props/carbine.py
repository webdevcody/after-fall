"""Build the original relief artwork on the After Fall carbine game skin.

Run the script in background Blender from a factory startup. Only the
decorative surfaces are baked. The game draws the sweeping outer forms,
moving details and low-detail pickup in shared/models/props/carbine.js.
"""
from pathlib import Path
import sys

import bpy
import bmesh

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
from mesh import game, save_mesh

groups = {}


def relief(paint, drawing, depth, bevel, slope=0):
    """A paired oblique emboss with eased shoulders and broad flat faces."""
    for side in (-1, 1):
        count = len(drawing)
        verts = [game(side * (x + slope * (y - 6.9)), y, z)
                 for x in depth for z, y in drawing]
        faces = [list(range(count)), list(range(count, 2 * count))]
        for i in range(count):
            j = (i + 1) % count
            faces.append([i, j, count + j, count + i])

        shape = bpy.data.meshes.new(paint)
        shape.from_pydata(verts, [], faces)
        editable = bmesh.new()
        editable.from_mesh(shape)
        bmesh.ops.recalc_face_normals(editable, faces=list(editable.faces))
        editable.to_mesh(shape)
        editable.free()
        for p in shape.polygons:
            p.use_smooth = True
        shape.update()
        obj = bpy.data.objects.new(paint, shape)
        bpy.context.collection.objects.link(obj)
        soft = obj.modifiers.new('Rolled hems', 'BEVEL')
        soft.width = bevel
        soft.segments = 2
        soft.harden_normals = True
        soft.use_clamp_overlap = True
        obj.modifiers.new('Broad faces', 'WEIGHTED_NORMAL').keep_sharp = True
        groups.setdefault(paint, []).append(obj)


# Two continuous stamped silhouettes with a reveal along the lower border.
relief('shadow', [(-18.76, 6.5), (-17.93, 7.38), (-16.83, 7.71),
                  (-4.17, 7.71), (-2.16, 7.48), (.69, 6.92), (2.24, 6),
                  (2.24, 4.46), (1.67, 4.1), (-6.04, 4.1), (-7.62, 4.46),
                  (-9.91, 4.49), (-10.51, 4.32), (-11.72, 3.32),
                  (-12.41, 2.74), (-18.92, 2.83), (-19.34, 3.26)],
       (1.86, 2.786), .1)
relief('basalt', [(-18.64, 6.32), (-17.69, 7.27), (-16.71, 7.56),
                  (-13.63, 7.57), (-12.75, 7.33), (-11.57, 6.29),
                  (-10.68, 5.91), (-4.67, 5.91), (-4.13, 5.47),
                  (-4.28, 4.74), (-5.21, 4.47), (-9.99, 4.67),
                  (-10.81, 4.42), (-12.02, 3.23), (-12.79, 2.98),
                  (-18.84, 3.04), (-19.06, 3.32)], (2.63, 2.989), .123)
relief('pewter', [(-12.81, 7.58), (-5.02, 7.59), (-4.04, 7.49),
                  (-1.49, 7), (-1.34, 6.51), (-2.83, 6.24),
                  (-10.34, 6.24), (-11.37, 6.56)], (2.6, 2.963), .132)
relief('shadow', [(-10.73, 7.24), (-4.85, 7.24), (-3.85, 7.07),
                  (-3.62, 6.82), (-4.38, 6.65), (-9.84, 6.65)],
       (2.84, 3.016), .079)
relief('basalt', [(-2.74, 5.92), (-1.74, 6.14), (.29, 6.31),
                  (1.69, 5.76), (1.97, 5.33), (1.97, 4.79),
                  (1.49, 4.39), (-1.94, 4.43), (-2.84, 4.98)],
       (2.57, 2.954), .16)

# Recurrent swept facets give the outer sleeve a different grazing highlight
# at every angle without a decal, procedural texture, or extra draw call.
relief('shadow', [(-40.8, 6.55), (-40.08, 7.68), (-38.38, 8.36),
                  (-24, 8.36), (-22.65, 8.07), (-21.3, 6.66),
                  (-21.3, 5.95), (-22.54, 5.62), (-39.69, 5.62)],
       (1.9, 2.535), .126, -.097)
relief('rubber', [(-40.66, 6.53), (-39.96, 7.46), (-38.45, 8.21),
                  (-24.23, 8.21), (-22.85, 7.87), (-21.51, 6.55),
                  (-21.56, 6.15), (-22.9, 5.83), (-39.54, 5.83)],
       (2.25, 2.63), .11, -.097)
for i in range(5):
    z = -39.08 + i * 3.27
    relief('shadow', [(z, 6.58), (z+.95, 7.69), (z+2.55, 7.69),
                      (z+2.72, 7.51), (z+1.97, 6.44), (z+.37, 6.37)],
           (2.51, 2.706), .094, -.097)

# A rolled diagonal seam in the graphite moulding.
relief('basalt', [(12.97, 5.45), (13.51, 6.15), (16.94, 6.03),
                  (20.31, 5.76), (21.51, 5.42), (21.7, 4.54),
                  (20.41, 4.58), (16.31, 5.06), (13.61, 5.14)],
       (1.57, 2.108), .11, -.031)
relief('pewter', [(14.12, 5.86), (14.71, 5.98), (19.91, 5.6),
                  (20.19, 5.42), (14.7, 5.71)],
       (1.99, 2.134), .047, -.031)

save_mesh(here.parent.parent / 'shared/models/props/carbine.mesh.js', groups)
