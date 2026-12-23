"""Small modelling helpers for the studio room. Plan coordinates: x along the 5.6 m side,
py along the 3.6 m side (down the page), z up. Blender's y is -py so glTF z equals py."""
import bpy, bmesh, math, random
from mathutils import Vector, Matrix, noise

GROUPS = {}  # object name -> group used by the web viewer

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def V(x, py, z): return Vector((x, -py, z))

def link(ob, mat=None, group="furn"):
    if ob.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(ob)
    if mat is not None:
        ob.data.materials.clear(); ob.data.materials.append(mat)
    ob["grp"] = group
    return ob

def active(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True); bpy.context.view_layer.objects.active = ob

def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    old = ob.data; ob.modifiers.clear(); ob.data = me
    return ob

def mesh_ob(name, verts, faces, mat, group="furn", smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    ob = bpy.data.objects.new(name, me); link(ob, mat, group)
    if smooth: me.shade_smooth()
    return ob

def shade(ob, angle=35):
    ob.data.shade_smooth()
    ob.data.set_sharp_from_angle(angle=math.radians(angle))

def box(name, x0, x1, p0, p1, z0, z1, mat, bevel=0.003, seg=2, group="furn", grain=None, rot=None, cut=None):
    """Axis-aligned box in plan coordinates with softened edges."""
    c = V((x0+x1)/2, (p0+p1)/2, (z0+z1)/2); s = (abs(x1-x0), abs(p1-p0), abs(z1-z0))
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector((v.co.x*s[0], v.co.y*s[1], v.co.z*s[2]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); ob.location = c; link(ob, mat, group)
    if grain is None: grain = max(range(3), key=lambda i: s[i])
    ob["grain"] = grain
    if cut:
        for k in cut:
            m = ob.modifiers.new("cut", "BOOLEAN"); m.object = k; m.operation = "DIFFERENCE"; m.solver = "EXACT"
    if bevel:
        m = ob.modifiers.new("b", "BEVEL"); m.width = min(bevel, min(s)*0.45); m.segments = seg; m.limit_method = "ANGLE"
    apply_mods(ob); shade(ob)
    if bevel: ob.modifiers.new("wn", "WEIGHTED_NORMAL").keep_sharp = True; apply_mods(ob)
    if rot: ob.rotation_euler = (0, 0, math.radians(rot))
    return ob

def cyl(name, x, py, z0, z1, r, mat, r2=None, n=32, bevel=0.002, group="furn"):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=z1-z0)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); ob.location = V(x, py, (z0+z1)/2); link(ob, mat, group); ob["grain"] = 2
    if bevel:
        m = ob.modifiers.new("b", "BEVEL"); m.width = bevel; m.segments = 2; m.limit_method = "ANGLE"
        apply_mods(ob)
    shade(ob); return ob

def lathe(name, x, py, z, profile, mat, n=40, group="furn"):
    """Turned object from (radius, height) points."""
    verts, faces = [], []
    for r, h in profile:
        for i in range(n):
            a = 2*math.pi*i/n; verts.append((r*math.cos(a), r*math.sin(a), h))
    for j in range(len(profile)-1):
        for i in range(n):
            k = (i+1) % n; faces.append((j*n+i, j*n+k, (j+1)*n+k, (j+1)*n+i))
    ob = mesh_ob(name, verts, faces, mat, group); ob.location = V(x, py, z)
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free()
    shade(ob, 40); return ob

def pipe(name, pts, r, mat, group="furn", smooth=True, res=8, cyclic=False):
    """Tube through plan-space points."""
    cu = bpy.data.curves.new(name, "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = r; cu.bevel_resolution = 3; cu.resolution_u = res; cu.use_fill_caps = True
    sp = cu.splines.new("BEZIER" if smooth else "POLY")
    if smooth:
        sp.bezier_points.add(len(pts)-1)
        for b, p in zip(sp.bezier_points, pts):
            b.co = V(*p); b.handle_left_type = b.handle_right_type = "AUTO"
    else:
        sp.points.add(len(pts)-1)
        for b, p in zip(sp.points, pts): b.co = (*V(*p), 1)
    sp.use_cyclic_u = cyclic
    ob = bpy.data.objects.new(name, cu); bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob); o2 = bpy.data.objects.new(name, me); link(o2, mat, group); shade(o2, 50); e = [max(p[i] for p in pts)-min(p[i] for p in pts) for i in range(3)]; o2["grain"] = e.index(max(e)); return o2

def grid(name, x0, x1, p0, p1, z, nx, ny, mat, group="furn"):
    v = [tuple(V(x0+(x1-x0)*i/nx, p0+(p1-p0)*j/ny, z)) for j in range(ny+1) for i in range(nx+1)]
    f = [(j*(nx+1)+i, (j+1)*(nx+1)+i, (j+1)*(nx+1)+i+1, j*(nx+1)+i+1) for j in range(ny) for i in range(nx)]
    return mesh_ob(name, v, f, mat, group, True)

def cushion_mesh(name, w, d, h, n, mat, group="furn"):
    """Closed flat bag, sewn at the edges, for inflating with cloth pressure."""
    bm = bmesh.new(); top, bot = {}, {}
    nx, ny = n, max(6, round(n*d/w))
    for j in range(ny+1):
        for i in range(nx+1):
            x, y = (i/nx-.5)*w, (j/ny-.5)*d; edge = i in (0, nx) or j in (0, ny)
            t = bm.verts.new((x, y, 0 if edge else h/2)); top[i, j] = t
            bot[i, j] = t if edge else bm.verts.new((x, y, -h/2))
    for j in range(ny):
        for i in range(nx):
            bm.faces.new((top[i, j], top[i+1, j], top[i+1, j+1], top[i, j+1]))
            q = [bot[i, j], bot[i, j+1], bot[i+1, j+1], bot[i+1, j]]
            if len(set(q)) == 4: 
                try: bm.faces.new(q)
                except ValueError: pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.shade_smooth()
    ob = bpy.data.objects.new(name, me); return link(ob, mat, group)

def collider(ob, dist=0.004):
    m = ob.modifiers.new("col", "COLLISION"); ob.collision.thickness_outer = dist; ob.collision.cloth_friction = 25
    return m

def run_cloth(obs, frames, pressure=None, mass=0.3, tension=20, bending=0.4, shrink=0.0):
    sc = bpy.context.scene; sc.frame_start = 1; sc.frame_end = frames; sc.frame_set(1)
    for ob, pr in obs:
        m = ob.modifiers.new("cloth", "CLOTH"); s = m.settings
        s.quality = 8; s.mass = mass; s.tension_stiffness = tension; s.compression_stiffness = tension
        s.shear_stiffness = tension/3; s.bending_stiffness = bending; s.air_damping = 2; s.shrink_min = shrink
        if pr: s.use_pressure = True; s.uniform_pressure_force = pr
        m.collision_settings.collision_quality = 4; m.collision_settings.distance_min = 0.004
        m.point_cache.frame_end = frames
    for f in range(1, frames+1): sc.frame_set(f)
    for ob, _ in obs: apply_mods(ob); ob.data.shade_smooth()
    sc.frame_set(1)

def subsurf(ob, lv=1):
    m = ob.modifiers.new("s", "SUBSURF"); m.levels = m.render_levels = lv; apply_mods(ob); ob.data.shade_smooth(); return ob

def box_uv(ob, layer="UVMap", scale=1.0, off=None):
    """Box projection in metres, grain running along U."""
    me = ob.data; uv = me.uv_layers.get(layer) or me.uv_layers.new(name=layer)
    g = ob.get("grain", 0); mw = ob.matrix_basis
    sc = ob.scale; o = off or (random.random()*7, random.random()*7)
    for p in me.polygons:
        n = p.normal; ax = max(range(3), key=lambda i: abs(n[i])); r = [i for i in range(3) if i != ax]
        u, v = (r[0], r[1])
        if g == v: u, v = v, u
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = ((c[u]*sc[u]+o[0])/scale, (c[v]*sc[v]+o[1])/scale)
