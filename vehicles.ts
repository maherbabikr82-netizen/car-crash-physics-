// Vehicle definitions for the Node-Beam vehicle physics system.
// Distances: metres. Mass: kg. Torque: N m.
// Keep this interface compatible with car.ts and the vehicle renderer.

export interface AxleDef {
  sec: number;
  tr: number;
  steer: boolean;
  drive: boolean;
}

export interface BodySpec {
  kind: "muscle" | "coupe" | "pickup" | "police" | "semi" | "buggy";
  yb: number;
  e: number;
  lower: number[][];
  belt: number;
  cab?: {
    zf: number;
    zr: number;
    hw: number;
    roof: number;
    a: number;
    b: number;
  };
  twoTone?: boolean;
}

export interface VehicleSpec {
  id: string;
  name: string;
  desc: string;
  color: number;

  // Vehicle and wheel mass properties.
  mass: number;
  wheelR: number;
  wheelW: number;
  wheelMass: number;
  wheelI: number;

  // Tire properties.
  offroadTires: boolean;
  tireMu: number;
  rearMuScale: number;
  trackExtra: number;

  // Chassis cross-sections:
  // [z, halfWidth, lowerY, middleY, upperY, yieldMultiplier, massShare]
  sec: number[][];

  axles: AxleDef[];

  // Suspension properties.
  suspFreq: number;
  suspZeta: number;
  travel: number;

  // Engine properties.
  engine: {
    tq: number;
    idle: number;
    redline: number;
    peak: number;
    turbo: number;
    cyl: number;
    diesel: boolean;
  };

  // Transmission and differential.
  gears: number[];
  reverse: number;
  final: number;
  driveFront: number;
  diffLsd: number;

  // Aerodynamics and steering.
  cdA: number;
  steerMax: number;
  brakeBias: number;

  // Visual body geometry.
  body: BodySpec;
}

export const VEHICLES: VehicleSpec[] = [
  {
    id: "buggy",
    name: "Off-road Buggy",
    desc: "Light 4WD sand rail with long-travel independent suspension.",
    color: 0xff7a00,

    mass: 900,
    wheelR: 0.38,
    wheelW: 0.34,
    wheelMass: 38,
    wheelI: 1.6,

    offroadTires: true,
    tireMu: 1.0,
    rearMuScale: 1.0,
    trackExtra: 0.16,

    sec: [
      [1.75, 0.70, 0.42, 0.74, 0.95, 0.50, 0.10],
      [1.15, 0.78, 0.42, 0.76, 1.00, 0.80, 0.22],
      [0.30, 0.70, 0.42, 0.82, 1.28, 1.80, 0.16],
      [-0.55, 0.70, 0.42, 0.82, 1.30, 1.80, 0.14],
      [-1.20, 0.76, 0.42, 0.78, 1.12, 1.20, 0.26],
      [-1.80, 0.74, 0.44, 0.76, 1.00, 0.70, 0.12],
    ],

    axles: [
      { sec: 1, tr: 2, steer: true, drive: true },
      { sec: 4, tr: 3, steer: false, drive: true },
    ],

    suspFreq: 1.15,
    suspZeta: 0.38,
    travel: 0.30,

    engine: {
      tq: 330,
      idle: 1000,
      redline: 7400,
      peak: 0.60,
      turbo: 0.20,
      cyl: 4,
      diesel: false,
    },

    gears: [3.10, 1.95, 1.40, 1.05, 0.82],
    reverse: 3.00,
    final: 4.20,
    driveFront: 0.42,
    diffLsd: 0.30,

    cdA: 0.90,
    steerMax: 0.62,
    brakeBias: 0.60,

    body: {
      kind: "buggy",
      yb: 0.38,
      e: 0.50,
      lower: [
        [1.80, 0.50, 0.62],
        [1.20, 0.55, 0.66],
        [0.00, 0.56, 0.68],
        [-1.00, 0.56, 0.70],
        [-1.85, 0.50, 0.70],
      ],
      belt: 0.70,
    },
  },

  {
    id: "muscle",
    name: "Muscle Car",
    desc: "Front-engine V8 muscle car with rear-wheel drive.",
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
      [2.40, 0.84, 0.32, 0.62, 0.85, 0.55, 0.09],
      [1.45, 0.88, 0.30, 0.66, 0.98, 0.80, 0.24],
      [0.55, 0.90, 0.30, 0.70, 1.00, 1.80, 0.14],
      [-0.30, 0.90, 0.30, 0.72, 1.30, 2.20, 0.13],
      [-1.05, 0.90, 0.30, 0.72, 1.28, 2.00, 0.12],
      [-1.55, 0.90, 0.30, 0.70, 1.00, 1.20, 0.16],
      [-2.40, 0.86, 0.34, 0.66, 0.98, 0.60, 0.12],
    ],

    axles: [
      { sec: 1, tr: 2, steer: true, drive: false },
      { sec: 5, tr: 3, steer: false, drive: true },
    ],

    suspFreq: 1.40,
    suspZeta: 0.35,
    travel: 0.16,

    engine: {
      tq: 600,
      idle: 800,
      redline: 6400,
      peak: 0.55,
      turbo: 0,
      cyl: 8,
      diesel: false,
    },

    gears: [3.20, 2.10, 1.50, 1.12, 0.85],
    reverse: 3.10,
    final: 3.40,
    driveFront: 0,
    diffLsd: 0.35,

    cdA: 0.75,
    steerMax: 0.55,
    brakeBias: 0.62,

    body: {
      kind: "muscle",
      yb: 0.28,
      e: 0.26,
      lower: [
        [2.45, 0.80, 0.70],
        [2.20, 0.88, 0.82],
        [1.40, 0.93, 0.96],
        [0.60, 0.94, 1.00],
        [-0.30, 0.94, 1.00],
        [-1.60, 0.94, 1.00],
        [-2.15, 0.92, 1.04],
        [-2.45, 0.84, 0.95],
      ],
      belt: 1.00,
      cab: {
        zf: 0.70,
        zr: -1.60,
        hw: 0.74,
        roof: 1.36,
        a: 0.24,
        b: 0.50,
      },
    },
  },

  {
    id: "coupe",
    name: "Drift Coupe",
    desc: "Light turbocharged rear-wheel-drive sports coupe.",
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
      [2.10, 0.80, 0.28, 0.56, 0.72, 0.55, 0.09],
      [1.30, 0.84, 0.28, 0.60, 0.82, 0.80, 0.24],
      [0.45, 0.86, 0.28, 0.62, 0.85, 1.80, 0.14],
      [-0.35, 0.86, 0.28, 0.64, 1.18, 2.20, 0.14],
      [-0.95, 0.86, 0.28, 0.64, 1.12, 2.00, 0.11],
      [-1.40, 0.86, 0.28, 0.62, 0.88, 1.20, 0.15],
      [-2.10, 0.82, 0.30, 0.60, 0.84, 0.60, 0.13],
    ],

    axles: [
      { sec: 1, tr: 2, steer: true, drive: false },
      { sec: 5, tr: 3, steer: false, drive: true },
    ],

    suspFreq: 1.60,
    suspZeta: 0.38,
    travel: 0.13,

    engine: {
      tq: 420,
      idle: 900,
      redline: 7600,
      peak: 0.60,
      turbo: 0.30,
      cyl: 6,
      diesel: false,
    },

    gears: [3.60, 2.30, 1.65, 1.25, 1.00],
    reverse: 3.40,
    final: 3.90,
    driveFront: 0,
    diffLsd: 0.70,

    cdA: 0.62,
    steerMax: 0.60,
    brakeBias: 0.60,

    body: {
      kind: "coupe",
      yb: 0.24,
      e: 0.28,
      lower: [
        [2.15, 0.76, 0.62],
        [1.90, 0.84, 0.72],
        [1.20, 0.88, 0.80],
        [0.50, 0.89, 0.86],
        [-0.40, 0.89, 0.86],
        [-1.40, 0.89, 0.86],
        [-1.95, 0.86, 0.90],
        [-2.15, 0.80, 0.84],
      ],
      belt: 0.86,
      cab: {
        zf: 0.50,
        zr: -1.50,
        hw: 0.70,
        roof: 1.22,
        a: 0.28,
        b: 0.45,
      },
    },
  },

  {
    id: "pickup",
    name: "Pickup Truck",
    desc: "Heavy-duty four-wheel-drive pickup with a raised chassis.",
    color: 0x2e7d32,

    mass: 2300,
    wheelR: 0.40,
    wheelW: 0.32,
    wheelMass: 55,
    wheelI: 3.0,

    offroadTires: true,
    tireMu: 0.98,
    rearMuScale: 1.0,
    trackExtra: -0.04,

    sec: [
      [2.80, 0.88, 0.50, 0.95, 1.20, 0.50, 0.08],
      [1.80, 0.92, 0.50, 0.95, 1.35, 0.80, 0.24],
      [0.80, 0.94, 0.50, 0.98, 1.40, 1.80, 0.12],
      [-0.20, 0.94, 0.50, 1.00, 1.85, 2.20, 0.13],
      [-0.90, 0.94, 0.50, 1.00, 1.80, 2.00, 0.08],
      [-1.60, 0.94, 0.50, 1.05, 1.25, 1.00, 0.07],
      [-2.10, 0.94, 0.50, 1.05, 1.25, 1.20, 0.16],
      [-2.85, 0.92, 0.50, 1.05, 1.25, 0.60, 0.12],
    ],

    axles: [
      { sec: 1, tr: 2, steer: true, drive: true },
      { sec: 6, tr: 4, steer: false, drive: true },
    ],

    suspFreq: 1.25,
    suspZeta: 0.38,
    travel: 0.22,

    engine: {
      tq: 760,
      idle: 700,
      redline: 5600,
      peak: 0.50,
      turbo: 0,
      cyl: 8,
      diesel: false,
    },

    gears: [3.90, 2.40, 1.55, 1.10, 0.82],
    reverse: 3.70,
    final: 3.70,
    driveFront: 0.40,
    diffLsd: 0.35,

    cdA: 1.30,
    steerMax: 0.52,
    brakeBias: 0.62,

    body: {
      kind: "pickup",
      yb: 0.44,
      e: 0.24,
      lower: [
        [2.85, 0.84, 0.98],
        [2.60, 0.94, 1.10],
        [1.80, 0.97, 1.30],
        [0.90, 0.98, 1.34],
        [-0.20, 0.98, 1.34],
        [-1.20, 0.98, 1.34],
        [-1.30, 0.98, 1.08],
        [-2.80, 0.98, 1.08],
        [-2.90, 0.96, 1.08],
      ],
      belt: 1.34,
      cab: {
        zf: 1.00,
        zr: -1.25,
        hw: 0.84,
        roof: 1.88,
        a: 0.24,
        b: 0.62,
      },
    },
  },

  {
    id: "semi",
    name: "Heavy Semi-Truck",
    desc: "Heavy diesel semi-truck with tandem rear drive axles.",
    color: 0xd7d7d7,

    mass: 14000,
    wheelR: 0.55,
    wheelW: 0.40,
    wheelMass: 130,
    wheelI: 14,

    offroadTires: false,
    tireMu: 1.0,
    rearMuScale: 1.0,
    trackExtra: -0.05,

    sec: [
      [4.60, 1.10, 0.75, 1.35, 1.90, 0.50, 0.04],
      [3.40, 1.15, 0.75, 1.40, 2.00, 0.80, 0.10],
      [1.60, 1.20, 0.75, 1.50, 3.30, 1.80, 0.07],
      [0.30, 1.20, 0.75, 1.50, 3.30, 2.00, 0.06],
      [-0.90, 1.25, 0.85, 2.10, 4.00, 1.60, 0.07],
      [-3.00, 1.25, 0.85, 2.20, 4.00, 1.20, 0.14],
      [-4.20, 1.25, 0.85, 2.20, 4.00, 1.20, 0.18],
      [-5.60, 1.25, 0.85, 2.20, 4.00, 1.20, 0.18],
      [-6.80, 1.25, 0.85, 2.20, 4.00, 0.70, 0.16],
    ],

    axles: [
      { sec: 1, tr: 2, steer: true, drive: false },
      { sec: 6, tr: 5, steer: false, drive: true },
      { sec: 7, tr: 5, steer: false, drive: true },
    ],

    suspFreq: 1.30,
    suspZeta: 0.40,
    travel: 0.20,

    engine: {
      tq: 2400,
      idle: 650,
      redline: 2400,
      peak: 0.50,
      turbo: 0.25,
      cyl: 6,
      diesel: true,
    },

    gears: [5.50, 3.30, 2.10, 1.40, 1.00],
    reverse: 5.00,
    final: 3.00,
    driveFront: 0,
    diffLsd: 0.40,

    cdA: 6.00,
    steerMax: 0.42,
    brakeBias: 0.45,

    body: {
      kind: "semi",
      yb: 0.62,
      e: 0.30,
      lower: [
        [4.70, 1.00, 1.70],
        [4.40, 1.12, 1.95],
        [3.40, 1.17, 2.10],
        [2.00, 1.20, 2.15],
        [1.00, 1.20, 2.15],
        [-0.30, 1.20, 1.50],
        [-6.90, 1.20, 1.10],
      ],
      belt: 2.15,
      cab: {
        zf: 2.20,
        zr: -0.20,
        hw: 1.10,
        roof: 3.35,
        a: 0.20,
        b: 0.85,
      },
    },
  },

  {
    id: "police",
    name: "Police Cruiser",
    desc: "Full-size high-speed pursuit sedan.",
    color: 0xf2f2f2,

    mass: 1900,
    wheelR: 0.35,
    wheelW: 0.27,
    wheelMass: 44,
    wheelI: 2.0,

    offroadTires: false,
    tireMu: 1.05,
    rearMuScale: 1.0,
    trackExtra: -0.08,

    sec: [
      [2.50, 0.86, 0.32, 0.62, 0.88, 0.55, 0.09],
      [1.50, 0.90, 0.30, 0.66, 1.00, 0.80, 0.24],
      [0.60, 0.92, 0.30, 0.70, 1.02, 1.80, 0.13],
      [-0.35, 0.92, 0.30, 0.72, 1.40, 2.20, 0.13],
      [-1.20, 0.92, 0.30, 0.72, 1.38, 2.00, 0.11],
      [-1.65, 0.92, 0.30, 0.70, 1.05, 1.20, 0.17],
      [-2.50, 0.88, 0.34, 0.68, 1.02, 0.60, 0.13],
    ],

    axles: [
      { sec: 1, tr: 2, steer: true, drive: false },
      { sec: 5, tr: 3, steer: false, drive: true },
    ],

    suspFreq: 1.30,
    suspZeta: 0.38,
    travel: 0.17,

    engine: {
      tq: 560,
      idle: 750,
      redline: 6000,
      peak: 0.50,
      turbo: 0,
      cyl: 8,
      diesel: false,
    },

    gears: [3.30, 2.10, 1.50, 1.10, 0.82],
    reverse: 3.20,
    final: 3.30,
    driveFront: 0,
    diffLsd: 0.30,

    cdA: 0.85,
    steerMax: 0.54,
    brakeBias: 0.62,

    body: {
      kind: "police",
      yb: 0.28,
      e: 0.24,
      lower: [
        [2.55, 0.82, 0.76],
        [2.30, 0.90, 0.88],
        [1.50, 0.95, 1.00],
        [0.70, 0.96, 1.04],
        [-0.35, 0.96, 1.04],
        [-1.65, 0.96, 1.06],
        [-2.25, 0.94, 1.10],
        [-2.55, 0.86, 1.04],
      ],
      belt: 1.04,
      cab: {
        zf: 0.80,
        zr: -1.50,
        hw: 0.80,
        roof: 1.50,
        a: 0.20,
        b: 0.75,
      },
      twoTone: true,
    },
  },
];

/**
 * Validate the vehicle data before constructing a car.
 * Returns an array of readable configuration errors.
 */
export function validateVehicleSpec(spec: VehicleSpec): string[] {
  const errors: string[] = [];

  if (!spec.id.trim()) errors.push("Vehicle id is empty.");
  if (!spec.name.trim()) errors.push("Vehicle name is empty.");

  if (!Number.isFinite(spec.mass) || spec.mass <= 0) {
    errors.push("Vehicle mass must be positive.");
  }

  if (!Number.isFinite(spec.wheelR) || spec.wheelR <= 0) {
    errors.push("Wheel radius must be positive.");
  }

  if (!Number.isFinite(spec.wheelMass) || spec.wheelMass <= 0) {
    errors.push("Wheel mass must be positive.");
  }

  if (!Number.isFinite(spec.suspFreq) || spec.suspFreq <= 0) {
    errors.push("Suspension frequency must be positive.");
  }

  if (
    !Number.isFinite(spec.suspZeta) ||
    spec.suspZeta < 0 ||
    spec.suspZeta > 2
  ) {
    errors.push("Suspension damping ratio must be between 0 and 2.");
  }

  if (!Number.isFinite(spec.travel) || spec.travel <= 0) {
    errors.push("Suspension travel must be positive.");
  }

  if (!Array.isArray(spec.sec) || spec.sec.length < 3) {
    errors.push("Chassis must contain at least three sections.");
  }

  for (let i = 0; i < spec.sec.length; i++) {
    const section = spec.sec[i];

    if (section.length < 7 || section.some((v) => !Number.isFinite(v))) {
      errors.push(`Chassis section ${i} has invalid values.`);
      continue;
    }

    if (section[1] <= 0) {
      errors.push(`Chassis section ${i} has invalid half-width.`);
    }

    if (section[6] < 0) {
      errors.push(`Chassis section ${i} has negative mass share.`);
    }
  }

  if (!Array.isArray(spec.axles) || spec.axles.length < 2) {
    errors.push("Vehicle must have at least two axles.");
  }

  for (let i = 0; i < spec.axles.length; i++) {
    const axle = spec.axles[i];

    if (
      !Number.isInteger(axle.sec) ||
      !Number.isInteger(axle.tr) ||
      axle.sec < 0 ||
      axle.tr < 0 ||
      axle.sec >= spec.sec.length ||
      axle.tr >= spec.sec.length
    ) {
      errors.push(`Axle ${i} references an invalid chassis section.`);
    }
  }

  if (!Array.isArray(spec.gears) || spec.gears.length === 0) {
    errors.push("Transmission must contain at least one forward gear.");
  } else if (
    spec.gears.some((gear) => !Number.isFinite(gear) || gear <= 0)
  ) {
    errors.push("All forward gear ratios must be positive.");
  }

  if (
    !Number.isFinite(spec.driveFront) ||
    spec.driveFront < 0 ||
    spec.driveFront > 1
  ) {
    errors.push("Front torque distribution must be between 0 and 1.");
  }

  if (
    !Number.isFinite(spec.brakeBias) ||
    spec.brakeBias < 0 ||
    spec.brakeBias > 1
  ) {
    errors.push("Brake bias must be between 0 and 1.");
  }

  if (
    !Number.isFinite(spec.diffLsd) ||
    spec.diffLsd < 0 ||
    spec.diffLsd > 1
  ) {
    errors.push("Limited-slip differential strength must be between 0 and 1.");
  }

  const totalMassShare = spec.sec.reduce(
    (sum, section) => sum + (Number.isFinite(section[6]) ? section[6] : 0),
    0,
  );

  if (totalMassShare <= 0) {
    errors.push("Chassis mass distribution must have a positive total.");
  }

  return errors;
}

export function getVehicle(id: string): VehicleSpec {
  return VEHICLES.find((vehicle) => vehicle.id === id) ?? VEHICLES[1];
        }
