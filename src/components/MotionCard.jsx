import React, { useEffect, useRef, useState } from "react";
import { COLORS } from "../lib/core";
import { clock, len } from "../lib/voPlan";
import CustomCard from "./CustomCard";

// One animation Clip Studio asked for over a line of voice-over: a live
// preview, what it shows, and a button that renders it to a video file.

export const GFX = { solid: "#FBBF24", soft: "rgba(251,191,36,0.14)", text: "#FCD34D", ink: "#2A1E00", border: "#7A5A12" };
const KIND = { map: "Map", number: "Number", bars: "Bar chart", timeline: "Timeline", card: "Fact card", scene: "Animation", custom: "Custom" };
export const gfxName = (g) => `${g.half ? "Beside the clip" : KIND[g.kind] || "Animation"}${g.title || g.label || g.kicker ? ` · ${g.title || g.label || g.kicker}` : ""}`;
const fileName = (g) => `${g.kind}-${(g.title || g.label || g.kicker || "animation").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40).toLowerCase()}`;

// Custom animations run their own code in a sandbox; everything else is drawn
// by the house engine.
export default function MotionCard(props) {
  return props.g && props.g.kind === "custom" ? <CustomCard {...props} /> : <StockCard g={props.g} />;
}

function StockCard({ g }) {
  const canvasRef = useRef(null);
  const [motion, setMotion] = useState(null);
  const [prep, setPrep] = useState(null);
  const [missing, setMissing] = useState([]);
  const [estimated, setEstimated] = useState([]);
  const [progress, setProgress] = useState(null);
  const [err, setErr] = useState("");
  const [playing, setPlaying] = useState(false);
  const abortRef = useRef(null);
  const dur = Math.max(4, Math.min(20, Math.round(g.seconds || 6)));

  // The drawing code (and map data) loads only when an animation is on screen.
  useEffect(() => {
    let live = true;
    // forget the last animation's prepared data, or a new map would be drawn with it
    setPrep(null); setErr("");
    import("../lib/motion").then(async (m) => {
      await m.brandReady();
      if (!live) return;
      setMotion(m);
      try {
        const p = await m.prepare(g);
        if (!live) return;
        setPrep({ for: g, data: p }); setMissing((p && p.missing) || []); setEstimated((p && p.estimated) || []);
      } catch (e) { if (live) setErr(e && e.message ? e.message : "Couldn't load the map."); }
    }).catch(() => live && setErr("Couldn't load the animation tools. Check your internet and reload."));
    return () => { live = false; };
  }, [g]);

  // Preview: the finished frame when idle, the whole animation when played.
  useEffect(() => {
    const cv = canvasRef.current;
    // prepared data belongs to one animation: never draw this one with another's
    const ready = prep && prep.for === g ? prep.data : null;
    if (!motion || !cv || ((g.kind === "map" || g.kind === "scene") && !ready)) return;
    const ctx = cv.getContext && cv.getContext("2d");
    if (!ctx) return;
    const scale = cv.width / motion.W;
    const draw = (t) => { ctx.setTransform(scale, 0, 0, scale, 0, 0); motion.drawFrame(ctx, g, t, dur, ready); };
    if (!playing) { draw(dur - 0.01); return; }
    let raf, t0 = performance.now();
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      if (t >= dur + motion.HOLD) { setPlaying(false); return; }
      draw(Math.min(t, dur - 0.01)); raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [motion, prep, playing, g, dur]);

  useEffect(() => () => abortRef.current && abortRef.current.abort(), []);

  const download = async () => {
    if (!motion || progress != null) return;
    setErr(""); setProgress(0);
    const ac = new AbortController(); abortRef.current = ac;
    try {
      const { blob, ext } = await motion.renderVideo(g, dur, { onProgress: setProgress, signal: ac.signal });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `${fileName(g)}.${ext}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      if (ext !== "mp4") setErr("This browser could only make a WebM file. Chrome or Edge on a computer makes MP4.");
    } catch (e) {
      if (!e.cancelled) setErr(e.message && /browser/.test(e.message) ? e.message : "Couldn't make the video. Try again, or use Chrome on a computer.");
    }
    setProgress(null);
  };

  return (
    <div style={{ backgroundColor: COLORS.bg, borderColor: GFX.border }} className="rounded-xl border p-3 flex flex-wrap gap-3" data-testid={`gfx-${g.id}`}>
      <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Stop the preview" : "Play the preview"}
        style={{ flex: "0 0 auto" }} className="relative rounded-lg overflow-hidden w-full sm:w-[320px] aspect-video bg-black" data-testid={`gfx-preview-${g.id}`}>
        <canvas ref={canvasRef} width={640} height={360} className="w-full h-full block" />
        {!playing && (
          <span style={{ backgroundColor: "rgba(0,0,0,0.55)", color: "#fff" }} className="absolute left-2 bottom-2 rounded-full px-2.5 py-1 text-xs font-bold">▶ Preview</span>
        )}
      </button>
      <div className="flex-1 min-w-[220px] flex flex-col gap-2">
        <span style={{ color: GFX.text }} className="text-sm font-bold">{gfxName(g)}</span>
        {g.covers && <span style={{ color: "#C9CED8" }} className="text-[13px] leading-relaxed">Plays over: "{g.covers}"</span>}
        <span style={{ color: COLORS.textMuted }} className="text-xs">Sits at {clock(g.at)} on your timeline · {len(dur)} + 2s hold at the end{g.found === false ? " · line not found in the script, so it's placed at the start of the block" : ""}</span>
        {g.source && <span style={{ color: COLORS.textMuted }} className="text-xs">Figures from: {g.source}</span>}
        {estimated.length > 0 && <span style={{ color: COLORS.orange }} className="text-xs font-semibold" data-testid={`gfx-estimated-${g.id}`}>Placed from Clip Studio's estimate, not looked up: {estimated.join(", ")}. Check the pin before using it.</span>}
        {missing.length > 0 && <span style={{ color: COLORS.orange }} className="text-xs font-semibold" data-testid={`gfx-missing-${g.id}`}>Not on the map: {missing.join(", ")}. Check the name, or make this one by hand.</span>}
        <div className="flex flex-wrap items-center gap-2 mt-auto">
          <button type="button" onClick={download} disabled={!motion || progress != null || ((g.kind === "map" || g.kind === "scene") && !(prep && prep.for === g))} data-testid={`gfx-download-${g.id}`}
            style={{ backgroundColor: GFX.soft, color: GFX.text }} className="min-h-[40px] px-3.5 rounded-lg text-[13px] font-bold disabled:opacity-40">
            {progress != null ? `Making the video… ${Math.round(progress * 100)}%` : "Download MP4"}
          </button>
          {progress != null && <button type="button" onClick={() => abortRef.current && abortRef.current.abort()} style={{ color: COLORS.textMuted }} className="min-h-[40px] px-2 text-[13px] font-semibold">Cancel</button>}
        </div>
        {err && <span style={{ color: "#F08A8A" }} className="text-xs" data-testid={`gfx-error-${g.id}`}>{err}</span>}
      </div>
    </div>
  );
}
