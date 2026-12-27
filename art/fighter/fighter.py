"""The gladiator: the bare body (source/body.glb, see _body.py) with everything it wears, and its shading. At most 14000 triangles, most of them where the camera of the last kill looks.
npm run art -- fighter

One mesh on 22 bones and those of the fingers, looks along +Y (glTF -Z). Helmets are models of their own and sit on the node `head`.
The nodes `hand0` (left) and `hand1` (right) are where a handle lies in the fist, along +Z the blade, along +X the edge.
What `team` colours is what is seen from above: both shoulders, the band around the head, the skirt.
No picture: shadows in the folds, worn edges and dust are colours of the corners, worked out at the end by shade()."""
import os, sys, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *
from mathutils.kdtree import KDTree
import numpy as np

NAME = 'fighter'
MOST = int(os.environ.get('MOST', 14000))
# Colours of corners only darken: these are as bright as the brightest edge
MATERIALS['leather'] = ((0.30, 0.125, 0.060), 0.62, 0.0)
MATERIALS['bronze'] = ((0.86, 0.55, 0.26), 0.33, 1.0)
MATERIALS['skin'] = ((0.60, 0.315, 0.19), 0.55, 0.0)
MATERIALS['hair'] = ((0.075, 0.042, 0.024), 0.80, 0.0)
MATERIALS['cloth'] = ((0.62, 0.52, 0.38), 0.92, 0.0)
MATERIALS['team'] = ((0.50, 0.020, 0.018), 0.70, 0.0)
fresh()
bpy.ops.import_scene.gltf(filepath=os.path.join(ART, 'fighter', 'source', 'body.glb'), bone_heuristic='BLENDER')
rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.find_armature())
for o in list(bpy.data.objects):
    if o not in (rig, body):
        bpy.data.objects.remove(o)
me = body.data
dice = random.Random(7)


def soft(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- the body stands on its soles, not in them
for v in me.vertices:
    if v.co.z < 0.030 and abs(v.co.x) < 0.3:
        v.co.z = 0.008 + (max(v.co.z, -0.013) + 0.013) * (0.022 / 0.043)
names = [g.name for g in body.vertex_groups]


def refresh():
    global skin, tree, near, own
    skin = [v.co.copy() for v in me.vertices]
    tree = BVHTree.FromPolygons(skin, [tuple(p.vertices) for p in me.polygons])
    near = KDTree(len(skin))
    for i, p in enumerate(skin):
        near.insert(p, i)
    near.balance()
    own = [{names[g.group]: g.weight for g in v.groups if g.weight > 0.01} for v in me.vertices]


refresh()


def like_skin(p, without=()):
    """The bones of the skin next to it, so that it goes along"""
    out = {}
    for _, i, d in near.find_n(p, 6):
        for n, w in own[i].items():
            if n not in without:
                out[n] = out.get(n, 0) + w / (d + 0.006)
    total = sum(out.values())
    return {n: w / total for n, w in out.items()}


def far(start, way, most=0.3, other=0.08):
    """How far away from this axis the skin is"""
    hit = tree.ray_cast(start + way * most, -way, most)
    return most - hit[3] if hit[0] else other


def even(r, times=4, closed=True):
    n = len(r)
    for _ in range(times):
        r = [r[i] if not closed and i in (0, n - 1) else max(r[i], (r[i - 1] + r[i] + r[(i + 1) % n]) / 3) for i in range(n)]
    return r


b = Builder()
bones = []                                            # for each corner of b


COUNT = []


def part(name):
    COUNT.append((name, sum(len(f[0]) - 2 for f in b.faces)))


def add(make, weigh):
    first = len(b.verts)
    make()
    for p in b.verts[first:]:
        bones.append(weigh(p) if callable(weigh) else weigh)


def sheet(rows, mat, tint=1.0, closed=True):
    """Cloth or metal over rows of points. mat: one, or one for each gap. tint: a number, or tint(i, j) of each corner."""
    ids = [[b.v(p) for p in r] for r in rows]
    n = len(rows[0])
    for j in range(len(rows) - 1):
        m = mat[j] if isinstance(mat, list) else mat
        for i in range(n if closed else n - 1):
            k = (i + 1) % n
            t = [tint(i, j), tint(k, j), tint(k, j + 1), tint(i, j + 1)] if callable(tint) else tint
            b.f([ids[j][i], ids[j][k], ids[j + 1][k], ids[j + 1][i]], m, t)


def strap(c, normal, zero, first, last, k, wide, thick, mat='leather', tint=0.7, off=0.001, most=0.2, other=0.05, times=2, skew=0.0):
    """A band on the body, around the axis `normal` through c, from one angle to another (degrees from `zero`): rounded, its edges lie on
    the skin. skew: how far it climbs along the axis from its beginning to its end."""
    c, n = Vector(c), Vector(normal).normalized()
    u = Vector(zero)
    u = (u - n * u.dot(n)).normalized()
    w = n.cross(u)
    closed = last - first >= 360
    ways = [(a, u * cos(rad(a)) + w * sin(rad(a))) for a in (first + (last - first) * i / (k if closed else k - 1) for i in range(k))]
    rows = []
    for o, h in ((-0.5, 0), (-0.40, 1), (0.40, 1), (0.5, 0)):
        at = [c + n * (o * wide + skew * ((a - first) / (last - first) - 0.5)) for a, _ in ways]
        r = even([far(p, d, most, other) for p, (_, d) in zip(at, ways)], times, closed)
        rows.append([p + d * (q + off + thick * h) for p, (_, d), q in zip(at, ways, r)])
    sheet(rows, mat, lambda i, j: tint * (0.72 if j in (0, 3) else 1), closed)
    return rows


UP = Vector((0, 0, 1))
MIRROR = ((1, 'r'), (-1, 'l'))

# ---------------------------------------------------------------- around the hip
part('around the hip')
MIDDLE = Vector((0, -0.028, 0))


def waist(z, n, off):
    ways = [Vector((sin(2 * math.pi * i / n), cos(2 * math.pi * i / n), 0)) for i in range(n)]
    c = MIDDLE + Vector((0, 0, z))
    r = even([max(0.125, far(c, w, 0.32)) for w in ways])
    return [c + w * (k + off) for w, k in zip(ways, r)]


hips = lambda p: {'pelvis': 1 - 0.6 * soft(1.03, 1.10, p.z), 'spine_01': 0.6 * soft(1.03, 1.10, p.z)}
N, LOW, HIGH = 30, 0.986, 1.092
rows = [(LOW, 0.012), (LOW + 0.007, 0.021), (LOW + 0.015, 0.016), (HIGH - 0.015, 0.015), (HIGH - 0.007, 0.020), (HIGH + 0.001, 0.014), (HIGH, 0.000)]
add(lambda: sheet([waist(z, N, o) for z, o in rows], 'leather', lambda i, j: (0.4, 0.95, 0.5, 0.5, 0.95, 0.6, 0.3)[j]), hips)
AROUND = 72
rounds = {z: waist(z, AROUND, 0) for z in (LOW + 0.018, 1.045, HIGH - 0.018)}


def on_belt(a, h, off):
    """a: degrees from the front to the right, h: 0 below to 1 above"""
    f = (a / 360 * AROUND) % AROUND
    k, t = int(f), f % 1
    low, mid, high = (r[k % AROUND].lerp(r[(k + 1) % AROUND], t) for r in rounds.values())
    p = low.lerp(mid, h * 2) if h < 0.5 else mid.lerp(high, h * 2 - 1)
    out = Vector((p.x, p.y - MIDDLE.y, 0)).normalized()
    return p + out * off


def open_loft(rings, mat, tint, weigh):
    """A loft without its floor, which lies on something and is never seen"""
    def make():
        first = len(b.faces)
        b.loft(rings, mat, tint)
        floor = first + (len(rings) - 1) * len(rings[0])
        del b.faces[floor:floor + 1]
    add(make, weigh)


def stud(p, way, r, h, weigh, tint=1.0, n=5):
    """The head of a nail: only what sticks out"""
    d = Vector(way).normalized()
    t1 = d.orthogonal().normalized()
    t2 = d.cross(t1)
    round_ = lambda q, k: [p + d * k + (t1 * cos(2 * math.pi * i / n) + t2 * sin(2 * math.pi * i / n)) * q for i in range(n)]
    open_loft([round_(r, -0.002), round_(r * 0.86, h * 0.7), [p + d * h]], 'bronze', [tint * 0.8, tint], weigh)


def plate(a, wide):
    """A bronze plate with a raised rim and a boss in its middle"""
    grid = lambda s, off: [on_belt(a + x * wide * s, 0.5 + y * 0.5 * s, off) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    open_loft([grid(1.0, 0.012), grid(0.95, 0.025), grid(0.74, 0.024), grid(0.64, 0.019), [on_belt(a, 0.5, 0.031)]], 'bronze', [0.5, 1.0, 0.6, 0.95], hips)


for a in (50, 80, 110, 140, 220, 250, 280, 310, 180):
    plate(a, 9.5 if a != 180 else 15)
for a in (65, 95, 125, 156, 204, 235, 265, 295):
    for h in (0.25, 0.75):
        p = on_belt(a, h, 0.015)
        stud(p, p - Vector((0, MIDDLE.y, p.z)), 0.0085, 0.007, hips, 0.95)
front = on_belt(0, 0.5, 0)


def buckle():
    ring = lambda r, d, n=14: [front + Vector((r * cos(2 * math.pi * k / n), d, r * 0.98 * sin(2 * math.pi * k / n))) for k in range(n)]
    open_loft([ring(0.066, 0.004), ring(0.065, 0.026), ring(0.057, 0.031), ring(0.049, 0.022), ring(0.029, 0.024), ring(0.024, 0.035), [front + Vector((0, 0.043, 0))]],
              'bronze', [0.55, 1.0, 0.6, 0.55, 0.7, 1.0], hips)


buckle()
# the leather that holds the buckle
for s in (-1, 1):
    grid = lambda x, off: [on_belt(s * x, h, off) for h in (0.12, 0.5, 0.88)]
    add(lambda: sheet([grid(14, 0.023), grid(34, 0.022), grid(36, 0.014)], 'leather', lambda i, j: 1.0 if i != 1 else 0.75, closed=False), hips)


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


# cloth with folds that are not all alike: some begin at the belt, some only below
PARTS, FOLDS = 72, 18
places = [k + dice.uniform(-0.22, 0.22) for k in range(FOLDS)]
deep = [dice.uniform(0.65, 1.25) for _ in range(FOLDS)]
late = [dice.uniform(0.0, 0.35) for _ in range(FOLDS)]


def fold(i, v):
    """-1 in a valley, 1 on a ridge, and how deep"""
    x = i / PARTS * FOLDS
    k = min(range(FOLDS), key=lambda k: abs((x - places[k] + FOLDS / 2) % FOLDS - FOLDS / 2))
    d = abs((x - places[k] + FOLDS / 2) % FOLDS - FOLDS / 2)
    return cos(min(1, d / 0.5) * math.pi), deep[k] * soft(late[k] - 0.15, 1.0, v)


def cloth(i, v, off=0.0):
    f, d = fold(i, v)
    sway = 0.004 * sin(i / PARTS * 2 * math.pi * 7 + 1.3) * v
    p = skirt(i / PARTS * 48, v, 0.004 * v + 0.0145 * f * d + off)
    return p + Vector((0, 0, sway - 0.006 * f * d * v))


levels = [(0, 0), (0.30, 0), (0.62, 0), (1.0, 0.0), (0.985, -0.007)]
fold_tint = lambda i, j: (0.80 + 0.20 * fold(i % PARTS, levels[j][0])[0]) * (0.7 if j == 4 else 1.0)
add(lambda: sheet([[cloth(i, v, o) for i in range(PARTS)] for v, o in levels], 'team', fold_tint), thighs)
# strips of leather with bronze ends over it: narrow, so that the colour wins
for s in range(12):
    c, long = s * 4 + 2.5 + dice.uniform(-0.12, 0.12), dice.uniform(-0.015, 0.015)
    side = lambda q, v, h: skirt(c + q, v, 0.013 + h + 0.006 * v)
    rows = [[side(q * k, v * (1 + long), h) for q, h in ((-0.74, -0.002), (-0.60, 0.0055), (0.60, 0.0055), (0.74, -0.002))]
            for v, k in ((0, 1), (0.36, 1), (0.735, 1), (0.742, 1.14), (0.89, 1.1), (0.955, 0.25))]
    add(lambda: sheet(rows, ['leather'] * 2 + ['bronze'] * 3, lambda i, j: (0.55, 0.85, 0.85, 0.55)[i] if j < 3 else (0.75, 1, 1, 0.75)[i], closed=False), thighs)
    for v in (0.30, 0.58):
        p = skirt(c, v * (1 + long), 0.018 + 0.006 * v)
        stud(p, (p - MIDDLE) * Vector((1, 1, 0)), 0.0095, 0.0065, thighs, 0.95, 4)

# ---------------------------------------------------------------- shoulders in the colour of the player: right the galerus, left the light one
part('shoulders in the colour of the player: r')
for s, x in MIRROR:
    plates = 3 if s > 0 else 2
    for k in range(plates):
        def shell(u, v, out=0.0):
            a = rad(-112 + 224 * u)
            r = (0.118 - 0.005 * k) * (1 - 0.10 * v * v) + (0.010 if s > 0 else 0.013 + 0.004 * k) + out
            at = Vector((s * (0.150 + 0.050 * k + v * 0.077), -0.070, 1.432 - 0.012 * k))
            return at + Vector((-s * 0.012 * cos(a) * (1 - v), sin(a) * r, cos(a) * r * 1.02))
        m = 13
        prof = [(0, -0.003), (0.40, 0.003), (0.78, -0.001), (0.80, 0.006), (0.97, 0.006), (0.985, -0.005)]
        rows = [[shell(0.5 + (i / (m - 1) - 0.5) * (1 - 0.04 * abs(2 * v - 1)), v, o) for i in range(m)] for v, o in prof]
        # the edges at the front and behind are rolled
        for r in rows:
            for e in (0, -1):
                r[e] = r[e].lerp(Vector((r[e].x, -0.070, 1.43)), 0.05)
        add(lambda: sheet(rows, ['team'] * 2 + ['bronze'] * 3, lambda i, j: (0.6, 1, 0.75, 0.85, 1, 0.5)[j] * (0.75 if i in (0, m - 1) else 1), closed=False),
            {'clavicle_' + x: 0.62 - 0.18 * k, 'upperarm_' + x: 0.38 + 0.18 * k})
        for u in (0.12, 0.31, 0.5, 0.69, 0.88) if not k else ():
            p, q = shell(u, 0.30, 0.002), shell(u, 0.30, 0.02)
            stud(p, q - p, 0.0085, 0.007, {'clavicle_' + x: 0.62 - 0.18 * k, 'upperarm_' + x: 0.38 + 0.18 * k})


# the raised edge of the galerus, which keeps a blade away from the neck
def collar(u, v):
    a = rad(-70 + 140 * u)
    r = 0.122 + 0.050 * v * cos(a * 0.9)
    return Vector((0.158 - 0.020 * v + 0.016 * v * v, -0.070 + sin(a) * (r + 0.004), 1.432 + cos(a) * r * 1.02))


cols = 11
prof = [(0, 0), (0.82, 0), (0.88, 0.005), (1.0, 0.0), (0.88, -0.005), (0.1, -0.004)]
add(lambda: sheet([[collar(i / (cols - 1), v) + Vector((o, 0, 0)) for i in range(cols)] for v, o in prof], ['team'] + ['bronze'] * 3 + ['team'],
                  lambda i, j: (0.7, 0.9, 1, 1, 0.8, 0.5)[j], closed=False), {'clavicle_r': 0.72, 'upperarm_r': 0.28})

# ---------------------------------------------------------------- the right arm: scales of leather and bronze above, a bracer below
part('the right arm: scales of leather and bro')
ARM = lambda x, s=1: Vector((s * x, -0.072, 1.452))


def sleeve(x, off, side=1, n=12, times=3):
    c = ARM(x, side)
    ways = [Vector((0, cos(2 * math.pi * i / n), sin(2 * math.pi * i / n))) for i in range(n)]
    r = even([min(0.09, far(c, w, 0.12, 0.05)) for w in ways], times)
    return [c + w * (k + off) for w, k in zip(ways, r)]


def arm(x):
    def weigh(p):
        k = soft(0.425, 0.505, abs(p.x))
        return {'upperarm_' + x: 1 - k, 'lowerarm_' + x: k}
    return weigh


bands = [0.298, 0.350, 0.402, 0.454, 0.506, 0.558, 0.610, 0.660]
for i in range(len(bands) - 1):
    u, v = bands[i], bands[i + 1]
    metal = i % 2 == 0
    # each one ends over the next, so that they lie like scales
    add(lambda: sheet([sleeve(u, 0.007), sleeve(v - 0.004, 0.0165), sleeve(v + 0.003, 0.0155), sleeve(v + 0.004, 0.005)],
                      'bronze' if metal else 'leather', lambda k, j: (0.55, 0.85, 1.0, 0.4)[j]), arm('r'))
# ---------------------------------------------------------------- the left forearm: linen wound around it, and two thongs
part('the left forearm: linen wound around it,')
TURNS, STEP = 7, 10
n = TURNS * STEP + 1


def wound(t, across, off):
    """t: turns so far"""
    a = 2 * math.pi * t
    c = ARM(0.528 + 0.0215 * t + across + 0.002 * sin(t * 9.1), -1)
    w = Vector((0, cos(a), sin(a)))
    return c + w * (min(0.075, far(c, w, 0.12, 0.05)) + off + 0.0012 * sin(t * 23))


rows = [[wound(i / STEP, d, o) for i in range(n)] for d, o in ((-0.002, 0.0045), (0.003, 0.0095), (0.0225, 0.0070))]
add(lambda: sheet(rows, 'cloth', lambda i, j: (0.5, 1, 0.7)[j] * (0.90 + 0.10 * sin(i * 1.7)), closed=False), arm('l'))
for x0 in (0.556, 0.655):
    add(lambda: strap(ARM(x0, -1), (1, 0, 0), (0, 1, 0), 0, 360, 14, 0.013, 0.007, tint=0.75, off=0.0075, most=0.12), arm('l'))
# a strip over the back of the hand and through the palm
for s, x in MIRROR:
    add(lambda: strap((s * 0.727, -0.058, 1.449), (1, 0, 0), (0, 1, 0), 0, 360, 14, 0.026, 0.0035, 'cloth' if s < 0 else 'leather', 0.95 if s < 0 else 0.6, off=0.001, most=0.075), {'hand_' + x: 0.85, 'lowerarm_' + x: 0.15})

# ---------------------------------------------------------------- a strap across the chest that holds the galerus
part('a strap across the chest that holds the ')
n1 = Vector((-0.62, 0, 0.78))
at = Vector((0.03, -0.03, 1.33))
add(lambda: strap(at, n1, (0.78, 0, 0.62), 0, 360, 30, 0.050, 0.006, tint=0.72, off=0.002, most=0.4, other=0.2), like_skin)
u, w = Vector((0.78, 0, 0.62)).normalized(), Vector((0, 1, 0))


def on_chest(a, off, up=0.0):
    c, d = at + n1.normalized() * up, u * cos(rad(a)) + w * sin(rad(a))
    return c + d * (far(c, d, 0.4, 0.2) + off), d


for a in (62, 74, 122, 134, 146):
    p, d = on_chest(a, 0.008)
    stud(p, d, 0.0085, 0.007, like_skin, 0.95)


def ring():
    p, d = on_chest(97, 0.007)
    t1 = d.orthogonal().normalized()
    t2 = d.cross(t1)
    r = lambda q, h, n=10: [p + d * h + (t1 * cos(2 * math.pi * k / n) + t2 * sin(2 * math.pi * k / n)) * q for k in range(n)]
    open_loft([r(0.036, -0.002), r(0.034, 0.011), r(0.022, 0.005), r(0.012, 0.012), [p + d * 0.014]], 'bronze', [0.8, 0.75, 0.75, 1.0], lambda p: like_skin(on_chest(97, 0)[0]))


ring()

# ---------------------------------------------------------------- greaves with a ridge and a rolled rim
part('greaves with a ridge and a rolled rim')
for s, x in MIRROR:
    C = lambda z: Vector((s * 0.116, -0.080 + 0.012 * soft(0.3, 0.5, z), z))
    n, edge = 13, 1.62

    def leg(z, off, wide=1.0, ridge=1.0):
        c = C(z)
        angles = [edge * wide * (2 * i / (n - 1) - 1) for i in range(n)]
        ways = [Vector((sin(a), cos(a), 0)) for a in angles]
        r = even([min(0.11, far(c, w, 0.125, 0.05)) for w in ways], 3, False)
        return [c + w * (k + off + ridge * (0.0075 * math.exp(-(a / 0.20) ** 2) - 0.0025 * math.exp(-((abs(a) - 0.55) / 0.22) ** 2)))
                for a, w, k in zip(angles, ways, r)]

    prof = [(0.150, 0.004, 0.86, 0), (0.149, 0.017, 0.87, 0), (0.166, 0.012, 0.89, 1), (0.250, 0.010, 0.98, 1), (0.350, 0.010, 1, 1), (0.440, 0.011, 0.90, 1),
            (0.482, 0.017, 0.78, 0.7), (0.490, 0.025, 0.76, 0.4), (0.503, 0.022, 0.74, 0.2), (0.503, 0.010, 0.74, 0)]
    rows = [leg(z, o, w, r) for z, o, w, r in prof]
    for r in rows[1:-2]:                              # the sides are rolled as well
        for e, k in ((0, 1), (-1, -2)):
            out = (r[k] - C(r[k].z)).normalized()
            r[k] = r[k] + out * 0.005
            r[e] = r[e] - out * 0.006
    look = lambda i, j: min(1, (0.5, 1.0, 0.80, 0.94, 0.96, 0.90, 0.88, 1.0, 1.0, 0.5)[j] * (1.0 if i not in (0, n - 1) else 0.6) + (0.2 if i in (1, n // 2, n - 2) and 1 < j < 7 else 0))
    add(lambda: sheet(rows, 'bronze', look, closed=False), lambda p: {'calf_' + x: 1})
    # a boss below the knee
    c = C(0.445)
    p = c + Vector((0, far(c, Vector((0, 1, 0)), 0.125) + 0.013, 0))
    disc = lambda r, h, m=8: [p + Vector((r * cos(2 * math.pi * k / m), h - 0.20 * abs(r * cos(2 * math.pi * k / m)), r * sin(2 * math.pi * k / m))) for k in range(m)]
    open_loft([disc(0.026, -0.004), disc(0.023, 0.009), disc(0.014, 0.005), [p + Vector((0, 0.013, 0))]], 'bronze', [0.9, 0.7, 1.0], {'calf_' + x: 1})
    # linen under it, seen at its upper edge
    pad = lambda z, o: leg(z, o, 0.80, 0)
    add(lambda: sheet([pad(0.494, 0.014), pad(0.515, 0.014), pad(0.513, 0.002)], 'cloth', lambda i, j: (0.6, 1, 0.6)[j] * (0.82 if i % 2 else 1), closed=False), {'calf_' + x: 1})
    # straps around the calf hold it
    for z, wide in ((0.215, 0.019), (0.400, 0.022)):
        add(lambda: strap(C(z), (0, 0, 1), (0, -1, 0), -100, 100, 9, wide, 0.0055, tint=0.62, most=0.115), {'calf_' + x: 1})
        q = C(z) + Vector((s * 0.55, -0.83, 0)).normalized() * 1
        d = (q - C(z)).normalized()
        q = C(z) + d * (far(C(z), d, 0.115) + 0.007)
        stud(q, d, 0.011, 0.006, {'calf_' + x: 1})

    # -------------------------------------------------------- sandals: a sole of two layers, a heel, straps that leave the toes free
    P = [p for p in skin if p.z < 0.040 and p.x * s > 0]
    ys = [0.150 - 0.306 * i / 13 for i in range(14)]
    side = []
    for y in ys:
        q = [p.x for p in P if abs(p.y - y) < 0.016] or None
        side.append((min(q), max(q)) if q else None)
    known = [e for e in side if e]
    side = [e or (known[0] if i < 3 else known[-1]) for i, e in enumerate(side)]
    for _ in range(2):
        side = [side[i] if i in (0, 13) else tuple((side[i - 1][k] + 2 * side[i][k] + side[i + 1][k]) / 4 for k in (0, 1)) for i in range(14)]
    tip = lambda e, k: ((e[0] + e[1]) / 2 + (e[0] - e[1]) / 2 * k, (e[0] + e[1]) / 2 - (e[0] - e[1]) / 2 * k)
    side[0], side[13] = tip(side[1], 0.55), tip(side[12], 0.55)
    outline = [(e[0], y) for e, y in zip(side, ys)] + [(e[1], y) for e, y in reversed(list(zip(side, ys)))]
    mid = (sum(p[0] for p in outline) / 28, -0.003)
    grown = lambda d, z: [(u + (d if u > (side[min(13, max(0, int((0.150 - v) / 0.306 * 13 + 0.5)))][0] + side[min(13, max(0, int((0.150 - v) / 0.306 * 13 + 0.5)))][1]) / 2 else -d), v + (d if v > 0.12 else -d if v < -0.13 else 0), z) for u, v in outline]
    foot = lambda p: {'foot_' + x: 1 - soft(0.03, 0.09, p.y), 'ball_' + x: soft(0.03, 0.09, p.y)}
    add(lambda: b.loft([grown(0.004, -0.009), grown(0.007, -0.002), grown(0.0045, 0.000), grown(0.006, 0.008), grown(0.002, 0.010)], 'leather',
                       [0.40, 0.3, 0.60, 0.5]), foot)
    on = lambda p: like_skin(p)
    FOOT = lambda y: Vector((s * (0.128 + 0.05 * (y + 0.04) * (0.25 if y > 0 else 0)), y, 0.006))
    # across the foot, the first one behind the toes
    for y, lean, wide in ((0.074, 0.10, 0.017), (0.046, 0.05, 0.015), (0.018, -0.10, 0.015), (-0.012, -0.30, 0.016)):
        add(lambda: strap(FOOT(y), (0, 1, lean), (s, 0, 0), 180 if s > 0 else 0, 360 if s > 0 else 180, 10, wide, 0.0055, tint=0.50, most=0.13, other=0.045), on)
    # along it, from the first strap up to the shin
    add(lambda: strap((s * 0.124, -0.075, 0.000), (1, 0, 0), (0, 1, 0), 13, 62, 9, 0.017, 0.009, tint=0.56, off=0.001, most=0.2, other=0.06), on)
    # around the heel
    H = lambda z: Vector((s * 0.122, -0.078, z))
    around = [rad(180 + 118 * (2 * i / 10 - 1)) for i in range(11)]

    def heel(z, off, shorter=1.0):
        out = []
        for a in around:
            a = math.pi + (a - math.pi) * shorter
            w = Vector((sin(a), cos(a), 0))
            out.append(H(z) + w * (far(H(z), w, 0.11, 0.05) + off))
        return out
    add(lambda: sheet([heel(0.004, 0.005), heel(0.044, 0.0055, 0.9), heel(0.060, 0.0075, 0.8), heel(0.064, 0.000, 0.78)], 'leather', lambda i, j: (0.45, 0.65, 1, 0.5)[j], closed=False), on)
    # around the ankle, and crossed above it
    for z, lean, wide, skew in ((0.090, 0.24, 0.017, 0), (0.122, -0.08, 0.017, 0)):
        add(lambda: strap(H(z), (0, lean, 1), (0, 1, 0), 0, 360, 12, wide, 0.0055, tint=0.50, most=0.105), on)
    q = H(0.112) + Vector((s, 0.25, 0)).normalized() * (far(H(0.112), Vector((s, 0.25, 0)).normalized(), 0.105) + 0.006)
    stud(q, (s, 0.25, 0), 0.010, 0.006, on)

# ---------------------------------------------------------------- the band around the head, wide enough to be seen from above, knotted behind
part('the band around the head, wide enough to')
HEAD = {'Head': 1}
c0 = Vector((0, 0.005, 1.70))


def crown(z, off, tilt=0.10, n=20):
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        w = Vector((sin(a), cos(a), 0))
        out.append((c0 + Vector((0, 0, z + tilt * w.y * 0.1)), w))
    r = even([far(c, w, 0.2, 0.09) for c, w in out], 3)
    return [c + w * (k + off + 0.0015 * sin(i * 2.4)) for i, ((c, w), k) in enumerate(zip(out, r))]


add(lambda: sheet([crown(0.036, 0.001), crown(0.0395, 0.0075), crown(0.046, 0.0108), crown(0.056, 0.0114), crown(0.0635, 0.0082), crown(0.068, 0.000)], 'team',
                  lambda i, j: (0.6, 0.84, 1.0, 1.0, 0.86, 0.66)[j]), HEAD)
knot = min(crown(0.052, 0.012), key=lambda p: p.y)
add(lambda: b.loft([[knot + Vector((x, 0.004 - 0.016 * h, 0)) + Vector((r * cos(a), 0, r * 0.8 * sin(a))) for a in (2 * math.pi * k / 8 for k in range(8))] for x, h, r in ((0, 0, 0.018), (0, 0.6, 0.017), (0, 1.1, 0.009))], 'team', [0.8, 1.0]), HEAD)
for s in (-1, 1):
    def tail():
        rows = [[knot + Vector((s * (0.008 + 0.034 * v) + w * (0.013 + 0.015 * v), -0.004 - 0.075 * v ** 0.7 - (0.006 if w == 0 else 0), 0.004 - 0.115 * v * v)) for w in (-1, 0, 1)] for v in (0, 0.33, 0.67, 1)]
        sheet(rows, 'team', lambda i, j: (0.7, 0.9, 1.0, 1.0)[j] * (1 if i == 1 else 0.82), closed=False)
    add(tail, HEAD)


# ---------------------------------------------------------------- eyes
part('eyes')
def eye(s):
    c, r = Vector((s * EYE.x, EYE.y, EYE.z)), EYE_R
    rings = []
    look = Vector((0, 1, -0.03)).normalized()
    t1 = Vector((1, 0, 0))
    t2 = look.cross(t1)
    for deg in (70, 31, 27, 13):
        q, h = r * sin(rad(deg)), r * cos(rad(deg))
        rings.append([c + look * h + (t1 * cos(2 * math.pi * k / 9) + t2 * sin(2 * math.pi * k / 9)) * q for k in range(9)])
    b.loft(rings + [[c + look * r]], 'cloth', [0.62, 0.20, 0.16, 0.03])


EYE, EYE_R = Vector((0.0338, 0.0656, 1.6985)), 0.0150
for s in (-1, 1):
    add(lambda: eye(s), HEAD)

part('end')
print('MODEL parts', [(n, COUNT[i + 1][1] - k) for i, (n, k) in enumerate(COUNT[:-1])])
def brow(s):
    """Hair on the skin, thicker in the middle"""
    rows = []
    for x, z, h in ((0.013, 1.7125, 0.0030), (0.026, 1.7165, 0.0046), (0.040, 1.7185, 0.0040), (0.054, 1.7135, 0.0012)):
        row = []
        for k, o in ((-1, -0.0006), (0, 0.0030), (1, -0.0006)):
            hit = tree.ray_cast(Vector((s * x, 0.3, z + k * h)), Vector((0, -1, 0)), 0.4)[0]
            row.append(hit + Vector((0, o, 0)))
        rows.append(row)
    sheet(rows, 'hair', 0.8, closed=False)


for s in (-1, 1):
    add(lambda: brow(s), HEAD)

gear = b.build('gear', sharp=44)
for i, w in enumerate(bones):
    # at most four, and together they are one
    w = dict(sorted(w.items(), key=lambda k: -k[1])[:4])
    total = sum(w.values())
    for n, k in w.items():
        if k / total > 0.001:
            (gear.vertex_groups.get(n) or gear.vertex_groups.new(name=n)).add([i], k / total, 'REPLACE')

# ---------------------------------------------------------------- the skin: hair, and it gives way under belt, skirt and what is tight
for m in ('hair', 'cloth'):
    me.materials.append(material(m))
me.materials[0] = material('skin')
# The mesh is cut where hair and shorts end, so that their edges are straight
HAIR, NAPE, EARS, SHORTS = 1.749, 1.652, -0.030, 0.800
grid_ = bmesh.new()
grid_.from_mesh(me)
for at_, way_, here in (((0, 0, HAIR), (0, 0, 1), lambda c: c.z > 1.6), ((0, 0, NAPE), (0, 0, 1), lambda c: c.z > 1.6 and c.y < 0 and abs(c.x) < 0.12),
                        ((0, EARS, 0), (0, 1, 0), lambda c: c.z > NAPE - 0.01 and abs(c.x) < 0.12), ((0, 0, SHORTS), (0, 0, 1), lambda c: c.z < 1.0 and abs(c.x) < 0.27)):
    faces = [f for f in grid_.faces if here(f.calc_center_median())]
    bmesh.ops.bisect_plane(grid_, geom=faces + list({e for f in faces for e in f.edges}) + list({v for f in faces for v in f.verts}), dist=1e-4, plane_co=at_, plane_no=way_)
bmesh.ops.triangulate(grid_, faces=[f for f in grid_.faces if len(f.verts) > 3])
grid_.to_mesh(me)
grid_.free()
refresh()
for p in me.polygons:
    c = p.center
    if own[p.vertices[0]].get('Head', 0) > 0.5 and (c.z > HAIR or c.y < EARS and c.z > NAPE):
        p.material_index = 1
    elif SHORTS < c.z < 1.02 and abs(c.x) < 0.25:
        p.material_index = 2
normals = [v.normal.copy() for v in me.vertices]
for v, n in zip(me.vertices, normals):
    x, y, z = v.co
    if abs(x) < 0.26 and 0.72 < z < 1.09:
        k = soft(0.72, 0.84, z) * (1 - soft(1.05, 1.09, z))
        n = n.copy()
        n.z *= 0.2
        v.co -= n * 0.026 * k
    if 0.305 < x < 0.655 and z > 1.2:                 # under the scales
        v.co -= n * 0.004
    if -0.68 < x < -0.535 and z > 1.2:
        v.co -= n * 0.003
    if 0.16 < z < 0.49 and y > -0.06 and abs(x) < 0.3:
        v.co -= n * 0.004
# Fewer triangles, part by part: the face keeps most of its own, whatever is covered nearly nothing
def part_of(c, w):
    """Which part a triangle belongs to, by its middle and its strongest bone"""
    x, y, z = c
    if w.split('_')[0] in ('index', 'middle', 'ring', 'pinky', 'thumb'): return 'fingers'
    if w == 'Head' and z > HAIR: return 'top'
    if w == 'Head': return 'face' if y > 0.0 else 'ears'
    if w[:4] in ('foot', 'ball') and z < 0.10: return 'feet'
    if w[:4] == 'hand': return 'hands'
    if abs(x) < 0.26 and SHORTS < z < 1.07 or 0.315 < x < 0.645 and z > 1.2 or -0.67 < x < -0.545 and z > 1.2 or 0.17 < z < 0.48 and y > -0.05 and abs(x) < 0.3: return 'covered'
    return 'rest'


KEEP = {'fingers': 0.40, 'face': 0.74, 'ears': 0.42, 'top': 0.40, 'feet': 0.70, 'hands': 0.62, 'covered': 0.12, 'rest': 0.525}
bpy.context.view_layer.objects.active = body
for name, keep in KEEP.items():
    names = [g.name for g in body.vertex_groups]
    strongest = [names[max(v.groups, key=lambda g: g.weight).group] for v in me.vertices]
    mine = [p for p in me.polygons if part_of(p.center, strongest[p.vertices[0]]) == name]
    inside = {v for p in mine for v in p.vertices}
    made_of = {}
    for p in me.polygons:                             # corners that others use as well stay, and those where hair or shorts end
        if part_of(p.center, strongest[p.vertices[0]]) != name:
            inside -= set(p.vertices)
        for v in p.vertices:
            made_of.setdefault(v, set()).add(p.material_index)
    inside -= {v for v, m in made_of.items() if len(m) > 1}
    group = body.vertex_groups.new(name='fewer')
    group.add(list(inside), 1.0, 'REPLACE')
    m = body.modifiers.new('fewer', 'DECIMATE')
    m.vertex_group = 'fewer'
    whole = len(me.polygons)
    m.ratio = max(0.01, 1 - (1 - keep) * len(mine) / whole)
    bpy.ops.object.modifier_move_to_index(modifier='fewer', index=0)
    bpy.ops.object.modifier_apply(modifier='fewer')
    body.vertex_groups.remove(body.vertex_groups['fewer'])
    print('MODEL', name, len(mine), 'less', whole - len(me.polygons))
me = body.data

for ob in (gear, body):
    layer = ob.data.color_attributes[0]
    layer.name = 'Color'
    if layer.data_type != 'FLOAT_COLOR' or layer.domain != 'CORNER':
        ob.data.color_attributes.active_color = layer
        bpy.context.view_layer.objects.active = ob
        bpy.ops.geometry.color_attribute_convert(domain='CORNER', data_type='FLOAT_COLOR')
print('MODEL gear', sum(len(p.vertices) - 2 for p in gear.data.polygons), 'body', sum(len(p.vertices) - 2 for p in body.data.polygons))
bpy.ops.object.select_all(action='DESELECT')
gear.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
body.name = body.data.name = NAME
me = body.data


# ---------------------------------------------------------------- light and shadow as colours of the corners
def shade():
    kinds = [m.name for m in me.materials]
    P = [v.co.copy() for v in me.vertices]
    F = [tuple(p.vertices) for p in me.polygons]
    whole = BVHTree.FromPolygons(P + [Vector(q) for q in ((-3, -3, -0.012), (3, -3, -0.012), (3, 3, -0.012), (-3, 3, -0.012))], F + [(len(P), len(P) + 1, len(P) + 2, len(P) + 3)])
    ways = []
    for i in range(44):                               # evenly over the half of the sky, more in the middle
        z = math.sqrt(1 - (i + 0.5) / 44)
        r, a = math.sqrt(1 - z * z), i * 2.39996
        ways.append((r * cos(a), r * sin(a), z))
    # read once and written once: Blender works the normals out anew after each change
    layer = me.color_attributes['Color'].data
    colours, turned, corner = np.empty(len(layer) * 4, np.float32), np.empty(len(layer) * 3, np.float32), np.empty(len(layer), np.int32)
    layer.foreach_get('color', colours)
    me.corner_normals.foreach_get('vector', turned)
    me.loops.foreach_get('vertex_index', corner)
    colours, turned = colours.reshape(-1, 4), turned.reshape(-1, 3)
    known = {}

    def open_sky(v, n):
        key = (v, round(n.x, 1), round(n.y, 1), round(n.z, 1))
        if key not in known:
            t = n.orthogonal().normalized()
            u = n.cross(t)
            at, free = P[v] + n * 0.0022, 0.0
            for x, y, z in ways:
                hit = whole.ray_cast(at, t * x + u * y + n * z, 0.30)
                free += 1 if hit[0] is None else 0.75 * min(1, hit[3] / 0.30)
            known[key] = free / len(ways)
        return known[key]

    joints = [(Vector((s * 0.114, 0.03, 0.55)), 0.05) for s in (-1, 1)] + [(Vector((s * 0.463, -0.13, 1.45)), 0.045) for s in (-1, 1)] \
        + [(Vector((s * 0.835, -0.05, 1.445)), 0.035) for s in (-1, 1)] + [(Vector((0, 0.135, 1.655)), 0.014)] + [(Vector((s * 0.08, 0.0, 1.67)), 0.03) for s in (-1, 1)]
    for p in me.polygons:
        kind = kinds[p.material_index]
        for l in p.loop_indices:
            v = int(corner[l])
            c, q = colours[l].copy(), P[v]
            k = open_sky(v, Vector(turned[l].tolist()).normalized())
            dark = {'skin': 0.30, 'bronze': 0.25, 'team': 0.30}.get(kind, 0.22)
            k = dark + (1 - dark) * soft(0.0, 0.92, k)
            r = g = f = 1.0
            if kind == 'skin':
                # blood under the skin of the joints, shade of a beard, brows, lips
                for at, wide in joints:
                    red = 0.30 * math.exp(-((q - at).length / wide) ** 2)
                    g, f = g * (1 - red * 0.55), f * (1 - red * 0.6)
                if q.z > 1.50 and abs(q.x) < 0.10:
                    beard = soft(1.655, 1.630, q.z) * soft(1.555, 1.590, q.z) * soft(-0.005, 0.035, q.y) if abs(q.x) > 0.022 or q.z < 1.622 or q.z > 1.645 else 0
                    r, g, f = r * (1 - 0.42 * beard), g * (1 - 0.36 * beard), f * (1 - 0.28 * beard)
                    brow = math.exp(-((q.z - 1.7165 + 0.25 * max(0, abs(q.x) - 0.042)) / 0.0055) ** 2) * soft(0.008, 0.016, abs(q.x)) * soft(0.060, 0.050, abs(q.x)) * soft(0.05, 0.065, q.y)
                    r, g, f = r * (1 - 0.72 * brow), g * (1 - 0.74 * brow), f * (1 - 0.74 * brow)
            if kind == 'skin' and q.z < 0.045 and q.y > 0.082:
                # between the toes
                k *= 1 - 0.55 * soft(0.45, 0.9, abs(turned[l][0]) / (math.hypot(*turned[l]) or 1)) * soft(0.082, 0.095, q.y)
            if kind == 'cloth' and 0.7 < q.z < 1.1:
                r, g, f = 0.20, 0.13, 0.11              # the shorts are dark, or they shine under the skirt
            # sand on whatever is near the ground
            dust = 0.55 * soft(0.30, 0.0, q.z) if kind in ('skin', 'leather', 'cloth') else 0.25 * soft(0.32, 0.05, q.z)
            if kind == 'skin':
                g, f = g * (1 + 0.16 * dust), f * (1 + 0.12 * dust)
                r *= 1 - 0.12 * dust
            elif kind == 'bronze':
                r, g, f = r * (1 - 0.3 * dust), g * (1 - 0.25 * dust), f * (1 - 0.15 * dust)
                # in the corners it has turned green
                old = 1 - soft(0.3, 0.75, k)
                r, g, f = r * (1 - 0.38 * old), g * (1 - 0.12 * old), f * (1 - 0.02 * old)
            elif kind == 'leather':
                g, f = g * (1 + 0.15 * dust), f * (1 + 0.25 * dust)
            colours[l] = [min(1, max(0.02, c[i] * k * t)) for i, t in enumerate((r, g, f))] + [1]
    layer.foreach_set('color', colours.ravel())


t0 = time.time()
shade()
me.color_attributes.active_color = me.color_attributes[0]
total = sum(len(p.vertices) - 2 for p in me.polygons)
print('MODEL', NAME, total, 'triangles', [m.name for m in me.materials], 'shaded in', round(time.time() - t0, 1), 's')
if total > MOST:
    raise SystemExit('WRONG more than %d triangles' % MOST)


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

bpy.ops.export_scene.gltf(filepath=os.environ.get('OUT') or os.path.join(MODELS, NAME + '.glb'), export_format='GLB', export_yup=True, export_vertex_color='ACTIVE',
                          export_all_vertex_colors=False, export_animations=False, export_texcoords=False, export_skins=True,
                          export_def_bones=False, export_cameras=False, export_lights=False)
