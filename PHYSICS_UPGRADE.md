# Hybrid soft-body + rigid-debris physics upgrade

This project retains its custom TypeScript Node/Beam chassis solver and adds a bounded six-degree-of-freedom rigid-debris layer. It does not claim BeamNG.drive parity or finite-element accuracy.

## Architecture

- `src/game/softbody.ts`: existing deformable chassis lattice, beam strain, plastic yield, and beam breakage.
- `src/game/car.ts`: vehicle suspension, tire forces, drivetrain, and per-frame damage metrics.
- `src/game/physicsTuning.ts`: centralized SI-unit tuning values.
- `src/game/hybridPhysics.ts`: rigid-body-like detached panel proxies with mass, linear/angular velocity, gravity, ground response, friction, restitution, and debris/debris impulses.
- `src/game/game.ts`: fixed-step integration and crash-triggered bumper/hood debris spawning.

## Hybrid layer behavior

A severe impact (normal impact speed above 11 m/s) can spawn a bumper proxy; impacts above 17 m/s can also spawn a hood proxy. Debris inherits vehicle velocity and receives an impact-direction impulse. Bodies are bounded to 28 active pieces and are removed after settling or aging out.

The debris solver uses a bounding-sphere broad phase and approximate contact response. Ground height comes from the existing map height function. The panel meshes are visual proxies: the current combined vehicle body mesh is not yet physically cut or hidden panel-by-panel, and debris does not yet collide with the deformable chassis or static map OBB obstacles. These are the next integration steps for a production-grade detachable-parts system.

## Tuning

Edit `src/game/physicsTuning.ts`:

- `chassis.structuralStiffnessScale`: global chassis beam stiffness.
- `chassis.plasticYieldScale`: force threshold for permanent beam deformation.
- `chassis.breakStrain`: structural beam break strain ratio.
- `suspension.wheelRateScale`: suspension spring-rate scaling.
- `suspension.reboundDampingMultiplier`: rebound damping multiplier.
- `tire.surfaceGrip`: asphalt, dirt, sand friction multipliers.
- `aero.dragScale`: aerodynamic drag scaling.
- `aero.liftCoefficient`: negative values provide downforce.
- `drivetrain.drivelineEfficiency`: torque delivery efficiency.

Edit `src/game/hybridPhysics.ts` for debris mass, restitution, friction, cap, and crash impulse scaling. Use small changes and validate stability at the fixed simulation step.

## Running

```bash
npm install
npm run dev
npm run build
```

The source archive's build was not verified in this environment because dependency installation timed out. Run the commands above locally and resolve any environment-specific dependency issues before shipping.
