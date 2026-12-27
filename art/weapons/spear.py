"""Short spear: a broad leaf on a short pole, for one hand. npm run art -- spear
Origin: the grip. The point along +Z (glTF +Y), an edge along +X."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _parts import *

fresh()
b = Builder()

TIP, POMMEL = 0.98, -0.62

p = Pole(0.026)
p.ring(POMMEL, 0).ring(POMMEL + 0.05, 0.017, 'bronze', 0.8).ring(POMMEL + 0.10, 0.034, 'bronze', 1.0)
p.ring(POMMEL + 0.125, 0.034, 'bronze', 0.9).ring(POMMEL + 0.135, 0.026, 'bronze', 0.7)
p.wrap(-0.13, 0.13, 7)
p.band(0.50, 0.53, 0.035)
p.ring(0.534, 0.031, 'iron', 0.6).ring(0.66, 0.024, 'iron', (0.6, 0.8)).ring(0.69, 0.018, 'iron', 0.7)
p.build(b)

# the leaf: wide shoulders far back, a rib in the middle
blade(b, [(0.615, 0.022, 0.006, 0.012), (0.650, 0.052, 0.016, 0.012), (0.690, 0.066, 0.020, 0.011), (0.735, 0.066, 0.020, 0.011),
          (0.780, 0.060, 0.019, 0.010), (0.788, 0.0585, 0.019, 0.010), (0.796, 0.057, 0.019, 0.010), (0.88, 0.037, 0.015, 0.008),
          (TIP, 0, 0, 0)], mid=0.009, notch=(5, 0.013))
for s in (-1, 1):
    b.rivet((0, s * 0.028, 0.575), (0, s, 0), 0.010, 0.007, 'bronze')

# leather straps tied under the head, their ends hang loose
p = [circle(0.034, z, 8) for z in (0.425, 0.432, 0.458, 0.465)]
b.loft(p, 'leather', [0.6, 1.0, 0.6])
strip(b, [(0.033, 0.004, 0.445), (0.046, 0.010, 0.415), (0.050, 0.004, 0.36), (0.060, -0.004, 0.31)], 0.012)
strip(b, [(0.026, -0.020, 0.445), (0.036, -0.030, 0.41), (0.037, -0.034, 0.36), (0.032, -0.042, 0.335)], 0.010)

ob = b.build('spear', sharp=13)
nodes(ob, TIP, POMMEL)
finish('spear', ob, [turn(z=-38, at=(-0.12, -0.15, 0.08)) @ LYING],
       turn(z=20, at=(0, 0, 0.6)) @ turn(y=24), ((0.75, -1.35, 1.6), (0.22, 0, 0.88), 30), sun_close=278)
