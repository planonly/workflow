// Motion graphics for voice-over videos: maps, numbers, bar charts and
// timelines, drawn on a 1920x1080 canvas and exported as an MP4 the editor can
// drop straight onto the timeline. Everything runs in the browser.

export const W = 1920, H = 1080, FPS = 30;

// Founding Press: deep red (#8B0000) with white, as in the quill logo.
const C = {
  bg: "#5C0000", bg2: "#8B0000", grid: "rgba(255,255,255,0.04)",
  text: "#FFFFFF", soft: "rgba(255,255,255,0.78)", faint: "rgba(255,255,255,0.55)",
  accent: "#FFFFFF", accent2: "#F0C4C4",
  bar: "rgba(255,255,255,0.28)", line: "rgba(255,255,255,0.3)",
  land: "#6A0000", landEdge: "#9A1A1A", hiEdge: "#FFFFFF", hiEdge2: "#FFFFFF",
  ink: "#5C0000", labelBg: "rgba(60,0,0,0.85)",
};
import quillUrl from "../assets/fp-quill.png";
let quillImg = null;
function quill() {
  if (quillImg || typeof Image === "undefined") return quillImg;
  quillImg = new Image(); quillImg.src = quillUrl;
  return quillImg;
}
export function brandReady() {
  const img = quill();
  if (!img || img.complete) return Promise.resolve();
  return new Promise((r) => { img.onload = r; img.onerror = r; });
}
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const font = (weight, size) => `${weight} ${size}px ${FONT}`;

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const easeInOut = (x) => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
// progress of a step that starts at `a` seconds and lasts `d` seconds
const step = (t, a, d) => clamp01((t - a) / d);

// ---------- shared pieces ----------

function background(ctx) {
  const g = ctx.createRadialGradient(W * 0.35, H * 0.3, 100, W * 0.5, H * 0.5, W * 0.85);
  g.addColorStop(0, C.bg2); g.addColorStop(1, C.bg);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 80) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += 80) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke(); }
}

// The quill, small in the bottom-right corner.
function mark(ctx) {
  const img = quill();
  if (!img || !img.complete || !img.naturalWidth) return;
  const h = 84, w = (img.naturalWidth / img.naturalHeight) * h;
  ctx.save(); ctx.globalAlpha = 0.9;
  ctx.drawImage(img, W - 90 - w, H - 60 - h, w, h);
  ctx.restore();
}

function wrap(ctx, text, maxWidth) {
  const out = []; let line = "";
  String(text || "").split(/\s+/).filter(Boolean).forEach((w) => {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && line) { out.push(line); line = w; } else line = next;
  });
  if (line) out.push(line);
  return out;
}

function title(ctx, t, text, { x = 120, y = 120, size = 64, maxWidth = 1500 } = {}) {
  if (!text) return 0;
  const p = easeOut(step(t, 0.15, 0.6));
  ctx.save();
  ctx.globalAlpha = p;
  ctx.fillStyle = C.accent; ctx.fillRect(x, y, 10 * p, size * 1.05);
  ctx.font = font(800, size); ctx.fillStyle = C.text; ctx.textBaseline = "top";
  const lines = wrap(ctx, text, maxWidth).slice(0, 2);
  lines.forEach((l, i) => ctx.fillText(l, x + 36 - 30 * (1 - p), y + i * size * 1.15));
  ctx.restore();
  return lines.length * size * 1.15;
}

function sourceLine(ctx, t, text) {
  if (!text) return;
  ctx.save();
  ctx.globalAlpha = easeOut(step(t, 1.0, 0.6));
  ctx.font = font(500, 28); ctx.fillStyle = C.faint; ctx.textBaseline = "alphabetic";
  ctx.fillText(`Source: ${text}`, 120, H - 80);
  ctx.restore();
}

function formatNumber(v, decimals) {
  const n = Number(v) || 0;
  return n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
const decimalsOf = (v) => { const s = String(v); const i = s.indexOf("."); return i < 0 ? 0 : Math.min(2, s.length - i - 1); };

// ---------- number ----------

function drawNumber(ctx, spec, t) {
  background(ctx);
  const value = Number(spec.value) || 0;
  const d = decimalsOf(spec.value);
  const p = easeOut(step(t, 0.3, 1.6));
  const shown = `${spec.prefix || ""}${formatNumber(value * p, d)}`;
  const suffix = (spec.suffix || "").trim();
  const shortSuffix = suffix.length <= 2; // %, k, m sit inside the number
  ctx.save();
  ctx.globalAlpha = easeOut(step(t, 0.2, 0.5));
  ctx.textBaseline = "alphabetic";
  let size = 260;
  ctx.font = font(900, size);
  const main = shortSuffix ? shown + suffix : shown;
  const finalW = () => ctx.measureText(`${spec.prefix || ""}${formatNumber(value, d)}${shortSuffix ? suffix : ""}`).width;
  while (finalW() > 1600 && size > 120) { size -= 10; ctx.font = font(900, size); }
  const wNow = ctx.measureText(main).width;
  const cy = H / 2 + size * 0.28;
  ctx.fillStyle = C.text;
  ctx.fillText(main, (W - finalW()) / 2 + (finalW() - wNow) / 2, cy - (suffix && !shortSuffix ? 40 : 0));
  if (suffix && !shortSuffix) {
    ctx.globalAlpha = easeOut(step(t, 1.2, 0.6));
    ctx.font = font(800, 84); ctx.fillStyle = C.accent2;
    const sw = ctx.measureText(suffix).width;
    ctx.fillText(suffix, (W - sw) / 2, cy + 70);
  }
  ctx.restore();
  // label under it, with an accent rule
  ctx.save();
  const lp = easeOut(step(t, 0.9, 0.7));
  ctx.globalAlpha = lp;
  ctx.font = font(600, 50); ctx.fillStyle = C.soft; ctx.textBaseline = "top";
  const lines = wrap(ctx, spec.label, 1400).slice(0, 2);
  const top = H / 2 + size * 0.28 + (suffix && !shortSuffix ? 140 : 60);
  ctx.fillStyle = C.accent; ctx.fillRect((W - 160 * lp) / 2, top, 160 * lp, 6);
  ctx.fillStyle = C.soft;
  lines.forEach((l, i) => { const lw = ctx.measureText(l).width; ctx.fillText(l, (W - lw) / 2, top + 36 + i * 62); });
  ctx.restore();
  sourceLine(ctx, t, spec.source);
}

// ---------- bars ----------

function drawBars(ctx, spec, t) {
  background(ctx);
  const head = title(ctx, t, spec.title);
  const items = (spec.items || []).filter((i) => i && i.label != null).slice(0, 6);
  if (!items.length) return;
  const max = Math.max(...items.map((i) => Math.max(0, Number(i.value) || 0)), 1);
  const d = Math.max(...items.map((i) => decimalsOf(i.value)));
  const top = 120 + head + 90, bottom = H - 170;
  const rowH = Math.min(140, (bottom - top) / items.length);
  const barH = rowH * 0.56;
  const labelW = 470, x0 = 120 + labelW, maxW = W - x0 - 330;
  const unit = (spec.unit || "").trim();
  items.forEach((it, i) => {
    const y = top + i * rowH;
    const p = easeInOut(step(t, 0.6 + i * 0.18, 1.1));
    ctx.save();
    ctx.globalAlpha = easeOut(step(t, 0.4 + i * 0.18, 0.4));
    ctx.font = font(700, 40); ctx.fillStyle = C.text; ctx.textBaseline = "middle";
    const lab = wrap(ctx, it.label, labelW - 40).slice(0, 2);
    lab.forEach((l, k) => ctx.fillText(l, 120, y + barH / 2 + (k - (lab.length - 1) / 2) * 44));
    const v = Math.max(0, Number(it.value) || 0);
    const w = Math.max(6, (v / max) * maxW * p);
    ctx.fillStyle = v === max ? C.accent : C.bar;
    roundRect(ctx, x0, y, w, barH, 8); ctx.fill();
    ctx.globalAlpha *= easeOut(step(t, 1.2 + i * 0.18, 0.5));
    ctx.font = font(800, 44); ctx.fillStyle = C.text;
    const num = formatNumber(v * p, d);
    // "$bn" -> $66.5bn, "$" -> $66.5, "%" -> 62%, "votes" -> 212 votes
    const valText = unit.startsWith("$") ? `$${num}${unit.slice(1)}` : unit && unit.length <= 2 ? `${num}${unit}` : `${num}${unit ? ` ${unit}` : ""}`;
    ctx.fillText(valText, x0 + w + 24, y + barH / 2);
    ctx.restore();
  });
  sourceLine(ctx, t, spec.source);
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------- timeline ----------

function drawTimeline(ctx, spec, t) {
  background(ctx);
  title(ctx, t, spec.title);
  const ev = (spec.events || []).filter((e) => e && (e.date || e.text)).slice(0, 6);
  if (!ev.length) return;
  const slot = (W - 240) / ev.length;
  const colW = Math.min(440, slot - 40);
  const xs = ev.map((_, i) => 120 + slot * (i + 0.5));
  const x0 = xs[0], x1 = ev.length > 1 ? xs[ev.length - 1] : xs[0] + 1, y = H / 2 + 40;
  const lp = easeInOut(step(t, 0.4, 0.5 + ev.length * 0.45));
  ctx.save();
  ctx.strokeStyle = C.line; ctx.lineWidth = 6; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + (x1 - x0) * lp, y); ctx.stroke();
  ctx.restore();
  ev.forEach((e, i) => {
    const x = xs[i];
    const at = 0.5 + (ev.length > 1 ? (i / (ev.length - 1)) : 0) * (0.5 + ev.length * 0.45) * 0.92;
    const p = easeOut(step(t, at, 0.5));
    if (p <= 0) return;
    const last = i === ev.length - 1;
    ctx.save();
    ctx.globalAlpha = p;
    ctx.fillStyle = last ? C.accent : C.accent2;
    ctx.beginPath(); ctx.arc(x, y, 14 + 6 * (1 - p), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.bg2; ctx.lineWidth = 5; ctx.stroke();
    const tx = x;
    ctx.textAlign = "center";
    ctx.font = font(800, 44); ctx.fillStyle = last ? C.accent : C.text; ctx.textBaseline = "alphabetic";
    ctx.fillText(e.date || "", tx, y - 48 - 12 * (1 - p));
    ctx.font = font(500, 36); ctx.fillStyle = C.soft; ctx.textBaseline = "top";
    wrap(ctx, e.text, colW).slice(0, 3).forEach((l, k) => ctx.fillText(l, tx, y + 48 + 12 * (1 - p) + k * 46));
    ctx.restore();
  });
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
  const widthOf = (text, big) => { if (!m) return text.length * 20 + 36; m.font = font(800, big ? 40 : 34); return m.measureText(text).width + 36; };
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
      if (!hit(b)) { pick = { xy: [x, y], b }; break; }
    }
    if (!pick) { const x = l.anchor[0], y = l.anchor[1] + l.dy; pick = { xy: [x, y], b: { x0: x - w / 2, x1: x + w / 2, y0: y - 30, y1: y + 30 } }; }
    boxes.push(pick.b);
    return { ...l, xy: pick.xy };
  });
}

function drawMap(ctx, spec, t, dur, prep) {
  background(ctx);
  if (!prep) return;
  const zoom = 1 + 0.05 * easeInOut(t / Math.max(1, dur));
  ctx.save();
  ctx.translate(W / 2, (H + 100) / 2); ctx.scale(zoom, zoom); ctx.translate(-W / 2, -(H + 100) / 2);
  ctx.globalAlpha = easeOut(step(t, 0, 0.8));
  const path = prep.path(ctx);
  ctx.fillStyle = C.land; ctx.strokeStyle = C.landEdge; ctx.lineWidth = 1.2 / zoom;
  prep.features.forEach((f) => { ctx.beginPath(); path(f); ctx.fill(); ctx.stroke(); });
  ctx.globalAlpha = 1;
  prep.highlights.forEach((h, i) => {
    const p = easeOut(step(t, 0.5 + i * 0.3, 0.6));
    if (p <= 0) return;
    ctx.save();
    ctx.globalAlpha = (0.25 + 0.7 * p) * (i === 0 ? 1 : 0.85);
    ctx.fillStyle = i === 0 ? C.accent : C.accent2;
    ctx.beginPath(); path(h.f); ctx.fill();
    ctx.globalAlpha = p; ctx.strokeStyle = C.hiEdge; ctx.lineWidth = 2.5 / zoom; ctx.stroke();
    ctx.restore();
  });
  // arrow between two named places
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
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 - Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.25;
      ctx.save();
      ctx.lineCap = "round";
      ctx.beginPath();
      let last = a, prev = a;
      for (let i = 0; i <= 40 * p; i++) {
        const u = i / 40;
        const x = (1 - u) * (1 - u) * a[0] + 2 * (1 - u) * u * mx + u * u * b[0];
        const y = (1 - u) * (1 - u) * a[1] + 2 * (1 - u) * u * my + u * u * b[1];
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        prev = last; last = [x, y];
      }
      ctx.strokeStyle = C.ink; ctx.lineWidth = 13 / zoom; ctx.stroke();
      ctx.strokeStyle = C.text; ctx.lineWidth = 7 / zoom; ctx.stroke();
      if (p > 0.05) {
        const ang = Math.atan2(last[1] - prev[1], last[0] - prev[0]);
        ctx.fillStyle = C.text; ctx.beginPath();
        ctx.moveTo(last[0] + Math.cos(ang) * 22, last[1] + Math.sin(ang) * 22);
        ctx.lineTo(last[0] + Math.cos(ang + 2.5) * 26, last[1] + Math.sin(ang + 2.5) * 26);
        ctx.lineTo(last[0] + Math.cos(ang - 2.5) * 26, last[1] + Math.sin(ang - 2.5) * 26);
        ctx.closePath(); ctx.strokeStyle = C.ink; ctx.lineWidth = 6 / zoom; ctx.lineJoin = "round"; ctx.stroke(); ctx.fill();
      }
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
    ctx.globalAlpha = (1 - pulse) * 0.6 * p; ctx.strokeStyle = C.text; ctx.lineWidth = 3 / zoom;
    ctx.beginPath(); ctx.arc(x, y, (12 + 36 * pulse) / zoom, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = p; ctx.fillStyle = C.ink;
    ctx.beginPath(); ctx.arc(x, y, (15 * p) / zoom, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.text;
    ctx.beginPath(); ctx.arc(x, y, (9 * p) / zoom, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  });
  ctx.restore();
  // labels, drawn unzoomed so text stays crisp and readable
  const toScreen = ([x, y]) => [(x - W / 2) * zoom + W / 2, (y - (H + 100) / 2) * zoom + (H + 100) / 2];
  const label = (text, xy, p, big) => {
    if (!xy || p <= 0) return;
    const [x, y] = toScreen(xy);
    ctx.save();
    ctx.globalAlpha = p;
    ctx.font = font(800, big ? 40 : 34); ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const w = ctx.measureText(text).width + 36;
    ctx.fillStyle = C.labelBg; roundRect(ctx, x - w / 2, y - 30, w, 60, 10); ctx.fill();
    ctx.fillStyle = C.text; ctx.fillText(text, x, y + 1);
    ctx.restore();
  };
  (prep.labels || []).forEach((l) => label(l.text, l.xy, easeOut(step(t, l.at, 0.5)), l.big));
  title(ctx, t, spec.title);
  if (spec.caption) {
    ctx.save();
    ctx.globalAlpha = easeOut(step(t, 1.6, 0.6));
    ctx.font = font(600, 40); ctx.fillStyle = C.soft; ctx.textBaseline = "alphabetic";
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
  else if (spec.kind === "map") drawMap(ctx, spec, t, dur, prep);
  else background(ctx);
  mark(ctx);
  ctx.restore();
}

export const graphicSeconds = (g) => Math.max(4, Math.min(20, Math.round((g && g.seconds) || 6)));

async function pickCodec() {
  if (typeof VideoEncoder === "undefined") return null;
  for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42003e", "avc1.42002a"]) {
    try {
      const r = await VideoEncoder.isConfigSupported({ codec, width: W, height: H, bitrate: 10_000_000, framerate: FPS });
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
    enc.configure({ codec, width: W, height: H, bitrate: 10_000_000, framerate: FPS, avc: { format: "avc" } });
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
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 10_000_000 });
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
