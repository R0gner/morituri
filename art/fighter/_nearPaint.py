"""The fine sculpture and the pictures of _near.py. Blender bakes what comes from shapes: normals, shade, edges, and where on the body each
pixel is. Everything smaller is worked out here for each pixel from that place, with numpy: the same in every run."""
import os, threading, time
from concurrent.futures import ThreadPoolExecutor
import bpy, math
from math import atan2, cos, pi, radians, sin

import numpy as np
from mathutils import Vector

KINDS = ['skin', 'bronze', 'leather', 'cloth', 'team', 'paint', 'hair', 'eye', 'dark', 'iron', 'wood', 'bone', 'gold', 'board', 'chalk']
GREEDY = 8                                            # pixels around each piece that are filled as well


def soft(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, k):
    k = np.asarray(k)[..., None] if np.ndim(a) and np.shape(a)[-1:] == (3,) or np.ndim(b) == 1 and np.shape(b) == (3,) else k
    return np.asarray(a) * (1 - k) + np.asarray(b) * k


TABLES = {}
HERE = threading.local()


def starts():
    HERE.busy = True


HANDS = ThreadPoolExecutor(4, initializer=starts)


def noise(p, often, seed=0, octaves=1):
    """Smooth chance in space, about -1 to 1. p: (..., 3) or (..., 2) metres, often: how many times in a metre, a number or one for each axis."""
    p = np.asarray(p, np.float32) * np.asarray(often, np.float32)
    if len(p) > 4096 or p.ndim == 3 and p[..., 0].size > 4096:
        rows = p.reshape(-1, p.shape[-1])
        return np.concatenate(list(HANDS.map(lambda q: noise(q, 1, seed, octaves), np.array_split(rows, 4 * (1 + len(rows) // 400000))))).reshape(p.shape[:-1]) if not getattr(HERE, 'busy', False) else calm_noise(p, seed, octaves)
    return calm_noise(p, seed, octaves)


def calm_noise(p, seed, octaves):
    if p.shape[-1] == 2:
        p = np.concatenate([p, np.zeros(p.shape[:-1] + (1,), np.float32)], -1)
    total, weight, out = 0.0, 1.0, 0.0
    for o in range(octaves):
        if seed + o not in TABLES:
            TABLES[seed + o] = np.random.default_rng(seed + o).random((64, 64, 64), np.float32) * 2 - 1
        T = TABLES[seed + o]
        q = p * 2 ** o + 17.3 * (seed + o)
        i = np.floor(q).astype(np.int32)
        f = q - i
        f = f * f * (3 - 2 * f)
        i &= 63
        j = (i + 1) & 63
        g = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    k = (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
                    g = g + k * T[(j if a else i)[..., 0], (j if b else i)[..., 1], (j if c else i)[..., 2]]
        out, total, weight = out + g * weight, total + weight, weight * 0.5
    return out / total * 1.5


# ---------------------------------------------------------------- shape
def arrays(me):
    n = len(me.vertices)
    co, no = np.empty(n * 3, np.float32), np.empty(n * 3, np.float32)
    me.vertices.foreach_get('co', co)
    me.vertices.foreach_get('normal', no)
    e = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get('vertices', e)
    return co.reshape(-1, 3).astype(np.float64), no.reshape(-1, 3).astype(np.float64), e.reshape(-1, 2)


def smoothed(v, e, times):
    n = len(v)
    many = np.bincount(e.ravel(), minlength=n)[:, None]
    for _ in range(times):
        s = np.stack([np.bincount(e[:, 0], v[e[:, 1], k], n) + np.bincount(e[:, 1], v[e[:, 0], k], n) for k in range(v.shape[1])], 1)
        v = v * 0.4 + s / many * 0.6
    return v


def from_normals(me, path):
    """Heights whose slopes are those of a picture of normals"""
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = 'Non-Color'
    w, h = im.size
    px = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[:, :, :3] * 2 - 1
    me.calc_tangents(uvmap=me.uv_layers[0].name)
    L = len(me.loops)
    uv, t, b, at = np.empty(L * 2, np.float32), np.empty(L * 3, np.float32), np.empty(L * 3, np.float32), np.empty(L, np.int32)
    me.uv_layers[0].data.foreach_get('uv', uv)
    me.loops.foreach_get('tangent', t)
    me.loops.foreach_get('bitangent', b)
    me.loops.foreach_get('vertex_index', at)
    uv, t, b = uv.reshape(-1, 2), t.reshape(-1, 3), b.reshape(-1, 3)
    n = px[np.clip((uv[:, 1] % 1 * h).astype(int), 0, h - 1), np.clip((uv[:, 0] % 1 * w).astype(int), 0, w - 1)]
    s = -(t * (n[:, 0] / np.maximum(0.25, n[:, 2]))[:, None] + b * (n[:, 1] / np.maximum(0.25, n[:, 2]))[:, None])
    co, _, e = arrays(me)
    N = len(co)
    many = np.maximum(1, np.bincount(at, minlength=N))
    slope = np.stack([np.bincount(at, s[:, k], N) / many for k in range(3)], 1)
    rise = ((slope[e[:, 0]] + slope[e[:, 1]]) / 2 * (co[e[:, 1]] - co[e[:, 0]])).sum(1)
    I, J = e[:, 0], e[:, 1]

    def much(x):
        d = x[J] - x[I]
        return np.bincount(J, d, N) - np.bincount(I, d, N) + 0.0006 * x
    y = np.bincount(J, rise, N) - np.bincount(I, rise, N)
    x = np.zeros(N)
    r = y.copy()
    p = r.copy()
    rr = r @ r
    for _ in range(500):
        q = much(p)
        a = rr / (p @ q)
        x += a * p
        r -= a * q
        new = r @ r
        if new < 1e-14:
            break
        p, rr = r + p * new / rr, new
    return x


def shares(ob, tests):
    """How much each corner hangs on the bones each of these is true for"""
    yes = np.array([[bool(t(g.name)) for t in tests] for g in ob.vertex_groups], float)
    out = np.zeros((len(ob.data.vertices), len(tests)))
    for i, v in enumerate(ob.data.vertices):
        for g in v.groups:
            out[i] += yes[g.group] * g.weight
    return out.T


def sculpt(high, picture, folder=None):
    me = high.data
    co, no, e = arrays(me)
    high['before'] = co.astype(np.float32).tobytes()
    finger = lambda n: n.split('_')[0] in ('index', 'middle', 'ring', 'pinky', 'thumb')
    t = time.time()
    fingers, hands, head, feet = shares(high, (finger, lambda n: n.startswith('hand'), lambda n: n == 'Head', lambda n: n[:4] in ('foot', 'ball')))
    calm = 1 - 0.75 * fingers - 0.4 * hands - 0.45 * head - 0.3 * feet
    print('MODEL    weights', round(time.time() - t, 1), 's of', len(co))
    if picture:
        # half a minute of work that is the same for each draft
        known = folder and os.path.join(folder, f'heights-{len(co)}.npy')
        up = np.load(known) if known and os.path.exists(known) else from_normals(me, picture)
        if known:
            np.save(known, up)
        up = np.clip(up * 1.35, -0.012, 0.012) * calm
    else:
        up = muscles(co, no, e) * calm
        print('MODEL    muscles', round(time.time() - t, 1), 's')
    me.vertices.foreach_set('co', (co + no * up[:, None]).astype(np.float32).ravel())
    me.update()
    me.shade_smooth()


def follow(low, high):
    """The coarser shape goes where the finer one went. The first corners of the finer one are its own."""
    n = len(low.data.vertices)
    co, _, _ = arrays(high.data)
    before = np.frombuffer(high['before'], np.float32).reshape(-1, 3)
    own, _, _ = arrays(low.data)
    low.data.vertices.foreach_set('co', (own + (co - before)[:n]).astype(np.float32).ravel())
    low.data.update()
    del high['before']


# Where one muscle ends beside the next: x, z in front, once for each side, how deep and how wide in metres
FURROWS = [([(0.001, 1.095), (0.003, 1.17), (0, 1.24), (0.001, 1.30), (0, 1.44)], 0.0022, 0.0075), ([(0.064, 1.09), (0.072, 1.16), (0.074, 1.25)], 0.0030, 0.0110),
           ([(0.004, 1.228), (0.030, 1.219), (0.068, 1.235)], 0.0024, 0.0085), ([(0.004, 1.172), (0.036, 1.164), (0.067, 1.175)], 0.0025, 0.0085), ([(0.004, 1.110), (0.035, 1.108), (0.066, 1.114)], 0.0022, 0.0070),
           ([(0.012, 1.300), (0.055, 1.279), (0.105, 1.281), (0.150, 1.312), (0.178, 1.358)], 0.0034, 0.0085),
           ([(0.088, 1.256), (0.118, 1.262), (0.146, 1.284)], 0.0026, 0.0060), ([(0.086, 1.220), (0.114, 1.226), (0.140, 1.246)], 0.0026, 0.0060), ([(0.084, 1.184), (0.108, 1.190), (0.132, 1.208)], 0.0024, 0.0060),
           ([(0.078, 1.105), (0.104, 1.135), (0.124, 1.170)], 0.0020, 0.0080), ([(0.205, 1.405), (0.228, 1.445), (0.245, 1.492)], 0.0028, 0.0100), ([(0.265, 1.448), (0.33, 1.452), (0.41, 1.456)], 0.0022, 0.0080),
           ([(0.072, 0.86), (0.092, 0.74), (0.100, 0.63)], 0.0040, 0.0120), ([(0.150, 0.80), (0.138, 0.70), (0.130, 0.62)], 0.0036, 0.0110)]


def muscles(co, no, e):
    """For a base without a sculpture: what is there gets deeper (a hardened body has little under its skin), and furrows where muscles meet"""
    much, fine = smoothed(co, e, 60), smoothed(co, e, 4)
    up = np.clip(((fine - much) * no).sum(1) * 0.75, -0.005, 0.005)
    P = np.stack([np.abs(co[:, 0]), co[:, 1], co[:, 2]], -1)[:, None]
    for points, deep, wide in FURROWS:
        d, t = line(P, points)
        d, t = d[:, 0], t[:, 0]
        ends = soft(0, 0.25, t) * soft(1, 0.75, t) * 0.7 + 0.3
        # a furrow, and the muscle rounds itself on both sides
        up += (-np.exp(-(d / wide) ** 2) + 0.55 * np.exp(-((d - 2.6 * wide) / (1.6 * wide)) ** 2)) * deep * ends * soft(0.05, 0.45, no[:, 1]) * (d < 1)
    return smoothed(up[:, None], e, 2)[:, 0]


# ---------------------------------------------------------------- baking
def nodes(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes.clear()
    out = m.node_tree.nodes.new('ShaderNodeOutputMaterial')
    return m, m.node_tree, out


def emits(make):
    m, nt, out = nodes('emits')
    e = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(make(nt), e.inputs[0])
    nt.links.new(e.outputs[0], out.inputs[0])
    return m


def bevelled(nt, radius):
    b = nt.nodes.new('ShaderNodeBevel')
    b.samples = 6
    b.inputs['Radius'].default_value = radius
    return b.outputs[0]


def place(nt):
    g, a = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeVectorMath')
    a.inputs[1].default_value = (4, 4, 4)
    nt.links.new(g.outputs['Position'], a.inputs[0])
    return a.outputs[0]


def metres(nt):
    g, a = nt.nodes.new('ShaderNodeUVMap'), nt.nodes.new('ShaderNodeVectorMath')
    g.uv_map = 'metres'
    a.inputs[1].default_value = (4, 4, 4)
    nt.links.new(g.outputs[0], a.inputs[0])
    return a.outputs[0]


def told(nt):
    a = nt.nodes.new('ShaderNodeAttribute')
    a.attribute_name = 'info'
    return a.outputs['Color']


def edges(nt):
    """Bright where it bends outward, dark in corners: from two roundings of a different size"""
    g, d = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeVectorMath')
    d.operation = 'DOT_PRODUCT'
    nt.links.new(bevelled(nt, 0.0035), d.inputs[0])
    nt.links.new(g.outputs['True Normal'], d.inputs[1])
    return d.outputs['Value']


def shiny(normal=None):
    m, nt, out = nodes('shape')
    p = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(p.outputs[0], out.inputs[0])
    if normal:
        nt.links.new(normal(nt), p.inputs['Normal'])
    return m


def bake(ob, kind, material, size, samples=1, source=None, margin=GREEDY):
    s = bpy.context.scene
    s.render.engine, s.cycles.device, s.cycles.samples = 'CYCLES', 'CPU', samples
    s.cycles.use_denoising = False
    s.render.threads_mode, s.render.threads = 'FIXED', 4
    im = bpy.data.images.new('bake', size, size, alpha=True, float_buffer=True, is_data=True)
    im.generated_color = (0, 0, 0, 0)
    kept = {o: ([x for x in o.data.materials], None) for o in ({ob, source} - {None})}
    index = np.empty(len(ob.data.polygons), np.int32)
    ob.data.polygons.foreach_get('material_index', index)
    target = material if source is None else nodes('target')[0]
    for o, m in ((ob, target), (source, material)) if source else ((ob, target),):
        o.data.materials.clear()
        o.data.materials.append(m)
    t = target.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = im
    target.node_tree.nodes.active = t
    bpy.ops.object.select_all(action='DESELECT')
    if source:
        source.select_set(True)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    ob.data.uv_layers.active = ob.data.uv_layers['UVMap']
    more = dict(use_selected_to_active=True, cage_extrusion=0.006, max_ray_distance=0.016) if source else {}
    bpy.ops.object.bake(type=kind, margin=margin, margin_type='EXTEND', use_clear=False, **more)
    px = np.empty(size * size * 4, np.float32)
    im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    for o, (all_, _) in kept.items():
        o.data.materials.clear()
        for m in all_:
            o.data.materials.append(m)
    ob.data.polygons.foreach_set('material_index', index)
    return px.reshape(size, size, 4)


class Canvas:
    """Everything known about each pixel, and what becomes of it"""

    def __init__(self, P, N, shade):
        self.P, self.N, self.shade = P, N, shade
        du, dv = (np.gradient(P, axis=k) for k in (1, 0))
        self.long = [np.linalg.norm(d, axis=-1) for d in (du, dv)]
        inside = self.inside = np.abs(P).max(-1) < 3.5
        usual = np.median(self.long[0][inside & (self.long[0] > 1e-6)])
        self.steady = inside & np.all([(l > usual * 0.2) & (l < usual * 4) for l in self.long], axis=0)
        self.h = np.zeros(P.shape[:2], np.float32)

    def normals(self):
        """The baked ones with the small shapes on them"""
        s = [np.where(self.steady, np.clip(np.gradient(self.h, axis=k) / np.maximum(l, 1e-6), -0.9, 0.9), 0) for k, l in ((1, self.long[0]), (0, self.long[1]))]
        z = np.maximum(0.15, self.N[..., 2])
        n = np.stack([self.N[..., 0] / z - s[0], self.N[..., 1] / z - s[1], np.ones_like(z)], -1)
        return n / np.linalg.norm(n, axis=-1, keepdims=True)

    def hollow(self):
        """1 in creases, -1 on what stands out, from the baked normals, over a few sizes"""
        out = 0
        for k in (2, 5, 9):
            n = blurred(self.N, k)
            d = np.gradient(n[..., 0], axis=1) + np.gradient(n[..., 1], axis=0)
            out = out - np.where(self.steady, d, 0) * k
        return np.clip(out * 1.1, -1, 1)


def blurred(a, k):
    for axis in (0, 1):
        c = np.cumsum(np.concatenate([np.repeat(np.take(a, [0], axis), k + 1, axis), a, np.repeat(np.take(a, [-1], axis), k, axis)], axis), axis, dtype=np.float64)
        n = a.shape[axis]
        a = ((np.take(c, range(2 * k + 1, n + 2 * k + 1), axis) - np.take(c, range(0, n), axis)) / (2 * k + 1)).astype(np.float32)
    return a


def line(P, points, front=True):
    """How far each pixel is from a line drawn on the front or the back, and how far along it from 0 to 1"""
    q = P[..., [0, 2]]
    best, along, n = np.full(q.shape[:-1], 9.0), np.zeros(q.shape[:-1]), len(points) - 1
    for i, (a, b) in enumerate(zip(points, points[1:])):
        a, b = np.array(a), np.array(b)
        t = np.clip(((q - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
        d = np.linalg.norm(q - a - t[..., None] * (b - a), axis=-1)
        near = d < best
        best, along = np.where(near, d, best), np.where(near, (i + t) / n, along)
    return np.where((P[..., 1] > -0.03) == front, best, 9), along


# x, z on the body while the arms are stretched out, and whether it is the front
SCARS = [([(-0.155, 1.385), (-0.120, 1.350), (-0.075, 1.330)], True, 0.0034), ([(0.060, 1.215), (0.095, 1.190), (0.118, 1.150)], True, 0.0030), ([(-0.300, 1.475), (-0.345, 1.455), (-0.395, 1.462)], True, 0.0028),
         ([(0.10, 0.70), (0.135, 0.655), (0.142, 0.610)], True, 0.0032), ([(-0.10, 1.36), (-0.03, 1.29), (0.06, 1.25), (0.12, 1.17)], False, 0.0040), ([(0.05, 1.42), (0.11, 1.35)], False, 0.0030), ([(-0.13, 0.62), (-0.10, 0.585)], True, 0.0024)]
CUTS = [([(-0.110, 1.265), (-0.075, 1.243), (-0.052, 1.240)], True, 0.0016), ([(-0.365, 1.432), (-0.400, 1.440)], True, 0.0014)]


def cuts(P):
    """Small fresh ones: how deep, what runs down from them, and how much blood in all"""
    for points, front, wide in CUTS:
        d, t = line(P, points, front)
        on = np.exp(-(d / (wide * (0.4 + 0.6 * np.sin(np.pi * np.clip(t, 0.05, 0.95))))) ** 2)
        runs = 0
        for a, long, w in ((0.25, 0.055, 0.0020), (0.55, 0.095, 0.0026), (0.8, 0.035, 0.0017)):
            i = a * (len(points) - 1)
            p, q = np.array(points[int(i)]), np.array(points[int(i) + 1])
            at = p + (q - p) * (i % 1)
            dd, tt = line(P, [tuple(at), (at[0] + 0.004, at[1] - long * 0.6), (at[0] + 0.002, at[1] - long)], front)
            runs = np.maximum(runs, np.exp(-(dd / (w * (0.7 + 0.5 * tt))) ** 4))
        smear = soft(0.030, 0.004, d) * soft(-0.1, 0.5, noise(P, 90, 77, 2)) * 0.55
        yield on, runs, np.clip(np.maximum(np.maximum(on, runs), smear), 0, 1)


def skin(c, bold):
    """bold: C, a stronger one. Returns colour, roughness, metalness. Only where there is a body."""
    size, at, some = c.shade.shape, np.nonzero(c.inside), Some()
    some.P, some.shade, some.h, some.crease, some.face = c.P[at], c.shade[at], np.zeros(len(at[0]), np.float32), c.hollow()[at], c.face
    colour, rough, metal = np.full(size + (3,), 0.3), np.full(size, 0.7), np.zeros(size)
    colour[at], rough[at], metal[at] = body_of(some, bold)
    c.h[at] = some.h
    return colour, rough, metal


def body_of(c, bold):
    P, S = c.P, c.shade
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    ax = np.abs(x)
    arm = soft(0.20, 0.27, ax) * (z > 1.2)
    head = (z > 1.53) & (ax < 0.14)
    broad, spots, fine = noise(P, 7, 1, 3), noise(P, 38, 5, 3), noise(P, 170, 9, 2)
    k = 1 + 0.11 * broad + 0.08 * spots + 0.06 * fine
    colour = np.array([0.425, 0.200, 0.110]) * k[..., None]
    # blood below it: warmer where the skin is thin and at the joints, paler where it stretches over a bone
    red = 0.35 * soft(0.0, 0.9, spots * 0.6 + noise(P, 15, 21, 2) * 0.8)
    for at, wide, much in [((0.114, 0.05, 0.545), 0.06, 0.8), ((0.463, -0.11, 1.445), 0.055, 0.8), ((0.83, -0.05, 1.45), 0.05, 0.9), ((0.0, 0.05, 1.49), 0.09, 0.45), ((0.10, 0.05, 1.37), 0.05, 0.12), ((0.11, 0.1, 0.03), 0.07, 0.6), ((0.08, -0.01, 1.67), 0.035, 0.8)]:
        d = np.linalg.norm(np.stack([ax, y, z], -1) - np.array(at), axis=-1)
        red = red + much * np.exp(-(d / wide) ** 2)
    colour = colour * (1 - np.clip(red, 0, 1.3)[..., None] * np.array([0.03, 0.24, 0.27]))
    # sun: shoulders and forearms have seen more of it
    sun = soft(1.33, 1.50, z) * (1 - head) * 0.5 + soft(0.45, 0.62, ax) * (z > 1.2) * 0.45
    colour = colour * (1 - sun[..., None] * np.array([0.10, 0.17, 0.20]))
    crease = c.crease
    colour = colour * (1 - np.clip(crease, 0, 1)[..., None] * np.array([0.30, 0.42, 0.46]) * (1.25 if bold else 1)) * (1 + np.clip(-crease, 0, 1)[..., None] * np.array([0.13, 0.10, 0.08]))
    c.h += 0.000055 * noise(P, 640, 31) + 0.00007 * noise(P, 310, 33, 2) + 0.00012 * noise(P, 90, 35, 2)
    # veins on forearms, biceps and shins, along the limb
    along = P * np.where((arm > 0.5)[..., None], np.array([9, 34, 34]), np.array([32, 32, 9]))
    v = np.abs(noise(along + noise(P, 20, 41)[..., None] * 0.6, 1, 43))
    vein = np.exp(-(v / 0.055) ** 2) * soft(-0.1, 0.5, noise(P, 9, 47)) * np.maximum(soft(0.30, 0.42, ax) * (z > 1.2) * (ax < 0.74), 0.6 * soft(0.60, 0.50, z) * (z > 0.08))
    c.h += 0.00055 * vein
    colour = colour * (1 - 0.10 * vein[..., None] * np.array([1.0, 0.35, 0.2]))
    rough = 0.56 + 0.07 * noise(P, 60, 51, 2) + 0.05 * fine + 0.10 * np.clip(crease, 0, 1)
    # sweat: it runs over chest, shoulders and belly, and beads
    wet = soft(0.0, 0.8, noise(P * np.array([1, 1, 0.45]), 26, 53, 3) + (0.62 if bold else 0.30)) * soft(0.75, 1.15, z) * (1 - 0.4 * arm)
    rough = rough - wet * (0.23 if bold else 0.16)
    beads = soft(0.52, 0.80, noise(P, 230, 57)) * wet * soft(0.0, 0.5, noise(P, 14, 58))
    c.h += 0.00020 * beads
    rough = rough - 0.10 * beads
    # sand sticks to the legs, the forearms and where somebody has lain
    dust = np.clip(soft(0.62, 0.02, z) * (0.75 + 0.5 * noise(P, 30, 61, 3)) + 0.45 * soft(0.20, 0.8, noise(P, 11, 63, 4)) + 0.25 * soft(0.50, 0.66, ax) * (z > 1.2) * (1 + noise(P, 40, 65, 2)), 0, 1)
    dust = dust * (1 - 0.6 * head) * (0.80 + 0.20 * soft(-0.4, 0.4, crease))
    colour, rough = mix(colour, np.array([0.37, 0.235, 0.140]), dust * 0.62), rough + dust * 0.20
    c.h += 0.00012 * dust * noise(P, 400, 67)
    dirt = soft(0.30, 0.9, noise(P, 17, 71, 4)) * 0.75
    colour = colour * (1 - dirt[..., None] * np.array([0.38, 0.42, 0.44]))
    for points, front, wide in SCARS:
        d, t = line(P, points, front)
        w = wide * (0.45 + 0.55 * np.sin(np.pi * np.clip(t, 0.02, 0.98))) * (1 + 0.25 * noise(P, 160, 73))
        on = np.exp(-(d / w) ** 2)
        seam = np.exp(-(((t * 7) % 1 - 0.5) / 0.10) ** 2) * np.exp(-(d / (wide * 2.6)) ** 4) * (d < 1)
        colour = mix(colour, np.array([0.60, 0.335, 0.245]), np.clip(on * 0.80 + 0.35 * seam, 0, 1))
        colour = colour * (1 - 0.30 * (np.exp(-((d - w * 1.6) / (w * 0.6)) ** 2) * (d < 1))[..., None] * np.array([0.6, 1, 1]))
        c.h += 0.0009 * on + 0.0003 * seam
        rough = rough - 0.10 * on
    # Blood is only painted on C: on A it is a picture of its own, since people may play without it
    for on, runs, blood in cuts(P) if bold else ():
        colour, rough = mix(colour, np.array([0.150, 0.012, 0.008]), blood * 0.92), rough * (1 - blood) + 0.26 * blood
        c.h += 0.0004 * runs - 0.0012 * on
    # hair, brows and a beard of three days: where the face is
    if c.face:
        hair = np.maximum(soft(c.face['hair'], c.face['hair'] + 0.006, z + 0.004 * noise(P, 240, 81)), soft(-0.026, -0.036, y + 0.003 * noise(P, 240, 82)) * soft(1.655, 1.665, z)) * head
        strands = noise(P * np.array([1, 0.35, 0.6]), 420, 83, 2)
        colour = mix(colour, np.array([0.055, 0.030, 0.018]) * (1 + 0.5 * strands)[..., None], hair)
        c.h += 0.0004 * hair * strands
        rough = rough * (1 - hair) + 0.62 * hair
        beard = c.face['beard'](ax, y, z) * head * (0.55 + 0.45 * soft(-0.3, 0.5, noise(P, 520, 85)))
        colour = colour * (1 - beard[..., None] * np.array([0.48, 0.42, 0.36]))
        brow = c.face['brow'](ax, y, z) * head * (0.75 + 0.35 * noise(P * np.array([0.5, 1, 1]), 700, 87))
        colour = mix(colour, np.array([0.050, 0.027, 0.016]), np.clip(brow, 0, 1) * 0.85)
        lip = c.face['lip'](ax, y, z) * head
        colour = colour * (1 - lip[..., None] * np.array([0.12, 0.42, 0.40]))
        rough = rough - 0.12 * lip
    if bold:
        colour = after_the_fight(c, colour, rough, wet)
    toe = soft(0.05, 0.03, z) * soft(0.085, 0.11, y)
    colour = colour * (1 - 0.25 * (toe * soft(0.1, 0.8, crease))[..., None])
    dark = 1 - S
    colour = colour * (1 - dark[..., None] * np.array([0.52, 0.68, 0.72]))
    return np.clip(colour, 0.004, 0.95), np.clip(rough, 0.2, 0.95), np.zeros_like(rough)


def left_by_the_fight(P):
    """How much sand lies where, and how much blood"""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    # sand on one shoulder, a hip, the outside of an arm, both knees
    caked = 0
    for at, wide in (((-0.17, -0.09, 1.40), 0.085), ((0.12, -0.12, 1.20), 0.10), ((-0.36, -0.10, 1.44), 0.07), ((0.115, 0.05, 0.56), 0.085), ((-0.115, 0.05, 0.60), 0.10), ((-0.10, 0.09, 1.14), 0.05)):
        caked = np.maximum(caked, np.exp(-(np.linalg.norm(P - np.array(at), axis=-1) / wide) ** 2))
    caked = soft(0.42, 0.78, caked + 0.34 * noise(P, 42, 201, 4))
    ways = np.exp(-(np.abs(noise(P * np.array([1, 1, 0.12]), 46, 205, 2)) / 0.09) ** 2)
    caked = caked * (1 - 0.75 * ways)
    # thrown there in drops, thin and dried
    drops = 0
    slant = np.stack([x * 0.8 + z * 0.6, y, (z * 0.8 - x * 0.6) * 0.45], -1)
    # one blow, from one side: thick in its middle, single drops around
    near = np.maximum(np.exp(-(((x - 0.10) / 0.10) ** 2 + ((z - 1.36) / 0.09) ** 2)), 0.8 * np.exp(-(((x + 0.40) / 0.09) ** 2))) * (y > -0.09) * (z > 0.95)
    for often, least, seed in ((120, 1.02, 211), (210, 1.06, 213)):
        drops = np.maximum(drops, soft(least, least + 0.05, noise(slant, often, seed) + 0.42 * near) * soft(0.10, 0.35, near))
    return caked, drops


SAND, BLOOD = np.array([0.40, 0.265, 0.160]), np.array([0.130, 0.012, 0.008])


# What a layer is made of. x, z in metres while the arms are stretched out, +x is the arm with the weapon.
#   ('splash', x, z, size, fling)     a wet patch with a torn edge, longer towards fling (degrees, 0: +x, 90: up)
#   ('throw', x, z, x, z, size, n)    a line of n drops from here to there, smaller and longer on the way
#   ('run', x, z, end, size)          down from there to this height
# The first number: from which amount on it is there, 0 to 1 (src/view/worn.ts). Whatever is not named here stays clean.
KILLS = [                                             # of others: one kill about 0.34, two 0.67, three all of it
    (0.08, ('throw', 0.330, 1.462, 0.235, 1.448, 0.0045, 4)),
    (0.20, ('splash', 0.735, 1.425, 0.036, 180)), (0.20, ('throw', 0.690, 1.430, 0.470, 1.452, 0.0095, 7)),
    (0.20, ('splash', 0.100, 1.372, 0.027, 155)), (0.20, ('throw', 0.070, 1.386, -0.105, 1.448, 0.0120, 9)), (0.22, ('run', 0.104, 1.360, 1.225, 0.0044)),
    (0.52, ('splash', 0.070, 1.262, 0.030, 200)), (0.52, ('throw', 0.036, 1.250, -0.135, 1.170, 0.0098, 9)), (0.56, ('run', 0.064, 1.250, 1.120, 0.0042)), (0.58, ('run', 0.086, 1.250, 1.172, 0.0030)),
    (0.54, ('throw', 0.044, 1.625, -0.012, 1.668, 0.0042, 4)), (0.56, ('splash', 0.375, 1.452, 0.024, 190)),
    (0.84, ('splash', -0.072, 1.372, 0.044, 200)), (0.84, ('throw', -0.120, 1.368, -0.330, 1.440, 0.0115, 9)), (0.86, ('run', -0.058, 1.350, 1.150, 0.0048)), (0.88, ('run', -0.086, 1.350, 1.235, 0.0036)),
    (0.86, ('splash', 0.120, 0.700, 0.026, 250)), (0.88, ('run', 0.124, 0.690, 0.560, 0.0036)), (0.86, ('splash', 0.560, 1.436, 0.030, 170)),
]
WOUND = [                                             # one's own: a fist, a blow one survives, the last one
    (0.08, ('splash', 0.021, 1.618, 0.0060, 270)), (0.10, ('run', 0.021, 1.616, 1.588, 0.0020)),
    (0.26, ('splash', -0.108, 1.392, 0.020, 210)), (0.28, ('run', -0.106, 1.385, 1.290, 0.0036)), (0.28, ('throw', -0.130, 1.390, -0.215, 1.432, 0.0065, 5)),
    (0.60, ('splash', 0.012, 1.292, 0.056, 25)), (0.60, ('splash', 0.052, 1.322, 0.030, 40)), (0.60, ('throw', 0.075, 1.335, 0.300, 1.462, 0.0125, 10)),
    (0.62, ('run', -0.012, 1.270, 1.075, 0.0058)), (0.64, ('run', 0.020, 1.265, 1.120, 0.0072)), (0.66, ('run', 0.046, 1.290, 1.165, 0.0042)),
]
BEHIND = [
    (0.08, ('splash', 0.030, 1.560, 0.0060, 270)),
    (0.26, ('splash', 0.105, 1.400, 0.020, 330)), (0.28, ('run', 0.104, 1.392, 1.300, 0.0036)), (0.28, ('throw', 0.128, 1.400, 0.215, 1.436, 0.0065, 5)),
    (0.60, ('splash', -0.030, 1.330, 0.056, 155)), (0.60, ('splash', -0.072, 1.358, 0.028, 140)), (0.60, ('throw', -0.092, 1.370, -0.300, 1.462, 0.0125, 10)),
    (0.62, ('run', -0.040, 1.305, 1.110, 0.0070)), (0.64, ('run', -0.008, 1.300, 1.160, 0.0050)),
]
EDGE = 0.0016                                         # metres from nothing to all of it: where it ends moves only so far


def marks(P, what, front):
    """How early each place gets something, 0: never, 1: at once, and how thick it is there"""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    early, thick = np.zeros(x.shape, np.float32), np.zeros(x.shape, np.float32)
    side = (y > -0.055) if front else (y < 0.0)
    chance = np.random.RandomState(7 if front else 11)
    ragged = 0.55 * noise(P, 95, 261, 2) + 0.45 * noise(P, 220, 263)

    def put(birth, inside, deep):
        """inside: metres from the edge inwards"""
        on = soft(-EDGE / 2, EDGE / 2, inside) * side
        early[...] = np.maximum(early, on * (1 - birth))
        thick[...] = np.maximum(thick, on * soft(0, deep, inside))

    def drop(birth, cx, cz, r, long, turn):
        """An egg, its thin end where it flew to"""
        u, v = (x - cx) * cos(turn) + (z - cz) * sin(turn), (z - cz) * cos(turn) - (x - cx) * sin(turn)
        wide = r * (1 - 0.35 * np.clip(u / (r * long), -1, 1))
        put(birth, (1 - np.sqrt((u / (r * long)) ** 2 + (v / wide) ** 2)) * r, r * 0.8)

    for birth, (kind, *n) in what:
        if kind == 'splash':
            cx, cz, r, turn = n[0], n[1], n[2], radians(n[3])
            u, v = (x - cx) * cos(turn) + (z - cz) * sin(turn), (z - cz) * cos(turn) - (x - cx) * sin(turn)
            way, far = np.arctan2(v, u), np.hypot(np.where(u > 0, u / 1.45, u), v)
            # fingers, most of them where it flew to
            fingers = sum((0.10 + 0.24 * (abs(at) < 0.9)) * h * np.exp(-((np.angle(np.exp(1j * (way - at)))) / w) ** 2) for at, h, w in zip(chance.uniform(-pi, pi, 9) * 0.8, chance.uniform(0.5, 1.6, 9), chance.uniform(0.07, 0.16, 9)))
            put(birth, r * (0.80 + fingers) - far + 0.0032 * ragged * min(1, r / 0.02), r * 0.55)
            for k in range(int(3 + r * 90)):              # few that left it, close by
                way_, out = turn + chance.normal(0, 0.55), r * chance.uniform(1.7, 2.7)
                drop(birth + 0.01, cx + out * cos(way_), cz + out * sin(way_), max(0.0016, r * chance.uniform(0.04, 0.13)), chance.uniform(1.2, 2.4), way_)
        elif kind == 'throw':
            ax, az, bx, bz, r, count = n
            turn = atan2(bz - az, bx - ax)
            for k in range(count):
                t = min(1, (k + 0.45 + chance.uniform(-0.38, 0.38)) / count)
                off = chance.normal(0, 0.0085) * (0.5 + t)
                drop(birth + 0.02 * t, ax + (bx - ax) * t - off * sin(turn), az + (bz - az) * t + off * cos(turn) + 0.012 * sin(pi * t), max(0.0015, r * (1 - 0.80 * t) * chance.uniform(0.45, 1.15)), 1.2 + 1.7 * t, turn + chance.normal(0, 0.12))
        else:
            cx, top, end, r = n
            down, seed = P * np.array([0, 0, 1]), int(cx * 1000) % 97 + 270
            wave = cx + 0.0065 * noise(down, 17, seed, 2)
            wide = r * (0.55 + 0.45 * soft(end, top, z) + 0.28 * noise(down, 60, seed + 1) + 0.65 * np.exp(-((z - end - r) / (r * 1.6)) ** 2))
            below = np.minimum(z - end, 9)
            put(birth, np.minimum(np.minimum(wide - np.abs(x - wave), below), top + 0.01 - z), r)
    return early, thick


THIN, THICK = np.array([0.150, 0.0045, 0.004]), np.array([0.026, 0.0012, 0.0012])


def layers(P):
    """Pictures that lie over A when it happens (src/view/worn.ts). Sand: colour and how much. Blood: colour, and how early it is there: the game draws whatever is above a limit, so its edge is always sharp."""
    x, z = P[..., 0], P[..., 2]
    caked, _ = left_by_the_fight(P)
    dusty = soft(0.50, 0.95, noise(P, 26, 241, 4) * 0.5 + 0.55 * soft(1.0, 0.5, z) + 0.25 * soft(0.45, 0.7, np.abs(x))) * 0.6
    yield 'sand', SAND * (1 + 0.25 * noise(P, 330, 207))[..., None], np.clip(np.maximum(caked * 0.85, dusty), 0, 1)
    for name, what, front in (('blood', KILLS, True), ('wound', WOUND, True), ('behind', BEHIND, False)):
        early, thick = marks(P, what, front)
        yield name, THIN + (THICK - THIN) * soft(0.0, 0.75, thick)[..., None], early


def lay(P, inside, of):
    """of: skin or gear. Into the folder KEPT, for _nearLayers.py"""
    at = np.nonzero(inside)
    for what, q, much in layers(P[at]):
        if of == 'gear' and what == 'sand':
            continue
        im = np.zeros(inside.shape + (4,), np.float32)
        im[..., :3] = SAND if what == 'sand' else THIN
        im[at] = np.concatenate([q, much[..., None]], -1)
        np.save(os.path.join(os.environ['KEPT'], f'A-{what}-{of}.npy'), halved(im).astype(np.float32))


def after_the_fight(c, colour, rough, wet):
    """C: the same man at the end of a round. Darker and wet, sand on whatever has touched the ground, sweat has washed ways through it, and blood that is not all his own."""
    P = c.P
    caked, drops = left_by_the_fight(P)
    colour = colour * np.array([0.84, 0.77, 0.73])
    colour = mix(colour, SAND * (1 + 0.25 * noise(P, 330, 207))[..., None], caked * 0.80)
    rough[...] = rough + caked * 0.30
    c.h += 0.00045 * caked * (0.6 + noise(P, 300, 209, 2))
    colour = mix(colour, BLOOD, drops * 0.88)
    rough[...] = np.clip(rough - 0.15 * drops, 0.2, 0.95)
    return colour


class Some:
    pass


def gear(c, kind, chance, M, edge, bold):
    """One kind after the other, each only where it is"""
    size, crease = c.shade.shape, c.hollow()
    colour, rough, metal = np.full(size + (3,), 0.3), np.full(size, 0.7), np.zeros(size)
    for k in np.unique(kind[c.steady]):
        at = np.nonzero((kind == k) & c.inside)
        some = Some()
        some.P, some.shade, some.h, some.crease = c.P[at], c.shade[at], np.zeros(len(at[0]), np.float32), crease[at]
        colour[at], rough[at], metal[at] = stuff(some, kind[at], chance[at], M[at], edge[at], bold)
        c.h[at] = some.h
    return colour, rough, metal


def stuff(c, kind, chance, M, edge, bold):
    P, S = c.P, c.shade
    a, b = M[..., 0], M[..., 1]
    z = P[..., 2]
    colour, rough, metal = np.zeros(P.shape), np.full(S.shape, 0.7), np.zeros(S.shape)
    crease = c.crease
    worn = np.clip((1 - edge) * 3.0, 0, 1) * np.clip(0.75 + 0.6 * noise(P, 120, 101, 2), 0, 1) * soft(0.25, 0.7, S)
    old = 1 - S
    dust = np.clip(soft(0.55, 0.0, z) * (0.65 + 0.5 * noise(P, 34, 103, 3)) + 0.3 * soft(0.3, 1.0, noise(P, 13, 105, 3)), 0, 1)
    M3 = np.stack([a, b, chance * 9], -1)

    def is_(name):
        return kind == KINDS.index(name)
    # --- bronze: beaten, scratched, gone dark in its corners and bright at its edges
    if is_('bronze').any():
        on = is_('bronze')
        beaten = noise(P, 62, 111) * 0.55 + noise(P, 120, 113) * 0.30
        pits = soft(0.62, 0.95, noise(P, 260, 115, 2))
        turned = noise(P, 5, 116)
        scratch = sum(np.exp(-(np.abs(noise(np.stack([a * cos_ - b * sin_, a * sin_ + b * cos_, chance * 9], -1), np.array([14, 330, 1]), 117 + i)) / 0.045) ** 2) * soft(0.25, 0.6, noise(M3, 22, 121 + i))
                      for i, (cos_, sin_) in enumerate(((0.96, 0.28), (0.60, -0.80), (0.20, 0.98))))
        patina = np.clip(soft(0.20, 0.85, old * 1.25 + 0.35 * noise(P, 24, 125, 4) + 0.35 * np.clip(crease, 0, 1)) + 0.55 * pits, 0, 1) * (1 - 0.8 * worn)
        k = 1 + 0.10 * noise(P, 18, 127, 3) + 0.05 * turned
        q = np.array([0.80, 0.475, 0.200]) * k[..., None]
        q = mix(q, np.array([0.96, 0.68, 0.36]), np.clip(worn * 0.8 + 0.25 * scratch, 0, 1))
        q = mix(q, np.array([0.190, 0.125, 0.062]) * (1 + 0.25 * noise(P, 70, 129, 2))[..., None], patina * 0.86)
        green = soft(0.55, 0.95, patina * 0.8 + 0.4 * noise(P, 32, 131, 3))
        q = mix(q, np.array([0.135, 0.185, 0.125]), green * 0.45)
        r = np.clip(0.33 + 0.10 * noise(P, 26, 133, 3) + 0.06 * scratch + 0.34 * patina - 0.07 * worn, 0.18, 0.9)
        m = np.clip(1 - 0.55 * patina - 0.25 * green, 0, 1)
        q, r, m = mix(q, np.array([0.36, 0.24, 0.145]), dust * 0.42), r + dust * 0.22, m * (1 - 0.5 * dust)
        colour, rough, metal = np.where(on[..., None], q, colour), np.where(on, r, rough), np.where(on, m, metal)
        c.h += on * (0.00065 * beaten - 0.00025 * pits - 0.00007 * scratch)
    # --- leather: grain, folds across, light where it has been rubbed
    if (is_('leather') | is_('paint')).any():
        on = is_('leather') | is_('paint')
        grain = np.abs(noise(M3, np.array([260, 260, 1]), 141)) + 0.6 * np.abs(noise(M3, np.array([420, 420, 1]), 143))
        folds = np.exp(-(np.abs(noise(M3 + 0.01 * noise(M3, np.array([40, 40, 1]), 145)[..., None], np.array([70, 22, 1]), 146, 2)) / 0.07) ** 2)
        k = (1 + 0.24 * noise(P, 16, 147, 4) + 0.45 * (chance - 0.5)) * (0.74 + 0.40 * np.clip(grain, 0, 1))
        q = np.array([0.135, 0.054, 0.026]) * k[..., None]
        q = mix(q, np.array([0.400, 0.210, 0.105]), np.clip(worn * 1.0 + 0.22 * soft(0.3, 0.9, noise(P, 28, 149, 3)), 0, 1) * 0.75)
        q = q * (1 - 0.40 * (folds * soft(0.0, 0.5, noise(P, 20, 151)))[..., None]) * (1 - 0.30 * np.clip(crease, 0, 1))[..., None]
        q = mix(q, np.array([0.36, 0.235, 0.140]), dust * 0.55)
        r = np.clip(0.56 + 0.10 * noise(P, 30, 153, 3) + 0.10 * grain - 0.12 * worn + 0.25 * dust, 0.3, 0.98)
        here = is_('leather')
        colour, rough = np.where(here[..., None], q, colour), np.where(here, r, rough)
        c.h += on * (0.00036 * np.clip(grain, 0, 1.2) - 0.00055 * folds)
    # --- the same with the colour of the player on it, which has come off at the edges. White here: the colour is multiplied.
    if is_('paint').any():
        here = is_('paint')
        off = np.clip(soft(0.45, 0.8, worn + 0.35 * noise(P, 75, 155, 3)) + soft(0.72, 0.95, noise(P, 48, 157, 4)), 0, 1)
        k = (0.86 + 0.10 * noise(P, 14, 159, 4)) * (1 - 0.62 * off) * (1 - 0.18 * np.clip(crease, 0, 1)) * (0.93 + 0.08 * grain)
        colour, rough = np.where(here[..., None], (k * (1 - 0.12 * dust))[..., None], colour), np.where(here, np.clip(0.46 + 0.10 * noise(P, 33, 161, 3) + 0.25 * off + 0.2 * dust, 0.3, 0.95), rough)
        c.h -= here * 0.00030 * off
    # --- linen and the skirt: threads over and under each other, stains
    if (is_('cloth') | is_('team')).any():
        on = is_('cloth') | is_('team')
        often = 2 * np.pi * np.where(is_('team'), 210, 240)
        slub = noise(M3, np.array([12, 300, 1]), 163), noise(M3, np.array([300, 12, 1]), 165)
        over = np.sin(a * often) * np.sin(b * often)
        thread = 0.5 * over + 0.55 * slub[0] + 0.45 * slub[1]
        stain = soft(0.25, 0.9, noise(P, 13, 167, 4))
        k = (0.84 + 0.12 * noise(P, 9, 169, 3)) * (1 + 0.17 * thread) * (1 - 0.32 * np.clip(crease, 0, 1)) * (1 + 0.10 * np.clip(-crease, 0, 1))
        q = np.array([0.56, 0.475, 0.345]) * k[..., None]
        q = mix(q, np.array([0.30, 0.205, 0.125]), np.clip(0.55 * stain + 0.35 * dust, 0, 1))
        bloody = soft(0.45, 0.8, noise(P, 32, 171, 3)) * soft(0.62, 0.69, -P[..., 0])
        q = mix(q, np.array([0.17, 0.020, 0.013]), bloody * (0.8 if bold else 0))
        here = is_('cloth')
        colour, rough = np.where(here[..., None], q, colour), np.where(here, 0.90 + 0.05 * thread, rough)
        here = is_('team')
        hem = soft(0.80, 0.715, z) * (0.5 + 0.5 * soft(-0.5, 0.6, noise(P * np.array([1, 1, 0.35]), 30, 173, 3)))
        t = 0.88 * k * (1 - 0.30 * stain) * (1 - 0.42 * hem)
        q = np.stack([t, t * (1 + 0.10 * hem), t * (1 + 0.10 * hem)], -1)
        colour, rough = np.where(here[..., None], q, colour), np.where(here, 0.86 + 0.05 * thread, rough)
        c.h += on * 0.00030 * thread + on * 0.00055 * noise(P, 60, 175, 2)
    # --- horse hair
    if is_('hair').any():
        on = is_('hair')
        strand = noise(M3 + 0.0025 * noise(M3, np.array([30, 40, 1]), 181)[..., None], np.array([330, 9, 1]), 183, 2) + 0.6 * noise(M3, np.array([120, 6, 1]), 185)
        k = np.clip(0.60 + 0.46 * strand, 0.12, 1.05) * (0.45 + 0.55 * soft(0.160, 0.235, np.linalg.norm(P - np.array([0, 0.006, 1.67]), axis=-1)))
        colour, rough = np.where(on[..., None], np.clip(k, 0.15, 1)[..., None], colour), np.where(on, 0.62 + 0.08 * strand, rough)
        c.h += on * 0.0022 * strand
    # --- iron: ground along the blade, spotted, with nicks that shine at the edge
    if is_('iron').any():
        on = is_('iron')
        ground = noise(M3, np.array([520, 16, 1]), 251, 2)
        spots = soft(0.45, 0.95, noise(P, 34, 253, 4) + 0.5 * old)
        rust = soft(0.70, 1.0, noise(P, 52, 255, 3) + 0.75 * old) * (1 - worn)
        beaten = noise(P, 48, 257)
        k = 1 + 0.07 * noise(P, 9, 259, 3) + 0.05 * ground
        q = mix(np.array([0.60, 0.625, 0.67]) * k[..., None], np.array([0.86, 0.88, 0.92]), np.clip(worn, 0, 1) * 0.7)
        q = mix(q, np.array([0.265, 0.250, 0.240]), spots * 0.55 * (1 - 0.7 * worn))
        q = mix(q, np.array([0.215, 0.105, 0.052]), rust * 0.6)
        r = np.clip(0.30 + 0.07 * ground + 0.22 * spots + 0.35 * rust - 0.06 * worn, 0.16, 0.9)
        colour, rough, metal = np.where(on[..., None], q, colour), np.where(on, r, rough), np.where(on, np.clip(0.85 - 0.2 * spots - 0.6 * rust, 0, 1), metal)
        c.h += on * (0.00006 * ground + 0.00035 * beaten - 0.00012 * spots)
    if is_('gold').any():
        on = is_('gold')
        q = mix(np.array([0.92, 0.62, 0.21]) * (1 + 0.06 * noise(P, 18, 261, 3))[..., None], np.array([0.32, 0.17, 0.05]), np.clip(old * 1.2, 0, 1) * 0.7)
        colour, rough, metal = np.where(on[..., None], q, colour), np.where(on, 0.26 + 0.3 * old, rough), np.where(on, 1.0, metal)
    # --- wood: long fibres, a few cracks, dark where hands have been. Painted wood has them under its colour.
    if (is_('wood') | is_('board') | is_('chalk')).any():
        on = is_('wood') | is_('board') | is_('chalk')
        fibre = noise(M3 + 0.004 * noise(M3, np.array([14, 5, 1]), 263, 2)[..., None], np.array([210, 7, 1]), 265, 3)
        rings_ = np.sin(2 * np.pi * (a * 46 + 1.5 * noise(M3, np.array([9, 3, 1]), 267, 2)))
        cracks = soft(0.10, 0.02, np.abs(noise(M3, np.array([95, 5, 1]), 269))) * soft(0.35, 0.8, noise(P, 14, 271, 2))
        k = 1 + 0.26 * fibre + 0.10 * rings_ + 0.18 * noise(P, 8, 273, 3)
        q = np.array([0.245, 0.120, 0.052]) * k[..., None]
        q = mix(q, np.array([0.46, 0.27, 0.135]), worn * 0.55) * (1 - 0.7 * cracks)[..., None]
        here = is_('wood')
        colour, rough = np.where(here[..., None], q, colour), np.where(here, np.clip(0.62 - 0.12 * worn + 0.08 * fibre, 0.3, 0.95), rough)
        c.h += on * (0.00022 * fibre - 0.0006 * cracks)
        gone = np.clip(soft(0.5, 0.85, worn + 0.3 * noise(P, 60, 275, 3)) + soft(0.60, 0.80, noise(M3, np.array([60, 15, 1]), 277, 4)), 0, 1)
        stroke = noise(M3, np.array([170, 11, 1]), 279, 2)
        dirt = soft(0.1, 0.9, noise(P, 11, 281, 4) + 0.6 * old)
        for name, base in (('board', np.array([0.93, 0.93, 0.93])), ('chalk', np.array([0.70, 0.60, 0.43]))):
            here = is_(name)
            under = np.array([0.33, 0.27, 0.22]) if name == 'board' else np.array([0.225, 0.115, 0.055])
            q = mix(base * (1 + 0.07 * stroke)[..., None], under * k[..., None], gone * 0.9) * (1 - 0.30 * dirt)[..., None] * (1 - 0.6 * cracks)[..., None]
            colour, rough = np.where(here[..., None], q, colour), np.where(here, np.clip(0.52 + 0.08 * stroke + 0.22 * gone + 0.1 * dirt, 0.3, 0.95), rough)
            c.h += here * (0.00008 * stroke - 0.00035 * gone)
    if is_('bone').any():
        on = is_('bone')
        vein = noise(M3, np.array([160, 9, 1]), 283, 2)
        q = np.array([0.66, 0.54, 0.36]) * (1 + 0.10 * vein + 0.10 * noise(P, 22, 285, 3))[..., None]
        q = mix(q, np.array([0.27, 0.165, 0.080]), np.clip(old * 1.3 + 0.35 * soft(0.3, 0.9, noise(P, 30, 287, 3)), 0, 1) * 0.75)
        colour, rough = np.where(on[..., None], q, colour), np.where(on, 0.42 + 0.2 * old, rough)
        c.h += on * 0.00012 * vein
    # --- eyes, and the inside of the helmet
    if (is_('eye') | is_('dark')).any():
        on = is_('eye')
        far = np.hypot(a, b)
        q = mix(mix(np.array([0.62, 0.52, 0.44]) * np.ones(P.shape), np.array([0.12, 0.055, 0.022]), soft(0.0066, 0.0058, far)), np.array([0.006, 0.005, 0.005]), soft(0.0030, 0.0025, far))
        colour, rough = np.where(on[..., None], q, colour), np.where(on, 0.12, rough)
        on = is_('dark')
        colour, rough = np.where(on[..., None], np.array([0.075, 0.045, 0.026]) * (1 + 0.3 * noise(P, 40, 191, 3))[..., None], colour), np.where(on, 0.85, rough)
    keep = np.where(is_('bronze'), 0.45, np.where(is_('team') | is_('paint') | is_('hair'), 0.78, 0.72))
    colour = colour * (1 - keep * old)[..., None]
    return np.clip(colour, 0.004, 1), np.clip(rough, 0.1, 1), np.clip(metal, 0, 1)


def picture(name, a, data):
    """a: (size, size, 3), linear for a colour"""
    size = len(a)
    im = bpy.data.images.new(name, size, size, alpha=False, is_data=data)
    a = np.clip(a, 0, 1)
    if not data:                                      # an image of bytes takes what is in the file
        a = np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)
    im.pixels.foreach_set(np.concatenate([a, np.ones((size, size, 1))], -1).astype(np.float32).ravel())
    im.update()
    im.pack()
    return im


def halved(a):
    return a.reshape(len(a) // 2, 2, len(a) // 2, 2, -1).mean((1, 3))


FACES = {'fineBody': dict(hair=1.749,
                          beard=lambda ax, y, z: soft(1.655, 1.630, z) * soft(1.555, 1.590, z) * soft(-0.005, 0.035, y) * (1 - soft(0.026, 0.018, ax) * soft(1.620, 1.624, z) * soft(1.647, 1.643, z)),
                          brow=lambda ax, y, z: np.exp(-((z - 1.7165 + 0.25 * np.maximum(0, ax - 0.042)) / 0.0048) ** 2) * soft(0.008, 0.016, ax) * soft(0.060, 0.050, ax) * soft(0.05, 0.065, y),
                          lip=lambda ax, y, z: soft(0.027, 0.018, ax) * np.exp(-((z - 1.634) / 0.0075) ** 4) * soft(0.09, 0.10, y))}

# the other one looks out a little higher and further back
FACES['humanBody'] = dict(hair=1.757, **{k: (lambda ax, y, z, f=FACES['fineBody'][k]: f(ax, y + 0.016, z - 0.011)) for k in ('beard', 'brow', 'lip')})


def bake_and_paint(sample, base, body, high, gear_, size, look, say):
    """Pictures of the skin and of the gear: colour, normals, and shade, roughness and metalness in one"""
    s, out, bold = bpy.context.scene, {}, sample == 'C'
    s.world = s.world or bpy.data.worlds.new('world')
    s.world.light_settings.distance = 0.16
    # what is small is worked out at twice the size, so that it does not flicker
    big = size * 2
    up = lambda a: np.repeat(np.repeat(a, 2, 0), 2, 1)
    bake_ = lambda ob, kind, m, n=1, **k: bake(ob, kind, m, big, n, **k)
    only = os.environ.get('ONLY')                     # skin or gear: the other one as it was painted last time
    kept = lambda name: os.path.join(os.environ.get('KEPT') or '', f'{sample}-{name}-{size}.npz')
    for name, ob in (('skin', body), ('gear', gear_)):
        if only and only not in (name, 'layers'):
            if os.path.exists(kept(name)):
                was = np.load(kept(name))
                out[name] = {k: picture(f'{name}-{k}', was[k], k != 'colour') for k in was.files}
            continue
        high.hide_render = name == 'gear'
        gear_.hide_render = False
        P = bake_(ob, 'EMIT', emits(place))[..., :3] - 4
        if only == 'layers':                          # nothing but what lies over the skin of A
            lay(P, np.linalg.norm(P + 4, axis=-1) > 0.5, name)
            say(name, 'layers painted')
            continue
        if name == 'skin':
            # nothing of the gear may stand between the shape and its sculpture
            gear_.hide_render = True
            N = bake_(ob, 'NORMAL', shiny(), 1, source=high)[..., :3] * 2 - 1
            gear_.hide_render, high.hide_render = False, True
        else:
            N = bake_(ob, 'NORMAL', shiny(lambda nt: bevelled(nt, 0.0016)), 4)[..., :3] * 2 - 1
        S = up(bake(ob, 'AO', shiny(), size, 20)[..., :1])[..., 0]
        S = blurred(S[..., None], 1)[..., 0]
        if name == 'gear':                            # the soles of the sandals: their edge would be black, and that is what one sees of them
            sole = (P[..., 2] > 0.0085) & (P[..., 2] < 0.0105)
            S = np.where(sole, np.maximum(S, 0.9), S)
            # plates and rings of the arms lie over each other here. A raised arm pulls them apart, and what was covered must not be black.
            S = np.where((np.abs(P[..., 0]) > 0.13) & (P[..., 2] > 1.2), 0.62 + 0.38 * S, S)
            # the eyes lie deep under the lids, but they are wet and catch the light
            S = np.where((np.abs(P[..., 0]) < 0.06) & (P[..., 1] > 0.03) & (np.abs(P[..., 2] - 1.704) < 0.03), 0.6 + 0.4 * S, S)
        else:
            # the arms are stretched out here. Hanging or raised the shoulder comes out from under what lies on it.
            out_ = soft(0.150, 0.185, np.abs(P[..., 0])) * soft(0.330, 0.285, np.abs(P[..., 0])) * soft(1.26, 1.32, P[..., 2])
            S = S + (1 - S) * 0.62 * out_
            # and the fists are closed here: an open hand is as light as the arm
            S = S + (1 - S) * 0.70 * soft(0.690, 0.730, np.abs(P[..., 0]))
        say(name, 'baked')
        N = np.where((np.linalg.norm(N, axis=-1, keepdims=True) > 0.5) & (N[..., 2:] > 0.05), N, np.array([0, 0, 1]))
        c = Canvas(P.astype(np.float32), N.astype(np.float32), soft(0.0, 0.92, S))
        if name == 'skin':
            c.face = FACES[base]
            colour, rough, metal = skin(c, bold)
        else:
            told_ = bake_(ob, 'EMIT', emits(told))
            M = bake_(ob, 'EMIT', emits(metres))[..., :3] - 4
            edge = np.clip(bake_(ob, 'EMIT', emits(edges), 4)[..., 0], 0, 1)
            colour, rough, metal = gear(c, np.rint(told_[..., 0] * 16).astype(int), told_[..., 1], M, edge, bold)
            # worn by a foot, dusty, and always in its shade
            colour = np.where(sole[..., None], np.array([0.34, 0.215, 0.125]) * (1 + 0.22 * noise(P, 40, 221, 3))[..., None], colour)
        n = halved(c.normals())
        n = n / np.linalg.norm(n, axis=-1, keepdims=True)
        # what gets lost of the small shapes is roughness
        all_ = {'colour': (halved(colour), False), 'normal': (n * 0.5 + 0.5, True), 'surface': (halved(np.stack([0.25 + 0.75 * c.shade, rough, metal], -1)), True)}
        out[name] = {k: picture(f'{name}-{k}', a, data) for k, (a, data) in all_.items()}
        if os.environ.get('KEPT'):
            np.savez(kept(name), **{k: a.astype(np.float32) for k, (a, _) in all_.items()})
        if look:
            for k, im in out[name].items():
                im.filepath_raw, im.file_format = os.path.join(look, f'{sample}-{name}-{k}.png'), 'PNG'
                im.save()
                im.pack()
        say(name, 'painted')
    return out


def thing(ob, size, say, look, name):
    """The same for something that is held or worn on the head, see art/weapons/_near.py"""
    s, big = bpy.context.scene, size * 2
    s.world = s.world or bpy.data.worlds.new('world')
    s.world.light_settings.distance = 0.10
    P = bake(ob, 'EMIT', emits(place), big)[..., :3] - 4
    N = bake(ob, 'NORMAL', shiny(lambda nt: bevelled(nt, 0.0013)), big, 4)[..., :3] * 2 - 1
    S = np.repeat(np.repeat(bake(ob, 'AO', shiny(), size, 24)[..., :1], 2, 0), 2, 1)
    S = blurred(S, 1)[..., 0]
    N = np.where((np.linalg.norm(N, axis=-1, keepdims=True) > 0.5) & (N[..., 2:] > 0.05), N, np.array([0, 0, 1]))
    c = Canvas(P.astype(np.float32), N.astype(np.float32), soft(0.0, 0.92, S))
    told_ = bake(ob, 'EMIT', emits(told), big)
    M = bake(ob, 'EMIT', emits(metres), big)[..., :3] - 4
    edge = np.clip(bake(ob, 'EMIT', emits(edges), big, 4)[..., 0], 0, 1)
    say('baked')
    colour, rough, metal = gear(c, np.rint(told_[..., 0] * 16).astype(int), told_[..., 1], M, edge, False)
    # the model says itself where it is darker: windings, boards, the edge of a blade. Hard lines get a little softer.
    colour = colour * (0.45 + 0.55 * blurred(np.clip(told_[..., 2:3], 0, 1), 1))
    n = halved(c.normals())
    n = n / np.linalg.norm(n, axis=-1, keepdims=True)
    out = {'colour': picture(name + '-colour', halved(colour), False), 'normal': picture(name + '-normal', n * 0.5 + 0.5, True),
           'surface': picture(name + '-surface', halved(np.stack([0.25 + 0.75 * c.shade, rough, metal], -1)), True)}
    if look:
        for k, im in out.items():
            im.filepath_raw, im.file_format = os.path.join(look, f'{name}-{k}.png'), 'PNG'
            im.save()
            im.pack()
    say('painted')
    return out


def finished(name, pictures):
    if name in bpy.data.materials:                    # the shape had one of this name as well
        bpy.data.materials[name].name = 'was ' + name
    m = bpy.data.materials.new(name)
    m.name = name
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    t = {}
    for k, im in pictures.items():
        t[k] = nt.nodes.new('ShaderNodeTexImage')
        t[k].image = im
    nt.links.new(t['colour'].outputs[0], p.inputs['Base Color'])
    split, n = nt.nodes.new('ShaderNodeSeparateColor'), nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(t['surface'].outputs[0], split.inputs[0])
    nt.links.new(split.outputs[1], p.inputs['Roughness'])
    nt.links.new(split.outputs[2], p.inputs['Metallic'])
    nt.links.new(t['normal'].outputs[0], n.inputs['Color'])
    nt.links.new(n.outputs[0], p.inputs['Normal'])
    return m
