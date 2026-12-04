import * as THREE from "three";
import type { World } from "./world";

export interface MapDef {
  id: string;
  name: string;
  desc: string;
}
export const MAPS: MapDef[] = [
  { id: "grid", name: "Gridmap Proving Ground", desc: "Ramps, washboard bumps, giant crusher, loop-de-loop and crash walls." },
  { id: "desert", name: "Utah Desert Canyon", desc: "Winding dirt road through red-rock canyon with jumps and boulders." },
];

export interface MapInfo {
  spawn: { x: number; z: number; yaw: number };
  skyTop: number;
  skyHorizon: number;
  fog: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunDir: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  root: THREE.Group;
  dispose: () => void;
}

// ---------- noise ----------
function hash(ix: number, iz: number) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x: number, z: number) {
  const ix = Math.floor(x),
    iz = Math.floor(z);
  const fx = x - ix,
    fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx),
    sz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz),
    b = hash(ix + 1, iz),
    c = hash(ix, iz + 1),
    d = hash(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
function fbm(x: number, z: number, oct = 4) {
  let s = 0,
    a = 0.5,
    f = 1;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x * f, z * f);
    a *= 0.5;
    f *= 2.03;
  }
  return s; // ~0..1
}
const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
let seed = 1234;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

function gridTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#8b9097";
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = "#858a91";
  g.fillRect(0, 0, 256, 256);
  g.fillRect(256, 256, 256, 256);
  g.strokeStyle = "rgba(255,255,255,0.55)";
  g.lineWidth = 3;
  g.strokeRect(0, 0, 512, 512);
  g.strokeStyle = "rgba(255,255,255,0.25)";
  g.lineWidth = 1.5;
  for (let i = 1; i < 8; i++) {
    g.beginPath();
    g.moveTo(i * 64, 0);
    g.lineTo(i * 64, 512);
    g.moveTo(0, i * 64);
    g.lineTo(512, i * 64);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function hazardTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f2b705";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#151515";
  for (let i = -2; i < 6; i++) {
    g.beginPath();
    g.moveTo(i * 32, 0);
    g.lineTo(i * 32 + 16, 0);
    g.lineTo(i * 32 + 16 + 128, 128);
    g.lineTo(i * 32 + 128, 128);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function collect(root: THREE.Group) {
  return () => {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        const mt = m.material as THREE.Material | THREE.Material[];
        if (Array.isArray(mt)) mt.forEach((x) => x.dispose());
        else mt.dispose();
      }
    });
    root.parent?.remove(root);
  };
}

// block that is both visual and physical
function block(world: World, root: THREE.Group, mat: THREE.Material, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw = 0, pitch = 0, roll = 0, mu = 0.7) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), mat);
  m.position.set(cx, cy, cz);
  m.rotation.set(pitch, yaw, roll, "YXZ");
  m.castShadow = true;
  m.receiveShadow = true;
  root.add(m);
  return world.addBox(cx, cy, cz, hx, hy, hz, yaw, pitch, roll, mu);
}

function ramp(world: World, root: THREE.Group, mat: THREE.Material, x: number, z0: number, angDeg: number, L: number, W: number) {
  const a = (angDeg * Math.PI) / 180;
  const T = 0.7;
  const dir = [0, Math.sin(a), Math.cos(a)];
  const nrm = [0, Math.cos(a), -Math.sin(a)];
  const cx = x,
    cy = dir[1] * (L / 2) - nrm[1] * (T / 2),
    cz = z0 + dir[2] * (L / 2) - nrm[2] * (T / 2);
  block(world, root, mat, cx, cy, cz, W / 2, T / 2, L / 2, 0, -a, 0, 0.8);
  // support wedge underneath for looks
  const h = Math.sin(a) * L;
  const wedge = new THREE.Mesh(new THREE.BoxGeometry(W, h, 0.4), mat);
  wedge.position.set(x, h / 2 - 0.2, z0 + Math.cos(a) * L + 0.1);
  wedge.castShadow = true;
  root.add(wedge);
}

export function buildMap(id: string, world: World): MapInfo {
  world.clear();
  const root = new THREE.Group();
  seed = 1234;
  if (id === "desert") return buildDesert(world, root);
  return buildGrid(world, root);
}

// =============== GRID MAP ===============
function buildGrid(world: World, root: THREE.Group): MapInfo {
  const bumpFn = (x: number, z: number) => {
    let h = 0;
    // washboard
    if (z > 10 && z < 46) {
      const e = sstep(-6.5, -5, x) * (1 - sstep(5, 6.5, x)) * sstep(10, 11.5, z) * (1 - sstep(44.5, 46, z));
      h += e * 0.13 * (0.5 - 0.5 * Math.cos(((z - 10) / 1.7) * Math.PI * 2));
    }
    // speed humps
    if (z > 10 && z < 58 && x > 9 && x < 21) {
      const e = sstep(9, 10, x) * (1 - sstep(20, 21, x));
      const p = ((z - 14) % 7) / 7;
      if (z > 14 && z < 56 && p >= 0 && p < 0.45) h += e * 0.28 * Math.sin((p / 0.45) * Math.PI);
    }
    return h;
  };
  world.heightFn = bumpFn;
  world.surfaceFn = () => 0;

  // ground
  const gt = gridTexture();
  gt.repeat.set(100, 100);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshStandardMaterial({ map: gt, roughness: 0.92, metalness: 0 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);
  // bumps meshes
  const mkBump = (x0: number, x1: number, z0: number, z1: number, sx: number, sz: number, col: number) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, sx, sz);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + (x0 + x1) / 2,
        z = p.getZ(i) + (z0 + z1) / 2;
      p.setY(i, bumpFn(x, z) + 0.004);
    }
    g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 }));
    m.receiveShadow = true;
    m.castShadow = true;
    root.add(m);
  };
  mkBump(-7, 7, 9, 47, 28, 380, 0x4b5057);
  mkBump(8.5, 21.5, 9, 59, 26, 400, 0xd08a1e);

  const concrete = new THREE.MeshStandardMaterial({ color: 0x9a9fa6, roughness: 0.95 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xe06a10, roughness: 0.6, metalness: 0.2 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x5b6169, roughness: 0.5, metalness: 0.8 });

  // ramps
  ramp(world, root, orange, -16, 62, 10, 15, 7);
  ramp(world, root, orange, -30, 62, 18, 14, 7);
  ramp(world, root, orange, -44, 62, 27, 12, 7);
  // table top jump
  ramp(world, root, concrete, -62, 60, 14, 12, 8);
  block(world, root, concrete, -62, 1.5, 85, 4, 0.2, 14, 0, 0, 0, 0.8);
  // landing hill
  ramp(world, root, concrete, -62, 118, 10, 18, 9);

  // crusher
  const hazard = hazardTexture();
  hazard.repeat.set(4, 1);
  const hazMat = new THREE.MeshStandardMaterial({ map: hazard, roughness: 0.6, metalness: 0.3 });
  const cx = 34,
    cz = 80;
  for (const sx of [-1, 1]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(1.4, 10, 1.4), steel);
    col.position.set(cx + sx * 6, 5, cz);
    col.castShadow = true;
    root.add(col);
    world.addBox(cx + sx * 6, 5, cz, 0.7, 5, 0.7, 0, 0, 0, 0.6);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(14, 1.2, 1.6), steel);
  beam.position.set(cx, 10.4, cz);
  beam.castShadow = true;
  root.add(beam);
  const press = new THREE.Mesh(new THREE.BoxGeometry(9, 1.6, 9), hazMat);
  press.castShadow = true;
  press.receiveShadow = true;
  root.add(press);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 8, 12), steel);
  root.add(rod);
  const pid = world.addBox(cx, 7, cz, 4.5, 0.8, 4.5, 0, 0, 0, 0.5);
  let py = 7;
  world.updaters.push((t, dt) => {
    const ph = t % 9;
    let y = 7.2;
    if (ph < 3) y = 7.2;
    else if (ph < 3.5) y = 7.2 - (7.2 - 1.15) * Math.pow((ph - 3) / 0.5, 2);
    else if (ph < 5.2) y = 1.15;
    else if (ph < 8) y = 1.15 + (7.2 - 1.15) * sstep(0, 1, (ph - 5.2) / 2.8);
    const v = dt > 0 ? (y - py) / dt : 0;
    py = y;
    world.setBox(pid, cx, y, cz, 0, v, 0);
    press.position.set(cx, y, cz);
    rod.position.set(cx, y + 4.8, cz);
  });
  // floor plate marking under crusher
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.6 }));
  plate.rotation.x = -Math.PI / 2;
  plate.position.set(cx, 0.01, cz);
  plate.receiveShadow = true;
  root.add(plate);

  // loop-de-loop
  const r = 9.5,
    N = 44,
    lz = 170,
    lw = 7,
    shift = 8.4;
  const loopMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.7, metalness: 0.2 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xff7a00, roughness: 0.5, emissive: 0x331500 });
  const T = 0.8;
  for (let i = 0; i < N; i++) {
    const phi = ((i + 0.5) / N) * Math.PI * 2;
    const y = r * (1 - Math.cos(phi)),
      z = lz + r * Math.sin(phi);
    const ny = Math.cos(phi),
      nz = -Math.sin(phi);
    const len = ((2 * Math.PI * r) / N) * 1.22;
    const x = -shift / 2 + (phi / (Math.PI * 2)) * shift;
    block(world, root, loopMat, x, y - ny * (T / 2), z - nz * (T / 2), lw / 2, T / 2, len / 2, 0, -phi, 0, 0.9);
    // edge stripes (visual)
    for (const sx of [-1, 1]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.1, len), stripe);
      s.position.set(x + sx * (lw / 2 - 0.2), y + ny * 0.02, z + nz * 0.02);
      s.rotation.set(-phi, 0, 0, "YXZ");
      root.add(s);
    }
  }
  // side rails on loop (keeps car on the track)
  for (const sx of [-1, 1])
    for (let i = 0; i < N; i += 1) {
      const phi = ((i + 0.5) / N) * Math.PI * 2;
      const y = r * (1 - Math.cos(phi)),
        z = lz + r * Math.sin(phi);
      const ny = Math.cos(phi),
        nz = -Math.sin(phi);
      const len = ((2 * Math.PI * r) / N) * 1.22;
      const x = -shift / 2 + (phi / (Math.PI * 2)) * shift + sx * (lw / 2 + 0.2);
      world.addBox(x, y + ny * 0.45, z + nz * 0.45, 0.2, 0.5, len / 2, 0, -phi, 0, 0.3);
    }
  // run-up approach strip
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(10, 150), new THREE.MeshStandardMaterial({ color: 0x2c2f34, roughness: 0.8 }));
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(0, 0.012, 100);
  strip.receiveShadow = true;
  root.add(strip);

  // crash wall + barriers + posts
  block(world, root, concrete, 0, 2, 255, 16, 2, 0.9, 0, 0, 0, 0.8);
  block(world, root, hazMat, 0, 4.4, 255, 16, 0.4, 1, 0, 0, 0, 0.8);
  for (let i = 0; i < 6; i++) block(world, root, concrete, 60 + (i % 2) * 0.5, 0.55, 90 + i * 2.4, 0.35, 0.55, 1.1, 0, 0, 0, 0.7);
  for (let i = 0; i < 7; i++) block(world, root, steel, -90 + i * 2.2, 1.6, 180, 0.28, 1.6, 0.28, 0, 0, 0, 0.5);
  // pyramid of crates
  const crate = new THREE.MeshStandardMaterial({ color: 0xa87a3d, roughness: 0.8 });
  for (let row = 0; row < 4; row++)
    for (let k = 0; k < 4 - row; k++) block(world, root, crate, 55 + (k - (3 - row) / 2) * 1.5, 0.7 + row * 1.4, 160, 0.7, 0.7, 0.7, 0, 0, 0, 0.6);
  // giant half-cylinder style bump boxes (rock pile)
  for (let i = 0; i < 5; i++) block(world, root, concrete, 30 + i * 3.5, 0.5, 20 + (i % 2) * 6, 0.9, 0.5, 0.9, rnd() * 3, 0, 0, 0.8);

  // landmark pillars
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const m = new THREE.Mesh(new THREE.BoxGeometry(6, 30 + rnd() * 60, 6), new THREE.MeshStandardMaterial({ color: 0x6d7580, roughness: 0.9 }));
    m.position.set(Math.cos(a) * 520, 20, Math.sin(a) * 520);
    m.castShadow = false;
    root.add(m);
  }

  return {
    spawn: { x: 0, z: -40, yaw: 0 },
    skyTop: 0x5f9ee8,
    skyHorizon: 0xe3ecf5,
    fog: 0xd3deea,
    fogDensity: 0.0009,
    sunColor: 0xfff1dc,
    sunIntensity: 2.6,
    sunDir: [0.5, 0.8, -0.35],
    hemiSky: 0xbfd9ff,
    hemiGround: 0x6b6f75,
    root,
    dispose: collect(root),
  };
}

// =============== DESERT CANYON ===============
const path = (z: number) => 55 * Math.sin(z / 170) + 22 * Math.sin(z / 63 + 1.3);

function desertHeight(x: number, z: number) {
  const c = path(z);
  const d = Math.abs(x - c);
  let h = (fbm(x * 0.018, z * 0.018, 3) - 0.5) * 9 + (fbm(x * 0.09, z * 0.09, 2) - 0.5) * 1.1;
  const roadW = 1 - sstep(6, 15, d);
  const hump = 3.2 * Math.exp(-(((z - 110) / 8) ** 2)) + 2.4 * Math.exp(-(((z + 40) / 6) ** 2)) + 3.6 * Math.exp(-(((z - 300) / 9) ** 2));
  const roadH = (fbm(z * 0.012, 7.3, 3) - 0.5) * 5 + hump;
  h += (roadH - h) * roadW * 0.85 + hump * roadW * 0.15;
  const wallT = sstep(40, 64, d);
  const strata = fbm(x * 0.012 + 3, z * 0.012 + 9, 4);
  let wall = Math.pow(wallT, 1.35) * (38 + 70 * strata);
  // terraces
  wall = wall * 0.6 + Math.round(wall / 9) * 9 * 0.4 * sstep(0.05, 0.4, wallT) + wall * 0.0;
  const e = Math.max(Math.abs(x), Math.abs(z));
  const boundary = sstep(385, 440, e) * 160;
  return h + wall + boundary;
}

function buildDesert(world: World, root: THREE.Group): MapInfo {
  world.heightFn = desertHeight;
  world.surfaceFn = (x, z) => {
    const d = Math.abs(x - path(z));
    return d < 8 ? 1 : 2;
  };
  const SIZE = 900,
    SEG = 300;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i);
    const h = desertHeight(x, z);
    p.setY(i, h);
    const d = Math.abs(x - path(z));
    const dh = desertHeight(x + 2, z) - desertHeight(x - 2, z);
    const dz = desertHeight(x, z + 2) - desertHeight(x, z - 2);
    const slope = Math.min(1, Math.hypot(dh, dz) / 4);
    const n = fbm(x * 0.2, z * 0.2, 2);
    let r = 0.82 + n * 0.1,
      g = 0.55 + n * 0.1,
      b = 0.33;
    const road = 1 - sstep(5, 9, d);
    r += (0.55 - r) * road;
    g += (0.42 - g) * road;
    b += (0.3 - b) * road;
    const band = 0.5 + 0.5 * Math.sin(h * 0.9 + fbm(x * 0.03, z * 0.03, 2) * 6);
    const rock = sstep(0.25, 0.7, slope);
    r += (0.62 - 0.14 * band - r) * rock;
    g += (0.3 - 0.07 * band - g) * rock;
    b += (0.19 - 0.04 * band - b) * rock;
    col[i * 3] = r;
    col[i * 3 + 1] = g;
    col[i * 3 + 2] = b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }));
  terrain.receiveShadow = true;
  terrain.castShadow = true;
  root.add(terrain);

  // boulders
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x9a5a38, roughness: 0.95, flatShading: true });
  for (let i = 0; i < 90; i++) {
    const z = -400 + rnd() * 800;
    const side = rnd() < 0.5 ? -1 : 1;
    const off = 9 + rnd() * 34;
    const x = path(z) + side * off;
    const s = 0.9 + rnd() * 2.6;
    const sx = s * (0.8 + rnd() * 0.6),
      sy = s * (0.6 + rnd() * 0.5),
      sz = s * (0.8 + rnd() * 0.6);
    const yaw = rnd() * Math.PI;
    const y = desertHeight(x, z) + sy * 0.35;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), rockMat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    world.addBox(x, y, z, sx * 0.62, sy * 0.62, sz * 0.62, yaw, 0, 0, 0.7);
  }
  // a few ramps made of rock slabs & log barrier
  const slab = new THREE.MeshStandardMaterial({ color: 0xb06a42, roughness: 0.95 });
  for (const zz of [-120, 60, 200]) {
    const x = path(zz);
    const a = 14 * (Math.PI / 180);
    const L = 9;
    const h0 = desertHeight(x, zz);
    block(world, root, slab, x, h0 + Math.sin(a) * (L / 2) - 0.2, zz + Math.cos(a) * (L / 2), 3.5, 0.35, L / 2, 0, -a, 0, 0.8);
  }
  // distant mesas
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const h = 60 + rnd() * 70;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(30 + rnd() * 30, 45 + rnd() * 30, h, 7), new THREE.MeshStandardMaterial({ color: 0xa8572f, roughness: 1, flatShading: true }));
    m.position.set(Math.cos(a) * 640, h / 2 - 20, Math.sin(a) * 640);
    root.add(m);
  }
  const z0 = -350;
  const yaw = Math.atan2(path(z0 + 5) - path(z0), 5);
  return {
    spawn: { x: path(z0), z: z0, yaw },
    skyTop: 0x3f86d6,
    skyHorizon: 0xf4dcb4,
    fog: 0xe6cba2,
    fogDensity: 0.0014,
    sunColor: 0xffe2b8,
    sunIntensity: 3.0,
    sunDir: [0.55, 0.65, 0.4],
    hemiSky: 0xd7e7ff,
    hemiGround: 0xa0643c,
    root,
    dispose: collect(root),
  };
}
