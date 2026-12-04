// Vehicle definitions: lattice sections, axles, drivetrain and body shape descriptors.

export interface AxleDef {
  sec: number; // lattice section the hub hangs from
  tr: number; // lattice section the trailing arm pivots on
  steer: boolean;
  drive: boolean;
}

export interface BodySpec {
  kind: "muscle" | "coupe" | "pickup" | "police" | "semi" | "buggy";
  yb: number;
  e: number;
  lower: number[][]; // [z, halfWidth, topY]
  belt: number;
  cab?: { zf: number; zr: number; hw: number; roof: number; a: number; b: number };
  twoTone?: boolean;
}

export interface VehicleSpec {
  id: string;
  name: string;
  desc: string;
  color: number;
  mass: number;
  wheelR: number;
  wheelW: number;
  wheelMass: number;
  wheelI: number;
  offroadTires: boolean;
  tireMu: number;
  rearMuScale: number;
  trackExtra: number;
  // [z, hw, y0, y1, y2, yieldMul, massShare]
  sec: number[][];
  axles: AxleDef[];
  suspFreq: number;
  suspZeta: number;
  travel: number;
  engine: { tq: number; idle: number; redline: number; peak: number; turbo: number; cyl: number; diesel: boolean };
  gears: number[];
  reverse: number;
  final: number;
  driveFront: number; // fraction of torque to front axle when both drive
  diffLsd: number; // limited slip strength 0..1
  cdA: number;
  steerMax: number;
  brakeBias: number;
  body: BodySpec;
}

export const VEHICLES: VehicleSpec[] = [
  {
    id: "buggy",
    name: "Off-road Buggy",
    desc: "Light 4WD sand rail. Long-travel suspension.",
    color: 0xff7a00,
    mass: 900,
    wheelR: 0.38,
    wheelW: 0.34,
    wheelMass: 38,
    wheelI: 1.6,
    offroadTires: true,
    tireMu: 1.0,
    rearMuScale: 1,
    trackExtra: 0.16,
    sec: [
      [1.75, 0.7, 0.42, 0.74, 0.95, 0.5, 0.1],
      [1.15, 0.78, 0.42, 0.76, 1.0, 0.8, 0.22],
      [0.3, 0.7, 0.42, 0.82, 1.28, 1.8, 0.16],
      [-0.55, 0.7, 0.42, 0.82, 1.3, 1.8, 0.14],
      [-1.2, 0.76, 0.42, 0.78, 1.12, 1.2, 0.26],
      [-1.8, 0.74, 0.44, 0.76, 1.0, 0.7, 0.12],
    ],
    axles: [
      { sec: 1, tr: 2, steer: true, drive: true },
      { sec: 4, tr: 3, steer: false, drive: true },
    ],
    suspFreq: 1.15,
    suspZeta: 0.38,
    travel: 0.3,
    engine: { tq: 330, idle: 1000, redline: 7400, peak: 0.6, turbo: 0.2, cyl: 4, diesel: false },
    gears: [3.1, 1.95, 1.4, 1.05, 0.82],
    reverse: 3.0,
    final: 4.2,
    driveFront: 0.42,
    diffLsd: 0.3,
    cdA: 0.9,
    steerMax: 0.62,
    brakeBias: 0.6,
    body: { kind: "buggy", yb: 0.38, e: 0.5, lower: [[1.8, 0.5, 0.62], [1.2, 0.55, 0.66], [0, 0.56, 0.68], [-1.0, 0.56, 0.7], [-1.85, 0.5, 0.7]], belt: 0.7 },
  },
  {
    id: "muscle",
    name: "Muscle Car",
    desc: "Big V8, rear drive. Loud and loose.",
    color: 0xc4161c,
    mass: 1650,
    wheelR: 0.34,
    wheelW: 0.28,
    wheelMass: 42,
    wheelI: 1.8,
    offroadTires: false,
    tireMu: 1.05,
    rearMuScale: 1.0,
    trackExtra: -0.08,
    sec: [
      [2.4, 0.84, 0.32, 0.62, 0.85, 0.55, 0.09],
      [1.45, 0.88, 0.3, 0.66, 0.98, 0.8, 0.24],
      [0.55, 0.9, 0.3, 0.7, 1.0, 1.8, 0.14],
      [-0.3, 0.9, 0.3, 0.72, 1.3, 2.2, 0.13],
      [-1.05, 0.9, 0.3, 0.72, 1.28, 2.0, 0.12],
      [-1.55, 0.9, 0.3, 0.7, 1.0, 1.2, 0.16],
      [-2.4, 0.86, 0.34, 0.66, 0.98, 0.6, 0.12],
    ],
    axles: [
      { sec: 1, tr: 2, steer: true, drive: false },
      { sec: 5, tr: 3, steer: false, drive: true },
    ],
    suspFreq: 1.4,
    suspZeta: 0.35,
    travel: 0.16,
    engine: { tq: 600, idle: 800, redline: 6400, peak: 0.55, turbo: 0, cyl: 8, diesel: false },
    gears: [3.2, 2.1, 1.5, 1.12, 0.85],
    reverse: 3.1,
    final: 3.4,
    driveFront: 0,
    diffLsd: 0.35,
    cdA: 0.75,
    steerMax: 0.55,
    brakeBias: 0.62,
    body: {
      kind: "muscle",
      yb: 0.28,
      e: 0.26,
      lower: [[2.45, 0.8, 0.7], [2.2, 0.88, 0.82], [1.4, 0.93, 0.96], [0.6, 0.94, 1.0], [-0.3, 0.94, 1.0], [-1.6, 0.94, 1.0], [-2.15, 0.92, 1.04], [-2.45, 0.84, 0.95]],
      belt: 1.0,
      cab: { zf: 0.7, zr: -1.6, hw: 0.74, roof: 1.36, a: 0.24, b: 0.5 },
    },
  },
  {
    id: "coupe",
    name: "Drift Coupe",
    desc: "Turbo RWD with a lively rear end.",
    color: 0x1e88e5,
    mass: 1250,
    wheelR: 0.32,
    wheelW: 0.27,
    wheelMass: 36,
    wheelI: 1.5,
    offroadTires: false,
    tireMu: 1.05,
    rearMuScale: 0.88,
    trackExtra: -0.08,
    sec: [
      [2.1, 0.8, 0.28, 0.56, 0.72, 0.55, 0.09],
      [1.3, 0.84, 0.28, 0.6, 0.82, 0.8, 0.24],
      [0.45, 0.86, 0.28, 0.62, 0.85, 1.8, 0.14],
      [-0.35, 0.86, 0.28, 0.64, 1.18, 2.2, 0.14],
      [-0.95, 0.86, 0.28, 0.64, 1.12, 2.0, 0.11],
      [-1.4, 0.86, 0.28, 0.62, 0.88, 1.2, 0.15],
      [-2.1, 0.82, 0.3, 0.6, 0.84, 0.6, 0.13],
    ],
    axles: [
      { sec: 1, tr: 2, steer: true, drive: false },
      { sec: 5, tr: 3, steer: false, drive: true },
    ],
    suspFreq: 1.6,
    suspZeta: 0.38,
    travel: 0.13,
    engine: { tq: 420, idle: 900, redline: 7600, peak: 0.6, turbo: 0.3, cyl: 6, diesel: false },
    gears: [3.6, 2.3, 1.65, 1.25, 1.0],
    reverse: 3.4,
    final: 3.9,
    driveFront: 0,
    diffLsd: 0.7,
    cdA: 0.62,
    steerMax: 0.6,
    brakeBias: 0.6,
    body: {
      kind: "coupe",
      yb: 0.24,
      e: 0.28,
      lower: [[2.15, 0.76, 0.62], [1.9, 0.84, 0.72], [1.2, 0.88, 0.8], [0.5, 0.89, 0.86], [-0.4, 0.89, 0.86], [-1.4, 0.89, 0.86], [-1.95, 0.86, 0.9], [-2.15, 0.8, 0.84]],
      belt: 0.86,
      cab: { zf: 0.5, zr: -1.5, hw: 0.7, roof: 1.22, a: 0.28, b: 0.45 },
    },
  },
  {
    id: "pickup",
    name: "Pickup Truck",
    desc: "Heavy-duty 4x4 with a bed. Climbs anything.",
    color: 0x2e7d32,
    mass: 2300,
    wheelR: 0.4,
    wheelW: 0.32,
    wheelMass: 55,
    wheelI: 3.0,
    offroadTires: true,
    tireMu: 0.98,
    rearMuScale: 1,
    trackExtra: -0.04,
    sec: [
      [2.8, 0.88, 0.5, 0.95, 1.2, 0.5, 0.08],
      [1.8, 0.92, 0.5, 0.95, 1.35, 0.8, 0.24],
      [0.8, 0.94, 0.5, 0.98, 1.4, 1.8, 0.12],
      [-0.2, 0.94, 0.5, 1.0, 1.85, 2.2, 0.13],
      [-0.9, 0.94, 0.5, 1.0, 1.8, 2.0, 0.08],
      [-1.6, 0.94, 0.5, 1.05, 1.25, 1.0, 0.07],
      [-2.1, 0.94, 0.5, 1.05, 1.25, 1.2, 0.16],
      [-2.85, 0.92, 0.5, 1.05, 1.25, 0.6, 0.12],
    ],
    axles: [
      { sec: 1, tr: 2, steer: true, drive: true },
      { sec: 6, tr: 4, steer: false, drive: true },
    ],
    suspFreq: 1.25,
    suspZeta: 0.38,
    travel: 0.22,
    engine: { tq: 760, idle: 700, redline: 5600, peak: 0.5, turbo: 0, cyl: 8, diesel: false },
    gears: [3.9, 2.4, 1.55, 1.1, 0.82],
    reverse: 3.7,
    final: 3.7,
    driveFront: 0.4,
    diffLsd: 0.35,
    cdA: 1.3,
    steerMax: 0.52,
    brakeBias: 0.62,
    body: {
      kind: "pickup",
      yb: 0.44,
      e: 0.24,
      lower: [[2.85, 0.84, 0.98], [2.6, 0.94, 1.1], [1.8, 0.97, 1.3], [0.9, 0.98, 1.34], [-0.2, 0.98, 1.34], [-1.2, 0.98, 1.34], [-1.3, 0.98, 1.08], [-2.8, 0.98, 1.08], [-2.9, 0.96, 1.08]],
      belt: 1.34,
      cab: { zf: 1.0, zr: -1.25, hw: 0.84, roof: 1.88, a: 0.24, b: 0.62 },
    },
  },
  {
    id: "semi",
    name: "Heavy Semi-Truck",
    desc: "15-tonne rig. Momentum is everything.",
    color: 0xd7d7d7,
    mass: 14000,
    wheelR: 0.55,
    wheelW: 0.4,
    wheelMass: 130,
    wheelI: 14,
    offroadTires: false,
    tireMu: 1.0,
    rearMuScale: 1,
    trackExtra: -0.05,
    sec: [
      [4.6, 1.1, 0.75, 1.35, 1.9, 0.5, 0.04],
      [3.4, 1.15, 0.75, 1.4, 2.0, 0.8, 0.1],
      [1.6, 1.2, 0.75, 1.5, 3.3, 1.8, 0.07],
      [0.3, 1.2, 0.75, 1.5, 3.3, 2.0, 0.06],
      [-0.9, 1.25, 0.85, 2.1, 4.0, 1.6, 0.07],
      [-3.0, 1.25, 0.85, 2.2, 4.0, 1.2, 0.14],
      [-4.2, 1.25, 0.85, 2.2, 4.0, 1.2, 0.18],
      [-5.6, 1.25, 0.85, 2.2, 4.0, 1.2, 0.18],
      [-6.8, 1.25, 0.85, 2.2, 4.0, 0.7, 0.16],
    ],
    axles: [
      { sec: 1, tr: 2, steer: true, drive: false },
      { sec: 6, tr: 5, steer: false, drive: true },
      { sec: 7, tr: 5, steer: false, drive: true },
    ],
    suspFreq: 1.3,
    suspZeta: 0.4,
    travel: 0.2,
    engine: { tq: 2400, idle: 650, redline: 2400, peak: 0.5, turbo: 0.25, cyl: 6, diesel: true },
    gears: [5.5, 3.3, 2.1, 1.4, 1.0],
    reverse: 5.0,
    final: 3.0,
    driveFront: 0,
    diffLsd: 0.4,
    cdA: 6.0,
    steerMax: 0.42,
    brakeBias: 0.45,
    body: {
      kind: "semi",
      yb: 0.62,
      e: 0.3,
      lower: [[4.7, 1.0, 1.7], [4.4, 1.12, 1.95], [3.4, 1.17, 2.1], [2.0, 1.2, 2.15], [1.0, 1.2, 2.15], [-0.3, 1.2, 1.5], [-6.9, 1.2, 1.1]],
      belt: 2.15,
      cab: { zf: 2.2, zr: -0.2, hw: 1.1, roof: 3.35, a: 0.2, b: 0.85 },
    },
  },
  {
    id: "police",
    name: "Police Cruiser",
    desc: "Full-size pursuit sedan.",
    color: 0xf2f2f2,
    mass: 1900,
    wheelR: 0.35,
    wheelW: 0.27,
    wheelMass: 44,
    wheelI: 2.0,
    offroadTires: false,
    tireMu: 1.05,
    rearMuScale: 1,
    trackExtra: -0.08,
    sec: [
      [2.5, 0.86, 0.32, 0.62, 0.88, 0.55, 0.09],
      [1.5, 0.9, 0.3, 0.66, 1.0, 0.8, 0.24],
      [0.6, 0.92, 0.3, 0.7, 1.02, 1.8, 0.13],
      [-0.35, 0.92, 0.3, 0.72, 1.4, 2.2, 0.13],
      [-1.2, 0.92, 0.3, 0.72, 1.38, 2.0, 0.11],
      [-1.65, 0.92, 0.3, 0.7, 1.05, 1.2, 0.17],
      [-2.5, 0.88, 0.34, 0.68, 1.02, 0.6, 0.13],
    ],
    axles: [
      { sec: 1, tr: 2, steer: true, drive: false },
      { sec: 5, tr: 3, steer: false, drive: true },
    ],
    suspFreq: 1.3,
    suspZeta: 0.38,
    travel: 0.17,
    engine: { tq: 560, idle: 750, redline: 6000, peak: 0.5, turbo: 0, cyl: 8, diesel: false },
    gears: [3.3, 2.1, 1.5, 1.1, 0.82],
    reverse: 3.2,
    final: 3.3,
    driveFront: 0,
    diffLsd: 0.3,
    cdA: 0.85,
    steerMax: 0.54,
    brakeBias: 0.62,
    body: {
      kind: "police",
      yb: 0.28,
      e: 0.24,
      lower: [[2.55, 0.82, 0.76], [2.3, 0.9, 0.88], [1.5, 0.95, 1.0], [0.7, 0.96, 1.04], [-0.35, 0.96, 1.04], [-1.65, 0.96, 1.06], [-2.25, 0.94, 1.1], [-2.55, 0.86, 1.04]],
      belt: 1.04,
      cab: { zf: 0.8, zr: -1.5, hw: 0.8, roof: 1.5, a: 0.2, b: 0.75 },
      twoTone: true,
    },
  },
];

export function getVehicle(id: string): VehicleSpec {
  return VEHICLES.find((v) => v.id === id) ?? VEHICLES[1];
}
