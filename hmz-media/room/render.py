"""Light the room and render stills: python render.py <view> <width> <height> <samples> <out>"""
import sys, os, math; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from lib import *; import studio
from materials import M
VIEWS = {  # position, target, vertical field of view
 "enter": ((1.75, 2.42, 1.5), (5.2, 1.62, 1.02), 58),
 "window": ((5.25, 2.2, 1.5), (1.6, 1.9, 1.05), 60),
 "desk": ((2.55, 1.35, 1.45), (4.5, 3.2, .95), 52),
 "bed": ((3.0, 2.9, 1.45), (4.75, .5, .7), 50),
 "kitchen": ((3.35, 1.75, 1.5), (1.0, 3.1, 1.0), 58),
 "entry": ((3.9, 2.35, 1.5), (0.0, 2.0, 1.1), 58),
 "shower": ((1.35, 2.2, 1.55), (1.2, .3, .9), 66),
 "hero": ((1.75, 2.42, 1.5), (5.2, 1.62, 1.06), 54),
 "above": ((2.2, 5.6, 6.2), (2.75, 1.95, 0), 38),
}
def light(outside=True):
    sc = bpy.context.scene; w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; nt = w.node_tree
    bg = nt.nodes["Background"]; hdr = os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures/sky.hdr")
    if os.path.exists(hdr):
        e = nt.nodes.new("ShaderNodeTexEnvironment"); e.image = bpy.data.images.load(hdr)
        mp = nt.nodes.new("ShaderNodeMapping"); tc = nt.nodes.new("ShaderNodeTexCoord"); mp.inputs["Rotation"].default_value = (0, 0, math.radians(HDR_ROT))
        nt.links.new(tc.outputs["Generated"], mp.inputs[0]); nt.links.new(mp.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = HDR_GAIN
    else: bg.inputs[0].default_value = (.80, .89, 1, 1); bg.inputs[1].default_value = 5
    # one soft skylight outside the window
    l = bpy.data.lights.new("day", "AREA"); l.shape = "RECTANGLE"; l.size = 3.4; l.size_y = 2.6; l.energy = 200; l.color = (1, .965, .91)
    o = bpy.data.objects.new("day", l); sc.collection.objects.link(o); o.location = V(7.5, .9, 3.0); o.rotation_euler = (V(4.0, 2.2, .5)-o.location).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False; o.visible_glossy = False
    p = bpy.data.lights.new("portal", "AREA"); p.shape = "RECTANGLE"; p.size = 2.0; p.size_y = 1.25; p.cycles.is_portal = True
    q = bpy.data.objects.new("portal", p); sc.collection.objects.link(q); q.location = V(5.79, 1.8, 1.55); q.rotation_euler = (0, math.radians(90), 0); 
    # hallway behind the front door is dark; the shower room has its light on
    box("hall", -.5, -.21, 1.2, 3.2, -.1, 2.6, M("black"), 0, group="hidden")
    box("slab", -.5, 6.1, -.5, 4.1, -.3, -.012, M("black"), 0, group="hidden")
    b = bpy.data.lights.new("bath", "AREA"); b.size = .38; b.energy = 9; b.color = (1, .93, .84); k = bpy.data.objects.new("bath", b); sc.collection.objects.link(k); k.location = V(1.05, .8, 2.365); k.visible_camera = False
HDR_ROT, HDR_GAIN = 100, 9
SKY_SIGN = -1
def setup(samples):
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; c = sc.cycles; c.device = "CPU"; c.samples = samples; c.use_adaptive_sampling = True; c.adaptive_threshold = float(os.environ.get("RT", ".015"))
    c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE"; c.max_bounces = 10; c.diffuse_bounces = 6; c.sample_clamp_indirect = 8; c.caustics_reflective = c.caustics_refractive = False
    sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; sc.view_settings.exposure = EXPOSURE
EXPOSURE = 2.1
def camera(view, w, h):
    pos, tgt, fov = VIEWS[view]; sc = bpy.context.scene; cd = bpy.data.cameras.new("c"); cd.sensor_fit = "VERTICAL"; cd.angle = math.radians(fov); cd.clip_start = .02
    o = bpy.data.objects.new("c", cd); sc.collection.objects.link(o); o.location = V(*pos); o.rotation_euler = (V(*tgt)-V(*pos)).to_track_quat("-Z", "Y").to_euler(); sc.camera = o
    sc.render.resolution_x, sc.render.resolution_y = w, h; sc.render.resolution_percentage = 100
if __name__ == "__main__":
    views, w, h, s, out = sys.argv[1].split(","), *map(int, sys.argv[2:5]), sys.argv[5]
    studio.build(); light(); setup(s)
    print("tris", sum(len(o.data.loop_triangles) or sum(len(p.vertices)-2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH"))
    for v in views:
        camera(v, w, h); 
        for o in bpy.data.objects:
            if o.get("grp") == "ceiling": o.hide_render = v == "above"
        bpy.context.scene.render.image_settings.file_format = "JPEG"; bpy.context.scene.render.image_settings.quality = 92
        bpy.context.scene.render.filepath = f"{out}/{v}.jpg"; bpy.ops.render.render(write_still=True)
