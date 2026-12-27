"""Seated arena spectator (version 1: leaning forward intently, hands on knees).
Origin on ground at feet (Z=0), seated hip height ~0.45 m for standRow. At most 150 triangles."""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import (
    ArenaBuilder,
    finish_arena,
    fresh,
    scale_tint,
    turn,
)

NAME = "spectator1"


def oval(cx, cy, cz, rx, ry, n=6):
    return [
        (cx + rx * math.cos(2.0 * math.pi * (k + 0.5) / n),
         cy + ry * math.sin(2.0 * math.pi * (k + 0.5) / n), cz)
        for k in range(n)
    ]


def add_limb(b, stations, mat_list, tint_list, n=4):
    rings = [oval(cx, cy, cz, rx, ry, n=n) for cx, cy, cz, rx, ry in stations]
    b.loft(rings, mat_list, tint_list)


def build():
    b = ArenaBuilder()

    c_tunic = (0.96, 0.87, 0.72)
    c_dark = scale_tint(c_tunic, 0.72)
    c_skin = (0.96, 0.90, 0.85)
    c_hair = (0.34, 0.24, 0.18)

    # 1. Draped lower tunic + seated knees/lap (separate clean solid from Z=0.00..0.52 -> no pinched waist!)
    b.loft(
        [
            oval(0.0, -0.22, 0.00, 0.145, 0.085, n=5),   # tunic hem / ankles at ground
            oval(0.0, -0.25, 0.42, 0.175, 0.125, n=5),   # knees forward
            oval(0.0, -0.06, 0.48, 0.185, 0.195, n=5),   # full seated thighs & lap
        ],
        "cloth",
        [(c_dark, c_tunic), (c_tunic, scale_tint(c_tunic, 0.90))],
    )

    # 2. Leaning-forward torso & broad Roman draped shoulders (Z = 0.42..0.98)
    b.loft(
        [
            oval(0.0, 0.01, 0.43, 0.165, 0.125, n=5),    # hips seated cleanly into lap
            oval(0.0, -0.09, 0.88, 0.215, 0.135, n=5),   # broad leaning shoulders
            oval(0.0, -0.13, 0.98, 0.085, 0.080, n=5),   # tunic collar
        ],
        "cloth",
        [(scale_tint(c_tunic, 0.86), c_tunic), (c_tunic, scale_tint(c_tunic, 0.96))],
    )

    # 3. Rounded faceted head with dark hair crown (5-sided, flat-topped rounded dome!)
    b.loft(
        [
            oval(0.0, -0.14, 0.96, 0.065, 0.065, n=5),
            oval(0.0, -0.16, 1.07, 0.095, 0.105, n=5),
            oval(0.0, -0.15, 1.17, 0.075, 0.082, n=5),
            oval(0.0, -0.14, 1.21, 0.040, 0.045, n=5),
        ],
        "skin",
        [(scale_tint(c_skin, 0.84), c_skin), (c_skin, c_hair), (c_hair, scale_tint(c_hair, 0.82))],
    )

    # 4. Left & right arms tucked cleanly into shoulders, hands resting on knees
    for sx in (-1.0, 1.0):
        add_limb(
            b,
            [
                (sx * 0.16, -0.09, 0.85, 0.056, 0.056),
                (sx * 0.23, -0.22, 0.65, 0.048, 0.048),
                (sx * 0.15, -0.28, 0.48, 0.042, 0.042),
            ],
            ["cloth", "skin"],
            [(c_tunic, scale_tint(c_tunic, 0.90)), (c_skin, scale_tint(c_skin, 0.92))],
            n=4,
        )

    return b.build(NAME, sharp=68)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((1.25, -1.60, 1.15), (0.0, -0.08, 0.62), 50),
        sun_close=225,
        most=150,
    )


if __name__ == "__main__":
    main()
