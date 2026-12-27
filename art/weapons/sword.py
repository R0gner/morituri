"""Sword, a gladius: short, very broad, a waist and a long point. npm run art -- sword
Origin: middle of the grip. The point along +Z (glTF +Y), the edge along +X."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _parts import *

fresh()
b = Builder()

TIP, POMMEL = 0.69, -0.16

blade(b, [(0.075, 0.050, 0.016, 0.012), (0.12, 0.052, 0.016, 0.012), (0.27, 0.043, 0.015, 0.0115), (0.350, 0.0425, 0.015, 0.011),
          (0.360, 0.0425, 0.015, 0.011), (0.370, 0.043, 0.015, 0.011), (0.47, 0.050, 0.017, 0.0105), (0.515, 0.047, 0.017, 0.010),
          (0.62, 0.021, 0.010, 0.007), (TIP, 0, 0, 0)], mid=0.005, notch=(4, 0.011))

# --- the guard: a thick half egg of wood with a bronze plate towards the blade
def oval(z, x, y, n=12):
    return circle(1, z, n, sx=x, sy=y)
b.loft([oval(0.046, 0.030, 0.022), oval(0.056, 0.056, 0.034), oval(0.074, 0.066, 0.038), oval(0.078, 0.066, 0.038)], 'wood', [0.7, 0.9, 0.9])
b.loft([oval(0.0765, 0.071, 0.042), oval(0.083, 0.071, 0.042), oval(0.0875, 0.064, 0.036)], 'bronze', [0.9, 1.0])

# --- the grip of bone, with room for four fingers, and the ball at the end
grip, tints = [], []
for k in range(4):
    z = -0.050 + 0.025 * k
    grip += [oval(z, 0.0215, 0.019, 8), oval(z + 0.0125, 0.0275, 0.0235, 8)]
grip.append(oval(0.050, 0.0215, 0.019, 8))
b.loft([oval(-0.058, 0.021, 0.019, 8)] + grip, 'bone', [0.6] + [(0.55, 1.0), (1.0, 0.55)] * 4)
b.loft([[(0, 0, POMMEL)], oval(-0.157, 0.017, 0.016), oval(-0.140, 0.036, 0.033), oval(-0.112, 0.044, 0.040), oval(-0.084, 0.036, 0.033),
        oval(-0.064, 0.022, 0.020), oval(-0.052, 0.022, 0.020)], 'wood', [0.6, 0.8, 0.95, 1.0, 0.8, 0.6])
b.loft([oval(-0.117, 0.0465, 0.0425), oval(-0.107, 0.0465, 0.0425)], 'bronze')
b.loft([oval(-0.156, 0.012, 0.012, 6), oval(-0.163, 0.012, 0.012, 6), oval(-0.167, 0.007, 0.007, 6)], 'bronze', 0.9)

ob = b.build('sword', sharp=20)
nodes(ob, TIP, POMMEL)
finish('sword', ob, [turn(z=-38, at=(-0.15, -0.2, 0.08)) @ LYING],
       turn(z=20, at=(0, 0, 0.68)) @ turn(y=205), ((0.50, -1.15, 0.95), (-0.14, 0, 0.42), 40), sun_close=275)
