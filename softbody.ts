
// Stable Node-Beam soft-body solver.
// Units: metres, kilograms, seconds, newtons.
// Public fields and methods are kept compatible with car.ts.

import type { World } from "./world";
import { PHYSICS_TUNING } from "./physicsTuning";

export const MAX_SPARKS = 24;

const G = PHYSICS_TUNING.gravity;
const EPSILON = 1e-7;
const MIN_BEAM_LENGTH = 1e-5;
const MAX_NODE_SPEED = 90;
const MAX_FORCE = 2.5e7;

export class SoftBody {
  n = 0;
  m = 0;

  // Node state.
  pos: Float32Array;
  vel: Float32Array;
  frc: Float32Array;
  inv: Float32Array;
  mass: Float32Array;
  rad: Float32Array;
  kind: Uint8Array;

  // Beam topology and material state.
  ba: Uint16Array;
  bb: Uint16Array;
  rest: Float32Array;
  rest0: Float32Array;
  k: Float32Array;
  k0: Float32Array;
  c: Float32Array;
  yc: Float32Array;
  yt: Float32Array;
  brk: Float32Array;
  btype: Uint8Array;
  lmin: Float32Array;
  lmax: Float32Array;
  broken: Uint8Array;
  cmax: Float32Array;
  nc: Uint8Array;

  dragCoef = 0.01;

  // Per-frame impact and deformation telemetry.
  plasticWork = 0;
  maxImpact = 0;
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
    this.maxN = Math.max(1, Math.floor(maxN));
    this.maxB = Math.max(1, Math.floor(maxB));

    this.pos = new Float32Array(this.maxN * 3);
    this.vel = new Float32Array(this.maxN * 3);
    this.frc = new Float32Array(this.maxN * 3);
    this.inv = new Float32Array(this.maxN);
    this.mass = new Float32Array(this.maxN);
    this.rad = new Float32Array(this.maxN);
    this.kind = new Uint8Array(this.maxN);

    this.ba = new Uint16Array(this.maxB);
    this.bb = new Uint16Array(this.maxB);
    this.rest = new Float32Array(this.maxB);
    this.rest0 = new Float32Array(this.maxB);
    this.k = new Float32Array(this.maxB);
    this.k0 = new Float32Array(this.maxB);
    this.c = new Float32Array(this.maxB);
    this.yc = new Float32Array(this.maxB);
    this.yt = new Float32Array(this.maxB);
    this.brk = new Float32Array(this.maxB);
    this.btype = new Uint8Array(this.maxB);
    this.lmin = new Float32Array(this.maxB);
    this.lmax = new Float32Array(this.maxB);
    this.broken = new Uint8Array(this.maxB);
    this.cmax = new Float32Array(this.maxB);
    this.nc = new Uint8Array(this.maxN);
  }

  reset() {
    this.n = 0;
    this.m = 0;

    this.pos.fill(0);
    this.vel.fill(0);
    this.frc.fill(0);
    this.inv.fill(0);
    this.mass.fill(0);
    this.rad.fill(0);
    this.kind.fill(0);
    this.nc.fill(0);

    this.ba.fill(0);
    this.bb.fill(0);
    this.rest.fill(0);
    this.rest0.fill(0);
    this.k.fill(0);
    this.k0.fill(0);
    this.c.fill(0);
    this.yc.fill(0);
    this.yt.fill(0);
    this.brk.fill(0);
    this.btype.fill(0);
    this.lmin.fill(0);
    this.lmax.fill(0);
    this.broken.fill(0);
    this.cmax.fill(0);

    this.newlyBroken.length = 0;
    this.clearEvents();
  }

  clearEvents() {
    this.plasticWork = 0;
    this.maxImpact = 0;
    this.impactX = 0;
    this.impactY = 0;
    this.impactZ = 0;
    this.impactNode = -1;
    this.scrape = 0;
    this.nSparks = 0;
  }

  addNode(
    x: number,
    y: number,
    z: number,
    mass: number,
    rad: number,
    kind = 0,
  ): number {
    if (this.n >= this.maxN) {
      throw new Error(
        `SoftBody node capacity exceeded (${this.maxN}).`,
      );
    }

    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(z) ||
      !Number.isFinite(mass) ||
      !Number.isFinite(rad) ||
      mass <= 0 ||
      rad < 0
    ) {
      throw new Error("SoftBody.addNode received invalid node data.");
    }

    const i = this.n++;
    const i3 = i * 3;

    this.pos[i3] = x;
    this.pos[i3 + 1] = y;
    this.pos[i3 + 2] = z;

    this.mass[i] = mass;
    this.inv[i] = 1 / mass;
    this.rad[i] = rad;
    this.kind[i] = kind === 1 ? 1 : 0;

    return i;
  }

  /**
   * yieldC and yieldT are yield forces in newtons.
   * brk is the maximum length ratio relative to the original rest length.
   * type 0 = structural beam, type 1 = suspension spring.
   */
  addBeam(
    a: number,
    b: number,
    k: number,
    c: number,
    yieldC: number,
    yieldT: number,
    brk = 1.8,
    type = 0,
  ): number {
    if (this.m >= this.maxB) {
      throw new Error(
        `SoftBody beam capacity exceeded (${this.maxB}).`,
      );
    }

    if (
      a < 0 ||
      b < 0 ||
      a >= this.n ||
      b >= this.n ||
      a === b
    ) {
      throw new Error("SoftBody.addBeam received invalid node indices.");
    }

    if (
      !Number.isFinite(k) ||
      !Number.isFinite(c) ||
      !Number.isFinite(yieldC) ||
      !Number.isFinite(yieldT) ||
      !Number.isFinite(brk) ||
      k < 0 ||
      c < 0 ||
      yieldC < 0 ||
      yieldT < 0
    ) {
      throw new Error("SoftBody.addBeam received invalid material data.");
    }

    const a3 = a * 3;
    const b3 = b * 3;

    const dx = this.pos[b3] - this.pos[a3];
    const dy = this.pos[b3 + 1] - this.pos[a3 + 1];
    const dz = this.pos[b3 + 2] - this.pos[a3 + 2];

    const len = Math.hypot(dx, dy, dz);

    if (!Number.isFinite(len) || len < MIN_BEAM_LENGTH) {
      throw new Error("SoftBody.addBeam cannot create a zero-length beam.");
    }

    const i = this.m++;

    this.ba[i] = a;
    this.bb[i] = b;

    this.rest[i] = len;
    this.rest0[i] = len;

    this.k[i] = k;
    this.k0[i] = k;
    this.c[i] = c;

    this.yc[i] = yieldC;
    this.yt[i] = yieldT;
    this.brk[i] = Math.max(1.05, brk);

    this.btype[i] = type === 1 ? 1 : 0;
    this.lmin[i] = 0;
    this.lmax[i] = 1e9;

    this.broken[i] = 0;
    this.cmax[i] = 0;

    if (this.nc[a] < 255) this.nc[a]++;
    if (this.nc[b] < 255) this.nc[b]++;

    return i;
  }

  /**
   * Pre-compute a conservative damping limit for structural beams.
   * Call after all nodes and beams have been created.
   */
  finalize(beta = 1.0) {
    const safeBeta = Number.isFinite(beta)
      ? Math.max(0, Math.min(2, beta))
      : 1;

    for (let b = 0; b < this.m; b++) {
      const a = this.ba[b];
      const c = this.bb[b];

      const da = Math.max(1, this.nc[a]);
      const db = Math.max(1, this.nc[c]);

      const effectiveMass = Math.min(
        this.mass[a] / da,
        this.mass[c] / db,
      );

      this.cmax[b] = safeBeta * Math.max(0, effectiveMass);
    }
  }

  private markBroken(b: number) {
    if (this.broken[b]) return;

    this.broken[b] = 1;
    this.k[b] = 0;
    this.c[b] = 0;

    this.newlyBroken.push(b);
  }

  private addPlasticWork(value: number) {
    if (!Number.isFinite(value) || value <= 0) return;

    this.plasticWork = Math.min(
      1e12,
      this.plasticWork + value,
    );
  }

  /**
   * Calculate spring and damper forces.
   * Call once per physics sub-step before integrate().
   */
  computeBeamForces(dt: number) {
    if (!Number.isFinite(dt) || dt <= 0) return;

    const safeDt = Math.max(1e-5, Math.min(dt, 0.05));

    const {
      pos,
      vel,
      frc,
      ba,
      bb,
      rest,
      rest0,
      k,
      c,
      yc,
      yt,
      btype,
      broken,
    } = this;

    const plasticScale = PHYSICS_TUNING.chassis.plasticYieldScale;
    const breakScale = PHYSICS_TUNING.chassis.breakStrain;
    const bumpScale = PHYSICS_TUNING.suspension.bumpStopMultiplier;
    const reboundScale =
      PHYSICS_TUNING.suspension.reboundDampingMultiplier;

    for (let b = 0; b < this.m; b++) {
      const kb = k[b];

      if (kb <= 0 || broken[b]) continue;

      const a = ba[b];
      const bNode = bb[b];

      const a3 = a * 3;
      const b3 = bNode * 3;

      const dx = pos[b3] - pos[a3];
      const dy = pos[b3 + 1] - pos[a3 + 1];
      const dz = pos[b3 + 2] - pos[a3 + 2];

      const len = Math.hypot(dx, dy, dz);

      if (!Number.isFinite(len) || len < MIN_BEAM_LENGTH) continue;

      const invLen = 1 / len;

      const nx = dx * invLen;
      const ny = dy * invLen;
      const nz = dz * invLen;

      const rv =
        (vel[b3] - vel[a3]) * nx +
        (vel[b3 + 1] - vel[a3 + 1]) * ny +
        (vel[b3 + 2] - vel[a3 + 2]) * nz;

      if (!Number.isFinite(rv)) continue;

      const originalLength = Math.max(rest0[b], MIN_BEAM_LENGTH);
      const currentRest = Math.max(rest[b], originalLength * 0.12);

      const extension = len - currentRest;
      let springForce = kb * extension;

      let damping = c[b];

      // Bound damping for explicit integration.
      if (btype[b] === 0) {
        const dampingLimit = this.cmax[b] / safeDt;
        damping = Math.min(damping, dampingLimit);
      }

      // Small strain-rate strengthening during rapid impacts.
      const strainRate = Math.abs(rv) / originalLength;
      const rateFactor = Math.min(
        1.35,
        1 + strainRate * 0.018,
      );

      if (btype[b] === 0) {
        const yieldT =
          yt[b] * rateFactor * plasticScale;
        const yieldC =
          yc[b] * rateFactor * plasticScale;

        const breakRatio = Math.min(
          this.brk[b],
          breakScale > 1 ? breakScale : this.brk[b],
        );

        const maximumLength = originalLength * breakRatio;
        const minimumLength = originalLength * 0.48;

        // Tensile failure.
        if (len > maximumLength) {
          this.markBroken(b);
          continue;
        }

        // Compression failure is more gradual than tensile failure.
        if (len < minimumLength) {
          const compressionRatio = len / originalLength;

          if (compressionRatio < 0.48) {
            this.markBroken(b);
            continue;
          }
        }

        // Plastic elongation: the beam permanently lengthens.
        if (springForce > yieldT && kb > EPSILON) {
          const excess = springForce - yieldT;

          const requestedPlastic = excess / kb;
          const maximumPlasticStep = originalLength * 0.012;

          const plasticStep = Math.min(
            requestedPlastic,
            maximumPlasticStep,
          );

          if (plasticStep > 0) {
            rest[b] = Math.min(
              maximumLength,
              rest[b] + plasticStep,
            );

            this.addPlasticWork(yieldT * plasticStep);
          }

          springForce = Math.min(
            springForce,
            yieldT,
          );
        }

        // Plastic compression: the beam permanently shortens.
        else if (-springForce > yieldC && kb > EPSILON) {
          const excess = -springForce - yieldC;

          const requestedPlastic = excess / kb;
          const maximumPlasticStep = originalLength * 0.008;

          const plasticStep = Math.min(
            requestedPlastic,
            maximumPlasticStep,
          );

          if (plasticStep > 0) {
            rest[b] = Math.max(
              minimumLength,
              rest[b] - plasticStep,
            );

            this.addPlasticWork(yieldC * plasticStep);
          }

          springForce = Math.max(
            springForce,
            -yieldC,
          );
        }
      } else {
        // Suspension spring bump stops and rebound limit.
        if (len < this.lmin[b]) {
          springForce -=
            kb * bumpScale * (this.lmin[b] - len);
        } else if (len > this.lmax[b]) {
          springForce +=
            kb * bumpScale * (len - this.lmax[b]);
        }

        if (rv > 0) {
          damping *= reboundScale;
        }
      }

      // Damping opposes relative motion.
      let force = springForce + damping * rv;

      if (!Number.isFinite(force)) continue;

      force = Math.max(
        -MAX_FORCE,
        Math.min(MAX_FORCE, force),
      );

      const fx = force * nx;
      const fy = force * ny;
      const fz = force * nz;

      // Equal and opposite forces preserve linear momentum.
      frc[a3] += fx;
      frc[a3 + 1] += fy;
      frc[a3 + 2] += fz;

      frc[b3] -= fx;
      frc[b3 + 1] -= fy;
      frc[b3 + 2] -= fz;
    }
  }

  /**
   * Semi-implicit Euler integration.
   * Forces are cleared after every node is processed.
   */
  integrate(dt: number) {
    if (!Number.isFinite(dt) || dt <= 0) return;

    const safeDt = Math.min(dt, 0.05);
    const { pos, vel, frc, inv } = this;
    const dc = Math.max(0, this.dragCoef);

    for (let i = 0; i < this.n; i++) {
      const i3 = i * 3;
      const inverseMass = inv[i];

      if (inverseMass <= 0) {
        frc[i3] = 0;
        frc[i3 + 1] = 0;
        frc[i3 + 2] = 0;
        continue;
      }

      let vx = vel[i3];
      let vy = vel[i3 + 1];
      let vz = vel[i3 + 2];

      const speed = Math.hypot(vx, vy, vz);
      const drag = dc * speed * inverseMass;

      const ax = frc[i3] * inverseMass - vx * drag;
      const ay = frc[i3 + 1] * inverseMass - vy * drag - G;
      const az = frc[i3 + 2] * inverseMass - vz * drag;

      vx += ax * safeDt;
      vy += ay * safeDt;
      vz += az * safeDt;

      if (
        !Number.isFinite(vx) ||
        !Number.isFinite(vy) ||
        !Number.isFinite(vz)
      ) {
        vx = 0;
        vy = 0;
        vz = 0;
      }

      const newSpeed = Math.hypot(vx, vy, vz);

      if (newSpeed > MAX_NODE_SPEED) {
        const scale = MAX_NODE_SPEED / newSpeed;
        vx *= scale;
        vy *= scale;
        vz *= scale;
      }

      vel[i3] = vx;
      vel[i3 + 1] = vy;
      vel[i3 + 2] = vz;

      pos[i3] += vx * safeDt;
      pos[i3 + 1] += vy * safeDt;
      pos[i3 + 2] += vz * safeDt;

      frc[i3] = 0;
      frc[i3 + 1] = 0;
      frc[i3 + 2] = 0;
    }
  }

  /** Prepare broad-phase world collision culling. */
  prepare(world: World) {
    if (this.n === 0) {
      world.cull(0, 0, 0, 0);
      return;
    }

    let cx = 0;
    let cy = 0;
    let cz = 0;

    for (let i = 0; i < this.n; i++) {
      const i3 = i * 3;

      cx += this.pos[i3];
      cy += this.pos[i3 + 1];
      cz += this.pos[i3 + 2];
    }

    const count = Math.max(1, this.n);

    cx /= count;
    cy /= count;
    cz /= count;

    let radiusSquared = 0;

    for (let i = 0; i < this.n; i++) {
      const i3 = i * 3;

      const dx = this.pos[i3] - cx;
      const dy = this.pos[i3 + 1] - cy;
      const dz = this.pos[i3 + 2] - cz;

      const distanceSquared =
        dx * dx + dy * dy + dz * dz;

      if (distanceSquared > radiusSquared) {
        radiusSquared = distanceSquared;
      }
    }

    world.cull(
      cx,
      cy,
      cz,
      Math.sqrt(radiusSquared) + 4,
    );
  }

  private resolve(
    i: number,
    nx: number,
    ny: number,
    nz: number,
    penetration: number,
    friction: number,
    boxVx: number,
    boxVy: number,
    boxVz: number,
    restitution: number,
  ) {
    const i3 = i * 3;
    const { pos, vel } = this;

    if (
      !Number.isFinite(penetration) ||
      penetration <= 0
    ) {
      return;
    }

    const correction = Math.min(penetration, 1.5);

    pos[i3] += nx * correction;
    pos[i3 + 1] += ny * correction;
    pos[i3 + 2] += nz * correction;

    const rvx = vel[i3] - boxVx;
    const rvy = vel[i3 + 1] - boxVy;
    const rvz = vel[i3 + 2] - boxVz;

    const normalVelocity =
      rvx * nx + rvy * ny + rvz * nz;

    if (normalVelocity >= 0) return;

    const e = Math.max(0, Math.min(0.25, restitution));
    const normalImpulse = -(1 + e) * normalVelocity;

    vel[i3] += nx * normalImpulse;
    vel[i3 + 1] += ny * normalImpulse;
    vel[i3 + 2] += nz * normalImpulse;

    // Coulomb-like tangential friction impulse.
    const tx = rvx - normalVelocity * nx;
    const ty = rvy - normalVelocity * ny;
    const tz = rvz - normalVelocity * nz;

    const tangentSpeed = Math.hypot(tx, ty, tz);

    if (tangentSpeed > EPSILON) {
      const mu = Math.max(0, Math.min(2, friction));
      const maximumFrictionImpulse = mu * normalImpulse;

      const tangentImpulse = Math.min(
        tangentSpeed,
        maximumFrictionImpulse,
      );

      const scale = tangentImpulse / tangentSpeed;

      vel[i3] -= tx * scale;
      vel[i3 + 1] -= ty * scale;
      vel[i3 + 2] -= tz * scale;
    }

    // Record the strongest collision in this frame.
    if (
      normalImpulse > 2.2 &&
      normalImpulse > this.maxImpact
    ) {
      this.maxImpact = normalImpulse;

      this.impactX = pos[i3];
      this.impactY = pos[i3 + 1];
      this.impactZ = pos[i3 + 2];
      this.impactNode = i;
    }

    // Scraping and sparks.
    if (this.kind[i] === 0 && tangentSpeed > 2.5) {
      this.scrape = Math.max(
        this.scrape,
        tangentSpeed,
      );

      if (
        this.nSparks < MAX_SPARKS &&
        Math.random() < 0.35
      ) {
        const offset = this.nSparks++ * 7;

        this.sparks[offset] = pos[i3];
        this.sparks[offset + 1] = pos[i3 + 1];
        this.sparks[offset + 2] = pos[i3 + 2];

        this.sparks[offset + 3] =
          vel[i3] * 0.5 + nx * 2;

        this.sparks[offset + 4] =
          vel[i3 + 1] * 0.5 + ny * 2 + 1;

        this.sparks[offset + 5] =
          vel[i3 + 2] * 0.5 + nz * 2;

        this.sparks[offset + 6] = Math.min(
          1,
          tangentSpeed / 20 + normalImpulse / 10,
        );
      }
    }
  }

  /** Resolve node collisions against terrain and active world boxes. */
  collide(world: World) {
    const { pos, rad, inv, out, bv } = this;
    const groundNormal = this.gn;

    for (let i = 0; i < this.n; i++) {
      if (inv[i] <= 0) continue;

      const i3 = i * 3;
      const radius = rad[i];

      if (radius <= 0) continue;

      const x = pos[i3];
      const y = pos[i3 + 1];
      const z = pos[i3 + 2];

      const groundHeight = world.height(x, z);

      if (Number.isFinite(groundHeight) && y - radius < groundHeight + 0.4) {
        world.normal(x, z, groundNormal);

        const distance =
          (y - groundHeight) * groundNormal[1];

        const penetration = radius - distance;

        if (penetration > 0) {
          this.resolve(
            i,
            groundNormal[0],
            groundNormal[1],
            groundNormal[2],
            penetration,
            0.55,
            0,
            0,
            0,
            0.08,
          );
        }
      }

      for (let a = 0; a < world.nActive; a++) {
        const boxIndex = world.active[a];

        const px = pos[i3];
        const py = pos[i3 + 1];
        const pz = pos[i3 + 2];

        const penetration = world.contact(
          boxIndex,
          px,
          py,
          pz,
          radius,
          out,
        );

        if (penetration > 0) {
          world.boxVel(boxIndex, bv);

          this.resolve(
            i,
            out[0],
            out[1],
            out[2],
            penetration,
            world.boxMu(boxIndex),
            bv[0],
            bv[1],
            bv[2],
            0.1,
          );
        }
      }
    }
  }

  /** Check every active node for invalid numerical state. */
  isFinite(): boolean {
    for (let i = 0; i < this.n * 3; i++) {
      if (
        !Number.isFinite(this.pos[i]) ||
        !Number.isFinite(this.vel[i]) ||
        !Number.isFinite(this.frc[i])
      ) {
        return false;
      }
    }

    return true;
  }
}
