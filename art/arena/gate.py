"""Arena gate: 3.0 m clear opening flanked by two monumental stone piers with curving
open-to-sky Roman voussoir half-arches so the top-down camera always sees who walks through.
Inner arena-facing side looks along +Z in glTF (-Y in Blender)."""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import (
    ArenaBuilder,
    add_block,
    add_plain_box,
    add_sand_drift,
    finish_arena,
    fresh,
    scale_tint,
    stone_tint,
    turn,
)

NAME = "gate"


def add_voussoir(b, sign, angle_deg0, angle_deg1, r_in, r_out, z_pivot, x_pivot, half_y, tint):
    """Add one closed beveled curved Roman arch voussoir wedge block (open-to-sky half-arch!).
    Angles measured upward from horizontal on the pier side toward the open center."""
    # Center of arch curvature sits at (x_pivot, z_pivot); pier inner face is at radius r_in.
    # For sign = +1 (right pier), arch curves LEFT (-X) and UP (+Z) as angle increases from 0 -> 50 deg.
    a0 = math.radians(angle_deg0)
    a1 = math.radians(angle_deg1)
    # Build 4-ring beveled wedge along Y from -half_y to +half_y
    bev = 0.015

    def ring_at_y(y, inset_r, inset_a):
        aa0 = a0 + inset_a
        aa1 = a1 - inset_a
        ri = r_in + inset_r
        ro = r_out - inset_r
        # Counter-clockwise in XZ
        pts = [
            (x_pivot - sign * ri * math.cos(aa0), y, z_pivot + ri * math.sin(aa0)),
            (x_pivot - sign * ro * math.cos(aa0), y, z_pivot + ro * math.sin(aa0)),
            (x_pivot - sign * ro * math.cos(aa1), y, z_pivot + ro * math.sin(aa1)),
            (x_pivot - sign * ri * math.cos(aa1), y, z_pivot + ri * math.sin(aa1)),
        ]
        if sign < 0:
            pts.reverse()
        return pts

    r0 = ring_at_y(-half_y, bev, 0.014)
    r1 = ring_at_y(-half_y + bev, 0.0, 0.0)
    r2 = ring_at_y(+half_y - bev, 0.0, 0.0)
    r3 = ring_at_y(+half_y, bev, 0.014)
    b.loft([r0, r1, r2, r3], "stone", [(scale_tint(tint, 0.92), tint), (tint, tint), (tint, scale_tint(tint, 0.92))])


def build_pier(b, sign, seed_base):
    """Build one monumental stone gate pier (sign = -1 left, +1 right).
    Inner jamb is at X = sign * 1.50; outer side is at X = sign * 2.35."""
    x_in = sign * 1.500
    x_out = sign * 2.350
    x0, x1 = (x_in, x_out) if sign > 0 else (x_out, x_in)

    # Recessed dark mortar core inside pier (leaving portcullis slot clear!)
    cx0, cx1 = (x_in + 0.07, x_out - 0.02) if sign > 0 else (x_out + 0.02, x_in - 0.07)
    add_plain_box(b, cx0, cx1, -0.38, 0.38, 0.004, 2.28, mat="stone", tint=(0.48, 0.44, 0.39))

    # Ground plinth course (Z = 0.00..0.42)
    px0, px1 = (x_in + 0.015, x_out + 0.03) if sign > 0 else (x_out - 0.03, x_in - 0.015)
    add_block(b, px0, px1, -0.440, 0.440, 0.000, 0.420, mat="stone", bev=0.018, tint=stone_tint(seed_base), bot_ao=0.78)

    # Pier shaft in 3 vertical ashlar courses (Z = 0.435..2.12), split around portcullis guide groove!
    courses = [(0.435, 0.990, 1), (1.005, 1.560, 2), (1.575, 2.120, 3)]
    for z0, z1, ci in courses:
        add_block(b, x0, x1, -0.420, -0.088, z0, z1, mat="stone", bev=0.015, tint=stone_tint(seed_base + ci), bot_ao=0.88)
        add_block(b, x0, x1, 0.088, 0.420, z0, z1, mat="stone", bev=0.015, tint=stone_tint(seed_base + ci + 4), bot_ao=0.88)
        gx0, gx1 = (x_in + 0.085, x_out) if sign > 0 else (x_out, x_in - 0.085)
        add_block(b, gx0, gx1, -0.078, 0.078, z0, z1, mat="stone", bev=0.010, tint=stone_tint(seed_base + ci + 2), bot_ao=0.82)

    # Molded pier impost / capital collar (Z = 2.135..2.31), flush on arena side
    add_block(b, x0, x1, -0.432, 0.432, 2.135, 2.310, mat="stone", bev=0.018, bev_top=0.024, tint=stone_tint(seed_base + 5))

    # True curved Roman open-to-sky split arch: 3 beveled voussoir stones curving gracefully upward & inward!
    # Arch center at X = 0.0, Z = 2.28; r_in = 1.50 (matches jamb at 0 deg!), r_out = 2.26.
    # Spanning 2 deg..34 deg => inner tip reaches X = +-1.50*cos(34) = +-1.24 m, leaving 2.48 m OPEN SKY!
    # Nothing leans over the arena (half_y = 0.38 <= 0.42 pier depth)!
    add_voussoir(b, sign, 1.5, 12.0, 1.49, 2.28, 2.28, 0.0, 0.39, stone_tint(seed_base + 6))
    add_voussoir(b, sign, 13.2, 23.5, 1.49, 2.24, 2.28, 0.0, 0.38, stone_tint(seed_base + 0))
    add_voussoir(b, sign, 24.7, 34.5, 1.49, 2.16, 2.28, 0.0, 0.36, stone_tint(seed_base + 7))

    # Heavy forged iron guide strap wrapping around the upper arena corner of the pier (Z = 1.94..2.06)
    bx0, bx1 = (x_in - 0.008, x_in + 0.24) if sign > 0 else (x_in - 0.24, x_in + 0.008)
    add_block(b, bx0, bx1, -0.448, -0.402, 1.94, 2.06, mat="iron", bev=0.006, tint=0.94)
    # Iron rivet heads on the strap
    b.rivet((x_in + sign * 0.06, -0.448, 2.00), (0, -1, 0), r=0.018, h=0.012, mat="iron", n=5, tint=1.0)
    b.rivet((x_in + sign * 0.18, -0.448, 2.00), (0, -1, 0), r=0.018, h=0.012, mat="iron", n=5, tint=1.0)

    # Organic tapered sand drift at the arena-side foot (-Y) of the pier
    add_sand_drift(b, x0 + 0.01, x1 - 0.01, y_wall=-0.440, depth=0.27, height=0.16, segs=4, seed=seed_base, taper_l=True, taper_r=True)


def build():
    b = ArenaBuilder()

    build_pier(b, -1.0, seed_base=1)
    build_pier(b, +1.0, seed_base=5)

    # Flush weathered stone threshold flagstones across the 3.0 m passageway with central portcullis groove
    slab_xs = [(-1.49, -0.52, 2), (-0.49, 0.49, 0), (0.52, 1.49, 7)]
    for x0, x1, seed in slab_xs:
        add_block(b, x0, x1, -0.42, -0.08, 0.000, 0.044, mat="stone", bev=0.012, tint=stone_tint(seed, 0.92), bot_ao=0.82)
        add_block(b, x0, x1, 0.08, 0.42, 0.000, 0.044, mat="stone", bev=0.012, tint=stone_tint(seed + 3, 0.92), bot_ao=0.82)

    return b.build(NAME, sharp=34)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((3.6, -4.8, 3.0), (0.0, 0.0, 1.35), 46),
        sun_close=225,
        most=1200,
    )


if __name__ == "__main__":
    main()
