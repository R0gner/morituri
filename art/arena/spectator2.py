"""Seated arena spectator (version 2: cheering wildly with both arms raised high!).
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

NAME = "spectator2"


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

    c_tunic = (0.86, 0.48, 0.36)
    c_dark = scale_tint(c_tunic, 0.72)
    c_skin = (0.94, 0.88, 0.82)
    c_hair = (0.30, 0.22, 0.16)

    # 1. Draped lower tunic + seated knees/lap (Z = 0.00..0.52)
    b.loft(
        [
            oval(0.0, -0.22, 0.00, 0.145, 0.085, n=5),
            oval(0.0, -0.25, 0.42, 0.175, 0.125, n=5),
            oval(0.0, -0.05, 0.48, 0.185, 0.195, n=5),
        ],
        "cloth",
        [(c_dark, c_tunic), (c_tunic, scale_tint(c_tunic, 0.90))],
    )

    # 2. Upright cheering torso (Z = 0.43..1.02)
    b.loft(
        [
            oval(0.0, 0.02, 0.43, 0.165, 0.125, n=5),
            oval(0.0, -0.02, 0.92, 0.215, 0.135, n=5),
            oval(0.0, -0.03, 1.02, 0.085, 0.080, n=5),
        ],
        "cloth",
        [(scale_tint(c_tunic, 0.86), c_tunic), (c_tunic, scale_tint(c_tunic, 0.96))],
    )

    # 3. Rounded head with dark hair crown
    b.loft(
        [
            oval(0.0, -0.03, 1.00, 0.065, 0.065, n=5),
            oval(0.0, -0.04, 1.11, 0.095, 0.105, n=5),
            oval(0.0, -0.02, 1.21, 0.075, 0.082, n=5),
            oval(0.0, -0.01, 1.25, 0.040, 0.045, n=5),
        ],
        "skin",
        [(scale_tint(c_skin, 0.84), c_skin), (c_skin, c_hair), (c_hair, scale_tint(c_hair, 0.82))],
    )

    # 4. Both arms raised high in a wild cheer, tucked cleanly into shoulders!
    for sx, h_off in ((-1.0, 0.0), (1.0, 0.05)):
        add_limb(
            b,
            [
                (sx * 0.16, -0.02, 0.88, 0.056, 0.056),
                (sx * 0.29, -0.08, 1.12 + h_off * 0.5, 0.048, 0.048),
                (sx * 0.34, -0.15, 1.35 + h_off, 0.044, 0.044),
            ],
            ["cloth", "skin"],
            [(c_tunic, scale_tint(c_tunic, 0.95)), (c_skin, scale_tint(c_skin, 0.96))],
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
        camera=((1.45, -1.85, 1.35), (0.0, -0.05, 0.72), 48),
        sun_close=225,
        most=150,
    )


if __name__ == "__main__":
    main()
