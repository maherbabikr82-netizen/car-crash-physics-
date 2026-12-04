
import * as THREE from "three";

/**
 * Hybrid rigid-body debris physics.
 *
 * Units:
 * - Distance: metres
 * - Mass: kilograms
 * - Velocity: metres / second
 * - Angular velocity: radians / second
 * - Force: newtons
 *
 * This system is designed to work alongside the Node/Beam soft-body
 * chassis solver. It is a lightweight real-time debris solver, not a
 * replacement for a full production rigid-body engine.
 */

export type DebrisPartKind = "bumper" | "hood" | "door";

export interface DebrisPart {
  kind: DebrisPartKind;
  mesh: THREE.Mesh;

  position: THREE.Vector3;
  velocity: THREE.Vector3;

  angularVelocity: THREE.Vector3;
  rotation: THREE.Quaternion;

  halfExtents: THREE.Vector3;

  mass: number;
  restitution: number;
  friction: number;

  age: number;
  grounded: boolean;
}

const MAX_DEBRIS = 28;

const GRAVITY = 9.81;

const MAX_STEP = 1 / 120;

const LINEAR_SLEEP_SPEED = 0.045;
const ANGULAR_SLEEP_SPEED = 0.08;

const POSITION_SLOP = 0.002;
const POSITION_CORRECTION = 0.65;

const MAX_LINEAR_SPEED = 90;
const MAX_ANGULAR_SPEED = 35;

const TEMP_VECTOR = new THREE.Vector3();

export class HybridPhysicsSystem {
  readonly root = new THREE.Group();

  readonly bodies: DebrisPart[] = [];

  private accumulator = 0;

  private disposed = false;

  constructor(private readonly scene: THREE.Scene) {
    this.scene.add(this.root);
  }

  /**
   * Spawn a detached component.
   *
   * The new component inherits the vehicle's linear velocity and receives
   * an additional impulse in the supplied impact direction.
   */
  spawnPart(
    kind: DebrisPartKind,
    position: THREE.Vector3,
    vehicleVelocity: THREE.Vector3,
    impulseDirection: THREE.Vector3,
    impactSpeed: number,
    color: THREE.ColorRepresentation,
  ): DebrisPart {
    if (this.disposed) {
      throw new Error(
        "Cannot spawn debris after HybridPhysicsSystem.dispose().",
      );
    }

    if (this.bodies.length >= MAX_DEBRIS) {
      this.removeBody(0);
    }

    const dimensions = this.getDimensions(kind);

    const mass = this.getMass(kind);

    const geometry = new THREE.BoxGeometry(
      dimensions.x,
      dimensions.y,
      dimensions.z,
    );

    const material = new THREE.MeshStandardMaterial({
      color,
      metalness: 0.58,
      roughness: 0.38,
    });

    const mesh = new THREE.Mesh(geometry, material);

    mesh.castShadow = true;
    mesh.receiveShadow = true;

    this.root.add(mesh);

    const direction = impulseDirection.clone();

    if (
      !Number.isFinite(direction.x) ||
      !Number.isFinite(direction.y) ||
      !Number.isFinite(direction.z) ||
      direction.lengthSq() < 1e-8
    ) {
      direction.set(0, 0.25, 1);
    }

    direction.normalize();

    const safeImpactSpeed = THREE.MathUtils.clamp(
      Number.isFinite(impactSpeed) ? impactSpeed : 0,
      0,
      120,
    );

    const speedKick = THREE.MathUtils.clamp(
      safeImpactSpeed * 0.22,
      1.2,
      12,
    );

    const velocity = vehicleVelocity.clone();

    if (
      !Number.isFinite(velocity.x) ||
      !Number.isFinite(velocity.y) ||
      !Number.isFinite(velocity.z)
    ) {
      velocity.set(0, 0, 0);
    }

    velocity.addScaledVector(direction, speedKick);

    velocity.y += Math.min(
      4.5,
      safeImpactSpeed * 0.08,
    );

    // Approximate angular impulse from the impact.
    const randomSpin = new THREE.Vector3(
      (Math.random() - 0.5) * 5,
      (Math.random() - 0.5) * 7,
      (Math.random() - 0.5) * 5,
    );

    const angularVelocity = randomSpin.add(
      new THREE.Vector3(
        direction.z * safeImpactSpeed * 0.035,
        direction.x * safeImpactSpeed * 0.025,
        -direction.y * safeImpactSpeed * 0.035,
      ),
    );

    angularVelocity.clampLength(
      0,
      MAX_ANGULAR_SPEED,
    );

    const body: DebrisPart = {
      kind,
      mesh,

      position: position.clone().add(
        new THREE.Vector3(0, 0.18, 0),
      ),

      velocity,

      angularVelocity,

      rotation: new THREE.Quaternion(),

      halfExtents: dimensions.multiplyScalar(0.5),

      mass,

      restitution: 0.16,

      friction: 0.62,

      age: 0,

      grounded: false,
    };

    body.mesh.position.copy(body.position);

    body.mesh.quaternion.copy(body.rotation);

    this.bodies.push(body);

    return body;
  }

  /**
   * Physical dimensions of detached parts.
   */
  private getDimensions(
    kind: DebrisPartKind,
  ): THREE.Vector3 {
    switch (kind) {
      case "bumper":
        return new THREE.Vector3(
          1.55,
          0.22,
          0.18,
        );

      case "hood":
        return new THREE.Vector3(
          1.25,
          0.075,
          0.95,
        );

      case "door":
        return new THREE.Vector3(
          0.075,
          0.82,
          0.92,
        );

      default:
        return new THREE.Vector3(
          0.5,
          0.3,
          0.5,
        );
    }
  }

  /**
   * Approximate physical mass of each detached component.
   */
  private getMass(
    kind: DebrisPartKind,
  ): number {
    switch (kind) {
      case "bumper":
        return 8.5;

      case "hood":
        return 13;

      case "door":
        return 11;

      default:
        return 5;
    }
  }

  /**
   * Fixed-step simulation.
   *
   * The accumulator prevents large frame-time changes from producing
   * unstable integration steps.
   */
  update(
    dt: number,
    groundHeight: (x: number, z: number) => number,
  ) {
    if (this.disposed || this.bodies.length === 0) {
      return;
    }

    if (!Number.isFinite(dt) || dt <= 0) {
      return;
    }

    // Avoid a huge backlog after a frame stall.
    const frameTime = Math.min(dt, 0.1);

    this.accumulator += frameTime;

    let steps = 0;

    while (
      this.accumulator >= MAX_STEP &&
      steps < 12
    ) {
      this.simulateStep(
        MAX_STEP,
        groundHeight,
      );

      this.accumulator -= MAX_STEP;

      steps++;
    }

    // Avoid accumulating an unbounded simulation backlog.
    if (steps >= 12) {
      this.accumulator = Math.min(
        this.accumulator,
        MAX_STEP,
      );
    }

    this.updateMeshes();
    this.removeExpiredBodies();
  }

  /**
   * One deterministic physics substep.
   */
  private simulateStep(
    dt: number,
    groundHeight: (x: number, z: number) => number,
  ) {
    for (const body of this.bodies) {
      this.integrateBody(body, dt);

      this.resolveGroundContact(
        body,
        groundHeight,
        dt,
      );
    }

    this.resolveBodyCollisions(dt);
  }

  /**
   * Integrate linear and angular motion.
   */
  private integrateBody(
    body: DebrisPart,
    dt: number,
  ) {
    body.age += dt;

    // Gravity.
    body.velocity.y -= GRAVITY * dt;

    // Linear drag in air.
    const airDrag = Math.exp(-0.025 * dt);

    body.velocity.multiplyScalar(airDrag);

    // Limit numerical explosions.
    if (body.velocity.lengthSq() >
      MAX_LINEAR_SPEED * MAX_LINEAR_SPEED) {
      body.velocity.setLength(MAX_LINEAR_SPEED);
    }

    if (body.angularVelocity.lengthSq() >
      MAX_ANGULAR_SPEED * MAX_ANGULAR_SPEED) {
      body.angularVelocity.setLength(
        MAX_ANGULAR_SPEED,
      );
    }

    body.position.addScaledVector(
      body.velocity,
      dt,
    );

    this.integrateRotation(body, dt);
  }

  /**
   * Integrate quaternion orientation from angular velocity.
   */
  private integrateRotation(
    body: DebrisPart,
    dt: number,
  ) {
    const angularVelocity = body.angularVelocity;

    const speed = angularVelocity.length();

    if (speed < 1e-7) {
      return;
    }

    const axis = angularVelocity.clone().multiplyScalar(
      1 / speed,
    );

    const deltaRotation = new THREE.Quaternion()
      .setFromAxisAngle(
        axis,
        speed * dt,
      );

    body.rotation
      .multiply(deltaRotation)
      .normalize();

    // Rotational air damping.
    angularVelocity.multiplyScalar(
      Math.exp(-0.32 * dt),
    );
  }

  /**
   * Calculate the vertical support radius of an oriented box.
   *
   * Unlike a fixed bounding sphere, this accounts for the part's rotation.
   */
  private getVerticalExtent(
    body: DebrisPart,
  ): number {
    const q = body.rotation;

    const hx = body.halfExtents.x;
    const hy = body.halfExtents.y;
    const hz = body.halfExtents.z;

    const upX = 2 * (
      q.x * q.y - q.w * q.z
    );

    const upY = 1 - 2 * (
      q.x * q.x + q.z * q.z
    );

    const upZ = 2 * (
      q.y * q.z + q.w * q.x
    );

    return (
      Math.abs(upX) * hx +
      Math.abs(upY) * hy +
      Math.abs(upZ) * hz
    );
  }

  /**
   * Resolve oriented debris contact against the heightfield.
   *
   * The terrain API supplies height only, so the contact normal is
   * approximated from nearby terrain samples.
   */
  private resolveGroundContact(
    body: DebrisPart,
    groundHeight: (x: number, z: number) => number,
    dt: number,
  ) {
    const extent = this.getVerticalExtent(body);

    const groundY = groundHeight(
      body.position.x,
      body.position.z,
    );

    if (!Number.isFinite(groundY)) {
      return;
    }

    const lowestPoint = body.position.y - extent;

    const penetration = groundY - lowestPoint;

    if (penetration <= 0) {
      body.grounded = false;
      return;
    }

    // Approximate the ground normal using finite differences.
    const sampleDistance = 0.12;

    const hL = groundHeight(
      body.position.x - sampleDistance,
      body.position.z,
    );

    const hR = groundHeight(
      body.position.x + sampleDistance,
      body.position.z,
    );

    const hB = groundHeight(
      body.position.x,
      body.position.z - sampleDistance,
    );

    const hF = groundHeight(
      body.position.x,
      body.position.z + sampleDistance,
    );

    const normal = new THREE.Vector3(
      hL - hR,
      sampleDistance * 2,
      hB - hF,
    );

    if (normal.lengthSq() < 1e-8) {
      normal.set(0, 1, 0);
    } else {
      normal.normalize();
    }

    // Keep the normal pointing upward.
    if (normal.y < 0) {
      normal.negate();
    }

    // Positional correction.
    body.position.addScaledVector(
      normal,
      penetration + POSITION_SLOP,
    );

    // Contact point below the centre of mass.
    const contactPoint = new THREE.Vector3(
      body.position.x,
      body.position.y - extent,
      body.position.z,
    );

    const r = contactPoint.clone().sub(
      body.position,
    );

    // Contact velocity includes angular motion.
    const angularVelocityAtContact = new THREE.Vector3()
      .crossVectors(
        body.angularVelocity,
        r,
      );

    const contactVelocity = body.velocity.clone()
      .add(angularVelocityAtContact);

    const normalVelocity = contactVelocity.dot(
      normal,
    );

    if (normalVelocity < 0) {
      const impulseMagnitude =
        -(1 + body.restitution) *
        normalVelocity *
        body.mass;

      const normalImpulse = normal.clone()
        .multiplyScalar(impulseMagnitude);

      body.velocity.addScaledVector(
        normalImpulse,
        1 / body.mass,
      );

      // Friction impulse along the ground plane.
      const tangentVelocity = contactVelocity.clone()
        .addScaledVector(
          normal,
          -normalVelocity,
        );

      const tangentSpeed = tangentVelocity.length();

      if (tangentSpeed > 1e-6) {
        tangentVelocity.multiplyScalar(
          1 / tangentSpeed,
        );

        const maxFrictionImpulse =
          body.friction * impulseMagnitude;

        const desiredFrictionImpulse =
          Math.min(
            maxFrictionImpulse,
            tangentSpeed * body.mass,
          );

        const frictionImpulse =
          tangentVelocity.multiplyScalar(
            -desiredFrictionImpulse,
          );

        body.velocity.addScaledVector(
          frictionImpulse,
          1 / body.mass,
        );

        this.applyAngularImpulse(
          body,
          r,
          frictionImpulse,
        );
      }
    }

    // Ground contact removes some rotational energy.
    const angularDamping = Math.exp(
      -body.friction * dt * 2.5,
    );

    body.angularVelocity.multiplyScalar(
      angularDamping,
    );

    body.grounded = true;

    if (Math.abs(body.velocity.y) < 0.12) {
      body.velocity.y = Math.max(
        0,
        body.velocity.y,
      );
    }

    if (
      body.velocity.length() < LINEAR_SLEEP_SPEED &&
      body.angularVelocity.length() < ANGULAR_SLEEP_SPEED
    ) {
      body.velocity.set(0, 0, 0);
      body.angularVelocity.set(0, 0, 0);
    }
  }

  /**
   * Approximate angular impulse using a box's average rotational inertia.
   *
   * This is a lightweight approximation. A full solver would use a world-space
   * inverse inertia tensor.
   */
  private applyAngularImpulse(
    body: DebrisPart,
    contactOffset: THREE.Vector3,
    impulse: THREE.Vector3,
  ) {
    const torqueImpulse = new THREE.Vector3()
      .crossVectors(
        contactOffset,
        impulse,
      );

    const hx = body.halfExtents.x;
    const hy = body.halfExtents.y;
    const hz = body.halfExtents.z;

    const inertiaX = Math.max(
      1e-5,
      body.mass * (hy * hy + hz * hz) / 3,
    );

    const inertiaY = Math.max(
      1e-5,
      body.mass * (hx * hx + hz * hz) / 3,
    );

    const inertiaZ = Math.max(
      1e-5,
      body.mass * (hx * hx + hy * hy) / 3,
    );

    // Convert the approximate torque impulse into angular velocity.
    body.angularVelocity.x +=
      torqueImpulse.x / inertiaX;

    body.angularVelocity.y +=
      torqueImpulse.y / inertiaY;

    body.angularVelocity.z +=
      torqueImpulse.z / inertiaZ;

    if (body.angularVelocity.length() > MAX_ANGULAR_SPEED) {
      body.angularVelocity.setLength(
        MAX_ANGULAR_SPEED,
      );
    }
  }

  /**
   * Approximate debris/debris collision solver.
   *
   * Broad phase: bounding spheres.
   * Narrow phase: sphere overlap approximation.
   *
   * This is more stable than the original implementation, but it is not
   * an exact oriented-box collision algorithm.
   */
  private resolveBodyCollisions(
    dt: number,
  ) {
    const count = this.bodies.length;

    for (let i = 0; i < count; i++) {
      const a = this.bodies[i];

      for (let j = i + 1; j < count; j++) {
        const b = this.bodies[j];

        const delta = b.position.clone().sub(
          a.position,
        );

        const ra = a.halfExtents.length() * 0.55;
        const rb = b.halfExtents.length() * 0.55;

        const distanceSq = delta.lengthSq();

        const radiusSum = ra + rb;

        if (distanceSq >= radiusSum * radiusSum) {
          continue;
        }

        const distance = Math.sqrt(
          Math.max(distanceSq, 1e-12),
        );

        const normal = distance > 1e-6
          ? delta.multiplyScalar(1 / distance)
          : new THREE.Vector3(0, 1, 0);

        const penetration = radiusSum - distance;

        const invMassA = 1 / a.mass;
        const invMassB = 1 / b.mass;

        const invMassSum = invMassA + invMassB;

        if (invMassSum <= 0) {
          continue;
        }

        // Contact point approximation.
        const contactPoint = a.position.clone()
          .addScaledVector(
            normal,
            ra - penetration * 0.5,
          );

        const rA = contactPoint.clone().sub(
          a.position,
        );

        const rB = contactPoint.clone().sub(
          b.position,
        );

        const angularA = new THREE.Vector3()
          .crossVectors(
            a.angularVelocity,
            rA,
          );

        const angularB = new THREE.Vector3()
          .crossVectors(
            b.angularVelocity,
            rB,
          );

        const velocityA = a.velocity.clone()
          .add(angularA);

        const velocityB = b.velocity.clone()
          .add(angularB);

        const relativeVelocity = velocityB.sub(
          velocityA,
        );

        const normalVelocity = relativeVelocity.dot(
          normal,
        );

        if (normalVelocity < 0) {
          const restitution = Math.min(
            a.restitution,
            b.restitution,
          );

          const impulseMagnitude =
            -(1 + restitution) *
            normalVelocity /
            invMassSum;

          const impulse = normal.clone()
            .multiplyScalar(impulseMagnitude);

          a.velocity.addScaledVector(
            impulse,
            -invMassA,
          );

          b.velocity.addScaledVector(
            impulse,
            invMassB,
          );

          this.applyAngularImpulse(
            a,
            rA,
            impulse.clone().negate(),
          );

          this.applyAngularImpulse(
            b,
            rB,
            impulse,
          );

          // Tangential friction impulse.
          const tangent = relativeVelocity.clone()
            .addScaledVector(
              normal,
              -normalVelocity,
            );

          const tangentLength = tangent.length();

          if (tangentLength > 1e-6) {
            tangent.multiplyScalar(
              1 / tangentLength,
            );

            const friction = Math.sqrt(
              a.friction * b.friction,
            );

            const frictionImpulseMagnitude = Math.min(
              friction * impulseMagnitude,
              tangentLength / invMassSum,
            );

            const frictionImpulse = tangent.multiplyScalar(
              -frictionImpulseMagnitude,
            );

            a.velocity.addScaledVector(
              frictionImpulse,
              -invMassA,
            );

            b.velocity.addScaledVector(
              frictionImpulse,
              invMassB,
            );

            this.applyAngularImpulse(
              a,
              rA,
              frictionImpulse.clone().negate(),
            );

            this.applyAngularImpulse(
              b,
              rB,
              frictionImpulse,
            );
          }
        }

        // Mass-weighted positional correction.
        const correctionMagnitude =
          Math.max(
            0,
            penetration - POSITION_SLOP,
          ) *
          POSITION_CORRECTION /
          invMassSum;

        a.position.addScaledVector(
          normal,
          -correctionMagnitude * invMassA,
        );

        b.position.addScaledVector(
          normal,
          correctionMagnitude * invMassB,
        );
      }
    }
  }

  /**
   * Synchronize Three.js meshes with physics bodies.
   *
   * This happens after collision resolution so the rendered transforms
   * match the corrected physical transforms.
   */
  private updateMeshes() {
    for (const body of this.bodies) {
      body.mesh.position.copy(body.position);

      body.mesh.quaternion.copy(
        body.rotation,
      );

      body.mesh.updateMatrix();
    }
  }

  /**
   * Remove old, sleeping or invalid debris.
   */
  private removeExpiredBodies() {
    for (
      let i = this.bodies.length - 1;
      i >= 0;
      i--
    ) {
      const body = this.bodies[i];

      const invalid =
        !Number.isFinite(body.position.x) ||
        !Number.isFinite(body.position.y) ||
        !Number.isFinite(body.position.z) ||
        !Number.isFinite(body.velocity.x) ||
        !Number.isFinite(body.velocity.y) ||
        !Number.isFinite(body.velocity.z);

      const tooOld = body.age > 24;

      const outOfWorld = body.position.y < -30;

      const sleeping =
        body.velocity.lengthSq() < 0.002 &&
        body.angularVelocity.lengthSq() < 0.0064 &&
        body.grounded &&
        body.age > 8;

      if (
        invalid ||
        tooOld ||
        outOfWorld ||
        sleeping
      ) {
        this.removeBody(i);
      }
    }
  }

  /**
   * Remove one body and release its GPU resources.
   */
  private
