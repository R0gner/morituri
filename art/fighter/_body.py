"""Only needed once: makes source/body.glb, the bare body that fighter.py dresses. npm run art -- _body
From "Universal Base Characters" by Quaternius (CC0 1.0, quaternius.itch.io), the free Standard file: put the path of its
Superhero_Male_FullBody.gltf (Godot - UE) into BODY. All triangles stay, the muscles of its picture of normals become shape, hands closed to fists (the fingers in the skeleton open them),
the shades of its picture as colours of the corners, and it looks along +Y."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *
from mathutils import Quaternion
import numpy as np

TRIANGLES = int(os.environ.get('TRIANGLES', 99999))
# FINE=1 makes source/fineBody.glb instead, for near.py: with its places in the picture of normals, which is put next to it, half as large
FINE = os.environ.get('FINE') == '1'
fresh()
bpy.ops.import_scene.gltf(filepath=os.environ['BODY'], bone_heuristic='BLENDER')
arm, body = bpy.data.objects['Armature'], bpy.data.objects['SuperHero_Male']
R = {'x': lambda a: Quaternion((1, 0, 0), rad(a)), 'y': lambda a: Quaternion((0, 1, 0), rad(a)), 'z': lambda a: Quaternion((0, 0, 1), rad(a))}

# --- fists: each finger bone turned against its rest, in the world
turned = {}
for x, s in (('r', -1), ('l', 1)):
    for f, spread in (('index', 3), ('middle', 0), ('ring', -3), ('pinky', -6)):
        q = R['y'](s * 72)
        turned[f + '_01_' + x] = q
        q = q @ R['y'](s * 92)
        turned[f + '_02_' + x] = q
        turned[f + '_03_' + x] = q @ R['y'](s * 45)
    q = R['z'](s * 30) @ R['y'](s * -14)
    turned['thumb_01_' + x] = q
    q = q @ R['z'](s * 34) @ R['y'](s * 10)
    turned['thumb_02_' + x] = q
    turned['thumb_03_' + x] = q @ R['z'](s * 34)
G = {}
for b in arm.data.bones:
    p, rest = b.parent, b.matrix_local
    if not p:
        G[b.name] = (Quaternion(), rest.translation.copy())
        continue
    pq, pt = G[p.name]
    G[b.name] = (turned.get(b.name, pq if b.name not in turned and 'leaf' in b.name else pq), pt + pq @ (rest.translation - p.matrix_local.translation))
names = [g.name for g in body.vertex_groups]
rest = {b.name: b.matrix_local.translation.copy() for b in arm.data.bones}
finger = lambda n: n.split('_')[0] in ('index', 'middle', 'ring', 'pinky', 'thumb')
# the end of a finger goes with its last joint
kept = lambda n: '_'.join((n.split('_')[0], '03', n[-1])) if finger(n) and 'leaf' in n else n
weights, places = [], []
for v in body.data.vertices:
    w = {names[g.group]: g.weight for g in v.groups if g.weight > 0.004}
    total, p, merged = sum(w.values()), Vector(), {}
    for n, k in w.items():
        q, t = G[n]
        p += (t + q @ (v.co - rest[n])) * (k / total)
        merged[kept(n)] = merged.get(kept(n), 0) + k / total
    places.append(p)
    weights.append(merged)

# --- the picture becomes a shade for each corner
picture = next(i for i in bpy.data.images if 'Superhero_Male_Dark' in i.name)
w, h = picture.size
px = np.empty(w * h * 4, dtype=np.float32)
picture.pixels.foreach_get(px)
px = px.reshape(h, w, 4)[:, :, :3].mean(axis=2)
uv = body.data.uv_layers.active.data
shade = [[] for _ in places]
for l in body.data.loops:
    u, v = uv[l.index].uv
    y, x = int(v % 1 * (h - 1)), int(u % 1 * (w - 1))
    shade[l.vertex_index].append(float(px[max(0, y - 4):y + 5, max(0, x - 4):x + 5].mean()))
shade = [sum(s) / max(1, len(s)) for s in shade]
print('MODEL shades', np.percentile(shade, [1, 10, 50, 90, 99]))
middle = float(np.percentile(shade, 60))

# --- the muscles that the original only has as a picture of normals become form: heights whose slopes are those of the picture
shape = next(i for i in bpy.data.images if 'Superhero_Male_Normal' in i.name)
w, h = shape.size
nx = np.empty(w * h * 4, dtype=np.float32)
shape.pixels.foreach_get(nx)
nx = nx.reshape(h, w, 4)[:, :, :3] * 2 - 1
flat = body.data
flat.calc_tangents(uvmap=flat.uv_layers.active.name)
slope, seen = np.zeros((len(places), 3)), np.zeros(len(places))
for l in flat.loops:
    u, v = uv[l.index].uv
    y, x = int(v % 1 * (h - 1)), int(u % 1 * (w - 1))
    a, c, d = nx[max(0, y - 7):y + 8, max(0, x - 7):x + 8].reshape(-1, 3).mean(axis=0)
    slope[l.vertex_index] -= np.array(l.tangent * float(a / d) + l.bitangent * float(c / d))
    seen[l.vertex_index] += 1
slope /= np.maximum(1, seen)[:, None]
flat_at = np.array([v.co[:] for v in flat.vertices])
key = {}
same = np.array([key.setdefault(tuple(np.round(p, 5)), len(key)) for p in flat_at])        # seams of the picture are no seams of the body
E = np.array([e.vertices[:] for e in flat.edges])
rise = ((slope[E[:, 0]] + slope[E[:, 1]]) / 2 * (flat_at[E[:, 1]] - flat_at[E[:, 0]])).sum(axis=1)
I, J, n = same[E[:, 0]], same[E[:, 1]], len(key)
def much(x):
    d = x[J] - x[I]
    return np.bincount(J, d, n) - np.bincount(I, d, n) + 0.004 * x
b_ = np.bincount(J, rise, n) - np.bincount(I, rise, n)
x = np.zeros(n); r = b_.copy(); p = r.copy(); rr = r @ r
for _ in range(600):
    q = much(p); a = rr / (p @ q); x += a * p; r -= a * q; new_rr = r @ r
    if new_rr < 1e-16: break
    p = r + p * new_rr / rr; rr = new_rr
print('MODEL heights', np.percentile(x, [1, 10, 50, 90, 99]))
out = np.zeros((n, 3)); np.add.at(out, same, np.array([v.normal[:] for v in flat.vertices])); out /= np.linalg.norm(out, axis=1)[:, None] + 1e-9
STRENGTH = 0.0 if FINE else float(os.environ.get('MUSCLE', 1.6))
for i in range(len(places)):
    names_i = max(weights[i], key=weights[i].get)
    k = 0.0 if finger(names_i) or names_i.startswith('hand') else 0.5 if names_i == 'Head' else 1.0
    q = Quaternion()                                  # only fingers are turned, and those stay
    places[i] = places[i] + Vector(out[same[i]]) * float(np.clip(x[same[i]] * STRENGTH * k, -0.012, 0.012))

# one mesh of welded corners
me = bpy.data.meshes.new('body')
me.from_pydata([(-p.x, -p.y, p.z) for p in places], [], [tuple(p.vertices) for p in body.data.polygons])
new = bpy.data.objects.new('body', me)
bpy.context.scene.collection.objects.link(new)
if FINE:
    there = me.uv_layers.new(name='UVMap')
    there.data.foreach_set('uv', np.array([uv[l.index].uv[:] for l in body.data.loops], dtype=np.float32).ravel())
    shape.scale(1024, 1024)
    shape.filepath_raw, shape.file_format = os.path.join(ART, 'fighter', 'source', 'fineBody.webp'), 'WEBP'
    shape.save(quality=92)
groups = {}
for i, ws in enumerate(weights):
    for n, k in ws.items():
        groups.setdefault(n, new.vertex_groups.new(name=n) if n not in groups else groups[n]).add([i], k, 'REPLACE')
layer = me.color_attributes.new('Color', 'BYTE_COLOR', 'POINT')
for i, s in enumerate(shade):
    k = min(1, max(0.3, 0.85 * s / middle))
    layer.data[i].color = (k, k, k, 1)
bpy.context.view_layer.objects.active = new
bm = bmesh.new()
bm.from_mesh(me)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.to_mesh(me)
bm.free()
# where a joint bends and in the hands more is left than on the flat parts
if TRIANGLES < 12000:
  m = new.modifiers.new('fewer', 'DECIMATE')
  m.ratio = TRIANGLES / sum(len(p.vertices) - 2 for p in me.polygons)
  m.use_symmetry = False
  bpy.ops.object.modifier_apply(modifier='fewer')
print('MODEL body', len(new.data.polygons), 'triangles')

# --- the skeleton without what only points somewhere, joints where they were, those of the fingers where they are in the fist
data = bpy.data.armatures.new('skeleton')
rig = bpy.data.objects.new('skeleton', data)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for b in arm.data.bones:
    if 'leaf' in b.name or kept(b.name) != b.name or b.name == 'root':
        continue
    e = data.edit_bones.new(b.name)
    p = G[b.name][1] if finger(b.name) else rest[b.name]
    e.head = (-p.x, -p.y, p.z)
    e.tail = e.head + Vector((0, 0.05, 0))
    if b.parent and b.parent.name in data.edit_bones:
        e.parent = data.edit_bones[b.parent.name]
bpy.ops.object.mode_set(mode='OBJECT')
for ob in list(bpy.data.objects):
    if ob not in (new, rig):
        bpy.data.objects.remove(ob)
new.data.shade_smooth()
new.data.materials.clear()
new.data.materials.append(material('skin'))
new.data.color_attributes.active_color = new.data.color_attributes['Color']
new.parent = rig
new.modifiers.new('skeleton', 'ARMATURE').object = rig
os.makedirs(os.path.join(ART, 'fighter', 'source'), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(ART, 'fighter', 'source', 'fineBody.glb' if FINE else 'body.glb'), export_format='GLB', export_yup=True,
                          export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_texcoords=FINE,
                          export_normals=True, export_skins=True, export_def_bones=False)
