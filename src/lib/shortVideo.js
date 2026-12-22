// The Explainer Desk's vertical Short, drawn by the app from a fixed template (no AI code):
// 1080x1920, the house press look, big words and one dot shape per line, timed to the
// ElevenLabs voice, with an optional photo window. Exported as one MP4 with the voice in it.
import i500 from "@fontsource/inter-tight/files/inter-tight-latin-500-normal.woff2";
import i800 from "@fontsource/inter-tight/files/inter-tight-latin-800-normal.woff2";
import m700 from "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2";

export const SW = 1080, SH = 1920;
const OR = "#FF5A26", PA = "#F5F3EE", INK = "#0B0B0C", PL = "#0E0E10";
const POOL = 60;
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const rise = (x) => 1 - Math.pow(1 - clamp(x), 3);
const norm = (t) => String(t || "").toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean);

let fonts = null;
export function shortFontsReady() {
  if (!fonts && typeof FontFace !== "undefined") {
    fonts = Promise.all([["Inter Tight", 500, i500], ["Inter Tight", 800, i800], ["JetBrains Mono", 700, m700]].map(([f, w, u]) =>
      new FontFace(f, `url(${u})`, { weight: String(w) }).load().then((x) => document.fonts.add(x)).catch(() => {})));
  }
  return fonts || Promise.resolve();
}

// When each line starts, from the voice's word timings (or spread by word count without them).
export function lineTimes(lines, timing, seconds) {
  const counts = lines.map((l) => norm(l.say).length || 1);
  const total = counts.reduce((a, b) => a + b, 0);
  let k = 0;
  return counts.map((n, i) => {
    let at;
    if (timing && timing.s && timing.s.length) at = i === 0 ? 0 : Math.max(0, (timing.s[Math.min(k, timing.s.length - 1)] || 0) - 0.15);
    else at = (seconds * k) / total;
    k += n;
    return at;
  });
}

// A shape is a set of dot positions in a box; dots past the shape's count fade away.
function layoutGrid(n, x, y, w, h) {
  const cols = Math.max(1, Math.ceil(Math.sqrt((n * w) / h))), rows = Math.ceil(n / cols);
  const cell = Math.min(w / cols, h / rows);
  const ox = x + (w - cell * cols) / 2 + cell / 2, oy = y + (h - cell * rows) / 2 + cell / 2;
  return { pos: Array.from({ length: n }, (_, i) => [ox + (i % cols) * cell, oy + Math.floor(i / cols) * cell, i % cols, Math.floor(i / cols)]), r: cell * 0.34, cols };
}
function shapeDots(l, box, T) {
  const [x, y, w, h] = box, out = [];
  const kind = l.shape || "none";
  const num = (v, d) => Math.max(1, Math.min(POOL, Math.round(+v || d)));
  let n = 0, lay, lit = () => 1, size = () => 1, wob = () => [0, 0];
  if (kind === "count") { n = num(l.n, 24); lay = layoutGrid(n, x, y, w, h); wob = (i) => { const c = lay.pos[i][2]; const s = Math.sin(T * 3 - c * 0.6); return [0, s * lay.r * 0.35]; }; size = (i) => 1 + 0.18 * Math.max(0, Math.sin(T * 3 - lay.pos[i][2] * 0.6)); }
  else if (kind === "oneOf") { n = num(l.of, 50); lay = layoutGrid(n, x, y, w, h); const pick = Math.min(n - 1, Math.floor(n * 0.6)); const sc = ((T * 0.35) % 1) * (lay.cols + 3) - 1.5;
    lit = (i) => (i === pick ? 1 : 0.18 + 0.4 * Math.max(0, 1 - Math.abs(lay.pos[i][2] - sc) / 1.5)); size = (i) => (i === pick ? 1.35 + 0.2 * Math.sin(T * 4) : 1); }
  else if (kind === "window") { n = num(l.of, 35); const win = Math.max(1, Math.min(n, Math.round(+l.n || n * 0.8))); lay = layoutGrid(n, x, y, w, h); const st = ((T * 0.15) % 1) * n;
    lit = (i) => ((i - st + n) % n < win ? 1 : 0.2); }
  else if (kind === "timeline") { n = num(l.n, 8); const cell = Math.min(w / n, h * 0.5), ox = x + (w - cell * n) / 2 + cell / 2;
    lay = { r: cell * 0.34, cols: n, pos: Array.from({ length: n }, (_, i) => [ox + i * cell, y + h / 2, i, 0]) }; const ph = ((T * 0.3) % 1) * (n + 1);
    lit = (i) => (i < ph ? 1 : 0.22); size = (i) => (i < ph && ph - i < 0.6 ? 1.5 - (ph - i) : 1); }
  else if (kind === "compare") { const a = Math.max(0, +l.a || 0), b = Math.max(0, +l.b || 0), m = Math.max(a, b, 1), na = Math.max(1, Math.round((a / m) * 24)), nb = Math.max(1, Math.round((b / m) * 24));
    n = na + nb; const cell = w / 24, r = cell * 0.34;
    lay = { r, pos: [...Array.from({ length: na }, (_, i) => [x + cell / 2 + i * cell, y + h * 0.3, i, 0]), ...Array.from({ length: nb }, (_, i) => [x + cell / 2 + i * cell, y + h * 0.7, i, 1])] };
    const fill = ((T * 0.25) % 1.3) * 24; lit = (i) => (lay.pos[i][3] === 0 ? (lay.pos[i][2] < fill ? 1 : 0.3) : (lay.pos[i][2] < fill ? 0.55 : 0.18)); }
  else if (kind === "link") { n = 14; lay = { r: w * 0.018, pos: Array.from({ length: n }, (_, i) => [x + w * 0.08 + i * w * 0.06, y + h * 0.5 + Math.sin(i * 0.7 + T * 2) * h * 0.06, i, 0]) };
    const ph = ((T * 1.2) % 1.4) * n; lit = (i) => (i < ph ? 1 : 0.25); }
  else { n = 18; lay = layoutGrid(n, x, y, w, h); lit = () => 0.16; }
  for (let i = 0; i < POOL; i++) {
    if (i < n) {
      const [px, py] = lay.pos[i], [dx, dy] = wob(i);
      out.push([px + dx + Math.sin(T * 1.3 + i * 1.7) * 2, py + dy + Math.cos(T * 1.1 + i * 2.3) * 2, lay.r * size(i), lit(i)]);
    } else out.push([x + w / 2, y + h / 2, 0, 0]);
  }
  return out;
}

function words(ctx, lines, hl, x, y, size, maxW, p) {
  ctx.font = `800 ${size}px "Inter Tight", sans-serif`;
  lines.forEach((ln, i) => {
    const q = rise(p * 3 - i * 0.35), yy = y + i * size * 1.16 + (1 - q) * size * 0.6;
    const tw = Math.min(maxW, ctx.measureText(ln).width);
    ctx.save(); ctx.globalAlpha = q;
    if (hl.includes(i)) { ctx.fillStyle = OR; ctx.fillRect(x - 12, yy - size * 0.86, (tw + 24) * clamp(q * 1.2), size * 1.08); ctx.fillStyle = INK; }
    else ctx.fillStyle = PA;
    ctx.fillText(ln, x, yy, maxW); ctx.restore();
  });
}

function photoWin(ctx, img, x, y, w, h, z) {
  ctx.save();
  const b = 72;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x + b, y + h); ctx.lineTo(x + b, y + h - b); ctx.lineTo(x, y + h - b); ctx.closePath(); ctx.clip();
  ctx.fillStyle = "#1c1d21"; ctx.fillRect(x, y, w, h);
  if (img) {
    const s = Math.max(w / img.width, h / img.height) * z, iw = img.width * s, ih = img.height * s;
    ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) * 0.42, iw, ih);
  }
  ctx.restore();
}

// spec: { title, lines:[{say,big:[],hl:[],shape,n,of,a,b,label}], starts:[], seconds, photos:[img|null per line], kicker }
export function drawShort(ctx, t, spec) {
  const { lines, starts, seconds } = spec;
  const photos = spec.photos || [];
  const hasPhoto = photos.some(Boolean);
  // the line on now, and the one before (for the morph)
  let li = 0; for (let i = 0; i < starts.length; i++) if (t >= starts[i]) li = i;
  const lt = t - starts[li], m = ease(lt / 0.7);
  const L = lines[li], P = lines[Math.max(0, li - 1)];
  // the plate and its grid, scrolling a whole pixel at a time
  ctx.fillStyle = PL; ctx.fillRect(0, 0, SW, SH);
  ctx.strokeStyle = "rgba(255,255,255,0.035)"; ctx.lineWidth = 2;
  const dr = Math.floor(t * 15) % 120;
  for (let x = -dr; x < SW; x += 120) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, SH); ctx.stroke(); }
  for (let y = 0; y < SH; y += 120) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(SW, y + 0.5); ctx.stroke(); }
  // slug and the F
  ctx.fillStyle = "rgba(245,243,238,0.55)"; ctx.font = `700 26px "JetBrains Mono", monospace`;
  ctx.fillText(String(spec.kicker || "EXPLAINER DESK").toUpperCase().slice(0, 34), 72, 120);
  const fp = 1 + 0.04 * Math.sin(t * 2.2);
  ctx.save(); ctx.translate(SW - 72 - 44, 108); ctx.scale(fp, fp);
  ctx.fillStyle = OR; ctx.fillRect(-44, -44, 88, 88); ctx.fillStyle = INK; ctx.font = `800 68px "Inter Tight", sans-serif`; ctx.textAlign = "center"; ctx.fillText("F", 0, 24); ctx.textAlign = "left"; ctx.restore();
  // regions: with a photo, the window on top and a compact shape; without, the shape fills the middle
  const isLink = li === lines.length - 1;
  let wordsY, shapeBox, size = 96, maxLines = 3;
  if (hasPhoto) {
    let img = null; for (let i = li; i >= 0; i--) if (photos[i]) { img = photos[i]; break; }
    if (!img) img = photos.find(Boolean);
    const z = 1.02 + 0.06 * ((t % 8) / 8);
    photoWin(ctx, img, 72, 180, SW - 144, 760, z);
    if (m < 1 && li > 0 && photos[li]) { ctx.save(); ctx.globalAlpha = 1 - m; ctx.fillStyle = OR; ctx.fillRect(72, 180, (SW - 144) * (1 - m), 760); ctx.restore(); }
    wordsY = 1060; size = 80; maxLines = 2; shapeBox = [72, 1185, 860, 150];
  } else {
    wordsY = 330; shapeBox = [72, 760, 860, 560];
  }
  let big = L.big && L.big.length ? L.big : [L.say], hl = L.hl || [];
  if (big.length > maxLines) {
    // fewer rows (the photo version): the words reflow, the highlighted row's words stay highlighted
    ctx.font = `800 ${size}px "Inter Tight", sans-serif`;
    const hot = new Set(hl.flatMap((k) => String(big[k] || "").split(" ")));
    const all = big.join(" ").split(" "), rows = [""];
    all.forEach((w) => { const cur = rows[rows.length - 1], tryL = cur ? `${cur} ${w}` : w; if (ctx.measureText(tryL).width > 936 && cur) rows.push(w); else rows[rows.length - 1] = tryL; });
    while (rows.length > maxLines) { size -= 6; ctx.font = `800 ${size}px "Inter Tight", sans-serif`; const a = rows.pop(); rows[rows.length - 1] += ` ${a}`; }
    big = rows; hl = rows.map((r, k) => (r.split(" ").some((w) => hot.has(w)) ? k : -1)).filter((k) => k >= 0).slice(0, 1);
  }
  words(ctx, big, hl, 72, wordsY, size, 936, lt / 1.2);
  // the dots: morph from the last line's shape into this one's
  if (isLink) {
    const [x, y, w, h] = hasPhoto ? [72, 1240, 936, 190] : [72, 760, 936, 520];
    const q = rise(lt / 0.8);
    ctx.save(); ctx.globalAlpha = q; ctx.fillStyle = PA; ctx.fillRect(x, y + (1 - q) * 40, w, h);
    ctx.fillStyle = INK; ctx.font = `700 26px "JetBrains Mono", monospace`; ctx.fillText("FULL VIDEO · LINKED BELOW", x + 40, y + 62 + (1 - q) * 40);
    if (!hasPhoto) { ctx.font = `800 64px "Inter Tight", sans-serif`; wrap(ctx, spec.longTitle || spec.title || "", x + 40, y + 170, w - 80, 74, 3); }
    const bob = Math.sin(t * 5) * 10;
    ctx.fillStyle = OR; ctx.beginPath(); const ax = x + w - 90, ay = y + h - (hasPhoto ? 70 : 110) + bob;
    ctx.moveTo(ax - 34, ay - 20); ctx.lineTo(ax + 34, ay - 20); ctx.lineTo(ax, ay + 26); ctx.closePath(); ctx.fill();
    ctx.restore();
  } else {
    const a = shapeDots(P, shapeBox, t), b = shapeDots(L, shapeBox, t);
    for (let i = 0; i < POOL; i++) {
      const d = (i % 12) / 12 * 0.3, mm = li === 0 ? 1 : ease((lt / 0.7 - d) / 0.7);
      const x = a[i][0] + (b[i][0] - a[i][0]) * mm, y = a[i][1] + (b[i][1] - a[i][1]) * mm, r = a[i][2] + (b[i][2] - a[i][2]) * mm, al = a[i][3] + (b[i][3] - a[i][3]) * mm;
      if (r <= 0.3 || al <= 0.01) continue;
      ctx.globalAlpha = al; ctx.fillStyle = al > 0.6 ? OR : PA; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (L.label) { ctx.globalAlpha = rise(lt / 0.8); ctx.fillStyle = PA; ctx.font = `800 ${hasPhoto ? 34 : 44}px "Inter Tight", sans-serif`; ctx.fillText(String(L.label).toUpperCase(), 72, shapeBox[1] + shapeBox[3] + (hasPhoto ? 46 : 30), 860); ctx.globalAlpha = 1; }
  }
  // the headline strip, always up, clear of YouTube's buttons and caption area
  const sy = hasPhoto ? 1446 : 1400;
  const si = rise(t / 0.6);
  ctx.fillStyle = INK; ctx.fillRect(0, sy, SW * si, 104); ctx.fillStyle = OR; ctx.fillRect(0, sy, 12, 104);
  ctx.save(); ctx.beginPath(); ctx.rect(36, sy, SW - 180, 104); ctx.clip();
  ctx.fillStyle = "rgba(245,243,238,0.55)"; ctx.font = `700 20px "JetBrains Mono", monospace`; ctx.fillText("THE FOUNDING PRESS · EXPLAINER", 40, sy + 32);
  ctx.fillStyle = PA; ctx.font = `800 44px "Inter Tight", sans-serif`; ctx.fillText(spec.title || "", 40, sy + 82, SW - 200);
  // a glint passes along the strip now and then, so it never sits still
  const g = ((t * 0.25) % 1) * (SW + 600) - 300, gr = ctx.createLinearGradient(g, 0, g + 160, 0);
  gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.5, "rgba(255,255,255,0.07)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(g + 40, sy); ctx.lineTo(g + 200, sy); ctx.lineTo(g + 160, sy + 104); ctx.lineTo(g, sy + 104); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function wrap(ctx, text, x, y, maxW, lh, max) {
  const ws = String(text).split(/\s+/); let line = "", n = 0;
  for (const w of ws) {
    const tryL = line ? `${line} ${w}` : w;
    if (ctx.measureText(tryL).width > maxW && line) { ctx.fillText(line, x, y + n * lh); n += 1; line = w; if (n >= max) return; }
    else line = tryL;
  }
  if (line && n < max) ctx.fillText(line, x, y + n * lh);
}

// The voice as 48 kHz stereo, the rate both AAC and Opus encoders take.
export async function decodeVoice(blob) {
  const raw = await blob.arrayBuffer();
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ac = new Ctx();
  try {
    const buf = await ac.decodeAudioData(raw);
    const off = new OfflineAudioContext(2, Math.ceil(buf.duration * 48000), 48000);
    const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
    return await off.startRendering();
  } finally { try { ac.close(); } catch (e) { /* closed */ } }
}

export async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    return await createImageBitmap(img);
  } finally { URL.revokeObjectURL(url); }
}
