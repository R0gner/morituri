"""Arena straight wall segment: 2 m long, 1.6 m high, 0.6 m thick.
Stepped stone plinth, staggered ashlar courses, 4 worn coping slabs on top, curved sand drift.
Inner arena-facing side looks along +Z in glTF (-Y in Blender)."""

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

NAME = "wall"


def build():
    b = ArenaBuilder()

    # Recessed dark mortar core (prevents any see-through cracks between beveled stone courses)
    add_plain_box(b, -0.992, 0.992, -0.268, 0.268, 0.004, 1.545, mat="stone", tint=(0.48, 0.44, 0.39))

    # Course 1 (base plinth, Z = 0.00..0.44, slightly broader footing by 10 mm)
    c1 = [(-1.000, -0.10, 0), (-0.085, 1.000, 3)]
    for x0, x1, seed in c1:
        add_block(b, x0, x1, -0.300, 0.300, 0.000, 0.440, mat="stone", bev=0.015, tint=stone_tint(seed), bot_ao=0.78)

    # Course 2 (lower ashlar, Z = 0.454..0.920): 3 staggered blocks with varied Roman travertine tints
    c2 = [(-1.000, -0.42, 4), (-0.405, 0.36, 1), (0.375, 1.000, 6)]
    for x0, x1, seed in c2:
        add_block(b, x0, x1, -0.292, 0.292, 0.454, 0.920, mat="stone", bev=0.015, tint=stone_tint(seed), bot_ao=0.88)

    # Course 3 (upper ashlar, Z = 0.934..1.400): 3 opposite-staggered blocks
    c3 = [(-1.000, -0.18, 2), (-0.165, 0.56, 7), (0.575, 1.000, 8)]
    for x0, x1, seed in c3:
        add_block(b, x0, x1, -0.292, 0.292, 0.934, 1.400, mat="stone", bev=0.015, tint=stone_tint(seed), bot_ao=0.90)

    # Course 4 (Roman coping slabs on top, Z = 1.416..1.600): 4 varied-length coping stones!
    # Flush with the 0.60 m wall width (nothing leans over the arena), wide top bevels & carved wear chips!
    wear_a = [(0.0, 0.016, -0.022), (0.0, 0.0, 0.0), (0.0, 0.0, 0.0), (0.0, 0.0, -0.006)]
    wear_b = [(0.0, 0.006, -0.008), (0.0, 0.022, -0.030), (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)]
    wear_c = [(0.0, 0.0, 0.0), (0.0, 0.0, -0.006), (0.0, -0.014, -0.018), (0.0, 0.0, 0.0)]
    wear_d = [(0.0, 0.012, -0.015), (0.0, 0.0, 0.0), (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)]
    c4 = [
        (-1.000, -0.52, 5, 1.598, wear_a),
        (-0.502, 0.06, 0, 1.604, wear_b),
        (0.078, 0.56, 4, 1.594, wear_c),
        (0.578, 1.000, 1, 1.600, wear_d),
    ]
    for x0, x1, seed, z_top, wear in c4:
        add_block(
            b,
            x0,
            x1,
            -0.300,
            0.300,
            1.416,
            z_top,
            mat="stone",
            bev=0.016,
            bev_top=0.028,
            tint=stone_tint(seed),
            bot_ao=0.90,
            top_wear=wear,
        )

    # Continuous smooth concave sand drift along the inner arena foot (tiles cleanly across adjacent walls!)
    add_sand_drift(b, -0.996, 0.996, y_wall=-0.300, depth=0.25, height=0.14, segs=6, seed=2, taper_l=False, taper_r=False)

    return b.build(NAME, sharp=34)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((2.4, -2.7, 1.85), (0.0, 0.0, 0.72), 48),
        sun_close=225,
        most=1200,
    )


if __name__ == "__main__":
    main()
