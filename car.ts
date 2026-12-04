// Soft-body car: NodeBeam lattice, suspension, brush-style tire model, drivetrain.
import { SoftBody } from "./softbody";
import type { World } from "./world";
import type { VehicleSpec } from "./vehicles";
import { PHYSICS_TUNING } from "./physicsTuning";

const G = 9.81;
const RAD2RPM = 9.5493;

export interface CarInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: number;
}

export class Wheel {
  hub = 0;
  side = 1;
  axle = 0;
  steer = false;
  drive = false;
  R = 0.34;
  omega = 0;
  angle = 0;
  armLat = 0;
  armTr = 0;
  strut = 0;
  attached = true;
  contact = false;
  comp = 0;
  load = 0;
  slip = 0;
  slipLat = 0;
  slipLong = 0;
  surf = 0;
  nx = 0;
  ny = 1;
  nz = 0;
  cx = 0;
  cy = 0;
  cz = 0;
  planeD = -1e6;
  hx = 0;
  hy = 0;
  hz = 1;
  ax = 1;
  ay = 0;
  az = 0;
  driveT = 0;
  brakeT = 0;
  steerAngle = 0;
  rear = false;
}

export class Car {
  sb = new SoftBody(160, 1500);
  S = 0;
  wheels: Wheel[] = [];
  longBeams: number[][] = [];
  severed: boolean[] = [];
  severedDirty = false;
  structBeams: number[] = [];

  fx = 0;
  fy = 0;
  fz = 1;
  rx = 1;
  ry = 0;
  rz = 0;
  ux = 0;
  uy = 1;
  uz = 0;
  cx = 0;
  cy = 0;
  cz = 0;
  cvx = 0;
  cvy = 0;
  cvz = 0;
  rcx = 0;
  rcy = 0;
  rcz = 0;
  speed = 0;

  throttle = 0;
  brake = 0;
  handbrake = 0;
  steerInput = 0;
  steerAngle = 0;

  gear = 1;
  auto = true;
  diffLock = false;
  abs = true;
  tcs = true;
  rpm = 900;
  boost = 0;
  temp = 85;
  shiftTimer = 0;
  parked = false;
  parkTimer = 0;
  blowOff = false;
  prevThr = 0;
  driveThr = 0;
  damage = 0;
  frontDamage = 0;
  crashEnergy = 0;
  kt = 1.5e5;
  ct = 1500;
  ms = 1;
  exploded = false;

  private nrm = [0, 1, 0];
  private oc = new Float32Array(3);
  private tfx = 0;
  private tfy = 0;
  private tfm = 0;

  constructor(public spec: VehicleSpec, public world: World) {}

  /** Rebuild the car at world position x,z with heading yaw. */
  build(x: number, z: number, yaw: number) {
    const sp = this.spec;
    const sb = this.sb;

    sb.reset();
    this.wheels = [];
    this.longBeams = [];
    this.severed = [];
    this.structBeams = [];
    this.severedDirty = false;
    this.exploded = false;

    const S = (this.S = sp.sec.length);
    const nW = sp.axles.length * 2;
    const ms = (this.ms = sp.mass / 1400);
    const kS = 1.4e5 * Math.pow(ms, 0.78) *
      PHYSICS_TUNING.chassis.structuralStiffnessScale;
    const cS = 1000 * Math.pow(ms, 0.8);
    const Y0 = 9000 * ms;
    const rs = Math.pow(Math.max(1, sp.wheelR / 0.34), 0.8);
    const chassisMass = sp.mass - nW * sp.wheelMass;
    const totalShare = sp.sec.reduce((a, s) => a + s[6], 0);
    const lw = [0.36, 0.33, 0.31];

    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);

    const W = (lx: number, lz: number): [number, number] => [
      x + lx * cy + lz * sy,
      z - lx * sy + lz * cy,
    ];

    let gy = -1e9;
    for (const s of sp.sec) {
      for (const sx of [-1, 1]) {
        const [wx, wz] = W(sx * s[1], s[0]);
        gy = Math.max(gy, this.world.height(wx, wz));
      }
    }
    gy += 0.06;

    let cgz = 0;
    let cgm = 0;

    for (let s = 0; s < S; s++) {
      const sec = sp.sec[s];

      for (let j = 0; j < 6; j++) {
        const lx = j % 2 === 0 ? -sec[1] : sec[1];
        const lvl = j >> 1;
        const ly = sec[2 + lvl] *
          PHYSICS_TUNING.chassis.centerOfMassHeightScale;
        const m = ((chassisMass * sec[6]) / totalShare) *
          lw[lvl] * 0.5;

        const [wx, wz] = W(lx, sec[0]);

        sb.addNode(
          wx,
          gy + ly,
          wz,
          m,
          [0.13, 0.2, 0.22][lvl] * rs,
          0,
        );

        cgz += m * sec[0];
        cgm += m;
      }
    }

    cgz /= Math.max(cgm, 1e-6);

    const id = (s: number, j: number) => s * 6 + j;

    const beam = (
      a: number,
      b: number,
      kM = 1,
      yM = 1,
      ym = 1,
      cM = 1,
    ) => {
      const yc = Y0 * ym * yM;
      const bi = sb.addBeam(
        a,
        b,
        kS * kM,
        cS * cM,
        yc,
        yc * 1.3,
        PHYSICS_TUNING.chassis.breakStrain,
        0,
      );
      this.structBeams.push(bi);
      return bi;
    };

    // Cross-section beams.
    for (let s = 0; s < S; s++) {
      const ym = sp.sec[s][5];

      beam(id(s, 0), id(s, 1), 1, 1, ym);
      beam(id(s, 2), id(s, 3), 1, 1, ym);
      beam(id(s, 4), id(s, 5), 1, 1, ym);

      beam(id(s, 0), id(s, 2), 1, 1, ym);
      beam(id(s, 2), id(s, 4), 1, 1, ym);
      beam(id(s, 1), id(s, 3), 1, 1, ym);
      beam(id(s, 3), id(s, 5), 1, 1, ym);

      beam(id(s, 0), id(s, 3), 1, 0.8, ym);
      beam(id(s, 1), id(s, 2), 1, 0.8, ym);
      beam(id(s, 2), id(s, 5), 1, 0.8, ym);
      beam(id(s, 3), id(s, 4), 1, 0.8, ym);

      beam(id(s, 0), id(s, 5), 0.8, 0.8, ym);
      beam(id(s, 1), id(s, 4), 0.8, 0.8, ym);
    }

    // Longitudinal structure and cross bracing.
    for (let s = 0; s < S - 1; s++) {
      const ym = Math.sqrt(sp.sec[s][5] * sp.sec[s + 1][5]);
      const lb: number[] = [];

      for (let j = 0; j < 6; j++) {
        const rail = j < 2;
        lb.push(
          beam(
            id(s, j),
            id(s + 1, j),
            rail ? 1.3 : 1,
            rail ? 1.3 : 1,
            ym,
          ),
        );
      }

      this.longBeams.push(lb);
      this.severed.push(false);

      for (const base of [0, 1]) {
        for (const sd of [0, 1]) {
          const a = base * 2 + sd;
          const b = (base + 1) * 2 + sd;

          beam(id(s, a), id(s + 1, b), 1, 0.8, ym);
          beam(id(s, b), id(s + 1, a), 1, 0.8, ym);
        }

        const l0 = base * 2;
        const l1 = base * 2 + 2;

        beam(id(s, l0), id(s + 1, l1 + 1), 0.9, 0.7, ym);
        beam(id(s, l0 + 1), id(s + 1, l1), 0.9, 0.7, ym);
        beam(id(s, l1), id(s + 1, l0 + 1), 0.9, 0.7, ym);
        beam(id(s, l1 + 1), id(s + 1, l0), 0.9, 0.7, ym);
      }

      for (let lvl = 0; lvl < 3; lvl++) {
        beam(id(s, lvl * 2), id(s + 1, lvl * 2 + 1), 1, 0.8, ym);
        beam(id(s, lvl * 2 + 1), id(s + 1, lvl * 2), 1, 0.8, ym);
      }
    }

    // Additional longitudinal reinforcement.
    for (let s = 0; s < S - 2; s++) {
      const ym = Math.sqrt(sp.sec[s][5] * sp.sec[s + 2][5]);

      for (let j = 0; j < 6; j++) {
        beam(id(s, j), id(s + 2, j), 0.7, 1.1, ym);
      }
    }

    // Wheel positions and suspension.
    const zf = sp.sec[sp.axles[0].sec][0];
    let zr = 0;

    for (let a = 1; a < sp.axles.length; a++) {
      zr += sp.sec[sp.axles[a].sec][0];
    }

    zr /= Math.max(1, sp.axles.length - 1);

    const loadF = (sp.mass * G * (cgz - zr)) / Math.max(0.01, zf - zr);
    const loadR = sp.mass * G - loadF;
    const nRear = Math.max(1, sp.axles.length - 1);

    this.kt = PHYSICS_TUNING.suspension.tireVerticalRate *
      Math.pow(ms, 0.7) *
      (sp.offroadTires ? 0.85 : 1);

    this.ct = PHYSICS_TUNING.suspension.tireVerticalDamping *
      Math.pow(ms, 0.7);

    const armK = 5e5 * Math.pow(ms, 0.78);
    const armY = 60000 * ms;

    sp.axles.forEach((ax, ai) => {
      const sec = sp.sec[ax.sec];

      for (const side of [-1, 1]) {
        const w = new Wheel();

        w.side = side;
        w.axle = ai;
        w.steer = ax.steer;
        w.drive = ax.drive;
        w.R = sp.wheelR;
        w.rear = ai > 0;

        const hubX = side * (sec[1] + sp.trackExtra);
        const hubY = sp.wheelR - 0.025;
        const [wx, wz] = W(hubX, sec[0]);
        const hy = this.world.height(wx, wz) + hubY;

        w.hub = sb.addNode(
          wx,
          Math.max(hy, gy + hubY - 0.06),
          wz,
          sp.wheelMass,
          sp.wheelR * 0.6,
          1,
        );

        const latNode = id(ax.sec, side > 0 ? 0 : 1);
        const trNode = id(ax.tr, side > 0 ? 1 : 0);
        const strutNode = id(ax.sec, side > 0 ? 3 : 2);

        w.armLat = sb.addBeam(
          w.hub,
          latNode,
          armK,
          600 * ms,
          armY,
          armY,
          1.6,
          0,
        );

        w.armTr = sb.addBeam(
          w.hub,
          trNode,
          armK,
          600 * ms,
          armY,
          armY,
          1.6,
          0,
        );

        const share = ai === 0
          ? loadF / 2
          : loadR / (2 * nRear);

        const corner = Math.max(
          share - sp.wheelMass * G,
          2000 * ms * 0.3,
        );

        const sprung = corner / G;
        const k0 = sprung * Math.pow(2 * Math.PI * sp.suspFreq, 2);
        const c0 = 2 * sp.suspZeta * Math.sqrt(k0 * sprung);

        const si = sb.addBeam(
          w.hub,
          strutNode,
          1,
          1,
          1e9,
          1e9,
          9,
          1,
        );

        const len = sb.rest0[si];
        const dy = Math.abs(
          sb.pos[strutNode * 3 + 1] -
          sb.pos[w.hub * 3 + 1],
        );

        const cosT = Math.max(0.5, dy / len);
        const kk = k0 / (cosT * cosT);

        sb.k[si] = kk;
        sb.k0[si] = kk;
        sb.c[si] = c0 / (cosT * cosT);
        sb.rest[si] = len + corner / cosT / kk;
        sb.rest0[si] = sb.rest[si];

        sb.lmin[si] = len - (sp.travel * 0.55) / cosT;
        sb.lmax[si] = len + (sp.travel * 0.45) / cosT;

        w.strut = si;
        w.load = share;

        this.wheels.push(w);
      }
    });

    // Aerodynamic forces are applied explicitly per chassis node.
    sb.dragCoef = 0;
    sb.finalize(1.0);

    // Rest centre in local vehicle coordinates.
    let ax = 0;
    let ay = 0;
    let az = 0;

    for (let s = 0; s < S; s++) {
      for (let j = 0; j < 6; j++) {
        ax += j % 2 === 0 ? -sp.sec[s][1] : sp.sec[s][1];
        ay += sp.sec[s][2 + (j >> 1)];
        az += sp.sec[s][0];
      }
    }

    this.rcx = ax / (S * 6);
    this.rcy = ay / (S * 6);
    this.rcz = az / (S * 6);

    // Drivetrain reset.
    this.gear = 1;
    this.rpm = sp.engine.idle;
    this.boost = 0;
    this.temp = 85;
    this.steerAngle = 0;
    this.steerInput = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = 0;
    this.driveThr = 0;
    this.prevThr = 0;
    this.parked = false;
    this.parkTimer = 0;
    this.shiftTimer = 0;
    this.damage = 0;
    this.frontDamage = 0;
    this.crashEnergy = 0;

    this.computeFrame();
  }

  computeFrame() {
    const p = this.sb.pos;
    const v = this.sb.vel;
    const S = this.S;
    const g = Math.max(1, Math.floor(S / 3));

    let fx = 0, fy = 0, fz = 0;
    let rx = 0, ry = 0, rz = 0;
    let ux = 0, uy = 0, uz = 0;
    let cx = 0, cy = 0, cz = 0;
    let vx = 0, vy = 0, vz = 0;

    for (let s = 0; s < S; s++) {
      const fsign = s < g ? 1 : s >= S - g ? -1 : 0;

      for (let j = 0; j < 6; j++) {
        const i = (s * 6 + j) * 3;
        const x = p[i];
        const y = p[i + 1];
        const z = p[i + 2];

        cx += x;
        cy += y;
        cz += z;

        vx += v[i];
        vy += v[i + 1];
        vz += v[i + 2];

        if (fsign) {
          fx += fsign * x;
          fy += fsign * y;
          fz += fsign * z;
        }

        const rsn = j % 2 === 0 ? -1 : 1;
        rx += rsn * x;
        ry += rsn * y;
        rz += rsn * z;

        const usn = (j >> 1) === 0 ? -1 :
          (j >> 1) === 2 ? 1 : 0;

        ux += usn * x;
        uy += usn * y;
        uz += usn * z;
      }
    }

    const n = S * 6;

    this.cx = cx / n;
    this.cy = cy / n;
    this.cz = cz / n;

    this.cvx = vx / n;
    this.cvy = vy / n;
    this.cvz = vz / n;

    let l = Math.hypot(fx, fy, fz) || 1;

    fx /= l;
    fy /= l;
    fz /= l;

    const d = ux * fx + uy * fy + uz * fz;

    ux -= d * fx;
    uy -= d * fy;
    uz -= d * fz;

    l = Math.hypot(ux, uy, uz) || 1;

    ux /= l;
    uy /= l;
    uz /= l;

    // Right = up x forward.
    rx = uy * fz - uz * fy;
    ry = uz * fx - ux * fz;
    rz = ux * fy - uy * fx;

    this.fx = fx;
    this.fy = fy;
    this.fz = fz;

    this.rx = rx;
    this.ry = ry;
    this.rz = rz;

    this.ux = ux;
    this.uy = uy;
    this.uz = uz;

    this.speed = this.cvx * fx + this.cvy * fy + this.cvz * fz;
  }

  localToWorld(lx: number, ly: number, lz: number, out: number[]) {
    lx -= this.rcx;
    ly -= this.rcy;
    lz -= this.rcz;

    out[0] = this.cx + this.rx * lx + this.ux * ly + this.fx * lz;
    out[1] = this.cy + this.ry * lx + this.uy * ly + this.fy * lz;
    out[2] = this.cz + this.rz * lx + this.uz * ly + this.fz * lz;
  }

  // ---------- controls & gearbox ----------
  control(inp: CarInput, dt: number) {
    if (!Number.isFinite(dt) || dt <= 0) return;

    const sp = this.spec;
    const spd = this.speed;
    const aspd = Math.abs(spd);

    // Speed-sensitive steering limit.
    const lim = sp.steerMax *
      (1 - 0.78 * Math.min(1, Math.max(0, (aspd - 6) / 36)));

    const target = inp.steer * lim;
    const rate = (
      Math.abs(target) < Math.abs(this.steerAngle) ? 4.5 : 3.2
    ) * dt;

    this.steerAngle += Math.max(
      -rate,
      Math.min(rate, target - this.steerAngle),
    );

    this.steerInput = inp.steer;

    const thrIn = inp.throttle;
    const brkIn = inp.brake;

    this.throttle = thrIn;
    this.handbrake = inp.handbrake;

    // Parking brake logic.
    if (
      aspd < 0.35 &&
      thrIn < 0.04 &&
      brkIn < 0.04 &&
      inp.handbrake < 0.1
    ) {
      this.parkTimer += dt;
      if (this.parkTimer > 1.4) this.parked = true;
    } else {
      this.parkTimer = 0;
      if (thrIn > 0.04 || brkIn > 0.04) this.parked = false;
    }

    const nG = sp.gears.length;

    if (this.auto) {
      if (
        this.gear <= 0 &&
        thrIn > 0.05 &&
        brkIn < 0.2 &&
        spd > -1.5
      ) {
        this.gear = 1;
      } else if (
        brkIn > 0.05 &&
        thrIn < 0.05 &&
        spd < 0.8 &&
        this.gear >= 0
      ) {
        this.gear = -1;
      } else if (
        this.gear === -1 &&
        thrIn > 0.05 &&
        brkIn < 0.2 &&
        spd > -1.5
      ) {
        this.gear = 1;
      }
    }

    if (this.gear === -1) {
      this.driveThr = brkIn;
      this.brake = aspd > 0.6 && spd > 0
        ? Math.max(thrIn, 0)
        : spd < -0.6 ? thrIn : 0;

      if (spd > 0.6) {
        this.brake = Math.max(this.brake, brkIn);
      }
    } else {
      this.driveThr = thrIn;
      this.brake = brkIn;
    }

    this.shiftTimer = Math.max(0, this.shiftTimer - dt);

    if (this.auto && this.gear >= 1 && this.shiftTimer <= 0) {
      const e0 = sp.engine;
      const red = e0.redline;
      const up = red * (0.66 + 0.28 * this.driveThr);
      const down = red * 0.3 + e0.idle * 0.2;

      const rNow = sp.gears[this.gear - 1];
      const rLow = this.gear > 1
        ? sp.gears[this.gear - 2]
        : rNow;

      const kick =
        this.driveThr > 0.7 &&
        this.gear > 1 &&
        this.rpm < red * (e0.peak * 0.8) &&
        (this.rpm * rLow) / rNow < red * 0.82;

      if (kick) {
        this.gear--;
        this.shiftTimer = 0.2;
      } else if (this.rpm > up && this.gear < nG) {
        this.gear++;
        this.shiftTimer = 0.28;
      } else if (this.rpm < down && this.gear > 1 && aspd > 1) {
        this.gear--;
        this.shiftTimer = 0.18;
      }
    }

    // Turbo response and engine temperature.
    const e = sp.engine;
    const rpmN = this.rpm / e.redline;

    const bt = this.driveThr *
      Math.min(1, Math.max(0, (rpmN - 0.28) / 0.35));

    this.boost += (bt - this.boost) *
      (1 - Math.exp(-dt * (bt > this.boost ? 2.4 : 5)));

    if (
      this.prevThr > 0.6 &&
      this.driveThr < 0.25 &&
      this.boost > 0.5
    ) {
      this.blowOff = true;
      this.boost *= 0.35;
    }

    this.prevThr = this.driveThr;

    const tt = 84 +
      22 * this.driveThr * rpmN +
      this.frontDamage * 140 -
      14 * Math.min(1, aspd / 30);

    this.temp += (tt - this.temp) *
      (1 - Math.exp(-dt * 0.08));
  }

  shiftUp() {
    if (this.gear < this.spec.gears.length) {
      this.gear++;
      this.shiftTimer = 0.25;
    }
  }

  shiftDown() {
    if (this.gear > -1) {
      this.gear--;
      this.shiftTimer = 0.2;
    }
  }

  get modeLetter(): string {
    if (this.parked) return "P";
    if (this.gear < 0) return "R";
    if (this.gear === 0) return "N";
    return "D";
  }

  // ---------- frame-level housekeeping ----------
  beginFrame() {
    this.sb.clearEvents();
    this.sb.prepare(this.world);
    this.blowOff = false;
  }

  endFrame() {
    const sb = this.sb;
    this.crashEnergy = sb.plasticWork;

    if (sb.newlyBroken.length) {
      for (let s = 0; s < this.longBeams.length; s++) {
        if (this.severed[s]) continue;

        let n = 0;
        for (const b of this.longBeams[s]) {
          if (sb.broken[b]) n++;
        }

        if (n >= 5) {
          this.severed[s] = true;
          this.severedDirty = true;
        }
      }

      sb.newlyBroken.length = 0;
    }

    for (const w of this.wheels) {
      w.attached = !(
        sb.broken[w.armLat] ||
        sb.broken[w.armTr]
      );
    }

    let d = 0;
    let fd = 0;
    let nf = 0;

    const nb = this.structBeams.length;

    for (let i = 0; i < nb; i++) {
      const b = this.structBeams[i];
      const rest0 = Math.max(sb.rest0[b], 1e-6);
      const r = Math.abs(sb.rest[b] - sb.rest0[b]) / rest0;

      d += r;

      if (sb.ba[b] < 12 && sb.bb[b] < 12) {
        fd += r;
        nf++;
      }
    }

    this.damage = nb ? d / nb : 0;
    this.frontDamage = nf ? Math.min(1, fd / nf) : 0;

    if (!this.sb.isFinite()) {
      this.exploded = true;
    }
  }

  // ---------- physics sub-step ----------
  step(dt: number) {
    // Reject invalid or non-positive time steps.
    if (!Number.isFinite(dt) || dt <= 0 || this.exploded) {
      return;
    }

    this.computeFrame();

    // Structural spring and damping forces.
    this.sb.computeBeamForces(dt);

    // Engine, gearbox, differential and brake torque.
    this.updateDrivetrain(dt);

    // Suspension, tire contact and wheel forces.
    this.applyWheels(dt);

    // Aerodynamic drag and downforce.
    // This method existed in the original file but was not called.
    this.applyAerodynamics();

    // Integrate all soft-body nodes.
    this.sb.integrate(dt);

    // Resolve terrain and obstacle collisions.
    this.sb.collide(this.world);
  }

  private torqueCurve(rpm: number) {
    const e = this.spec.engine;
    const x = Math.max(0, rpm / e.redline);

    const rise = 1 - Math.exp(-x * (3.0 + e.peak * 2.0));

    const fall = Math.exp(
      -Math.pow(
        Math.max(0, x - e.peak) /
        Math.max(0.18, 1 - e.peak),
        2,
      ) * 1.15,
    );

    const idleCorrection = 0.72 +
      0.28 * Math.min(
        1,
        x / Math.max(0.12, e.peak * 0.55),
      );

    const peakScale = Math.max(
      0.01,
      1 - Math.exp(-e.peak * (3.0 + e.peak * 2.0)),
    );

    return Math.max(
      0.08,
      Math.min(1.08, rise * fall * idleCorrection / peakScale),
    );
  }

  private updateDrivetrain(dt: number) {
    const sp = this.spec;
    const e = sp.engine;

    for (const w of this.wheels) {
      w.driveT = 0;
      w.brakeT = 0;
    }

    let wsum = 0;
    let wn = 0;

    for (const w of this.wheels) {
      if (w.drive && w.attached) {
        wsum += w.omega;
        wn++;
      }
    }

    const wAvg = wn ? wsum / wn : 0;
    const gearIdx = this.gear;

    const ratio = gearIdx === 0
      ? 0
      : (
        gearIdx < 0
          ? sp.reverse
          : sp.gears[Math.min(gearIdx, sp.gears.length) - 1]
      ) * sp.final;

    const dir = gearIdx < 0 ? -1 : 1;
    const rpmW = Math.max(0, wAvg * dir * ratio * RAD2RPM);

    let thr = this.driveThr;

    if (
      gearIdx !== 0 &&
      !this.parked &&
      rpmW < e.idle * 1.3
    ) {
      thr = Math.max(
        thr,
        0.045 * Math.max(0, 1 - Math.abs(this.speed) / 1.8),
      );
    }

    let target: number;

    if (gearIdx === 0 || this.shiftTimer > 0) {
     
