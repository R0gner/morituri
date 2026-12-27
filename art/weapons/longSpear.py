"""Long spear, for both hands: a narrow blade with two wings below it and a tuft of horse hair. npm run art -- longSpear
Origin: the grip of the leading hand. The point along +Z (glTF +Y), an edge along +X."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _parts import *

fresh()
b = Builder()

TIP, POMMEL, GRIP2 = 1.70, -0.90, -0.55

p = Pole(0.026)
# a heavy foot of iron, square, so that it is not taken for the point
p.ring(POMMEL, 0.020).ring(POMMEL + 0.015, 0.036, 'iron', 0.55).ring(POMMEL + 0.12, 0.034, 'iron', 0.55).ring(POMMEL + 0.135, 0.026, 'iron', 0.5)
p.wrap(GRIP2 - 0.12, GRIP2 + 0.12, 6)
p.wrap(-0.14, 0.14, 7)
for z in (0.40, 0.75):                                # bronze rings along the pole
    p.band(z, z + 0.028, 0.033)
p.band(1.10, 1.135, 0.036)
p.ring(1.139, 0.031, 'iron', 0.6).ring(1.27, 0.022, 'iron', (0.6, 0.8)).ring(1.31, 0.016, 'iron', 0.8)
p.build(b)

# a long narrow blade, four sided, made to go through things
blade(b, [(1.245, 0.018, 0.006, 0.012), (1.285, 0.036, 0.013, 0.014), (1.32, 0.038, 0.014, 0.014), (1.470, 0.032, 0.013, 0.012),
          (1.480, 0.0315, 0.013, 0.012), (1.490, 0.031, 0.013, 0.012), (1.60, 0.022, 0.010, 0.009), (TIP, 0, 0, 0)], mid=0.010, notch=(4, 0.011))

# the wings that keep it from going in too deep
for s in (-1, 1):
    wing = lambda x, z, h, t: [(s * x, -t, z - h), (s * x, t, z - h), (s * x, t, z + h), (s * x, -t, z + h)]
    b.loft([wing(0.015, 1.185, 0.024, 0.012), wing(0.060, 1.195, 0.018, 0.011), wing(0.095, 1.220, 0.014, 0.009), [(s * 0.118, 0, 1.262)]],
           'iron', [0.75, 0.85, 1.0])

# --- the tuft: tied on under the head, its hair falls towards the hands
N = 14
def hair(z, r, jag=0.0, thin=1.0):
    return [(r * (thin if k % 2 else 1) * cos(2 * math.pi * k / N), r * (thin if k % 2 else 1) * sin(2 * math.pi * k / N), z + (jag * (0.6 + 0.4 * (k % 3)) if k % 2 else 0))
            for k in range(N)]
b.loft([hair(1.098, 0.030), hair(1.080, 0.040), hair(1.03, 0.058, thin=0.86), hair(0.95, 0.066, 0.035, 0.72), hair(0.965, 0.030, 0.02)], 'cloth',
       [0.5, (0.6, 0.9), (0.9, 1.0), 0.4])
b.loft([circle(0.051, z, 10) for z in (1.066, 1.070, 1.084, 1.088)], 'leather', [0.6, 1.0, 0.6])

ob = b.build('longSpear', sharp=13)
nodes(ob, TIP, POMMEL, GRIP2)
finish('longSpear', ob, [turn(z=-38, at=(-0.27, -0.33, 0.08)) @ LYING],
       turn(z=20, at=(0, 0, 0.9)) @ turn(y=20), ((0.95, -1.75, 2.4), (0.36, 0, 1.45), 26), sun_close=278)
