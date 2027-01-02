// What's under the graphics: the editor's files on the timeline, drawn at any moment of the video.
// A V2 shot's photo (with a slow push-in) or clip, or the source video where a source clip or cold open
// plays. Used to put real footage in the green of a graphic, in its preview and its download.

import { slotOf, fxInto, rateOf, pictureSlot, soundSlot } from "./voPlan";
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

// the shot laid over a source clip at moment T, once it has a file
export const overShot = (plan, files, T) => ((plan && plan.shots) || []).filter((x) => x.over && T >= x.at && T < x.at + x.seconds && files[slotOf(x, files).slot] && !files[slotOf(x, files).slot].unreadable).pop() || null;

export function makeUnder({ plan, items, files }) {
  const shots = (plan && plan.shots) || [];
  const clips = (items || []).filter((it) => (it.type === "clip" || it.type === "open") && it.sourceIn != null);
  const cache = new Map();
  const urls = [];
  // (peek: a second player of the same file, to hold one frame while the first is on air)
  const media = async (slot, peek = false) => {
    const f = files[slot], key = peek && f && f.kind === "video" ? `${slot}|peek` : slot;
    if (cache.has(key)) return cache.get(key);
    let m = null;
    if (f && f.blob && !f.unreadable) {
      const url = URL.createObjectURL(f.blob); urls.push(url);
      if (f.kind === "photo") { const im = new Image(); im.src = url; try { await im.decode(); m = { kind: "photo", el: im, w: im.naturalWidth, h: im.naturalHeight }; } catch (e) { m = null; } }
      else if (f.kind === "video") {
        const v = document.createElement("video"); v.muted = true; v.preload = "auto"; v.playsInline = true; v.src = url;
        try { await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = rej; setTimeout(res, 8000); }); m = { kind: "video", el: v, w: v.videoWidth, h: v.videoHeight, dur: v.duration || 0 }; } catch (e) { m = null; }
      }
    }
    cache.set(key, m);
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
    // a shot laid over a source clip: its picture, with the clip's own words going on under it (the clip itself until it has a file)
    const o = skip.shots ? null : overShot(plan, files, T);
    if (o) {
      const f = slotOf(o, files), rate = files[f.slot].kind === "video" ? rateOf(plan, o.id, o.fileOf) : 1;
      return { slot: f.slot, offset: (T - o.at) * rate + f.offset * (o.fileOf ? rateOf(plan, o.fileOf) : 1), span: o.seconds + f.offset, id: o.id, start: o.at, rate, ...(c ? { clip: c, words: c.sourceIn + (T - c.at), wordsSlot: soundSlot(c) } : {}) };
    }
    if (c) {
      const src = c.sourceIn + (T - c.at);
      // only its picture swapped: the editor's file on screen, the source's own words under it
      if (c.own && c.own.mode === "picture") return { slot: c.own.slot, offset: (c.own.off || 0) + (T - c.at), span: (c.own.off || 0) + c.seconds, id: c.id, start: c.at, clip: c, words: src };
      return { slot: pictureSlot(c), offset: src, span: null, id: c.id, start: c.at, clip: c, exact: true };
    }
    if (skip.shots) return null;
    let s = null; for (const x of shots) if (!x.over && T >= x.at && T < x.at + x.seconds) s = x;
    if (s) {
      // a clip plays at its own speed; a photo's slow push-in keeps the shot's time
      const f = slotOf(s, files), video = files[f.slot] && files[f.slot].kind === "video", rate = video ? rateOf(plan, s.id, s.fileOf) : 1, base = video && s.fileOf ? rateOf(plan, s.fileOf) : 1;
      return { slot: f.slot, offset: (T - s.at) * rate + f.offset * base, span: s.seconds + f.offset, id: s.id, start: s.at, rate };
    }
    return null;
  };
  // a transition runs across its cut: half over the end of the picture before, half over the start of this one
  const mixes = {};
  const listFor = (skip) => { const key = `${skip.clips ? 1 : 0}${skip.shots ? 1 : 0}`; return mixes[key] || (mixes[key] = [...(skip.shots ? [] : shots), ...(skip.clips ? [] : (items || []).filter((x) => x.type !== "vo"))].map((o) => ({ at: o.at, fx: fxInto(plan, o.id) })).filter((x) => x.fx)); };
  const mixIn = (T, skip) => {
    const x = listFor(skip).find((m) => T >= m.at - m.fx.pre && T < m.at - m.fx.pre + m.fx.seconds);
    if (!x) return null;
    const { fx, at: cutAt } = x, p = at(cutAt - 1e-3, skip), n = at(cutAt + 1e-3, skip), d = T - cutAt;
    if (!n || !files[n.slot]) return null;
    // the two halves of one razored shot: nothing to see
    if (p && fx.kind === "dissolve" && p.slot === n.slot && Math.abs(p.offset - n.offset) < 0.1) return null;
    if ((!p || !files[p.slot]) && fx.kind === "dissolve") return null;
    return { prev: p && files[p.slot] ? { ...p, offset: p.offset + d * (p.rate || 1) } : null, next: { ...n, offset: Math.max(0, n.offset + d * (n.rate || 1)) }, first: n, before: d < 0, cutAt, k: (d + fx.pre) / fx.seconds, kind: fx.kind, seconds: fx.seconds };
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
      if (opt.live) cache.forEach((m, slot) => { if (m && m.kind === "video" && (!a || (slot !== a.slot && !(a.words != null && opt.sound && slot === (a.wordsSlot || "source")))) && !m.el.paused) m.el.pause(); });
      if (!a) return false;
      if (opt.live && opt.sound && a.words != null) {
        const sm = await media(a.wordsSlot || "source");
        if (sm && sm.kind === "video") {
          const vol = opt.volumeOf ? opt.volumeOf(a.clip) : opt.volume;
          sm.el.muted = false; sm.el.volume = Math.max(0, Math.min(1, vol == null ? 1 : vol));
          if (sm.el.paused || Math.abs(sm.el.currentTime - a.words) > 0.35) sm.el.currentTime = a.words;
          if (sm.el.paused) sm.el.play().catch(() => {});
        }
      }
      const mix = mixIn(T, opt.skip || {});
      const px = Math.max(0.1, ctx.getTransform ? Math.abs(ctx.getTransform().a) || 1 : 1), pw = Math.round(w * px), ph = Math.round(h * px);
      if (mix) {
        const A = sheet("a", pw, ph), ac = A.getContext("2d"), B = sheet("b", pw, ph), bc = B.getContext("2d");
        ac.fillStyle = "#0E0E10"; ac.fillRect(0, 0, pw, ph); bc.fillStyle = "#0E0E10"; bc.fillRect(0, 0, pw, ph);
        if (opt.live) {
          // playing: the one on air runs, the other holds a frame (the last one shown, or its first, fetched on a second player)
          const on = await media(a.slot);
          if (mix.before) {
            if (on) await api.drawOne(ac, on, a, pw, ph, opt);
            const L = sheet("last", 960, 540); L.getContext("2d").drawImage(A, 0, 0, 960, 540); last = { id: a.id, T };
            const m2 = await media(mix.first.slot, true); if (m2) await api.drawOne(bc, m2, mix.first, pw, ph, { ...opt, live: false });
          } else {
            if (last && mix.prev && last.id === mix.prev.id && Math.abs(last.T - mix.cutAt) < 0.6) ac.drawImage(sheets.last, 0, 0, pw, ph);
            else { const m2 = mix.prev && (await media(mix.prev.slot, true)); if (m2) await api.drawOne(ac, m2, { ...mix.prev, offset: mix.prev.offset - (T - mix.cutAt) * (mix.prev.rate || 1) }, pw, ph, { ...opt, live: false }); }
            if (on) await api.drawOne(bc, on, a, pw, ph, opt);
          }
        } else {
          const m1 = mix.prev && (await media(mix.prev.slot)); if (m1) await api.drawOne(ac, m1, mix.prev, pw, ph, opt);
          const m2 = await media(mix.next.slot); if (m2) await api.drawOne(bc, m2, mix.next, pw, ph, opt);
        }
        drawTransition(ctx, mix.kind, mix.k, w, h, A, B, { px, seconds: mix.seconds, n: opt.live ? 6 : 14 });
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
        const rate = a.rate || 1; if (m.el.playbackRate !== rate) m.el.playbackRate = rate;
        if (m.el.paused || Math.abs(m.el.currentTime - t) > 0.35 * Math.max(1, rate)) { m.el.currentTime = t; }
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
