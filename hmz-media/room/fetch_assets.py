"""Download the CC0 Poly Haven sources listed in CREDITS.md and prepare them for the room.
Writes textures/<material>/{diff,rough,nor}.jpg, textures/sky.hdr and models/<name>/."""
import json, os, subprocess, threading, concurrent.futures as cf
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__)); T = f"{HERE}/textures"; MD = f"{HERE}/models"; C = f"{HERE}/.cache"
UA = "Mozilla/5.0 website-build"
def curl(u, o=None):
    r = subprocess.run(["curl", "-sfL", "-m", "180", "-A", UA, u] + (["-o", o] if o else []), capture_output=True, check=True); return r.stdout
def files(n): return json.loads(curl(f"https://api.polyhaven.com/files/{n}"))
def pick(f, *names):
    for k in names:
        if k in f: return f[k]
_l = threading.Lock()
def tex(name, src, tint=None, rot=False, size=1024, contrast=1.0, rough_mul=1.0, gain=1.0):
    d = f"{T}/{name}"; os.makedirs(d, exist_ok=True); f = files(src)
    for out, keys in (("diff", ("Diffuse", "diff", "col_1", "col_01")), ("rough", ("Rough", "rough")), ("nor", ("nor_gl",))):
        m = pick(f, *keys)
        if not m: continue
        raw = f"{C}/{src}_{out}.jpg"
        with _l:
            if not os.path.exists(raw): curl(m["2k"]["jpg"]["url"], raw)
        im = Image.open(raw).convert("RGB")
        if out == "diff":
            a = np.asarray(im).astype(float)/255
            if tint:
                l = a.mean(2, keepdims=True); l = (l/l.mean())**contrast; t = np.array([int(tint[i:i+2], 16)/255 for i in (1, 3, 5)]); a = l*t
            im = Image.fromarray((np.clip(a*gain, 0, 1)*255).astype("uint8"))
        if out == "rough": im = Image.fromarray(np.clip(np.asarray(im).astype(float)*rough_mul, 0, 255).astype("uint8"))
        if rot and out != "nor": im = im.rotate(90, expand=True)
        if rot and out == "nor":
            a = np.asarray(im.rotate(90, expand=True)).copy(); r, g = a[..., 0].copy(), a[..., 1].copy(); a[..., 0] = 255-g; a[..., 1] = r; im = Image.fromarray(a)
        im.resize((size, size), Image.LANCZOS).save(f"{d}/{out}.jpg", quality=92)
def drawn():
    rng = np.random.default_rng(1)
    # brick-bond white tiles, 200 x 100 mm, 0.8 m repeat
    n = 1024; im = Image.new("RGB", (n, n), (188, 190, 189)); nm = Image.new("RGB", (n, n), (128, 128, 255)); d = ImageDraw.Draw(im); w, h = n//4, n//8; g = 2
    for r in range(8):
        for c in range(-1, 4):
            x = c*w+(w//2 if r % 2 else 0); v = int(233+rng.integers(-4, 5)); d.rounded_rectangle((x+g, r*h+g, x+w-g, r*h+h-g), 3, fill=(v, v+1, v))
            if x < 0: d.rounded_rectangle((x+n+g, r*h+g, x+n+w-g, r*h+h-g), 3, fill=(v, v+1, v))
    os.makedirs(f"{T}/tile", exist_ok=True); im.save(f"{T}/tile/diff.jpg", quality=93)
    def speck(name, base, amp, blur, extra=0):
        a = rng.normal(0, 1, (1024, 1024)); a = np.asarray(Image.fromarray((np.clip(a*40+128, 0, 255)).astype("uint8")).filter(ImageFilter.GaussianBlur(blur))).astype(float)-128
        a = a/a.std()*amp; b = np.array(base)[None, None]+a[..., None]*np.array([1, .95, .85]); 
        if extra:
            q = rng.random((1024, 1024)); q = np.asarray(Image.fromarray(((q > .985)*255).astype("uint8")).filter(ImageFilter.GaussianBlur(1.4))).astype(float)/255; b -= q[..., None]*extra
        os.makedirs(f"{T}/{name}", exist_ok=True); Image.fromarray(np.clip(b, 0, 255).astype("uint8")).save(f"{T}/{name}/diff.jpg", quality=92)
    speck("cork", (186, 146, 100), 9, 2.2, 150); speck("bathfloor", (138, 141, 143), 5, 1.2, 40)
def model(n):
    g = files(n)["gltf"]["1k"]["gltf"]; d = f"{MD}/{n}"; os.makedirs(d, exist_ok=True); curl(g["url"], f"{d}/{n}.gltf")
    for p, v in g["include"].items():
        q = os.path.normpath(f"{d}/{p}"); assert q.startswith(d); os.makedirs(os.path.dirname(q), exist_ok=True); curl(v["url"], q)
if __name__ == "__main__":
    for p in (T, MD, C): os.makedirs(p, exist_ok=True)
    jobs = [lambda: tex("floor", "laminate_floor_02", gain=1.12), lambda: tex("oak", "oak_veneer_01", rot=True, gain=1.12), lambda: tex("worktop", "laminate_floor", gain=1.1),
            lambda: tex("linen", "rough_linen", "#e4e2dd", size=512, contrast=1.3), lambda: tex("duvet", "rough_linen", "#dfe2e3", size=512, contrast=1.1), lambda: tex("cushion", "rough_linen", "#a82a22", size=512, contrast=1.6),
            lambda: tex("throw", "waffle_pique_cotton", "#3a5068", size=512, contrast=1.5), lambda: tex("chairfab", "poly_wool_herringbone", "#565b61", size=512, contrast=1.1), lambda: tex("denim", "poly_wool_herringbone", "#4b5a70", size=512),
            lambda: tex("rug", "curly_teddy_natural", "#96928a", size=1024, contrast=1.5), lambda: tex("blind", "rough_linen", "#c9cbca", size=512), drawn,
            lambda: curl(files("greenwich_park_03")["hdri"]["4k"]["hdr"]["url"], f"{T}/sky.hdr")]
    jobs += [lambda n=n: model(n) for n in ("pachira_aquatica_01", "potted_plant_04", "wicker_basket_01", "alarm_clock_01")]
    with cf.ThreadPoolExecutor(6) as e:
        for f in [e.submit(j) for j in jobs]: f.result()
