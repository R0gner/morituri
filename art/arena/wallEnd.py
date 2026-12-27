"""Arena wall end-cap: 1 m long, 1.6 m high, 0.6 m thick, finishing an open wall end
with an architectural stepped stone end-pier and beveled cap. Inner side faces +Z in glTF (-Y in Blender)."""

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

NAME = "wallEnd"


def build():
    b = ArenaBuilder()

    # Recessed dark mortar core
    add_plain_box(b, -0.492, 0.475, -0.268, 0.268, 0.004, 1.545, mat="stone", tint=(0.48, 0.44, 0.39))

    # Course 1 (base plinth, Z = 0.00..0.44)
    add_block(b, -0.500, -0.05, -0.300, 0.300, 0.000, 0.440, mat="stone", bev=0.015, tint=stone_tint(1), bot_ao=0.78)
    add_block(b, -0.035, 0.500, -0.318, 0.318, 0.000, 0.440, mat="stone", bev=0.016, tint=stone_tint(4), bot_ao=0.78)

    # Course 2 (lower ashlar, Z = 0.454..0.920)
    add_block(b, -0.500, 0.02, -0.292, 0.292, 0.454, 0.920, mat="stone", bev=0.015, tint=stone_tint(6), bot_ao=0.88)
    add_block(b, 0.035, 0.500, -0.308, 0.308, 0.454, 0.920, mat="stone", bev=0.016, tint=stone_tint(0), bot_ao=0.88)

    # Course 3 (upper ashlar, Z = 0.934..1.400)
    add_block(b, -0.500, -0.05, -0.292, 0.292, 0.934, 1.400, mat="stone", bev=0.015, tint=stone_tint(2), bot_ao=0.90)
    add_block(b, -0.035, 0.500, -0.308, 0.308, 0.934, 1.400, mat="stone", bev=0.016, tint=stone_tint(7), bot_ao=0.90)

    # Course 4 (coping + bold stepped architectural pier cap, Z = 1.416..1.72)
    add_block(
        b, -0.500, -0.05, -0.300, 0.300, 1.416, 1.598,
        mat="stone", bev=0.016, bev_top=0.028, tint=stone_tint(5), bot_ao=0.90,
    )
    wear_pier = [
        (0.0, 0.0, 0.0),
        (-0.016, 0.018, -0.026),   # battle-chipped front-end corner
        (0.0, 0.0, 0.0),
        (0.0, 0.0, 0.0),
    ]
    add_block(
        b, -0.035, 0.500, -0.318, 0.318, 1.416, 1.660,
        mat="stone", bev=0.018, bev_top=0.028, tint=stone_tint(0), bot_ao=0.90, top_wear=wear_pier,
    )
    # Beveled low pyramidal Roman capstone seated solidly into the end pier (strictly inside footprint!)
    add_block(
        b, 0.04, 0.44, -0.24, 0.24, 1.646, 1.740,
        mat="stone", bev=0.012, bev_top=0.055, tint=stone_tint(3), bot_ao=0.92,
    )

    # Smooth sand drift continuous on -X side, tapering organically around the terminated +X end!
    add_sand_drift(b, -0.496, 0.490, y_wall=-0.300, depth=0.25, height=0.14, segs=5, seed=5, taper_l=False, taper_r=True)

    return b.build(NAME, sharp=34)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((2.1, -2.3, 1.75), (0.0, 0.0, 0.78), 48),
        sun_close=225,
        most=1200,
    )


if __name__ == "__main__":
    main()
