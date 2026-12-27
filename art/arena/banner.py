"""Arena Roman standard banner on a pole: stone base, tall wooden shaft, bronze finial
and crossbar, and a wind-billowed swallowtail cloth banner in `team` with gold/bronze trim."""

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
    wood_tint,
)

NAME = "banner"


def banner_y(x, v):
    billow = -0.045 - 0.44 * (v ** 1.15) + 0.062 * math.sin(v * math.pi * 2.0)
    ripple = 0.036 * math.cos(x * 7.5) * (0.25 + 0.75 * v)
    return billow + ripple


def build_cloth_banner(b):
    """Wind-billowed swallowtail cloth banner in `team` hanging from Z=2.84 down to Z=1.18,
    curving outward along -Y (glTF +Z) so a bold team-colour patch reads clearly from above."""
    xs = [-0.40, -0.20, 0.0, 0.20, 0.40]
    n_rows = 7
    thick = 0.018
    grid_a = []
    grid_b = []
    for r in range(n_rows):
        v = r / (n_rows - 1)
        row_a = []
        row_b = []
        for x in xs:
            notch = 0.40 * (1.0 - abs(x) / 0.40)
            z_bot = 1.16 + notch
            z = 2.84 * (1.0 - v) + z_bot * v
            y = banner_y(x, v)
            row_a.append((x, y - thick * 0.5, z))
            row_b.append((x, y + thick * 0.5, z))
        grid_a.append(row_a)
        grid_b.append(row_b)

    def cloth_tint(i, j):
        v = i / (n_rows - 1)
        wave = 0.08 * math.sin(v * math.pi * 2.0 + j * 0.9)
        return max(0.72, min(1.0, 0.96 - 0.14 * v + wave))

    b.slab(grid_a, grid_b, "team", tint=cloth_tint)

    # Raised bronze/gold Roman standard emblem bar across upper banner (cleanly proud on front, zero flicker!)
    v_em = 0.28
    z_em = 2.84 * (1.0 - v_em) + 1.56 * v_em
    y_em = banner_y(0.0, v_em)
    # Four-pointed Roman gold diamond/lozenge emblem on front face
    e_rings = [
        [(0.0, y_em - 0.012, z_em - 0.17), (0.14, y_em - 0.012, z_em), (0.0, y_em - 0.012, z_em + 0.17), (-0.14, y_em - 0.012, z_em)],
        [(0.0, y_em - 0.032, z_em - 0.13), (0.11, y_em - 0.032, z_em), (0.0, y_em - 0.032, z_em + 0.13), (-0.11, y_em - 0.032, z_em)],
    ]
    b.loft(e_rings, "gold", (0.90, 1.00))


def build():
    b = ArenaBuilder()

    # 1. Stepped octagonal stone socket base (Z = 0.00..0.365)
    t_st = stone_tint(2)
    b.loft(
        [
            circle(0.245, 0.000, 8),
            circle(0.245, 0.145, 8),
            circle(0.188, 0.205, 8),
            circle(0.176, 0.340, 8),
            circle(0.155, 0.365, 8),
        ],
        "stone",
        [
            (scale_tint(t_st, 0.78), scale_tint(t_st, 0.88)),
            (scale_tint(t_st, 0.88), t_st),
            (t_st, scale_tint(t_st, 0.95)),
            (scale_tint(t_st, 0.95), t_st),
        ],
    )

    # 2. Bronze base ferrule collar (Z = 0.35..0.52)
    b.loft([circle(0.090, 0.35, 8), circle(0.068, 0.44, 8), circle(0.050, 0.52, 8)], "bronze", [(0.88, 0.96), (0.96, 1.0)])

    # 3. Tall wooden standard pole (Z = 0.48..3.16, 8-sided)
    b.loft([circle(0.038, 0.48, 8), circle(0.035, 2.86, 8), circle(0.032, 3.16, 8)], "wood", wood_tint(1))

    # 4. Horizontal wooden crossbar at Z = 2.88 m with bronze end-caps, center collar, and rings
    add_block(b, -0.465, 0.465, -0.028, 0.028, 2.845, 2.910, mat="wood", bev=0.008, tint=wood_tint(2))
    add_block(b, -0.068, 0.068, -0.044, 0.044, 2.825, 2.930, mat="bronze", bev=0.008, tint=0.98)
    for sx in (-1.0, 1.0):
        x0, x1 = (0.455, 0.545) if sx > 0 else (-0.545, -0.455)
        add_block(b, x0, x1, -0.038, 0.038, 2.838, 2.918, mat="bronze", bev=0.012, tint=1.00)
        rx = sx * 0.35
        add_block(b, rx - 0.025, rx + 0.025, -0.046, 0.046, 2.830, 2.925, mat="bronze", bev=0.006, tint=0.96)

    # 5. Gleaming bronze spear-tip finial atop the pole (Z = 3.14..3.52)
    b.loft(
        [circle(0.034, 3.14, 8), circle(0.056, 3.19, 8), circle(0.032, 3.24, 8)],
        "bronze",
        [(0.90, 1.00), (1.00, 0.94)],
    )
    b.loft(
        [circle(0.028, 3.23, 4, phase=0.0), circle(0.064, 3.31, 4, phase=0.0), [(0.0, 0.0, 3.52)]],
        "bronze",
        [(0.94, 1.00), (1.00, 1.00)],
    )

    # 6. Wind-billowed `team` cloth banner + gold emblem
    build_cloth_banner(b)

    return b.build(NAME, sharp=36)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((2.8, -3.9, 2.25), (0.0, -0.15, 1.75), 46),
        sun_close=225,
        most=1200,
    )


if __name__ == "__main__":
    main()
