import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { COLORS } from "../lib/core";
import { rateOf, soundSlot, clock, len, srcClock, gainOf, dbGain, slotOf, fxInto, pictureSlot, PLATE_FIELDS } from "../lib/voPlan";
import { sfxBuffer, SFX_KINDS } from "../lib/sfx";
import { FX_KINDS, STINGS, fxKind, drawTransition } from "../lib/transitions";
import { shortFontsReady } from "../lib/shortVideo";
import { GFX, gfxName } from "./MotionCard";

// The editor: a viewer that shows the edit at the playhead (drawn by the same code that makes the MP4),
// transport controls, and the tracks with a playhead you drag, like Premiere's. Plays in real time with
// the voice-over, the source's own sound and the music ducked under both.

const FPS = 30;
const VW = 960, VH = 540;
const HEAD = 150;
const BLUE = "#3B8EF0";
export const TONE = {
  open: { solid: "#F2784B", ink: "#2A1200" },
  vo: { solid: "#2DD4C4", ink: "#04211D", text: "#2DD4C4" },
  clip: { solid: "#A78BFA", ink: "#14101F", text: "#C9B8FB" },
  vis: { solid: "#60A5FA", soft: "rgba(96,165,250,0.16)", text: "#93C5FD", ink: "#06182E", border: "#2F5687" },
};
export const timecode = (sec) => {
  const f = Math.max(0, Math.round((sec || 0) * FPS));
  const ff = f % FPS, s = Math.floor(f / FPS);
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}:${String(ff).padStart(2, "0")}`;
};
// (a slider keeps its arrow keys; every other key still drives the timeline after one was used)
const typing = (e) => { const t = e.target; if (t && t.tagName === "INPUT" && t.type === "range") return /^(Arrow|Home|End|Page)/.test(e.key); return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable); };
const store = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v == null ? fallback : v; } catch (e) { return fallback; } };
const keep = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } };

// the playhead's time, shared without re-rendering the tracks on every frame
function useClock() {
  return useMemo(() => {
    let t = 0; const subs = new Set();
    return { get: () => t, set: (v) => { t = v; subs.forEach((f) => f(v)); }, sub: (f) => { subs.add(f); return () => subs.delete(f); } };
  }, []);
}
function useClockValue(clk, every = 0) {
  const [v, setV] = useState(clk.get());
  useEffect(() => {
    let last = 0;
    return clk.sub((t) => { const n = performance.now(); if (!every || n - last > every) { last = n; setV(t); } });
  }, [clk, every]);
  return v;
}

// ---- sound: the voice-over and the music, scheduled from the playhead ----
function useSound({ plan, items, files, voiceBlob }) {
  const ctxRef = useRef(null), live = useRef([]), cache = useRef(new Map()), sfxBufs = useRef({});
  const ctx = () => { if (!ctxRef.current) { const C = window.AudioContext || window.webkitAudioContext; ctxRef.current = C ? new C() : null; } return ctxRef.current; };
  const decode = async (key, getBlob) => {
    if (cache.current.has(key)) return cache.current.get(key);
    const p = (async () => { const c = ctx(); const b = await getBlob(); if (!c || !b) return null; try { return await c.decodeAudioData(await b.arrayBuffer()); } catch (e) { return null; } })();
    cache.current.set(key, p);
    return p;
  };
  const voKey = (it) => `vo:${it.id}:${(it.audio && (it.audio.url || it.audio.at)) || ""}`;
  const bufferFor = (it) => decode(voKey(it), () => voiceBlob(it));
  const houseSound = (kind) => sfxBufs.current[kind] || (sfxBufs.current[kind] = sfxBuffer(ctx(), kind).then((b) => { if (!b) delete sfxBufs.current[kind]; return b; }));
  const stop = () => { live.current.forEach((s) => { try { s.stop(); } catch (e) { /* ended */ } }); live.current = []; };
  // speech runs: the music ducks under them
  const speech = useMemo(() => items.filter((it) => (it.type === "vo" && it.audio && !it.stale) || ((it.type === "clip" || it.type === "open") && it.sourceIn != null)).map((it) => [it.at, it.at + it.seconds]).concat((plan.stings || []).map((s) => [Math.max(0, s.at), s.at + s.seconds])).sort((a, b) => a[0] - b[0])
    .reduce((m, r) => { const l = m[m.length - 1]; if (l && r[0] <= l[1] + 0.8) l[1] = Math.max(l[1], r[1]); else m.push([...r]); return m; }, []), [items, plan.stings]);
  const start = async (T0, { muted = {}, only } = {}) => {
    if (only) { // one sound effect, to hear it while choosing
      stop(); const c = ctx(); if (!c) return null; if (c.state === "suspended") await c.resume().catch(() => {});
      const s = c.createBufferSource(); s.buffer = await houseSound(only); if (!s.buffer) return null; s.connect(c.destination); s.start(); live.current.push(s); return null;
    }
    stop();
    const c = ctx(); if (!c) return;
    if (c.state === "suspended") await c.resume().catch(() => {});
    const now = c.currentTime + 0.06;
    if (!muted.A1) {
      for (const it of items) {
        if (it.type !== "vo" || !it.audio || it.stale || it.at + it.seconds <= T0) continue;
        const buf = await bufferFor(it); if (!buf) continue;
        const s = c.createBufferSource(); s.buffer = buf;
        const vg = c.createGain(); vg.gain.value = gainOf(plan, it); s.connect(vg); vg.connect(c.destination);
        const off = Math.max(0, T0 - it.at);
        if (off < buf.duration) { s.start(now + Math.max(0, it.at - T0), off); live.current.push(s); }
      }
    }
    if (!muted.A3 && files.music && files.music.blob) {
      const buf = await decode(`music:${files.music.at || files.music.name || ""}`, async () => files.music.blob);
      if (buf) {
        const mix = plan.mix || {};
        const base = 0.7 * ((files.music.level == null ? 50 : files.music.level) / 100) * dbGain(mix.A3), low = base * 0.35;
        const s = c.createBufferSource(); s.buffer = buf; s.loop = true;
        // the fades at the start and end of the video, on their own gain after the ducking
        const fin = Math.max(0, Number(mix.fadeIn == null ? 1 : mix.fadeIn)), fout = Math.max(0, Number(mix.fadeOut == null ? 2 : mix.fadeOut)), end = plan.total;
        const fg = c.createGain();
        const fadeAt = (t) => Math.max(0, Math.min(1, fin > 0 ? t / fin : 1, fout > 0 ? (end - t) / fout : 1));
        fg.gain.setValueAtTime(fadeAt(T0), now);
        if (fin > 0 && T0 < fin) fg.gain.linearRampToValueAtTime(1, now + (fin - T0));
        if (fout > 0) { const a = Math.max(T0, end - fout); fg.gain.setValueAtTime(fadeAt(a), now + (a - T0)); fg.gain.linearRampToValueAtTime(0, now + Math.max(0.01, end - T0)); }
        const g = c.createGain(); s.connect(g); g.connect(fg); fg.connect(c.destination);
        const inSpeech = (t) => speech.some(([a, b]) => t >= a && t < b);
        g.gain.setValueAtTime(inSpeech(T0) ? low : base, now);
        speech.forEach(([a, b]) => {
          if (b < T0) return;
          if (a > T0) { g.gain.setValueAtTime(base, now + Math.max(0, a - 0.35 - T0)); g.gain.linearRampToValueAtTime(low, now + (a - T0)); }
          g.gain.setValueAtTime(low, now + Math.max(0, b - T0)); g.gain.linearRampToValueAtTime(base, now + Math.max(0, b + 0.5 - T0));
        });
        s.start(now, T0 % buf.duration); live.current.push(s);
      }
    }
    if (!muted.A4) {
      for (const x of plan.sfx || []) {
        if (x.at + x.seconds <= T0) continue;
        const buf = x.kind === "file" ? (files[`sfx:${x.id}`] && files[`sfx:${x.id}`].blob ? await decode(`sfx:${x.id}:${files[`sfx:${x.id}`].at || ""}`, async () => files[`sfx:${x.id}`].blob) : null)
          : await houseSound(x.kind);
        if (!buf) continue;
        const s = c.createBufferSource(); s.buffer = buf;
        const g = c.createGain(); g.gain.value = gainOf(plan, x); s.connect(g); g.connect(c.destination);
        const off = Math.max(0, T0 - x.at) + (x.skip || 0);
        if (off < buf.duration) { s.start(now + Math.max(0, x.at - T0), off); live.current.push(s); }
      }
    }
    return now;
  };
  useEffect(() => () => { stop(); if (ctxRef.current) ctxRef.current.close().catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { start, stop, bufferFor, ctx };
}

// ---- the editor ----
export default function Editor({ plan, files, under, compositorArgs, compKey = "", voiceBlob, onDropFile, selectedId, onSelect, markers = [], onMarkers, edits, title, onGrabFrame = null, saveNote = "", panel = null }) {
  const items = plan.items;
  const total = Math.max(1, plan.total);
  const clk = useClock();
  const [playing, setPlaying] = useState(0); // 0 stopped, 1/2/4 forward, -1/-2 back
  const [hidden, setHiddenState] = useState(() => store("tl-hidden", {}));
  const [muted, setMutedState] = useState(() => store("tl-muted", {}));
  const setHidden = (k) => setHiddenState((h) => { const n = { ...h, [k]: !h[k] }; keep("tl-hidden", n); return n; });
  const setMuted = (k) => setMutedState((m) => { const n = { ...m, [k]: !m[k] }; keep("tl-muted", n); return n; });
  const [loop, setLoop] = useState(false);
  const [help, setHelp] = useState(false);
  const sound = useSound({ plan, items, files, voiceBlob });

  // the compositor: rebuilt when the edit or its files change
  const compRef = useRef(null);
  const canvasRef = useRef(null);
  const [compReady, setCompReady] = useState(0);
  useEffect(() => {
    let alive = true, made = null;
    import("../lib/finishVideo").then(({ makeCompositor }) => makeCompositor({ ...compositorArgs(), w: VW, h: VH })).then((c) => {
      if (!alive) { c.dispose(); return; }
      made = c; compRef.current = c; setCompReady((n) => n + 1);
    });
    return () => { alive = false; if (made) made.dispose(); if (compRef.current === made) compRef.current = null; };
  }, [plan, files, compKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // drawing: one frame at a time, always the newest asked for
  const drawing = useRef(false), want = useRef(null), offRef = useRef(null);
  const paint = useCallback((T, live) => {
    want.current = { T, live };
    if (drawing.current) return;
    const run = async () => {
      drawing.current = true;
      while (want.current) {
        const job = want.current; want.current = null;
        const c = compRef.current, cv = canvasRef.current;
        if (!c || !cv) break;
        // the frame is built off screen, every layer, and only then shown: the screen never shows half a frame
        if (!offRef.current) offRef.current = Object.assign(document.createElement("canvas"), { width: VW, height: VH });
        const off = offRef.current, ox = off.getContext("2d");
        try {
          ox.setTransform(1, 0, 0, 1, 0, 0); ox.clearRect(0, 0, VW, VH);
          await c.draw(ox, job.T, { live: job.live, sound: job.live && !muted.A2, hidden, forgiving: true, keep: true });
          if (safeRef.current) drawSafe(ox);
          cv.getContext("2d").drawImage(off, 0, 0);
        } catch (e) { /* a frame that fails is skipped; the last good one stays up */ }
      }
      drawing.current = false;
    };
    run();
  }, [hidden, muted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!playing) paint(clk.get(), false); }, [compReady, hidden, playing]); // eslint-disable-line react-hooks/exhaustive-deps

  // seeking: the playhead moves, the viewer follows (accurate frame when stopped)
  const seek = useCallback((t) => {
    const v = Math.max(0, Math.min(total, t));
    clk.set(v);
    if (playing) { stopPlay(); }
    paint(v, false);
  }, [total, playing, paint]); // eslint-disable-line react-hooks/exhaustive-deps

  // playback
  const raf = useRef(0), t0 = useRef(0), started = useRef(0), rateRef = useRef(0);
  const stopPlay = () => { cancelAnimationFrame(raf.current); sound.stop(); if (compRef.current) compRef.current.pause(); rateRef.current = 0; setPlaying(0); paint(clk.get(), false); };
  const play = async (rate = 1) => {
    cancelAnimationFrame(raf.current); sound.stop();
    let from = clk.get(); if (rate > 0 && from >= total - 0.05) from = 0;
    t0.current = from; rateRef.current = rate; setPlaying(rate);
    if (compRef.current) compRef.current.warm(from, 6);
    // the sound plays only at normal speed forward
    const at = rate === 1 ? await sound.start(from, { muted }) : null;
    const ac = sound.ctx();
    started.current = at != null && ac ? { audio: true, at } : { audio: false, at: performance.now() / 1000 };
    const tick = () => {
      const st = started.current;
      const now = st.audio ? ac.currentTime : performance.now() / 1000;
      let T = t0.current + Math.max(0, now - st.at) * rateRef.current;
      if (T >= total || (rateRef.current < 0 && T <= 0)) {
        if (loop && T >= total) { clk.set(0); play(rate); return; }
        clk.set(Math.max(0, Math.min(total, T))); stopPlay(); return;
      }
      clk.set(T);
      paint(T, rate === 1);
      if (compRef.current && Math.round(T * 4) % 8 === 0) compRef.current.warm(T, 6);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };
  const toggle = () => (playing ? stopPlay() : play(1));
  useEffect(() => () => { cancelAnimationFrame(raf.current); sound.stop(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // a change of what's muted or hidden takes effect at once while playing
  useEffect(() => { if (playing === 1) play(1); }, [muted.A1, muted.A3, muted.A4, JSON.stringify(plan.mix), JSON.stringify(plan.sfx)]); // eslint-disable-line react-hooks/exhaustive-deps

  // edit points: every start and end on every track
  const points = useMemo(() => {
    const s = new Set([0, total]);
    const add = (a, b) => { s.add(Math.round(a * 1000) / 1000); s.add(Math.round((a + b) * 1000) / 1000); };
    items.forEach((x) => add(x.at, x.seconds)); plan.shots.forEach((x) => add(x.at, x.seconds)); plan.graphics.forEach((x) => add(x.at, x.seconds));
    (plan.strips || []).forEach((x) => add(x.at, x.seconds)); (plan.morph || []).forEach((x) => add(x.at, x.seconds)); (plan.sfx || []).forEach((x) => add(x.at, x.seconds));
    return [...s].filter((x) => x >= 0 && x <= total).sort((a, b) => a - b);
  }, [plan, items, total]);
  const nextEdit = (dir) => { const t = clk.get(); const p = dir > 0 ? points.find((x) => x > t + 0.02) : [...points].reverse().find((x) => x < t - 0.02); if (p != null) seek(p); };
  const step = (frames) => seek(Math.round((clk.get() + frames / FPS) * FPS) / FPS);
  const addMarker = () => { if (!onMarkers) return; const t = Math.round(clk.get() * FPS) / FPS; if (markers.some((m) => Math.abs(m.t - t) < 0.05)) return; onMarkers([...markers, { id: Math.random().toString(36).slice(2, 9), t, note: "" }].sort((a, b) => a.t - b.t)); };

  // the razor and delete, on the selected block (or, for the razor, what's under the playhead)
  const [note, setNote] = useState("");
  // a transition picked on the timeline: its block is selected too, but Delete takes out only the transition
  const [selFx, setSelFx] = useState(null);
  // several blocks at once: Shift, Ctrl or ⌘ and click adds one or lets it go; a plain click starts over
  const [multi, setMulti] = useState([]);
  const pick = (id, fx = false, more = false) => {
    if (more && !fx && id !== "music") {
      const now = multi.length ? multi : selectedId ? [selectedId] : [], next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
      setSelFx(null); setMulti(next.length > 1 ? next : []); if (onSelect) onSelect(next.length ? next[0] : null); return;
    }
    setMulti([]); setSelFx(fx ? id : null); if (onSelect) onSelect(id);
  };
  // blocks that are gone (taken out, or an undo) leave the selection
  useEffect(() => { if (!multi.length) return; const has = new Set([...items, ...plan.shots, ...plan.graphics, ...(plan.strips || []), ...(plan.sfx || []), ...(plan.stings || [])].map((x) => x.id)), left = multi.filter((id) => has.has(id)); if (left.length !== multi.length) setMulti(left.length > 1 ? left : []); }, [plan]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (selFx && selFx !== selectedId) setSelFx(null); }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps
  const noteTimer = useRef(0);
  const say = (t) => { setNote(t); clearTimeout(noteTimer.current); noteTimer.current = setTimeout(() => setNote(""), Math.max(3500, t.length * 60)); };
  const razor = () => {
    if (!edits || !edits.split) return;
    const T = clk.get();
    const inside = (o) => o && T > o.at + 0.2 && T < o.at + o.seconds - 0.2;
    const sel = [...plan.shots, ...items].find((o) => o.id === selectedId);
    const target = inside(sel) && (sel.blockId || sel.type === "clip" || sel.type === "open") ? sel
      : plan.shots.find(inside) || items.find((o) => (o.type === "clip" || o.type === "open") && inside(o));
    if (!target) { say("Nothing to cut here: the razor cuts a shot on V2 or a clip on V1, at least a fifth of a second from its ends."); return; }
    if (target.type && target.sourceIn == null) { say("This clip has no timestamps in the transcript, so it can't be cut here. Cut it in Premiere."); return; }
    edits.split(target, T); say(`Cut ${target.blockId ? "the shot" : "the clip"} at ${timecode(T)}. Select a piece and press Delete to take it out.`);
  };
  const remove = () => {
    if (!edits || !edits.drop || !selectedId) return;
    if (multi.length > 1) { const n = multi.filter((id) => !String(id).startsWith("morph-")); edits.dropMany(n); setMulti([]); onSelect && onSelect(null); say(`${n.length} blocks taken out. Ctrl/⌘ Z brings them back.`); return; }
    if (selFx && edits.setFx) { edits.setFx(selFx, "cut"); setSelFx(null); say("Back to a plain cut. Ctrl/⌘ Z brings the transition back."); return; }
    if (selectedId === "music") { say("Remove the music in the files list above the timeline."); return; }
    if (String(selectedId).startsWith("morph-")) { say("The morphing animation can't be taken out here."); return; }
    edits.drop(selectedId); onSelect && onSelect(null); say("Taken out. Ctrl/⌘ Z brings it back.");
  };
  // REFRAMING: with a shot or clip selected and the playhead on it, drag the picture in the viewer to move it.
  // The plan's frame map is a copy, so the drag previews live and is saved (one undo step) when let go.
  const frameable = (id) => !!id && (plan.shots.some((x) => x.id === id) || items.some((x) => x.id === id && x.type !== "vo"));
  const previewFrame = (id, fr) => { plan.frame[id] = fr; if (!playing) paint(clk.get(), false); };
  const drag = useRef(null), dragged = useRef(false);
  const onViewerDown = (e) => {
    if (!edits || !edits.setFrame || !frameable(selectedId)) return;
    const o = [...plan.shots, ...items].find((x) => x.id === selectedId), T = clk.get();
    if (!o || T < o.at || T >= o.at + o.seconds) return;
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { id: selectedId, x0: e.clientX, y0: e.clientY, w: r.width, h: r.height, fr0: { s: 1, x: 0, y: 0, ...(plan.frame[selectedId] || {}) }, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onViewerMove = (e) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    previewFrame(d.id, { ...d.fr0, x: Math.max(-1, Math.min(1, d.fr0.x + dx / d.w)), y: Math.max(-1, Math.min(1, d.fr0.y + dy / d.h)) });
  };
  const onViewerUp = () => {
    const d = drag.current; drag.current = null; if (!d || !d.moved) return;
    dragged.current = true; edits.setFrame(d.id, plan.frame[d.id]);
  };
  const viewerClick = () => { if (dragged.current) { dragged.current = false; return; } toggle(); };
  const canFrame = frameable(selectedId) && edits && edits.setFrame;

  // full screen, and the safe-area guides
  const fullRef = useRef(null);
  const [full, setFull] = useState(false);
  useEffect(() => { const on = () => setFull(document.fullscreenElement === fullRef.current); document.addEventListener("fullscreenchange", on); return () => document.removeEventListener("fullscreenchange", on); }, []);
  const toggleFull = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else if (fullRef.current && fullRef.current.requestFullscreen) fullRef.current.requestFullscreen().catch(() => {}); };
  const [safe, setSafeState] = useState(() => store("tl-safe", false));
  const safeRef = useRef(safe); safeRef.current = safe;
  const setSafe = (v) => { setSafeState(v); keep("tl-safe", v); };
  useEffect(() => { if (!playing) paint(clk.get(), false); }, [safe]); // eslint-disable-line react-hooks/exhaustive-deps

  // zoom (shared with the tracks)
  const [zoom, setZoomRaw] = useState(() => store("tl-zoom", 1));
  const setZoom = (z) => { const v = Math.max(1, Math.min(48, z)); setZoomRaw(v); keep("tl-zoom", v); };

  // the keys an editor's hands already know
  const jkl = useRef(0);
  useEffect(() => {
    const onKey = (e) => {
      if (typing(e) || e.altKey) return;
      const k = e.key;
      if ((e.metaKey || e.ctrlKey) && (k === "z" || k === "Z")) { if (edits) { e.preventDefault(); if (e.shiftKey) edits.redo(); else edits.undo(); } return; }
      if ((e.metaKey || e.ctrlKey) && k === "y") { if (edits) { e.preventDefault(); edits.redo(); } return; }
      if (e.metaKey || e.ctrlKey) return;
      const map = {
        " ": () => toggle(),
        k: () => { jkl.current = 0; stopPlay(); }, K: () => { jkl.current = 0; stopPlay(); },
        l: () => { jkl.current = jkl.current > 0 ? Math.min(4, jkl.current * 2) : 1; play(jkl.current); },
        j: () => { jkl.current = jkl.current < 0 ? Math.max(-4, jkl.current * 2) : -1; play(jkl.current); },
        ArrowLeft: () => step(e.shiftKey ? -5 : -1), ArrowRight: () => step(e.shiftKey ? 5 : 1),
        ArrowUp: () => nextEdit(-1), ArrowDown: () => nextEdit(1),
        Home: () => seek(0), End: () => seek(total),
        m: () => addMarker(), M: () => addMarker(),
        "=": () => setZoom(zoom * 1.5), "+": () => setZoom(zoom * 1.5), "-": () => setZoom(zoom / 1.5), "\\": () => setZoom(1),
        "?": () => setHelp((h) => !h),
        Escape: () => { setHelp(false); setSelFx(null); setMulti([]); },
        c: () => razor(), C: () => razor(),
        Delete: () => remove(), Backspace: () => remove(),
        f: () => toggleFull(), F: () => toggleFull(),
      };
      const f = map[k]; if (!f) return;
      e.preventDefault(); f();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const box = { backgroundColor: "#0B0C0F", borderColor: COLORS.border };
  // on a wide screen the selected block's controls sit beside the viewer, so a change and its picture are seen together
  const wrapRef = useRef(null);
  const [wide, setWide] = useState(false);
  useEffect(() => { const el = wrapRef.current; if (!el || typeof ResizeObserver === "undefined") return undefined; const ro = new ResizeObserver(() => setWide(el.clientWidth >= 980)); ro.observe(el); return () => ro.disconnect(); }, []);
  // the next shot with nothing in it, after the playhead (round to the start)
  const empties = plan.shots.filter((x) => !files[slotOf(x, files).slot]);
  // whatever was just added is shown: the playhead goes to it when it's somewhere else
  const known = useRef(null);
  useEffect(() => {
    const all = [...items, ...plan.shots, ...plan.graphics, ...(plan.strips || [])], keyOf = (x) => x.key || x.id, was = known.current; known.current = new Set(all.map(keyOf));
    const o = was && all.find((x) => x.id === selectedId), T = clk.get();
    if (o && !was.has(keyOf(o)) && all.filter((x) => was.has(keyOf(x))).length > all.length / 2 && (T < o.at - 0.02 || T >= o.at + o.seconds)) seek(o.at + 0.02);
  }, [plan, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps
  const nextEmpty = () => { const t = clk.get(), o = empties.find((x) => x.at > t + 0.02) || empties[0]; if (o) { seek(o.at); pick(o.id); } };
  const inspector = edits && edits.dropMany && multi.length > 1 ? <MultiEditor ids={multi} plan={plan} items={items} files={files} edits={edits} onRemove={remove} onPick={(ids) => { setMulti(ids); onSelect && onSelect(ids[0]); }} onClear={() => setMulti([])} />
    : edits && edits.drop ? <Inspector onHear={(k) => sound.start(0, { only: k })} plan={plan} items={items} files={files} selectedId={selectedId} edits={edits} mix={plan.mix} onRazor={razor} onRemove={remove} previewFrame={previewFrame} /> : null;
  return (
    <div ref={wrapRef} className="flex flex-col gap-3" data-testid="tl-editor">
      <div className="flex gap-3 items-stretch">
      {/* the viewer */}
      <div ref={fullRef} style={{ ...box, flex: "1 1 0", minWidth: 0, alignSelf: "flex-start", ...(full ? { display: "flex", flexDirection: "column", height: "100vh", borderRadius: 0 } : {}) }} className="rounded-2xl border overflow-hidden" data-testid="tl-viewer-box">
        <div className="flex justify-center items-center" style={{ background: "#050506", ...(full ? { flex: 1, minHeight: 0 } : {}) }}>
          <canvas ref={canvasRef} width={VW} height={VH} onClick={viewerClick} onDoubleClick={toggleFull} onPointerDown={onViewerDown} onPointerMove={onViewerMove} onPointerUp={onViewerUp} onPointerCancel={onViewerUp} data-testid="tl-viewer"
            title={canFrame ? "Drag to move the picture · click to play" : undefined} style={{ ...(full ? { width: "min(100vw, calc((100vh - 66px) * 16 / 9))", height: "auto" } : { width: "min(100%, calc(min(540px, 44vh) * 16 / 9))", height: "auto" }), aspectRatio: "16 / 9", display: "block", cursor: canFrame ? "move" : "pointer", touchAction: canFrame ? "none" : undefined }} />
        </div>
        <Transport clk={clk} total={total} playing={playing} onToggle={toggle} onSeek={seek} onStep={step} onEdit={nextEdit} loop={loop} setLoop={setLoop}
          onMarker={onMarkers ? addMarker : null} onHelp={() => setHelp((h) => !h)} onGrab={onGrabFrame ? () => onGrabFrame(clk.get()).then((m) => say(m)) : null} edits={edits} full={full} onFull={toggleFull} safe={safe} onSafe={() => setSafe(!safe)} />
      </div>
      {wide && <div className="relative" style={{ width: "min(40%, 460px)", flexShrink: 0 }} data-testid="tl-side"><div className="absolute inset-0 overflow-y-auto flex flex-col gap-3 pr-1">{inspector}{panel}</div></div>}
      </div>
      {saveNote && <p style={{ color: "#FF5A26" }} className="text-xs font-semibold" role="alert" data-testid="tl-not-saved">{saveNote}</p>}
      {note && <p role="status" style={{ position: "fixed", left: "50%", bottom: 28, transform: "translateX(-50%)", zIndex: 8000, maxWidth: "min(620px, 92vw)", backgroundColor: "#F5F3EE", color: "#0B0B0C", boxShadow: "0 10px 30px rgba(0,0,0,0.5)" }} className="rounded-xl px-4 py-2.5 text-sm font-semibold" data-testid="tl-note">{note}</p>}
      {help && <ShortcutCard onClose={() => setHelp(false)} />}
      {!wide && inspector}
      <Tracks plan={plan} files={files} under={under} onAddHere={edits && edits.add ? (k) => { const m = edits.add(k, clk.get()); if (m) say(m); } : null} empties={empties.length} onNextEmpty={nextEmpty} clk={clk} onSeek={seek} playing={!!playing} selectedId={selectedId} multi={multi} onSelect={pick} selFx={selFx}
        zoom={zoom} setZoom={setZoom} hidden={hidden} toggleHidden={setHidden} muted={muted} toggleMuted={setMuted}
        markers={markers} onMarkers={onMarkers} sound={sound} edits={edits} points={points} onDropFile={onDropFile} onRazor={razor} onRemove={remove} previewFrame={previewFrame} />
      {!wide && panel}
    </div>
  );
}

// something new at the playhead
function AddMenu({ onAdd }) {
  const [open, setOpen] = useState(false), ref = useOutside(open, () => setOpen(false));
  const rows = [["clip", "Source clip…", "Pick its words in the transcript, or use your own video"], ["shot", "Shot", "A photo or clip at the playhead, over the narration or a source clip"], ["lowerThird", "Name plate", "At the playhead"], ["locator", "Location", "At the playhead"], ["strip", "Headline change", "The strip's words change here"]];
  return (
    <span className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="tl-add" style={{ backgroundColor: COLORS.textPrimary, color: "#0B0B0C" }} className="rounded-lg px-3 py-1 text-xs font-bold">+ Add ▾</button>
      {open && <span style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="absolute left-0 top-full mt-1 z-50 rounded-xl border p-1.5 flex flex-col w-[290px] shadow-xl">
        {rows.map(([k, l, d]) => <button type="button" key={k} onClick={() => { setOpen(false); onAdd(k); }} data-testid={`tl-add-${k}`} className="text-left rounded-lg px-2.5 py-1.5 hover:bg-white/5 flex flex-col"><span style={{ color: COLORS.textPrimary }} className="text-[13px] font-semibold">{l}</span><span style={{ color: COLORS.textMuted }} className="text-[11px]">{d}</span></button>)}</span>}
    </span>
  );
}

function IconBtn({ label, onClick, children, on, testid, disabled }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} data-testid={testid} disabled={disabled}
      style={{ color: on ? BLUE : COLORS.textPrimary, backgroundColor: on ? "rgba(59,142,240,0.14)" : "transparent" }}
      className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-white/5 disabled:opacity-30 shrink-0">{children}</button>
  );
}
const I = {
  start: <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="5" width="2.5" height="14" /><path d="M20 5v14L8.5 12z" /></svg>,
  end: <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="17.5" y="5" width="2.5" height="14" /><path d="M4 5v14l11.5-7z" /></svg>,
  prevEdit: <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 5v14L3 12z" /><path d="M21 5v14l-9-7z" /></svg>,
  nextEdit: <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M3 5v14l9-7z" /><path d="M12 5v14l9-7z" /></svg>,
  back: <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="16" y="5" width="2.5" height="14" /><path d="M14 5v14L5 12z" /></svg>,
  fwd: <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="5.5" y="5" width="2.5" height="14" /><path d="M10 5v14l9-7z" /></svg>,
  play: <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z" /></svg>,
  pause: <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4.5" height="16" /><rect x="13.5" y="4" width="4.5" height="16" /></svg>,
  loop: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 12a7 7 0 0 1 12-5l2 2M20 12a7 7 0 0 1-12 5l-2-2" /><path d="M18 4v5h-5M6 20v-5h5" /></svg>,
  marker: <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M6 3h12v12l-6 6-6-6z" /></svg>,
  undo: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 14L4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></svg>,
  redo: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 14l5-5-5-5" /><path d="M20 9H9a5 5 0 0 0 0 10h3" /></svg>,
  eye: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>,
  eyeOff: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3.3 3.8M6.6 6.6C3.9 8.3 2 12 2 12s4 7 10 7c1.7 0 3.2-.5 4.5-1.2" /></svg>,
  speaker: <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M16 8a5 5 0 0 1 0 8" fill="none" stroke="currentColor" strokeWidth="2" /></svg>,
  muted: <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M17 9l5 6M22 9l-5 6" stroke="currentColor" strokeWidth="2" /></svg>,
  full: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>,
  shrink: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /></svg>,
  safe: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="2.5" y="4.5" width="19" height="15" rx="1" /><rect x="5.5" y="7" width="13" height="10" strokeDasharray="2 2" /></svg>,
  camera: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>,
  razor: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M8.6 7.6L20 18M8.6 16.4L20 6" /></svg>,
  trash: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>,
};
// the safe-area guides, drawn on the viewer only (never in the MP4): action safe (93%), title safe (90%),
// and the strip at the bottom that YouTube's player controls cover
function drawSafe(ctx) {
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "rgba(255,90,38,0.12)"; ctx.fillRect(0, VH * 0.88, VW, VH * 0.12);
  ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.font = "600 11px Inter, sans-serif"; ctx.fillText("YouTube player controls", 12, VH - 10);
  ctx.setLineDash([6, 5]); ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.strokeRect(VW * 0.035, VH * 0.035, VW * 0.93, VH * 0.93);
  ctx.strokeStyle = "rgba(59,142,240,0.9)"; ctx.strokeRect(VW * 0.05, VH * 0.05, VW * 0.9, VH * 0.9);
  ctx.setLineDash([]); ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath(); ctx.moveTo(VW / 2 - 10, VH / 2); ctx.lineTo(VW / 2 + 10, VH / 2); ctx.moveTo(VW / 2, VH / 2 - 10); ctx.lineTo(VW / 2, VH / 2 + 10); ctx.stroke();
  ctx.restore();
}

// a level in dB, dragged freely and saved once when let go (one undo step, not one per pixel)
function Level({ value = 0, onCommit, testid, compact, label }) {
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  const commit = () => { if (Number(v) !== Number(value)) onCommit(Number(v)); };
  const shown = v <= -40 ? "−∞" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)} dB`;
  return (
    <span className="flex items-center gap-1.5" title={label ? `${label}: ${shown}. Double-click to reset to 0 dB` : `${shown}. Double-click to reset`}>
      <input type="range" min="-40" max="12" step="1" value={v} aria-label={label || "Level"} data-testid={testid}
        onChange={(e) => setV(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} onBlur={commit} onDoubleClick={() => { setV(0); onCommit(0); }}
        onPointerDown={(e) => e.stopPropagation()} style={{ width: compact ? 64 : 120, accentColor: BLUE }} />
      <span style={{ color: COLORS.textMuted, fontVariantNumeric: "tabular-nums" }} className="text-[10.5px] w-[44px]">{shown}</span>
    </span>
  );
}

function Transport({ clk, total, playing, onToggle, onSeek, onStep, onEdit, loop, setLoop, onMarker, onHelp, onGrab, edits, full, onFull, safe, onSafe }) {
  const t = useClockValue(clk);
  return (
    <div style={{ borderColor: COLORS.border }} className="border-t flex items-center gap-1 px-3 py-2 flex-wrap">
      <span style={{ color: BLUE, fontVariantNumeric: "tabular-nums" }} className="font-mono text-[15px] font-bold w-[118px]" data-testid="tl-timecode">{timecode(t)}</span>
      <span className="flex-1" />
      <IconBtn label="Go to start (Home)" onClick={() => onSeek(0)}>{I.start}</IconBtn>
      <IconBtn label="Previous edit (↑)" onClick={() => onEdit(-1)}>{I.prevEdit}</IconBtn>
      <IconBtn label="Back one frame (←)" onClick={() => onStep(-1)}>{I.back}</IconBtn>
      <button type="button" onClick={onToggle} aria-label={playing ? "Pause (Space)" : "Play (Space)"} title={playing ? "Pause (Space)" : "Play (Space)"} data-testid="tl-play"
        style={{ backgroundColor: COLORS.textPrimary, color: "#0B0B0C" }} className="w-11 h-11 rounded-full flex items-center justify-center mx-1 shrink-0">{playing ? I.pause : I.play}</button>
      <IconBtn label="Forward one frame (→)" onClick={() => onStep(1)}>{I.fwd}</IconBtn>
      <IconBtn label="Next edit (↓)" onClick={() => onEdit(1)}>{I.nextEdit}</IconBtn>
      <IconBtn label="Go to end (End)" onClick={() => onSeek(total)}>{I.end}</IconBtn>
      <span className="flex-1" />
      {playing !== 0 && playing !== 1 && <span style={{ color: BLUE }} className="text-xs font-bold tabular-nums">{playing > 0 ? `${playing}×` : `◀ ${-playing}×`}</span>}
      <IconBtn label="Loop playback" on={loop} onClick={() => setLoop(!loop)}>{I.loop}</IconBtn>
      {onMarker && <IconBtn label="Add a marker at the playhead (M)" onClick={onMarker} testid="tl-add-marker">{I.marker}</IconBtn>}
      {edits && <IconBtn label="Undo (Ctrl/⌘ Z)" onClick={edits.undo} disabled={!edits.canUndo} testid="tl-undo">{I.undo}</IconBtn>}
      {edits && <IconBtn label="Redo (Shift Ctrl/⌘ Z)" onClick={edits.redo} disabled={!edits.canRedo} testid="tl-redo">{I.redo}</IconBtn>}
      {onGrab && <IconBtn label="Use this frame as the thumbnail photo (footage only, no graphics)" onClick={onGrab} testid="tl-grab">{I.camera}</IconBtn>}
      <IconBtn label="Safe-area guides" on={safe} onClick={onSafe} testid="tl-safe">{I.safe}</IconBtn>
      <IconBtn label={full ? "Leave full screen (F)" : "Full screen (F)"} on={full} onClick={onFull} testid="tl-full">{full ? I.shrink : I.full}</IconBtn>
      <span style={{ color: COLORS.textMuted, fontVariantNumeric: "tabular-nums" }} className="font-mono text-xs w-[92px] text-right">{timecode(total)}</span>
      <button type="button" onClick={onHelp} style={{ color: COLORS.textMuted, borderColor: COLORS.border }} className="ml-1 rounded-md border w-7 h-7 text-xs font-bold" title="Keyboard shortcuts (?)">?</button>
    </div>
  );
}

function ShortcutCard({ onClose }) {
  const rows = [["Space", "Play / pause"], ["J · K · L", "Play backward · stop · forward (press again for faster)"], ["← →", "One frame (Shift: five)"], ["↑ ↓", "Previous / next edit point"],
    ["Home · End", "Start · end"], ["M", "Marker at the playhead"], ["= −  \\", "Zoom in · out · fit"], ["Ctrl/⌘ + wheel", "Zoom around the pointer"], ["Ctrl/⌘ Z · Shift Ctrl/⌘ Z", "Undo · redo"],
    ["Double-click a block", "Playhead to its start"], ["Shift + click", "Select several blocks: change or take them out together"], ["Drag a block's edge", "Trim it (shots, animations, clips, strips)"], ["Drag a clip or a voice-over", "Change the running order"], ["Drag an animation or a sound", "Move it"],
    ["Drop a file on a track", "Photo or clip on V2, one clip on V1, music on A3, a sound on A4"], ["C", "Cut at the playhead (the selected shot or clip, else the one under the playhead)"], ["Delete / Backspace", "Take out the selected block; the edit closes up"],
    ["Click a transition, then Delete", "Go back to a plain cut"], ["F · double-click the viewer", "Full screen"]];
  return (
    <div style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="rounded-2xl border p-4 flex flex-col gap-2" data-testid="tl-shortcuts">
      <div className="flex items-center"><span style={{ color: COLORS.textPrimary }} className="text-sm font-bold flex-1">Keyboard shortcuts</span><button type="button" onClick={onClose} style={{ color: COLORS.textMuted }} className="text-xs font-semibold">Close</button></div>
      <div className="grid gap-x-6 gap-y-1.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}>
        {rows.map(([k, v]) => <div key={k} className="flex gap-3 text-[13px]"><span style={{ color: COLORS.textPrimary }} className="font-mono font-bold w-[150px] shrink-0">{k}</span><span style={{ color: COLORS.textMuted }}>{v}</span></div>)}
      </div>
    </div>
  );
}

// the sound-effect menu: add one at the playhead (hear it first), or a whoosh on every animation
function SfxMenu({ onAdd, onHear, onAuto, hasGfx }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative">
      <button type="button" onClick={() => setOpen(!open)} data-testid="tl-sfx-menu" style={{ color: COLORS.textMuted, borderColor: COLORS.border }} className="rounded-lg border px-2.5 py-1 text-xs font-semibold">+ Sound effect</button>
      {open && (
        <span style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="absolute right-0 top-full mt-1 z-40 rounded-xl border p-1.5 flex flex-col min-w-[230px] shadow-xl">
          {SFX_KINDS.map((k) => (
            <span key={k.kind} className="flex items-center gap-1">
              <button type="button" onClick={() => { onAdd(k.kind); setOpen(false); }} data-testid={`tl-sfx-add-${k.kind}`} style={{ color: COLORS.textPrimary }} className="flex-1 text-left rounded-lg px-2.5 py-1.5 text-[13px] hover:bg-white/5">{k.label} at the playhead</button>
              <button type="button" onClick={() => onHear(k.kind)} title="Hear it" style={{ color: COLORS.textMuted }} className="rounded-lg px-2 py-1.5 text-xs hover:bg-white/5">▶</button>
            </span>
          ))}
          {hasGfx && <button type="button" onClick={() => { onAuto(); setOpen(false); }} data-testid="tl-sfx-auto" style={{ color: BLUE, borderColor: COLORS.border }} className="text-left rounded-lg px-2.5 py-1.5 text-[13px] hover:bg-white/5 border-t mt-1">A whoosh as each animation comes in</button>}
          <span style={{ color: COLORS.textFaint }} className="px-2.5 py-1 text-[11px]">Or drop your own sound file onto A4.</span>
        </span>
      )}
    </span>
  );
}

// what the selected block can do: its level, the transition into it, cut, take out; the music's fades
function Inspector({ onHear, plan, items, files, selectedId, selFx, edits, mix, onRazor, onRemove, previewFrame }) {
  if (!selectedId) return null;
  const logo = (plan.stings || []).find((x) => x.id === selectedId);
  if (logo && edits.setSting) return <StingEditor g={logo} edits={edits} onRemove={onRemove} onHear={onHear} />;
  const it = items.find((x) => x.id === selectedId), sh = plan.shots.find((x) => x.id === selectedId);
  const g = plan.graphics.find((x) => x.id === selectedId), fx = (plan.sfx || []).find((x) => x.id === selectedId);
  const isMusic = selectedId === "music" && files.music;
  const strip = (plan.strips || []).find((x) => x.id === selectedId);
  if (strip && edits.setStripText) return <StripEditor plan={plan} strip={strip} edits={edits} onRemove={onRemove} />;
  if (g && PLATE_FIELDS[g.pkg] && edits.setPlate) return <PlateEditor key={g.id} g={g} edits={edits} onRemove={onRemove} />;
  if (!it && !sh && !g && !fx && !isMusic) return null;
  const name = it ? (it.type === "vo" ? `VO ${it.number}` : it.type === "open" ? "Cold open" : `Clip ${it.number}`) + (it.pieces > 1 ? `, part ${it.piece}` : "")
    : sh ? `Shot: ${sh.show || ""}` : g ? `Animation: ${gfxName(g)}` : fx ? `Sound effect: ${fx.kind === "file" ? fx.name || "file" : fx.kind}` : "Music";
  const own = fxInto(plan, selectedId);
  const canDissolve = (sh || (it && it.type !== "vo"));
  const btn = (on) => ({ style: on ? { backgroundColor: "rgba(59,142,240,0.16)", color: BLUE, borderColor: BLUE } : { color: COLORS.textMuted, borderColor: COLORS.border }, className: "rounded-lg border px-2.5 py-1 text-xs font-semibold" });
  return (
    <div style={{ backgroundColor: "#111318", borderColor: COLORS.border }} className="rounded-xl border px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="tl-inspector">
      <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-bold truncate max-w-[320px]">{name}</span>
      {(it || fx) && <span className="flex items-center gap-2"><span style={{ color: COLORS.textMuted }} className="text-xs">Level</span>
        <Level value={(mix.vol || {})[selectedId] != null ? mix.vol[selectedId] : (fx && fx.db) || 0} label="Level" testid="tl-clip-level" onCommit={(v) => edits.setVol(selectedId, v)} /></span>}
      {canDissolve && edits.setFx && (sh ? sh.at : it.at) > 0.05 && <TransitionPicker id={selectedId} own={own} edits={edits} />}
      {(sh || (it && it.type !== "vo")) && edits.setFrame && <Framing id={selectedId} fr={plan.frame[selectedId]} edits={edits} previewFrame={previewFrame} />}
      {sh && edits.setSpeed && (files[slotOf(sh, files).slot] || {}).kind === "video" && <span className="flex items-center gap-2"><span style={{ color: COLORS.textMuted }} className="text-xs">Speed</span><SpeedPick value={rateOf(plan, sh.id, sh.fileOf)} onPick={(v) => edits.setSpeed(sh.id, v)} /></span>}
      {isMusic && <span className="flex items-center gap-2"><span style={{ color: COLORS.textMuted }} className="text-xs">Fade in</span>
        <select value={mix.fadeIn} onChange={(e) => edits.setMix({ fadeIn: Number(e.target.value) })} data-testid="tl-fade-in" style={{ backgroundColor: COLORS.bg, color: COLORS.textPrimary, borderColor: COLORS.border }} className="rounded-md border px-1.5 py-0.5 text-xs">{[0, 0.5, 1, 2, 3, 5, 8].map((v) => <option key={v} value={v}>{v ? `${v}s` : "none"}</option>)}</select>
        <span style={{ color: COLORS.textMuted }} className="text-xs">Fade out</span>
        <select value={mix.fadeOut} onChange={(e) => edits.setMix({ fadeOut: Number(e.target.value) })} data-testid="tl-fade-out" style={{ backgroundColor: COLORS.bg, color: COLORS.textPrimary, borderColor: COLORS.border }} className="rounded-md border px-1.5 py-0.5 text-xs">{[0, 1, 2, 3, 5, 8, 12].map((v) => <option key={v} value={v}>{v ? `${v}s` : "none"}</option>)}</select></span>}
      <span className="flex-1" />
      {it && it.type !== "open" && edits.move && <span className="flex items-center gap-1.5"><button type="button" disabled={!edits.canMove(it.id, -1)} onClick={() => edits.move(it.id, -1)} data-testid="tl-earlier" title="Play this block before the one in front of it" {...btn(false)} className="rounded-lg border px-2.5 py-1 text-xs font-semibold disabled:opacity-35">← Earlier</button>
        <button type="button" disabled={!edits.canMove(it.id, 1)} onClick={() => edits.move(it.id, 1)} data-testid="tl-later" title="Play this block after the one behind it" {...btn(false)} className="rounded-lg border px-2.5 py-1 text-xs font-semibold disabled:opacity-35">Later →</button></span>}
      {(sh || (it && it.type !== "vo")) && <button type="button" onClick={onRazor} {...btn(false)} title="Cut at the playhead (C)" data-testid="tl-razor"><span className="inline-flex items-center gap-1.5">{I.razor} Cut at playhead</span></button>}
      {!isMusic && <button type="button" onClick={onRemove} {...btn(false)} title="Take it out (Delete)" data-testid="tl-delete"><span className="inline-flex items-center gap-1.5">{I.trash} Take out</span></button>}
    </div>
  );
}

// what a transition's or logo's own sound is called on A4
const soundName = (k) => { const b = String(k).split("-")[0], d = [...FX_KINDS, ...STINGS].find((y) => y.kind === b); return d ? `${d.label} sound` : k; };
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
function SpeedPick({ value, onPick }) {
  return <select value={value == null ? "" : value} onChange={(e) => onPick(Number(e.target.value))} aria-label="Speed" data-testid="tl-speed" style={{ backgroundColor: COLORS.bg, color: COLORS.textPrimary, borderColor: COLORS.border }} className="rounded-md border px-1.5 py-1 text-xs">
    {value == null && <option value="" disabled>Set…</option>}{SPEEDS.map((v) => <option key={v} value={v}>{v === 1 ? "Normal" : `${v}×${v < 1 ? " slower" : " faster"}`}</option>)}</select>;
}
// SEVERAL BLOCKS SELECTED: take them out, move them, set one thing on all of them, or give them the first one's look
function MultiEditor({ ids, plan, items, files, edits, onRemove, onPick, onClear }) {
  const [open, setOpen] = useState(false), ref = useOutside(open, () => setOpen(false));
  const shots = plan.shots.filter((x) => ids.includes(x.id)), clips = items.filter((x) => ids.includes(x.id) && x.type !== "vo"), vos = items.filter((x) => ids.includes(x.id) && x.type === "vo"), fxs = (plan.sfx || []).filter((x) => ids.includes(x.id));
  const pics = [...shots, ...clips], sounds = [...clips, ...vos, ...fxs], movers = [...clips, ...vos].filter((x) => x.type !== "open");
  const isVideo = (sh) => (files[slotOf(sh, files).slot] || {}).kind === "video", vids = shots.filter(isVideo);
  // the first one picked is the one whose look the others can take
  const lead = pics.find((x) => x.id === ids[0]) || null, others = lead ? pics.filter((x) => x.id !== lead.id) : [];
  const nameOf = (o) => (o.type === "open" ? "the cold open" : o.type === "clip" ? `clip ${o.number}` : `"${String(o.show || "the first shot").slice(0, 28)}"`);
  const btn = { style: { color: COLORS.textMuted, borderColor: COLORS.border }, className: "rounded-lg border px-2.5 py-1 text-xs font-semibold" };
  const into = (v) => { const go = pics.filter((x) => x.at > 0.05).map((x) => x.id); if (go.length) edits.setMany(go, "fx", v); };
  const track = shots.length === ids.length ? plan.shots : clips.length === ids.length ? items.filter((x) => x.type !== "vo") : vos.length === ids.length ? items.filter((x) => x.type === "vo") : null;
  const row = (l, el) => <span className="flex items-center gap-2"><span style={{ color: COLORS.textMuted }} className="text-xs">{l}</span>{el}</span>;
  return (
    <div style={{ backgroundColor: "#111318", borderColor: BLUE }} className="rounded-xl border px-3 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="tl-multi">
      <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-bold">{ids.length} blocks selected</span>
      {track && track.length > ids.length && <button type="button" onClick={() => onPick([...ids, ...track.map((x) => x.id).filter((x) => !ids.includes(x))])} data-testid="tl-multi-track" {...btn}>Select all {track.length} on this track</button>}
      {pics.length > 0 && <span className="relative" ref={ref}>{row("Transition into each", <button type="button" onClick={() => setOpen(!open)} data-testid="tl-multi-fx" {...btn}>Set… ▾</button>)}
        {open && <span style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="absolute left-0 top-full mt-1 z-50 rounded-xl border p-2 shadow-xl"><FxGrid value="" onPick={(k) => { into(k); setOpen(false); }} /></span>}</span>}
      {vids.length > 0 && row("Speed", <SpeedPick value={vids.every((x) => rateOf(plan, x.id, x.fileOf) === rateOf(plan, vids[0].id, vids[0].fileOf)) ? rateOf(plan, vids[0].id, vids[0].fileOf) : null} onPick={(v) => edits.setMany(vids.map((x) => x.id), "speed", v)} />)}
      {sounds.length > 0 && row("Level", <Level value={0} label="Level for all of them" testid="tl-multi-level" onCommit={(v) => edits.setMany(sounds.map((x) => x.id), "vol", v)} />)}
      {lead && others.length > 0 && row(`Same as ${nameOf(lead)}:`, <span className="flex gap-1.5">
        <button type="button" data-testid="tl-same-frame" onClick={() => edits.setMany(others.map((x) => x.id), "frame", plan.frame[lead.id] || null)} {...btn}>Framing</button>
        <button type="button" data-testid="tl-same-fx" onClick={() => { const f = fxInto(plan, lead.id), go = others.filter((x) => x.at > 0.05).map((x) => x.id); if (go.length) edits.setMany(go, "fx", f ? { k: f.kind, s: Math.round(f.seconds * 100) / 100, q: !f.sound } : "cut"); }} {...btn}>Transition</button></span>)}
      <span className="flex-1" />
      {movers.length > 0 && movers.length === ids.length && <span className="flex gap-1.5"><button type="button" onClick={() => edits.moveMany(ids, -1)} data-testid="tl-multi-earlier" {...btn}>← Earlier</button><button type="button" onClick={() => edits.moveMany(ids, 1)} data-testid="tl-multi-later" {...btn}>Later →</button></span>}
      <button type="button" onClick={onRemove} data-testid="tl-multi-delete" {...btn}><span className="inline-flex items-center gap-1.5">{I.trash} Take out all {ids.length}</span></button>
      <button type="button" onClick={onClear} style={{ color: COLORS.textMuted }} className="text-xs underline">Clear</button>
    </div>
  );
}
// a small moving picture of a transition: two plain cards, one replacing the other
function FxPreview({ kind, w = 72, h = 40, play = true }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return undefined;
    const c = cv.getContext("2d"), k0 = [...FX_KINDS, ...STINGS].find((k) => k.kind === kind) || { seconds: 0.5 }, secs = k0.seconds, slow = k0.lead != null ? 1 : 1.6; let raf = 0; const t0 = performance.now();
    const card = (bg, fg) => { const v = Object.assign(document.createElement("canvas"), { width: 480, height: 270 }), x = v.getContext("2d"); x.scale(0.25, 0.25); x.fillStyle = bg; x.fillRect(0, 0, 1920, 1080); x.fillStyle = fg; x.beginPath(); x.arc(960, 430, 190, 0, 7); x.fill(); x.beginPath(); x.ellipse(960, 1100, 430, 430, 0, 0, 7); x.fill(); return v; };
    const A = card("#2B3A55", "#8FA6CC"), B = card("#3C4A3A", "#BFD0A8"), rest = k0.lead != null ? 0.6 : kind === "dissolve" ? 0.5 : kind === "print" ? 0.4 : 0.42;
    const draw = (now) => {
      const cyc = secs * slow + 1.1, t = ((now - t0) / 1000) % cyc, p = Math.max(0, Math.min(1, (t - 0.35) / (secs * slow)));
      c.clearRect(0, 0, w * 2, h * 2); drawTransition(c, kind, play ? p : rest, w * 2, h * 2, A, B, { n: 5, words: k0.words, desk: "News Desk" });
      if (play) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw); let on = true; if (!play) shortFontsReady().then(() => { if (on) draw(performance.now()); });
    return () => { on = false; cancelAnimationFrame(raf); };
  }, [kind, play]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} width={w * 2} height={h * 2} style={{ width: w, height: h, borderRadius: 5, display: "block" }} aria-hidden="true" />;
}
// the grid of transitions, each playing while the pointer is on it
function FxGrid({ value, onPick, cut = true }) {
  const [over, setOver] = useState("");
  const cell = (k, label, on) => (
    <button type="button" key={k} onClick={() => onPick(k)} onPointerEnter={() => setOver(k)} onPointerLeave={() => setOver("")} aria-pressed={on} data-testid={`tl-fx-${k}`}
      style={{ borderColor: on ? BLUE : "transparent", backgroundColor: on ? "rgba(59,142,240,0.16)" : "transparent", color: on ? "#7DB6F7" : COLORS.textPrimary }} className="rounded-lg border p-1.5 flex flex-col gap-1 items-center text-[11px] font-semibold hover:bg-white/5">
      {k === "cut" ? <span style={{ width: 72, height: 40, borderRadius: 5, background: "linear-gradient(90deg,#2B3A55 50%,#3C4A3A 50%)", display: "block" }} /> : <FxPreview kind={k} play={over === k} />}{label}</button>
  );
  return <span className="grid gap-1" style={{ gridTemplateColumns: "repeat(4, auto)" }}>{cut && cell("cut", "Cut", !value)}{FX_KINDS.map((k) => cell(k.kind, k.label, value === k.kind))}</span>;
}
// closes a popover when the pointer goes down anywhere else
function useOutside(open, close) {
  const ref = useRef(null);
  useEffect(() => { if (!open) return undefined; const f = (e) => { if (ref.current && !ref.current.contains(e.target)) close(); }; window.addEventListener("pointerdown", f); return () => window.removeEventListener("pointerdown", f); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}
// the transition into the selected shot or clip: which one, how long, with its sound or not
function TransitionPicker({ id, own, edits }) {
  const [open, setOpen] = useState(false), ref = useOutside(open, () => setOpen(false));
  const d = own && FX_KINDS.find((k) => k.kind === own.kind);
  const btn = { color: COLORS.textPrimary, borderColor: COLORS.border };
  return (
    <span className="relative flex items-center gap-1.5" ref={ref}>
      <span style={{ color: COLORS.textMuted }} className="text-xs">Into it</span>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} style={btn} className="rounded-lg border px-2.5 py-1 text-xs font-semibold" data-testid="tl-fx-open">{d ? d.label : "Cut"} ▾</button>
      {own && <select value={own.seconds.toFixed(1)} onChange={(e) => edits.setFxPart(id, { s: Number(e.target.value) })} aria-label="Transition length" data-testid="tl-fx-length" style={{ ...btn, backgroundColor: COLORS.bg }} className="rounded-md border px-1.5 py-0.5 text-xs">
        {[...new Set([0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1, 1.2, 1.5, 2, Number(own.seconds.toFixed(1))])].sort((a, b) => a - b).map((v) => <option key={v} value={v.toFixed(1)}>{v.toFixed(1)}s</option>)}</select>}
      {own && <button type="button" onClick={() => edits.setFxPart(id, { q: !!own.sound })} aria-pressed={!!own.sound} data-testid="tl-fx-sound" style={own.sound ? { backgroundColor: "rgba(59,142,240,0.16)", color: "#7DB6F7", borderColor: BLUE } : { color: COLORS.textMuted, borderColor: COLORS.border }} className="rounded-lg border px-2.5 py-1 text-xs font-semibold">{own.sound ? "Sound on" : "Sound off"}</button>}
      {open && <span style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="absolute left-0 top-full mt-1 z-50 rounded-xl border p-2 shadow-xl"><FxGrid value={own ? own.kind : ""} onPick={(k) => { edits.setFx(id, k); setOpen(false); }} /></span>}
    </span>
  );
}
// THE LOGOS: pick one and it goes in at the cut nearest the playhead (the sign-off at the end), with its own time
function LogoMenu({ plan, items, edits, now, onSelect, onHear }) {
  const [open, setOpen] = useState(false), [over, setOver] = useState(""), ref = useOutside(open, () => setOpen(false));
  const put = (k) => {
    setOpen(false);
    if (k === "close") { edits.setSting("end", { k }); onSelect("sting:end"); return; }
    const T = now(), it = items.reduce((m, x) => (!m || Math.abs(x.at - T) < Math.abs(m.at - T) ? x : m), null); if (!it) return;
    edits.setSting(it.id, { k, w: undefined }); onSelect(`sting:${it.id}`);
  };
  return (
    <span className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="tl-logos" style={{ color: COLORS.textMuted, borderColor: COLORS.border }} className="rounded-lg border px-2.5 py-1 text-xs font-semibold">Logos ▾</button>
      {open && (
        <span style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="absolute right-0 top-full mt-1 z-50 rounded-xl border p-3 shadow-xl flex flex-col gap-1 w-[340px]">
          {STINGS.map((k) => (
            <span key={k.kind} className="flex items-center gap-1" onPointerEnter={() => setOver(k.kind)} onPointerLeave={() => setOver("")}>
              <button type="button" onClick={() => put(k.kind)} data-testid={`tl-logo-${k.kind}`} className="flex-1 flex items-center gap-3 text-left rounded-lg p-1.5 hover:bg-white/5">
                <FxPreview kind={k.kind} play={over === k.kind} />
                <span className="min-w-0"><span style={{ color: COLORS.textPrimary }} className="block text-[13px] font-semibold">{k.label} <span style={{ color: COLORS.textMuted }} className="text-[11px] font-medium">{k.seconds}s</span></span><span style={{ color: COLORS.textMuted }} className="block text-[11.5px]">{k.use}</span></span>
              </button>
              <button type="button" onClick={() => onHear(k.kind)} aria-label={`Hear ${k.label}`} title="Hear it" style={{ color: COLORS.textMuted }} className="rounded-lg px-2 py-1.5 text-xs hover:bg-white/5">▶</button>
            </span>
          ))}
          <span style={{ color: COLORS.textMuted }} className="text-[11.5px] px-1.5 pt-1">Goes in at the cut nearest the playhead, in its own time, so nobody is talked over.</span>
          <button type="button" onClick={() => { edits.houseSet(); setOpen(false); }} data-testid="tl-house-set" style={{ color: "#7DB6F7", borderColor: COLORS.border }} className="text-left rounded-lg border px-2.5 py-2 mt-1 text-[12.5px] font-semibold hover:bg-white/5">Use the house set: Press on source clips, Opener after the cold open, Sign-off at the end</button>
        </span>
      )}
    </span>
  );
}
// the selected logo: which one, its words, its sound
function StingEditor({ g, edits, onRemove, onHear }) {
  const d = STINGS.find((k) => k.kind === g.kind) || {}, key = g.id.slice(6), [w, setW] = useState(g.words);
  useEffect(() => { setW(g.words); }, [g.id, g.kind, g.words]);
  const btn = { color: COLORS.textMuted, borderColor: COLORS.border }, field = { backgroundColor: COLORS.bg, color: COLORS.textPrimary, borderColor: COLORS.border };
  const save = (v) => { const x = String(v || "").trim(); if (!x) { setW(g.words); return; } if (x !== g.words) edits.setSting(key, { w: x.slice(0, 24) }); };
  return (
    <div style={{ backgroundColor: "#111318", borderColor: COLORS.border }} className="rounded-xl border px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="tl-inspector">
      <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-bold">Logo</span>
      {g.kind === "close" ? <span style={{ color: COLORS.textPrimary }} className="text-xs">Sign-off</span>
        : <select value={g.kind} onChange={(e) => edits.setSting(key, { k: e.target.value, w: undefined })} aria-label="Which logo" data-testid="tl-sting-kind" style={field} className="rounded-md border px-1.5 py-1 text-xs">{STINGS.filter((k) => k.kind !== "close").map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}</select>}
      {d.words && <span className="flex items-center gap-1.5"><input value={w} maxLength={24} onChange={(e) => setW(e.target.value)} onBlur={() => save(w)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); }} aria-label="Its words" data-testid="tl-sting-words" style={field} className="rounded-md border px-2 py-1 text-xs w-[150px]" />
        {d.suggest.map((x) => <button type="button" key={x} onClick={() => { setW(x); save(x); }} style={x === g.words ? { color: "#7DB6F7", borderColor: BLUE } : btn} className="rounded-lg border px-2 py-1 text-[11px] font-semibold">{x}</button>)}</span>}
      <button type="button" onClick={() => edits.setSting(key, { q: !!g.sound })} aria-pressed={!!g.sound} data-testid="tl-sting-sound" style={g.sound ? { backgroundColor: "rgba(59,142,240,0.16)", color: "#7DB6F7", borderColor: BLUE } : btn} className="rounded-lg border px-2.5 py-1 text-xs font-semibold">{g.sound ? "Sound on" : "Sound off"}</button>
      <button type="button" onClick={() => onHear(g.kind)} style={btn} className="rounded-lg border px-2.5 py-1 text-xs font-semibold">▶ Hear it</button>
      <span className="flex-1" />
      <button type="button" onClick={onRemove} style={btn} className="rounded-lg border px-2.5 py-1 text-xs font-semibold" data-testid="tl-delete"><span className="inline-flex items-center gap-1.5">{I.trash} Take out</span></button>
    </div>
  );
}
// one transition for the whole edit
function AllTransitions({ plan, edits }) {
  const [open, setOpen] = useState(false), ref = useOutside(open, () => setOpen(false));
  const all = plan.fx && plan.fx.all, now = all && typeof all === "object" ? all : { k: all }, d = fxKind(now.k);
  const [where, setWhere] = useState(now.on === "clips" || !all ? "clips" : "all");
  const set = (k, on) => edits.setFxAll(k && k !== "cut" ? { k, on } : null);
  return (
    <span className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="tl-fx-all" style={d ? { backgroundColor: "rgba(59,142,240,0.16)", color: "#7DB6F7", borderColor: BLUE } : { color: COLORS.textMuted, borderColor: COLORS.border }} className="rounded-lg border px-2.5 py-1 text-xs font-semibold">{d ? `${d.label} on every ${now.on === "clips" ? "clip" : "cut"} ▾` : "Transitions ▾"}</button>
      {open && (
        <span style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="absolute right-0 top-full mt-1 z-50 rounded-xl border p-3 shadow-xl flex flex-col gap-2">
          <span className="flex gap-1.5">{[["clips", "Into and out of source clips"], ["all", "Every cut"]].map(([k, l]) => <button type="button" key={k} onClick={() => { setWhere(k); if (d) set(now.k, k); }} aria-pressed={where === k} data-testid={`tl-fx-where-${k}`} style={where === k ? { backgroundColor: "rgba(59,142,240,0.16)", color: "#7DB6F7", borderColor: BLUE } : { color: COLORS.textMuted, borderColor: COLORS.border }} className="rounded-lg border px-2.5 py-1 text-xs font-semibold">{l}</button>)}</span>
          <FxGrid value={d ? d.kind : ""} onPick={(k) => { set(k, where); setOpen(false); }} />
          <span style={{ color: COLORS.textMuted }} className="text-[11px] max-w-[330px]">This replaces the ones set one by one. Afterwards, click any orange piece on the timeline to change just that one.</span>
        </span>
      )}
    </span>
  );
}

// a clip's or shot's framing: scale (drag the picture in the viewer to move it), fit the whole picture, reset
function Framing({ id, fr, edits, previewFrame }) {
  const cur = { s: 1, x: 0, y: 0, ...(fr || {}) };
  const [s, setS] = useState(cur.s);
  useEffect(() => { setS(cur.s); }, [id, cur.s]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => { if (Number(s) !== Number(cur.s)) edits.setFrame(id, { ...cur, s: Number(s) }); };
  const btn = { color: COLORS.textMuted, borderColor: COLORS.border };
  const changed = cur.s !== 1 || cur.x || cur.y;
  return (
    <span className="flex items-center gap-2" data-testid="tl-framing">
      <span style={{ color: COLORS.textMuted }} className="text-xs">Scale</span>
      <input type="range" min="50" max="300" step="1" value={Math.round(s * 100)} aria-label="Scale" data-testid="tl-scale"
        onChange={(e) => { const v = Number(e.target.value) / 100; setS(v); previewFrame(id, { ...cur, s: v }); }} onPointerUp={commit} onKeyUp={commit} onBlur={commit}
        onPointerDown={(e) => e.stopPropagation()} style={{ width: 110, accentColor: BLUE }} />
      <span style={{ color: COLORS.textMuted, fontVariantNumeric: "tabular-nums" }} className="text-[10.5px] w-[36px]">{Math.round(s * 100)}%</span>
      <button type="button" style={btn} className="rounded-lg border px-2 py-1 text-[11px] font-semibold whitespace-nowrap" title="Show the whole picture, with black around it" onClick={() => edits.setFrame(id, { s: 0.75, x: 0, y: 0 })} data-testid="tl-fit">Fit whole</button>
      {changed ? <button type="button" style={btn} className="rounded-lg border px-2 py-1 text-[11px] font-semibold" onClick={() => edits.setFrame(id, null)} data-testid="tl-frame-reset">Reset</button> : null}
      <span style={{ color: COLORS.textFaint }} className="text-[11px]">Drag the picture in the viewer to move it</span>
    </span>
  );
}

// a name plate's (or a locator's) words. An empty field leaves that part off the graphic.
function PlateEditor({ g, edits, onRemove }) {
  const f = g.fields || {}, fields = PLATE_FIELDS[g.pkg];
  const [v, setV] = useState({});
  useEffect(() => { setV(Object.fromEntries(fields.map(([k]) => [k, f[k] || ""]))); }, [g.id, JSON.stringify(f)]); // eslint-disable-line react-hooks/exhaustive-deps
  const field = { backgroundColor: COLORS.bg, color: COLORS.textPrimary, borderColor: COLORS.border };
  const btn = { color: COLORS.textMuted, borderColor: COLORS.border };
  // the first field is what the graphic is for: it can't be emptied
  const save = (k, i) => { const x = String(v[k] || "").trim(); if (x === (f[k] || "")) return; if (!x && i === 0) { setV((y) => ({ ...y, [k]: f[k] || "" })); return; } edits.setPlate(g.id, { [k]: x }); };
  return (
    <div style={{ backgroundColor: "#111318", borderColor: COLORS.border }} className="rounded-xl border px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="tl-plate-editor">
      <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-bold">{{ lowerThird: "Name plate", twoGuests: "Two name plates", locator: "Location", source: "Source line" }[g.pkg]}</span>
      {fields.map(([k, label, max], i) => (
        <label key={k} className="flex items-center gap-1.5" style={{ flex: k.startsWith("role") ? "1 1 240px" : "0 1 auto" }}>
          <span style={{ color: COLORS.textMuted }} className="text-xs whitespace-nowrap">{label}</span>
          <input value={v[k] == null ? f[k] || "" : v[k]} onChange={(e) => setV((y) => ({ ...y, [k]: e.target.value }))} maxLength={max} placeholder={i ? "none" : ""} data-testid={`tl-plate-${k}`}
            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); e.stopPropagation(); }} onBlur={() => save(k, i)}
            style={{ ...field, width: k.startsWith("role") ? "100%" : k.startsWith("name") ? 180 : 130 }} className="rounded-lg border px-2 py-1 text-[13px]" />
        </label>
      ))}
      {g.edited && <button type="button" onClick={() => edits.setPlate(g.id, null)} style={btn} className="rounded-lg border px-2 py-1 text-[11px] font-semibold" data-testid="tl-plate-reset">Back to Clip Studio's words</button>}
      <button type="button" onClick={onRemove} style={btn} className="rounded-lg border px-2.5 py-1 text-xs font-semibold" title="Take it out (Delete)" data-testid="tl-delete"><span className="inline-flex items-center gap-1.5">{I.trash} Take out</span></button>
    </div>
  );
}

// a headline strip's words (this strip), and the topic and place every strip carries
function StripEditor({ plan, strip, edits, onRemove }) {
  const f = strip.fields || {}, first = (plan.strips || [])[0] || strip, f0 = first.fields || {};
  const [head, setHead] = useState(f.headline || ""), [topic, setTopic] = useState(f0.topic || ""), [place, setPlace] = useState(f0.place || ""), [src, setSrc] = useState(plan.credit || "");
  useEffect(() => { setHead(f.headline || ""); setTopic(f0.topic || ""); setPlace(f0.place || ""); setSrc(plan.credit || ""); }, [strip.id, f.headline, f0.topic, f0.place, plan.credit]); // eslint-disable-line react-hooks/exhaustive-deps
  const field = { backgroundColor: COLORS.bg, color: COLORS.textPrimary, borderColor: COLORS.border };
  const keyDone = (e) => { if (e.key === "Enter") e.currentTarget.blur(); e.stopPropagation(); };
  const n = (plan.strips || []).indexOf(strip) + 1;
  return (
    <div style={{ backgroundColor: "#111318", borderColor: COLORS.border }} className="rounded-xl border px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="tl-strip-editor">
      <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-bold">Headline strip {n} of {(plan.strips || []).length}</span>
      <input value={head} onChange={(e) => setHead(e.target.value)} onKeyDown={keyDone} maxLength={90} data-testid="tl-strip-headline"
        onBlur={() => { if (head.trim() && head !== (f.headline || "")) edits.setStripText(strip.key || strip.id, head.trim()); }}
        style={field} className="flex-1 min-w-[280px] rounded-lg border px-2.5 py-1.5 text-[13px]" />
      <span style={{ color: COLORS.textMuted }} className="text-[11px]">{head.length}/90</span>
      {f.edited && <button type="button" onClick={() => edits.setStripText(strip.key || strip.id, null)} style={{ color: COLORS.textMuted, borderColor: COLORS.border }} className="rounded-lg border px-2 py-1 text-[11px] font-semibold">Back to Clip Studio's words</button>}
      <span className="flex items-center gap-1.5"><span style={{ color: COLORS.textMuted }} className="text-xs">Topic</span>
        <input value={topic} onChange={(e) => setTopic(e.target.value)} onKeyDown={keyDone} maxLength={20} data-testid="tl-strip-topic" onBlur={() => { if (topic !== (f0.topic || "")) edits.setStripHead({ topic: topic.trim() }); }} style={field} className="w-[120px] rounded-lg border px-2 py-1 text-[12px]" /></span>
      <span className="flex items-center gap-1.5"><span style={{ color: COLORS.textMuted }} className="text-xs">Source credit</span>
        <input value={src} onChange={(e) => setSrc(e.target.value)} onKeyDown={keyDone} maxLength={40} placeholder="the outlet" data-testid="tl-strip-source" onBlur={() => { if (src !== (plan.credit || "")) edits.setStripHead({ source: src.trim() }); }} style={field} className="w-[170px] rounded-lg border px-2 py-1 text-[12px]" /></span>
      <span className="flex items-center gap-1.5"><span style={{ color: COLORS.textMuted }} className="text-xs">Place</span>
        <input value={place} onChange={(e) => setPlace(e.target.value)} onKeyDown={keyDone} maxLength={28} placeholder="none" data-testid="tl-strip-place" onBlur={() => { if (place !== (f0.place || "")) edits.setStripHead({ place: place.trim() }); }} style={field} className="w-[140px] rounded-lg border px-2 py-1 text-[12px]" /></span>
      {onRemove && <button type="button" onClick={onRemove} style={{ color: COLORS.textMuted, borderColor: COLORS.border }} className="rounded-lg border px-2.5 py-1 text-xs font-semibold" title="The headline before it carries on (Delete)" data-testid="tl-delete"><span className="inline-flex items-center gap-1.5">{I.trash} Take out</span></button>}
      <span style={{ color: COLORS.textFaint }} className="text-[11px] w-full">The headline is this strip's; topic, place and source credit change on every strip. The source credit shows as "SOURCE: …" on top of the strip while the outlet's footage plays; a file you credited shows as "FILE: …" there.</span>
    </div>
  );
}

// ---- the tracks ----
function Tracks({ plan, files, under, clk, onSeek, playing, selectedId, multi = [], selFx, onSelect, onAddHere, empties = 0, onNextEmpty, zoom, setZoom, hidden, toggleHidden, muted, toggleMuted, markers, onMarkers, sound, edits, points, onDropFile, onRazor, onRemove, previewFrame }) {
  const items = plan.items;
  const boxRef = useRef(null);
  const [width, setWidth] = useState(1000);
  useEffect(() => {
    const el = boxRef.current; if (!el) return undefined;
    const measure = () => setWidth(el.clientWidth || 1000);
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const total = Math.max(1, plan.total);
  const lane = Math.max(600, width - HEAD - 2) * zoom;
  const pps = lane / total;
  const x = (sec) => sec * pps;
  const tAt = (clientX) => { const el = boxRef.current; const r = el.getBoundingClientRect(); return (clientX - r.left + el.scrollLeft - HEAD) / pps; };

  // ruler ticks: at least ~22px apart, labels at least ~90px apart
  const minor = [1 / FPS, 5 / FPS, 0.5, 1, 2, 5, 10, 15, 30, 60].find((s) => s * pps >= 22) || 60;
  const major = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((s) => s * pps >= 90 && Math.abs(s / minor - Math.round(s / minor)) < 1e-6) || 300;
  const ticks = [];
  for (let k = 0, s = 0; s <= total + 1e-6 && k < 4000; k += 1, s = k * minor) ticks.push({ s, major: Math.abs(s / major - Math.round(s / major)) < 1e-6 });

  // zoom around the pointer with Ctrl/⌘ + wheel; keep the time under it where it is
  useEffect(() => {
    const el = boxRef.current; if (!el) return undefined;
    const onWheel = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const t = tAt(e.clientX), px = e.clientX - el.getBoundingClientRect().left;
      const nz = Math.max(1, Math.min(48, zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      setZoom(nz);
      requestAnimationFrame(() => { const npps = (Math.max(600, width - HEAD - 2) * nz) / total; el.scrollLeft = Math.max(0, HEAD + t * npps - px); });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  // the playhead: a blue line down every track, moved without re-rendering the blocks
  const lineRef = useRef(null), headRef = useRef(null);
  useEffect(() => clk.sub((t) => {
    const px = HEAD + x(t);
    if (lineRef.current) lineRef.current.style.transform = `translateX(${px}px)`;
    if (headRef.current) headRef.current.style.transform = `translateX(${px}px)`;
    // page along while playing, like Premiere
    const el = boxRef.current;
    const jumped = Math.abs(t - (lineRef.last == null ? t : lineRef.last)) > 0.5; lineRef.last = t;
    if ((playing || jumped) && el && (px > el.scrollLeft + el.clientWidth - 40 || px < el.scrollLeft + HEAD)) el.scrollLeft = Math.max(0, px - HEAD - 60);
  }), [clk, pps, playing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { clk.set(clk.get()); }, [pps]); // eslint-disable-line react-hooks/exhaustive-deps

  // scrubbing: press on the ruler (or empty track) and drag
  const scrub = (e) => {
    if (e.button !== 0) return;
    const el = boxRef.current;
    const move = (ev) => onSeek(tAt(ev.clientX));
    move(e);
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    el && el.focus();
  };

  // thumbnails of the files on V2, and the voice-over's waveforms on A1
  const [thumbs, setThumbs] = useState({});
  const clipThumb = (it, f) => (f ? `clip:${pictureSlot(it)}:${f.at || f.name}:${Math.round((it.sourceIn || 0) * 10)}` : "");
  useEffect(() => {
    let alive = true;
    plan.shots.forEach((sh) => {
      const sl = slotOf(sh, files).slot, f = files[sl]; if (!f || f.unreadable || thumbs[`${sl}:${f.at || f.name}:${f.inAt || 0}`]) return;
      under && under.still && under.still(sl, 160, 90).then((u) => { if (alive && u) setThumbs((m) => ({ ...m, [`${sl}:${f.at || f.name}:${f.inAt || 0}`]: u })); }).catch(() => {});
    });
    // source clips show the frame they start on
    items.filter((it) => it.type !== "vo" && it.sourceIn != null).forEach((it) => {
      const sl = pictureSlot(it), f = files[sl], k = clipThumb(it, f); if (!f || f.unreadable || thumbs[k]) return;
      under && under.still && under.still(sl, 160, 90, it.own && it.own.mode === "picture" ? (f.inAt || 0) + (it.own.off || 0) + 0.2 : it.sourceIn + 0.2).then((u) => { if (alive && u) setThumbs((m) => ({ ...m, [k]: u })); }).catch(() => {});
    });
    return () => { alive = false; };
  }, [files, under]); // eslint-disable-line react-hooks/exhaustive-deps
  const [peaks, setPeaks] = useState({});
  useEffect(() => {
    let alive = true;
    items.filter((it) => it.type === "vo" && it.audio && !it.stale).forEach((it) => {
      const k = `${it.id}:${it.audio.url || it.audio.at || ""}`; if (peaks[k]) return;
      sound.bufferFor(it).then((buf) => {
        if (!alive || !buf) return;
        const d = buf.getChannelData(0), n = 240, step = Math.max(1, Math.floor(d.length / n)), out = [];
        for (let i = 0; i < n; i += 1) { let m = 0; for (let j = i * step; j < Math.min(d.length, (i + 1) * step); j += 32) m = Math.max(m, Math.abs(d[j])); out.push(m); }
        const top = Math.max(0.05, ...out);
        setPeaks((p) => ({ ...p, [k]: out.map((v) => v / top) }));
      }).catch(() => {});
    });
    return () => { alive = false; };
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  // and the sound of each source clip on A2, to cut between words: only the clip's own stretch is read, one at a time
  const [bars, setBars] = useState({});
  const barsKey = (it) => { const f = files[soundSlot(it)]; return f && it.sourceIn != null ? `${soundSlot(it)}:${f.at || f.name}:${it.sourceIn.toFixed(2)}:${it.seconds.toFixed(2)}` : ""; };
  useEffect(() => {
    let alive = true;
    (async () => {
      const { soundBars } = await import("../lib/audioParts");
      for (const it of items.filter((q) => q.type !== "vo")) {
        const k = barsKey(it), f = files[soundSlot(it)]; if (!alive) return;
        if (!k || !f.blob || f.unreadable || bars[k]) continue;
        const b = await soundBars(f.blob, it.sourceIn, it.sourceIn + it.seconds, Math.round(Math.max(240, Math.min(2400, it.seconds * 24)))).catch(() => null);
        if (alive && b) setBars((m) => ({ ...m, [k]: b }));
      }
    })();
    return () => { alive = false; };
  }, [items, files]); // eslint-disable-line react-hooks/exhaustive-deps

  // trimming and moving (see the edits model): drag an edge or a block
  const snapList = useMemo(() => points, [points]);
  const drag = (e, spec) => {
    if (!edits || e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    const startX = e.clientX, t0 = spec.value;
    let moved = false, last = t0;
    const snapPx = 8;
    const move = (ev) => {
      const dt = (ev.clientX - startX) / pps;
      if (!moved && Math.abs(ev.clientX - startX) < 3) return;
      moved = true;
      let v = t0 + dt;
      if (!ev.shiftKey) {
        const cands = [...snapList, clk.get()].filter((p) => !spec.ignore || !spec.ignore.some((q) => Math.abs(q - p) < 1e-3));
        const near = cands.reduce((b, p) => (Math.abs(p - v) < Math.abs(b - v) ? p : b), Infinity);
        if (Math.abs(near - v) * pps < snapPx) v = near;
      }
      v = Math.max(spec.min, Math.min(spec.max, v));
      last = v; spec.preview(v);
    };
    const up = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      if (moved) spec.commit(last); else spec.preview(null);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  const [ghost, setGhost] = useState(null); // { [id]: { at, seconds } } while dragging

  const block = ({ key, at, seconds, id, title, short, sub, style, testid, thumb, wave, loud, trim, dissolve }) => {
    const g = ghost && ghost[id] ? ghost[id] : null;
    const A = g ? g.at : at, S = g ? g.seconds : seconds;
    const w = Math.max(3, x(S) - 2);
    const mode = w >= 96 ? "full" : w >= 40 ? "short" : "none";
    const active = multi.length > 1 ? multi.includes(id) : selectedId === id;
    return (
      <div key={key} style={{ position: "absolute", top: 0, bottom: 0, left: x(A) + 1, width: w, ...style, boxShadow: active ? `0 0 0 2px ${COLORS.textPrimary}` : g ? `0 0 0 2px ${BLUE}` : "none", cursor: trim && trim.move ? "grab" : "default" }}
        className="rounded-md overflow-hidden group" data-testid={testid}
        onPointerDown={trim && trim.move ? (e) => drag(e, trim.move) : undefined}>
        {thumb && <img src={thumb} alt="" draggable={false} style={{ position: "absolute", left: 0, top: 0, height: "100%", width: Math.min(w < 60 ? w : w * 0.42, 86), objectFit: "cover", opacity: 0.85 }} />}
        {wave && (
          <svg aria-hidden="true" preserveAspectRatio="none" viewBox={`0 0 ${wave.length} 100`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: loud ? 0.8 : 0.35 }}>
            <path d={wave.map((v, i) => `M${i},${50 - v * 46}V${50 + v * 46}`).join("")} stroke="currentColor" strokeWidth="0.8" />
          </svg>
        )}
        <button type="button" onClick={(e) => onSelect(id, false, e.shiftKey || e.ctrlKey || e.metaKey)} onDoubleClick={() => onSeek(A)} title={`${title} · ${clock(A)}–${clock(A + S)} (${len(S)})`}
          aria-label={`${title}, ${clock(A)} to ${clock(A + S)}`} aria-pressed={active}
          style={{ position: "absolute", inset: 0, paddingLeft: thumb ? Math.min(w < 60 ? w : w * 0.42, 86) + 6 : 8 }} className="text-left pr-2 flex flex-col justify-center hover:brightness-110">
          {mode === "full" && <React.Fragment>
            <span className="text-[12px] font-bold truncate leading-tight">{title}</span>
            {sub && <span className="text-[10.5px] font-medium truncate leading-tight opacity-75 mt-0.5" style={{ fontVariantNumeric: "tabular-nums" }}>{sub}</span>}
          </React.Fragment>}
          {mode === "short" && <span className="text-[11px] font-bold truncate">{short}</span>}
        </button>
        {dissolve && (() => {
          // the transition into this block: click it to change it, drag its right edge for its length
          const S0 = ghost && ghost[`fx:${id}`] ? ghost[`fx:${id}`].seconds : dissolve.pre, fw = Math.min(w, Math.max(12, x(S0))), on = selFx === id;
          return (
            <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: fw, backgroundColor: "#FF5A26", color: "#0B0B0C", boxShadow: on ? "inset 0 0 0 2px #fff" : "inset -1px 0 0 rgba(11,11,12,0.5)", borderRadius: 5, overflow: "hidden", zIndex: 3 }} data-testid={`${testid}-fx`} data-kind={dissolve.kind}>
              <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => onSelect(id, true)} title={`${(FX_KINDS.find((k) => k.kind === dissolve.kind) || {}).label} · ${dissolve.seconds.toFixed(1)}s. Click to change it, Delete for a plain cut`} className="absolute inset-0 text-[10.5px] font-extrabold truncate px-0.5">{fw > 44 ? (FX_KINDS.find((k) => k.kind === dissolve.kind) || {}).label : ""}</button>
              {edits && edits.setFxPart && <span onPointerDown={(e) => drag(e, { value: at + dissolve.pre, min: at + 0.1, max: at + Math.min(1, seconds / 2), preview: (v) => setGhost(v == null ? null : { [`fx:${id}`]: { at, seconds: v - at } }), commit: (v) => { setGhost(null); edits.setFxPart(id, { s: Math.round((v - at) * 60) / 30 }); } })} title="Drag for its length (it runs the same before the cut)" className="absolute right-0 top-0 bottom-0 w-[6px] cursor-ew-resize" data-testid={`${testid}-fx-trim`} />}
            </span>
          );
        })()}
        {trim && trim.left && <span onPointerDown={(e) => drag(e, trim.left)} title="Drag to trim" className="absolute left-0 top-0 bottom-0 w-[7px] cursor-ew-resize opacity-0 group-hover:opacity-100" style={{ background: "linear-gradient(90deg, rgba(255,255,255,0.7), transparent)" }} data-testid={`${testid}-trim-l`} />}
        {trim && trim.right && <span onPointerDown={(e) => drag(e, trim.right)} title="Drag to trim" className="absolute right-0 top-0 bottom-0 w-[7px] cursor-ew-resize opacity-0 group-hover:opacity-100" style={{ background: "linear-gradient(270deg, rgba(255,255,255,0.7), transparent)" }} data-testid={`${testid}-trim-r`} />}
      </div>
    );
  };

  // what each block can do when dragged (from the edits model)
  const trimFor = (kind, obj) => (edits && edits.handles ? edits.handles(kind, obj, setGhost) : null);
  const strips = plan.strips || [], morph = plan.morph || [];
  const music = files.music;
  const mix = plan.mix || { A1: 0, A2: 0, A3: 0, A4: 0, fadeIn: 1, fadeOut: 2, vol: {} };
  const tracks = [
    ...((plan.stings || []).length ? [{ code: "V7", name: "Logos", v: true, h: 36, blocks: plan.stings.map((g) => block({ key: g.id, id: g.id, at: g.at, seconds: Math.min(g.seconds, total - g.at), title: g.words || (STINGS.find((k) => k.kind === g.kind) || {}).label, short: g.words || (STINGS.find((k) => k.kind === g.kind) || {}).label,
      style: { backgroundColor: "#0B0B0C", color: "#FF8A60", border: "1px solid #FF5A26" }, testid: `tl-${g.id}` })) }] : []),
    ...(strips.length ? [{ code: "V5", name: "Headline strip", v: true, h: 40, blocks: strips.map((g, i) => block({ key: g.id, id: g.id, at: g.at, seconds: g.seconds,
      title: (g.fields && g.fields.headline) || g.title, short: `Strip ${i + 1}`, sub: `${i === 0 ? "Builds in" : "Headline changes"}${g.stripClock && g.stripClock.last ? " · wipes out" : ""} · ${len(g.seconds)}`,
      style: { backgroundColor: "#FF5A26", color: "#0B0B0C" }, testid: `tl-strip-${g.id}`, trim: trimFor("strip", g) })) }] : []),
    ...(plan.graphics.some((g) => g.overlay) ? [{ code: "V4", name: "Name plates & places", v: true, h: 40, blocks: plan.graphics.filter((g) => g.overlay).map((g) => block({ key: g.id, id: g.id, at: g.at, seconds: g.seconds,
      title: g.title ? String(g.title).replace(/^Lower thirds?( · two guests)?/, "Name plate") : gfxName(g), short: "Plate", sub: len(g.seconds), style: { backgroundColor: "#F5F3EE", color: "#0B0B0C" }, testid: `tl-ov-${g.id}`, trim: trimFor("gfx", g) })) }] : []),
    ...(morph.length ? [{ code: "V6", name: "Morphing animation", v: true, h: 40, blocks: morph.map((m) => block({ key: m.id, id: m.id, at: m.at, seconds: m.seconds,
      title: m.label || m.big || "Beat", short: m.big || "Beat", sub: `${m.layout || ""} · ${m.shape || ""}`, style: { backgroundColor: "#F5F3EE", color: "#0B0B0C" }, testid: `tl-morph-${m.id}` })) }] : []),
    ...(plan.graphics.some((g) => !g.overlay) ? [{ code: "V3", name: "Animations", v: true, h: 44, blocks: plan.graphics.filter((g) => !g.overlay).map((g) => block({ key: g.id, id: g.id, at: g.at, seconds: g.seconds,
      title: gfxName(g), short: g.pkg ? "Graphic" : "Custom", sub: len(g.seconds), style: { backgroundColor: GFX.solid, color: GFX.ink }, testid: `tl-gfx-${g.id}`, trim: trimFor("gfx", g) })) }] : []),
    { code: "V2", name: "Footage & photos", v: true, h: 48, blocks: plan.shots.map((sh) => { const sl = slotOf(sh, files).slot, f = files[sl]; return block({ key: sh.id, id: sh.id, at: sh.at, seconds: sh.seconds, dissolve: fxInto(plan, sh.id),
      title: `${sh.show}${sh.piece > 1 ? ` (part ${sh.piece})` : ""}`, short: sh.from ? "Source" : "Photo", thumb: f ? thumbs[`${sl}:${f.at || f.name}:${f.inAt || 0}`] : null,
      sub: f ? `${f.kind === "video" ? `Clip${rateOf(plan, sh.id, sh.fileOf) !== 1 ? ` · ${rateOf(plan, sh.id, sh.fileOf)}×` : ""}` : "Photo"}${f.source ? ` · ${f.source}` : " · needs its source"}` : sh.from ? "From the source" : "Empty: add a photo or clip",
      style: f ? { backgroundColor: TONE.vis.solid, color: TONE.vis.ink } : { backgroundColor: TONE.vis.soft, color: TONE.vis.text, border: `1px dashed ${TONE.vis.border}` }, testid: `tl-vis-${sh.id}`, trim: trimFor("shot", sh) }); }) },
    { code: "V1", name: files.source ? "Source video" : "Source video · drop it here", v: true, h: 48, blocks: items.filter((it) => it.type !== "vo").map((it) => block({ key: it.id, id: it.id, at: it.at, seconds: it.seconds, thumb: thumbs[clipThumb(it, files[pictureSlot(it)])] || null, dissolve: fxInto(plan, it.id),
      title: `${it.speaker || (it.type === "open" ? "Cold open" : `Clip ${it.number}`)}${it.pieces > 1 ? ` (part ${it.piece} of ${it.pieces})` : ""}`, short: it.type === "open" ? "Open" : `Clip ${it.number}`,
      sub: `${it.type === "open" ? "Cold open" : `Clip ${it.number}`} · ${len(it.seconds)}${it.own ? (files[it.own.slot] ? ` · your file${it.own.mode === "picture" ? ", source's sound" : ""}` : " · your file is missing") : it.sourceIn != null ? ` · from ${srcClock(it.sourceIn)}` : ""}${it.found === false ? " · not found" : ""}`,
      style: { backgroundColor: TONE[it.type].solid, color: TONE[it.type].ink }, testid: `tl-v1-${it.id}`, trim: trimFor("clip", it) })) },
    { code: "A1", name: "Voice-over", h: 48, blocks: items.filter((it) => it.type === "vo").map((it) => block({ key: it.id, id: it.id, at: it.at, seconds: it.seconds,
      title: `VO ${it.number}${it.label ? ` · ${it.label}` : ""}`, short: `VO ${it.number}`, wave: it.audio && !it.stale ? peaks[`${it.id}:${it.audio.url || it.audio.at || ""}`] : null,
      sub: `${it.estimated ? "~" : ""}${len(it.seconds)} · ${it.audio && !it.stale ? "audio" : "no audio yet"}`,
      style: it.estimated ? { backgroundColor: "rgba(45,212,196,0.08)", color: TONE.vo.text, border: `1px dashed ${TONE.vo.solid}` } : { backgroundColor: TONE.vo.solid, color: TONE.vo.ink }, testid: `tl-a1-${it.id}`, trim: trimFor("vo", it) })) },
    { code: "A2", name: "Source audio", h: 44, blocks: items.filter((it) => it.type !== "vo").map((it) => block({ key: `${it.id}-a`, id: it.id, at: it.at, seconds: it.seconds,
      title: it.speaker || "Source audio", short: "Audio", sub: len(it.seconds), wave: bars[barsKey(it)] || null, loud: true, style: { backgroundColor: "rgba(167,139,250,0.22)", color: TONE.clip.text }, testid: `tl-a2-${it.id}` })) },
    { code: "A3", name: files.music ? "Music" : "Music · drop it here", h: 40, blocks: music ? [block({ key: "music", id: "music", at: 0, seconds: total, title: `${music.name || "Music"} · level ${music.level == null ? 50 : music.level}`, short: "Music",
      sub: `ducks under speech · fades ${mix.fadeIn}s in, ${mix.fadeOut}s out`, style: { backgroundColor: "rgba(242,178,92,0.2)", color: "#F2B25C" }, testid: "tl-a3-music" })] : [] },
    { code: "A4", name: "Sound effects", h: 40, blocks: (plan.sfx || []).map((x) => block({ key: x.id, id: x.id, at: x.at, seconds: x.seconds, title: x.kind === "file" ? x.name || "Sound" : (SFX_KINDS.find((k) => k.kind === x.kind) || {}).label || soundName(x.kind), short: "SFX",
      sub: len(x.seconds), style: { backgroundColor: "#E879F9", color: "#2A0B2E" }, testid: `tl-a4-${x.id}`, trim: trimFor("sfx", x) })) },
  ];

  // dropping a file from the computer onto a track: the source video on V1/A2, music on A3, a photo or clip on the V2 shot under it
  const [dropOn, setDropOn] = useState(null);
  const dropSlot = (code, clientX) => {
    // once the source video is in, a file dropped on a clip replaces that clip only
    if (code === "V1" || code === "A2") {
      const t = tAt(clientX), c = items.find((it) => it.type !== "vo" && t >= it.at && t < it.at + it.seconds);
      if (files.source) return c ? `own:${c.id}` : null;
      return items.some((it) => it.type !== "vo") ? "source" : null;
    }
    if (code === "A3") return "music";
    if (code === "A4") return "sfx";
    if (code === "V2") { const t = tAt(clientX); const sh = plan.shots.find((x) => t >= x.at && t < x.at + x.seconds); return sh ? sh.id : null; }
    return null;
  };
  const rowBg = "#0E1014";
  const grid = ticks.filter((t) => t.major || minor >= 1).map((t) => <span key={t.s} aria-hidden="true" style={{ position: "absolute", top: 0, bottom: 0, left: x(t.s), width: 1, backgroundColor: t.major ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.02)" }} />);
  const z2slider = (z) => Math.log(z) / Math.log(48) * 100;
  const slider2z = (v) => Math.exp((v / 100) * Math.log(48));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        {onAddHere && <AddMenu onAdd={onAddHere} />}
        {empties > 0 && <button type="button" onClick={onNextEmpty} data-testid="tl-next-empty" style={{ color: "#93C5FD", borderColor: "#2F5687" }} className="rounded-lg border px-2.5 py-1 text-xs font-semibold" title="Go to the next shot with no photo or clip in it">Next empty shot · {empties} left</button>}
        <span style={{ color: COLORS.textMuted }} className="text-xs flex-1 min-w-[150px]">Drag a block to move it, its edges to trim, Shift-click to pick several. <b>?</b> for more</span>
        {edits && edits.setFxAll && <AllTransitions plan={plan} edits={edits} />}
        {edits && edits.setSting && <LogoMenu plan={plan} items={items} edits={edits} now={() => clk.get()} onSelect={onSelect} onHear={(k) => sound.start(0, { only: k })} />}
        {edits && edits.addSfx && <SfxMenu onAdd={(k) => edits.addSfx(k, clk.get())} onHear={(k) => sound.start(0, { only: k })} onAuto={() => edits.addSfx("auto")} hasGfx={plan.graphics.length > 0} />}
        {edits && edits.count > 0 && <button type="button" onClick={edits.reset} style={{ color: COLORS.textMuted, borderColor: COLORS.border }} className="rounded-lg border px-2.5 py-1 text-xs font-semibold" title="Put every trim and move back to how Clip Studio made it">Reset {edits.count} edit{edits.count === 1 ? "" : "s"}</button>}
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setZoom(zoom / 1.5)} style={{ color: COLORS.textMuted }} className="w-7 h-7 rounded-md text-base font-bold hover:bg-white/5" aria-label="Zoom out">−</button>
          <input type="range" min="0" max="100" step="1" value={z2slider(zoom)} onChange={(e) => setZoom(slider2z(Number(e.target.value)))} aria-label="Zoom" data-testid="tl-zoom" style={{ width: 140, accentColor: BLUE }} />
          <button type="button" onClick={() => setZoom(zoom * 1.5)} style={{ color: COLORS.textMuted }} className="w-7 h-7 rounded-md text-base font-bold hover:bg-white/5" aria-label="Zoom in">+</button>
          <button type="button" onClick={() => setZoom(1)} aria-pressed={zoom === 1} data-testid="tl-zoom-fit" style={zoom === 1 ? { backgroundColor: "#262B35", color: COLORS.textPrimary } : { color: COLORS.textMuted }} className="px-2.5 py-1 rounded-md text-xs font-bold">Fit</button>
        </div>
      </div>
      <div ref={boxRef} tabIndex={0} style={{ borderColor: COLORS.border, backgroundColor: rowBg }} className="relative rounded-2xl border overflow-x-auto outline-none focus-visible:ring-2 select-none" data-testid="tl-scroller">
        <div style={{ width: HEAD + lane }} className="relative flex flex-col">
          {/* the ruler */}
          <div style={{ borderColor: COLORS.border }} className="flex border-b relative z-30">
            <span style={{ width: HEAD, backgroundColor: rowBg, borderColor: COLORS.border, color: COLORS.textMuted }} className="sticky left-0 z-30 shrink-0 px-3 py-2 text-[11px] border-r">Time</span>
            <div className="relative h-9 cursor-col-resize" style={{ width: lane, backgroundColor: "#111318" }} onPointerDown={scrub} data-testid="tl-ruler">
              {ticks.map((t) => <span key={t.s} aria-hidden={!t.major} style={{ position: "absolute", left: x(t.s), bottom: 0, height: t.major ? 12 : 5, width: 1, backgroundColor: t.major ? "#4A5160" : "#2A2F39" }} />)}
              {ticks.filter((t) => t.major).map((t) => <span key={`l${t.s}`} style={{ position: "absolute", left: x(t.s) + 4, top: 5, color: COLORS.textMuted, fontVariantNumeric: "tabular-nums" }} className="text-[10.5px] pointer-events-none">{major < 1 ? timecode(t.s).slice(3) : clock(t.s)}</span>)}
              {markers.map((m) => (
                <button key={m.id} type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => onSeek(m.t)} title={m.note || "Marker"} data-testid="tl-marker"
                  style={{ position: "absolute", left: x(m.t) - 6, top: 0, width: 12, height: 14, background: "#F2B25C", clipPath: "polygon(0 0,100% 0,100% 60%,50% 100%,0 60%)" }} />
              ))}
            </div>
          </div>
          {tracks.map((tr) => {
            const off = tr.v ? hidden[tr.code] : muted[tr.code];
            return (
              <div key={tr.code} style={{ borderColor: "#1C2028" }} className="flex border-b last:border-b-0" data-testid={`tl-track-${tr.code}`}>
                <div style={{ width: HEAD, backgroundColor: rowBg, borderColor: COLORS.border }} className="sticky left-0 z-20 shrink-0 pl-2 pr-2 py-1.5 border-r flex items-center gap-2">
                  <button type="button" onClick={() => (tr.v ? toggleHidden(tr.code) : toggleMuted(tr.code))} aria-pressed={!off} title={tr.v ? (off ? "Show in the viewer" : "Hide in the viewer") : off ? "Unmute" : "Mute"}
                    style={{ color: off ? COLORS.textFaint : COLORS.textMuted }} className="w-6 h-6 rounded flex items-center justify-center hover:bg-white/5 shrink-0" data-testid={`tl-toggle-${tr.code}`}>
                    {tr.v ? (off ? I.eyeOff : I.eye) : off ? I.muted : I.speaker}
                  </button>
                  <span className="flex flex-col min-w-0">
                    <span style={{ color: off ? COLORS.textFaint : COLORS.textPrimary }} className="text-[12px] font-bold leading-none">{tr.code}<span style={{ color: COLORS.textMuted }} className="font-normal text-[10.5px] ml-1.5">{tr.v || !edits || !edits.setMix ? "" : tr.name.split(" · ")[0]}</span></span>
                    {tr.v || !edits || !edits.setMix ? <span style={{ color: COLORS.textMuted }} className="text-[10.5px] leading-tight truncate">{tr.name}</span>
                      : <Level compact value={mix[tr.code] || 0} label={`${tr.code} level`} testid={`tl-level-${tr.code}`} onCommit={(v) => edits.setMix({ [tr.code]: v })} />}
                  </span>
                </div>
                <div className="relative py-1.5" style={{ width: lane, opacity: off ? 0.4 : 1, outline: dropOn === tr.code ? `2px dashed ${BLUE}` : "none", outlineOffset: -3 }}
                  onPointerDown={(e) => { if (e.target === e.currentTarget || e.target.dataset.lane) scrub(e); }}
                  onDragOver={(e) => { if (!onDropFile || !dropSlot(tr.code, e.clientX)) return; e.preventDefault(); if (dropOn !== tr.code) setDropOn(tr.code); }}
                  onDragLeave={() => setDropOn(null)}
                  onDrop={(e) => { setDropOn(null); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; const slot = dropSlot(tr.code, e.clientX); if (!f || !slot || !onDropFile) return; e.preventDefault(); onDropFile(slot, f, { t: tAt(e.clientX) }); }}>
                  <div className="absolute inset-0" data-lane="1">{grid}</div>
                  <div className="relative" style={{ height: tr.h }} data-lane="1">{tr.blocks}
                    {!tr.blocks.length && (tr.code === "A3" || tr.code === "A4") && <span data-lane="1" style={{ color: COLORS.textFaint }} className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px]">{tr.code === "A3" ? "Drop a music file here" : "+ Sound effect above, or drop a sound file here"}</span>}
                  </div>
                </div>
              </div>
            );
          })}
          {/* the playhead */}
          <span ref={lineRef} aria-hidden="true" style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: 2, marginLeft: -1, backgroundColor: BLUE, zIndex: 25, pointerEvents: "none", transform: `translateX(${HEAD + x(clk.get())}px)` }} data-testid="tl-playhead" />
          <span ref={headRef} aria-hidden="true" style={{ position: "absolute", top: 18, left: -7, width: 14, height: 18, backgroundColor: BLUE, zIndex: 35, clipPath: "polygon(0 0,100% 0,100% 55%,50% 100%,0 55%)", pointerEvents: "none", transform: `translateX(${HEAD + x(clk.get())}px)` }} />
        </div>
      </div>
      {markers.length > 0 && onMarkers && (
        <div className="flex flex-col gap-1.5" data-testid="tl-markers">
          {markers.map((m) => (
            <div key={m.id} className="flex items-center gap-2">
              <button type="button" onClick={() => onSeek(m.t)} style={{ color: "#F2B25C" }} className="font-mono text-xs font-bold w-[96px] text-left">{timecode(m.t)}</button>
              <input value={m.note} onChange={(e) => onMarkers(markers.map((x) => (x.id === m.id ? { ...x, note: e.target.value } : x)))} placeholder="Note for this spot (what to fix, what goes here)"
                style={{ backgroundColor: COLORS.bg, borderColor: COLORS.border, color: COLORS.textPrimary }} className="flex-1 rounded-lg border px-2.5 min-h-[32px] text-[13px] outline-none" />
              <button type="button" onClick={() => onMarkers(markers.filter((x) => x.id !== m.id))} style={{ color: COLORS.textFaint }} className="px-2 text-lg leading-none" aria-label="Delete marker">×</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
