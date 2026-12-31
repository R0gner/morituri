"""Samples of a fine gladiator for a camera that is close (#80): SAMPLE=A npm run art -- _near     into public/models/versions/fighter/<sample>.glb
A  our own body: source/fineBody.glb (_body.py), all its triangles rounded once more, its muscles from its picture of normals
B  a free human base: source/humanBody.glb (_humanBody.py)
C  the better one with one more idea, see _nearPaint.py
All wear _nearGear.py, the clothes of fighter.py in finer shapes. A fine sculpture is baked into pictures of normals, and what cannot be a
shape (pores, weave, dents, dirt) is worked out for each pixel from where on the body it is, see _nearPaint.py. The bones are those of fighter.glb."""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _nearGear import *
import _nearPaint as paint

SAMPLE = os.environ.get('SAMPLE', 'A')
SIZE = int(os.environ.get('SIZE', 1024))
LOOK = os.environ.get('LOOK_AT')                      # a folder for the pictures as they are baked
began = time.time()


def say(*a):
    print('MODEL', '%5.1f s' % (time.time() - began), *a, flush=True)


# Two halves, so that painting can be tried again without building everything: KEPT=<folder> keeps the shapes there, STAGE=shape or paint does one half
BASE = {'A': 'fineBody', 'B': 'humanBody', 'C': 'fineBody'}[SAMPLE]
KEPT, STAGE = os.environ.get('KEPT'), os.environ.get('STAGE', 'all')
shapes = os.path.join(KEPT or '', SAMPLE + '.blend')
if STAGE == 'paint':
    bpy.ops.wm.open_mainfile(filepath=shapes)
    rig, body, high, gear = (bpy.data.objects[n] for n in ('near-rig', 'near-body', 'high', 'gear'))
else:
    from _nearShape import rig, body, high, gear
    rig.name, body.name, gear.name = 'near-rig', 'near-body', 'gear'
    if KEPT:
        bpy.ops.wm.save_as_mainfile(filepath=shapes)
    if STAGE == 'shape':
        raise SystemExit(0)
scene = bpy.context.scene
sets = paint.bake_and_paint(SAMPLE, BASE, body, high, gear, SIZE, LOOK, say)

if len(sets) < 2:
    raise SystemExit(0)                              # the other half comes with the next run

# ---------------------------------------------------------------- one body, three materials: skin, gear, and what takes the colour of the player
bpy.data.objects.remove(high)
for ob, pictures in ((body, sets['skin']), (gear, sets['gear'])):
    me = ob.data
    keep = me.uv_layers['UVMap'].name if 'UVMap' in me.uv_layers else me.uv_layers[0].name
    for l in [l.name for l in me.uv_layers if l.name != keep]:
        me.uv_layers.remove(me.uv_layers[l])
    me.uv_layers[0].name = 'UVMap'
    for a in [a.name for a in me.color_attributes]:
        me.color_attributes.remove(me.color_attributes[a])
    if ob is body:
        me.materials.clear()
        me.materials.append(paint.finished('skin', pictures))
        me.polygons.foreach_set('material_index', np.zeros(len(me.polygons), np.int32))
    else:
        index = np.empty(len(me.polygons), np.int32)
        me.polygons.foreach_get('material_index', index)
        dyed = np.isin(index, [KINDS.index(k) for k in ('team', 'paint', 'hair')])
        me.materials.clear()
        me.materials.append(paint.finished('gear', pictures))
        me.materials.append(paint.finished('team', pictures))
        me.polygons.foreach_set('material_index', dyed.astype(np.int32))
bpy.ops.object.select_all(action='DESELECT')
gear.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
body.name = body.data.name = 'fighter'
say('together', len(body.data.polygons), 'triangles')
if len(body.data.polygons) > 45000:
    raise SystemExit('WRONG more than 45000 triangles')


def node(name, bone, m):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.05
    scene.collection.objects.link(e)
    e.parent, e.parent_type, e.parent_bone = rig, 'BONE', bone
    bpy.context.view_layer.update()
    e.matrix_world = m


bpy.context.view_layer.update()
node('head', 'Head', Matrix.Translation((0, 0.006, 1.700)))
for x, s, name in (('l', -1, 'hand0'), ('r', 1, 'hand1')):
    m = Matrix((Vector((s, 0, 0)), Vector((0, 0, 1)) * s, Vector((0, 1, 0)))).transposed().to_4x4()
    m.translation = (s * 0.794, -0.057, 1.424)
    node(name, 'hand_' + x, m)
out = os.environ.get('OUT') or os.path.join(MODELS, 'versions', 'fighter', SAMPLE + '.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_vertex_color='NONE', export_animations=False, export_texcoords=True,
                          export_tangents=False, export_skins=True, export_def_bones=False, export_cameras=False, export_lights=False,
                          export_image_format='WEBP', export_image_quality=int(os.environ.get('QUALITY', 90)))
say('written', os.path.getsize(out), 'bytes')
