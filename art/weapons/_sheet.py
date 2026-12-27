"""All weapons next to each other: from above at the size of the game, and from close by.
npm run art -- _sheet     into art/previews/sheet-top.png and sheet-close.png"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _parts import *

LONG = ['sword', 'axe', 'spear', 'greatsword', 'halberd', 'longSpear']
SHIELDS = ['roundShield', 'largeShield']
HELMETS = ['helmet', 'helmetLow', 'helmetFins']
ROUND = ['stone'] + HELMETS


def load(name):
    path = os.path.join(MODELS, name + '.glb')
    if not os.path.exists(path):
        return None
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    ob = next(o for o in new if o.type == 'MESH')
    for slot in ob.material_slots:
        slot.material = material(slot.material.name.split('.')[0])
    ob.data.color_attributes[0].name = 'Color'
    ob.parent = None
    return ob


fresh()
things = {n: o for n in LONG + SHIELDS + ROUND if (o := load(n))}
tint_materials()
stage(215)

def put(places):
    """places: (name, matrix)."""
    extra = []
    for o in things.values():
        o.hide_render = True
    for name, m in places:
        if name in things:
            c = copy_of(things[name])
            c.hide_render = False
            c.matrix_world = m
            extra.append(c)
    return extra

# lying as they are swung, then the shields as they are carried, lying, and flying
top = [(n, turn(x=-90, z=-25, at=(-5.4 + 1.55 * k, 1.5 - 0.1 * k, 0.12))) for k, n in enumerate(LONG)]
top += [(n, turn(x=x, z=z, at=(-5.6 + 1.05 * k + 3.4 * i, -2.1, 0.55))) for i, n in enumerate(SHIELDS) for k, (x, z) in enumerate(((0, 0), (90, 0), (40, 30)))]
top += [(n, turn(at=(1.8 + 0.95 * k, -2.1, 0.17))) for k, n in enumerate(ROUND)]
gone = put(top)
W, H = 1080, 640
shoot('sheet-top.png', W, 32, (-0.5, 0, 8), None, ortho=W / 90, height=H)
for o in gone:
    bpy.data.objects.remove(o)

# from close by: they stand in the sand in a row, shields and helmets in front
low = {n: -min((o.matrix_world @ v.co).z for v in o.data.vertices) for n, o in things.items()}
row = [(n, turn(y=8, z=12, at=(-1.75 + 0.62 * k, 0, low.get(n, 0) - 0.02))) for k, n in enumerate(LONG)]
row += [('roundShield', turn(x=-14, z=170, at=(-1.35, -1.0, 0.36))), ('largeShield', turn(x=-10, z=190, at=(-0.35, -0.95, 0.52)))]
row += [(n, turn(z=200, at=(0.42 + 0.56 * k, -1.15, low.get(n, 0)))) for k, n in enumerate(ROUND)]
put(row)
d = Vector((cos(rad(235)) * cos(rad(27)), sin(rad(235)) * cos(rad(27)), sin(rad(27))))
bpy.data.objects['sun'].rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
shoot('sheet-close.png', 1200, 20, (0.1, -5.6, 2.3), (0.1, 0, 0.92), 40, height=800)
