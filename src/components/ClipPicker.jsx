import React, { useMemo, useRef, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { COLORS } from "../lib/core";
import { transcriptTurns, locateClip, len, srcClock } from "../lib/voPlan";
import { cleanTranscript } from "../lib/ai";

// A new source clip, picked in the transcript: click its first word, then its last. Or the editor's own video.
export default function ClipPicker({ transcript, after, hasSource, onAdd, onFile, onClose }) {
  const turns = useMemo(() => transcriptTurns(transcript), [transcript]);
  // every word has one running number, so a clip can start in one turn and end in another
  const flat = useMemo(() => turns.flatMap((t, ti) => t.words.map((w) => ({ w, ti }))), [turns]);
  const starts = useMemo(() => { let n = 0; return turns.map((t) => { const s = n; n += t.words.length; return s; }); }, [turns]);
  const [a, setA] = useState(null), [b, setB] = useState(null), [q, setQ] = useState("");
  const fileRef = useRef(null), boxRef = useRef(null);
  useEffect(() => { const k = (e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }; window.addEventListener("keydown", k, true); return () => window.removeEventListener("keydown", k, true); }, [onClose]);
  const click = (i) => { if (a == null || b != null || i < a) { setA(i); setB(null); } else setB(i); };
  const picked = a != null && b != null ? flat.slice(a, b + 1) : [];
  const clip = picked.length ? { speaker: turns[picked[0].ti].speaker, quote: picked.map((x) => x.w).join(" "), startsWith: picked.slice(0, 10).map((x) => x.w).join(" "), endsWith: picked.slice(-10).map((x) => x.w).join(" "), timecode: turns[picked[0].ti].tc || "" } : null;
  // a clip that starts in one turn and ends in another: its first and last words must each sit inside one turn to be found
  if (clip) {
    const f = picked[0].ti, l = picked[picked.length - 1].ti;
    clip.startsWith = picked.filter((x) => x.ti === f).slice(0, 10).map((x) => x.w).join(" "); clip.endsWith = picked.filter((x) => x.ti === l).slice(-10).map((x) => x.w).join(" ");
    if (f !== l && turns[l].tc) clip.timecode = `${String(clip.timecode).split("-")[0]}-${String(turns[l].tc).split("-").pop()}`;
  }
  const loc = clip ? locateClip(cleanTranscript(transcript || ""), clip) : null;
  const find = q.trim().toLowerCase(), hits = find ? turns.map((t, i) => (`${t.speaker} ${t.words.join(" ")}`.toLowerCase().includes(find) ? i : -1)).filter((i) => i >= 0) : null;
  const shown = hits || turns.map((_, i) => i);
  const field = { backgroundColor: COLORS.bg, borderColor: COLORS.border, color: COLORS.textPrimary };
  return createPortal((
    <div className="fixed inset-0 flex items-center justify-center p-4" style={{ zIndex: 9000, backgroundColor: "rgba(0,0,0,0.66)" }} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }} role="dialog" aria-modal="true" aria-label="Add a source clip" data-testid="clip-picker">
      <div style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border, width: "min(860px, 100%)", maxHeight: "88vh" }} className="rounded-2xl border flex flex-col overflow-hidden">
        <div className="p-4 flex flex-col gap-3 border-b" style={{ borderColor: COLORS.border }}>
          <div className="flex items-start gap-3"><div className="flex-1"><p style={{ color: COLORS.textPrimary }} className="text-base font-bold">Add a source clip</p>
            <p style={{ color: COLORS.textMuted }} className="text-xs mt-0.5">{a == null || b != null ? "Click the clip's first word, then its last." : "Now click its last word."} It goes in after {after}.</p></div>
            <button type="button" onClick={onClose} style={{ color: COLORS.textMuted }} className="text-sm font-semibold px-2 py-1">Close</button></div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a word or a speaker" aria-label="Find in the transcript" data-testid="clip-picker-find" style={field} className="rounded-lg border px-3 py-2 text-sm" />
        </div>
        <div ref={boxRef} className="overflow-y-auto p-4 flex flex-col gap-3" style={{ flex: 1 }}>
          {!turns.length && <p style={{ color: COLORS.textMuted }} className="text-sm">There's no transcript with this package. You can still add your own video below.</p>}
          {hits && !hits.length && <p style={{ color: COLORS.textMuted }} className="text-sm">Nothing says that.</p>}
          {shown.map((i) => { const t = turns[i]; return (
            <div key={i} className="flex flex-col gap-1">
              <p className="text-[11px] font-bold" style={{ color: "#C9B8FB" }}>{t.speaker || "Speaker"}{t.tc ? <span style={{ color: COLORS.textMuted }} className="font-normal"> · {String(t.tc).split("-")[0].replace(/^00:/, "")}</span> : null}</p>
              <p className="text-[15px] leading-relaxed" style={{ color: "#D5D9E2" }}>
                {t.words.map((w, k) => { const n = starts[i] + k, on = a != null && n >= a && n <= (b == null ? a : b); return (
                  <span key={k} role="button" tabIndex={-1} onClick={() => click(n)} data-word={n} className="cursor-pointer rounded px-[2px] hover:bg-white/10" style={on ? { backgroundColor: "#A78BFA", color: "#14101F" } : undefined}>{w}{" "}</span>); })}
              </p>
            </div>); })}
        </div>
        <div className="p-4 border-t flex flex-wrap items-center gap-3" style={{ borderColor: COLORS.border }}>
          <button type="button" disabled={!clip} onClick={() => onAdd(clip)} data-testid="clip-picker-add" style={{ backgroundColor: "#A78BFA", color: "#14101F" }} className="rounded-lg px-4 py-2 text-sm font-bold disabled:opacity-40">Add this clip</button>
          <span style={{ color: loc && loc.sourceIn == null ? "#FF8A5C" : COLORS.textMuted }} className="text-xs flex-1 min-w-[200px]" data-testid="clip-picker-info">{!loc ? "" : loc.sourceIn != null ? `${len(loc.sourceOut - loc.sourceIn)} · ${srcClock(loc.sourceIn)} to ${srcClock(loc.sourceOut)}${hasSource ? "" : " · add the source video to see it"}. You can fine-tune where it starts and ends after.` : "This transcript has no times, so the app can't find this clip in the video. After adding it, use Replace this clip with your own cut."}</span>
          <input ref={fileRef} type="file" accept="video/*" className="hidden" data-testid="clip-picker-file" onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) onFile(f); }} />
          <button type="button" onClick={() => fileRef.current && fileRef.current.click()} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className="rounded-lg border px-3 py-2 text-sm font-semibold">Use my own video instead</button>
        </div>
      </div>
    </div>
  ), document.body);
}
