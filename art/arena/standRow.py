"""Arena stone stands row: 4 m long, three stone seating steps rising away from the arena.
Inner arena-facing side looks along +Z in glTF (-Y in Blender). Origin on ground at center."""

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
    stone_tint,
    turn,
)

NAME = "standRow"


def build():
    b = ArenaBuilder()

    # Solid recessed structural stone core under the 3 tiers
    add_plain_box(b, -1.992, 1.992, -1.16, 1.18, 0.004, 0.38, mat="stone", tint=(0.48, 0.44, 0.39))
    add_plain_box(b, -1.992, 1.992, -0.36, 1.18, 0.384, 0.83, mat="stone", tint=(0.48, 0.44, 0.39))
    add_plain_box(b, -1.992, 1.992, 0.44, 1.18, 0.834, 1.28, mat="stone", tint=(0.48, 0.44, 0.39))

    # Tier 1 (front step, Y in [-1.20, -0.38], Z = 0.00..0.45): riser + 4 weathered seating slabs
    add_block(b, -2.000, 0.04, -1.175, -0.39, 0.000, 0.340, mat="stone", bev=0.014, tint=stone_tint(1, 0.86), bot_ao=0.78)
    add_block(b, 0.055, 2.000, -1.175, -0.39, 0.000, 0.340, mat="stone", bev=0.014, tint=stone_tint(2, 0.86), bot_ao=0.78)
    t1_slabs = [(-2.000, -1.04, 3), (-1.022, -0.02, 0), (-0.002, 1.06, 4), (1.078, 2.000, 6)]
    for i, (x0, x1, seed) in enumerate(t1_slabs):
        wear = [(0.0, 0.016, -0.022), (0.0, 0.0, 0.0), (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)] if i == 1 else None
        add_block(b, x0, x1, -1.205, -0.380, 0.348, 0.450, mat="stone", bev=0.014, bev_top=0.024, tint=stone_tint(seed), top_wear=wear)

    # Tier 2 (mid step, Y in [-0.40, +0.42], Z = 0.45..0.90): riser + 5 staggered seating slabs
    add_block(b, -2.000, -0.55, -0.375, 0.41, 0.452, 0.790, mat="stone", bev=0.014, tint=stone_tint(7, 0.88), bot_ao=0.84)
    add_block(b, -0.535, 0.72, -0.375, 0.41, 0.452, 0.790, mat="stone", bev=0.014, tint=stone_tint(0, 0.88), bot_ao=0.84)
    add_block(b, 0.735, 2.000, -0.375, 0.41, 0.452, 0.790, mat="stone", bev=0.014, tint=stone_tint(2, 0.88), bot_ao=0.84)
    t2_slabs = [(-2.000, -1.24, 8), (-1.222, -0.36, 1), (-0.342, 0.48, 5), (0.498, 1.30, 2), (1.318, 2.000, 7)]
    for i, (x0, x1, seed) in enumerate(t2_slabs):
        wear = [(0.0, 0.0, 0.0), (0.0, 0.018, -0.024), (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)] if i == 2 else None
        add_block(b, x0, x1, -0.405, 0.420, 0.798, 0.900, mat="stone", bev=0.014, bev_top=0.024, tint=stone_tint(seed), top_wear=wear)

    # Tier 3 (top step, Y in [+0.40, +1.20], Z = 0.90..1.35): riser + 4 staggered seating slabs + rear parapet kerb
    add_block(b, -2.000, 0.18, 0.425, 1.19, 0.902, 1.240, mat="stone", bev=0.014, tint=stone_tint(4, 0.88), bot_ao=0.84)
    add_block(b, 0.195, 2.000, 0.425, 1.19, 0.902, 1.240, mat="stone", bev=0.014, tint=stone_tint(6, 0.88), bot_ao=0.84)
    t3_slabs = [(-2.000, -0.92, 0), (-0.902, 0.12, 4), (0.138, 1.12, 1), (1.138, 2.000, 8)]
    for i, (x0, x1, seed) in enumerate(t3_slabs):
        wear = [(0.0, 0.014, -0.018), (0.0, 0.0, 0.0), (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)] if i == 3 else None
        add_block(b, x0, x1, 0.395, 1.200, 1.248, 1.350, mat="stone", bev=0.014, bev_top=0.024, tint=stone_tint(seed), top_wear=wear)

    # Rear stone backing kerb along top edge (Y in [1.05, 1.20], Z = 1.356..1.52)
    add_block(b, -2.000, -0.02, 1.05, 1.200, 1.356, 1.520, mat="stone", bev=0.014, tint=stone_tint(3))
    add_block(b, 0.000, 2.000, 1.05, 1.200, 1.356, 1.520, mat="stone", bev=0.014, tint=stone_tint(5))

    # Continuous smooth sand drift along front foot so adjacent standRows tile seamlessly!
    add_sand_drift(b, -1.996, 1.996, y_wall=-1.175, depth=0.22, height=0.12, segs=6, seed=3, taper_l=False, taper_r=False)

    return b.build(NAME, sharp=34)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((3.4, -4.1, 2.7), (0.0, 0.0, 0.65), 46),
        sun_close=225,
        most=1200,
    )


if __name__ == "__main__":
    main()
