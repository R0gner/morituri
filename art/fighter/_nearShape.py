"""The first half of _near.py: the sculpture, the shape that is drawn, what it wears, and where everything lies in the pictures."""
import os, sys, time
from _nearGear import *
import _nearPaint as paint

SAMPLE, SIZE = os.environ.get('SAMPLE', 'A'), int(os.environ.get('SIZE', 1024))
LOOK = os.environ.get('LOOK_AT')
BASE = {'A': 'fineBody', 'B': 'humanBody', 'C': 'fineBody'}[SAMPLE]
SOURCE = os.path.join(ART, 'fighter', 'source')
began = time.time()


def say(*a):
    print('MODEL', '%5.1f s' % (time.time() - began), *a, flush=True)


fresh()
bpy.ops.import_scene.gltf(filepath=os.path.join(SOURCE, BASE + '.glb'), bone_heuristic='BLENDER')
rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.find_armature())
for o in list(bpy.data.objects):
    if o not in (rig, body):
        bpy.data.objects.remove(o)
scene = bpy.context.scene


def alone(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def apply(ob, kind, first=True, **what):
    alone(ob)
    m = ob.modifiers.new('now', kind)
    for k, v in what.items():
        setattr(m, k, v)
    if first:
        bpy.ops.object.modifier_move_to_index(modifier='now', index=0)
    bpy.ops.object.modifier_apply(modifier='now')


# ---------------------------------------------------------------- the sculpture
bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
for v in bm.verts:                                    # it stands on its soles, not in them
    if v.co.z < 0.030 and abs(v.co.x) < 0.3:
        v.co.z = 0.008 + (max(v.co.z, -0.013) + 0.013) * (0.022 / 0.043)
bm.to_mesh(body.data)
bm.free()
body.data.shade_smooth()
# a file has triangles only: four corners round themselves better
bmtri = bmesh.new()
bmtri.from_mesh(body.data)
bmesh.ops.join_triangles(bmtri, faces=bmtri.faces, angle_face_threshold=rad(50), angle_shape_threshold=rad(70))
bmtri.to_mesh(body.data)
bmtri.free()
apply(body, 'SUBSURF', levels=1, render_levels=1)
high = body.copy()
high.data = body.data.copy()
high.name = 'high'
scene.collection.objects.link(high)
high.parent = None
high.modifiers.clear()
apply(high, 'SUBSURF', levels=2 if BASE == 'fineBody' else 1, render_levels=2 if BASE == 'fineBody' else 1)
paint.sculpt(high, os.path.join(SOURCE, 'fineBody.webp') if BASE == 'fineBody' else None, LOOK)
paint.follow(body, high)
say('sculpture', len(high.data.polygons), 'faces')

# ---------------------------------------------------------------- what it wears
gear_ = Gear(body)
EYE = {'fineBody': (Vector((0.0338, 0.0656, 1.6985)), 0.0150)}.get(BASE) or tuple([Vector(rig['eye'][:3]) + Vector((0, 0.0022, -0.0025)), rig['eye'][3]])   # up to the lids
gear_.dress(EYE)
gear = gear_.build()
say('gear', len(gear.data.polygons), 'triangles')

# ---------------------------------------------------------------- the skin gives way under what is tight, and has few triangles there
def give_way(ob):
    me = ob.data
    n = len(me.vertices)
    co, no = np.empty(n * 3, np.float32), np.empty(n * 3, np.float32)
    me.vertices.foreach_get('co', co)
    me.vertices.foreach_get('normal', no)
    co, no = co.reshape(-1, 3), no.reshape(-1, 3)
    x, y, z = co.T
    s = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
    k = 0.026 * s(0.675, 0.80, z) * (1 - s(1.045, 1.085, z)) * (abs(x) < 0.26)
    flat = no.copy()
    flat[:, 2] *= np.where(k > 0, 0.2, 1)
    k = np.maximum(k, 0.004 * s(0.300, 0.312, x) * (1 - s(0.648, 0.660, x)) * (z > 1.2))
    k = np.maximum(k, 0.003 * s(0.530, 0.540, -x) * (1 - s(0.67, 0.68, -x)) * (z > 1.2))
    k = np.maximum(k, 0.004 * s(0.155, 0.17, z) * (1 - s(0.485, 0.495, z)) * s(-0.07, -0.05, y) * (abs(x) < 0.3))
    # scalp and ears under the helmet
    k = np.maximum(k, 0.004 * s(1.72, 1.75, z))
    me.vertices.foreach_set('co', (co - flat * k[:, None]).ravel())
    me.update()


give_way(body)
give_way(high)


def part_of(c, w):
    x, y, z = c
    if w.split('_')[0] in ('index', 'middle', 'ring', 'pinky', 'thumb'): return 'fingers'
    if w == 'Head' and (z > 1.735 or y < -0.02): return 'top'
    if w == 'Head': return 'face'
    if w[:4] in ('foot', 'ball') and z < 0.10: return 'feet'
    if w[:4] == 'hand': return 'hands'
    if abs(x) < 0.26 and 0.80 < z < 1.065 or 0.320 < x < 0.640 and z > 1.2 or -0.66 < x < -0.55 and z > 1.2 or 0.18 < z < 0.47 and y > -0.04 and abs(x) < 0.3: return 'covered'
    return 'rest'


WANT = {'fingers': 2600, 'face': 2200, 'top': 300, 'feet': 2000, 'hands': 1100, 'covered': 700, 'rest': 11000}
for name, want in WANT.items():
    alone(body)
    apply(body, 'TRIANGULATE')
    me = body.data
    names = [g.name for g in body.vertex_groups]
    strongest = [names[max(v.groups, key=lambda g: g.weight).group] for v in me.vertices]
    kinds = [part_of(p.center, strongest[p.vertices[0]]) for p in me.polygons]
    mine = sum(k == name for k in kinds)
    inside = {v for p, k in zip(me.polygons, kinds) if k == name for v in p.vertices} - {v for p, k in zip(me.polygons, kinds) if k != name for v in p.vertices}
    if mine <= want:
        say('  ', name, mine)
        continue
    group = body.vertex_groups.new(name='fewer')
    group.add(list(inside), 1.0, 'REPLACE')
    apply(body, 'DECIMATE', vertex_group='fewer', ratio=max(0.01, 1 - (mine - want) / len(me.polygons)))
    body.vertex_groups.remove(body.vertex_groups['fewer'])
    say('  ', name, mine, 'to', want)
body.data.shade_smooth()
for l in ('Color',):
    for ob in (body, high):
        if l in ob.data.color_attributes:
            ob.data.color_attributes.remove(ob.data.color_attributes[l])
say('skin', len(body.data.polygons), 'triangles, together', len(body.data.polygons) + len(gear.data.polygons))

# ---------------------------------------------------------------- pictures: first where everything lies in them
def pack_places(ob, edit=None, margin=0.004, shape='CONVEX'):
    alone(ob)
    if 'UVMap' in ob.data.uv_layers:
        ob.data.uv_layers.active = ob.data.uv_layers['UVMap']
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    if edit:
        bpy.ops.uv.average_islands_scale()
        say('   scaled')
        bpy.ops.object.mode_set(mode='OBJECT')
        edit(ob)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.uv.select_all(action='SELECT')
    say('   packs')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=margin, shape_method=shape)
    bpy.ops.object.mode_set(mode='OBJECT')


def less_for_the_head(ob):
    """The face is mostly in the shade of a helmet: what one sees gets the pixels"""
    me = ob.data
    names = [g.name for g in ob.vertex_groups]
    head = {v.index for v in me.vertices if names[max(v.groups, key=lambda g: g.weight).group] == 'Head'}
    uv = me.uv_layers.active.data
    mine = [i for p in me.polygons if all(v in head for v in p.vertices) for i in p.loop_indices]
    # whole islands only: found by walking over shared places
    link = {}
    for p in me.polygons:
        keys = [(v, round(uv[i].uv[0], 5), round(uv[i].uv[1], 5)) for v, i in zip(p.vertices, p.loop_indices)]
        for a in keys:
            link.setdefault(a, []).append(p.index)
    seen, polys = {}, me.polygons
    for p in polys:
        if p.index in seen:
            continue
        todo, isle = [p.index], []
        seen[p.index] = True
        while todo:
            q = polys[todo.pop()]
            isle.append(q.index)
            for v, i in zip(q.vertices, q.loop_indices):
                for o in link[(v, round(uv[i].uv[0], 5), round(uv[i].uv[1], 5))]:
                    if o not in seen:
                        seen[o] = True
                        todo.append(o)
        share = sum(v in head for k in isle for v in polys[k].vertices) / (3 * len(isle))
        if share > 0.75:
            for k in isle:
                for i in polys[k].loop_indices:
                    uv[i].uv = uv[i].uv * 0.80


pack_places(body, less_for_the_head)
pack_places(gear, margin=0.0035, shape='AABB')
say('packed')
for ob in (body, high):
    ob.data.uv_layers[0].name = ob.data.uv_layers[0].name
for ob, what in ((body, 'skin'), (gear, 'gear')):
    uv = np.empty(len(ob.data.loops) * 2, np.float32)
    ob.data.uv_layers['UVMap' if 'UVMap' in ob.data.uv_layers else 0].data.foreach_get('uv', uv)
    t = uv.reshape(-1, 3, 2)
    full = np.abs(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])).sum() / 2 if False else np.abs((t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 1, 1] - t[:, 0, 1]) * (t[:, 2, 0] - t[:, 0, 0])).sum() / 2
    say(what, 'fills', round(float(full), 3), 'of its picture', round(math.sqrt(full * SIZE ** 2 / sum(p.area for p in ob.data.polygons)) / 1000, 2), 'pixels per mm')
