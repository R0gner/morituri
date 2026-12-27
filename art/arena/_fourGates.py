"""Assemble the arena 'Four Gates' (20 x 11.25 m) out of our exported arena .glb pieces
and render it from straight above at 1920 x 1080 with low warm sun."""

import math
import os
import sys
import time
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import (
    MODELS,
    PREVIEWS,
    fresh,
    stage,
    tint_materials,
    turn,
)

ARENA_DIR = os.path.join(MODELS, "arena")
OUT_PATH = os.path.join(PREVIEWS, "arena", "four-gates.png")


def load_piece(name):
    """Import one .glb piece and return its template mesh object (unlinked from active scene)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ARENA_DIR, name + ".glb"))
    added = [o for o in bpy.data.objects if o not in before]
    mesh_obj = next(o for o in added if o.type == "MESH")
    for o in added:
        if o != mesh_obj:
            bpy.data.objects.remove(o, do_unlink=True)
    # Unlink template so only placed instances appear
    bpy.context.scene.collection.objects.unlink(mesh_obj)
    return mesh_obj


def place(template, x, y, z=0.0, rot_z=0.0, rot_x=0.0, rot_y=0.0):
    inst = template.copy()
    inst.matrix_world = turn(x=rot_x, y=rot_y, z=rot_z, at=(x, y, z))
    bpy.context.scene.collection.objects.link(inst)
    return inst


def populate_stand_row(specs, cx, cy, rot_z, seed):
    """Place seated spectators across the 3 stone tiers of one 4 m standRow."""
    # Local standRow tiers:
    # Tier 1 seat at y=-0.79, z=0.45 -> spectator feet at y=-0.79+0.12? Wait: spectator origin Z=0 is feet,
    # hip is at Z=0.45, knees at y=-0.25 -> place feet at Z=0.00 (tier 1), Z=0.45 (tier 2), Z=0.90 (tier 3)!
    # Local Y of seated hips: tier 1 = -0.78, tier 2 = 0.02, tier 3 = +0.76 (facing -Y toward arena!).
    rad = math.radians(rot_z)
    cr, sr = math.cos(rad), math.sin(rad)
    tiers = [(-0.78, 0.00), (0.02, 0.45), (0.76, 0.90)]
    xs = [-1.58, -0.92, -0.26, 0.38, 1.02, 1.62]
    for ti, (ly, lz) in enumerate(tiers):
        for xi, lx in enumerate(xs):
            h = (seed * 31 + ti * 17 + xi * 13) % 100
            if h < 18:
                continue  # leave occasional empty seat for realistic crowd rhythm
            jx = ((h % 7) - 3) * 0.022
            jy = (((h // 7) % 5) - 2) * 0.015
            jr = (((h // 11) % 7) - 3) * 4.5
            px = cx + (lx + jx) * cr - (ly + jy) * sr
            py = cy + (lx + jx) * sr + (ly + jy) * cr
            spec = specs[(seed + ti + xi * 2) % len(specs)]
            place(spec, px, py, lz, rot_z=rot_z + jr)


def assemble():
    names = [
        "wall",
        "wallCorner",
        "wallEnd",
        "gate",
        "portcullis",
        "column",
        "columnBroken",
        "crate",
        "crateLid",
        "platform",
        "standRow",
        "spectator1",
        "spectator2",
        "spectator3",
        "banner",
        "torch",
    ]
    P = {n: load_piece(n) for n in names}
    specs = [P["spectator1"], P["spectator2"], P["spectator3"]]

    # Arena interior: 20.0 m (X in [-10, +10]) x 11.25 m (Y in [-5.625, +5.625])
    HX = 10.0
    HY = 5.625

    # 1. Four corners (1 m arms along wall axes, inner corner pocket facing into arena)
    place(P["wallCorner"], -HX, +HY, 0.0, rot_z=0.0)     # NW: arms +X, -Y
    place(P["wallCorner"], +HX, +HY, 0.0, rot_z=-90.0)   # NE: arms -Y, -X
    place(P["wallCorner"], +HX, -HY, 0.0, rot_z=180.0)   # SE: arms -X, +Y
    place(P["wallCorner"], -HX, -HY, 0.0, rot_z=90.0)    # SW: arms +Y, +X

    # 2. North (Y=+HY, rot_z=0) and South (Y=-HY, rot_z=180) perimeter walls + gates + flanking columns
    for sign, rz in ((+1.0, 0.0), (-1.0, 180.0)):
        y = sign * HY
        place(P["gate"], 0.0, y, 0.0, rot_z=rz)
        # 3 straight 2 m walls on each side (X = +-4, +-6, +-8 -> spans +-3..+-9)
        for wx in (-8.0, -6.0, -4.0, 4.0, 6.0, 8.0):
            place(P["wall"], wx, y, 0.0, rot_z=rz)
        # Classical columns framing each gate pier cleanly across the +-3.0..+-2.35 junction!
        place(P["column"], -2.68, y, 0.0, rot_z=rz)
        place(P["column"], +2.68, y, 0.0, rot_z=rz)

    # 3. West (X=-HX, rot_z=+90) and East (X=+HX, rot_z=-90) perimeter walls + gates + flanking columns
    for sign, rz in ((-1.0, 90.0), (+1.0, -90.0)):
        x = sign * HX
        place(P["gate"], x, 0.0, 0.0, rot_z=rz)
        # 2 m straight walls connecting corners (+-4.625) cleanly to gate flanking columns (+-2.625)
        place(P["wall"], x, +3.625, 0.0, rot_z=rz)
        place(P["wall"], x, -3.625, 0.0, rot_z=rz)
        place(P["column"], x, +2.54, 0.0, rot_z=rz)
        place(P["column"], x, -2.54, 0.0, rot_z=rz)

    # 4. Portcullises: West & East gates closed (dramatic spiked grate shadow across threshold!),
    # North & South gates open so fighters can charge straight through the open thresholds!
    place(P["portcullis"], -HX, 0.0, 0.0, rot_z=90.0)
    place(P["portcullis"], +HX, 0.0, 0.0, rot_z=-90.0)

    # 5. Four symmetric round starting lift platforms inside the arena
    for px, py in ((-4.6, +2.4), (+4.6, +2.4), (+4.6, -2.4), (-4.6, -2.4)):
        place(P["platform"], px, py, 0.0, rot_z=0.0)

    # 6. Weapon crates: one closed with lid on top (North center), one open with lid beside it (South center)
    place(P["crate"], 0.0, +2.35, 0.0, rot_z=0.0)
    place(P["crateLid"], 0.0, +2.35, 0.625, rot_z=0.0)

    place(P["crate"], 0.0, -2.35, 0.0, rot_z=180.0)
    place(P["crateLid"], 1.55, -2.68, 0.0, rot_z=26.0)

    # 7. Two broken columns in opposite quadrants + two wallEnd spurs terminating stand entryways outside
    place(P["columnBroken"], -6.9, -3.1, 0.0, rot_z=25.0)
    place(P["columnBroken"], +6.9, +3.1, 0.0, rot_z=205.0)
    place(P["wallEnd"], -11.4, +2.25, 0.0, rot_z=90.0)
    place(P["wallEnd"], +11.4, -2.25, 0.0, rot_z=-90.0)

    # 8. Surrounding stone stands (standRow) behind all 4 arena walls, parting cleanly for the 4 gates,
    # populated with cheering Roman spectators!
    stand_seed = 1
    # North & South stands (two 4 m rows on each side of the gate corridor)
    for sign, rz in ((+1.0, 0.0), (-1.0, 180.0)):
        sy = sign * (HY + 1.56)
        for sx in (-8.0, -4.0, 4.0, 8.0):
            place(P["standRow"], sx, sy, 0.0, rot_z=rz)
            populate_stand_row(specs, sx, sy, rz, stand_seed)
            stand_seed += 1

    # West & East stands (one 4 m row on each side of West/East gates)
    for sign, rz in ((-1.0, 90.0), (+1.0, -90.0)):
        sx = sign * (HX + 1.56)
        for sy in (-4.4, +4.4):
            place(P["standRow"], sx, sy, 0.0, rot_z=rz)
            populate_stand_row(specs, sx, sy, rz, stand_seed)
            stand_seed += 1

    # 9. Torches flanking all 4 gate entrances (inside the arena beside the gate piers)
    for gx, gy in (
        (-1.95, +4.85), (+1.95, +4.85),
        (-1.95, -4.85), (+1.95, -4.85),
        (-9.20, +1.95), (-9.20, -1.95),
        (+9.20, +1.95), (+9.20, -1.95),
    ):
        place(P["torch"], gx, gy, 0.0, rot_z=0.0)

    # 10. Banners billowing proudly in direct sunlight along the outer stand corners & gate corridors
    for bx, by, rz in (
        (-2.15, +7.25, 0.0), (+2.15, +7.25, 0.0),
        (-2.15, -7.25, 180.0), (+2.15, -7.25, 180.0),
        (-11.55, +2.15, 90.0), (-11.55, -2.15, 90.0),
        (+11.55, +2.15, -90.0), (+11.55, -2.15, -90.0),
    ):
        place(P["banner"], bx, by, 0.0, rot_z=rz)


def main():
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    fresh()
    assemble()
    tint_materials()
    stage(sun_from=218, elevation=25)

    # Enlarge sand ground & hide close colosseum ring wall so full 27 m arena overview is clean!
    ground = bpy.data.objects.get("ground")
    if ground:
        ground.scale = (2.0, 2.0, 1.0)
    far_wall = bpy.data.objects.get("wall")
    if far_wall:
        bpy.data.objects.remove(far_wall, do_unlink=True)

    s = bpy.context.scene
    cam = bpy.data.objects.new("arena_top_cam", bpy.data.cameras.new("arena_top_cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.location = (0.0, 0.0, 18.0)
    cam.rotation_euler = (0.0, 0.0, 0.0)
    cam.data.type = "ORTHO"
    # 29.4 m wide at 1920x1080 (16:9) cleanly frames the full 20 x 11.25 m arena + all 3 stand tiers!
    cam.data.ortho_scale = 29.4

    s.render.resolution_x = 1920
    s.render.resolution_y = 1080
    s.cycles.samples = 48
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.025
    s.cycles.time_limit = 16
    s.render.filepath = OUT_PATH
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print("PICTURE arena/four-gates.png", round(time.time() - t0, 1), "s")


if __name__ == "__main__":
    main()
