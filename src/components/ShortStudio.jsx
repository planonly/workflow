import React, { useState, useEffect, useRef } from "react";
import { COLORS } from "../lib/core";
import { searchUrl, WHERE_LABEL } from "../lib/voPlan";
import PhotoFinder from "./PhotoFinder";
import { speakTimed, audioSeconds } from "../lib/eleven";
import { LookNote } from "./AssemblePanel";
import { SW, SH, drawShort, lineTimes, shortFontsReady, decodeVoice, loadImage } from "../lib/shortVideo";

const OR = "#FF5A26";
const SHAPE_NAME = { count: "Count", oneOf: "One of", window: "Window", timeline: "Timeline", compare: "Compare", none: "" };
const safe = (t) => String(t || "short").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

// The Explainer Desk's vertical Short, finished in the browser: the script, a voice-over in one
// press, an optional photo per line, a live preview, and one MP4 with the voice in it.
export default function ShortStudio({ short, longTitle, voice, ready }) {
  const lines = (short.lines || []).map((l) => ({ ...l, big: l.big && l.big.length ? l.big : String(l.onScreen || "").toUpperCase().split(/\s+/).reduce((rows, w) => { const last = rows[rows.length - 1]; if (last && (last + " " + w).length <= 14) rows[rows.length - 1] = last + " " + w; else rows.push(w); return rows; }, []).slice(0, 3) }));
  const [audio, setAudio] = useState(null); // { blob, url, timing, seconds }
  const [photos, setPhotos] = useState([]);
  const [busy, setBusy] = useState(""); const [err, setErr] = useState(""); const [progress, setProgress] = useState(null);
  const [playing, setPlaying] = useState(false);
  const canvasRef = useRef(null), audioRef = useRef(null), abortRef = useRef(null);
  const text = lines.map((l) => l.say).join(" ");
  const seconds = audio ? audio.seconds : Math.max(6, Math.round(text.split(/\s+/).length / 2.6));
  const spec = { title: short.headline || short.title, longTitle, lines, photos, seconds, starts: lineTimes(lines, audio && audio.timing, seconds), kicker: "EXPLAINER DESK" };
  const specRef = useRef(spec); specRef.current = spec;

  // the preview: always moving; with the voice playing it follows the voice
  useEffect(() => {
    let raf = 0; const t0 = performance.now();
    shortFontsReady();
    const tick = () => {
      const c = canvasRef.current;
      if (c) {
        const ctx = c.getContext("2d"), s = specRef.current, a = audioRef.current;
        const t = a && !a.paused ? a.currentTime : ((performance.now() - t0) / 1000) % (s.seconds + 0.6);
        ctx.save(); ctx.scale(c.width / SW, c.height / SH); drawShort(ctx, t, s); ctx.restore();
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  const makeVoice = async () => {
    if (!ready || busy) return;
    setErr(""); setBusy("Making the voice-over…");
    try {
      const { blob, timing } = await speakTimed({ key: voice.key, voiceId: voice.voiceId, modelId: voice.modelId, text, opts: voice.opts });
      const secs = (await audioSeconds(blob)) || seconds;
      if (audio && audio.url) URL.revokeObjectURL(audio.url);
      setPlaying(false);
      setAudio({ blob, url: URL.createObjectURL(blob), timing, seconds: secs });
    } catch (e) { if (!e.cancelled) setErr((e && e.message) || "Couldn't make the voice-over."); }
    setBusy("");
  };

  const addPhoto = async (i, file) => {
    if (!file) return;
    try { const img = await loadImage(file); setPhotos((p) => { const n = [...p]; n[i] = img; return n; }); }
    catch (e) { setErr("That file couldn't be read as a picture."); }
  };
  const dropPhoto = (i) => setPhotos((p) => { const n = [...p]; n[i] = null; return n; });

  const play = () => {
    const a = audioRef.current; if (!a) return;
    if (a.paused) { a.currentTime = 0; a.play(); setPlaying(true); } else { a.pause(); setPlaying(false); }
  };

  const download = async () => {
    if (!audio || progress != null) return;
    setErr(""); setProgress(0);
    const ac = new AbortController(); abortRef.current = ac;
    try {
      const { encodeVideo } = await import("../lib/motion");
      await shortFontsReady(); if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const buf = await decodeVoice(audio.blob);
      const total = Math.round((audio.seconds + 0.6) * 10) / 10;
      const s = { ...specRef.current };
      const made = await encodeVideo(total, (ctx, t) => drawShort(ctx, t, s), { width: SW, height: SH, audio: buf, onProgress: setProgress, signal: ac.signal });
      if (!made) throw new Error("This browser can't make MP4 files. Use Chrome or Edge on a computer.");
      const url = URL.createObjectURL(made.blob);
      const a = document.createElement("a"); a.href = url; a.download = `short-${safe(short.title)}.mp4`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (e) { if (!e.cancelled) setErr((e && e.message) || "Couldn't make the video."); }
    setProgress(null);
  };

  const words = text.split(/\s+/).filter(Boolean).length;
  const btn = "rounded-lg px-3 py-1.5 text-xs font-bold border";
  return (
    <div className="rounded-2xl border p-4 flex flex-col gap-3" style={{ borderColor: "rgba(255,90,38,0.45)" }} data-testid="vo-short">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p style={{ color: OR }} className="font-mono text-[10px] tracking-[0.15em] uppercase">Vertical short · 15 seconds · points to this video</p>
        <span style={{ color: words > 40 ? OR : COLORS.textMuted }} className="text-xs">{words} words{audio ? ` · ${audio.seconds.toFixed(1)} s of voice` : ""}</span>
      </div>
      {short.title && <p style={{ color: COLORS.textPrimary }} className="text-sm font-bold">{short.title}</p>}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="flex flex-col gap-2 shrink-0" style={{ width: 216 }}>
          <canvas ref={canvasRef} width={432} height={768} onClick={play} title={audio ? "Play with the voice" : ""} style={{ width: 216, height: 384, borderRadius: 10, background: "#0E0E10", cursor: audio ? "pointer" : "default" }} role="img" aria-label="Preview of the vertical Short" />
          {audio && <audio ref={audioRef} src={audio.url} onEnded={() => setPlaying(false)} />}
          <div className="flex gap-2 flex-wrap">
            <button type="button" onClick={makeVoice} disabled={!ready || !!busy} className={btn} style={{ borderColor: OR, color: OR, opacity: !ready ? 0.5 : 1 }}>{busy ? "Making…" : audio ? "Voice again" : "Make the voice-over"}</button>
            {audio && <button type="button" onClick={play} className={btn} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }}>{playing ? "Stop" : "Play"}</button>}
          </div>
          {progress != null ? (
            <div className="flex flex-col gap-1.5">
              <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "rgba(255,255,255,0.08)" }}><div style={{ width: `${Math.round(progress * 100)}%`, backgroundColor: OR, height: "100%" }} /></div>
              <div className="flex items-center justify-between"><span style={{ color: COLORS.textMuted }} className="text-xs">Making the video… {Math.round(progress * 100)}%</span>
                <button type="button" onClick={() => abortRef.current && abortRef.current.abort()} className="text-xs underline" style={{ color: COLORS.textMuted }}>Cancel</button></div>
            </div>
          ) : (
            <button type="button" onClick={download} disabled={!audio} className={btn} style={{ backgroundColor: audio ? OR : "transparent", borderColor: audio ? OR : COLORS.border, color: audio ? "#0B0B0C" : COLORS.textMuted, cursor: audio ? "pointer" : "not-allowed" }}>
              Download MP4 (with voice)
            </button>
          )}
          {!ready && <p style={{ color: COLORS.textMuted }} className="text-xs">An admin needs to set the voice in Profile → Voice-over audio.</p>}
          {!audio && ready && <p style={{ color: COLORS.textMuted }} className="text-xs">Make the voice-over first: the video is timed to it.</p>}
          {audio && progress == null && <p style={{ color: COLORS.textMuted }} className="text-xs">Click the preview to hear it with the voice. The voice and photos aren't saved: if the page reloads, make the voice-over again.</p>}
          {err && <p style={{ color: OR }} className="text-xs font-semibold">{err}</p>}
        </div>
        <div className="flex flex-col gap-3 min-w-0 flex-1">
          {lines.map((l, i) => (
            <div key={i} className="flex flex-col gap-1">
              <p style={{ color: COLORS.textPrimary }} className="text-sm leading-relaxed">{l.say}</p>
              <p style={{ color: COLORS.textMuted }} className="text-xs"><span className="font-bold">On screen:</span> {l.big.join(" / ")}{SHAPE_NAME[l.shape] ? ` · ${SHAPE_NAME[l.shape]}${l.label ? `: ${l.label}` : ""}` : ""}{l.show ? ` · Photo idea: ${l.show}` : ""}</p>
              {!photos[i] && <LookNote look={l.look} />}
              <div className="flex gap-1.5 flex-wrap items-center">
                {(l.find || []).map((f) => <a key={f.q} href={searchUrl(f)} target="_blank" rel="noopener noreferrer" style={{ backgroundColor: "rgba(255,255,255,0.06)", color: COLORS.textMuted }} className="rounded-md px-2 py-1 text-xs"><span className="font-bold">{WHERE_LABEL[f.where] || "Search"}:</span> {f.q}</a>)}
                <label className="rounded-md px-2 py-1 text-xs cursor-pointer border" style={{ borderColor: COLORS.border, color: photos[i] ? OR : COLORS.textMuted }}>
                  {photos[i] ? "Photo added · change" : "Add photo (optional)"}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => { addPhoto(i, e.target.files && e.target.files[0]); e.target.value = ""; }} />
                </label>
                <PhotoFinder finds={l.find} look={l.look} label={l.show} again={!!photos[i]} onPick={(file) => addPhoto(i, file)} />
                {photos[i] && <button type="button" onClick={() => dropPhoto(i)} className="text-xs underline" style={{ color: COLORS.textMuted }}>remove</button>}
              </div>
            </div>
          ))}
          {short.pinnedComment && <p style={{ color: COLORS.textMuted }} className="text-xs"><span className="font-bold">Pinned comment:</span> {short.pinnedComment}</p>}
          <p style={{ color: COLORS.textMuted }} className="text-xs">No photos: the Short is animation only. Add one or more and they go in the window at the top, each from its line on.</p>
        </div>
      </div>
    </div>
  );
}
