"""Stone: a broken piece of the arena, as large as a hand can hold. npm run art -- stone
Origin: its middle."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _parts import *

fresh()
b = Builder()

import random

# a ball, cut by planes, as stone breaks
chance = random.Random(11)
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.14)
planes = [(Vector((chance.uniform(-1, 1), chance.uniform(-1, 1), chance.uniform(-1, 1))).normalized(), chance.uniform(0.084, 0.106)) for _ in range(24)]
fresh_break = (Vector((0.75, -0.35, 0.56)).normalized(), 0.078)       # the lighter one, where it has just broken
for n, d in planes + [fresh_break]:
    got = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-4, plane_co=n * d, plane_no=n, clear_outer=True)
    bmesh.ops.holes_fill(bm, edges=[e for e in got['geom_cut'] if isinstance(e, bmesh.types.BMEdge) and e.is_boundary], sides=0)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.006)
bmesh.ops.dissolve_limit(bm, angle_limit=rad(2), verts=bm.verts, edges=bm.edges)
bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.005, segments=1, affect='EDGES', clamp_overlap=True)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0008)
bm.normal_update()
at = {v: b.v((v.co.x * 1.10, v.co.y * 0.92, v.co.z * 0.88)) for v in bm.verts}
for f in bm.faces:
    big = f.calc_area() > 0.0006
    light = f.normal.dot(fresh_break[0]) > 0.99
    b.f([at[v] for v in f.verts], 'stone', 1.0 if light or not big else chance.uniform(0.62, 0.82))
bm.free()

ob = b.build('stone', sharp=12)
finish('stone', ob, [turn(at=(0, 0, 0.1))], turn(z=25, at=(0, 0, 0.095)), ((0.22, -0.72, 0.50), (0, 0, 0.09), 62), sun_close=215)
