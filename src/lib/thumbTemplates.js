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

function hill(c, f, imgs) {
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
  brand(c, "HILL DESK");
}

function news(c, f, imgs) {
  c.fillStyle = PL; c.fillRect(0, 0, TW, TH);
  photo(c, imgs.a, 0, 0, TW, TH, 0.3, "The story's strongest photo"); dotsEdge(c, imgs.a, 0, 0, 640, TH, 0.3, true);
  shadeUp(c, 300);
  const l1 = up(f.line1), l2 = up(f.line2);
  // the place, the way the locator marks it: mono caps with a signal rule
  if (f.place) { const py = l1 ? 445 : 551; c.fillStyle = OR; c.fillRect(56, py - 27, 6, 34); c.fillStyle = PA; c.font = `700 26px ${MONO}`; c.fillText(up(f.place), 76, py); }
  words2(c, l1, l2, 56, 548, 100, 1060);
  brand(c, /BREAKING/i.test(f.tag || "") ? "BREAKING" : "NEWS DESK");
}

function explainer(c, f, imgs) {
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
  brand(c, "EXPLAINER DESK");
}

export function drawThumb(c, desk, fields, imgs) {
  c.save();
  if (desk === "hill") hill(c, fields, imgs); else if (desk === "news") news(c, fields, imgs); else explainer(c, fields, imgs);
  c.restore();
}

// Starting words for each desk, from what the package already has.
export function thumbDefaults(desk, { meta = {}, strip = null, short = null, title = "" }) {
  const quote = meta.thumbnailTextShort || meta.thumbnailTextMedium || "";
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
  return { n: "", of: "", figure: "", claim: quote || head };
}
