"""Helmet of a secutor: dark iron, smooth, without a brim, two round eyes and a low brush. npm run art -- helmetLow
Origin: the middle of the head. The face looks along +Y (glTF -Z), up is +Z."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _helmet import *

fresh()
b = Builder()

h = Helmet(b, front=0.140, side=0.126, back=0.156, brow=0.050, mat='iron')
# no brim in front and at the sides, a guard for the neck at the back
h.shell(lambda a: 0.012 + 0.075 * max(0, (rear(a) - 0.55) / 0.45) ** 1.2, lambda a: 0.004 + 0.030 * max(0, (rear(a) - 0.55) / 0.45),
        dents=((3, 24, .011), (3, 23, .006), (3, 25, .006), (4, 24, .007), (2, 24, .005)), tint=0.40)

# --- the face: a smooth mask that ends in a point at the chin, two round holes and nothing else
def mask(a, v, wall):
    w = rad(a)
    r = h.out(w) + 0.004 - wall + 0.014 * max(0, 1 - abs(a) / 16) * (0.4 + 0.6 * v)
    r -= 0.030 * max(0, v - 0.45) ** 1.5 * (1 - 0.3 * abs(a) / 118)
    return (r * sin(w), r * cos(w), mix(h.low(w) - 0.005, -0.168 + 0.075 * (abs(a) / 118) ** 1.6, v))
COL = [-118, -96, -74, -56, -45, -19, -8, 0, 8, 19, 45, 56, 74, 96, 118]
ROW = [0, 0.10, 0.36, 0.48, 0.70, 0.90, 1.0]
SEAM = 0.32
b.slab([[mask(a, v, 0) for a in COL] for v in ROW], [[mask(a, v, WALL) for a in COL] for v in ROW], 'iron',
       lambda i, j: SEAM if i == 0 else 0.46 if i < 6 else 0.62, {(1, 4), (1, 9)}, hole=0.80, frame=0.46)

# bronze: a ring around each eye, a strip down the nose, hinges
def around(a0, v0, grow, lift):
    out = []
    for k in range(10):
        t = 2 * math.pi * k / 10
        x, y, z = mask(a0 + 10.4 * grow * cos(t), v0 + 0.104 * grow * sin(t), -lift)
        out.append((x, y, z))
    return out
for a0 in (-32, 32):
    inner, outer = 1.02, 1.42
    A = [around(a0, 0.23, g, l) for g, l in ((inner, -0.0055), (inner, 0.005), (outer, 0.005), (outer, -0.0055))]
    b.hoop([[A[q][k] for q in range(4)] for k in range(10)], 'bronze', [0.6, 0.9, 1.0, 0.7])
def nose(v, w):
    return [mask(-w, v, 0.003), mask(-w * 0.8, v, -0.005), mask(0, v, -0.006), mask(w * 0.8, v, -0.005), mask(w, v, 0.003)]
b.loft([nose(0.03, 7), nose(0.36, 4), nose(0.75, 4), nose(0.97, 7)], 'bronze', [0.9, 0.95, 1.0])
for a in (-104, 104):
    for v in (0.22, 0.60):
        x, y, z = mask(a, v, 0)
        b.rivet((x, y, z), (x, y, 0), 0.011, 0.007, 'bronze', 6)

# --- a low ridge of bronze and a short thick brush, cut straight, wider than long
low = lambda s: 0.020
h.ridge(-0.80, 0.80, 11, ((0, 0.027), (0.7, 0.026), (1.0, 0.022)), low, 'bronze', [0.6, 0.9, 1.0], foot=-0.0085)
h.hair(-0.72, 0.72, 39, lambda s: 0.012, lambda t: 0.052, ((0, 0.018), (0.7, 0.043), (1.0, 0.037)), tilt=0)

h.fits()
ob = b.build('helmetLow', sharp=38)
finish('helmetLow', ob, [turn(at=(0, 0, 0.17))], turn(at=(0, 0, 0.168)), CLOSE, sun_close=15, most=3700)
