"""Helmet of a Thracian: a small pointed brim, a fin like that of a fish, a feather on each side. npm run art -- helmetFins
Origin: the middle of the head. The face looks along +Y (glTF -Z), up is +Z."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _helmet import *

fresh()
b = Builder()

h = Helmet(b)
# the brim ends in a point above the eyes
h.shell(lambda a: 0.032 + 0.062 * max(0, cos(a)) ** 5 + 0.030 * rear(a) ** 3, lambda a: 0.010 + 0.024 * rear(a) - 0.010 * max(0, cos(a)) ** 5,
        dents=((3, 23, .011), (3, 22, .006), (3, 24, .006), (4, 23, .007), (2, 23, .005)), bends=(4,))

# --- cheek pieces, open in front: the face is seen
for s in (-1, 1):
    def cheek(a, v, wall):
        w = rad(s * a)
        r = h.out(w) + 0.005 - wall - 0.010 * sin(math.pi * v)
        return (r * sin(w), r * cos(w), mix(h.low(w) - 0.007, -0.150 + 0.0009 * abs(a - 58), v))
    # the front line swings back at the eye and forward at the jaw
    front = [38, 48, 44, 26, 20, 24]
    V = [0, 0.18, 0.42, 0.62, 0.82, 1.0]
    grid = lambda wall: [[cheek(mix(f, 112, k / 4), v, wall) for k in range(5)] for f, v in zip(front, V)]
    b.slab(grid(0), grid(WALL), 'bronze', lambda i, j: 0.7 if j == 0 or i == 0 else 0.92)
    for a, v in ((100, 0.35), (62, 0.72)):
        x, y, z = cheek(a, v, 0)
        b.rivet((x * 1.012, y * 1.012, z), (x, y, 0), 0.010, 0.007, 'bronze', 6)

# --- the fin: spines with skin between them, higher towards the back
SPINES = 8
N = 2 * SPINES + 1
spine = lambda k: k % 2 == 0
def fin(side):
    g = []
    for lift, wide in ((0, 0.015), (0.5, 0.011), (1.0, 0.007)):
        row = []
        for k in range(N):
            t = k / (N - 1)
            s = mix(-0.80, 0.86, t)
            tall = (0.040 + 0.085 * sin(math.pi * min(1, t * 0.75 + 0.05)) ** 1.5) * (1 if spine(k) else 0.76)
            p = h.over(s, tall * lift if lift else -0.005)
            p.y -= 0.045 * lift * (0.3 + t)
            row.append((side * wide * (1.25 if spine(k) else 0.5), p.y, p.z))
        g.append(row)
    return g
b.slab(fin(1), fin(-1), 'team', lambda i, j: [0.55, 0.8, 1.0][i] * (1 if spine(j) else 0.7))
h.ridge(-0.84, 0.90, 11, ((0, 0.024), (0.7, 0.022), (1.0, 0.017)), lambda s: 0.012, 'bronze', [0.6, 0.9, 1.0], foot=-0.0075)

# --- a feather in a bronze tube on each side, wide enough to be seen from above
M = 11
for s in (-1, 1):
    x0, y0, z0 = h.bowl(rad(s * 96), 0.90)
    way = lambda t: Vector((x0 + s * (0.012 + 0.200 * t), y0 - 0.02 * t - 0.130 * t * t, z0 + 0.030 + 0.170 * t - 0.085 * t * t))
    tube = lambda t, r: [way(t) + Vector((0, r * cos(q), r * sin(q))) for q in [2 * math.pi * k / 8 for k in range(8)]]
    b.loft([tube(-0.10, 0.012), tube(-0.04, 0.017), tube(0.13, 0.015), tube(0.15, 0.011)], 'bronze', [0.8, 1.0, 0.8])
    A, B = [], []
    for k in range(M):
        t = mix(0.12, 1.0, k / (M - 1))
        w = 0.055 * sin(math.pi * min(1, 0.12 + 0.86 * (k / (M - 1)) ** 0.8)) ** 0.7
        jag = 0.80 if k % 2 else 1.0                  # the vane is split
        c = way(t)
        across = Vector((s * 0.25, 1.0, 0.0)).normalized()
        up = Vector((-s * 0.45, 0.10, 0.9)).normalized()
        cells = [(-w * jag, 0.0015, -0.012), (-w * 0.5, 0.003, -0.004), (0, 0.007, 0), (w * 0.5, 0.003, -0.004), (w * jag, 0.0015, -0.012)]
        A.append([c + across * q + up * (e + o) for q, o, e in cells])
        B.append([c + across * q + up * (e - o) for q, o, e in cells])
    b.slab(A, B, 'team', lambda i, j: (1.0 if j != 2 else 0.55) * (1 if i % 2 else 0.8))

h.fits()
ob = b.build('helmetFins', sharp=34)
finish('helmetFins', ob, [turn(at=(0, 0, 0.17))], turn(at=(0, 0, 0.158)), CLOSE, sun_close=15, most=3700)
