"""Arena portcullis: 3.0 m wide x 2.18 m high heavy wood-and-iron spiked gate grate,
exported separately so the game can lift it cleanly inside the gate slots."""

import math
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

NAME = "portcullis"


def add_spiked_bar(b, x, z_top=2.035):
    """Vertical iron bar (4.4 cm square) tapering to a 4-sided forged spike at Z = 0."""
    hw = 0.022
    hd = 0.022
    rings = [
        [(x, 0.0, 0.000)],
        [(x - hw, -hd, 0.25), (x + hw, -hd, 0.25), (x + hw, +hd, 0.25), (x - hw, +hd, 0.25)],
        [(x - hw, -hd, z_top), (x + hw, -hd, z_top), (x + hw, +hd, z_top), (x - hw, +hd, z_top)],
        [(x - hw * 0.65, -hd * 0.65, z_top + 0.016), (x + hw * 0.65, -hd * 0.65, z_top + 0.016),
         (x + hw * 0.65, +hd * 0.65, z_top + 0.016), (x - hw * 0.65, +hd * 0.65, z_top + 0.016)],
    ]
    b.loft(rings, "iron", [(0.98, 0.94), (0.94, 0.98), (0.98, 1.0)])


def add_lifting_ring(b, cx, z_base):
    """Closed forged octagonal iron hoist ring sitting atop the portcullis (zero coplanar faces!)."""
    # 8-segment closed torus ring in XZ plane centered at (cx, 0, z_base + 0.075), R=0.068, tube r=0.017
    n_seg = 8
    n_tube = 4
    r_maj = 0.066
    r_min = 0.017
    cz = z_base + 0.068
    ring_ids = []
    for i in range(n_seg):
        a = 2.0 * math.pi * i / n_seg + math.pi / n_seg
        ca, sa = math.cos(a), math.sin(a)
        center_x = cx + r_maj * ca
        center_z = cz + r_maj * sa
        tube = []
        for k in range(n_tube):
            t = 2.0 * math.pi * k / n_tube + math.pi / 4.0
            ct, st = math.cos(t), math.sin(t)
            px = center_x + r_min * ct * ca
            py = r_min * st
            pz = center_z + r_min * ct * sa
            tube.append(b.v((px, py, pz)))
        ring_ids.append(tube)
    for i in range(n_seg):
        j = (i + 1) % n_seg
        for k in range(n_tube):
            kn = (k + 1) % n_tube
            b.f([ring_ids[i][k], ring_ids[j][k], ring_ids[j][kn], ring_ids[i][kn]], "iron", 0.96)


def build():
    b = ArenaBuilder()

    # Heavy aged oak outer vertical stiles that slide inside the stone gate grooves (X = +-1.42..+-1.505)
    add_block(b, -1.505, -1.415, -0.058, 0.058, 0.18, 2.02, mat="wood", bev=0.010, tint=wood_tint(1, 0.85))
    add_block(b, 1.415, 1.505, -0.058, 0.058, 0.18, 2.02, mat="wood", bev=0.010, tint=wood_tint(3, 0.85))

    # 3 heavy horizontal aged-oak crossbeams spanning the 3.0 m opening
    beams = [(0.34, 0.48, 0), (1.08, 1.22, 2), (1.84, 2.02, 4)]
    for z0, z1, seed in beams:
        add_block(b, -1.425, 1.425, -0.054, 0.054, z0, z1, mat="wood", bev=0.010, tint=wood_tint(seed, 0.86))

    # Bright iron top cap strip (clearly visible from straight above!) + front/back reinforcement bands
    add_block(b, -1.44, 1.44, -0.044, 0.044, 2.008, 2.044, mat="iron", bev=0.008, tint=0.98)
    for z_mid in (0.41, 1.15, 1.93):
        add_block(b, -1.46, 1.46, -0.064, -0.046, z_mid - 0.025, z_mid + 0.025, mat="iron", bev=0.005, tint=0.94)
        add_block(b, -1.46, 1.46, 0.046, 0.064, z_mid - 0.025, z_mid + 0.025, mat="iron", bev=0.005, tint=0.94)

    # 7 stout spiked vertical iron bars + front/back iron rivet bolts at top & bottom intersections!
    for i in range(-3, 4):
        x = i * 0.39
        add_spiked_bar(b, x, z_top=2.035)
        for z_mid in (0.41, 1.93):
            b.rivet((x, -0.064, z_mid), (0, -1, 0), r=0.014, h=0.009, mat="iron", n=4, tint=1.0)
            b.rivet((x, 0.064, z_mid), (0, 1, 0), r=0.014, h=0.009, mat="iron", n=4, tint=1.0)

    # Two forged octagonal iron hoist rings atop the upper iron cap
    add_lifting_ring(b, -0.78, 2.044)
    add_lifting_ring(b, 0.78, 2.044)

    return b.build(NAME, sharp=34)


def main():
    fresh()
    ob = build()
    finish_arena(
        NAME,
        ob,
        top=[turn(at=(0, 0, 0))],
        close=turn(),
        camera=((2.4, -3.5, 1.85), (0.0, 0.0, 1.05), 48),
        sun_close=225,
        most=1200,
    )


if __name__ == "__main__":
    main()
