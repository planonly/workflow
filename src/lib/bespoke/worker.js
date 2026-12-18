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

let logo = null, icons = {}, grainTile = null;
const missingIcons = new Set();
const pathCache = {};

function makeKit() {
  const kit = {
    W, H, FPS, colors: C, ease, clamp, lerp, step, rand, noise, hexA,
    font: (weight = 500, size = 40) => `${weight} ${size}px ${FONT_SANS}`,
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
  return kit;
}

let draw = null, canvas = null, ctx = null, darkLogo = null;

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
      ctx.fillStyle = C.bg1; ctx.fillRect(0, 0, W, H);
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
