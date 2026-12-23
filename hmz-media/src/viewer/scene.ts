import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { SPOTS, route } from "./plan";

/*
 * Draws the baked room. All light was worked out in Blender and stored in textures, so nothing here casts
 * shadows or lights anything: a phone only has to show pictures on surfaces.
 *
 * From above, surfaces use their baked light. Inside, they show 360 degree renders projected from the spots a
 * visitor can stand on: at a spot the picture is exact, and between two spots the pair are blended on the model.
 * Render-on-demand loop, camera easing and canvas sizing come from the Valley Living viewer.
 */
export type Mode = "plan" | "above" | "inside";
interface Pose { p: THREE.Vector3; yaw: number; pitch: number; fov: number }
interface RoomInfo { outside: number; range: Record<string, number>; exposure: number; materials: Record<string, { color: string; rough: number; metal: number; tex: string | null; scale: number; cut?: boolean }> }
const H = 2.4, EYE = 1.5, ROUGH_TEX = new Set(["floor", "oak", "worktop"]), TWO_SIDED = new Set(["linen", "pachira_aquatica_01_leaves", "potted_plant_04"]);
const ABOVE_AT = new THREE.Vector3(2.8, 0.55, 1.45), INSIDE_AT = new THREE.Vector3(5.2, 1.06, 1.62);
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const span = (t: number, a: number, b: number) => ease(THREE.MathUtils.clamp((t - a) / (b - a), 0, 1));

// Blender's "AgX - Medium High Contrast": contrast 1.2 about 0.4 in AgX log, before the curve.
const CURVE = /color = agxDefaultContrastApprox\(\s*color\s*\);/;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(CURVE, (m) => `color = clamp( ( color - 0.4 ) * 1.2 + 0.4, 0.0, 1.0 ); ${m}`);

const PHOTO = /* glsl */ `
varying vec3 vAt; uniform float uPhoto, uAB; uniform sampler2D mapA, mapB; uniform vec3 eyeA, eyeB;
vec3 photoFrom( sampler2D m, vec3 eye ) { vec3 d = normalize( vAt - eye ); return textureLod( m, vec2( 0.5 + atan( d.z, d.x ) / 6.28318531, acos( clamp( d.y, -1.0, 1.0 ) ) / 3.14159265 ), 0.0 ).rgb; }
vec3 photoAt() { vec3 a = photoFrom( mapA, eyeA ); return uAB > 0.0 ? mix( a, photoFrom( mapB, eyeB ), uAB ) : a; }
`;

const plain = (colour: string) => { const c = document.createElement("canvas"); c.width = c.height = 1; const g = c.getContext("2d")!; g.fillStyle = colour; g.fillRect(0, 0, 1, 1); return c; };

export class RoomScene {
  readonly canvas: HTMLCanvasElement;
  mode: Mode = "plan";
  private r: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(30, 1, 0.05, 120);
  private raf = 0; private dirty = true; private dead = false;
  private anim: { t0: number; dur: number; step: (t: number) => void; done: () => void } | null = null;
  private uni = { walls: { value: 0 }, furn: { value: 0 }, mix: { value: 0 }, fill: { value: 1 }, photo: { value: 0 }, ab: { value: 0 }, mapA: { value: null as THREE.Texture | null }, mapB: { value: null as THREE.Texture | null }, eyeA: { value: new THREE.Vector3() }, eyeB: { value: new THREE.Vector3() } };
  private glass: THREE.Material[] = [];
  private late: { o: THREE.Object3D; u: { value: number } }[] = [];
  private heads: { o: THREE.Object3D; y: number }[] = [];
  private info!: RoomInfo;
  private lids: THREE.Object3D[] = [];
  private outside!: THREE.Mesh; private rings = new THREE.Group();
  private photos = new Map<string, Promise<THREE.Texture>>(); private spot = "enter";
  private yaw = 0; private pitch = 0; private orbit = { a: 0, e: 1.1 };
  private keys = new Set<string>();
  private ro: ResizeObserver;
  private still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** Phones, and graphics chips that cannot hold the full picture, get the smaller set. */
  private small = false;
  onMode: (m: Mode) => void = () => {};

  constructor(private box: HTMLElement, private base = "/room/") {
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.r.toneMapping = THREE.AgXToneMapping;
    this.r.setClearColor(0, 0);
    this.r.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.canvas = this.r.domElement;
    this.small = Math.max(screen.width, screen.height) < 1000 || this.r.capabilities.maxTextureSize < 5120;
    this.cam.rotation.order = "YXZ";
    box.append(this.canvas);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(box);
    this.resize(); this.listen();
  }

  async load(progress: (k: number) => void) {
    const info: RoomInfo = await (await fetch(this.base + "room.json")).json();
    this.info = info;
    const mgr = new THREE.LoadingManager();
    mgr.onProgress = (_u, n, total) => progress(n / Math.max(total, 24));
    const tl = new THREE.TextureLoader(mgr), cache = new Map<string, THREE.Texture>(), waits: Promise<unknown>[] = [];
    const tex = (f: string, srgb = true, repeat = true) => {
      if (!cache.has(f)) {
        // a lost surface picture leaves that surface plain; only the light maps are essential
        const p = tl.loadAsync(this.base + f + ".webp").catch((e) => { if (f.startsWith("light-")) throw e; return { image: plain(srgb ? "#b5aea4" : "#999") }; });
        const t = new THREE.Texture(); cache.set(f, t);
        t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = Math.min(8, this.r.capabilities.getMaxAnisotropy());
        if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
        waits.push(p.then((x) => { t.image = x.image as HTMLImageElement; t.needsUpdate = true; }));
      }
      return cache.get(f)!;
    };
    const lights: Record<string, THREE.Texture> = {};
    for (const k of ["shell", "stuff"]) { lights[k] = tex("light-" + k, true, false).clone(); lights[k].channel = 1; }
    const gl = new GLTFLoader(mgr).setMeshoptDecoder(MeshoptDecoder);
    const [g, env, sky] = await Promise.all([gl.loadAsync(this.base + "room.glb"), tl.loadAsync(this.base + "probe.webp").catch(() => null), tl.loadAsync(this.base + "outside.webp"), this.photo("enter")]);
    if (env) this.reflections(env.image as HTMLImageElement);
    this.r.toneMappingExposure = 2 ** info.exposure;
    g.scene.updateMatrixWorld(true);
    const swap: THREE.Mesh[] = [];
    g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) swap.push(o as THREE.Mesh); });
    for (const m of swap) {
      let q: THREE.Object3D = m; while (q.parent && !q.name.includes("__")) q = q.parent;
      const [kind, group] = q.name.split("__"), name = (m.material as THREE.Material).name.replace(/\.\d+$/, ""), spec = info.materials[name];
      m.material = this.material(name, kind, group, spec, info, tex, lights[kind], m.matrixWorld.elements);
      if (group === "furn") this.late.push({ o: m, u: this.uni.furn }); else if (group === "fit" || group === "glass") this.late.push({ o: m, u: this.uni.walls });
      if (group === "headwin") this.heads.push({ o: m, y: 2.2 });
      if (group === "headdoor") this.heads.push({ o: m, y: 2.03 });
      if (group === "ceiling" && name !== "ceiling") this.lids.push(m);
      if (group === "glass") m.renderOrder = 2;
    }
    this.scene.add(g.scene);
    this.window(sky); this.markers(); await this.face("enter");
    await Promise.all(waits);
    for (const k of ["shell", "stuff"]) { lights[k].image = cache.get("light-" + k)!.image; lights[k].needsUpdate = true; }
    this.r.compile(this.scene, this.cam);
    progress(1);
  }

  private photo(name: string) {
    if (!this.photos.has(name)) this.photos.set(name, new THREE.TextureLoader().loadAsync(`${this.base}360-${name}${this.small ? "-s" : ""}.webp`).then((t) => {
      t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; return t;
    }));
    return this.photos.get(name)!;
  }
  /** Shows one spot's picture, and quietly fetches the rest. */
  private async face(name: string) {
    const u = this.uni, t = await this.photo(name), old = u.mapA.value; this.spot = name;
    u.mapA.value = u.mapB.value = t; u.ab.value = 0; u.eyeA.value.set(SPOTS[name][0], EYE, SPOTS[name][1]); u.eyeB.value.copy(u.eyeA.value);
    if (old && old !== t) old.dispose(); // frees graphics memory; it uploads again if they walk back
    this.rings.children.forEach((c) => (c.visible = c.name !== name)); this.dirty = true;
  }
  private markers() {
    for (const [n, [x, y]] of Object.entries(SPOTS)) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.105, 0.13, 48), new THREE.MeshBasicMaterial({ color: "#0b0b0b", transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.02, y); m.name = n; m.renderOrder = 3; this.rings.add(m);
    }
    this.scene.add(this.rings);
  }

  private material(name: string, kind: string, group: string, s: RoomInfo["materials"][string] | undefined, info: RoomInfo, tex: (f: string, srgb?: boolean, repeat?: boolean) => THREE.Texture, light: THREE.Texture | undefined, e: number[]) {
    if (name === "glass") {
      const m = new THREE.MeshStandardMaterial({ color: "#000", roughness: 0.02, transparent: true, opacity: 0.05, depthWrite: false });
      this.glass.push(m); return this.patch(m, "plain", "walls", e);
    }
    if (name === "cap") return this.patch(new THREE.MeshBasicMaterial({ color: "#000" }), "plain", "cut", e, true);
    if (name === "lamp") return this.patch(new THREE.MeshBasicMaterial({ color: "#fff" }), "plain", "none", e);
    const m = new THREE.MeshStandardMaterial({ color: s?.color ?? "#ccc", roughness: s?.rough ?? 0.7, metalness: s?.metal ?? 0 });
    if (s?.tex) {
      m.map = tex(s.tex + "-diff"); m.color.set("#fff");
      if (ROUGH_TEX.has(s.tex)) { m.roughnessMap = tex(s.tex + "-rough", false); m.roughness = 1; }
      if (s.cut) { m.alphaTest = 0.5; }
    }
    if (TWO_SIDED.has(name)) m.side = THREE.DoubleSide;
    if (light) { m.lightMap = light; m.lightMapIntensity = info.range[kind] * Math.PI; }
    return this.patch(m, kind, group === "walls" || group.startsWith("head") ? "cut" : group === "fit" ? "walls" : group === "furn" ? "furn" : "none", e);
  }

  /** Adds baked light, and the uniforms that raise the room from its plan. */
  private patch<T extends THREE.Material>(m: T, kind: string, rise: "cut" | "walls" | "furn" | "none", e: number[], cap = false) {
    const sy = e[5].toFixed(8), oy = e[13].toFixed(8), vert = kind === "vert";
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uRise = rise === "furn" ? this.uni.furn : this.uni.walls; sh.uniforms.uMix = this.uni.mix; sh.uniforms.uFill = this.uni.fill;
      const u = this.uni; Object.assign(sh.uniforms, { uPhoto: u.photo, uAB: u.ab, mapA: u.mapA, mapB: u.mapB, eyeA: u.eyeA, eyeB: u.eyeB });
      const move = { cut: `transformed.y = min(transformed.y, (uRise * ${H.toFixed(1)} - (${oy})) / ${sy});`, walls: `transformed.y = ((transformed.y * ${sy} + (${oy})) * uRise - (${oy})) / ${sy};`, furn: "", none: "" };
      move.furn = move.walls;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt; uniform float uRise;${vert ? "attribute vec3 _light; varying vec3 vBaked;" : ""}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>\n${move[rise]}${vert ? "vBaked = _light;" : ""}vAt = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      const baked = m instanceof THREE.MeshStandardMaterial ? `
#if defined( RE_IndirectDiffuse )
  #ifdef USE_LIGHTMAP
    vec3 baked = texture2D( lightMap, vLightMapUv ).rgb * lightMapIntensity;
  #else
    vec3 baked = ${vert ? "vBaked * PI" : "vec3( 1.0 )"};
  #endif
  irradiance += max( baked, vec3( uFill ) );
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  // reflections fade where little light reaches
  radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * max( metalnessFactor, clamp( dot( baked, vec3( 0.33 ) ) * 1.6, 0.0, 1.0 ) );
#endif` : "";
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\n${PHOTO}uniform float uMix, uFill;${vert ? "varying vec3 vBaked;" : ""}`)
        .replace("#include <lights_fragment_maps>", baked)
        .replace("#include <colorspace_fragment>", "#include <colorspace_fragment>\n" + (cap ? "" : "gl_FragColor.rgb = pow( gl_FragColor.rgb, vec3( 0.94 ) ); gl_FragColor.rgb = mix( vec3( 1.0 ), gl_FragColor.rgb, uMix );") + (cap ? "" : "\nif (uPhoto > 0.0) gl_FragColor.rgb = mix( gl_FragColor.rgb, photoAt(), uPhoto );"));
    };
    m.customProgramCacheKey = () => [kind, rise, sy, oy, cap].join();
    return m;
  }

  private reflections(img: HTMLImageElement) {
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(img, 0, 0);
    const s = x.getImageData(0, 0, c.width, c.height).data, f = new Float32Array(s.length);
    // stored as the fourth root of (value / 16); rows flipped for three
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) for (let k = 0; k < 4; k++)
      f[((c.height - 1 - j) * c.width + i) * 4 + k] = k === 3 ? 1 : 16 * (s[(j * c.width + i) * 4 + k] / 255) ** 4;
    const t = new THREE.DataTexture(f, c.width, c.height, THREE.RGBAFormat, THREE.FloatType);
    t.mapping = THREE.EquirectangularReflectionMapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    const p = new THREE.PMREMGenerator(this.r); this.scene.environment = p.fromEquirectangular(t).texture; p.dispose(); t.dispose();
    this.scene.environmentRotation.set(0, 0, 0);
  }

  /** The park outside: a slice of the sky photo that lit the room, 150 degrees wide. */
  private window(t: THREE.Texture) {
    t.colorSpace = THREE.SRGBColorSpace;
    const w = THREE.MathUtils.degToRad(150), g = new THREE.SphereGeometry(60, 48, 24, Math.PI - w / 2, w, Math.PI * 0.25, Math.PI * 0.53);
    const m = this.patch(new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide, depthWrite: false }), "plain", "none", [0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]); m.color.setScalar(this.info.outside);
    this.outside = new THREE.Mesh(g, m); this.outside.renderOrder = -1; this.scene.add(this.outside);
  }

  // ── Camera ─────────────────────────────────────────────────────────────
  private wide(deg: number) {
    const a = this.cam.aspect, v = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(deg / 2)) / a);
    return THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(v), 48, 78);
  }
  private look(p: THREE.Vector3, t: THREE.Vector3, fov: number): Pose {
    const d = t.clone().sub(p); return { p, yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)), fov };
  }
  /** Looking straight down, lined up with the drawn plan: px per metre and the plan point at the centre of the box. */
  flat(px: number, cx: number, cy: number): Pose {
    const fov = 24; return { p: new THREE.Vector3(cx, this.box.clientHeight / px / 2 / Math.tan(THREE.MathUtils.degToRad(fov / 2)), cy), yaw: 0, pitch: -Math.PI / 2, fov };
  }
  private abovePose(): Pose {
    const { a, e } = this.orbit, fov = 30, t = ABOVE_AT, k = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const d = Math.max(3.75 / (k * this.cam.aspect), 2.85 / k) + 1.1;
    return this.look(new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(d).add(t), t, fov);
  }
  private insidePose(): Pose { return this.look(new THREE.Vector3(SPOTS.enter[0], EYE, SPOTS.enter[1]), INSIDE_AT, this.wide(76)); }
  private set(q: Pose) { this.cam.position.copy(q.p); this.yaw = q.yaw; this.pitch = q.pitch; this.cam.fov = q.fov; this.aim(); }
  private aim() { this.cam.rotation.set(this.pitch, this.yaw, 0); this.cam.updateProjectionMatrix(); this.dirty = true; }
  private get pose(): Pose { return { p: this.cam.position.clone(), yaw: this.yaw, pitch: this.pitch, fov: this.cam.fov }; }
  private between(a: Pose, b: Pose, k: number, via?: THREE.Vector3): Pose {
    let dy = (b.yaw - a.yaw) % (2 * Math.PI); if (dy > Math.PI) dy -= 2 * Math.PI; if (dy < -Math.PI) dy += 2 * Math.PI;
    const p = a.p.clone().lerp(b.p, k);
    if (via) { const u = 1 - k; p.copy(a.p).multiplyScalar(u * u).addScaledVector(via, 2 * u * k).addScaledVector(b.p, k * k); }
    return { p, yaw: a.yaw + dy * k, pitch: a.pitch + (b.pitch - a.pitch) * k, fov: a.fov + (b.fov - a.fov) * k };
  }
  /** Down through the open top of the room (k 0 to 1), always looking at it. */
  private swoop(a: Pose, b: Pose, k: number): Pose {
    const u = 1 - k, via = new THREE.Vector3(0.9, a.p.y * 0.5, 3.1), p = a.p.clone().multiplyScalar(u * u).addScaledVector(via, 2 * u * k).addScaledVector(b.p, k * k);
    return this.look(p, ABOVE_AT.clone().lerp(INSIDE_AT, k), a.fov + (b.fov - a.fov) * k);
  }
  private play(ms: number, step: (t: number) => void) {
    this.anim?.done();
    return new Promise<void>((done) => {
      if (this.still) { step(1); this.dirty = true; return done(); }
      this.anim = { t0: performance.now(), dur: ms, step, done };
    });
  }
  private go(m: Mode) { this.mode = m; this.onMode(m); }

  /** The moment: plan, walls up, furniture in, then down to eye level. */
  async rise(flat: Pose) {
    this.set(flat); this.orbit.a = 0;
    const up = this.abovePose(), inn = this.insidePose();
    this.go("inside");
    await this.play(5200, (t) => {
      this.uni.walls.value = span(t, 0.03, 0.36); this.uni.furn.value = span(t, 0.2, 0.46); this.uni.mix.value = span(t, 0.12, 0.42);
      if (t < 0.52) this.set(this.between(flat, up, span(t, 0.02, 0.5)));
      else this.set(this.swoop(up, inn, span(t, 0.52, 1)));
      this.uni.photo.value = span(t, 0.84, 1);
    });
    for (const n of Object.keys(SPOTS)) void this.photo(n).catch(() => {});
  }
  async above() {
    const a = this.pose, b = this.abovePose(); this.go("above");
    const via = new THREE.Vector3(a.p.x, b.p.y * 0.6, 3.2);
    await this.play(1600, (t) => { this.set(this.between(a, b, ease(t), via)); this.uni.photo.value = 1 - span(t, 0, 0.25); });
  }
  async inside() {
    await this.face("enter"); const a = this.pose, b = this.insidePose(); this.go("inside");
    await this.play(1800, (t) => { this.set(this.swoop(a, b, ease(t))); this.uni.photo.value = span(t, 0.75, 1); });
  }
  async lower(flat: Pose) {
    const a = this.pose; this.go("plan");
    await this.play(1500, (t) => { this.set(this.between(a, flat, ease(t))); this.uni.furn.value = 1 - span(t, 0.3, 0.8); this.uni.walls.value = 1 - span(t, 0.4, 1); this.uni.mix.value = 1 - span(t, 0.4, 0.95); this.uni.photo.value = Math.min(this.uni.photo.value, 1 - span(t, 0, 0.25)); });
  }
  /** Walks to another spot, following the clear floor between them. */
  async walk(name: string) {
    if (name === this.spot || this.anim) return;
    const to = SPOTS[name], u = this.uni, next = await this.photo(name).catch(() => null); if (!next || this.anim) return;
    u.mapB.value = next; u.eyeB.value.set(to[0], EYE, to[1]);
    const pts = [...route([this.cam.position.x, this.cam.position.z], to), to], seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])), total = seg.reduce((n, v) => n + v, 0);
    await this.play(Math.max(700, total * 650), (t) => {
      let d = (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2) * total, i = 0;
      while (i < seg.length - 1 && d > seg[i]) d -= seg[i++];
      const k = Math.min(1, d / (seg[i] || 1)); this.cam.position.set(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, EYE, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k);
      u.ab.value = span(t, 0.2, 0.8); this.dirty = true;
    });
    await this.face(name);
  }
  /** The spot that best matches a direction (radians) from here, or none. */
  private toward(yaw: number, reach = Infinity) {
    let best = "", score = 0.45;
    for (const [n, [x, y]] of Object.entries(SPOTS)) {
      if (n === this.spot) continue;
      const dx = x - this.cam.position.x, dz = y - this.cam.position.z, d = Math.hypot(dx, dz), c = Math.cos(Math.atan2(-dx, -dz) - yaw) - 0.06 * d - (d > reach + 1.2 ? 0.3 : 0);
      if (c > score) { score = c; best = n; }
    }
    return best;
  }
  /** Fixed viewpoints, for the still pictures and tests. */
  jump(p: [number, number, number], t: [number, number, number], fov: number, photo = 0) {
    this.uni.photo.value = photo;
    this.anim?.done(); this.anim = null; this.uni.walls.value = this.uni.furn.value = this.uni.mix.value = 1; this.set(this.look(new THREE.Vector3(...p), new THREE.Vector3(...t), fov)); this.go("inside");
  }

  // ── Input ──────────────────────────────────────────────────────────────
  private listen() {
    const c = this.canvas; let last: { x: number; y: number } | null = null, moved = 0;
    c.addEventListener("pointerdown", (e) => { if (this.mode === "plan") return; last = { x: e.clientX, y: e.clientY }; moved = 0; c.setPointerCapture(e.pointerId); });
    c.addEventListener("pointermove", (e) => {
      if (!last) return;
      const dx = e.clientX - last.x, dy = e.clientY - last.y; moved += Math.abs(dx) + Math.abs(dy); last = { x: e.clientX, y: e.clientY };
      if (moved > 6) this.turn(dx, dy);
    });
    const up = (e: PointerEvent) => {
      if (last && moved <= 6 && e.type === "pointerup" && this.mode === "inside" && !this.anim) this.tap(e);
      last = null;
    };
    c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
    c.tabIndex = 0;
    c.addEventListener("keydown", (e) => { if (e.key.startsWith("Arrow") && this.mode !== "plan") { e.preventDefault(); this.keys.add(e.key); this.dirty = true; } });
    c.addEventListener("keyup", (e) => this.keys.delete(e.key));
    c.addEventListener("blur", () => this.keys.clear());
    document.addEventListener("visibilitychange", this.wake);
    this.raf = requestAnimationFrame(this.loop);
  }
  private wake = () => { this.dirty = true; };
  private turn(dx: number, dy: number) {
    if (this.anim) return;
    if (this.mode === "above") { this.orbit.a -= dx * 0.006; this.orbit.e = THREE.MathUtils.clamp(this.orbit.e + dy * 0.004, 0.6, 1.35); this.set(this.abovePose()); return; }
    const k = THREE.MathUtils.degToRad(this.cam.fov) / this.box.clientHeight;
    this.yaw += dx * k; this.pitch = THREE.MathUtils.clamp(this.pitch + dy * k, -1.1, 0.8); this.aim();
  }
  private tap(e: PointerEvent) {
    const b = this.canvas.getBoundingClientRect(), v = new THREE.Vector3(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2, 0.5).unproject(this.cam).sub(this.cam.position).normalize();
    const t = v.y < -0.02 ? Math.min(6, -this.cam.position.y / v.y) : 6, x = this.cam.position.x + v.x * t, z = this.cam.position.z + v.z * t;
    const near = Object.entries(SPOTS).find(([n, [a, b]]) => n !== this.spot && Math.hypot(a - x, b - z) < 0.45);
    const go = near?.[0] || this.toward(Math.atan2(-v.x, -v.z), t * Math.hypot(v.x, v.z)); if (go) void this.walk(go);
  }
  private step(dt: number) {
    if (!this.keys.size || this.anim) return;
    const s = (this.keys.has("ArrowRight") ? 1 : 0) - (this.keys.has("ArrowLeft") ? 1 : 0), f = (this.keys.has("ArrowUp") ? 1 : 0) - (this.keys.has("ArrowDown") ? 1 : 0);
    if (this.mode === "above") { this.orbit.a += s * dt; this.orbit.e = THREE.MathUtils.clamp(this.orbit.e + f * dt * 0.6, 0.6, 1.35); this.set(this.abovePose()); return; }
    if (f) { this.keys.delete("ArrowUp"); this.keys.delete("ArrowDown"); const go = this.toward(this.yaw + (f < 0 ? Math.PI : 0)); if (go) void this.walk(go); }
    if (s) { this.yaw -= s * dt * 1.4; this.aim(); }
  }

  private last = 0;
  private loop = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    if (this.anim) { const a = this.anim, t = Math.min(1, Math.max(0, (now - a.t0) / a.dur)); a.step(t); if (t >= 1 && this.anim === a) { this.anim = null; a.done(); } }
    this.step(dt);
    if (this.dirty) { this.dirty = false; this.draw(); }
  };
  draw() {
    if (!this.outside) return;
    const h = this.uni.walls.value * H, inside = this.cam.position.y < H;
    for (const x of this.heads) x.o.visible = h > x.y;
    for (const x of this.late) x.o.visible = x.u.value > 0.004;
    for (const o of this.lids) o.visible = inside;
    this.uni.fill.value = 0.5 * THREE.MathUtils.smoothstep(this.cam.position.y, H, 4.5);
    this.outside.visible = inside; this.outside.position.copy(this.cam.position);
    for (const m of this.glass) (m as THREE.MeshStandardMaterial).opacity = 0.05 * (1 - this.uni.photo.value);
    this.rings.visible = inside && this.uni.photo.value > 0.5;
    for (const c of this.rings.children) ((c as THREE.Mesh).material as THREE.Material).opacity = 0.6 * this.uni.photo.value;
    this.r.render(this.scene, this.cam);
  }
  resize() {
    const w = this.box.clientWidth, h = this.box.clientHeight; if (!w || !h) return;
    this.r.setSize(w, h, false); this.cam.aspect = w / h;
    if (!this.anim) { if (this.mode === "above") this.set(this.abovePose()); if (this.mode === "inside") this.cam.fov = this.wide(76); }
    this.cam.updateProjectionMatrix(); this.dirty = true; if (this.outside) this.draw();
  }
  dispose() {
    this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); document.removeEventListener("visibilitychange", this.wake);
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); }); this.r.dispose(); this.canvas.remove();
  }
}
