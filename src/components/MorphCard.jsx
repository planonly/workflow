import React, { useEffect, useRef, useState } from "react";
import { COLORS } from "../lib/core";
import { clock, len } from "../lib/voPlan";
import { drawMorph } from "../lib/morphTemplate";
import { shortFontsReady } from "../lib/shortVideo";

const NAME = { count: "Count", oneOf: "One of many", window: "Part of a whole", timeline: "Timeline", steps: "Steps", compare: "Compare", sides: "Two sides", flow: "Flow", none: "Resting" };
const LNAME = { column: "Column", overprint: "Overprint", letterbox: "Letterbox" };

// One beat of the morphing animation, previewed with the editor's footage in its window. It plays from the
// beat before (so the move into it shows) and keeps looping while open.
export default function MorphCard({ beat, beats, under, slug }) {
  const ref = useRef(null);
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    let raf = 0, stop = false, busy = false;
    const i = beats.findIndex((b) => b.id === beat.id), from = Math.max(0, (beats[Math.max(0, i - 1)] || beat).at + (i > 0 ? Math.max(0, beats[i - 1].seconds - 1.5) : 0)), to = beat.at + beat.seconds;
    const t0 = performance.now();
    shortFontsReady();
    const tick = async () => {
      if (stop) return;
      const c = ref.current;
      if (c && !busy) {
        busy = true;
        const T = playing ? from + (((performance.now() - t0) / 1000) % Math.max(1, to - from)) : beat.at + Math.min(2, beat.seconds / 2);
        const x = c.getContext("2d"); x.save(); x.scale(c.width / 1920, c.height / 1080);
        try { await drawMorph(x, T, { beats, slug }, under ? (cx, tt, w, h) => under.draw(cx, tt, w, h) : null); } catch (e) { /* a frame */ }
        x.restore(); busy = false;
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => { stop = true; cancelAnimationFrame(raf); };
  }, [beat, beats, under, playing, slug]);
  return (
    <div className="flex flex-col sm:flex-row gap-4" data-testid={`morph-${beat.id}`}>
      <div className="flex flex-col gap-2 shrink-0" style={{ width: "min(100%, 576px)" }}>
        <canvas ref={ref} width={960} height={540} style={{ width: "100%", borderRadius: 10, background: "#0E0E10" }} role="img" aria-label={`Morphing animation, ${LNAME[beat.layout]}, ${NAME[beat.shape]}${beat.label ? `: ${beat.label}` : ""}`} />
        <button type="button" onClick={() => setPlaying((p) => !p)} className="self-start rounded-lg px-3 py-1.5 text-xs font-bold border" style={{ borderColor: COLORS.border, color: COLORS.textPrimary }}>{playing ? "Pause" : "Play"}</button>
      </div>
      <div className="flex flex-col gap-1.5 min-w-0">
        <p style={{ color: COLORS.textPrimary }} className="text-sm font-semibold">{LNAME[beat.layout]} · {NAME[beat.shape]}{beat.big ? ` · ${beat.big}` : ""}{beat.label ? ` · ${beat.label}` : ""}</p>
        {beat.unit && <p style={{ color: COLORS.textMuted }} className="text-xs">{beat.unit}</p>}
        <p style={{ color: COLORS.textMuted }} className="text-xs">Sits at {clock(beat.at)} · {len(beat.seconds)}</p>
        <p style={{ color: COLORS.textMuted }} className="text-xs">The window shows your V2 files at this moment. It's part of the finished MP4; there's nothing to download separately.</p>
      </div>
    </div>
  );
}
