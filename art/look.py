"""A look at finished models in seconds, without rendering: blender -b -t 1 -P art/look.py -- sword axe
Draws every one from several sides into art/previews/look.png. For work on shapes, not for judging light."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np

S = 960                                               # drawn at this size, shown at half of it


def triangles(name):
    fresh()
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, name + '.glb'))
    out = []
    for o in [o for o in bpy.data.objects if o.type == 'MESH']:
        me, m = o.data, o.matrix_world
        tint = me.color_attributes[0].data if me.color_attributes else None
        for p in me.polygons:
            kind = me.materials[p.material_index].name.split('.')[0]
            out.append(([(m @ me.vertices[me.loops[i].vertex_index].co)[:] for i in p.loop_indices],
                        [me.corner_normals[i].vector[:] for i in p.loop_indices],
                        [tint[i].color[0] if tint else 1 for i in p.loop_indices], MATERIALS[kind][0], MATERIALS[kind][2]))
    return [np.array(k, float) for k in zip(*out)]


def draw(P, N, K, B, M, d, mid, size):
    up = (0, 1, 0) if abs(Vector(d).normalized().z) > 0.95 else (0, 0, 1)
    z = np.array(Vector(d).normalized())
    x = np.cross(np.array(up, float), z)
    x /= np.linalg.norm(x)
    y = np.cross(z, x)
    sun = np.array(Vector(-0.6 * x + 0.55 * y + 0.58 * z).normalized())
    Q = P - np.array(mid)
    sx, sy, sz = (Q @ x / size + .5) * S, (.5 - Q @ y / size) * S, Q @ z
    img, deep = np.ones((S, S, 3)) * np.array([.42, .29, .16]), np.full((S, S), -1e9)
    for i in range(len(P)):
        X, Y, Z = sx[i], sy[i], sz[i]
        a = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0])
        x0, x1, y0, y1 = max(int(X.min()), 0), min(int(X.max()) + 2, S), max(int(Y.min()), 0), min(int(Y.max()) + 2, S)
        if a >= -1e-9 or x0 >= x1 or y0 >= y1:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        w1 = ((gx - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (gy - Y[0])) / a
        w2 = ((X[1] - X[0]) * (gy - Y[0]) - (gx - X[0]) * (Y[1] - Y[0])) / a
        w0 = 1 - w1 - w2
        dep = w0 * Z[0] + w1 * Z[1] + w2 * Z[2]
        ok = (w0 >= 0) & (w1 >= 0) & (w2 >= 0) & (dep > deep[y0:y1, x0:x1])
        if not ok.any():
            continue
        w = np.stack([w0[ok], w1[ok], w2[ok]], 1)
        n = w @ N[i]
        n /= np.linalg.norm(n, axis=1)[:, None]
        k = (w @ K[i])[:, None] * B[i]
        l = np.clip(n @ sun, 0, 1)[:, None]
        h = (sun + z) / np.linalg.norm(sun + z)
        r = 2 * (n @ z)[:, None] * n - z
        metal = k * ((0.28 + 0.45 * np.clip(r @ y, -0.4, 1))[:, None] + 0.35 * l + 1.6 * np.clip(n @ h, 0, 1)[:, None] ** 28)
        plain = k * (0.35 + 0.15 * (n @ y)[:, None] + 1.3 * l)
        img[y0:y1, x0:x1][ok] = metal * M[i] + plain * (1 - M[i])
        deep[y0:y1, x0:x1][ok] = dep[ok]
    return np.clip(img, 0, 1).reshape(S // 2, 2, S // 2, 2, 3).mean((1, 3)) ** (1 / 2.2)


rows = []
for name in sys.argv[sys.argv.index('--') + 1:]:
    T = triangles(name)
    lo, hi = T[0].min((0, 1)), T[0].max((0, 1))
    mid, big = (lo + hi) / 2, max(hi - lo) * 1.06
    if hi[1] - lo[1] < 0.2 * (hi[2] - lo[2]) and hi[2] > 0.5 and hi[2] - lo[2] > 1.2 * (hi[0] - lo[0]) and 'hield' not in name:
        near = min(big, 0.75)                         # a weapon: all of it, the head, the grip
        top = (mid[0], 0, hi[2] - near * 0.47)
        views = [((0, -1, 0), mid, big), ((0.5, -1, 0.45), top, near), ((-0.7, 1, 0.2), top, near), ((-0.6, -1, 0.1), (0, 0, lo[2] + near * 0.47), near)]
    else:
        views = [((0, 1, 0.05), mid, big), ((0.7, 1, 0.5), mid, big * 1.1), ((-0.6, -1, 0.45), mid, big * 1.1), ((0, 0, 1), mid, big)]
    rows.append(np.concatenate([draw(*T, *v) for v in views], 1))
sheet = np.concatenate(rows, 0)[::-1]
h, w, _ = sheet.shape
im = bpy.data.images.new('look', w, h)
im.pixels.foreach_set(np.concatenate([sheet, np.ones((h, w, 1))], 2).astype(np.float32).ravel())
os.makedirs(PREVIEWS, exist_ok=True)
im.filepath_raw, im.file_format = os.path.join(PREVIEWS, os.environ.get('LOOK', 'look') + '.png'), 'PNG'
im.save()
