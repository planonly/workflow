// The Explainer Desk's morphing animation: one continuous house graphic under the voice-over. Each beat is a
// layout (Column, Overprint, Letterbox) and a dot shape carrying the beat's real number or rule; the editor's
// V2 footage fills the window; the dots morph and the window moves from beat to beat. It never sits still:
// every dot drifts and every shape keeps its own loop. Drawn by the app (no AI code), 1920x1080.
const W = 1920, H = 1080, OR = "#FF5A26", PA = "#F5F3EE", INK = "#0B0B0C", PL = "#0E0E10";
const F8 = (s) => `800 ${s}px "Inter Tight", sans-serif`, MONO = (s) => `700 ${s}px "JetBrains Mono", monospace`;
const POOL = 60;
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const lerp = (a, b, m) => a + (b - a) * m;
const TR = 1.1; // seconds a move takes

// where things sit in each layout: the picture window, the dots, the words. The bottom band (y > 880) is the strip's.
const LAYOUT = {
  column: { win: [144, 170, 900, 680], bite: 90, dim: 0, dots: [1180, 200, 620, 330], big: [1180, 700], label: [1186, 790], unit: [1186, 846] },
  overprint: { win: [0, 0, W, 880], bite: 0, dim: 1, dots: [1160, 190, 620, 360], big: [1140, 700], label: [1146, 790], unit: [1146, 846] },
  letterbox: { win: [0, 130, W, 400], bite: 0, dim: 0, dots: [150, 570, 1620, 130], big: [144, 770], label: [0, 770], unit: [144, 812] },
};
export const LAYOUTS = Object.keys(LAYOUT);
export const SHAPES = ["count", "oneOf", "window", "timeline", "compare", "flow", "steps", "sides", "none"];

function bitePath(c, x, y, w, h, b) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h); c.lineTo(x + b, y + h); c.lineTo(x + b, y + h - b); c.lineTo(x, y + h - b); c.closePath(); }
function plate(c, T) {
  c.fillStyle = PL; c.fillRect(0, 0, W, H);
  c.strokeStyle = "rgba(255,255,255,0.035)"; c.lineWidth = 2;
  const d = Math.floor(T * 15) % 96;
  for (let x = -d; x < W; x += 96) { c.beginPath(); c.moveTo(x + 0.5, 0); c.lineTo(x + 0.5, H); c.stroke(); }
  for (let y = 0; y < H; y += 96) { c.beginPath(); c.moveTo(0, y + 0.5); c.lineTo(W, y + 0.5); c.stroke(); }
}
function grid(n, [x, y, w, h]) {
  // a long, low box (Letterbox) takes the dots in two rows
  const cols = w / h > 6 && n > 12 ? Math.ceil(n / 2) : Math.max(1, Math.min(n, Math.ceil(Math.sqrt((n * w) / h)))), rows = Math.ceil(n / cols), cell = Math.min(w / cols, h / rows, 96);
  const ox = x + (w - cell * cols) / 2 + cell / 2, oy = y + (h - cell * rows) / 2 + cell / 2;
  return { r: Math.min(26, cell * 0.3), pos: Array.from({ length: n }, (_, i) => [ox + (i % cols) * cell, oy + Math.floor(i / cols) * cell, i % cols, Math.floor(i / cols)]), cols };
}
const num = (v, d) => Math.max(1, Math.min(POOL, Math.round(+v || d)));
// a beat's dots: [x, y, r, alpha] for every dot in the pool, with the shape's own loop running at time T
function dots(b, box, T) {
  const [x, y, w, h] = box, out = [];
  let n = 0, lay = null, lit = () => 1, size = () => 1, wob = () => [0, 0];
  switch (b.shape) {
    case "count": n = num(b.n, 24); lay = grid(n, box); wob = (i) => [0, Math.sin(T * 3 - lay.pos[i][2] * 0.6) * lay.r * 0.3]; size = (i) => 1 + 0.18 * Math.max(0, Math.sin(T * 3 - lay.pos[i][2] * 0.6)); break;
    case "oneOf": { n = num(b.of, 50); lay = grid(n, box); const pick = Math.floor(n * 0.62), sc = ((T * 0.35) % 1) * (lay.cols + 3) - 1.5; lit = (i) => (i === pick ? 1 : 0.18 + 0.4 * Math.max(0, 1 - Math.abs(lay.pos[i][2] - sc) / 1.5)); size = (i) => (i === pick ? 1.35 + 0.15 * Math.sin(T * 4) : 1); break; }
    case "window": { n = num(b.of, 35); const win = Math.max(1, Math.min(n, Math.round(+b.n || n * 0.8))); lay = grid(n, box); const st = ((T * 0.15) % 1) * n; lit = (i) => ((i - st + n) % n < win ? 1 : 0.2); break; }
    case "timeline": case "steps": { n = num(b.n, b.shape === "steps" ? 4 : 8); const cell = Math.min(w / n, 140), ox = x + (w - cell * n) / 2 + cell / 2; lay = { r: Math.min(26, cell * 0.3), pos: Array.from({ length: n }, (_, i) => [ox + i * cell, y + h / 2, i, 0]) }; const ph = ((T * 0.3) % 1) * (n + 1); lit = (i) => (i < ph ? 1 : 0.22); size = (i) => (i < ph && ph - i < 0.6 ? 1.5 - (ph - i) : 1); break; }
    case "compare": { const a = Math.max(0, +b.a || 0), bb = Math.max(0, +b.b || 0), m = Math.max(a, bb, 1), na = Math.max(1, Math.round((a / m) * 24)), nb = Math.max(1, Math.round((bb / m) * 24)); n = na + nb; const cell = w / 24;
      lay = { r: cell * 0.32, pos: [...Array.from({ length: na }, (_, i) => [x + cell / 2 + i * cell, y + h * 0.3, i, 0]), ...Array.from({ length: nb }, (_, i) => [x + cell / 2 + i * cell, y + h * 0.72, i, 1])] };
      const fill = ((T * 0.25) % 1.3) * 24; lit = (i) => (lay.pos[i][3] === 0 ? (lay.pos[i][2] < fill ? 1 : 0.3) : (lay.pos[i][2] < fill ? 0.55 : 0.18)); break; }
    case "flow": { n = 18; lay = { r: 14, pos: Array.from({ length: n }, (_, i) => [0, 0, i, 0]) }; const pts = (i) => { const f = ((T * 0.5 + i / n) % 1); return [x + f * w, y + h / 2 + Math.sin(f * Math.PI * 2) * h * 0.18]; };
      lay.pos = lay.pos.map((p, i) => [...pts(i), i, 0]); lit = (i) => Math.sin(((T * 0.5 + i / n) % 1) * Math.PI); break; }
    case "sides": { const a = num(b.a || b.n, 12), bb = num(b.b || b.of, 12); n = Math.min(POOL, a + bb); const ga = grid(a, [x, y, w * 0.44, h]), gb = grid(bb, [x + w * 0.56, y, w * 0.44, h]);
      lay = { r: Math.min(ga.r, gb.r), pos: [...ga.pos, ...gb.pos].slice(0, n) }; lit = (i) => (i < a ? 1 : 0.35 + 0.1 * Math.sin(T * 2)); break; }
    default: n = 18; lay = grid(n, box); lit = () => 0.14;
  }
  for (let i = 0; i < POOL; i++) {
    if (i < n && lay.pos[i]) { const [px, py] = lay.pos[i], [dx, dy] = wob(i); out.push([px + dx + Math.sin(T * 1.3 + i * 1.7) * 2, py + dy + Math.cos(T * 1.1 + i * 2.3) * 2, lay.r * size(i), lit(i)]); }
    else out.push([x + w / 2, y + h / 2, 0, 0]);
  }
  return out;
}
function label(c, t, x, y, s) {
  if (!t) return;
  c.font = F8(s); const w = c.measureText(t).width;
  c.fillStyle = OR; bitePath(c, x - 14, y - s * 0.86, w + 28, s * 1.04, 16); c.fill();
  c.fillStyle = INK; c.fillText(t, x, y);
}

// spec: { beats: [{ at, seconds, layout, shape, n, of, a, b, big, label, unit }], slug }
// footage(ctx, T, w, h) draws the picture for moment T (or returns false); it is drawn inside the window.
export async function drawMorph(c, T, spec, footage) {
  const beats = spec.beats || [];
  let bi = 0; for (let i = 0; i < beats.length; i++) if (T >= beats[i].at) bi = i;
  const B = beats[bi], P = beats[Math.max(0, bi - 1)], lt = T - B.at, m = bi === 0 ? 1 : ease(lt / TR);
  const LA = LAYOUT[P.layout] || LAYOUT.column, LB = LAYOUT[B.layout] || LAYOUT.column;
  const win = LA.win.map((v, i) => lerp(v, LB.win[i], m)), bite = lerp(LA.bite, LB.bite, m), dim = lerp(LA.dim, LB.dim, m);
  plate(c, T);
  // the picture: the editor's footage at this moment, in the window, slowly pushing in
  c.save(); bitePath(c, win[0], win[1], win[2], win[3], bite); c.clip();
  c.fillStyle = "#1c1d21"; c.fillRect(win[0], win[1], win[2], win[3]);
  let had = false;
  if (footage) {
    c.save(); c.translate(win[0], win[1]);
    // in Overprint the picture sits left, so the subject stays clear of the darkened side
    if (B.layout === "overprint" && m > 0.5) c.translate(-380 * m, 0);
    had = await footage(c, T, win[2] + (B.layout === "overprint" ? 380 : 0), win[3]);
    c.restore();
  }
  if (!had) { c.fillStyle = "rgba(245,243,238,0.35)"; c.font = MONO(26); c.textAlign = "center"; c.fillText("ADD THIS SHOT'S PICTURE ON V2", win[0] + Math.min(win[2], 900) / 2, win[1] + win[3] / 2); c.textAlign = "left"; }
  c.restore();
  if (dim > 0.01) {
    const g = c.createLinearGradient(760, 0, 1160, 0); g.addColorStop(0, "rgba(14,14,16,0)"); g.addColorStop(1, `rgba(14,14,16,${0.86 * dim})`);
    c.fillStyle = g; c.fillRect(760, 0, 400, 880); c.fillStyle = `rgba(14,14,16,${0.86 * dim})`; c.fillRect(1160, 0, 760, 880);
  }
  if (B.layout === "column" && m > 0.6) { c.globalAlpha = (m - 0.6) / 0.4; c.fillStyle = "rgba(245,243,238,0.25)"; c.fillRect(1108, 190, 3, 640); c.globalAlpha = 1; }
  // the slug
  c.fillStyle = "rgba(245,243,238,0.55)"; c.font = MONO(24); c.fillText(String(spec.slug || "EXPLAINER DESK").toUpperCase().slice(0, 40), 144, 120);
  // the dots: from the last beat's shape and place to this one's, staggered
  const boxA = LA.dots, boxB = LB.dots, a = dots(P, boxA, T), b = dots(B, boxB, T);
  for (let i = 0; i < POOL; i++) {
    const d = ((i % 12) / 12) * 0.3, mm = bi === 0 ? 1 : ease((lt / TR - d) / 0.7);
    const x = lerp(a[i][0], b[i][0], mm), y = lerp(a[i][1], b[i][1], mm), r = lerp(a[i][2], b[i][2], mm), al = lerp(a[i][3], b[i][3], mm);
    if (r < 0.5 || al < 0.02) continue;
    c.globalAlpha = al; c.fillStyle = al > 0.6 ? OR : PA; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
  c.globalAlpha = 1;
  // the words for this beat, rising in
  const q = ease(lt / 0.8), rise = (1 - q) * 30;
  c.save(); c.globalAlpha = q;
  if (B.big) { c.font = F8(B.layout === "letterbox" ? 72 : 120); c.fillStyle = OR; c.fillText(B.big, LB.big[0] + 5, LB.big[1] + 5 + rise); c.fillStyle = PA; c.fillText(B.big, LB.big[0], LB.big[1] + rise); }
  const bigW = B.big ? (c.font = F8(B.layout === "letterbox" ? 72 : 120), c.measureText(B.big).width + 40) : 0;
  const lx = B.layout === "letterbox" ? 144 + bigW : LB.label[0];
  label(c, String(B.label || "").toUpperCase(), lx, LB.label[1] + rise, B.layout === "letterbox" ? 60 : 46);
  if (B.unit) { c.fillStyle = "rgba(245,243,238,0.6)"; c.font = MONO(22); c.fillText(String(B.unit).toUpperCase(), B.layout === "letterbox" ? 144 : LB.unit[0], LB.unit[1] + rise); }
  c.restore();
}
