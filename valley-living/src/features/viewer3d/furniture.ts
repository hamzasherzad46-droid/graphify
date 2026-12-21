import * as THREE from "three";
import { CATALOGUE, FABRICS, TIMBERS, type PlacedItem } from "./catalogue";

/**
 * Procedural furniture. Each builder returns a group whose origin sits on the floor at the
 * item's centre, with its front facing +z. Geometry is deliberately simple and well
 * proportioned; materials carry the realism (PBR timber, textile, ceramic, metal).
 */

const matCache = new Map<string, THREE.Material>();

function cached<T extends THREE.Material>(key: string, make: () => T): T {
  let m = matCache.get(key) as T | undefined;
  if (!m) {
    m = make();
    matCache.set(key, m);
  }
  return m;
}

let grainTexture: THREE.Texture | null = null;
function grain(): THREE.Texture {
  if (grainTexture) return grainTexture;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#808080";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const y = Math.random() * 256;
    g.strokeStyle = `rgba(${Math.random() > 0.5 ? "255,255,255" : "0,0,0"},${0.04 + Math.random() * 0.06})`;
    g.lineWidth = 0.6 + Math.random() * 1.8;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 256; x += 32) g.lineTo(x, y + Math.sin(x / 40 + i) * 2.5);
    g.stroke();
  }
  grainTexture = new THREE.CanvasTexture(c);
  grainTexture.wrapS = grainTexture.wrapT = THREE.RepeatWrapping;
  grainTexture.colorSpace = THREE.SRGBColorSpace;
  return grainTexture;
}

let weaveTexture: THREE.Texture | null = null;
function weave(): THREE.Texture {
  if (weaveTexture) return weaveTexture;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  const img = g.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const p = i / 4;
    const x = p % 128;
    const y = Math.floor(p / 128);
    const v = 200 + ((x + y) % 4 < 2 ? 18 : 0) + Math.random() * 30;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  weaveTexture = new THREE.CanvasTexture(c);
  weaveTexture.wrapS = weaveTexture.wrapT = THREE.RepeatWrapping;
  weaveTexture.repeat.set(6, 6);
  weaveTexture.colorSpace = THREE.SRGBColorSpace;
  return weaveTexture;
}

export function timberMat(id: PlacedItem["timber"]) {
  const hex = TIMBERS.find((t) => t.id === id)?.hex ?? "#b48d5e";
  return cached(`timber-${id}`, () => new THREE.MeshStandardMaterial({ color: hex, map: grain(), roughness: id === "ebonised" ? 0.55 : 0.62, metalness: 0 }));
}

export function fabricMat(id: PlacedItem["fabric"]) {
  const hex = FABRICS.find((f) => f.id === id)?.hex ?? "#cbc1ae";
  return cached(`fabric-${id}`, () => new THREE.MeshStandardMaterial({ color: hex, map: weave(), roughness: id === "ochre" ? 0.75 : 0.95, metalness: 0 }));
}

const ceramic = () => cached("ceramic", () => new THREE.MeshPhysicalMaterial({ color: "#f4f3ef", roughness: 0.18, clearcoat: 0.6 }));
const metal = () => cached("metal", () => new THREE.MeshStandardMaterial({ color: "#3a3b3b", roughness: 0.35, metalness: 0.85 }));
const brass = () => cached("brass", () => new THREE.MeshStandardMaterial({ color: "#a08452", roughness: 0.35, metalness: 0.9 }));
const stone = () => cached("worktop", () => new THREE.MeshStandardMaterial({ color: "#d9d6cf", roughness: 0.3 }));
const linen = () => cached("linen", () => new THREE.MeshStandardMaterial({ color: "#f1eee6", map: weave(), roughness: 1 }));
const leaf = () => cached("leaf", () => new THREE.MeshStandardMaterial({ color: "#4d5a3f", roughness: 0.8, flatShading: true }));
const terracotta = () => cached("pot", () => new THREE.MeshStandardMaterial({ color: "#a7a39a", roughness: 0.9 }));
const shade = () => cached("shade", () => new THREE.MeshStandardMaterial({ color: "#efe9dc", roughness: 1, side: THREE.DoubleSide, emissive: "#fff3dc", emissiveIntensity: 0.25 }));
const paint = (hex: string) => cached(`paint-${hex}`, () => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.7 }));

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, r = 0): THREE.Mesh {
  const geo = r > 0 ? roundedBox(w, h, d, r) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function roundedBox(w: number, h: number, d: number, r: number) {
  const shape = new THREE.Shape();
  const hw = w / 2 - r;
  const hh = h / 2 - r;
  shape.moveTo(-hw, -h / 2);
  shape.lineTo(hw, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -hh);
  shape.lineTo(w / 2, hh);
  shape.quadraticCurveTo(w / 2, h / 2, hw, h / 2);
  shape.lineTo(-hw, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, hh);
  shape.lineTo(-w / 2, -hh);
  shape.quadraticCurveTo(-w / 2, -h / 2, -hw, -h / 2);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d - r * 2, bevelEnabled: true, bevelThickness: r, bevelSize: 0, bevelSegments: 3, curveSegments: 4 });
  geo.translate(0, 0, -(d - r * 2) / 2);
  return geo;
}

function cyl(rTop: number, rBot: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0, seg = 16): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Four legs inset from the corners; style decides profile. */
function legs(g: THREE.Group, w: number, d: number, h: number, item: PlacedItem, inset = 0.06) {
  const mat = item.style === "contemporary" ? metal() : timberMat(item.timber);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const x = sx * (w / 2 - inset);
      const z = sz * (d / 2 - inset);
      if (item.style === "midcentury") {
        const leg = cyl(0.018, 0.012, h, mat, x, 0, z, 10);
        leg.rotation.z = sx * 0.12;
        leg.rotation.x = -sz * 0.12;
        g.add(leg);
      } else if (item.style === "classic") {
        g.add(cyl(0.028, 0.022, h, mat, x, 0, z, 12));
        g.add(cyl(0.034, 0.034, 0.03, brass(), x, 0, z, 12));
      } else {
        g.add(box(0.02, h, 0.02, mat, x, 0, z));
      }
    }
}

type Builder = (item: PlacedItem) => THREE.Group;

const builders: Record<PlacedItem["type"], Builder> = {
  sofa: (it) => upholstered(it, CATALOGUE.sofa.w),
  armchair: (it) => upholstered(it, CATALOGUE.armchair.w),

  coffeeTable(it) {
    const g = new THREE.Group();
    const { w, d, h } = CATALOGUE.coffeeTable;
    if (it.style === "midcentury") {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.035, 48), timberMat(it.timber));
      top.position.y = h - 0.018;
      top.castShadow = top.receiveShadow = true;
      g.add(top);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = cyl(0.015, 0.01, h - 0.035, timberMat(it.timber), Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3, 8);
        g.add(leg);
      }
    } else {
      g.add(box(w, 0.04, d, it.style === "classic" ? timberMat(it.timber) : stone(), 0, h - 0.04, 0, 0.008));
      if (it.style === "classic") g.add(box(w - 0.12, 0.025, d - 0.12, timberMat(it.timber), 0, 0.09, 0));
      legs(g, w, d, h - 0.04, it, 0.05);
    }
    return g;
  },

  diningTable(it) {
    const g = new THREE.Group();
    const { w, d, h } = CATALOGUE.diningTable;
    g.add(box(w, 0.04, d, timberMat(it.timber), 0, h - 0.04, 0, 0.01));
    if (it.style === "contemporary") {
      for (const sx of [-1, 1]) g.add(box(0.06, h - 0.04, d - 0.2, timberMat(it.timber), sx * (w / 2 - 0.25), 0, 0));
    } else {
      g.add(box(w - 0.16, 0.08, d - 0.16, timberMat(it.timber), 0, h - 0.12, 0));
      legs(g, w, d, h - 0.04, it, 0.08);
    }
    return g;
  },

  chair(it) {
    const g = new THREE.Group();
    const { w, d } = CATALOGUE.chair;
    const seatH = 0.46;
    legs(g, w - 0.04, d - 0.06, seatH - 0.04, it, 0.03);
    g.add(box(w, 0.05, d, fabricMat(it.fabric), 0, seatH - 0.05, 0, 0.012));
    if (it.style === "classic") {
      for (const sx of [-1, 1]) g.add(box(0.03, 0.42, 0.03, timberMat(it.timber), sx * (w / 2 - 0.03), seatH, -d / 2 + 0.03));
      g.add(box(w - 0.04, 0.28, 0.03, fabricMat(it.fabric), 0, seatH + 0.1, -d / 2 + 0.03, 0.01));
    } else if (it.style === "midcentury") {
      const back = box(w - 0.02, 0.16, 0.025, timberMat(it.timber), 0, seatH + 0.2, -d / 2 + 0.04);
      back.rotation.x = -0.12;
      g.add(back);
      for (const sx of [-1, 1]) g.add(box(0.025, 0.38, 0.025, timberMat(it.timber), sx * (w / 2 - 0.03), seatH - 0.02, -d / 2 + 0.03));
    } else {
      g.add(box(w, 0.36, 0.02, timberMat(it.timber), 0, seatH, -d / 2 + 0.02));
    }
    return g;
  },

  doubleBed: (it) => bed(it, CATALOGUE.doubleBed.w, CATALOGUE.doubleBed.d),
  singleBed: (it) => bed(it, CATALOGUE.singleBed.w, CATALOGUE.singleBed.d),

  bedside(it) {
    const g = new THREE.Group();
    const { w, d, h } = CATALOGUE.bedside;
    const legH = it.style === "contemporary" ? 0.02 : 0.16;
    g.add(box(w, h - legH, d, timberMat(it.timber), 0, legH, 0, 0.006));
    g.add(box(w - 0.04, 0.005, 0.004, metal(), 0, h - 0.12, d / 2));
    if (legH > 0.05) legs(g, w, d, legH, it, 0.04);
    return g;
  },

  wardrobe(it) {
    const g = new THREE.Group();
    const { w, d, h } = CATALOGUE.wardrobe;
    g.add(box(w, h - 0.06, d, timberMat(it.timber), 0, 0.06, 0, 0.004));
    g.add(box(w - 0.02, 0.06, d - 0.04, paint("#2d2f31"), 0, 0, 0));
    g.add(box(0.004, h - 0.12, 0.004, paint("#2a2622"), 0, 0.09, d / 2 + 0.001));
    for (const sx of [-1, 1]) g.add(box(0.012, 0.3, 0.02, it.style === "classic" ? brass() : metal(), sx * 0.05, 1.0, d / 2 + 0.01));
    return g;
  },

  desk(it) {
    const g = new THREE.Group();
    const { w, d, h } = CATALOGUE.desk;
    g.add(box(w, 0.03, d, timberMat(it.timber), 0, h - 0.03, 0, 0.006));
    if (it.style === "classic") g.add(box(0.42, h - 0.18, d - 0.04, timberMat(it.timber), w / 2 - 0.23, 0.15, 0));
    legs(g, w, d, h - 0.03, it, 0.04);
    g.add(box(0.5, 0.012, 0.32, paint("#2c2e30"), -0.1, h, -0.1));
    return g;
  },

  deskChair(it) {
    const g = new THREE.Group();
    g.add(cyl(0.025, 0.025, 0.42, metal(), 0, 0.04, 0, 10));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const arm = box(0.3, 0.025, 0.035, metal(), Math.cos(a) * 0.14, 0.03, Math.sin(a) * 0.14);
      arm.rotation.y = -a;
      g.add(arm);
    }
    g.add(box(0.5, 0.07, 0.48, fabricMat(it.fabric), 0, 0.44, 0, 0.02));
    const back = box(0.46, 0.45, 0.05, fabricMat(it.fabric), 0, 0.56, -0.23, 0.02);
    back.rotation.x = -0.08;
    g.add(back);
    return g;
  },

  sideboard(it) {
    const g = new THREE.Group();
    const { w, d, h } = CATALOGUE.sideboard;
    const legH = it.style === "contemporary" ? 0.08 : 0.18;
    g.add(box(w, h - legH, d, timberMat(it.timber), 0, legH, 0, 0.006));
    for (let i = 1; i < 3; i++) g.add(box(0.003, h - legH - 0.04, 0.003, paint("#2a2622"), -w / 2 + (w / 3) * i, legH + 0.02, d / 2 + 0.001));
    legs(g, w, d, legH, it, 0.05);
    g.add(cyl(0.07, 0.05, 0.18, ceramic(), -w / 2 + 0.25, h, 0, 20));
    g.add(box(0.28, 0.04, 0.2, paint("#6b6f63"), w / 2 - 0.3, h, 0));
    return g;
  },

  bookcase(it) {
    const g = new THREE.Group();
    const { w, d, h } = CATALOGUE.bookcase;
    const t = timberMat(it.timber);
    for (const sx of [-1, 1]) g.add(box(0.025, h, d, t, sx * (w / 2 - 0.0125), 0, 0));
    g.add(box(w, 0.02, d, t, 0, h - 0.02, 0));
    g.add(box(w - 0.05, h, 0.01, t, 0, 0, -d / 2 + 0.005));
    const spines = ["#6e5a46", "#3f4a43", "#c8bda6", "#5a5f66", "#8a6d4a", "#e0d8c6"];
    for (let s = 0; s < 5; s++) {
      const y = 0.05 + s * 0.37;
      g.add(box(w - 0.05, 0.02, d - 0.01, t, 0, y, 0));
      let x = -w / 2 + 0.05;
      let k = s;
      while (x < w / 2 - 0.12) {
        const bw = 0.025 + ((k * 7) % 5) * 0.008;
        const bh = 0.22 + ((k * 3) % 4) * 0.025;
        g.add(box(bw, bh, d - 0.1, paint(spines[k % spines.length]), x + bw / 2, y + 0.02, 0.02));
        x += bw + 0.004;
        k++;
        if (k % 9 === 0) x += 0.12;
      }
    }
    return g;
  },

  rug(it) {
    const g = new THREE.Group();
    const { w, d } = CATALOGUE.rug;
    g.add(box(w, 0.008, d, fabricMat(it.fabric), 0, 0, 0));
    const border = paint("#4a4f47");
    g.add(box(w - 0.16, 0.0005, 0.02, border, 0, 0.008, d / 2 - 0.1));
    g.add(box(w - 0.16, 0.0005, 0.02, border, 0, 0.008, -d / 2 + 0.1));
    g.add(box(0.02, 0.0005, d - 0.2, border, w / 2 - 0.08, 0.008, 0));
    g.add(box(0.02, 0.0005, d - 0.2, border, -w / 2 + 0.08, 0.008, 0));
    g.traverse((o) => ((o as THREE.Mesh).castShadow = false));
    return g;
  },

  floorLamp(it) {
    const g = new THREE.Group();
    g.add(cyl(0.16, 0.17, 0.025, it.style === "classic" ? brass() : metal(), 0, 0, 0, 24));
    g.add(cyl(0.01, 0.01, 1.35, it.style === "classic" ? brass() : metal(), 0, 0.02, 0, 8));
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.3, 32, 1, true), shade());
    s.position.y = 1.45;
    g.add(s);
    return g;
  },

  plant() {
    const g = new THREE.Group();
    g.add(cyl(0.17, 0.13, 0.36, terracotta(), 0, 0, 0, 20));
    const geo = new THREE.IcosahedronGeometry(0.2, 0);
    const pts = [
      [0, 0.62, 0, 1.2],
      [0.12, 0.85, 0.05, 1],
      [-0.1, 0.95, -0.06, 0.9],
      [0.03, 1.08, 0.1, 0.7],
      [-0.14, 0.72, 0.1, 0.8],
    ];
    for (const [x, y, z, s] of pts) {
      const m = new THREE.Mesh(geo, leaf());
      m.position.set(x, y, z);
      m.scale.setScalar(s);
      m.rotation.set(x * 9, y * 7, z * 5);
      m.castShadow = true;
      g.add(m);
    }
    g.add(cyl(0.012, 0.012, 0.5, timberMat("walnut"), 0, 0.34, 0, 6));
    return g;
  },

  kitchenRun(it) {
    const g = new THREE.Group();
    const { w, d, h } = CATALOGUE.kitchenRun;
    const front = it.timber === "ebonised" || it.timber === "walnut" ? timberMat(it.timber) : paint("#5b6253");
    g.add(box(w, 0.1, d - 0.06, paint("#2a2c2d"), 0, 0, -0.03));
    g.add(box(w, h - 0.14, d - 0.02, front, 0, 0.1, 0));
    g.add(box(w + 0.02, 0.04, d + 0.02, stone(), 0, h - 0.04, 0));
    for (let i = 1; i < 5; i++) g.add(box(0.003, h - 0.18, 0.003, paint("#26282a"), -w / 2 + (w / 5) * i, 0.12, d / 2));
    g.add(box(0.5, 0.01, 0.38, metal(), w / 2 - 0.6, h, 0));
    g.add(cyl(0.012, 0.012, 0.3, metal(), w / 2 - 0.6, h, -0.22, 8));
    for (let i = 0; i < 4; i++) g.add(cyl(0.08, 0.08, 0.004, paint("#1f2021"), -w / 2 + 0.45 + (i % 2) * 0.24, h, -0.1 + Math.floor(i / 2) * 0.22, 24));
    g.add(box(w, 0.7, 0.34, front, 0, 1.5, -d / 2 + 0.17));
    return g;
  },

  island(it) {
    const g = new THREE.Group();
    const { w, d, h } = CATALOGUE.island;
    g.add(box(w, h - 0.04, d - 0.06, timberMat(it.timber), 0, 0, 0));
    g.add(box(w + 0.1, 0.04, d, stone(), 0, h - 0.04, 0));
    return g;
  },

  bath() {
    const g = new THREE.Group();
    const { w, d, h } = CATALOGUE.bath;
    g.add(box(w, h, d, ceramic(), 0, 0, 0, 0.04));
    const water = box(w - 0.14, 0.01, d - 0.14, cached("bathwell", () => new THREE.MeshStandardMaterial({ color: "#e6e8e6", roughness: 0.1 })), 0, h - 0.005, 0);
    g.add(water);
    g.add(cyl(0.015, 0.015, 0.18, metal(), -w / 2 + 0.1, h, -d / 2 + 0.06, 8));
    return g;
  },

  basin(it) {
    const g = new THREE.Group();
    const { w, d, h } = CATALOGUE.basin;
    g.add(box(w, 0.42, d, timberMat(it.timber), 0, h - 0.5, 0));
    g.add(box(w, 0.08, d, ceramic(), 0, h - 0.08, 0, 0.015));
    g.add(cyl(0.012, 0.012, 0.16, metal(), 0, h, -d / 2 + 0.06, 8));
    g.add(box(w * 0.9, 0.7, 0.02, cached("mirror", () => new THREE.MeshStandardMaterial({ color: "#c9d0d2", roughness: 0.05, metalness: 1 })), 0, h + 0.3, -d / 2 + 0.01));
    return g;
  },

  wc() {
    const g = new THREE.Group();
    g.add(box(0.36, 0.4, 0.5, ceramic(), 0, 0, 0.06, 0.05));
    g.add(box(0.38, 0.75, 0.14, ceramic(), 0, 0, -0.24, 0.02));
    return g;
  },

  meetingTable(it) {
    const g = new THREE.Group();
    const { w, d, h } = CATALOGUE.meetingTable;
    g.add(box(w, 0.04, d, timberMat(it.timber), 0, h - 0.04, 0, 0.01));
    for (const sx of [-1, 1]) g.add(box(0.5, h - 0.04, 0.08, metal(), sx * (w / 2 - 0.5), 0, 0));
    return g;
  },

  outdoorTable(it) {
    const g = new THREE.Group();
    const { w, d, h } = CATALOGUE.outdoorTable;
    for (let i = 0; i < 6; i++) g.add(box(w, 0.03, d / 6 - 0.01, timberMat(it.timber), 0, h - 0.03, -d / 2 + d / 12 + (d / 6) * i));
    legs(g, w, d, h - 0.03, { ...it, style: "classic" }, 0.06);
    return g;
  },
};

function upholstered(it: PlacedItem, w: number): THREE.Group {
  const g = new THREE.Group();
  const d = CATALOGUE.sofa.d;
  const f = fabricMat(it.fabric);
  const seatH = it.style === "classic" ? 0.46 : 0.42;
  const legH = it.style === "contemporary" ? 0.05 : 0.14;
  const armW = it.style === "midcentury" ? 0.08 : it.style === "classic" ? 0.2 : 0.16;
  const backH = it.style === "classic" ? 0.86 : it.style === "midcentury" ? 0.78 : 0.72;
  if (it.style === "contemporary") g.add(box(w - 0.04, legH, d - 0.06, metal(), 0, 0, 0));
  else legs(g, w, d, legH, it, 0.07);

  // Base, back and arms.
  g.add(box(w, seatH - legH - 0.14, d, f, 0, legH, 0, 0.02));
  g.add(box(w - armW * 2, backH - seatH + 0.14, 0.2, f, 0, seatH - 0.14, -d / 2 + 0.1, 0.05));
  for (const sx of [-1, 1]) {
    if (it.style === "classic") {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, d, 20), f);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(sx * (w / 2 - 0.11), seatH + 0.12, 0);
      arm.castShadow = arm.receiveShadow = true;
      g.add(arm);
      g.add(box(armW, seatH + 0.1 - legH, d, f, sx * (w / 2 - armW / 2), legH, 0, 0.02));
    } else if (it.style === "midcentury") {
      g.add(box(armW, 0.04, d - 0.1, timberMat(it.timber), sx * (w / 2 - armW / 2), seatH + 0.16, 0));
      g.add(box(0.04, seatH + 0.16 - legH, 0.05, timberMat(it.timber), sx * (w / 2 - armW / 2), legH, d / 2 - 0.1));
    } else {
      g.add(box(armW, seatH + 0.18 - legH, d, f, sx * (w / 2 - armW / 2), legH, 0, 0.03));
    }
  }
  // Seat cushions.
  const inner = w - armW * 2 - 0.02;
  const n = inner > 1.3 ? (inner > 1.9 ? 3 : 2) : 1;
  const cw = inner / n;
  for (let i = 0; i < n; i++) g.add(box(cw - 0.015, 0.14, d - 0.24, f, -inner / 2 + cw / 2 + i * cw, seatH - 0.14, 0.09, 0.04));
  // Back cushions.
  for (let i = 0; i < n; i++) {
    const c = box(cw - 0.03, 0.4, 0.16, f, -inner / 2 + cw / 2 + i * cw, seatH, -d / 2 + 0.27, 0.06);
    c.rotation.x = -0.12;
    g.add(c);
  }
  return g;
}

function bed(it: PlacedItem, w: number, d: number): THREE.Group {
  const g = new THREE.Group();
  const frameH = it.style === "classic" ? 0.32 : 0.26;
  const t = timberMat(it.timber);
  const f = fabricMat(it.fabric);
  // Frame and mattress.
  g.add(box(w, frameH - 0.1, d, it.style === "midcentury" ? t : f, 0, 0.1, 0, 0.01));
  legs(g, w, d, 0.1, it, 0.08);
  g.add(box(w - 0.06, 0.22, d - 0.1, linen(), 0, frameH, 0.02, 0.04));
  // Duvet folded back and throw at the foot.
  g.add(box(w - 0.02, 0.06, d * 0.62, linen(), 0, frameH + 0.2, d * 0.17, 0.03));
  g.add(box(w + 0.02, 0.03, 0.45, f, 0, frameH + 0.25, d / 2 - 0.35, 0.012));
  // Pillows.
  const pw = w > 1.2 ? (w - 0.25) / 2 : w - 0.2;
  const count = w > 1.2 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const x = count === 1 ? 0 : (i === 0 ? -1 : 1) * (pw / 2 + 0.04);
    g.add(box(pw, 0.14, 0.42, linen(), x, frameH + 0.2, -d / 2 + 0.32, 0.06));
  }
  // Headboard.
  const hbH = it.style === "classic" ? 1.15 : it.style === "midcentury" ? 0.85 : 1.0;
  g.add(box(w + 0.08, hbH, 0.08, it.style === "midcentury" ? t : f, 0, 0, -d / 2 - 0.02, 0.03));
  if (it.style === "classic") for (let i = 0; i < 6; i++) g.add(box(0.003, hbH - 0.4, 0.002, paint("#8a8274"), -w / 2 + (w / 6) * (i + 0.5), frameH + 0.15, -d / 2 + 0.025));
  return g;
}

export function buildFurniture(item: PlacedItem): THREE.Group {
  const g = builders[item.type](item);
  g.userData.itemId = item.id;
  g.traverse((o) => {
    o.userData.itemId = item.id;
  });
  return g;
}

export function furnitureKey(item: PlacedItem) {
  return `${item.type}|${item.style}|${item.fabric}|${item.timber}`;
}
