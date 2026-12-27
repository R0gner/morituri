"""Seated arena spectator (version 3: torso turned slightly, one arm thrust forward/up).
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

NAME = "spectator3"


def oval(cx, cy, cz, rx, ry, n=5):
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

    c_tunic = (0.58, 0.68, 0.66)
    c_dark = scale_tint(c_tunic, 0.72)
    c_skin = (0.90, 0.84, 0.78)
    c_hair = (0.36, 0.28, 0.22)

    # 1. Draped lower tunic + seated knees/lap (Z = 0.00..0.52)
    b.loft(
        [
            oval(-0.02, -0.22, 0.00, 0.145, 0.085, n=5),
            oval(-0.01, -0.25, 0.42, 0.175, 0.125, n=5),
            oval(0.00, -0.05, 0.48, 0.185, 0.195, n=5),
        ],
        "cloth",
        [(c_dark, c_tunic), (c_tunic, scale_tint(c_tunic, 0.90))],
    )

    # 2. Torso turned slightly toward right side of arena (Z = 0.43..1.00)
    b.loft(
        [
            oval(0.00, 0.02, 0.43, 0.165, 0.125, n=5),
            oval(0.03, -0.05, 0.90, 0.215, 0.135, n=5),
            oval(0.04, -0.07, 1.00, 0.085, 0.080, n=5),
        ],
        "cloth",
        [(scale_tint(c_tunic, 0.86), c_tunic), (c_tunic, scale_tint(c_tunic, 0.96))],
    )

    # 3. Rounded head with hair crown
    b.loft(
        [
            oval(0.04, -0.07, 0.98, 0.065, 0.065, n=5),
            oval(0.05, -0.09, 1.09, 0.095, 0.105, n=5),
            oval(0.05, -0.07, 1.19, 0.075, 0.082, n=5),
            oval(0.05, -0.06, 1.23, 0.040, 0.045, n=5),
        ],
        "skin",
        [(scale_tint(c_skin, 0.84), c_skin), (c_skin, c_hair), (c_hair, scale_tint(c_hair, 0.82))],
    )

    # 4. Right arm thrust forward cheering; left arm resting down on bench!
    add_limb(
        b,
        [
            (0.18, -0.05, 0.87, 0.056, 0.056),
            (0.28, -0.18, 1.06, 0.048, 0.048),
            (0.24, -0.32, 1.24, 0.044, 0.044),
        ],
        ["cloth", "skin"],
        [(c_tunic, scale_tint(c_tunic, 0.95)), (c_skin, scale_tint(c_skin, 0.96))],
        n=4,
    )
    add_limb(
        b,
        [
            (-0.15, -0.04, 0.86, 0.056, 0.056),
            (-0.22, 0.02, 0.66, 0.048, 0.048),
            (-0.21, -0.05, 0.48, 0.042, 0.042),
        ],
        ["cloth", "skin"],
        [(c_tunic, scale_tint(c_tunic, 0.88)), (c_skin, scale_tint(c_skin, 0.90))],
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
        camera=((1.35, -1.70, 1.25), (0.0, -0.06, 0.68), 50),
        sun_close=225,
        most=150,
    )


if __name__ == "__main__":
    main()
