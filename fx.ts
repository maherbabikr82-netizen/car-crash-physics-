import * as THREE from "three";

function softTexture(hard = false) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  if (hard) {
    g.fillStyle = "#fff";
    g.beginPath();
    g.moveTo(32, 4);
    g.lineTo(58, 40);
    g.lineTo(10, 58);
    g.closePath();
    g.fill();
  } else {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.4, "rgba(255,255,255,0.55)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c);
  return t;
}

export class ParticleSystem {
  points: THREE.Points;
  n: number;
  pos: Float32Array;
  vel: Float32Array;
  life: Float32Array;
  maxLife: Float32Array;
  s0: Float32Array;
  s1: Float32Array;
  a0: Float32Array;
  head = 0;
  aSize: Float32Array;
  aAlpha: Float32Array;
  aColor: Float32Array;
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  constructor(n: number, public additive: boolean, public gravity: number, public drag: number, hard = false) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n).fill(1);
    this.s0 = new Float32Array(n);
    this.s1 = new Float32Array(n);
    this.a0 = new Float32Array(n);
    this.aSize = new Float32Array(n);
    this.aAlpha = new Float32Array(n);
    this.aColor = new Float32Array(n * 3);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aSize", new THREE.BufferAttribute(this.aSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.aAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aColor", new THREE.BufferAttribute(this.aColor, 3).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: softTexture(hard) }, scale: { value: 500 } },
      vertexShader: `attribute float aSize; attribute float aAlpha; attribute vec3 aColor; uniform float scale;
        varying float vA; varying vec3 vC;
        void main(){ vA=aAlpha; vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0);
        gl_PointSize = aSize*scale/max(0.1,-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D map; varying float vA; varying vec3 vC;
        void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC, vA*t.a); if(gl_FragColor.a<0.01) discard; }`,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.pos.fill(0, 0, n * 3);
  }
  setScale(heightPx: number, fovDeg: number) {
    this.mat.uniforms.scale.value = (heightPx * 0.5) / Math.tan((fovDeg * Math.PI) / 360);
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, r: number, g: number, b: number, a: number) {
    const i = this.head;
    this.head = (this.head + 1) % this.n;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.s0[i] = s0;
    this.s1[i] = s1;
    this.a0[i] = a;
    this.aColor[i * 3] = r;
    this.aColor[i * 3 + 1] = g;
    this.aColor[i * 3 + 2] = b;
  }
  update(dt: number) {
    const dk = Math.max(0, 1 - this.drag * dt);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.aAlpha[i] = 0;
        this.aSize[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const t = 1 - this.life[i] / this.maxLife[i];
      this.vel[i * 3] *= dk;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * dk - this.gravity * dt;
      this.vel[i * 3 + 2] *= dk;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.aSize[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.aAlpha[i] = this.a0[i] * (t < 0.1 ? t * 10 : 1 - (t - 0.1) / 0.9);
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
  }
  clear() {
    this.life.fill(0);
  }
}

export class SkidMarks {
  mesh: THREE.Mesh;
  n = 2200;
  pos: Float32Array;
  col: Float32Array;
  head = 0;
  last: { v: boolean; lx: number; ly: number; lz: number; rx: number; ry: number; rz: number; a: number }[] = [];
  constructor(wheels = 6) {
    this.pos = new Float32Array(this.n * 4 * 3);
    this.col = new Float32Array(this.n * 4 * 4);
    const idx = new Uint32Array(this.n * 6);
    for (let i = 0; i < this.n; i++) {
      const v = i * 4;
      idx.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    for (let i = 0; i < wheels; i++) this.last.push({ v: false, lx: 0, ly: 0, lz: 0, rx: 0, ry: 0, rz: 0, a: 0 });
  }
  stop(w: number) {
    this.last[w].v = false;
  }
  add(w: number, cx: number, cy: number, cz: number, nx: number, ny: number, nz: number, sx: number, sy: number, sz: number, hw: number, alpha: number) {
    const L = this.last[w];
    const lx = cx - sx * hw + nx * 0.015,
      ly = cy - sy * hw + ny * 0.015,
      lz = cz - sz * hw + nz * 0.015;
    const rx = cx + sx * hw + nx * 0.015,
      ry = cy + sy * hw + ny * 0.015,
      rz = cz + sz * hw + nz * 0.015;
    if (L.v) {
      const i = this.head;
      this.head = (this.head + 1) % this.n;
      const p = i * 12,
        c = i * 16;
      this.pos.set([L.lx, L.ly, L.lz, L.rx, L.ry, L.rz, lx, ly, lz, rx, ry, rz], p);
      this.col.set([0.02, 0.02, 0.02, L.a, 0.02, 0.02, 0.02, L.a, 0.02, 0.02, 0.02, alpha, 0.02, 0.02, 0.02, alpha], c);
      (this.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.mesh.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }
    L.v = true;
    L.lx = lx;
    L.ly = ly;
    L.lz = lz;
    L.rx = rx;
    L.ry = ry;
    L.rz = rz;
    L.a = alpha;
  }
  clear() {
    this.pos.fill(0);
    this.col.fill(0);
    (this.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.mesh.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    for (const l of this.last) l.v = false;
  }
}
