// Motion graphics for voice-over videos: maps, numbers, bar charts and
// timelines, drawn on a 1920x1080 canvas and exported as an MP4 the editor can
// drop straight onto the timeline. Everything runs in the browser.
//
// Look: Founding Press red and white, with film grain, soft light glows,
// bars that fade up into a bright edge, and a dashed arc for timelines.

import quillUrl from "../assets/fp-quill.png";
import ICONS from "./icons.json";
import f400 from "@fontsource/figtree/files/figtree-latin-400-normal.woff2";
import f500 from "@fontsource/figtree/files/figtree-latin-500-normal.woff2";
import f600 from "@fontsource/figtree/files/figtree-latin-600-normal.woff2";
import f700 from "@fontsource/figtree/files/figtree-latin-700-normal.woff2";
import s400 from "@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff2";
import s600 from "@fontsource/source-serif-4/files/source-serif-4-latin-600-normal.woff2";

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
const serif = (weight, size) => `${weight} ${size}px "FP Serif", Georgia, "Times New Roman", serif`;

let quillImg = null;
function quill() {
  if (quillImg || typeof Image === "undefined") return quillImg;
  quillImg = new Image(); quillImg.src = quillUrl;
  return quillImg;
}
let fontsLoading = null;
function loadFonts() {
  if (fontsLoading || typeof FontFace === "undefined" || typeof document === "undefined") return fontsLoading || Promise.resolve();
  fontsLoading = Promise.all([["FP Figtree", 400, f400], ["FP Figtree", 500, f500], ["FP Figtree", 600, f600], ["FP Figtree", 700, f700], ["FP Serif", 400, s400], ["FP Serif", 600, s600]].map(([fam, w, url]) =>
    new FontFace(fam, `url(${url})`, { weight: String(w) }).load().then((f) => document.fonts.add(f)).catch(() => {})));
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
function grain(ctx, t, amount = 1) {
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
  ctx.globalAlpha = T.grain * amount;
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
export async function prepareMap(spec, box) {
  if (spec.region === "city") return prepareStreet(spec, box);
  const region = spec.region === "us" ? "us" : "world";
  const { d3, features } = await geo(region);
  const highlights = (spec.highlight || []).map((n) => ({ name: n, f: findFeature(features, n, region) }));
  let located = (spec.points || []).filter(Boolean);
  if (located.some((p) => p.place || !(isFinite(+p.lat) && isFinite(+p.lon)))) {
    try { const { locateAll } = await import("./geocode.js"); located = await locateAll(located, { near: spec.near }); } catch (e) { /* use what we have */ }
  }
  const points = located.filter((p) => p && p.lat !== null && isFinite(+p.lat) && isFinite(+p.lon)).map((p) => ({ name: p.name, coords: [+p.lon, +p.lat] }));
  const found = highlights.filter((h) => h.f);
  // Draw it on OpenStreetMap when the map server is reachable; the outline
  // map below is the fallback.
  try {
    const osm = await prepareWideOsm(spec, box, { d3, found, points, missing: highlights.filter((h) => !h.f).map((h) => h.name), region });
    if (osm) return osm;
  } catch (e) { /* fall back to the outline map */ }
  const fitParts = [...found.map((h) => mainland(h.f, d3)), ...points.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: p.coords } }))];
  let projection;
  if (region === "us") projection = d3.geoAlbersUsa();
  else projection = d3.geoMercator();
  // the area the map fills: the whole screen, or a box inside a scene
  const frame = box ? [[box.x + 20, box.y + 20], [box.x + box.w - 20, box.y + box.h - 20]] : [[140, 250], [W - 140, H - 150]];
  const zc = box ? [box.x + box.w / 2, box.y + box.h / 2] : [W / 2, (H + 100) / 2];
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
    region, features, projection, path, d3, zc, box: box || null,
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
  // keep clear of the title and caption on a full-screen map
  if (!prep.box) boxes.push({ x0: 0, x1: W, y0: 0, y1: 240 }, { x0: 0, x1: W, y0: H - 150, y1: H });
  // and stay inside the map's area
  const area = prep.box ? { x0: prep.box.x + 10, x1: prep.box.x + prep.box.w - 10, y0: prep.box.y + 10, y1: prep.box.y + prep.box.h - 10 } : { x0: 20, x1: W - 20, y0: 0, y1: H };
  const hit = (b) => b.x0 < area.x0 || b.x1 > area.x1 || b.y0 < area.y0 || b.y1 > area.y1 || boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
  const tries = [[0, 0], [0, 100], [0, -70], [0, 140], [0, -140], [200, 50], [-200, 50], [200, -50], [-200, -50], [0, 210], [0, -210]];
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
  mapLayer(ctx, spec, t, dur, prep);
  title(ctx, t, spec.title);
  if (spec.caption) {
    ctx.save();
    ctx.globalAlpha = easeOut(step(t, 1.6, 0.6));
    ctx.font = font(400, 40); ctx.fillStyle = T.soft; ctx.textBaseline = "alphabetic";
    ctx.fillText(spec.caption, 120, H - 80);
    ctx.restore();
  }
}

// A state or country map on OpenStreetMap: the basemap rendered once, with the
// highlighted countries or states projected onto it as shapes.
async function prepareWideOsm(spec, box, { d3, found, points, missing, region }) {
  const { renderStreetMap } = await import("./streetmap.js");
  const full = !box;
  const width = Math.round(full ? W : box.w), height = Math.round(full ? H : box.h);
  const pad = full ? { top: 260, left: 180, right: 180, bottom: 170 } : { top: 60, left: 60, right: 60, bottom: 60 };
  const parts = [...found.map((h) => mainland(h.f, d3)), ...points.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: p.coords } }))];
  let bounds;
  if (parts.length) {
    let [[w, s], [e, n]] = d3.geoBounds({ type: "FeatureCollection", features: parts });
    if (e < w) e += 360; // crosses the date line
    if (e - w > 150) { w = -170; e = 190; s = -55; n = 75; }
    const minSpan = region === "us" ? 4 : 6;
    if (e - w < minSpan) { const c = (e + w) / 2; w = c - minSpan / 2; e = c + minSpan / 2; }
    if (n - s < minSpan * 0.6) { const c = (n + s) / 2; s = c - minSpan * 0.3; n = c + minSpan * 0.3; }
    bounds = [[w, Math.max(-80, s)], [Math.min(e, 190), Math.min(84, n)]];
  } else bounds = region === "us" ? [[-125, 24], [-66, 50]] : [[-170, -55], [190, 75]];
  const centroids = found.map((h) => d3.geoCentroid(mainland(h.f, d3)));
  const r = await renderStreetMap({ points: points.map((p) => ({ name: p.name, lon: p.coords[0], lat: p.coords[1] })), width, height, pad, bounds, maxZoom: 9, geoms: found.map((h) => h.f.geometry), also: centroids });
  const ox = full ? 0 : box.x, oy = full ? 0 : box.y;
  const out = {
    street: true, wide: true, img: r.img, imgAt: [ox, oy], imgSize: [width, height], region, features: [], missing, estimated: [],
    path: () => () => {}, zc: full ? [W / 2, H / 2] : [box.x + box.w / 2, box.y + box.h / 2], box: box || null,
    shapes: r.rings.map((rings, i) => ({ name: found[i].name, rings: rings.map((ring) => ring.map(([x, y]) => [x + ox, y + oy])) })),
    highlights: found.map((h, i) => ({ name: h.name, f: h.f, label: r.alsoProj[i] ? [r.alsoProj[i][0] + ox, r.alsoProj[i][1] + oy] : null })),
    points: points.map((p, i) => ({ ...p, xy: [r.proj[i][0] + ox, r.proj[i][1] + oy] })),
    measure: null,
  };
  out.labels = placeLabels(out);
  return out;
}

// A street map: the places drawn on a real map of the city, rendered once.
async function prepareStreet(spec, box) {
  const { renderStreetMap, distance } = await import("./streetmap.js");
  const { locateAll } = await import("./geocode.js");
  const located = await locateAll(spec.points || [], { near: spec.near });
  const pts = located.filter((p) => p && isFinite(p.lat) && isFinite(p.lon) && p.lat !== null).map((p) => ({ name: p.name, lat: +p.lat, lon: +p.lon, found: p.found }));
  const missing = located.filter((p) => p && p.lat === null).map((p) => p.name);
  const estimated = pts.filter((p) => p.found === "estimate").map((p) => p.name);
  if (!pts.length) throw new Error(`Couldn't find ${missing.join(", ") || "these places"} on the map.`);
  const full = !box;
  const width = Math.round(full ? W : box.w), height = Math.round(full ? H : box.h);
  const pad = full ? { top: 280, left: 220, right: 220, bottom: 200 } : { top: 80, left: 80, right: 80, bottom: 80 };
  // zoomFrom: start wide (the world, the country, the state or the city) and fall to the street
  const ZOOM_FROM = { world: 1.6, country: 3.4, state: 5.8, city: 10 };
  const ladderFrom = ZOOM_FROM[spec.zoomFrom] != null ? ZOOM_FROM[spec.zoomFrom] : null;
  const r = await renderStreetMap({ points: pts, width, height, pad, zoom: pts.length === 1 ? Number(spec.zoom) || 14.5 : null, ladderFrom });
  const ox = full ? 0 : box.x, oy = full ? 0 : box.y;
  const out = {
    street: true, img: r.img, imgAt: [ox, oy], imgSize: [width, height], region: "city", features: [], highlights: [], missing, estimated,
    path: () => () => {}, zc: full ? [W / 2, H / 2] : [box.x + box.w / 2, box.y + box.h / 2], box: box || null,
    points: pts.map((p, i) => ({ name: p.name, coords: [p.lon, p.lat], xy: [r.proj[i][0] + ox, r.proj[i][1] + oy] })),
    measure: spec.measure && pts.length >= 2 ? distance(pts[0], pts[1]) : null,
    ladder: r.ladder && r.ladder.length ? r.ladder : null, finalZoom: r.zoom,
  };
  out.labels = placeLabels(out);
  return out;
}

// How long the fall from wide to street takes, and where in it we are.
function zoomWindow(prep, dur) {
  if (!prep.ladder) return null;
  const start = 0.3, len = Math.max(2.6, Math.min(6, dur * 0.5));
  return { start, end: start + len, z0: prep.ladder[0].z, z1: prep.finalZoom };
}
// Draw the map at a zoom between two rendered levels: the wider one scaled up
// to fill the frame, the sharper one blended in over the middle.
function drawLadder(ctx, prep, z) {
  const levels = [...prep.ladder, { z: prep.finalZoom, img: prep.img }];
  let i = 0;
  while (i < levels.length - 2 && levels[i + 1].z <= z) i++;
  const [ix, iy] = prep.imgAt, [iw, ih] = prep.imgSize, cx = ix + iw / 2, cy = iy + ih / 2;
  const draw = (lv, alpha) => {
    const k = Math.pow(2, z - lv.z);
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.rect(ix, iy, iw, ih); ctx.clip();
    ctx.drawImage(lv.img, cx - (iw * k) / 2, cy - (ih * k) / 2, iw * k, ih * k);
    ctx.restore();
  };
  draw(levels[i], 1);
  const next = levels[i + 1];
  const f = Math.max(0, Math.min(1, (z - levels[i].z) / (next.z - levels[i].z)));
  if (f > 0) draw(next, f * f * (3 - 2 * f));
}

// The map itself — land, highlights, arrow or route, markers and labels —
// filling either the whole screen or a box inside a scene.
function mapLayer(ctx, spec, t0, dur, prep) {
  const zw = prep.street ? zoomWindow(prep, dur) : null;
  // pins, labels and lines wait until the camera has arrived
  const t = zw ? t0 - zw.end + 0.2 : t0;
  const [zx, zy] = prep.zc;
  const zoom = 1 + 0.05 * easeInOut(Math.max(0, t) / Math.max(1, dur));
  const toScreen = ([x, y]) => [(x - zx) * zoom + zx, (y - zy) * zoom + zy];
  // light under the places the story is about
  if (prep.street) prep.points.forEach((pt, i) => { const [x, y] = toScreen(pt.xy); glow(ctx, x, y, 240, T.glows[i % 2 === 0 ? 0 : 1], easeOut(step(t, 0.9 + i * 0.3, 1.0)) * 0.7, 0.8); });
  prep.highlights.forEach((h, i) => {
    if (!h.label) return;
    const [x, y] = toScreen(h.label);
    glow(ctx, x, y, 320, T.glows[i % 3], easeOut(step(t, 0.5 + i * 0.3, 1.0)) * 0.9, 0.8);
  });
  ctx.save();
  ctx.translate(zx, zy); ctx.scale(zoom, zoom); ctx.translate(-zx, -zy);
  ctx.globalAlpha = easeOut(step(t0, 0, 0.8));
  if (prep.street) {
    // the street map, fading into the background at its edges
    const [ix, iy] = prep.imgAt, [iw, ih] = prep.imgSize;
    if (zw && t0 < zw.end) {
      const u = easeInOut(Math.max(0, (t0 - zw.start) / (zw.end - zw.start)));
      drawLadder(ctx, prep, zw.z0 + (zw.z1 - zw.z0) * u);
    } else ctx.drawImage(prep.img, ix, iy, iw, ih);
    const vg = ctx.createRadialGradient(ix + iw / 2, iy + ih / 2, Math.min(iw, ih) * 0.4, ix + iw / 2, iy + ih / 2, Math.max(iw, ih) * 0.66);
    vg.addColorStop(0, "rgba(11,10,13,0)"); vg.addColorStop(1, "rgba(11,10,13,0.7)");
    ctx.fillStyle = vg; ctx.fillRect(ix, iy, iw, ih);
    if (prep.box) {
      // a map inside a scene fades out at its edges instead of ending in a hard line
      const f = Math.min(140, iw * 0.15, ih * 0.15), bg = "rgba(13,11,15,";
      [[ix, iy, ix + f, iy, ix, iy, f, ih], [ix + iw, iy, ix + iw - f, iy, ix + iw - f, iy, f, ih], [ix, iy, ix, iy + f, ix, iy, iw, f], [ix, iy + ih, ix, iy + ih - f, ix, iy + ih - f, iw, f]]
        .forEach(([x0, y0, x1, y1, rx, ry, rw, rh]) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, bg + "1)"); g.addColorStop(1, bg + "0)"); ctx.fillStyle = g; ctx.fillRect(rx, ry, rw, rh); });
    }
  }
  if (prep.shapes) prep.shapes.forEach((sh, i) => {
    const p = easeOut(step(t, 0.5 + i * 0.3, 0.6));
    if (p <= 0) return;
    ctx.save();
    ctx.beginPath();
    sh.rings.forEach((ring) => ring.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))));
    // translucent, so the cities and roads underneath still read
    ctx.globalAlpha = (0.12 + 0.28 * p) * (i === 0 ? 1 : 0.85);
    ctx.fillStyle = T.hi[i === 0 ? 0 : 1]; ctx.fill("evenodd");
    ctx.globalAlpha = p; ctx.strokeStyle = T.hi[i === 0 ? 0 : 1]; ctx.lineWidth = 3 / zoom; ctx.lineJoin = "round"; ctx.stroke();
    ctx.restore();
  });
  const path = prep.path(ctx);
  ctx.fillStyle = T.land; ctx.strokeStyle = T.landEdge; ctx.lineWidth = 1.2 / zoom;
  prep.features.forEach((f) => { ctx.beginPath(); path(f); ctx.fill(); ctx.stroke(); });
  ctx.globalAlpha = 1;
  if (!prep.street) prep.highlights.forEach((h, i) => {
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
      ctx.setLineDash([10 / zoom, 12 / zoom]); ctx.strokeStyle = prep.street ? T.glows[0] : T.dash; ctx.lineWidth = 4 / zoom;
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
  // route: a dashed path through several named places in order
  const route = (spec.route || []).map(where).filter(Boolean);
  if (route.length >= 2) {
    const p = easeInOut(step(t, 1.2, 0.8 + route.length * 0.6));
    const segs = route.length - 1, along = p * segs;
    ctx.save();
    ctx.setLineDash([10 / zoom, 12 / zoom]); ctx.strokeStyle = prep.street ? T.glows[0] : T.dash; ctx.lineWidth = 4 / zoom; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(route[0][0], route[0][1]);
    let head = route[0];
    for (let i = 0; i < segs; i++) {
      const f = Math.max(0, Math.min(1, along - i));
      if (f <= 0) break;
      head = [route[i][0] + (route[i + 1][0] - route[i][0]) * f, route[i][1] + (route[i + 1][1] - route[i][1]) * f];
      ctx.lineTo(head[0], head[1]);
    }
    ctx.stroke(); ctx.setLineDash([]);
    if (p > 0) { ctx.fillStyle = T.text; ctx.beginPath(); ctx.arc(head[0], head[1], 11 / zoom, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  // distance between the first two places, measured from their coordinates
  if (prep.measure && prep.points.length >= 2) {
    const a = prep.points[0].xy, b = prep.points[1].xy;
    const p = easeInOut(step(t, 1.3, 1.0));
    if (p > 0) {
      ctx.save();
      ctx.setLineDash([12 / zoom, 10 / zoom]); ctx.strokeStyle = T.glows[0]; ctx.lineWidth = 4 / zoom; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p); ctx.stroke();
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
    // on OpenStreetMap maps the pins are red, ringed in white, so they stand out from the streets
    const pin = prep.street ? (i === 0 ? T.glows[0] : i % 2 ? T.glows[1] : T.glows[0]) : T.text;
    ctx.globalAlpha = (1 - pulse) * 0.7 * p; ctx.strokeStyle = prep.street ? pin : T.text; ctx.lineWidth = 3 / zoom;
    ctx.beginPath(); ctx.arc(x, y, (14 + 40 * pulse) / zoom, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = p; ctx.fillStyle = prep.street ? T.text : T.ink;
    ctx.beginPath(); ctx.arc(x, y, ((prep.street ? 16 : 14) * p) / zoom, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pin;
    ctx.beginPath(); ctx.arc(x, y, ((prep.street ? 11 : 9) * p) / zoom, 0, Math.PI * 2); ctx.fill();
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
  if (prep.measure && prep.points.length >= 2) {
    const [ax, ay] = toScreen(prep.points[0].xy), [bx, by] = toScreen(prep.points[1].xy);
    const mp = easeOut(step(t, 2.1, 0.5));
    if (mp > 0) {
      const m = prep.measure, txt = m.mi < 0.2 ? `${Math.round(m.km * 1000)} m apart` : `${m.mi < 10 ? m.mi.toFixed(1) : Math.round(m.mi)} miles apart`;
      ctx.save(); ctx.globalAlpha = mp;
      ctx.font = font(600, 30); ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const w = ctx.measureText(txt).width + 36, cx = (ax + bx) / 2, cy = (ay + by) / 2;
      ctx.fillStyle = "rgba(11,10,13,0.85)"; roundRect(ctx, cx - w / 2, cy - 26, w, 52, 26); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = T.text; ctx.fillText(txt, cx, cy + 1);
      ctx.restore();
    }
  }
  if (prep.street) {
    // OpenStreetMap's licence asks for this credit wherever the map is shown
    const bx = prep.box ? prep.box.x + prep.box.w - 14 : W - 180, by = prep.box ? prep.box.y + prep.box.h - 12 : H - 34;
    ctx.save(); ctx.font = font(400, prep.box ? 16 : 20); ctx.fillStyle = "rgba(255,255,255,0.45)"; ctx.textAlign = "right"; ctx.textBaseline = "bottom";
    ctx.fillText("© OpenStreetMap contributors", bx, by); ctx.restore();
  }
}

// ---------- scene: an animation Clip Studio composes itself ----------
// A scene is a list of elements, each placed in a box (percent of the frame)
// and brought in on a cue word from the narration it plays over.

export const ICON_NAMES = Object.keys(ICONS);
export const SCENE_TYPES = ["text", "number", "icon", "shape", "arrow", "person", "quote", "document", "splitbar", "list", "map", "bars", "timeline"];

const pathCache = {};
function iconPaths(name) {
  if (typeof Path2D === "undefined") return [];
  if (!pathCache[name]) {
    const ic = ICONS[name] || { fill: [], line: [] };
    pathCache[name] = { fill: ic.fill.map((d) => new Path2D(d)), line: ic.line.map((d) => new Path2D(d)) };
  }
  return pathCache[name];
}
const toneOf = (c) => ({ white: T.text, soft: T.soft, red: T.glows[0], blue: T.glows[1], peach: T.glows[2] })[c] || T.text;
const SIZES = { xl: 112, l: 76, m: 52, s: 36, kicker: 28 };
const boxPx = (b) => {
  const [x, y, w, h] = (Array.isArray(b) && b.length === 4 ? b : [10, 10, 80, 80]).map((v) => Math.max(0, Math.min(100, Number(v) || 0)));
  return { x: (x / 100) * W, y: (y / 100) * H, w: Math.max(20, (w / 100) * W), h: Math.max(20, (h / 100) * H) };
};

// When each element arrives: at its cue word, read at the narration's pace.
function sceneTimes(spec, dur) {
  const cov = String(spec.covers || "").toLowerCase().replace(/[^a-z0-9$%.' ]/g, " ").split(/\s+/).filter(Boolean);
  const els = spec.elements || [];
  return els.map((el, i) => {
    const find = (cue) => {
      const want = String(cue || "").toLowerCase().replace(/[^a-z0-9$%.' ]/g, " ").split(/\s+/).filter(Boolean);
      if (!want.length || !cov.length) return null;
      for (let k = 0; k + want.length <= cov.length; k++) if (want.every((w, j) => cov[k + j] === w)) return Math.max(0, (k / cov.length) * dur - 0.25);
      return null;
    };
    const start = find(el.cue) ?? (isFinite(+el.at) ? Math.min(dur - 0.5, +el.at) : Math.min(dur - 0.5, 0.2 + i * 0.35));
    const end = find(el.exitCue);
    return { start, end: end != null && end > start ? end : null };
  });
}

function fitLines(ctx, text, box, size, weight, minSize = 22) {
  let s = size, lines;
  for (;;) {
    ctx.font = font(weight, s);
    lines = wrap(ctx, text, box.w);
    if ((lines.length * s * 1.15 <= box.h && lines.every((l) => ctx.measureText(l).width <= box.w)) || s <= minSize) break;
    s = Math.max(minSize, Math.floor(s * 0.92));
  }
  return { lines, size: s };
}

function textIn(ctx, text, box, { size = "m", weight = 500, align = "left", color = "white", valign = "top", reveal = 1, highlight, highlightColor = "red" } = {}) {
  const kicker = size === "kicker";
  const str = kicker ? String(text || "").toUpperCase() : String(text || "");
  const { lines, size: s } = fitLines(ctx, str, box, SIZES[size] || (isFinite(+size) ? +size : 52), kicker ? 600 : weight);
  ctx.font = font(kicker ? 600 : weight, s);
  if (kicker && "letterSpacing" in ctx) ctx.letterSpacing = "5px";
  ctx.textBaseline = "top"; ctx.textAlign = "left";
  const lh = s * 1.15, total = lines.length * lh;
  let y = valign === "middle" ? box.y + (box.h - total) / 2 : valign === "bottom" ? box.y + box.h - total : box.y;
  let shown = Math.floor(str.length * reveal), used = 0;
  const hl = highlight ? String(highlight).toLowerCase() : null;
  lines.forEach((l) => {
    const part = l.slice(0, Math.max(0, shown - used)); used += l.length + 1;
    const w = ctx.measureText(l).width;
    const x = align === "center" ? box.x + (box.w - w) / 2 : align === "right" ? box.x + box.w - w : box.x;
    // colour the highlighted words, if any
    if (hl && l.toLowerCase().includes(hl)) {
      const i = l.toLowerCase().indexOf(hl);
      const pre = part.slice(0, i), mid = part.slice(i, i + hl.length), post = part.slice(i + hl.length);
      let cx = x;
      ctx.fillStyle = toneOf(color); ctx.fillText(pre, cx, y); cx += ctx.measureText(l.slice(0, i)).width;
      ctx.fillStyle = toneOf(highlightColor); ctx.fillText(mid, cx, y); cx += ctx.measureText(l.slice(i, i + hl.length)).width;
      ctx.fillStyle = toneOf(color); ctx.fillText(post, cx, y);
    } else { ctx.fillStyle = toneOf(color); ctx.fillText(part, x, y); }
    y += lh;
  });
  if (kicker && "letterSpacing" in ctx) ctx.letterSpacing = "0px";
}

const ENTERS = ["fade", "rise", "slide-left", "slide-right", "pop", "wipe", "draw", "type", "none"];
function drawElement(ctx, el, lt, box, scene) {
  const p = el.enter === "none" ? 1 : easeOut(step(lt, 0, el.type === "arrow" || el.enter === "draw" ? 1.0 : 0.6));
  const c = toneOf(el.color || (el.type === "icon" ? "white" : "white"));
  switch (el.type) {
    case "text":
      textIn(ctx, el.text, box, { size: el.size, weight: el.weight || 500, align: el.align, color: el.color || "white", valign: el.valign, reveal: el.enter === "type" ? clamp01(lt / Math.max(0.6, String(el.text || "").length * 0.035)) : 1, highlight: el.highlight, highlightColor: el.highlightColor });
      break;
    case "number": {
      const v = Number(el.value) || 0, d = decimalsOf(el.value);
      const cp = easeOut(step(lt, 0, 1.4));
      textIn(ctx, `${el.prefix || ""}${formatNumber(v * cp, d)}${el.suffix || ""}`, box, { size: el.size || "xl", weight: 500, align: el.align || "left", color: el.color || "white", valign: el.valign || "middle" });
      break;
    }
    case "icon": {
      drawIcon(ctx, el, box, lt);
      break;
    }
    case "shape": {
      const dp = el.enter === "draw" ? easeInOut(step(lt, 0, 1.0)) : 1;
      ctx.save();
      if (el.shape === "circle") {
        const r = Math.min(box.w, box.h) / 2, cx = box.x + box.w / 2, cy = box.y + box.h / 2;
        ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * dp);
        if (el.fill === "solid") { ctx.fillStyle = c; ctx.fill(); } else { ctx.strokeStyle = c; ctx.lineWidth = 4; ctx.stroke(); }
      } else if (el.shape === "line") {
        ctx.strokeStyle = c; ctx.lineWidth = el.thickness || 3; if (el.dashed) ctx.setLineDash([10, 12]);
        ctx.beginPath(); ctx.moveTo(box.x, box.y + box.h / 2); ctx.lineTo(box.x + box.w * dp, box.y + box.h / 2); ctx.stroke();
      } else {
        const w = box.w * (el.enter === "draw" ? dp : 1);
        if (el.fill === "fade") {
          const g = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
          g.addColorStop(0, hexA(c.startsWith("#") ? c : "#FFFFFF", 0)); g.addColorStop(1, hexA(c.startsWith("#") ? c : "#FFFFFF", 0.9));
          ctx.fillStyle = g; ctx.fillRect(box.x, box.y, w, box.h);
          ctx.fillStyle = c; ctx.fillRect(box.x, box.y + box.h - 4, w, 4);
        } else if (el.fill === "glass") {
          ctx.fillStyle = "rgba(255,255,255,0.06)"; roundRect(ctx, box.x, box.y, w, box.h, 18); ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,0.14)"; ctx.lineWidth = 1.5; ctx.stroke();
        } else if (el.fill === "solid") { ctx.fillStyle = c; roundRect(ctx, box.x, box.y, w, box.h, 12); ctx.fill(); }
        else { ctx.strokeStyle = c; ctx.lineWidth = 3; roundRect(ctx, box.x, box.y, w, box.h, 12); ctx.stroke(); }
      }
      ctx.restore();
      break;
    }
    case "arrow": {
      const pt = (v) => [(Number(v && v[0]) / 100) * W, (Number(v && v[1]) / 100) * H];
      const a = pt(el.from), b = pt(el.to);
      const bend = Number(el.curve) || 0;
      const mx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * bend * 0.5, my = (a[1] + b[1]) / 2 + (b[0] - a[0]) * bend * 0.5;
      const q = (u) => [(1 - u) * (1 - u) * a[0] + 2 * (1 - u) * u * mx + u * u * b[0], (1 - u) * (1 - u) * a[1] + 2 * (1 - u) * u * my + u * u * b[1]];
      const dp = easeInOut(step(lt, 0, 1.0));
      ctx.save();
      ctx.strokeStyle = c; ctx.lineWidth = 4; ctx.lineCap = "round"; if (el.dashed !== false) ctx.setLineDash([10, 12]);
      ctx.beginPath(); for (let i = 0; i <= 50 * dp; i++) { const [x, y] = q(i / 50); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke();
      ctx.setLineDash([]);
      const [hx, hy] = q(dp), [px, py] = q(Math.max(0, dp - 0.02));
      if (dp >= 0.98) {
        const ang = Math.atan2(hy - py, hx - px);
        ctx.fillStyle = c; ctx.beginPath();
        ctx.moveTo(hx + Math.cos(ang) * 16, hy + Math.sin(ang) * 16);
        ctx.lineTo(hx + Math.cos(ang + 2.5) * 18, hy + Math.sin(ang + 2.5) * 18);
        ctx.lineTo(hx + Math.cos(ang - 2.5) * 18, hy + Math.sin(ang - 2.5) * 18); ctx.closePath(); ctx.fill();
      } else if (dp > 0) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(hx, hy, 9, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
      break;
    }
    case "person": {
      const r = Math.min(box.h * 0.32, box.w * 0.3);
      const cx = box.x + box.w / 2, cy = box.y + r + 4;
      const initials = String(el.initials || el.name || "").split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
      ctx.save();
      const g = ctx.createLinearGradient(0, cy - r, 0, cy + r);
      g.addColorStop(0, hexA(toneOf(el.color || "red"), 0.15)); g.addColorStop(1, hexA(toneOf(el.color || "red"), 0.75));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = font(500, r * 0.8); ctx.fillStyle = T.text; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(initials, cx, cy + 2);
      ctx.restore();
      const rest = { x: box.x, y: cy + r + 24, w: box.w, h: box.y + box.h - (cy + r + 24) };
      textIn(ctx, el.name, { ...rest, h: Math.min(rest.h, 70) }, { size: "m", weight: 600, align: "center" });
      if (el.role) textIn(ctx, el.role, { ...rest, y: rest.y + 66, h: Math.max(30, rest.h - 66) }, { size: "s", weight: 400, align: "center", color: "soft" });
      break;
    }
    case "quote": {
      ctx.save();
      ctx.font = font(500, 160); ctx.fillStyle = toneOf(el.color || "red"); ctx.textBaseline = "top";
      ctx.fillText("“", box.x - 8, box.y - 40);
      ctx.restore();
      const body = { x: box.x, y: box.y + 90, w: box.w, h: box.h - 160 };
      textIn(ctx, el.text, body, { size: el.size || "l", weight: 500, reveal: el.enter === "type" ? clamp01(lt / Math.max(0.8, String(el.text || "").length * 0.03)) : 1, highlight: el.highlight, highlightColor: el.highlightColor });
      if (el.speaker) {
        ctx.save(); ctx.globalAlpha *= easeOut(step(lt, 0.8, 0.5));
        textIn(ctx, `— ${el.speaker}`, { x: box.x, y: box.y + box.h - 56, w: box.w, h: 56 }, { size: "s", weight: 500, color: "soft" });
        ctx.restore();
      }
      break;
    }
    case "document": {
      drawDocument(ctx, el, box, lt);
      break;
    }
    case "splitbar": {
      const parts = (el.parts || []).filter((x) => x && isFinite(+x.value) && +x.value > 0).slice(0, 5);
      const total = parts.reduce((a, x) => a + +x.value, 0) || 1;
      const bh = Math.min(90, box.h * 0.35), by = box.y + (el.title ? 70 : 0) + 60;
      if (el.title) textIn(ctx, el.title, { x: box.x, y: box.y, w: box.w, h: 60 }, { size: "m", weight: 500 });
      const gp = easeInOut(step(lt, 0.2, 1.2));
      let x = box.x;
      parts.forEach((pt, i) => {
        const w = (box.w * +pt.value) / total;
        const col = toneOf(pt.color || ["red", "blue", "soft", "peach", "white"][i]);
        ctx.save();
        const g = ctx.createLinearGradient(0, by, 0, by + bh);
        g.addColorStop(0, hexA(col.startsWith("#") ? col : "#FFFFFF", 0.15)); g.addColorStop(1, hexA(col.startsWith("#") ? col : "#FFFFFF", 0.95));
        ctx.fillStyle = g; ctx.fillRect(x + 2, by, Math.max(0, w * gp - 4), bh);
        ctx.globalAlpha *= easeOut(step(lt, 1.0 + i * 0.15, 0.5));
        ctx.font = font(600, 44); ctx.fillStyle = T.text; ctx.textBaseline = "top";
        const align = i === parts.length - 1 && parts.length > 1 ? "right" : "left";
        ctx.textAlign = align;
        const tx = align === "right" ? x + w - 4 : x + 4;
        ctx.fillText(formatNumber(+pt.value, decimalsOf(pt.value)) + (el.unit || ""), tx, by + bh + 18);
        ctx.font = font(400, 30); ctx.fillStyle = T.soft;
        ctx.fillText(pt.label || "", tx, by + bh + 72);
        ctx.restore();
        x += w;
      });
      break;
    }
    case "list": {
      const items = (el.items || []).slice(0, 7).map((it) => (typeof it === "string" ? { text: it } : it));
      const rowH = Math.min(110, box.h / Math.max(1, items.length));
      items.forEach((it, i) => {
        const ip = easeOut(step(lt, i * 0.45, 0.5));
        if (ip <= 0) return;
        ctx.save(); ctx.globalAlpha *= ip; ctx.translate(-24 * (1 - ip), 0);
        const y = box.y + i * rowH;
        ctx.fillStyle = toneOf(el.color || "red");
        if (el.numbered) { ctx.font = font(600, 40); ctx.textBaseline = "top"; ctx.fillText(String(i + 1), box.x, y + 4); }
        else { ctx.beginPath(); ctx.arc(box.x + 10, y + rowH * 0.32, 8, 0, Math.PI * 2); ctx.fill(); }
        textIn(ctx, it.text, { x: box.x + 56, y, w: box.w - 56, h: rowH - 10 }, { size: el.size || "m", weight: 400 });
        ctx.restore();
      });
      break;
    }
    case "map": {
      const mp = scene.maps && scene.maps[el._i];
      if (!mp) break;
      ctx.save();
      roundRect(ctx, box.x, box.y, box.w, box.h, el.frame === false ? 0 : 20); ctx.clip();
      mapLayer(ctx, el, lt, scene.dur, mp);
      ctx.restore();
      break;
    }
    case "bars": {
      const items = (el.items || []).filter((i) => i && i.label != null).slice(0, 6);
      const max = Math.max(...items.map((i) => Math.max(0, Number(i.value) || 0)), 1);
      const order = items.map((it, i) => [Math.max(0, Number(it.value) || 0), i]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
      const rowH = box.h / Math.max(1, items.length), bh = rowH * 0.62, lw = box.w * 0.3, vw = 200, mw = box.w - lw - vw;
      const unit = String(el.unit || "");
      items.forEach((it, i) => {
        const y = box.y + i * rowH, v = Math.max(0, Number(it.value) || 0), bp = easeInOut(step(lt, 0.2 + i * 0.15, 1.0));
        const col = T.bars[Math.min(T.bars.length - 1, order.indexOf(i))];
        textIn(ctx, it.label, { x: box.x, y, w: lw - 20, h: bh }, { size: "s", weight: 500, valign: "middle" });
        const g = ctx.createLinearGradient(0, y, 0, y + bh);
        g.addColorStop(0, hexA(col, 0)); g.addColorStop(0.55, hexA(col, 0.35)); g.addColorStop(1, hexA(col, 0.95));
        const w = Math.max(6, (v / max) * mw * bp);
        ctx.fillStyle = g; ctx.fillRect(box.x + lw, y, w, bh); ctx.fillStyle = col; ctx.fillRect(box.x + lw, y + bh - 4, w, 4);
        const num = formatNumber(v * bp, decimalsOf(it.value));
        textIn(ctx, unit.startsWith("$") ? `$${num}${unit.slice(1)}` : `${num}${unit.length <= 2 ? unit : unit ? " " + unit : ""}`, { x: box.x + lw + w + 16, y, w: vw, h: bh }, { size: "s", weight: 600, valign: "middle" });
      });
      break;
    }
    case "timeline": {
      const ev = (el.events || []).filter((e) => e && (e.date || e.text)).slice(0, 6);
      if (!ev.length) break;
      const slot = box.w / ev.length, y = box.y + box.h * 0.42;
      const lp = easeInOut(step(lt, 0.2, 0.4 + ev.length * 0.45));
      const xs = ev.map((_, i) => box.x + slot * (i + 0.5));
      ctx.save(); ctx.setLineDash([10, 12]); ctx.strokeStyle = T.dash; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(xs[0], y); ctx.lineTo(xs[0] + (xs[xs.length - 1] - xs[0]) * lp, y); ctx.stroke(); ctx.restore();
      ev.forEach((e, i) => {
        const u = ev.length > 1 ? i / (ev.length - 1) : 0;
        const ep = easeOut(step(lt, 0.2 + u * (0.4 + ev.length * 0.45) - 0.05, 0.5));
        if (ep <= 0) return;
        ctx.save(); ctx.globalAlpha *= ep;
        ctx.fillStyle = T.text; ctx.beginPath(); ctx.arc(xs[i], y, i === ev.length - 1 ? 13 : 9, 0, Math.PI * 2); ctx.fill();
        textIn(ctx, e.date, { x: xs[i] - slot / 2 + 10, y: y - 90, w: slot - 20, h: 60 }, { size: "s", weight: 600, align: "center", valign: "bottom" });
        textIn(ctx, e.text, { x: xs[i] - slot / 2 + 10, y: y + 34, w: slot - 20, h: box.y + box.h - y - 34 }, { size: 30, weight: 400, align: "center", color: "soft" });
        ctx.restore();
      });
      break;
    }
    default:
  }
}


// Icons: Phosphor duotone, drawn as a lit object — a glass disc with a rim of
// light, a coloured glow, the soft inner shape in colour, the outline in white.
function drawIcon(ctx, el, box, lt) {
  const { fill, line } = iconPaths(el.name);
  if (!fill.length && !line.length) return;
  const tone = toneOf(el.color && el.color !== "white" ? el.color : "red");
  const sz = Math.min(box.w, box.h), cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const badge = el.badge !== false;
  ctx.save();
  if (badge) {
    const r = sz / 2;
    glow(ctx, cx, cy + r * 0.1, r * 2.1, tone, 0.75, 0.9);
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.45, r * 0.1, cx, cy, r);
    g.addColorStop(0, "rgba(255,255,255,0.16)"); g.addColorStop(0.6, "rgba(255,255,255,0.05)"); g.addColorStop(1, "rgba(255,255,255,0.02)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    const rim = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
    rim.addColorStop(0, "rgba(255,255,255,0.45)"); rim.addColorStop(0.5, "rgba(255,255,255,0.08)"); rim.addColorStop(1, hexA(tone, 0.5));
    ctx.strokeStyle = rim; ctx.lineWidth = 2; ctx.stroke();
  }
  const isz = badge ? sz * 0.66 : sz, k = isz / 256;
  ctx.translate(cx - isz / 2, cy - isz / 2); ctx.scale(k, k);
  // the soft inner shape: a gradient in the icon's colour, fully opaque so it reads
  const fg = ctx.createLinearGradient(0, 0, 0, 256);
  fg.addColorStop(0, hexA(tone, 0.8)); fg.addColorStop(1, hexA(tone, 1));
  ctx.fillStyle = fg; fill.forEach((pth) => ctx.fill(pth));
  // the outline: white, with a little light around it
  ctx.shadowColor = hexA(tone, 0.8); ctx.shadowBlur = 14;
  ctx.fillStyle = T.text; line.forEach((pth) => ctx.fill(pth));
  ctx.restore();
}

// Paper: warm off-white with fibres and blotches, a crease, darker edges, a
// soft shadow under it and a slight tilt, set in a serif like a real filing.
let paperTile = null;
function paperTexture() {
  if (paperTile || typeof document === "undefined") return paperTile;
  const n = 512, c = document.createElement("canvas"); c.width = c.height = n;
  const g = c.getContext("2d"); if (!g) return null;
  const img = g.createImageData(n, n);
  let seed = 987654;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) & 0xffff) / 0xffff;
  // fine speckle
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 236 + (rnd() - 0.5) * 26;
    img.data[i] = v; img.data[i + 1] = v - 3; img.data[i + 2] = v - 10; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // fibres
  g.globalAlpha = 0.07; g.strokeStyle = "#6b5a45"; g.lineWidth = 0.8;
  for (let i = 0; i < 260; i++) {
    const x = rnd() * n, y = rnd() * n, a = rnd() * Math.PI, l = 6 + rnd() * 22;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (rnd() - 0.5) * 6, y + Math.sin(a) * l * 0.5 + (rnd() - 0.5) * 6, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  // soft blotches
  for (let i = 0; i < 40; i++) {
    const x = rnd() * n, y = rnd() * n, r = 20 + rnd() * 70;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(120,95,60,${0.03 + rnd() * 0.04})`); rg.addColorStop(1, "rgba(120,95,60,0)");
    g.globalAlpha = 1; g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  paperTile = c;
  return c;
}

function drawDocument(ctx, el, box, lt) {
  const tilt = (isFinite(+el.tilt) ? +el.tilt : -1.2) * Math.PI / 180;
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(tilt); ctx.translate(-cx, -cy);
  // shadow under the sheet
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = 60; ctx.shadowOffsetY = 26;
  ctx.fillStyle = "#E9E3D8"; ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.restore();
  // paper
  ctx.save();
  ctx.beginPath(); ctx.rect(box.x, box.y, box.w, box.h); ctx.clip();
  const tile = paperTexture();
  if (tile) { ctx.fillStyle = ctx.createPattern(tile, "repeat"); ctx.translate(box.x, box.y); ctx.fillRect(0, 0, box.w, box.h); ctx.translate(-box.x, -box.y); }
  // light falling across it, darker at the edges
  const lg = ctx.createRadialGradient(box.x + box.w * 0.4, box.y + box.h * 0.25, 40, box.x + box.w * 0.5, box.y + box.h * 0.5, Math.max(box.w, box.h) * 0.8);
  lg.addColorStop(0, "rgba(255,252,245,0.25)"); lg.addColorStop(0.7, "rgba(0,0,0,0)"); lg.addColorStop(1, "rgba(60,40,20,0.22)");
  ctx.fillStyle = lg; ctx.fillRect(box.x, box.y, box.w, box.h);
  // a fold across the page
  const fy = box.y + box.h * 0.36;
  const fg = ctx.createLinearGradient(0, fy - 14, 0, fy + 14);
  fg.addColorStop(0, "rgba(0,0,0,0)"); fg.addColorStop(0.48, "rgba(70,50,30,0.12)"); fg.addColorStop(0.52, "rgba(255,255,255,0.35)"); fg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = fg; ctx.fillRect(box.x, fy - 14, box.w, 28);
  ctx.restore();
  // contents
  const pad = Math.max(36, box.w * 0.07), inner = { x: box.x + pad, y: box.y + pad, w: box.w - pad * 2, h: box.h - pad * 2 };
  const ink = "#1E1A16";
  let y = inner.y;
  ctx.textBaseline = "top"; ctx.textAlign = "left";
  if (el.title) {
    ctx.font = serif(600, 34); ctx.fillStyle = ink;
    wrap(ctx, el.title, inner.w).slice(0, 2).forEach((l) => { ctx.fillText(l, inner.x, y); y += 42; });
    y += 10;
    ctx.fillStyle = "rgba(30,26,22,0.55)"; ctx.fillRect(inner.x, y, inner.w, 2); y += 26;
  }
  const hlSet = new Set([].concat(el.highlight == null ? [] : el.highlight).map(Number));
  (el.lines || []).slice(0, 10).forEach((ln, i) => {
    ctx.font = serif(400, 30);
    const ls = wrap(ctx, ln, inner.w).slice(0, 3);
    if (y + ls.length * 40 > inner.y + inner.h) return;
    if (hlSet.has(i)) {
      // a marker stroke: uneven edges, multiplied into the paper
      const hp = easeInOut(step(lt, 0.7, 0.9));
      ctx.save();
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = hexA(toneOf(el.highlightColor || "red"), 0.42);
      ls.forEach((l, k) => {
        const w = (ctx.measureText(l).width + 16) * hp, yy = y + k * 40 - 3;
        ctx.beginPath();
        ctx.moveTo(inner.x - 8, yy + 2);
        for (let xx = 0; xx <= w; xx += 24) ctx.lineTo(inner.x - 8 + xx, yy + Math.sin(xx * 0.13 + i) * 1.6);
        ctx.lineTo(inner.x - 8 + w, yy + 38);
        for (let xx = w; xx >= 0; xx -= 24) ctx.lineTo(inner.x - 8 + xx, yy + 38 + Math.sin(xx * 0.11 + k) * 1.8);
        ctx.closePath(); ctx.fill();
      });
      ctx.restore();
    }
    ctx.fillStyle = hlSet.size && !hlSet.has(i) ? "rgba(30,26,22,0.62)" : ink;
    ls.forEach((l, k) => ctx.fillText(l, inner.x, y + k * 40));
    y += ls.length * 40 + 16;
  });
  ctx.restore();
}


// ---------- camera ----------
// Nothing sits dead still: every animation settles in from a slight push,
// keeps drifting like a hand-held camera, and scenes can be directed to move
// in on an element when the narrator reaches it, softening the rest.

const ease2 = (a, b, u) => a + (b - a) * easeInOut(u);
function drift(t) {
  return { dx: Math.sin(t * 0.52) * 7 + Math.sin(t * 1.3) * 1.5, dy: Math.cos(t * 0.41) * 5 + Math.cos(t * 1.1) * 1.2, rot: Math.sin(t * 0.33) * 0.0028 };
}
function clampView(v) {
  const z = Math.max(1, v.z), hw = W / (2 * z), hh = H / (2 * z);
  return { ...v, z, x: Math.min(W - hw, Math.max(hw, v.x)), y: Math.min(H - hh, Math.max(hh, v.y)) };
}
// The camera for plain layouts: settle in, then a slow push.
function simpleCamera(t, dur) {
  const z = t < 1.8 ? ease2(1.09, 1.025, t / 1.8) : 1.025 + 0.03 * easeInOut((t - 1.8) / Math.max(1, dur - 1.8));
  return { ...clampView({ z, x: W / 2 + 30 * (1 - easeOut(t / 1.8)), y: H / 2 + 16 * (1 - easeOut(t / 1.8)) }), ...drift(t), focus: null, focusAmt: 0 };
}
// The camera for a scene: its own moves if it has them, else settle and push toward the content.
function sceneCamera(spec, t, dur, times, boxes) {
  const centre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  let all = { x: W / 2, y: H / 2 };
  if (boxes.length) {
    const x0 = Math.min(...boxes.map((b) => b.x)), x1 = Math.max(...boxes.map((b) => b.x + b.w));
    const y0 = Math.min(...boxes.map((b) => b.y)), y1 = Math.max(...boxes.map((b) => b.y + b.h));
    all = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  }
  const startV = { z: 1.12, x: W / 2 + 50, y: H / 2 + 26 };
  const wide = { z: 1.03, x: W / 2 + (all.x - W / 2) * 0.3, y: H / 2 + (all.y - H / 2) * 0.3 };
  const moves = (Array.isArray(spec.camera) ? spec.camera : []).map((m) => {
    if (!m) return null;
    const when = m.cue ? cueTime(spec, m.cue, dur) : isFinite(+m.at) ? +m.at : null;
    if (when == null) return null;
    const idx = Number(m.focus) - 1;
    const b = boxes[idx];
    const target = b && m.focus !== "all"
      ? { z: Math.max(1.05, Math.min(1.8, Number(m.zoom) || 1.35)), ...centre(b), focus: idx }
      : { z: Math.max(1, Math.min(1.3, Number(m.zoom) || 1.03)), x: wide.x, y: wide.y, focus: null };
    return { when, target: clampView(target) };
  }).filter(Boolean).sort((a, b) => a.when - b.when);
  // walk the keyframes
  let v = clampView(startV), focus = null, focusAmt = 0;
  const settle = clampView(wide);
  const segs = [{ when: 0, dur: 1.8, target: settle }, ...moves.map((m) => ({ when: m.when, dur: 1.3, target: m.target }))];
  let last = 0;
  segs.forEach((sg) => {
    if (t < sg.when) return;
    const u = Math.min(1, (t - sg.when) / sg.dur);
    const from = { ...v };
    v = { z: ease2(from.z, sg.target.z, u), x: ease2(from.x, sg.target.x, u), y: ease2(from.y, sg.target.y, u) };
    if (u >= 1) v = { z: sg.target.z, x: sg.target.x, y: sg.target.y };
    focus = sg.target.focus != null ? sg.target.focus : null;
    focusAmt = focus != null ? easeInOut(u) : 0;
    last = sg.when + sg.dur;
  });
  // keep moving after the last move: a slow push toward wherever we are
  if (t > last) v = { ...v, z: v.z + 0.035 * easeInOut((t - last) / Math.max(1, dur - last)) };
  return { ...clampView(v), ...drift(t), focus, focusAmt };
}
function applyCamera(ctx, cam, depth = 1) {
  const z = 1 + (cam.z - 1) * depth, x = W / 2 + (cam.x - W / 2) * depth, y = H / 2 + (cam.y - H / 2) * depth;
  ctx.translate(W / 2 + cam.dx * depth, H / 2 + cam.dy * depth);
  ctx.rotate(cam.rot * depth);
  ctx.scale(z, z);
  ctx.translate(-x, -y);
}
function cueTime(spec, cue, dur) {
  const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9$%.' ]/g, " ").split(/\s+/).filter(Boolean);
  const cov = norm(spec.covers), want = norm(cue);
  if (!want.length || !cov.length) return null;
  for (let k = 0; k + want.length <= cov.length; k++) if (want.every((w, j) => cov[k + j] === w)) return Math.max(0, (k / cov.length) * dur - 0.25);
  return null;
}

function drawScene(ctx, spec, t, dur, prep) {
  base(ctx);
  const els = (spec.elements || []).slice(0, 16);
  const times = (prep && prep.times) || sceneTimes(spec, dur);
  // light: given by the scene, or behind the first big element
  const firstAt = times.length ? Math.min(...times.map((x) => x.start)) : 0;
  const glows = Array.isArray(spec.glows) && spec.glows.length ? spec.glows : [{ x: 62, y: 52, color: "red", size: "l" }, { x: 36, y: 48, color: "blue", size: "m" }];
  const boxes = els.map((el) => boxPx(el.box));
  const cam = spec.camera === "none" ? { z: 1, x: W / 2, y: H / 2, dx: 0, dy: 0, rot: 0, focus: null, focusAmt: 0 } : sceneCamera(spec, t, dur, times, boxes);
  // the light sits further back, so it moves less than the elements (parallax)
  ctx.save();
  applyCamera(ctx, cam, 0.4);
  glows.slice(0, 4).forEach((g, i) => glow(ctx, (Number(g.x) / 100) * W + Math.sin(t * 0.4 + i) * 14, (Number(g.y) / 100) * H, ({ s: 200, m: 300, l: 420 })[g.size] || 300, toneOf(g.color || "red"), easeOut(step(t, firstAt, 1.4)) * (g.strength || 1), 0.7));
  ctx.restore();
  ctx.save();
  applyCamera(ctx, cam, 1);
  els.forEach((el, i) => {
    const { start, end } = times[i] || { start: 0, end: null };
    const lt = t - start;
    if (lt < 0) return;
    const box = boxPx(el.box);
    const enter = ENTERS.includes(el.enter) ? el.enter : el.type === "arrow" || el.type === "shape" && el.shape === "line" ? "draw" : "rise";
    const p = enter === "none" ? 1 : easeOut(step(lt, 0, 0.6));
    const out = end != null ? 1 - easeOut(step(t, end, 0.4)) : 1;
    if (out <= 0) return;
    ctx.save();
    // while the camera is on one element, the others fall softly out of focus
    const soft = cam.focus != null && cam.focus !== i ? cam.focusAmt : 0;
    ctx.globalAlpha = (enter === "draw" || enter === "wipe" ? Math.min(1, p * 3) : p) * out * (1 - 0.4 * soft);
    if (soft > 0.02 && "filter" in ctx) ctx.filter = `blur(${(soft * 5).toFixed(1)}px)`;
    if (enter === "rise") ctx.translate(0, 28 * (1 - p));
    if (enter === "slide-left") ctx.translate(-70 * (1 - p), 0);
    if (enter === "slide-right") ctx.translate(70 * (1 - p), 0);
    if (enter === "pop") { const k = 0.8 + 0.2 * p + Math.sin(p * Math.PI) * 0.04; ctx.translate(box.x + box.w / 2, box.y + box.h / 2); ctx.scale(k, k); ctx.translate(-(box.x + box.w / 2), -(box.y + box.h / 2)); }
    if (enter === "wipe") { ctx.beginPath(); ctx.rect(box.x - 10, box.y - 10, (box.w + 20) * easeInOut(step(lt, 0, 0.8)), box.h + 20); ctx.clip(); }
    drawElement(ctx, { ...el, _i: i, enter }, lt, box, { maps: prep && prep.maps, dur });
    ctx.restore();
  });
  ctx.restore();
  if (spec.source) sourceLine(ctx, t, spec.source);
}

export async function prepareScene(spec) {
  const maps = {};
  await Promise.all((spec.elements || []).map(async (el, i) => {
    if (el && el.type === "map") { try { maps[i] = await prepareMap(el, boxPx(el.box)); } catch (e) { /* map left out */ } }
  }));
  const missing = Object.values(maps).flatMap((m) => m.missing || []);
  return { maps, missing };
}

// ---------- public ----------

export async function prepare(spec) {
  if (spec && spec.kind === "map") return prepareMap(spec);
  if (spec && spec.kind === "scene") return prepareScene(spec);
  return null;
}

// One frame at time t (seconds) of an animation lasting dur seconds.
export function drawFrame(ctx, spec, t, dur, prep) {
  ctx.save();
  ctx.textAlign = "left";
  if (spec.kind === "scene") drawScene(ctx, spec, t, dur, prep);
  else {
    // ready-made layouts: the whole frame on a gently moving camera
    base(ctx);
    ctx.save();
    applyCamera(ctx, simpleCamera(t, dur), 1);
    if (spec.kind === "number") drawNumber(ctx, spec, t);
    else if (spec.kind === "bars") drawBars(ctx, spec, t);
    else if (spec.kind === "timeline") drawTimeline(ctx, spec, t);
    else if (spec.kind === "card") drawCard(ctx, spec, t);
    else if (spec.kind === "map") drawMap(ctx, spec, t, dur, prep);
    ctx.restore();
  }
  // a map carries detail of its own, so it gets about half the grain
  const hasMap = spec.kind === "map" || (spec.kind === "scene" && (spec.elements || []).some((e) => e && e.type === "map"));
  grain(ctx, t, hasMap ? 0.45 : 1);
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
