"""All people of the stands in one picture: a row that sits, one that stands with the arms up, and the other poses. For work on them:
npm run art -- _folkLook, then art/previews/arena/folk.png. FOLK=spectatorYouth,... only some. BACK=1 from behind."""
import importlib
import math
import os
import sys

os.environ["ONLY_SHAPE"] = "1"
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from folk import common, fresh, make  # noqa: E402

ALL = ["Youth", "Veiled", "Elder", "Drinker", "Farmer", "Waver", "Hooded", "Father", "Light1", "Light2"]
COLOURS = ["#a99372", "#7c4230", "#8d7a5c", "#5e6250", "#8f6a3a", "#b7a78c", "#6f5a41", "#6d6a78", "#7c4230", "#5e6250"]
names = [n.replace("spectator", "") for n in os.environ.get("FOLK", ",".join(ALL)).split(",")]
fresh()
linear = lambda h: tuple(((int(h[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (1, 3, 5))
rows = [{}, {"lean": 1}, {"clap": 1}, {"stand": 1, "arms": 1}] if len(names) < 5 else [{}, {"stand": 1, "arms": 1}]
for r, mix_ in enumerate(rows):
    for i, n in enumerate(names):
        ob = make("spectator" + n, importlib.import_module("spectator" + n).PERSON)
        for k, v in mix_.items():
            ob.data.shape_keys.key_blocks[k].value = v
        ob.location = ((i - (len(names) - 1) / 2) * 0.95, r * 1.3, r * 1.05)
        ob.rotation_euler = (0, 0, math.radians(180 if os.environ.get("BACK") else (i % 3 - 1) * 16))
        cloth = [k for k, m in enumerate(ob.data.materials) if m.name.startswith("cloth")]
        for k in cloth:                            # its own colour, as in the game
            m = bpy.data.materials.new("c")
            m.use_nodes = True
            nt = m.node_tree
            p = next(x for x in nt.nodes if x.type == "BSDF_PRINCIPLED")
            a, x = nt.nodes.new("ShaderNodeVertexColor"), nt.nodes.new("ShaderNodeVectorMath")
            a.layer_name, x.operation, x.inputs[1].default_value = "Color", "MULTIPLY", linear(COLOURS[i])
            nt.links.new(a.outputs["Color"], x.inputs[0])
            nt.links.new(x.outputs[0], p.inputs["Base Color"])
            p.inputs["Roughness"].default_value = 0.9
            ob.data.materials[k] = m
common.tint_materials()
common.stage(235, 34)
bpy.data.objects.remove(bpy.data.objects["wall"])
os.makedirs(os.path.join(common.PREVIEWS, "arena"), exist_ok=True)
WIDE = 1700 if len(names) > 4 else 700
wide = len(names) * 0.95 + 0.4
high = 1.6 + (len(rows) - 1) * 1.2 + 0.4
far = wide / 2 / math.tan(math.radians(11))
common.shoot("arena/folk.png", WIDE, 6, (0, -far, high / 2 + far * 0.03), (0, 0.4 * len(rows), high / 2), lens=36 / 2 / math.tan(math.radians(11)), height=int(WIDE * high / wide))
