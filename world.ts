// Physics world: analytic heightfield ground + oriented-box (OBB) colliders stored in a flat Float32Array.
// Pure TypeScript (no three.js) so it can be unit-tested headlessly.

const S = 20; // OBB stride
// layout: 0-2 center | 3-5 half extents | 6-8 axisX | 9-11 axisY | 12-14 axisZ | 15-17 velocity | 18 bound radius | 19 friction

export type HeightFn = (x: number, z: number) => number;

function mul3(a: number[], b: number[]): number[] {
  const o = new Array(9).fill(0);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) o[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c];
  return o;
}

export class World {
  cap = 400;
  data = new Float32Array(this.cap * S);
  count = 0;
  active = new Int32Array(this.cap);
  nActive = 0;
  time = 0;
  heightFn: HeightFn = () => 0;
  surfaceFn: (x: number, z: number) => number = () => 0;
  updaters: ((t: number, dt: number) => void)[] = [];

  clear() {
    this.count = 0;
    this.nActive = 0;
    this.updaters = [];
    this.heightFn = () => 0;
    this.surfaceFn = () => 0;
    this.time = 0;
  }

  height(x: number, z: number) {
    return this.heightFn(x, z);
  }
  surface(x: number, z: number) {
    return this.surfaceFn(x, z);
  }

  /** Writes ground normal into out[0..2] */
  normal(x: number, z: number, out: ArrayLike<number> & { [i: number]: number }) {
    const e = 0.3;
    const hx = this.heightFn(x + e, z) - this.heightFn(x - e, z);
    const hz = this.heightFn(x, z + e) - this.heightFn(x, z - e);
    const nx = -hx / (2 * e),
      nz = -hz / (2 * e);
    const inv = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
    out[0] = nx * inv;
    out[1] = inv;
    out[2] = nz * inv;
  }

  addBox(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw = 0, pitch = 0, roll = 0, mu = 0.7) {
    if (this.count >= this.cap) return -1;
    const i = this.count++;
    const o = i * S;
    const d = this.data;
    const cyw = Math.cos(yaw),
      syw = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch),
      cr = Math.cos(roll),
      sr = Math.sin(roll);
    const Ry = [cyw, 0, syw, 0, 1, 0, -syw, 0, cyw];
    const Rx = [1, 0, 0, 0, cp, -sp, 0, sp, cp];
    const Rz = [cr, -sr, 0, sr, cr, 0, 0, 0, 1];
    const R = mul3(mul3(Ry, Rx), Rz); // row-major; columns are axes
    d[o] = cx;
    d[o + 1] = cy;
    d[o + 2] = cz;
    d[o + 3] = hx;
    d[o + 4] = hy;
    d[o + 5] = hz;
    for (let a = 0; a < 3; a++) {
      d[o + 6 + a * 3] = R[a]; // column a, row0
      d[o + 7 + a * 3] = R[3 + a];
      d[o + 8 + a * 3] = R[6 + a];
    }
    d[o + 15] = d[o + 16] = d[o + 17] = 0;
    d[o + 18] = Math.sqrt(hx * hx + hy * hy + hz * hz);
    d[o + 19] = mu;
    return i;
  }

  setBox(i: number, x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    const o = i * S;
    this.data[o] = x;
    this.data[o + 1] = y;
    this.data[o + 2] = z;
    this.data[o + 15] = vx;
    this.data[o + 16] = vy;
    this.data[o + 17] = vz;
  }

  update(dt: number) {
    this.time += dt;
    for (const u of this.updaters) u(this.time, dt);
  }

  cull(x: number, y: number, z: number, r: number) {
    let n = 0;
    const d = this.data;
    for (let i = 0; i < this.count; i++) {
      const o = i * S;
      const dx = d[o] - x,
        dy = d[o + 1] - y,
        dz = d[o + 2] - z;
      const rr = r + d[o + 18];
      if (dx * dx + dy * dy + dz * dz < rr * rr) this.active[n++] = i;
    }
    this.nActive = n;
  }

  boxMu(i: number) {
    return this.data[i * S + 19];
  }
  boxVel(i: number, out: Float32Array) {
    const o = i * S;
    out[0] = this.data[o + 15];
    out[1] = this.data[o + 16];
    out[2] = this.data[o + 17];
  }

  /** sphere vs OBB. Returns penetration (>0) and writes outward normal */
  contact(i: number, px: number, py: number, pz: number, r: number, out: Float32Array): number {
    const d = this.data;
    const o = i * S;
    const dx = px - d[o],
      dy = py - d[o + 1],
      dz = pz - d[o + 2];
    const ax = o + 6,
      ay = o + 9,
      az = o + 12;
    const lx = dx * d[ax] + dy * d[ax + 1] + dz * d[ax + 2];
    const ly = dx * d[ay] + dy * d[ay + 1] + dz * d[ay + 2];
    const lz = dx * d[az] + dy * d[az + 1] + dz * d[az + 2];
    const hx = d[o + 3],
      hy = d[o + 4],
      hz = d[o + 5];
    const cx = lx < -hx ? -hx : lx > hx ? hx : lx;
    const cy = ly < -hy ? -hy : ly > hy ? hy : ly;
    const cz = lz < -hz ? -hz : lz > hz ? hz : lz;
    const ex = lx - cx,
      ey = ly - cy,
      ez = lz - cz;
    const d2 = ex * ex + ey * ey + ez * ez;
    let nx: number, ny: number, nz: number, pen: number;
    if (d2 > 1e-10) {
      const dist = Math.sqrt(d2);
      if (dist >= r) return 0;
      const inv = 1 / dist;
      nx = ex * inv;
      ny = ey * inv;
      nz = ez * inv;
      pen = r - dist;
    } else {
      const px_ = hx - Math.abs(lx),
        py_ = hy - Math.abs(ly),
        pz_ = hz - Math.abs(lz);
      nx = ny = nz = 0;
      if (px_ <= py_ && px_ <= pz_) {
        nx = lx >= 0 ? 1 : -1;
        pen = px_ + r;
      } else if (py_ <= pz_) {
        ny = ly >= 0 ? 1 : -1;
        pen = py_ + r;
      } else {
        nz = lz >= 0 ? 1 : -1;
        pen = pz_ + r;
      }
    }
    out[0] = nx * d[ax] + ny * d[ay] + nz * d[az];
    out[1] = nx * d[ax + 1] + ny * d[ay + 1] + nz * d[az + 1];
    out[2] = nx * d[ax + 2] + ny * d[ay + 2] + nz * d[az + 2];
    return pen;
  }
}
