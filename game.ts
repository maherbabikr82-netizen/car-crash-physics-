import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { World } from "./world";
import { HybridPhysicsSystem } from "./hybridPhysics";
import { Car } from "./car";
import { CarVisual, makeCrackTexture } from "./carvisual";
import { getVehicle } from "./vehicles";
import { buildMap, type MapInfo } from "./maps";
import { ParticleSystem, SkidMarks } from "./fx";
import { AudioEngine } from "./audio";
import { drawHud } from "./hud";
import { sharedTouch, type TouchInput } from "./input";

export type CamMode = "orbit" | "hood" | "interior" | "free";
export interface GameInfo {
  fps: number;
  cam: CamMode;
  damage: number;
  auto: boolean;
  diff: boolean;
  tcs: boolean;
  abs: boolean;
}

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  world = new World();
  private debris = new HybridPhysicsSystem(this.scene);
  private lastDebrisSpawn = -10;
  car!: Car;
  visual!: CarVisual;
  map!: MapInfo;
  mapId = "";
  vehicleId = "";
  env: THREE.Texture;
  audio = new AudioEngine();
  touch: TouchInput = sharedTouch;
  timeScale = 1;
  camMode: CamMode = "orbit";
  onInfo?: (i: GameInfo) => void;
  paused = false;

  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private sky: THREE.Mesh;
  private smoke = new ParticleSystem(700, false, -0.4, 0.8);
  private sparks = new ParticleSystem(500, true, 9, 0.2);
  private glassP = new ParticleSystem(300, false, 9, 0.3, true);
  private skid = new SkidMarks(8);
  private crack = makeCrackTexture();
  private raf = 0;
  private lastT = 0;
  private time = 0;
  private keys: Record<string, boolean> = {};
  private kSteer = 0;
  private kThr = 0;
  private kBrk = 0;
  private orbitYaw = 0;
  private orbitPitch = 0;
  private lastDrag = -10;
  private camDir = new THREE.Vector3(0, 0, 1);
  private camPos = new THREE.Vector3();
  private camQ = new THREE.Quaternion();
  private free = { pos: new THREE.Vector3(), yaw: 0, pitch: 0 };
  private dragging = false;
  private fpsAcc = 0;
  private fpsN = 0;
  private infoT = 0;
  private hudT = 0;
  private hudCanvas: HTMLCanvasElement | null;
  private disposed = false;
  private smokeAcc = [0, 0, 0, 0, 0, 0, 0, 0];
  private mobile: boolean;
  private tmp = [0, 0, 0];

  constructor(public container: HTMLElement, hudCanvas: HTMLCanvasElement | null) {
    this.hudCanvas = hudCanvas;
    this.mobile = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1100);
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: !this.mobile, powerPreference: "high-performance" }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? 1.5 : 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.domElement.style.touchAction = "none";
    r.domElement.style.display = "block";
    r.domElement.style.width = "100%";
    r.domElement.style.height = "100%";
    container.appendChild(r.domElement);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 3000);
    const pm = new THREE.PMREMGenerator(r);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.55;

    this.hemi = new THREE.HemisphereLight(0xbfd9ff, 0x777777, 0.9);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    const ss = this.mobile ? 1024 : 2048;
    this.sun.shadow.mapSize.set(ss, ss);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    const sc = this.sun.shadow.camera;
    sc.near = 1;
    sc.far = 260;
    this.scene.add(this.sun, this.sun.target);

    // sky dome
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: new THREE.Color(0x5f9ee8) }, hor: { value: new THREE.Color(0xdde8f2) }, sunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3) }, sunCol: { value: new THREE.Color(0xfff1dc) } },
      vertexShader: "varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
      fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; varying vec3 vP;
        void main(){ vec3 d=normalize(vP); float h=max(d.y,0.0); vec3 c=mix(hor,top,pow(h,0.55));
        float s=max(dot(d,normalize(sunDir)),0.0); c+=sunCol*(pow(s,600.0)*3.0+pow(s,12.0)*0.25);
        if(d.y<0.0) c=mix(hor,hor*0.85,min(1.0,-d.y*4.0));
        gl_FragColor=vec4(c,1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 24, 16), skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    this.scene.add(this.smoke.points, this.sparks.points, this.glassP.points, this.skid.mesh);

    this.loadMap("grid");
    this.loadVehicle("muscle");
    this.resize();
    window.addEventListener("resize", this.resize);
    window.addEventListener("keydown", this.keyDown);
    window.addEventListener("keyup", this.keyUp);
    const el = r.domElement;
    el.addEventListener("pointerdown", this.pDown);
    el.addEventListener("pointermove", this.pMove);
    window.addEventListener("pointerup", this.pUp);
    el.addEventListener("wheel", this.wheel, { passive: true });
    this.lastT = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---------- setup ----------
  loadMap(id: string) {
    if (this.map) {
      this.map.dispose();
      this.skid.clear();
      this.smoke.clear();
      this.sparks.clear();
      this.glassP.clear();
      this.debris.clear();
    }
    this.mapId = id;
    this.map = buildMap(id, this.world);
    this.scene.add(this.map.root);
    const m = this.map;
    (this.sky.material as THREE.ShaderMaterial).uniforms.top.value.set(m.skyTop);
    (this.sky.material as THREE.ShaderMaterial).uniforms.hor.value.set(m.skyHorizon);
    (this.sky.material as THREE.ShaderMaterial).uniforms.sunDir.value.set(...m.sunDir);
    (this.sky.material as THREE.ShaderMaterial).uniforms.sunCol.value.set(m.sunColor);
    this.scene.fog = new THREE.FogExp2(m.fog, m.fogDensity);
    this.sun.color.set(m.sunColor);
    this.sun.intensity = m.sunIntensity;
    this.hemi.color.set(m.hemiSky);
    this.hemi.groundColor.set(m.hemiGround);
    if (this.car) this.respawn(true);
  }

  loadVehicle(id: string, keepPos = true) {
    const spec = getVehicle(id);
    let x = this.map.spawn.x,
      z = this.map.spawn.z,
      yaw = this.map.spawn.yaw;
    if (this.car && keepPos && !this.car.exploded) {
      x = this.car.cx;
      z = this.car.cz;
      yaw = Math.atan2(this.car.fx, this.car.fz);
    }
    this.debris.clear();
    if (this.visual) {
      this.scene.remove(this.visual.group);
      this.visual.dispose();
    }
    this.vehicleId = spec.id;
    this.car = new Car(spec, this.world);
    this.car.build(x, z, yaw);
    this.car.tcs = true;
    this.visual = new CarVisual(spec, this.env);
    this.visual.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
      }
    });
    this.scene.add(this.visual.group);
    this.audio.setVehicle(spec.engine.cyl, spec.engine.diesel);
    this.skid.clear();
    this.camDir.set(Math.sin(yaw), 0, Math.cos(yaw));
    this.camPos.set(0, -1000, 0);
    this.emitInfo();
  }

  /** Recover at current spot (or at the map spawn when toSpawn) */
  respawn(toSpawn = false) {
    let x = this.map.spawn.x,
      z = this.map.spawn.z,
      yaw = this.map.spawn.yaw;
    if (!toSpawn && !this.car.exploded && this.car.cy > -20) {
      x = this.car.cx;
      z = this.car.cz;
      yaw = Math.atan2(this.car.fx, this.car.fz);
      if (!Number.isFinite(yaw)) yaw = 0;
    }
    const wasAuto = this.car.auto,
      wasDiff = this.car.diffLock;
    this.car.build(x, z, yaw);
    this.car.auto = wasAuto;
    this.car.diffLock = wasDiff;
    this.car.tcs = true;
    this.visual.restoreSevered();
    this.visual.unshatter();
    this.camDir.set(Math.sin(yaw), 0, Math.cos(yaw));
    this.camPos.set(0, -1000, 0);
  }

  setTimeScale(s: number) {
    this.timeScale = s;
  }
  setCamera(m: CamMode) {
    if (m === "free" && this.camMode !== "free") {
      this.free.pos.copy(this.camera.position);
      const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, "YXZ");
      this.free.yaw = e.y;
      this.free.pitch = e.x;
    }
    this.camMode = m;
    this.emitInfo();
  }
  cycleCamera() {
    const order: CamMode[] = ["orbit", "hood", "interior", "free"];
    this.setCamera(order[(order.indexOf(this.camMode) + 1) % 4]);
  }
  setAuto(a: boolean) {
    this.car.auto = a;
    if (!a && this.car.gear < 1) this.car.gear = 1;
    this.emitInfo();
  }
  setDiff(d: boolean) {
    this.car.diffLock = d;
    this.emitInfo();
  }
  setTcs(v: boolean) {
    this.car.tcs = v;
    this.emitInfo();
  }
  setAbs(v: boolean) {
    this.car.abs = v;
    this.emitInfo();
  }
  shift(d: number) {
    if (d > 0) this.car.shiftUp();
    else this.car.shiftDown();
  }
  initAudio() {
    this.audio.init();
  }
  private emitInfo() {
    this.onInfo?.({ fps: this.fpsN, cam: this.camMode, damage: this.car?.damage ?? 0, auto: this.car?.auto ?? true, diff: this.car?.diffLock ?? false, tcs: this.car?.tcs ?? true, abs: this.car?.abs ?? true });
  }

  // ---------- events ----------
  resize = () => {
    const w = this.container.clientWidth || window.innerWidth,
      h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const hp = this.renderer.domElement.height;
    for (const p of [this.smoke, this.sparks, this.glassP]) p.setScale(hp, this.camera.fov);
  };
  private keyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    this.audio.init();
    this.keys[e.code] = true;
    if (e.repeat) return;
    switch (e.code) {
      case "KeyR":
        this.respawn(e.shiftKey);
        break;
      case "KeyC":
        this.cycleCamera();
        break;
      case "KeyE":
        this.shift(1);
        break;
      case "KeyQ":
        this.shift(-1);
        break;
      case "KeyG":
        this.setAuto(!this.car.auto);
        break;
      case "KeyL":
        this.setDiff(!this.car.diffLock);
        break;
      case "KeyT":
        this.setTcs(!this.car.tcs);
        break;
      case "KeyM":
        this.audio.setMuted(!this.audio.muted);
        break;
      case "KeyZ": {
        const s = [1, 0.5, 0.25, 0.1];
        this.setTimeScale(s[(s.indexOf(this.timeScale) + 1) % s.length]);
        break;
      }
      case "Digit1":
        this.setCamera("orbit");
        break;
      case "Digit2":
        this.setCamera("hood");
        break;
      case "Digit3":
        this.setCamera("interior");
        break;
      case "Digit4":
        this.setCamera("free");
        break;
    }
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  };
  private keyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };
  private pDown = (e: PointerEvent) => {
    this.audio.init();
    this.dragging = true;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    this.lastDrag = this.time;
  };
  private pMove = (e: PointerEvent) => {
    if (!this.dragging) return;
    const dx = e.movementX || 0,
      dy = e.movementY || 0;
    if (this.camMode === "free") {
      this.free.yaw -= dx * 0.004;
      this.free.pitch = Math.max(-1.5, Math.min(1.5, this.free.pitch - dy * 0.004));
    } else {
      this.orbitYaw -= dx * 0.006;
      this.orbitPitch = Math.max(-0.4, Math.min(1.1, this.orbitPitch + dy * 0.004));
    }
    this.lastDrag = this.time;
  };
  private pUp = () => {
    this.dragging = false;
  };
  private wheel = () => {};

  // ---------- main loop ----------
  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dtReal = Math.min(0.1, Math.max(0.0005, (now - this.lastT) / 1000));
    this.lastT = now;
    this.time += dtReal;
    this.fpsAcc = this.fpsAcc * 0.92 + (1 / dtReal) * 0.08;
    this.fpsN = Math.round(this.fpsAcc);
    if (!this.paused) this.simulate(dtReal);
    this.updateCamera(dtReal);
    this.updateFx(dtReal);
    this.renderer.render(this.scene, this.camera);
    this.hudT += dtReal;
    if (this.hudT > 1 / 30) {
      this.hudT = 0;
      this.drawHud();
    }
    this.infoT += dtReal;
    if (this.infoT > 0.5) {
      this.infoT = 0;
      this.emitInfo();
    }
  };

  private simulate(dtReal: number) {
    const car = this.car;
    // inputs
    const k = this.keys;
    const kt = k["KeyW"] || k["ArrowUp"] ? 1 : 0;
    const kb = k["KeyS"] || k["ArrowDown"] ? 1 : 0;
    const ks = (k["KeyD"] || k["ArrowRight"] ? 1 : 0) - (k["KeyA"] || k["ArrowLeft"] ? 1 : 0);
    this.kThr += (kt - this.kThr) * Math.min(1, dtReal * 9);
    this.kBrk += (kb - this.kBrk) * Math.min(1, dtReal * 12);
    this.kSteer += (ks - this.kSteer) * Math.min(1, dtReal * (ks === 0 ? 10 : 5));
    const t = this.touch;
    const steer = Math.abs(t.steer) > 0.01 ? t.steer : this.kSteer;
    const free = this.camMode === "free";
    const inp = {
      throttle: free ? 0 : Math.max(t.throttle, this.kThr),
      brake: free ? 0 : Math.max(t.brake, this.kBrk),
      steer: free ? 0 : steer,
      handbrake: free ? 0 : Math.max(t.handbrake, k["Space"] ? 1 : 0),
    };
    const dtFrame = Math.min(1 / 30, Math.max(1 / 120, dtReal)) * this.timeScale;
    car.control(inp, dtFrame);
    const steps = Math.min(16, Math.max(1, Math.ceil(dtFrame * 360 - 0.01)));
    const dt = dtFrame / steps;
    car.beginFrame();
    for (let i = 0; i < steps; i++) {
      this.world.update(dt);
      car.step(dt);
      this.debris.update(dt, (x, z) => this.world.height(x, z));
    }
    car.endFrame();
    if (car.exploded || car.cy < -60 || !Number.isFinite(car.cy)) this.respawn(true);
  }

  private updateCamera(dt: number) {
    const cam = this.camera;
    const car = this.car;
    const spec = car.spec;
    const big = spec.mass > 5000 ? 1.8 : spec.mass > 2000 ? 1.15 : 1;
    const tmp = this.tmp;
    let fov = 62;
    if (this.time - this.lastDrag > 3) {
      this.orbitYaw *= 1 - Math.min(1, dt * 1.5);
      this.orbitPitch += (0.0 - this.orbitPitch) * Math.min(1, dt * 1.5);
    }
    if (this.camMode === "orbit") {
      const f = new THREE.Vector3(car.fx, 0, car.fz);
      if (f.lengthSq() > 0.01) f.normalize();
      else f.copy(this.camDir);
      const v = new THREE.Vector3(car.cvx, 0, car.cvz);
      const sp = v.length();
      if (sp > 6 && car.speed > 0) f.lerp(v.normalize(), 0.35).normalize();
      if (car.speed < -3) f.negate().lerp(this.camDir, 0.0);
      this.camDir.lerp(f, 1 - Math.exp(-dt * 3.2)).normalize();
      const yaw = Math.atan2(this.camDir.x, this.camDir.z) + this.orbitYaw;
      const pitch = 0.2 + this.orbitPitch;
      const D = (7.2 + Math.min(3, Math.abs(car.speed) * 0.04)) * big;
      const target = new THREE.Vector3(car.cx, car.cy + 0.9 * big, car.cz);
      const pos = new THREE.Vector3(target.x - Math.sin(yaw) * Math.cos(pitch) * D, target.y + Math.sin(pitch) * D + 0.6 * big, target.z - Math.cos(yaw) * Math.cos(pitch) * D);
      const gh = this.world.height(pos.x, pos.z) + 0.7;
      if (pos.y < gh) pos.y = gh;
      if (this.camPos.y < -500) this.camPos.copy(pos);
      this.camPos.lerp(pos, 1 - Math.exp(-dt * 9));
      cam.position.copy(this.camPos);
      cam.lookAt(target);
      fov = 62 + Math.min(14, Math.abs(car.speed) * 0.25);
    } else if (this.camMode === "free") {
      const f = this.free;
      const k = this.keys;
      const t = this.touch;
      const sp = (k["ShiftLeft"] ? 60 : 18) * dt;
      const fwd = new THREE.Vector3(-Math.sin(f.yaw) * Math.cos(f.pitch), Math.sin(f.pitch), -Math.cos(f.yaw) * Math.cos(f.pitch));
      const right = new THREE.Vector3(Math.cos(f.yaw), 0, -Math.sin(f.yaw));
      const mv = (k["KeyW"] || k["ArrowUp"] ? 1 : 0) - (k["KeyS"] || k["ArrowDown"] ? 1 : 0) + t.throttle - t.brake;
      const st = (k["KeyD"] || k["ArrowRight"] ? 1 : 0) - (k["KeyA"] || k["ArrowLeft"] ? 1 : 0) + t.steer;
      const ud = (k["KeyE"] ? 1 : 0) - (k["KeyQ"] ? 1 : 0);
      f.pos.addScaledVector(fwd, mv * sp).addScaledVector(right, st * sp);
      f.pos.y += ud * sp;
      cam.position.copy(f.pos);
      cam.quaternion.setFromEuler(new THREE.Euler(f.pitch, f.yaw, 0, "YXZ"));
      fov = 65;
    } else {
      const b = spec.body;
      if (this.camMode === "hood") {
        const s2 = spec.sec[Math.min(2, spec.sec.length - 1)];
        car.localToWorld(0, s2[4] + 0.34 * (spec.mass > 5000 ? 2 : 1), s2[0] + 0.25, tmp);
        fov = 72;
      } else {
        const cab = b.cab;
        car.localToWorld(-0.36, cab ? b.belt + Math.min(0.6 * (spec.mass > 5000 ? 1.6 : 1), (cab.roof - b.belt) * 0.78) : 1.1, cab ? cab.zf - 0.55 : 0.1, tmp);
        fov = 78;
      }
      const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(car.rx, car.ry, car.rz).negate(), new THREE.Vector3(car.ux, car.uy, car.uz), new THREE.Vector3(car.fx, car.fy, car.fz).negate());
      const q = new THREE.Quaternion().setFromRotationMatrix(m);
      if (this.camQ.lengthSq() < 0.5) this.camQ.copy(q);
      this.camQ.slerp(q, 1 - Math.exp(-dt * 18));
      cam.quaternion.copy(this.camQ);
      cam.position.set(tmp[0], tmp[1], tmp[2]);
      cam.rotateX(-0.04);
    }
    {
      const w = this.renderer.domElement.clientWidth,
        h = this.renderer.domElement.clientHeight;
      if (this.camMode === "orbit" && w > 0) cam.setViewOffset(w, h, 0, h * 0.2, w, h);
      else if (cam.view) cam.clearViewOffset();
    }
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 5);
      cam.near = this.camMode === "interior" || this.camMode === "hood" ? 0.05 : 0.15;
      cam.updateProjectionMatrix();
      const hp = this.renderer.domElement.height;
      for (const p of [this.smoke, this.sparks, this.glassP]) p.setScale(hp, cam.fov);
    }
    this.sky.position.copy(cam.position);
    // follow light
    const sc = this.sun.shadow.camera;
    const ext = 16 + spec.sec[0][0] * 2.2 * big;
    if (sc.right !== ext) {
      sc.left = -ext;
      sc.right = ext;
      sc.top = ext;
      sc.bottom = -ext;
      sc.updateProjectionMatrix();
    }
    const sd = this.map.sunDir;
    const L = new THREE.Vector3(sd[0], sd[1], sd[2]).normalize();
    this.sun.target.position.set(car.cx, car.cy, car.cz);
    this.sun.position.set(car.cx + L.x * 90, car.cy + L.y * 90, car.cz + L.z * 90);
    this.sun.target.updateMatrixWorld();
    this.visual.body.visible = true;
  }

  private updateFx(dtReal: number) {
    const car = this.car;
    const vis = this.visual;
    const sb = car.sb;
    const ts = this.timeScale;
    const dt = Math.min(dtReal, 1 / 20) * ts;
    vis.update(car, this.time);

    // impacts
    const E = car.crashEnergy;
    const imp = sb.maxImpact;
    // Hybrid layer: severe impacts can release independently simulated rigid panels.
    // A short cooldown prevents one collision from emitting a stream of duplicate parts.
    if (imp > 11 && this.time - this.lastDebrisSpawn > 0.65) {
      this.lastDebrisSpawn = this.time;
      const impactPoint = new THREE.Vector3(sb.impactX, sb.impactY, sb.impactZ);
      const travel = new THREE.Vector3(car.cvx, Math.max(0, car.cvy * 0.25), car.cvz);
      const kick = travel.lengthSq() > 0.5 ? travel.negate().normalize() : new THREE.Vector3(-car.fx, 0.12, -car.fz);
      const paint = car.spec.color;
      this.debris.spawnPart("bumper", impactPoint, new THREE.Vector3(car.cvx, car.cvy, car.cvz), kick, imp, paint);
      if (imp > 17) {
        const hoodPoint = impactPoint.clone().add(new THREE.Vector3(car.fx * 0.55, 0.25, car.fz * 0.55));
        this.debris.spawnPart("hood", hoodPoint, new THREE.Vector3(car.cvx, car.cvy, car.cvz), kick, imp * 0.82, paint);
      }
    }
    if (imp > 3.5 || E > 600) {
      const inten = Math.min(1, Math.max(imp / 22, Math.sqrt(E / 90000)));
      this.audio.crash(inten);
      if (car.spec.body.cab && !vis.shattered && (imp > 9.5 || E > 45000)) {
        vis.shatter(this.crack);
        this.audio.glassBreak();
        const c = car.cy;
        for (let i = 0; i < 70; i++) this.glassP.emit(car.cx + (Math.random() - 0.5) * 1.4, c + 0.9 + Math.random() * 0.5, car.cz + (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 6 + car.cvx * 0.6, Math.random() * 5, (Math.random() - 0.5) * 6 + car.cvz * 0.6, 1.4 + Math.random(), 0.12, 0.1, 0.7, 0.85, 0.95, 0.95);
      }
      if (imp > 5) {
        const n = Math.min(40, Math.floor(imp * 1.5));
        for (let i = 0; i < n; i++) this.sparks.emit(sb.impactX, sb.impactY, sb.impactZ, (Math.random() - 0.5) * 10, Math.random() * 6, (Math.random() - 0.5) * 10, 0.4 + Math.random() * 0.5, 0.09, 0.03, 1, 0.75, 0.35, 1);
        for (let i = 0; i < Math.min(8, n); i++) this.smoke.emit(sb.impactX, sb.impactY, sb.impactZ, (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 1.5, 0.6, 2.4, 0.5, 0.45, 0.4, 0.45);
      }
    }
    for (let i = 0; i < sb.nSparks; i++) {
      const o = i * 7;
      const s = sb.sparks;
      for (let k = 0; k < 3; k++) this.sparks.emit(s[o], s[o + 1], s[o + 2], s[o + 3] + (Math.random() - 0.5) * 3, s[o + 4] + Math.random() * 2, s[o + 5] + (Math.random() - 0.5) * 3, 0.25 + Math.random() * 0.4, 0.07, 0.02, 1, 0.8 - Math.random() * 0.3, 0.3, 1);
    }
    if (car.blowOff) this.audio.blowOff();

    // wheels: smoke, dust, skidmarks
    const sp = Math.abs(car.speed);
    car.wheels.forEach((w, i) => {
      if (!w.contact || !w.attached) {
        this.skid.stop(i);
        return;
      }
      const hw = car.spec.wheelW * 0.42;
      const sliding = w.slip > 1.05 && (sp > 2 || Math.abs(w.omega * w.R) > 6);
      const lx = w.ny * w.hz - w.nz * w.hy,
        ly = w.nz * w.hx - w.nx * w.hz,
        lz = w.nx * w.hy - w.ny * w.hx;
      if (sliding && w.surf === 0) {
        this.skid.add(i, w.cx, w.cy, w.cz, w.nx, w.ny, w.nz, lx, ly, lz, hw, Math.min(0.75, 0.25 + (w.slip - 1) * 0.3));
      } else this.skid.stop(i);
      const dirt = w.surf > 0;
      this.smokeAcc[i] += dtReal * (sliding ? 70 : dirt && sp > 6 ? Math.min(35, sp * 0.9) : 0) * Math.min(1, ts + 0.15);
      while (this.smokeAcc[i] >= 1) {
        this.smokeAcc[i] -= 1;
        const c = dirt ? [0.78, 0.6, 0.4] : [0.88, 0.88, 0.9];
        const a = dirt ? 0.42 : 0.5;
        this.smoke.emit(w.cx + (Math.random() - 0.5) * 0.3, w.cy + 0.1, w.cz + (Math.random() - 0.5) * 0.3, car.cvx * 0.25 + (Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 1.2, car.cvz * 0.25 + (Math.random() - 0.5) * 1.2, 1.1 + Math.random() * 0.9, 0.5, 2.6, c[0], c[1], c[2], a);
      }
    });
    // engine damage smoke / steam
    if ((car.frontDamage > 0.18 || car.temp > 108) && Math.random() < 0.5 + car.frontDamage) {
      const s2 = car.spec.sec[1];
      car.localToWorld(0, s2[4] + 0.1, s2[0] + 0.6, this.tmp);
      const dark = car.frontDamage > 0.35;
      this.smoke.emit(this.tmp[0], this.tmp[1], this.tmp[2], (Math.random() - 0.5) * 0.8, 2 + Math.random() * 1.5, (Math.random() - 0.5) * 0.8, 1.6, 0.4, 2.2, dark ? 0.12 : 0.9, dark ? 0.12 : 0.9, dark ? 0.12 : 0.92, 0.5);
    }
    this.smoke.update(dt);
    this.sparks.update(dt);
    this.glassP.update(dt);

    // audio
    const spec = car.spec;
    this.audio.update({
      rpm: car.rpm,
      redline: spec.engine.redline,
      throttle: car.driveThr,
      boost: car.boost,
      turbo: spec.engine.turbo > 0,
      slip: car.maxSlip,
      speed: sp,
      scrape: sb.scrape,
      paused: this.paused,
    });
  }

  private drawHud() {
    if (!this.hudCanvas) return;
    const car = this.car;
    drawHud(this.hudCanvas, {
      rpm: car.rpm,
      redline: car.spec.engine.redline,
      speedKmh: car.speed * 3.6,
      gear: car.gear,
      mode: car.modeLetter,
      boost: car.boost,
      temp: car.temp,
      auto: car.auto,
      abs: car.abs,
      tcs: car.tcs,
      diff: car.diffLock,
      handbrake: car.handbrake > 0.3,
      damage: car.damage,
    });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("keydown", this.keyDown);
    window.removeEventListener("keyup", this.keyUp);
    window.removeEventListener("pointerup", this.pUp);
    this.renderer.domElement.remove();
    this.renderer.dispose();
    this.debris.dispose();
    void this.audio.ctx?.close();
  }
}
