import React, { useEffect, useRef, useState } from "react";
import { COLORS } from "../lib/core";
import { clock, len } from "../lib/voPlan";

// One animation Clip Studio asked for over a line of voice-over: a live
// preview, what it shows, and a button that renders it to a video file.

export const GFX = { solid: "#FBBF24", soft: "rgba(251,191,36,0.14)", text: "#FCD34D", ink: "#2A1E00", border: "#7A5A12" };
const KIND = { map: "Map", number: "Number", bars: "Bar chart", timeline: "Timeline", card: "Fact card", scene: "Animation", scene3d: "3D" };
export const gfxName = (g) => `${KIND[g.kind] || "Animation"}${g.title || g.label || g.kicker ? ` · ${g.title || g.label || g.kicker}` : ""}`;
const fileName = (g) => `${g.kind}-${(g.title || g.label || g.kicker || "animation").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40).toLowerCase()}`;

// Slots an editor can fill on a 3D animation: article screenshots for cards,
// photos for named people (shown as a cut-out head).
function assetSlots(g) {
  if (!g || g.kind !== "scene3d") return [];
  const cards = (g.props || []).map((p, i) => (p && p.type === "card" ? { slot: `card_${p.id || `p${i + 1}`}`, label: `Screenshot of the ${p.outlet || "article"}${p.outlet ? " article" : ""}` } : null)).filter(Boolean);
  const people = (g.figures || []).map((f, i) => (f && f.label && f.person !== false ? { slot: `photo_${f.id || `f${i + 1}`}`, label: `Photo of ${f.label}` } : null)).filter(Boolean);
  return [...cards, ...people];
}
const toAssets = (flat = {}) => {
  const out = { cards: {}, photos: {} };
  Object.entries(flat).forEach(([k, v]) => { if (k.startsWith("card_")) out.cards[k.slice(5)] = v; else if (k.startsWith("photo_")) out.photos[k.slice(6)] = v; });
  return out;
};

export default function MotionCard({ g, assets = {}, onAsset, looks = {}, onSaveLook }) {
  const assetKey = JSON.stringify(assets) + JSON.stringify(looks);
  const [assetMsg, setAssetMsg] = useState("");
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
    let live = true, made = null;
    import("../lib/motion").then(async (m) => {
      await m.brandReady();
      if (!live) return;
      setMotion(m);
      try {
        const p = await m.prepare(g, { ...toAssets(assets), looks });
        made = p;
        if (!live) { if (p && p.three) p.three.dispose3d(p.r); return; }
        if (!live) return;
        setPrep(p); setMissing((p && p.missing) || []); setEstimated((p && p.estimated) || []);
      } catch (e) { if (live) setErr(e && e.message ? e.message : "Couldn't load the map."); }
    }).catch(() => live && setErr("Couldn't load the animation tools. Check your internet and reload."));
    // a 3D scene holds a graphics context; give it back when this card goes
    return () => { live = false; if (made && made.three) made.three.dispose3d(made.r); };
  }, [g, assetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Preview: the finished frame when idle, the whole animation when played.
  useEffect(() => {
    const cv = canvasRef.current;
    if (!motion || !cv || ((g.kind === "map" || g.kind === "scene3d") && !prep)) return;
    const ctx = cv.getContext && cv.getContext("2d");
    if (!ctx) return;
    const scale = cv.width / motion.W;
    const draw = (t) => { ctx.setTransform(scale, 0, 0, scale, 0, 0); motion.drawFrame(ctx, g, t, dur, prep); };
    if (!playing) { draw(dur - 0.01); return; }
    let raf, t0 = performance.now();
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      if (t >= dur) { setPlaying(false); return; }
      draw(t); raf = requestAnimationFrame(tick);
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
      const { blob, ext } = await motion.renderVideo(g, dur, { onProgress: setProgress, signal: ac.signal, assets: { ...toAssets(assets), looks } });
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
        <span style={{ color: COLORS.textMuted }} className="text-xs">Sits at {clock(g.at)} on your timeline · {len(dur)}{g.found === false ? " · line not found in the script, so it's placed at the start of the block" : ""}</span>
        {g.source && <span style={{ color: COLORS.textMuted }} className="text-xs">Figures from: {g.source}</span>}
        {estimated.length > 0 && <span style={{ color: COLORS.orange }} className="text-xs font-semibold" data-testid={`gfx-estimated-${g.id}`}>Placed from Clip Studio's estimate, not looked up: {estimated.join(", ")}. Check the pin before using it.</span>}
        {missing.length > 0 && <span style={{ color: COLORS.orange }} className="text-xs font-semibold" data-testid={`gfx-missing-${g.id}`}>Not on the map: {missing.join(", ")}. Check the name, or make this one by hand.</span>}
        <div className="flex flex-wrap items-center gap-2 mt-auto">
          <button type="button" onClick={download} disabled={!motion || progress != null || (g.kind === "map" && !prep)} data-testid={`gfx-download-${g.id}`}
            style={{ backgroundColor: GFX.soft, color: GFX.text }} className="min-h-[40px] px-3.5 rounded-lg text-[13px] font-bold disabled:opacity-40">
            {progress != null ? `Making the video… ${Math.round(progress * 100)}%` : "Download MP4"}
          </button>
          {progress != null && <button type="button" onClick={() => abortRef.current && abortRef.current.abort()} style={{ color: COLORS.textMuted }} className="min-h-[40px] px-2 text-[13px] font-semibold">Cancel</button>}
        </div>
        {assetSlots(g).length > 0 && (
          <div className="flex flex-col gap-1.5" data-testid={`gfx-assets-${g.id}`}>
            {assetSlots(g).map((a) => (
              <label key={a.slot} style={{ backgroundColor: "rgba(255,255,255,0.05)", borderColor: assets[a.slot] ? GFX.border : "rgba(255,255,255,0.12)" }}
                className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 cursor-pointer text-[13px]">
                <span style={{ color: assets[a.slot] ? GFX.text : COLORS.textMuted }}>{assets[a.slot] ? `✓ ${a.label} added` : `Add ${a.label.charAt(0).toLowerCase()}${a.label.slice(1)}`}</span>
                <span style={{ color: COLORS.textPrimary }} className="text-xs font-bold shrink-0">{assets[a.slot] ? "Replace" : "Choose image"}</span>
                <input type="file" accept="image/*" className="hidden" data-testid={`gfx-asset-${g.id}-${a.slot}`}
                  onChange={async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f || !onAsset) return; setAssetMsg("Adding…"); const r = await onAsset(a.slot, f); setAssetMsg(r === "saved" ? "" : "Added for now in this browser. It couldn't be saved with the package, so add it again after reloading."); }} />
              </label>
            ))}
            {assetMsg && <span style={{ color: COLORS.textMuted }} className="text-xs">{assetMsg}</span>}
          </div>
        )}
        {onSaveLook && g.kind === "scene3d" && (g.figures || []).filter((f) => f && f.label && f.look && Object.keys(f.look).length).map((f) => {
          const key = String(f.label).trim().toLowerCase(), same = looks[key] && JSON.stringify(looks[key]) === JSON.stringify(f.look);
          return (
            <button key={`look-${key}`} type="button" disabled={same} onClick={() => onSaveLook(f.label, f.look)} data-testid={`gfx-savelook-${g.id}-${key}`}
              style={{ color: same ? GFX.text : COLORS.textMuted }} className="text-left text-xs font-semibold underline-offset-2 hover:underline disabled:no-underline">
              {same ? `✓ ${f.label}'s look is saved for every video` : looks[key] ? `Replace the saved look for ${f.label} with this one` : `Save ${f.label}'s look for every video`}
            </button>
          );
        })}
        {err && <span style={{ color: "#F08A8A" }} className="text-xs" data-testid={`gfx-error-${g.id}`}>{err}</span>}
      </div>
    </div>
  );
}
