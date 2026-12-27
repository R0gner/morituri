"""Shared helpers for Morituri arena pieces, building on art/common.py."""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import common  # noqa: E402
from common import (  # noqa: E402
    ART,
    MODELS,
    PREVIEWS,
    MATERIALS,
    Builder,
    circle,
    fresh,
    turn,
    material,
    tint_materials,
    stage,
    shoot,
    empty,
)

# Distinct Roman travertine / weathered limestone vertex-colour multipliers (<= 1.0).
# Wide enough range (0.64..1.00) so stone-to-stone variation reads clearly under AgX from above!
STONE_TINTS = [
    (1.00, 0.96, 0.88),  # bright sun-bleached travertine
    (0.84, 0.77, 0.66),  # warm golden-ochre block
    (0.72, 0.70, 0.67),  # cool weathered grey limestone
    (0.95, 0.87, 0.75),  # warm sandstone
    (0.68, 0.63, 0.56),  # darker aged umber block
    (0.92, 0.90, 0.85),  # pale chalky ashlar
    (0.76, 0.68, 0.57),  # dusty ochre stone
    (0.88, 0.81, 0.71),  # medium Roman travertine
    (0.64, 0.61, 0.58),  # deep shadowed weathered block
]

WOOD_TINTS = [
    (0.95, 0.90, 0.82),
    (0.76, 0.70, 0.62),
    (0.86, 0.79, 0.70),
    (0.66, 0.60, 0.52),
    (0.82, 0.76, 0.68),
]


def stone_tint(seed, scale=1.0):
    """Return a deterministic RGB stone vertex-colour multiplier for block index `seed`."""
    idx = (seed * 7 + 3) % len(STONE_TINTS)
    r, g, b = STONE_TINTS[idx]
    return (min(1.0, r * scale), min(1.0, g * scale), min(1.0, b * scale))


def wood_tint(seed, scale=1.0):
    idx = (seed * 5 + 1) % len(WOOD_TINTS)
    r, g, b = WOOD_TINTS[idx]
    return (min(1.0, r * scale), min(1.0, g * scale), min(1.0, b * scale))


def scale_tint(tint, factor):
    if isinstance(tint, (tuple, list)):
        return tuple(min(1.0, max(0.0, c * factor)) for c in tint)
    return min(1.0, max(0.0, tint * factor))


class ArenaBuilder(Builder):
    """Extends common.Builder so vertex tints may be scalar floats OR RGB 3-tuples."""

    def f(self, idx, mat, tint=1.0):
        if isinstance(tint, list):
            tints = list(tint)
        else:
            tints = [tint] * len(idx)
        out, t = [], []
        for i, k in zip(idx, tints):
            if i not in out:
                out.append(i)
                t.append(k)
        if len(out) > 2:
            self.faces.append((out, mat, t))

    def loft(self, rings, mat, tint=1.0):
        """Skin over rings of points. Supports scalar or RGB 3-tuple tint, or list per gap."""
        gaps = len(rings) - 1
        mats = mat if isinstance(mat, list) else [mat] * gaps
        tints = tint if isinstance(tint, list) else [tint] * gaps
        ids = [[self.v(p) for p in r] for r in rings]
        n = max(len(r) for r in rings)
        at = lambda r, k: r[k % n] if len(r) > 1 else r[0]

        def is_pair(x):
            return isinstance(x, tuple) and len(x) == 2

        for g in range(gaps):
            for k in range(n):
                a, b = ids[g], ids[g + 1]
                tg = tints[g]
                if is_pair(tg):
                    t = [tg[0], tg[0], tg[1], tg[1]]
                else:
                    t = tg
                self.f([at(a, k), at(a, k + 1), at(b, k + 1), at(b, k)], mats[g], t)
        flat = lambda t, e: t[e] if is_pair(t) else t
        self.f(ids[0], mats[0], flat(tints[0], 0))
        self.f(ids[-1], mats[-1], flat(tints[-1], 1))
        return ids

    def build(self, name, sharp=32):
        me = bpy.data.meshes.new(name)
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        used = []
        for _, m, _ in self.faces:
            if m not in used:
                used.append(m)
        for m in used:
            me.materials.append(material(m))
        bm = bmesh.new()
        layer = bm.loops.layers.float_color.new("Color")
        vs = [bm.verts.new(p) for p in self.verts]
        for idx, m, t in self.faces:
            face = bm.faces.new([vs[i] for i in idx])
            face.material_index = used.index(m)
            face.smooth = True
            for loop, k in zip(face.loops, t):
                if isinstance(k, (tuple, list)):
                    loop[layer] = (k[0], k[1], k[2], 1.0)
                else:
                    loop[layer] = (k, k, k, 1.0)
        for v in [v for v in bm.verts if not v.link_faces]:
            bm.verts.remove(v)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3], quad_method="BEAUTY")
        bm.to_mesh(me)
        bm.free()
        me.color_attributes.active_color = me.color_attributes["Color"]
        me.color_attributes.render_color_index = 0
        me.set_sharp_from_angle(angle=math.radians(sharp))
        return ob


def rect_ring(x0, x1, y0, y1, z, corner_offsets=None):
    pts = [
        (x0, y0, z),
        (x1, y0, z),
        (x1, y1, z),
        (x0, y1, z),
    ]
    if corner_offsets:
        pts = [
            (p[0] + o[0], p[1] + o[1], p[2] + o[2])
            for p, o in zip(pts, corner_offsets)
        ]
    return pts


def add_block(
    b,
    x0,
    x1,
    y0,
    y1,
    z0,
    z1,
    mat="stone",
    bev=0.014,
    tint=1.0,
    bot_ao=0.86,
    top_wear=None,
    bev_top=None,
):
    """Add a closed beveled rectangular block (28 triangles)."""
    bt = bev if bev_top is None else bev_top
    b_xy = min(bev, 0.25 * (x1 - x0), 0.25 * (y1 - y0))
    bt_xy = min(bt, 0.28 * (x1 - x0), 0.28 * (y1 - y0))
    bz_bot = min(bev, 0.25 * (z1 - z0))
    bz_top = min(bt, 0.25 * (z1 - z0))

    r0 = rect_ring(x0 + b_xy, x1 - b_xy, y0 + b_xy, y1 - b_xy, z0)
    r1 = rect_ring(x0, x1, y0, y1, z0 + bz_bot)
    r2 = rect_ring(x0, x1, y0, y1, z1 - bz_top, top_wear)
    r3 = rect_ring(x0 + bt_xy, x1 - bt_xy, y0 + bt_xy, y1 - bt_xy, z1, top_wear)

    t_bot = scale_tint(tint, bot_ao)
    t_mid = scale_tint(tint, 0.5 * (1.0 + bot_ao))
    t_top = tint
    b.loft([r0, r1, r2, r3], mat, [(t_bot, t_mid), (t_mid, t_top), (t_top, t_top)])


def add_plain_box(b, x0, x1, y0, y1, z0, z1, mat="stone", tint=1.0):
    """Add a crisp 12-triangle closed box."""
    r0 = rect_ring(x0, x1, y0, y1, z0)
    r1 = rect_ring(x0, x1, y0, y1, z1)
    b.loft([r0, r1], mat, tint)


def add_sand_drift(b, x0, x1, y_wall, depth=0.26, height=0.14, segs=6, seed=0, taper_l=True, taper_r=True):
    """Smooth concave windblown sand mound banking against an inner wall at y=y_wall (facing -Y).
    Tapers organically at free ends (taper_l / taper_r) and blends softly into the arena sand."""
    rings = []
    for i in range(segs + 1):
        u = i / segs
        x = x0 + (x1 - x0) * u
        wave = 0.88 + 0.12 * math.sin(u * math.pi * 2.0 + seed * 1.3)
        taper = 1.0
        if taper_l and u < 0.25:
            taper *= 0.12 + 0.88 * math.sin((u / 0.25) * math.pi * 0.5)
        if taper_r and u > 0.75:
            taper *= 0.12 + 0.88 * math.sin(((1.0 - u) / 0.25) * math.pi * 0.5)
        h = max(0.022, height * wave * taper)
        d = max(0.035, depth * (0.88 + 0.12 * math.cos(u * math.pi * 2.0 + seed)) * taper)
        y_back = y_wall + 0.022
        # Smooth concave ski-slope profile (5 points) that melts into the arena floor!
        rings.append([
            (x, y_back, 0.012),
            (x, y_wall - d, 0.000),
            (x, y_wall - d * 0.62, h * 0.20),
            (x, y_wall - d * 0.28, h * 0.56),
            (x, y_back, h),
        ])
    t_sand = (0.84, 0.79, 0.73)
    b.loft(rings, "sand", t_sand)


def add_corner_sand_drift(b, x_wall, y_wall, arm_x_end, arm_y_end, depth=0.28, height=0.17):
    """Continuous curved sand dune sweeping smoothly around an inner (+X, -Y) corner pocket!"""
    # Trace stations along the L-corner spine from (arm_x_end, y_wall) -> (x_wall, y_wall) -> (x_wall, arm_y_end)
    stations = [
        # (bx, by, out_dx, out_dy, d, h)
        (arm_x_end, y_wall, 0.0, -1.0, depth * 0.78, height * 0.74),
        (x_wall + 0.42, y_wall, 0.0, -1.0, depth * 0.88, height * 0.84),
        (x_wall + 0.12, y_wall, 0.26, -0.96, depth * 1.04, height * 0.96),
        (x_wall, y_wall, 0.707, -0.707, depth * 1.24, height * 1.12),   # deepest dune right in inner corner!
        (x_wall, y_wall - 0.12, 0.96, -0.26, depth * 1.04, height * 0.96),
        (x_wall, y_wall - 0.42, 1.0, 0.0, depth * 0.88, height * 0.84),
        (x_wall, arm_y_end, 1.0, 0.0, depth * 0.78, height * 0.74),
    ]
    rings = []
    for bx, by, dx, dy, d, h in stations:
        # Tuck back edge 22 mm inside the stone corner walls
        back_x = bx - dx * 0.022
        back_y = by - dy * 0.022
        rings.append([
            (back_x, back_y, 0.012),
            (bx + dx * d, by + dy * d, 0.000),
            (bx + dx * d * 0.62, by + dy * d * 0.62, h * 0.20),
            (bx + dx * d * 0.28, by + dy * d * 0.28, h * 0.56),
            (back_x, back_y, h),
        ])
    t_sand = (0.84, 0.79, 0.73)
    b.loft(rings, "sand", t_sand)


def finish_arena(name, ob, top, close, camera, sun_close=215, most=1200):
    """Export to public/models/arena/<name>.glb, render previews to art/previews/arena/, and validate."""
    os.makedirs(os.path.join(MODELS, "arena"), exist_ok=True)
    os.makedirs(os.path.join(PREVIEWS, "arena"), exist_ok=True)
    common.finish("arena/" + name, ob, top, close, camera, sun_close=sun_close, most=most)
