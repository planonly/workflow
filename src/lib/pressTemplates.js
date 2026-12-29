// The house package graphics (The Founding Press broadcast style), drawn from
// fixed templates with the facts the visual director filled in. Each returns
// the body of an animation function (run in the sandbox with kit.press), the
// same shape a designed custom animation has, so it previews and renders the
// same way. Overlays draw on chroma green for the editor to key over footage.

export const PRESS_OVERLAYS = new Set(["strip", "lowerThird", "twoGuests", "locator", "source", "sourcePlace", "subscribe"]);

const words = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
const clean = (v, n = 400) => String(v == null ? "" : v).replace(/[[\]]/g, "").trim().slice(0, n);

// "[...]" around each highlight phrase found in the text (the template marks them)
function marked(text, highlights) {
  let out = clean(text, 600);
  (Array.isArray(highlights) ? highlights : highlights ? [highlights] : []).slice(0, 2).forEach((h) => {
    const p = clean(h, 200); if (!p) return;
    const i = out.toLowerCase().indexOf(p.toLowerCase());
    if (i >= 0) out = `${out.slice(0, i)}[${out.slice(i, i + p.length)}]${out.slice(i + p.length)}`;
  });
  return out;
}

const DESKS = { NEWS: "News Desk", HILL: "Hill Desk", EXPLAINER: "Explainer Desk" };
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const today = (d = new Date()) => `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
// what the label cell cycles through while an overlay holds (after the wordmark), and the flip line on the strip
const cycleWords = (g, extra) => [extra, DESKS[g.desk] || ""].filter(Boolean);

const secondsFor = (g, min, max) => Math.max(min, Math.min(max, Math.round(words(g.covers) / 2.5) || min));

export function pressTemplate(type, g = {}) {
  const F = (o) => `const pr = kit.press, C = pr.colors, F = ${JSON.stringify({ ...o, desk: g.desk || "" })};\n`;
  switch (type) {
    case "lowerThird":
      return `${F({ name: clean(g.name, 60), role: clean(g.role, 80), place: clean(g.place, 30), tag: clean(g.tag, 24), loop: g.noLoop ? "" : "cycle", words: cycleWords(g) })}return { seconds: 6, draw(ctx, t, dur) {
  pr.overlay(ctx);
  pr.lowerThird(ctx, t, { ...F, at: 0.1, out: Math.max(1.6, dur - 0.75) });
} };`;
    case "twoGuests":
      return `${F({ name: clean(g.name, 60), role: clean(g.role, 80), name2: clean(g.name2, 60), role2: clean(g.role2, 80) })}return { seconds: 6, draw(ctx, t, dur) {
  pr.overlay(ctx);
  pr.lowerThird(ctx, t, { name: F.name, role: F.role, noRow: true, at: 0.1, out: Math.max(1.6, dur - 0.85) });
  pr.lowerThird(ctx, t, { name: F.name2, role: F.role2, noRow: true, x: 1000, at: 0.1 + pr.GAP * 2, out: Math.max(1.6, dur - 0.75) });
} };`;
    case "locator":
      return `${F({ place: clean(g.place, 40), detail: clean(g.detail, 40) })}return { seconds: 5, draw(ctx, t, dur) {
  pr.overlay(ctx);
  pr.locator(ctx, t, { ...F, at: 0.1, out: Math.max(1.6, dur - 0.75) });
} };`;
    case "strip": {
      const ticker = (Array.isArray(g.ticker) ? g.ticker : []).map((x) => clean(x, 90)).filter(Boolean).slice(0, 5);
      const place = clean(g.place, 28);
      return `${F({ headline: clean(g.headline, 90), second: clean(g.second, 110), topic: clean(g.topic, 20) || "Politics", breaking: !!g.breaking, ticker, loop: g.noLoop ? "" : "cycle", words: cycleWords(g, g.breaking ? "Just In" : ""), flip: [place].filter(Boolean) })}// On the News Desk's strip track (data.strip): each headline is its own clip, drawn on the segment's clock
// (off = seconds since the first strip started), so clips butted end to end meet on identical frames. A clip after
// the first starts fully built and only its headline changes (from = the headline before it); the last one wipes
// out at "out" seconds, in the tail the editor trims.
const SC = data.strip || null, OFF = SC ? +SC.off || 0 : 0;
return { seconds: ${secondsFor(g, 8, 20)}, draw(ctx, t, dur) {
  pr.overlay(ctx);
  const T = t + OFF, ch = SC && SC.from ? { from: SC.from, fromSecond: SC.fromSecond || "", at: OFF + 0.15 } : undefined;
  const o = SC && SC.last ? kit.ease.inOut((t - (SC.out == null ? dur : SC.out)) / 0.55) : 0, edge = 96 + 1728 * o;
  if (o >= 1) return;
  ctx.save();
  if (o > 0) { ctx.beginPath(); ctx.rect(edge, 0, 1920 - edge, 1080); ctx.clip(); }
  pr.strip(ctx, T, { headline: F.headline, second: F.second || undefined, topic: F.topic, breaking: F.breaking, ticker: F.ticker, loop: F.loop, words: F.words, flip: F.flip, at: 0.1, change: ch });
  ctx.restore();
  if (o > 0) { ctx.fillStyle = F.breaking ? C.ink : C.signal; ctx.fillRect(edge, F.second ? 786 : 830, 90 * (1 - o), F.second ? 240 : 196); }
} };`;
    }
    case "subscribe":
      // the subscribe bug: its own short clip (top right), placed every 90 s or so, never in the first 30
      return `${F({ line: g.tagline == null ? "The Founding Press" : clean(g.tagline, 30) })}return { seconds: 5, draw(ctx, t, dur) {
  pr.overlay(ctx);
  pr.subscribe(ctx, t, { line: F.line, out: Math.max(1.6, dur - 0.85) });
} };`;
    case "source":
      return `${F({ outlet: clean(g.outlet, 40), label: clean(g.label, 16) || "Source" })}return { seconds: 5, draw(ctx, t, dur) {
  pr.overlay(ctx);
  pr.source(ctx, t, { outlet: F.outlet, label: F.label, at: 0.1, out: Math.max(1.6, dur - 0.75) });
} };`;
    case "sourcePlace":
      return `${F({ place: clean(g.place, 40), detail: clean(g.outlet, 40) ? "Source: " + clean(g.outlet, 40) : "" })}return { seconds: 5, draw(ctx, t, dur) {
  pr.overlay(ctx);
  pr.locator(ctx, t, { place: F.place, detail: F.detail, at: 0.1 });
} };`;
    case "number": {
      const n = String(g.number || "").trim(), m = n.match(/^([^0-9-]*)(-?[\d,]*\.?\d+)(.*)$/);
      const count = m ? { to: parseFloat(m[2].replace(/,/g, "")), decimals: (m[2].split(".")[1] || "").length, prefix: m[1], suffix: m[3] } : null;
      return `${F({ kicker: clean(g.kicker, 40), number: clean(n, 16), count, headline: String(g.headline == null ? "" : g.headline).trim().slice(0, 120), line: clean(g.line, 160), source: clean(g.source, 60) })}return { seconds: ${secondsFor(g, 7, 14)}, draw(ctx, t) {
  pr.frame(ctx, t, { slug: "DATA", code: F.desk });
  if (F.kicker) pr.kicker(ctx, F.kicker, 96, 250, { t, at: 0.05 });
  const U = !!data.__under, sz = F.number.length > 7 ? (U ? 200 : 240) : (U ? 260 : 320);
  pr.hero(ctx, t, F.number, 96, 250 + sz * 0.95, { size: sz, at: 0.2, count: F.count || undefined });
  const h = F.headline ? pr.headline(ctx, t, F.headline, { x: 96, y: 250 + sz * 0.95 + (U ? 140 : 175), size: U ? 56 : 64, maxWidth: 1500, at: 0.8, maxLines: 2 }) : null;
  if (F.line && (!U || (h ? h.bottom : 250 + sz) + 60 < 790)) pr.line(ctx, t, F.line, 96, (h ? h.bottom : 250 + sz) + (U ? 60 : 70), { at: 1.1, maxWidth: 1400, size: 32 });
  kit.finish(ctx, t, { source: F.source || undefined });
} };`;
    }
    case "photo":
      return `${F({ name: clean(g.name, 60), role: clean(g.role, 90), kicker: clean(g.kicker, 40), accent: !!g.accent, full: !!g.full, step: Math.max(6, Math.min(20, +g.step || 10)) })}let SRC = null;
return { seconds: ${g.seconds || 6}, draw(ctx, t) {
  const U = !!data.__under;
  if (!SRC) SRC = pr.photo(data.photo, F.full ? 1728 : 900, F.full ? (U ? 650 : 900) : (U ? 650 : 860), {});
  pr.frame(ctx, t, { slug: "PROFILE", code: F.desk });
  const x = F.full ? 96 : 96, y = F.full ? 140 : 140;
  pr.dots(ctx, t, SRC, x, y, { step: F.step, at: 0.05, dur: 1.1, accent: F.accent ? { color: C.signal, x0: 0.72, x1: 1 } : undefined });
  if (!F.full) {
    if (F.kicker) pr.kicker(ctx, F.kicker, 1080, 430, { t, at: 0.5 });
    const nh = F.name ? pr.headline(ctx, t, F.name, { x: 1080, y: 540, size: 96, maxWidth: 700, at: 0.6, maxLines: 3 }) : null;
    if (F.role) pr.line(ctx, t, F.role, 1080, (nh ? nh.bottom : 540) + 50, { at: 1.0, maxWidth: 700, size: 34 });
  } else if (F.name) pr.lowerThird(ctx, t, { name: F.name, role: F.role, noRow: true, at: 0.7 });
  kit.finish(ctx, t, {});
} };`;
    // VERTICAL FOOTAGE. pillar: the clip in a tall 9:16 window on the right (an orange copy knocked out of line behind it),
    // the story set in type on the left. verticalStrip: the window at full height, our strip shortened beside it, a fact card above.
    case "pillar":
      return `${F({ place: clean(g.place, 40), detail: clean(g.detail, 40), kicker: clean(g.kicker, 40), headline: String(g.headline == null ? "" : g.headline).trim().slice(0, 110), line: clean(g.line, 160), name: clean(g.name, 60), role: clean(g.role, 80), source: clean(g.source, 50) })}return { seconds: ${secondsFor(g, 6, 30)}, draw(ctx, t) {
  pr.frame(ctx, t, { slug: "VIDEO", code: F.desk });
  // the window drops in and lands; the orange copy knocks out of line with a bounce, then drifts in and out while it holds
  const X = 1262, Y = 150, Wd = 478, Ht = 850, r = pr.p(t, 0.05, 0.6), o = pr.pop(t, 0.3, 0.6) * (18 + 7 * pr.breathe(t, 1.5, 4));
  ctx.save(); ctx.fillStyle = C.signal; ctx.fillRect(X + o, Y + o, Wd, Ht * r); ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.rect(X, Y, Wd, Ht * r); ctx.clip(); pr.window(ctx, t, X, Y, Wd, Ht, {}); ctx.restore();
  ctx.fillStyle = "rgba(245,243,238,0.16)"; ctx.fillRect(1190, Y, 2, Ht * pr.p(t, 0.3, 0.8));
  if (F.place) pr.locator(ctx, t, { place: F.place, detail: F.detail, at: 0.2 });
  let y = 330;
  if (F.kicker) { pr.kicker(ctx, F.kicker, 96, y, { t, at: 0.4 }); y += 120; }
  const h = F.headline ? pr.headline(ctx, t, F.headline, { x: 96, y, size: F.headline.length > 60 ? 84 : 104, maxWidth: 1020, maxLines: 4, at: 0.5 }) : { bottom: y - 60 };
  let by = h.bottom + 70;
  if (F.line) { pr.line(ctx, t, F.line, 96, by, { at: 0.9, maxWidth: 980, size: 36 }); by += 120; }
  if (F.name) pr.lowerThird(ctx, t, { name: F.name, role: F.role, noRow: true, x: 96, at: 1.0 });
  kit.finish(ctx, t, { source: F.source || undefined });
} };`;
    case "verticalStrip": {
      const n = String(g.number || "").trim();
      return `${F({ headline: clean(g.headline, 70), second: clean(g.second, 90), topic: clean(g.topic, 20) || "Politics", place: clean(g.place, 40), detail: clean(g.detail, 40), kicker: clean(g.kicker, 40), number: clean(n, 14), quote: clean(g.quote, 160), name: clean(g.name, 60), line: clean(g.line, 160), breaking: !!g.breaking, loop: g.noLoop ? "" : "cycle", words: cycleWords(g, g.breaking ? "Just In" : ""), flip: [] })}return { seconds: ${secondsFor(g, 6, 30)}, draw(ctx, t) {
  pr.frame(ctx, t, { slug: "VIDEO", code: F.desk });
  const X = 1343, Y = 130, Wd = 481, Ht = 856, r = pr.p(t, 0.05, 0.6), o = pr.pop(t, 0.3, 0.6) * (18 + 7 * pr.breathe(t, 1.5, 4));
  ctx.save(); ctx.fillStyle = C.signal; ctx.fillRect(X - o, Y + o, Wd, Ht * r); ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.rect(X, Y, Wd, Ht * r); ctx.clip(); pr.window(ctx, t, X, Y, Wd, Ht, {}); ctx.restore();
  if (F.place) pr.locator(ctx, t, { place: F.place, detail: F.detail, at: 0.2 });
  if (F.number || F.quote) {
    pr.card(ctx, t, 96, 250, 1100, F.number || F.quote.length > 90 ? 420 : 330, { at: 0.35 });
    if (F.kicker) pr.kicker(ctx, F.kicker, 150, 340, { t, at: 0.6, color: C.ink });
    if (F.number) pr.hero(ctx, t, F.number, 150, 580, { size: F.number.length > 7 ? 150 : 210, color: C.ink, at: 0.7 });
    else { const q = pr.rich(ctx, t, "\u201C" + F.quote + "\u201D", { x: 150, y: 430, size: F.quote.length > 90 ? 44 : 56, maxWidth: 1000, color: C.ink, at: 0.7, lineHeight: 1.12 }); if (F.name) pr.kicker(ctx, F.name, 150, Math.min(q.bottom + 60, 640), { t, at: 1.0, color: C.stamp, size: 22 }); }
  } else if (F.kicker || F.line) {
    if (F.kicker) pr.kicker(ctx, F.kicker, 96, 330, { t, at: 0.4 });
    const big = F.line || F.second || F.place || F.topic;
    pr.headline(ctx, t, big, { x: 96, y: 460, size: big.length > 60 ? 64 : 96, maxWidth: 1100, maxLines: 3, at: 0.5 });
  }
  if (!data.__under) pr.strip(ctx, t, { headline: F.headline, second: F.second || undefined, topic: F.topic, breaking: F.breaking, loop: F.loop, words: F.words, flip: F.flip, right: 1270, at: 0.3 });
  kit.finish(ctx, t, {});
} };`;
    }
    // THE HOUSE MAP: the story in type on the left, the map in its own panel on the right. The country (or
    // state) the story is about is printed in orange dots, its neighbours in dim dots, the sea is the plate.
    // Cities are ink pins with mono labels; a zone ring marks an area inside a city (a ban, a curfew).
    // The map itself (data.mapPanel: land rings and city points in panel pixels) is prepared outside the sandbox.
    case "mapPanel":
      return `${F({ kicker: clean(g.kicker, 40), headline: String(g.headline == null ? "" : g.headline).trim().slice(0, 110), line: clean(g.line, 160), source: clean(g.source, 60), zones: !!g.zones })}const M = data.mapPanel || { land: [], cities: [], w: 984, h: 840 };
const PX = 840, PY = 140;
let FOCUS = null, NEAR = null;
return { seconds: ${secondsFor(g, 7, 20)}, draw(ctx, t) {
  pr.frame(ctx, t, { slug: "MAP", code: F.desk });
  if (!FOCUS) {
    const paint = (focus) => pr.art(M.w, M.h, (g2) => { g2.fillStyle = "#fff"; M.land.filter((l) => !!l.focus === focus).forEach((l) => { g2.beginPath(); l.rings.forEach((r) => r.forEach(([x, y], i) => (i ? g2.lineTo(x, y) : g2.moveTo(x, y)))); g2.fill("evenodd"); }); });
    FOCUS = paint(true); NEAR = paint(false);
    // the neighbours fade out toward the panel's edges, so the map has no hard box
    const g3 = NEAR.getContext("2d"); g3.globalCompositeOperation = "destination-in";
    const gr = g3.createRadialGradient(M.w * 0.55, M.h * 0.5, Math.min(M.w, M.h) * 0.3, M.w * 0.55, M.h * 0.5, Math.max(M.w, M.h) * 0.62);
    gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g3.fillStyle = gr; g3.fillRect(0, 0, M.w, M.h);
  }
  // the column rule between the story and the map
  ctx.fillStyle = "rgba(245,243,238,0.14)"; ctx.fillRect(PX - 40, PY, 2, (data.__under ? Math.min(M.h, 650) : M.h) * pr.p(t, 0, 0.6));
  ctx.save();
  if (data.__under) { const k = Math.min(1, 650 / M.h); ctx.translate(PX + M.w * (1 - k) / 2, PY); ctx.scale(k, k); ctx.translate(-PX, -PY); }
  ctx.beginPath(); ctx.rect(PX, PY, M.w, M.h); ctx.clip();
  pr.dots(ctx, t, NEAR, PX, PY, { step: 11, at: 0.05, dur: 0.9, color: "rgba(245,243,238,0.22)", bite: false });
  pr.dots(ctx, t, FOCUS, PX, PY, { step: 11, at: 0.15, dur: 0.9, color: C.signal, bite: false });
  // cities: an ink pin with a paper ring, a mono label on an ink tag; zones: a dashed paper ring
  (M.cities || []).forEach((c, i) => {
    const at = 1.0 + i * 0.25, k = pr.pop(t, at, 0.45); if (k <= 0) return;
    const x = PX + c.x, y = PY + c.y;
    // while it holds: each pin sends out a ping, and a zone's dashed ring turns slowly
    if (t > at + 0.8) { const ph = ((t - at - 0.8 + i * 0.6) % 2.4) / 2.4; ctx.save(); ctx.globalAlpha = (1 - ph) * 0.7; ctx.strokeStyle = C.paper; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 14 + ph * 46, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
    if (F.zones) { ctx.save(); ctx.setLineDash([6, 6]); ctx.lineDashOffset = -t * 10; ctx.lineWidth = 3; ctx.strokeStyle = C.paper; ctx.beginPath(); ctx.arc(x, y, 46 * Math.min(k, 1.15), 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
    ctx.fillStyle = C.paper; ctx.beginPath(); ctx.arc(x, y, 13 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(x, y, 8 * k, 0, Math.PI * 2); ctx.fill();
    const left = c.side === "left", lx = left ? x - (F.zones ? 62 : 26) : x + (F.zones ? 62 : 26);
    ctx.font = pr.mono(700, 24); const tw = ctx.measureText(String(c.name).toUpperCase()).width + 28;
    const bx = left ? lx - tw : lx;
    ctx.globalAlpha = k; ctx.fillStyle = C.ink; ctx.fillRect(bx, y - 22, tw, 44); ctx.globalAlpha = 1;
    pr.rise(ctx, t, String(c.name).toUpperCase(), bx + 14, y + 9, pr.mono(700, 24), C.paper, at + 0.1, { clip: [bx, y - 22, tw, 44], tracking: "1px" });
  });
  ctx.restore();
  // the story, on the plate
  let y = 330;
  if (F.kicker) { pr.kicker(ctx, F.kicker, 96, y, { t, at: 0.3 }); y += 110; }
  const h = F.headline ? pr.headline(ctx, t, F.headline, { x: 96, y, size: F.headline.length > 50 ? 76 : 92, maxWidth: 640, maxLines: 5, at: 0.4 }) : { bottom: y };
  if (F.line) pr.line(ctx, t, F.line, 96, h.bottom + 64, { at: 0.9, maxWidth: 620, size: 32 });
  kit.finish(ctx, t, { source: F.source || undefined });
} };`;
    case "quoteCard":
      return `${F({ quote: marked(g.quote, g.highlights), name: clean(g.name, 60), role: clean(g.role, 80), source: clean(g.source || g.said, 80) })}return { seconds: ${secondsFor(g, 7, 16)}, draw(ctx, t) {
  pr.frame(ctx, t, { slug: "QUOTE", code: F.desk });
  const U = !!data.__under; // under the News Desk strip: everything ends above y 800
  pr.window(ctx, t, 96, 150, 560, U ? 640 : 760, { at: 0 });
  ctx.save(); ctx.font = pr.sans(800, 300); ctx.fillStyle = C.signal; ctx.textBaseline = "alphabetic";
  ctx.beginPath(); ctx.rect(720, 150, 300 * pr.p(t, 0.15, 0.3), 220); ctx.clip(); ctx.fillText("\\u201C", 728, 390); ctx.restore();
  const q = pr.rich(ctx, t, F.quote, { x: 736, y: 420, size: F.quote.length > 140 ? (U ? 48 : 58) : (U ? 62 : 72), maxWidth: 1060, color: C.paper, hiText: C.ink, mark: "block", at: 0.35, lineHeight: 1.1 });
  const y0 = U ? Math.min(Math.max(q.bottom + 40, 600), 666) : Math.max(q.bottom + 50, 760), p = pr.p(t, 0.9);
  ctx.save(); ctx.beginPath(); ctx.rect(736, y0, 1090 * p, 124); ctx.clip();
  ctx.font = pr.sans(800, 44); const nw = ctx.measureText(F.name).width + 70;
  ctx.fillStyle = C.paper; ctx.fillRect(746, y0, nw, 76); ctx.fillStyle = C.signal; ctx.fillRect(736, y0, 10, 76);
  ctx.fillStyle = C.ink; ctx.textBaseline = "alphabetic"; if ("letterSpacing" in ctx) ctx.letterSpacing = "-0.9px"; ctx.fillText(F.name, 772, y0 + 54);
  ctx.fillStyle = C.ink; ctx.fillRect(736, y0 + 76, 1080, 46); ctx.font = pr.sans(500, 26); if ("letterSpacing" in ctx) ctx.letterSpacing = "0px"; ctx.fillStyle = C.onInk; ctx.fillText(F.role, 772, y0 + 108);
  if (F.source) { const rw = ctx.measureText(F.role).width; ctx.fillStyle = C.signal; ctx.fillRect(772 + rw + 18, y0 + 95, 7, 7); ctx.font = pr.mono(500, 18); if ("letterSpacing" in ctx) ctx.letterSpacing = "1.5px"; ctx.fillStyle = C.label; ctx.fillText(("SOURCE: " + F.source).toUpperCase(), 772 + rw + 40, y0 + 106); }
  ctx.restore();
  kit.finish(ctx, t, {});
} };`;
    case "articleCard":
      return `${F({ outlet: clean(g.outlet, 40), section: clean(g.section, 30), headline: clean(g.headline, 160), byline: clean(g.byline, 60), date: clean(g.date, 30), body: `${clean(g.before, 260)} [${clean(g.quote, 300)}] ${clean(g.after, 200)}`.trim(), note: clean(g.note, 110) })}return { seconds: ${secondsFor(g, 8, 18)}, draw(ctx, t) {
  pr.frame(ctx, t, { slug: "PRESS", code: F.desk });
  const tg = pr.tag(ctx, "In the press", 96, 150, { t, at: 0.05, size: 20 });
  if (F.note) kit.text(ctx, F.note, { x: 96 + tg.w + 22, y: 154, size: 30, weight: 500, color: "#A8A398", maxWidth: 1180, maxLines: 1 });
  const U = !!data.__under;
  pr.card(ctx, t, 96, 230, 1240, U ? 560 : 640, { at: 0.15 });
  if (t > 0.45) {
    ctx.save(); ctx.font = pr.sans(800, 30); if ("letterSpacing" in ctx) ctx.letterSpacing = "3px"; ctx.fillStyle = C.ink; ctx.textBaseline = "alphabetic"; ctx.fillText(F.outlet.toUpperCase(), 160, 312);
    ctx.font = pr.mono(500, 19); if ("letterSpacing" in ctx) ctx.letterSpacing = "1.5px"; ctx.textAlign = "right"; ctx.fillStyle = C.stamp; ctx.fillText(F.section.toUpperCase(), 1272, 310);
    ctx.fillStyle = C.ink; ctx.fillRect(160, 334, 1112 * pr.p(t, 0.45, 0.4), 2); ctx.restore();
  }
  const h = pr.rich(ctx, t, F.headline, { x: 160, y: 412, size: F.headline.length > 70 ? 50 : 58, maxWidth: 1112, color: C.ink, at: 0.55, lineHeight: 1.04 });
  if (t > 0.8) { ctx.save(); ctx.font = pr.mono(500, 20); if ("letterSpacing" in ctx) ctx.letterSpacing = "1.5px"; ctx.fillStyle = C.stamp; ctx.textBaseline = "alphabetic"; ctx.fillText([F.byline && "BY " + F.byline.toUpperCase(), F.date.toUpperCase()].filter(Boolean).join(" · "), 160, h.bottom + 34); ctx.restore(); }
  pr.rich(ctx, t, F.body, { x: 160, y: h.bottom + 108, size: U ? 32 : 36, weight: 500, hiWeight: 800, maxWidth: 1112, color: C.onPaper, hiText: C.ink, mark: "under", at: 0.95, lineHeight: 1.32 });
  pr.kicker(ctx, "Source", 1400, 330, { t, at: 0.5, size: 22 });
  kit.text(ctx, F.outlet, { x: 1400, y: 350, size: 46, weight: 800, color: C.paper, maxWidth: 420, maxLines: 2 });
  kit.text(ctx, [F.date, "link in the description"].filter(Boolean).join(" · "), { x: 1400, y: 470, size: 26, weight: 500, color: "#A8A398", maxWidth: 420, maxLines: 2 });
  kit.finish(ctx, t, {});
} };`;
    case "socialCard":
      return `${F({ name: clean(g.name, 50), handle: clean(g.handle, 40), date: clean(g.date, 40), text: marked(g.text, g.highlight), platform: clean(g.platform, 30), note: clean(g.note, 120) })}return { seconds: ${secondsFor(g, 8, 18)}, draw(ctx, t) {
  pr.frame(ctx, t, { slug: "SOCIAL", code: F.desk });
  const tg = pr.tag(ctx, "On social media", 96, 150, { t, at: 0.05, size: 20 });
  pr.card(ctx, t, 96, 220, 1240, 560, { at: 0.15 });
  if (t > 0.4) {
    ctx.save(); ctx.fillStyle = C.chroma; ctx.beginPath(); ctx.arc(222, 330, 52, 0, Math.PI * 2); ctx.fill();
    ctx.font = pr.sans(800, 46); if ("letterSpacing" in ctx) ctx.letterSpacing = "-0.9px"; ctx.fillStyle = C.ink; ctx.textBaseline = "alphabetic"; ctx.fillText(F.name, 298, 330);
    ctx.font = pr.mono(500, 22); if ("letterSpacing" in ctx) ctx.letterSpacing = "0.5px"; ctx.fillStyle = C.stamp; ctx.fillText(F.handle, 298, 368);
    ctx.textAlign = "right"; ctx.fillText(F.date.toUpperCase(), 1272, 300); ctx.restore();
  }
  const b = pr.rich(ctx, t, F.text, { x: 170, y: 480, size: F.text.length > 160 ? 46 : 58, maxWidth: 1100, color: C.ink, hiText: C.ink, mark: "under", at: 0.55, lineHeight: 1.12 });
  if (t > 1.0) { ctx.save(); ctx.fillStyle = "rgba(11,11,12,0.18)"; ctx.fillRect(170, Math.min(b.bottom + 30, 700), 1102, 2); ctx.font = pr.mono(500, 19); if ("letterSpacing" in ctx) ctx.letterSpacing = "1.5px"; ctx.fillStyle = C.stamp; ctx.textBaseline = "alphabetic"; ctx.fillText(("SOURCE: " + (F.platform || "post") + (F.date ? " · " + F.date : "")).toUpperCase(), 170, Math.min(b.bottom + 74, 744)); ctx.restore(); }
  if (F.note) { pr.kicker(ctx, "Why it matters", 1400, 252, { t, at: 0.6, size: 22 }); kit.text(ctx, F.note, { x: 1400, y: 276, size: 38, weight: 800, color: C.paper, maxWidth: 420, maxLines: 5, alpha: t > 0.8 ? 1 : 0 }); }
  kit.finish(ctx, t, {});
} };`;
    default:
      return null;
  }
}
