# HMZ Media

The company website. A light static site (Astro, no React) with a 3D example room that loads only when someone taps the plan.

```sh
npm install
npm run dev      # http://localhost:4321
npm test
npm run build    # writes dist/
```

Business details live in `src/site.ts`. Anything left as `null` shows on the page as a dashed gap.

## The room

Modelled in code at real scale and lit in Blender. `public/room/` holds the finished files, so none of this is needed to run the site.

```sh
pip install bpy pillow
cd room
python fetch_assets.py                     # CC0 textures and plants, see CREDITS.md
python bake.py 2048 48 /tmp/bake           # light for the view from above
python probe.py /tmp/bake/probe.exr 128    # reflections
sh publish.sh /tmp/bake
python pano.py /tmp/pano 5120 20           # 360 degree renders, one per standing spot
python render.py hero 1600 1200 72 /tmp    # still picture
python photos.py /tmp/pano /tmp/hero.jpg
```

`src/viewer/plan.ts` has the measurements used by the drawn plan and the walking spots. `room/studio.py` has the same measurements for the model. Change both together.
