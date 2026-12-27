"""What the helmets have in common. The origin is the middle of a head of 0.24 m, the face looks along +Y (glTF -Z), up is +Z.
Angles go around the head: 0 is the front, 90 the right side (+X), 180 the back."""
from _parts import *

WALL = 0.007


def mix(a, c, t):
    return a + (c - a) * t


def rear(a):
    """0 in front, 1 at the back."""
    return (1 - cos(a)) / 2


class Helmet:
    def __init__(self, b, front=0.146, side=0.130, back=0.158, top=0.160, brow=0.040, nape=-0.062, seg=30, mat='bronze'):
        self.b, self.r, self.top, self.brow, self.nape, self.mat = b, (front, side, back), top, brow, nape, mat
        self.ang = [2 * math.pi * k / seg for k in range(seg)]
        self.rings, self.tints = [], []

    def out(self, a):
        """A smooth egg: how far away from the middle."""
        front, side, back = self.r
        f = front if cos(a) > 0 else back
        return f * side / math.hypot(f * sin(a), side * cos(a))

    def low(self, a):
        """Where the bowl ends: above the eyes in front, in the nape at the back."""
        return mix(self.brow, self.nape, rear(a) ** 1.6)

    def bowl(self, a, t, wall=0.0):
        """t = 0 is the top, 1 where it ends."""
        r, w, base = self.out(a) - wall, t * rad(90), self.low(a)
        return (r * sin(w) * sin(a), r * sin(w) * cos(a), base + (self.top - wall - base) * cos(w) ** 0.9)

    def ring(self, tint, place):
        self.rings.append([place(a) for a in self.ang])
        self.tints.append(tint)

    def shell(self, wide, drop, dents=(), bends=(), tint=1.0):
        """Bowl, band, brim and the inside, one closed shape. wide(a), drop(a): the brim.
        dents: (ring, place around it, depth), bends: places around the brim where it is bent."""
        def band(a, d, dz):
            x, y, z = self.bowl(a, 1.0)
            return (x * (1 + d), y * (1 + d), z + dz)

        def brim(d, dz):
            return lambda a: ((self.out(a) + d * wide(a)) * sin(a), (self.out(a) + d * wide(a)) * cos(a), self.low(a) - drop(a) * d ** 1.3 + dz)

        self.rings = [[(0, 0, self.top)]]
        for t in (0.22, 0.45, 0.66, 0.84):
            self.ring(tint, lambda a: self.bowl(a, t))
        self.ring(tint, lambda a: band(a, -0.012, 0.030))
        self.ring(0.6 * tint, lambda a: band(a, 0.035, 0.026))
        self.ring(0.95 * tint, lambda a: band(a, 0.045, 0.004))
        first = len(self.rings)
        for d, dz, k in ((0.10, -0.003, 0.6), (0.88, 0, (0.75, 0.95)), (0.93, 0.006, 0.9), (1, 0.004, 1), (1, -0.006, 1), (0.88, -0.008, 0.7)):
            self.ring(tuple(q * tint for q in k) if isinstance(k, tuple) else k * tint, brim(d, dz))
        self.ring(0.5, lambda a: (*self.bowl(a, 1.0, WALL)[:2], self.low(a) - 0.008))
        self.ring(0.3, lambda a: self.bowl(a, 0.62, WALL + 0.004))
        self.ring(0.3, lambda a: self.bowl(a, 0.30, WALL + 0.006))
        self.rings.append([(0, 0, self.top - WALL)])
        self.tints.append(0.3)
        for i, k, d in dents:
            x, y, z = self.rings[i][k]
            self.rings[i][k] = (x * (1 - d * 7), y * (1 - d * 7), z - d * 0.4)
        for k in bends:
            for i in range(first + 1, first + 6):
                x, y, z = self.rings[i][k]
                self.rings[i][k] = (x * 0.955, y * 0.955, z - 0.012)
        self.b.loft(self.rings, self.mat, self.tints)

    def over(self, s, h):
        """A point above the middle line: s = -1 the brow, 0 the top, 1 the nape, h: how high above the bowl."""
        p = Vector(self.bowl(0 if s < 0 else math.pi, abs(s)))
        return p + (p - Vector((0, 0, -0.03))).normalized() * h

    def ridge(self, first, last, n, rows, high, mat, tints, lean=0.0, foot=-0.005):
        """Something flat that stands on the middle line. rows: (part of the height, half width)."""
        def half(side):
            g = []
            for lift, wide in rows:
                row = []
                for k in range(n):
                    s = mix(first, last, k / (n - 1))
                    p = self.over(s, high(s) * lift if lift else foot)
                    p.y += lean * max(0, (-s - 0.4) / 0.46) * lift ** 1.5
                    row.append((side * wide * (0.45 if k in (0, n - 1) else 1), p.y, p.z))
                g.append(row)
            return g
        self.b.slab(half(1), half(-1), mat, lambda i, j: tints[i])

    def hair(self, first, last, n, foot, long, rows, tail=0.0, tilt=-0.30, start=0.004):
        """A comb of horse hair in the colour of the player, tuft beside tuft, no two next to each other alike.
        foot(s): how high above the bowl it begins. long(t): its length. last > 0.84: the rest is a tail that hangs down."""
        size, width, dark = (1.0, 0.93, 1.06, 0.97, 0.90, 1.07, 1.0), (1.0, 0.93, 1.05, 0.98, 0.91), (0.95, 1.0, 0.8, 0.9, 1.0, 0.75, 0.92)

        def half(side):
            g = []
            for lift, wide in rows:
                row = []
                for k in range(n):
                    t = k / (n - 1)
                    s = mix(first, last, t)
                    p = self.over(min(s, 0.84), foot(min(s, 0.84)))
                    d = (p - Vector((0, 0, -0.03))).normalized()
                    p.y += start * max(0, (-s - 0.4) / 0.46)
                    fall = max(0, s - 0.84) / 0.46
                    p += Vector((0, -0.075, -0.105)) * fall * tail
                    d = (d + Vector((0, tilt, -0.5 * fall))).normalized()
                    p += d * lift * long(t) * (1 - 0.45 * fall) * (1 if k % 2 else 0.91) * size[k % 7]
                    w = wide * (1 - 0.45 * fall) * (0.5 if k == 0 else 0.8 if k == 1 else 1)
                    w *= (1 if k % 2 or not lift else 0.86) * width[k % 5]
                    row.append((side * w, p.y, p.z))
                g.append(row)
            return g
        up = [0.40, 0.8, 1.0]
        self.b.slab(half(1), half(-1), 'team', lambda i, j: up[i] * (1 if j % 2 else 0.66) * dark[j % 7])

    def fits(self):
        """The room around a head 0.17 m wide, 0.20 m long and 0.24 m high."""
        tree = BVHTree.FromPolygons(self.b.verts, [f[0] for f in self.b.faces])
        near = min(tree.find_nearest(Vector((0.085 * sin(p) * sin(q), 0.10 * sin(p) * cos(q), 0.12 * cos(p))))[3]
                   for p in [i * math.pi / 24 for i in range(25)] for q in [i * math.pi / 24 for i in range(48)])
        print('MODEL   room around the head: %.1f mm' % (near * 1000))
        if near < 0.007:
            raise SystemExit('WRONG the helmet touches the head')


CLOSE = ((0.72, 1.00, 0.52), (0, -0.015, 0.165), 62)
