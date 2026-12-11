// Motion graphics for voice-over videos: maps, numbers, bar charts and
// timelines, drawn on a 1920x1080 canvas and exported as an MP4 the editor can
// drop straight onto the timeline. Everything runs in the browser.
//
// Look: Founding Press red and white, with film grain, soft light glows,
// bars that fade up into a bright edge, and a dashed arc for timelines.

import quillUrl from "../assets/fp-quill.png";
import f400 from "@fontsource/figtree/files/figtree-latin-400-normal.woff2";
import f500 from "@fontsource/figtree/files/figtree-latin-500-normal.woff2";
import f600 from "@fontsource/figtree/files/figtree-latin-600-normal.woff2";
import f700 from "@fontsource/figtree/files/figtree-latin-700-normal.woff2";

export const W = 1920, H = 1080, FPS = 30;

export const THEMES = {
  // Founding Press red base
  red: {
    base: ["#7E0606", "#420000"], text: "#FFFFFF", soft: "rgba(255,255,255,0.74)", faint: "rgba(255,255,255,0.5)",
    glows: ["#FF4B3A", "#3D6BFF", "#FFD2C2"], glowAlpha: 0.6, grain: 0.3,
    bars: ["#FFFFFF", "#7FA2FF", "#5B86FF", "#456FF0", "#3A5FD6", "#3152BA"],
    land: "rgba(30,0,0,0.38)", landEdge: "rgba(255,255,255,0.13)", hi: ["#FFFFFF", "#6F95FF"], dash: "rgba(255,255,255,0.75)", ink: "#4A0000",
  },
  // near-black base with red light
  dark: {
    base: ["#17131A", "#0B0A0D"], text: "#FFFFFF", soft: "rgba(255,255,255,0.72)", faint: "rgba(255,255,255,0.45)",
    glows: ["#E3261E", "#2F5BFF", "#FF9A6B"], glowAlpha: 0.65, grain: 0.32,
    bars: ["#FF4A3D", "#4F7BFF", "#3F69EE", "#3459D4", "#2C4BB8", "#243F9C"],
    land: "#1C181D", landEdge: "#2E282F", hi: ["#E3261E", "#3F6BFF"], dash: "rgba(255,255,255,0.7)", ink: "#0B0A0D",
  },
};
let T = THEMES.dark;
export function setTheme(name) { T = THEMES[name] || THEMES.dark; }

const FONT = '"FP Figtree", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const font = (weight, size) => `${weight} ${size}px ${FONT}`;

let quillImg = null;
function quill() {
  if (quillImg || typeof Image === "undefined") return quillImg;
  quillImg = new Image(); quillImg.src = quillUrl;
  return quillImg;
}
let fontsLoading = null;
function loadFonts() {
  if (fontsLoading || typeof FontFace === "undefined" || typeof document === "undefined") return fontsLoading || Promise.resolve();
  fontsLoading = Promise.all([[400, f400], [500, f500], [600, f600], [700, f700]].map(([w, url]) =>
    new FontFace("FP Figtree", `url(${url})`, { weight: String(w) }).load().then((f) => document.fonts.add(f)).catch(() => {})));
  return fontsLoading;
}
// One shared promise: several animations on screen all wait on the same load.
let brandLoading = null;
export function brandReady() {
  if (!brandLoading) {
    const img = quill();
    const pic = !img || img.complete ? Promise.resolve() : new Promise((r) => { img.addEventListener("load", r, { once: true }); img.addEventListener("error", r, { once: true }); });
    brandLoading = Promise.all([pic, loadFonts()]);
  }
  return brandLoading;
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const easeInOut = (x) => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
// progress of a step that starts at `a` seconds and lasts `d` seconds
const step = (t, a, d) => clamp01((t - a) / d);

// ---------- texture ----------

function base(ctx) {
  const g = ctx.createRadialGradient(W * 0.42, H * 0.38, 60, W * 0.5, H * 0.5, W * 0.8);
  g.addColorStop(0, T.base[0]); g.addColorStop(1, T.base[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

// A soft blob of light. `strength` 0..1.
function glow(ctx, x, y, r, color, strength = 1, squash = 0.7) {
  if (strength <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = T.glowAlpha * strength;
  ctx.translate(x, y); ctx.scale(1, squash);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, color); g.addColorStop(0.45, hexA(color, 0.45)); g.addColorStop(1, hexA(color, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// Film grain: a noise tile, shifted every frame so it shimmers like film.
let grainTile = null;
function grain(ctx, t) {
  if (typeof document === "undefined") return;
  if (!grainTile) {
    // noise drawn small, then scaled up 1.5x so each grain is slightly soft and visible on video
    const n = 172;
    const c0 = document.createElement("canvas"); c0.width = c0.height = n;
    const g0 = c0.getContext("2d"); if (!g0) return;
    const img = g0.createImageData(n, n);
    let seed = 1234567;
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const u = (seed & 0xffff) / 0xffff;
      const v = Math.round(255 * Math.min(1, Math.max(0, 0.5 + (u - 0.5) * 1.6)));
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g0.putImageData(img, 0, 0);
    const c = document.createElement("canvas"); c.width = c.height = 258;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = true; g.drawImage(c0, 0, 0, 258, 258);
    grainTile = c;
  }
  const f = Math.floor(t * FPS);
  const ox = (f * 73) % 258, oy = (f * 151) % 258;
  ctx.save();
  ctx.globalCompositeOperation = "overlay";
  ctx.globalAlpha = T.grain;
  ctx.translate(-ox, -oy);
  ctx.fillStyle = ctx.createPattern(grainTile, "repeat");
  ctx.fillRect(0, 0, W + 258, H + 258);
  ctx.restore();
}

// The quill, small in the bottom-right corner.
function mark(ctx) {
  const img = quill();
  if (!img || !img.complete || !img.naturalWidth) return;
  const h = 76, w = (img.naturalWidth / img.naturalHeight) * h;
  ctx.save(); ctx.globalAlpha = 0.85;
  ctx.drawImage(img, W - 96 - w, H - 64 - h, w, h);
  ctx.restore();
}

// ---------- shared pieces ----------

function wrap(ctx, text, maxWidth) {
  const out = []; let line = "";
  String(text || "").split(/\s+/).filter(Boolean).forEach((w) => {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && line) { out.push(line); line = w; } else line = next;
  });
  if (line) out.push(line);
  return out;
}

function title(ctx, t, text, { x = 120, y = 110, size = 60, maxWidth = 1500 } = {}) {
  if (!text) return 0;
  const p = easeOut(step(t, 0.15, 0.7));
  ctx.save();
  ctx.globalAlpha = p;
  ctx.font = font(500, size); ctx.fillStyle = T.text; ctx.textBaseline = "top";
  const lines = wrap(ctx, text, maxWidth).slice(0, 2);
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * size * 1.18 + 16 * (1 - p)));
  ctx.restore();
  return lines.length * size * 1.18;
}

function sourceLine(ctx, t, text) {
  if (!text) return;
  ctx.save();
  ctx.globalAlpha = easeOut(step(t, 1.0, 0.6));
  ctx.font = font(400, 28); ctx.fillStyle = T.faint; ctx.textBaseline = "alphabetic";
  ctx.fillText(`Source: ${text}`, 120, H - 80);
  ctx.restore();
}

function formatNumber(v, decimals) {
  const n = Number(v) || 0;
  return n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
const decimalsOf = (v) => { const s = String(v); const i = s.indexOf("."); return i < 0 ? 0 : Math.min(2, s.length - i - 1); };

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------- number ----------

function drawNumber(ctx, spec, t) {
  base(ctx);
  const value = Number(spec.value) || 0;
  const d = decimalsOf(spec.value);
  const p = easeOut(step(t, 0.3, 1.6));
  const suffix = (spec.suffix || "").trim();
  const inline = suffix.length <= 2;
  const finalText = `${spec.prefix || ""}${formatNumber(value, d)}${inline ? suffix : ""}`;
  const nowText = `${spec.prefix || ""}${formatNumber(value * p, d)}${inline ? suffix : ""}`;
  let size = 250;
  ctx.font = font(500, size);
  while (ctx.measureText(finalText).width > 1500 && size > 120) { size -= 10; ctx.font = font(500, size); }
  const fw = ctx.measureText(finalText).width;
  const cy = H / 2 + size * 0.2 - (suffix && !inline ? 30 : 0);
  // light gathering behind the right end of the figure, as it lands
  const gl = easeOut(step(t, 0.4, 1.6));
  const gx = W / 2 + fw * 0.3 + Math.sin(t * 0.6) * 16;
  glow(ctx, gx - 200, cy - size * 0.3, 260, T.glows[1], gl * 0.9);
  glow(ctx, gx, cy - size * 0.32, 300, T.glows[0], gl);
  glow(ctx, gx + 200, cy - size * 0.25, 260, T.glows[2], gl * 0.7);
  ctx.save();
  ctx.globalAlpha = easeOut(step(t, 0.2, 0.5));
  ctx.textBaseline = "alphabetic"; ctx.fillStyle = T.text;
  ctx.fillText(nowText, (W - fw) / 2, cy);
  if (suffix && !inline) {
    ctx.globalAlpha = easeOut(step(t, 1.1, 0.6));
    ctx.font = font(400, 80); ctx.fillStyle = T.soft;
    const sw = ctx.measureText(suffix).width;
    ctx.fillText(suffix, (W - sw) / 2, cy + 100);
  }
  ctx.restore();
  ctx.save();
  const lp = easeOut(step(t, 0.9, 0.7));
  ctx.globalAlpha = lp;
  ctx.font = font(400, 48); ctx.fillStyle = T.soft; ctx.textBaseline = "top";
  const top = cy + (suffix && !inline ? 150 : 70);
  wrap(ctx, spec.label, 1300).slice(0, 2).forEach((l, i) => { const lw = ctx.measureText(l).width; ctx.fillText(l, (W - lw) / 2, top + 10 * (1 - lp) + i * 60); });
  ctx.restore();
  sourceLine(ctx, t, spec.source);
}

// ---------- bars ----------
// Each bar fades up from the background into a bright bottom edge.

function drawBars(ctx, spec, t) {
  base(ctx);
  const head = title(ctx, t, spec.title);
  const items = (spec.items || []).filter((i) => i && i.label != null).slice(0, 6);
  if (!items.length) return;
  const max = Math.max(...items.map((i) => Math.max(0, Number(i.value) || 0)), 1);
  const d = Math.max(...items.map((i) => decimalsOf(i.value)));
  const order = items.map((it, i) => [Math.max(0, Number(it.value) || 0), i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  const top = 110 + head + 80, bottom = H - 170;
  const rowH = Math.min(150, (bottom - top) / items.length);
  const barH = rowH * 0.7;
  const labelW = 440, x0 = 120 + labelW, maxW = W - x0 - 320;
  const unit = (spec.unit || "").trim();
  items.forEach((it, i) => {
    const y = top + i * rowH;
    const p = easeInOut(step(t, 0.6 + i * 0.18, 1.1));
    const v = Math.max(0, Number(it.value) || 0);
    const w = Math.max(8, (v / max) * maxW * p);
    const color = T.bars[Math.min(T.bars.length - 1, order.indexOf(i))];
    ctx.save();
    ctx.globalAlpha = easeOut(step(t, 0.4 + i * 0.18, 0.4));
    ctx.font = font(500, 38); ctx.fillStyle = T.text; ctx.textBaseline = "middle";
    const lab = wrap(ctx, it.label, labelW - 40).slice(0, 2);
    lab.forEach((l, k) => ctx.fillText(l, 120, y + barH * 0.62 + (k - (lab.length - 1) / 2) * 42));
    const g = ctx.createLinearGradient(0, y, 0, y + barH);
    g.addColorStop(0, hexA(color, 0)); g.addColorStop(0.55, hexA(color, 0.35)); g.addColorStop(1, hexA(color, 0.95));
    ctx.fillStyle = g; ctx.fillRect(x0, y, w, barH);
    ctx.fillStyle = color; ctx.fillRect(x0, y + barH - 4, w, 4);
    ctx.globalAlpha *= easeOut(step(t, 1.2 + i * 0.18, 0.5));
    ctx.font = font(600, 42); ctx.fillStyle = T.text;
    const num = formatNumber(v * p, d);
    const valText = unit.startsWith("$") ? `$${num}${unit.slice(1)}` : unit && unit.length <= 2 ? `${num}${unit}` : `${num}${unit ? ` ${unit}` : ""}`;
    ctx.fillText(valText, x0 + w + 24, y + barH * 0.62);
    ctx.restore();
  });
  sourceLine(ctx, t, spec.source);
}

// ---------- timeline ----------
// Dates along a straight dashed line, drawn left to right; light follows it.

function drawTimeline(ctx, spec, t) {
  base(ctx);
  title(ctx, t, spec.title);
  const ev = (spec.events || []).filter((e) => e && (e.date || e.text)).slice(0, 6);
  if (!ev.length) return;
  const slot = (W - 240) / ev.length;
  const colW = Math.min(400, slot - 40);
  const xs = ev.map((_, i) => 120 + slot * (i + 0.5));
  const x0 = xs[0], x1 = xs[xs.length - 1], y = H / 2 + 60;
  const travel = 0.5 + ev.length * 0.45;
  const lp = easeInOut(step(t, 0.4, travel));
  const head = x0 + (x1 - x0) * lp;
  ev.forEach((_, i) => { if (ev.length === 1 || (xs[i] - x0) / (x1 - x0 || 1) <= lp + 0.001) glow(ctx, xs[i], y, 220, T.glows[i === ev.length - 1 ? 0 : i % 2 === 0 ? 1 : 2], 0.5, 0.7); });
  glow(ctx, head, y, 280, T.glows[0], easeOut(step(t, 0.3, 0.6)) * (lp < 1 ? 1 : 0.4), 0.6);
  ctx.save();
  ctx.setLineDash([10, 12]); ctx.strokeStyle = T.dash; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(ev.length > 1 ? head : x0, y); ctx.stroke();
  ctx.restore();
  ev.forEach((e, i) => {
    const x = xs[i];
    const u = ev.length > 1 ? (x - x0) / (x1 - x0) : 0;
    const p = easeOut(step(t, 0.4 + u * travel - 0.05, 0.5));
    if (p <= 0) return;
    const last = i === ev.length - 1;
    ctx.save();
    ctx.globalAlpha = p;
    ctx.fillStyle = T.text;
    ctx.beginPath(); ctx.arc(x, y, last ? 14 : 10, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = "center";
    ctx.font = font(600, 46); ctx.textBaseline = "alphabetic";
    ctx.fillText(e.date || "", x, y - 52 - 10 * (1 - p));
    ctx.font = font(400, 34); ctx.fillStyle = T.soft; ctx.textBaseline = "top";
    wrap(ctx, e.text, colW).slice(0, 3).forEach((l, k) => ctx.fillText(l, x, y + 46 + 10 * (1 - p) + k * 44));
    ctx.restore();
  });
}

// ---------- card ----------
// One fact held on screen: a small label above, the fact in large type.

function drawCard(ctx, spec, t) {
  base(ctx);
  const gl = easeOut(step(t, 0.2, 1.4));
  glow(ctx, W * 0.36 + Math.sin(t * 0.5) * 20, H * 0.5, 360, T.glows[1], gl * 0.8, 0.6);
  glow(ctx, W * 0.62 - Math.sin(t * 0.4) * 20, H * 0.54, 380, T.glows[0], gl, 0.6);
  const x = 200, maxW = W - 400;
  ctx.save();
  ctx.font = font(500, 96);
  let size = 96;
  let lines = wrap(ctx, spec.text, maxW);
  while (lines.length > 3 && size > 64) { size -= 8; ctx.font = font(500, size); lines = wrap(ctx, spec.text, maxW); }
  lines = lines.slice(0, 4);
  const lh = size * 1.14;
  const blockH = lines.length * lh;
  const top = H / 2 - blockH / 2 + 30;
  if (spec.kicker) {
    const kp = easeOut(step(t, 0.1, 0.5));
    ctx.globalAlpha = kp;
    ctx.font = font(600, 30); ctx.fillStyle = T.soft; ctx.textBaseline = "alphabetic";
    if ("letterSpacing" in ctx) ctx.letterSpacing = "6px";
    ctx.fillText(String(spec.kicker).toUpperCase(), x, top - 36);
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  }
  ctx.font = font(500, size); ctx.fillStyle = T.text; ctx.textBaseline = "top";
  lines.forEach((l, i) => {
    const p = easeOut(step(t, 0.3 + i * 0.18, 0.7));
    ctx.globalAlpha = p;
    ctx.fillText(l, x, top + i * lh + 18 * (1 - p));
  });
  ctx.restore();
  sourceLine(ctx, t, spec.source);
}

// ---------- map ----------

const WORLD_ALIASES = {
  "united states": "United States of America", usa: "United States of America", us: "United States of America", america: "United States of America",
  uk: "United Kingdom", britain: "United Kingdom", "great britain": "United Kingdom", england: "United Kingdom",
  "czech republic": "Czechia", "democratic republic of the congo": "Dem. Rep. Congo", drc: "Dem. Rep. Congo", "dr congo": "Dem. Rep. Congo",
  "republic of the congo": "Congo", "central african republic": "Central African Rep.", "south sudan": "S. Sudan",
  "dominican republic": "Dominican Rep.", "equatorial guinea": "Eq. Guinea", "bosnia and herzegovina": "Bosnia and Herz.", bosnia: "Bosnia and Herz.",
  "ivory coast": "Côte d'Ivoire", "cote d'ivoire": "Côte d'Ivoire", swaziland: "eSwatini", eswatini: "eSwatini", "western sahara": "W. Sahara",
  "solomon islands": "Solomon Is.", "palestinian territories": "Palestine", gaza: "Palestine", "west bank": "Palestine", "north macedonia": "Macedonia",
  burma: "Myanmar", "south korea": "South Korea", "north korea": "North Korea", korea: "South Korea", "russian federation": "Russia", uae: "United Arab Emirates",
};

let geoLib = null;
const geoData = {};
async function geo(region) {
  if (!geoLib) geoLib = Promise.all([import("d3-geo"), import("topojson-client")]);
  const [d3, topo] = await geoLib;
  if (!geoData[region]) {
    geoData[region] = (region === "us" ? import("us-atlas/states-10m.json") : import("world-atlas/countries-50m.json")).then((m) => {
      const data = m.default || m;
      const key = region === "us" ? "states" : "countries";
      return topo.feature(data, data.objects[key]).features;
    });
  }
  return { d3, features: await geoData[region] };
}

const normName = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
function findFeature(features, name, region) {
  const want = normName(name);
  if (!want) return null;
  const alias = region === "us" ? null : WORLD_ALIASES[want];
  const target = normName(alias || name);
  return features.find((f) => normName(f.properties.name) === target)
    || features.find((f) => normName(f.properties.name).startsWith(target) || target.startsWith(normName(f.properties.name)) && normName(f.properties.name).length > 3)
    || null;
}

// The largest polygon of a feature, so Alaska's islands or France's overseas
// territories don't pull the frame halfway around the world.
function mainland(f, d3) {
  if (!f || f.geometry.type !== "MultiPolygon") return f;
  let best = null, area = -1;
  f.geometry.coordinates.forEach((c) => {
    const g = { type: "Feature", properties: f.properties, geometry: { type: "Polygon", coordinates: c } };
    const a = d3.geoArea(g);
    if (a > area) { area = a; best = g; }
  });
  return best;
}

// Everything a map needs that doesn't change frame to frame.
export async function prepareMap(spec) {
  const region = spec.region === "us" ? "us" : "world";
  const { d3, features } = await geo(region);
  const highlights = (spec.highlight || []).map((n) => ({ name: n, f: findFeature(features, n, region) }));
  const points = (spec.points || []).filter((p) => p && isFinite(+p.lat) && isFinite(+p.lon)).map((p) => ({ name: p.name, coords: [+p.lon, +p.lat] }));
  const found = highlights.filter((h) => h.f);
  const fitParts = [...found.map((h) => mainland(h.f, d3)), ...points.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: p.coords } }))];
  let projection;
  if (region === "us") projection = d3.geoAlbersUsa();
  else projection = d3.geoMercator();
  const frame = [[140, 250], [W - 140, H - 150]];
  if (fitParts.length) {
    let fc = { type: "FeatureCollection", features: fitParts };
    // a lone city or a tiny country: frame a sensible area around it
    const [[a, b], [c, d]] = d3.geoBounds(fc);
    const spanX = Math.abs(c - a), spanY = Math.abs(d - b);
    const minSpan = region === "us" ? 0 : 9;
    if (spanX < minSpan && spanY < minSpan) {
      const cx = (a + c) / 2, cy = (b + d) / 2, h = minSpan / 2;
      // corners as points: a small polygon's winding would make d3 read it as the whole globe minus the box
      fc = { type: "Feature", geometry: { type: "MultiPoint", coordinates: [[cx - h, cy - h * 0.6], [cx + h, cy - h * 0.6], [cx + h, cy + h * 0.6], [cx - h, cy + h * 0.6]] } };
    }
    if (region === "us") projection.fitExtent(frame, { type: "FeatureCollection", features });
    else if (spanX > 150) {
      // places on opposite sides of the world: show the whole world
      projection = d3.geoNaturalEarth1().fitExtent(frame, { type: "Sphere" });
    } else {
      projection.fitExtent(frame, fc);
      // zoom out a little around the frame's centre so neighbours show
      const k = spanX < 9 && spanY < 9 ? 0.9 : 0.75, cx = (frame[0][0] + frame[1][0]) / 2, cy = (frame[0][1] + frame[1][1]) / 2;
      const [tx, ty] = projection.translate();
      projection.scale(projection.scale() * k).translate([cx + (tx - cx) * k, cy + (ty - cy) * k]);
    }
  } else {
    if (region === "us") projection.fitExtent(frame, { type: "FeatureCollection", features });
    else projection.fitExtent(frame, { type: "Sphere" });
  }
  const path = (ctx) => d3.geoPath(projection, ctx);
  const labelAt = (f) => { const c = projection(d3.geoCentroid(mainland(f, d3))); return c && isFinite(c[0]) ? c : null; };
  const out = {
    region, features, projection, path, d3,
    highlights: found.map((h) => ({ ...h, label: labelAt(h.f) })),
    missing: highlights.filter((h) => !h.f).map((h) => h.name),
    points: points.map((p) => ({ ...p, xy: projection(p.coords) })).filter((p) => p.xy),
  };
  out.labels = placeLabels(out);
  return out;
}

// Label positions, nudged so no two labels (or a label and a marker) overlap.
function placeLabels(prep) {
  const m = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  const widthOf = (text, big) => { if (!m) return text.length * 20 + 36; m.font = font(600, big ? 40 : 34); return m.measureText(text).width + 24; };
  const want = [
    ...prep.points.map((p, i) => ({ text: p.name, anchor: p.xy, at: 1.2 + i * 0.25, big: false, dy: -50 })),
    ...prep.highlights.filter((h) => h.label).map((h, i) => ({ text: h.name, anchor: h.label, at: 0.9 + i * 0.3, big: true, dy: 0 })),
  ];
  const boxes = prep.points.map((p) => ({ x0: p.xy[0] - 16, x1: p.xy[0] + 16, y0: p.xy[1] - 16, y1: p.xy[1] + 16 }));
  const hit = (b) => boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
  const tries = [[0, 0], [0, 70], [0, -70], [0, 140], [0, -140], [180, 0], [-180, 0], [0, 210], [0, -210]];
  return want.map((l) => {
    const w = widthOf(l.text, l.big);
    let pick = null;
    for (const [ox, oy] of tries) {
      const x = l.anchor[0] + ox, y = l.anchor[1] + l.dy + oy;
      const b = { x0: x - w / 2 - 6, x1: x + w / 2 + 6, y0: y - 36, y1: y + 36 };
      if (!hit(b)) { pick = { xy: [x, y], b, inside: ox === 0 && oy === 0 }; break; }
    }
    if (!pick) { const x = l.anchor[0], y = l.anchor[1] + l.dy; pick = { xy: [x, y], b: { x0: x - w / 2, x1: x + w / 2, y0: y - 30, y1: y + 30 } }; }
    boxes.push(pick.b);
    return { ...l, xy: pick.xy, inside: !!pick.inside };
  });
}

function drawMap(ctx, spec, t, dur, prep) {
  base(ctx);
  if (!prep) return;
  const zoom = 1 + 0.05 * easeInOut(t / Math.max(1, dur));
  const toScreen = ([x, y]) => [(x - W / 2) * zoom + W / 2, (y - (H + 100) / 2) * zoom + (H + 100) / 2];
  // light under the places the story is about
  prep.highlights.forEach((h, i) => {
    if (!h.label) return;
    const [x, y] = toScreen(h.label);
    glow(ctx, x, y, 320, T.glows[i % 3], easeOut(step(t, 0.5 + i * 0.3, 1.0)) * 0.9, 0.8);
  });
  ctx.save();
  ctx.translate(W / 2, (H + 100) / 2); ctx.scale(zoom, zoom); ctx.translate(-W / 2, -(H + 100) / 2);
  ctx.globalAlpha = easeOut(step(t, 0, 0.8));
  const path = prep.path(ctx);
  ctx.fillStyle = T.land; ctx.strokeStyle = T.landEdge; ctx.lineWidth = 1.2 / zoom;
  prep.features.forEach((f) => { ctx.beginPath(); path(f); ctx.fill(); ctx.stroke(); });
  ctx.globalAlpha = 1;
  prep.highlights.forEach((h, i) => {
    const p = easeOut(step(t, 0.5 + i * 0.3, 0.6));
    if (p <= 0) return;
    ctx.save();
    ctx.globalAlpha = (0.2 + 0.75 * p) * (i === 0 ? 1 : 0.85);
    ctx.fillStyle = T.hi[i === 0 ? 0 : 1];
    ctx.beginPath(); path(h.f); ctx.fill();
    ctx.restore();
  });
  // arrow: a dashed arc with a dot travelling to the destination
  const where = (name) => {
    const n = normName(name);
    const pt = prep.points.find((p) => normName(p.name) === n);
    if (pt) return pt.xy;
    const h = prep.highlights.find((x) => normName(x.name) === n || normName(x.f.properties.name) === n);
    return h && h.label;
  };
  if (spec.arrow && spec.arrow.from && spec.arrow.to) {
    const a = where(spec.arrow.from), b = where(spec.arrow.to);
    const p = easeInOut(step(t, 1.4, 1.2));
    if (a && b && p > 0) {
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 - Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.3;
      const q = (u) => [(1 - u) * (1 - u) * a[0] + 2 * (1 - u) * u * mx + u * u * b[0], (1 - u) * (1 - u) * a[1] + 2 * (1 - u) * u * my + u * u * b[1]];
      ctx.save();
      ctx.setLineDash([10 / zoom, 12 / zoom]); ctx.strokeStyle = T.dash; ctx.lineWidth = 4 / zoom;
      ctx.beginPath();
      for (let i = 0; i <= 60 * p; i++) { const [x, y] = q(i / 60); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
      ctx.setLineDash([]);
      const [hx, hy] = q(p);
      ctx.fillStyle = T.text; ctx.beginPath(); ctx.arc(hx, hy, 11 / zoom, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.arc(a[0], a[1], 9 / zoom, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
  // city / site markers
  prep.points.forEach((pt, i) => {
    const p = easeOut(step(t, 1.0 + i * 0.25, 0.5));
    if (p <= 0) return;
    const [x, y] = pt.xy;
    const pulse = (t * 0.8 + i * 0.3) % 1;
    ctx.save();
    ctx.globalAlpha = (1 - pulse) * 0.55 * p; ctx.strokeStyle = T.text; ctx.lineWidth = 2.5 / zoom;
    ctx.beginPath(); ctx.arc(x, y, (12 + 34 * pulse) / zoom, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = p; ctx.fillStyle = T.ink;
    ctx.beginPath(); ctx.arc(x, y, (14 * p) / zoom, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = T.text;
    ctx.beginPath(); ctx.arc(x, y, (9 * p) / zoom, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  });
  ctx.restore();
  // labels: plain text with a soft shadow, drawn unzoomed so they stay crisp
  const label = (text, xy, p, big, inside) => {
    if (!xy || p <= 0) return;
    const [x, y] = toScreen(xy);
    ctx.save();
    ctx.globalAlpha = p;
    ctx.font = font(600, big ? 40 : 32); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 14;
    // a name sitting on a white country is written in red
    const onWhite = big && inside && T === THEMES.red;
    ctx.fillStyle = onWhite ? T.ink : T.text;
    if (onWhite) ctx.shadowBlur = 0;
    ctx.fillText(text, x, y + 4 * (1 - p));
    ctx.restore();
  };
  (prep.labels || []).forEach((l) => label(l.text, l.xy, easeOut(step(t, l.at, 0.5)), l.big, l.inside));
  title(ctx, t, spec.title);
  if (spec.caption) {
    ctx.save();
    ctx.globalAlpha = easeOut(step(t, 1.6, 0.6));
    ctx.font = font(400, 40); ctx.fillStyle = T.soft; ctx.textBaseline = "alphabetic";
    ctx.fillText(spec.caption, 120, H - 80);
    ctx.restore();
  }
}

// ---------- public ----------

export async function prepare(spec) {
  if (spec && spec.kind === "map") return prepareMap(spec);
  return null;
}

// One frame at time t (seconds) of an animation lasting dur seconds.
export function drawFrame(ctx, spec, t, dur, prep) {
  ctx.save();
  ctx.textAlign = "left";
  if (spec.kind === "number") drawNumber(ctx, spec, t);
  else if (spec.kind === "bars") drawBars(ctx, spec, t);
  else if (spec.kind === "timeline") drawTimeline(ctx, spec, t);
  else if (spec.kind === "card") drawCard(ctx, spec, t);
  else if (spec.kind === "map") drawMap(ctx, spec, t, dur, prep);
  else base(ctx);
  grain(ctx, t);
  mark(ctx);
  ctx.restore();
}

export const graphicSeconds = (g) => Math.max(4, Math.min(20, Math.round((g && g.seconds) || 6)));

async function pickCodec() {
  if (typeof VideoEncoder === "undefined") return null;
  for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42003e", "avc1.42002a"]) {
    try {
      const r = await VideoEncoder.isConfigSupported({ codec, width: W, height: H, bitrate: 18_000_000, framerate: FPS });
      if (r && r.supported) return codec;
    } catch (e) { /* try the next */ }
  }
  return null;
}

// Render the whole animation and return { blob, ext }. MP4 (H.264) wherever the
// browser can encode it; otherwise a WebM recorded in real time.
export async function renderVideo(spec, seconds, { onProgress, signal } = {}) {
  const prep = await prepare(spec);
  await brandReady();
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  const frames = Math.round(seconds * FPS);
  const codec = await pickCodec();
  if (codec) {
    const { Muxer, ArrayBufferTarget } = await import("mp4-muxer");
    const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: "avc", width: W, height: H, frameRate: FPS }, fastStart: "in-memory" });
    let failed = null;
    const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failed = e; } });
    enc.configure({ codec, width: W, height: H, bitrate: 18_000_000, framerate: FPS, avc: { format: "avc" } });
    for (let i = 0; i < frames; i++) {
      if (signal && signal.aborted) { enc.close(); const e = new Error("Cancelled"); e.cancelled = true; throw e; }
      if (failed) throw failed;
      drawFrame(ctx, spec, i / FPS, seconds, prep);
      const vf = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(vf, { keyFrame: i % (FPS * 2) === 0 });
      vf.close();
      while (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 4));
      if (onProgress && i % 10 === 0) onProgress(i / frames);
    }
    await enc.flush();
    enc.close();
    if (failed) throw failed;
    muxer.finalize();
    if (onProgress) onProgress(1);
    return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), ext: "mp4" };
  }
  // Fallback: record the canvas as it plays.
  const type = ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm"].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!type) throw new Error("This browser can't make video files. Use Chrome or Edge on a computer.");
  const stream = canvas.captureStream(FPS);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 18_000_000 });
  const parts = [];
  rec.ondataavailable = (e) => e.data && e.data.size && parts.push(e.data);
  const done = new Promise((r) => { rec.onstop = r; });
  rec.start();
  const t0 = performance.now();
  await new Promise((resolve) => {
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      if ((signal && signal.aborted) || t >= seconds) { resolve(); return; }
      drawFrame(ctx, spec, t, seconds, prep);
      if (onProgress) onProgress(t / seconds);
      requestAnimationFrame(tick);
    };
    tick();
  });
  rec.stop();
  await done;
  if (signal && signal.aborted) { const e = new Error("Cancelled"); e.cancelled = true; throw e; }
  return { blob: new Blob(parts, { type: type.split(";")[0] }), ext: type.startsWith("video/mp4") ? "mp4" : "webm" };
}
