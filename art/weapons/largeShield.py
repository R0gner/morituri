"""Large shield, a scutum: a tall bent board, bound in colour, with a boss and lightning. npm run art -- largeShield
Origin: the grip. The face looks along +Y (glTF -Z), up is +Z."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _parts import *

fresh()
b = Builder()

WIDE, TALL = 0.72, 1.06                               # along the bend, and up
BEND = 0.36                                           # radius of the bend
MID, THICK = 0.050, 0.016                             # from the grip to the back of the middle
W, H, ROUND = WIDE / 2 - 0.014, TALL / 2 - 0.014, 0.05

def place(u, v, out=0.0):
    """u along the bend, v up, out: away from the front."""
    a = u / BEND
    r = BEND + out
    return (r * sin(a), MID + THICK - BEND + r * cos(a), v)

COLS = [-0.27, -0.18, -0.09, 0, 0.09, 0.18, 0.27]     # where it is allowed to bend
corner = lambda sx, sy: [(sx * (W - ROUND + ROUND * p), sy * (H - ROUND + ROUND * q)) for p, q in ((1, 0), (0.72, 0.72), (0, 1))]
right, top, left, low = corner(1, 1), corner(-1, 1)[::-1], corner(-1, -1), corner(1, -1)[::-1]
outline = right + [(u, H) for u in reversed(COLS)] + top + left + [(u, -H) for u in COLS] + low

# --- the paint: in each quarter a bolt of lightning that comes from the boss, and a wing
def quarter(sx, sy, pts):
    return [(sx * x, sy * y) for x, y in pts]
BOLT = [(0.035, 0.150), (0.075, 0.150), (0.125, 0.300), (0.165, 0.285), (0.225, 0.455), (0.120, 0.350), (0.090, 0.365)]
WING = [(0.125, 0.030), (0.305, 0.075), (0.318, 0.165), (0.250, 0.135), (0.245, 0.200), (0.180, 0.130), (0.165, 0.165), (0.115, 0.085)]
paint = [quarter(sx, sy, s) for sx in (-1, 1) for sy in (-1, 1) for s in (BOLT, WING)]
dark = [grown(s, 0.012, 0.022) for s in paint]          # a line around it, so that it is seen on white and yellow too

def painted(u, v):
    if any(inside((u, v), s) for s in paint):
        return 'bone', 0.95
    return ('leather', 0.8) if any(inside((u, v), s) for s in dark) else ('team', 0.95)

board(b, outline, lambda u, v: place(u, v), lambda u, v: place(u, v, -THICK),
      painted, shapes=paint + dark, lines=[((u, -H), (u, H)) for u in COLS], back_lines=[((u, -H), (u, H)) for u in COLS],
      back_look=lambda u, v: ('wood', 0.8 + 0.12 * (int((u + 9) / 0.09) % 2)))

# --- the binding: cloth in the colour of the player, so that it is seen from straight above as well,
#     bronze at the corners, and a cut in the upper edge
def edge(u, v, nu, nv, cut=0.0):
    out = []
    for d, o in ((-0.020, -0.030), (-0.020, 0.011), (0.006, 0.011), (0.014 - cut, 0.001), (0.014 - cut, -0.020), (0.006, -0.030)):
        out.append(place(u + nu * d, v + nv * d, o))
    return out
rim, metal, n = [], [], len(outline)
for i, (u, v) in enumerate(outline):
    (pu, pv), (qu, qv) = outline[i - 1], outline[(i + 1) % n]
    a, c = Vector((v - pv, pu - u)).normalized(), Vector((qv - v, u - qu)).normalized()
    m = (a + c).normalized()
    m = m / max(0.5, m.dot(a))
    rim.append(edge(u, v, m.x, m.y))
    metal.append('bronze' if abs(u + qu) > 0.54 and abs(v + qv) > 0.8 else 'team')
    if v == H and u == 0.18:
        metal += ['team'] * 3
        rim += [edge(0.150, H, 0, 1), edge(0.142, H - 0.016, 0, 1), edge(0.136, H, 0, 1)]
b.hoop(rim, metal, [0.6, 0.85, 1.0, 1.0, 0.8, 0.6])

# --- the boss: a plate, a dome, a rib up and down
def plate(out, shrink):
    """Follows the bend, its corners are cut off."""
    rows = ((-0.125, 0.75), (-0.095, 1), (0.095, 1), (0.125, 0.75))
    return [[place(x * k * shrink, z * shrink, out) for x in (-0.115, -0.075, -0.035, 0.035, 0.075, 0.115)] for z, k in rows]
b.slab(plate(0.009, 0.96), plate(-0.005, 1), 'bronze', lambda i, j: 0.85)
def dome(rx, rz, y, n=16):
    return [(rx * cos(2 * math.pi * k / n), MID + THICK + y, rz * sin(2 * math.pi * k / n)) for k in range(n)]
b.loft([dome(0.070, 0.082, -0.002), dome(0.067, 0.079, 0.026), dome(0.046, 0.056, 0.052), [(0, MID + THICK + 0.064, 0)]], 'bronze', [(0.55, 0.9), 1.0, 1.0])
for s in (-1, 1):
    rib = lambda z, w, h: [(-w, MID + THICK - 0.004, s * z), (-w * 0.5, MID + THICK + h, s * z), (w * 0.5, MID + THICK + h, s * z), (w, MID + THICK - 0.004, s * z)]
    b.loft([rib(0.110, 0.021, 0.018), rib(0.36, 0.015, 0.014), rib(0.455, 0.022, 0.012), rib(0.475, 0.006, 0.006)], 'bronze', [0.9, 0.95, 1.0])
    for q in (-1, 1):
        b.rivet(place(s * 0.090, q * 0.095, 0.007), Vector(place(s * 0.09, 0, 1)) - Vector(place(s * 0.09, 0)), 0.010, 0.007, 'bronze', 5)

# --- the back: a bar across, leather where the hand is
def bar(x, w, t):
    y = MID + THICK - BEND + math.sqrt((BEND - THICK) ** 2 - x * x) - 0.005 if abs(x) > 0.08 else 0
    return [(x, y - t, -w * 0.7), (x, y - t * 0.7, -w), (x, y + t, -w), (x, y + t, w), (x, y - t * 0.7, w), (x, y - t, w * 0.7)]
L = [(-0.235, 0.026, 0.011), (-0.150, 0.026, 0.012), (-0.075, 0.018, 0.016)]
b.loft([bar(*s) for s in L] + [bar(x, w, t) for k in range(3) for x, w, t in ((-0.073 + 0.05 * k, 0.022, 0.020), (-0.029 + 0.05 * k, 0.019, 0.017))]
       + [bar(-x, w, t) for x, w, t in reversed(L)],
       ['wood'] * 2 + ['leather'] * 7 + ['wood'] * 2, [0.9, 1.0, 0.5, 1.0, 0.5, 1.0, 0.5, 1.0, 0.5, 1.0, 0.9])

ob = b.build('largeShield', sharp=28)
finish('largeShield', ob,
       [turn(x=90, at=(-0.75, 0.35, 0.10)), turn(at=(0.85, 0.35, 0.54)), turn(x=35, z=-20, at=(0.1, -0.9, 0.55))],
       turn(x=8, at=(0, 0, 0.53)), ((0.62, 1.75, 1.20), (0, 0, 0.50), 50), sun_close=140, most=1750)
