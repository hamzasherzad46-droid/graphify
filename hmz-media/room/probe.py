"""Reflections: a small 360 degree picture from the middle of the room, linear, saved as EXR."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy; from lib import *; import studio, render
studio.build(); render.light(); render.setup(int(sys.argv[2])); sc = bpy.context.scene
cd = bpy.data.cameras.new("p"); cd.type = "PANO"; cd.panorama_type = "EQUIRECTANGULAR"; o = bpy.data.objects.new("p", cd); sc.collection.objects.link(o); o.location = V(3.7, 1.95, 1.25); o.rotation_euler = (math.radians(90), 0, math.radians(-90)); sc.camera = o
for x in bpy.data.objects:
    if x.name.split(".")[0] in ("seat", "cback", "cl", "cb", "cr"): x.hide_render = True
sc.render.resolution_x, sc.render.resolution_y = 1024, 512; sc.render.image_settings.file_format = "OPEN_EXR"; sc.render.filepath = sys.argv[1]; bpy.ops.render.render(write_still=True)
