// Visual layer for soft-body cars: procedural lofted body panels bound to the NodeBeam lattice (free-form
// deformation), plus high-poly smooth tires with squash-to-ground shader, rims and brake calipers.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Car } from "./car";
import type { VehicleSpec } from "./vehicles";

type RGB = [number, number, number];
const WHITE: RGB = [1, 1, 1];
const DARK: RGB = [0.04, 0.04, 0.045];

class Acc {
  pos: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  idx: number[][] = [];
  vert(x: number, y: number, z: number, c: RGB, u = 0, v = 0) {
    this.pos.push(x, y, z);
    this.col.push(c[0], c[1], c[2]);
    this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }
  tri(mat: number, a: number, b: number, c: number) {
    (this.idx[mat] ??= []).push(a, b, c);
  }
  addGeo(geo: THREE.BufferGeometry, mat: number, color: RGB = WHITE, m?: THREE.Matrix4) {
    if (!geo.index) {
      const g2 = new THREE.BufferGeometry();
      g2.setAttribute("position", geo.attributes.position);
      geo = mergeVertices(g2, 1e-4);
    }
    const p = geo.attributes.position;
    const uv = geo.attributes.uv;
    const off = this.pos.length / 3;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      if (m) v.applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      this.col.push(color[0], color[1], color[2]);
      this.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    }
    const ix = geo.index!;
    const arr = (this.idx[mat] ??= []);
    for (let i = 0; i < ix.count; i++) arr.push(ix.getX(i) + off);
    geo.dispose();
  }
}

const sstep = (t: number) => {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
};
const spow = (c: number, e: number) => Math.sign(c) * Math.pow(Math.abs(c), e);

function keyInterp(keys: number[][], z: number, col: number) {
  // keys sorted ascending by z
  if (z <= keys[0][0]) return keys[0][col];
  for (let i = 0; i < keys.length - 1; i++) {
    if (z <= keys[i + 1][0]) {
      const t = (z - keys[i][0]) / (keys[i + 1][0] - keys[i][0]);
      return keys[i][col] + (keys[i + 1][col] - keys[i][col]) * sstep(t);
    }
  }
  return keys[keys.length - 1][col];
}

interface LoftOpts {
  z0: number;
  z1: number;
  nz: number;
  th0: number;
  th1: number;
  nth: number;
  e: number;
  prof: (z: number) => { w: number; yb: number; yt: number };
  matAt: (zn: number, th: number, z: number) => number;
  colorAt?: (x: number, y: number, z: number) => RGB;
  caps?: number; // material for end caps (full rings only)
}

function loft(acc: Acc, o: LoftOpts) {
  const base = acc.pos.length / 3;
  const ring = o.nth + 1;
  for (let i = 0; i <= o.nz; i++) {
    const zn = i / o.nz;
    const z = o.z0 + (o.z1 - o.z0) * zn;
    const { w, yb, yt } = o.prof(z);
    const cy = (yb + yt) / 2,
      h = Math.max(0.001, (yt - yb) / 2);
    for (let j = 0; j <= o.nth; j++) {
      const th = o.th0 + ((o.th1 - o.th0) * j) / o.nth;
      const x = w * spow(Math.cos(th), o.e);
      const y = cy + h * spow(Math.sin(th), o.e);
      acc.vert(x, y, z, o.colorAt ? o.colorAt(x, y, z) : WHITE, j / o.nth, zn);
    }
  }
  for (let i = 0; i < o.nz; i++)
    for (let j = 0; j < o.nth; j++) {
      const a = base + i * ring + j,
        b = a + 1,
        c = a + ring,
        d = c + 1;
      const th = o.th0 + ((o.th1 - o.th0) * (j + 0.5)) / o.nth;
      const zn = (i + 0.5) / o.nz;
      const m = o.matAt(zn, th, o.z0 + (o.z1 - o.z0) * zn);
      if (m < 0) continue;
      acc.tri(m, a, b, c);
      acc.tri(m, b, d, c);
    }
  if (o.caps !== undefined) {
    for (const end of [0, 1]) {
      const z = end ? o.z1 : o.z0;
      const { w, yb, yt } = o.prof(z);
      const cy = (yb + yt) / 2,
        h = (yt - yb) / 2;
      const c0 = acc.vert(0, cy, z, o.colorAt ? o.colorAt(0, cy, z) : WHITE);
      const r0 = acc.pos.length / 3;
      for (let j = 0; j <= o.nth; j++) {
        const th = o.th0 + ((o.th1 - o.th0) * j) / o.nth;
        const x = w * spow(Math.cos(th), o.e),
          y = cy + h * spow(Math.sin(th), o.e);
        acc.vert(x, y, z, o.colorAt ? o.colorAt(x, y, z) : WHITE);
      }
      for (let j = 0; j < o.nth; j++) {
        if (end) acc.tri(o.caps, c0, r0 + j, r0 + j + 1);
        else acc.tri(o.caps, c0, r0 + j + 1, r0 + j);
      }
    }
  }
}

const M = new THREE.Matrix4();
const box = (acc: Acc, mat: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, c: RGB = WHITE, r = 0.04, rotX = 0, rotY = 0, rotZ = 0) => {
  const seg = Math.max(2, Math.min(8, Math.ceil(Math.max(sx, sy, sz) / 0.35)));
  const g = new RoundedBoxGeometry(sx, sy, sz, seg, Math.min(r, Math.min(sx, sy, sz) * 0.45));
  M.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ)), new THREE.Vector3(1, 1, 1));
  acc.addGeo(g, mat, c, M);
};
const ell = (acc: Acc, mat: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, c: RGB = WHITE) => {
  const g = new THREE.SphereGeometry(1, 14, 10);
  M.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(rx, ry, rz));
  acc.addGeo(g, mat, c, M);
};
// cylinder along axis 'x' | 'y' | 'z'
const cyl = (acc: Acc, mat: number, x: number, y: number, z: number, r0: number, r1: number, h: number, axis: "x" | "y" | "z", c: RGB = WHITE) => {
  const g = new THREE.CylinderGeometry(r0, r1, h, 20, Math.max(1, Math.ceil(h / 0.4)));
  const q = new THREE.Quaternion();
  if (axis === "x") q.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
  if (axis === "z") q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  M.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
  acc.addGeo(g, mat, c, M);
};
const tube = (acc: Acc, mat: number, pts: number[][], r: number, c: RGB = WHITE) => {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, "catmullrom", 0.05);
  const g = new THREE.TubeGeometry(curve, Math.max(6, pts.length * 5), r, 8, false);
  acc.addGeo(g, mat, c);
};

// ---------------- body construction ----------------
export function buildBody(spec: VehicleSpec): Acc {
  const acc = new Acc();
  const b = spec.body;
  const keys = [...b.lower].sort((p, q) => p[0] - q[0]);
  const zMin = keys[0][0],
    zMax = keys[keys.length - 1][0];
  const wAt = (z: number) => {
    let w = keyInterp(keys, z, 1);
    const r = 0.38;
    const d = Math.min(z - zMin, zMax - z);
    if (d < r) w *= 0.55 + 0.45 * Math.sqrt(Math.max(0, 1 - ((r - d) / r) ** 2));
    return w;
  };
  const ytAt = (z: number) => keyInterp(keys, z, 2);
  const cab = b.cab;
  const kind = b.kind;
  const S = spec.sec.length;
  const zF = zMax,
    zR = zMin;
  const hwF = keyInterp(keys, zF - 0.4, 1);
  const hwR = keyInterp(keys, zR + 0.4, 1);
  const isCab = (z: number) => !!cab && z < cab.zf && z > cab.zr;
  const police = kind === "police";
  const muscle = kind === "muscle";

  // lower body
  if (kind === "buggy") {
    // open tub
    loft(acc, {
      z0: zR, z1: zF, nz: 30, th0: 0, th1: Math.PI * 2, nth: 28, e: 0.45,
      prof: (z) => ({ w: wAt(z), yb: b.yb, yt: ytAt(z) }),
      matAt: (_zn, th) => (Math.sin(th) < -0.2 ? 2 : Math.sin(th) > 0.6 ? 6 : 0),
      caps: 0,
    });
  } else {
    loft(acc, {
      z0: zR, z1: zF, nz: 64, th0: 0, th1: Math.PI * 2, nth: 44, e: b.e,
      prof: (z) => ({ w: wAt(z), yb: b.yb, yt: ytAt(z) }),
      matAt: (_zn, th, z) => {
        const s = Math.sin(th);
        if (s < -0.35) return 2; // underside
        if (kind === "semi" && z < -0.35) return 2; // chassis rails under cargo
        if (s > 0.55) {
          if (isCab(z) && kind !== "semi") return 6;
          if (kind === "pickup" && z < -1.28) return 6; // bed liner
        }
        return 0;
      },
      colorAt: (x, y, z) => {
        if (police) return z > 0.75 || z < -1.65 ? DARK : WHITE;
        if (muscle && Math.abs(x) < 0.2 && y > 0.8) return DARK;
        return WHITE;
      },
      caps: 0,
    });
  }

  // greenhouse
  if (cab) {
    const semi = kind === "semi";
    const h0 = cab.roof - b.belt;
    const pf = (u: number) => Math.max(0.025, sstep(u / cab.a) * (1 - sstep((u - cab.b) / (1 - cab.b))));
    loft(acc, {
      z0: cab.zr, z1: cab.zf, nz: 34, th0: 0, th1: Math.PI, nth: 22, e: semi ? 0.35 : 0.55,
      prof: (z) => {
        const u = 1 - (z - cab.zr) / (cab.zf - cab.zr); // 0 at front
        const p = pf(u);
        return { w: cab.hw * (0.9 + 0.1 * p), yb: b.belt - h0 * p, yt: b.belt + h0 * p };
      },
      matAt: (zn, th, z) => {
        const u = 1 - zn;
        const p = pf(u);
        const roofBand = th > 0.2 * Math.PI && th < 0.8 * Math.PI;
        if (p > 0.9 && roofBand) return 0;
        if (Math.abs(u - (kind === "pickup" ? 0.5 : 0.52)) < 0.014 && !semi) return 0;
        void z;
        return 1;
      },
      colorAt: (x, y, z) => {
        if (police) return z < 1.1 && z > -1.4 ? WHITE : WHITE;
        void x; void y;
        return WHITE;
      },
    });
  }

  const topAt = ytAt;
  // headlights / tail lights / grille / bumpers
  if (kind !== "buggy") {
    const hy = topAt(zF - 0.35) - 0.14;
    const hx = hwF * 0.66;
    if (kind === "semi") {
      box(acc, 3, 0, 1.0, zF + 0.0, hwF * 1.9, 0.5, 0.4, WHITE, 0.08);
      box(acc, 3, 0, 1.55, zF - 0.1, hwF * 1.2, 0.9, 0.12, WHITE, 0.04);
      for (const sx of [-1, 1]) ell(acc, 4, sx * hx, 1.7, zF - 0.1, 0.17, 0.2, 0.1);
    } else {
      for (const sx of [-1, 1]) ell(acc, 4, sx * hx, hy, zF - 0.12, 0.17, 0.09, 0.12);
      box(acc, 2, 0, hy - 0.02, zF - 0.06, hwF * 0.8, 0.16, 0.06, WHITE, 0.03); // grille
      box(acc, muscle || kind === "pickup" ? 3 : 2, 0, b.yb + 0.17, zF - 0.02, hwF * 2.0, 0.2, 0.22, WHITE, 0.08);
      box(acc, muscle || kind === "pickup" ? 3 : 2, 0, b.yb + 0.17, zR + 0.02, hwR * 2.0, 0.2, 0.22, WHITE, 0.08);
    }
    const ty = kind === "pickup" ? 1.15 : topAt(zR + 0.3) - 0.14;
    for (const sx of [-1, 1]) box(acc, 5, sx * hwR * 0.72, ty, zR + 0.04, 0.34, 0.1, 0.06, WHITE, 0.02);
    if (kind === "semi") {
      for (const sx of [-1, 1]) box(acc, 5, sx * 1.0, 1.2, zR + 0.04, 0.3, 0.14, 0.06, WHITE, 0.02);
    }
    // wheel arches (dark discs)
    spec.axles.forEach((ax) => {
      const sec = spec.sec[ax.sec];
      for (const sx of [-1, 1]) {
        cyl(acc, 2, sx * (sec[1] * 0.97 + 0.0), spec.wheelR + 0.07, sec[0], spec.wheelR * 1.2, spec.wheelR * 1.2, 0.05, "x");
      }
    });
    // mirrors
    if (cab) {
      const mz = cab.zf - 0.15;
      for (const sx of [-1, 1]) box(acc, 0, sx * (cab.hw + 0.18), b.belt + 0.12, mz, 0.1, 0.1, 0.16, WHITE, 0.03);
    }
    // door seams
    if (cab && kind !== "semi") {
      const dz = [cab.zf - 0.08, (cab.zf + cab.zr) / 2, cab.zr + 0.1];
      for (const sx of [-1, 1])
        for (const z of dz) box(acc, 2, sx * (wAt(z) + 0.004), (b.yb + b.belt) / 2 + 0.05, z, 0.01, (b.belt - b.yb) * 0.7, 0.012, WHITE, 0.003);
    }
    // interior
    if (cab) {
      const rh = cab.roof - b.belt;
      const bh = Math.min(0.55, rh * 0.62);
      const sz = (cab.zf + cab.zr) / 2 + 0.1;
      for (const sx of [-1, 1]) {
        box(acc, 6, sx * 0.4, b.belt + 0.1, sz - 0.1, 0.42, 0.12, 0.5, WHITE, 0.05);
        box(acc, 6, sx * 0.4, b.belt + 0.1 + bh / 2, sz - 0.34, 0.42, bh, 0.12, WHITE, 0.05, -0.15);
      }
      box(acc, 6, 0, b.belt + 0.06, cab.zf - 0.25, cab.hw * 1.8, 0.2, 0.4, WHITE, 0.06);
      box(acc, 6, 0, b.belt + 0.1 + bh / 2, cab.zr + 0.25, cab.hw * 1.7, bh, 0.25, WHITE, 0.05);
    }
  }

  // kind-specific extras
  switch (kind) {
    case "muscle": {
      box(acc, 0, 0, topAt(1.2) + 0.05, 1.25, 0.62, 0.1, 0.9, WHITE, 0.05);
      box(acc, 2, 0, topAt(1.2) + 0.1, 1.55, 0.44, 0.04, 0.2, WHITE, 0.02);
      for (const sx of [-1, 1]) cyl(acc, 3, sx * 0.55, 0.3, zR - 0.02, 0.06, 0.06, 0.3, "z");
      break;
    }
    case "coupe": {
      const zz = zR + 0.22;
      for (const sx of [-1, 1]) box(acc, 2, sx * 0.55, topAt(zz) + 0.12, zz, 0.06, 0.28, 0.12, WHITE, 0.02);
      box(acc, 0, 0, topAt(zz) + 0.3, zz - 0.04, 1.6, 0.05, 0.38, WHITE, 0.02);
      for (const sx of [-1, 1]) box(acc, 0, sx * 0.82, topAt(zz) + 0.32, zz - 0.04, 0.04, 0.16, 0.4, WHITE, 0.01);
      box(acc, 2, 0, b.yb + 0.05, zF - 0.1, hwF * 1.9, 0.07, 0.3, WHITE, 0.02);
      for (const sx of [-1, 1]) cyl(acc, 3, sx * 0.35, 0.3, zR - 0.02, 0.05, 0.05, 0.3, "z");
      break;
    }
    case "pickup": {
      for (const sx of [-1, 1]) box(acc, 0, sx * (wAt(-2) - 0.03), 1.2, -2.0, 0.08, 0.32, 1.65, WHITE, 0.03);
      box(acc, 0, 0, 1.2, zR + 0.1, wAt(zR + 0.1) * 2 - 0.12, 0.34, 0.08, WHITE, 0.03);
      box(acc, 0, 0, 1.2, -1.28, wAt(-1.3) * 2 - 0.1, 0.34, 0.08, WHITE, 0.03);
      box(acc, 3, 0, 0.62, zF + 0.04, hwF * 1.6, 0.1, 0.1, WHITE, 0.04);
      for (const sx of [-1, 1]) box(acc, 3, sx * 0.5, 1.0, zF - 0.06, 0.05, 0.5, 0.05, WHITE, 0.02);
      break;
    }
    case "police": {
      const lz = (b.cab!.zf + b.cab!.zr) / 2 + 0.1;
      box(acc, 2, 0, b.cab!.roof + 0.04, lz, 1.0, 0.06, 0.34, WHITE, 0.02);
      for (const sx of [-1, 1]) box(acc, sx > 0 ? 8 : 7, sx * 0.25, b.cab!.roof + 0.11, lz, 0.45, 0.1, 0.3, WHITE, 0.04);
      box(acc, 2, 0, 0.55, zF + 0.0, hwF * 1.5, 0.12, 0.16, WHITE, 0.05);
      break;
    }
    case "semi": {
      // cargo box + stacks + tanks
      box(acc, 0, 0, 2.7, -3.9, 2.5, 2.8, 6.2, WHITE, 0.09);
      box(acc, 2, 0, 1.0, -3.9, 2.0, 0.2, 6.2, WHITE, 0.03);
      for (const sx of [-1, 1]) {
        cyl(acc, 3, sx * 1.12, 2.5, -0.35, 0.08, 0.08, 2.4, "y");
        cyl(acc, 3, sx * 1.1, 0.9, 0.9, 0.3, 0.3, 1.1, "x");
        box(acc, 0, sx * 1.1, 1.05, 3.9, 0.45, 0.35, 1.2, WHITE, 0.08);
      }
      box(acc, 0, 0, 3.0, 2.0, 1.9, 0.12, 0.5, WHITE, 0.05);
      break;
    }
    case "buggy": {
      const col: RGB = WHITE;
      const R = 0.045;
      const hw = 0.55;
      const pts = (xs: number, ...p: number[][]) => p.map((q) => [xs * q[0], q[1], q[2]]);
      for (const sx of [-1, 1]) {
        tube(acc, 0, pts(sx, [hw, 0.65, 0.95], [hw, 1.28, 0.35], [hw, 1.32, -0.55], [hw, 0.7, -1.0]), R, col);
        tube(acc, 0, pts(sx, [hw, 0.62, 0.8], [hw * 0.9, 1.0, 0.7], [hw, 1.28, 0.35]), R, col);
        tube(acc, 0, pts(sx, [hw, 0.62, -0.5], [hw, 1.0, -1.05], [hw, 1.1, -1.45]), R, col);
        tube(acc, 0, pts(sx, [hw, 0.62, 1.45], [hw * 0.8, 0.8, 1.5], [hw * 0.8, 0.82, 1.1]), R, col);
      }
      tube(acc, 0, [[-hw, 1.28, 0.35], [0, 1.34, 0.35], [hw, 1.28, 0.35]], R, col);
      tube(acc, 0, [[-hw, 1.32, -0.55], [0, 1.36, -0.55], [hw, 1.32, -0.55]], R, col);
      tube(acc, 0, [[-hw, 1.0, 0.8], [0, 1.05, 0.8], [hw, 1.0, 0.8]], R, col);
      for (const sx of [-1, 1]) {
        box(acc, 6, sx * 0.3, 0.72, -0.05, 0.4, 0.1, 0.5, WHITE, 0.04);
        box(acc, 6, sx * 0.3, 1.05, -0.35, 0.4, 0.55, 0.1, WHITE, 0.04, -0.15);
        box(acc, 0, sx * 0.82, 0.88, 1.15, 0.5, 0.05, 0.95, WHITE, 0.02);
        box(acc, 0, sx * 0.86, 0.86, -1.2, 0.5, 0.05, 0.95, WHITE, 0.02);
        ell(acc, 4, sx * 0.4, 0.8, 1.78, 0.14, 0.1, 0.1);
      }
      box(acc, 2, 0, 0.8, -1.35, 0.7, 0.45, 0.6, WHITE, 0.06);
      for (const sx of [-1, 1]) cyl(acc, 3, sx * 0.15, 0.85, -1.8, 0.05, 0.05, 0.35, "z");
      box(acc, 0, 0, 1.3, -1.95, 1.4, 0.05, 0.35, WHITE, 0.02);
      for (const sx of [-1, 1]) box(acc, 2, sx * 0.55, 1.1, -1.9, 0.05, 0.4, 0.05, WHITE, 0.01);
      box(acc, 5, 0, 0.7, -1.88, 0.8, 0.08, 0.05, WHITE, 0.02);
      break;
    }
  }
  void S;
  return acc;
}

// ---------------- FFD binding ----------------
export function bind(sec: number[][], x: number, y: number, z: number) {
  const S = sec.length;
  let s = S - 2;
  for (let i = 0; i < S - 1; i++)
    if (z >= sec[i + 1][0]) {
      s = i;
      break;
    }
  const A = sec[s],
    B = sec[s + 1];
  const u = (A[0] - z) / (A[0] - B[0]);
  const lerp = (a: number, b: number) => a + (b - a) * u;
  const hw = lerp(A[1], B[1]),
    y0 = lerp(A[2], B[2]),
    y1 = lerp(A[3], B[3]),
    y2 = lerp(A[4], B[4]);
  const t = (x + hw) / (2 * hw);
  let lev: number, v: number;
  if (y < y1) {
    lev = 0;
    v = (y - y0) / (y1 - y0);
  } else {
    lev = 1;
    v = (y - y1) / (y2 - y1);
  }
  return { cell: s * 2 + lev, u, v, t };
}

// ---------------- tires & wheels ----------------
function treadTexture(offroad: boolean) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#808080";
  g.fillRect(0, 0, 1024, 256);
  const y0 = 256 * 0.3,
    y1 = 256 * 0.7;
  g.fillStyle = "#2a2a2a";
  if (offroad) {
    for (let i = 0; i < 28; i++) {
      const x = (i / 28) * 1024;
      g.fillRect(x + 3, y0, 15, y1 - y0);
      g.save();
      g.fillStyle = "#e0e0e0";
      g.beginPath();
      g.moveTo(x + 20, y0);
      g.lineTo(x + 36, 128 - 2);
      g.lineTo(x + 36, 128 + 2);
      g.lineTo(x + 20, y1);
      g.fill();
      g.restore();
    }
    g.fillStyle = "#3a3a3a";
    g.fillRect(0, 128 - 3, 1024, 6);
  } else {
    g.fillStyle = "#1e1e1e";
    for (const f of [0.34, 0.46, 0.54, 0.66]) g.fillRect(0, 256 * f - 3, 1024, 7);
    g.fillStyle = "#303030";
    for (let i = 0; i < 64; i++) {
      const x = (i / 64) * 1024;
      g.fillRect(x, 256 * 0.34, 3, 256 * 0.32);
    }
  }
  // sidewall ribs
  g.fillStyle = "#b0b0b0";
  for (const f of [0.1, 0.14, 0.86, 0.9]) g.fillRect(0, 256 * f, 1024, 2);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function tireGeometry(R: number, W: number) {
  const Rr = R * 0.63;
  const rc = W * 0.3;
  const pts: THREE.Vector2[] = [];
  const hw = W / 2;
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    pts.push(new THREE.Vector2(Rr + (R - rc - Rr) * t, -hw * (0.9 + 0.1 * Math.sin(Math.PI * t * 0.5 + 0.0) )));
  }
  for (let i = 1; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2);
    pts.push(new THREE.Vector2(R - rc + Math.cos(a) * rc, -hw + rc + Math.sin(a) * rc));
  }
  for (let i = 1; i <= 8; i++) {
    const y = -hw + rc + ((W - 2 * rc) * i) / 8;
    pts.push(new THREE.Vector2(R - 0.012 * (y / hw) ** 2, y));
  }
  for (let i = 1; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    pts.push(new THREE.Vector2(R - rc + Math.cos(a) * rc, hw - rc + Math.sin(a) * rc));
  }
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    pts.push(new THREE.Vector2(R - rc + (Rr - (R - rc)) * t, hw * (0.9 + 0.1 * Math.cos(Math.PI * t * 0.5))));
  }
  const g = new THREE.LatheGeometry(pts, 36);
  g.rotateZ(-Math.PI / 2);
  return g;
}

export interface WheelVis {
  group: THREE.Group;
  spin: THREE.Group;
  caliper: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  plane: { value: THREE.Vector4 };
  side: number;
}

function buildWheel(spec: VehicleSpec, side: number, tex: THREE.Texture, rimMat: THREE.Material, discMat: THREE.Material, calMat: THREE.Material): WheelVis {
  const R = spec.wheelR,
    W = spec.wheelW;
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  const spin = new THREE.Group();
  group.add(spin);
  const plane = { value: new THREE.Vector4(0, 1, 0, -1e6) };
  const mat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.92, metalness: 0, map: tex, bumpMap: tex, bumpScale: 2.2, flatShading: false });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPlane = plane;
    sh.vertexShader = "uniform vec4 uPlane;\n" + sh.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
       {
         vec4 wp = modelMatrix * vec4(transformed, 1.0);
         float dd = dot(uPlane.xyz, wp.xyz) - uPlane.w;
         if (dd < 0.0) {
           wp.xyz -= uPlane.xyz * dd;
           transformed = (inverse(modelMatrix) * wp).xyz;
         }
       }`
    );
  };
  const tire = new THREE.Mesh(tireGeometry(R, W), mat);
  tire.castShadow = true;
  spin.add(tire);
  // rim barrel
  const Rr = R * 0.63;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(Rr * 0.97, Rr * 0.97, W * 0.9, 36, 1, true).rotateZ(Math.PI / 2), rimMat);
  spin.add(barrel);
  // rim face (dished) + spokes + hub
  const face = new THREE.Mesh(new THREE.CylinderGeometry(Rr * 0.97, Rr * 0.35, W * 0.12, 36).rotateZ(-Math.PI / 2), rimMat);
  face.position.x = W * 0.34;
  spin.add(face);
  const nSp = spec.offroadTires ? 6 : 5;
  for (let i = 0; i < nSp; i++) {
    const sp = new THREE.Mesh(new RoundedBoxGeometry(W * 0.1, Rr * 0.75, Rr * 0.2, 2, 0.02), rimMat);
    const a = (i / nSp) * Math.PI * 2;
    sp.position.set(W * 0.42, Math.cos(a) * Rr * 0.55, Math.sin(a) * Rr * 0.55);
    sp.rotation.x = -a;
    spin.add(sp);
  }
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(Rr * 0.2, Rr * 0.2, W * 0.1, 20).rotateZ(Math.PI / 2), discMat);
  cap.position.x = W * 0.46;
  spin.add(cap);
  // brake disc
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(Rr * 0.82, Rr * 0.82, 0.028, 32).rotateZ(Math.PI / 2), discMat);
  disc.position.x = W * 0.16;
  spin.add(disc);
  // caliper (does not spin)
  const caliper = new THREE.Mesh(new RoundedBoxGeometry(0.07, Rr * 0.34, Rr * 0.5, 2, 0.02), calMat);
  caliper.position.set(W * 0.16, side * Rr * 0.66, Rr * 0.28);
  group.add(caliper);
  return { group, spin, caliper, mat, plane, side };
}

// ---------------- CarVisual ----------------
export class CarVisual {
  group = new THREE.Group();
  body: THREE.Mesh;
  geo: THREE.BufferGeometry;
  wheels: WheelVis[] = [];
  mats: THREE.Material[];
  paint: THREE.MeshPhysicalMaterial;
  glass: THREE.MeshPhysicalMaterial;
  tail: THREE.MeshStandardMaterial;
  lightR: THREE.MeshStandardMaterial;
  lightB: THREE.MeshStandardMaterial;
  steerWheel: THREE.Group;
  nV: number;
  bc: Uint16Array;
  bu: Float32Array;
  bu0: Float32Array;
  bv: Float32Array;
  bt: Float32Array;
  shattered = false;
  private posArr: Float32Array;
  private tmpV = [0, 0, 0];

  constructor(public spec: VehicleSpec, env: THREE.Texture | null) {
    const acc = buildBody(spec);
    const pos = new Float32Array(acc.pos);
    const nV = (this.nV = pos.length / 3);
    this.bc = new Uint16Array(nV);
    this.bu = new Float32Array(nV);
    this.bv = new Float32Array(nV);
    this.bt = new Float32Array(nV);
    for (let i = 0; i < nV; i++) {
      const r = bind(spec.sec, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      this.bc[i] = r.cell;
      this.bu[i] = r.u;
      this.bv[i] = r.v;
      this.bt[i] = r.t;
    }
    this.bu0 = this.bu.slice();
    const geo = (this.geo = new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nV * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(acc.col), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(acc.uv), 2));
    const all: number[] = [];
    let start = 0;
    const used: number[] = [];
    for (let m = 0; m < 9; m++) {
      const ix = acc.idx[m];
      if (!ix || !ix.length) continue;
      geo.addGroup(start, ix.length, used.length);
      used.push(m);
      all.push(...ix);
      start += ix.length;
    }
    geo.setIndex(all);
    this.posArr = pos;

    const ei = 0.9;
    this.paint = new THREE.MeshPhysicalMaterial({ color: spec.color, metalness: 0.5, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06, vertexColors: true, side: THREE.DoubleSide, envMap: env, envMapIntensity: ei });
    this.glass = new THREE.MeshPhysicalMaterial({ color: 0x0c1824, metalness: 0.85, roughness: 0.06, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, envMap: env, envMapIntensity: 1.3 });
    this.tail = new THREE.MeshStandardMaterial({ color: 0x440000, emissive: 0xff1010, emissiveIntensity: 0.5 });
    this.lightR = new THREE.MeshStandardMaterial({ color: 0x440000, emissive: 0xff0000, emissiveIntensity: 1.5 });
    this.lightB = new THREE.MeshStandardMaterial({ color: 0x000044, emissive: 0x0044ff, emissiveIntensity: 0.1 });
    const all9: THREE.Material[] = [
      this.paint,
      this.glass,
      new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.65, metalness: 0.25 }),
      new THREE.MeshStandardMaterial({ color: 0xd0d4da, roughness: 0.14, metalness: 1, envMap: env }),
      new THREE.MeshStandardMaterial({ color: 0xffffee, emissive: 0xfff0c0, emissiveIntensity: 1.6 }),
      this.tail,
      new THREE.MeshStandardMaterial({ color: 0x232326, roughness: 0.95, side: THREE.DoubleSide }),
      this.lightR,
      this.lightB,
    ];
    this.mats = used.map((m) => all9[m]);
    this.body = new THREE.Mesh(geo, this.mats);
    this.body.frustumCulled = false;
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    this.group.add(this.body);

    // wheels
    const tex = treadTexture(spec.offroadTires);
    const rimMat = new THREE.MeshStandardMaterial({ color: spec.offroadTires ? 0x30343a : 0xc4c8ce, metalness: 0.95, roughness: 0.25, envMap: env });
    const discMat = new THREE.MeshStandardMaterial({ color: 0x777b80, metalness: 0.9, roughness: 0.4, envMap: env });
    const calMat = new THREE.MeshStandardMaterial({ color: 0xd01010, roughness: 0.45, metalness: 0.3 });
    spec.axles.forEach((_, ai) => {
      for (const side of [-1, 1]) {
        const w = buildWheel(spec, side, tex, rimMat, discMat, calMat);
        this.wheels.push(w);
        this.group.add(w.group);
        void ai;
      }
    });
    // steering wheel
    this.steerWheel = new THREE.Group();
    const tor = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.017, 8, 24), new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.6 }));
    this.steerWheel.add(tor);
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.025, 0.02), tor.material);
    this.steerWheel.add(sp);
    this.steerWheel.matrixAutoUpdate = false;
    this.steerWheel.visible = !!spec.body.cab || spec.body.kind === "buggy";
    this.group.add(this.steerWheel);
  }

  restoreSevered() {
    this.bu.set(this.bu0);
  }

  shatter(glassCanvas: THREE.Texture) {
    if (this.shattered) return;
    this.shattered = true;
    this.glass.map = glassCanvas;
    this.glass.opacity = 0.8;
    this.glass.color.set(0x9fb4c4);
    this.glass.needsUpdate = true;
  }
  unshatter() {
    this.shattered = false;
    this.glass.map = null;
    this.glass.opacity = 0.55;
    this.glass.color.set(0x0c1824);
    this.glass.needsUpdate = true;
  }

  update(car: Car, time: number) {
    const p = car.sb.pos;
    const arr = this.posArr;
    const bc = this.bc,
      bu = this.bu,
      bv = this.bv,
      bt = this.bt;
    if (car.severedDirty) {
      for (let i = 0; i < this.nV; i++) {
        const s = bc[i] >> 1;
        if (car.severed[s]) bu[i] = this.bu0[i] < 0.5 ? 0 : 1;
      }
      car.severedDirty = false;
    }
    // FFD: trilinear interpolation of the 8 lattice nodes
    for (let i = 0; i < this.nV; i++) {
      const cell = bc[i];
      const base = ((cell >> 1) * 6 + (cell & 1) * 2) * 3;
      const u = bu[i],
        v = bv[i],
        t = bt[i];
      const iu = 1 - u,
        iv = 1 - v,
        it = 1 - t;
      const w0 = iu * iv * it,
        w1 = iu * iv * t,
        w2 = iu * v * it,
        w3 = iu * v * t,
        w4 = u * iv * it,
        w5 = u * iv * t,
        w6 = u * v * it,
        w7 = u * v * t;
      const o0 = base,
        o1 = base + 3,
        o2 = base + 6,
        o3 = base + 9,
        o4 = base + 18,
        o5 = base + 21,
        o6 = base + 24,
        o7 = base + 27;
      const k = i * 3;
      arr[k] = w0 * p[o0] + w1 * p[o1] + w2 * p[o2] + w3 * p[o3] + w4 * p[o4] + w5 * p[o5] + w6 * p[o6] + w7 * p[o7];
      arr[k + 1] = w0 * p[o0 + 1] + w1 * p[o1 + 1] + w2 * p[o2 + 1] + w3 * p[o3 + 1] + w4 * p[o4 + 1] + w5 * p[o5 + 1] + w6 * p[o6 + 1] + w7 * p[o7 + 1];
      arr[k + 2] = w0 * p[o0 + 2] + w1 * p[o1 + 2] + w2 * p[o2 + 2] + w3 * p[o3 + 2] + w4 * p[o4 + 2] + w5 * p[o5 + 2] + w6 * p[o6 + 2] + w7 * p[o7 + 2];
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();

    // wheels
    const X = new THREE.Vector3(),
      Y = new THREE.Vector3(),
      Z = new THREE.Vector3();
    car.wheels.forEach((w, i) => {
      const wv = this.wheels[i];
      const h3 = w.hub * 3;
      X.set(w.ax * wv.side, w.ay * wv.side, w.az * wv.side);
      Z.set(w.hx, w.hy, w.hz);
      Y.crossVectors(Z, X);
      wv.group.matrix.makeBasis(X, Y, Z).setPosition(p[h3], p[h3 + 1], p[h3 + 2]);
      wv.group.matrixWorldNeedsUpdate = true;
      wv.spin.rotation.x = w.angle * wv.side;
      wv.plane.value.set(w.nx, w.ny, w.nz, w.planeD);
    });
    // steering wheel
    if (this.steerWheel.visible) {
      const b = this.spec.body;
      const cz = b.cab ? b.cab.zf - 0.06 : 0.6;
      const cy = b.cab ? b.belt + Math.min(0.34, (b.cab.roof - b.belt) * 0.5) : 1.09;
      const tp = this.tmpV;
      car.localToWorld(-0.38, cy, cz, tp);
      X.set(car.rx, car.ry, car.rz);
      Y.set(car.ux, car.uy, car.uz);
      Z.set(car.fx, car.fy, car.fz);
      this.steerWheel.matrix.makeBasis(X, Y, Z);
      const rot = new THREE.Matrix4().makeRotationX(-0.9).multiply(new THREE.Matrix4().makeRotationZ(-car.steerAngle * 3.2));
      this.steerWheel.matrix.multiply(rot).setPosition(tp[0], tp[1], tp[2]);
      this.steerWheel.matrixWorldNeedsUpdate = true;
    }
    // lights
    this.tail.emissiveIntensity = 0.45 + car.brake * 1.8 + (car.gear < 0 ? 0.6 : 0);
    const ph = Math.floor(time * 6) % 2;
    this.lightR.emissiveIntensity = this.spec.body.kind === "police" ? (ph ? 2.5 : 0.1) : 1;
    this.lightB.emissiveIntensity = this.spec.body.kind === "police" ? (ph ? 0.1 : 2.5) : 0.1;
  }

  dispose() {
    this.geo.dispose();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m !== this.body) {
        m.geometry.dispose();
      }
    });
  }
}

export function makeCrackTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(200,220,235,0.35)";
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(255,255,255,0.85)";
  g.lineWidth = 1;
  for (let k = 0; k < 4; k++) {
    const cx = Math.random() * 256,
      cy = Math.random() * 256;
    for (let i = 0; i < 16; i++) {
      let x = cx,
        y = cy;
      const a = Math.random() * Math.PI * 2;
      g.beginPath();
      g.moveTo(x, y);
      for (let s = 0; s < 7; s++) {
        x += Math.cos(a + (Math.random() - 0.5) * 0.7) * 24;
        y += Math.sin(a + (Math.random() - 0.5) * 0.7) * 24;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
