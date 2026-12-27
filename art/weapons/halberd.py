"""Halberd, for both hands. npm run art -- halberd
Origin: middle of the grip of the leading hand. Spike along +Z (glTF +Y), edge along +X."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _parts import *

BUTT, TOP = -0.97, 1.13          # the pole, 2.1 m
HEAD = 1.00                      # height of the middle of the blade
TIP = 1.60
GRIP2 = -0.56
R = 0.027

fresh()
b = Builder()

# --- the pole is one turned shape from the foot to the socket, only the material changes
p = Pole(R)
p.ring(BUTT - 0.045, 0).ring(BUTT, 0.024, 'iron', 0.65).ring(BUTT + 0.012, 0.034, 'iron', 0.65)
p.ring(BUTT + 0.085, 0.032, 'iron', 0.6).ring(BUTT + 0.095, R, 'iron', 0.6)
p.wrap(GRIP2 - 0.14, GRIP2 + 0.14)
p.wrap(-0.15, 0.15)
p.band(0.505, 0.545, 0.034, 'iron', 0.75)
p.band(0.80, 0.838, 0.042)
p.ring(0.842, 0.034, 'iron', 0.5).ring(1.09, 0.037, 'iron', 0.6)
p.ring(1.10, 0.044, 'bronze', 0.8).ring(1.135, 0.044, 'bronze', 1.0).ring(1.15, 0.030, 'bronze', 0.9)
p.build(b)

# --- the axe blade: a grid from the neck to the edge
UP, DOWN = 0.235, 0.305          # height of the two horns
U = [0, 0.25, 0.5, 0.76, 1, 1]           # the last but one is where the edge is ground
HALF = [0.016, 0.0145, 0.013, 0.012, 0.011, 0]
V = [-1, -0.9, -0.72, -0.5, -0.27, -0.05, 0.13, 0.19, 0.25, 0.42, 0.62, 0.8, 0.91, 1]
NOTCH = V.index(0.19)

def blade(u, v, ground=0):
    edge = 0.345 - 0.105 * abs(v) ** 2.2 - ground
    x = 0.02 + (edge - 0.02) * u
    tall = 0.058 + ((UP if v > 0 else DOWN) - 0.058) * u ** 2.1
    return x, HEAD + tall * v

A, B = [], []
for i, v in enumerate(V):
    ra, rb = [], []
    for j, u in enumerate(U):
        x, z = blade(u, v, 0.045 * (1 - 0.75 * v ** 4) if j == 4 else 0)
        if j == 4:
            z = HEAD + (z - HEAD) * 0.95
        if i == NOTCH and j == 5:
            x -= 0.017
        t = HALF[j]
        if i in (0, len(V) - 1):
            t = min(t, 0.004)
        ra.append((x, -t, z))
        rb.append((x, t, z))
    A.append(ra)
    B.append(rb)
SHADE = [0.60, 0.68, 0.72, 0.75, 0.78, 1.0]
b.slab(A, B, 'iron', lambda i, j: SHADE[j], strip=(4, 1.0))

# --- the hook at the back, a beak that bends down
def hook(x, z, angle, tall, t):
    a = math.radians(angle)
    d = (math.sin(a), math.cos(a))
    return [(x + d[0] * tall * s, y * t, z + d[1] * tall * s)
            for s, y in ((-1, -0.25), (-0.45, -1), (0.5, -1), (1, -0.25), (1, 0.25), (0.5, 1), (-0.45, 1), (-1, 0.25))]
b.loft([hook(-0.015, HEAD, 0, 0.060, 0.016), hook(-0.08, HEAD + 0.012, 4, 0.044, 0.015),
        hook(-0.145, HEAD + 0.005, -22, 0.040, 0.014), hook(-0.205, HEAD - 0.035, -48, 0.030, 0.012),
        [(-0.252, 0, HEAD - 0.135)]], 'iron', [0.65, 0.72, (0.75, 0.9), (0.9, 1.0)])

# --- the spike, four sided
def spike(z, w, t):
    return [(w, 0, z), (0, t, z), (-w, 0, z), (0, -t, z)]
b.loft([spike(1.12, 0.024, 0.022), spike(1.185, 0.022, 0.019), spike(1.245, 0.048, 0.019),
        spike(1.43, 0.034, 0.014), [(0, 0, TIP)]], 'iron', [0.6, (0.6, 0.85), (0.85, 0.95), 1.0])

# --- iron straps that hold the head on the wood, with rivets
for s in (-1, 1):
    def strap(z, w, y):
        return [(-w, s * 0.018, z), (-w * 0.75, s * y, z), (w * 0.75, s * y, z), (w, s * 0.018, z)]
    b.loft([strap(0.555, 0.010, 0.029), strap(0.585, 0.017, 0.033), strap(0.81, 0.017, 0.033)], 'iron', 0.62)
    for z in (0.60, 0.685, 0.77):
        b.rivet((0, s * 0.033, z), (0, s, 0), 0.0085, 0.006, 'iron', tint=0.95)
    b.rivet((0, s * 0.0335, 0.90), (0, s, 0), 0.013, 0.009, 'bronze')
    b.rivet((0, s * 0.0345, 1.04), (0, s, 0), 0.013, 0.009, 'bronze')

# --- worn: the end of the leather has come loose
strip(b, [(0.029, 0, -0.135), (0.041, 0.002, -0.175), (0.040, 0.008, -0.225), (0.052, 0.016, -0.265)])

ob = b.build('halberd', sharp=13)
nodes(ob, TIP, BUTT - 0.045, GRIP2)
finish('halberd', ob,
         [turn(z=-38, at=(-0.22, -0.3, 0.10)) @ LYING],
         turn(z=20, at=(0, 0, 0)) @ turn(x=0, y=24, at=(0, 0, 0.95)),
         ((1.0, -1.95, 2.2), (0.30, 0.0, 1.24), 28), sun_close=278)
