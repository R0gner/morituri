"""Only needed once: makes source/humanBody.glb, the bare body of sample B (#80), on the bones of fighter.glb. npm run art -- _humanBody
From the base mesh, targets and weights of MakeHuman (CC0 1.0, github.com/makehumancommunity/makehuman, LICENSE.ASSETS.md): HUMAN is the folder
that has makehuman/data in it. A young man with as much muscle as there is, turned from his own pose into that of our skeleton: arms out to
the sides, hands closed. Each joint of his goes to one of ours, and what lies between two joints is turned and stretched with them."""
import os, sys, json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *
from mathutils import Quaternion
import numpy as np

DATA = os.path.join(os.environ['HUMAN'], 'makehuman', 'data')
SOURCE = os.path.join(ART, 'fighter', 'source')
TARGETS = {'macrodetails/caucasian-male-young': 1.0, 'macrodetails/universal-male-young-maxmuscle-averageweight': 1.30, 'macrodetails/universal-male-young-maxmuscle-minweight': 0.40,
           'macrodetails/proportions/male-young-maxmuscle-averageweight-idealproportions': 0.35, 'torso/torso-muscle-dorsi-incr': 0.1, 'torso/torso-muscle-pectoral-incr': 0.9, 'torso/torso-vshape-incr': 0.0, 'stomach/stomach-tone-incr': 1.0}

# ---------------------------------------------------------------- the mesh as it is
verts, uvs, faces, group = [], [], [], ''
for l in open(os.path.join(DATA, '3dobjs', 'base.obj')):
    a = l.split()
    if not a:
        continue
    if a[0] == 'v': verts.append([float(q) for q in a[1:4]])
    elif a[0] == 'vt': uvs.append([float(q) for q in a[1:3]])
    elif a[0] == 'g': group = a[1]
    elif a[0] == 'f' and group == 'body': faces.append([tuple(int(q) - 1 for q in p.split('/')[:2]) for p in a[1:]])
V = np.array(verts)
for name, k in TARGETS.items():
    for l in open(os.path.join(DATA, 'targets', name + '.target')):
        a = l.split()
        if len(a) == 4 and a[0][0] != '#':
            V[int(a[0])] += k * np.array([float(q) for q in a[1:]])
rigged = json.load(open(os.path.join(DATA, 'rigs', 'default.mhskel')))
weights = json.load(open(os.path.join(DATA, 'rigs', 'default_weights.mhw')))['weights']
# decimetres, y up, looks along z: metres, z up, looks along y, his left is at -x as in fighter.py
SCALE = 0.1 * 1.85 / (V[:13380, 1].max() - V[:13380, 1].min()) * 10
floor = V[:13380, 1].min()
V = np.stack([-V[:, 0], V[:, 2], V[:, 1] - floor], 1) * SCALE
J = lambda bone, end='head': V[rigged['joints'][rigged['bones'][bone][end]]].mean(0)

# ---------------------------------------------------------------- our skeleton
fresh()
bpy.ops.import_scene.gltf(filepath=os.path.join(SOURCE, 'body.glb'), bone_heuristic='BLENDER')
ours = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
other = next(o for o in bpy.data.objects if o.type == 'MESH' and o.find_armature())
REST = {b.name: np.array(ours.matrix_world @ b.head_local) for b in ours.data.bones}

# Which of his bones goes with which of ours, from where to where on both sides. Ends without a joint of ours are given.
CHAIN = {}


def pair(his, our, start, end, a, b, twist=None):
    """his bones: all of them hang on ours. start, end: his joints as places, a, b: ours"""
    CHAIN[our] = (his, np.array(start, float), np.array(end, float), np.array(a, float), np.array(b, float), twist)


R = REST
# From hip to crown he is as long as ours: only moved, so that shoulders and hips lie where ours are
HIP, ARM = (J('upperleg01.L') + J('upperleg01.R')) / 2, (J('upperarm01.L') + J('upperarm01.R')) / 2
AT_HIP, AT_ARM = (R['thigh_l'] + R['thigh_r']) / 2 - HIP, (R['upperarm_l'] + R['upperarm_r']) / 2 - ARM


def upright(p):
    k = np.clip((p[..., 2:] - HIP[2]) / (ARM[2] - HIP[2]), 0, 1)
    p = p + AT_HIP * (1 - k) + AT_ARM * k
    # a waist that has carried armour, not one of a dancer
    much = 0.13 * np.exp(-((p[..., 2:] - 1.165) / 0.085) ** 2)
    return p * (1 + much * np.array([1, 0.45, 0])) + much * np.array([0, 0.012, 0])


TRUNK = {'pelvis': ['root', 'pelvis.L', 'pelvis.R', 'spine05'], 'spine_01': ['spine04'], 'spine_02': ['spine03', 'spine02'], 'spine_03': ['spine01', 'breast.L', 'breast.R'],
         'neck_01': ['neck01', 'neck02', 'neck03'], 'Head': ['head']}
for our, his in TRUNK.items():
    CHAIN[our] = (his, None, None, None, None, 'trunk')
for S, x, s in (('L', 'l', -1), ('R', 'r', 1)):
    q = lambda n, e='head': J(f'{n}.{S}', e)
    pair([f'clavicle.{S}', f'shoulder01.{S}'], 'clavicle_' + x, q('clavicle'), q('upperarm01'), R['clavicle_' + x], R['upperarm_' + x])
    pair([f'upperarm01.{S}', f'upperarm02.{S}'], 'upperarm_' + x, q('upperarm01'), q('lowerarm01'), R['upperarm_' + x], R['lowerarm_' + x], 'arm')
    pair([f'lowerarm01.{S}', f'lowerarm02.{S}'], 'lowerarm_' + x, q('lowerarm01'), q('wrist'), R['lowerarm_' + x], R['hand_' + x], 'arm')
    knuckles = (q('finger2-1') + q('finger3-1') + q('finger4-1')) / 3
    pair([f'wrist.{S}'] + [f'metacarpal{k}.{S}' for k in (1, 2, 3, 4)], 'hand_' + x, q('wrist'), knuckles, R['hand_' + x], (R['index_01_' + x] + R['middle_01_' + x] + R['ring_01_' + x]) / 3, 'hand')
    for k, f in ((1, 'thumb'), (2, 'index'), (3, 'middle'), (4, 'ring'), (5, 'pinky')):
        for n in (1, 2, 3):
            a = R[f'{f}_0{n}_{x}']
            if n < 3:
                b = R[f'{f}_0{n + 1}_{x}']
            else:                                     # the end of a finger goes on in its curl, back towards the palm
                way = a - R[f'{f}_02_{x}']
                way /= np.linalg.norm(way)
                turn = Quaternion((0, 1, 0), rad(s * (45 if f != 'thumb' else 0)))
                b = a + np.array(turn @ Vector(way)) * np.linalg.norm(q(f'finger{k}-3', 'tail') - q(f'finger{k}-3')) * 0.95
            pair([f'finger{k}-{n}.{S}'], f'{f}_0{n}_{x}', q(f'finger{k}-{n}'), q(f'finger{k}-{n}', 'tail'), a, b, 'finger' if f != 'thumb' else 'thumb')
    pair([f'upperleg01.{S}', f'upperleg02.{S}'], 'thigh_' + x, q('upperleg02') + [0, 0, 0.05], q('lowerleg01'), R['thigh_' + x] + [0, 0, 0.02], R['calf_' + x])
    pair([f'lowerleg01.{S}', f'lowerleg02.{S}'], 'calf_' + x, q('lowerleg01'), q('foot'), R['calf_' + x], R['foot_' + x])
    toes = [f'toe{k}-{n}.{S}' for k in range(1, 6) for n in (1, 2, 3) if f'toe{k}-{n}.{S}' in rigged['bones']]
    ball = (q('toe1-1') + q('toe3-1')) / 2
    pair([f'foot.{S}'], 'foot_' + x, q('foot'), ball, R['foot_' + x], R['ball_' + x] + [s * 0.012, -0.012, 0.012], 'foot')
    pair(toes, 'ball_' + x, ball, (q('toe1-2', 'tail') + q('toe3-3', 'tail')) / 2, R['ball_' + x] + [s * 0.012, -0.012, 0.012], R['ball_' + x] + [s * 0.018, 0.060, 0.004], 'foot')


def frame(way, side):
    z = way / np.linalg.norm(way)
    x = side - z * (side @ z)
    x /= np.linalg.norm(x)
    return np.stack([x, np.cross(z, x), z], 1)


def moved(our):
    """How a place goes from him to us with this bone: turned, stretched along it, and a little across"""
    his, a0, a1, b0, b1, kind = CHAIN[our]
    s = -1 if our.endswith('_l') else 1
    x = our[-1]
    S = 'L' if s < 0 else 'R'
    front = np.array([0, 1.0, 0])
    if kind in ('arm', 'hand', 'finger', 'thumb'):
        # the back of his hand looks up afterwards, as that of ours; along the arm it turns little by little
        across = J(f'finger2-1.{S}') - J(f'finger5-1.{S}')
        across /= np.linalg.norm(across)
        elbow = np.cross(J(f'lowerarm01.{S}') - J(f'upperarm01.{S}'), J(f'wrist.{S}') - J(f'lowerarm01.{S}'))
        his_side = across
        if our.startswith('upperarm'):
            his_side = front * 0.9 + np.array([0, 0, 0.35])
        elif our.startswith('lowerarm'):
            his_side = across * 0.55 + (front * 0.9 + np.array([0, 0, 0.35])) * 0.45
        if kind == 'thumb':
            his_side = J(f'finger1-3.{S}', 'tail') * 0 + np.cross(a1 - a0, across)
            our_side = np.cross(b1 - b0, front)
        else:
            our_side = front
    elif kind == 'foot':
        his_side = our_side = np.array([1.0, 0, 0])
    else:
        his_side = our_side = np.array([1.0, 0, 0])
    A, B = frame(a1 - a0, his_side), frame(b1 - b0, our_side)
    long = np.linalg.norm(b1 - b0) / np.linalg.norm(a1 - a0)
    wide = {'thumb': 1.04, 'finger': 1.04, 'hand': 1.03, 'foot': 1.0, 'arm': 1.10}.get(kind, 1.06)
    M = B @ np.diag([wide, wide, long]) @ A.T
    return M, b0 - M @ a0


names = list(CHAIN)
count = len(V)
W = np.zeros((count, len(names)))
for i, n in enumerate(names):
    for bone in CHAIN[n][0]:
        for v, w in weights.get(bone, []):
            W[v, i] += w
# what belongs to the face goes with the head
for bone, all_ in weights.items():
    if not any(bone in CHAIN[n][0] for n in names):
        for v, w in all_:
            W[v, names.index('Head')] += w
E = np.array(sorted({tuple(sorted((f[i][0], f[(i + 1) % len(f)][0]))) for f in faces for i in range(len(f))}))
used = np.unique(E)
W[used] /= np.maximum(1e-9, W[used].sum(1))[:, None]


def spread(X, times, k=0.5):
    many = np.maximum(1, np.bincount(E.ravel(), minlength=count))[:, None]
    for _ in range(times):
        s = np.stack([np.bincount(E[:, 0], X[E[:, 1], c], count) + np.bincount(E[:, 1], X[E[:, 0], c], count) for c in range(X.shape[1])], 1)
        X = X * (1 - k) + s / many * k
    return X


fingers = [i for i, n in enumerate(names) if n.split('_')[0] in ('index', 'middle', 'ring', 'pinky', 'thumb')]
of_fingers = W[:, fingers].sum(1)
soft_ = spread(W, 10)
keep = np.clip(of_fingers * 1.5 + W[:, names.index('Head')] * 0.5, 0, 1)[:, None]
for_shape = W * keep + soft_ * (1 - keep)
P = np.zeros_like(V)
for i, n in enumerate(names):
    P += for_shape[:, i:i + 1] * (upright(V) if n in TRUNK else V @ moved(n)[0].T + moved(n)[1])
# where several bones pull, the shape is made even again, but its middle stays
torn = 1 - (for_shape ** 2).sum(1)
even = spread(P, 4)
k = np.clip(torn * 1.0, 0, 0.5)[:, None] * (1 - np.clip(of_fingers * 0.7, 0, 1))[:, None]
P = P * (1 - k) + even * k

# ---------------------------------------------------------------- one mesh, without what is inside of the head
number = {v: i for i, v in enumerate(used)}
me = bpy.data.meshes.new('body')
me.from_pydata(P[used].tolist(), [], [[number[v] for v, _ in f] for f in faces])
layer = me.uv_layers.new(name='UVMap')
layer.data.foreach_set('uv', np.array([uvs[t] for f in faces for _, t in f], np.float32).ravel())
new = bpy.data.objects.new('body', me)
bpy.context.scene.collection.objects.link(new)
S = W[used]
S = S * 0.4 + spread(W, 3)[used] * 0.6
for i, n in enumerate(names):
    g = new.vertex_groups.new(name=n)
    for v in np.nonzero(S[:, i] > 0.012)[0]:
        g.add([int(v)], float(S[v, i]), 'REPLACE')
bm = bmesh.new()
bm.from_mesh(me)
# lids, teeth and tongue are islands of their own or folds behind the lips: nobody sees them
islands, left = [], set(bm.verts)
while left:
    todo, isle = [left.pop()], []
    while todo:
        v = todo.pop()
        isle.append(v)
        for e in v.link_edges:
            o = e.other_vert(v)
            if o in left:
                left.remove(o)
                todo.append(o)
    islands.append(isle)
islands.sort(key=len, reverse=True)
print('MODEL islands', [len(i) for i in islands][:8])
for isle in islands[1:]:
    bmesh.ops.delete(bm, geom=isle, context='VERTS')
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(me)
bm.free()
me.shade_smooth()
me.materials.append(material('skin'))
rig = ours
bpy.data.objects.remove(other)
new.parent = rig
new.modifiers.new('skeleton', 'ARMATURE').object = rig
eye = J('eye.R')
e = upright(eye)
rig['eye'] = [float(e[0]), float(e[1]), float(e[2]), 0.0135]
print('MODEL eye', [round(float(q), 4) for q in e], 'body', len(me.polygons), 'faces', [round(float(q), 3) for q in P[used].min(0)], [round(float(q), 3) for q in P[used].max(0)])
for o in list(bpy.data.objects):
    if o not in (new, rig):
        bpy.data.objects.remove(o)
bpy.ops.export_scene.gltf(filepath=os.path.join(SOURCE, 'humanBody.glb'), export_format='GLB', export_yup=True, export_vertex_color='NONE', export_animations=False,
                          export_texcoords=True, export_normals=True, export_skins=True, export_def_bones=False, export_extras=True)
