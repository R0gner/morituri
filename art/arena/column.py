"""Arena fluted stone column: 0.45 m radius (0.90 m across), 3.0 m high, at most 800 triangles.
Square plinth, molded base, 12-flute shaft in stacked drums, Doric capital with recessed
circular top medallion/dowel socket and chipped corner so it reads as a round column from above."""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import (
    ArenaBuilder,
    add_block,
    circle,
    finish_arena,
    fresh,
    scale_tint,
    stone_tint,
    turn,
)

NAME = "column"


def fluted_ring(r_outer, r_inner, z, n_flutes=12):
    pts = []
    n = n_flutes * 2
    for k in range(n):
        a = 2.0 * math.pi * k / n
        r = r_outer if (k % 2 == 0) else r_inner
        pts.append((r * math.cos(a), r * math.sin(a), z))
    return pts


def build():
    b = ArenaBuilder()

    # 1. Square stone plinth (0.90 x 0.90 m, Z = 0.00..0.24)
    add_block(b, -0.450, 0.450, -0.450, 0.450, 0.000, 0.240, mat="stone", bev=0.018, tint=stone_tint(0), bot_ao=0.78)

    # 2. Molded circular Roman torus base (12-sided, Z = 0.23..0.44)
    t_base = stone_tint(3)
    base_rings = [
        circle(0.420, 0.230, 12),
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

    # 3. 12-flute gently tapered shaft in 3 distinct stone drums with recessed drum seams (Z = 0.43..2.58)
    d1, d2, d3 = stone_tint(1), stone_tint(5), stone_tint(4)
    seam = (0.50, 0.46, 0.40)
    shaft_rings = [
        fluted_ring(0.394, 0.356, 0.430, 12),
        fluted_ring(0.388, 0.350, 1.135, 12),
        fluted_ring(0.365, 0.342, 1.150, 12),
        fluted_ring(0.382, 0.346, 1.165, 12),
        fluted_ring(0.370, 0.336, 1.855, 12),
        fluted_ring(0.350, 0.328, 1.870, 12),
        fluted_ring(0.366, 0.332, 1.885, 12),
        fluted_ring(0.352, 0.320, 2.580, 12),
    ]
    b.loft(shaft_rings, "stone", [
        (scale_tint(d1, 0.88), d1),
        (d1, seam),
        (seam, d2),
        (d2, scale_tint(d2, 0.95)),
        (d2, seam),
        (seam, d3),
        (d3, scale_tint(d3, 0.98)),
    ])

    # 4. Doric echinus flare collar (12-sided, Z = 2.56..2.77)
    t_cap = stone_tint(2)
    cap_rings = [
        circle(0.350, 2.560, 12),
        circle(0.385, 2.635, 12),
        circle(0.438, 2.735, 12),
        circle(0.442, 2.775, 12),
    ]
    b.loft(cap_rings, "stone", [
        (scale_tint(t_cap, 0.84), t_cap),
        (t_cap, scale_tint(t_cap, 0.98)),
        (scale_tint(t_cap, 0.98), t_cap),
    ])

    # 5. Square beveled abacus slab (0.86 x 0.86 m, Z = 2.76..2.94) with distinct battle-chipped corner
    abacus_wear = [
        (0.0, 0.0, 0.0),
        (-0.035, 0.035, -0.042),
        (0.0, 0.0, -0.008),
        (0.0, 0.0, 0.0),
    ]
    add_block(
        b, -0.430, 0.430, -0.430, 0.430, 2.760, 2.940,
        mat="stone", bev=0.018, bev_top=0.026, tint=stone_tint(0), bot_ao=0.88, top_wear=abacus_wear,
    )

    # 6. Raised circular Roman entablature seat ring & dark central dowel socket on top of abacus!
    # Makes the column unmistakably read as a round classical column from straight above at 90 px/m!
    t_ring = stone_tint(6)
    top_rings = [
        circle(0.335, 2.936, 12),
        circle(0.320, 2.996, 12),
        circle(0.245, 3.000, 12),
        circle(0.215, 2.968, 12),
        circle(0.095, 2.962, 12),
        circle(0.075, 2.915, 12),  # dark central iron-pin dowel socket
    ]
    b.loft(top_rings, "stone", [
        (scale_tint(t_ring, 0.86), t_ring),
        (t_ring, scale_tint(t_ring, 1.05)),
        (t_ring, scale_tint(t_ring, 0.78)),
        (scale_tint(t_ring, 0.74), scale_tint(t_ring, 0.68)),
        (scale_tint(t_ring, 0.45), scale_tint(t_ring, 0.35)),
    ])

    return b.build(NAME, sharp=36)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((2.8, -3.5, 2.3), (0.0, 0.0, 1.45), 48),
        sun_close=225,
        most=800,
    )


if __name__ == "__main__":
    main()
