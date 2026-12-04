// BeamNG-style circular tachometer / speedometer widget drawn on a 2D canvas.
export interface HudState {
  rpm: number;
  redline: number;
  speedKmh: number;
  gear: number; // -1 R, 0 N, 1..5
  mode: string; // P R N D
  boost: number; // 0..1
  temp: number; // celsius
  auto: boolean;
  abs: boolean;
  tcs: boolean;
  diff: boolean;
  handbrake: boolean;
  damage: number;
}

const ORANGE = "#ff7a00";

export function drawHud(cv: HTMLCanvasElement, s: HudState) {
  const g = cv.getContext("2d");
  if (!g) return;
  const W = cv.width,
    H = cv.height;
  g.clearRect(0, 0, W, H);
  const cx = W / 2,
    cy = H * 0.48;
  const R = Math.min(W, H * 1.08) * 0.43;
  // backdrop
  const bg = g.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.08);
  bg.addColorStop(0, "rgba(14,16,20,0.92)");
  bg.addColorStop(1, "rgba(8,9,12,0.82)");
  g.fillStyle = bg;
  g.beginPath();
  g.arc(cx, cy, R * 1.06, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(255,255,255,0.18)";
  g.lineWidth = R * 0.02;
  g.stroke();

  const a0 = Math.PI * 0.75,
    a1 = Math.PI * 2.25;
  const maxK = Math.ceil(s.redline / 1000);
  const maxRpm = maxK * 1000;
  const ang = (r: number) => a0 + (a1 - a0) * Math.min(1, r / maxRpm);
  // redline arc
  g.lineWidth = R * 0.07;
  g.strokeStyle = "rgba(220,30,30,0.85)";
  g.beginPath();
  g.arc(cx, cy, R * 0.88, ang(s.redline * 0.88), ang(maxRpm));
  g.stroke();
  // rpm arc fill
  const grad = g.createLinearGradient(cx - R, cy, cx + R, cy);
  grad.addColorStop(0, "#ffb347");
  grad.addColorStop(1, ORANGE);
  g.strokeStyle = grad;
  g.globalAlpha = 0.5;
  g.lineWidth = R * 0.07;
  g.beginPath();
  g.arc(cx, cy, R * 0.88, a0, ang(s.rpm));
  g.stroke();
  g.globalAlpha = 1;
  // ticks & numbers
  g.fillStyle = "#e9edf2";
  g.strokeStyle = "#e9edf2";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `600 ${R * 0.13}px system-ui, sans-serif`;
  for (let k = 0; k <= maxK; k++) {
    const a = ang(k * 1000);
    const c = Math.cos(a),
      sn = Math.sin(a);
    g.lineWidth = R * 0.025;
    g.beginPath();
    g.moveTo(cx + c * R * 0.77, cy + sn * R * 0.77);
    g.lineTo(cx + c * R * 0.68, cy + sn * R * 0.68);
    g.stroke();
    g.fillText(String(k), cx + c * R * 0.56, cy + sn * R * 0.56);
    if (k < maxK) {
      const am = ang(k * 1000 + 500);
      g.lineWidth = R * 0.012;
      g.beginPath();
      g.moveTo(cx + Math.cos(am) * R * 0.77, cy + Math.sin(am) * R * 0.77);
      g.lineTo(cx + Math.cos(am) * R * 0.72, cy + Math.sin(am) * R * 0.72);
      g.stroke();
    }
  }
  g.font = `500 ${R * 0.08}px system-ui, sans-serif`;
  g.fillStyle = "rgba(255,255,255,0.55)";
  g.fillText("x1000 RPM", cx, cy - R * 0.28);
  // needle
  const na = ang(s.rpm);
  g.save();
  g.translate(cx, cy);
  g.rotate(na);
  g.fillStyle = ORANGE;
  g.shadowColor = ORANGE;
  g.shadowBlur = R * 0.06;
  g.beginPath();
  g.moveTo(R * 0.2, -R * 0.018);
  g.lineTo(R * 0.8, 0);
  g.lineTo(R * 0.2, R * 0.018);
  g.closePath();
  g.fill();
  g.restore();
  g.shadowBlur = 0;
  // centre cap with speed
  g.fillStyle = "rgba(10,11,14,0.96)";
  g.beginPath();
  g.arc(cx, cy, R * 0.34, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(255,122,0,0.5)";
  g.lineWidth = R * 0.015;
  g.stroke();
  g.fillStyle = "#ffffff";
  g.font = `700 ${R * 0.3}px ui-monospace, Menlo, monospace`;
  g.fillText(String(Math.round(Math.abs(s.speedKmh))), cx, cy - R * 0.03);
  g.font = `600 ${R * 0.085}px system-ui, sans-serif`;
  g.fillStyle = ORANGE;
  g.fillText("KM/H", cx, cy + R * 0.2);
  // gear letter
  g.font = `800 ${R * 0.2}px system-ui, sans-serif`;
  g.fillStyle = "#fff";
  const gl = s.mode === "D" ? String(Math.max(1, s.gear)) : s.mode;
  g.fillText(gl, cx + R * 0.62, cy + R * 0.58);
  g.font = `600 ${R * 0.07}px system-ui, sans-serif`;
  g.fillStyle = "rgba(255,255,255,0.5)";
  g.fillText(s.auto ? "AUTO" : "MANUAL", cx + R * 0.62, cy + R * 0.76);

  // small arcs: boost (left) and temp (right)
  const arc = (x: number, y: number, r: number, v: number, col: string, label: string, text: string) => {
    g.lineWidth = R * 0.05;
    g.strokeStyle = "rgba(255,255,255,0.15)";
    g.beginPath();
    g.arc(x, y, r, Math.PI * 0.8, Math.PI * 2.2);
    g.stroke();
    g.strokeStyle = col;
    g.beginPath();
    g.arc(x, y, r, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * Math.min(1, Math.max(0.01, v))));
    g.stroke();
    g.fillStyle = "rgba(255,255,255,0.65)";
    g.font = `600 ${R * 0.065}px system-ui, sans-serif`;
    g.fillText(label, x, y - r * 0.15);
    g.fillStyle = "#fff";
    g.font = `600 ${R * 0.07}px ui-monospace, monospace`;
    g.fillText(text, x, y + r * 0.45);
  };
  arc(cx - R * 0.62, cy + R * 0.55, R * 0.2, s.boost, "#4fc3f7", "BOOST", (s.boost * 1.2).toFixed(1) + " bar");
  const tv = (s.temp - 60) / 80;
  arc(cx - R * 0.08 + R * 0.0, cy + R * 0.78, R * 0.14, tv, s.temp > 112 ? "#ff3d3d" : "#7bd88f", "TEMP", Math.round(s.temp) + "°C");

  // gear strip
  const labels = ["P", "R", "N", "D", "1", "2", "3", "4", "5"];
  const sy = H * 0.94;
  const step = R * 0.26;
  const x0 = cx - step * 4;
  g.font = `700 ${R * 0.11}px system-ui, sans-serif`;
  labels.forEach((l, i) => {
    let on = false;
    if (i < 4) on = l === s.mode;
    else on = s.mode === "D" && s.gear === i - 3;
    g.fillStyle = on ? ORANGE : "rgba(255,255,255,0.32)";
    g.fillText(l, x0 + i * step, sy);
  });
  // indicator lights
  g.font = `700 ${R * 0.07}px system-ui, sans-serif`;
  const ind = (x: number, t: string, on: boolean, col: string) => {
    g.fillStyle = on ? col : "rgba(255,255,255,0.18)";
    g.fillText(t, x, cy - R * 0.62);
  };
  ind(cx - R * 0.3, "ABS", s.abs, "#ffd54f");
  ind(cx, "TCS", s.tcs, "#ffd54f");
  ind(cx + R * 0.3, "DIFF", s.diff, "#80d8ff");
  if (s.handbrake) {
    g.fillStyle = "#ff3d3d";
    g.fillText("(P)", cx + R * 0.62, cy - R * 0.3);
  }
}
