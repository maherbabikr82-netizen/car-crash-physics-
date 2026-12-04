// Web Audio synthesis: engine, turbo, blow-off, tire screech, scraping, wind and crash sounds.
export class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  eng: { o: OscillatorNode[]; g: GainNode[]; lp: BiquadFilterNode; out: GainNode; noiseG: GainNode } | null = null;
  turboO!: OscillatorNode;
  turboG!: GainNode;
  skidG!: GainNode;
  skidF!: BiquadFilterNode;
  scrapeG!: GainNode;
  windG!: GainNode;
  noiseBuf!: AudioBuffer;
  lastCrash = 0;
  muted = false;
  cyl = 8;
  diesel = false;

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const comp = ctx.createDynamicsCompressor();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    // noise buffer
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    const noise = () => {
      const s = ctx.createBufferSource();
      s.buffer = nb;
      s.loop = true;
      s.start();
      return s;
    };
    // engine
    const out = ctx.createGain();
    out.gain.value = 0.0;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 800;
    lp.Q.value = 2;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * 2 - 1;
      curve[i] = Math.tanh(x * 2.2);
    }
    shaper.curve = curve;
    const types: OscillatorType[] = ["sawtooth", "sawtooth", "square"];
    const o: OscillatorNode[] = [];
    const g: GainNode[] = [];
    types.forEach((t, i) => {
      const os = ctx.createOscillator();
      os.type = t;
      const gg = ctx.createGain();
      gg.gain.value = [0.5, 0.35, 0.18][i];
      os.connect(gg);
      gg.connect(shaper);
      os.start();
      o.push(os);
      g.push(gg);
    });
    const nz = noise();
    const nf = ctx.createBiquadFilter();
    nf.type = "bandpass";
    nf.frequency.value = 400;
    nf.Q.value = 0.8;
    const noiseG = ctx.createGain();
    noiseG.gain.value = 0;
    nz.connect(nf);
    nf.connect(noiseG);
    noiseG.connect(lp);
    shaper.connect(lp);
    lp.connect(out);
    out.connect(this.master);
    this.eng = { o, g, lp, out, noiseG };
    // turbo whistle
    this.turboO = ctx.createOscillator();
    this.turboO.type = "sine";
    this.turboG = ctx.createGain();
    this.turboG.gain.value = 0;
    this.turboO.connect(this.turboG);
    this.turboG.connect(this.master);
    this.turboO.start();
    // skid
    const sk = noise();
    this.skidF = ctx.createBiquadFilter();
    this.skidF.type = "bandpass";
    this.skidF.frequency.value = 1800;
    this.skidF.Q.value = 5;
    this.skidG = ctx.createGain();
    this.skidG.gain.value = 0;
    sk.connect(this.skidF);
    this.skidF.connect(this.skidG);
    this.skidG.connect(this.master);
    // scrape
    const sc = noise();
    const scf = ctx.createBiquadFilter();
    scf.type = "bandpass";
    scf.frequency.value = 1300;
    scf.Q.value = 1.5;
    this.scrapeG = ctx.createGain();
    this.scrapeG.gain.value = 0;
    sc.connect(scf);
    scf.connect(this.scrapeG);
    this.scrapeG.connect(this.master);
    // wind
    const wn = noise();
    const wf = ctx.createBiquadFilter();
    wf.type = "lowpass";
    wf.frequency.value = 500;
    this.windG = ctx.createGain();
    this.windG.gain.value = 0;
    wn.connect(wf);
    wf.connect(this.windG);
    this.windG.connect(this.master);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.05);
  }

  setVehicle(cyl: number, diesel: boolean) {
    this.cyl = cyl;
    this.diesel = diesel;
  }

  update(p: { rpm: number; redline: number; throttle: number; boost: number; turbo: boolean; slip: number; speed: number; scrape: number; paused: boolean }) {
    const ctx = this.ctx;
    if (!ctx || !this.eng) return;
    const t = ctx.currentTime;
    const e = this.eng;
    const f = Math.max(8, (p.rpm / 60) * (this.cyl / 2));
    e.o[0].frequency.setTargetAtTime(f, t, 0.03);
    e.o[1].frequency.setTargetAtTime(f * 0.5 * (this.diesel ? 1 : 1.005), t, 0.03);
    e.o[2].frequency.setTargetAtTime(f * 2.01, t, 0.03);
    const load = 0.35 + p.throttle * 0.65;
    const rn = p.rpm / p.redline;
    e.lp.frequency.setTargetAtTime((this.diesel ? 400 : 600) + rn * 2200 * load + p.throttle * 700, t, 0.05);
    e.out.gain.setTargetAtTime(p.paused ? 0 : 0.16 + load * 0.2, t, 0.05);
    e.noiseG.gain.setTargetAtTime(0.25 * p.throttle * rn + 0.04, t, 0.05);
    this.turboO.frequency.setTargetAtTime(1800 + p.boost * 4500, t, 0.05);
    this.turboG.gain.setTargetAtTime(p.turbo && !p.paused ? p.boost * 0.035 : 0, t, 0.05);
    const sk = Math.min(1, Math.max(0, (p.slip - 0.9) / 1.5)) * Math.min(1, p.speed / 4);
    this.skidG.gain.setTargetAtTime(p.paused ? 0 : sk * 0.28, t, 0.04);
    this.skidF.frequency.setTargetAtTime(1500 + p.speed * 25 + sk * 600, t, 0.06);
    this.scrapeG.gain.setTargetAtTime(p.paused ? 0 : Math.min(0.3, p.scrape * 0.02), t, 0.03);
    this.windG.gain.setTargetAtTime(p.paused ? 0 : Math.min(0.25, (p.speed / 70) ** 1.5 * 0.3), t, 0.1);
  }

  blowOff() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 2500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    s.connect(f);
    f.connect(g);
    g.connect(this.master);
    s.start(t);
    s.stop(t + 0.6);
  }

  crash(intensity: number, glass = false) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (t - this.lastCrash < 0.07) return;
    this.lastCrash = t;
    const v = Math.min(1, intensity);
    // noise burst
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.playbackRate.value = 0.6 + Math.random() * 0.8;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 400 + Math.random() * 2500;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9 * v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15 + v * 0.5);
    s.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    s.start(t, Math.random());
    s.stop(t + 0.8);
    // metallic ring
    const n = 3 + Math.floor(v * 4);
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator();
      o.type = Math.random() < 0.5 ? "square" : "triangle";
      o.frequency.value = 120 + Math.random() * 1100;
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.1 * v, t);
      og.gain.exponentialRampToValueAtTime(0.0005, t + 0.1 + Math.random() * 0.4 * v);
      o.connect(og);
      og.connect(this.master);
      o.start(t);
      o.stop(t + 0.6);
    }
    // low thump
    const th = ctx.createOscillator();
    th.type = "sine";
    th.frequency.setValueAtTime(110, t);
    th.frequency.exponentialRampToValueAtTime(35, t + 0.3);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.9 * v, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    th.connect(tg);
    tg.connect(this.master);
    th.start(t);
    th.stop(t + 0.4);
    if (glass) this.glassBreak();
  }

  glassBreak() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 3500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    s.connect(hp);
    hp.connect(g);
    g.connect(this.master);
    s.start(t);
    s.stop(t + 0.7);
    for (let i = 0; i < 8; i++) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = 2500 + Math.random() * 4000;
      const og = ctx.createGain();
      const st = t + Math.random() * 0.4;
      og.gain.setValueAtTime(0.0001, t);
      og.gain.setValueAtTime(0.06, st);
      og.gain.exponentialRampToValueAtTime(0.0003, st + 0.08);
      o.connect(og);
      og.connect(this.master);
      o.start(t);
      o.stop(st + 0.1);
    }
  }
}
