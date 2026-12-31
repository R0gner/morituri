"""Weapons, shields and helmets for a camera that is close (#80): THING=sword npm run art -- _near     into public/models/versions/<thing>/near.glb
The shape is that of the script with this name (the helmet: that of art/fighter/_nearGear.py), rounded, with soft edges in a picture of normals,
and painted like the fine gladiator: art/fighter/_nearPaint.py. One set of pictures for each, materials `plain` and `team` (takes the colour)."""
import os, sys, time, runpy
HERE = os.path.dirname(os.path.abspath(__file__))
for folder in (os.path.join(HERE, '..'), HERE, os.path.join(HERE, '..', 'fighter')):
    sys.path.insert(0, folder)
import common, _parts, _helmet
from _nearGear import *
import _nearPaint as paint

THING, SIZE = os.environ.get('THING', 'sword'), int(os.environ.get('SIZE', 512))
SHIELD, HEAD = THING.endswith('Shield'), THING.startswith('helmet')
MOST = 7500 if HEAD else 5000
began = time.time()
say = lambda *a: print('MODEL', '%5.1f s' % (time.time() - began), *a, flush=True)


def whole_faces(self, name, sharp=32):
    """Builder.build without cutting it into triangles, so that it can be rounded"""
    me = bpy.data.meshes.new(name)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    used = list(dict.fromkeys(m for _, m, _ in self.faces))
    for m in used:
        me.materials.append(material(m))
    bm = bmesh.new()
    layer = bm.loops.layers.float_color.new('Color')
    vs = [bm.verts.new(p) for p in self.verts]
    for idx, m, t in self.faces:
        face = bm.faces.new([vs[i] for i in idx])
        face.material_index, face.smooth = used.index(m), True
        for loop, k in zip(face.loops, t):
            loop[layer] = (k, k, k, 1)
    for v in [v for v in bm.verts if not v.link_faces]:
        bm.verts.remove(v)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return ob


def alone(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def apply(ob, kind, **how):
    alone(ob)
    m = ob.modifiers.new('m', kind)
    for k, v in how.items():
        setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)


# ---------------------------------------------------------------- the shape
UP_ = 1.7                                             # as high as a head: _nearPaint.py takes what lies on the sand for dusty
if THING == 'helmet':
    fresh()
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.09, location=(0, 0, 1.66))
    skull = bpy.context.object
    skull.vertex_groups.new(name='Head').add(list(range(len(skull.data.vertices))), 1, 'REPLACE')
    gear = Gear(skull)
    gear.helmet()
    ob = gear.build()
    bpy.data.objects.remove(skull)
    ob.vertex_groups.clear()
    ob.data.transform(Matrix.Translation((0, -0.006, 0)))
else:
    nothing = lambda *a, **k: None
    for m in (common, _parts, _helmet):
        m.finish = nothing
    common.Builder.build = whole_faces
    # what is turned gets more sides, what is cut keeps its edges
    circle_, rivet_ = common.circle, common.Builder.rivet
    more = lambda r, z, n, *a, **k: circle_(r, z, n * (3 if n <= 8 else 2), *a, **k)
    for m in (common, _parts, _helmet):
        m.circle = more
    common.Builder.rivet = lambda self, at, normal, r=0.010, h=0.007, mat='iron', n=6, tint=1.0: rivet_(self, at, normal, r, h, mat, 10, tint)
    ob = runpy.run_path(os.path.join(HERE, THING + '.py'))['ob']
    ob.data.transform(Matrix.Translation((0, 0, UP_)))
    # hard edges stay: a blade sooner than a grip, and everything where another material begins
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    crease = bm.edges.layers.float.get('crease_edge') or bm.edges.layers.float.new('crease_edge')
    names = [m.name for m in ob.data.materials]
    HARD = {'iron': 13, 'team': 24}
    for e in bm.edges:
        if len(e.link_faces) != 2:
            e[crease] = 1
            continue
        a, c = (names[f.material_index] for f in e.link_faces)
        turn_ = math.degrees(e.calc_face_angle(0))
        flat = SHIELD and {a, c} <= {'team', 'bone', 'leather', 'wood'} and turn_ < 24
        if a != c or flat or turn_ > (52 if HEAD else HARD.get(a, 31)):
            e[crease] = 1
    bm.to_mesh(ob.data)
    bm.free()
    many = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if many * 4 < 40000:
        apply(ob, 'SUBSURF', levels=1, render_levels=1, use_limit_surface=False)
    # what is flat needs no corners
    apply(ob, 'DECIMATE', decimate_type='DISSOLVE', angle_limit=rad(1.2), delimit={'MATERIAL', 'SHARP'})
apply(ob, 'TRIANGULATE')
if len(ob.data.polygons) > MOST:
    say(len(ob.data.polygons), 'to', MOST)
    apply(ob, 'DECIMATE', ratio=MOST / len(ob.data.polygons) * 0.995)
me = ob.data
me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
me.set_sharp_from_angle(angle=rad(48 if HEAD else 29))
say(THING, len(me.polygons), 'triangles')

# ---------------------------------------------------------------- what each part is made of, and its places in metres
if THING != 'helmet':
    IS = {'team': 'board' if SHIELD else 'paint' if THING == 'helmetFins' else 'hair' if HEAD else 'team', 'bone': 'chalk' if SHIELD else 'bone'}
    kinds = [IS.get(m.name, m.name) for m in me.materials]
    bm = bmesh.new()
    bm.from_mesh(me)
    tint, info, metres = bm.loops.layers.float_color.get('Color'), bm.loops.layers.float_color.new('info'), bm.loops.layers.uv.new('metres')
    # pieces that hang together have one chance
    left, chance, dice = set(bm.faces), {}, random.Random(5)
    while left:
        todo, k = [left.pop()], dice.random()
        while todo:
            f = todo.pop()
            chance[f.index] = k
            for e in f.edges:
                for g in e.link_faces:
                    if g in left:
                        left.remove(g)
                        todo.append(g)
    for f in bm.faces:
        kind = kinds[f.material_index]
        n = f.normal
        for loop in f.loops:
            x, y, z = loop.vert.co
            z -= UP_
            if kind == 'hair':
                a, c = math.atan2(z + 0.03, y) * 0.16, math.hypot(y, z + 0.03)
            elif SHIELD:
                a, c = x, z
            else:
                a, c = (y if abs(n.x) > abs(n.y) else x), z
            loop[metres].uv = (a, c)
            loop[info] = (KINDS.index(kind) / 16, chance[f.index], min(1, loop[tint][0] if tint else 1), 1)
    bm.to_mesh(me)
    bm.free()
    at = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get('material_index', at)
    at = np.array([KINDS.index(k) for k in kinds])[at]
    me.materials.clear()
    for k in KINDS:
        me.materials.append(bpy.data.materials.get(k) or bpy.data.materials.new(k))
    me.polygons.foreach_set('material_index', at.astype(np.int32))

# ---------------------------------------------------------------- where everything lies in the pictures
if 'UVMap' not in me.uv_layers:
    me.uv_layers.new(name='UVMap')
me.uv_layers.active = me.uv_layers['UVMap']
alone(ob)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.select_all(action='SELECT')
if THING != 'helmet':
    bpy.ops.uv.smart_project(angle_limit=rad(60), island_margin=0.004, area_weight=0.2, correct_aspect=False)
bpy.ops.uv.average_islands_scale()
bpy.ops.object.mode_set(mode='OBJECT')
if SHIELD:                                            # the back is seen less
    uv = me.uv_layers['UVMap'].data
    for p in me.polygons:
        if p.normal.y < -0.3:
            for i in p.loop_indices:
                uv[i].uv = uv[i].uv * 0.6
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.006, shape_method='CONVEX')
bpy.ops.object.mode_set(mode='OBJECT')
uv = np.empty(len(me.loops) * 2, np.float32)
me.uv_layers['UVMap'].data.foreach_get('uv', uv)
t = uv.reshape(-1, 3, 2)
full = np.abs((t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 1, 1] - t[:, 0, 1]) * (t[:, 2, 0] - t[:, 0, 0])).sum() / 2
say('fills', round(float(full), 2), 'of its picture,', round(math.sqrt(full * SIZE ** 2 / sum(p.area for p in me.polygons)) / 1000, 2), 'pixels per mm')

pictures = paint.thing(ob, SIZE, say, os.environ.get('LOOK_AT'), THING)

# ---------------------------------------------------------------- the file
index = np.empty(len(me.polygons), np.int32)
me.polygons.foreach_get('material_index', index)
dyed = np.isin(index, [KINDS.index(k) for k in ('team', 'paint', 'hair', 'board')])
for l in [l.name for l in me.uv_layers if l.name != 'UVMap']:
    me.uv_layers.remove(me.uv_layers[l])
for a in [a.name for a in me.color_attributes]:
    me.color_attributes.remove(me.color_attributes[a])
me.materials.clear()
for name in ('plain', 'team') if dyed.any() else ('plain',):
    me.materials.append(paint.finished(name, pictures))
me.polygons.foreach_set('material_index', dyed.astype(np.int32))
me.transform(Matrix.Translation((0, 0, -UP_)))
ob.name = me.name = THING
for o in [o for o in bpy.data.objects if o is not ob]:
    bpy.data.objects.remove(o)
alone(ob)
out = os.environ.get('OUT') or os.path.join(MODELS, 'versions', THING, 'near.glb')
os.makedirs(os.path.dirname(out), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_vertex_color='NONE', export_animations=False, export_texcoords=True,
                          export_tangents=False, export_cameras=False, export_lights=False, export_image_format='WEBP', export_image_quality=int(os.environ.get('QUALITY', 88)))
say('written', os.path.getsize(out), 'bytes')
