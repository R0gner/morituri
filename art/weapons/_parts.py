"""What several weapons have: blades, poles, leather around a grip. Not a model of its own."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *


def blade(b, rows, mid=0.0, body=0.78, notch=None, mat='iron'):
    """Two edges and a point. rows: (height, half width, width of the ground edge, half thickness).
    mid: how much thicker the middle is, less than nothing makes a groove.
    notch: (row, depth), a place where the edge on the side of +X is broken. The last row is the point."""
    rings = []
    for i, (z, w, g, t) in enumerate(rows[:-1]):
        r = w - (notch[1] if notch and notch[0] == i else 0)
        m = t + mid * min(1, t / rows[0][3])
        rings.append([(r, 0, z), (w - g, t, z), (0, m, z), (g - w, t, z), (-w, 0, z), (g - w, -t, z), (0, -m, z), (w - g, -t, z)])
    rings.append([(0, 0, rows[-1][0])])
    b.loft(rings, 'iron' if mat is None else mat, 1.0, sides=[1, body, body, 1, 1, body, body, 1])


class Pole:
    """One turned shape from the foot to the head. Only the material changes on the way."""

    def __init__(self, r, sides=8, bend=lambda z: (0, 0), oval=1.0):
        self.r, self.n, self.bend, self.oval = r, sides, bend, oval
        self.rings, self.mats, self.tints = [], [], []

    def ring(self, z, r=None, mat='wood', tint=1.0, tilt=0):
        """mat and tint are for the stretch that ends here."""
        x, y = self.bend(z)
        r = self.r if r is None else r
        pts = [(0, 0, z)] if r == 0 else circle(r, z, self.n, tilt=tilt, sy=self.oval)
        self.rings.append([(px + x, py + y, pz) for px, py, pz in pts])
        if len(self.rings) > 1:
            self.mats.append(mat)
            self.tints.append(tint)
        return self

    def wrap(self, z0, z1, turns=6, mat='leather', wood=0.9, slant=0.010, thick=0.007):
        """Leather wound around it: a slanted step for every turn."""
        r, step = self.r, (z1 - z0) / turns
        self.ring(z0, r, 'wood', wood)
        self.ring(z0, r + thick, mat, 0.6)
        for k in range(turns):
            z = z0 + k * step
            if k:
                self.ring(z + 0.004, r + thick + 0.001, mat, 0.45, slant)
            self.ring(z + step * 0.85, r + thick * 0.65, mat, (1.0, 0.8), slant if k < turns - 1 else 0)
        return self.ring(z1, r, mat, 0.6)

    def band(self, z0, z1, r, mat='bronze', tint=1.0, before=('wood', 0.9)):
        """A ring of metal around it."""
        c = min(0.005, (z1 - z0) / 3)
        self.ring(z0, self.r, *before).ring(z0, r - c, mat, 0.6 * tint).ring(z0 + c, r, mat, 0.85 * tint)
        return self.ring(z1 - c, r, mat, tint).ring(z1, r - c, mat, tint).ring(z1, self.r, mat, 0.6 * tint)

    def build(self, b):
        b.loft(self.rings, self.mats, self.tints)


def strip(b, points, half=0.011, thick=0.002, mat='leather', tint=0.9):
    """A loose end of leather. points: where it runs."""
    b.loft([[(x - thick, y - half, z), (x + thick, y - half, z), (x + thick, y + half, z), (x - thick, y + half, z)]
            for x, y, z in points], mat, tint)


def nodes(ob, tip, pommel, grip2=None):
    empty('tip', (0, 0, tip), ob)
    empty('pommel', (0, 0, pommel), ob)
    if grip2 is not None:
        empty('grip2', (0, 0, grip2), ob)


LYING = turn(x=-90)                                   # on its side: the point along +Y, the edge along +X


def grown(polygon, by, most):
    """The same polygon with its edges moved outwards, for a dark line around paint. Sharp points move at most so far."""
    n = len(polygon)
    area = sum(polygon[i - 1][0] * polygon[i][1] - polygon[i][0] * polygon[i - 1][1] for i in range(n))
    out = []
    for i, (x, y) in enumerate(polygon):
        (px, py), (qx, qy) = polygon[i - 1], polygon[(i + 1) % n]
        a, c = Vector((y - py, px - x)).normalized(), Vector((qy - y, x - qx)).normalized()
        m = (a + c).normalized() * (1 if area > 0 else -1)
        far = min(most, by / max(0.2, abs(m.dot(a))))
        out.append((x + m.x * far, y + m.y * far))
    return out
