"""Arena round lift platform: 1.1 m across (0.55 m radius), heavy wood planks framed by
a thick riveted iron ring and central iron hub plate. Origin on ground at center."""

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
    turn,
    wood_tint,
)

NAME = "platform"

R_OUTER = 0.550   # 1.10 m across
R_RING_IN = 0.455
H = 0.160


def build_iron_ring(b, n_seg=24):
    """Heavy beveled circular iron rim ring (r = 0.455..0.550, Z = 0.00..0.165) with 8 rivets."""
    # Closed toroidal 6-point cross-section revolving around Z
    profile = [
        (R_RING_IN, 0.005),
        (R_OUTER - 0.012, 0.000),
        (R_OUTER, 0.018),
        (R_OUTER, H - 0.022),
        (R_OUTER - 0.016, H + 0.006),
        (R_RING_IN + 0.012, H + 0.006),
        (R_RING_IN, H - 0.012),
    ]
    n_p = len(profile)
    ring_ids = []
    for i in range(n_seg):
        a = 2.0 * math.pi * i / n_seg
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for r_p, z_p in profile:
            ring.append(b.v((r_p * ca, r_p * sa, z_p)))
        ring_ids.append(ring)

    for i in range(n_seg):
        j = (i + 1) % n_seg
        for k in range(n_p):
            kn = (k + 1) % n_p
            # Slightly brighten top lip, darken lower skirt
            t = 0.98 if k in (4, 5) else (0.86 if k in (0, 1) else 0.94)
            b.f([ring_ids[i][k], ring_ids[j][k], ring_ids[j][kn], ring_ids[i][kn]], "iron", t)

    # 8 bold domed iron rivets evenly spaced around the iron ring top face
    r_riv = 0.5 * (R_RING_IN + R_OUTER)
    for i in range(8):
        a = 2.0 * math.pi * i / 8.0 + math.pi / 8.0
        b.rivet((r_riv * math.cos(a), r_riv * math.sin(a), H + 0.005), (0, 0, 1), r=0.022, h=0.014, mat="iron", n=5, tint=1.0)


def build_wood_deck(b):
    """5 beveled dark-oak deck planks fitting cleanly inside the iron ring (r <= 0.475),
    plus a solid recessed drum base underneath so rising out of the ground looks rock-solid."""
    # Recessed lower wooden drum core (Z = 0.004..0.095, r = 0.468)
    b.loft([circle(0.468, 0.004, 16), circle(0.468, 0.095, 16)], "wood", wood_tint(0, 0.65))

    # 5 parallel planks across Y in [-0.465, +0.465], clipped cleanly to R_DECK = 0.495 (tucks deep inside iron ring!)
    r_deck = 0.495
    n_planks = 5
    pw = (2.0 * 0.465) / n_planks
    gap = 0.007
    for p in range(n_planks):
        y0 = -0.465 + p * pw + (gap if p > 0 else 0.0)
        y1 = -0.465 + (p + 1) * pw - (gap if p < n_planks - 1 else 0.0)
        z_bot = 0.090
        z_top = H - 0.002 + ((p % 2) * 0.004)
        bev = 0.010
        x0_lim = math.sqrt(max(0.01, r_deck * r_deck - y0 * y0))
        x1_lim = math.sqrt(max(0.01, r_deck * r_deck - y1 * y1))
        pts_xy = [(-x0_lim, y0), (x0_lim, y0), (x1_lim, y1), (-x1_lim, y1)]

        # Inset top ring slightly by bev to create beveled plank seam grooves
        cx = 0.0
        cy = 0.5 * (y0 + y1)

        def inset_ring(z, scale_x, dy_in):
            out = []
            for px, py in pts_xy:
                ny = py + (dy_in if py < cy else -dy_in)
                out.append((px * scale_x, ny, z))
            return out

        t_w = wood_tint(p + 1)
        b.loft(
            [
                inset_ring(z_bot, 0.98, 0.004),
                inset_ring(z_top - bev, 1.0, 0.0),
                inset_ring(z_top, 0.98, bev),
            ],
            "wood",
            [(scale_tint(t_w, 0.85), t_w), (t_w, t_w)],
        )


def build_center_hub(b):
    """Heavy octagonal iron hub plate and cross-bars in the center of the lift platform."""
    # Octagonal iron center boss (r = 0.145, proud by 12 mm)
    b.loft(
        [circle(0.150, H - 0.005, 8), circle(0.145, H + 0.010, 8), circle(0.125, H + 0.018, 8)],
        "iron",
        [(0.90, 0.96), (0.96, 1.00)],
    )
    # Recessed bronze inner medallion so the spawn point center reads vividly from above!
    b.loft(
        [circle(0.075, H + 0.014, 8), circle(0.068, H + 0.024, 8)],
        "bronze",
        (0.95, 1.00),
    )
    # Two slim iron cross-straps linking center hub out to the outer iron ring (sunk 12 mm into wood, zero flicker!)
    add_block(b, -0.032, 0.032, -R_RING_IN - 0.015, -0.135, H - 0.014, H + 0.012, mat="iron", bev=0.004, tint=0.95)
    add_block(b, -0.032, 0.032, 0.135, R_RING_IN + 0.015, H - 0.014, H + 0.012, mat="iron", bev=0.004, tint=0.95)


def build():
    b = ArenaBuilder()
    build_wood_deck(b)
    build_iron_ring(b, n_seg=24)
    build_center_hub(b)
    return b.build(NAME, sharp=34)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((1.55, -1.75, 1.15), (0.0, 0.0, 0.10), 50),
        sun_close=225,
        most=1200,
    )


if __name__ == "__main__":
    main()
