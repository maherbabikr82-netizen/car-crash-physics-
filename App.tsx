import { useCallback, useEffect, useRef, useState } from "react";
import { Game, type CamMode, type GameInfo } from "./game/game";
import { sharedTouch } from "./game/input";
import Menu, { type CtrlMode } from "./ui/Menu";
import { HoldButton, Pedal, SteerButtons, SteeringWheel, TiltSteer } from "./ui/Controls";

const CAM_LABEL: Record<CamMode, string> = { orbit: "CHASE", hood: "HOOD", interior: "DRIVER", free: "FREE" };

export default function App() {
  const mount = useRef<HTMLDivElement>(null);
  const hud = useRef<HTMLCanvasElement>(null);
  const game = useRef<Game | null>(null);
  const [started, setStarted] = useState(false);
  const [menu, setMenu] = useState(false);
  const [vehicleId, setVehicleId] = useState("muscle");
  const [mapId, setMapId] = useState("grid");
  const [timeScale, setTimeScale] = useState(1);
  const [cam, setCam] = useState<CamMode>("orbit");
  const [ctrl, setCtrl] = useState<CtrlMode>("wheel");
  const [info, setInfo] = useState<GameInfo>({ fps: 60, cam: "orbit", damage: 0, auto: true, diff: false, tcs: true, abs: true });
  const [muted, setMuted] = useState(false);
  const [hb, setHb] = useState(false);
  const [dims, setDims] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [error, setError] = useState("");

  useEffect(() => {
    if (!mount.current) return;
    let g: Game;
    try {
      g = new Game(mount.current, hud.current);
    } catch (e) {
      setError(String(e));
      return;
    }
    game.current = g;
    (window as unknown as { __game: Game }).__game = g;
    g.onInfo = (i) => {
      setInfo(i);
      setCam(i.cam);
    };
    const onResize = () => setDims({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      g.dispose();
      game.current = null;
    };
  }, []);

  const start = useCallback(() => {
    setStarted(true);
    game.current?.initAudio();
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen && /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent)) void el.requestFullscreen().catch(() => {});
    (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.("landscape").catch(() => {});
  }, []);

  const U = Math.max(110, Math.min(210, dims.h * 0.36));
  const portrait = dims.h > dims.w * 1.05;

  const G = () => game.current;
  const menuProps = {
    vehicleId,
    mapId,
    timeScale,
    cam,
    ctrl,
    auto: info.auto,
    diff: info.diff,
    tcs: info.tcs,
    abs: info.abs,
    muted,
    onVehicle: (id: string) => {
      setVehicleId(id);
      G()?.loadVehicle(id);
    },
    onMap: (id: string) => {
      setMapId(id);
      G()?.loadMap(id);
    },
    onTime: (s: number) => {
      setTimeScale(s);
      G()?.setTimeScale(s);
    },
    onCam: (c: CamMode) => {
      setCam(c);
      G()?.setCamera(c);
    },
    onCtrl: setCtrl,
    onAuto: (v: boolean) => G()?.setAuto(v),
    onDiff: (v: boolean) => G()?.setDiff(v),
    onTcs: (v: boolean) => G()?.setTcs(v),
    onAbs: (v: boolean) => G()?.setAbs(v),
    onMute: (v: boolean) => {
      setMuted(v);
      G()?.audio.setMuted(v);
    },
    onRecover: () => G()?.respawn(false),
    onRestart: () => G()?.respawn(true),
    onClose: () => setMenu(false),
  };

  // keep React slow-mo state in sync with keyboard Z shortcut
  useEffect(() => {
    const id = setInterval(() => {
      const g = game.current;
      if (g && g.timeScale !== timeScale) setTimeScale(g.timeScale);
    }, 400);
    return () => clearInterval(id);
  }, [timeScale]);

  const chip = "pointer-events-auto flex h-9 items-center justify-center rounded-lg border border-white/20 bg-[#0c0e12]/70 px-2.5 text-[11px] font-extrabold tracking-wider text-white backdrop-blur-md active:bg-[#ff7a00]/60";

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-black text-white" style={{ touchAction: "none", WebkitUserSelect: "none" }} onContextMenu={(e) => e.preventDefault()}>
      <div ref={mount} className="absolute inset-0" />
      {error && <div className="absolute inset-0 flex items-center justify-center bg-black p-6 text-center text-sm text-red-300">WebGL could not start: {error}</div>}

      {/* top-left menu + quick actions */}
      <div className="pointer-events-none absolute left-2 top-2 z-20 flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button className={chip} onClick={() => setMenu((m) => !m)} aria-label="Menu">
            ☰ MENU
          </button>
          <button className={chip} onClick={() => G()?.respawn(false)} aria-label="Recover">
            ↻ R
          </button>
          <button className={chip} onClick={() => G()?.cycleCamera()} aria-label="Camera">
            🎥 {CAM_LABEL[cam]}
          </button>
          <button
            className={chip + (timeScale < 1 ? " !border-[#ff7a00] !text-[#ff7a00]" : "")}
            onClick={() => {
              const s = [1, 0.5, 0.25, 0.1];
              const n = s[(s.indexOf(timeScale) + 1) % s.length];
              setTimeScale(n);
              G()?.setTimeScale(n);
            }}
            aria-label="Slow motion"
          >
            ⏱ {Math.round(timeScale * 100)}%
          </button>
        </div>
        {menu && <Menu {...menuProps} />}
      </div>

      {/* top-right status */}
      <div className="pointer-events-none absolute right-2 top-2 z-10 flex flex-col items-end gap-1.5">
        <div className="flex gap-1.5">
          <div className="flex h-9 items-center rounded-lg border border-white/15 bg-[#0c0e12]/60 px-2 text-[10px] font-bold tracking-wider text-white/70 backdrop-blur-md">{info.fps} FPS</div>
          <button
            className={chip}
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else void document.documentElement.requestFullscreen?.().catch(() => {});
            }}
            aria-label="Fullscreen"
          >
            ⛶
          </button>
        </div>
        <div className="w-28 rounded-lg border border-white/15 bg-[#0c0e12]/60 p-1.5 backdrop-blur-md">
          <div className="mb-1 flex justify-between text-[9px] font-bold tracking-wider text-white/60">
            <span>DAMAGE</span>
            <span>{Math.min(100, Math.round(info.damage * 700))}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded bg-white/15">
            <div className="h-full" style={{ width: `${Math.min(100, info.damage * 700)}%`, background: "linear-gradient(90deg,#7bd88f,#ffd54f,#ff3d3d)" }} />
          </div>
        </div>
      </div>

      {/* gauge */}
      <div className="pointer-events-none absolute bottom-1 left-1/2 z-10 -translate-x-1/2">
        <canvas ref={hud} width={460} height={400} style={{ height: Math.min(U * 1.02, dims.w * 0.34), aspectRatio: "460/400" }} />
      </div>

      {/* left controls */}
      <div className="absolute bottom-3 left-3 z-10 flex items-end gap-3">
        {ctrl === "wheel" && <SteeringWheel size={U * 0.98} />}
        {ctrl === "buttons" && <SteerButtons h={U * 0.62} />}
        {ctrl === "tilt" && <TiltSteer size={U * 0.9} />}
      </div>

      {/* right controls */}
      <div className="absolute bottom-3 right-3 z-10 flex items-end gap-2.5">
        {!info.auto && (
          <div className="mb-1 flex flex-col gap-2">
            <HoldButton label="▲" w={U * 0.33} h={U * 0.33} onDown={() => G()?.shift(1)} onUp={() => {}} />
            <HoldButton label="▼" w={U * 0.33} h={U * 0.33} onDown={() => G()?.shift(-1)} onUp={() => {}} />
          </div>
        )}
        <div className="flex flex-col items-center gap-2">
          <HoldButton
            label={"HAND\nBRAKE"}
            w={U * 0.5}
            h={U * 0.3}
            active={hb}
            onDown={() => {
              sharedTouch.handbrake = 1;
              setHb(true);
            }}
            onUp={() => {
              sharedTouch.handbrake = 0;
              setHb(false);
            }}
          />
          <Pedal label="BRAKE" color="#e53935" w={U * 0.5} h={U * 0.62} field="brake" />
        </div>
        <Pedal label="GAS" color="#2e9e4f" w={U * 0.56} h={U * 0.98} field="throttle" />
      </div>

      {portrait && started && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-30 -translate-x-1/2 rounded-lg bg-black/70 px-3 py-1.5 text-center text-[11px] font-bold text-[#ffb066]">↻ Rotate your device to landscape for the best experience</div>
      )}

      {!started && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-gradient-to-b from-[#0b0d12]/90 via-[#0b0d12]/80 to-black/95 p-6 text-center">
          <div className="text-4xl font-black tracking-[0.2em] sm:text-6xl">
            SOFT<span className="text-[#ff7a00]">BODY</span>
          </div>
          <div className="text-xs font-bold tracking-[0.4em] text-white/60 sm:text-sm">CRASH &amp; DRIVE SIMULATOR</div>
          <div className="max-w-md text-[12px] leading-relaxed text-white/60">
            Real-time node-beam physics: every car is a lattice of mass points and plastic springs. Crash it, crumple it, drive it again. Choose steering wheel, buttons or gyro tilt.
          </div>
          <button onClick={start} className="rounded-xl bg-[#ff7a00] px-10 py-3 text-base font-black tracking-widest text-black shadow-[0_0_30px_rgba(255,122,0,0.5)] active:scale-95">
            START ENGINE
          </button>
          <div className="text-[10px] text-white/40">Sound on · Landscape recommended</div>
        </div>
      )}
    </div>
  );
}
