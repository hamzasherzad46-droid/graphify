import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { FloorPlan, PlanRoom } from "@/features/marketplace/types";
import { WALLS, footprint, type FloorFinish, type PlacedItem, type WallFinish } from "./catalogue";
import { buildFurniture, furnitureKey } from "./furniture";
import { planBounds } from "./layouts";
import { collectSegments, connects, isOpenPlan } from "./geometry";

const WALL_H = 2.7;
const CUT_H = 1.05;
const T_INT = 0.1;
const T_EXT = 0.22;

type ViewMode = "overview" | "room" | "eye";

interface Opening {
  a: number;
  b: number;
  sill: number;
  head: number;
  glass: boolean;
}

export interface SceneCallbacks {
  onSelect: (id: string | null) => void;
  onMove: (id: string, x: number, z: number) => void;
  onRoomFocus?: (roomId: string | null) => void;
}

export class PropertyScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private shell = new THREE.Group();
  private furnitureGroup = new THREE.Group();
  private selection: THREE.LineLoop;
  private objects = new Map<string, { group: THREE.Group; key: string }>();
  private items: PlacedItem[] = [];
  private plan: FloorPlan | null = null;
  private offset = new THREE.Vector2();
  private dirty = true;
  private raf = 0;
  private resizeObs: ResizeObserver;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private dragging: { id: string; dx: number; dz: number; moved: boolean } | null = null;
  private downAt: { x: number; y: number } | null = null;
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private tween: { from: [THREE.Vector3, THREE.Vector3]; to: [THREE.Vector3, THREE.Vector3]; t0: number; dur: number } | null = null;
  private selectedId: string | null = null;
  private mode: ViewMode = "overview";
  private cutaway = false;
  private floorFinish: FloorFinish = "oak";
  private wallFinish: WallFinish = "white";
  private disposed = false;

  constructor(private container: HTMLElement, private cb: SceneCallbacks) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color("#e8e5dc");
    this.scene.fog = new THREE.Fog("#e8e5dc", 40, 90);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener("change", () => (this.dirty = true));
    this.controls.addEventListener("start", () => (this.tween = null));

    // Light: soft sky fill plus a low sun for long, architectural shadows.
    this.scene.add(new THREE.HemisphereLight("#f6f3ea", "#7d7a70", 0.9));
    const sun = new THREE.DirectionalLight("#fff4e2", 2.2);
    sun.position.set(-8, 14, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 4;
    this.scene.add(sun);
    this.scene.add(sun.target);
    (this as unknown as { sun: THREE.DirectionalLight }).sun = sun;

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: "#dedad0", roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.scene.add(this.shell, this.furnitureGroup);

    const selGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
    this.selection = new THREE.LineLoop(selGeo, new THREE.LineBasicMaterial({ color: "#303438" }));
    this.selection.visible = false;
    this.scene.add(this.selection);

    const el = this.renderer.domElement;
    container.addEventListener("pointerdown", this.onPointerDown, { capture: true });
    el.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    this.loop();
  }

  // ── Public API ──────────────────────────────────────────────────────

  setPlan(plan: FloorPlan) {
    this.plan = plan;
    const b = planBounds(plan);
    this.offset.set(b.w / 2, b.d / 2);
    const sun = (this as unknown as { sun: THREE.DirectionalLight }).sun;
    const r = Math.max(b.w, b.d) * 0.8 + 2;
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 60 });
    sun.shadow.camera.updateProjectionMatrix();
    this.buildShell();
    this.overview(false);
  }

  setFinishes(floor: FloorFinish, wall: WallFinish) {
    if (floor === this.floorFinish && wall === this.wallFinish) return;
    this.floorFinish = floor;
    this.wallFinish = wall;
    this.buildShell();
  }

  setCutaway(on: boolean) {
    if (on === this.cutaway) return;
    this.cutaway = on;
    this.buildShell();
  }

  setItems(items: PlacedItem[]) {
    this.items = items;
    const seen = new Set<string>();
    for (const it of items) {
      seen.add(it.id);
      const key = furnitureKey(it);
      let entry = this.objects.get(it.id);
      if (!entry || entry.key !== key) {
        if (entry) this.disposeGroup(entry.group);
        const group = buildFurniture(it);
        this.furnitureGroup.add(group);
        entry = { group, key };
        this.objects.set(it.id, entry);
      }
      if (!(this.dragging && this.dragging.id === it.id)) {
        entry.group.position.set(it.x - this.offset.x, 0, it.z - this.offset.y);
        entry.group.rotation.y = THREE.MathUtils.degToRad(it.rot);
      }
    }
    for (const [id, entry] of this.objects) {
      if (!seen.has(id)) {
        this.disposeGroup(entry.group);
        this.objects.delete(id);
      }
    }
    this.updateSelection();
    this.dirty = true;
  }

  select(id: string | null) {
    this.selectedId = id;
    this.updateSelection();
  }

  overview(animate = true) {
    if (!this.plan) return;
    this.mode = "overview";
    this.configureControls();
    const b = planBounds(this.plan);
    const span = Math.max(b.w, b.d);
    const target = new THREE.Vector3(0, 0, 0);
    // Narrow (phone) canvases need more distance to fit the full width of the plan.
    const fit = Math.max(1, 1.22 / this.camera.aspect);
    const pos = new THREE.Vector3(span * 0.42, span * 1.25 + 4, span * 0.95 + 3).multiplyScalar(fit);
    this.moveCamera(pos, target, animate);
    this.cb.onRoomFocus?.(null);
  }

  focusRoom(room: PlanRoom, eyeLevel = false) {
    const cx = room.x + room.w / 2 - this.offset.x;
    const cz = room.y + room.h / 2 - this.offset.y;
    if (eyeLevel) {
      this.mode = "eye";
      this.configureControls();
      // Stand near the southern edge of the room looking north-west across it.
      const pos = new THREE.Vector3(cx + room.w * 0.28, 1.6, cz + room.h * 0.36);
      const target = new THREE.Vector3(cx - room.w * 0.1, 1.35, cz - room.h * 0.25);
      this.moveCamera(pos, target, true);
    } else {
      this.mode = "room";
      this.configureControls();
      const span = Math.max(room.w, room.h);
      const pos = new THREE.Vector3(cx + span * 0.5, span * 1.1 + 2.2, cz + span * 0.9 + 1.2);
      this.moveCamera(pos, new THREE.Vector3(cx, 0.4, cz), true);
    }
    this.cb.onRoomFocus?.(room.id);
  }

  zoom(factor: number) {
    if (this.mode === "eye") {
      this.camera.fov = THREE.MathUtils.clamp(this.camera.fov * factor, 22, 75);
      this.camera.updateProjectionMatrix();
    } else {
      const dir = this.camera.position.clone().sub(this.controls.target);
      const len = THREE.MathUtils.clamp(dir.length() * factor, this.controls.minDistance, this.controls.maxDistance);
      this.camera.position.copy(this.controls.target).add(dir.setLength(len));
    }
    this.dirty = true;
  }

  rotate(deg: number) {
    const target = this.controls.target;
    const offset = this.camera.position.clone().sub(target);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg));
    this.moveCamera(target.clone().add(offset), target.clone(), true);
  }

  /** Plan coordinates of the point at the centre of the view, for placing new items. */
  viewCentre(): { x: number; z: number } {
    const t = this.controls.target;
    if (this.mode === "eye") {
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      const p = this.camera.position.clone().add(dir.setY(0).normalize().multiplyScalar(1.8));
      return { x: p.x + this.offset.x, z: p.z + this.offset.y };
    }
    return { x: t.x + this.offset.x, z: t.z + this.offset.y };
  }

  snapshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL("image/png");
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.container.removeEventListener("pointerdown", this.onPointerDown, { capture: true });
    this.renderer.domElement.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    this.controls.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ── Internals ───────────────────────────────────────────────────────

  private configureControls() {
    const c = this.controls;
    if (this.mode === "eye") {
      c.enableZoom = false;
      c.enablePan = false;
      c.minDistance = 0.01;
      c.maxDistance = 100;
      c.rotateSpeed = -0.35;
      c.maxPolarAngle = Math.PI * 0.75;
      c.minPolarAngle = Math.PI * 0.25;
    } else {
      this.camera.fov = 38;
      this.camera.updateProjectionMatrix();
      c.enableZoom = true;
      c.enablePan = true;
      c.rotateSpeed = 0.7;
      c.minDistance = 2.5;
      c.maxDistance = 70;
      c.minPolarAngle = 0;
      c.maxPolarAngle = Math.PI * 0.47;
    }
  }

  private moveCamera(pos: THREE.Vector3, target: THREE.Vector3, animate: boolean) {
    if (this.mode === "eye") {
      // Orbit about a point just in front of the eye, which reads as looking around.
      const dir = target.clone().sub(pos).normalize();
      target = pos.clone().add(dir.multiplyScalar(0.05));
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
    }
    if (!animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
      this.dirty = true;
      return;
    }
    this.tween = { from: [this.camera.position.clone(), this.controls.target.clone()], to: [pos, target], t0: performance.now(), dur: 900 };
  }

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (this.tween) {
      const k = Math.min(1, (performance.now() - this.tween.t0) / this.tween.dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.camera.position.lerpVectors(this.tween.from[0], this.tween.to[0], e);
      this.controls.target.lerpVectors(this.tween.from[1], this.tween.to[1], e);
      if (k >= 1) this.tween = null;
      this.dirty = true;
    }
    if (this.controls.update()) this.dirty = true;
    if (this.dirty) {
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
    }
  };

  private resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  private setPointer(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  private hitFurniture(): string | null {
    const hits = this.raycaster.intersectObjects(this.furnitureGroup.children, true);
    return (hits[0]?.object.userData.itemId as string | undefined) ?? null;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.target !== this.renderer.domElement || e.button > 0) return;
    this.downAt = { x: e.clientX, y: e.clientY };
    this.setPointer(e);
    const id = this.hitFurniture();
    if (!id) return;
    const entry = this.objects.get(id);
    const hit = new THREE.Vector3();
    if (!entry || !this.raycaster.ray.intersectPlane(this.floorPlane, hit)) return;
    // Take the gesture away from the orbit controls while an item is held.
    this.controls.enabled = false;
    this.dragging = { id, dx: entry.group.position.x - hit.x, dz: entry.group.position.z - hit.z, moved: false };
    this.selectedId = id;
    this.cb.onSelect(id);
    this.updateSelection();
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.renderer.domElement.style.cursor = "grabbing";
  };

  private onPointerMove = (e: PointerEvent) => {
    this.setPointer(e);
    if (!this.dragging) {
      if (e.pointerType === "mouse") this.renderer.domElement.style.cursor = this.hitFurniture() ? "grab" : "";
      return;
    }
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.floorPlane, hit)) return;
    const entry = this.objects.get(this.dragging.id);
    const item = this.items.find((i) => i.id === this.dragging!.id);
    if (!entry || !item || !this.plan) return;
    const fp = footprint(item);
    const b = planBounds(this.plan);
    const snap = (v: number) => Math.round(v * 20) / 20;
    const px = THREE.MathUtils.clamp(snap(hit.x + this.dragging.dx + this.offset.x), fp.w / 2 + 0.05, b.w - fp.w / 2 - 0.05);
    const pz = THREE.MathUtils.clamp(snap(hit.z + this.dragging.dz + this.offset.y), fp.d / 2 + 0.05, b.d - fp.d / 2 - 0.05);
    entry.group.position.set(px - this.offset.x, 0, pz - this.offset.y);
    this.dragging.moved = true;
    this.updateSelection();
    this.dirty = true;
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.dragging) {
      const { id, moved } = this.dragging;
      const entry = this.objects.get(id);
      this.dragging = null;
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = "";
      if (moved && entry) this.cb.onMove(id, round2(entry.group.position.x + this.offset.x), round2(entry.group.position.z + this.offset.y));
      return;
    }
    // A click (not a drag) on empty space clears the selection.
    if (this.downAt && Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) < 4 && e.target === this.renderer.domElement) {
      this.setPointer(e);
      const id = this.hitFurniture();
      this.selectedId = id;
      this.cb.onSelect(id);
      this.updateSelection();
    }
    this.downAt = null;
  };

  private updateSelection() {
    const item = this.items.find((i) => i.id === this.selectedId);
    const entry = item && this.objects.get(item.id);
    if (!item || !entry) {
      this.selection.visible = false;
      this.dirty = true;
      return;
    }
    const fp = footprint(item);
    const p = entry.group.position;
    const pad = 0.08;
    const w = fp.w / 2 + pad;
    const d = fp.d / 2 + pad;
    const pts = [
      new THREE.Vector3(p.x - w, 0.015, p.z - d),
      new THREE.Vector3(p.x + w, 0.015, p.z - d),
      new THREE.Vector3(p.x + w, 0.015, p.z + d),
      new THREE.Vector3(p.x - w, 0.015, p.z + d),
    ];
    this.selection.geometry.setFromPoints(pts);
    this.selection.visible = true;
    this.dirty = true;
  }

  private disposeGroup(g: THREE.Group) {
    g.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
    g.removeFromParent();
  }

  // ── Architectural shell from the plan ───────────────────────────────

  private buildShell() {
    if (!this.plan) return;
    this.shell.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
    this.shell.clear();
    const plan = this.plan;
    const wallHex = WALLS.find((w) => w.id === this.wallFinish)?.hex ?? "#f2f1ec";
    const wallMat = new THREE.MeshStandardMaterial({ color: wallHex, roughness: 0.92 });
    const capMat = new THREE.MeshStandardMaterial({ color: "#3b3f42", roughness: 0.8 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: "#cfd8d6", roughness: 0.05, transmission: 0.85, transparent: true, opacity: 0.35, thickness: 0.02 });
    const frameMat = new THREE.MeshStandardMaterial({ color: "#2f3335", roughness: 0.5, metalness: 0.4 });
    const H = this.cutaway ? CUT_H : WALL_H;

    // Slab and floors.
    const b = planBounds(plan);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(b.w + T_EXT * 2, 0.18, b.d + T_EXT * 2), new THREE.MeshStandardMaterial({ color: "#c8c5bc", roughness: 1 }));
    slab.position.set(0, -0.09, 0);
    slab.receiveShadow = true;
    this.shell.add(slab);
    for (const r of plan.rooms) {
      const mat = floorMaterial(r.kind === "bath" ? "limestone" : r.kind === "garden" ? "garden" : r.kind === "store" && /warehouse|yard/i.test(r.name) ? "concrete" : this.floorFinish, r);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.h), mat);
      f.rotation.x = -Math.PI / 2;
      f.position.set(r.x + r.w / 2 - this.offset.x, 0.002, r.y + r.h / 2 - this.offset.y);
      f.receiveShadow = true;
      this.shell.add(f);
    }

    // Ceiling: faces downward only, so it closes rooms at eye level and is invisible from above.
    if (!this.cutaway) {
      const ceilMat = new THREE.MeshStandardMaterial({ color: "#f4f3ee", roughness: 1 });
      for (const r of plan.rooms) {
        if (r.kind === "garden") continue;
        const c = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.h), ceilMat);
        c.rotation.x = Math.PI / 2;
        c.position.set(r.x + r.w / 2 - this.offset.x, WALL_H - 0.001, r.y + r.h / 2 - this.offset.y);
        c.receiveShadow = true;
        this.shell.add(c);
      }
    }

    // Walls along each grid line.
    const segments = collectSegments(plan);
    for (const s of segments) {
      const len = s.b - s.a;
      const ext = !s.roomA || !s.roomB;
      const garden = s.roomA?.kind === "garden" || s.roomB?.kind === "garden";
      if (s.roomA?.kind === "garden" && s.roomB?.kind === "garden") continue;
      if (garden && (!s.roomA || !s.roomB)) {
        // Boundary of a garden: a low wall or fence.
        this.addWall(s.axis, s.c, s.a, s.b, 0.06, Math.min(H, 0.9), [], capMat, glassMat, frameMat, capMat);
        continue;
      }
      const t = ext || garden ? T_EXT : T_INT;
      const openings: Opening[] = [];
      if (garden) {
        const w = Math.min(len * 0.6, 3.6);
        openings.push({ a: s.a + (len - w) / 2, b: s.a + (len + w) / 2, sill: 0, head: 2.25, glass: true });
      } else if (ext) {
        const room = s.roomA ?? s.roomB!;
        if (room.kind !== "store" || /office/i.test(room.name)) {
          const n = Math.max(1, Math.floor(len / 3.4));
          const sub = len / n;
          for (let i = 0; i < n; i++) {
            if (sub < 1.3) break;
            const w = Math.min(room.kind === "bath" ? 0.7 : room.kind === "retail" ? sub - 0.6 : 1.7, sub - 0.6);
            const mid = s.a + sub * (i + 0.5);
            const isRetail = room.kind === "retail" || room.kind === "office";
            openings.push({ a: mid - w / 2, b: mid + w / 2, sill: room.kind === "bath" ? 1.3 : isRetail ? 0.15 : room.kind === "living" ? 0.25 : 0.85, head: 2.3, glass: true });
          }
        }
      } else if (connects(s.roomA!, s.roomB!) && len >= 1.0) {
        const open = isOpenPlan(s.roomA!, s.roomB!);
        const w = open ? Math.min(len - 0.5, 2.6) : 0.86;
        const mid = s.a + len / 2;
        openings.push({ a: mid - w / 2, b: mid + w / 2, sill: 0, head: open ? 2.4 : 2.05, glass: false });
      }
      this.addWall(s.axis, s.c, s.a, s.b, t, H, openings, wallMat, glassMat, frameMat, capMat);
    }
    this.dirty = true;
  }

  private addWall(
    axis: "x" | "z",
    c: number,
    a: number,
    b: number,
    t: number,
    H: number,
    openings: Opening[],
    wallMat: THREE.Material,
    glassMat: THREE.Material,
    frameMat: THREE.Material,
    capMat: THREE.Material,
  ) {
    const pieces: { a: number; b: number; y0: number; y1: number; mat: THREE.Material; thick: number }[] = [];
    let cursor = a - (t > T_INT ? t / 2 : 0);
    const end = b + (t > T_INT ? t / 2 : 0);
    for (const o of openings.sort((p, q) => p.a - q.a)) {
      if (o.a > cursor) pieces.push({ a: cursor, b: o.a, y0: 0, y1: H, mat: wallMat, thick: t });
      if (o.sill > 0) pieces.push({ a: o.a, b: o.b, y0: 0, y1: Math.min(o.sill, H), mat: wallMat, thick: t });
      if (o.head < H) pieces.push({ a: o.a, b: o.b, y0: o.head, y1: H, mat: wallMat, thick: t });
      if (o.glass && o.sill < H) {
        const top = Math.min(o.head, H);
        pieces.push({ a: o.a, b: o.b, y0: o.sill, y1: top, mat: glassMat, thick: 0.02 });
        // Slim steel frame: sill, head and mullions.
        pieces.push({ a: o.a, b: o.b, y0: o.sill, y1: o.sill + 0.04, mat: frameMat, thick: 0.06 });
        if (o.head <= H) pieces.push({ a: o.a, b: o.b, y0: top - 0.04, y1: top, mat: frameMat, thick: 0.06 });
        const bays = Math.max(1, Math.round((o.b - o.a) / 0.8));
        for (let i = 0; i <= bays; i++) {
          const x = o.a + ((o.b - o.a) / bays) * i;
          pieces.push({ a: x - 0.02, b: x + 0.02, y0: o.sill, y1: top, mat: frameMat, thick: 0.06 });
        }
      }
      cursor = o.b;
    }
    if (end > cursor) pieces.push({ a: cursor, b: end, y0: 0, y1: H, mat: wallMat, thick: t });

    for (const p of pieces) {
      const len = p.b - p.a;
      const h = p.y1 - p.y0;
      if (len <= 0.001 || h <= 0.001) continue;
      const geo = axis === "x" ? new THREE.BoxGeometry(len, h, p.thick) : new THREE.BoxGeometry(p.thick, h, len);
      const m = new THREE.Mesh(geo, p.mat);
      const mid = (p.a + p.b) / 2;
      if (axis === "x") m.position.set(mid - this.offset.x, p.y0 + h / 2, c - this.offset.y);
      else m.position.set(c - this.offset.x, p.y0 + h / 2, mid - this.offset.y);
      m.castShadow = p.mat !== glassMat;
      m.receiveShadow = true;
      this.shell.add(m);
    }
    // A dark cap on cut walls reads like a section drawing.
    if (this.cutaway && capMat) {
      const len = end - (a - (t > T_INT ? t / 2 : 0));
      const geo = axis === "x" ? new THREE.BoxGeometry(len, 0.005, t + 0.002) : new THREE.BoxGeometry(t + 0.002, 0.005, len);
      const cap = new THREE.Mesh(geo, capMat);
      const mid = (a + b) / 2;
      if (axis === "x") cap.position.set(mid - this.offset.x, H + 0.003, c - this.offset.y);
      else cap.position.set(c - this.offset.x, H + 0.003, mid - this.offset.y);
      this.shell.add(cap);
    }
  }
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

// ── Procedural floor textures ───────────────────────────────────────────

const floorCache = new Map<string, THREE.CanvasTexture>();

function floorTexture(kind: string): THREE.CanvasTexture {
  const cached = floorCache.get(kind);
  if (cached) return cached;
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  if (kind === "oak") {
    const tones = ["#b99567", "#c29f71", "#b08b5d", "#bd9a6b", "#a9875a"];
    const boardH = 512 / 8;
    for (let row = 0; row < 8; row++) {
      let x = -Math.random() * 300;
      while (x < 512) {
        const len = 260 + Math.random() * 260;
        g.fillStyle = tones[Math.floor(Math.random() * tones.length)];
        g.fillRect(x, row * boardH, len, boardH);
        for (let i = 0; i < 14; i++) {
          g.strokeStyle = `rgba(80,55,30,${0.05 + Math.random() * 0.08})`;
          g.lineWidth = 0.6 + Math.random();
          const y = row * boardH + Math.random() * boardH;
          g.beginPath();
          g.moveTo(x, y);
          g.bezierCurveTo(x + len * 0.3, y + 3, x + len * 0.6, y - 3, x + len, y + 1);
          g.stroke();
        }
        g.fillStyle = "rgba(50,35,20,0.35)";
        g.fillRect(x, row * boardH, 1.5, boardH);
        x += len;
      }
      g.fillStyle = "rgba(50,35,20,0.3)";
      g.fillRect(0, row * boardH, 512, 1.5);
    }
  } else if (kind === "limestone") {
    const s = 512 / 4;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const v = 222 + Math.random() * 10;
        g.fillStyle = `rgb(${v},${v - 4},${v - 12})`;
        g.fillRect(i * s, j * s, s, s);
        for (let n = 0; n < 120; n++) {
          g.fillStyle = `rgba(150,140,120,${Math.random() * 0.12})`;
          g.fillRect(i * s + Math.random() * s, j * s + Math.random() * s, 2, 2);
        }
        g.strokeStyle = "rgba(160,150,135,0.7)";
        g.strokeRect(i * s, j * s, s, s);
      }
  } else if (kind === "concrete") {
    g.fillStyle = "#b9bab6";
    g.fillRect(0, 0, 512, 512);
    for (let n = 0; n < 9000; n++) {
      const v = Math.random() > 0.5 ? 255 : 0;
      g.fillStyle = `rgba(${v},${v},${v},${Math.random() * 0.05})`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 3, 2 + Math.random() * 3);
    }
  } else {
    // Garden: lawn with a paved strip.
    g.fillStyle = "#7f8a68";
    g.fillRect(0, 0, 512, 512);
    for (let n = 0; n < 12000; n++) {
      g.fillStyle = `rgba(${Math.random() > 0.5 ? "60,75,45" : "150,160,120"},${Math.random() * 0.25})`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 1, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  floorCache.set(kind, tex);
  return tex;
}

function floorMaterial(kind: string, room: PlanRoom): THREE.MeshStandardMaterial {
  const base = floorTexture(kind);
  const tex = base.clone();
  tex.needsUpdate = true;
  const scale = kind === "oak" ? 1.7 : kind === "limestone" ? 2.4 : 6;
  tex.repeat.set(room.w / scale, room.h / scale);
  return new THREE.MeshStandardMaterial({ map: tex, roughness: kind === "concrete" ? 0.45 : kind === "limestone" ? 0.55 : kind === "garden" ? 1 : 0.6 });
}
