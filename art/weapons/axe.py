"""Axe, for one hand: a bearded blade, a hammer behind it, a bent handle. npm run art -- axe
Origin: the grip. The head along +Z (glTF +Y), the edge along +X."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _parts import *

fresh()
b = Builder()

TOP, POMMEL = 0.52, -0.22
MID = 0.42                                            # height of the eye the handle goes through

p = Pole(0.024, oval=0.95, bend=lambda z: (0.030 * sin(5.2 * (z + 0.06)) - 0.022 * (z + 0.06) / 0.5, 0))
p.ring(POMMEL, 0.022).ring(POMMEL + 0.012, 0.034, 'wood', 0.8).ring(POMMEL + 0.05, 0.030, 'wood', 0.9)
p.wrap(-0.13, 0.13, 7)
for z in (0.20, 0.27, 0.34):
    p.ring(z)
p.band(0.345, 0.365, 0.035)
p.ring(0.485).ring(TOP - 0.004, 0.022, 'wood', 1.0).ring(TOP, 0.016, 'wood', 1.0)
p.build(b)
X = p.bend(MID)[0]

# --- the head: one grid from the hammer through the eye to the edge
#           x, upper, lower, half thickness
COLUMNS = [(-0.098, 0.036, -0.036, 0.026), (-0.090, 0.043, -0.043, 0.032), (-0.064, 0.043, -0.043, 0.032), (-0.050, 0.032, -0.034, 0.026),
           (-0.030, 0.040, -0.044, 0.036), (0.030, 0.040, -0.044, 0.036), (0.052, 0.036, -0.036, 0.020), (0.095, 0.045, -0.052, 0.014),
           (0.140, 0.062, -0.092, 0.012), (0.170, 0.082, -0.155, 0.011), (0.214, 0.102, -0.195, 0)]
V = [0, 0.06, 0.25, 0.42, 0.47, 0.52, 0.75, 0.94, 1]
A, B = [], []
for i, v in enumerate(V):
    ra, rb = [], []
    for j, (x, up, low, t) in enumerate(COLUMNS):
        z = MID + low + (up - low) * v
        if j >= 9:                                    # the edge is a bow
            x += (0.040 if j == 10 else 0.030) * (1 - (2 * v - 1) ** 2)
        if j == 10 and i == 4:
            x -= 0.015
        d = t if 0 < i < len(V) - 1 else t * 0.55
        ra.append((X + x, -d, z))
        rb.append((X + x, d, z))
    A.append(ra)
    B.append(rb)
SHADE = [0.62, 0.7, 0.7, 0.55, 0.6, 0.6, 0.6, 0.68, 0.74, 0.78, 1.0]
b.slab(A, B, 'iron', lambda i, j: SHADE[j], strip=(9, 1.0))
for s in (-1, 1):
    b.rivet((X, s * 0.035, MID), (0, s, 0), 0.014, 0.008, 'bronze', 8)

# a loop of leather at the end
strip(b, [(-0.018, 0, -0.190), (-0.034, 0.004, -0.215), (-0.036, 0.008, -0.262), (-0.022, 0.006, -0.292), (-0.006, 0, -0.262), (-0.006, -0.002, -0.212)], 0.008, 0.003)

ob = b.build('axe', sharp=20)
nodes(ob, TOP, POMMEL)
finish('axe', ob, [turn(z=-38, at=(-0.1, -0.1, 0.08)) @ LYING],
       turn(z=20, at=(0, 0, 0.29)) @ turn(y=16), ((0.42, -0.98, 0.95), (0.13, 0, 0.42), 40), sun_close=278)
