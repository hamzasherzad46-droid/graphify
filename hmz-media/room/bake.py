"""Bake the room for the web: python bake.py <lightmap size> <samples> <out dir>
Light goes into two lightmaps (shell, contents) plus per-vertex light for cloth and plants, so a phone
only has to draw textures. Values are irradiance/pi, divided by RANGE and stored in sRGB."""
import sys, os, json, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
from lib import *; import studio, render
from materials import MATS, M
SIZE, SPP, OUT = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]; os.makedirs(OUT, exist_ok=True)
RANGE = 1.0  # set from the data below
DENSE = {"duvet", "pillow", "cushion", "throw", "jacket", "towel", "pachira_aquatica_01", "potted_plant_04", "wicker_basket_01", "alarm_clock_01", "shoe", "sole", "cback", "tap", "btap", "riser", "kettleh", "mugh", "cb"}
SKIP = {"glass", "mirror", "lamp"}
t0 = time.time(); log = lambda *a: print("BAKE", round(time.time()-t0), *a, flush=True)
studio.build(); render.light(); render.setup(SPP); sc = bpy.context.scene; sc.cycles.use_adaptive_sampling = False
for o in [o for o in bpy.data.objects if o.get("grp") == "hidden"]: o["grp"] = "hidden"
base = lambda o: o.name.split(".")[0]
def bucket(o):
    n = o.data.materials[0].name; g = o["grp"]
    if g == "hidden": return None
    if n in SKIP: return ("plain", g, n)
    if base(o) in DENSE: return ("vert", g, n)
    return ("shell" if g in ("walls", "floor", "ceiling", "headwin", "headdoor") else "stuff", g, "wall" if n == "wall" else n)
def outward(o):
    """Cloth and lofted shapes can come out inside-out, which bakes black."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    if base(o) == "jacket": c = sum((v.co for v in bm.verts), Vector())/len(bm.verts); neg = sum(f.normal.dot(f.calc_center_median()-c)*f.calc_area() for f in bm.faces) < 0
    else: neg = bm.calc_volume(signed=True) < 0
    if neg: bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.to_mesh(o.data); log("flipped", o.name)
    bm.free()
for o in bpy.data.objects:
    if o.type == "MESH" and base(o) in ("pillow", "cushion", "jacket", "shoe", "sole", "cback", "towel", "duvet", "throw"): outward(o)
VERTS_ONLY = len(sys.argv) > 4 and sys.argv[4] == "verts"  # keep the lightmaps already in OUT
B = {}
for o in list(bpy.data.objects):
    if o.type != "MESH": continue
    k = bucket(o)
    if k: B.setdefault(k, []).append(o)
out = []
for (kind, g, n), obs in B.items():
    for o in obs:
        for u in list(o.data.uv_layers)[1:]: o.data.uv_layers.remove(u)
        if not o.data.uv_layers: o.data.uv_layers.new(name="UVMap")
        o.data.uv_layers[0].name = "UVMap"
    active(obs[0]); [o.select_set(True) for o in obs]
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.name = o.data.name = f"{kind}__{g}__{n}"; out.append((kind, o))
log("joined", len(out), "meshes")
# lightmap unwrap, everything in an atlas at one scale
for kind in ("shell", "stuff"):
    obs = [o for k, o in out if k == kind]
    for o in obs: lm = o.data.uv_layers.new(name="LM"); o.data.uv_layers.active = lm
    active(obs[0]); [o.select_set(True) for o in obs]
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0, area_weight=0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT"); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin_method="FRACTION", margin=3/SIZE if SIZE >= 2048 else .0015, rotate=True, shape_method="AABB")
    bpy.ops.object.mode_set(mode="OBJECT"); log("unwrapped", kind)
sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = True; sc.render.bake.use_pass_color = False; sc.render.bake.margin = 6; sc.render.bake.margin_type = "EXTEND"
maps = {}


for kind in () if VERTS_ONLY else ("shell", "stuff"):
    im = bpy.data.images.new("lm_"+kind, SIZE, SIZE, float_buffer=True, alpha=False); im.colorspace_settings.name = "Linear Rec.709"
    obs = [o for k, o in out if k == kind]; seen = {}
    for o in obs:
        for m in o.data.materials:
            if m.name in seen: continue
            nd = m.node_tree.nodes.new("ShaderNodeTexImage"); nd.image = im; m.node_tree.nodes.active = nd; seen[m.name] = (m, nd)
    active(obs[0]); [o.select_set(True) for o in obs]
    for o in obs: o.data.uv_layers.active = o.data.uv_layers["LM"]; o.data.uv_layers["UVMap"].active_render = True
    # materials shared by both atlases are baked in turn, so the target node is swapped
    sc.render.bake.use_clear = True
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target="IMAGE_TEXTURES", uv_layer="LM"); log("baked", kind)
    a = np.empty(SIZE*SIZE*4, np.float32); im.pixels.foreach_get(a); maps[kind] = a.reshape(SIZE, SIZE, 4)[..., :3]
    for m, nd in seen.values(): m.node_tree.nodes.remove(nd)
sc.cycles.samples = max(64, SPP*4)
vo = [o for k, o in out if k == "vert"]; active(vo[0])
for o in vo:
    o.select_set(True); at = o.data.color_attributes.new("light", "FLOAT_COLOR", "POINT"); o.data.color_attributes.active_color = at
bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target="VERTEX_COLORS"); log("baked vertices")
if not VERTS_ONLY: np.savez_compressed(f"{OUT}/raw.npz", **maps)
for o in vo:
    n = len(o.data.vertices); a = np.empty(n*4, np.float32); o.data.color_attributes["light"].data.foreach_get("color", a); a = a.reshape(n, 4)[:, :3]
    # smooth sampling noise and lift vertices buried in other surfaces
    e = np.empty(len(o.data.edges)*2, np.int64); o.data.edges.foreach_get("vertices", e); e = e.reshape(-1, 2)
    for _ in range(2):
        s_ = np.zeros((n, 4)); lum = a.mean(1, keepdims=True); w = np.where(lum > 1e-3, 1.0, .02); d = np.hstack([a*w, w])
        np.add.at(s_, e[:, 0], d[e[:, 1]]); np.add.at(s_, e[:, 1], d[e[:, 0]]); s_ += d; a = s_[:, :3]/s_[:, 3:]
    at = o.data.attributes.new("_LIGHT", "FLOAT_VECTOR", "POINT"); at.data.foreach_set("vector", a.astype(np.float32).ravel()); o.data.color_attributes.remove(o.data.color_attributes["light"])
for k, o in out:
    if "LM" in o.data.uv_layers: o.data.uv_layers.active = o.data.uv_layers["UVMap"]
bpy.ops.object.select_all(action="DESELECT"); [o.select_set(True) for _, o in out]
bpy.ops.export_scene.gltf(filepath=f"{OUT}/room-raw.glb", export_format="GLB", use_selection=True, export_image_format="NONE", export_apply=True, export_attributes=True, export_yup=True, export_animations=False, export_tangents=False)
json.dump({n: dict(color=v[0], rough=v[1], metal=v[2], tex=v[3], scale=v[4]) for n, v in MATS.items()}, open(f"{OUT}/materials.json", "w"), indent=1)
log("exported", sum(len(o.data.loop_triangles) for _, o in out))
