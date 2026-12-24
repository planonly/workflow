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

function sourceLine(ctx, t, text, x = 120) {
  if (!text) return;
  ctx.save();
  ctx.globalAlpha = easeOut(step(t, 1.0, 0.6));
  ctx.font = font(400, 28); ctx.fillStyle = T.faint; ctx.textBaseline = "alphabetic";
  ctx.fillText(`Source: ${text}`, x, H - 80);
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
    ctx.fillStyle = e.now ? T.glows[0] : T.text;
    ctx.beginPath(); ctx.arc(x, y, last || e.now ? 14 : 10, 0, Math.PI * 2); ctx.fill();
    if (e.now) {
      // "we are here": a pulsing ring and a label
      const pulse = (t * 0.9) % 1;
      ctx.save(); ctx.strokeStyle = T.glows[0]; ctx.lineWidth = 3; ctx.globalAlpha *= 1 - pulse;
      ctx.beginPath(); ctx.arc(x, y, 16 + 34 * pulse, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      glow(ctx, x, y, 200, T.glows[0], 0.8, 0.8);
      ctx.save(); ctx.font = font(700, 22); if ("letterSpacing" in ctx) ctx.letterSpacing = "4px"; ctx.fillStyle = T.glows[0]; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.fillText("NOW", x, y - 110); if ("letterSpacing" in ctx) ctx.letterSpacing = "0px"; ctx.restore();
    }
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

export { geo as loadAtlas, findFeature, mainland };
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
  // Every map is drawn on OpenStreetMap. If the map server can't be reached,
  // say so rather than quietly drawing a different kind of map.
  const osm = await prepareWideOsm(spec, box, { d3, found, points, missing: highlights.filter((h) => !h.f).map((h) => h.name), region });
  if (osm) return osm;
  throw new Error("Couldn't reach the map server. Check your internet connection and try again.");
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
    ...prep.points.map((p, i) => ({ text: p.name, anchor: p.xy, at: 1.2 + i * 0.25, big: false, dy: -50, pi: i })),
    ...prep.highlights.filter((h) => h.label).map((h, i) => ({ text: h.name, anchor: h.label, at: 0.9 + i * 0.3, big: true, dy: 0 })),
  ];
  const boxes = prep.points.map((p) => ({ x0: p.xy[0] - 16, x1: p.xy[0] + 16, y0: p.xy[1] - 16, y1: p.xy[1] + 16 }));
  // keep clear of the title and caption on a full-screen map
  if (!prep.box) boxes.push({ x0: 0, x1: W, y0: 0, y1: 240 }, { x0: 0, x1: W, y0: H - 150, y1: H });
  // and stay inside the map's area
  const area = prep.box ? { x0: prep.box.x + 10, x1: prep.box.x + prep.box.w - 10, y0: prep.box.y + 10, y1: prep.box.y + prep.box.h - 10 } : { x0: 20, x1: W - 20, y0: 0, y1: H };
  const hit = (b) => b.x0 < area.x0 || b.x1 > area.x1 || b.y0 < area.y0 || b.y1 > area.y1 || boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
  const tries = [[0, 0], [0, 100], [0, -70], [0, 140], [0, -140], [200, 50], [-200, 50], [200, -50], [-200, -50], [0, 210], [0, -210]];
  // country and state names only move a little: a name far from its place is worse than a slight overlap
  const nearTries = [[0, 0], [0, 40], [0, -40], [70, 0], [-70, 0], [0, 75], [0, -75]];
  return want.map((l) => {
    const w = widthOf(l.text, l.big);
    let pick = null;
    for (const [ox, oy] of (l.big ? nearTries : tries)) {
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
  if (!prep || !prep.zc) return;
  // places land one after another, in the order listed
  if (!spec._pointStarts && Array.isArray(spec.points) && spec.points.length > 1) {
    const step = Math.min(0.8, Math.max(0.4, (dur * 0.35) / spec.points.length));
    spec = { ...spec, _pointStarts: spec.points.map((pt, i) => 1.0 + i * step) };
  }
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
  // in a scene, each place can arrive on its own cue word
  const pStart = (i) => (spec._pointStarts && spec._pointStarts[i] != null ? spec._pointStarts[i] : 1.0 + i * 0.25);
  const zw = prep.street ? zoomWindow(prep, dur) : null;
  // pins, labels and lines wait until the camera has arrived
  const t = zw ? t0 - zw.end + 0.2 : t0;
  const [zx, zy] = prep.zc;
  const zoom = 1 + 0.05 * easeInOut(Math.max(0, t) / Math.max(1, dur));
  const toScreen = ([x, y]) => [(x - zx) * zoom + zx, (y - zy) * zoom + zy];
  // light under the places the story is about
  if (prep.street) prep.points.forEach((pt, i) => { const [x, y] = toScreen(pt.xy); glow(ctx, x, y, 240, T.glows[i % 2 === 0 ? 0 : 1], easeOut(step(t, pStart(i) - 0.1, 1.0)) * 0.7, 0.8); });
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
  // search rings: spreading out from a place, with no distances implied
  if (spec.rings) {
    const n0 = typeof spec.rings === "string" ? normName(spec.rings) : null;
    const src = (n0 && prep.points.find((p) => normName(p.name) === n0)) || prep.points[0];
    const rp = step(t, 1.2, 0.6);
    if (src && rp > 0) {
      const maxR = Math.max(prep.imgSize ? prep.imgSize[0] : W, prep.imgSize ? prep.imgSize[1] : H) * 0.45;
      for (let k = 0; k < 4; k++) {
        const u = ((t - 1.2) * 0.25 + k / 4) % 1;
        if (u < 0) continue;
        ctx.save(); ctx.globalAlpha = rp * (1 - u) * 0.8; ctx.strokeStyle = T.glows[0]; ctx.lineWidth = 3 / zoom;
        ctx.beginPath(); ctx.arc(src.xy[0], src.xy[1], (20 + maxR * u) / zoom, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
    }
  }
  // city / site markers
  prep.points.forEach((pt, i) => {
    const p = easeOut(step(t, pStart(i), 0.5));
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
  (prep.labels || []).forEach((l) => label(l.text, l.xy, easeOut(step(t, l.pi != null ? pStart(l.pi) + 0.2 : l.at, 0.5)), l.big, l.inside));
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
export const SCENE_TYPES = ["text", "number", "icon", "shape", "arrow", "person", "quote", "document", "splitbar", "list", "map", "bars", "timeline", "seats", "linechart", "network", "orgchart", "roster", "units", "change", "countdown", "post", "headlines", "steps", "versus", "banner", "status", "compare", "inout", "call", "knowns", "clock", "calendar", "path"];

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
// Where a cue lands in the narration, as a fraction of it (0–1), or null.
// Exact words first; failing that, the stretch that shares most of the cue's
// words (the model sometimes paraphrases a word or two), so a cue that is
// nearly right still lands where it should instead of at the start.
const cueWords = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9$%.' ]/g, " ").split(/\s+/).filter(Boolean);
const stem = (w) => w.replace(/'s$/, "").replace(/(ing|ed|es|s)$/, "").slice(0, 6);
function cueFrac(covers, cue) {
  const cov = cueWords(covers), want = cueWords(cue);
  if (!want.length || !cov.length) return null;
  for (let k = 0; k + want.length <= cov.length; k++) if (want.every((w, j) => cov[k + j] === w)) return k / cov.length;
  const cs = cov.map(stem), ws = want.map(stem), span = want.length + 2;
  let best = 0, at = -1;
  for (let k = 0; k < cs.length; k++) {
    const win = new Set(cs.slice(k, k + span)), hit = ws.filter((w) => win.has(w)).length;
    if (hit > best) { best = hit; at = cs.slice(k, k + span).findIndex((w) => ws.includes(w)) + k; }
  }
  return want.length && best / want.length >= 0.6 ? at / cov.length : null;
}
// When each element arrives. The order is the design: elements come in the
// order they are listed, one after another at an even pace, and then the
// finished frame holds. The narration's words play no part.
function sceneTimes(spec, dur) {
  const els = spec.elements || [];
  const n = els.length;
  // brisk: the frame is built in the first few seconds, never dragged out
  const build = Math.min(dur * 0.4, 3.6, Math.max(0.8, n * 0.6));
  const step = n > 1 ? Math.min(0.85, Math.max(0.3, build / (n - 1))) : 0;
  return els.map((el, i) => ({ start: Math.min(dur - 0.6, 0.3 + i * step), end: null }));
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

const ENTERS = ["fade", "rise", "slide-left", "slide-right", "pop", "wipe", "draw", "type", "stamp", "none"];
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
        ctx.fillStyle = e.now ? T.glows[0] : T.text; ctx.beginPath(); ctx.arc(xs[i], y, i === ev.length - 1 || e.now ? 13 : 9, 0, Math.PI * 2); ctx.fill();
        if (e.now) {
          const pulse = (lt * 0.9) % 1;
          ctx.save(); ctx.strokeStyle = T.glows[0]; ctx.lineWidth = 3; ctx.globalAlpha *= 1 - pulse; ctx.beginPath(); ctx.arc(xs[i], y, 15 + 30 * pulse, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
          ctx.save(); ctx.font = font(700, 20); if ("letterSpacing" in ctx) ctx.letterSpacing = "4px"; ctx.fillStyle = T.glows[0]; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.fillText("NOW", xs[i], y - 96); if ("letterSpacing" in ctx) ctx.letterSpacing = "0px"; ctx.restore();
        }
        textIn(ctx, e.date, { x: xs[i] - slot / 2 + 10, y: y - 90, w: slot - 20, h: 60 }, { size: "s", weight: 600, align: "center", valign: "bottom" });
        textIn(ctx, e.text, { x: xs[i] - slot / 2 + 10, y: y + 34, w: slot - 20, h: box.y + box.h - y - 34 }, { size: 30, weight: 400, align: "center", color: "soft" });
        ctx.restore();
      });
      break;
    }
    case "seats": drawSeats(ctx, el, lt, box); break;
    case "linechart": drawLineChart(ctx, el, lt, box); break;
    case "network": drawNetwork(ctx, el, lt, box); break;
    case "orgchart": drawOrgChart(ctx, el, lt, box); break;
    case "roster": drawRoster(ctx, el, lt, box); break;
    case "units": drawUnits(ctx, el, lt, box); break;
    case "change": drawChange(ctx, el, lt, box); break;
    case "countdown": drawCountdown(ctx, el, lt, box); break;
    case "post": drawPost(ctx, el, lt, box); break;
    case "headlines": drawHeadlines(ctx, el, lt, box); break;
    case "steps": drawSteps(ctx, el, lt, box); break;
    case "versus": drawVersus(ctx, el, lt, box); break;
    case "banner": drawBanner(ctx, el, lt, box); break;
    case "status": drawStatus(ctx, el, lt, box); break;
    case "compare": drawCompare(ctx, el, lt, box); break;
    case "inout": drawInOut(ctx, el, lt, box); break;
    case "call": drawCall(ctx, el, lt, box); break;
    case "knowns": drawKnowns(ctx, el, lt, box); break;
    case "clock": drawClock(ctx, el, lt, box); break;
    case "calendar": drawCalendar(ctx, el, lt, box); break;
    case "path": drawPath(ctx, el, lt, box); break;
    default:
  }
}


// ---------- more scene pieces ----------
// Seats, line charts, networks, org charts, rosters, unit grids, before/after,
// countdowns, post cards, headline stacks, step trackers, versus, banners.

const PARTY = (p) => ({ r: "red", rep: "red", republican: "red", d: "blue", dem: "blue", democrat: "blue", democratic: "blue", i: "peach", ind: "peach", independent: "peach" })[String(p || "").toLowerCase()] || null;
const initialsOf = (name) => String(name || "").split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
function nodeDisc(ctx, x, y, r, name, color, p = 1) {
  const tone = toneOf(color || "red");
  ctx.save();
  ctx.globalAlpha *= p;
  const g = ctx.createLinearGradient(0, y - r, 0, y + r);
  g.addColorStop(0, hexA(tone, 0.2)); g.addColorStop(1, hexA(tone, 0.85));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * (0.85 + 0.15 * p), 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.font = font(600, r * 0.72); ctx.fillStyle = T.text; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(initialsOf(name), x, y + 2);
  ctx.restore();
}
function pill(ctx, x, y, text, { size = 26, bg = "rgba(11,10,13,0.85)", color = T.text, border = "rgba(255,255,255,0.22)", weight = 600 } = {}) {
  ctx.save();
  ctx.font = font(weight, size); ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const w = ctx.measureText(text).width + size * 1.1, h = size * 1.7;
  ctx.fillStyle = bg; roundRect(ctx, x - w / 2, y - h / 2, w, h, h / 2); ctx.fill();
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = 1.5; ctx.stroke(); }
  ctx.fillStyle = color; ctx.fillText(text, x, y + 1);
  ctx.restore();
}

function drawSeats(ctx, el, lt, box) {
  const groups = (el.groups || []).filter((g) => g && +g.count > 0).slice(0, 6);
  const N = Math.min(600, groups.reduce((a, g) => a + Math.round(+g.count), 0));
  if (!N) return;
  const colors = [];
  groups.forEach((g, gi) => { for (let k = 0; k < Math.round(+g.count); k++) colors.push(toneOf(g.color || ["red", "blue", "peach", "soft", "white"][gi])); });
  const legendH = 70, top = el.title ? 70 : 0;
  if (el.title) textIn(ctx, el.title, { x: box.x, y: box.y, w: box.w, h: 60 }, { size: "m", weight: 500, align: el.layout === "grid" ? "left" : "center" });
  const area = { x: box.x, y: box.y + top, w: box.w, h: box.h - top - legendH };
  let pos = [];
  if (el.layout === "grid") {
    const cols = Math.ceil(Math.sqrt((N * area.w) / area.h));
    const rows = Math.ceil(N / cols), cell = Math.min(area.w / cols, area.h / rows);
    for (let i = 0; i < N; i++) pos.push([area.x + (i % cols) * cell + cell / 2, area.y + Math.floor(i / cols) * cell + cell / 2, cell * 0.36]);
  } else {
    const R = Math.min(area.w / 2, area.h * 0.95), cx = area.x + area.w / 2, cy = area.y + area.h * 0.97;
    const rows = Math.max(3, Math.min(14, Math.round(Math.sqrt(N) / 1.4)));
    const r0 = R * 0.42, radii = Array.from({ length: rows }, (_, i) => r0 + ((R - r0) * i) / Math.max(1, rows - 1));
    const sum = radii.reduce((a, b) => a + b, 0);
    let counts = radii.map((r) => Math.max(1, Math.round((N * r) / sum)));
    let diff = N - counts.reduce((a, b) => a + b, 0);
    for (let i = rows - 1; diff !== 0; i = (i - 1 + rows) % rows) { counts[i] += Math.sign(diff); diff -= Math.sign(diff); }
    const dot = Math.min(((R - r0) / rows) * 0.42, (Math.PI * r0) / counts[0] * 0.42);
    radii.forEach((r, i) => { for (let k = 0; k < counts[i]; k++) { const a = Math.PI - (Math.PI * (k + 0.5)) / counts[i]; pos.push([cx + Math.cos(a) * r, cy - Math.sin(a) * r, dot, a]); } });
    pos.sort((a, b) => b[3] - a[3]); // fill left to right
  }
  const fill = easeInOut(step(lt, 0.2, 1.8));
  pos.forEach(([x, y, r], i) => {
    const on = i / N < fill;
    ctx.fillStyle = on ? colors[i] : "rgba(255,255,255,0.08)";
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  });
  // legend
  let lx = box.x, ly = box.y + box.h - legendH + 18;
  const totalW = groups.length * Math.min(320, box.w / groups.length);
  if (el.layout !== "grid") lx = box.x + (box.w - totalW) / 2;
  groups.forEach((g, gi) => {
    const p = easeOut(step(lt, 1.2 + gi * 0.2, 0.5));
    ctx.save(); ctx.globalAlpha *= p;
    const col = toneOf(g.color || ["red", "blue", "peach", "soft", "white"][gi]);
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(lx + 12, ly + 20, 11, 0, Math.PI * 2); ctx.fill();
    ctx.font = font(600, 40); ctx.fillStyle = T.text; ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.fillText(String(Math.round(+g.count)), lx + 34, ly + 20);
    const nw = ctx.measureText(String(Math.round(+g.count))).width;
    ctx.font = font(400, 28); ctx.fillStyle = T.soft;
    ctx.fillText(String(g.label || ""), lx + 44 + nw, ly + 22);
    ctx.restore();
    lx += Math.min(320, box.w / groups.length);
  });
}

function drawLineChart(ctx, el, lt, box) {
  const series = (el.series || []).filter((s) => s && Array.isArray(s.points) && s.points.length >= 2).slice(0, 3);
  if (!series.length) return;
  const top = el.title ? 70 : 0;
  if (el.title) textIn(ctx, el.title, { x: box.x, y: box.y, w: box.w, h: 60 }, { size: "m", weight: 500 });
  const area = { x: box.x + 70, y: box.y + top + 20, w: box.w - 70 - 200, h: box.h - top - 90 };
  const ys = series.flatMap((s) => s.points.map((p) => +p.y)).filter(isFinite);
  let lo = isFinite(+el.yMin) ? +el.yMin : Math.min(...ys), hi = Math.max(...ys);
  if (lo === hi) { lo -= 1; hi += 1; }
  const padY = (hi - lo) * 0.15; lo = isFinite(+el.yMin) ? lo : lo - padY; hi += padY;
  const n = Math.max(...series.map((s) => s.points.length));
  const X = (i) => area.x + (area.w * i) / Math.max(1, n - 1), Y = (v) => area.y + area.h - ((v - lo) / (hi - lo)) * area.h;
  const unit = String(el.unit || "");
  const fmt = (v) => unit.startsWith("$") ? `$${formatNumber(v, decimalsOf(v))}${unit.slice(1)}` : `${formatNumber(v, decimalsOf(v))}${unit}`;
  // grid
  ctx.save();
  ctx.globalAlpha *= easeOut(step(lt, 0, 0.5));
  for (let k = 0; k <= 3; k++) {
    const v = lo + ((hi - lo) * k) / 3, y = Y(v);
    ctx.strokeStyle = "rgba(255,255,255,0.08)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(area.x, y); ctx.lineTo(area.x + area.w, y); ctx.stroke();
    ctx.font = font(400, 22); ctx.fillStyle = T.faint; ctx.textAlign = "right"; ctx.textBaseline = "middle";
    const span = hi - lo, nice = span >= 20 ? Math.round(v) : span >= 2 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100;
    ctx.fillText(fmt(nice), area.x - 14, y);
  }
  const xs = series[0].points.map((p) => String(p.x == null ? "" : p.x));
  const every = Math.ceil(xs.length / 6);
  ctx.textAlign = "center"; ctx.textBaseline = "top"; ctx.font = font(400, 24); ctx.fillStyle = T.soft;
  xs.forEach((x, i) => { if (i % every === 0 || i === xs.length - 1) ctx.fillText(x, X(i), area.y + area.h + 16); });
  ctx.restore();
  // lines, drawn left to right
  const dp = easeInOut(step(lt, 0.4, 1.8));
  series.forEach((s, si) => {
    const col = toneOf(s.color || ["red", "blue", "peach"][si]);
    const pts = s.points.map((p, i) => [X(i), Y(+p.y)]);
    const upto = dp * (pts.length - 1);
    ctx.save();
    ctx.strokeStyle = col; ctx.lineWidth = 6; ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.shadowColor = hexA(col, 0.7); ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    let head = pts[0];
    for (let i = 1; i < pts.length; i++) {
      const f = Math.max(0, Math.min(1, upto - (i - 1)));
      if (f <= 0) break;
      head = [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
      ctx.lineTo(head[0], head[1]);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = T.text; ctx.beginPath(); ctx.arc(head[0], head[1], 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(head[0], head[1], 5, 0, Math.PI * 2); ctx.fill();
    if (dp >= 0.98) {
      const last = s.points[s.points.length - 1];
      ctx.globalAlpha *= easeOut(step(lt, 2.2 + si * 0.15, 0.5));
      ctx.font = font(600, 40); ctx.fillStyle = T.text; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(fmt(+last.y), head[0] + 22, head[1] - 4);
      if (s.label) { ctx.font = font(400, 24); ctx.fillStyle = col; ctx.fillText(s.label, head[0] + 22, head[1] + 30); }
    }
    ctx.restore();
  });
}

// Who connects to whom. A chain of up to four (A → B → C) runs left to right;
// anything else is a hub with the rest around it. Every label is measured
// and placed where it collides with no disc, label or link pill.
function drawNetwork(ctx, el, lt, box) {
  const nodes = (el.nodes || []).filter((n) => n && n.id != null).slice(0, 9);
  if (!nodes.length) return;
  const links = (el.links || []).filter((l) => l && nodes.some((n) => n.id === l.from) && nodes.some((n) => n.id === l.to)).slice(0, 14);
  const degree = (id) => links.filter((l) => l.from === id || l.to === id).length;
  const hub = el.center != null ? nodes.find((n) => n.id === el.center) || nodes[0] : nodes.slice().sort((a, b) => degree(b.id) - degree(a.id))[0];
  const others = nodes.filter((n) => n !== hub);
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const r = Math.max(30, Math.min(64, Math.min(box.w, box.h) * 0.07));
  const pos = {};
  // a chain: every node has at most two links and they join end to end
  const chain = (() => {
    if (nodes.length > 4 || nodes.length < 2 || links.length !== nodes.length - 1 || nodes.some((n) => degree(n.id) > 2)) return null;
    const start = nodes.find((n) => degree(n.id) === 1);
    if (!start) return null;
    const seq = [start], used = new Set([start.id]);
    while (seq.length < nodes.length) {
      const cur = seq[seq.length - 1].id;
      const l = links.find((k) => (k.from === cur && !used.has(k.to)) || (k.to === cur && !used.has(k.from)));
      if (!l) return null;
      const nx = nodes.find((n) => n.id === (l.from === cur ? l.to : l.from));
      seq.push(nx); used.add(nx.id);
    }
    // keep the link direction reading left to right where it can
    const first = links.find((k) => k.from === seq[0].id || k.to === seq[0].id);
    return first && first.to === seq[0].id ? seq.reverse() : seq;
  })();
  let order;
  if (chain) {
    const gap = box.w / chain.length;
    chain.forEach((n, i) => { pos[n.id] = [box.x + gap * (i + 0.5), cy - 30]; });
    order = chain;
  } else {
    pos[hub.id] = [cx, cy];
    const rx = Math.max(r * 3, box.w / 2 - r - 140), ry = Math.max(r * 2.5, box.h / 2 - r - 70);
    // start on the left so two or three outer nodes sit beside the hub, not on top of it
    const a0 = others.length <= 3 ? Math.PI : -Math.PI / 2;
    others.forEach((n, i) => { const a = a0 + (Math.PI * 2 * i) / others.length; pos[n.id] = [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
    order = [hub, ...others];
  }
  const rOf = (n) => (n === hub && !chain ? r * 1.25 : r);
  const appear = (id) => 0.2 + order.findIndex((n) => n.id === id) * 0.3;
  // obstacles: every disc, every link line, then each label and pill as it's placed
  const rects = order.map((n) => { const [x, y] = pos[n.id], rr = rOf(n) + 8; return { x: x - rr, y: y - rr, w: rr * 2, h: rr * 2 }; });
  const segs = links.map((l) => [pos[l.from], pos[l.to]]);
  const ov = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const segHits = (q, [p0, p1]) => {
    // sample the line; count how much of it runs through the rectangle
    let n = 0;
    for (let k = 1; k < 24; k++) { const u = k / 24, x = p0[0] + (p1[0] - p0[0]) * u, y = p0[1] + (p1[1] - p0[1]) * u; if (x > q.x - 4 && x < q.x + q.w + 4 && y > q.y - 4 && y < q.y + q.h + 4) n++; }
    return n;
  };
  const cost = (q, skipSeg = -1) => {
    let c = 0;
    if (q.x < box.x - 40) c += (box.x - 40 - q.x) * 50; if (q.x + q.w > box.x + box.w + 40) c += (q.x + q.w - box.x - box.w - 40) * 50;
    if (q.y < box.y - 20) c += (box.y - 20 - q.y) * 50; if (q.y + q.h > box.y + box.h + 30) c += (q.y + q.h - box.y - box.h - 30) * 50;
    if (q.x < 60 || q.x + q.w > W - 60 || q.y < 40 || q.y + q.h > H - 40) c += 1e6;
    rects.forEach((o) => { c += ov(q, o) * 4; });
    segs.forEach((sg, i) => { if (i !== skipSeg) c += segHits(q, sg) * 400; });
    return c;
  };
  const wrapTo = (str, f, maxW, maxLines) => {
    ctx.save(); ctx.font = f;
    const words = String(str || "").split(/\s+/).filter(Boolean), lines = [];
    let line = "";
    words.forEach((w) => { const nx = line ? `${line} ${w}` : w; if (ctx.measureText(nx).width > maxW && line) { lines.push(line); line = w; } else line = nx; });
    if (line) lines.push(line);
    const out = lines.slice(0, maxLines);
    if (lines.length > maxLines) out[maxLines - 1] = `${out[maxLines - 1].replace(/[,;:.]?$/, "")}…`;
    const width = Math.max(0, ...out.map((l) => ctx.measureText(l).width));
    ctx.restore();
    return { lines: out, width };
  };
  const maxLabelW = chain ? Math.max(200, box.w / chain.length - 28) : Math.max(220, Math.min(340, box.w * 0.3));
  const labelAt = {};
  // biggest labels first, so they get the best spots
  order.slice().sort((p, q) => String(q.label || "").length + String(q.role || "").length - String(p.label || "").length - String(p.role || "").length).forEach((n) => {
    const [x, y] = pos[n.id], rr = rOf(n);
    const big = n === hub && !chain ? 32 : 28;
    const name = wrapTo(n.label, font(600, big), maxLabelW, 3);
    const role = n.role ? wrapTo(n.role, font(400, 22), maxLabelW, 2) : { lines: [], width: 0 };
    const lw = Math.max(name.width, role.width);
    const lh = name.lines.length * (big + 6) + (role.lines.length ? 6 + role.lines.length * 28 : 0);
    const spots = [
      { x: x - lw / 2, y: y + rr + 12, align: "center" },
      { x: x - lw / 2, y: y - rr - 12 - lh, align: "center" },
      { x: x + rr + 16, y: y - lh / 2, align: "left" },
      { x: x - rr - 16 - lw, y: y - lh / 2, align: "right" },
    ];
    let best = spots[0], bc = Infinity;
    spots.forEach((sp, i) => { const c = cost({ x: sp.x, y: sp.y, w: lw, h: lh }) + i * 5; if (c < bc) { bc = c; best = sp; } });
    labelAt[n.id] = { ...best, w: lw, h: lh, big, name: name.lines, role: role.lines };
    rects.push({ x: best.x - 8, y: best.y - 6, w: lw + 16, h: lh + 12 });
  });
  const pillAt = links.map((l, i) => {
    if (!l.label) return null;
    const a = pos[l.from], b = pos[l.to];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, px = -(b[1] - a[1]) / len, py = (b[0] - a[0]) / len;
    ctx.save(); ctx.font = font(600, 22); const w = ctx.measureText(l.label).width + 26; ctx.restore();
    const h = 38, spots = [];
    [0.5, 0.38, 0.62].forEach((u) => [0, 34, -34, 60, -60].forEach((o) => spots.push([a[0] + (b[0] - a[0]) * u + px * o, a[1] + (b[1] - a[1]) * u + py * o])));
    let best = spots[0], bc = Infinity;
    spots.forEach(([x, y], k) => { const c = cost({ x: x - w / 2, y: y - h / 2, w, h }, i) + k * 3; if (c < bc) { bc = c; best = [x, y]; } });
    rects.push({ x: best[0] - w / 2 - 4, y: best[1] - h / 2 - 4, w: w + 8, h: h + 8 });
    return best;
  });
  links.forEach((l, i) => {
    const a = pos[l.from], b = pos[l.to];
    const st = Math.max(appear(l.from), appear(l.to)) + 0.2;
    const p = easeInOut(step(lt, st, 0.6));
    if (p <= 0) return;
    // the line runs disc edge to disc edge, so it never crosses a name
    const ra = rOf(nodes.find((n) => n.id === l.from)), rb = rOf(nodes.find((n) => n.id === l.to));
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
    const sx = a[0] + ux * ra, sy = a[1] + uy * ra, ex = b[0] - ux * rb, ey = b[1] - uy * rb;
    ctx.save();
    ctx.strokeStyle = l.color ? toneOf(l.color) : "rgba(255,255,255,0.45)"; ctx.lineWidth = 3; if (l.dashed) ctx.setLineDash([10, 10]);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (ex - sx) * p, sy + (ey - sy) * p); ctx.stroke();
    if (p >= 1 && l.arrow !== false) { const hs = 14; ctx.fillStyle = ctx.strokeStyle; ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - ux * hs - uy * hs * 0.6, ey - uy * hs + ux * hs * 0.6); ctx.lineTo(ex - ux * hs + uy * hs * 0.6, ey - uy * hs - ux * hs * 0.6); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    if (pillAt[i] && p > 0.9) { ctx.save(); ctx.globalAlpha *= easeOut(step(lt, st + 0.5, 0.4)); pill(ctx, pillAt[i][0], pillAt[i][1], l.label, { size: 22 }); ctx.restore(); }
  });
  order.forEach((n) => {
    const p = easeOut(step(lt, appear(n.id), 0.5));
    if (p <= 0) return;
    const [x, y] = pos[n.id], rr = rOf(n), L = labelAt[n.id];
    nodeDisc(ctx, x, y, rr, n.label, n.color || (n === hub && !chain ? "red" : "blue"), p);
    ctx.save(); ctx.globalAlpha *= p; ctx.textBaseline = "top";
    const tx = L.align === "center" ? L.x + L.w / 2 : L.align === "right" ? L.x + L.w : L.x;
    ctx.textAlign = L.align;
    let ly = L.y;
    ctx.font = font(600, L.big); ctx.fillStyle = T.text;
    L.name.forEach((ln) => { ctx.fillText(ln, tx, ly); ly += L.big + 6; });
    if (L.role.length) { ly += 6; ctx.font = font(400, 22); ctx.fillStyle = T.soft; L.role.forEach((ln) => { ctx.fillText(ln, tx, ly); ly += 28; }); }
    ctx.restore();
  });
}

function drawOrgChart(ctx, el, lt, box) {
  const nodes = (el.nodes || []).filter((n) => n && n.id != null).slice(0, 12);
  if (!nodes.length) return;
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const depth = (n, k = 0) => (n.parent != null && byId[n.parent] && k < 6 ? depth(byId[n.parent], k + 1) : k);
  const levels = [];
  nodes.forEach((n) => { const d = depth(n); (levels[d] = levels[d] || []).push(n); });
  const rowH = box.h / levels.length, cardH = Math.min(110, rowH * 0.62);
  const pos = {};
  levels.forEach((row, d) => {
    const cw = Math.min(380, box.w / row.length - 24);
    row.forEach((n, i) => { pos[n.id] = { x: box.x + (box.w * (i + 0.5)) / row.length, y: box.y + rowH * d + (rowH - cardH) / 2, w: cw, d }; });
  });
  nodes.forEach((n) => {
    const p = pos[n.id], par = n.parent != null && pos[n.parent];
    const st = 0.2 + p.d * 0.45;
    if (par) {
      const lp = easeInOut(step(lt, st - 0.15, 0.4));
      const midY = par.y + cardH + (p.y - par.y - cardH) / 2;
      ctx.save(); ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(par.x, par.y + cardH); ctx.lineTo(par.x, par.y + cardH + (midY - par.y - cardH) * Math.min(1, lp * 2));
      if (lp > 0.5) { ctx.lineTo(par.x + (p.x - par.x) * Math.min(1, (lp - 0.5) * 2), midY); }
      if (lp >= 1) ctx.lineTo(p.x, p.y);
      ctx.stroke(); ctx.restore();
    }
    const cp = easeOut(step(lt, st, 0.5));
    if (cp <= 0) return;
    ctx.save(); ctx.globalAlpha *= cp;
    const hl = n.highlight;
    ctx.fillStyle = hl ? hexA(toneOf(n.color || "red"), 0.28) : "rgba(255,255,255,0.06)";
    roundRect(ctx, p.x - p.w / 2, p.y + 10 * (1 - cp), p.w, cardH, 14); ctx.fill();
    ctx.strokeStyle = hl ? toneOf(n.color || "red") : "rgba(255,255,255,0.16)"; ctx.lineWidth = hl ? 2.5 : 1.5; ctx.stroke();
    textIn(ctx, n.label, { x: p.x - p.w / 2 + 16, y: p.y + 14, w: p.w - 32, h: cardH * 0.48 }, { size: 30, weight: 600, align: "center", valign: "middle" });
    if (n.role) textIn(ctx, n.role, { x: p.x - p.w / 2 + 16, y: p.y + cardH * 0.55, w: p.w - 32, h: cardH * 0.38 }, { size: 22, weight: 400, align: "center", color: "soft", valign: "top" });
    ctx.restore();
  });
}

function drawRoster(ctx, el, lt, box) {
  const rows = (el.rows || []).filter(Boolean).slice(0, 8);
  const top = el.title ? 70 : 0;
  if (el.title) textIn(ctx, el.title, { x: box.x, y: box.y, w: box.w, h: 60 }, { size: "m", weight: 500 });
  const hl = new Set([].concat(el.highlight == null ? [] : el.highlight).map(Number));
  const rowH = Math.min(140, (box.h - top) / Math.max(1, rows.length));
  rows.forEach((r, i) => {
    const p = easeOut(step(lt, 0.2 + i * 0.18, 0.45));
    if (p <= 0) return;
    const y = box.y + top + i * rowH, on = !hl.size || hl.has(i);
    ctx.save(); ctx.globalAlpha *= p * (on ? 1 : 0.45); ctx.translate(-30 * (1 - p), 0);
    if (hl.has(i)) { ctx.fillStyle = "rgba(255,255,255,0.07)"; roundRect(ctx, box.x - 12, y + 4, box.w + 24, rowH - 8, 12); ctx.fill(); }
    const pc = PARTY(r.party);
    const tag = String(r.party || "").slice(0, 1).toUpperCase();
    if (tag) { ctx.fillStyle = pc ? toneOf(pc) : "rgba(255,255,255,0.3)"; roundRect(ctx, box.x, y + rowH / 2 - 20, 44, 40, 8); ctx.fill();
      ctx.font = font(700, 24); ctx.fillStyle = T.text; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(tag, box.x + 22, y + rowH / 2 + 1); }
    textIn(ctx, r.name, { x: box.x + 72, y: y + rowH * 0.1, w: box.w * 0.6, h: rowH * 0.5 }, { size: 46, weight: 600, valign: "middle" });
    if (r.role) textIn(ctx, r.role, { x: box.x + 72, y: y + rowH * 0.58, w: box.w * 0.6, h: rowH * 0.34 }, { size: 30, weight: 400, color: "soft" });
    if (r.value != null) textIn(ctx, String(r.value), { x: box.x + box.w * 0.62, y: y, w: box.w * 0.38, h: rowH }, { size: 42, weight: 600, align: "right", valign: "middle", color: r.valueColor || "white" });
    ctx.restore();
  });
}

function drawUnits(ctx, el, lt, box) {
  const items = (el.items || []).filter((i) => i && +i.value > 0).slice(0, 4);
  if (!items.length) return;
  const per = +el.per > 0 ? +el.per : Math.max(1, Math.ceil(Math.max(...items.map((i) => +i.value)) / 100));
  const legendH = 80;
  const counts = items.map((i) => Math.max(1, Math.round(+i.value / per)));
  const N = counts.reduce((a, b) => a + b, 0);
  const area = { x: box.x, y: box.y, w: box.w, h: box.h - legendH };
  const cols = Math.ceil(Math.sqrt((N * area.w) / area.h)), rows = Math.ceil(N / cols);
  const cell = Math.min(area.w / cols, area.h / rows), sq = cell * 0.78;
  let k = 0;
  items.forEach((it, ii) => {
    const col = toneOf(it.color || ["red", "blue", "peach", "soft"][ii]);
    for (let j = 0; j < counts[ii]; j++, k++) {
      const p = easeOut(step(lt, 0.2 + (k / N) * 1.6, 0.25));
      if (p <= 0) continue;
      const x = area.x + (k % cols) * cell, y = area.y + Math.floor(k / cols) * cell;
      ctx.save(); ctx.globalAlpha *= p; ctx.fillStyle = col;
      roundRect(ctx, x + (cell - sq * p) / 2, y + (cell - sq * p) / 2, sq * p, sq * p, sq * 0.18); ctx.fill(); ctx.restore();
    }
  });
  let lx = box.x;
  items.forEach((it, ii) => {
    const p = easeOut(step(lt, 1.4 + ii * 0.2, 0.5));
    ctx.save(); ctx.globalAlpha *= p;
    const col = toneOf(it.color || ["red", "blue", "peach", "soft"][ii]);
    ctx.fillStyle = col; roundRect(ctx, lx, box.y + box.h - legendH + 26, 26, 26, 6); ctx.fill();
    ctx.font = font(600, 34); ctx.fillStyle = T.text; ctx.textBaseline = "middle"; ctx.textAlign = "left";
    const v = `${el.prefix || ""}${formatNumber(+it.value, decimalsOf(it.value))}${el.suffix || ""}`;
    ctx.fillText(v, lx + 40, box.y + box.h - legendH + 40);
    const vw = ctx.measureText(v).width;
    ctx.font = font(400, 26); ctx.fillStyle = T.soft; ctx.fillText(String(it.label || ""), lx + 52 + vw, box.y + box.h - legendH + 42);
    ctx.restore();
    lx += box.w / items.length;
  });
  if (el.note) textIn(ctx, el.note, { x: box.x, y: box.y + box.h - 24, w: box.w, h: 30 }, { size: 20, weight: 400, color: "soft" });
}

function drawChange(ctx, el, lt, box) {
  const from = +el.from, to = +el.to;
  if (!isFinite(from) || !isFinite(to)) return;
  const d = Math.max(decimalsOf(el.from), decimalsOf(el.to));
  const fmt = (v) => `${el.prefix || ""}${formatNumber(v, d)}${el.suffix || ""}`;
  const half = box.w * 0.42;
  const a = { x: box.x, y: box.y, w: half, h: box.h * 0.62 }, b = { x: box.x + box.w - half, y: box.y, w: half, h: box.h * 0.62 };
  textIn(ctx, fmt(from), a, { size: "l", weight: 500, align: "center", valign: "middle", color: "soft" });
  if (el.fromLabel) textIn(ctx, el.fromLabel, { ...a, y: a.y + a.h, h: 50 }, { size: "s", weight: 400, align: "center", color: "soft" });
  const ap = easeInOut(step(lt, 0.4, 0.7));
  const ax0 = box.x + half + 20, ax1 = box.x + box.w - half - 20, ay = box.y + a.h / 2;
  ctx.save(); ctx.strokeStyle = T.text; ctx.lineWidth = 5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(ax0, ay); ctx.lineTo(ax0 + (ax1 - ax0) * ap, ay); ctx.stroke();
  if (ap > 0.95) { ctx.fillStyle = T.text; ctx.beginPath(); ctx.moveTo(ax1 + 6, ay); ctx.lineTo(ax1 - 18, ay - 14); ctx.lineTo(ax1 - 18, ay + 14); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  const cp = easeOut(step(lt, 0.9, 1.3));
  if (cp > 0) {
    ctx.save(); ctx.globalAlpha *= Math.min(1, cp * 3);
    textIn(ctx, fmt(from + (to - from) * cp), b, { size: "xl", weight: 500, align: "center", valign: "middle" });
    if (el.toLabel) textIn(ctx, el.toLabel, { ...b, y: b.y + b.h, h: 50 }, { size: "s", weight: 400, align: "center", color: "soft" });
    ctx.restore();
  }
  const pp = easeOut(step(lt, 2.0, 0.5));
  if (pp > 0) {
    const diff = to - from, pct = from !== 0 ? (diff / Math.abs(from)) * 100 : null;
    const txt = `${diff >= 0 ? "▲" : "▼"} ${el.prefix || ""}${formatNumber(Math.abs(diff), d)}${el.suffix || ""}${pct != null && isFinite(pct) ? `  (${diff >= 0 ? "+" : "−"}${formatNumber(Math.abs(pct), Math.abs(pct) < 10 ? 1 : 0)}%)` : ""}`;
    ctx.save(); ctx.globalAlpha *= pp;
    pill(ctx, box.x + box.w / 2, box.y + box.h * 0.9, txt, { size: 30, bg: hexA(toneOf(diff >= 0 ? (el.upColor || "red") : (el.downColor || "blue")), 0.3), border: hexA(toneOf(diff >= 0 ? (el.upColor || "red") : (el.downColor || "blue")), 0.8) });
    ctx.restore();
  }
  if (el.label) textIn(ctx, el.label, { x: box.x, y: box.y + box.h * 0.72, w: box.w, h: 50 }, { size: "s", weight: 500, align: "center" });
}

function drawCountdown(ctx, el, lt, box) {
  const value = Math.round(+el.value);
  if (!isFinite(value)) return;
  const start = value + Math.min(5, Math.max(2, Math.round(value * 0.3) || 3));
  const cp = easeInOut(step(lt, 0.3, 1.6));
  const shown = Math.round(start - (start - value) * cp);
  const cx = box.x + box.w / 2, r = Math.min(box.w, box.h) * 0.36, cy = box.y + r + 10;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.1)"; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  const sweep = (lt * 0.5) % 1;
  ctx.strokeStyle = toneOf(el.color || "red"); ctx.lineCap = "round"; ctx.shadowColor = hexA(toneOf(el.color || "red"), 0.8); ctx.shadowBlur = 20;
  ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (0.15 + 0.85 * (1 - cp * 0.6)) * (0.98 - sweep * 0.02)); ctx.stroke();
  // ticks
  ctx.shadowBlur = 0; ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 3;
  for (let i = 0; i < 12; i++) { const a = (Math.PI * 2 * i) / 12; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (r - 30), cy + Math.sin(a) * (r - 30)); ctx.lineTo(cx + Math.cos(a) * (r - 18), cy + Math.sin(a) * (r - 18)); ctx.stroke(); }
  ctx.restore();
  textIn(ctx, String(shown), { x: cx - r, y: cy - r * 0.45, w: r * 2, h: r * 0.75 }, { size: Math.round(r * 0.62), weight: 500, align: "center", valign: "middle" });
  if (el.unit) textIn(ctx, el.unit, { x: cx - r, y: cy + r * 0.28, w: r * 2, h: 50 }, { size: "s", weight: 400, align: "center", color: "soft" });
  if (el.label) { ctx.save(); ctx.globalAlpha *= easeOut(step(lt, 1.2, 0.5)); textIn(ctx, el.label, { x: box.x, y: cy + r + 30, w: box.w, h: box.y + box.h - (cy + r + 30) }, { size: "m", weight: 500, align: "center" }); ctx.restore(); }
}

function drawPost(ctx, el, lt, box) {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 50; ctx.shadowOffsetY = 20;
  ctx.fillStyle = "rgba(24,21,27,0.96)"; roundRect(ctx, box.x, box.y, box.w, box.h, 24); ctx.fill();
  ctx.shadowColor = "transparent"; ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.restore();
  const pad = 44, r = 34;
  nodeDisc(ctx, box.x + pad + r, box.y + pad + r, r, el.author, el.color || "blue");
  textIn(ctx, el.author, { x: box.x + pad + r * 2 + 20, y: box.y + pad + 2, w: box.w - pad * 2 - r * 2 - 20, h: 40 }, { size: 32, weight: 600 });
  const meta = [el.handle, el.date].filter(Boolean).join("  ·  ");
  if (meta) textIn(ctx, meta, { x: box.x + pad + r * 2 + 20, y: box.y + pad + 40, w: box.w - pad * 2 - r * 2 - 20, h: 34 }, { size: 24, weight: 400, color: "soft" });
  const body = { x: box.x + pad, y: box.y + pad + r * 2 + 30, w: box.w - pad * 2, h: box.h - (pad * 2 + r * 2 + 30) - (el.platform ? 40 : 0) };
  textIn(ctx, el.text, body, { size: el.size || "l", weight: 400, reveal: el.enter === "type" ? clamp01(lt / Math.max(0.8, String(el.text || "").length * 0.025)) : 1, highlight: el.highlight, highlightColor: el.highlightColor });
  if (el.platform) textIn(ctx, `Posted on ${el.platform}`, { x: box.x + pad, y: box.y + box.h - pad - 26, w: box.w - pad * 2, h: 30 }, { size: 20, weight: 400, color: "soft" });
}

function drawHeadlines(ctx, el, lt, box) {
  const items = (el.items || []).filter((i) => i && i.headline).slice(0, 5);
  const h = Math.min(150, (box.h - 20) / Math.max(1, items.length) + 30), step2 = (box.h - h) / Math.max(1, items.length - 1);
  items.forEach((it, i) => {
    const p = easeOut(step(lt, 0.2 + i * 0.45, 0.55));
    if (p <= 0) return;
    const y = box.y + i * step2, tilt = ((i % 2 ? 1 : -1) * 0.8 * Math.PI) / 180;
    ctx.save();
    ctx.translate(box.x + box.w / 2, y + h / 2); ctx.rotate(tilt); ctx.translate(-(box.x + box.w / 2), -(y + h / 2));
    ctx.globalAlpha *= p; ctx.translate(60 * (1 - p), 0);
    ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 40; ctx.shadowOffsetY = 14;
    ctx.fillStyle = "#EDE8E0"; ctx.fillRect(box.x, y, box.w, h);
    ctx.shadowColor = "transparent";
    ctx.fillStyle = "#1E1A16"; ctx.font = serif(600, 22); ctx.textBaseline = "top"; ctx.textAlign = "left";
    if ("letterSpacing" in ctx) ctx.letterSpacing = "3px";
    ctx.fillText(String(it.outlet || "").toUpperCase(), box.x + 28, y + 20);
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    if (it.date) { ctx.font = serif(400, 20); ctx.fillStyle = "rgba(30,26,22,0.6)"; ctx.textAlign = "right"; ctx.fillText(it.date, box.x + box.w - 28, y + 22); ctx.textAlign = "left"; }
    ctx.font = serif(600, 38); ctx.fillStyle = "#1E1A16";
    wrap(ctx, it.headline, box.w - 56).slice(0, 2).forEach((l, k) => ctx.fillText(l, box.x + 28, y + 54 + k * 44));
    ctx.restore();
  });
}

function drawSteps(ctx, el, lt, box) {
  const steps = (el.steps || []).map((s) => (typeof s === "string" ? { label: s } : s)).filter((s) => s && s.label).slice(0, 7);
  if (!steps.length) return;
  const cur = Math.max(0, Math.min(steps.length - 1, Number.isFinite(+el.current) ? +el.current : steps.length - 1));
  const slot = box.w / steps.length, y = box.y + box.h * 0.36, r = Math.min(46, slot * 0.18);
  const xs = steps.map((_, i) => box.x + slot * (i + 0.5));
  const lp = easeInOut(step(lt, 0.3, 0.4 + cur * 0.4));
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.15)"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(xs[0], y); ctx.lineTo(xs[xs.length - 1], y); ctx.stroke();
  ctx.strokeStyle = toneOf(el.color || "red"); ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(xs[0], y); ctx.lineTo(xs[0] + (xs[cur] - xs[0]) * lp, y); ctx.stroke();
  ctx.restore();
  steps.forEach((s, i) => {
    const reached = cur === 0 ? lp > 0 : (xs[i] - xs[0]) / Math.max(1, xs[cur] - xs[0]) <= lp + 0.001 && i <= cur;
    const p = easeOut(step(lt, 0.2 + i * 0.12, 0.4));
    ctx.save(); ctx.globalAlpha *= p;
    const col = toneOf(el.color || "red");
    if (i === cur && reached) {
      const pulse = (lt * 0.9) % 1;
      ctx.strokeStyle = col; ctx.globalAlpha *= 1; ctx.lineWidth = 3;
      ctx.save(); ctx.globalAlpha *= 1 - pulse; ctx.beginPath(); ctx.arc(xs[i], y, r + 30 * pulse, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      glow(ctx, xs[i], y, r * 4, col, 0.6, 1);
    }
    ctx.fillStyle = reached ? col : "rgba(20,17,22,1)"; ctx.strokeStyle = reached ? col : "rgba(255,255,255,0.3)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(xs[i], y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (s.icon && ICONS[s.icon]) drawIcon(ctx, { name: s.icon, color: "white", badge: false }, { x: xs[i] - r * 0.6, y: y - r * 0.6, w: r * 1.2, h: r * 1.2 }, lt);
    else { ctx.font = font(600, r * 0.8); ctx.fillStyle = T.text; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(i + 1), xs[i], y + 2); }
    ctx.restore();
    ctx.save(); ctx.globalAlpha *= p * (i <= cur ? 1 : 0.55);
    textIn(ctx, s.label, { x: xs[i] - slot / 2 + 8, y: y + r + 24, w: slot - 16, h: box.y + box.h - (y + r + 24) }, { size: i === cur ? 32 : 28, weight: i === cur ? 600 : 400, align: "center" });
    ctx.restore();
  });
}

function drawVersus(ctx, el, lt, box) {
  const L = el.left || {}, R = el.right || {};
  const colW = box.w * 0.44;
  const side = (s, x, color, delay, dir) => {
    const p = easeOut(step(lt, delay, 0.6));
    if (p <= 0) return;
    ctx.save(); ctx.globalAlpha *= p; ctx.translate(dir * 50 * (1 - p), 0);
    glow(ctx, x + colW / 2, box.y + box.h * 0.45, colW * 0.6, toneOf(color), 0.5, 0.9);
    if (s.label) textIn(ctx, s.label, { x, y: box.y, w: colW, h: 50 }, { size: "kicker", align: "center", color: color });
    const qy = box.y + (s.label ? 70 : 0);
    textIn(ctx, s.quote ? `“${s.text}”` : s.text, { x, y: qy, w: colW, h: box.h - (qy - box.y) - (s.speaker ? 60 : 0) }, { size: s.size || "m", weight: 500, align: "center", valign: "middle", highlight: s.highlight, highlightColor: color });
    if (s.speaker) textIn(ctx, `— ${s.speaker}`, { x, y: box.y + box.h - 50, w: colW, h: 50 }, { size: "s", weight: 500, align: "center", color: "soft" });
    ctx.restore();
  };
  side(L, box.x, L.color || "red", 0.2, -1);
  side(R, box.x + box.w - colW, R.color || "blue", 0.6, 1);
  const vp = easeOut(step(lt, 0.4, 0.5));
  const mx = box.x + box.w / 2;
  ctx.save(); ctx.globalAlpha *= vp;
  ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(mx, box.y + box.h * 0.1); ctx.lineTo(mx, box.y + box.h * 0.38); ctx.moveTo(mx, box.y + box.h * 0.62); ctx.lineTo(mx, box.y + box.h * 0.9); ctx.stroke();
  ctx.font = font(600, 40); ctx.fillStyle = T.text; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(el.divider || "vs", mx, box.y + box.h / 2);
  ctx.restore();
}

function drawBanner(ctx, el, lt, box) {
  const bp = easeInOut(step(lt, 0, 0.5));
  const kick = String(el.kicker || "BREAKING").toUpperCase();
  const col = toneOf(el.color || "red");
  const kh = Math.min(80, box.h * 0.38);
  ctx.save();
  ctx.font = font(700, kh * 0.5);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "6px";
  const kw = ctx.measureText(kick).width + kh * 0.9;
  const g = ctx.createLinearGradient(box.x, 0, box.x + kw, 0);
  g.addColorStop(0, col); g.addColorStop(1, hexA(col, 0.85));
  ctx.fillStyle = g; ctx.fillRect(box.x, box.y, kw * bp, kh);
  // a sheen passing across
  const sx = box.x + (kw + 200) * ((lt * 0.5) % 1) - 100;
  const sh = ctx.createLinearGradient(sx - 60, 0, sx + 60, 0);
  sh.addColorStop(0, "rgba(255,255,255,0)"); sh.addColorStop(0.5, "rgba(255,255,255,0.25)"); sh.addColorStop(1, "rgba(255,255,255,0)");
  ctx.save(); ctx.beginPath(); ctx.rect(box.x, box.y, kw * bp, kh); ctx.clip(); ctx.fillStyle = sh; ctx.fillRect(box.x, box.y, kw, kh); ctx.restore();
  ctx.globalAlpha *= easeOut(step(lt, 0.3, 0.3));
  ctx.fillStyle = T.text; ctx.textBaseline = "middle"; ctx.textAlign = "left";
  ctx.fillText(kick, box.x + kh * 0.45, box.y + kh / 2 + 2);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  ctx.restore();
  const hp = easeOut(step(lt, 0.45, 0.5));
  if (hp > 0) {
    ctx.save(); ctx.globalAlpha *= hp;
    ctx.fillStyle = "rgba(255,255,255,0.07)"; ctx.fillRect(box.x, box.y + kh, box.w * hp, box.h - kh);
    ctx.fillStyle = col; ctx.fillRect(box.x, box.y + box.h - 5, box.w * hp, 5);
    textIn(ctx, el.headline, { x: box.x + kh * 0.45, y: box.y + kh + 12, w: box.w - kh * 0.9, h: box.h - kh - 24 }, { size: el.size || "l", weight: 600, valign: "middle", reveal: clamp01((lt - 0.5) / Math.max(0.6, String(el.headline || "").length * 0.03)) });
    ctx.restore();
  }
}

// ---------- pieces for developing stories ----------
// Status board, case comparison, who came in and who left, phone call,
// what we know and don't, clock, calendar, escape path diagram.

// A simple standing figure: a head and shoulders, filled with a gradient.
function drawFigure(ctx, x, y, h, color, alpha = 1, ring = false) {
  const tone = toneOf(color || "soft");
  ctx.save(); ctx.globalAlpha *= alpha;
  const g = ctx.createLinearGradient(0, y - h, 0, y);
  g.addColorStop(0, hexA(tone.startsWith("#") ? tone : "#FFFFFF", 0.95)); g.addColorStop(1, hexA(tone.startsWith("#") ? tone : "#FFFFFF", 0.35));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y - h * 0.8, h * 0.15, 0, Math.PI * 2); ctx.fill();
  const w = h * 0.46, top = y - h * 0.6;
  ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.lineTo(x - w / 2, top + w * 0.35); ctx.quadraticCurveTo(x - w / 2, top, x, top); ctx.quadraticCurveTo(x + w / 2, top, x + w / 2, top + w * 0.35); ctx.lineTo(x + w / 2, y); ctx.closePath(); ctx.fill();
  if (ring) { ctx.strokeStyle = tone; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y - h * 0.48, h * 0.42, h * 0.62, 0, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
}

function drawStatus(ctx, el, lt, box) {
  const rows = (el.rows || []).filter((r) => r && r.name).slice(0, 7);
  const top = el.title ? 76 : 0;
  if (el.title) textIn(ctx, el.title, { x: box.x, y: box.y, w: box.w, h: 64 }, { size: "m", weight: 500 });
  const rowH = Math.min(130, (box.h - top) / Math.max(1, rows.length));
  const STATE = { alert: "red", ok: "blue", unknown: "soft", neutral: "white" };
  rows.forEach((r, i) => {
    const p = easeOut(step(lt, 0.25 + i * 0.35, 0.45));
    if (p <= 0) return;
    const y = box.y + top + i * rowH, col = toneOf(STATE[r.state] || "white");
    ctx.save(); ctx.globalAlpha *= p; ctx.translate(-30 * (1 - p), 0);
    ctx.fillStyle = "rgba(255,255,255,0.05)"; roundRect(ctx, box.x, y + 6, box.w, rowH - 12, 14); ctx.fill();
    ctx.fillStyle = col; roundRect(ctx, box.x, y + 6, 8, rowH - 12, 4); ctx.fill();
    textIn(ctx, r.name, { x: box.x + 34, y: y + rowH * 0.14, w: box.w * 0.5, h: rowH * 0.42 }, { size: 40, weight: 600, valign: "middle" });
    if (r.note) textIn(ctx, r.note, { x: box.x + 34, y: y + rowH * 0.56, w: box.w * 0.52, h: rowH * 0.34 }, { size: 26, weight: 400, color: "soft" });
    // the status, as a chip; "alert" pulses
    const sx = box.x + box.w - 30, sy = y + rowH / 2;
    ctx.font = font(700, 26); if ("letterSpacing" in ctx) ctx.letterSpacing = "3px";
    const label = String(r.status || "").toUpperCase(), tw = ctx.measureText(label).width + 64;
    ctx.fillStyle = hexA(col.startsWith("#") ? col : "#FFFFFF", 0.18); roundRect(ctx, sx - tw, sy - 26, tw, 52, 26); ctx.fill();
    ctx.strokeStyle = hexA(col.startsWith("#") ? col : "#FFFFFF", 0.7); ctx.lineWidth = 1.5; ctx.stroke();
    if (r.state === "alert") { const pulse = (lt * 1.2 + i * 0.2) % 1; ctx.save(); ctx.globalAlpha *= 1 - pulse; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx - tw + 28, sy, 8 + 14 * pulse, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(sx - tw + 28, sy, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = T.text; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(label, sx - tw + 46, sy + 1);
    if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
    ctx.restore();
  });
}

function drawCompare(ctx, el, lt, box) {
  const cols = (el.columns || []).filter(Boolean).slice(0, 3);
  const rows = (el.rows || []).filter((r) => r && r.label).slice(0, 7);
  if (!cols.length || !rows.length) return;
  const top = el.title ? 76 : 0;
  if (el.title) textIn(ctx, el.title, { x: box.x, y: box.y, w: box.w, h: 64 }, { size: "m", weight: 500 });
  const labelW = box.w * 0.26, colW = (box.w - labelW) / cols.length, headH = 70;
  const rowH = Math.min(110, (box.h - top - headH) / rows.length);
  cols.forEach((c, j) => {
    const p = easeOut(step(lt, 0.2 + j * 0.2, 0.5));
    ctx.save(); ctx.globalAlpha *= p;
    const x = box.x + labelW + colW * j, col = toneOf(c.color || ["red", "blue", "peach"][j]);
    glow(ctx, x + colW / 2, box.y + top + headH / 2, colW * 0.5, col, 0.35, 0.5);
    textIn(ctx, c.label, { x: x + 12, y: box.y + top, w: colW - 24, h: headH - 14 }, { size: 34, weight: 600, align: "center", valign: "middle" });
    ctx.fillStyle = col; ctx.fillRect(x + 24, box.y + top + headH - 8, colW - 48, 4);
    ctx.restore();
  });
  rows.forEach((r, i) => {
    const p = easeOut(step(lt, 0.7 + i * 0.3, 0.45));
    if (p <= 0) return;
    const y = box.y + top + headH + i * rowH;
    const vals = (r.values || []).slice(0, cols.length).map((v) => String(v == null ? "" : v));
    const same = r.same != null ? !!r.same : vals.every((v) => v.toLowerCase() === (vals[0] || "").toLowerCase());
    ctx.save(); ctx.globalAlpha *= p;
    if (i % 2 === 0) { ctx.fillStyle = "rgba(255,255,255,0.03)"; ctx.fillRect(box.x, y, box.w, rowH); }
    textIn(ctx, r.label, { x: box.x + 16, y, w: labelW - 24, h: rowH }, { size: 28, weight: 500, color: "soft", valign: "middle" });
    vals.forEach((v, j) => {
      const x = box.x + labelW + colW * j;
      if (!same) { const hp = easeOut(step(lt, 0.9 + i * 0.3, 0.5)); ctx.fillStyle = hexA(toneOf(cols[j].color || ["red", "blue", "peach"][j]), 0.16 * hp); roundRect(ctx, x + 10, y + 8, colW - 20, rowH - 16, 10); ctx.fill(); }
      textIn(ctx, v, { x: x + 20, y, w: colW - 40, h: rowH }, { size: 32, weight: same ? 400 : 600, align: "center", valign: "middle", color: same ? "soft" : "white" });
    });
    if (same && vals.length > 1) { ctx.font = font(500, 26); ctx.fillStyle = T.faint; ctx.textAlign = "center"; ctx.textBaseline = "middle"; for (let j = 1; j < vals.length; j++) ctx.fillText("=", box.x + labelW + colW * j, y + rowH / 2); }
    ctx.restore();
  });
}

function drawInOut(ctx, el, lt, box) {
  const ins = (el.in || []).filter(Boolean).slice(0, 5), outs = (el.out || []).filter(Boolean).slice(0, 5), stayed = (el.stayed || []).filter(Boolean).slice(0, 3);
  const lab = (x) => (typeof x === "string" ? x : x.label || "");
  const room = { x: box.x + box.w * 0.3, y: box.y + box.h * 0.12, w: box.w * 0.4, h: box.h * 0.62 };
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.04)"; roundRect(ctx, room.x, room.y, room.w, room.h, 22); ctx.fill();
  ctx.setLineDash([10, 10]); ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
  ctx.restore();
  if (el.place) textIn(ctx, el.place, { x: room.x, y: room.y - 54, w: room.w, h: 48 }, { size: "kicker", align: "center", color: "soft" });
  const fh = Math.min(room.h * 0.5, 190), floor = room.y + room.h - 40;
  const spread = (n, i, x0, w) => x0 + (w * (i + 0.5)) / Math.max(1, n);
  // in: walk from the left into the room
  const inP = easeInOut(step(lt, 0.3, 1.3)), swap = step(lt, 2.0, 0.5), outP = easeInOut(step(lt, 2.4, 1.4));
  if (swap < 1) ins.forEach((f, i) => {
    const tx = spread(ins.length, i, room.x + 30, room.w - 60), sx = box.x + 40 + i * 30;
    const x = sx + (tx - sx) * inP;
    drawFigure(ctx, x, floor, fh, (f && f.color) || "soft", (1 - swap) * Math.min(1, inP * 3));
    if (inP > 0.9) { ctx.save(); ctx.globalAlpha *= (1 - swap); textIn(ctx, lab(f), { x: x - 110, y: floor + 10, w: 220, h: 60 }, { size: 24, weight: 500, align: "center" }); ctx.restore(); }
  });
  if (el.inLabel && inP > 0) { ctx.save(); ctx.globalAlpha *= (1 - swap) * inP; textIn(ctx, el.inLabel, { x: box.x, y: box.y + box.h - 70, w: box.w, h: 60 }, { size: "s", align: "center", color: "soft" }); ctx.restore(); }
  // then: some leave to the right, someone stays behind
  if (swap > 0) {
    outs.forEach((f, i) => {
      const gap = Math.min(250, (box.x + box.w - (room.x + room.w)) / Math.max(1, outs.length) + 40);
      const sx = spread(outs.length, i, room.x + 30, room.w - 60), tx = box.x + box.w - 110 - (outs.length - 1 - i) * gap;
      const x = sx + (tx - sx) * outP;
      drawFigure(ctx, x, floor, fh, (f && f.color) || "blue", swap);
      ctx.save(); ctx.globalAlpha *= swap; textIn(ctx, lab(f), { x: x - 105, y: floor + 10, w: 210, h: 70 }, { size: 24, weight: 500, align: "center" }); ctx.restore();
    });
    stayed.forEach((f, i) => {
      const x = spread(stayed.length, i, room.x + room.w * 0.25, room.w * 0.5);
      const sp = easeOut(step(lt, 2.8, 0.6));
      glow(ctx, x, floor - fh * 0.5, fh * 1.2, toneOf((f && f.color) || "red"), 0.7 * sp, 1);
      drawFigure(ctx, x, floor, fh, (f && f.color) || "red", swap, sp > 0.5);
      ctx.save(); ctx.globalAlpha *= swap; textIn(ctx, lab(f), { x: x - 120, y: floor + 10, w: 240, h: 60 }, { size: 26, weight: 600, align: "center" }); ctx.restore();
    });
    if (el.outLabel) { ctx.save(); ctx.globalAlpha *= easeOut(step(lt, 3.2, 0.5)); textIn(ctx, el.outLabel, { x: box.x, y: box.y + box.h - 70, w: box.w, h: 60 }, { size: "s", align: "center" }); ctx.restore(); }
  }
}

function drawCall(ctx, el, lt, box) {
  const L = el.left || {}, R = el.right || {};
  const cy = box.y + box.h * 0.38, r = Math.min(box.h * 0.2, 110);
  const lx = box.x + box.w * 0.16, rx = box.x + box.w * 0.84;
  const pl = easeOut(step(lt, 0.2, 0.5)), pr = easeOut(step(lt, 0.5, 0.5));
  nodeDisc(ctx, lx, cy, r, L.name, L.color || "red", pl);
  nodeDisc(ctx, rx, cy, r, R.name, R.color || "blue", pr);
  [[L, lx, pl], [R, rx, pr]].forEach(([s, x, p]) => {
    ctx.save(); ctx.globalAlpha *= p;
    textIn(ctx, s.name, { x: x - 220, y: cy + r + 18, w: 440, h: 50 }, { size: 36, weight: 600, align: "center" });
    if (s.role) textIn(ctx, s.role, { x: x - 220, y: cy + r + 66, w: 440, h: 40 }, { size: 26, weight: 400, align: "center", color: "soft" });
    ctx.restore();
  });
  // the line between them, with signal travelling both ways
  const lp = easeInOut(step(lt, 0.8, 0.6));
  const a = lx + r + 20, b = rx - r - 20;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.2)"; ctx.lineWidth = 3; ctx.setLineDash([6, 10]);
  ctx.beginPath(); ctx.moveTo(a, cy); ctx.lineTo(a + (b - a) * lp, cy); ctx.stroke(); ctx.setLineDash([]);
  if (lp >= 1) for (let k = 0; k < 6; k++) {
    const u = ((lt * 0.6 + k / 6) % 1), dir = k % 2 ? 1 : -1, x = dir > 0 ? a + (b - a) * u : b - (b - a) * u;
    ctx.fillStyle = toneOf(dir > 0 ? L.color || "red" : R.color || "blue"); ctx.globalAlpha = Math.sin(u * Math.PI);
    ctx.beginPath(); ctx.arc(x, cy, 6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  const ip = easeOut(step(lt, 1.0, 0.5));
  if (ip > 0) drawIcon(ctx, { name: el.icon || "phone", color: "white" }, { x: box.x + box.w / 2 - 55, y: cy - 55, w: 110, h: 110 }, lt);
  if (el.label) { ctx.save(); ctx.globalAlpha *= ip; textIn(ctx, el.label, { x: box.x + box.w / 2 - 260, y: cy - 130, w: 520, h: 50 }, { size: "kicker", align: "center", color: "soft" }); ctx.restore(); }
  if (el.date) { ctx.save(); ctx.globalAlpha *= ip; textIn(ctx, el.date, { x: box.x + box.w / 2 - 260, y: cy + 70, w: 520, h: 40 }, { size: 24, weight: 400, align: "center", color: "soft" }); ctx.restore(); }
  if (el.result) {
    const rp = easeOut(step(lt, 2.0, 0.5));
    if (rp > 0) { ctx.save(); ctx.globalAlpha *= rp; pill(ctx, box.x + box.w / 2, box.y + box.h * 0.86 + 16 * (1 - rp), el.result, { size: 34, bg: hexA(T.glows[0], 0.25), border: hexA(T.glows[0], 0.8) }); ctx.restore(); }
  }
}

function drawKnowns(ctx, el, lt, box) {
  const known = (el.known || []).filter(Boolean).slice(0, 6), unknown = (el.unknown || []).filter(Boolean).slice(0, 6);
  const colW = box.w * 0.47;
  const column = (items, x, title, mark, color, delay) => {
    const tp = easeOut(step(lt, delay, 0.5));
    ctx.save(); ctx.globalAlpha *= tp;
    textIn(ctx, title, { x, y: box.y, w: colW, h: 50 }, { size: "kicker", color });
    ctx.fillStyle = toneOf(color); ctx.fillRect(x, box.y + 52, colW * tp, 3);
    ctx.restore();
    const rowH = Math.min(120, (box.h - 80) / Math.max(1, items.length));
    items.forEach((it, i) => {
      const p = easeOut(step(lt, delay + 0.4 + i * 0.35, 0.4));
      if (p <= 0) return;
      const y = box.y + 80 + i * rowH;
      ctx.save(); ctx.globalAlpha *= p;
      ctx.fillStyle = hexA(toneOf(color), 0.2); ctx.beginPath(); ctx.arc(x + 24, y + 28, 22, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = toneOf(color); ctx.lineWidth = 2; ctx.stroke();
      ctx.font = font(700, 26); ctx.fillStyle = T.text; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(mark, x + 24, y + 29);
      textIn(ctx, typeof it === "string" ? it : it.text, { x: x + 64, y: y + 4, w: colW - 70, h: rowH - 10 }, { size: 32, weight: 500, color: mark === "?" ? "soft" : "white" });
      ctx.restore();
    });
  };
  column(known, box.x, el.knownLabel || "What we know", "✓", "blue", 0.2);
  column(unknown, box.x + box.w - colW, el.unknownLabel || "What we don't know", "?", "red", 0.8);
}

function parseTime(el) {
  let h = Number(el.hour), m = Number(el.minute) || 0;
  if (!isFinite(h) && el.time) {
    const mt = String(el.time).toLowerCase().match(/(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/);
    if (mt) { h = +mt[1]; m = +(mt[2] || 0); if (mt[3] && mt[3][0] === "p" && h < 12) h += 12; if (mt[3] && mt[3][0] === "a" && h === 12) h = 0; }
  }
  return isFinite(h) ? { h: ((h % 24) + 24) % 24, m: Math.max(0, Math.min(59, m)) } : null;
}
function drawClock(ctx, el, lt, box) {
  const tm = parseTime(el);
  if (!tm) return;
  const r = Math.min(box.w, box.h) * 0.36, cx = box.x + box.w / 2, cy = box.y + r + 12;
  const p = easeInOut(step(lt, 0.3, 1.8));
  const total = (tm.h % 12) * 60 + tm.m, now = total * p;
  ctx.save();
  glow(ctx, cx, cy, r * 1.6, toneOf(el.color || "red"), 0.5 * p, 1);
  ctx.fillStyle = "rgba(255,255,255,0.04)"; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.lineWidth = 3; ctx.stroke();
  for (let i = 0; i < 60; i++) {
    const a = (Math.PI * 2 * i) / 60, big = i % 5 === 0;
    ctx.strokeStyle = big ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.18)"; ctx.lineWidth = big ? 4 : 2;
    ctx.beginPath(); ctx.moveTo(cx + Math.sin(a) * (r - (big ? 34 : 18)), cy - Math.cos(a) * (r - (big ? 34 : 18))); ctx.lineTo(cx + Math.sin(a) * (r - 8), cy - Math.cos(a) * (r - 8)); ctx.stroke();
  }
  // the stretch of time swept, as a soft wedge
  ctx.fillStyle = hexA(toneOf(el.color || "red"), 0.18);
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r - 40, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * (now % 720)) / 720); ctx.closePath(); ctx.fill();
  const hand = (ang, len, w, col) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(ang) * len, cy - Math.cos(ang) * len); ctx.stroke(); };
  hand((Math.PI * 2 * (now % 720)) / 720, r * 0.5, 10, T.text);
  hand((Math.PI * 2 * (now % 60)) / 60, r * 0.75, 6, toneOf(el.color || "red"));
  ctx.fillStyle = T.text; ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  const fp = easeOut(step(lt, 1.9, 0.5));
  if (fp > 0) {
    ctx.save(); ctx.globalAlpha *= fp;
    const h12 = tm.h % 12 || 12, ap = tm.h < 12 ? "AM" : "PM";
    textIn(ctx, `${el.approx ? "About " : ""}${h12}:${String(tm.m).padStart(2, "0")} ${ap}`, { x: box.x, y: cy + r + 24, w: box.w, h: 70 }, { size: "l", weight: 500, align: "center" });
    if (el.label) textIn(ctx, el.label, { x: box.x, y: cy + r + 100, w: box.w, h: box.y + box.h - (cy + r + 100) }, { size: "s", weight: 400, align: "center", color: "soft" });
    ctx.restore();
  }
}

function drawCalendar(ctx, el, lt, box) {
  const days = (el.days || []).map((d) => ({ ...d, dt: new Date(`${String(d.date).slice(0, 10)}T12:00:00`) })).filter((d) => !isNaN(d.dt));
  if (!days.length) return;
  const today = el.today ? new Date(`${String(el.today).slice(0, 10)}T12:00:00`) : null;
  const all = [...days.map((d) => d.dt), ...(today && !isNaN(today) ? [today] : [])];
  const first = new Date(Math.min(...all)), last = new Date(Math.max(...all));
  // a strip of whole days, from the first to the last date, padded to at least five
  const span = Math.min(14, Math.max(5, Math.round((last - first) / 864e5) + 2));
  const start = new Date(first.getTime() - (span > Math.round((last - first) / 864e5) + 1 ? 864e5 * Math.floor((span - Math.round((last - first) / 864e5) - 1) / 2) : 0));
  const strip = Array.from({ length: span }, (_, i) => new Date(start.getTime() + i * 864e5));
  const top = 70;
  textIn(ctx, el.month || first.toLocaleDateString("en-US", { month: "long", year: "numeric" }), { x: box.x, y: box.y, w: box.w, h: 60 }, { size: "m", weight: 500 });
  const cw = box.w / span, ch = Math.min(170, box.h * 0.42), y = box.y + top;
  strip.forEach((d, i) => {
    const p = easeOut(step(lt, 0.15 + i * 0.06, 0.4));
    const x = box.x + i * cw;
    const mark = days.find((m) => m.dt.toDateString() === d.toDateString());
    const isToday = today && today.toDateString() === d.toDateString();
    ctx.save(); ctx.globalAlpha *= p;
    const col = mark ? toneOf(mark.color || "red") : null;
    ctx.fillStyle = mark ? hexA(col, 0.22) : "rgba(255,255,255,0.04)"; roundRect(ctx, x + 6, y, cw - 12, ch, 14); ctx.fill();
    if (mark) { ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.stroke(); glow(ctx, x + cw / 2, y + ch / 2, cw, col, 0.5, 1); }
    if (isToday) { ctx.strokeStyle = T.text; ctx.lineWidth = 3; roundRect(ctx, x + 2, y - 4, cw - 4, ch + 8, 16); ctx.stroke(); }
    ctx.font = font(500, Math.min(24, cw * 0.22)); ctx.fillStyle = T.soft; ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillText(d.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase(), x + cw / 2, y + 16);
    ctx.font = font(600, Math.min(64, cw * 0.48)); ctx.fillStyle = mark || isToday ? T.text : "rgba(255,255,255,0.55)";
    ctx.fillText(String(d.getDate()), x + cw / 2, y + 48);
    if (isToday) { ctx.font = font(700, 18); ctx.fillStyle = T.text; ctx.fillText("TODAY", x + cw / 2, y + ch - 30); }
    ctx.restore();
  });
  // labels under the marked days, staggered so neighbours don't collide
  days.forEach((m, k) => {
    const i = strip.findIndex((d) => d.toDateString() === m.dt.toDateString());
    if (i < 0) return;
    const p = easeOut(step(lt, 0.9 + k * 0.35, 0.5));
    if (p <= 0) return;
    const x = box.x + i * cw + cw / 2, ly = y + ch + 26 + (k % 2) * 90;
    ctx.save(); ctx.globalAlpha *= p;
    ctx.strokeStyle = toneOf(m.color || "red"); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y + ch); ctx.lineTo(x, ly); ctx.stroke();
    textIn(ctx, m.label, { x: x - 170, y: ly + 6, w: 340, h: 80 }, { size: 28, weight: 500, align: "center" });
    ctx.restore();
  });
}

// A schematic of a route through a place — rooms or stops as boxes, a path
// traced between them. Always tagged as an illustration.
function drawPath(ctx, el, lt, box) {
  const nodes = (el.nodes || []).filter((n) => n && n.id != null).slice(0, 7);
  if (nodes.length < 2) return;
  const route = (el.route && el.route.length ? el.route : nodes.map((n) => n.id)).filter((id) => nodes.some((n) => n.id === id));
  const order = route.length >= 2 ? route : nodes.map((n) => n.id);
  const n = order.length, slotW = box.w / n;
  const bw = Math.min(300, slotW - 40), bh = Math.min(150, box.h * 0.26);
  const pos = {};
  order.forEach((id, i) => { pos[id] = { x: box.x + slotW * (i + 0.5), y: box.y + box.h * (i % 2 ? 0.62 : 0.34) }; });
  nodes.forEach((nd) => { if (!pos[nd.id]) pos[nd.id] = { x: box.x + box.w / 2, y: box.y + box.h * 0.85 }; });
  const pathP = easeInOut(step(lt, 0.9, 0.6 + n * 0.5));
  // the path, segment by segment, with a dot travelling along it
  ctx.save();
  ctx.strokeStyle = T.glows[0]; ctx.lineWidth = 5; ctx.lineCap = "round"; ctx.setLineDash([14, 12]);
  ctx.beginPath();
  let head = [pos[order[0]].x, pos[order[0]].y];
  ctx.moveTo(head[0], head[1]);
  for (let i = 1; i < n; i++) {
    const f = Math.max(0, Math.min(1, pathP * (n - 1) - (i - 1)));
    if (f <= 0) break;
    const a = pos[order[i - 1]], b = pos[order[i]];
    head = [a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f];
    ctx.lineTo(head[0], head[1]);
  }
  ctx.stroke(); ctx.setLineDash([]);
  ctx.restore();
  order.forEach((id, i) => {
    const nd = nodes.find((x) => x.id === id), p = pos[id];
    const ap = easeOut(step(lt, 0.2 + i * 0.15, 0.45));
    const marked = el.mark != null ? el.mark === id : !!nd.highlight;
    ctx.save(); ctx.globalAlpha *= ap;
    if (marked) glow(ctx, p.x, p.y, bw, T.glows[0], 0.7, 0.8);
    // solid underneath, so the route passes behind the rooms rather than through them
    roundRect(ctx, p.x - bw / 2, p.y - bh / 2, bw, bh, 18); ctx.fillStyle = "#151217"; ctx.fill();
    ctx.fillStyle = marked ? "rgba(227,38,30,0.18)" : "rgba(255,255,255,0.05)"; ctx.fill();
    ctx.strokeStyle = marked ? T.glows[0] : "rgba(255,255,255,0.3)"; ctx.lineWidth = marked ? 3 : 2; ctx.stroke();
    if (nd.icon && ICONS[nd.icon]) drawIcon(ctx, { name: nd.icon, color: marked ? "red" : "white", badge: false }, { x: p.x - 26, y: p.y - bh / 2 + 14, w: 52, h: 52 }, lt);
    textIn(ctx, nd.label, { x: p.x - bw / 2 + 14, y: p.y - bh / 2 + (nd.icon ? 66 : 20), w: bw - 28, h: bh - (nd.icon ? 74 : 40) }, { size: 28, weight: 600, align: "center", valign: "middle" });
    ctx.restore();
    if (nd.note) { const np = easeOut(step(lt, 0.9 + i * 0.5, 0.5)); ctx.save(); ctx.globalAlpha *= np; textIn(ctx, nd.note, { x: p.x - bw / 2 - 20, y: p.y + bh / 2 + 12, w: bw + 40, h: 70 }, { size: 22, weight: 400, align: "center", color: "soft" }); ctx.restore(); }
  });
  if (pathP > 0 && pathP < 1) { ctx.save(); ctx.fillStyle = T.text; ctx.shadowColor = T.glows[0]; ctx.shadowBlur = 20; ctx.beginPath(); ctx.arc(head[0], head[1], 12, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
  // always say this is a diagram, not a plan of the real place
  ctx.save(); ctx.font = font(500, 20); if ("letterSpacing" in ctx) ctx.letterSpacing = "3px"; ctx.fillStyle = T.faint; ctx.textAlign = "right"; ctx.textBaseline = "bottom";
  ctx.fillText(String(el.tag || "Illustration · not to scale").toUpperCase(), box.x + box.w, box.y + box.h); if ("letterSpacing" in ctx) ctx.letterSpacing = "0px"; ctx.restore();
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
// A push toward one element that never cuts another off: the zoom stops where
// the whole layout still fits, and the view slides only as far as it can while
// keeping every element inside the frame.
function keepInFrame(v, boxes) {
  if (!boxes || !boxes.length) return v;
  const m = 40;
  const x0 = Math.min(...boxes.map((b) => b.x)) - m, x1 = Math.max(...boxes.map((b) => b.x + b.w)) + m;
  const y0 = Math.min(...boxes.map((b) => b.y)) - m, y1 = Math.max(...boxes.map((b) => b.y + b.h)) + m;
  const z = Math.max(1, Math.min(v.z, W / Math.max(1, x1 - x0), H / Math.max(1, y1 - y0)));
  const hw = W / (2 * z), hh = H / (2 * z);
  const clampC = (c, lo, hi, half) => (hi - lo <= 2 * half ? Math.min(Math.max(c, hi - half), lo + half) : (lo + hi) / 2);
  return { ...v, z, x: clampC(v.x, x0, x1, hw), y: clampC(v.y, y0, y1, hh) };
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
      ? keepInFrame({ z: Math.min(1.18, Math.max(1.04, (Number(m.zoom) || 1.15) * 0.85)), ...centre(b), focus: idx }, boxes)
      : { z: Math.max(1, Math.min(1.3, Number(m.zoom) || 1.03)), x: wide.x, y: wide.y, focus: null };
    return { when, target: clampView(target) };
  }).filter(Boolean).sort((a, b) => a.when - b.when);
  const settle = clampView(keepInFrame(wide, boxes));
  // a close-up lasts until something new appears: then the camera pulls back
  // so the new line is seen sharp and whole, not blurred or cut off at the edge
  moves.slice().forEach((m, k) => {
    if (m.target.focus == null) return;
    const nextMove = k + 1 < moves.length ? moves[k + 1].when : Infinity;
    const enter = (times || []).map((x, i) => (i !== m.target.focus && x.start > m.when + 0.4 ? x.start : Infinity)).reduce((a, b) => Math.min(a, b), Infinity);
    if (enter < nextMove && enter < dur) moves.push({ when: Math.max(m.when + 0.6, enter - 0.15), target: settle });
  });
  moves.sort((a, b) => a.when - b.when);
  // walk the keyframes
  let v = clampView(keepInFrame(startV, boxes)), focus = null, focusAmt = 0;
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
  const f = cueFrac(spec.covers, cue);
  return f == null ? null : Math.max(0, f * dur - 0.25);
}

// A half-screen scene plays beside a source clip: the editor puts the clip,
// scaled to half size, in the left half (0–960 across, 270–810 down) and the
// scene fills the right half. Its boxes are given for that half and placed here.
export function halfSpec(spec) {
  if (!spec || !spec.half || spec._halved) return spec;
  const mapBox = (b) => { const [x = 0, y = 0, w = 100, h = 10] = Array.isArray(b) ? b.map(Number) : []; return [52 + x * 0.44, y, w * 0.44, h]; };
  return { ...spec, _halved: true,
    elements: (spec.elements || []).map((e) => (e && e.box ? { ...e, box: mapBox(e.box) } : e)),
    glows: (Array.isArray(spec.glows) && spec.glows.length ? spec.glows : [{ x: 70, y: 50, color: "red", size: "l" }, { x: 86, y: 40, color: "blue", size: "m" }]).map((g) => ({ ...g, x: g._h ? g.x : 52 + (Number(g.x) || 50) * 0.44 })) };
}
function drawScene(ctx, spec, t, dur, prep) {
  spec = halfSpec(spec);
  base(ctx);
  const els = (spec.elements || []).slice(0, 16);
  const times = (prep && prep.times) || sceneTimes(spec, dur);
  // light: given by the scene, or behind the first big element
  const firstAt = times.length ? Math.min(...times.map((x) => x.start)) : 0;
  const glows = Array.isArray(spec.glows) && spec.glows.length ? spec.glows : [{ x: 62, y: 52, color: "red", size: "l" }, { x: 36, y: 48, color: "blue", size: "m" }];
  const boxes = els.map((el) => boxPx(el.box));
  // a still camera: elements move, the frame does not
  const cam = { z: 1, x: W / 2, y: H / 2, dx: 0, dy: 0, rot: 0, focus: null, focusAmt: 0 };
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
    // the rest of the frame dims a little while the camera leans in; nothing is blurred
    ctx.globalAlpha = (enter === "draw" || enter === "wipe" ? Math.min(1, p * 3) : p) * out * (1 - 0.25 * soft);
    if (enter === "rise") ctx.translate(0, 28 * (1 - p));
    if (enter === "slide-left") ctx.translate(-70 * (1 - p), 0);
    if (enter === "slide-right") ctx.translate(70 * (1 - p), 0);
    if (enter === "pop") { const k = 0.8 + 0.2 * p + Math.sin(p * Math.PI) * 0.04; ctx.translate(box.x + box.w / 2, box.y + box.h / 2); ctx.scale(k, k); ctx.translate(-(box.x + box.w / 2), -(box.y + box.h / 2)); }
    if (enter === "stamp") {
      // lands hard: drops in from large, with a small jolt
      const sp = easeOut(step(lt, 0, 0.22)), k = 1.5 - 0.5 * sp;
      const jolt = lt > 0.22 && lt < 0.5 ? Math.sin((lt - 0.22) * 70) * 6 * (1 - (lt - 0.22) / 0.28) : 0;
      ctx.globalAlpha = Math.min(1, sp * 2) * out * (1 - 0.4 * soft);
      ctx.translate(box.x + box.w / 2 + jolt, box.y + box.h / 2); ctx.rotate((-2 * Math.PI / 180) * sp); ctx.scale(k, k); ctx.translate(-(box.x + box.w / 2), -(box.y + box.h / 2));
    }
    if (enter === "wipe") { ctx.beginPath(); ctx.rect(box.x - 10, box.y - 10, (box.w + 20) * easeInOut(step(lt, 0, 0.8)), box.h + 20); ctx.clip(); }
    const extra = el.type === "map" && Array.isArray(el.points) ? { _pointStarts: el.points.map((pt, k) => 0.5 + k * 0.45) } : {};
    drawElement(ctx, { ...el, ...extra, _i: i, enter }, lt, box, { maps: prep && prep.maps, dur });
    ctx.restore();
  });
  ctx.restore();
  if (spec.source) sourceLine(ctx, t, spec.source, spec.half ? 1020 : 120);
}

export async function prepareScene(spec) {
  spec = halfSpec(spec);
  const maps = {};
  await Promise.all((spec.elements || []).map(async (el, i) => {
    if (el && el.type === "map") { try { maps[i] = await prepareMap(el, boxPx(el.box)); } catch (e) { /* map left out */ } }
  }));
  const missing = Object.values(maps).flatMap((m) => m.missing || []);
  return { maps, missing };
}

// ---------- public ----------

export async function prepare(spec, assets) {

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
    // ready-made layouts, on a still camera
    base(ctx);
    ctx.save();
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

// Every exported animation runs this long past its last move: the finished
// picture stays while its ambient motion carries on, so it never cuts out on
// the final keyframe.
export const HOLD = 2;
export const graphicSeconds = (g) => Math.max(4, Math.min(20, Math.round((g && g.seconds) || 6)));

async function pickCodec(w = W, h = H, fps = FPS, bitrate = 18_000_000) {
  if (typeof VideoEncoder === "undefined") return null;
  // 4K and 60 fps need a higher H.264 level; the rest fit level 4
  const big = w * h > 1920 * 1088 || fps > 30;
  for (const codec of [...(big ? ["avc1.640033", "avc1.640034", "avc1.4d0033"] : []), "avc1.640028", "avc1.4d0028", "avc1.42003e", "avc1.42002a"]) {
    try {
      const r = await VideoEncoder.isConfigSupported({ codec, width: w, height: h, bitrate, framerate: fps });
      if (r && r.supported) return codec;
    } catch (e) { /* try the next */ }
  }
  return null;
}

async function pickAudio(buf) {
  if (typeof AudioEncoder === "undefined") return null;
  for (const [codec, mux] of [["mp4a.40.2", "aac"], ["opus", "opus"]]) {
    try { const r = await AudioEncoder.isConfigSupported({ codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 }); if (r && r.supported) return { codec, mux }; }
    catch (e) { /* try the next */ }
  }
  return null;
}
// An AudioBuffer (48 kHz) into the muxer, cut or padded with silence to the video's length.
async function encodeAudio(buf, aud, muxer, seconds) {
  let failed = null;
  const enc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { failed = e; } });
  enc.configure({ codec: aud.codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 });
  const total = Math.round(seconds * 48000), step = 4800;
  const ch = [buf.getChannelData(0), buf.getChannelData(Math.min(1, buf.numberOfChannels - 1))];
  for (let i = 0; i < total; i += step) {
    const n = Math.min(step, total - i), data = new Float32Array(n * 2);
    for (let c = 0; c < 2; c++) for (let k = 0; k < n; k++) data[c * n + k] = ch[c][i + k] || 0;
    const ad = new AudioData({ format: "f32-planar", sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i * 1e6) / 48000), data });
    enc.encode(ad); ad.close();
    if (failed) throw failed;
  }
  await enc.flush(); enc.close();
  if (failed) throw failed;
}

// Render the whole animation and return { blob, ext }. MP4 (H.264) wherever the
// browser can encode it; otherwise a WebM recorded in real time.
// Encode frames to an H.264 MP4. drawAt(ctx, t) draws the frame at t; it may
// be async (custom animations come back from their sandbox). Returns null
// when this browser can't encode, so the caller can fall back.
export async function encodeVideo(seconds, drawAt, { onProgress, signal, width = W, height = H, audio = null, fps: FPSo = FPS } = {}) {
  const FPS = FPSo;
  const bitrate = Math.round(18_000_000 * Math.max(1, (width * height) / (1920 * 1080)) ** 0.75 * (FPS > 30 ? 1.4 : 1));
  const codec = await pickCodec(width, height, FPS, bitrate);
  if (!codec) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  const frames = Math.round(seconds * FPS);
  const { Muxer, ArrayBufferTarget } = await import("mp4-muxer");
  // the voice, when there is one: AAC where the browser can encode it, else Opus (both play on YouTube)
  const aud = audio ? await pickAudio(audio) : null;
  if (audio && !aud) throw new Error("This browser can't add the audio to the video. Use Chrome or Edge on a computer.");
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: "avc", width, height, frameRate: FPS }, ...(aud ? { audio: { codec: aud.mux, numberOfChannels: 2, sampleRate: 48000 } } : {}), fastStart: "in-memory" });
  let failed = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failed = e; } });
  enc.configure({ codec, width, height, bitrate, framerate: FPS, avc: { format: "avc" } });
  if (aud) await encodeAudio(audio, aud, muxer, seconds);
  for (let i = 0; i < frames; i++) {
    if (signal && signal.aborted) { enc.close(); const e = new Error("Cancelled"); e.cancelled = true; throw e; }
    if (failed) throw failed;
    await drawAt(ctx, i / FPS);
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

export async function renderVideo(spec, seconds, { onProgress, signal, assets } = {}) {
  const prep = await prepare(spec, assets);
  await brandReady();
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  // past the end the elements stay put and the ambient motion (glows, pulses) carries on
  const at = (t) => t;
  const total = seconds + HOLD;
  const made = await encodeVideo(total, (c, t) => drawFrame(c, spec, at(t), seconds, prep), { onProgress, signal });
  if (made) return made;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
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
      if ((signal && signal.aborted) || t >= total) { resolve(); return; }
      drawFrame(ctx, spec, at(t), seconds, prep);
      if (onProgress) onProgress(t / total);
      requestAnimationFrame(tick);
    };
    tick();
  });
  rec.stop();
  await done;
  if (signal && signal.aborted) { const e = new Error("Cancelled"); e.cancelled = true; throw e; }
  return { blob: new Blob(parts, { type: type.split(";")[0] }), ext: type.startsWith("video/mp4") ? "mp4" : "webm" };
}
