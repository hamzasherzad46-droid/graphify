"""Materials. Colours are linear-ish sRGB hex; tex names a folder in textures/ holding diff/rough/nor."""
import bpy, os
T = os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures")

# name: (hex, roughness, metallic, texture, metres per repeat, tint strength)
MATS = {
 "wall":     ("#efeeea", .9, 0, None, 1),
 "ceiling":  ("#f4f4f2", .95, 0, None, 1),
 "cap":      ("#0c0c0c", .9, 0, None, 1),
 "floor":    ("#b08d64", .45, 0, "floor", 1.7),
 "oak":      ("#c19c70", .5, 0, "oak", 1.83),
 "white":    ("#eceae5", .4, 0, None, 1),
 "cabinet":  ("#8f9a98", .5, 0, None, 1),
 "worktop":  ("#a87c50", .4, 0, "worktop", 2.0),
 "tile":     ("#e9ebea", .15, 0, "tile", .8),
 "bathfloor":("#8c8f90", .55, 0, "bathfloor", 1.2),
 "ceramic":  ("#f3f3f1", .12, 0, None, 1),
 "steel":    ("#b9bbbc", .28, 1, None, 1),
 "black":    ("#17181a", .45, 0, None, 1),
 "blackglass":("#08090a", .06, 0, None, 1),
 "frame":    ("#3a3d40", .4, 0, None, 1),
 "linen":    ("#e6e4df", .95, 0, "linen", .27),
 "duvet":    ("#dcdfe0", .95, 0, "duvet", .27),
 "throw":    ("#38506b", .98, 0, "throw", .28),
 "cushion":  ("#b3261e", .95, 0, "cushion", .27),
 "mattress": ("#dedcd6", .95, 0, "linen", .27),
 "chairfab": ("#4a4f55", .95, 0, "chairfab", .27),
 "rug":      ("#a9a69e", 1, 0, "rug", .5),
 "blind":    ("#d3d5d4", .95, 0, "blind", .27),
 "rubber":   ("#e8e6e1", .8, 0, None, 1),
 "paper":    ("#f1efe9", .9, 0, None, 1),
 "red":      ("#b3261e", .5, 0, None, 1),
 "navy":     ("#25364d", .6, 0, None, 1),
 "ochre":    ("#c08a34", .6, 0, None, 1),
 "green":    ("#50694f", .6, 0, None, 1),
 "cork":     ("#b48a5c", .95, 0, "cork", .5),
 "screen":   ("#101418", .1, 0, None, 1),
 "leaf":     ("#3f6236", .5, 0, None, 1),
 "soil":     ("#3a2c22", 1, 0, None, 1),
 "terracotta":("#b0694a", .85, 0, None, 1),
 "lamp":     ("#ffffff", .6, 0, None, 1),
 "mirror":   ("#f2f4f4", .02, 1, None, 1),
}
def lin(h):
    c = [int(h[i:i+2], 16)/255 for i in (1, 3, 5)]
    return [x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in c]
_c = {}
def M(name):
    if name in _c: return _c[name]
    hx, rough, metal, tex, _ = MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*lin(hx), 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    d = os.path.join(T, tex) if tex else None
    if d and os.path.exists(d+"/diff.jpg"):
        uv = nt.nodes.new("ShaderNodeUVMap"); uv.uv_map = "UVMap"
        def img(f, cs):
            n = nt.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(f"{d}/{f}.jpg", check_existing=True); n.image.colorspace_settings.name = cs
            nt.links.new(uv.outputs[0], n.inputs[0]); return n
        nt.links.new(img("diff", "sRGB").outputs[0], b.inputs["Base Color"])
        if os.path.exists(d+"/rough.jpg"): nt.links.new(img("rough", "Non-Color").outputs[0], b.inputs["Roughness"])
        if os.path.exists(d+"/nor.jpg"):
            nm = nt.nodes.new("ShaderNodeNormalMap"); nm.uv_map = "UVMap"; nm.inputs[0].default_value = .6
            nt.links.new(img("nor", "Non-Color").outputs[0], nm.inputs[1]); nt.links.new(nm.outputs[0], b.inputs["Normal"])
    _c[name] = m; return m
def glass():
    if "glass" in _c: return _c["glass"]
    m = bpy.data.materials.new("glass"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new("ShaderNodeOutputMaterial"); mix = nt.nodes.new("ShaderNodeMixShader"); t = nt.nodes.new("ShaderNodeBsdfTransparent"); g = nt.nodes.new("ShaderNodeBsdfGlossy"); g.inputs["Roughness"].default_value = 0
    # reflection rises towards glancing angles; the same from both sides, so thin panes never go black
    lw = nt.nodes.new("ShaderNodeLayerWeight"); pw = nt.nodes.new("ShaderNodeMath"); pw.operation = "POWER"; pw.inputs[1].default_value = 5; fr = nt.nodes.new("ShaderNodeMath"); fr.operation = "MULTIPLY_ADD"; fr.inputs[1].default_value = .5; fr.inputs[2].default_value = .035
    nt.links.new(lw.outputs["Facing"], pw.inputs[0]); nt.links.new(pw.outputs[0], fr.inputs[0])
    nt.links.new(fr.outputs[0], mix.inputs[0]); nt.links.new(t.outputs[0], mix.inputs[1]); nt.links.new(g.outputs[0], mix.inputs[2]); nt.links.new(mix.outputs[0], o.inputs[0])
    _c["glass"] = m; return m
