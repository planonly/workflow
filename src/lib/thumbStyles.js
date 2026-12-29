// The thumbnail studio's looks (1280x720): six ways to lay out the same photo and words, each with the editor's
// own changes on top. Pure drawing, no AI: every variation is free. The options, all optional (o):
//   text      the words; a new line is kept as one.   hl  which words are on the colour (their numbers, 0 first)
//   size      1 = as big as fits well.                 h / v  where the words sit: left|center|right, bottom|top
//   photo     { s, x, y, flip } and photo2: zoom, a shift as a share of its box, mirrored
//   look      natural | punchy | dark | bw             color  the highlight
//   logo, breaking, place (words), arrow / circle { x, y } (0..1 of the frame)
export const TW = 1280, TH = 720;
const PA = "#F5F3EE", INK = "#0B0B0C";
const FONT = '"Inter Tight", system-ui, sans-serif', MONO = '"JetBrains Mono", monospace';
export const THUMB_COLORS = [["#FF5A26", "Orange"], ["#F5F3EE", "Paper"], ["#FFD21F", "Yellow"], ["#E11D2E", "Red"]];
export const THUMB_LOOKS = { natural: "contrast(1.08) saturate(1.05)", punchy: "contrast(1.22) saturate(1.35)", dark: "contrast(1.15) brightness(0.68)", bw: "grayscale(1) contrast(1.18)" };
export const THUMB_STYLES = { full: "Full photo", side: "Side column", banner: "Banner", paper: "Paper", punch: "One big line", split: "Two photos" };
const ROWS = { full: 2, side: 3, banner: 1, paper: 3, punch: 1, split: 2 };
export const styleSlots = (style) => (style === "split" ? ["a", "b"] : ["a"]);
export const wordsOf = (t) => String(t || "").split(/\s+/).filter(Boolean);

const bite = (c, x, y, w, h, b) => { c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h); c.lineTo(x + b, y + h); c.lineTo(x + b, y + h - b); c.lineTo(x, y + h - b); c.closePath(); };
const spaced = (c, v) => { if ("letterSpacing" in c) c.letterSpacing = v; };
const inkOn = (col) => (col === "#E11D2E" ? PA : INK);
function mark(c, x, y, s) { const k = s / 100; c.save(); c.translate(x, y); c.scale(k, k); c.fillStyle = "#FF5A26"; bite(c, 0, 0, 100, 100, 14); c.fill(); c.fillStyle = INK; c.fillRect(30, 20, 16, 60); c.fillRect(30, 20, 44, 15); c.fillRect(30, 44, 34, 13); c.restore(); }

// a photo in a box. Moved past its own edge, the plate shows, faded into the picture rather than cut.
function pic(c, im, x, y, w, h, p = {}, look = "natural", label = "Photo", face = null) {
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.fillStyle = INK; c.fillRect(x, y, w, h);
  if (!im) { c.fillStyle = "#24272d"; c.fillRect(x, y, w, h); c.fillStyle = "rgba(245,243,238,0.55)"; c.font = `500 32px ${FONT}`; c.textAlign = "center"; spaced(c, "0px"); c.fillText(label, x + w / 2, y + h * 0.36); c.restore(); return; }
  const s = Math.max(w / im.width, h / im.height) * Math.max(0.5, Math.min(4, Number(p.s) || 1)), iw = im.width * s, ih = im.height * s;
  // centred, or on the face where the box is narrower than the photo (never past the photo's own edge)
  const f = face == null ? 0.5 : p.flip ? 1 - face : face, home = Math.max(w - iw, Math.min(0, w / 2 - iw * f));
  const ix = x + (iw > w ? home : (w - iw) / 2) + (Number(p.x) || 0) * w, iy = y + (h - ih) * 0.2 + (Number(p.y) || 0) * h;
  c.save(); try { c.filter = THUMB_LOOKS[look] || THUMB_LOOKS.natural; } catch (e) { /* older browsers: the photo as it is */ }
  if (p.flip) { c.translate(2 * ix + iw, 0); c.scale(-1, 1); } c.drawImage(im, ix, iy, iw, ih); c.restore();
  const F = 170, fade = (x0, y0, x1, y1, rx, ry, rw, rh) => { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, INK); g.addColorStop(1, "rgba(11,11,12,0)"); c.fillStyle = g; c.fillRect(rx, ry, rw, rh); };
  if (ix > x + 1) fade(ix, 0, ix + F, 0, ix - 1, y, F, h);
  if (ix + iw < x + w - 1) fade(ix + iw, 0, ix + iw - F, 0, ix + iw - F, y, F + 1, h);
  if (iy > y + 1) fade(0, iy, 0, iy + F, x, iy - 1, w, F);
  if (iy + ih < y + h - 1) fade(0, iy + ih, 0, iy + ih - F, x, iy + ih - F, w, F + 1);
  c.restore();
}

// Where the face is across a photo (0..1), so the narrow looks don't crop it out: the densest stretch of skin tones
// in the upper part of the picture. A guess, used only until the editor drags the photo. null when nothing stands out.
export function faceAt(im) {
  try {
    const W = 64, H = Math.max(8, Math.round((64 * im.height) / im.width)), cv = Object.assign(document.createElement("canvas"), { width: W, height: H }), c = cv.getContext("2d", { willReadFrequently: true });
    c.drawImage(im, 0, 0, W, H); const d = c.getImageData(0, 0, W, H).data, col = new Array(W).fill(0);
    for (let y = 0; y < H * 0.75; y += 1) for (let x = 0; x < W; x += 1) {
      const i = (y * W + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2], cb = 128 - 0.169 * r - 0.331 * g + 0.5 * b, cr = 128 + 0.5 * r - 0.419 * g - 0.081 * b;
      if (cb > 80 && cb < 124 && cr > 136 && cr < 168 && r > 60 && r > b) col[x] += 1;
    }
    const R = 5, sum = col.map((_, x) => { let s = 0; for (let k = -R; k <= R; k += 1) s += col[x + k] || 0; return s; }), top = Math.max(...sum);
    if (top < H * 1.2) return null;
    const near = sum.map((v, x) => (v > top * 0.92 ? x : -1)).filter((x) => x >= 0);
    return (near[Math.floor(near.length / 2)] + 0.5) / W;
  } catch (e) { return null; }
}

// the words as rows: the editor's own line breaks, else the most even split that keeps the coloured words together
function rowsOf(c, o, n) {
  const hl = new Set(o.hl || []), lines = String(o.text || "").toUpperCase().split("\n").map(wordsOf).filter((l) => l.length);
  let k = 0; const all = lines.map((l) => l.map((w) => ({ w, on: hl.has(k++) }))), flat = all.flat();
  if (!flat.length) return [];
  if (n === 1) return [flat];
  if (all.length > 1) return all.slice(0, 4);
  c.font = `800 100px ${FONT}`; const width = (r) => c.measureText(r.map((x) => x.w).join(" ")).width;
  let best = null;
  const tryAt = (cuts) => { const rows = [0, ...cuts].map((a, i) => flat.slice(a, cuts[i] == null ? flat.length : cuts[i])); const mixed = rows.filter((r) => new Set(r.map((x) => x.on)).size > 1).length; const score = Math.max(...rows.map(width)) * (1 + mixed * 0.35) + rows.length * 6; if (!best || score < best.score) best = { score, rows }; };
  tryAt([]);
  for (let a = 1; a < flat.length; a += 1) { tryAt([a]); if (n > 2) for (let b = a + 1; b < flat.length; b += 1) tryAt([a, b]); }
  return best.rows;
}
// draws the rows in a box { x, y (the top of the box), w, h }, as large as fits, times the editor's size
function drawWords(c, rows, box, o, { ink = PA, max = 200, align = "left", valign = "bottom", plain = false } = {}) {
  if (!rows.length) return { top: box.y + box.h };
  spaced(c, "-2px"); const lh = 1.09, col = o.color || THUMB_COLORS[0][0];
  const wide = (s) => { c.font = `800 ${s}px ${FONT}`; return Math.max(...rows.map((r) => c.measureText(r.map((x) => x.w).join(" ")).width)); };
  let size = max; while (size > 36 && (wide(size) > box.w || size * lh * rows.length > box.h)) size -= 2;
  // the editor's size, but never off the frame
  size = Math.max(30, size * Math.max(0.4, Math.min(1.6, Number(o.size) || 1))); while (size > 30 && wide(size) > TW - 70) size -= 2;
  c.font = `800 ${size}px ${FONT}`;
  const H = size * lh * rows.length, top = valign === "top" ? box.y : valign === "middle" ? box.y + (box.h - H) / 2 : box.y + box.h - H, sp = c.measureText(" ").width;
  rows.forEach((r, i) => {
    const w = c.measureText(r.map((x) => x.w).join(" ")).width, y = top + size * lh * i + size * 0.9;
    let x = align === "center" ? box.x + (box.w - w) / 2 : align === "right" ? box.x + box.w - w : box.x;
    x = Math.max(34, Math.min(TW - 34 - w, x));
    // neighbouring words of the same kind are drawn as one run, so a block is one block
    for (let a = 0; a < r.length;) { let b = a; while (b < r.length && r[b].on === r[a].on) b += 1;
      const t = r.slice(a, b).map((q) => q.w).join(" "), tw = c.measureText(t).width;
      if (r[a].on && !plain) { c.fillStyle = col; bite(c, x - size * 0.11, y - size * 0.84, tw + size * 0.22, size * 1.03, size * 0.13); c.fill(); c.fillStyle = inkOn(col); } else c.fillStyle = ink;
      c.fillText(t, x, y); x += tw + sp; a = b; }
  });
  spaced(c, "0px");
  return { top };
}
const shade = (c, x0, y0, x1, y1, a) => { const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, "rgba(11,11,12,0)"); g.addColorStop(1, `rgba(11,11,12,${a})`); c.fillStyle = g; c.fillRect(0, 0, TW, TH); };

const DRAW = {
  full(c, o, im) {
    pic(c, im.a, 0, 0, TW, TH, o.photo, o.look);
    const h = o.h || "left", v = o.v || "bottom";
    if (v === "top") shade(c, 0, 420, 0, -40, 0.92); else if (h === "center") shade(c, 0, 300, 0, 680, 0.95); else if (h === "right") shade(c, 420, 200, 1160, 620, 0.95); else shade(c, 860, 200, 120, 620, 0.95);
    // the corner YouTube prints the length on stays clear of words set at the right
    return drawWords(c, rowsOf(c, o, ROWS.full), { x: 58, y: v === "top" ? 120 : 330, w: h === "center" ? 1160 : 830, h: h === "right" && v !== "top" ? 290 : 345, ...(h === "right" ? { x: TW - 58 - 830 } : {}) }, o, { max: 165, align: h, valign: v });
  },
  side(c, o, im) {
    const R = o.h === "right"; c.fillStyle = INK; c.fillRect(0, 0, TW, TH);
    const T = R ? 590 : 690, B = R ? 720 : 560;
    c.save(); c.beginPath(); if (R) { c.moveTo(0, 0); c.lineTo(T, 0); c.lineTo(B, TH); c.lineTo(0, TH); } else { c.moveTo(T, 0); c.lineTo(TW, 0); c.lineTo(TW, TH); c.lineTo(B, TH); } c.closePath(); c.clip();
    pic(c, im.a, R ? 0 : 560, 0, 720, TH, o.photo, o.look, "Photo", im.faceA); c.restore();
    c.strokeStyle = o.color || "#FF5A26"; c.lineWidth = 14; c.beginPath(); c.moveTo(T, -10); c.lineTo(B, TH + 10); c.stroke();
    return drawWords(c, rowsOf(c, o, ROWS.side), { x: R ? 740 : 54, y: 140, w: 490, h: 500 }, o, { max: 190, valign: "middle", align: R ? "right" : "left" });
  },
  banner(c, o, im) {
    const top = o.v === "top", H = 176, y = top ? 0 : TH - H, col = o.color || "#FF5A26";
    pic(c, im.a, 0, top ? H : 0, TW, TH - H, o.photo, o.look);
    c.fillStyle = col; c.fillRect(0, y, TW, H);
    drawWords(c, rowsOf(c, { ...o, hl: [] }, 1), { x: 46, y: y + 10, w: top ? 1188 : 1050, h: H - 20 }, { ...o, size: Math.min(1.15, Number(o.size) || 1) }, { max: 158, ink: inkOn(col), plain: true, valign: "middle", align: o.h || "left" });
    return { top: top ? TH : y };
  },
  paper(c, o, im) {
    const R = o.h === "right"; c.fillStyle = PA; c.fillRect(0, 0, TW, TH);
    c.fillStyle = "rgba(11,11,12,0.13)"; for (let y = 0; y < TH; y += 18) for (let k = 0; k < 420; k += 18) { const r = 5.5 * (1 - k / 420), q = k + ((y / 18) % 2) * 9; c.beginPath(); c.arc(R ? TW - q : q, y, r, 0, 7); c.fill(); }
    c.save(); if (R) { c.beginPath(); c.rect(0, 0, 670, TH); } else bite(c, 610, 0, 670, TH, 90); c.clip(); pic(c, im.a, R ? 0 : 610, 0, 670, TH, o.photo, o.look, "Photo", im.faceA); c.restore();
    return drawWords(c, rowsOf(c, o, ROWS.paper), { x: R ? 726 : 50, y: 130, w: 500, h: 530 }, { ...o, color: o.color === PA ? INK : o.color }, { max: 200, ink: INK, valign: "middle", align: R ? "right" : "left" });
  },
  punch(c, o, im) {
    pic(c, im.a, 0, 0, TW, TH, o.photo, o.look); const top = o.v === "top"; if (top) shade(c, 0, 380, 0, 60, 0.95); else shade(c, 0, 380, 0, 650, 0.95);
    return drawWords(c, rowsOf(c, o, 1), { x: 44, y: top ? 110 : 420, w: top ? 1190 : 1050, h: 280 }, o, { max: 260, align: o.h || "left", valign: top ? "top" : "bottom" });
  },
  split(c, o, im) {
    c.fillStyle = INK; c.fillRect(0, 0, TW, TH);
    c.save(); c.beginPath(); c.moveTo(0, 0); c.lineTo(705, 0); c.lineTo(585, TH); c.lineTo(0, TH); c.closePath(); c.clip(); pic(c, im.a, 0, 0, 705, TH, o.photo, o.look, "Photo", im.faceA); c.restore();
    c.save(); c.beginPath(); c.moveTo(705, 0); c.lineTo(TW, 0); c.lineTo(TW, TH); c.lineTo(585, TH); c.closePath(); c.clip(); pic(c, im.b, 585, 0, 695, TH, o.photo2, o.look, "Add the second photo", im.faceB); c.restore();
    shade(c, 0, 380, 0, 650, 0.95);
    c.strokeStyle = o.color || "#FF5A26"; c.lineWidth = 12; c.beginPath(); c.moveTo(707, -10); c.lineTo(630, 450); c.stroke();
    return drawWords(c, rowsOf(c, o, ROWS.split), { x: 58, y: 430, w: o.h === "center" ? 1160 : 960, h: 262 }, o, { max: 124, align: o.h || "left" });
  },
};

export function drawStyle(c, style, o = {}, imgs = {}) {
  c.save(); c.textBaseline = "alphabetic"; c.textAlign = "left"; spaced(c, "0px"); c.lineCap = "butt";
  const r = (DRAW[style] || DRAW.full)(c, o, imgs) || { top: TH }, col = o.color || "#FF5A26";
  const right = o.h === "right", light = style === "paper";
  // the small line over the words: BREAKING, the place, or both
  const tags = [o.breaking ? ["BREAKING", "#E11D2E", PA] : null, String(o.place || "").trim() ? [String(o.place).trim().toUpperCase().slice(0, 26), light ? INK : "rgba(11,11,12,0.86)", PA] : null].filter(Boolean);
  if (tags.length) {
    c.font = `700 32px ${MONO}`; const H = 54, y = style === "banner" ? (o.v === "top" ? 176 + 14 : r.top - H) : Math.max(116, r.top - H - 16), ws = tags.map((t) => c.measureText(t[0]).width + 36), tot = ws.reduce((a, b) => a + b, 0);
    let x = o.h === "center" && !["side", "paper"].includes(style) ? (TW - tot) / 2 : right ? TW - 54 - tot : 48;
    tags.forEach((t, i) => { c.fillStyle = t[1]; c.fillRect(x, y, ws[i], H); c.fillStyle = t[2]; c.fillText(t[0], x + 18, y + 38); x += ws[i]; });
  }
  if (o.circle) { const x = o.circle.x * TW, y = o.circle.y * TH; c.lineWidth = 12; c.strokeStyle = "rgba(11,11,12,0.55)"; c.beginPath(); c.ellipse(x + 3, y + 4, 118, 104, -0.15, 0, 7); c.stroke(); c.strokeStyle = col; c.beginPath(); c.ellipse(x, y, 118, 104, -0.15, 0, 7); c.stroke(); }
  if (o.arrow) { // it points at the spot, from whichever side has the room
    const x = o.arrow.x * TW, y = o.arrow.y * TH, d = x > TW / 2 ? 1 : -1;
    c.save(); c.translate(x, y); c.scale(d, 1); c.rotate(-0.5);
    c.beginPath(); c.moveTo(0, 0); c.lineTo(-76, -54); c.lineTo(-76, -22); c.lineTo(-196, -22); c.lineTo(-196, 22); c.lineTo(-76, 22); c.lineTo(-76, 54); c.closePath();
    c.lineJoin = "round"; c.lineWidth = 14; c.strokeStyle = INK; c.stroke(); c.fillStyle = col; c.fill(); c.restore();
  }
  if (o.logo !== false) { const flip = right && !["side", "paper"].includes(style) ? false : right; mark(c, flip ? TW - 108 : 44, style === "banner" && o.v === "top" ? 176 + 24 : 36, 64); }
  c.restore();
}
