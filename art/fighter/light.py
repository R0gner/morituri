"""The first gladiator with 7500 triangles, only in #lab, to be compared and measured: a bare body (source/lightBody.glb, see _lightBody.py) with skirt, belt, arm guard, shoulders, greaves and sandals.
npm run art -- fighter

One mesh on 22 bones, looks along +Y (glTF -Z). Bald with very short hair, helmets are models of their own and sit on the node
`head`. The nodes `hand0` (left) and `hand1` (right) are where a handle lies in the fist, along +Z the blade, along +X the edge.
What `team` colours is what is seen from above: both shoulders, the band around the head, the skirt."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *
from mathutils.kdtree import KDTree

NAME = 'light'
MATERIALS['hair'] = ((0.05, 0.028, 0.016), 0.80, 0.0)
fresh()
bpy.ops.import_scene.gltf(filepath=os.path.join(ART, 'fighter', 'source', 'lightBody.glb'), bone_heuristic='BLENDER')
rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.find_armature())
for o in list(bpy.data.objects):
    if o not in (rig, body):
        bpy.data.objects.remove(o)
me = body.data
skin = [v.co.copy() for v in me.vertices]
tree = BVHTree.FromPolygons(skin, [tuple(p.vertices) for p in me.polygons])
near = KDTree(len(skin))
for i, p in enumerate(skin):
    near.insert(p, i)
near.balance()
names = [g.name for g in body.vertex_groups]
own = [{names[g.group]: g.weight for g in v.groups if g.weight > 0.01} for v in me.vertices]


def soft(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def like_skin(p):
    """The bones of the skin next to it, so that it goes along"""
    out = {}
    for _, i, d in near.find_n(p, 4):
        for n, w in own[i].items():
            out[n] = out.get(n, 0) + w / (d + 0.004)
    total = sum(out.values())
    return {n: w / total for n, w in out.items()}


def far(start, way, most=0.3, other=0.08):
    """How far away from this axis the skin is"""
    hit = tree.ray_cast(start + way * most, -way, most)
    return most - hit[3] if hit[0] else other


def even(r, times=4):
    for _ in range(times):
        r = [max(r[i], (r[i - 1] + r[i] + r[(i + 1) % len(r)]) / 3) for i in range(len(r))]
    return r


b = Builder()
bones = []                                            # for each corner of b


def add(make, weigh):
    first = len(b.verts)
    make()
    for p in b.verts[first:]:
        bones.append(weigh(p) if callable(weigh) else weigh)


def sheet(rows, mat, tint=1.0, closed=True):
    """Open cloth or metal over rows of points"""
    ids = [[b.v(p) for p in r] for r in rows]
    n = len(rows[0])
    for j in range(len(rows) - 1):
        m = mat[j] if isinstance(mat, list) else mat
        for i in range(n if closed else n - 1):
            k = (i + 1) % n
            t = tint(i, j) if callable(tint) else tint
            b.f([ids[j][i], ids[j][k], ids[j + 1][k], ids[j + 1][i]], m, t)


# ---------------------------------------------------------------- around the hip
MIDDLE = Vector((0, -0.028, 0))


def waist(z, n, off):
    ways = [Vector((sin(2 * math.pi * i / n), cos(2 * math.pi * i / n), 0)) for i in range(n)]
    c = MIDDLE + Vector((0, 0, z))
    r = even([max(0.125, far(c, w, 0.32)) for w in ways])
    return [c + w * (k + off) for w, k in zip(ways, r)]


hips = lambda p: {'pelvis': 1 - 0.6 * soft(1.03, 1.10, p.z), 'spine_01': 0.6 * soft(1.03, 1.10, p.z)}
N = 28
add(lambda: sheet([waist(0.995, N, 0.004), waist(1.000, N, 0.020), waist(1.045, N, 0.024), waist(1.090, N, 0.020), waist(1.097, N, 0.004)],
                  'leather', lambda i, j: (0.7, 1.3, 1.3, 0.7)[j]), hips)
front = waist(1.045, N, 0.024)[0]


def buckle():
    ring = lambda r, d: [front + Vector((r * cos(2 * math.pi * k / 10), d, r * sin(2 * math.pi * k / 10))) for k in range(10)]
    b.loft([ring(0.052, -0.012), ring(0.052, 0.006), ring(0.036, 0.016), [front + Vector((0, 0.019, 0))]], 'bronze', [0.6, 0.8, 1.0])


add(buckle, hips)


def thighs(p):
    k = 0.88 * soft(-0.15, 1, (1.0 - p.z) / 0.30)
    s = soft(-0.075, 0.075, p.x)
    return {'pelvis': 1 - k, 'thigh_r': k * s, 'thigh_l': k * (1 - s)}


upper, lower = waist(1.0, 48, 0.010), waist(0.86, 48, 0.0)


def skirt(i, v, off):
    """i goes around in 48 parts, v from the belt (0) to the hem (1)"""
    k = int(math.floor(i)) % 48
    f = i - math.floor(i)
    a = upper[k].lerp(upper[(k + 1) % 48], f) - MIDDLE
    c = lower[k].lerp(lower[(k + 1) % 48], f) - MIDDLE
    a.z = c.z = 0
    r0, r1 = a.length, max(c.length + 0.022, a.length + 0.075)
    return MIDDLE + a.normalized() * (r0 + (r1 - r0) * v ** 0.75 + off) + Vector((0, 0, 1.012 - 0.30 * v))


# folds of cloth in the colour of the player, and leather with bronze ends over it: narrow, so that the colour wins
add(lambda: sheet([[skirt(i, v, (0.007 if i % 4 < 2 else -0.004) * v) for i in range(48)] for v in (0, 0.35, 0.68, 1.0)], 'team',
                  lambda i, j: [(1.0 if i % 4 < 2 else 0.72) * (0.8 + 0.1 * j)] * 4), thighs)
for s in range(12):
    c = s * 4 + 2.5
    add(lambda: sheet([[skirt(c + q, v, 0.015 + (0.004 if q == 0 else 0)) for q in (-0.85, 0, 0.85)] for v in (0, 0.45, 0.72, 0.80, 0.93)],
                      ['leather', 'leather', 'bronze', 'bronze'], lambda i, j: (1.7, 1.9, 0.8, 1.0)[j], closed=False), thighs)

# ---------------------------------------------------------------- shoulders in the colour of the player, on both sides
UP = Vector((0, 0, 1))
for s, x in ((1, 'r'), (-1, 'l')):
    plates = 3 if s > 0 else 2                        # the right one, with the arm guard, is the heavier one
    for k in range(plates):
        def plate(u, v):
            a = rad(-112 + 224 * u)
            r = (0.116 - 0.005 * k) * (1 - 0.08 * v * v) + (0.010 if s > 0 else 0.003)
            at = Vector((s * (0.150 + 0.050 * k + v * 0.075), -0.070, 1.432 - 0.012 * k))
            return at + Vector((-s * 0.012 * cos(a) * (1 - v), sin(a) * r, cos(a) * r * 1.02))
        rows = [[plate(u / 9, v) for u in range(10)] for v in (0, 0.5, 0.92, 1.0)]
        rows[3] = [p.lerp(Vector((p.x, -0.070, 1.43)), 0.10) for p in rows[3]]
        add(lambda: sheet(rows, ['team', 'team', 'bronze'], lambda i, j: (0.82, 1.0, 0.8)[j], closed=False),
            {'clavicle_' + x: 0.62 - 0.18 * k, 'upperarm_' + x: 0.38 + 0.18 * k})

# ---------------------------------------------------------------- arm guard on the right arm, a cuff on the left


def sleeve(x, off, side=1, n=10):
    c = Vector((side * x, -0.072, 1.452))
    ways = [Vector((0, cos(2 * math.pi * i / n), sin(2 * math.pi * i / n))) for i in range(n)]
    r = even([min(0.09, far(c, w, 0.12, 0.05)) for w in ways], 3)
    return [c + w * (k + off) for w, k in zip(ways, r)]


def arm(x):
    def weigh(p):
        k = soft(0.425, 0.505, abs(p.x))
        return {'upperarm_' + x: 1 - k, 'lowerarm_' + x: k}
    return weigh


bands = [0.300, 0.345, 0.390, 0.435, 0.480, 0.525, 0.570, 0.615, 0.660]
for i in range(len(bands) - 1):
    # each one ends over the next, so that they lie like scales
    add(lambda: sheet([sleeve(bands[i], 0.010), sleeve(bands[i + 1] + 0.004, 0.018), sleeve(bands[i + 1] + 0.004, 0.006)],
                      'leather' if i % 2 else 'bronze', lambda k, j: [(0.75, 0.75, 1.0, 1.0), (0.4,) * 4][j]), arm('r'))
add(lambda: sheet([sleeve(0.575, 0.003, -1), sleeve(0.580, 0.012, -1), sleeve(0.662, 0.012, -1), sleeve(0.668, 0.003, -1)], 'leather',
                  lambda i, j: (0.8, 1.5, 0.8)[j]), arm('l'))

# ---------------------------------------------------------------- a strap across the chest that holds the heavy shoulder
n1, across = Vector((-0.62, 0, 0.78)).normalized(), Vector((0.78, 0, 0.62)).normalized()
at = Vector((0.03, -0.03, 1.33))


def strap(w):
    c, k = at + n1 * w, 26
    ways = [across * cos(2 * math.pi * i / k) + Vector((0, 1, 0)) * sin(2 * math.pi * i / k) for i in range(k)]
    return [c + d * (r + 0.009) for d, r in zip(ways, even([far(c, d, 0.4, 0.2) for d in ways], 2))]


add(lambda: sheet([strap(-0.024), strap(0.024)], 'leather', 1.2), like_skin)

# ---------------------------------------------------------------- greaves and sandals
for s, x in ((1, 'r'), (-1, 'l')):
    def leg(z, off, first, last, n):
        c = Vector((s * 0.116, -0.080, z))
        ways = [Vector((sin(a), cos(a), 0)) for a in (first + (last - first) * i / (n - 1) for i in range(n))]
        r = [min(0.11, far(c, w, 0.13, 0.05)) for w in ways]
        for _ in range(3):
            r = [r[i] if i in (0, n - 1) else max(r[i], (r[i - 1] + r[i] + r[i + 1]) / 3) for i in range(n)]
        return [c + w * (k + off) for w, k in zip(ways, r)]
    add(lambda: sheet([leg(z, o, -1.7, 1.7, 9) for z, o in ((0.135, 0.012), (0.23, 0.010), (0.34, 0.010), (0.45, 0.010), (0.50, 0.022))],
                      'bronze', lambda i, j: (0.8, 1.0, 1.0, 0.75)[j], closed=False), {'calf_' + x: 1})
    P = [p for p in skin if p.z < 0.045 and p.x * s > 0]
    ys = [0.135 - 0.28 * i / 6 for i in range(7)]
    edge = []
    for y in ys:
        q = [p.x for p in P if abs(p.y - y) < 0.030] or [s * 0.13]
        edge.append((min(q) - 0.005, max(q) + 0.005))
    outline = [(e[0], y) for e, y in zip(edge, ys)] + [(e[1], y) for e, y in reversed(list(zip(edge, ys)))]
    foot = lambda p: {'foot_' + x: 1 - soft(0.03, 0.09, p.y), 'ball_' + x: soft(0.03, 0.09, p.y)}
    add(lambda: b.loft([[(u, v, z) for u, v in outline] for z in (-0.008, 0.014)], 'leather', 0.9), foot)
    for y in (0.085, 0.030, -0.03):
        def band():
            rows = []
            for dy in (-0.013, 0.013):
                c = Vector((s * 0.13, y + dy, 0.008))
                ways = [Vector((cos(math.pi * i / 7), 0, sin(math.pi * i / 7))) for i in range(8)]
                rows.append([c + w * (far(c, w, 0.2, 0.045) + 0.006) for w in ways])
            sheet(rows, 'leather', 1.3, closed=False)
        add(band, foot)

# ---------------------------------------------------------------- the band around the head, wide enough to be seen from above, knotted behind
HEAD = {'Head': 1}
c0 = Vector((0, 0.005, 1.70))


def crown(z, off, tilt=0.10, n=16):
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        w = Vector((sin(a), cos(a), 0))
        c = c0 + Vector((0, 0, z + tilt * w.y * 0.1))
        out.append((c, w))
    r = even([far(c, w, 0.2, 0.09) for c, w in out], 3)
    return [c + w * (k + off) for (c, w), k in zip(out, r)]


add(lambda: sheet([crown(0.030, 0.004), crown(0.033, 0.017), crown(0.066, 0.018), crown(0.078, 0.002)], 'team', lambda i, j: (0.7, 1.0, 1.0)[j]), HEAD)
knot = min(crown(0.05, 0.016), key=lambda p: p.y)
for s in (-1, 1):
    def tail():
        rows = [[knot + Vector((s * (0.008 + 0.030 * v) + w * (0.014 + 0.014 * v), 0.006 - 0.075 * v ** 0.7, 0.012 - 0.115 * v * v)) for w in (-1, 1)] for v in (0, 0.33, 0.66, 1)]
        sheet(rows, 'team', lambda i, j: (0.75, 0.9, 1.0)[j], closed=False)
    add(tail, HEAD)

gear = b.build('gear', sharp=40)
for i, w in enumerate(bones):
    for n, k in w.items():
        if k > 0.001:
            (gear.vertex_groups.get(n) or gear.vertex_groups.new(name=n)).add([i], k, 'REPLACE')

# ---------------------------------------------------------------- the skin: hair, and it gives way under belt and skirt
me.materials.append(material('hair'))
me.materials[0] = material('skin')
for p in me.polygons:
    c = p.center
    hairy = c.z > 1.712 + max(0, c.y - 0.02) * 0.42 and not (c.y > 0.075 and c.z < 1.765) or (c.z > 1.655 and c.y < -0.035)
    if hairy and len(own[p.vertices[0]]) and own[p.vertices[0]].get('Head', 0) > 0.5:
        p.material_index = 1
for v in me.vertices:
    if abs(v.co.x) < 0.26 and 0.72 < v.co.z < 1.09:
        k = soft(0.72, 0.84, v.co.z) * (1 - soft(1.05, 1.09, v.co.z))
        n = v.normal.copy()
        n.z *= 0.2
        v.co -= n * 0.026 * k

bpy.ops.object.select_all(action='DESELECT')
gear.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = body
# the same kind of colour on both, joined they are one layer
for ob in (gear, body):
    layer = ob.data.color_attributes[0]
    layer.name = 'Color'
    if layer.data_type != 'FLOAT_COLOR' or layer.domain != 'CORNER':
        ob.data.color_attributes.active_color = layer
        bpy.context.view_layer.objects.active = ob
        bpy.ops.geometry.color_attribute_convert(domain='CORNER', data_type='FLOAT_COLOR')
# what is worn under the skirt is the skin in a dark brown: a colour for each corner, so its edge is soft and lies in the shadow of the hem
colors = me.color_attributes[0].data
for loop in me.loops:
    p = me.vertices[loop.vertex_index].co
    if abs(p.x) < 0.26 and 0.74 < p.z < 1.09:
        k, c = soft(0.74, 0.80, p.z), colors[loop.index].color
        colors[loop.index].color = (c[0] * (1 - 0.90 * k), c[1] * (1 - 0.88 * k), c[2] * (1 - 0.86 * k), c[3])
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
body.name = body.data.name = NAME
body.data.color_attributes.active_color = body.data.color_attributes[0]
print('MODEL', NAME, sum(len(p.vertices) - 2 for p in body.data.polygons), 'triangles', [m.name for m in body.data.materials])
if sum(len(p.vertices) - 2 for p in body.data.polygons) > 10000:
    raise SystemExit('WRONG more than 10000 triangles')

# ---------------------------------------------------------------- where things are held


def node(name, bone, m):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.05
    bpy.context.scene.collection.objects.link(e)
    e.parent, e.parent_type, e.parent_bone = rig, 'BONE', bone
    bpy.context.view_layer.update()
    e.matrix_world = m


bpy.context.view_layer.update()
node('head', 'Head', Matrix.Translation((0, 0.006, 1.700)))
for x, s, name in (('l', -1, 'hand0'), ('r', 1, 'hand1')):
    # the arms are stretched out to the sides here, palms down: a handle lies along +Y, its edge away from the wrist
    m = Matrix((Vector((s, 0, 0)), Vector((0, 0, 1)) * s, Vector((0, 1, 0)))).transposed().to_4x4()
    m.translation = (s * 0.794, -0.057, 1.424)
    node(name, 'hand_' + x, m)

bpy.ops.export_scene.gltf(filepath=os.path.join(MODELS, 'versions', 'fighter', NAME + '.glb'), export_format='GLB', export_yup=True, export_vertex_color='ACTIVE',
                          export_all_vertex_colors=False, export_animations=False, export_texcoords=False, export_skins=True,
                          export_def_bones=False, export_cameras=False, export_lights=False)
if os.environ.get('PREVIEW') != '0':
    tint_materials()
    stage(215)
    shoot('fighter-top.png', 400, 40, (0, 0, 8), None, ortho=400 / 90)
    shoot('fighter-close.png', 1000, 24, (1.6, 3.2, 1.9), (0, 0, 0.95), 50)
    shoot('fighter-back.png', 800, 24, (-1.8, -2.9, 2.2), (0, 0, 0.98), 50)
    shoot('fighter-hand.png', 600, 16, (1.3, 0.7, 1.75), (0.6, -0.05, 1.45), 60)
