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
function F(c, x, y, s) { c.fillStyle = OR; c.fillRect(x, y, s, s); c.fillStyle = INK; c.font = `800 ${s * 0.8}px ${FONT}`; c.textAlign = "center"; c.fillText("F", x + s / 2, y + s * 0.79); c.textAlign = "left"; }
// a picture filling a box, cropped from its upper-middle (faces sit high)
function cover(c, img, x, y, w, h, focusY = 0.35) {
  const s = Math.max(w / img.width, h / img.height), iw = img.width * s, ih = img.height * s;
  c.drawImage(img, x + (w - iw) / 2, y + (h - ih) * focusY, iw, ih);
}
function empty(c, x, y, w, h, label) {
  c.fillStyle = "#24272d"; c.fillRect(x, y, w, h);
  c.fillStyle = "rgba(245,243,238,0.5)"; c.font = `500 30px ${FONT}`; c.textAlign = "center"; c.fillText(label, x + w / 2, y + h / 2); c.textAlign = "left";
}
// lines of words, one on an orange block; shrinks to fit the width
function block(c, lines, x, y, size, hl, maxW, align) {
  lines = lines.filter(Boolean);
  c.font = `800 ${size}px ${FONT}`;
  while (size > 40 && lines.some((l) => c.measureText(l).width > maxW)) { size -= 4; c.font = `800 ${size}px ${FONT}`; }
  lines.forEach((l, i) => {
    const w = c.measureText(l).width, yy = y + i * size * 1.06, xx = align === "c" ? x - w / 2 : x;
    if (hl === i) { c.fillStyle = OR; c.fillRect(xx - 16, yy - size * 0.84, w + 32, size * 1.02); c.fillStyle = INK; } else c.fillStyle = PA;
    c.fillText(l, xx, yy);
  });
}
const up = (t) => String(t || "").toUpperCase().trim();

function hill(c, f, imgs) {
  plate(c);
  const half = (img, x, rim, label) => {
    c.save(); c.beginPath(); c.rect(x, 0, 640, TH); c.clip();
    if (img) cover(c, img, x, 0, 640, TH, 0.2); else empty(c, x, 0, 640, TH, label);
    // fade toward the split, and a coloured edge light on the outside
    const g = c.createLinearGradient(x === 0 ? 640 : 640, 0, x === 0 ? 360 : 920, 0);
    g.addColorStop(0, "rgba(14,14,16,0.75)"); g.addColorStop(1, "rgba(14,14,16,0)");
    c.fillStyle = g; c.fillRect(x, 0, 640, TH);
    const e = c.createLinearGradient(x === 0 ? 0 : TW, 0, x === 0 ? 140 : TW - 140, 0);
    e.addColorStop(0, rim); e.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = e; c.fillRect(x, 0, 640, TH);
    c.restore();
  };
  half(imgs.a, 0, "rgba(90,140,255,0.35)", "Photo of the first person");
  half(imgs.b, 640, "rgba(255,90,38,0.35)", "Photo of the second person");
  const gg = c.createLinearGradient(0, 0, 0, 330);
  gg.addColorStop(0, "rgba(11,11,12,0.85)"); gg.addColorStop(0.65, "rgba(11,11,12,0.5)"); gg.addColorStop(1, "rgba(11,11,12,0)");
  c.fillStyle = gg; c.fillRect(0, 0, TW, 330);
  c.fillStyle = OR; c.fillRect(636, 290, 8, 430);
  const q = up(f.quote).replace(/^["“]|["”]$/g, "");
  const words = q.split(/\s+/), mid = Math.ceil(words.length / 2);
  const l1 = words.length > 2 ? words.slice(0, mid).join(" ") : q, l2 = words.length > 2 ? words.slice(mid).join(" ") : "";
  block(c, [`“${l1}${l2 ? "" : "”"}`, l2 ? `${l2}”` : ""], 640, 118, 104, l2 ? 1 : 0, 1180, "c");
  const tag = (t, x, right) => {
    if (!t) return; c.font = `800 44px ${FONT}`;
    const w = Math.min(560, c.measureText(t).width), xx = right ? x - w - 40 : x;
    c.fillStyle = INK; c.fillRect(xx, 600, w + 40, 70); c.fillStyle = PA; c.fillText(t, xx + 20, 650, 560);
  };
  tag(up(f.nameA), 40, false); tag(up(f.nameB), 1060, true);
  c.fillStyle = "rgba(245,243,238,0.75)"; c.font = `700 24px ${MONO}`; c.fillText("HILL DESK", 40, 72);
  F(c, 1176, 40, 64);
}

function news(c, f, imgs) {
  if (imgs.a) cover(c, imgs.a, 0, 0, TW, TH, 0.35); else { plate(c); empty(c, 0, 0, TW, TH, "The story's strongest photo"); }
  const v = c.createLinearGradient(0, 300, 0, TH); v.addColorStop(0, "rgba(11,11,12,0)"); v.addColorStop(1, "rgba(11,11,12,0.92)");
  c.fillStyle = v; c.fillRect(0, 300, TW, 420);
  const tag = up(f.tag || "JUST IN");
  c.font = `800 46px ${FONT}`; const tw = c.measureText(tag).width;
  c.fillStyle = OR; c.fillRect(48, 48, tw + 48, 70); c.fillStyle = INK; c.fillText(tag, 72, 99);
  if (f.place) { c.font = `700 30px ${MONO}`; const pw = c.measureText(up(f.place)).width; c.fillStyle = "rgba(11,11,12,0.8)"; c.fillRect(96 + tw, 48, pw + 64, 70); c.fillStyle = PA; c.fillText(up(f.place), 128 + tw, 94); }
  block(c, [up(f.line1), up(f.line2)], 56, f.line2 ? 520 : 620, 108, f.line2 ? 1 : 0, 1100);
  F(c, 1160, 40, 80);
}

function explainer(c, f, imgs) {
  plate(c);
  c.save(); c.beginPath(); c.moveTo(40, 40); c.lineTo(540, 40); c.lineTo(540, 680); c.lineTo(120, 680); c.lineTo(120, 600); c.lineTo(40, 600); c.closePath(); c.clip();
  if (imgs.a) cover(c, imgs.a, 40, 40, 500, 640, 0.3); else empty(c, 40, 40, 500, 640, "Photo");
  c.restore();
  const n = Math.max(1, Math.min(60, Math.round(+f.of || 0)));
  const lit = Math.max(0, Math.min(n, Math.round(+f.n || 0)));
  // the number: "1 OF 50" when there's a whole, else the figure alone
  const big = f.of ? [String(f.n || ""), ` OF ${f.of}`] : [String(f.figure || f.n || ""), ""];
  let size = 168; c.font = `800 ${size}px ${FONT}`;
  while (size > 80 && c.measureText(big.join("")).width > 640) { size -= 8; c.font = `800 ${size}px ${FONT}`; }
  c.fillStyle = OR; c.fillText(big[0], 600, 210); const w1 = c.measureText(big[0]).width;
  c.fillStyle = PA; c.fillText(big[1], 600 + w1, 210);
  if (f.of) {
    const cols = Math.min(10, n), rows = Math.ceil(n / cols), cell = Math.min(58, 300 / rows);
    for (let k = 0; k < n; k++) {
      const on = lit === 1 ? k === Math.floor(n * 0.62) : k < lit;
      c.fillStyle = on ? OR : "rgba(245,243,238,0.2)";
      c.beginPath(); c.arc(628 + (k % cols) * 58, 286 + Math.floor(k / cols) * cell, on ? 25 : 17, 0, Math.PI * 2); c.fill();
    }
  }
  block(c, [up(f.claim)], 614, 612, 58, 0, 560);
  F(c, 40, 40, 64);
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
