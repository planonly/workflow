// Runs inside the sandbox's worker. It is loaded as text (?raw) and started
// from a blob, so it imports nothing. It holds the brand kit that the
// AI-written animation code draws with, and renders frames on request.
//
// The animation code is the body of a function called with (kit, data). It
// returns either a draw function draw(ctx, t, dur) or { seconds, draw }.

/* eslint-disable no-restricted-globals */
const W = 1920, H = 1080, FPS = 30;

const C = {
  bg0: "#17131A", bg1: "#0B0A0D",
  white: "#FFFFFF", soft: "rgba(255,255,255,0.72)", faint: "rgba(255,255,255,0.45)", dim: "rgba(255,255,255,0.18)",
  red: "#E3261E", redBright: "#FF4A3D", blue: "#2F5BFF", blueBright: "#4F7BFF", peach: "#FF9A6B",
  ink: "#0B0A0D", panel: "#1C181D", panelEdge: "#2E282F", paper: "#EDE6D9", paperInk: "#1A1714",
};
const FONT_SANS = '"FP Figtree", ui-sans-serif, system-ui, sans-serif';
const FONT_SERIF = '"FP Serif", Georgia, serif';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, p) => a + (b - a) * p;
const ease = {
  linear: (x) => clamp(x),
  out: (x) => 1 - Math.pow(1 - clamp(x), 3),
  outQuart: (x) => 1 - Math.pow(1 - clamp(x), 4),
  inOut: (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; },
  in: (x) => Math.pow(clamp(x), 3),
  back: (x) => { x = clamp(x); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
  spring: (x) => { x = clamp(x); return 1 - Math.cos(x * Math.PI * 4.5) * Math.exp(-x * 6); },
  push: (x) => bezier(0.16, 1, 0.3, 1, clamp(x)),
};
// progress 0..1 of something that starts at a seconds and lasts d seconds
// cubic-bezier(x1, y1, x2, y2) evaluated at x, like CSS
function bezier(x1, y1, x2, y2, x) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  let u = x;
  for (let i = 0; i < 8; i++) { const fx = ((ax * u + bx) * u + cx) * u - x, d = (3 * ax * u + 2 * bx) * u + cx; if (Math.abs(fx) < 1e-5 || !d) break; u -= fx / d; }
  u = clamp(u);
  return ((ay * u + by) * u + cy) * u;
}
const step = (t, a, d = 0.6) => clamp((t - a) / Math.max(0.0001, d));

function hexA(hex, a) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// deterministic randomness: the same animation draws the same way every time
function rand(seed = 1) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
function noise(x, seed = 0) {
  const h = (n) => { const v = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); };
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return lerp(h(i), h(i + 1), u);
}


// ---------------------------------------------------------------------------
// THE PRESS LOOK (style "press"): The Founding Press broadcast style. Every
// frame is a printer's proof on a near-black plate. These helpers draw the six
// signature moves exactly, so animations only compose them.
const P = {
  ink: "#0B0B0C", plate: "#0E0E10", paper: "#F5F3EE", signal: "#FF5A26", breaking: "#E0400F", chroma: "#00B140",
  onInk: "#D9D5CC", label: "#8F8A80", onPaper: "#4A463E", stamp: "#6B675E", dotGrey: "#9A958B", rule: "rgba(245,243,238,0.16)",
};
const SANS = '"FP Inter Tight", "FP Figtree", ui-sans-serif, system-ui, sans-serif';
const MONO = '"FP Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
// an even ease-out: about a fifth of the move in the first frame, never a jump then a crawl
const pressEase = (x) => bezier(0.33, 1, 0.68, 1, clamp(x));
const WIPE = 0.5, GAP = 4 / 30; // strips and lower thirds: 15 frames each, 4 frames apart
// soft start and soft stop
const smooth = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
// eases out past the mark a little and settles back (a playful landing)
const overshoot = (x, s = 1.6) => { x = clamp(x); const c = s + 1; return 1 + c * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2); };
// a quick pop in: grows past full size and settles
const popIn = (x) => overshoot(x, 2.4);
// an exit with a little anticipation: it leans the other way first, then goes
const backIn = (x, s = 1.7) => { x = clamp(x); return (s + 1) * x * x * x - s * x * x; };
// the thin orange leading edge that carries a wipe across, then disappears
function wipeEdge(ctx, x, y, w, h, p) {
  if (p <= 0.001 || p >= 0.999) return;
  ctx.save(); ctx.fillStyle = "#FF5A26"; ctx.fillRect(x + w * p - 6, y, 6, h); ctx.restore();
}

function makePress(kit) {
  const S = { used: false, slug: null, sample: false };
  const dotCache = new WeakMap();
  const pr = {
    colors: P, ease: pressEase, WIPE, GAP,
    sans: (weight = 800, size = 60) => `${weight} ${size}px ${SANS}`,
    mono: (weight = 500, size = 20) => `${weight} ${size}px ${MONO}`,
    // progress 0..1 of a wipe that starts at a and lasts d (the house curve)
    p: (t, a, d = WIPE) => pressEase(step(t, a, d)),
    // playful: an ease that overshoots a touch and settles (for things that land)
    pop: (t, a, d = 0.55) => overshoot(step(t, a, d), 1.7),
    // hold loops: a smooth 0..1..0 swing after from, every period seconds (0 before)
    breathe: (t, from, period = 4) => (t < from ? 0 : 0.5 - 0.5 * Math.cos(((t - from) / period) * Math.PI * 2)),

    // The plate: near-black with the 96px grid at 3% white. Call FIRST every frame.
    // o.slug: the job slug's topic ("CONGRESS", "DATA", "PROFILE", "QUOTE"); o.sample: true if the numbers are illustrative
    frame(ctx, t, o = {}) {
      S.used = true; S.overlay = false; S.strip = false; S.slug = o.slug || S.slug || "NEWS"; S.sample = !!o.sample; S.code = o.code || S.code; S.date = FORCE.date || o.date || S.date;
      ctx.save(); ctx.fillStyle = P.plate; ctx.fillRect(0, 0, W, H);
      // the grid scrolls left on a seamless loop, a whole pixel at a time (15 px a second), so the lines glide
      // instead of flickering between pixels; the horizontal lines stay put. o.still stops it.
      const drift = o.still ? 0 : Math.floor((t || 0) * 15) % 96;
      ctx.strokeStyle = "rgba(255,255,255,0.03)"; ctx.lineWidth = 1; ctx.beginPath();
      for (let x = 96 - drift; x < W + 96; x += 96) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
      for (let y = 54; y < H; y += 96) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
      ctx.stroke(); ctx.restore(); S.t = t || 0;
    },

    // 01 THE CORNER BITE: a rectangle with the logo's notch cut from its bottom-left corner
    bite(ctx, x, y, w, h, fill, b) {
      b = b == null ? Math.max(6, Math.min(22, Math.min(w, h) * 0.14)) : b;
      ctx.save(); ctx.fillStyle = fill; ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x + b, y + h); ctx.lineTo(x + b, y + h - b); ctx.lineTo(x, y + h - b); ctx.closePath();
      ctx.fill(); ctx.restore();
    },
    // the logo: near-black F on signal orange, corner bite bottom-left. Never recoloured except reversed (o.reverse) on breaking orange.
    mark(ctx, x, y, s, o = {}) {
      const bg = o.reverse ? P.ink : P.signal, fg = o.reverse ? P.signal : P.ink, k = s / 100;
      ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.fillStyle = bg; ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(100, 0); ctx.lineTo(100, 100); ctx.lineTo(14, 100); ctx.lineTo(14, 86); ctx.lineTo(0, 86); ctx.closePath(); ctx.fill();
      ctx.fillStyle = fg; ctx.fillRect(30, 20, 16, 60); ctx.fillRect(30, 20, 44, 15); ctx.fillRect(30, 44, 34, 13);
      ctx.restore();
    },
    // a small tag: mono caps on an orange block with the bite ("CONGRESS", "IN THE PRESS")
    tag(ctx, str, x, y, o = {}) {
      const size = o.size || 20, s = String(str).toUpperCase();
      ctx.save(); ctx.font = pr.mono(700, size); if ("letterSpacing" in ctx) ctx.letterSpacing = `${size * 0.1}px`;
      const w = ctx.measureText(s).width + size * 1.2, h = size * 1.9, p = o.at == null ? 1 : pr.p(t0(o), o.at);
      ctx.beginPath(); ctx.rect(x, y - 2, w * p + 2, h + 4); ctx.clip();
      pr.bite(ctx, x, y, w, h, o.fill || P.signal, Math.round(size * 0.35));
      ctx.fillStyle = o.color || P.ink; ctx.textBaseline = "middle"; ctx.fillText(s, x + size * 0.6, y + h / 2 + 1);
      ctx.restore(); return { w, h };
    },
    // the kicker above a headline: mono caps in signal orange
    kicker(ctx, str, x, y, o = {}) {
      const size = o.size || 26, s = String(str).toUpperCase();
      ctx.save(); ctx.font = pr.mono(700, size); if ("letterSpacing" in ctx) ctx.letterSpacing = `${size * 0.1}px`;
      const w = ctx.measureText(s).width;
      if (o.t != null) { ctx.beginPath(); ctx.rect(x - 4, y - size * 1.2, (w + 8) * pr.p(o.t, o.at || 0), size * 1.6); ctx.clip(); }
      ctx.fillStyle = o.color || P.signal; ctx.textBaseline = "alphabetic"; ctx.fillText(s, x, y);
      ctx.restore(); return { w };
    },

    // 02 TYPE BLOCKS: a headline where key words sit on solid orange blocks (with the bite), text in ink on them.
    // words: "Up [two thirds] in ten years" (square brackets mark the blocks). Lines wipe in left to right from o.at.
    headline(ctx, t, words, o = {}) {
      const x = o.x == null ? 96 : o.x, y = o.y == null ? 300 : o.y, maxW = o.maxWidth || 1100, at = o.at || 0, lh = o.lineHeight || 1.08;
      let size = o.size || 96, lines, tok;
      const parse = () => { const out = []; String(words).replace(/\[([^\]]+)\]|([^\s\[\]]+)/g, (m, a, b, off, all) => { if (a) a.split(/\s+/).forEach((w, i, arr) => out.push({ w, hi: true, end: i === arr.length - 1 })); else out.push({ w: b, hi: false, glue: off > 0 && !/\s/.test(all[off - 1]) }); return m; }); return out; };
      tok = parse();
      ctx.save(); if ("letterSpacing" in ctx) ctx.letterSpacing = `${-0.02 * size}px`;
      const lay = () => {
        ctx.font = pr.sans(800, size); if ("letterSpacing" in ctx) ctx.letterSpacing = `${-0.02 * size}px`;
        const sp = ctx.measureText(" ").width + size * 0.08; lines = [[]]; let cx = 0;
        for (const k of tok) { const w = ctx.measureText(k.w).width; if (k.glue && lines[lines.length - 1].length) { cx -= sp - size * 0.02; } else if (cx + w > maxW && lines[lines.length - 1].length) { lines.push([]); cx = 0; } lines[lines.length - 1].push({ ...k, x: cx, wd: w }); cx += w + sp + (k.hi && k.end ? size * 0.14 : 0); }
      };
      for (;;) { lay(); if (lines.length <= (o.maxLines || 3) || size < 40) break; size -= 4; }
      const pad = size * 0.1, out = [];
      lines.forEach((ln, i) => {
        const by = y + i * size * lh, pp = pr.p(t, at + i * GAP * 1.5, 0.45);
        if (pp <= 0) return;
        const lw = ln.length ? ln[ln.length - 1].x + ln[ln.length - 1].wd : 0;
        ctx.save(); ctx.beginPath(); ctx.rect(x - pad * 2, by - size, (lw + pad * 4) * pp, size * 1.4); ctx.clip();
        // blocks: one per run of bracketed words on the line
        let run = null; const runs = [];
        ln.forEach((k) => { if (k.hi) { if (!run) { run = { x0: k.x, x1: k.x + k.wd }; runs.push(run); } else run.x1 = k.x + k.wd; if (k.end) run = null; } else run = null; });
        const bp = pr.p(t, at + i * GAP * 1.5 + 0.12, 0.35);
        runs.forEach((r) => { const bw = (r.x1 - r.x0 + pad * 2); pr.bite(ctx, x + r.x0 - pad, by - size * 0.86, bw * bp, size * 1.0, P.signal, size * 0.13); });
        ln.forEach((k) => { ctx.fillStyle = k.hi ? P.ink : (o.color || P.paper); ctx.textBaseline = "alphabetic"; ctx.fillText(k.w, x + k.x, by); });
        ctx.restore(); out.push({ y: by, w: lw });
      });
      ctx.restore();
      return { size, lines: out, bottom: y + (lines.length - 1) * size * lh + size * 0.3 };
    },
    // plain supporting line under a headline (Inter Tight 500, muted)
    line(ctx, t, str, x, y, o = {}) {
      return kit.text(ctx, str, { x, y, size: o.size || 34, weight: 500, color: o.color || "#A8A398", maxWidth: o.maxWidth || 1100, maxLines: o.maxLines || 3, baseline: "alphabetic", tracking: -0.01 * (o.size || 34), alpha: o.at == null ? 1 : (step(t, o.at, 0.01) > 0 ? 1 : 0) });
    },

    // 04 OFF-REGISTER: the hero number, with an orange copy knocked out of line behind it. ONE per frame.
    // o.count: { to, from = 0, decimals = 0, prefix, suffix } counts up while it lands; the orange copy slips out of line as it settles.
    hero(ctx, t, str, x, y, o = {}) {
      const size = o.size || 300, at = o.at || 0;
      let s = String(str);
      if (o.count) { const c = o.count, v = lerp(c.from || 0, c.to, pressEase(step(t, at, o.countFor || 1.2))); s = `${c.prefix || ""}${v.toLocaleString("en-US", { minimumFractionDigits: c.decimals || 0, maximumFractionDigits: c.decimals || 0 })}${c.suffix || ""}`; }
      const reveal = pr.p(t, at, 0.5), slip = pr.p(t, at + 0.35, 0.5), off = size * 0.045 * slip;
      ctx.save(); ctx.font = pr.sans(800, size); if ("letterSpacing" in ctx) ctx.letterSpacing = `${-0.03 * size}px`; ctx.textBaseline = "alphabetic"; ctx.textAlign = o.align || "left";
      if (reveal <= 0) { ctx.restore(); return { w: 0, size }; }
      ctx.beginPath(); ctx.rect(0, y - size * 0.98 * reveal, W, size * 0.98 * reveal + size * 0.28); ctx.clip();
      ctx.fillStyle = P.signal; ctx.fillText(s, x + off, y + off);
      ctx.fillStyle = o.color || P.paper; ctx.fillText(s, x, y);
      const w = ctx.measureText(s).width; ctx.restore();
      return { w, size };
    },

    // 03 PRESS DOTS: print a picture as halftone. src: a canvas (white/grey on transparent) made with pr.art(w, h, (g, w, h) => {...})
    // or a built-in: pr.capitol(w, h), pr.person(w, h), pr.disc(w, h). Dot size follows the picture's brightness.
    // o.step: dot pitch (default 12); o.color; o.accent: { color, x0, x1 } (0..1 of the width) prints that slice in another ink;
    // o.at, o.dur: the print sweeps left to right; o.dim: 0..1 scales the dot size down for a background tone
    art(w, h, fn) { const c = new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); fn(c.getContext("2d"), c.width, c.height); return c; },
    dots(ctx, t, src, x, y, o = {}) {
      const stp = o.step || 12, key = `${stp}`;
      let m = dotCache.get(src); if (!m) { m = {}; dotCache.set(src, m); }
      if (!m[key]) {
        const g = src.getContext ? src.getContext("2d") : null, w = src.width, h = src.height, list = [];
        const d = g ? g.getImageData(0, 0, w, h).data : null;
        for (let yy = stp / 2; yy < h; yy += stp) for (let xx = stp / 2; xx < w; xx += stp) {
          const i = (Math.floor(yy) * w + Math.floor(xx)) * 4; const a = d ? d[i + 3] / 255 : 1; const l = d ? (d[i] + d[i + 1] + d[i + 2]) / 765 : 1;
          const v = a * l; if (v > 0.06) list.push([xx, yy, v]);
        }
        m[key] = { list, w, h };
      }
      const { list, w: sw } = m[key], bt = o.bite === false ? 0 : (o.bite || Math.max(stp * 2, Math.min(sw, m[key].h) * 0.1)), at = o.at || 0, dur = o.dur || 0.9, sweep = step(t, at, dur), r0 = stp * 0.56 * (o.dim == null ? 1 : o.dim);
      ctx.save();
      const col = o.color || P.paper, acc = o.accent;
      for (const [xx, yy, v] of list) {
        const u = xx / sw; if (u > sweep * 1.08) continue;
        if (o.bite !== false && xx < bt && yy > m[key].h - bt) continue;
        const pop = clamp((sweep * 1.08 - u) * 8); const r = r0 * Math.pow(v, o.gamma || 0.6) * pop; if (r < 0.4) continue;
        ctx.fillStyle = acc && u >= (acc.x0 || 0) && u <= (acc.x1 == null ? 1 : acc.x1) && (acc.y0 == null || yy / m[key].h >= acc.y0) ? acc.color || P.signal : col;
        ctx.beginPath(); ctx.arc(x + xx, y + yy, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    },
    // light from the top left over a picture's shapes: brightness, and so dot size, falls toward the bottom right
    shade(c, strength = 0.75) {
      const g = c.getContext("2d"), w = c.width, h = c.height; g.save(); g.globalCompositeOperation = "source-atop";
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, `rgba(0,0,0,${strength})`); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.restore(); return c;
    },
    // built-in pictures for dots
    capitol(w = 1000, h = 600) {
      return pr.art(w, h, (g, w, h) => {
        g.fillStyle = "#fff"; const cx = w * 0.5, base = h;
        g.fillRect(0, base - h * 0.33, w, h * 0.33);                       // wings
        g.fillRect(cx - w * 0.14, base - h * 0.42, w * 0.28, h * 0.1);   // centre block
        g.fillRect(cx - w * 0.12, base - h * 0.48, w * 0.24, h * 0.07);  // pediment band
        g.fillRect(cx - w * 0.1, base - h * 0.56, w * 0.2, h * 0.08);    // drum base
        g.fillRect(cx - w * 0.11, base - h * 0.66, w * 0.22, h * 0.11); // drum
        g.fillRect(cx - w * 0.125, base - h * 0.69, w * 0.25, h * 0.035); // drum cornice
        g.beginPath(); g.ellipse(cx, base - h * 0.69, w * 0.105, h * 0.17, 0, Math.PI, 0); g.fill(); // dome
        g.fillRect(cx - w * 0.025, base - h * 0.92, w * 0.05, h * 0.07);  // lantern
        g.beginPath(); g.moveTo(cx - w * 0.018, base - h * 0.92); g.lineTo(cx, base - h * 0.97); g.lineTo(cx + w * 0.018, base - h * 0.92); g.fill();
        g.beginPath(); g.arc(cx, base - h * 0.985, w * 0.01, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#bbb"; for (let i = 0; i < 9; i++) g.fillRect(w * 0.04 + i * w * 0.035, base - h * 0.29, w * 0.012, h * 0.27); // shaded columns
        for (let i = 0; i < 9; i++) g.fillRect(w * 0.66 + i * w * 0.035, base - h * 0.29, w * 0.012, h * 0.27);
        // the dome is round: lit on its left, falling off to the right
        g.save(); g.globalCompositeOperation = "source-atop"; const dg = g.createLinearGradient(cx - w * 0.12, 0, cx + w * 0.12, 0); dg.addColorStop(0, "rgba(0,0,0,0)"); dg.addColorStop(1, "rgba(0,0,0,0.55)"); g.fillStyle = dg; g.fillRect(cx - w * 0.13, base - h * 0.9, w * 0.26, h * 0.34); g.restore();
        pr.shade(g.canvas, 0.55);
      });
    },
    person(w = 600, h = 760) {
      return pr.art(w, h, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#777"); gr.addColorStop(1, "#555"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        g.fillStyle = "#eee"; g.beginPath(); g.ellipse(w * 0.5, h * 0.36, w * 0.17, h * 0.15, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#ccc"; g.beginPath(); g.ellipse(w * 0.5, h * 1.02, w * 0.42, h * 0.42, 0, Math.PI, 0); g.fill();
        pr.shade(g.canvas, 0.6);
      });
    },
    disc(w = 400, h = 400) {
      return pr.art(w, h, (g, w, h) => { const gr = g.createRadialGradient(w * 0.34, h * 0.3, 2, w / 2, h / 2, w / 2); gr.addColorStop(0, "#fff"); gr.addColorStop(0.4, "#eee"); gr.addColorStop(1, "#222"); g.fillStyle = gr; g.beginPath(); g.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); g.fill(); pr.shade(g.canvas, 0.6); });
    },

    // a bar chart printed in dots. bars: [{ label, value, hi }]. The hi bar prints in orange, the rest in grey.
    dotBars(ctx, t, bars, x, y, w, h, o = {}) {
      const n = bars.length, gap = o.gap == null ? w * 0.06 : o.gap, bw = (w - gap * (n - 1)) / n, max = o.max || Math.max(...bars.map((b) => b.value)), stp = o.step || 14, at = o.at || 0;
      ctx.save();
      bars.forEach((b, i) => {
        const bx = x + i * (bw + gap), full = h * (b.value / max), grow = pr.p(t, at + i * GAP * 1.5, 0.6), bh = full * grow;
        ctx.fillStyle = b.hi ? P.signal : P.dotGrey;
        for (let yy = y + h - stp / 2; yy > y + h - bh; yy -= stp) for (let xx = bx + stp / 2; xx < bx + bw; xx += stp) { ctx.beginPath(); ctx.arc(xx, yy, stp * 0.33, 0, Math.PI * 2); ctx.fill(); }
        ctx.font = pr.mono(500, o.labelSize || 22); ctx.textAlign = "center"; ctx.fillStyle = b.hi ? P.signal : P.label; ctx.textBaseline = "top";
        if (grow > 0) ctx.fillText(String(b.label), bx + bw / 2, y + h + 18);
      });
      ctx.restore();
    },

    // 06 COLUMN RULES: details in newspaper columns. cols: [{ label, value }]. A top rule draws across, then columns land 4 frames apart.
    columns(ctx, t, cols, x, y, w, o = {}) {
      const n = cols.length, at = o.at || 0, cw = w / n, pad = o.pad || 44, size = o.size || 40;
      ctx.save(); ctx.strokeStyle = P.rule; ctx.lineWidth = 2;
      if (o.topRule !== false) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w * pr.p(t, at, 0.5), y); ctx.stroke(); }
      let bottom = y;
      cols.forEach((c, i) => {
        const cx = x + i * cw + (i ? pad : 0), a = at + 0.2 + i * GAP * 2, pp = pr.p(t, a, WIPE); if (pp <= 0) return;
        ctx.save(); ctx.beginPath(); ctx.rect(cx - 4, y + 10, (cw - pad) * pp + 8, 600); ctx.clip();
        ctx.font = pr.mono(500, 20); if ("letterSpacing" in ctx) ctx.letterSpacing = "2px"; ctx.fillStyle = P.label; ctx.textBaseline = "top"; ctx.fillText(String(c.label).toUpperCase(), cx, y + 42);
        if ("letterSpacing" in ctx) ctx.letterSpacing = `${-0.01 * size}px`;
        const r = kit.text(ctx, c.value, { x: cx, y: y + 82, size, weight: 700, color: P.paper, maxWidth: cw - pad * (i ? 2 : 1), maxLines: 4, lineHeight: 1.18 });
        bottom = Math.max(bottom, y + 82 + r.height);
        ctx.restore();
        if (i) { ctx.globalAlpha = pp; ctx.beginPath(); ctx.moveTo(x + i * cw + 0.5, y + 40); ctx.lineTo(x + i * cw + 0.5, y + 40 + (o.ruleH || 190)); ctx.stroke(); ctx.globalAlpha = 1; }
      });
      ctx.restore(); return { bottom };
    },

    // a keyed picture window: chroma green #00B140 with the bite (sizes: 1280x720 board, 840x472 split, 804x452 over-the-shoulder, 560x760 quote photo).
    // o.label: mono caps tag above it ("CONGRESS"); o.from: "full" starts as the whole frame and settles into place over o.dur
    window(ctx, t, x, y, w, h, o = {}) {
      let X = x, Y = y, Wd = w, Ht = h;
      if (o.from === "full") { const q = pr.p(t, o.at || 0.6, o.dur || 0.9); X = lerp(0, x, q); Y = lerp(0, y, q); Wd = lerp(W, w, q); Ht = lerp(H, h, q); }
      pr.bite(ctx, X, Y, Wd, Ht, P.chroma, (o.from === "full" ? pr.p(t, o.at || 0.6, o.dur || 0.9) : 1) * 22);
      if (o.label) pr.tag(ctx, o.label, x, y - 44, { at: o.labelAt == null ? (o.from === "full" ? (o.at || 0.6) + (o.dur || 0.9) : 0.2) : o.labelAt, t });
      return { x: X, y: Y, w: Wd, h: Ht };
    },
    // a paper card (off-white) with a signal top edge, for side panels
    card(ctx, t, x, y, w, h, o = {}) {
      const p = o.at == null ? 1 : pr.p(t, o.at, 0.5);
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w * p, h); ctx.clip();
      ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18; pr.bite(ctx, x, y, w, h, P.paper, 22); ctx.shadowColor = "transparent";
      ctx.fillStyle = P.signal; ctx.fillRect(x, y, w, 10); ctx.restore();
    },


    // OVERLAYS (lower thirds, strip, locator) render on chroma green for the editor to key over footage.
    // (in a transparent export the green is left out: the overlay comes with an alpha channel instead)
    overlay(ctx) { S.used = true; S.overlay = true; S.strip = false; if (ALPHA) return; ctx.save(); ctx.fillStyle = P.chroma; ctx.fillRect(0, 0, W, H); ctx.restore(); },
    // THE SOURCE TAG: top right, "SOURCE" on ink and the outlet on paper, swept in like the rest of the package
    source(ctx, t, o = {}) {
      const at = o.at || 0, R = 1824, y = 96, outlet = String(o.outlet || "").toUpperCase(), lab = String(o.label || "SOURCE").toUpperCase();
      ctx.save(); ctx.font = pr.mono(700, 19); if ("letterSpacing" in ctx) ctx.letterSpacing = "2px"; const lw = ctx.measureText(lab).width + 40;
      ctx.font = pr.sans(800, 26); if ("letterSpacing" in ctx) ctx.letterSpacing = "1px"; const ow = ctx.measureText(outlet).width + 44; ctx.restore();
      const x = R - lw - ow;
      // THE EXIT (o.out, 0.7s): the SOURCE chip slides away behind the outlet, the outlet panel leans out and snaps back into
      // its orange edge on the right, then the edge folds shut. Never faded (a fade over the green screen keys green).
      const e = o.out != null ? clamp((t - o.out) / 0.7) : 0;
      if (e >= 1) return { w: lw + ow };
      const eL = backIn(clamp(e / 0.4)), eO = backIn(clamp((e - 0.2) / 0.5)), eE = smooth(clamp((e - 0.62) / 0.38));
      const left = x + (lw + ow - 8) * eO;
      ctx.save(); ctx.beginPath(); ctx.rect(Math.max(x + lw * eL, left), y + 26 * eE, R - Math.max(x + lw * eL, left), 52 * (1 - eE)); ctx.clip();
      pr.sweep(ctx, t, x, y, lw, 52, at, () => pr.bite(ctx, x, y, lw, 52, P.ink, 10), { dur: 0.45 });
      pr.rise(ctx, t, lab, x + 20, y + 33, pr.mono(700, 19), P.signal, at + 0.2, { clip: [x, y, lw, 52], tracking: "2px" });
      pr.sweep(ctx, t, x + lw, y, ow, 52, at + 0.15, () => { ctx.fillStyle = P.paper; ctx.fillRect(x + lw, y, ow, 52); ctx.fillStyle = P.signal; ctx.fillRect(R - 8, y, 8, 52); }, { dur: 0.5 });
      // WHILE IT HOLDS: a light passes over the outlet every few seconds, and a paper tick runs down the orange edge
      const held = at + 1.3;
      if (!e) pr.glint(ctx, t, x + lw, y, ow - 8, 52, held, 4.5);
      if (t > held && !e) { const ph = ((t - held) % 3.2) / 0.8; if (ph < 1) { const yy = y + (52 + 18) * smooth(ph) - 18; ctx.fillStyle = P.paper; ctx.fillRect(R - 6, yy, 4, 18); } }
      pr.rise(ctx, t, outlet, x + lw + 20, y + 36, pr.sans(800, 26), P.ink, at + 0.35, { clip: [x + lw, y, ow, 52], tracking: "1px" });
      ctx.restore();
      return { w: lw + ow };
    },
    // a photo (an ImageBitmap) made ready for pr.dots: cropped to fill w x h around o.focus (0..1, default upper middle),
    // in grey with a little contrast, optionally lit from the top left
    photo(img, w, h, o = {}) {
      return pr.art(w, h, (g, w, h) => {
        if (!img) return;
        const s = Math.max(w / img.width, h / img.height), dw = img.width * s, dh = img.height * s;
        const fx = o.focusX == null ? 0.5 : o.focusX, fy = o.focusY == null ? 0.35 : o.focusY;
        const dx = Math.min(0, Math.max(w - dw, w / 2 - dw * fx)), dy = Math.min(0, Math.max(h - dh, h / 2 - dh * fy));
        g.filter = `grayscale(1) contrast(${o.contrast || 1.3}) brightness(${o.brightness || 1.05})`;
        g.drawImage(img, dx, dy, dw, dh); g.filter = "none";
        if (o.shade !== false) pr.shade(g.canvas, o.shade || 0.35);
        // the edges fade out, so a plain wall behind the subject doesn't print as a solid box
        if (o.fade !== false) { g.globalCompositeOperation = "destination-in"; const r = Math.max(w, h); const gr = g.createRadialGradient(w * fx, h * 0.42, r * 0.22, w * fx, h * 0.5, r * 0.62); gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.globalCompositeOperation = "source-over"; }
      });
    },
    // out: the wipe that takes an overlay off at the end (right to left), 0 = gone
    out: (t, dur, d = WIPE) => 1 - pressEase(step(t, dur - d - 0.05, d)),

    // THE SUBSCRIBE BUG: top right, under the cards' slug row, so it clears the strip, name supers and cards.
    // The F stamps in, a paper SUBSCRIBE panel sweeps out beside it, the F tumbles over to a bell that rings twice,
    // and at o.out (default 4.15 s) the panel folds back into the tile and the tile drops away (gone 0.75 s later).
    subscribe(ctx, t, o = {}) {
      const R = 1824, Y = o.y || 150, TH = 76, SUBH = 34, OUT = o.out == null ? 4.15 : o.out, word = String(o.word || "SUBSCRIBE").toUpperCase(), line = String(o.line == null ? "THE FOUNDING PRESS" : o.line).toUpperCase();
      ctx.save(); ctx.font = pr.sans(800, 40); if ("letterSpacing" in ctx) ctx.letterSpacing = "2px"; const ww = ctx.measureText(word).width;
      ctx.font = pr.mono(700, 17); const lwid = line ? ctx.measureText(line).width : 0; ctx.restore();
      const PW = Math.round(Math.max(ww, lwid) + 84), X = R - PW - TH, PX = X + TH;
      const o2 = smooth(step(t, OUT, 0.45));
      if (o2 < 1) {
        ctx.save(); ctx.beginPath(); ctx.rect(PX, Y - 10, PW * (1 - o2) + 2, TH + SUBH + 20); ctx.clip();
        pr.sweep(ctx, t, PX, Y, PW, TH, 0.18, () => {
          ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 24; ctx.fillStyle = P.paper; ctx.fillRect(PX, Y, PW - 8, TH); ctx.restore();
          ctx.fillStyle = P.signal; ctx.fillRect(PX + PW - 8, Y, 8, TH);
        }, { dur: 0.5 });
        pr.glint(ctx, t, PX, Y, PW - 8, TH, 2.0, 9);
        pr.rise(ctx, t, word, PX + 38, Y + TH / 2 + 15, pr.sans(800, 40), P.ink, 0.56, { clip: [PX, Y, PW, TH], tracking: "2px" });
        const u = smooth(step(t, 0.62, 0.4));
        if (line && u > 0) {
          ctx.save(); ctx.beginPath(); ctx.rect(PX, Y + TH, PW, SUBH); ctx.clip(); ctx.translate(0, -SUBH * (1 - u));
          ctx.fillStyle = P.ink; ctx.fillRect(PX, Y + TH, PW, SUBH); ctx.font = pr.mono(700, 17); if ("letterSpacing" in ctx) ctx.letterSpacing = "2px";
          ctx.fillStyle = P.signal; ctx.textBaseline = "middle"; ctx.fillText(line, PX + 38, Y + TH + SUBH / 2 + 1); ctx.restore();
        }
        ctx.restore();
        if (o2 > 0) { ctx.fillStyle = P.signal; ctx.fillRect(PX + PW * (1 - o2), Y, 60 * Math.min(1, o2 * 5) * (1 - o2), TH + (line ? SUBH : 0)); }
      }
      const s = step(t, 0, 0.4), drop = step(t, OUT + 0.4, 0.3);
      if (s <= 0 || drop >= 1) return;
      const k = lerp(1.45, 1, overshoot(s, 2.2)) * (1 - 0.9 * Math.pow(drop, 3)), fp = step(t, 0.95, 0.45);
      let sy = 1;
      if (fp > 0 && fp < 0.5) sy = Math.cos((Math.PI * Math.pow(fp * 2, 3)) / 2); else if (fp >= 0.5 && fp < 1) sy = overshoot((fp - 0.5) * 2, 1.9);
      ctx.save(); ctx.translate(X + TH / 2, Y + TH / 2); ctx.scale(k, k * Math.max(0.001, sy)); ctx.translate(-TH / 2, -TH / 2);
      if (fp < 0.5) pr.mark(ctx, 0, 0, TH);
      else {
        pr.bite(ctx, 0, 0, TH, TH, P.signal, Math.round(TH * 0.14));
        const ring = (q) => (q > 0 && q < 1.1 ? 0.42 * Math.sin(q * 15) * Math.exp(-q * 3.2) : 0);
        pr.bell(ctx, TH / 2 + 2, TH / 2 + 3, 1.45, ring(t - 1.45) + ring(t - 3.0));
      }
      if (sy < 1 && fp < 0.5) { ctx.fillStyle = `rgba(0,0,0,${0.45 * (1 - sy)})`; ctx.fillRect(0, 0, TH, TH); }
      ctx.restore();
    },
    // a bell (ink) centred at cx, cy, k times its 24 px size, swung by ang radians from its top; ring marks when it swings hard
    bell(ctx, cx, cy, k = 1, ang = 0, color = P.ink) {
      ctx.save(); ctx.translate(cx, cy - 12 * k); ctx.rotate(ang); ctx.translate(0, 12 * k); ctx.scale(k, k); ctx.fillStyle = color;
      ctx.fillRect(-1.6, -14.5, 3.2, 3.5);
      ctx.beginPath(); ctx.moveTo(-10.5, 6); ctx.lineTo(-8.5, -1.5); ctx.quadraticCurveTo(-8.5, -11.5, 0, -11.8); ctx.quadraticCurveTo(8.5, -11.5, 8.5, -1.5); ctx.lineTo(10.5, 6); ctx.closePath(); ctx.fill();
      ctx.fillRect(-12, 5.5, 24, 3.4);
      ctx.beginPath(); ctx.arc(Math.sin(-ang) * 3, 11.6, 3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      const a = Math.min(1, Math.abs(ang) / 0.3);
      if (a > 0.35) {
        ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = 2.2 * k; ctx.globalAlpha = a; ctx.lineCap = "round"; const right = ang > 0;
        for (const r of [15, 20]) { ctx.beginPath(); ctx.arc(cx, cy - 2 * k, r * k, right ? -0.55 : Math.PI - 0.15, right ? 0.15 : Math.PI + 0.55); ctx.stroke(); }
        ctx.restore();
      }
    },
    // THE LOWER THIRD (from the package): label row (logo + wordmark, or a tag), paper name bar with a signal edge, ink role bar.
    // Motion: the F stamps in, panels are uncovered behind a sweeping orange slab, the name rises word by word, the role bar drops out from under it.
    lowerThird(ctx, t, o = {}) {
      // under the News Desk strip: the name sits just above the strip's label row, without a row of its own
      if (FORCE.under && !o.above) { ctx.save(); ctx.translate(0, -204); try { return pr.lowerThird(ctx, t, { ...o, noRow: true, above: true }); } finally { ctx.restore(); } }
      const x = o.x == null ? 96 : o.x, at = o.at || 0, noRow = !!o.noRow;
      const nameF = pr.sans(800, 54), roleF = pr.sans(500, 28);
      ctx.save(); ctx.font = nameF; const nw = ctx.measureText(String(o.name || "")).width; ctx.font = roleF;
      const extra = o.place ? 60 + String(o.place).length * 15 : 0;
      const w = Math.max(620, nw + 100, ctx.measureText(String(o.role || "")).width + 80 + extra); ctx.restore();
      // THE EXIT (o.out = when it starts, 0.7s): the role bar tucks back up under the name, the name bar snaps back
      // into its orange edge (leaning out a touch first), then the edge folds shut and the plate is gone
      const e = o.out != null ? clamp((t - o.out) / 0.7) : 0;
      if (e >= 1) return { w };
      const eR = smooth(clamp(e / 0.35)), eN = backIn(clamp((e - 0.2) / 0.5)), eE = smooth(clamp((e - 0.62) / 0.38));
      // never faded (a fade over the green screen keys green): the label row folds back into the F, then the F goes
      if (!noRow) { const eL = backIn(clamp(e / 0.45)); ctx.save(); ctx.beginPath(); ctx.rect(x, 846 + 22 * eE, 44 + 1000 * (1 - eL), 44 * (1 - eE)); ctx.clip(); pr.labelRow(ctx, t, x, 846, o.tag ? String(o.tag).toUpperCase() : "THE FOUNDING PRESS", { at, mono: !!o.tag, loop: o.loop, words: o.words }); ctx.restore(); }
      const bAt = at + (noRow ? 0 : 0.14);
      // the role bar drops out from under the name bar (and tucks back in on the way out)
      const d = smooth(step(t, bAt + 0.42, 0.5)) * (1 - eR);
      if (d > 0) {
        ctx.save(); ctx.beginPath(); ctx.rect(x, 978, w, 48); ctx.clip(); ctx.translate(0, -48 * (1 - d));
        ctx.fillStyle = P.ink; ctx.fillRect(x, 978, w, 48);
        ctx.font = roleF; if ("letterSpacing" in ctx) ctx.letterSpacing = "-0.3px"; ctx.fillStyle = P.onInk; ctx.textBaseline = "alphabetic"; ctx.fillText(String(o.role || ""), x + 40, 1011);
        if (o.place) { const rw = ctx.measureText(String(o.role || "")).width; ctx.fillStyle = P.signal; ctx.fillRect(x + 40 + rw + 18, 999, 7, 7); ctx.font = pr.mono(700, 20); if ("letterSpacing" in ctx) ctx.letterSpacing = "2px"; ctx.fillText(String(o.place).toUpperCase(), x + 40 + rw + 36, 1010); }
        ctx.restore();
      }
      // the name bar: in through the sweep; out by retracting into its edge, the edge folding shut
      ctx.save(); ctx.beginPath(); ctx.rect(x, 890 + 44 * eE, 10 + (w - 10) * (1 - eN), 88 * (1 - eE)); ctx.clip();
      pr.sweep(ctx, t, x, 890, w, 88, bAt, () => {
        ctx.fillStyle = P.paper; ctx.fillRect(x + 10, 890, w - 10, 88); ctx.fillStyle = P.signal; ctx.fillRect(x, 890, 10, 88);
      });
      // WHILE IT HOLDS: a light passes over the name every few seconds, and a paper tick runs down the orange edge
      const held = bAt + 1.3;
      if (o.loop !== "" && !e) { pr.glint(ctx, t, x + 10, 890, w - 10, 88, held, 4.5); }
      if (t > held && !e) { const ph = ((t - held) % 3.2) / 0.9; if (ph < 1) { const yy = 890 + (88 + 26) * smooth(ph) - 26; ctx.fillStyle = P.paper; ctx.fillRect(x + 2, yy, 6, 26); } }
      pr.rise(ctx, t, String(o.name || ""), x + 40, 952, nameF, P.ink, bAt + 0.22, { clip: [x, 890, w, 88], tracking: "-1px" });
      ctx.restore();
      return { w };
    },
    // THE LOCATOR: where the story is, top left under the logo row
    locator(ctx, t, o = {}) {
      const x = 96, y = 140, at = o.at || 0, place = String(o.place || "").toUpperCase(), detail = String(o.detail || "").toUpperCase();
      ctx.save(); ctx.font = pr.sans(800, 30); if ("letterSpacing" in ctx) ctx.letterSpacing = "2px"; const pw = ctx.measureText(place).width;
      ctx.font = pr.mono(500, 19); if ("letterSpacing" in ctx) ctx.letterSpacing = "1.5px"; const dw = detail ? ctx.measureText(detail).width + 40 : 0; ctx.restore();
      // THE EXIT (o.out, 0.7s): everything folds back into the square, which gives a last beat, spins a quarter turn and pops out
      const e = o.out != null ? clamp((t - o.out) / 0.7) : 0;
      if (e >= 1) return { w: pw + 70 + dw };
      const eP = backIn(clamp(e / 0.55)), eS = clamp((e - 0.5) / 0.5);
      const full = pw + 70 + dw, keep = 50;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, eS > 0 ? 0 : keep + (full - keep) * (1 - eP), 56); ctx.clip();
      pr.sweep(ctx, t, x, y, pw + 70, 56, at, () => pr.bite(ctx, x, y, pw + 70, 56, P.ink, 12));
      pr.rise(ctx, t, place, x + 56, y + 40, pr.sans(800, 30), P.paper, at + 0.25, { clip: [x, y, pw + 70, 56], tracking: "2px" });
      if (detail) {
        pr.sweep(ctx, t, x + pw + 70, y, dw, 56, at + 0.4, () => { ctx.fillStyle = P.paper; ctx.fillRect(x + pw + 70, y, dw, 56); });
        pr.rise(ctx, t, detail, x + pw + 90, y + 36, pr.mono(500, 19), P.onPaper, at + 0.6, { clip: [x + pw + 70, y, dw, 56], tracking: "1.5px" });
      }
      ctx.restore();
      if (eS > 0) { ctx.save(); ctx.translate(x + 25, y + 28); ctx.scale(1 - smooth(eS), 1 - smooth(eS)); pr.bite(ctx, -25, -28, 50, 56, P.ink, 12); ctx.restore(); }
      const sq = popIn(step(t, at + 0.3, 0.4));
      // while it holds, the square beats like an on-air light; on the way out, one last beat, then a quarter turn and gone
      const beat = t > at + 1.2 && !e ? 1 + 0.22 * Math.max(0, Math.sin((((t - at - 1.2) % 2) / 2) * Math.PI * 2)) : 1;
      const out = e > 0 ? (eS > 0 ? 1 - popIn(eS) * 0 - smooth(eS) : 1 + 0.25 * Math.sin(Math.PI * clamp(e / 0.5))) : 1;
      if (sq > 0 && out > 0) { ctx.save(); ctx.translate(x + 32, y + 28); ctx.rotate((Math.PI / 2) * smooth(eS)); ctx.scale(sq * beat * out, sq * beat * out); ctx.fillStyle = P.signal; ctx.fillRect(-10, -10, 20, 20); ctx.restore(); }
      return { w: pw + 70 + dw };
    },

    // LOOPS while a graphic holds: kind "glint" (a soft light passes across the panel), "stamp" (the F re-stamps),
    // "pulse" (a live dot breathes). period seconds between, from "from" (when the build is done).
    glint(ctx, t, x, y, w, h, from, period = 5, dark = false) {
      if (t < from) return; const ph = ((t - from) % period) / 0.9; if (ph > 1) return;
      const gx = x - 200 + (w + 400) * smooth(ph);
      // on light paper a soft shade passes (a glint can't brighten white); on dark panels, light
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.globalCompositeOperation = dark ? "lighter" : "multiply";
      const c = dark ? "255,255,255" : "150,120,100", a = dark ? 0.2 : 0.35;
      ctx.transform(1, 0, -0.35, 1, 0, 0);
      const cx = gx + (y + h / 2) * 0.35;
      const g = ctx.createLinearGradient(cx - 140, 0, cx + 140, 0); g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(0.5, `rgba(${c},${a})`); g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g; ctx.fillRect(cx - 160, y, 320, h); ctx.restore();
    },
    restamp(t, from, period = 6) { if (t < from) return 1; const ph = ((t - from) % period); return ph < 0.4 ? lerp(1.25, 1, overshoot(ph / 0.4, 2.2)) : 1; },
    pulse(ctx, t, cx, cy, r, color, from) {
      if (t < from) return; const ph = ((t - from) % 1.6) / 1.6;
      ctx.save(); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.5 * (1 - ph); ctx.beginPath(); ctx.arc(cx, cy, r * (1 + 1.6 * smooth(ph)), 0, Math.PI * 2); ctx.fill(); ctx.restore();
    },
    // MOTION PIECES for the package
    // sweep: a panel is uncovered behind an orange slab that sweeps across it (soft start, soft stop)
    sweep(ctx, t, x, y, w, h, at, drawPanel, o = {}) {
      const dur = o.dur || 0.55, raw = step(t, at, dur);
      if (raw <= 0) return;
      const p = smooth(raw), edge = x + w * p;
      // the panel behind, and an orange band riding its leading edge that narrows away as it lands
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w * p, h); ctx.clip(); drawPanel(); ctx.restore();
      const band = Math.min(90, w * 0.3) * (1 - p);
      if (band > 0.5) { ctx.save(); ctx.fillStyle = o.slab || P.signal; ctx.fillRect(edge, y, Math.min(band, x + w - edge + band), h); ctx.restore(); }
    },
    // rise: words come up from under a line, a few frames apart, with a little overshoot
    rise(ctx, t, text, x, baseline, font, color, at, o = {}) {
      const ws = String(text || "").split(/\s+/).filter(Boolean); if (!ws.length) return;
      ctx.save();
      if (o.clip) { ctx.beginPath(); ctx.rect(o.clip[0], o.clip[1], o.clip[2], o.clip[3]); ctx.clip(); }
      ctx.font = font; if ("letterSpacing" in ctx) ctx.letterSpacing = o.tracking || "0px"; ctx.fillStyle = color; ctx.textBaseline = "alphabetic";
      const size = parseFloat(String(font).split(" ")[1]) || 40, sp = ctx.measureText(" ").width;
      let cx = x;
      ws.forEach((w, i) => {
        const p = step(t, at + i * (o.stagger || 0.045), o.dur || 0.5);
        const ww = ctx.measureText(w).width;
        if (p > 0) ctx.fillText(w, cx, baseline + size * 1.1 * (1 - overshoot(p)));
        cx += ww + sp;
      });
      ctx.restore();
    },
    // CYCLE: the label cell keeps changing its word while the graphic holds (like a network bug).
    // The old word slides out to the left letter by letter, the new one slides in from the right; colours alternate.
    cycleText(ctx, t, words, x, y, w, h, base, from, o = {}) {
      const hold = o.hold || 1.9, tr = o.tr || 0.55, n = words.length, per = hold + tr;
      const font = o.font, tracking = o.tracking || "3px", cols = o.colors || [P.paper, P.signal];
      const k = t < from ? 0 : Math.floor((t - from) / per), ph = t < from ? 0 : (t - from) - k * per;
      const cur = k % n, nxt = (k + 1) % n, q = ph < hold ? 0 : (ph - hold) / tr;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.font = font; if ("letterSpacing" in ctx) ctx.letterSpacing = tracking; ctx.textBaseline = "alphabetic";
      // out: the old word slides left and fades (first ~half); in: the new word follows from the right, letter by letter
      const draw = (word, col, dir, p) => {
        const chars = [...word], L = chars.length, ww = ctx.measureText(word).width; let cx = o.center ? x + (w - ww) / 2 : x + 18;
        chars.forEach((c, i) => {
          const st = Math.min(1, Math.max(0, (p - i * (0.35 / Math.max(L, 1))) / 0.65)), e = smooth(st);
          const dx = dir < 0 ? -40 * e : 48 * (1 - e), a = dir < 0 ? 1 - Math.min(1, e * 1.6) : Math.min(1, e * 1.4);
          if (a > 0.01) { ctx.globalAlpha = a; ctx.fillStyle = col; ctx.fillText(c, cx + dx, base); }
          cx += ctx.measureText(c).width;
        });
        ctx.globalAlpha = 1;
      };
      if (q <= 0) draw(words[cur], cols[cur % cols.length], 1, 1);
      else { draw(words[cur], cols[cur % cols.length], -1, Math.min(1, q / 0.55)); if (q > 0.3) draw(words[nxt], cols[nxt % cols.length], 1, (q - 0.3) / 0.7); }
      ctx.restore();
    },
    // the label row: the F stamps in, then the wordmark (or a tag) panel is swept in beside it
    labelRow(ctx, t, x, y, label, o = {}) {
      const at = o.at || 0, s = step(t, at, 0.4);
      if (s > 0) { const k = lerp(1.45, 1, overshoot(s, 2.2)) * (o.loop === "stamp" ? pr.restamp(t, at + 1.6) : 1); ctx.save(); ctx.translate(x + 22, y + 22); ctx.scale(k, k); pr.mark(ctx, -22, -22, 44); ctx.restore(); }
      ctx.save(); ctx.font = o.mono ? pr.mono(700, 19) : pr.sans(700, 19); if ("letterSpacing" in ctx) ctx.letterSpacing = o.mono ? "2px" : "3px";
      const words = o.loop === "cycle" ? [label, ...(o.words || [])].filter(Boolean).map((w) => String(w).toUpperCase()) : null;
      const lw = (words ? Math.max(...words.map((w) => ctx.measureText(w).width)) : ctx.measureText(label).width) + 36; ctx.restore();
      pr.sweep(ctx, t, x + 44, y, lw, 44, at + 0.12, () => { ctx.fillStyle = P.ink; ctx.fillRect(x + 44, y, lw, 44); }, { dur: 0.45 });
      if (words && words.length > 1 && t > at + 1.2) { pr.cycleText(ctx, t, words, x + 44, y, lw, 44, y + 30, at + 1.2, { font: o.mono ? pr.mono(700, 19) : pr.sans(700, 19), tracking: o.mono ? "2px" : "3px" }); return { w: 44 + lw }; }
      pr.rise(ctx, t, label, x + 62, y + 30, o.mono ? pr.mono(700, 19) : pr.sans(700, 19), o.mono ? P.signal : P.paper, at + 0.3, { clip: [x + 44, y, lw, 44], tracking: o.mono ? "2px" : "3px", stagger: 0.04 });
      return { w: 44 + lw };
    },
    // Rich text: words wrap within maxWidth; the "[...]" parts are marked: o.mark "under" (a thick signal underline behind them) or "block".
    rich(ctx, t, str, o = {}) {
      const x = o.x || 0, y = o.y || 0, size = o.size || 40, maxW = o.maxWidth || 1000, lh = o.lineHeight || 1.2, at = o.at || 0;
      const toks = []; String(str || "").replace(/\[([^\]]+)\]|([^\s\[\]]+)/g, (m, a, b, off, all) => { if (a) a.split(/\s+/).forEach((w) => toks.push({ w, hi: true })); else toks.push({ w: b, hi: false, glue: off > 0 && !/\s/.test(all[off - 1]) }); return m; });
      ctx.save(); ctx.font = pr.sans(o.weight || 800, size); if ("letterSpacing" in ctx) ctx.letterSpacing = `${-0.02 * size}px`;
      const sp = ctx.measureText(" ").width; const lines = [[]]; let cx = 0;
      toks.forEach((k) => { ctx.font = pr.sans(k.hi && o.hiWeight ? o.hiWeight : (o.weight || 800), size); const w = ctx.measureText(k.w).width; if (k.glue && lines[lines.length - 1].length) cx -= sp; else if (cx + w > maxW && lines[lines.length - 1].length) { lines.push([]); cx = 0; } lines[lines.length - 1].push({ ...k, x: cx, wd: w }); cx += w + sp; });
      lines.forEach((ln, i) => {
        const by = y + i * size * lh, pp = o.t === false ? 1 : pr.p(t, at + i * GAP, 0.45); if (pp <= 0) return;
        ctx.save(); ctx.beginPath(); ctx.rect(x - 10, by - size * 1.05, (maxW + 20) * pp, size * 1.4); ctx.clip();
        ln.forEach((k, j) => { if (!k.hi) return; const nx = ln[j + 1] && ln[j + 1].hi ? ln[j + 1].x : k.x + k.wd; const mp = pr.p(t, at + i * GAP + 0.25, 0.35);
          ctx.fillStyle = o.hiColor || P.signal; if (o.mark === "block") pr.bite(ctx, x + k.x - 6, by - size * 0.84, (nx - k.x + 12) * mp, size, ctx.fillStyle, size * 0.12); else ctx.fillRect(x + k.x, by - size * 0.32, (nx - k.x) * mp, size * 0.34); });
        ln.forEach((k) => { ctx.font = pr.sans(k.hi && o.hiWeight ? o.hiWeight : (o.weight || 800), size); ctx.fillStyle = k.hi ? (o.hiText || o.color || P.ink) : (o.color || P.ink); ctx.textBaseline = "alphabetic"; ctx.fillText(k.w, x + k.x, by); });
        ctx.restore();
      });
      ctx.restore(); return { bottom: y + (lines.length - 1) * size * lh + size * 0.3, lines: lines.length };
    },
    // THE HEADLINE STRIP (from the package): label row (logo, wordmark, topic), paper bar with a signal edge, optional second line,
    // optional LATEST ticker. o.breaking turns the bar Breaking orange. Motion: the F stamps in, the row and the bar are uncovered
    // behind a sweeping slab, the headline rises word by word, the second line and the ticker follow.
    // While a strip is up, the source line moves into the label row's right end. Never with a lower third.
    strip(ctx, t, o = {}) {
      S.strip = true;
      const L = 96, R = o.right || 1824, at = o.at || 0, br = !!o.breaking, second = o.second, barH = second ? 156 : 112, barY = 986 - barH, rowY = barY - 44;
      const row = pr.labelRow(ctx, t, L, rowY, "THE FOUNDING PRESS", { at, loop: o.loop, words: o.words });
      // the topic tag, swept in after the wordmark
      const topic = String(br ? "BREAKING NEWS" : (o.topic || "POLITICS")).toUpperCase();
      ctx.save(); ctx.font = br ? pr.sans(800, 20) : pr.mono(700, 19); if ("letterSpacing" in ctx) ctx.letterSpacing = "2px"; const tw = ctx.measureText(topic).width + 38; ctx.restore();
      const tx = L + row.w + 1;
      pr.sweep(ctx, t, tx, rowY, tw, 44, at + 0.24, () => { ctx.fillStyle = br ? P.breaking : P.ink; ctx.fillRect(tx, rowY, tw, 44); }, { dur: 0.4, slab: br ? P.paper : P.signal });
      if (o.loop === "pulse") pr.pulse(ctx, t, tx + tw + 18, rowY + 22, 6, br ? P.breaking : P.signal, at + 0.8);
      pr.rise(ctx, t, topic, tx + 19, rowY + 30, br ? pr.sans(800, 20) : pr.mono(700, 19), br ? P.paper : P.signal, at + 0.42, { clip: [tx, rowY, tw, 44], tracking: "2px" });
      // the bar
      const bAt = at + 0.2;
      pr.sweep(ctx, t, L, barY, R - L, barH, bAt, () => {
        ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 30; ctx.fillStyle = br ? P.breaking : P.paper; ctx.fillRect(L + 10, barY, R - L - 10, barH); ctx.restore();
        ctx.fillStyle = br ? P.ink : P.signal; ctx.fillRect(L, barY, 10, barH);
      }, { dur: 0.7, lag: 0.12, slab: br ? P.ink : P.signal });
      if (o.loop === "glint") pr.glint(ctx, t, L + 10, barY, R - L - 10, barH, bAt + 1.6, 5);
      const hsz = kit.fit(ctx, o.headline || "", R - L - 380, 62, 800, 40);
      // A HEADLINE CHANGE on a strip that is already up (o.change: { from, fromSecond, at }): the bar, the label row,
      // the topic and the ticker stay; an orange slab wipes the old words off left to right, and the new headline
      // rises word by word behind it. The text area ends before the place/date flip, which keeps running.
      let hAt = bAt + 0.4;
      const ch = o.change;
      if (ch && ch.from) {
        const tx0 = L + 10, tx1 = R - 300, p = smooth(step(t, ch.at, 0.5)), edge = tx0 + (tx1 - tx0) * p;
        const osz = kit.fit(ctx, ch.from, R - L - 380, 62, 800, 40), oldSecond = ch.fromSecond || "";
        if (p < 1) {
          // set word by word exactly as the clip before drew it (the cut frames must match to the pixel)
          const clip = [edge, barY, tx1 - edge, barH];
          pr.rise(ctx, t, String(ch.from), L + 46, barY + (oldSecond ? 78 : 76), pr.sans(800, osz), br ? P.paper : P.ink, -100, { clip, tracking: `${-0.02 * osz}px`, stagger: 0.05 });
          if (oldSecond) pr.rise(ctx, t, String(oldSecond), L + 46, barY + 128, pr.sans(500, 32), br ? P.paper : P.onPaper, -100, { clip, tracking: "-0.3px", stagger: 0.03 });
        }
        const band = 90 * (1 - p);
        if (p > 0 && band > 0.5) { ctx.save(); ctx.fillStyle = br ? P.ink : P.signal; ctx.fillRect(edge, barY, Math.min(band, tx1 - edge + band), barH); ctx.restore(); }
        hAt = ch.at + 0.22;
      }
      pr.rise(ctx, t, String(o.headline || ""), L + 46, barY + (second ? 78 : 76), pr.sans(800, hsz), br ? P.paper : P.ink, hAt, { clip: [L, barY, ch && ch.from ? R - 300 - L : R - L, barH], tracking: `${-0.02 * hsz}px`, stagger: 0.05 });
      if (second) pr.rise(ctx, t, String(second), L + 46, barY + 128, pr.sans(500, 32), br ? P.paper : P.onPaper, hAt + 0.35, { clip: [L, barY, ch && ch.from ? R - 300 - L : R - L, barH], tracking: "-0.3px", stagger: 0.03 });
      if (o.flip && o.flip.length > 1 && t > bAt + 1.4) {
        const fw = 260; pr.cycleText(ctx, t, o.flip.map((w) => String(w).toUpperCase()), R - 32 - fw, barY + barH / 2 - 20, fw, 40, barY + barH / 2 + 7, bAt + 1.4, { font: pr.mono(700, 18), tracking: "1.5px", colors: br ? [P.paper, P.ink] : [P.stamp, P.signal], hold: 2.6 });
      } else if (o.flip && o.flip.length) pr.rise(ctx, t, String(o.flip[0]).toUpperCase(), R - 32 - 260 + 18, barY + barH / 2 + 7, pr.mono(700, 18), br ? P.paper : P.stamp, bAt + 0.9, { clip: [L, barY, R - L, barH], tracking: "1.5px" });
      if (o.stamp && !o.flip) pr.rise(ctx, t, String(o.stamp).toUpperCase(), R - 32 - 120, barY + barH / 2 + 6, pr.mono(500, 18), br ? P.paper : P.stamp, bAt + 0.9, { clip: [L, barY, R - L, barH], tracking: "1.5px" });
      // the ticker slides up from under the bar
      if (o.ticker && o.ticker.length) {
        const u = smooth(step(t, bAt + 0.85, 0.5));
        if (u > 0) {
          ctx.save(); ctx.beginPath(); ctx.rect(L, 986, R - L, 40); ctx.clip(); ctx.translate(0, 40 * (1 - u));
          ctx.fillStyle = "rgba(11,11,12,0.92)"; ctx.fillRect(L, 986, R - L, 40);
          ctx.fillStyle = "#1A1A1D"; ctx.fillRect(L, 986, 140, 40);
          ctx.font = pr.mono(700, 19); if ("letterSpacing" in ctx) ctx.letterSpacing = "2px"; ctx.fillStyle = P.signal; ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillText("LATEST", L + 18, 1007);
          ctx.beginPath(); ctx.rect(L + 141, 986, R - L - 141, 40); ctx.clip();
          ctx.font = pr.mono(500, 19); if ("letterSpacing" in ctx) ctx.letterSpacing = "0px"; // one pass of the items is cw wide; it scrolls by that, so a strip held for minutes never runs empty
          const cw = o.ticker.reduce((a, it) => a + ctx.measureText(String(it)).width + 66, 0) || 1;
          let x = L + 160 - (Math.max(0, t - bAt - 1.2) * 90) % cw;
          for (let k = 0; k < Math.ceil((R - L) / cw) + 2; k++) for (const it of o.ticker) { ctx.fillStyle = P.onInk; ctx.fillText(String(it), x, 1007); x += ctx.measureText(String(it)).width + 26; ctx.fillStyle = P.signal; ctx.fillRect(x, 1003, 7, 7); x += 33; }
          ctx.restore();
        }
      }
      return { top: rowY };
    },
    // 05 SLUG AND CROP MARKS, the logo row and the right edge: drawn by kit.finish on every press frame
    finish(ctx, t, o = {}) {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      // crop marks
      ctx.strokeStyle = "rgba(245,243,238,0.32)"; ctx.lineWidth = 2; ctx.beginPath();
      for (const [cx, cy, sx, sy] of [[96, 54, -1, -1], [1824, 54, 1, -1], [96, 1026, -1, 1], [1824, 1026, 1, 1]]) {
        ctx.moveTo(cx + sx * 10, cy + sy * 0); ctx.lineTo(cx + sx * 38, cy); ctx.moveTo(cx, cy + sy * 12); ctx.lineTo(cx, cy + sy * 40);
      }
      ctx.stroke();
      // logo row
      // the logo keeps moving while the graphic holds: the wordmark cycles to the desk and back (letters sliding),
      // and the F re-stamps each time the word changes
      const tt = S.t || 0, desk = String(S.code || "").replace(/[^A-Za-z].*$/, "").toUpperCase();
      const words = ["THE FOUNDING PRESS", ...(desk ? [`${desk} DESK`] : [])];
      { const k = words.length > 1 ? pr.restamp(tt, 1.2 + 2.4 - 0.1, 3.0) : pr.restamp(tt, 2.2, 7); ctx.save(); ctx.translate(118, 86); ctx.scale(k, k); pr.mark(ctx, -22, -22, 44); ctx.restore(); }
      if (words.length > 1) pr.cycleText(ctx, tt, words, 136, 66, 420, 44, 94, 1.2, { font: pr.sans(700, 19), tracking: "3px", colors: [P.paper, P.signal], hold: 2.4, tr: 0.6 });
      else { ctx.font = pr.sans(700, 19); if ("letterSpacing" in ctx) ctx.letterSpacing = "3px"; ctx.fillStyle = P.paper; ctx.textBaseline = "middle"; ctx.fillText("THE FOUNDING PRESS", 154, 87); }
      ctx.textBaseline = "middle";
      // slug and registration target
      const date = (S.date || new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })).toUpperCase();
      const doy = Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 864e5), slug = `${S.code ? (/\d/.test(S.code) ? S.code : `${S.code}-${String(doy).padStart(3, "0")}`) : `FP-${String(doy).padStart(3, "0")}`} · ${String(S.slug).toUpperCase()} · ${date}`;
      ctx.font = pr.mono(500, 19); if ("letterSpacing" in ctx) ctx.letterSpacing = "1.5px"; ctx.fillStyle = P.label; ctx.textAlign = "right"; ctx.fillText(slug, 1784, 87);
      // the registration target turns slowly
      { const a = (S.t || 0) * 0.6; ctx.save(); ctx.translate(1810, 87); ctx.rotate(a); ctx.strokeStyle = P.label; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.moveTo(-14, 0); ctx.lineTo(14, 0); ctx.moveTo(0, -14); ctx.lineTo(0, 14); ctx.stroke(); ctx.restore(); }
      // the right edge
      ctx.fillStyle = P.signal; ctx.fillRect(W - 10, 0, 10, H);
      // source and sample marker
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.font = pr.mono(500, 19); ctx.letterSpacing = "1.5px";
      const source = FORCE.source || o.source;
      const stripBelow = S.strip || FORCE.under;
      if (source && !stripBelow) { ctx.fillStyle = P.label; ctx.fillText(`SOURCE: ${String(source).toUpperCase()}`, 96, 1000); }
      if (source && stripBelow) { o = { ...o, source }; ctx.fillStyle = P.label; ctx.textAlign = "right"; ctx.fillText(`SOURCE: ${String(o.source).toUpperCase()}`, 1824, 840); ctx.textAlign = "left"; }
      if (S.sample || o.sample) { const s = "SAMPLE DATA", w = ctx.measureText(s).width + 28; ctx.strokeStyle = "rgba(245,243,238,0.28)"; ctx.lineWidth = 1.5; ctx.strokeRect(1824 - w, 968, w, 44); ctx.fillStyle = P.onInk; ctx.fillText(s, 1824 - w + 14, 997); }
      ctx.restore();
    },
  };
  function t0(o) { return o.t == null ? 1e9 : o.t; }
  pr.state = S;
  return pr;
}

let logo = null, icons = {}, grainTile = null;
const missingIcons = new Set();
const pathCache = {};

function makeKit() {
  const kit = {
    W, H, FPS, colors: C, ease, clamp, lerp, step, rand, noise, hexA,
    // in a press-style frame every plain text is Inter Tight (500 and below → 500, 600–700 → 700, 800+ → 800)
    font: (weight = 500, size = 40) => (kit.press && kit.press.state.used ? `${weight >= 800 ? 800 : weight >= 600 ? 700 : 500} ${size}px ${SANS}` : `${weight} ${size}px ${FONT_SANS}`),
    serif: (weight = 400, size = 40) => `${weight} ${size}px ${FONT_SERIF}`,

    // the house background: near-black with a soft centre
    background(ctx) {
      const g = ctx.createRadialGradient(W * 0.42, H * 0.38, 60, W * 0.5, H * 0.5, W * 0.8);
      g.addColorStop(0, C.bg0); g.addColorStop(1, C.bg1);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    },
    // a soft pool of light (screen-blended); strength 0..1
    glow(ctx, x, y, r, color = C.red, strength = 1, squash = 0.7) {
      if (strength <= 0) return;
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = 0.65 * strength;
      ctx.translate(x, y); ctx.scale(1, squash);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, color); g.addColorStop(0.45, hexA(color, 0.45)); g.addColorStop(1, hexA(color, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    },
    vignette(ctx, amount = 0.55) {
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.75);
      g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${amount})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    },
    grain(ctx, t, amount = 1) {
      if (!grainTile) {
        const n = 172, c0 = new OffscreenCanvas(n, n), g0 = c0.getContext("2d"), img = g0.createImageData(n, n);
        let seed = 1234567;
        for (let i = 0; i < img.data.length; i += 4) {
          seed = (seed * 1103515245 + 12345) & 0x7fffffff;
          const u = (seed & 0xffff) / 0xffff, v = Math.round(255 * clamp(0.5 + (u - 0.5) * 1.6));
          img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
        }
        g0.putImageData(img, 0, 0);
        grainTile = new OffscreenCanvas(258, 258);
        grainTile.getContext("2d").drawImage(c0, 0, 0, 258, 258);
      }
      const f = Math.floor(t * FPS), ox = (f * 73) % 258, oy = (f * 151) % 258;
      ctx.save();
      ctx.globalCompositeOperation = "overlay"; ctx.globalAlpha = 0.32 * amount;
      ctx.translate(-ox, -oy);
      ctx.fillStyle = ctx.createPattern(grainTile, "repeat");
      ctx.fillRect(0, 0, W + 258, H + 258);
      ctx.restore();
    },
    // the Founding Press quill, bottom-right, as on every animation
    mark(ctx, light) {
      if (!logo) return;
      const h = 76, w = (logo.width / logo.height) * h;
      // on a light background the mark is drawn in dark ink
      let img = logo;
      if (light) { if (!darkLogo) { darkLogo = new OffscreenCanvas(logo.width, logo.height); const g = darkLogo.getContext("2d"); g.drawImage(logo, 0, 0); g.globalCompositeOperation = "source-in"; g.fillStyle = "#1b1d2e"; g.fillRect(0, 0, logo.width, logo.height); } img = darkLogo; }
      ctx.save(); ctx.globalAlpha = light ? 0.7 : 0.85; ctx.drawImage(img, W - 96 - w, H - 64 - h, w, h); ctx.restore();
    },
    // "Source: …" in the house position
    source(ctx, t, text0, x = 120, light = false) {
      // never our working references: no transcript, timecodes or speaker labels
      const text = String(text0 || "").replace(/\([^)]*\d{1,2}:\d{2}[^)]*\)/g, "").replace(/\d{1,2}:\d{2}(:\d{2})*(\s*[-–]\s*\d{1,2}:\d{2}(:\d{2})*)?/g, "")
        .replace(/\b(speaker|anchor|reporter|host|guest)\s*\d+\b/gi, "").replace(/\b(interview )?transcript\b/gi, "").replace(/,?\s*as (cited|reported|quoted) in the (script|transcript)/gi, "")
        .replace(/\b(the )?script\b;?/gi, "").replace(/\s*(and|,|;)\s*(?=(and|,|;|$))/gi, "").replace(/\s+/g, " ").replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, "").trim();
      if (!text) return;
      ctx.save(); ctx.globalAlpha = ease.out(step(t, 1.0, 0.6));
      ctx.font = kit.font(400, 28); ctx.fillStyle = light ? "rgba(27,29,46,0.62)" : C.faint; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
      ctx.fillText(`Source: ${text}`, x, H - 80);
      ctx.restore();
    },

    // Text that wraps inside maxWidth. Returns { width, height, lines }.
    text(ctx, str, o = {}) {
      const { x = 0, y = 0, size = 48, weight = 500, color = C.white, align = "left", maxWidth = 1600, lineHeight = 1.18, serif = false, alpha = 1, maxLines = 6, tracking = 0, upper = false, baseline = "top" } = o;
      let s = String(str == null ? "" : str); if (upper) s = s.toUpperCase();
      ctx.save();
      if ("letterSpacing" in ctx) ctx.letterSpacing = `${tracking}px`;
      ctx.fillStyle = color; ctx.globalAlpha *= alpha; ctx.textAlign = align; ctx.textBaseline = baseline;
      // never drop words: text that needs more than maxLines is set smaller until it fits
      let sz = size, lines;
      for (;;) {
        ctx.font = serif ? kit.serif(weight, sz) : kit.font(weight, sz);
        lines = kit.wrap(ctx, s, maxWidth);
        if (lines.length <= maxLines || sz <= Math.max(16, size * 0.55)) break;
        sz = Math.max(Math.max(16, size * 0.55), sz * 0.92);
      }
      let width = 0;
      lines.forEach((l, i) => { ctx.fillText(l, x, y + i * sz * lineHeight); width = Math.max(width, ctx.measureText(l).width); });
      ctx.restore();
      return { width, height: lines.length * sz * lineHeight, lines, size: sz };
    },
    wrap(ctx, str, maxWidth) {
      const out = []; let line = "";
      String(str || "").split(/\s+/).filter(Boolean).forEach((w) => {
        const next = line ? `${line} ${w}` : w;
        if (ctx.measureText(next).width > maxWidth && line) { out.push(line); line = w; } else line = next;
      });
      if (line) out.push(line);
      return out;
    },
    // the largest size (down to min) at which str fits on one line in maxWidth
    fit(ctx, str, maxWidth, size = 120, weight = 600, min = 24, serif = false) {
      ctx.save();
      let s = size;
      for (; s > min; s -= 2) { ctx.font = serif ? kit.serif(weight, s) : kit.font(weight, s); if (ctx.measureText(String(str)).width <= maxWidth) break; }
      ctx.restore();
      return s;
    },
    // small red letter-spaced label above a headline
    kicker(ctx, str, x, y, o = {}) {
      return kit.text(ctx, str, { x, y, size: o.size || 28, weight: 600, color: o.color || C.red, upper: true, tracking: 4, alpha: o.alpha == null ? 1 : o.alpha, align: o.align || "left" });
    },
    num(v, decimals = 0, o = {}) {
      const n = Number(v) || 0;
      return `${o.prefix || ""}${n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${o.suffix || ""}`;
    },

    roundRect(ctx, x, y, w, h, r = 16) {
      r = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    },
    // a glass panel: dark translucent fill with a faint edge
    panel(ctx, x, y, w, h, o = {}) {
      ctx.save();
      ctx.globalAlpha *= o.alpha == null ? 1 : o.alpha;
      kit.roundRect(ctx, x, y, w, h, o.radius || 18);
      ctx.fillStyle = o.fill || "rgba(255,255,255,0.045)"; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = o.edge || "rgba(255,255,255,0.12)"; ctx.stroke();
      ctx.restore();
    },
    // draw a polyline up to `progress` (0..1) of its length
    path(ctx, pts, progress = 1, o = {}) {
      if (!pts || pts.length < 2) return null;
      const seg = []; let total = 0;
      for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); total += d; }
      let left = total * clamp(progress), end = pts[0];
      ctx.save();
      ctx.strokeStyle = o.color || C.white; ctx.lineWidth = o.width || 4; ctx.lineCap = "round"; ctx.lineJoin = "round";
      if (o.dash) ctx.setLineDash(o.dash);
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length && left > 0; i++) {
        const k = Math.min(1, left / seg[i - 1]);
        end = [lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)];
        ctx.lineTo(end[0], end[1]); left -= seg[i - 1];
      }
      ctx.stroke(); ctx.restore();
      return end;
    },
    arrow(ctx, x1, y1, x2, y2, o = {}) {
      const p = o.progress == null ? 1 : clamp(o.progress);
      const ex = lerp(x1, x2, p), ey = lerp(y1, y2, p);
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle = o.color || C.white; ctx.lineWidth = o.width || 5; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke();
      if (p > 0.05) {
        const a = Math.atan2(y2 - y1, x2 - x1), hs = o.head || 22;
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - hs * Math.cos(a - 0.45), ey - hs * Math.sin(a - 0.45)); ctx.lineTo(ex - hs * Math.cos(a + 0.45), ey - hs * Math.sin(a + 0.45)); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    },

    // an icon from the house set (Phosphor duotone), centred on x, y
    icon(ctx, name, x, y, size = 96, o = {}) {
      const ic = icons[name];
      if (!ic) { missingIcons.add(String(name)); return false; }
      if (!pathCache[name]) pathCache[name] = { fill: ic.fill.map((d) => new Path2D(d)), line: ic.line.map((d) => new Path2D(d)) };
      const p = pathCache[name], s = size / 256;
      ctx.save();
      ctx.translate(x - size / 2, y - size / 2); ctx.scale(s, s);
      ctx.globalAlpha *= o.alpha == null ? 1 : o.alpha;
      ctx.fillStyle = o.color || C.white;
      ctx.save(); ctx.globalAlpha *= 0.22; p.fill.forEach((d) => ctx.fill(d)); ctx.restore();
      p.line.forEach((d) => ctx.fill(d));
      ctx.restore();
      return true;
    },
    iconNames: () => Object.keys(icons),
    hasIcon: (name) => !!icons[name],
    // a call-out circle that draws itself, slightly hand-made (starts a little past the top, overlaps its start)
    ring(ctx, x, y, r, progress = 1, o = {}) {
      const p = clamp(progress); if (p <= 0) return;
      ctx.save(); ctx.strokeStyle = o.color || C.red; ctx.lineWidth = o.width || 5; ctx.lineCap = "round";
      ctx.beginPath();
      const a0 = -Math.PI / 2 - 0.35, sweep = Math.PI * 2.12 * ease.inOut(p);
      for (let k = 0; k <= 48; k++) { const a = a0 + (sweep * k) / 48, rr = r * (1 + 0.035 * Math.sin(a * 3 + 1)); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.96; if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.stroke(); ctx.restore();
    },
    stagger: (i, start = 0, gap = 0.12) => start + i * gap,

    // ---- building blocks: common explainer pieces, drawn well, so each
    // animation spends its effort on its own idea, not on re-plumbing these.

    // A curved line from one point to another (routes, flows, "goes to"), drawn to progress.
    arc(ctx, x1, y1, x2, y2, o = {}) {
      const p = clamp(o.progress == null ? 1 : o.progress); if (p <= 0) return [x1, y1];
      const lift = o.lift == null ? 0.25 : o.lift, d = Math.hypot(x2 - x1, y2 - y1);
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, nx = -(y2 - y1) / (d || 1), ny = (x2 - x1) / (d || 1);
      const cx = mx + nx * d * lift * (o.flip ? -1 : 1), cy = my + ny * d * lift * (o.flip ? -1 : 1);
      const pt = (u) => [(1 - u) * (1 - u) * x1 + 2 * (1 - u) * u * cx + u * u * x2, (1 - u) * (1 - u) * y1 + 2 * (1 - u) * u * cy + u * u * y2];
      const pts = []; for (let k = 0; k <= 48; k++) pts.push(pt((k / 48) * p));
      kit.path(ctx, pts, 1, { color: o.color || C.red, width: o.width || 4, dash: o.dash });
      const tip = pts[pts.length - 1];
      if (o.head && p > 0.1) {
        const a = Math.atan2(tip[1] - pts[pts.length - 3][1], tip[0] - pts[pts.length - 3][0]), hs = o.headSize || 18;
        ctx.save(); ctx.fillStyle = o.color || C.red; ctx.beginPath(); ctx.moveTo(tip[0], tip[1]);
        ctx.lineTo(tip[0] - hs * Math.cos(a - 0.45), tip[1] - hs * Math.sin(a - 0.45)); ctx.lineTo(tip[0] - hs * Math.cos(a + 0.45), tip[1] - hs * Math.sin(a + 0.45)); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      return tip;
    },

    // Horizontal bars that grow in turn, each with its label and a counting value.
    // items: [{ label, value, color, note }]. Returns the rows' positions.
    bars(ctx, t, o = {}) {
      const items = o.items || []; if (!items.length) return [];
      const x = o.x == null ? 160 : o.x, y = o.y == null ? 300 : o.y, w = o.w || 1400, rowH = o.rowH || 92;
      const labelW = o.labelW || 380, barW = w - labelW - 170, max = o.max || Math.max(...items.map((it) => +it.value || 0), 1);
      const start = o.start || 0, gap = o.gap == null ? 0.18 : o.gap, dur = o.dur || 0.9;
      return items.map((it, i) => {
        const p = ease.push(step(t, start + i * gap, dur)), ry = y + i * rowH, bh = Math.min(54, rowH * 0.58);
        const a = clamp(step(t, start + i * gap, 0.35));
        kit.text(ctx, it.label, { x: x + labelW - 24, y: ry + rowH / 2, size: o.labelSize || 34, weight: 600, color: C.white, align: "right", baseline: "middle", maxWidth: labelW - 30, maxLines: 2, alpha: a });
        ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = C.dim; kit.roundRect(ctx, x + labelW, ry + (rowH - bh) / 2, barW, bh, 8); ctx.fill(); ctx.restore();
        const bw = Math.max(0, barW * ((+it.value || 0) / max) * p);
        if (bw > 1) { ctx.save(); ctx.fillStyle = it.color || (i === (o.highlight == null ? -1 : o.highlight) ? C.red : C.white); kit.roundRect(ctx, x + labelW, ry + (rowH - bh) / 2, bw, bh, 8); ctx.fill(); ctx.restore(); }
        kit.text(ctx, kit.num((+it.value || 0) * p, o.decimals || 0, { prefix: o.prefix, suffix: o.suffix }), { x: x + labelW + bw + 18, y: ry + rowH / 2, size: o.valueSize || 38, weight: 700, color: it.color || C.white, baseline: "middle", alpha: a });
        if (it.note) kit.text(ctx, it.note, { x: x + labelW, y: ry + (rowH + bh) / 2 + 6, size: 22, color: C.faint, alpha: a * 0.9, maxWidth: barW });
        return { x: x + labelW, y: ry, w: bw, h: rowH };
      });
    },

    // A time axis that draws itself, with events that pop in on it.
    // events: [{ date, label, at (0..1 along the axis), start (seconds), color }]. Returns each event's x, y.
    timeline(ctx, t, o = {}) {
      const x = o.x == null ? 180 : o.x, y = o.y == null ? 560 : o.y, w = o.w || 1560, start = o.start || 0;
      const p = ease.inOut(step(t, start, o.draw || 1.0));
      kit.path(ctx, [[x, y], [x + w, y]], p, { color: C.soft, width: 3 });
      for (let k = 0; k <= 20; k++) { const tx = x + (w * k) / 20; if (tx > x + w * p) break; ctx.save(); ctx.strokeStyle = C.dim; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(tx, y - (k % 5 ? 6 : 12)); ctx.lineTo(tx, y + (k % 5 ? 6 : 12)); ctx.stroke(); ctx.restore(); }
      const evs = o.events || [];
      return evs.map((e, i) => {
        const ex = x + w * clamp(e.at == null ? (evs.length === 1 ? 0.5 : i / (evs.length - 1)) : e.at), es = e.start == null ? start + 0.6 + i * 0.5 : e.start;
        const a = ease.push(step(t, es, 0.6)), col = e.color || C.red, up = i % 2 === 0;
        if (a > 0) {
          ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(ex, y, 11 * (0.6 + 0.4 * a), 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = kit.hexA(col, 0.5); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ex, y + (up ? -16 : 16)); ctx.lineTo(ex, y + (up ? -70 : 70)); ctx.stroke(); ctx.restore();
          const ty = up ? y - 150 : y + 82;
          if (e.date) kit.text(ctx, e.date, { x: ex, y: ty, size: 28, weight: 700, color: col, align: "center", maxWidth: o.labelW || 320, alpha: a });
          kit.text(ctx, e.label || "", { x: ex, y: ty + (e.date ? 36 : 0), size: 30, weight: 500, color: C.white, align: "center", maxWidth: o.labelW || 320, maxLines: 3, alpha: a });
        }
        return { x: ex, y };
      });
    },

    // the standard finish for every frame: vignette, grain and the quill
    finish(ctx, t, o = {}) {
      // a press-style frame gets the proof chrome instead of the quill, vignette and grain
      if (kit.press.state.used) { if (!kit.press.state.overlay) kit.press.finish(ctx, t, o); return; }
      if (o.source) kit.source(ctx, t, o.source, o.sourceX, !!o.light);
      if (kit.geo && kit.geo.usedBase && kit.geo.credit) {
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.font = kit.font(400, 20); ctx.fillStyle = C.faint; ctx.textAlign = "right"; ctx.textBaseline = "alphabetic";
        ctx.fillText(kit.geo.credit, W - 200, H - 34); ctx.restore();
      }
      kit.vignette(ctx, o.vignette == null ? 0.45 : o.vignette);
      kit.grain(ctx, t, o.grain == null ? 1 : o.grain);
      kit.mark(ctx, !!o.light);
    },
  };
  kit.press = makePress(kit);
  return kit;
}

let draw = null, canvas = null, ctx = null, darkLogo = null, ALPHA = false, FORCE = {};

// kit.cue(phrase, fallback): when the narrator says these words, in seconds
// from the animation's start. The app supplies the times: from the real voice
// audio once it exists, an even-pace estimate before that. Phrases match on
// words, case and punctuation ignored; the first word's time is returned.
function makeCue(cues) {
  const list = Array.isArray(cues) ? cues.filter((c) => c && c.w) : [];
  const nw = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9$%.\s]/g, " ").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const words = list.map((c) => nw(c.w).join(" "));
  const strip = (w) => w.replace(/\.$/, "");
  const cue = (phrase, fallback = 0) => {
    const want = nw(phrase).map(strip);
    if (!want.length || !list.length) return fallback;
    for (let i = 0; i + want.length <= words.length; i++) {
      let ok = true;
      for (let k = 0; k < want.length; k++) if (strip(words[i + k]) !== want[k]) { ok = false; break; }
      if (ok) return +list[i].t || 0;
    }
    // a number written differently ("421" vs "four hundred twenty-one"): try the first word alone
    const j = words.findIndex((w) => strip(w) === want[0]);
    return j >= 0 ? +list[j].t || 0 : fallback;
  };
  cue.list = list.map((c) => ({ w: c.w, t: +c.t || 0 }));
  cue.end = list.length ? +list[list.length - 1].t || 0 : 0;
  return cue;
}

// kit.geo: the real map the app prepared for this animation (see geo.js).
// Everything is in frame pixels; the base image fills the frame.
function makeGeo(g) {
  const none = { ready: false, places: [], regions: [], land: [], base() {}, drawLand() {}, place: () => null, project: () => [W / 2, H / 2], region() {}, zoom() {}, credit: "" };
  if (!g || !g.view) return none;
  const my = (lat) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360));
  const y0 = my(g.view.north), y1 = my(g.view.south);
  const project = (lon, lat) => [((lon - g.view.west) / (g.view.east - g.view.west)) * W, ((my(lat) - y0) / (y1 - y0)) * H];
  const places = (g.places || []).filter((p) => p.x !== null).map((p) => ({ name: p.name, x: p.x, y: p.y, lat: p.lat, lon: p.lon }));
  const geo = {
    ready: true, places, credit: g.credit || "", usedBase: false,
    regions: (g.regions || []).map((r) => r.name),
    // the map itself, full frame; dim it with alpha when it should sit back
    base(ctx, o = {}) {
      if (!g.base) return;
      geo.usedBase = true;
      ctx.save(); ctx.globalAlpha *= o.alpha == null ? 1 : o.alpha; ctx.drawImage(g.base, 0, 0, W, H); ctx.restore();
    },
    project,
    place(name) {
      const n = String(name || "").toLowerCase();
      return places.find((p) => p.name.toLowerCase() === n) || places.find((p) => p.name.toLowerCase().includes(n) || n.includes(p.name.toLowerCase())) || null;
    },
    // a real outline (a state or a country), filled and/or stroked; progress draws the stroke on
    region(ctx, name, o = {}) {
      const nm = String(name || "").toLowerCase();
      const r = (g.regions || []).find((x) => x.name.toLowerCase() === nm) || (g.land || []).find((x) => x.name.toLowerCase() === nm) || (g.regions || [])[0];
      if (!r) return;
      ctx.save();
      ctx.beginPath();
      r.rings.forEach((ring) => ring.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))));
      if (o.fill) { ctx.globalAlpha *= o.fillAlpha == null ? 0.35 : o.fillAlpha; ctx.fillStyle = o.fill; ctx.fill("evenodd"); ctx.globalAlpha = 1; }
      if (o.stroke !== false) {
        const p = o.progress == null ? 1 : clamp(o.progress);
        ctx.strokeStyle = o.stroke || C.white; ctx.lineWidth = o.width || 3; ctx.lineJoin = "round";
        if (p < 1) { const len = 6000; ctx.setLineDash([len * p, len]); }
        ctx.stroke();
      }
      ctx.restore();
    },
    // every state or country in view: each one filled and outlined; skip names to draw them yourself
    land: (g.land || []).map((l) => l.name),
    drawLand(ctx, o = {}) {
      const skip = new Set((o.except || []).map((n) => String(n).toLowerCase()));
      ctx.save(); ctx.lineJoin = "round";
      (g.land || []).forEach((l) => {
        if (skip.has(l.name.toLowerCase())) return;
        ctx.beginPath(); l.rings.forEach((ring) => ring.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))));
        if (o.fill !== false) { ctx.fillStyle = o.fill || "#1a1a1a"; ctx.fill("evenodd"); }
        if (o.stroke !== false) { ctx.strokeStyle = o.stroke || "rgba(255,255,255,0.35)"; ctx.lineWidth = o.width || 1.5; ctx.stroke(); }
      });
      ctx.restore();
    },
    // push in on a point: call inside ctx.save()/restore(), then draw the map and what sits on it
    zoom(ctx, x, y, scale) { ctx.translate(x, y); ctx.scale(scale, scale); ctx.translate(-x, -y); },
  };
  return geo;
}

// TEXT ALWAYS ON TOP. While a frame draws, every fillText/strokeText (except
// faint background type) is held
// back with the state it was drawn in, then drawn after everything else, so a
// shape drawn later can never cover a word. Text drawn inside a clip (a wipe
// reveal) is drawn at once, because the clip can't be carried over. With
// audit on, each held word is measured and overlaps are reported.
let deferring = false, held = [], shapes = 0;
const clipStack = [false];
let rawFill = null, rawStroke = null;
function hookText(c) {
  rawFill = c.fillText.bind(c); rawStroke = c.strokeText.bind(c);
  const sv = c.save.bind(c), rs = c.restore.bind(c), cl = c.clip.bind(c);
  c.save = () => { clipStack.push(clipStack[clipStack.length - 1]); sv(); };
  c.restore = () => { if (clipStack.length > 1) clipStack.pop(); rs(); };
  c.clip = (...a) => { clipStack[clipStack.length - 1] = true; cl(...a); };
  const hold = (kind) => (text, x, y, maxWidth) => {
    const raw = kind === "fill" ? rawFill : rawStroke;
    // faint text (under 30% opacity) is background texture: it stays where it was drawn
    if (!deferring || clipStack[clipStack.length - 1] || c.globalAlpha < 0.3) { if (maxWidth === undefined) raw(text, x, y); else raw(text, x, y, maxWidth); return; }
    held.push({
      kind, text: String(text), x, y, maxWidth, tf: c.getTransform(),
      st: { font: c.font, fillStyle: c.fillStyle, strokeStyle: c.strokeStyle, lineWidth: c.lineWidth, lineJoin: c.lineJoin, textAlign: c.textAlign, textBaseline: c.textBaseline, globalAlpha: c.globalAlpha, globalCompositeOperation: c.globalCompositeOperation, shadowColor: c.shadowColor, shadowBlur: c.shadowBlur, letterSpacing: c.letterSpacing },
    });
  };
  c.fillText = hold("fill"); c.strokeText = hold("stroke");
  // how much is drawn (shapes, not text): a bare frame is reported
  for (const k of ["fill", "stroke", "fillRect", "strokeRect", "drawImage"]) { const f = c[k].bind(c); c[k] = (...a) => { if (deferring) shapes += k === "drawImage" && a[0] && a[0].width > 600 ? 40 : 1; return f(...a); }; }
}
function flushText(c, audit) {
  const boxes = [];
  for (const h of held) {
    c.save();
    c.setTransform(h.tf);
    for (const k in h.st) { if (h.st[k] !== undefined) { try { c[k] = h.st[k]; } catch (e) { /* not settable here */ } } }
    // text that would run off the frame is narrowed to fit inside it
    if (!h.tf.b && !h.tf.c && h.tf.a > 0) {
      const w = c.measureText(h.text).width * h.tf.a, sx = h.tf.a * h.x + h.tf.e, m = 40;
      const room = h.st.textAlign === "center" ? 2 * Math.min(sx - m, W - m - sx) : h.st.textAlign === "right" || h.st.textAlign === "end" ? sx - m : W - m - sx;
      if (w > room && room > 60) h.maxWidth = Math.min(h.maxWidth === undefined ? Infinity : h.maxWidth, room / h.tf.a);
    }
    if (h.kind === "fill") { if (h.maxWidth === undefined) rawFill(h.text, h.x, h.y); else rawFill(h.text, h.x, h.y, h.maxWidth); }
    else if (h.maxWidth === undefined) rawStroke(h.text, h.x, h.y); else rawStroke(h.text, h.x, h.y, h.maxWidth);
    if (audit && h.kind === "fill" && h.st.globalAlpha > 0.35 && h.text.trim()) {
      const m = c.measureText(h.text);
      const k = h.maxWidth !== undefined && m.width > h.maxWidth ? h.maxWidth / m.width : 1;
      const lx = h.x - m.actualBoundingBoxLeft * k, rx = h.x + m.actualBoundingBoxRight * k, ty = h.y - m.actualBoundingBoxAscent, by = h.y + m.actualBoundingBoxDescent;
      const pts = [[lx, ty], [rx, ty], [lx, by], [rx, by]].map(([px, py]) => [h.tf.a * px + h.tf.c * py + h.tf.e, h.tf.b * px + h.tf.d * py + h.tf.f]);
      boxes.push({ text: h.text, x0: Math.min(...pts.map((q) => q[0])), x1: Math.max(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), y1: Math.max(...pts.map((q) => q[1])) });
    }
    c.restore();
  }
  held = [];
  if (!audit) return [];
  const issues = [];
  const cut = (s) => (s.length > 40 ? `${s.slice(0, 40)}…` : s);
  // crowding: words readable on screen at once (the source line excluded)
  // the same text printed again a few pixels off (a shadow, misregistered colour copies) counts once
  const seen = new Set();
  const words = boxes.filter((b) => !/^Source:/.test(b.text) && (b.y1 - b.y0) > 10).filter((b) => { const k = `${b.text.trim()}|${Math.round(b.x0 / 24)}|${Math.round(b.y0 / 24)}`; if (seen.has(k)) return false; seen.add(k); return true; }).reduce((n, b) => n + b.text.trim().split(/\s+/).filter(Boolean).length, 0);
  if (words > 32) issues.push(`too crowded: ${words} words on screen at once; cut it to about 25 (fewer, shorter labels; no sentences or lists), or let a beat replace what came before`);
  boxes.forEach((b) => {
    if (b.x0 < 24 || b.x1 > W - 24 || b.y0 < 12 || b.y1 > H - 12) issues.push(`"${cut(b.text)}" runs off the frame (x ${Math.round(b.x0)}–${Math.round(b.x1)}, y ${Math.round(b.y0)}–${Math.round(b.y1)})`);
  });
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    if (ox <= 2 || oy <= 2 || a.text === b.text) continue;
    const small = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0)) || 1;
    if ((ox * oy) / small > 0.08) issues.push(`"${cut(a.text)}" overlaps "${cut(b.text)}"`);
  }
  return issues.slice(0, 12);
}

self.onmessage = async (e) => {
  const m = e.data || {};
  try {
    if (m.type === "init") {
      for (const f of m.fonts || []) {
        try { const face = new FontFace(f.family, f.buf, { weight: String(f.weight) }); await face.load(); self.fonts.add(face); } catch (err) { /* fall back to system fonts */ }
      }
      logo = m.logo || null;
      icons = m.icons || {};
      canvas = new OffscreenCanvas(W, H);
      ctx = canvas.getContext("2d");
      hookText(ctx);
      const kit = makeKit();
      ALPHA = !!(m.data && m.data.__alpha);
      // a source and date the editor typed for the download (the footage they'll key into the window)
      // under: a News Desk graphic that plays under the headline strip on its own track (the strip owns the bottom band)
      FORCE = { source: (m.data && m.data.__source) || "", date: (m.data && m.data.__date) || "", under: !!(m.data && m.data.__under) };
      kit.geo = makeGeo(m.data && m.data.geo);
      kit.cue = makeCue(m.data && m.data.cues);
      // eslint-disable-next-line no-new-func
      const factory = new Function("kit", "data", `"use strict";\n${m.code}`);
      const out = factory(kit, m.data || {});
      draw = typeof out === "function" ? out : out && out.draw;
      if (typeof draw !== "function") throw new Error("The animation code did not return a draw function.");
      self.postMessage({ type: "ready", id: m.id, seconds: out && out.seconds ? Number(out.seconds) : null });
    } else if (m.type === "frame") {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; ctx.filter = "none";
      ctx.clearRect(0, 0, W, H);
      if (!ALPHA) { ctx.fillStyle = C.bg1; ctx.fillRect(0, 0, W, H); }
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      deferring = true; held = []; shapes = 0; clipStack.length = 1; clipStack[0] = false;
      try { draw(ctx, Number(m.t) || 0, Number(m.dur) || 6); }
      finally { deferring = false; }
      ctx.restore();
      // the held text, on top of everything, in the order it was drawn
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      const issues = flushText(ctx, !!m.audit);
      // the finished picture: thin if it's only a handful of shapes
      const T = Number(m.t) || 0, D = Number(m.dur) || 6;
      if (m.audit && T >= D * 0.7 && shapes < 60) issues.push(`too bare: the finished frame is only ${shapes} drawn shapes. Draw the subject as an illustration (buildings, people, seats, documents, objects built from paths), set it in a scene with a background, light, shadows and fine detail; keep the words as few as they are`);
      ctx.restore();
      const bmp = canvas.transferToImageBitmap();
      self.postMessage({ type: "frame", id: m.id, bmp, missing: [...missingIcons], issues }, [bmp]);
    }
  } catch (err) {
    self.postMessage({ type: "error", id: m.id, error: String((err && (err.stack || err.message)) || err).slice(0, 1200) });
  }
};
