"""Arena broken stone column: 0.45 m radius, ~0.9 m high, fractured unevenly across top
with exposed angular stone planes, fallen rubble shards, and windblown sand. At most 800 triangles."""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import (
    ArenaBuilder,
    add_block,
    add_sand_drift,
    circle,
    finish_arena,
    fresh,
    scale_tint,
    stone_tint,
    turn,
)

NAME = "columnBroken"


def fracture_z(angle):
    """Uneven shattered height across the broken column top (0.66 m to 0.95 m)."""
    return (
        0.82
        + 0.105 * math.cos(angle - 0.55)
        + 0.040 * math.sin(2.0 * angle + 0.9)
        - 0.025 * math.cos(3.0 * angle - 0.4)
    )


def build():
    b = ArenaBuilder()

    # 1. Matching square stone plinth (0.90 x 0.90 m, Z = 0.00..0.24) with a cracked corner
    plinth_wear = [
        (0.020, 0.020, -0.026),
        (0.0, 0.0, 0.0),
        (0.0, 0.0, 0.0),
        (0.0, 0.0, -0.008),
    ]
    add_block(
        b, -0.450, 0.450, -0.450, 0.450, 0.000, 0.240,
        mat="stone", bev=0.018, tint=stone_tint(0), bot_ao=0.78, top_wear=plinth_wear,
    )

    # 2. Matching molded circular torus base (12-sided, Z = 0.215..0.44, sunk cleanly inside plinth)
    t_base = stone_tint(3)
    base_rings = [
        circle(0.420, 0.215, 12),
        circle(0.448, 0.285, 12),
        circle(0.436, 0.345, 12),
        circle(0.395, 0.390, 12),
        circle(0.405, 0.440, 12),
    ]
    b.loft(base_rings, "stone", [
        (scale_tint(t_base, 0.84), t_base),
        (t_base, scale_tint(t_base, 0.94)),
        (scale_tint(t_base, 0.86), scale_tint(t_base, 0.96)),
        (scale_tint(t_base, 0.96), t_base),
    ])

    # 3. Fluted broken lower drum (12 flutes = 24 pts) rising to jagged multi-tiered fractured crown
    n = 24
    r_bot, r_mid, r_top_edge, r_fracture_in = [], [], [], []
    for k in range(n):
        a = 2.0 * math.pi * k / n
        ca, sa = math.cos(a), math.sin(a)
        r = 0.394 if (k % 2 == 0) else 0.356
        zf = fracture_z(a)
        r_bot.append((r * ca, r * sa, 0.430))
        r_mid.append(((r - 0.003) * ca, (r - 0.003) * sa, 0.430 + (zf - 0.430) * 0.65))
        r_lip = r - (0.018 if (k % 3 == 0) else 0.008)
        r_top_edge.append((r_lip * ca, r_lip * sa, zf))
        r_in = 0.170 + 0.042 * math.sin(2.0 * a + 0.4)
        z_in = zf + 0.052 * math.cos(a - 0.55) - 0.042 * abs(math.sin(a + 0.3))
        r_fracture_in.append((r_in * ca, r_in * sa, z_in))

    apex = [(0.060, 0.045, 0.920)]

    t_drum = stone_tint(1)
    t_shear_bright = stone_tint(5, 1.04)  # bright freshly-sheared inner rock planes
    t_shear_dark = stone_tint(4, 0.86)    # contrasting shadowed fracture facets
    b.loft([r_bot, r_mid, r_top_edge, r_fracture_in, apex], "stone", [
        (scale_tint(t_drum, 0.88), t_drum),
        (t_drum, scale_tint(t_drum, 0.96)),
        (t_drum, t_shear_bright),
        (t_shear_dark, t_shear_bright),
    ])

    # 4. Three fallen angular stone rubble shards cleanly OUTSIDE the plinth (zero z=0 overlap!)
    chunks = [
        (-0.62, -0.465, -0.34, -0.14, 0.00, 0.125, 2),
        (0.30, 0.52, -0.62, -0.465, 0.00, 0.095, 7),
        (-0.24, -0.04, -0.63, -0.475, 0.00, 0.080, 5),
    ]
    for x0, x1, y0, y1, z0, z1, seed in chunks:
        c_wear = [(0.014, 0.0, -0.032), (0.0, 0.012, -0.012), (-0.018, 0.0, 0.014), (0.0, -0.012, -0.025)]
        add_block(b, x0, x1, y0, y1, z0, z1, mat="stone", bev=0.012, tint=stone_tint(seed), bot_ao=0.80, top_wear=c_wear)

    # 5. Soft windblown sand banked along one side of the plinth
    add_sand_drift(b, -0.42, 0.42, y_wall=-0.450, depth=0.18, height=0.11, segs=4, seed=6, taper_l=True, taper_r=True)

    return b.build(NAME, sharp=32)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((1.9, -2.2, 1.45), (0.0, 0.0, 0.42), 50),
        sun_close=225,
        most=800,
    )


if __name__ == "__main__":
    main()
