"""Path-traced 360 degree photographs at each standing spot: python pano.py <out dir> <width> <samples> [spot ...]
The spots must match SPOTS in src/viewer/plan.ts."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy; from lib import *; import studio, render
SPOTS = {"enter": (1.75, 2.42), "middle": (3.25, 1.98), "window": (5.0, 2.12), "door": (.62, 2.3), "shower": (1.36, 1.02)}
OUT, W, SPP = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); os.makedirs(OUT, exist_ok=True)
studio.build(); render.light(); render.setup(SPP); sc = bpy.context.scene; sc.cycles.adaptive_threshold = .05; sc.cycles.adaptive_min_samples = 16
cd = bpy.data.cameras.new("p"); cd.type = "PANO"; cd.panorama_type = "EQUIRECTANGULAR"; cd.clip_start = .02; o = bpy.data.objects.new("p", cd); sc.collection.objects.link(o)
o.rotation_euler = (math.radians(90), 0, math.radians(-90)); sc.camera = o; sc.render.resolution_x, sc.render.resolution_y = W, W//2; sc.render.image_settings.file_format = "PNG"
for n in sys.argv[4:] or SPOTS:
    o.location = V(*SPOTS[n], 1.5); sc.render.filepath = f"{OUT}/{n}.png"; bpy.ops.render.render(write_still=True); print("PANO", n, flush=True)
