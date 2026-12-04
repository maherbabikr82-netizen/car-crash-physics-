// Custom NodeBeam soft-body solver. All state lives in flat typed arrays for speed.
import type { World } from "./world";
import { PHYSICS_TUNING } from "./physicsTuning";

export const MAX_SPARKS = 24;
const G = 9.81;

export class SoftBody {
  n = 0;
  m = 0;
  // nodes
  pos: Float32Array;
  vel: Float32Array;
  frc: Float32Array;
  inv: Float32Array;
  mass: Float32Array;
  rad: Float32Array;
  kind: Uint8Array; // 0 chassis, 1 hub
  // beams
  ba: Uint16Array;
  bb: Uint16Array;
  rest: Float32Array;
  rest0: Float32Array;
  k: Float32Array;
  k0: Float32Array;
  c: Float32Array;
  yc: Float32Array; // compressive yield force
  yt: Float32Array; // tensile yield force
  brk: Float32Array; // break ratio (len / rest0)
  btype: Uint8Array; // 0 structural, 1 suspension spring
  lmin: Float32Array;
  lmax: Float32Array;
  broken: Uint8Array;
  cmax: Float32Array;
  nc: Uint8Array;

  dragCoef = 0.01;

  // per-frame event accumulators
  plasticWork = 0; // joules absorbed by plastic deformation
  maxImpact = 0; // m/s, max normal speed change
  impactX = 0;
  impactY = 0;
  impactZ = 0;
  impactNode = -1;
  scrape = 0;
  sparks = new Float32Array(MAX_SPARKS * 7);
  nSparks = 0;
  newlyBroken: number[] = [];
  private out = new Float32Array(3);
  private bv = new Float32Array(3);
  private gn = [0, 1, 0];

  constructor(public maxN = 128, public maxB = 900) {
    this.pos = new Float32Array(maxN * 3);
    this.vel = new Float32Array(maxN * 3);
    this.frc = new Float32Array(maxN * 3);
    this.inv = new Float32Array(maxN);
    this.mass = new Float32Array(maxN);
    this.rad = new Float32Array(maxN);
    this.kind = new Uint8Array(maxN);
    this.ba = new Uint16Array(maxB);
    this.bb = new Uint16Array(maxB);
    this.rest = new Float32Array(maxB);
    this.rest0 = new Float32Array(maxB);
    this.k = new Float32Array(maxB);
    this.k0 = new Float32Array(maxB);
    this.c = new Float32Array(maxB);
    this.yc = new Float32Array(maxB);
    this.yt = new Float32Array(maxB);
    this.brk = new Float32Array(maxB);
    this.btype = new Uint8Array(maxB);
    this.lmin = new Float32Array(maxB);
    this.lmax = new Float32Array(maxB);
    this.broken = new Uint8Array(maxB);
    this.cmax = new Float32Array(maxB);
    this.nc = new Uint8Array(maxN);
  }

  reset() {
    this.n = 0;
    this.m = 0;
    this.vel.fill(0);
    this.frc.fill(0);
    this.broken.fill(0);
    this.nc.fill(0);
    this.newlyBroken.length = 0;
    this.clearEvents();
  }

  clearEvents() {
    this.plasticWork = 0;
    this.maxImpact = 0;
    this.impactNode = -1;
    this.scrape = 0;
    this.nSparks = 0;
  }

  addNode(x: number, y: number, z: number, mass: number, rad: number, kind = 0) {
    const i = this.n++;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.mass[i] = mass;
    this.inv[i] = 1 / mass;
    this.rad[i] = rad;
    this.kind[i] = kind;
    return i;
  }

  /** yieldC/yieldT in newtons; brk is the strain ratio at which the beam snaps */
  addBeam(a: number, b: number, k: number, c: number, yieldC: number, yieldT: number, brk = 1.8, type = 0) {
    const i = this.m++;
    const dx = this.pos[b * 3] - this.pos[a * 3];
    const dy = this.pos[b * 3 + 1] - this.pos[a * 3 + 1];
    const dz = this.pos[b * 3 + 2] - this.pos[a * 3 + 2];
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    this.ba[i] = a;
    this.bb[i] = b;
    this.rest[i] = len;
    this.rest0[i] = len;
    this.k[i] = k;
    this.k0[i] = k;
    this.c[i] = c;
    this.yc[i] = yieldC;
    this.yt[i] = yieldT;
    this.brk[i] = brk;
    this.btype[i] = type;
    this.lmin[i] = 0;
    this.lmax[i] = 1e9;
    this.broken[i] = 0;
    this.nc[a]++;
    this.nc[b]++;
    return i;
  }

  /** Per-beam damping limit so explicit damping stays stable (Jacobi-style bound) */
  finalize(beta = 1.0) {
    for (let b = 0; b < this.m; b++) {
      const a = this.ba[b],
        c = this.bb[b];
      this.cmax[b] = beta * Math.min(this.mass[a] / this.nc[a], this.mass[c] / this.nc[c]);
    }
  }

  computeBeamForces(dt: number) {
    const { pos, vel, frc, ba, bb, rest, rest0, k, c, yc, yt, btype, broken } = this;
    for (let b = 0; b < this.m; b++) {
      const kb = k[b];
      if (kb === 0) continue;
      const a3 = ba[b] * 3,
        b3 = bb[b] * 3;
      const dx = pos[b3] - pos[a3],
        dy = pos[b3 + 1] - pos[a3 + 1],
        dz = pos[b3 + 2] - pos[a3 + 2];
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 1e-5) continue;
      const il = 1 / len;
      const nx = dx * il,
        ny = dy * il,
        nz = dz * il;
      const rv = (vel[b3] - vel[a3]) * nx + (vel[b3 + 1] - vel[a3 + 1]) * ny + (vel[b3 + 2] - vel[a3 + 2]) * nz;
      let ext = len - rest[b];
      let fe = kb * ext;
      let damp = c[b];
      // Mild strain-rate sensitivity: fast crash loading is stiffer than slow
      // loading, while remaining bounded so the explicit solver stays stable.
      const rate = Math.abs(rv) / Math.max(0.05, rest0[b]);
      const rateFactor = Math.min(1.35, 1 + rate * 0.018);
      if (btype[b] === 0) {
        const cm = this.cmax[b] / dt;
        if (damp > cm) damp = cm;
      }
      if (btype[b] === 0) {
        const yieldT = yt[b] * rateFactor * PHYSICS_TUNING.chassis.plasticYieldScale;
        const yieldC = yc[b] * rateFactor * PHYSICS_TUNING.chassis.plasticYieldScale;
        if (fe > yieldT) {
          const d = (fe - yieldT) / kb;
          rest[b] += d;
          this.plasticWork += yieldT * d;
          fe = yieldT;
          if (len > rest0[b] * Math.min(this.brk[b], PHYSICS_TUNING.chassis.breakStrain)) {
            k[b] = 0;
            broken[b] = 1;
            this.newlyBroken.push(b);
            continue;
          }
        } else if (-fe > yieldC) {
          const d = (-fe - yieldC) / kb;
          rest[b] -= d;
          const mn = rest0[b] * 0.14;
          if (rest[b] < mn) rest[b] = mn;
          this.plasticWork += yieldC * d;
          fe = -yieldC;
        }
      } else {
        // suspension spring: bump stop & rebound strap + asymmetric damping
        if (len < this.lmin[b]) fe -= kb * PHYSICS_TUNING.suspension.bumpStopMultiplier * (this.lmin[b] - len);
        else if (len > this.lmax[b]) fe += kb * PHYSICS_TUNING.suspension.bumpStopMultiplier * (len - this.lmax[b]);
        damp = rv < 0 ? damp : damp * PHYSICS_TUNING.suspension.reboundDampingMultiplier;
      }
      const f = fe + damp * rv;
      const fx = f * nx,
        fy = f * ny,
        fz = f * nz;
      frc[a3] += fx;
      frc[a3 + 1] += fy;
      frc[a3 + 2] += fz;
      frc[b3] -= fx;
      frc[b3 + 1] -= fy;
      frc[b3 + 2] -= fz;
    }
  }

  integrate(dt: number) {
    const { pos, vel, frc, inv } = this;
    const dc = this.dragCoef;
    for (let i = 0; i < this.n; i++) {
      const im = inv[i];
      if (im === 0) continue;
      const i3 = i * 3;
      let vx = vel[i3],
        vy = vel[i3 + 1],
        vz = vel[i3 + 2];
      const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
      const dk = dc * sp * im;
      vx += (frc[i3] * im - vx * dk) * dt;
      vy += (frc[i3 + 1] * im - vy * dk - G) * dt;
      vz += (frc[i3 + 2] * im - vz * dk) * dt;
      // safety clamp
      const s2 = vx * vx + vy * vy + vz * vz;
      if (s2 > 90 * 90) {
        const s = 90 / Math.sqrt(s2);
        vx *= s;
        vy *= s;
        vz *= s;
      }
      vel[i3] = vx;
      vel[i3 + 1] = vy;
      vel[i3 + 2] = vz;
      pos[i3] += vx * dt;
      pos[i3 + 1] += vy * dt;
      pos[i3 + 2] += vz * dt;
      frc[i3] = frc[i3 + 1] = frc[i3 + 2] = 0;
    }
  }

  /** Prepare broad-phase culling once per frame */
  prepare(world: World) {
    let cx = 0,
      cy = 0,
      cz = 0;
    for (let i = 0; i < this.n; i++) {
      cx += this.pos[i * 3];
      cy += this.pos[i * 3 + 1];
      cz += this.pos[i * 3 + 2];
    }
    const n = Math.max(1, this.n);
    cx /= n;
    cy /= n;
    cz /= n;
    let r2 = 0;
    for (let i = 0; i < this.n; i++) {
      const dx = this.pos[i * 3] - cx,
        dy = this.pos[i * 3 + 1] - cy,
        dz = this.pos[i * 3 + 2] - cz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d > r2) r2 = d;
    }
    world.cull(cx, cy, cz, Math.sqrt(r2) + 4);
  }

  private resolve(i: number, nx: number, ny: number, nz: number, pen: number, mu: number, bvx: number, bvy: number, bvz: number, e: number) {
    const { pos, vel } = this;
    const i3 = i * 3;
    pos[i3] += nx * pen;
    pos[i3 + 1] += ny * pen;
    pos[i3 + 2] += nz * pen;
    const rvx = vel[i3] - bvx,
      rvy = vel[i3 + 1] - bvy,
      rvz = vel[i3 + 2] - bvz;
    const vn = rvx * nx + rvy * ny + rvz * nz;
    if (vn >= 0) return;
    const dvn = -(1 + e) * vn;
    vel[i3] += nx * dvn;
    vel[i3 + 1] += ny * dvn;
    vel[i3 + 2] += nz * dvn;
    const tx = rvx - vn * nx,
      ty = rvy - vn * ny,
      tz = rvz - vn * nz;
    const ts = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (ts > 1e-5) {
      const fr = mu * dvn;
      const s = fr >= ts ? 1 : fr / ts;
      vel[i3] -= tx * s;
      vel[i3 + 1] -= ty * s;
      vel[i3 + 2] -= tz * s;
    }
    // events
    if (dvn > 2.2 && dvn > this.maxImpact) {
      this.maxImpact = dvn;
      this.impactX = pos[i3];
      this.impactY = pos[i3 + 1];
      this.impactZ = pos[i3 + 2];
      this.impactNode = i;
    }
    if (this.kind[i] === 0 && ts > 2.5) {
      if (ts > this.scrape) this.scrape = ts;
      if (this.nSparks < MAX_SPARKS && Math.random() < 0.35) {
        const o = this.nSparks++ * 7;
        this.sparks[o] = pos[i3];
        this.sparks[o + 1] = pos[i3 + 1];
        this.sparks[o + 2] = pos[i3 + 2];
        this.sparks[o + 3] = vel[i3] * 0.5 + nx * 2;
        this.sparks[o + 4] = vel[i3 + 1] * 0.5 + ny * 2 + 1;
        this.sparks[o + 5] = vel[i3 + 2] * 0.5 + nz * 2;
        this.sparks[o + 6] = Math.min(1, ts / 20 + dvn / 10);
      }
    }
  }

  collide(world: World) {
    const { pos, rad, inv, out, bv } = this;
    const gn = this.gn;
    for (let i = 0; i < this.n; i++) {
      if (inv[i] === 0) continue;
      const i3 = i * 3;
      const r = rad[i];
      if (r <= 0) continue;
      const x = pos[i3],
        y = pos[i3 + 1],
        z = pos[i3 + 2];
      const h = world.height(x, z);
      if (y - r < h + 0.4) {
        world.normal(x, z, gn);
        const dist = (y - h) * gn[1];
        const pen = r - dist;
        if (pen > 0) this.resolve(i, gn[0], gn[1], gn[2], pen, 0.55, 0, 0, 0, 0.08);
      }
      for (let a = 0; a < world.nActive; a++) {
        const bi = world.active[a];
        const px = pos[i3],
          py = pos[i3 + 1],
          pz = pos[i3 + 2];
        const pen = world.contact(bi, px, py, pz, r, out);
        if (pen > 0) {
          world.boxVel(bi, bv);
          this.resolve(i, out[0], out[1], out[2], pen, world.boxMu(bi), bv[0], bv[1], bv[2], 0.1);
        }
      }
    }
  }

  isFinite() {
    let s = 0;
    for (let i = 0; i < this.n * 3; i++) s += this.pos[i] + this.vel[i];
    return Number.isFinite(s);
  }
}
