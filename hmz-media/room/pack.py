"""Turn a bake into web files: python pack.py <bake dir> <public/room dir> [lightmap px]"""
import sys, os, ctypes, glob, json, numpy as np
from PIL import Image
import bpy
HERE = os.path.dirname(os.path.abspath(__file__)); B, OUT = sys.argv[1:3]; PX = int(sys.argv[3]) if len(sys.argv) > 3 else 2048; os.makedirs(OUT, exist_ok=True)
def oidn(a):
    """Denoise with the OpenImageDenoise library that ships inside Blender."""
    d = next(os.path.dirname(p) for r in sys.path for p in glob.glob(r+"/bpy/lib/libOpenImageDenoise.so.2")); [ctypes.CDLL(p, ctypes.RTLD_GLOBAL) for p in sorted(glob.glob(d+"/libtbb.so*"))[:1]]
    L = ctypes.CDLL(d+"/libOpenImageDenoise.so.2"); P = ctypes.c_void_p; Z = ctypes.c_size_t
    L.oidnNewDevice.restype = P; L.oidnNewDevice.argtypes = [ctypes.c_int]; L.oidnCommitDevice.argtypes = [P]; L.oidnNewFilter.restype = P; L.oidnNewFilter.argtypes = [P, ctypes.c_char_p]
    L.oidnSetSharedFilterImage.argtypes = [P, ctypes.c_char_p, P, ctypes.c_int, Z, Z, Z, Z, Z]; L.oidnSetFilterBool.argtypes = [P, ctypes.c_char_p, ctypes.c_bool]
    for f in ("oidnCommitFilter", "oidnExecuteFilter"): getattr(L, f).argtypes = [P]
    L.oidnGetDeviceError.argtypes = [P, ctypes.POINTER(ctypes.c_char_p)]; L.oidnGetDeviceError.restype = ctypes.c_int
    a = np.ascontiguousarray(a, np.float32); o = np.zeros_like(a); h, w, _ = a.shape; dev = L.oidnNewDevice(1); L.oidnCommitDevice(dev); f = L.oidnNewFilter(dev, b"RT")
    for n, x in ((b"color", a), (b"output", o)): L.oidnSetSharedFilterImage(f, n, x.ctypes.data, 3, w, h, 0, 0, 0)
    L.oidnSetFilterBool(f, b"hdr", True); L.oidnCommitFilter(f); L.oidnExecuteFilter(f); m = ctypes.c_char_p()
    if L.oidnGetDeviceError(dev, ctypes.byref(m)): raise SystemExit(m.value)
    return o
srgb = lambda x: np.where(x <= .0031308, x*12.92, 1.055*np.clip(x, 0, None)**(1/2.4)-.055)
meta = {"range": {}}
d = np.load(f"{B}/raw.npz")
def heal(a, n=4):
    """Texels buried in a joint are pure black; grow the lit ones over their first few pixels so no dark line shows."""
    a = a.copy(); ok = a.max(2) > 2e-3
    for _ in range(n):
        s = np.zeros_like(a); c = np.zeros(ok.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            m = np.roll(ok, (dy, dx), (0, 1)); s += np.roll(a, (dy, dx), (0, 1))*m[..., None]; c += m
        new = ~ok & (c > 0); a[new] = s[new]/c[new][:, None]; ok = ok | new
    return a
for k in d:
    a = oidn(heal(d[k])); R = 1.0; v = srgb(np.clip(a/R, 0, 1)); v = v+np.random.default_rng(0).uniform(-.5, .5, v.shape)/255
    im = Image.fromarray((np.clip(v, 0, 1)*255+.5).astype("uint8")[::-1])
    if im.width != PX: im = im.resize((PX, PX), Image.LANCZOS)
    im.save(f"{OUT}/light-{k}.webp", quality=94, method=6); meta["range"][k] = R
if os.path.exists(f"{B}/probe.exr"):
    im = bpy.data.images.load(f"{B}/probe.exr"); w, h = im.size; a = np.empty(w*h*4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[::-1, :, :3]
    a = a.reshape(h//2, 2, w//2, 2, 3).mean((1, 3)); Image.fromarray((np.clip(a/16, 0, 1)**.25*255+.5).astype("uint8")).save(f"{OUT}/probe.webp", quality=92, method=6)
# window view, cut from the same sky that lights the room
im = bpy.data.images.load(f"{HERE}/textures/sky.hdr"); w, h = im.size; a = np.empty(w*h*4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[::-1, :, :3]
sys.path.insert(0, HERE); import render
c = int((.5+render.HDR_ROT/360*render.SKY_SIGN+.0)*w) % w; span = w*150//360; a = np.roll(a, w//2-c, 1)[int(h*.25):int(h*.78), w//2-span//2:w//2+span//2]
v = srgb(np.clip(a*render.HDR_GAIN/8, 0, 1)); Image.fromarray((v*255).astype("uint8")).resize((1536, 1536*a.shape[0]//a.shape[1])).save(f"{OUT}/outside.webp", quality=82, method=6)
mats = json.load(open(f"{B}/materials.json")); used = {m["tex"] for m in mats.values() if m["tex"]}
for t in used:
    for f, q in (("diff", 80), ("rough", 60)):
        p = f"{HERE}/textures/{t}/{f}.jpg"
        if os.path.exists(p) and not (f == "rough" and t not in ("floor", "oak", "worktop")): Image.open(p).resize((1024,)*2 if t in ("floor", "oak", "worktop") and f == "diff" else (512,)*2, Image.LANCZOS).save(f"{OUT}/{t}-{f}.webp", quality=q, method=6)
for g in glob.glob(f"{HERE}/models/*/*.gltf"):
    j = json.load(open(g))
    for m in j["materials"]:
        t = m.get("pbrMetallicRoughness", {}).get("baseColorTexture")
        if t is None: continue
        src = j["images"][j["textures"][t["index"]]["source"]]["uri"]; im = Image.open(os.path.join(os.path.dirname(g), src)); im.resize((512, 512), Image.LANCZOS).save(f"{OUT}/{m['name']}-diff.webp", quality=80, method=6); mats[m["name"]] = dict(color="#ffffff", rough=.7, metal=0, tex=m["name"], scale=1, cut=m.get("alphaMode", "OPAQUE") != "OPAQUE")
meta["materials"] = mats; meta["outside"] = 8; meta["exposure"] = render.EXPOSURE; json.dump(meta, open(f"{OUT}/room.json", "w"))
