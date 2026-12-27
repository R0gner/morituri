"""Arena weapon crate lid: 1.44 x 0.84 m heavy beveled wood-and-iron lid with tight-fitting
gleaming iron straps, rivets, and central bronze clasp so weapon boxes pop from straight above."""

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

NAME = "crateLid"

HX = 0.720
HY = 0.420
H = 0.115


def build():
    b = ArenaBuilder()

    # 1. Three broad beveled wooden lid planks running along X (flush crown so iron straps hug tightly!)
    planks = [
        (-HY, -0.145, H, 0),
        (-0.135, 0.135, H + 0.004, 2),
        (0.145, HY, H, 3),
    ]
    for y0, y1, z_top, seed in planks:
        add_block(b, -HX, HX, y0, y1, 0.000, z_top, mat="wood", bev=0.012, bev_top=0.015, tint=wood_tint(seed))

    # 2. Inner perimeter wood base flange (Z = 0.004..0.055)
    add_block(b, -HX + 0.03, HX - 0.03, -HY + 0.03, HY - 0.03, 0.004, 0.055, mat="wood", bev=0.006, tint=wood_tint(1, 0.78))

    # 3. Four bold gleaming IRON cross-straps hugging all 3 planks tightly (zero air gap!)
    for bx, bw in ((-0.655, 0.068), (-0.360, 0.052), (0.360, 0.052), (0.655, 0.068)):
        add_block(b, bx - bw, bx + bw, -HY - 0.010, HY + 0.010, H - 0.010, H + 0.022, mat="iron", bev=0.006, tint=0.98)
        add_block(b, bx - bw * 0.9, bx + bw * 0.9, -HY - 0.014, -HY + 0.008, 0.012, H + 0.008, mat="iron", bev=0.004, tint=0.93)
        add_block(b, bx - bw * 0.9, bx + bw * 0.9, HY - 0.008, HY + 0.014, 0.012, H + 0.008, mat="iron", bev=0.004, tint=0.93)

    # 4. Central bronze emblem + heavy iron boss clasp plate in the dead center
    add_block(b, -0.150, 0.150, -0.118, 0.118, H - 0.002, H + 0.028, mat="bronze", bev=0.010, tint=1.00)
    add_block(b, -0.075, 0.075, -0.055, 0.055, H + 0.020, H + 0.044, mat="iron", bev=0.008, tint=1.00)

    # 5. Front iron latch tongue hanging down cleanly on -Y edge
    add_block(b, -0.048, 0.048, -HY - 0.022, -HY + 0.005, 0.005, H + 0.010, mat="iron", bev=0.005, tint=0.96)

    # 6. Bold domed iron rivets along the two inner straps
    for bx in (-0.360, 0.360):
        for ry in (-0.30, 0.0, 0.30):
            b.rivet((bx, ry, H + 0.021), (0, 0, 1), r=0.019, h=0.012, mat="iron", n=5, tint=1.0)

    return b.build(NAME, sharp=34)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((1.75, -1.95, 1.15), (0.0, 0.0, 0.08), 50),
        sun_close=225,
        most=1200,
    )


if __name__ == "__main__":
    main()
