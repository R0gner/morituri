"""Helmet of a murmillo: a wide brim, a visor with a grille, a high crest with a comb of horse hair. npm run art -- helmet
Origin: the middle of the head. The face looks along +Y (glTF -Z), up is +Z."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _helmet import *

fresh()
b = Builder()

h = Helmet(b)
h.shell(lambda a: mix(0.092, 0.105, rear(a)), lambda a: mix(0.016, 0.040, rear(a)),
        dents=((3, 6, .012), (3, 5, .007), (3, 7, .007), (4, 6, .008), (2, 6, .006)), bends=(25,))

# --- the visor: one closed plate with a keel, and holes in front of the eyes
def visor(a, v, wall):
    """a in degrees from the front, v = 0 at the top, 1 at the bottom."""
    w = rad(a)
    r = h.out(w) + 0.006 - wall + 0.012 * max(0, 1 - abs(a) / 14)
    r += 0.019 * max(0, (v - 0.62) / 0.38) ** 1.6 - 0.012 * sin(math.pi * min(1, v / 0.75)) + (0.005 if v > 0.9 else 0)
    return (r * sin(w), r * cos(w), mix(h.low(w) - 0.007, -0.158 + 0.055 * (abs(a) / 112) ** 2, v))
COL = [-112, -92, -74, -62, -50, -38, -26, -13, -6, 0, 6, 13, 26, 38, 50, 62, 74, 92, 112]
ROW = [0, 0.10, 0.235, 0.37, 0.505, 0.60, 0.78, 0.89, 0.91, 1.0]
HOLES = {(i, j) for i in (1, 2, 3) for j in (3, 4, 5, 6, 11, 12, 13, 14)} - {(3, 3), (3, 14)}
b.slab([[visor(a, v, 0) for a in COL] for v in ROW], [[visor(a, v, WALL) for a in COL] for v in ROW], 'bronze',
       lambda i, j: 0.55 if i == 0 else 0.62 if COL[j] == 0 else 0.92, HOLES, hole=0.70)
for a in (-101, 101):
    x, y, z = visor(a, 0.62, 0)
    b.rivet((x, y, z), (x, y, 0), 0.009, 0.007, 'bronze', 6)

# --- the crest: a high fin, its front curls forward, and the comb on top of it
high = lambda s: 0.072 - 0.030 * max(0, s) + 0.004 * min(0, s)
h.ridge(-0.86, 0.84, 11, ((0, 0.018), (0.12, 0.013), (0.9, 0.012), (1.0, 0.008)), high, 'bronze', [0.5, 0.7, 0.95, 1.0], lean=0.020)
h.hair(-0.84, 1.30, 71, lambda s: high(s) - 0.012, lambda t: 0.088 + 0.012 * t, ((0, 0.011), (0.66, 0.045), (1.0, 0.033)), tail=1.0)

h.fits()
ob = b.build('helmet', sharp=38)
finish('helmet', ob, [turn(at=(0, 0, 0.17))], turn(at=(0, 0, 0.158)), CLOSE, sun_close=15, most=3700)
