"""Arena weapon crate: 1.4 x 0.8 m wood-and-iron chest with hollow recessed interior
so weapons can emerge when crateLid opens. High-contrast iron straps for top-down visibility."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import (
    ArenaBuilder,
    add_block,
    finish_arena,
    fresh,
    turn,
    wood_tint,
)

NAME = "crate"

HX = 0.700
HY = 0.400
H = 0.620
WALL_T = 0.068


def build():
    b = ArenaBuilder()

    # 1. Heavy wooden floor slab inside bottom of chest (darkened for deep interior contrast!)
    add_block(b, -HX + 0.015, HX - 0.015, -HY + 0.015, HY - 0.015, 0.000, 0.100, mat="wood", bev=0.008, tint=wood_tint(3, 0.60))

    # 2. Four plank walls built in 3 horizontal plank courses with richer wood variation
    courses = [(0.020, 0.210, 0), (0.222, 0.412, 2), (0.424, H, 1)]
    for z0, z1, seed in courses:
        add_block(b, -HX, HX, -HY, -HY + WALL_T, z0, z1, mat="wood", bev=0.009, tint=wood_tint(seed))
        add_block(b, -HX, HX, HY - WALL_T, HY, z0, z1, mat="wood", bev=0.009, tint=wood_tint(seed + 1))
        add_block(b, -HX, -HX + WALL_T, -HY + WALL_T + 0.004, HY - WALL_T - 0.004, z0, z1, mat="wood", bev=0.009, tint=wood_tint(seed + 2))
        add_block(b, HX - WALL_T, HX, -HY + WALL_T + 0.004, HY - WALL_T - 0.004, z0, z1, mat="wood", bev=0.009, tint=wood_tint(seed + 3))

    # 3. Heavy gleaming IRON corner reinforcement angles on all 4 corners
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            x0 = sx * HX - (0.095 if sx > 0 else 0.012)
            x1 = sx * HX + (0.012 if sx > 0 else 0.095)
            y0 = sy * HY + (-0.012 if sy < 0 else -0.018)
            y1 = sy * HY + (0.018 if sy < 0 else 0.012)
            add_block(b, x0, x1, y0, y1, 0.008, H - 0.006, mat="iron", bev=0.005, tint=0.95)
            yx0 = sx * HX + (-0.012 if sx < 0 else -0.018)
            yx1 = sx * HX + (0.018 if sx < 0 else 0.012)
            yy0 = sy * HY - (0.095 if sy > 0 else -0.014)
            yy1 = sy * HY + (-0.014 if sy > 0 else 0.095)
            add_block(b, yx0, yx1, yy0, yy1, 0.014, H - 0.012, mat="iron", bev=0.005, tint=0.92)

    # 4. Two gleaming iron vertical binding straps across front & back (X = +-0.36)
    for bx in (-0.36, 0.36):
        add_block(b, bx - 0.038, bx + 0.038, -HY - 0.012, -HY + 0.010, 0.015, H - 0.005, mat="iron", bev=0.005, tint=0.96)
        add_block(b, bx - 0.038, bx + 0.038, HY - 0.010, HY + 0.012, 0.015, H - 0.005, mat="iron", bev=0.005, tint=0.96)

    # 5. Bright iron upper rim frame around top edge of open crate (pops from straight above!)
    add_block(b, -HX - 0.006, HX + 0.006, -HY - 0.006, -HY + WALL_T + 0.004, H - 0.010, H + 0.016, mat="iron", bev=0.005, tint=0.98)
    add_block(b, -HX - 0.006, HX + 0.006, HY - WALL_T - 0.004, HY + 0.006, H - 0.010, H + 0.016, mat="iron", bev=0.005, tint=0.98)
    add_block(b, -HX - 0.006, -HX + WALL_T + 0.004, -HY + WALL_T + 0.008, HY - WALL_T - 0.008, H - 0.008, H + 0.014, mat="iron", bev=0.005, tint=0.96)
    add_block(b, HX - WALL_T - 0.004, HX + 0.006, -HY + WALL_T + 0.008, HY - WALL_T - 0.008, H - 0.008, H + 0.014, mat="iron", bev=0.005, tint=0.96)

    # 6. Heavy bronze-framed iron lock plate on front (-Y) + forged iron carrying handles on ends
    add_block(b, -0.082, 0.082, -HY - 0.020, -HY + 0.006, 0.43, 0.59, mat="bronze", bev=0.006, tint=1.00)
    add_block(b, -0.042, 0.042, -HY - 0.028, -HY - 0.014, 0.46, 0.56, mat="iron", bev=0.004, tint=1.00)
    for sx in (-1.0, 1.0):
        hx_in = sx * (HX - 0.004)
        hx_out = sx * (HX + 0.044)
        x0, x1 = (hx_in, hx_out) if sx > 0 else (hx_out, hx_in)
        add_block(b, x0, x1, -0.15, -0.11, 0.34, 0.39, mat="iron", bev=0.004, tint=0.94)
        add_block(b, x0, x1, 0.11, 0.15, 0.34, 0.39, mat="iron", bev=0.004, tint=0.94)
        gx0, gx1 = (sx * (HX + 0.024), sx * (HX + 0.052)) if sx > 0 else (sx * (HX + 0.052), sx * (HX + 0.024))
        add_block(b, gx0, gx1, -0.14, 0.14, 0.30, 0.345, mat="iron", bev=0.005, tint=0.98)

    return b.build(NAME, sharp=34)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((1.95, -2.15, 1.35), (0.0, 0.0, 0.30), 50),
        sun_close=225,
        most=1200,
    )


if __name__ == "__main__":
    main()
