"""Export the CM-2 lab from the Vision Pro USDZ to a GLB for the WebXR site.

Usage:
    blender -b --factory-startup --python tools/export_glb.py -- <source.usdz> <output.glb> [poster_dir]

poster_dir holds Room_Poster_Art_0{1,2,3}_BakedLight.png replacements (see tools/posters).
"""
import sys
from pathlib import Path

import bpy

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if len(args) < 2:
    raise SystemExit("Pass -- <source.usdz> <output.glb> [poster_dir]")
src, out = args[0], args[1]
poster_dir = Path(args[2]) if len(args) > 2 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
assert bpy.ops.wm.usd_import(filepath=src, import_cameras=False, import_lights=False) == {"FINISHED"}

objects = bpy.data.objects
# The USD material-library root holds no visible geometry.
for obj in list(objects):
    if obj.name == "_materials":
        bpy.data.objects.remove(obj, do_unlink=True)
# Since v9, the bezel sits entirely behind the smoked plexiglass panel.
bezel = objects.get("LED_Bezel")
if bezel:
    bpy.data.objects.remove(bezel, do_unlink=True)

# The public web copy replaces the three wall posters' artwork with typography posters that
# carry the same baked lighting (see tools/posters/lit_posters.js).
if poster_dir:
    for n in (1, 2, 3):
        material = bpy.data.materials[f"Poster_Art_0{n}_Paper__Baked_Poster_Art_0{n}"]
        node = next(nd for nd in material.node_tree.nodes if nd.type == "TEX_IMAGE")
        image = bpy.data.images.load(str(poster_dir / f"Room_Poster_Art_0{n}_BakedLight.png"))
        image.colorspace_settings.name = node.image.colorspace_settings.name
        node.image = image
        print("Replaced poster", n)

bpy.ops.export_scene.gltf(
    filepath=out, export_format="GLB", use_selection=False, export_yup=True, export_apply=True,
    export_cameras=False, export_lights=False, export_animations=False, export_image_format="AUTO",
    export_texcoords=True, export_normals=True, export_tangents=False, export_materials="EXPORT",
    export_extras=False,
)
print("EXPORTED", out)
