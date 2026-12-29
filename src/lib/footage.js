// What's under the graphics: the editor's files on the timeline, drawn at any moment of the video.
// A V2 shot's photo (with a slow push-in) or clip, or the source video where a source clip or cold open
// plays. Used to put real footage in the green of a graphic, in its preview and its download.

import { slotOf, fxInto, pictureSlot, soundSlot } from "./voPlan";
import { drawTransition } from "./transitions";

// Pixels close to the house chroma green (#00B140) become see-through, with a soft edge.
export function keyGreen(img) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const k = g - Math.max(r, b);
    if (k > 60 && g > 90) {
      const a = k > 110 ? 0 : Math.round(255 * (1 - (k - 60) / 50));
      if (a < d[i + 3]) d[i + 3] = a;
      // take the green spill out of the edge
      if (a > 0) d[i + 1] = Math.max(r, b);
    }
  }
  return img;
}

// a picture filling the frame (cropped from a little above the middle), then the editor's framing:
// fr.s scales it (below 1 the whole picture shows, with black around it), fr.x / fr.y move it by a share of the frame
function cover(ctx, src, sw, sh, w, h, zoom = 1, fr = null) {
  const k = fr && fr.s ? Math.max(0.3, Math.min(4, Number(fr.s))) : 1;
  const s = Math.max(w / sw, h / sh) * zoom * k, iw = sw * s, ih = sh * s;
  const dx = fr ? (Number(fr.x) || 0) * w : 0, dy = fr ? (Number(fr.y) || 0) * h : 0;
  if (k < 1) { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h); }
  ctx.drawImage(src, (w - iw) / 2 + dx, (h - ih) * 0.4 + dy, iw, ih);
}

export function makeUnder({ plan, items, files }) {
  const shots = (plan && plan.shots) || [];
  const clips = (items || []).filter((it) => (it.type === "clip" || it.type === "open") && it.sourceIn != null);
  const cache = new Map();
  const urls = [];
  const media = async (slot) => {
    if (cache.has(slot)) return cache.get(slot);
    const f = files[slot];
    let m = null;
    if (f && f.blob && !f.unreadable) {
      const url = URL.createObjectURL(f.blob); urls.push(url);
      if (f.kind === "photo") { const im = new Image(); im.src = url; try { await im.decode(); m = { kind: "photo", el: im, w: im.naturalWidth, h: im.naturalHeight }; } catch (e) { m = null; } }
      else if (f.kind === "video") {
        const v = document.createElement("video"); v.muted = true; v.preload = "auto"; v.playsInline = true; v.src = url;
        try { await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = rej; setTimeout(res, 8000); }); m = { kind: "video", el: v, w: v.videoWidth, h: v.videoHeight, dur: v.duration || 0 }; } catch (e) { m = null; }
      }
    }
    cache.set(slot, m);
    return m;
  };
  const seek = (v, t) => new Promise((res) => {
    if (Math.abs(v.currentTime - t) < 0.02) { res(); return; }
    const done = () => { v.removeEventListener("seeked", done); res(); };
    v.addEventListener("seeked", done); v.currentTime = t; setTimeout(done, 1500);
  });
  // what plays at moment T of the video: { slot, offset, span } or null (skip: { clips, shots } hidden tracks)
  const at = (T, skip = {}) => {
    const c = skip.clips ? null : clips.find((it) => T >= it.at && T < it.at + it.seconds);
    if (c) {
      const src = c.sourceIn + (T - c.at);
      // only its picture swapped: the editor's file on screen, the source's own words under it
      if (c.own && c.own.mode === "picture") return { slot: c.own.slot, offset: (c.own.off || 0) + (T - c.at), span: (c.own.off || 0) + c.seconds, id: c.id, start: c.at, clip: c, words: src };
      return { slot: pictureSlot(c), offset: src, span: null, id: c.id, start: c.at, clip: c, exact: true };
    }
    if (skip.shots) return null;
    let s = null; for (const x of shots) if (T >= x.at && T < x.at + x.seconds) s = x;
    if (s) { const f = slotOf(s, files); return { slot: f.slot, offset: T - s.at + f.offset, span: s.seconds + f.offset, id: s.id, start: s.at }; }
    return null;
  };
  // a transition into a block plays over its first moments: the picture before it, carried on, and this one
  const mixIn = (a, T, skip) => {
    if (!a) return null;
    const fx = fxInto(plan, a.id); if (!fx) return null;
    const k = (T - a.start) / fx.seconds;
    if (k >= 1 || k < 0) return null;
    const p = at(a.start - 1e-3, skip);
    // the two halves of one razored shot dissolve into the same picture: nothing to see
    if (p && fx.kind === "dissolve" && p.slot === a.slot && Math.abs((p.offset + (T - a.start)) - a.offset) < 0.1) return null;
    if ((!p || !files[p.slot]) && fx.kind === "dissolve") return null;
    return { prev: p && files[p.slot] ? { ...p, offset: p.offset + (T - a.start) } : null, k, kind: fx.kind };
  };
  // the two pictures of a transition, each drawn on its own canvas (they may come from the same video)
  const sheets = {};
  const sheet = (name, w, h) => { const s = sheets[name] || (sheets[name] = document.createElement("canvas")); if (s.width !== w || s.height !== h) { s.width = w; s.height = h; } return s; };
  let last = null; // playing live: the newest frame shown, held as the outgoing picture
  const api = {
    // is any file under this stretch?
    has(T0, T1) { for (let T = T0; T <= T1; T += 0.5) { const a = at(T); if (a && files[a.slot] && !files[a.slot].unreadable) return true; } return false; },
    // the first moment in a stretch with a file under it
    firstFilled(T0, T1) { for (let T = T0; T <= T1; T += 0.25) { const a = at(T); if (a && files[a.slot] && !files[a.slot].unreadable) return T; } return null; },
    // the shots under a stretch with no file yet (for the card's note)
    missing(T0, T1) { return shots.filter((s) => s.at < T1 && s.at + s.seconds > T0 && !files[slotOf(s, files).slot]); },
    // draw moment T into ctx (w x h); false when there's nothing to draw there.
    // opt.live: playing in real time — videos play on their own and are only re-synced when they drift,
    // every other video is paused; opt.sound: the source video's own sound is heard (A2), at opt.volume
    async draw(ctx, T, w, h, opt = {}) {
      const a = at(T, opt.skip || {});
      if (opt.live) cache.forEach((m, slot) => { if (m && m.kind === "video" && (!a || (slot !== a.slot && !(a.words != null && opt.sound && slot === "source"))) && !m.el.paused) m.el.pause(); });
      if (!a) return false;
      if (opt.live && opt.sound && a.words != null) {
        const sm = await media("source");
        if (sm && sm.kind === "video") {
          const vol = opt.volumeOf ? opt.volumeOf(a.clip) : opt.volume;
          sm.el.muted = false; sm.el.volume = Math.max(0, Math.min(1, vol == null ? 1 : vol));
          if (sm.el.paused || Math.abs(sm.el.currentTime - a.words) > 0.35) sm.el.currentTime = a.words;
          if (sm.el.paused) sm.el.play().catch(() => {});
        }
      }
      const mix = mixIn(a, T, opt.skip || {});
      const px = Math.max(0.1, ctx.getTransform ? Math.abs(ctx.getTransform().a) || 1 : 1), pw = Math.round(w * px), ph = Math.round(h * px);
      if (mix) {
        const m0 = await media(a.slot); if (!m0) return false;
        const A = sheet("a", pw, ph), ac = A.getContext("2d"), B = sheet("b", pw, ph), bc = B.getContext("2d");
        if (opt.live && last && last.id === (mix.prev && mix.prev.id) && Math.abs(last.T - a.start) < 0.6) ac.drawImage(sheets.last, 0, 0, pw, ph);
        else {
          ac.fillStyle = "#0E0E10"; ac.fillRect(0, 0, pw, ph);
          const pm = mix.prev && (await media(mix.prev.slot));
          if (pm && !(opt.live && mix.prev.slot === a.slot)) await api.drawOne(ac, pm, mix.prev, pw, ph, { ...opt, live: false, still: !!opt.live });
        }
        bc.clearRect(0, 0, pw, ph); await api.drawOne(bc, m0, a, pw, ph, opt);
        drawTransition(ctx, mix.kind, mix.k, w, h, () => ctx.drawImage(A, 0, 0, 1920, 1080), () => ctx.drawImage(B, 0, 0, 1920, 1080));
        return true;
      }
      if (opt.live) {
        const m1 = await media(a.slot); if (!m1) return false;
        await api.drawOne(ctx, m1, a, w, h, opt);
        const L = sheet("last", 960, 540); await api.drawOne(L.getContext("2d"), m1, a, 960, 540, { ...opt, live: false, still: true }); last = { id: a.id, T };
        return true;
      }
      const m = await media(a.slot); if (!m) return false;
      return api.drawOne(ctx, m, a, w, h, opt);
    },
    async drawOne(ctx, m, a, w, h, opt = {}) {
      const fr = (plan && plan.frame && plan.frame[a.id]) || null;
      if (m.kind === "photo") { cover(ctx, m.el, m.w, m.h, w, h, 1 + 0.06 * Math.min(1, a.offset / Math.max(1, a.span || 6)), fr); return true; }
      // a V2 video plays from the editor's in point; past its out point (or its end) the last frame holds
      const rec = files[a.slot] || {};
      const end = Math.min(m.dur || Infinity, rec.outAt != null ? rec.outAt : Infinity);
      const t = Math.max(0, a.exact ? Math.min((m.dur || 1e9) - 0.05, a.offset) : Math.min((isFinite(end) ? end : 1e9) - 0.05, (rec.inAt || 0) + a.offset));
      if (opt.still) { cover(ctx, m.el, m.w, m.h, w, h, 1, fr); return true; }
      if (opt.live) {
        const loud = !!a.exact && !!a.clip && a.slot === soundSlot(a.clip) && !!opt.sound;
        const vol = opt.volumeOf && a.clip ? opt.volumeOf(a.clip) : opt.volume;
        m.el.muted = !loud; if (loud) m.el.volume = Math.max(0, Math.min(1, vol == null ? 1 : vol));
        if (m.el.paused || Math.abs(m.el.currentTime - t) > 0.35) { m.el.currentTime = t; }
        if (m.el.paused) m.el.play().catch(() => {});
      } else {
        if (!m.el.paused) m.el.pause();
        m.el.muted = true;
        await seek(m.el, t);
      }
      cover(ctx, m.el, m.w, m.h, w, h, 1, fr);
      return true;
    },
    // stop every video (playback stopped)
    pauseAll() { cache.forEach((m) => { if (m && m.kind === "video" && !m.el.paused) m.el.pause(); }); },
    // a still of a file, for its block on the timeline
    async still(slot, w = 160, h = 90, t = null) {
      const m = await media(slot); if (!m) return null;
      const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
      if (m.kind === "video") await seek(m.el, t != null ? t : (files[slot] && files[slot].inAt) || Math.min(1, (m.dur || 2) / 3));
      cover(c.getContext("2d"), m.el, m.w, m.h, w, h, 1);
      return c.toDataURL("image/jpeg", 0.7);
    },
    dispose() { urls.forEach((u) => URL.revokeObjectURL(u)); cache.forEach((m) => { if (m && m.kind === "video") { m.el.removeAttribute("src"); m.el.load(); } }); cache.clear(); },
  };
  return api;
}

// One frame: footage under, the graphic's frame on top with its green keyed out (or as it is when there's
// nothing under). bmp is the graphic's frame (1920x1080).
export async function composite(ctx, w, h, bmp, under, T) {
  let ok = false;
  if (under) { ctx.save(); ok = await under.draw(ctx, T, w, h); ctx.restore(); }
  if (!ok) { ctx.drawImage(bmp, 0, 0, w, h); return false; }
  const c = composite.tmp && composite.tmp.width === w && composite.tmp.height === h ? composite.tmp : (composite.tmp = Object.assign(document.createElement("canvas"), { width: w, height: h }));
  const x = c.getContext("2d", { willReadFrequently: true });
  x.clearRect(0, 0, w, h); x.drawImage(bmp, 0, 0, w, h);
  x.putImageData(keyGreen(x.getImageData(0, 0, w, h)), 0, 0);
  ctx.drawImage(c, 0, 0);
  return true;
}
