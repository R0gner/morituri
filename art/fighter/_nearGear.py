"""What the fine gladiator wears (#80): the clothes of fighter.py once more, for a camera that is close. Used by _near.py.
Every piece knows its place in a picture, in metres along the piece, so that threads and grain follow the cloth and the leather."""
import os, sys, random
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'weapons'))
from _helmet import Helmet, mix, rear
from common import *
from mathutils.kdtree import KDTree
import numpy as np

# the last ones only for things, see art/weapons/_near.py. board: painted wood, chalk: the white on it
KINDS = ['skin', 'bronze', 'leather', 'cloth', 'team', 'paint', 'hair', 'eye', 'dark', 'iron', 'wood', 'bone', 'gold', 'board', 'chalk']
UP = Vector((0, 0, 1))
MIRROR = ((1, 'r'), (-1, 'l'))
TAU = 2 * math.pi


def soft(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


class Gear:
    def __init__(self, body):
        me = body.data
        self.names = [g.name for g in body.vertex_groups]
        self.skin = [v.co.copy() for v in me.vertices]
        self.tree = BVHTree.FromPolygons(self.skin, [tuple(p.vertices) for p in me.polygons])
        self.near = KDTree(len(self.skin))
        for i, p in enumerate(self.skin):
            self.near.insert(p, i)
        self.near.balance()
        self.own = [{self.names[g.group]: g.weight for g in v.groups if g.weight > 0.01} for v in me.vertices]
        self.verts, self.bones, self.faces, self.dice, self.island = [], [], [], random.Random(7), 0

    # ------------------------------------------------------------ how it lies on the body
    def like_skin(self, p):
        out = {}
        for _, i, d in self.near.find_n(p, 8):
            for n, w in self.own[i].items():
                out[n] = out.get(n, 0) + w / (d + 0.006)
        total = sum(out.values())
        return {n: w / total for n, w in out.items()}

    def far(self, start, way, most=0.3, other=0.08):
        hit = self.tree.ray_cast(start + way * most, -way, most)
        return most - hit[3] if hit[0] else other

    @staticmethod
    def even(r, times=4, closed=True):
        """Tight: it goes over hollows and never into the body"""
        n = len(r)
        for _ in range(times):
            r = [r[i] if not closed and i in (0, n - 1) else max(r[i], (r[i - 1] + r[i] + r[(i + 1) % n]) / 3) for i in range(n)]
        # and then no corners
        for _ in range(3):
            r = [r[i] if not closed and i in (0, n - 1) else (r[i - 1] + 2 * r[i] + r[(i + 1) % n]) / 4 for i in range(n)]
        return r

    # ------------------------------------------------------------ shapes
    def corner(self, p, weigh):
        self.verts.append(Vector(p))
        self.bones.append(weigh(Vector(p)) if callable(weigh) else weigh)
        return len(self.verts) - 1

    def sheet(self, rows, mat, weigh, closed=True, size=1.0, tint=1.0):
        """Over rows of points. mat: one, or one for each gap. size: how much of the picture it gets."""
        ids = [[self.corner(p, weigh) for p in r] for r in rows]
        n, m = len(rows[0]), len(rows)
        long = [0.0]
        for i in range(n if closed else n - 1):
            long.append(long[-1] + sum((rows[j][i] - rows[j][(i + 1) % n]).length for j in range(m)) / m)
        high = [0.0]
        for j in range(m - 1):
            high.append(high[-1] + sum((rows[j][i] - rows[j + 1][i]).length for i in range(n)) / n)
        self.island += 1
        for j in range(m - 1):
            for i in range(n if closed else n - 1):
                k = (i + 1) % n
                self.faces.append(((ids[j][i], ids[j][k], ids[j + 1][k], ids[j + 1][i]), mat[j] if isinstance(mat, list) else mat,
                                   ((long[i], high[j]), (long[i + 1], high[j]), (long[i + 1], high[j + 1]), (long[i], high[j + 1])), self.island, size, tint))

    def dome(self, rings, mat, weigh, size=1.0, tint=1.0):
        """Rings around one point, the last one is the point: seen from its top"""
        ids = [[self.corner(p, weigh) for p in r] for r in rings]
        out = [0.0]
        for a, b in zip(rings[::-1], rings[-2::-1]):
            out.append(out[-1] + sum((a[k % len(a)] - b[k % len(b)]).length for k in range(max(len(a), len(b)))) / max(len(a), len(b)))
        out = out[::-1]
        n = len(rings[0])
        at = lambda r, k: (out[r] * cos(TAU * k / n), out[r] * sin(TAU * k / n))
        self.island += 1
        for r in range(len(rings) - 1):
            for k in range(n):
                q = (k + 1) % n
                m = mat[r] if isinstance(mat, list) else mat
                if len(rings[r + 1]) == 1:
                    self.faces.append(((ids[r][k], ids[r][q], ids[r + 1][0]), m, (at(r, k), at(r, k + 1), (0, 0)), self.island, size, tint))
                else:
                    self.faces.append(((ids[r][k], ids[r][q], ids[r + 1][q], ids[r + 1][k]), m, (at(r, k), at(r, k + 1), at(r + 1, k + 1), at(r + 1, k)), self.island, size, tint))

    def strap(self, c, normal, zero, first, last, k, wide, thick, weigh, mat='leather', off=0.001, most=0.2, other=0.05, times=2, skew=0.0, tint=1.0):
        c, n = Vector(c), Vector(normal).normalized()
        u = Vector(zero)
        u = (u - n * u.dot(n)).normalized()
        w = n.cross(u)
        closed = last - first >= 360
        ways = [(a, u * cos(rad(a)) + w * sin(rad(a))) for a in (first + (last - first) * i / (k if closed else k - 1) for i in range(k))]
        rows = []
        for o, h in ((-0.5, -0.1), (-0.46, 1), (0.46, 1), (0.5, -0.1)):
            at = [c + n * (o * wide + skew * ((a - first) / (last - first) - 0.5)) for a, _ in ways]
            r = self.even([self.far(p, d, most, other) for p, (_, d) in zip(at, ways)], times * 2, closed)
            rows.append([p + d * (q + off + thick * h) for p, (_, d), q in zip(at, ways, r)])
        self.sheet(rows, mat, weigh, closed, tint=tint)

    def stud(self, p, way, r, h, weigh, n=7):
        d = Vector(way).normalized()
        t1 = d.orthogonal().normalized()
        t2 = d.cross(t1)
        ring = lambda q, k: [p + d * k + (t1 * cos(TAU * i / n) + t2 * sin(TAU * i / n)) * q for i in range(n)]
        self.dome([ring(r, -0.001), ring(r * 0.72, h * 0.85), [p + d * h]], 'bronze', weigh, 1.5)

    # ------------------------------------------------------------ all of it
    def said(self, name, made):
        before = sum(len(f[0]) - 2 for f in self.faces)
        made()
        print('MODEL   ', name, sum(len(f[0]) - 2 for f in self.faces) - before)

    def dress(self, eye):
        self.said('belt', self.belt)
        self.said('skirt', self.skirt)
        self.said('shoulders', self.shoulders)
        self.said('arms', self.arms)
        self.said('baldric', self.baldric)
        for s, x in MIRROR:
            self.said('greave', lambda: self.greave(s, x))
            self.said('sandal', lambda: self.sandal(s, x))
        self.head(eye)                                # everybody has another helmet: those are models of their own

    def belt(self):
        far, even = self.far, self.even
        MIDDLE = self.MIDDLE = Vector((0, -0.028, 0))

        def waist(z, n, off):
            ways = [Vector((sin(TAU * i / n), cos(TAU * i / n), 0)) for i in range(n)]
            c = MIDDLE + Vector((0, 0, z))
            r = even([max(0.125, far(c, w, 0.32)) for w in ways], 10)
            return [c + w * (k + off) for w, k in zip(ways, r)]
        self.waist = waist
        hips = lambda p: {'pelvis': 1 - 0.6 * soft(1.03, 1.10, p.z), 'spine_01': 0.6 * soft(1.03, 1.10, p.z)}
        N, LOW, HIGH = 60, 0.986, 1.092
        rows = [(LOW, 0.006), (LOW + 0.001, 0.019), (LOW + 0.010, 0.021), (LOW + 0.014, 0.016), (HIGH - 0.014, 0.015), (HIGH - 0.010, 0.020), (HIGH - 0.001, 0.019), (HIGH, -0.002)]
        self.sheet([waist(z, N, o) for z, o in rows], 'leather', hips)
        AROUND = 144
        rounds = [waist(z, AROUND, 0) for z in (LOW + 0.018, HIGH - 0.018)]

        def on_belt(a, h, off):
            f = (a / 360 * AROUND) % AROUND
            k, t = int(f), f % 1
            low, high = (r[k % AROUND].lerp(r[(k + 1) % AROUND], t) for r in rounds)
            p = low.lerp(high, h)                     # straight as the belt is, not into the hollow of the waist
            return p + Vector((p.x, p.y - MIDDLE.y, 0)).normalized() * off

        def plate(a, wide):
            """Bronze with a raised rim, and a boss in its middle"""
            def grid(s, off, soft_=0.10):
                out = []
                for k in range(12):                    # a square with round corners
                    w = TAU * (k + 0.5) / 12
                    x, y = cos(w), sin(w)
                    m = max(abs(x), abs(y))
                    x, y = x / m * (1 - soft_ * (min(abs(x), abs(y)) / m) ** 4), y / m * (1 - soft_ * (min(abs(x), abs(y)) / m) ** 4)
                    out.append(on_belt(a + x * wide * s, 0.5 + y * 0.5 * s, off))
                return out
            boss = lambda q, off: [on_belt(a + cos(TAU * (k + 0.5) / 12) * wide * q * min(1, 9.5 / wide), 0.5 + sin(TAU * (k + 0.5) / 12) * 0.46 * q, off) for k in range(12)]
            self.dome([grid(1.0, 0.012), grid(0.96, 0.029), grid(0.82, 0.029), grid(0.76, 0.0245), boss(0.52, 0.0245), boss(0.32, 0.035), [on_belt(a, 0.5, 0.038)]], 'bronze', hips, 1.2)

        for a in (50, 80, 110, 140, 220, 250, 280, 310, 180):
            plate(a, 9.5 if a != 180 else 15)
        for a in (65, 95, 125, 156, 204, 235, 265, 295):
            for h in (0.22, 0.78):
                p = on_belt(a, h, 0.015)
                self.stud(p, p - Vector((0, MIDDLE.y, p.z)), 0.0085, 0.007, hips)
        front = on_belt(0, 0.5, 0.009)
        ring = lambda r, d, n=28: [front + Vector((r * cos(TAU * k / n), d, r * 0.98 * sin(TAU * k / n))) for k in range(n)]
        self.dome([ring(0.066, 0.002), ring(0.0660, 0.023), ring(0.061, 0.030), ring(0.057, 0.029), ring(0.051, 0.022), ring(0.041, 0.021), ring(0.035, 0.027),
                   ring(0.030, 0.022), ring(0.023, 0.032), ring(0.012, 0.039), [front + Vector((0, 0.041, 0))]], 'bronze', hips, 1.4)
        for s in (-1, 1):
            g = lambda x, off: [on_belt(s * x, h, off) for h in (0.10, 0.5, 0.90)][::s]
            self.sheet([g(20, 0.0185), g(27, 0.022), g(34, 0.022), g(36, 0.020), g(36.5, 0.013)], 'leather', hips, False)

    def skirt(self):
        waist, MIDDLE, dice = self.waist, self.MIDDLE, self.dice

        def thighs(p):
            k, s = 0.88 * soft(-0.15, 1, (1.0 - p.z) / 0.30), soft(-0.075, 0.075, p.x)
            return {'pelvis': 1 - k, 'thigh_r': k * s, 'thigh_l': k * (1 - s)}
        R = 96
        upper, lower = waist(1.0, R, 0.010), waist(0.86, R, 0.0)

        def lay(t, v, off):
            """t goes around from 0 to 1, v from the belt (0) to the hem (1)"""
            i = (t % 1) * R
            k, f = int(i) % R, i % 1
            a, c = upper[k].lerp(upper[(k + 1) % R], f) - MIDDLE, lower[k].lerp(lower[(k + 1) % R], f) - MIDDLE
            a.z = c.z = 0
            r0, r1 = a.length, max(c.length + 0.034, a.length + 0.085)
            return MIDDLE + a.normalized() * (r0 + (r1 - r0) * v ** 0.75 + off) + Vector((0, 0, 1.012 - 0.30 * v))
        PARTS, FOLDS = 112, 20
        places = [k + dice.uniform(-0.26, 0.26) for k in range(FOLDS)]
        deep = [dice.uniform(0.6, 1.3) for _ in range(FOLDS)]
        late = [dice.uniform(0.0, 0.45) for _ in range(FOLDS)]
        lean = [dice.uniform(-0.30, 0.30) for _ in range(FOLDS)]

        def cloth(i, v, off=0.0):
            x = i / PARTS * FOLDS
            near = min(range(FOLDS), key=lambda k: abs((x - places[k] - lean[k] * v + FOLDS / 2) % FOLDS - FOLDS / 2))
            d = abs((x - places[near] - lean[near] * v + FOLDS / 2) % FOLDS - FOLDS / 2)
            f, much = cos(min(1, d / 0.55) * math.pi), deep[near] * soft(late[near] - 0.2, 1.0, v)
            # round on the ridge, narrow in the valley
            f = f if f > 0 else -(-f) ** 1.6
            wave = 0.004 * sin(i / PARTS * TAU * 7 + 1.3) * v + 0.003 * sin(i / PARTS * TAU * 17 + 4 * v) * v
            p = lay(i / PARTS, v, 0.004 * v + 0.0185 * f * much + 0.0015 * sin(v * 9 + near) + off)
            return p + Vector((0, 0, wave - 0.007 * f * much * v))
        levels = [(0, 0), (0.22, 0), (0.42, 0), (0.62, 0), (0.82, 0), (0.965, 0), (1.0, 0.001), (0.975, -0.006)]
        self.sheet([[cloth(i, v, o) for i in range(PARTS)] for v, o in levels], 'team', thighs, size=1.05)
        # strips of leather with bronze ends over it
        for s in range(12):
            c, long, bow = (s * 4 + 2.5 + dice.uniform(-0.12, 0.12)) / 48, dice.uniform(-0.015, 0.015), dice.uniform(-0.12, 0.12)
            side = lambda q, v, h: lay(c + (q + bow * v * v) / 48, v, 0.0145 + h + 0.006 * v - 0.012 * max(0, 1 - v / 0.10))
            across = ((-0.72, -0.004), (-0.66, 0.0050), (0, 0.0066), (0.66, 0.0050), (0.72, -0.004))
            down = ((0, 1), (0.18, 1), (0.36, 1), (0.55, 1), (0.735, 1))
            self.sheet([[side(q * k, v * (1 + long), h) for q, h in across] for v, k in down], 'leather', thighs, False)
            ends = ((0.729, 1.05, -0.4), (0.735, 1.16, 1.2), (0.758, 1.12, 1.2), (0.765, 1.08, 0.8), (0.89, 1.08, 0.8), (0.930, 0.75, 0.8), (0.962, 0.10, 0.3))
            self.sheet([[side(q * k, v * (1 + long), h + 0.0022 * o) for q, h in across] for v, k, o in ends], 'bronze', thighs, False, 1.15)
            for v in (0.24, 0.42, 0.60, 0.83):
                p = side(0, v * (1 + long), 0.006)
                self.stud(p, (p - MIDDLE) * Vector((1, 1, 0)), 0.0085 if v < 0.8 else 0.0065, 0.0055, thighs, 6)

    def shoulders(self):
        """In the colour of the player: right the galerus, left the light one"""
        for s, x in MIRROR:
            for k in range(3 if s > 0 else 2):
                weigh = {'clavicle_' + x: 0.62 - 0.18 * k, 'upperarm_' + x: 0.38 + 0.18 * k}

                def shell(u, v, out=0.0):
                    a = rad(-112 + 224 * u)
                    r = (0.118 - 0.005 * k) * (1 - 0.10 * v * v) + (0.010 if s > 0 else 0.013 + 0.004 * k) + out
                    at = Vector((s * (0.150 + 0.050 * k + v * 0.077), -0.070, 1.432 - 0.012 * k))
                    return at + Vector((-s * 0.012 * cos(a) * (1 - v), sin(a) * r, cos(a) * r * 1.02))
                m = 21
                prof = [(0, -0.003), (0.22, 0.0025), (0.45, 0.0035), (0.78, 0.0), (0.795, 0.007), (0.96, 0.0075), (0.985, -0.005)]
                rows = [[shell(0.5 + (i / (m - 1) - 0.5) * (1 - 0.04 * abs(2 * v - 1)), v, o) for i in range(m)] for v, o in prof]
                for r in rows:
                    for e in (0, -1):
                        r[e] = r[e].lerp(Vector((r[e].x, -0.070, 1.43)), 0.05)
                self.sheet(rows, ['paint'] * 3 + ['bronze'] * 3, weigh, False, 1.15)
                for u in (0.12, 0.25, 0.375, 0.5, 0.625, 0.75, 0.88) if not k else (0.10, 0.90):
                    p, q = shell(u, 0.30, 0.002), shell(u, 0.30, 0.02)
                    self.stud(p, q - p, 0.0075, 0.0065, weigh)

        def collar(u, v):
            a = rad(-70 + 140 * u)
            r = 0.122 + 0.050 * v * cos(a * 0.9)
            return Vector((0.158 - 0.020 * v + 0.016 * v * v, -0.070 + sin(a) * (r + 0.004), 1.432 + cos(a) * r * 1.02))
        prof = [(0, 0), (0.40, 0), (0.80, 0), (0.84, 0.005), (0.95, 0.005), (1.0, 0.0), (0.94, -0.005), (0.6, -0.004), (0.1, -0.004)]
        self.sheet([[collar(i / 22, v) + Vector((o, 0, 0)) for i in range(23)] for v, o in prof], ['paint'] * 2 + ['bronze'] * 4 + ['paint'] * 2, {'clavicle_r': 0.72, 'upperarm_r': 0.28}, False)

    def arms(self):
        far, even = self.far, self.even
        ARM = lambda x, s=1: Vector((s * x, -0.072, 1.452))

        def arm(x):
            def weigh(p):
                k = soft(0.425, 0.505, abs(p.x))
                return {'upperarm_' + x: 1 - k, 'lowerarm_' + x: k}
            return weigh

        def sleeve(x, off, side=1, n=24):
            c = ARM(x, side)
            ways = [Vector((0, cos(TAU * i / n), sin(TAU * i / n))) for i in range(n)]
            r = even([min(0.09, far(c, w, 0.12, 0.05)) for w in ways], 7)
            return [c + w * (k + off) for w, k in zip(ways, r)]
        bands = [0.298, 0.350, 0.402, 0.454, 0.506, 0.558, 0.610, 0.660]
        for i, (u, v) in enumerate(zip(bands, bands[1:])):
            # each one ends over the next, so that they lie like scales, and has a rolled edge
            self.sheet([sleeve(u - 0.002, 0.004), sleeve((u + v) / 2, 0.0115), sleeve(v - 0.009, 0.0155), sleeve(v - 0.006, 0.0195), sleeve(v + 0.002, 0.0190), sleeve(v + 0.003, 0.006)],
                       'bronze' if i % 2 == 0 else 'leather', arm('r'))
            for a in (0.35, 0.65, 0.85, 0.15) if i % 2 == 0 else ():
                c, w = ARM((u + v) / 2 + 0.006), Vector((0, cos(TAU * a), sin(TAU * a)))
                p = c + w * (even([min(0.09, far(c, w, 0.12, 0.05))], 0)[0] + 0.0125)
                self.stud(p, w, 0.0055, 0.0045, arm('r'), 6)
        # linen wound around the left one, and two thongs
        TURNS, STEP = 8, 16

        def wound(t, across, off):
            a = TAU * t
            c, w = ARM(0.525 + 0.0195 * t + across + 0.0022 * sin(t * 9.1), -1), Vector((0, cos(a), sin(a)))
            return c + w * (min(0.075, far(c, w, 0.12, 0.05)) + off + 0.0011 * sin(t * 23))
        n = TURNS * STEP + 1
        self.sheet([[wound(i / STEP, d, o) for i in range(n)] for d, o in ((-0.002, 0.003), (0.002, 0.0094), (0.013, 0.0085), (0.0225, 0.0062))], 'cloth', arm('l'), False)
        for x0 in (0.556, 0.655):
            self.strap(ARM(x0, -1), (1, 0, 0), (0, 1, 0), 0, 360, 20, 0.013, 0.0055, arm('l'), off=0.0085, most=0.12)
        for s, x in MIRROR:
            for d in ((0, 0.0035), (-0.012, 0.0048)) if s < 0 else ((0, 0.0035),):
                self.strap((s * (0.727 + d[0]), -0.058, 1.449), (1, 0.12 if d[0] else 0, 0), (0, 1, 0), 0, 360, 20, 0.026, d[1], {'hand_' + x: 0.85, 'lowerarm_' + x: 0.15}, 'cloth' if s < 0 else 'leather', most=0.075)

    def baldric(self):
        n1 = Vector((-0.62, 0, 0.78)).normalized()
        at, u, w = Vector((0.03, -0.03, 1.33)), Vector((0.78, 0, 0.62)).normalized(), Vector((0, 1, 0))
        self.strap(at, n1, u, 0, 360, 72, 0.050, 0.0055, self.like_skin, off=0.0025, most=0.4, other=0.2, times=6)

        def on_chest(a, off, up=0.0):
            c, d = at + n1 * up, u * cos(rad(a)) + w * sin(rad(a))
            near = self.even([self.far(at, u * cos(rad(a + k)) + w * sin(rad(a + k)), 0.4, 0.2) for k in range(-24, 25, 4)], 6, False)[6]
            return c + d * (near + off), d
        # two rows, in front and behind
        for a in (56, 66, 76, 120, 131, 142, 153, 215, 230, 245, 260, 275, 290):
            p, d = on_chest(a, 0.0075)
            self.stud(p, d, 0.0075, 0.006, self.like_skin)
        p, d = on_chest(97, 0.007)
        t1 = d.orthogonal().normalized()
        t2 = d.cross(t1)
        r = lambda q, h, n=20: [p + d * h + (t1 * cos(TAU * k / n) + t2 * sin(TAU * k / n)) * q for k in range(n)]
        weigh = self.like_skin(on_chest(97, 0)[0])
        self.dome([r(0.0365, -0.004), r(0.035, 0.0105), r(0.030, 0.0115), r(0.025, 0.006), r(0.017, 0.006), r(0.010, 0.0130), [p + d * 0.0155]], 'bronze', weigh, 1.4)

    def greave(self, s, x):
        far, even, calf = self.far, self.even, {'calf_' + x: 1}
        C = lambda z: Vector((s * 0.116, -0.080 + 0.012 * soft(0.3, 0.5, z), z))
        n, edge = 25, 1.62

        def leg(z, off, wide=1.0, ridge=1.0):
            c = C(z)
            angles = [edge * wide * (2 * i / (n - 1) - 1) for i in range(n)]
            ways = [Vector((sin(a), cos(a), 0)) for a in angles]
            r = even([min(0.11, far(c, w, 0.125, 0.05)) for w in ways], 8, False)
            # a ridge along the shin, and a muscle beaten out on either side
            return [c + w * (k + off + ridge * (0.0075 * math.exp(-(a / 0.16) ** 2) - 0.0022 * math.exp(-((abs(a) - 0.45) / 0.18) ** 2) + 0.0030 * math.exp(-((abs(a) - 0.95) / 0.26) ** 2) * soft(0.20, 0.36, z)))
                    for a, w, k in zip(angles, ways, r)]
        prof = [(0.149, 0.002, 0.86, 0), (0.149, 0.0165, 0.875, 0), (0.158, 0.0175, 0.88, 0.3), (0.163, 0.012, 0.89, 1), (0.220, 0.010, 0.96, 1), (0.300, 0.010, 1, 1), (0.360, 0.010, 1, 1),
                (0.425, 0.011, 0.92, 1), (0.470, 0.013, 0.82, 0.8), (0.488, 0.021, 0.765, 0.5), (0.499, 0.025, 0.745, 0.2), (0.504, 0.018, 0.74, 0.2), (0.503, 0.008, 0.74, 0)]
        rows = [leg(*q) for q in prof]
        for r in rows[1:-1]:                          # the sides are rolled as well
            for e, k, o in ((0, 1, 2), (-1, -2, -3)):
                out = (r[k] - C(r[k].z)).normalized()
                r[k] = r[k] + out * 0.0055
                r[e] = r[e] - out * 0.004
        self.sheet(rows, 'bronze', calf, False, 1.1)
        c = C(0.445)
        p = c + Vector((0, far(c, UP.cross(Vector((1, 0, 0))), 0.125) + 0.013, 0))
        disc = lambda r, h, m=14: [p + Vector((r * cos(TAU * k / m), h - 0.20 * abs(r * cos(TAU * k / m)), r * sin(TAU * k / m))) for k in range(m)]
        self.dome([disc(0.026, -0.004), disc(0.024, 0.013), disc(0.017, 0.010), disc(0.010, 0.015), [p + Vector((0, 0.0185, 0))]], 'bronze', calf, 1.3)
        pad = lambda z, o: leg(z, o, 0.80, 0)
        self.sheet([pad(0.494, 0.012), pad(0.513, 0.0150), pad(0.513, 0.001)], 'cloth', calf, False)
        for z, wide in ((0.215, 0.019), (0.400, 0.022)):
            self.strap(C(z), (0, 0, 1), (0, -1, 0), -100, 100, 14, wide, 0.0045, calf, most=0.115)
            d = Vector((s * 0.55, -0.83, 0)).normalized()
            self.stud(C(z) + d * (far(C(z), d, 0.115) + 0.006), d, 0.011, 0.006, calf)

    def sandal(self, s, x):
        far, on = self.far, self.like_skin
        P = [p for p in self.skin if p.z < 0.040 and p.x * s > 0]
        M = 19
        ys = [0.150 - 0.306 * i / M for i in range(M + 1)]
        side = []
        for y in ys:
            q = [p.x for p in P if abs(p.y - y) < 0.013]
            side.append((min(q), max(q)) if len(q) > 2 else None)
        known = [e for e in side if e]
        side = [e or (known[0] if i < M / 3 else known[-1]) for i, e in enumerate(side)]
        for _ in range(5):
            side = [side[i] if i in (0, M) else tuple((side[i - 1][k] + 2 * side[i][k] + side[i + 1][k]) / 4 for k in (0, 1)) for i in range(M + 1)]
        # round in front and behind
        for i in range(4):
            k = (0.58, 0.82, 0.94, 0.99)[i]
            for j in (i, M - i):
                m, h = (side[j][0] + side[j][1]) / 2, (side[j][1] - side[j][0]) / 2 * k
                side[j] = (m - h, m + h)
        outline = [Vector((e[0], y, 0)) for e, y in zip(side, ys)] + [Vector((e[1], y, 0)) for e, y in reversed(list(zip(side, ys)))]
        N = len(outline)

        def grown(d, z):
            out = []
            for i, p in enumerate(outline):
                t = (outline[(i + 1) % N] - outline[i - 1]).normalized()
                o = Vector((t.y, -t.x, 0))
                o = -o if o.dot(p - Vector((sum(side[M // 2]) / 2, p.y, 0))) < 0 else o
                out.append(p + o * d + Vector((0, 0, z)))
            return out
        foot = lambda p: {'foot_' + x: 1 - soft(0.03, 0.09, p.y), 'ball_' + x: soft(0.03, 0.09, p.y)}
        self.sheet([grown(0.004, -0.009), grown(0.007, -0.002), grown(0.0045, 0.000), grown(0.0060, 0.007), grown(0.002, 0.0095)], 'leather', foot)
        # above and below, straight across from edge to edge
        for d, z, size in ((0.002, 0.0095, 0.8), (0.004, -0.009, 0.5)):
            g = grown(d, z)
            self.sheet([[g[i].lerp(g[N - 1 - i], k) for i in range(N // 2)] for k in (0, 0.5, 1)], 'leather', foot, False, size)
        FOOT = lambda y: Vector((s * (0.128 + 0.05 * (y + 0.04) * (0.25 if y > 0 else 0)), y, 0.006))
        for y, lean, wide in ((0.074, 0.10, 0.017), (0.046, 0.05, 0.015), (0.018, -0.10, 0.015), (-0.012, -0.30, 0.016)):
            self.strap(FOOT(y), (0, 1, lean), (s, 0, 0), 180 if s > 0 else 0, 360 if s > 0 else 180, 14, wide, 0.0045, on, most=0.13, other=0.045)
        self.strap((s * 0.124, -0.075, 0.000), (1, 0, 0), (0, 1, 0), 13, 62, 11, 0.017, 0.0075, on, off=0.001, most=0.2, other=0.06)
        H = lambda z: Vector((s * 0.122, -0.078, z))
        around = [rad(180 + 118 * (2 * i / 14 - 1)) for i in range(15)]

        def heel(z, off, shorter=1.0):
            out = []
            for a in around:
                a = math.pi + (a - math.pi) * shorter
                w = Vector((sin(a), cos(a), 0))
                out.append(H(z) + w * (far(H(z), w, 0.11, 0.05) + off))
            return out
        self.sheet([heel(0.004, 0.005), heel(0.034, 0.0055, 0.92), heel(0.060, 0.0065, 0.8), heel(0.063, -0.001, 0.78)], 'leather', on, False)
        for z, lean, wide in ((0.090, 0.24, 0.017), (0.122, -0.08, 0.017)):
            self.strap(H(z), (0, lean, 1), (0, 1, 0), 0, 360, 18, wide, 0.0045, on, most=0.105)
        d = Vector((s, 0.25, 0)).normalized()
        self.stud(H(0.112) + d * (far(H(0.112), d, 0.105) + 0.006), d, 0.010, 0.006, on)

    def head(self, eye):
        """The tails of the band behind, and the eyes. The band itself is under the helmet."""
        HEAD, far = {'Head': 1}, self.far
        at, r = eye
        for s in (-1, 1):
            c, look, t1 = Vector((s * at.x, at.y, at.z)), Vector((0, 1, -0.03)).normalized(), Vector((1, 0, 0))
            t2 = look.cross(t1)
            self.dome([[c + look * (r * cos(rad(g))) + (t1 * cos(TAU * k / 12) + t2 * sin(TAU * k / 12)) * r * sin(rad(g)) for k in range(12)] for g in (80, 50, 28, 12)] + [[c + look * r]], 'eye', HEAD)
        for s in (-1, 1):
            knot = Vector((0, -0.110, 1.700))
            self.sheet([[knot + Vector((s * (0.006 + 0.034 * v) + w * (0.013 + 0.015 * v), -0.004 - 0.075 * v ** 0.7 - (0.006 if w == 0 else 0), -0.050 - 0.125 * v * v)) for w in (-1, -0.5, 0, 0.5, 1)] for v in (0, 0.2, 0.4, 0.6, 0.8, 1)], 'team', HEAD, False)

    # ------------------------------------------------------------ art/weapons/helmet.py, finer
    def helmet(self):
        HEAD, at = {'Head': 1}, Vector((0, 0.006, 1.700))
        wide, drop = (lambda a: mix(0.092, 0.105, rear(a))), (lambda a: mix(0.016, 0.040, rear(a)))
        h = Helmet(Builder(), seg=48)
        go = lambda q: at + Vector(q)
        ring = lambda place: [go(place(a)) for a in h.ang]

        def dent(a, t):
            """Two blows that have been taken"""
            return sum(d * math.exp(-((math.atan2(sin(a - w), cos(a - w))) / 0.20) ** 2 - ((t - m) / 0.13) ** 2) for w, m, d in ((2.2, 0.62, 0.009), (5.3, 0.45, 0.007), (0.75, 0.80, 0.005)))
        bowl = lambda t: (lambda a: tuple(c * (1 - dent(a, t) * 7) if i < 2 else c - dent(a, t) * 0.4 for i, c in enumerate(h.bowl(a, t))))
        band = lambda d, dz: (lambda a: (h.bowl(a, 1.0)[0] * (1 + d), h.bowl(a, 1.0)[1] * (1 + d), h.bowl(a, 1.0)[2] + dz))
        bend = lambda a: 0.014 * math.exp(-(math.atan2(sin(a - 5.24), cos(a - 5.24)) / 0.22) ** 2) + 0.008 * math.exp(-(math.atan2(sin(a - 2.6), cos(a - 2.6)) / 0.3) ** 2)

        def brim(d, dz):
            return lambda a: ((h.out(a) + d * wide(a)) * sin(a), (h.out(a) + d * wide(a)) * cos(a), h.low(a) - drop(a) * d ** 1.3 + dz - bend(a) * d * d)
        self.dome([ring(band(-0.012, 0.030)), ring(bowl(0.86)), ring(bowl(0.70)), ring(bowl(0.53)), ring(bowl(0.36)), ring(bowl(0.18)), [go((0, 0, h.top))]], 'bronze', HEAD, 1.15)
        self.sheet([ring(band(-0.012, 0.031)), ring(band(0.034, 0.028)), ring(band(0.045, 0.014)), ring(band(0.040, -0.002))], 'bronze', HEAD, size=1.2)
        self.sheet([ring(brim(0.06, -0.003)), ring(brim(0.50, 0)), ring(brim(0.87, 0)), ring(brim(0.92, 0.0065)), ring(brim(1.0, 0.004)), ring(brim(1.0, -0.004)), ring(brim(0.88, -0.007))], 'bronze', HEAD, size=1.15)
        inner = lambda wall, t: (lambda a: h.bowl(a, t, wall))
        self.sheet([ring(brim(0.88, -0.007)), ring(brim(0.4, -0.007)), ring(lambda a: (*h.bowl(a, 1.0, 0.007)[:2], h.low(a) - 0.008)), ring(inner(0.012, 0.40))], 'dark', HEAD, size=0.5)
        self.visor(h, go, HEAD)
        # the fin, its front curls forward, and the comb on top of it
        high = lambda s: 0.072 - 0.030 * max(0, s) + 0.004 * min(0, s)
        n = 20

        def fin(side):
            rows = []
            for lift, thick in ((0, 0.018), (0.14, 0.0125), (0.86, 0.0115), (0.90, 0.014), (1.0, 0.008)):
                row = []
                for k in range(n):
                    s = mix(-0.86, 0.84, k / (n - 1))
                    p = h.over(s, high(s) * lift if lift else -0.005)
                    p.y += 0.020 * max(0, (-s - 0.4) / 0.46) * lift ** 1.5
                    row.append(go((side * thick * (0.45 if k in (0, n - 1) else 0.9 if k in (1, n - 2) else 1), p.y, p.z)))
                rows.append(row)
            return rows
        a, c = fin(1), fin(-1)
        self.sheet(a + [c[-1]], 'bronze', HEAD, False)
        self.sheet(c, 'bronze', HEAD, False)
        # its front and its end
        for k in (0, n - 1):
            self.sheet([[r[k] for r in a], [r[k] for r in c]], 'bronze', HEAD, False)
        # horse hair: a full comb, the strands are in its picture and its upper edge is torn
        dice, N = random.Random(3), 84
        size = [1 + dice.uniform(-0.075, 0.05) for _ in range(N)]
        thick = [1 + dice.uniform(-0.16, 0.12) for _ in range(N)]

        def comb(side):
            rows = []
            for lift, w0 in ((0, 0.011), (0.4, 0.033), (0.8, 0.042), (1.0, 0.014)):
                row = []
                for k in range(N):
                    t = k / (N - 1)
                    s = mix(-0.84, 1.30, t)
                    p = h.over(min(s, 0.84), high(min(s, 0.84)) - 0.012)
                    d = (p - Vector((0, 0, -0.03))).normalized()
                    p.y += 0.004 * max(0, (-s - 0.4) / 0.46)
                    fall = max(0, s - 0.84) / 0.46
                    p += Vector((0, -0.075, -0.105)) * fall
                    d = (d + Vector((0, -0.30 - 0.10 * lift, -0.5 * fall))).normalized()
                    p += d * lift * (0.088 + 0.012 * t) * (1 - 0.45 * fall) * (1 + (size[k] - 1) * lift)
                    e = min(1, (0.35 + 3.0 * (min(k, N - 1 - k) / (N - 1)) ** 0.5) if min(k, N - 1 - k) < 6 else 1)
                    row.append(go((side * w0 * (1 - 0.45 * fall) * e * (1 + (thick[k] - 1) * (0.3 + lift)), p.y, p.z)))
                rows.append(row)
            return rows
        a, c = comb(1), comb(-1)
        self.sheet(a + [c[-1]], 'hair', HEAD, False, 1.1)
        self.sheet(c, 'hair', HEAD, False, 1.1)
        for k in (0, N - 1):
            self.sheet([[r[k] for r in a], [r[k] for r in c]], 'hair', HEAD, False)

    def visor(self, h, go, HEAD):
        def at(a, v, wall):
            w = rad(a)
            r = h.out(w) + 0.006 - wall + 0.012 * max(0, 1 - abs(a) / 14) ** 1.4
            r += 0.019 * max(0, (v - 0.62) / 0.38) ** 1.6 - 0.012 * sin(math.pi * min(1, v / 0.75)) + 0.005 * soft(0.885, 0.91, v)
            return go((r * sin(w), r * cos(w), mix(h.low(w) - 0.007, -0.158 + 0.055 * (abs(a) / 112) ** 2, v)))
        COL = [-112, -102, -92, -83, -74, -62, -50, -38, -26, -20, -13, -8, -4, 0, 4, 8, 13, 20, 26, 38, 50, 62, 74, 83, 92, 102, 112]
        ROW = [0, 0.10, 0.235, 0.37, 0.505, 0.62, 0.77, 0.885, 0.905, 1.0]
        eyes = [(-74, -62), (-62, -50), (-50, -38), (-38, -26), (26, 38), (38, 50), (50, 62), (62, 74)]
        HOLES = {(i, COL.index(a)) for i in (1, 2, 3) for a, _ in eyes} - {(3, COL.index(-74)), (3, COL.index(62))}
        self.island += 1
        front, back = self.island, self.island + 1
        self.island += 1
        flat = lambda a, v: (rad(a) * 0.15, -v * 0.17)

        def cells(wall, island, mat, size):
            ids = {(i, j): self.corner(at(COL[j], ROW[i], wall), HEAD) for i in range(len(ROW)) for j in range(len(COL))}
            rims = {}
            face = lambda c, uv: self.faces.append((c, mat, uv, island, size, 1.0))
            for i in range(len(ROW) - 1):
                for j in range(len(COL) - 1):
                    c = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
                    uv = [flat(COL[b], ROW[a]) for a, b in c]
                    if (i, j) not in HOLES:
                        face([ids[q] for q in c], uv)
                        continue
                    n, rim, ruv = 12, [], []
                    for k in range(n):
                        w = TAU * k / n + math.pi * 1.25
                        a, v = mix(COL[j], COL[j + 1], 0.5 + 0.33 * cos(w)), mix(ROW[i], ROW[i + 1], 0.5 + 0.36 * sin(w))
                        rim.append(self.corner(at(a, v, wall), HEAD))
                        ruv.append(flat(a, v))
                    rims[i, j] = rim, ruv
                    for q in range(4):                # a corner of the cell and the quarter of the hole in front of it
                        first = 3 * q
                        for k in range(first - 1, first + 2):
                            face([ids[c[q]], rim[(k + 1) % n], rim[k % n]], [uv[q], ruv[(k + 1) % n], ruv[k % n]])
                        face([ids[c[q]], ids[c[(q + 1) % 4]], rim[(first + 2) % n]], [uv[q], uv[(q + 1) % 4], ruv[(first + 2) % n]])
            return ids, rims
        a, ra = cells(0, front, 'bronze', 1.3)
        c, rc = cells(0.006, back, 'dark', 0.4)
        for q, (rim, _) in ra.items():
            self.island += 1
            for k in range(12):
                m = (k + 1) % 12
                self.faces.append(([rim[k], rim[m], rc[q][0][m], rc[q][0][k]], 'bronze', ((k * .004, 0), (k * .004 + .004, 0), (k * .004 + .004, .006), (k * .004, .006)), self.island, 0.7, 1.0))
        last = len(ROW) - 1
        rim = [(last, j) for j in range(len(COL))]
        for line in (rim, [(i, 0) for i in range(len(ROW))], [(i, len(COL) - 1) for i in range(len(ROW))]):
            self.sheet([[self.verts[a[q]] for q in line], [self.verts[c[q]] for q in line]], 'bronze', HEAD, False)
        for d in (-101, 101):
            p = at(d, 0.62, 0)
            self.stud(p, Vector((p.x, p.y, 0)), 0.009, 0.007, HEAD)

    # ------------------------------------------------------------ one mesh of it
    def outward(self, bm, piece):
        """Each piece is one skin whose faces agree with each other: turned as a whole, away from the body. The inside of the helmet looks in."""
        for v in [v for v in bm.verts if not v.link_faces]:
            v.co = v.co                               # stays, or the weights would move on
        bm.normal_update()
        sides, middle = {}, Vector((0, 0.0, 1.70))
        for f in bm.faces:
            c = f.calc_center_median()
            if c.z > 1.60 and f.material_index != KINDS.index('eye'):
                # fin and comb stand on the middle line: to their side
                way = Vector((c.x, 0, 0)) if 0.0015 < abs(c.x) < 0.047 and (c - middle).length > 0.166 and c.z > 1.66 else c - middle
            elif 0.008 < c.z < 0.011 and abs(f.normal.z) > 0.99:
                way = Vector((0, 0, 1))              # the sole of a sandal is seen from above, where the foot is
            else:
                way = c - self.near.find(c)[0]
            sides[f[piece]] = sides.get(f[piece], 0) + f.normal.dot(way) * f.calc_area() * (-1 if f.material_index == KINDS.index('dark') else 1)
        for f in bm.faces:
            if sides[f[piece]] < 0:
                f.normal_flip()

    def build(self):
        """Its materials are its kinds. Corner colours `info`: kind, chance of the piece, tint. Places in the picture: `metres` as made, `UVMap` to be packed."""
        me = bpy.data.meshes.new('gear')
        ob = bpy.data.objects.new('gear', me)
        bpy.context.scene.collection.objects.link(ob)
        for k in KINDS:
            me.materials.append(bpy.data.materials.get(k) or bpy.data.materials.new(k))
        bm = bmesh.new()
        info, metres, uv = bm.loops.layers.float_color.new('info'), bm.loops.layers.uv.new('metres'), bm.loops.layers.uv.new('UVMap')
        piece = bm.faces.layers.int.new('piece')
        vs = [bm.verts.new(p) for p in self.verts]
        dice = random.Random(11)
        chance = [dice.random() for _ in range(self.island + 1)]
        for ids, mat, uvs, island, size, tint in self.faces:
            if len(set(ids)) < len(ids):
                continue
            face = bm.faces.new([vs[i] for i in ids])
            face.material_index, face.smooth, face[piece] = KINDS.index(mat), True, island
            for loop, (a, c) in zip(face.loops, uvs):
                loop[info] = (KINDS.index(mat) / 16, chance[island], tint, 1)
                loop[metres].uv = (a, c)
                # pieces lie apart, so that packing sees them as what they are
                loop[uv].uv = (a * size + (island % 40) * 5, c * size + (island // 40) * 5)
        self.outward(bm, piece)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3], quad_method='SHORT_EDGE')
        bm.verts.index_update()
        bm.to_mesh(me)
        bm.free()
        me.set_sharp_from_angle(angle=rad(52))
        for i, w in enumerate(self.bones):
            w = dict(sorted(w.items(), key=lambda k: -k[1])[:4])
            total = sum(w.values())
            for n, k in w.items():
                if k / total > 0.001:
                    (ob.vertex_groups.get(n) or ob.vertex_groups.new(name=n)).add([i], k / total, 'REPLACE')
        return ob
