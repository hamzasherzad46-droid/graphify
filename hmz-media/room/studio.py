"""The example student studio: 5.6 x 3.6 m internal, 2.4 m ceiling. Everything in metres."""
import math, os, random
from lib import *
from materials import M, glass
W, D, H = 5.6, 3.6, 2.4
WIN = dict(a=.75, b=2.85, sill=.9, head=2.2)
DOOR = dict(a=1.78, b=2.62, head=2.05)
POD = dict(x=2.0, y=1.5, t=.1, da=1.05, db=1.77, head=2.03)

def wall(axis, c0, c1, a, b, z0, z1, group, skip):
    """Solid wall piece. Faces on the outside of the building are dropped so the room can be seen into from above."""
    ob = box("wall", *( (a, b, c0, c1) if axis == "x" else (c0, c1, a, b) ), z0, z1, M("wall"), bevel=0, group=group)
    ob.data.materials.append(M("cap"))
    bm = bmesh.new(); bm.from_mesh(ob.data); kill = []
    for f in bm.faces:
        n = f.normal; c = ob.location + f.calc_center_median()
        if n.z > .9 and c.z > H-.01: f.material_index = 1
        if skip and n.dot(Vector(skip)) > .9: kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context="FACES_ONLY"); bm.to_mesh(ob.data); bm.free(); return ob

def shell():
    e = .2; w, d, p = WIN, DOOR, POD
    wall("x", -e, 0, -e, W+e, 0, H, "walls", (0, 1, 0))
    wall("x", D, D+e, -e, W+e, 0, H, "walls", (0, -1, 0))
    for a, b, z0, z1, g in [(0, w["a"], 0, H, "walls"), (w["b"], D, 0, H, "walls"), (w["a"], w["b"], 0, w["sill"], "walls"), (w["a"], w["b"], w["head"], H, "headwin")]:
        wall("z", W, W+e, a, b, z0, z1, g, (1, 0, 0))
    for a, b, z0, z1, g in [(0, d["a"], 0, H, "walls"), (d["b"], D, 0, H, "walls"), (d["a"], d["b"], d["head"], H, "headdoor")]:
        wall("z", -e, 0, a, b, z0, z1, g, (-1, 0, 0))
    y0, y1, x1 = p["y"], p["y"]+p["t"], p["x"]+p["t"]
    for a, b, z0, z1, g in [(0, p["da"], 0, H, "walls"), (p["db"], x1, 0, H, "walls"), (p["da"], p["db"], p["head"], H, "headdoor")]:
        wall("x", y0, y1, a, b, z0, z1, g, None)
    wall("z", p["x"], x1, 0, y0, 0, H, "walls", None)
    f = grid("floor", 0, W, 0, D, 0, 1, 1, M("floor"), "floor"); f["grain"] = 0
    b = grid("bathfloor", 0, p["x"], 0, p["y"], .004, 1, 1, M("bathfloor"), "floor")
    c = grid("ceiling", 0, W, 0, D, H, 1, 1, M("ceiling"), "ceiling")
    c.data.flip_normals()
    for f_ in (f, b):
        if f_.data.polygons[0].normal.z < 0: f_.data.flip_normals()
    if c.data.polygons[0].normal.z > 0: c.data.flip_normals()
    # tiled shower room walls, a skin just inside the plaster
    t = .008
    box("tileN", 0, p["x"], 0, t, .005, 2.2, M("tile"), .001, group="fit", grain=0)
    box("tileW", 0, t, 0, p["y"], .005, 2.2, M("tile"), .001, group="fit", grain=1)
    # skirting
    s, h = .014, .095
    for r in [(x1, W, 0, s), (0, W, D-s, D), (W-s, W, 0, D), (0, s, p["y"]+p["t"], d["a"]-.07), (0, s, d["b"]+.07, D), (x1, x1+s, 0, y1), (0, p["da"]-.06, y1, y1+s), (p["db"]+.06, x1+s, y1, y1+s)]:
        box("skirt", *r, 0, h, M("white"), .004, 3, "fit")
    # window reveal, sill and frame
    a, b2, z0, z1 = w["a"], w["b"], w["sill"], w["head"]
    box("sill", W-.03, W+.12, a-.03, b2+.03, z0, z0+.025, M("white"), .006, 3, "fit")
    fr = M("frame"); X0, X1 = W+.11, W+.17; k = .055; z0 += .025
    for r in [(X0, X1, a, a+k, z0, z1), (X0, X1, b2-k, b2, z0, z1), (X0, X1, a+k, b2-k, z0, z0+k), (X0, X1, a+k, b2-k, z1-k, z1), (X0, X1, 1.45, 1.45+k, z0+k, z1-k)]:
        box("winframe", *r, fr, .004, 2, "fit")
    for r in [(X0-.012, X0+.03, a+k, a+k+.045, z0+k, z1-k), (X0-.012, X0+.03, 1.405, 1.45, z0+k, z1-k), (X0-.012, X0+.03, a+k+.045, 1.405, z0+k, z0+k+.045), (X0-.012, X0+.03, a+k+.045, 1.405, z1-k-.045, z1-k)]:
        box("sash", *r, fr, .004, 2, "fit")
    box("handle", X0-.04, X0-.012, 1.415, 1.44, 1.42, 1.55, M("steel"), .006, 3, "fit")
    box("glass", X0+.03, X0+.036, a+k, b2-k, z0+k, z1-k, glass(), 0, group="glass")
    # roller blind
    q = pipe("blindroll", [(W-.035, a-.04, 2.27), (W-.035, b2+.04, 2.27)], .022, M("blind"), "fit", False)
    box("blind", W-.0165, W-.015, a-.03, b2+.03, 1.93, 2.27, M("blind"), 0, group="fit", grain=1)
    box("blindbar", W-.022, W-.010, a-.03, b2+.03, 1.912, 1.932, M("white"), .004, 2, "fit")
    # doors: front door closed, shower room door ajar
    d0, d1 = d["a"], d["b"]
    box("frontdoor", -.06, -.016, d0+.006, d1-.006, .001, d["head"]-.006, M("oak"), .002, group="fit", grain=2)
    for r in [(-.07, .014, d0-.06, d0+.012, 0, d["head"]+.06), (-.07, .014, d1-.012, d1+.06, 0, d["head"]+.06), (-.07, .014, d0+.012, d1-.012, d["head"]-.012, d["head"]+.06)]:
        box("arch", *r, M("white"), .004, 3, "fit")
    pipe("doorhandle", [(-.016, d0+.08, 1.02), (.035, d0+.08, 1.02), (.04, d0+.1, 1.02), (.04, d0+.2, 1.02)], .009, M("steel"), "fit")
    for r in [(p["da"]-.06, p["da"]+.006, y0-.012, y1+.012, 0, p["head"]+.06), (p["db"]-.006, p["db"]+.06, y0-.012, y1+.012, 0, p["head"]+.06), (p["da"]+.006, p["db"]-.006, y0-.012, y1+.012, p["head"]-.006, p["head"]+.06)]:
        box("arch", *r, M("white"), .004, 3, "fit")
    L = p["db"]-p["da"]-.022
    bd = box("bathdoor", 0, L, -.02, .02, .008, p["head"]-.005, M("white"), .002, group="fit"); 
    ang = math.radians(76); bd.rotation_euler = (0, 0, ang); hx, hy = p["da"]+.011, y0+.02
    bd.location = V(hx+math.cos(ang)*L/2, hy-math.sin(ang)*L/2, p["head"]/2)
    # ceiling lights, sockets, switch, heat detector
    box("bathlight", .85, 1.25, .60, 1.0, H-.03, H-.0005, M("lamp"), .006, 3, group="ceiling")
    for x, y in [(1.2, 2.3), (3.3, 1.8), (4.8, 1.8)]:
        cyl("spot", x, y, H-.012, H-.0005, .045, M("white"), group="ceiling")
    cyl("smoke", 2.9, 2.6, H-.045, H-.0005, .05, M("white"), r2=.058, bevel=.006, group="ceiling")
    for x, z in [(3.86, 1.02), (4.92, 1.02), (1.95, 1.12)]:
        box("socket", x-.073, x+.073, D-.009, D, z-.043, z+.043, M("white"), .003, 3, "fit")
        for s_ in (-1, 1): box("sw", x+s_*.05-.006, x+s_*.05+.006, D-.012, D-.008, z+.012, z+.03, M("rubber"), .001, group="fit")
    box("switch", 0, .009, 2.77, 2.857, 1.06, 1.146, M("white"), .003, 3, "fit"); box("sw", .008, .012, 2.80, 2.826, 1.09, 1.116, M("rubber"), .001, group="fit")

def radiator():
    x1, x0, a, b, z0, z1 = W-.03, W-.095, 1.78, 2.78, .13, .73
    box("rad", x0, x0+.012, a, b, z0, z1, M("white"), .006, 3, "fit")
    box("radb", x1-.012, x1, a, b, z0, z1, M("white"), .006, 3, "fit")
    n = 25
    for i in range(n):
        y = a+.03+(b-a-.06)*i/(n-1); box("radrib", x0-.007, x0+.004, y-.011, y+.011, z0+.035, z1-.035, M("white"), .006, 3, "fit")
    box("radtop", x0+.004, x1-.004, a+.004, b-.004, z1-.012, z1+.001, M("white"), .003, 2, "fit")
    for y in (a+.04, b-.04): pipe("radpipe", [(x0+.03, y, z0+.02), (x0+.03, y, .001)], .008, M("steel"), "fit", False)
    cyl("trv", x0+.03, b+.02, z0+.02, z0+.09, .017, M("white"), group="fit")

def bed():
    x0, x1, y0, y1 = 3.5, 5.5, .03, 1.24; o = M("oak")
    box("headb", x1, x1+.03, y0-.01, y1+.01, .02, .98, o, .006, 3, grain=1)
    box("side", x0, x1, y1-.022, y1, .2, .36, o, .004, 3); box("side", x0, x1, y0, y0+.022, .2, .36, o, .004, 3)
    box("foot", x0-.022, x0, y0, y1, .2, .36, o, .004, 3)
    for x in (x0+.02, 4.5): 
        for y in (y0+.05, y1-.05): box("leg", x-.022, x+.022, y-.022, y+.022, 0, .2, o, .004)
    # under-bed drawers
    for i in range(2): box("drawer", 3.6+i*.93, 4.5+i*.93, y1-.05, y1-.014, .045, .19, M("white"), .003)
    box("slats", x0, x1, y0+.022, y1-.022, .27, .29, o, .002)
    mt = box("mattress", x0+.012, x1-.012, y0+.03, y1-.03, .29, .50, M("mattress"), .045, 5)
    # duvet and pillows: simulated cloth
    collider(mt, .006); body = box("rail", x0-.022, x1, y0-.0, y1, .02, .36, M("white"), .01); collider(body, .006)
    wl = box("wallc", x0-1, x1+.1, y0-.25, y0-.018, 0, 1.2, M("white"), 0); collider(wl, .004)
    # duvet: one sheet draped over the mattress, then given its filling
    dv = grid("duvet", 3.55, 4.98, -.02+.05, 1.66, .56, 46, 54, M("duvet"))
    for v in dv.data.vertices:
        n = noise.noise(Vector((v.co.x*3.1, v.co.y*2.7, 3)))+.5*noise.noise(Vector((v.co.x*8, v.co.y*7, 9)))
        v.co.z += n*.05; v.co.x += .03*noise.noise(Vector((v.co.y*4, v.co.x*3, 1)))
    run_cloth([(dv, None)], 45, mass=.5, tension=10, bending=2.5)
    subsurf(dv, 1)
    m = dv.modifiers.new("t", "SOLIDIFY"); m.thickness = .034; m.offset = 1; m.use_even_offset = False; apply_mods(dv)
    if max(v.co.z for v in dv.data.vertices) < .52: raise SystemExit("duvet inverted")
    m = dv.modifiers.new("sm", "SMOOTH"); m.factor = .5; m.iterations = 3; apply_mods(dv)
    for v in dv.data.vertices:
        c = v.co; q = noise.noise(Vector((c.x*5, c.y*4.2, c.z*4)))*.010+noise.noise(Vector((c.x*13+3*c.y, c.y*9, c.z*9)))*.0045
        v.co = c + v.normal*q
    dv.data.shade_smooth()
    pillow("pillow", 5.17, .36, .575, .46, .66, .13, 26, 4, 1, M("linen")); pillow("pillow", 5.15, .92, .575, .46, .66, .13, 30, -5, 2, M("linen"))
    pillow("cushion", 4.93, .70, .66, .40, .40, .13, 58, 7, 3, M("cushion"))
    # throw follows the finished duvet
    collider(dv, .010); fl = box("floorc", 2, 6, -.5, 4, -.1, .002, M("white"), 0); collider(fl)
    th = grid("throw", 3.62, 4.10, .10, 1.72, .66, 20, 66, M("throw"))
    for v in th.data.vertices: v.co.z += .02*noise.noise(Vector((v.co.x*6, v.co.y*5, 2))); v.co.x += .03*noise.noise(Vector((v.co.y*3, 0, 5)))
    run_cloth([(th, None)], 45, mass=.6, tension=12, bending=1.5)
    subsurf(th, 1); m = th.modifiers.new("t", "SOLIDIFY"); m.thickness = .010; m.offset = 1; apply_mods(th); th.data.shade_smooth()
    for ob in (body, wl, fl): bpy.data.objects.remove(ob)
    for ob in bpy.data.objects:
        for md in list(ob.modifiers):
            if md.type == "COLLISION": ob.modifiers.remove(md)

def pillow(name, x, y, z, w, d, h, tilt, rot, seed, mat, n=30):
    """Stuffed pillow with pinched corners and a few creases."""
    v, f = [], []; N = (n+1)**2
    for s_ in (1, -1):
        for j in range(n+1):
            for i in range(n+1):
                a, b = i/n*2-1, j/n*2-1; e = max(0, (1-abs(a)**2.6)*(1-abs(b)**2.6))**.55
                pin = 1-.07*(1-b*b)*abs(a)**3; pib = 1-.05*(1-a*a)*abs(b)**3
                cr = .006*noise.noise(Vector((a*3+seed*9, b*3, s_)))+.004*noise.noise(Vector((a*2+b*7, b*2-a*6, seed*5)))
                v.append((a*w/2*pin, b*d/2*pib, s_*(e*h/2+cr*e)))
    for j in range(n):
        for i in range(n):
            q = j*(n+1)+i; f += [(q, q+1, q+n+2, q+n+1), (N+q, N+q+n+1, N+q+n+2, N+q+1)]
    ob = mesh_ob(name, v, f, mat, smooth=True)
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free()
    ob.data.shade_smooth(); ob.rotation_euler = (0, math.radians(-tilt), math.radians(rot)); ob.location = V(x, y, z+w/2*math.sin(math.radians(tilt))*.75)
    active(ob); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); return ob

def wardrobe():
    x0, x1, y0, y1, h = 2.13, 3.03, .015, .60, 2.05; o = M("oak"); w = M("white")
    box("wside", x0, x0+.018, y0, y1, 0, h, o, .0015, grain=2); box("wside", x1-.018, x1, y0, y1, 0, h, o, .0015, grain=2)
    box("wtop", x0+.018, x1-.018, y0, y1, h-.018, h, o, .0015); box("wback", x0+.018, x1-.018, y0, y0+.01, 0, h-.018, o, .001)
    box("wplinth", x0+.018, x1-.018, y1-.06, y1-.042, 0, .08, o, .0015)
    m = (x0+x1)/2
    for a, b, hx in [(x0+.002, m-.0015, m-.035), (m+.0015, x1-.002, m+.035)]:
        box("wdoor", a, b, y1+.001, y1+.019, .082, h-.002, w, .0018, grain=2)
        pipe("whandle", [(hx, y1+.018, 1.0), (hx, y1+.045, 1.0), (hx, y1+.045, 1.22), (hx, y1+.018, 1.22)], .005, M("black"), smooth=False)
    box("storagebox", x0+.1, x0+.52, .08, .48, h, h+.24, M("chairfab"), .012, 4)
    box("suitcase", x0+.56, x1-.04, .08, .50, h, h+.18, M("navy"), .03, 6)

def bedside():
    x0, x1, y0, y1 = 5.10, 5.50, 1.29, 1.67; o = M("oak")
    box("bst", x0, x1, y0, y1, .44, .46, o, .003); box("bsm", x0+.01, x1, y0+.01, y1-.01, .27, .44, M("white"), .003)
    box("bsd", x0-.006, x0+.012, y0+.014, y1-.014, .275, .435, M("white"), .003)
    cyl("bsk", x0-.014, (y0+y1)/2, .345, .365, .011, M("black"))
    for x in (x0+.03, x1-.03):
        for y in (y0+.03, y1-.03): cyl("bsl", x, y, 0, .27, .010, o, r2=.016)
    # small lamp: ceramic base, fabric shade
    lathe("lampb", 5.34, 1.52, .46, [(0, 0), (.055, 0), (.06, .01), (.066, .05), (.055, .1), (.022, .14), (.012, .16), (.012, .2)], M("green"))
    lathe("lamps", 5.34, 1.52, .62, [(.105, 0), (.075, .17), (.073, .17), (.103, 0)], M("linen"))
    box("book", 5.13, 5.26, 1.33, 1.53, .461, .483, M("ochre"), .002, rot=8); box("bookp", 5.135, 5.258, 1.333, 1.528, .4635, .4805, M("paper"), .001, rot=8)
    imported("alarm_clock_01", lambda n: "Glass" not in n, 5.42, 1.36, .46, .62, -70, .45)
    box("phone", 5.15, 5.225, 1.36, 1.51, .4835, .4915, M("blackglass"), .004, 3, rot=20)

def desk():
    x0, x1, y0, y1, h = 3.62, 5.02, 2.98, 3.575, .745; o = M("oak")
    box("dtop", x0, x1, y0, y1, h-.025, h, o, .003, 3)
    for x in (x0+.03, x1-.03):
        for y in (y0+.04, y1-.04): box("dleg", x-.018, x+.018, y-.018, y+.018, 0, h-.025, M("black"), .003)
        box("drail", x-.012, x+.012, y0+.058, y1-.058, h-.055, h-.026, M("black"), .002)
    box("drail", x0+.05, x1-.05, y1-.052, y1-.028, h-.055, h-.026, M("black"), .002)
    box("dped", x1-.46, x1-.06, y0+.06, y1-.03, h-.18, h-.026, M("white"), .003); box("dpf", x1-.458, x1-.062, y0+.044, y0+.062, h-.177, h-.029, M("white"), .002)
    pipe("dph", [(x1-.32, y0+.045, h-.1), (x1-.32, y0+.024, h-.1), (x1-.2, y0+.024, h-.1), (x1-.2, y0+.045, h-.1)], .004, M("black"), smooth=False)
    # laptop, part open
    cx, cy = 4.22, 3.24
    box("lapb", cx-.155, cx+.155, cy-.11, cy+.11, h+.002, h+.016, M("steel"), .006, 3); box("lapk", cx-.135, cx+.135, cy-.02, cy+.085, h+.0155, h+.0168, M("black"), .001)
    s = box("laps", cx-.155, cx+.155, cy-.004, cy+.004, 0, .215, M("steel"), .004, 3); d2 = box("lapd", cx-.147, cx+.147, cy-.0055, cy-.0035, .008, .207, M("screen"), .001)
    for q in (s, d2):
        active(q); bpy.context.scene.cursor.location = V(cx, cy, 0); bpy.ops.object.origin_set(type="ORIGIN_CURSOR"); q.rotation_euler = (math.radians(-18), 0, 0); q.location = V(cx, cy+.115, h+.014)
    # notebook with pen, mug, water glass
    nb = box("nbc", 3.78, 3.94, 3.10, 3.32, h, h+.006, M("navy"), .003, rot=-9); box("nbp", 3.785, 3.938, 3.105, 3.316, h+.006, h+.013, M("paper"), .002, rot=-9)
    pipe("pen", [(3.80, 3.18, h+.018), (3.92, 3.26, h+.018)], .0042, M("red"), smooth=False)
    mug(4.52, 3.16, h, M("ceramic"))
    # desk lamp
    lx, ly = 3.74, 3.46; k = M("black")
    lathe("dlb", lx, ly, h, [(0, 0), (.075, 0), (.078, .006), (.07, .014), (.01, .018), (0, .018)], k)
    pipe("dla", [(lx, ly, h+.015), (lx-.03, ly, h+.2), (lx+.0, ly, h+.38)], .006, k, smooth=False); pipe("dla2", [(lx, ly, h+.38), (lx+.17, ly-.08, h+.44)], .006, k, smooth=False)
    ls = lathe("dls", lx+.19, ly-.09, h+.40, [(.066, -.05), (.05, .0), (.022, .05), (.0, .055), (.0, .052), (.02, .046), (.047, -.002), (.063, -.05)], k); ls.rotation_euler = (math.radians(-12), math.radians(22), 0)
    # wall shelf with books and plant
    sx0, sx1, sz = 3.72, 4.92, 1.42
    box("shelf", sx0, sx1, D-.2, D-.002, sz, sz+.022, o, .003, 3)
    for x in (sx0+.15, sx1-.15): pipe("bracket", [(x, D-.004, sz-.12), (x, D-.004, sz-.004), (x, D-.17, sz-.004)], .005, k, smooth=False)
    rng = random.Random(7); x = sx0+.05; cols = ["navy", "paper", "red", "ochre", "green", "paper", "navy", "black", "green", "paper", "red"]
    for i, c in enumerate(cols):
        t = rng.uniform(.014, .038); hh = rng.uniform(.17, .235); dd = rng.uniform(.12, .155); y = D-.03
        lean = 0 if i < 10 else 9
        b = box("bk", x, x+t, y-dd, y, sz+.022, sz+.022+hh, M(c), .0025); box("bkp", x+.002, x+t-.002, y-dd+.004, y-.003, sz+.022+hh-.004, sz+.022+hh+.0004, M("paper"), 0)
        x += t+.0012
    for i, (c, t, l) in enumerate([("ochre", .03, .21), ("navy", .022, .2), ("paper", .018, .18)]):
        zz = sz+.022+[0, .03, .052][i]; box("bkf", 4.30, 4.30+l, D-.175, D-.03, zz, zz+t, M(c), .0025, rot=rng.uniform(-6, 6))
    imported('potted_plant_04', lambda n: True, 4.70, D-.105, sz+.022, .85, 40)
    # pinboard with notes and pictures, propped between desk and shelf
    box("pin", 4.02, 4.62, D-.016, D-.001, .93, 1.33, M("cork"), .002, grain=0)
    for a, z, w_, h_, c, r in [(4.06, 1.12, .10, .15, "paper", 3), (4.18, 1.15, .10, .13, "navy", -2), (4.30, 1.02, .15, .21, "paper", 1), (4.48, 1.13, .10, .15, "ochre", -3), (4.10, .97, .13, .10, "red", -2), (4.49, .97, .08, .08, "paper", 4)]:
        n = box("note", a, a+w_, D-.0185, D-.0165, z, z+h_, M(c), 0); n.rotation_euler = (0, math.radians(r), 0)

def mug(x, y, z, mat, r=.04):
    lathe("mug", x, y, z, [(0, 0), (r*.9, 0), (r, .006), (r, .092), (r-.002, .094), (r-.004, .092), (r-.005, .01), (0, .008)], mat, 32)
    pipe("mugh", [(x-r+.002, y, z+.072), (x-r-.022, y-.004, z+.068), (x-r-.024, y-.004, z+.032), (x-r+.002, y, z+.022)], .0055, mat)

def plant(x, y, z, r, s, seed=3, leaves=46):
    lathe("pot", x, y, z, [(0, 0), (r*.72, 0), (r*.95, r*1.5), (r, r*1.5), (r, r*1.75), (r*.9, r*1.75), (r*.86, r*1.4), (0, r*1.38)], M("terracotta"), 28)
    lathe("soil", x, y, z, [(0, r*1.5), (r*.88, r*1.5)], M("soil"), 20)
    rng = random.Random(seed); base = V(x, y, z+r*1.5); verts, faces = [], []
    for i in range(leaves):
        a = rng.uniform(0, 2*math.pi); L = rng.uniform(.09, .2)*s; droop = rng.uniform(.3, 1.6); up = rng.uniform(.5, 1.2); w = rng.uniform(.014, .024)*s
        d = Vector((math.cos(a), math.sin(a)*.8, 0)); n = Vector((-d.y, d.x, 0)); k0 = len(verts); st = 7
        for j in range(st+1):
            t = j/st; c = base + d*(L*t) + Vector((0, 0, L*(up*t - droop*t*t))); ww = w*math.sin(math.pi*min(1, .12+t*.88))**.8 if t < 1 else 0
            verts += [tuple(c-n*ww+Vector((0, 0, ww*.35))), tuple(c), tuple(c+n*ww+Vector((0, 0, ww*.35)))]
        for j in range(st):
            q = k0+j*3; faces += [(q, q+1, q+4, q+3), (q+1, q+2, q+5, q+4)]
    ob = mesh_ob("leaves", verts, faces, M("leaf"), smooth=True); return ob

def chair():
    x, y = 4.24, 2.74; o = M("oak"); f = M("chairfab"); r0 = len(bpy.data.objects); before = set(bpy.data.objects)
    st = box("seat", x-.215, x+.215, y-.21, y+.21, .43, .475, f, .02, 5)
    for sx in (-1, 1):
        pipe("cl", [(x+sx*.17, y+.16, .435), (x+sx*.205, y+.205, 0)], .0135, o, smooth=False)
        pipe("cl", [(x+sx*.17, y-.16, .435), (x+sx*.205, y-.225, 0)], .0135, o, smooth=False)
        pipe("cb", [(x+sx*.185, y-.17, .44), (x+sx*.19, y-.215, .62), (x+sx*.175, y-.25, .80)], .012, o)
        pipe("cr", [(x+sx*.187, y+.18, .22), (x+sx*.187, y-.19, .22)], .009, o, smooth=False)
    # curved padded back
    v, fc = [], []; nx, nz = 14, 6
    for s_ in (0, 1):
        for j in range(nz+1):
            for i in range(nx+1):
                u = i/nx*2-1; t = j/nz; e = (1-abs(u)**6)*(1-abs(2*t-1)**6)
                v.append(tuple(V(x+u*.215, y-.245-.02*t+.05*u*u+(s_*2-1)*.014*e, .62+t*.2)))
    n1 = nx+1; N = n1*(nz+1)
    for j in range(nz):
        for i in range(nx):
            a = j*n1+i; fc += [(a, a+1, a+n1+1, a+n1), (N+a, N+a+n1, N+a+n1+1, N+a+1)]
    bk = mesh_ob("cback", v, fc, f, smooth=True)
    bm = bmesh.new(); bm.from_mesh(bk.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0004); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(bk.data); bm.free(); subsurf(bk, 1)
    piv = V(x, y, 0); R = Matrix.Translation(piv) @ Matrix.Rotation(math.radians(-24), 4, "Z") @ Matrix.Translation(-piv)
    bpy.context.view_layer.update()
    for ob in set(bpy.data.objects)-before: ob.matrix_world = Matrix.Translation(V(.02, -.10, 0)) @ R @ ob.matrix_world

def kitchen():
    x0, x1, y1 = .35, 2.35, D; yf = 3.0; c = M("cabinet"); w = M("white"); s = M("steel")
    box("kplinth", x0, x1, yf+.05, yf+.066, 0, .1, c, .001, group="furn"); box("kcarc", x0, x1, yf+.02, y1-.002, .1, .858, c, .001)
    fr = [(x0, x0+.6), (x0+.6, x0+1.1), (x0+1.1, x0+1.6), (x0+1.6, x1)]
    for i, (a, b) in enumerate(fr):
        if i == 2:
            for z0, z1 in [(.105, .43), (.434, .68), (.684, .845)]:
                box("kdr", a+.0015, b-.0015, yf, yf+.019, z0, z1, c, .002); box("khd", a+.1, b-.1, yf-.02, yf-.012, z1-.035, z1-.025, M("black"), .002)
        else:
            box("kdoor", a+.0015, b-.0015, yf, yf+.019, .105, .845, c, .002); hx = b-.04 if i != 1 else a+.04
            box("khd", hx-.005, hx+.005, yf-.02, yf-.012, .62, .80, M("black"), .002)
    # worktop with an inset sink
    cut = box("cutsink", 1.02, 1.42, 3.10, 3.46, .80, 1.0, w, .03, 4)
    box("worktop", x0-.005, x1+.01, yf-.02, y1-.001, .86, .90, M("worktop"), .003, 3, cut=[cut], grain=0); bpy.data.objects.remove(cut)
    v = box("sink", 1.012, 1.428, 3.092, 3.468, .74, .9015, s, .03, 5)
    bm = bmesh.new(); bm.from_mesh(v.data); top = max(q.co.z for q in bm.verts)
    bmesh.ops.delete(bm, geom=[q for q in bm.faces if q.normal.z > .5], context="FACES"); bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.to_mesh(v.data); bm.free()
    m = v.modifiers.new("t", "SOLIDIFY"); m.thickness = -.004; apply_mods(v); shade(v)
    cyl("drain", 1.22, 3.28, .741, .7445, .03, s); pipe("tap", [(1.22, 3.515, .9), (1.22, 3.515, 1.13), (1.22, 3.47, 1.19), (1.22, 3.38, 1.18), (1.22, 3.36, 1.13)], .0105, s); cyl("tapb", 1.22, 3.515, .9, .935, .02, s); pipe("taph", [(1.24, 3.515, .96), (1.30, 3.50, .985)], .006, s, smooth=False)
    # hob
    box("hob", 1.52, 1.82, 3.07, 3.55, .9, .906, M("blackglass"), .002, 3)
    for y in (3.20, 3.42): lathe("ring", 1.67, y, .9062, [(.072, 0), (.074, .0003), (.076, 0)], M("cabinet"), 40)
    # splashback and wall units
    box("splash", x0, x1, y1-.009, y1-.0005, .90, 1.42, M("tile"), .001, grain=0)
    box("wu", x0, x1, y1-.33, y1-.002, 1.42, 2.12, c, .001)
    n = 4; q = (x1-x0)/n
    for i in range(n): box("wud", x0+i*q+.0015, x0+(i+1)*q-.0015, y1-.349, y1-.331, 1.415, 2.118, c, .002)
    # microwave, kettle, mugs, washing up, chopping board, tea towel
    box("mw", .40, .86, 3.22, 3.56, .905, 1.17, w, .008, 3); box("mwd", .41, .74, 3.213, 3.221, .915, 1.16, M("blackglass"), .003); box("mwh", .745, .755, 3.19, 3.2, .94, 1.135, s, .003); cyl("mwk", .81, 3.215, 1.02, 1.05, .018, s)
    kx, ky = 2.10, 3.40
    lathe("kettle", kx, ky, .9, [(0, 0), (.078, 0), (.08, .02), (.078, .06), (.066, .16), (.058, .195), (.052, .205), (.02, .212), (.012, .216), (.012, .228), (0, .232)], s, 40); lathe("kettleb", kx, ky, .9, [(0, 0), (.088, 0), (.088, .014), (0, .016)], M("black"))
    pipe("kettleh", [(kx+.055, ky-.02, 1.10), (kx+.115, ky-.04, 1.09), (kx+.12, ky-.04, .99), (kx+.076, ky-.025, .95)], .009, M("black")); pipe("kettles", [(kx-.055, ky+.02, 1.05), (kx-.10, ky+.03, 1.085)], .013, s, smooth=False)
    mug(1.95, 3.20, .9, M("navy")); mug(2.20, 3.17, .9, M("ochre"))
    lathe("wash", .95, 3.50, .9, [(0, 0), (.028, 0), (.03, .01), (.03, .13), (.012, .165), (.012, .185), (0, .187)], M("green"), 24); box("sponge", 1.05, 1.14, 3.49, 3.55, .902, .93, M("ochre"), .006, 3)
    b = box("board", 1.90, 2.18, 3.56, 3.577, .902, 1.30, M("oak"), .008, 4, grain=2); b.rotation_euler = (math.radians(4), 0, 0)
    t = grid("towel", 1.70, 1.93, 2.965, 2.985, 0, 16, 1, M("linen")); bpy.data.objects.remove(t)
    v, f = [], []; nx, nz = 24, 30
    for j in range(nz+1):
        for i in range(nx+1):
            u = i/nx; z = .81-j/nz*.42; k_ = j/nz
            v.append(tuple(V(1.49+u*.2+.004*math.sin(k_*5), yf-.024-.010*math.sin(u*17+1)*k_-.004, z)))
    for j in range(nz):
        for i in range(nx): a = j*(nx+1)+i; f.append((a, a+nx+1, a+nx+2, a+1))
    t = mesh_ob("towel", v, f, M("linen"), smooth=True); m = t.modifiers.new("t", "SOLIDIFY"); m.thickness = .004; apply_mods(t); t.data.shade_smooth()
    # small bin and bottle on the end
    lathe("bin", 2.52, 3.42, 0, [(0, .0), (.11, 0), (.125, .28), (.128, .285), (.12, .285), (.106, .01), (0, .01)], M("white"), 36)

def bathroom():
    c = M("ceramic"); s = M("steel")
    box("tray", .012, .80, .012, 1.485, .004, .045, c, .012, 4, "fit")
    box("screen", .796, .804, .012, .95, .05, 1.98, glass(), 0, group="glass"); box("scrp", .79, .81, .009, .022, .05, 1.98, s, .002, group="fit"); pipe("bar", [(.8, .95, 1.96), (.8, 1.49, 1.96)], .007, s, "fit", False)
    pipe("riser", [(.05, .5, 1.05), (.05, .5, 2.02), (.10, .5, 2.06), (.32, .5, 2.05)], .01, s, "fit"); cyl("rose", .33, .5, 2.02, 2.035, .1, s, group="fit"); box("valve", .012, .06, .38, .62, 1.02, 1.065, s, .012, 4, "fit")
    # wc
    box("cist", 1.03, 1.39, .01, .18, .42, .80, c, .025, 5, "fit"); lathe("flush", 1.21, .095, .80, [(0, .008), (.022, .008), (.024, 0)], s, 24, "fit")
    bowl = lathe("bowl", 0, 0, 0, [(0, 0), (.125, 0), (.12, .05), (.125, .2), (.175, .34), (.182, .395), (.17, .40), (0, .40)], c, 40, "fit"); bowl.scale = (1, 1.35, 1); bowl.location = V(1.21, .40, .004)
    seat = lathe("seat", 0, 0, 0, [(0, 0), (.18, 0), (.187, .008), (.183, .022), (0, .026)], M("white"), 40, "fit"); seat.scale = (1, 1.35, 1); seat.location = V(1.21, .41, .404)
    # basin on a small unit, mirror, towel
    box("vanity", 1.52, 1.985, .012, .36, .30, .80, M("cabinet"), .003, group="fit"); 
    k = box("cutb", 1.575, 1.93, .10, .34, .83, 1.0, c, .05, 5); box("basin", 1.505, 1.99, .010, .385, .80, .90, c, .012, 4, "fit", cut=[k]); bpy.data.objects.remove(k)
    pipe("btap", [(1.75, .055, .9), (1.75, .055, .99), (1.75, .10, 1.02), (1.75, .17, .99)], .011, s, "fit")
    box("bmirror", 1.53, 1.97, .009, .022, 1.15, 1.80, M("mirror"), .002, group="fit")
    lathe("soap", 1.92, .06, .9, [(0, 0), (.025, 0), (.026, .09), (.01, .1), (.01, .125), (0, .126)], M("terracotta"), 24, "fit")
    pipe("trail", [(1.985, .75, 1.2), (1.94, .76, 1.2), (1.94, 1.24, 1.2), (1.985, 1.25, 1.2)], .007, s, "fit", False)
    box("towelb", 1.918, 1.962, .80, 1.18, .62, 1.212, M("throw"), .014, 4, "fit", grain=2)

def extras():
    # full length mirror on the wall between kitchen and desk, coat on hooks, trainers, rug, tote
    box("mfr", 2.78, 3.22, D-.022, D-.001, .25, 1.75, M("oak"), .003, grain=2); box("mir", 2.80, 3.20, D-.024, D-.0205, .27, 1.73, M("mirror"), .001)
    r = box("rug", 2.75, 4.35, 1.42, 2.42, .001, .013, M("rug"), .005, 3, rot=-1.5)
    for i, (x, y, a) in enumerate([(3.22, 1.30, 12), (3.36, 1.33, 4)]):
        trainer(x-.02, y-.14, a, i)
    box("print", 3.98, 4.38, .001, .02, 1.36, 1.92, M("oak"), .002, grain=2); box("printp", 4.0, 4.36, .0195, .0215, 1.38, 1.90, M("paper"), .0); 
    for a, b, z0, z1, c in [(4.05, 4.20, 1.50, 1.78, "navy"), (4.16, 4.31, 1.46, 1.64, "red"), (4.22, 4.31, 1.68, 1.80, "ochre")]: box("printi", a, b, .021, .0222, z0, z1, M(c), 0)
    # hooks by the door with a jacket and tote
    box("hookb", .012+.35, .95, 1.602, 1.62, 1.62, 1.70, M("oak"), .003)
    for x in (.45, .62, .80): pipe("hook", [(x, 1.62, 1.665), (x, 1.655, 1.655), (x, 1.665, 1.68)], .005, M("black"))
    v, f = [], []; nx, nz = 40, 30
    for j in range(nz+1):
        for i in range(nx+1):
            t = i/nx*2*math.pi; k = j/nz; w_ = .06+.13*min(1, k*2.4)**.7+.02*k; dp = .028+.045*min(1, k*2)
            fold = 1+.12*math.sin(t*7+k*2)*k; z = 1.655-k*.72
            v.append(tuple(V(.62+math.cos(t)*w_*fold, 1.612+dp+math.sin(t)*dp*fold, z)))
    for j in range(nz):
        for i in range(nx): a = j*(nx+1)+i; f.append((a, a+nx+1, a+nx+2, a+1))
    mesh_ob("jacket", v, f, M("denim"), smooth=True)
    # corner plant in a basket, laundry basket by the wardrobe
    lathe("bigpot", 5.29, 3.30, 0, [(0, 0), (.13, 0), (.155, .02), (.175, .27), (.172, .28), (.162, .28), (.155, .23), (0, .23)], M("ceramic"), 48); lathe("soil", 5.29, 3.30, 0, [(0, .235), (.157, .235)], M("soil"), 24)
    imported('pachira_aquatica_01', lambda n: n.endswith(('bark_c', 'leaves_c')), 5.27, 3.27, .225, .74, 200, .6)
    imported('wicker_basket_01', lambda n: True, 3.30, .22, 0, 1.0, 90, .5)

def imported(name, keep, x, y, z, scale=1, rot=0, ratio=1):
    """Place a Poly Haven model, joined to one mesh, base centred on (x, y, z)."""
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), f"models/{name}/{name}.gltf"))
    new = set(bpy.data.objects)-old; obs = [o for o in new if o.type == "MESH" and keep(o.name)]
    for o in obs: o.matrix_world = o.matrix_world.copy(); 
    for o in new-set(obs): bpy.data.objects.remove(o)
    bpy.context.view_layer.update(); active(obs[0]); [o.select_set(True) for o in obs]
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    b = [Vector(c) for c in o.bound_box]; c = Vector(((min(p.x for p in b)+max(p.x for p in b))/2, (min(p.y for p in b)+max(p.y for p in b))/2, min(p.z for p in b)))
    o.data.transform(Matrix.Translation(-c))
    if ratio < 1: m = o.modifiers.new("d", "DECIMATE"); m.ratio = ratio; apply_mods(o)
    o.location = V(x, y, z); o.scale = (scale,)*3; o.rotation_euler = (0, 0, math.radians(rot)); o["grp"] = "furn"; o["keep_uv"] = 1; o.name = name; return o

def trainer(x, y, a, i):
    v, f = [], []; n, m = 18, 12; L = .27
    for j in range(n+1):
        t = j/n; w = .036+.014*math.sin(math.pi*min(1, t*1.08))+(.004 if t > .5 else 0); h = .1 if t < .3 else .1-.055*min(1, (t-.3)/.45)
        end = min(1, math.sqrt(max(0, 1-(abs(2*t-1))**6))+.02)
        for k in range(m):
            q = 2*math.pi*k/m; cx, cz = math.cos(q), math.sin(q); cx = math.copysign(abs(cx)**.7, cx); cz = math.copysign(abs(cz)**.7, cz)
            v.append((cx*w*end, (t-.5)*L, .022+h/2+cz*h/2*end))
    for j in range(n):
        for k in range(m): f.append((j*m+k, j*m+(k+1)%m, (j+1)*m+(k+1)%m, (j+1)*m+k))
    f.append(tuple(range(m))[::-1]); f.append(tuple(range(n*m, n*m+m)))
    up = mesh_ob("shoe", v, f, M("cabinet"), smooth=True)
    vs, fs = [], []
    for z in (0, .026):
        for k in range(28):
            q = 2*math.pi*k/28; vs.append((math.cos(q)*.05*(1+.06*math.sin(q)), math.copysign(abs(math.sin(q))**.8, math.sin(q))*.142, z))
    fs.append(tuple(range(28))[::-1]); fs.append(tuple(range(28, 56)))
    for k in range(28): fs.append((k, (k+1)%28, 28+(k+1)%28, 28+k))
    so = mesh_ob("sole", vs, fs, M("rubber")); mm = so.modifiers.new("b", "BEVEL"); mm.width = .005; mm.segments = 2; apply_mods(so); shade(so)
    for o in (up, so): o.location = V(x+i*.0, y, 0); o.rotation_euler = (0, 0, math.radians(90+a))

def M_all():
    from materials import _c; _c.clear()

def build():
    random.seed(5); reset(); M_all(); cache = os.path.join(os.path.dirname(os.path.abspath(__file__)), "bed.blend")
    if os.path.exists(cache):
        with bpy.data.libraries.load(cache) as (a, b): b.objects = a.objects
        for ob in b.objects:
            bpy.context.scene.collection.objects.link(ob); n = ob["mat"]; ob.data.materials.clear(); ob.data.materials.append(M(n))
    else:
        bed(); bpy.context.view_layer.update()
        for ob in bpy.data.objects: ob["mat"] = ob.data.materials[0].name.split(".")[0]
        bpy.data.libraries.write(cache, set(bpy.data.objects))
    for ob in bpy.data.objects:  # nothing on the bed may pass through the wall behind it
        for v in ob.data.vertices:
            if (ob.matrix_basis @ v.co).y > -.012: v.co.y = -.012-ob.location.y
    shell(); radiator(); wardrobe(); bedside(); desk(); chair(); kitchen(); bathroom(); extras()
    from materials import MATS
    for ob in bpy.data.objects:
        if ob.type == "MESH" and ob.data.materials:
            n = ob.data.materials[0].name
            if ob.get('keep_uv'): continue
            box_uv(ob, scale=MATS[n][4] if n in MATS else 1, off=(0, 0) if n in ("tile", "floor", "bathfloor") else None)
