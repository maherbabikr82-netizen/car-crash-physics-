/**
 * Centralized SI-unit tuning for the vehicle solver.
 * Distances: metres, mass: kg, force: N, torque: N m, speed: m/s.
 * These values are conservative starting points, not a substitute for calibration
 * against measured vehicle data.
 */
export const PHYSICS_TUNING = {
  gravity: 9.81,
  fixedStep: 1 / 120,
  maxSubsteps: 12,
  chassis: {
    centerOfMassHeightScale: 0.94,
    structuralStiffnessScale: 1.0,
    plasticYieldScale: 1.0,
    breakStrain: 1.8,
  },
  suspension: {
    wheelRateScale: 1.0,
    bumpStopMultiplier: 12,
    reboundDampingMultiplier: 1.35,
    tireVerticalRate: 150_000,
    tireVerticalDamping: 1_500,
  },
  tire: {
    longitudinalSlipPeak: 0.12,
    lateralSlipPeakRad: 0.11,
    lowSpeedReference: 1.5,
    rollingResistance: [0.014, 0.035, 0.060] as const, // asphalt, dirt, sand
    surfaceGrip: [1.0, 0.72, 0.52] as const,
    offroadGrip: [0.93, 0.86, 0.78] as const,
    peakShape: 1.30,
    stiffness: 2.35,
  },
  aero: {
    airDensity: 1.225,
    liftCoefficient: -0.12, // negative = mild downforce
    dragScale: 1.0,
    downforceSpeedThreshold: 8,
    maxDownforcePerVehicleWeight: 0.65,
  },
  drivetrain: {
    drivelineEfficiency: 0.88,
    engineInertiaResponse: 9.0,
    clutchSlipResponse: 7.0,
    engineBrakingFraction: 0.18,
    shiftTorqueCut: 0.18,
  },
} as const;

export type SurfaceKind = 0 | 1 | 2; // asphalt, dirt, sand
