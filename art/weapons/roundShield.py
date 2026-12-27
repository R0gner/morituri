"""Round shield: bent wood in planks, a bronze rim and boss, a star that is left out of the paint. npm run art -- roundShield
Origin: the grip. The face looks along +Y (glTF -Z), up is +Z."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _parts import *

fresh()
b = Builder()

R = 0.375                                             # to the outside of the rim
WOOD = 0.350                                          # the boards end inside the rim
DOME, BACK, THICK = 0.085, 0.045, 0.016
RAYS = 8
PLANKS = [-0.203, -0.069, 0.071, 0.199]               # the gaps, not quite even
TONE = [0.84, 1.0, 0.86, 0.96, 0.78]
GAP, DEEP = 0.0055, 0.006

def face(u, v):
    return BACK + THICK - DOME * (u * u + v * v) / (R * R)

on = lambda r, deg: (r * cos(rad(deg)), r * sin(rad(deg)))
half = lambda x: math.sqrt(WOOD ** 2 - x * x)
gap = lambda u: any(abs(u - g) < 1e-4 for g in PLANKS)
tone = lambda u: TONE[sum(u > g for g in PLANKS)]

# the outline has a point wherever a gap ends
cuts = [g + d for g in PLANKS for d in (-GAP, 0, GAP)]
ends = [(x, s * half(x)) for x in cuts for s in (-1, 1)]
outline = ends + [p for p in (on(WOOD, 9 * k) for k in range(40)) if min(math.dist(p, e) for e in ends) > 0.020]
outline.sort(key=lambda p: math.atan2(p[1], p[0]))
star = [on(0.315 if k % 2 == 0 else 0.150, 90 + 180 / RAYS * k) for k in range(2 * RAYS)]
dark = grown(star, 0.013, 0.026)                      # a line around it, so that it is seen on white and yellow too
ring = [on(0.23, 45 * k + 22.5) for k in range(8)]
def painted(u, v):
    if inside((u, v), star):
        return 'bone', tone(u)
    return ('leather', 0.8) if inside((u, v), dark) else ('team', tone(u))

board(b, outline,
      lambda u, v: (u, face(u, v) - (DEEP if gap(u) else 0), v),
      lambda u, v: (u, face(u, v) - THICK, v),
      lambda u, v: (*painted(u, v), lambda x, _, t: 0.3 if gap(x) else t),
      shapes=[star, dark, ring], lines=[((x, -half(x)), (x, half(x))) for x in cuts],
      back_lines=[((g, -half(g)), (g, half(g))) for g in PLANKS] + [((p, z), (q, z)) for p, q in zip(PLANKS, PLANKS[1:]) for z in (-0.16, 0, 0.16)],
      back_look=lambda u, v: ('wood', 1.7 * tone(u) - 0.7))

# --- the rim, a closed bronze ring, with a cut from a blade
CUT = 60
y0 = face(R, 0)
rim = []
for deg in sorted([9 * k for k in range(40) if abs(9 * k - CUT) > 4] + [CUT - 2.6, CUT, CUT + 1.8]):
    prof = [(R - 0.036, y0 - 0.020), (R - 0.036, y0 + 0.0135), (R - 0.009, y0 + 0.012), (R, y0 - 0.002), (R - 0.005, y0 - 0.022)]
    if deg == CUT:
        prof = [(r - (0.019 if r > R - 0.02 else 0), y) for r, y in prof]
    rim.append([(*on(r, deg)[:1], y, on(r, deg)[1]) for r, y in prof])
b.hoop(rim, 'bronze', [0.55, 0.85, 1.0, 1.0, 0.7])
for k in range(8):
    x, z = on(R - 0.0205, 45 * k + 22.5)
    b.rivet((x, y0 + 0.012, z), (0, 1, 0), 0.010, 0.007, 'bronze', 5)

# --- the boss, a clean dome on a flange
top = face(0, 0)
N = 18
turned = lambda r, y: [(r * cos(2 * math.pi * k / N), y, r * sin(2 * math.pi * k / N)) for k in range(N)]
b.loft([turned(0.104, face(0.104, 0) - 0.004), turned(0.101, top + 0.004), turned(0.072, top + 0.007), turned(0.067, top + 0.024),
        turned(0.046, top + 0.047), [(0, top + 0.060, 0)]], 'bronze', [0.6, 0.85, (0.5, 0.85), 1.0, 1.0])
for k in range(4):
    x, z = on(0.087, 45 + 90 * k)
    b.rivet((x, top + 0.005, z), (0, 1, 0), 0.009, 0.007, 'bronze', 5)

# --- the back: a wooden bar from top to bottom, wrapped in leather where the hand is
def bar(z, w, y, t):
    return [(-w, y - t * 0.7, z), (-w * 0.7, y - t, z), (w * 0.7, y - t, z), (w, y - t * 0.7, z), (w, y + t, z), (-w, y + t, z)]
rear = lambda z: face(0, z) - THICK
L = [(-0.290, 0.026, rear(0.29) - 0.004, 0.009), (-0.200, 0.026, rear(0.20) - 0.006, 0.011), (-0.075, 0.017, 0.002, 0.015)]
b.loft([bar(*s) for s in L] + [bar(z, w, 0, t) for k in range(3) for z, w, t in ((-0.073 + 0.05 * k, 0.021, 0.019), (-0.029 + 0.05 * k, 0.0185, 0.0165))]
       + [bar(-z, w, y, t) for z, w, y, t in reversed(L)],
       ['wood'] * 2 + ['leather'] * 7 + ['wood'] * 2, [0.8, 0.85, 0.5, 1.0, 0.5, 1.0, 0.5, 1.0, 0.5, 0.85, 0.8])
for s in (-1, 1):
    b.rivet((0, rear(0.245) - 0.0145, s * 0.245), (0, -1, 0), 0.010, 0.007, 'iron', 4)

ob = b.build('roundShield')
finish('roundShield', ob,
       [turn(x=90, at=(-0.75, 0.35, 0.05)),                               # lies on the sand
        turn(at=(0.85, 0.35, 0.40)),                                      # as it is carried, looks up in the picture
        turn(x=35, z=-20, at=(0.1, -0.9, 0.45))],                         # tilted, as in a bash or a throw
       turn(x=12, at=(0, 0, 0.372)), ((0.42, 1.30, 0.92), (0, 0.02, 0.36), 50), sun_close=140, most=1750)
