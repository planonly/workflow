// The house transitions between two pieces of footage, in the press look. p runs 0..1; A and B draw the outgoing
// and the incoming picture on a 1920x1080 frame. Same code in the viewer and in the MP4.
export const FX_KINDS = [
  { kind: "dissolve", label: "Dissolve", seconds: 0.5, sound: "" },
  { kind: "snap", label: "Snap", seconds: 0.3, sound: "" },
  { kind: "slab", label: "Slab", seconds: 0.6, sound: "whoosh" },
  { kind: "dots", label: "Dots", seconds: 0.7, sound: "whoosh" },
  { kind: "columns", label: "Columns", seconds: 0.6, sound: "whoosh" },
  { kind: "sheet", label: "Sheet", seconds: 0.5, sound: "whoosh" },
  { kind: "logo", label: "Logo", seconds: 1, sound: "hit" },
];
export const fxKind = (k) => FX_KINDS.find((x) => x.kind === k) || null;
const OR = "#FF5A26", PA = "#F5F3EE", INK = "#0B0B0C", W = 1920, H = 1080;
const cl = (x) => Math.max(0, Math.min(1, x)), st = (p, a, b) => cl((p - a) / (b - a));
const io = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2), out = (x) => 1 - Math.pow(1 - x, 3);
const back = (x, s = 1.2) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
const clip = (c, path, fn) => { c.save(); c.beginPath(); path(c); c.clip(); fn(); c.restore(); };
const bite = (c, x, y, w, h, b) => { c.moveTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h); c.lineTo(x + b, y + h); c.lineTo(x + b, y + h - b); c.lineTo(x, y + h - b); c.closePath(); };
const lean = 190; // every slanted edge leans the same way
const band = (c, x0, x1) => { c.moveTo(x0 + lean, 0); c.lineTo(x1 + lean, 0); c.lineTo(x1, H); c.lineTo(x0, H); c.closePath(); };
export const TRANSITIONS = {
  // an orange slab crosses with an ink sheet ahead of it; the new picture is behind its back edge
  slab(c, p, A, B) {
    const m = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2), lead = -300 + m(st(p, 0, 0.84)) * 2300, tail = -300 + m(st(p, 0.16, 1)) * 2300;
    A(); clip(c, (k) => band(k, -2600, tail), B);
    if (lead <= tail) return;
    c.fillStyle = OR; c.beginPath(); band(c, tail, lead); c.fill();
    c.fillStyle = INK; c.beginPath(); band(c, lead, lead + 90 * (1 - p * 0.5)); c.fill();
    c.fillStyle = PA; c.beginPath(); band(c, tail, Math.min(lead, tail + 22)); c.fill();
  },
  // newsprint dots open on the new picture in a wave, each with an orange rim
  dots(c, p, A, B) {
    A(); const s = 96, R = s * 0.74, pts = [];
    for (let y = s / 2, r = 0; y < H + s; y += s, r++) for (let x = r % 2 ? 0 : s / 2; x < W + s; x += s) { const d = (x / W) * 0.62 + (y / H) * 0.12, k = out(st(p, d * 0.78, d * 0.78 + 0.42)); if (k > 0) pts.push([x, y, k]); }
    const circ = (k, m) => pts.forEach(([x, y, q]) => { const r = Math.min(R, R * q * m); k.moveTo(x + r, y); k.arc(x, y, r, 0, Math.PI * 2); });
    c.fillStyle = OR; c.beginPath(); circ(c, 1.35); c.fill(); clip(c, (k) => circ(k, 1), B);
  },
  // six newspaper columns pull down over the old picture, one just after the other
  columns(c, p, A, B) {
    A(); const n = 6, w = W / n;
    for (let i = 0; i < n; i++) { const k = out(st(p, i * 0.07, i * 0.07 + 0.64)); if (k <= 0) continue; const y = H * k;
      clip(c, (q) => q.rect(i * w, 0, w + 1, y), B); if (k < 0.995) { c.fillStyle = OR; c.fillRect(i * w, y, w + 1, 70 * (1 - k) + 8); } }
  },
  // the new picture arrives as a printed sheet: paper edge, a small overshoot, the old one pushed back
  sheet(c, p, A, B) {
    const k = out(st(p, 0, 0.92)), x = W * (1 - k), e = 26 * (1 - st(p, 0.72, 1));
    c.save(); c.translate(-W * 0.22 * out(p), 0); A(); c.restore(); c.fillStyle = `rgba(11,11,12,${0.55 * out(p)})`; c.fillRect(0, 0, W, H);
    c.fillStyle = OR; c.fillRect(x - e - 34 * (1 - p), 0, 34 * (1 - p) + 2, H); c.fillStyle = PA; c.fillRect(x - e, 0, W + e, H);
    c.save(); c.beginPath(); c.rect(x, 0, W, H); c.clip(); c.translate(x, 0); B(); c.restore();
  },
  // the quiet one: the new picture snaps in a touch large and settles inside an orange printer's frame that opens off screen
  snap(c, p, A, B) {
    const k = out(p), z = 1.09 - 0.09 * k, e = 150 * (1 - k);
    c.save(); c.translate(W / 2, H / 2); c.scale(z, z); c.translate(-W / 2, -H / 2); B(); c.restore();
    c.fillStyle = OR; for (const [x, y, w, h] of [[0, 0, W, e], [0, H - e, W, e], [0, 0, e, H], [W - e, 0, e, H]]) c.fillRect(x, y, w, h);
    c.strokeStyle = PA; c.lineWidth = 6 * (1 - k); if (k < 0.98) c.strokeRect(e, e, W - 2 * e, H - 2 * e);
  },
  // for a change of story: the logo lands, fills the frame, and opens on the new picture
  logo(c, p, A, B) {
    const g = back(st(p, 0, 0.3), 1.6), z = io(st(p, 0.4, 0.68)), o = io(st(p, 0.66, 1)), s = Math.max(0.01, 300 * g) + z * 2900, x = W / 2 - s / 2, y = H / 2 - s / 2 + z * 60;
    A(); c.fillStyle = `rgba(11,11,12,${0.45 * st(p, 0, 0.3)})`; c.fillRect(0, 0, W, H);
    c.fillStyle = OR; c.beginPath(); bite(c, x, y, s, s, s * 0.14); c.fill();
    const f = 300 * Math.max(0.01, g) * (1 + z * 1.6) / 100, fo = 1; if (o < 0.5) { c.save(); c.translate(W / 2, H / 2); c.scale(f * fo, f * fo); c.translate(-52, -50); c.fillStyle = INK; c.fillRect(30, 20, 16, 60); c.fillRect(30, 20, 44, 15); c.fillRect(30, 44, 34, 13); c.restore(); }
    if (o > 0) { const q = o * 2900; clip(c, (k) => bite(k, W / 2 - q / 2, H / 2 - q / 2, q, q, q * 0.14), B); }
  },
};

// one frame of a transition into any size of canvas
export function drawTransition(c, kind, p, w, h, A, B) {
  c.save(); c.beginPath(); c.rect(0, 0, w, h); c.clip(); c.scale(w / W, h / H);
  if (kind === "dissolve") { A(); c.globalAlpha = cl(p); B(); } else (TRANSITIONS[kind] || TRANSITIONS.snap)(c, cl(p), A, B);
  c.restore();
}
