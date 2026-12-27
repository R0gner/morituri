"""Shared by all model scripts: mesh building, materials, export, check, preview pictures.

A script looks like this:
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
    from common import *
    fresh()
    b = Builder()
    b.loft(...)                     # closed shapes, as many as needed
    ob = b.build('column')
    finish('column', ob, [turn(at=(0, 0, 0))], turn(), ((3, -4, 3), (0, 0, 1), 50))

Blender is Z up, glTF is Y up. The exporter turns (x, y, z) into (x, z, -y), so in here:
"up along the weapon" is +Z, "the edge" is +X and "forward, away from the gladiator" is +Y.
"""
import bpy, bmesh, math, os, sys, time
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

ART = os.path.dirname(os.path.abspath(__file__))
sin, cos, rad = math.sin, math.cos, math.radians
MODELS = os.path.join(ART, '..', 'public', 'models')
PREVIEWS = os.path.join(ART, 'previews')              # not in the repository

# name: (linear colour, roughness, metalness). Vertex colours only darken these.
MATERIALS = {
    'iron':    ((0.72, 0.77, 0.86), 0.35, 0.65),       # not all metal: it shall be bright under any sky
    'bronze':  ((0.70, 0.43, 0.19), 0.40, 1.0),
    'leather': ((0.13, 0.048, 0.022), 0.75, 0.0),
    'wood':    ((0.27, 0.135, 0.06), 0.70, 0.0),
    'bone':    ((0.62, 0.50, 0.33), 0.65, 0.0),
    'cloth':   ((0.50, 0.42, 0.30), 0.90, 0.0),
    'skin':    ((0.52, 0.27, 0.16), 0.60, 0.0),
    'gold':    ((0.90, 0.60, 0.18), 0.30, 1.0),
    'stone':   ((0.40, 0.35, 0.28), 0.90, 0.0),
    'sand':    ((0.40, 0.26, 0.14), 0.95, 0.0),
    'team':    ((0.44, 0.018, 0.016), 0.65, 0.0),
}


class Builder:
    """Collects closed shapes. Every shape is watertight on its own."""

    def __init__(self):
        self.verts, self.faces = [], []

    def v(self, p):
        self.verts.append(Vector(p))
        return len(self.verts) - 1

    def f(self, idx, mat, tint=1.0):
        """tint: one number, or one for each corner."""
        tints = list(tint) if isinstance(tint, (list, tuple)) else [tint] * len(idx)
        out, t = [], []
        for i, k in zip(idx, tints):
            if i not in out:
                out.append(i)
                t.append(k)
        if len(out) > 2:
            self.faces.append((out, mat, t))

    def loft(self, rings, mat, tint=1.0, sides=None):
        """Skin over rings of points. A ring of one point is a tip. Ends are closed.
        mat and tint may be a list with one entry for each gap between two rings.
        sides: how much darker each side is, for a hard line along the shape."""
        gaps = len(rings) - 1
        mats = mat if isinstance(mat, list) else [mat] * gaps
        tints = tint if isinstance(tint, list) else [tint] * gaps
        ids = [[self.v(p) for p in r] for r in rings]
        n = max(len(r) for r in rings)
        at = lambda r, k: r[k % n] if len(r) > 1 else r[0]
        for g in range(gaps):
            for k in range(n):
                a, b = ids[g], ids[g + 1]
                t = tints[g]
                t = [t[0], t[0], t[1], t[1]] if isinstance(t, tuple) else [t] * 4
                if sides:
                    t = [x * sides[k] for x in t]
                self.f([at(a, k), at(a, k + 1), at(b, k + 1), at(b, k)], mats[g], t)
        flat = lambda t, e: t[e] if isinstance(t, tuple) else t
        self.f(ids[0], mats[0], flat(tints[0], 0))
        self.f(ids[-1], mats[-1], flat(tints[-1], 1))
        return ids

    def hoop(self, rings, mat, tint=1.0):
        """The same as loft, but the last ring joins the first: a rim, a band.
        mat: one, or one for each stretch between two rings. tint: one for each point of a ring."""
        ids = [[self.v(p) for p in r] for r in rings]
        n = len(rings[0])
        t = tint if isinstance(tint, list) else [tint] * n
        for g, a in enumerate(ids):
            c = ids[(g + 1) % len(ids)]
            for k in range(n):
                m = (k + 1) % n
                self.f([a[k], a[m], c[m], c[k]], mat[g] if isinstance(mat, list) else mat, [t[k], t[m], t[m], t[k]])

    def slab(self, A, B, mat, tint=lambda i, j: 1.0, holes=(), hole=0.62, hole_tint=0.12,
             strip=None, frame=0.85):
        """Two grids of points, front and back, closed all around. Where both are at the same
        place it is a sharp edge. holes: cells (i, j) with a round hole right through.
        strip: (column, tint), one column of cells in another brightness, with a hard line.
        frame: how bright a cell with a hole is."""
        R, C = len(A), len(A[0])
        ia = [[self.v(p) for p in row] for row in A]
        ib = [[ia[i][j] if (Vector(A[i][j]) - Vector(B[i][j])).length < 1e-6 else self.v(B[i][j])
               for j in range(C)] for i in range(R)]
        for i in range(R - 1):
            for j in range(C - 1):
                c = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
                t = [tint(*q) for q in c]
                if strip and j == strip[0]:
                    t = [strip[1]] * 4
                if (i, j) not in holes:
                    self.f([ia[a][b] for a, b in c], mat, t)
                    self.f([ib[a][b] for a, b in reversed(c)], mat, t[::-1])
                    continue
                rims = []
                for ids in (ia, ib):
                    P = [self.verts[ids[a][b]] for a, b in c]
                    rim = []
                    for k in range(8):
                        w = math.radians(45 * k + 22.5 + 180)
                        x, y = 0.5 + 0.5 * hole * math.cos(w), 0.5 + 0.5 * hole * math.sin(w)
                        rim.append(self.v(P[0].lerp(P[1], x).lerp(P[3].lerp(P[2], x), y)))
                    rims.append(rim)
                    # corners sit at 225, 315, 45, 135 degrees, between rim points 0/1, 2/3, 4/5, 6/7
                    for k in range(4):
                        q = c[k]
                        n = c[(k + 1) % 4]
                        self.f([ids[q[0]][q[1]], rim[2 * k + 1], rim[2 * k]], mat, frame)
                        self.f([ids[q[0]][q[1]], ids[n[0]][n[1]], rim[(2 * k + 2) % 8], rim[2 * k + 1]], mat, frame)
                for k in range(8):
                    m = (k + 1) % 8
                    self.f([rims[0][k], rims[0][m], rims[1][m], rims[1][k]], mat, hole_tint)
        edge = [(0, j) for j in range(C)] + [(i, C - 1) for i in range(1, R)] \
            + [(R - 1, j) for j in range(C - 2, -1, -1)] + [(i, 0) for i in range(R - 2, 0, -1)]
        for k, p in enumerate(edge):
            q = edge[(k + 1) % len(edge)]
            self.f([ia[p[0]][p[1]], ia[q[0]][q[1]], ib[q[0]][q[1]], ib[p[0]][p[1]]], mat,
                   [tint(*p), tint(*q), tint(*q), tint(*p)])

    def rivet(self, at, normal, r=0.010, h=0.007, mat='iron', n=6, tint=1.0):
        """A low dome, sunk a little into what it sits on."""
        N = Vector(normal).normalized()
        U = N.orthogonal().normalized()
        W = N.cross(U)
        ring = lambda s, d: [Vector(at) + N * d + (U * math.cos(2 * math.pi * k / n) + W * math.sin(2 * math.pi * k / n)) * s
                             for k in range(n)]
        self.loft([ring(r, -0.0055), ring(r * 0.85, h * 0.6), [Vector(at) + N * h]], mat, tint)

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
        layer = bm.loops.layers.float_color.new('Color')
        vs = [bm.verts.new(p) for p in self.verts]
        for idx, m, t in self.faces:
            face = bm.faces.new([vs[i] for i in idx])
            face.material_index = used.index(m)
            face.smooth = True
            for loop, k in zip(face.loops, t):
                loop[layer] = (k, k, k, 1)
        for v in [v for v in bm.verts if not v.link_faces]:
            bm.verts.remove(v)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3], quad_method='BEAUTY')
        bm.to_mesh(me)
        bm.free()
        me.color_attributes.active_color = me.color_attributes['Color']
        me.color_attributes.render_color_index = 0
        me.set_sharp_from_angle(angle=math.radians(sharp))
        return ob


def circle(r, z, n, phase=0.5, sx=1, sy=1, tilt=0):
    out = []
    for k in range(n):
        a = 2 * math.pi * (k + phase) / n
        out.append((r * sx * math.cos(a), r * sy * math.sin(a), z + tilt * math.cos(a)))
    return out


def inside(p, polygon):
    """Is the point in the polygon?"""
    x, y = p[0], p[1]
    odd = False
    for (ax, ay), (cx, cy) in zip(polygon, polygon[1:] + polygon[:1]):
        if (ay > y) != (cy > y) and x < ax + (y - ay) / (cy - ay) * (cx - ax):
            odd = not odd
    return odd


def board(b, outline, front, back, look, shapes=(), lines=(), back_lines=(), back_look=None, side=('wood', 0.5)):
    """A board of any outline, flat or bent, with painted shapes on its front that need no picture.
    outline: points (u, v). front(u, v), back(u, v): where that is in space.
    look(u, v): (material, tint) for a face with its middle there, a third value gives tints for a corner.
    shapes: polygons, lines: pairs of points. Both become edges on the front, and nothing more is cut."""
    def side_of(polygons, segments, place, paint):
        pts, edges = [Vector(p) for p in outline], []
        for poly in polygons:
            first = len(pts)
            pts += [Vector(p) for p in poly]
            edges += [(first + k, first + (k + 1) % len(poly)) for k in range(len(poly))]
        for p, q in segments:
            pts += [Vector(p), Vector(q)]
            edges.append((len(pts) - 2, len(pts) - 1))
        out, _, tris, orig, *_ = delaunay_2d_cdt(pts, edges, [list(range(len(outline)))], 1, 1e-4)
        ids = [b.v(place(*p)) for p in out]
        for t in tris:
            u, v = (sum(out[i][k] for i in t) / 3 for k in (0, 1))
            mat, tint, *corner = paint(u, v)
            b.f([ids[i] for i in t], mat, [corner[0](*out[i], tint) for i in t] if corner else tint)
        at = {i: ids[k] for k, group in enumerate(orig) for i in group if i < len(outline)}
        if len(at) != len(outline) or len(set(at.values())) != len(outline):
            raise SystemExit('WRONG outline: points too close to each other')
        return [at[i] for i in range(len(outline))]

    f = side_of(shapes, lines, front, look)
    k = side_of((), back_lines, back, back_look or look)
    for i in range(len(outline)):
        m = (i + 1) % len(outline)
        b.f([f[i], f[m], k[m], k[i]], *side)


def material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    colour, rough, metal = MATERIALS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*colour, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    m.diffuse_color = (*colour, 1)
    return m


def tint_materials():
    """Only for the pictures: multiply with the vertex colour, as every glTF viewer does."""
    for name in MATERIALS:
        m = bpy.data.materials.get(name)
        if not m:
            continue
        nt = m.node_tree
        p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        a = nt.nodes.new('ShaderNodeVertexColor')
        a.layer_name = 'Color'
        x = nt.nodes.new('ShaderNodeVectorMath')
        x.operation = 'MULTIPLY'
        x.inputs[1].default_value = MATERIALS[name][0]
        nt.links.new(a.outputs['Color'], x.inputs[0])
        nt.links.new(x.outputs[0], p.inputs['Base Color'])


def empty(name, at, parent):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.05
    e.location = at
    e.parent = parent
    bpy.context.scene.collection.objects.link(e)


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def export(name):
    os.makedirs(MODELS, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(MODELS, name + '.glb'), export_format='GLB', export_yup=True,
                              export_apply=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_animations=False, export_cameras=False, export_lights=False,
                              export_texcoords=False)


def check(name, most=1500):
    """Loads the finished file again. Stops with an error if a shape is not closed or has too many triangles."""
    fresh()
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, name + '.glb'))
    wrong = []
    for o in [o for o in bpy.data.objects if o.type == 'MESH']:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        tris = len(bm.faces)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bm.faces.ensure_lookup_table()
        lo, hi = ([k(v.co[i] for v in bm.verts) for i in range(3)] for k in (min, max))
        # in the axes of glTF: x, y up, z towards the back
        print('MODEL %s: %d triangles, x %.3f..%.3f, y %.3f..%.3f, z %.3f..%.3f, %s' % (
            o.name, tris, lo[0], hi[0], lo[2], hi[2], -hi[1], -lo[1], ' '.join(m.name for m in o.data.materials)))
        seen = set()
        for f in bm.faces:
            key = frozenset(v.index for v in f.verts)
            if key in seen:
                print('MODEL   the same face twice at', [round(k, 3) for k in f.calc_center_median()])
            seen.add(key)
        counts = {
            'triangles too many': max(0, tris - most),
            'open edges': sum(len(e.link_faces) != 2 for e in bm.edges),
            'turned faces': sum(len(e.link_faces) == 2 and not e.is_contiguous for e in bm.edges),
            'doubled faces': tris - len(seen),
            'faces without area': sum(f.calc_area() < 1e-8 for f in bm.faces),
            'loose points': sum(not v.link_faces for v in bm.verts),
            'faces of two parts in one place': flicker(bm),
            'parts inside out': sum(v <= 0 for v in volumes(bm)),
        }
        wrong += ['%s: %d %s' % (o.name, n, what) for what, n in counts.items() if n]
        bm.free()
    if wrong:
        raise SystemExit('WRONG ' + '; '.join(wrong))


def volumes(bm):
    left, out = set(bm.faces), []
    while left:
        todo, part = [left.pop()], []
        while todo:
            f = todo.pop()
            part.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g in left:
                        left.remove(g)
                        todo.append(g)
        out.append(sum(f.verts[0].co.dot(f.verts[1].co.cross(f.verts[2].co)) for f in part) / 6)
    return out


def flicker(bm):
    """Two faces of different parts in the same plane fight about which one is seen."""
    tree, n = BVHTree.FromBMesh(bm), 0
    for f in bm.faces:
        for _, normal, i, _ in tree.find_nearest_range(f.calc_center_median(), 0.0003):
            if i != f.index and not set(f.verts) & set(bm.faces[i].verts) and abs(normal.dot(f.normal)) > 0.98:
                print('MODEL   two faces in one place at', [round(k, 3) for k in f.calc_center_median()])
                n += 1
    return n


def finish(name, ob, top, close, camera, sun_close=215, most=1500):
    """What every script ends with: the .glb, the two previews, the check. Without previews: PREVIEW=0."""
    export(name)
    if os.environ.get('PREVIEW') != '0':
        pictures(name, ob, top, close, camera, sun_close=sun_close)
    check(name, most)


# ---------------------------------------------------------------- pictures

def stage(sun_from, elevation=27):
    """Sand, a warm low sun and an evening sky."""
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 5
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    s.render.image_settings.file_format = 'PNG'

    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 4.8
    sun.data.color = (1.0, 0.80, 0.58)
    sun.data.angle = math.radians(1.2)
    a, e = math.radians(sun_from), math.radians(elevation)
    d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
    sun.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    s.collection.objects.link(sun)

    w = bpy.data.worlds.new('sky')
    s.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    co, sep, ramp = (nt.nodes.new(k) for k in ('ShaderNodeTexCoord', 'ShaderNodeSeparateXYZ', 'ShaderNodeValToRGB'))
    nt.links.new(co.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    el = ramp.color_ramp.elements
    el[0].position, el[0].color = 0.0, (0.55, 0.33, 0.17, 1)
    el[1].position, el[1].color = 1.0, (0.36, 0.47, 0.68, 1)
    el.new(0.12).color = (1.0, 0.66, 0.36, 1)
    el.new(0.4).color = (0.58, 0.60, 0.66, 1)
    bg.inputs[1].default_value = 0.5

    me = bpy.data.meshes.new('ground')
    me.from_pydata([(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [], [(0, 1, 2, 3)])
    g = bpy.data.objects.new('ground', me)
    s.collection.objects.link(g)
    m = bpy.data.materials.new('ground')
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Roughness'].default_value = 0.95
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    big, small = nt.nodes.new('ShaderNodeTexNoise'), nt.nodes.new('ShaderNodeTexNoise')
    big.inputs['Scale'].default_value, small.inputs['Scale'].default_value = 2.2, 60
    big.inputs['Detail'].default_value = 5
    r = nt.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].position, r.color_ramp.elements[0].color = 0.35, (0.30, 0.185, 0.095, 1)
    r.color_ramp.elements[1].position, r.color_ramp.elements[1].color = 0.68, (0.42, 0.275, 0.15, 1)
    add = nt.nodes.new('ShaderNodeMath')
    add.operation = 'MULTIPLY_ADD'
    add.inputs[1].default_value = 0.25
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.5
    bump.inputs['Distance'].default_value = 0.03
    for n in (big, small):
        nt.links.new(geo.outputs['Position'], n.inputs['Vector'])
    nt.links.new(small.outputs[0], add.inputs[0])
    nt.links.new(big.outputs[0], add.inputs[2])
    nt.links.new(big.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], p.inputs['Base Color'])
    nt.links.new(add.outputs[0], bump.inputs['Height'])
    nt.links.new(bump.outputs[0], p.inputs['Normal'])
    me.materials.append(m)

    # the wall of the arena far behind, it takes no light away
    n, far = 48, 11
    ring = [(far * math.cos(2 * math.pi * k / n), far * math.sin(2 * math.pi * k / n)) for k in range(n)]
    me = bpy.data.meshes.new('wall')
    me.from_pydata([(x, y, z) for z in (-1, 9) for x, y in ring], [],
                   [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)])
    me.shade_smooth()
    wall = bpy.data.objects.new('wall', me)
    wall.visible_shadow = wall.visible_diffuse = wall.visible_glossy = False
    s.collection.objects.link(wall)
    m = bpy.data.materials.new('wall')
    m.use_nodes = True
    p = next(k for k in m.node_tree.nodes if k.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (0.13, 0.085, 0.055, 1)
    p.inputs['Roughness'].default_value = 1
    me.materials.append(m)


def shoot(path, size, samples, at, look, lens=50, ortho=None, height=None):
    """height: when the picture is not square, size is its width then."""
    s = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.location = at
    if ortho:
        cam.data.type, cam.data.ortho_scale = 'ORTHO', ortho
    else:
        cam.data.lens = lens
        cam.rotation_euler = (Vector(look) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    s.render.resolution_x, s.render.resolution_y = size, height or size
    s.cycles.samples = samples
    s.cycles.time_limit = 7                       # the machine is shared: no render over 20 seconds
    s.render.filepath = os.path.join(PREVIEWS, path)
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print('PICTURE', path, round(time.time() - t, 1), 's')


def copy_of(ob):
    c = ob.copy()
    bpy.context.scene.collection.objects.link(c)
    return c


def pictures(name, ob, top_poses, close_pose, camera, sun_top=215, sun_close=215):
    """top_poses: list of matrices, the thing is shown once for each. close_pose: where it
    is for the second picture. camera: (from, looks at, lens in mm)."""
    tint_materials()
    rest = ob.matrix_world.copy()
    stage(sun_top)
    things = [ob] + [copy_of(ob) for _ in top_poses[1:]]
    for t, m in zip(things, top_poses):
        t.matrix_world = m
    shoot(name + '-top.png', 400, 48, (0, 0, 8), None, ortho=400 / 90)
    for t in things[1:]:
        bpy.data.objects.remove(t)
    ob.matrix_world = close_pose
    a, e = math.radians(sun_close), math.radians(27)
    d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
    bpy.data.objects['sun'].rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    shoot(name + '-close.png', 1000, 20, *camera)
    ob.matrix_world = rest


def turn(x=0, y=0, z=0, at=(0, 0, 0)):
    """Degrees, around X first, then Y, then Z, then moved."""
    r = lambda a, k: Matrix.Rotation(math.radians(a), 4, k)
    return Matrix.Translation(at) @ r(z, 'Z') @ r(y, 'Y') @ r(x, 'X')
