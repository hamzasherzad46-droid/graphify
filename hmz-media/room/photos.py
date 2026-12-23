"""360 renders and the still picture -> public/room: python room/photos.py <pano dir> <still.jpg or ->"""
import sys, glob, os; from PIL import Image
src, still = sys.argv[1:3]; out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../public/room")
LIFT = .86  # print the renders slightly brighter, as a photographer would; the viewer does the same to baked light
lift = lambda im: im.point([round(255*(i/255)**LIFT) for i in range(256)]*3)
for p in glob.glob(src+"/*.png"):
    im = Image.open(p).convert("RGB"); im = lift(im); n = f"{out}/360-{os.path.basename(p)[:-4]}"
    im.save(n+".webp", quality=84, method=6); im.resize((3072, 1536), Image.LANCZOS).save(n+"-s.webp", quality=84, method=6)
if still != "-": lift(Image.open(still).convert("RGB")).save(f"{out}/still.webp", quality=84, method=6)
