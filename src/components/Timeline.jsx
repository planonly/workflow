import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { COLORS } from "../lib/core";
import { clock, len, srcClock } from "../lib/voPlan";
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
const typing = (e) => { const t = e.target; return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable); };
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
  const ctxRef = useRef(null), live = useRef([]), cache = useRef(new Map());
  const ctx = () => { if (!ctxRef.current) { const C = window.AudioContext || window.webkitAudioContext; ctxRef.current = C ? new C() : null; } return ctxRef.current; };
  const decode = async (key, getBlob) => {
    if (cache.current.has(key)) return cache.current.get(key);
    const p = (async () => { const c = ctx(); const b = await getBlob(); if (!c || !b) return null; try { return await c.decodeAudioData(await b.arrayBuffer()); } catch (e) { return null; } })();
    cache.current.set(key, p);
    return p;
  };
  const voKey = (it) => `vo:${it.id}:${(it.audio && (it.audio.url || it.audio.at)) || ""}`;
  const bufferFor = (it) => decode(voKey(it), () => voiceBlob(it));
  const stop = () => { live.current.forEach((s) => { try { s.stop(); } catch (e) { /* ended */ } }); live.current = []; };
  // speech runs: the music ducks under them
  const speech = useMemo(() => items.filter((it) => (it.type === "vo" && it.audio && !it.stale) || ((it.type === "clip" || it.type === "open") && it.sourceIn != null)).map((it) => [it.at, it.at + it.seconds]).sort((a, b) => a[0] - b[0])
    .reduce((m, r) => { const l = m[m.length - 1]; if (l && r[0] <= l[1] + 0.8) l[1] = Math.max(l[1], r[1]); else m.push([...r]); return m; }, []), [items]);
  const start = async (T0, { muted = {} } = {}) => {
    stop();
    const c = ctx(); if (!c) return;
    if (c.state === "suspended") await c.resume().catch(() => {});
    const now = c.currentTime + 0.06;
    if (!muted.A1) {
      for (const it of items) {
        if (it.type !== "vo" || !it.audio || it.stale || it.at + it.seconds <= T0) continue;
        const buf = await bufferFor(it); if (!buf) continue;
        const s = c.createBufferSource(); s.buffer = buf; s.connect(c.destination);
        const off = Math.max(0, T0 - it.at);
        if (off < buf.duration) { s.start(now + Math.max(0, it.at - T0), off); live.current.push(s); }
      }
    }
    if (!muted.A3 && files.music && files.music.blob) {
      const buf = await decode(`music:${files.music.at || files.music.name || ""}`, async () => files.music.blob);
      if (buf) {
        const base = 0.7 * ((files.music.level == null ? 50 : files.music.level) / 100), low = base * 0.35;
        const s = c.createBufferSource(); s.buffer = buf; s.loop = true;
        const g = c.createGain(); s.connect(g); g.connect(c.destination);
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
    return now;
  };
  useEffect(() => () => { stop(); if (ctxRef.current) ctxRef.current.close().catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { start, stop, bufferFor, ctx };
}

// ---- the editor ----
export default function Editor({ plan, files, under, compositorArgs, compKey = "", voiceBlob, onDropFile, selectedId, onSelect, markers = [], onMarkers, edits, title }) {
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
  useEffect(() => { if (playing === 1) play(1); }, [muted.A1, muted.A3]); // eslint-disable-line react-hooks/exhaustive-deps

  // edit points: every start and end on every track
  const points = useMemo(() => {
    const s = new Set([0, total]);
    const add = (a, b) => { s.add(Math.round(a * 1000) / 1000); s.add(Math.round((a + b) * 1000) / 1000); };
    items.forEach((x) => add(x.at, x.seconds)); plan.shots.forEach((x) => add(x.at, x.seconds)); plan.graphics.forEach((x) => add(x.at, x.seconds));
    (plan.strips || []).forEach((x) => add(x.at, x.seconds)); (plan.morph || []).forEach((x) => add(x.at, x.seconds));
    return [...s].filter((x) => x >= 0 && x <= total).sort((a, b) => a - b);
  }, [plan, items, total]);
  const nextEdit = (dir) => { const t = clk.get(); const p = dir > 0 ? points.find((x) => x > t + 0.02) : [...points].reverse().find((x) => x < t - 0.02); if (p != null) seek(p); };
  const step = (frames) => seek(Math.round((clk.get() + frames / FPS) * FPS) / FPS);
  const addMarker = () => { if (!onMarkers) return; const t = Math.round(clk.get() * FPS) / FPS; if (markers.some((m) => Math.abs(m.t - t) < 0.05)) return; onMarkers([...markers, { id: Math.random().toString(36).slice(2, 9), t, note: "" }].sort((a, b) => a.t - b.t)); };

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
      };
      const f = map[k]; if (!f) return;
      e.preventDefault(); f();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const box = { backgroundColor: "#0B0C0F", borderColor: COLORS.border };
  return (
    <div className="flex flex-col gap-3" data-testid="tl-editor">
      {/* the viewer */}
      <div style={box} className="rounded-2xl border overflow-hidden">
        <div className="flex justify-center" style={{ background: "#050506" }}>
          <canvas ref={canvasRef} width={VW} height={VH} onClick={toggle} data-testid="tl-viewer" style={{ height: "min(540px, 44vh)", width: "auto", maxWidth: "100%", aspectRatio: "16 / 9", display: "block", cursor: "pointer" }} />
        </div>
        <Transport clk={clk} total={total} playing={playing} onToggle={toggle} onSeek={seek} onStep={step} onEdit={nextEdit} loop={loop} setLoop={setLoop}
          onMarker={onMarkers ? addMarker : null} onHelp={() => setHelp((h) => !h)} edits={edits} />
      </div>
      {help && <ShortcutCard onClose={() => setHelp(false)} />}
      <Tracks plan={plan} files={files} under={under} clk={clk} onSeek={seek} playing={!!playing} selectedId={selectedId} onSelect={onSelect}
        zoom={zoom} setZoom={setZoom} hidden={hidden} toggleHidden={setHidden} muted={muted} toggleMuted={setMuted}
        markers={markers} onMarkers={onMarkers} sound={sound} edits={edits} points={points} onDropFile={onDropFile} />
    </div>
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
};

function Transport({ clk, total, playing, onToggle, onSeek, onStep, onEdit, loop, setLoop, onMarker, onHelp, edits }) {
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
      <span style={{ color: COLORS.textMuted, fontVariantNumeric: "tabular-nums" }} className="font-mono text-xs w-[92px] text-right">{timecode(total)}</span>
      <button type="button" onClick={onHelp} style={{ color: COLORS.textMuted, borderColor: COLORS.border }} className="ml-1 rounded-md border w-7 h-7 text-xs font-bold" title="Keyboard shortcuts (?)">?</button>
    </div>
  );
}

function ShortcutCard({ onClose }) {
  const rows = [["Space", "Play / pause"], ["J · K · L", "Play backward · stop · forward (press again for faster)"], ["← →", "One frame (Shift: five)"], ["↑ ↓", "Previous / next edit point"],
    ["Home · End", "Start · end"], ["M", "Marker at the playhead"], ["= −  \\", "Zoom in · out · fit"], ["Ctrl/⌘ + wheel", "Zoom around the pointer"], ["Ctrl/⌘ Z · Shift Ctrl/⌘ Z", "Undo · redo"],
    ["Double-click a block", "Playhead to its start"], ["Drag a block's edge", "Trim it (shots, animations, clips, strips)"], ["Drag an animation", "Move it"]];
  return (
    <div style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="rounded-2xl border p-4 flex flex-col gap-2" data-testid="tl-shortcuts">
      <div className="flex items-center"><span style={{ color: COLORS.textPrimary }} className="text-sm font-bold flex-1">Keyboard shortcuts</span><button type="button" onClick={onClose} style={{ color: COLORS.textMuted }} className="text-xs font-semibold">Close</button></div>
      <div className="grid gap-x-6 gap-y-1.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}>
        {rows.map(([k, v]) => <div key={k} className="flex gap-3 text-[13px]"><span style={{ color: COLORS.textPrimary }} className="font-mono font-bold w-[150px] shrink-0">{k}</span><span style={{ color: COLORS.textMuted }}>{v}</span></div>)}
      </div>
    </div>
  );
}

// ---- the tracks ----
function Tracks({ plan, files, under, clk, onSeek, playing, selectedId, onSelect, zoom, setZoom, hidden, toggleHidden, muted, toggleMuted, markers, onMarkers, sound, edits, points, onDropFile }) {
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
    if (playing && el && (px > el.scrollLeft + el.clientWidth - 40 || px < el.scrollLeft + HEAD)) el.scrollLeft = Math.max(0, px - HEAD - 60);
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
  useEffect(() => {
    let alive = true;
    plan.shots.forEach((sh) => {
      const f = files[sh.id]; if (!f || f.unreadable || thumbs[`${sh.id}:${f.at || f.name}:${f.inAt || 0}`]) return;
      under && under.still && under.still(sh.id, 160, 90).then((u) => { if (alive && u) setThumbs((m) => ({ ...m, [`${sh.id}:${f.at || f.name}:${f.inAt || 0}`]: u })); }).catch(() => {});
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

  const block = ({ key, at, seconds, id, title, short, sub, style, testid, thumb, wave, trim }) => {
    const g = ghost && ghost[id] ? ghost[id] : null;
    const A = g ? g.at : at, S = g ? g.seconds : seconds;
    const w = Math.max(3, x(S) - 2);
    const mode = w >= 96 ? "full" : w >= 40 ? "short" : "none";
    const active = selectedId === id;
    return (
      <div key={key} style={{ position: "absolute", top: 0, bottom: 0, left: x(A) + 1, width: w, ...style, boxShadow: active ? `0 0 0 2px ${COLORS.textPrimary}` : g ? `0 0 0 2px ${BLUE}` : "none", cursor: trim && trim.move ? "grab" : "default" }}
        className="rounded-md overflow-hidden group" data-testid={testid}
        onPointerDown={trim && trim.move ? (e) => drag(e, trim.move) : undefined}>
        {thumb && <img src={thumb} alt="" draggable={false} style={{ position: "absolute", left: 0, top: 0, height: "100%", width: Math.min(w, 86), objectFit: "cover", opacity: 0.85 }} />}
        {wave && (
          <svg aria-hidden="true" preserveAspectRatio="none" viewBox={`0 0 ${wave.length} 100`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.35 }}>
            <path d={wave.map((v, i) => `M${i},${50 - v * 46}V${50 + v * 46}`).join("")} stroke="currentColor" strokeWidth="0.8" />
          </svg>
        )}
        <button type="button" onClick={() => onSelect(id)} onDoubleClick={() => onSeek(A)} title={`${title} · ${clock(A)}–${clock(A + S)} (${len(S)})`}
          aria-label={`${title}, ${clock(A)} to ${clock(A + S)}`} aria-pressed={active}
          style={{ position: "absolute", inset: 0, paddingLeft: thumb ? Math.min(w, 86) + 6 : 8 }} className="text-left pr-2 flex flex-col justify-center hover:brightness-110">
          {mode === "full" && <React.Fragment>
            <span className="text-[12px] font-bold truncate leading-tight">{title}</span>
            {sub && <span className="text-[10.5px] font-medium truncate leading-tight opacity-75 mt-0.5" style={{ fontVariantNumeric: "tabular-nums" }}>{sub}</span>}
          </React.Fragment>}
          {mode === "short" && <span className="text-[11px] font-bold truncate">{short}</span>}
        </button>
        {trim && trim.left && <span onPointerDown={(e) => drag(e, trim.left)} title="Drag to trim" className="absolute left-0 top-0 bottom-0 w-[7px] cursor-ew-resize opacity-0 group-hover:opacity-100" style={{ background: "linear-gradient(90deg, rgba(255,255,255,0.7), transparent)" }} data-testid={`${testid}-trim-l`} />}
        {trim && trim.right && <span onPointerDown={(e) => drag(e, trim.right)} title="Drag to trim" className="absolute right-0 top-0 bottom-0 w-[7px] cursor-ew-resize opacity-0 group-hover:opacity-100" style={{ background: "linear-gradient(270deg, rgba(255,255,255,0.7), transparent)" }} data-testid={`${testid}-trim-r`} />}
      </div>
    );
  };

  // what each block can do when dragged (from the edits model)
  const trimFor = (kind, obj) => (edits && edits.handles ? edits.handles(kind, obj, setGhost) : null);
  const strips = plan.strips || [], morph = plan.morph || [];
  const music = files.music;
  const tracks = [
    ...(strips.length ? [{ code: "V5", name: "Headline strip", v: true, h: 40, blocks: strips.map((g, i) => block({ key: g.id, id: g.id, at: g.at, seconds: g.seconds,
      title: (g.fields && g.fields.headline) || g.title, short: `Strip ${i + 1}`, sub: `${i === 0 ? "Builds in" : "Headline changes"}${g.stripClock && g.stripClock.last ? " · wipes out" : ""} · ${len(g.seconds)}`,
      style: { backgroundColor: "#FF5A26", color: "#0B0B0C" }, testid: `tl-strip-${g.id}`, trim: trimFor("strip", g) })) }] : []),
    ...(morph.length ? [{ code: "V4", name: "Morphing animation", v: true, h: 40, blocks: morph.map((m) => block({ key: m.id, id: m.id, at: m.at, seconds: m.seconds,
      title: m.label || m.big || "Beat", short: m.big || "Beat", sub: `${m.layout || ""} · ${m.shape || ""}`, style: { backgroundColor: "#F5F3EE", color: "#0B0B0C" }, testid: `tl-morph-${m.id}` })) }] : []),
    ...(plan.graphics.length ? [{ code: "V3", name: "Animations", v: true, h: 44, blocks: plan.graphics.map((g) => block({ key: g.id, id: g.id, at: g.at, seconds: g.seconds,
      title: gfxName(g), short: g.pkg ? "Graphic" : "Custom", sub: len(g.seconds), style: { backgroundColor: GFX.solid, color: GFX.ink }, testid: `tl-gfx-${g.id}`, trim: trimFor("gfx", g) })) }] : []),
    { code: "V2", name: "Footage & photos", v: true, h: 48, blocks: plan.shots.map((sh) => { const f = files[sh.id]; return block({ key: sh.id, id: sh.id, at: sh.at, seconds: sh.seconds,
      title: sh.show, short: sh.from ? "Source" : "Photo", thumb: f ? thumbs[`${sh.id}:${f.at || f.name}:${f.inAt || 0}`] : null,
      sub: f ? `${f.kind === "video" ? "Clip" : "Photo"}${f.source ? ` · ${f.source}` : " · needs its source"}` : sh.from ? "From the source" : "Empty: add a photo or clip",
      style: f ? { backgroundColor: TONE.vis.solid, color: TONE.vis.ink } : { backgroundColor: TONE.vis.soft, color: TONE.vis.text, border: `1px dashed ${TONE.vis.border}` }, testid: `tl-vis-${sh.id}`, trim: trimFor("shot", sh) }); }) },
    { code: "V1", name: files.source ? "Source video" : "Source video · drop it here", v: true, h: 48, blocks: items.filter((it) => it.type !== "vo").map((it) => block({ key: it.id, id: it.id, at: it.at, seconds: it.seconds,
      title: `${it.speaker || (it.type === "open" ? "Cold open" : `Clip ${it.number}`)}`, short: it.type === "open" ? "Open" : `Clip ${it.number}`,
      sub: `${it.type === "open" ? "Cold open" : `Clip ${it.number}`} · ${len(it.seconds)}${it.sourceIn != null ? ` · from ${srcClock(it.sourceIn)}` : ""}${it.found === false ? " · not found" : ""}`,
      style: { backgroundColor: TONE[it.type].solid, color: TONE[it.type].ink }, testid: `tl-v1-${it.id}`, trim: trimFor("clip", it) })) },
    { code: "A1", name: "Voice-over", h: 48, blocks: items.filter((it) => it.type === "vo").map((it) => block({ key: it.id, id: it.id, at: it.at, seconds: it.seconds,
      title: `VO ${it.number}${it.label ? ` · ${it.label}` : ""}`, short: `VO ${it.number}`, wave: it.audio && !it.stale ? peaks[`${it.id}:${it.audio.url || it.audio.at || ""}`] : null,
      sub: `${it.estimated ? "~" : ""}${len(it.seconds)} · ${it.audio && !it.stale ? "audio" : "no audio yet"}`,
      style: it.estimated ? { backgroundColor: "rgba(45,212,196,0.08)", color: TONE.vo.text, border: `1px dashed ${TONE.vo.solid}` } : { backgroundColor: TONE.vo.solid, color: TONE.vo.ink }, testid: `tl-a1-${it.id}` })) },
    { code: "A2", name: "Source audio", h: 36, blocks: items.filter((it) => it.type !== "vo").map((it) => block({ key: `${it.id}-a`, id: it.id, at: it.at, seconds: it.seconds,
      title: it.speaker || "Source audio", short: "Audio", sub: len(it.seconds), style: { backgroundColor: "rgba(167,139,250,0.22)", color: TONE.clip.text }, testid: `tl-a2-${it.id}` })) },
    { code: "A3", name: files.music ? "Music" : "Music · drop it here", h: 32, blocks: music ? [block({ key: "music", id: "music", at: 0, seconds: total, title: `${music.name || "Music"} · level ${music.level == null ? 50 : music.level}`, short: "Music",
      sub: "ducks under speech", style: { backgroundColor: "rgba(242,178,92,0.2)", color: "#F2B25C" }, testid: "tl-a3-music" })] : [] },
  ];

  // dropping a file from the computer onto a track: the source video on V1/A2, music on A3, a photo or clip on the V2 shot under it
  const [dropOn, setDropOn] = useState(null);
  const dropSlot = (code, clientX) => {
    if (code === "V1" || code === "A2") return items.some((it) => it.type !== "vo") ? "source" : null;
    if (code === "A3") return "music";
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
        <span style={{ color: COLORS.textMuted }} className="text-xs flex-1 min-w-[260px]">Drag the ruler to scrub. Click a block for its details, double-click to put the playhead on it. Drag edges to trim. Drop files from your computer onto V1, V2 or A3. <b>?</b> for the keys.</span>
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
          <div style={{ borderColor: COLORS.border }} className="flex border-b sticky top-0 z-30">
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
                    <span style={{ color: off ? COLORS.textFaint : COLORS.textPrimary }} className="text-[12px] font-bold leading-none">{tr.code}</span>
                    <span style={{ color: COLORS.textMuted }} className="text-[10.5px] leading-tight truncate">{tr.name}</span>
                  </span>
                </div>
                <div className="relative py-1.5" style={{ width: lane, opacity: off ? 0.4 : 1, outline: dropOn === tr.code ? `2px dashed ${BLUE}` : "none", outlineOffset: -3 }}
                  onPointerDown={(e) => { if (e.target === e.currentTarget || e.target.dataset.lane) scrub(e); }}
                  onDragOver={(e) => { if (!onDropFile || !dropSlot(tr.code, e.clientX)) return; e.preventDefault(); if (dropOn !== tr.code) setDropOn(tr.code); }}
                  onDragLeave={() => setDropOn(null)}
                  onDrop={(e) => { setDropOn(null); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; const slot = dropSlot(tr.code, e.clientX); if (!f || !slot || !onDropFile) return; e.preventDefault(); onDropFile(slot, f); }}>
                  <div className="absolute inset-0" data-lane="1">{grid}</div>
                  <div className="relative" style={{ height: tr.h }} data-lane="1">{tr.blocks}</div>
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
