"""The gladiator with more detail, to be compared with fighter.py in #lab: toes, fingers, muscles, solid armour.
npm run art -- detail

The same bones and nodes as public/models/fighter.glb, so every movement fits. The body is made in _detailBody.py, what it wears in
_detailGear.py. Shade and wear are in the vertex colours, there are no textures."""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..')]

import bpy
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from common import MATERIALS, fresh, material
from _detailBody import BodyMesh
from _detailGear import GearMesh

SOURCE_BODY = os.path.join(HERE, 'source', 'body.glb')
OUT_GLB = os.path.join(HERE, '..', '..', 'public', 'models', 'versions', 'fighter', 'detail.glb')


def load_rig_only():
    """Import exact 52-bone skeleton from source/body.glb and discard its mesh."""
    fresh()
    bpy.ops.import_scene.gltf(filepath=SOURCE_BODY, bone_heuristic='BLENDER')
    rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    for o in list(bpy.data.objects):
        if o is not rig:
            bpy.data.objects.remove(o, do_unlink=True)
    return rig


def add_attachment_nodes(rig):
    """Add exact head, hand0, hand1 empty nodes matching public/models/fighter.glb."""
    def node(name, bone, m):
        e = bpy.data.objects.new(name, None)
        e.empty_display_size = 0.05
        bpy.context.scene.collection.objects.link(e)
        e.parent = rig
        e.parent_type = 'BONE'
        e.parent_bone = bone
        bpy.context.view_layer.update()
        e.matrix_world = m

    bpy.context.view_layer.update()
    node('head', 'Head', Matrix.Translation((0, 0.006, 1.700)))
    for x, s, name in (('l', -1, 'hand0'), ('r', 1, 'hand1')):
        m = Matrix((Vector((s, 0, 0)), Vector((0, 0, 1)) * s, Vector((0, 1, 0)))).transposed().to_4x4()
        m.translation = (s * 0.794, -0.057, 1.424)
        node(name, 'hand_' + x, m)


def bake_vertex_ao_and_wear(ob):
    """Bake raytraced hemisphere Ambient Occlusion + curvature edge-wear + warm crevice shading
    directly into vertex colors (`Color`)."""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    col_layer = bm.loops.layers.float_color.get('Color') or bm.loops.layers.float_color.new('Color')

    # Per-vertex discrete mean curvature (convex edges/muscles > 0, concave crevices/folds < 0)
    curv = [0.0] * len(bm.verts)
    for v in bm.verts:
        if not v.link_edges:
            continue
        avg = Vector((0.0, 0.0, 0.0))
        for e in v.link_edges:
            avg += e.other_vert(v).co
        avg /= len(v.link_edges)
        curv[v.index] = (v.co - avg).dot(v.normal)

    # Full-model BVH raytraced AO (20 Fibonacci hemisphere rays per vertex)
    # Straps cast real contact shadows on skin, plates cast shadows on leather, pleats shade folds.
    tree = BVHTree.FromBMesh(bm)
    n_rays = 20
    golden = (1.0 + math.sqrt(5.0)) / 2.0
    dirs = []
    for k in range(n_rays):
        z = (k + 0.5) / n_rays
        r = math.sqrt(max(0.0, 1.0 - z * z))
        phi = 2.0 * math.pi * k / golden
        dirs.append(Vector((r * math.cos(phi), r * math.sin(phi), z)))

    ao = [1.0] * len(bm.verts)
    max_dist = 0.20
    for v in bm.verts:
        n = v.normal
        if n.length < 1e-6:
            continue
        n = n.normalized()
        up = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
        tx = up.cross(n).normalized()
        ty = n.cross(tx)
        origin = v.co + n * 0.0022
        occ = 0.0
        for d in dirs:
            wdir = tx * d.x + ty * d.y + n * d.z
            hit = tree.ray_cast(origin, wdir, max_dist)
            if hit[0] is not None:
                occ += max(0.0, 1.0 - hit[3] / max_dist) ** 1.15
        ao[v.index] = 1.0 - 0.56 * (occ / n_rays)

    mats = [m.name.split('.')[0] for m in me.materials]
    for f in bm.faces:
        mname = mats[f.material_index]
        for loop in f.loops:
            vi = loop.vert.index
            bc = loop[col_layer]
            p = loop.vert.co
            c_val = curv[vi]
            a_val = ao[vi]
            # Subtle vertical arena-light gradient (sand bounce from below, sun from above)
            h_grad = 0.90 + 0.13 * min(1.0, max(0.0, p.z / 1.78))

            # Subtle deterministic worn patina wave (organic hand-hammered/arena-worn feel, zero noise)
            patina = 0.055 * math.sin(p.x * 23.0 + p.z * 19.0) * math.cos(p.y * 27.0 - p.z * 13.0)

            if mname == 'skin':
                # Warm heroic musculature relief with subtle warm subsurface shift in crevices.
                relief = 0.95 + max(-0.20, min(0.11, c_val * 24.0))
                sh = a_val * relief * h_grad
                r = min(1.0, max(0.18, bc[0] * sh * 1.03))
                g = min(1.0, max(0.14, bc[1] * (sh ** 1.08)))
                b = min(1.0, max(0.12, bc[2] * (sh ** 1.16)))
            elif mname == 'bronze':
                # Worn burnished bronze: brighter polished edges/ridges, dark oxidized patina in crevices.
                edge = max(-0.26, min(0.24, c_val * 46.0))
                sh = (0.34 + 0.66 * a_val) * (0.93 + edge + patina) * (0.92 + 0.10 * min(1.0, p.z / 1.6))
                r = min(1.0, max(0.18, bc[0] * sh * 1.02))
                g = min(1.0, max(0.16, bc[1] * sh * 0.98))
                b = min(1.0, max(0.14, bc[2] * sh * 0.92))
            elif mname == 'leather':
                # Worn oiled leather: scuffed lighter edges, rich dark creases, arena dust near sand.
                edge = max(-0.22, min(0.30, c_val * 48.0))
                dust = 0.06 * max(0.0, 1.0 - p.z / 0.25)
                sh = (0.36 + 0.64 * a_val) * (0.94 + edge + patina * 1.2)
                r = min(1.0, max(0.16, bc[0] * sh * 1.05 + dust))
                g = min(1.0, max(0.14, bc[1] * sh * 0.98 + dust * 0.72))
                b = min(1.0, max(0.12, bc[2] * sh * 0.90 + dust * 0.45))
            elif mname == 'team':
                # Vibrant team cloth/armor: deep AO in folds, crisp bright highlights on crests, subtle hem wear.
                edge = max(-0.18, min(0.14, c_val * 26.0))
                sh = (0.44 + 0.56 * a_val) * (0.96 + edge + patina * 0.5) * h_grad
                r = min(1.0, max(0.25, bc[0] * sh))
                g = min(1.0, max(0.25, bc[1] * sh))
                b = min(1.0, max(0.25, bc[2] * sh))
            elif mname == 'iron':
                # Crisp forged iron rivets/studs
                edge = max(-0.18, min(0.18, c_val * 32.0))
                sh = (0.45 + 0.55 * a_val) * (0.96 + edge)
                r = min(1.0, max(0.22, bc[0] * sh))
                g = min(1.0, max(0.22, bc[1] * sh))
                b = min(1.0, max(0.24, bc[2] * sh * 1.03))
            else:  # cloth (linen wraps, dark hair, dark subligaculum)
                edge = max(-0.18, min(0.15, c_val * 28.0))
                sh = (0.42 + 0.58 * a_val) * (0.95 + edge)
                r = min(1.0, max(0.06, bc[0] * sh))
                g = min(1.0, max(0.05, bc[1] * sh))
                b = min(1.0, max(0.04, bc[2] * sh))

            loop[col_layer] = (r, g, b, 1.0)

    bm.to_mesh(me)
    bm.free()


def clamp_weights_to_4(ob):
    """Guarantee every vertex has at most 4 non-zero bone weights summing to 1.0."""
    for v in ob.data.vertices:
        gs = [(g.group, g.weight) for g in v.groups if g.weight > 1e-4]
        if len(gs) > 4:
            gs.sort(key=lambda x: -x[1])
            drop = gs[4:]
            keep = gs[:4]
            tot = sum(w for _, w in keep)
            for gi, _ in drop:
                ob.vertex_groups[gi].remove([v.index])
            for gi, w in keep:
                ob.vertex_groups[gi].add([v.index], w / tot, 'REPLACE')


def main():
    rig = load_rig_only()

    body_builder = BodyMesh()
    body_builder.build_all()
    body_ob = body_builder.to_blender_object(rig, material)

    gear_builder = GearMesh(body_builder)
    gear_builder.build_all()
    gear_ob = gear_builder.to_blender_object(rig, material)

    # Join gear into body as one single skinned mesh (`fighter`)
    bpy.ops.object.select_all(action='DESELECT')
    gear_ob.select_set(True)
    body_ob.select_set(True)
    bpy.context.view_layer.objects.active = body_ob
    bpy.ops.object.join()

    ob = body_ob
    ob.name = ob.data.name = 'fighter'
    ob.data.color_attributes.active_color = ob.data.color_attributes['Color']
    ob.data.color_attributes.render_color_index = 0

    clamp_weights_to_4(ob)
    bake_vertex_ao_and_wear(ob)
    add_attachment_nodes(rig)

    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    mats = [m.name for m in ob.data.materials]
    print(f'MODEL fighter: {tris} triangles, {len(ob.data.vertices)} verts, materials={mats}')
    if tris > 22000:
        raise SystemExit(f'WRONG too many triangles: {tris} > 22000')

    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        export_yup=True,
        export_vertex_color='ACTIVE',
        export_all_vertex_colors=False,
        export_animations=False,
        export_texcoords=False,
        export_skins=True,
        export_def_bones=False,
        export_cameras=False,
        export_lights=False,
    )


if __name__ == '__main__':
    main()
