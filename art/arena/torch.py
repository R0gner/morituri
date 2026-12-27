"""Arena standing fire brazier / torch stand with a wide bronze-and-iron bowl (no flame).
Origin on ground at center. Height ~1.72 m, bowl 0.55 m across for clear top-down visibility."""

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

NAME = "torch"


def add_curved_strut(b, angle):
    """Wrought-iron curved scroll strut cradling the bronze bowl cleanly up into the iron rim."""
    ca, sa = math.cos(angle), math.sin(angle)
    tx, ty = -sa, ca
    # Hugs the bowl outer silhouette cleanly into the iron rim underside (r=0.258, z=1.60)
    pts = [
        (0.048, 0.94, 0.018, 0.018),
        (0.135, 1.14, 0.018, 0.018),
        (0.215, 1.38, 0.018, 0.018),
        (0.246, 1.56, 0.018, 0.018),
        (0.252, 1.63, 0.016, 0.016),
    ]
    rings = []
    for r, z, hr, ht in pts:
        cx, cy = r * ca, r * sa
        rings.append([
            (cx - hr * ca - ht * tx, cy - hr * sa - ht * ty, z),
            (cx + hr * ca - ht * tx, cy + hr * sa - ht * ty, z),
            (cx + hr * ca + ht * tx, cy + hr * sa + ht * ty, z),
            (cx - hr * ca + ht * tx, cy - hr * sa + ht * ty, z),
        ])
    b.loft(rings, "iron", 0.90)


def build_fire_bowl(b, n_seg=12):
    """Wide thick-walled hammered bronze-and-iron brazier bowl (0.55 m across, Z=1.38..1.72),
    with gleaming iron rim, 6 bronze rivets (zero flicker!), and dark charred coal bed (no flame)."""
    rings = [
        circle(0.085, 1.380, n_seg),
        circle(0.195, 1.455, n_seg),
        circle(0.258, 1.595, n_seg),
        circle(0.276, 1.665, n_seg),
        circle(0.272, 1.715, n_seg),
        circle(0.232, 1.718, n_seg),
        circle(0.205, 1.610, n_seg),
        circle(0.135, 1.505, n_seg),
    ]
    mats = [
        "bronze",
        "bronze",
        "iron",
        "iron",
        "iron",
        "iron",
        "stone",
    ]
    tints = [
        (0.84, 0.94),
        (0.94, 1.00),
        (0.92, 0.98),
        (0.98, 1.00),
        (1.00, 0.94),
        (0.50, 0.30),
        (0.24, 0.18),
    ]
    b.loft(rings, mats, tints)

    # 6 domed bronze rivets cleanly proud of the iron rim (r=0.279 so back cap clears bowl wall!)
    for k in range(6):
        a = 2.0 * math.pi * k / 6.0 + math.pi / 12.0
        b.rivet(
            (0.279 * math.cos(a), 0.279 * math.sin(a), 1.678),
            (math.cos(a), math.sin(a), 0.08),
            r=0.016,
            h=0.012,
            mat="bronze",
            n=5,
            tint=1.0,
        )

    # Charred coal/ash chunks resting low inside the fire basin (no flame!)
    coals = [
        (-0.08, 0.03, -0.05, 0.06, 1.51, 1.58),
        (0.02, 0.12, -0.08, 0.02, 1.51, 1.57),
        (-0.04, 0.07, 0.03, 0.12, 1.51, 1.575),
    ]
    for x0, x1, y0, y1, z0, z1 in coals:
        add_block(b, x0, x1, y0, y1, z0, z1, mat="stone", bev=0.012, tint=(0.16, 0.14, 0.13), bot_ao=0.80)


def build():
    b = ArenaBuilder()

    # 1. Stepped octagonal stone pedestal (Z = 0.00..0.38, r = 0.275 m)
    t_st = stone_tint(4)
    b.loft(
        [
            circle(0.275, 0.000, 8),
            circle(0.275, 0.140, 8),
            circle(0.215, 0.210, 8),
            circle(0.200, 0.350, 8),
            circle(0.165, 0.385, 8),
        ],
        "stone",
        [
            (scale_tint(t_st, 0.78), scale_tint(t_st, 0.88)),
            (scale_tint(t_st, 0.88), t_st),
            (t_st, scale_tint(t_st, 0.96)),
            (scale_tint(t_st, 0.96), t_st),
        ],
    )

    # 2. Heavy wrought-iron shaft with forged mid-collar rings (Z = 0.36..1.42)
    b.loft(
        [
            circle(0.115, 0.360, 8),
            circle(0.068, 0.460, 8),
            circle(0.052, 0.860, 8),
            circle(0.082, 0.920, 8),
            circle(0.052, 0.980, 8),
            circle(0.056, 1.320, 8),
            circle(0.095, 1.410, 8),
        ],
        "iron",
        [(0.84, 0.90), (0.90, 0.92), (0.92, 0.98), (0.98, 0.92), (0.92, 0.94), (0.94, 0.98)],
    )

    # 3. Three curved wrought-iron scroll struts cradling the fire bowl
    for k in range(3):
        add_curved_strut(b, 2.0 * math.pi * k / 3.0 + math.pi / 6.0)

    # 4. Wide hammered bronze & iron fire bowl (no flame)
    build_fire_bowl(b, n_seg=12)

    return b.build(NAME, sharp=36)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((1.55, -1.95, 1.65), (0.0, 0.0, 0.92), 50),
        sun_close=225,
        most=1200,
    )


if __name__ == "__main__":
    main()
