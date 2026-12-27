"""Arena L-corner wall piece: 1 m arms along +X and +Z in glTF (+X and -Y in Blender),
1.6 m high, 0.6 m thick. Stepped courses, interlocking quoins, worn coping cap, continuous corner dune."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import (
    ArenaBuilder,
    add_block,
    add_corner_sand_drift,
    add_plain_box,
    finish_arena,
    fresh,
    stone_tint,
    turn,
)

NAME = "wallCorner"


def build():
    b = ArenaBuilder()

    # Recessed dark mortar core for L-corner
    add_plain_box(b, -0.268, 0.992, -0.268, 0.268, 0.004, 1.545, mat="stone", tint=(0.48, 0.44, 0.39))
    add_plain_box(b, -0.268, 0.268, -0.992, -0.274, 0.004, 1.545, mat="stone", tint=(0.48, 0.44, 0.39))

    # Course 1 (base plinth, Z = 0.00..0.44)
    add_block(b, -0.304, 0.304, -0.304, 0.304, 0.000, 0.440, mat="stone", bev=0.016, tint=stone_tint(0), bot_ao=0.78)
    add_block(b, 0.318, 1.000, -0.300, 0.300, 0.000, 0.440, mat="stone", bev=0.015, tint=stone_tint(3), bot_ao=0.78)
    add_block(b, -0.300, 0.300, -1.000, -0.318, 0.000, 0.440, mat="stone", bev=0.015, tint=stone_tint(6), bot_ao=0.78)

    # Course 2 (lower ashlar, Z = 0.454..0.920): interlocking quoin stretching along +X
    add_block(b, -0.296, 0.520, -0.296, 0.296, 0.454, 0.920, mat="stone", bev=0.015, tint=stone_tint(4), bot_ao=0.88)
    add_block(b, 0.534, 1.000, -0.292, 0.292, 0.454, 0.920, mat="stone", bev=0.015, tint=stone_tint(1), bot_ao=0.88)
    add_block(b, -0.292, 0.292, -1.000, -0.310, 0.454, 0.920, mat="stone", bev=0.015, tint=stone_tint(7), bot_ao=0.88)

    # Course 3 (upper ashlar, Z = 0.934..1.400): interlocking quoin stretching along -Y
    add_block(b, -0.296, 0.296, -0.520, 0.296, 0.934, 1.400, mat="stone", bev=0.015, tint=stone_tint(2), bot_ao=0.90)
    add_block(b, 0.310, 1.000, -0.292, 0.292, 0.934, 1.400, mat="stone", bev=0.015, tint=stone_tint(8), bot_ao=0.90)
    add_block(b, -0.292, 0.292, -1.000, -0.534, 0.934, 1.400, mat="stone", bev=0.015, tint=stone_tint(5), bot_ao=0.90)

    # Course 4 (coping slabs, Z = 1.416..1.635): slightly proud beveled corner capstone + two arm coping blocks
    wear_corner = [
        (0.0, 0.0, 0.0),
        (-0.014, 0.016, -0.024),   # worn inner (+X, -Y) corner chip
        (0.0, 0.0, 0.0),
        (0.0, 0.0, -0.008),
    ]
    add_block(
        b, -0.304, 0.304, -0.304, 0.304, 1.416, 1.635,
        mat="stone", bev=0.018, bev_top=0.030, tint=stone_tint(0), bot_ao=0.90, top_wear=wear_corner,
    )
    add_block(
        b, 0.320, 1.000, -0.300, 0.300, 1.416, 1.600,
        mat="stone", bev=0.016, bev_top=0.028, tint=stone_tint(4), bot_ao=0.90,
    )
    add_block(
        b, -0.300, 0.300, -1.000, -0.320, 1.416, 1.596,
        mat="stone", bev=0.016, bev_top=0.028, tint=stone_tint(1), bot_ao=0.90,
    )

    # One continuous curving sand dune swept deeply into the inner (+X, -Y) corner pocket!
    add_corner_sand_drift(b, x_wall=0.300, y_wall=-0.300, arm_x_end=0.996, arm_y_end=-0.996, depth=0.27, height=0.16)

    return b.build(NAME, sharp=34)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((2.4, -2.5, 1.95), (0.2, -0.2, 0.72), 48),
        sun_close=225,
        most=1200,
    )


if __name__ == "__main__":
    main()
