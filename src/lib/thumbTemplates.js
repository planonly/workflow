// The three desk thumbnails (1280x720), drawn by the app: Hill Desk (two people, their words),
// News Desk (the picture, the news, the place), Explainer Desk (one number, drawn, beside a photo).
// Nothing sits in the bottom-right corner, where YouTube prints the video's length.
export const TW = 1280, TH = 720;
const OR = "#FF5A26", PA = "#F5F3EE", INK = "#0B0B0C", PL = "#0E0E10";
const FONT = '"Inter Tight", system-ui, sans-serif', MONO = '"JetBrains Mono", monospace';

export const deskOf = (format) => (format === "segment" ? "news" : format === "clipAnalysis" ? "hill" : "explainer");
export const DESK_NAME = { hill: "Hill Desk", news: "News Desk", explainer: "Explainer Desk" };

function plate(c) {
  c.fillStyle = PL; c.fillRect(0, 0, TW, TH);
  c.strokeStyle = "rgba(255,255,255,0.04)"; c.lineWidth = 2;
  for (let x = 0; x < TW; x += 96) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, TH); c.stroke(); }
  for (let y = 0; y < TH; y += 96) { c.beginPath(); c.moveTo(0, y); c.lineTo(TW, y); c.stroke(); }
}
const up = (t) => String(t || "").toUpperCase().trim();
// a picture filling a box, cropped from its upper-middle (faces sit high)
function cover(c, img, x, y, w, h, fy = 0.15) {
  const s = Math.max(w / img.width, h / img.height), iw = img.width * s, ih = img.height * s;
  c.drawImage(img, x + (w - iw) / 2, y + (h - ih) * fy, iw, ih);
}
function empty(c, x, y, w, h, label) {
  c.fillStyle = "#24272d"; c.fillRect(x, y, w, h);
  c.fillStyle = "rgba(245,243,238,0.5)"; c.font = `500 30px ${FONT}`; c.textAlign = "center"; c.fillText(label, x + w / 2, y + h / 2); c.textAlign = "left";
}
function photo(c, img, x, y, w, h, fy, label) { if (img) cover(c, img, x, y, w, h, fy); else empty(c, x, y, w, h, label); }
// press dots at a photo's outer edge, like newsprint (skipped when the picture can't be read back)
function dotsEdge(c, img, x, y, w, h, fy, fromLeft) {
  if (!img) return;
  let px;
  try {
    const off = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
    const o = off.getContext("2d"); cover(o, img, 0, 0, w, h, fy); px = o.getImageData(0, 0, w, h).data;
  } catch (e) { return; }
  const step = 12, zone = Math.min(w * 0.26, 220);
  for (let yy = 0; yy < h; yy += step) for (let xx = 0; xx < w; xx += step) {
    const d = fromLeft ? xx : w - xx - step; if (d > zone) continue;
    const e = Math.pow(1 - d / zone, 1.4);
    const i = (Math.min(h - 1, yy + 6) * w + Math.min(w - 1, xx + 6)) * 4, lum = (px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11) / 255;
    c.globalAlpha = e; c.fillStyle = PL; c.fillRect(x + xx, y + yy, step, step);
    c.globalAlpha = e * 0.9; c.fillStyle = PA; c.beginPath(); c.arc(x + xx + 6, y + yy + 6, (step / 2) * Math.sqrt(lum) * 1.1, 0, Math.PI * 2); c.fill();
  }
  c.globalAlpha = 1;
}
function biteFill(c, x, y, w, h, b) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h); c.lineTo(x + b, y + h); c.lineTo(x + b, y + h - b); c.lineTo(x, y + h - b); c.closePath(); c.fill(); }
function bitePath(c, x, y, w, h, b) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h); c.lineTo(x + b, y + h); c.lineTo(x + b, y + h - b); c.lineTo(x, y + h - b); c.closePath(); }
// the house logo: near-black F (three bars) on signal orange, corner bite bottom-left
function mark(c, x, y, sz) {
  const k = sz / 100; c.save(); c.translate(x, y); c.scale(k, k); c.fillStyle = OR; biteFill(c, 0, 0, 100, 100, 14);
  c.fillStyle = INK; c.fillRect(30, 20, 16, 60); c.fillRect(30, 20, 44, 15); c.fillRect(30, 44, 34, 13); c.restore();
}
const shadeUp = (c, from) => { const g = c.createLinearGradient(0, from, 0, TH); g.addColorStop(0, "rgba(11,11,12,0)"); g.addColorStop(0.55, "rgba(11,11,12,0.76)"); g.addColorStop(1, "rgba(11,11,12,0.95)"); c.fillStyle = g; c.fillRect(0, from, TW, TH - from); };
// every desk: the logo row, the desk tag and registration target, crop marks, the signal base bar
function brand(c, tag) {
  c.fillStyle = "rgba(11,11,12,0.72)"; c.fillRect(28, 28, 344, 60);
  mark(c, 38, 38, 40);
  c.fillStyle = PA; c.font = `700 19px ${FONT}`; if ("letterSpacing" in c) c.letterSpacing = "3px"; c.fillText("THE FOUNDING PRESS", 92, 65); if ("letterSpacing" in c) c.letterSpacing = "0px";
  c.font = `700 20px ${MONO}`; const tw = c.measureText(tag).width + 28;
  c.fillStyle = OR; biteFill(c, 1196 - tw, 40, tw, 40, 12); c.fillStyle = INK; c.fillText(tag, 1196 - tw + 14, 67);
  c.save(); c.translate(1228, 60); c.strokeStyle = PA; c.globalAlpha = 0.8; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 11, 0, Math.PI * 2); c.moveTo(-17, 0); c.lineTo(17, 0); c.moveTo(0, -17); c.lineTo(0, 17); c.stroke(); c.restore();
  c.strokeStyle = "rgba(245,243,238,0.45)"; c.lineWidth = 2; c.beginPath();
  for (const [x, y, sx, sy] of [[16, 16, 1, 1], [16, 694, 1, -1]]) { c.moveTo(x, y); c.lineTo(x + 28 * sx, y); c.moveTo(x, y); c.lineTo(x, y + 28 * sy); }
  c.stroke();
  c.fillStyle = OR; c.fillRect(0, TH - 10, TW, 10);
}
// two lines: the first off-register, the second on a signal block with the corner bite; shrinks to fit
function words2(c, l1, l2, x, y, size, maxW, align) {
  c.font = `800 ${size}px ${FONT}`;
  while (size > 48 && Math.max(c.measureText(l1).width, c.measureText(l2).width) > maxW) { size -= 4; c.font = `800 ${size}px ${FONT}`; }
  const w1 = c.measureText(l1).width, w2 = c.measureText(l2).width;
  const x1 = align === "c" ? x - w1 / 2 : x, x2 = align === "c" ? x - w2 / 2 : x;
  if (l1) { c.fillStyle = OR; c.fillText(l1, x1 + 6, y + 6); c.fillStyle = PA; c.fillText(l1, x1, y); }
  if (l2) { const yy = l1 ? y + size * 1.06 : y; c.fillStyle = OR; biteFill(c, x2 - 18, yy - size * 0.88, w2 + 36, size * 1.04, 22); c.fillStyle = INK; c.fillText(l2, x2, yy); }
}
const halves = (t) => { const w = up(t).split(/\s+/).filter(Boolean); if (w.length <= 2) return ["", w.join(" ")]; const m = Math.ceil(w.length / 2); return [w.slice(0, m).join(" "), w.slice(m).join(" ")]; };

function faceoff(c, f, imgs, tag) {
  c.fillStyle = PL; c.fillRect(0, 0, TW, TH);
  // one picture cut on a slant: the two faces meet along a leaning column rule
  const T = 700, B = 580, slant = (y) => T + (B - T) * (y / TH);
  c.save(); c.beginPath(); c.moveTo(0, 0); c.lineTo(T, 0); c.lineTo(B, TH); c.lineTo(0, TH); c.closePath(); c.clip();
  photo(c, imgs.a, -40, 0, 760, TH, 0.15, "Photo of the first person"); dotsEdge(c, imgs.a, 0, 0, 700, TH, 0.15, true); c.restore();
  c.save(); c.beginPath(); c.moveTo(T, 0); c.lineTo(TW, 0); c.lineTo(TW, TH); c.lineTo(B, TH); c.closePath(); c.clip();
  photo(c, imgs.b, 560, 0, 760, TH, 0.15, "Photo of the second person"); dotsEdge(c, imgs.b, 580, 0, 700, TH, 0.15, false); c.restore();
  const ye = 450, xe = slant(ye), fade = (col) => { const g = c.createLinearGradient(0, 0, 0, ye); g.addColorStop(0, col); g.addColorStop(0.8, col); g.addColorStop(1, "rgba(0,0,0,0)"); return g; };
  c.lineCap = "butt";
  c.strokeStyle = fade(INK); c.lineWidth = 14; c.beginPath(); c.moveTo(T, -10); c.lineTo(xe, ye); c.stroke();
  c.strokeStyle = fade(OR); c.lineWidth = 6; c.beginPath(); c.moveTo(T, -10); c.lineTo(xe, ye); c.stroke();
  shadeUp(c, 380);
  const q = up(f.quote).replace(/^["“]|["”]$/g, ""), [a, b] = halves(q);
  words2(c, a ? `“${a}` : "", a ? `${b}”` : `“${b}”`, 640, a ? 548 : 610, 100, 900, "c");
  brand(c, tag);
}

function photoLead(c, f, imgs, tag) {
  c.fillStyle = PL; c.fillRect(0, 0, TW, TH);
  photo(c, imgs.a, 0, 0, TW, TH, 0.3, "The story's strongest photo"); dotsEdge(c, imgs.a, 0, 0, 640, TH, 0.3, true);
  shadeUp(c, 300);
  const l1 = up(f.line1), l2 = up(f.line2);
  // the place, the way the locator marks it: mono caps with a signal rule
  if (f.place) { const py = l1 ? 445 : 551; c.fillStyle = OR; c.fillRect(56, py - 27, 6, 34); c.fillStyle = PA; c.font = `700 26px ${MONO}`; c.fillText(up(f.place), 76, py); }
  words2(c, l1, l2, 56, 548, 100, 1060);
  brand(c, /BREAKING/i.test(f.tag || "") ? "BREAKING" : tag);
}

function number(c, f, imgs, tag) {
  plate(c);
  c.save(); bitePath(c, 28, 110, 500, 566, 64); c.clip(); photo(c, imgs.a, 28, 110, 500, 566, 0.2, "Photo"); dotsEdge(c, imgs.a, 28, 110, 500, 566, 0.2, true); c.restore();
  c.fillStyle = "rgba(245,243,238,0.25)"; c.fillRect(560, 130, 2, 520);
  const of = Math.round(+f.of || 0), n = Math.round(+f.n || 0);
  // the number: "1 OF 50" when there's a whole, else the figure alone
  const big = of ? [String(n || ""), ` OF ${of}`] : [up(f.figure || (n ? String(n) : "")), ""];
  let size = 168; c.font = `800 ${size}px ${FONT}`;
  while (size > 80 && c.measureText(big.join("")).width > 620) { size -= 8; c.font = `800 ${size}px ${FONT}`; }
  const top = of ? 290 : 380;
  if (big[0] || big[1]) {
    c.fillStyle = OR; c.fillText(big[0], 600, top); const w1 = c.measureText(big[0]).width;
    if (big[1]) { c.fillText(big[1], 600 + w1 + 6, top + 6); c.fillStyle = PA; c.fillText(big[1], 600 + w1, top); }
  }
  if (of) {
    const N = Math.min(60, of), cols = Math.min(10, N), rows = Math.ceil(N / cols), cell = Math.min(46, 220 / rows), lit = Math.min(N, n);
    for (let k = 0; k < N; k++) {
      const on = lit === 1 ? k === Math.floor(N * 0.62) : k < lit;
      c.fillStyle = on ? OR : "rgba(245,243,238,0.2)"; c.beginPath(); c.arc(628 + (k % cols) * 56, 352 + Math.floor(k / cols) * cell, on ? 22 : 15, 0, Math.PI * 2); c.fill();
    }
  }
  const claim = up(f.claim);
  if (claim) {
    let cs = 56; c.font = `800 ${cs}px ${FONT}`; while (cs > 32 && c.measureText(claim).width > 600) { cs -= 4; c.font = `800 ${cs}px ${FONT}`; }
    const cy = of ? 640 : top + 140, cw = c.measureText(claim).width; c.fillStyle = OR; biteFill(c, 600, cy - cs * 0.9, cw + 36, cs * 1.1, 16); c.fillStyle = INK; c.fillText(claim, 618, cy);
  }
  brand(c, tag);
}

// One person and their words: the face large on the right, the words on the plate at the left.
function quoteLead(c, f, imgs, tag) {
  plate(c);
  c.save(); c.beginPath(); c.rect(470, 0, TW - 470, TH); c.clip();
  photo(c, imgs.a, 470, 0, TW - 470, TH, 0.15, "Photo of the person"); dotsEdge(c, imgs.a, 470, 0, TW - 470, TH, 0.15, true); c.restore();
  c.fillStyle = INK; c.fillRect(462, 0, 12, 460); c.fillStyle = OR; c.fillRect(465, 0, 6, 460);
  shadeUp(c, 420);
  const q = up(f.quote).replace(/^["“]|["”]$/g, ""), [a, b] = halves(q);
  words2(c, a ? `“${a}` : "", a ? `${b}”` : `“${b}”`, 56, a ? 548 : 610, 100, 860);
  brand(c, tag);
}

// The paper trail: the scene behind, the key line of a document or report on a clipping, marked in signal.
function documentLead(c, f, imgs, tag) {
  plate(c);
  if (imgs.a) { cover(c, imgs.a, 0, 0, TW, TH, 0.3); c.fillStyle = "rgba(14,14,16,0.55)"; c.fillRect(0, 0, TW, TH); dotsEdge(c, imgs.a, 0, 0, 520, TH, 0.3, true); }
  else empty(c, 0, 0, TW, TH, "Photo of the document or the scene");
  const ex = up(f.excerpt || f.claim || "").replace(/^["“]|["”]$/g, ""), [a, b] = halves(ex);
  let size = 92; c.font = `800 ${size}px ${FONT}`;
  while (size > 48 && Math.max(c.measureText(a).width, c.measureText(b).width) > 840) { size -= 4; c.font = `800 ${size}px ${FONT}`; }
  // the clipping is as tall as its words
  const cardH = 120 + size * (a ? 2.1 : 1.1);
  c.save(); c.translate(640, 330); c.rotate(-0.025);
  c.fillStyle = PA; c.fillRect(-470, -cardH / 2, 940, cardH);
  c.fillStyle = INK; c.font = `700 24px ${MONO}`; c.fillText(up(f.outlet || "THE RECORD"), -430, -cardH / 2 + 46);
  c.fillStyle = "rgba(11,11,12,0.25)"; c.fillRect(-430, -cardH / 2 + 64, 860, 2);
  c.font = `800 ${size}px ${FONT}`;
  const y1 = -cardH / 2 + 64 + size * 1.05, wb = c.measureText(b).width;
  if (a) { c.fillStyle = INK; c.fillText(a, -430, y1); }
  c.fillStyle = "rgba(255,90,38,0.85)"; c.fillRect(-440, (a ? y1 + size * 1.06 : y1) - size * 0.78, wb + 20, size * 0.92);
  c.fillStyle = INK; c.fillText(b, -430, a ? y1 + size * 1.06 : y1);
  c.restore();
  brand(c, tag);
}

// A layout the AI composes from the house parts when no template fits. Every part is drawn by the app in
// the house style, the brand row and base bar always go on top, and nothing may sit in the corner YouTube
// covers with the video's length or under the logo row.
function custom(c, f, imgs, tag) {
  plate(c);
  const els = Array.isArray(f.elements) ? f.elements.slice(0, 12) : [];
  const box = (e) => {
    let x = Math.max(0, Math.min(TW, +e.x || 0)), y = Math.max(0, Math.min(TH, +e.y || 0));
    let w = Math.max(40, Math.min(TW - x, +e.w || 400)), h = Math.max(40, Math.min(TH - y, +e.h || 300));
    return [x, y, w, h];
  };
  els.filter((e) => e && e.type === "photo").forEach((e) => {
    const [x, y, w, h] = box(e), img = imgs[e.slot || "a"];
    c.save(); if (e.bite) bitePath(c, x, y, w, h, 64); else { c.beginPath(); c.rect(x, y, w, h); } c.clip();
    photo(c, img, x, y, w, h, 0.15, e.label || "Photo");
    if (e.dots === "left" || e.dots === "right") dotsEdge(c, img, x, y, w, h, 0.15, e.dots === "left");
    c.restore();
  });
  if (f.shade !== "none") shadeUp(c, 360);
  els.forEach((e) => {
    if (!e) return;
    if (e.type === "rule") { c.fillStyle = INK; c.fillRect((+e.x || 0) - 4, +e.y || 0, 12, +e.h || 300); c.fillStyle = OR; c.fillRect(+e.x || 0, +e.y || 0, 4, +e.h || 300); }
    if (e.type === "place") { const x = +e.x || 56, y = +e.y || 445; c.fillStyle = OR; c.fillRect(x, y - 27, 6, 34); c.fillStyle = PA; c.font = `700 26px ${MONO}`; c.fillText(up(e.text), x + 20, y); }
    if (e.type === "number") { const size = Math.max(60, Math.min(200, +e.size || 160)); c.font = `800 ${size}px ${FONT}`; c.fillStyle = OR; c.fillText(up(e.text), (+e.x || 600) + 6, (+e.y || 300) + 6); c.fillStyle = PA; c.fillText(up(e.text), +e.x || 600, +e.y || 300); }
    if (e.type === "dots") { const N = Math.max(1, Math.min(60, Math.round(+e.of || 10))), lit = Math.max(0, Math.min(N, Math.round(+e.n || 1))), cols = Math.min(10, N);
      for (let k = 0; k < N; k++) { const on = lit === 1 ? k === Math.floor(N * 0.62) : k < lit; c.fillStyle = on ? OR : "rgba(245,243,238,0.2)"; c.beginPath(); c.arc((+e.x || 620) + (k % cols) * 52, (+e.y || 360) + Math.floor(k / cols) * 44, on ? 20 : 14, 0, Math.PI * 2); c.fill(); } }
    if (e.type === "words") { const ls = (Array.isArray(e.lines) ? e.lines : [e.text]).map(up).filter(Boolean).slice(0, 2); const two = ls.length > 1;
      const x = Math.min(+e.x || 56, 1000), y = Math.min(+e.y || 548, two ? 560 : 640);
      words2(c, two ? ls[0] : "", two ? ls[1] : ls[0] || "", e.align === "c" ? 640 : x, y, Math.max(56, Math.min(110, +e.size || 100)), e.align === "c" ? 900 : Math.min(1060, 1100 - x), e.align === "c" ? "c" : ""); }
  });
  brand(c, tag);
}

export const LAYOUTS = { faceoff: faceoff, photo: photoLead, number: number, quote: quoteLead, document: documentLead, custom: custom };
export const LAYOUT_NAME = { faceoff: "Face-off", photo: "Photo and headline", number: "Big number", quote: "Their words", document: "The paper trail", custom: "Custom" };
const DESK_LAYOUT = { hill: "faceoff", news: "photo", explainer: "number" };
const DESK_TAG = { hill: "HILL DESK", news: "NEWS DESK", explainer: "EXPLAINER DESK" };
// What each layout needs from the editor: its photo slots
export function photoSlots(layout, fields = {}) {
  if (layout === "faceoff") return ["a", "b"];
  if (layout === "custom") return [...new Set((fields.elements || []).filter((e) => e && e.type === "photo").map((e) => e.slot || "a"))].slice(0, 3);
  return ["a"];
}

// layout: one of LAYOUTS (or a desk name, for packages made before layouts); desk: whose tag goes on it
export function drawThumb(c, layout, fields, imgs, desk) {
  const L = LAYOUTS[layout] ? layout : DESK_LAYOUT[layout] || "photo";
  const tag = DESK_TAG[desk] || DESK_TAG[layout] || "THE FOUNDING PRESS";
  c.save(); LAYOUTS[L](c, fields || {}, imgs || {}, tag); c.restore();
}

// Starting words for each desk, from what the package already has.
export function thumbDefaults(desk, { meta = {}, strip = null, short = null, title = "" }) {
  // on newer packages the thumbnail words are ours unless they're in quotation marks: never put ours in someone's mouth
  const words = [meta.thumbnailTextShort, meta.thumbnailTextMedium].filter(Boolean);
  const said = meta.thumbWords === "own" ? words.find((w) => /^["“]/.test(String(w).trim())) || "" : words[0] || "";
  const quote = String(said).trim().replace(/^["“]|["”]$/g, "");
  const head = (strip && strip.headline) || title || "";
  if (desk === "hill") return { quote, nameA: "", nameB: "" };
  if (desk === "news") {
    const w = up(head).split(/\s+/).filter(Boolean), mid = Math.ceil(w.length / 2);
    return { tag: "JUST IN", place: (strip && strip.place) || "", line1: w.slice(0, mid).join(" "), line2: w.slice(mid).join(" ") };
  }
  const shaped = short && (short.lines || []).find((l) => l && (l.shape === "oneOf" || l.shape === "window" || l.shape === "count") && (l.of || l.n));
  if (shaped && shaped.shape === "oneOf") return { n: 1, of: shaped.of, figure: "", claim: shaped.label || "" };
  if (shaped && shaped.shape === "window") return { n: shaped.n, of: shaped.of, figure: "", claim: shaped.label || "" };
  if (shaped) return { n: shaped.n, of: "", figure: String(shaped.n), claim: shaped.label || "" };
  return { n: "", of: "", figure: "", claim: quote || (meta.thumbWords === "own" && words[0]) || head };
}
