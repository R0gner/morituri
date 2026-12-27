"""Greatsword, for both hands: long and straight, a wide guard, a second pair of hooks on the blade. npm run art -- greatsword
Origin: the leading hand, behind the guard. The point along +Z (glTF +Y), the edge along +X."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _parts import *

fresh()
b = Builder()

TIP, POMMEL, GRIP2 = 1.12, -0.40, -0.21

G = 0.018
blade(b, [(0.10, 0.034, 0.007, 0.014), (0.232, 0.032, 0.007, 0.014), (0.240, 0.046, G, 0.013), (0.45, 0.046, G, 0.0125), (0.690, 0.044, G, 0.012),
          (0.700, 0.044, G, 0.012), (0.710, 0.044, G, 0.012), (0.95, 0.040, G, 0.011), (1.03, 0.034, G, 0.010), (TIP, 0, 0, 0)],
      mid=-0.006, notch=(5, 0.013))
# hooks that catch another blade
for s in (-1, 1):
    b.loft([[(s * x, y * t, z + d) for y, d in ((-1, -h), (1, -h), (1, h), (-1, h))]
            for x, z, h, t in ((0.026, 0.205, 0.022, 0.010), (0.055, 0.215, 0.016, 0.009))] + [[(s * 0.088, 0, 0.255)]], 'iron', [0.75, 1.0])

# --- the guard: a bar that gets wider and bends towards the blade
def bar(x, z, h, t):
    return [(x, y * t, z + d * h) for y, d in ((-1, -0.5), (-0.5, -1), (0.5, -1), (1, -0.5), (1, 0.5), (0.5, 1), (-0.5, 1), (-1, 0.5))]
b.loft([bar(-0.200, 0.128, 0.020, 0.020), bar(-0.190, 0.125, 0.024, 0.024), bar(-0.165, 0.115, 0.015, 0.015), bar(-0.05, 0.092, 0.017, 0.017), bar(-0.032, 0.090, 0.026, 0.028),
        bar(0.032, 0.090, 0.026, 0.028), bar(0.05, 0.092, 0.017, 0.017), bar(0.165, 0.115, 0.015, 0.015), bar(0.190, 0.125, 0.024, 0.024), bar(0.200, 0.128, 0.020, 0.020)],
       'bronze', [0.9, 0.9, 0.85, 0.8, 0.95, 0.8, 0.85, 0.9, 0.9])

# --- the long grip: leather, a ring of bronze between the hands
p = Pole(0.020, oval=0.9)
p.ring(-0.345, 0.020)
p.wrap(-0.325, -0.125, 6)
p.band(-0.118, -0.092, 0.030, before=('leather', 0.6))
p.wrap(-0.085, 0.065, 5, wood=0.5)
p.ring(0.075, 0.020, 'leather', 0.6)
p.build(b)
# a thick disc as counterweight, its face to the same side as the flat of the blade
def disc(y, r, n=12):
    return [(r * cos(2 * math.pi * k / n), y, -0.368 + r * sin(2 * math.pi * k / n)) for k in range(n)]
b.loft([disc(-0.030, 0.022), disc(-0.024, 0.040), disc(-0.010, 0.050), disc(0.010, 0.050), disc(0.024, 0.040), disc(0.030, 0.022)], 'bronze',
       [0.75, 0.9, 1.0, 0.9, 0.75])
for s in (-1, 1):
    b.rivet((0, s * 0.030, -0.368), (0, s, 0), 0.014, 0.008, 'iron')

ob = b.build('greatsword', sharp=13)
nodes(ob, TIP, POMMEL - 0.018, GRIP2)
finish('greatsword', ob, [turn(z=-38, at=(-0.25, -0.3, 0.08)) @ LYING],
       turn(z=20, at=(0, 0, 1.10)) @ turn(y=203), ((0.80, -1.85, 1.75), (-0.20, 0, 0.75), 38), sun_close=275)
