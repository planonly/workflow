import React, { useEffect, useRef, useState } from "react";
import { STYLES, styleById } from "../lib/bespoke/styles";
import { COLORS } from "../lib/core";
import { clock, len } from "../lib/voPlan";
import { GFX, gfxName } from "./MotionCard";

// A custom animation Clip Studio designed from scratch: it runs in the sandbox,
// previews here, downloads as an MP4, and can be designed again with a note.
const fileName = (g) => `${g.stripClock ? "v5" : "custom"}-${(g.title || "animation").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40).toLowerCase()}`;


// the real map a custom animation is built on (looked up once, then cached)
// and when each narrated word lands (from the voice audio once it exists)
export const mapData = (g) => withPlace(g, baseData(g));
// where the graphic sits: a headline-strip clip carries the segment's clock; graphics on a News Desk package
// play under that strip, so they leave the bottom band to it
const withPlace = (g, p) => p.then((d) => ({ ...d, ...(g && g.stripClock ? { strip: g.stripClock } : {}), ...(g && g.under ? { __under: true } : {}) }));
const baseData = (g) => {
  const cues = Array.isArray(g && g.cues) ? g.cues : [];
  // the house map template gets its own panel of geography
  if (g && g.mapPanel) return import("../lib/bespoke/geo").then(({ prepareMapPanel }) => prepareMapPanel(g.mapPanel)).then((mapPanel) => (mapPanel ? { mapPanel, cues } : { cues })).catch(() => ({ cues }));
  return (g && g.map ? import("../lib/bespoke/geo").then(({ prepareGeo }) => prepareGeo(g)).then((geo) => (geo ? { geo, cues } : { cues })).catch(() => ({ cues })) : Promise.resolve({ cues }));
};

export default function CustomCard({ g, saved, onDesign, onSave, lockStyle = false, under = null, at = null }) {
  // News Desk and Hill Desk analysis videos: the house style only
  const locked = lockStyle || !!g.styleLocked || !!g.pkg;
  const canvasRef = useRef(null);
  const runnerRef = useRef(null);
  const abortRef = useRef(null);
  const [code, setCode] = useState((saved && saved.code) || g.code || "");
  const [note, setNote] = useState((saved && saved.note) || g.designNote || "");
  const [err, setErr] = useState(code ? "" : g.designError || "");
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(null);
  const [designing, setDesigning] = useState("");
  const [ask, setAsk] = useState("");
  const [ready, setReady] = useState(false);
  // a headline-strip clip runs its whole stretch (its tail is the editor's handle); everything else 4 to 20 seconds
  const dur = g.stripClock ? Math.max(1, Math.round((g.seconds || 8) * 30) / 30) : Math.max(4, Math.min(20, Math.round(g.seconds || 8)));
  const cueKey = JSON.stringify([g.cues || [], g.stripClock || null, !!g.under]);
  const HOLD = 2; // the finished picture stays up this long after the last move, still gently moving

  useEffect(() => { const c = (saved && saved.code) || g.code || ""; if (c && c !== code) { setCode(c); setNote((saved && saved.note) || g.designNote || ""); } }, [saved, g]); // eslint-disable-line react-hooks/exhaustive-deps

  // a sandbox for the current code; the last frame shows while idle
  useEffect(() => {
    if (!code) return undefined;
    let live = true;
    setReady(false);
    mapData(g).then((data) => import("../lib/bespoke/sandbox").then(({ createRunner }) => createRunner(code, data))).then(async (r) => {
      if (!live) { r.dispose(); return; }
      runnerRef.current = r; setReady(true); setErr("");
      await paint(idleT());
    }).catch((e) => live && setErr(`This animation doesn't run: ${String((e && e.message) || e).split("\n")[0]}`));
    return () => { live = false; if (runnerRef.current) { runnerRef.current.dispose(); runnerRef.current = null; } };
  }, [code, cueKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // the editor's footage in the green: the V2 files under this graphic's stretch of the timeline
  const keyedAny = !!g.overlay || !!g.half || ["pillar", "verticalStrip", "quoteCard"].includes(g.pkg) || /pr\.window\(|kit\.press\.window\(|00B140|chroma/i.test(code || "");
  const withFootage = !!(under && at != null && keyedAny && under.has(at, at + dur));
  const paint = async (t) => {
    const r = runnerRef.current, cv = canvasRef.current;
    if (!r || !cv) return;
    const bmp = await r.frame(t, dur);
    const x = cv.getContext("2d");
    if (withFootage) { const { composite } = await import("../lib/footage"); await composite(x, cv.width, cv.height, bmp, under, at + Math.min(t, dur)); }
    else x.drawImage(bmp, 0, 0, cv.width, cv.height);
    bmp.close();
  };
  // while idle, show a moment with footage under it (once the graphic has built in), else the last frame
  const idleT = () => { if (!withFootage) return dur - 0.05; const T = under.firstFilled(at, at + dur); return T == null ? dur - 0.05 : Math.min(dur - 0.05, Math.max(1.6, T - at + 0.3)); };
  useEffect(() => { if (ready && !playing) paint(idleT()).catch(() => {}); }, [withFootage, under]); // eslint-disable-line react-hooks/exhaustive-deps

  // play: ask for frames as fast as the sandbox draws them, in real time
  useEffect(() => {
    if (!playing || !ready) return undefined;
    let stop = false;
    const t0 = performance.now();
    (async () => {
      while (!stop) {
        const t = (performance.now() - t0) / 1000;
        if (t >= dur + HOLD) break;
        try { await paint(t); } catch (e) { break; }
      }
      if (!stop) { setPlaying(false); paint(idleT()).catch(() => {}); }
    })();
    return () => { stop = true; };
  }, [playing, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => abortRef.current && abortRef.current.abort(), []);

  // A graphic with a green window gets footage keyed into it in the edit, so before downloading the editor
  // can put that footage's source and date on it (they print in the source line and the slug)
  const keyed = !g.overlay && (!!g.half || ["pillar", "verticalStrip", "quoteCard"].includes(g.pkg) || /pr\.window\(|kit\.press\.window\(/.test(code || ""));
  const [askMeta, setAskMeta] = useState(false);
  const [meta, setMeta] = useState({ source: "", date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) });
  const download = async (extra) => {
    if (!ready || progress != null) return;
    setAskMeta(false);
    setErr(""); setProgress(0);
    const ac = new AbortController(); abortRef.current = ac;
    try {
      const [{ encodeVideo }, { createRunner }] = await Promise.all([import("../lib/motion"), import("../lib/bespoke/sandbox")]);
      const data = await mapData(g);
      if (extra && extra.source) data.__source = extra.source.trim();
      if (extra && extra.date) data.__date = extra.date.trim();
      const r = await createRunner(code, data, { timeout: 15000 });
      try {
        // a frame that fails to draw repeats the last good one, so one bad moment
        // doesn't lose the whole video; the card says so afterwards
        let bad = 0, firstBad = "";
        const fx = withFootage ? await import("../lib/footage") : null;
        const made = await encodeVideo(dur + HOLD, async (ctx, t) => {
          try { const b = await r.frame(t, dur); if (fx) await fx.composite(ctx, ctx.canvas.width, ctx.canvas.height, b, under, at + Math.min(t, dur)); else ctx.drawImage(b, 0, 0); b.close(); }
          catch (e) {
            if (/took too long|Stopped|didn't start/.test((e && e.message) || "")) throw e;
            bad += 1; if (!firstBad) firstBad = `${t.toFixed(1)} s`;
          }
        }, { onProgress: setProgress, signal: ac.signal });
        if (!made) throw new Error("This browser can't make MP4 files. Use Chrome or Edge on a computer.");
        const url = URL.createObjectURL(made.blob);
        const a = document.createElement("a");
        a.href = url; a.download = `${fileName(g)}${withFootage ? "-with-footage" : ""}.mp4`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        if (bad) setErr(`Downloaded, but ${bad} frame${bad === 1 ? "" : "s"} (from ${firstBad}) failed to draw and repeat the frame before. Redesign this one to fix it.`);
      } finally { r.dispose(); }
    } catch (e) {
      if (!e.cancelled) setErr(e.message && /browser|MP4/.test(e.message) ? e.message : `Couldn't make the video${e && e.message ? ` (${String(e.message).split("\n")[0].slice(0, 120)})` : ""}. Try again, or Redesign this one.`);
    }
    setProgress(null);
  };

  // the style it's drawn in; changing it here redesigns in that style
  const [style, setStyle] = useState(locked ? "press" : g.style || STYLES[0].id);
  const redesign = async () => {
    if (!onDesign || designing) return;
    setErr(""); setDesigning("Designing…");
    try {
      const r = await onDesign({ ...g, style }, { note: ask.trim(), previous: code, dur, onStatus: setDesigning });
      setCode(r.code); setNote(r.note || ""); setAsk("");
      if (onSave) onSave(g.id, { code: r.code, note: r.note || "", at: Date.now() });
    } catch (e) {
      if (!e.cancelled) setErr((e && e.message) || "Couldn't design it this time. Try again.");
    }
    setDesigning("");
  };

  return (
    <div style={{ backgroundColor: COLORS.bg, borderColor: GFX.border }} className="rounded-xl border p-3 flex flex-wrap gap-3" data-testid={`gfx-${g.id}`}>
      <button type="button" onClick={() => ready && setPlaying((p) => !p)} aria-label={playing ? "Stop the preview" : "Play the preview"}
        style={{ flex: "0 0 auto" }} className="relative self-start rounded-lg overflow-hidden w-full sm:w-[320px] aspect-video bg-black" data-testid={`gfx-preview-${g.id}`}>
        <canvas ref={canvasRef} width={640} height={360} className="w-full h-full block" />
        {!playing && ready && <span style={{ backgroundColor: "rgba(0,0,0,0.55)", color: "#fff" }} className="absolute left-2 bottom-2 rounded-full px-2.5 py-1 text-xs font-bold">▶ Preview</span>}
        {!code && !designing && <span style={{ color: COLORS.textMuted }} className="absolute inset-0 flex items-center justify-center text-xs px-4 text-center">Not designed yet</span>}
        {designing && <span style={{ color: GFX.text }} className="absolute inset-0 flex items-center justify-center text-xs px-4 text-center">{designing}</span>}
      </button>
      <div className="flex-1 min-w-[220px] flex flex-col gap-2">
        <span style={{ color: GFX.text }} className="text-sm font-bold">{g.half ? gfxName(g) : `Custom · ${g.title || "animation"}`}</span>
        {g.covers && <span style={{ color: "#C9CED8" }} className="text-[13px] leading-relaxed">Plays over: "{g.covers}"</span>}
        {g.brief && <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">Brief: {g.brief}</span>}
        <span style={{ color: COLORS.textMuted }} className="text-xs">Sits at {clock(g.at)} on your timeline · {len(dur)} + 2s hold at the end</span>
        {Array.isArray(g.beats) && g.beats.length > 0 && (
          <ol className="flex flex-col gap-0.5 text-xs" style={{ color: COLORS.textMuted }} data-testid="custom-beats">
            {g.beats.map((b, i) => <li key={i}><span style={{ color: COLORS.textPrimary }} className="font-semibold">“{b.at}”</span> → {b.show}</li>)}
          </ol>
        )}
        {g.source && <span style={{ color: COLORS.textMuted }} className="text-xs">Facts from: {g.source}</span>}
        <span style={{ color: COLORS.textMuted }} className="text-xs" data-testid={`gfx-style-name-${g.id}`}>Style: {style === "own" ? "animator's own look" : (styleById(style) || STYLES[0]).name}</span>
        {note && <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">{note}</span>}
        <div className="flex flex-wrap items-center gap-2 mt-auto">
          {code && (
            <button type="button" onClick={() => (keyed ? setAskMeta((x) => !x) : download())} disabled={!ready || progress != null || !!designing} data-testid={`gfx-download-${g.id}`}
              style={{ backgroundColor: GFX.soft, color: GFX.text }} className="min-h-[40px] px-3.5 rounded-lg text-[13px] font-bold disabled:opacity-40">
              {progress != null ? `Making the video… ${Math.round(progress * 100)}%` : "Download MP4"}
            </button>
          )}
          {progress != null && <button type="button" onClick={() => abortRef.current && abortRef.current.abort()} style={{ color: COLORS.textMuted }} className="min-h-[40px] px-2 text-[13px] font-semibold">Cancel</button>}
        </div>
        {askMeta && progress == null && (
          <div style={{ borderColor: COLORS.border, backgroundColor: COLORS.bg }} className="rounded-xl border p-3 flex flex-col gap-2" data-testid={`gfx-meta-${g.id}`}>
            <span style={{ color: COLORS.textMuted }} className="text-xs">For the footage you'll key into the green window. Both print on the graphic; leave the source empty to keep {g.source ? `"${g.source}"` : "none"}.</span>
            <div className="flex flex-wrap gap-2">
              <label className="flex flex-col gap-1 flex-1 min-w-[180px]"><span style={{ color: COLORS.textMuted }} className="text-xs font-semibold">Source of the footage</span>
                <input value={meta.source} onChange={(e) => setMeta((m) => ({ ...m, source: e.target.value }))} placeholder="e.g. LiveNOW from FOX, @user on X" style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border, color: COLORS.textPrimary }} className="min-h-[38px] rounded-lg border px-3 text-[13px] outline-none" data-testid={`gfx-meta-source-${g.id}`} /></label>
              <label className="flex flex-col gap-1 w-[170px]"><span style={{ color: COLORS.textMuted }} className="text-xs font-semibold">Date</span>
                <input value={meta.date} onChange={(e) => setMeta((m) => ({ ...m, date: e.target.value }))} style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border, color: COLORS.textPrimary }} className="min-h-[38px] rounded-lg border px-3 text-[13px] outline-none" data-testid={`gfx-meta-date-${g.id}`} /></label>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => download(meta)} style={{ backgroundColor: GFX.soft, color: GFX.text }} className="min-h-[38px] px-3.5 rounded-lg text-[13px] font-bold" data-testid={`gfx-meta-go-${g.id}`}>Download MP4</button>
              <button type="button" onClick={() => setAskMeta(false)} style={{ color: COLORS.textMuted }} className="min-h-[38px] px-2 text-[13px] font-semibold">Cancel</button>
            </div>
          </div>
        )}
        {onDesign && (
          <div className="flex flex-wrap items-center gap-2">
            <input value={ask} onChange={(e) => setAsk(e.target.value)} disabled={!!designing} placeholder={code ? "What to change (optional), e.g. show the slick spreading south" : "Anything to steer it (optional)"} data-testid={`gfx-note-${g.id}`}
              style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border, color: COLORS.textPrimary }} className="flex-1 min-w-[180px] min-h-[40px] rounded-lg border px-3 text-[13px] outline-none" />
            {!locked && <select value={style} onChange={(e) => setStyle(e.target.value)} disabled={!!designing} aria-label="Style" data-testid={`gfx-style-${g.id}`}
              style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border, color: COLORS.textPrimary }} className="min-h-[40px] rounded-lg border px-2 text-[13px]">
              {STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              <option value="own">Animator's own look</option>
            </select>}
            <button type="button" onClick={redesign} disabled={!!designing} data-testid={`gfx-redesign-${g.id}`}
              style={{ borderColor: GFX.border, color: GFX.text }} className="min-h-[40px] px-3.5 rounded-lg border text-[13px] font-bold disabled:opacity-40">
              {designing ? "Designing…" : code ? "Redesign" : "Design it"}
            </button>
          </div>
        )}
        {under && at != null && keyedAny && (() => {
          const miss = under.missing(at, at + dur);
          return withFootage
            ? <span style={{ color: COLORS.textMuted }} className="text-xs">Showing your files from V2 in the green{miss.length ? `; ${miss.length} shot${miss.length > 1 ? "s" : ""} under it still empty (green there)` : ""}. The download includes them.</span>
            : <span style={{ color: COLORS.textMuted }} className="text-xs">The green is where footage goes: add files to the V2 block{miss.length > 1 ? "s" : ""} under it ({miss.map((m) => m.show).filter(Boolean).slice(0, 2).join("; ") || "on V2"}) and they show here.</span>;
        })()}
        {err && <span style={{ color: "#F08A8A" }} className="text-xs" data-testid={`gfx-error-${g.id}`}>{err}</span>}
      </div>
    </div>
  );
}
