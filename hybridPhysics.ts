import * as THREE from "three";

/**
 * Lightweight rigid-body debris layer paired with the existing Node/Beam chassis.
 * Units are SI. This is a deliberately bounded real-time solver, not a replacement
 * for a production constraint-based engine (Rapier/Jolt).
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

export class HybridPhysicsSystem {
  readonly root = new THREE.Group();
  readonly bodies: DebrisPart[] = [];

  constructor(private readonly scene: THREE.Scene) {
    scene.add(this.root);
  }

  /** Spawn a detached component with inherited vehicle momentum and crash impulse. */
  spawnPart(
    kind: DebrisPartKind,
    position: THREE.Vector3,
    vehicleVelocity: THREE.Vector3,
    impulseDirection: THREE.Vector3,
    impactSpeed: number,
    color: THREE.ColorRepresentation,
  ) {
    if (this.bodies.length >= MAX_DEBRIS) this.removeBody(0);

    const dimensions = kind === "bumper"
      ? new THREE.Vector3(1.55, 0.22, 0.18)
      : kind === "hood"
        ? new THREE.Vector3(1.25, 0.075, 0.95)
        : new THREE.Vector3(0.075, 0.82, 0.92);
    const mass = kind === "bumper" ? 8.5 : kind === "hood" ? 13 : 11;
    const geometry = new THREE.BoxGeometry(dimensions.x, dimensions.y, dimensions.z);
    const material = new THREE.MeshStandardMaterial({ color, metalness: 0.58, roughness: 0.38 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);

    const dir = impulseDirection.clone();
    if (dir.lengthSq() < 1e-8) dir.set(0, 0.25, 1);
    dir.normalize();
    const speedKick = THREE.MathUtils.clamp(impactSpeed * 0.22, 1.2, 12);
    const velocity = vehicleVelocity.clone().addScaledVector(dir, speedKick);
    velocity.y += Math.min(4.5, impactSpeed * 0.08);

    const body: DebrisPart = {
      kind, mesh, position: position.clone().add(new THREE.Vector3(0, 0.18, 0)),
      velocity, angularVelocity: new THREE.Vector3(
        (Math.random() - 0.5) * 5,
        (Math.random() - 0.5) * 7,
        (Math.random() - 0.5) * 5,
      ), rotation: new THREE.Quaternion(), halfExtents: dimensions.multiplyScalar(0.5),
      mass, restitution: 0.16, friction: 0.62, age: 0, grounded: false,
    };
    body.mesh.position.copy(body.position);
    this.bodies.push(body);
    return body;
  }

  /** Fixed-step integration, ground contact, and approximate debris/debris impulses. */
  update(dt: number, groundHeight: (x: number, z: number) => number) {
    const h = Math.min(dt, 1 / 60);
    for (const b of this.bodies) {
      b.age += h;
      b.velocity.y -= GRAVITY * h;
      b.position.addScaledVector(b.velocity, h);
      this.integrateRotation(b, h);

      // Bounding-sphere ground contact; tangential friction removes sliding energy.
      const radius = b.halfExtents.length() * 0.58;
      const floor = groundHeight(b.position.x, b.position.z) + radius * 0.28;
      if (b.position.y < floor) {
        b.position.y = floor;
        if (b.velocity.y < 0) b.velocity.y = -b.velocity.y * b.restitution;
        const tangent = Math.hypot(b.velocity.x, b.velocity.z);
        const frictionDrop = Math.min(1, b.friction * h * (b.grounded ? 5.5 : 2.2));
        b.velocity.x *= 1 - frictionDrop;
        b.velocity.z *= 1 - frictionDrop;
        b.angularVelocity.multiplyScalar(1 - Math.min(1, h * 1.8));
        b.grounded = true;
        if (Math.abs(b.velocity.y) < 0.45) b.velocity.y = 0;
        if (tangent < 0.08) { b.velocity.x = 0; b.velocity.z = 0; }
      } else b.grounded = false;
      b.mesh.position.copy(b.position);
      b.mesh.quaternion.copy(b.rotation);
    }

    // Broad-phase sphere pairs, followed by a normal impulse with restitution.
    for (let i = 0; i < this.bodies.length; i++) {
      const a = this.bodies[i];
      for (let j = i + 1; j < this.bodies.length; j++) {
        const b = this.bodies[j];
        const delta = b.position.clone().sub(a.position);
        const ra = a.halfExtents.length() * 0.55;
        const rb = b.halfExtents.length() * 0.55;
        const dist = delta.length();
        const penetration = ra + rb - dist;
        if (penetration <= 0) continue;
        const n = dist > 1e-6 ? delta.multiplyScalar(1 / dist) : new THREE.Vector3(0, 1, 0);
        const invA = 1 / a.mass, invB = 1 / b.mass;
        const rel = b.velocity.clone().sub(a.velocity);
        const vn = rel.dot(n);
        if (vn < 0) {
          const impulse = -(1 + Math.min(a.restitution, b.restitution)) * vn / (invA + invB);
          a.velocity.addScaledVector(n, -impulse * invA);
          b.velocity.addScaledVector(n, impulse * invB);
        }
        const correction = Math.max(0, penetration - 0.002) * 0.55 / (invA + invB);
        a.position.addScaledVector(n, -correction * invA);
        b.position.addScaledVector(n, correction * invB);
      }
    }

    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (b.age > 24 || b.position.y < -30 || b.velocity.lengthSq() < 0.002 && b.grounded && b.age > 8) this.removeBody(i);
    }
  }

  clear() { while (this.bodies.length) this.removeBody(this.bodies.length - 1); }

  dispose() {
    this.clear();
    this.scene.remove(this.root);
  }

  private integrateRotation(body: DebrisPart, dt: number) {
    const w = body.angularVelocity;
    const speed = w.length();
    if (speed < 1e-7) return;
    const dq = new THREE.Quaternion().setFromAxisAngle(w.clone().multiplyScalar(1 / speed), speed * dt);
    body.rotation.multiply(dq).normalize();
    // Approximate angular drag and energy loss from thin sheet-metal flex.
    w.multiplyScalar(Math.exp(-0.32 * dt));
  }

  private removeBody(index: number) {
    const [body] = this.bodies.splice(index, 1);
    if (!body) return;
    this.root.remove(body.mesh);
    body.mesh.geometry.dispose();
    const material = body.mesh.material;
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else material.dispose();
  }
}
