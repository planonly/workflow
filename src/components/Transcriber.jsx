import React, { useEffect, useMemo, useRef, useState } from "react";
import { COLORS } from "../lib/core";

// Transcribe a video in Clip Studio (ElevenLabs Scribe v3) and name its speakers while watching it.
// The result is a transcript in Premiere's own export format, so everything after it works as before.

const FPS = 30;
const tc = (s) => { const t = Math.max(0, s || 0); return [Math.floor(t / 3600), Math.floor((t % 3600) / 60), Math.floor(t % 60)].map((n) => String(n).padStart(2, "0")).join(":"); };
const ptc = (s) => `${tc(s)}:${String(Math.min(FPS - 1, Math.floor(((s || 0) % 1) * FPS))).padStart(2, "0")}`;
const isMedia = (f) => !!f && (/^(video|audio)\//.test(f.type || "") || /\.(mp4|mov|m4v|mkv|webm|mp3|m4a|wav|aac)$/i.test(f.name || ""));
export { isMedia };

// ElevenLabs' words into lines: a new line when the speaker changes, after a long pause, or at the end of a
// sentence once a line has run about twenty seconds
export function linesFrom(words) {
  const out = []; let cur = null;
  for (const w of words || []) {
    if (w.type === "audio_event") continue;
    const sp = w.speaker_id || "speaker_0";
    if (w.type === "spacing") { if (cur) cur.text += w.text; continue; }
    const gap = cur ? w.start - cur.end : 0;
    if (!cur || cur.speaker !== sp || gap > 2 || (cur.end - cur.start > 20 && /[.?!]["”']?\s*$/.test(cur.text))) {
      if (cur) out.push(cur);
      cur = { id: out.length, speaker: sp, start: w.start, end: w.end, text: w.text };
    } else { cur.text += (/\s$/.test(cur.text) || !cur.text ? "" : " ") + w.text; cur.end = w.end; }
  }
  if (cur) out.push(cur);
  return out.map((l, i) => ({ ...l, id: i, text: l.text.replace(/\s+/g, " ").trim() })).filter((l) => l.text);
}
// the label a speaker gets, by the house rules: "ANCHOR Name" for the outlet's own people, else "Name, Title"
export const labelOf = (p, fallback) => {
  const name = String((p && p.name) || "").trim();
  if (!name) return fallback;
  return p.anchor ? `ANCHOR ${name.replace(/^anchor\s+/i, "")}` : name;
};
export function toPremiere(lines, people, order) {
  return lines.map((l) => `${ptc(l.start)} - ${ptc(Math.max(l.end, l.start + 0.5))}\n${labelOf(people[l.speaker], `Speaker ${order.indexOf(l.speaker) + 1}`)}\n${l.text}\n`).join("\n");
}

export default function Transcriber({ file, elevenKey, keyterms = [], moreTerms, suggest, onDone, onCancel }) {
  const [stage, setStage] = useState("start"); // start, upload, work, name, error
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState("");
  const [lines, setLines] = useState([]);
  const [people, setPeople] = useState({}); // speaker_id -> { anchor, name, why }
  const [hints, setHints] = useState({}); // speaker_id -> suggestion
  const [t0, setT0] = useState(0);
  const [, tick] = useState(0);
  const abort = useRef(null);
  const url = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => { if (stage !== "upload" && stage !== "work") return undefined; const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, [stage]);

  const go = async () => {
    if (!elevenKey) { setErr("Add the ElevenLabs key in Profile → Voice-over audio first."); setStage("error"); return; }
    const ac = new AbortController(); abort.current = ac;
    setStage("upload"); setProgress(0); setT0(Date.now()); setErr("");
    try {
      const { transcribe } = await import("../lib/eleven");
      // the story's names first, then every member of Congress and newsmaker on the Congress ID site
      const extra = moreTerms ? await Promise.race([moreTerms().catch(() => []), new Promise((r) => setTimeout(() => r([]), 6000))]) : [];
      const res = await transcribe({ key: elevenKey, file, keyterms: [...keyterms, ...extra], signal: ac.signal, onProgress: (p) => { setProgress(p); if (p >= 1) setStage("work"); } });
      const ls = linesFrom(res.words);
      if (!ls.length) throw new Error("No speech was found in this file.");
      setLines(ls); setStage("name");
      // who's who, from what's said (the editor checks it against the video)
      if (suggest) {
        const ord = [...new Set(ls.map((l) => l.speaker))];
        suggest(ls.map((l) => ({ tc: tc(l.start), n: ord.indexOf(l.speaker) + 1, text: l.text })), ac.signal).then((s) => {
          const map = {};
          Object.entries(s || {}).forEach(([n, v]) => { const id = ord[Number(n) - 1]; if (id && v && v.name) map[id] = { anchor: !!v.anchor, name: v.title ? `${v.name}${v.anchor ? "" : `, ${v.title}`}` : v.name, why: v.why || "" }; });
          setHints(map);
        }).catch(() => {});
      }
    } catch (e) { if (!e.cancelled) { setErr((e && e.message) || "Couldn't transcribe this file."); setStage("error"); } }
  };
  useEffect(() => { go(); return () => abort.current && abort.current.abort(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // speakers in the order they first speak
  const order = useMemo(() => [...new Set(lines.map((l) => l.speaker))], [lines]);
  const count = (id) => lines.filter((l) => l.speaker === id).length;
  const setP = (id, patch) => setPeople((p) => ({ ...p, [id]: { ...(p[id] || {}), ...patch } }));
  const merge = (from, into) => { setLines((ls) => ls.map((l) => (l.speaker === from ? { ...l, speaker: into } : l))); setPeople((p) => { const { [from]: _x, ...rest } = p; return rest; }); };
  const moveLine = (id, to) => {
    if (to === "__new") { const n = `speaker_new_${Date.now() % 100000}`; setLines((ls) => ls.map((l) => (l.id === id ? { ...l, speaker: n } : l))); return; }
    setLines((ls) => ls.map((l) => (l.id === id ? { ...l, speaker: to } : l)));
  };

  // the video: a speaker's first line, or any line, played and stopped at its end
  const vRef = useRef(null), stopAt = useRef(null), listRef = useRef(null);
  const [now, setNow] = useState(0);
  const play = (a, b) => { const v = vRef.current; if (!v) return; stopAt.current = b; v.currentTime = a; v.play().catch(() => {}); };
  const playing = lines.find((l) => now >= l.start && now < l.end + 0.05);
  useEffect(() => {
    if (!playing || !listRef.current) return;
    const el = listRef.current.querySelector(`[data-line="${playing.id}"]`);
    if (el) { const box = listRef.current; if (el.offsetTop < box.scrollTop || el.offsetTop > box.scrollTop + box.clientHeight - 40) box.scrollTop = el.offsetTop - 60; }
  }, [playing && playing.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const unnamed = order.filter((id) => !String((people[id] || {}).name || "").trim());
  const finish = () => {
    if (unnamed.length && !window.confirm(`${unnamed.length} speaker${unnamed.length > 1 ? "s are" : " is"} still unnamed and will stay "Speaker N". Use the transcript anyway?`)) return;
    onDone(toPremiere(lines, people, order), `${(file.name || "video").replace(/\.[a-z0-9]+$/i, "")} (transcribed).txt`);
  };
  const download = () => {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([toPremiere(lines, people, order)], { type: "text/plain" }));
    a.download = `${(file.name || "video").replace(/\.[a-z0-9]+$/i, "")}.txt`; document.body.appendChild(a); a.click(); a.remove();
  };

  const panel = { backgroundColor: COLORS.bgCard, borderColor: COLORS.border };
  const field = { backgroundColor: COLORS.bg, borderColor: COLORS.border, color: COLORS.textPrimary };
  const btn = { borderColor: COLORS.border, color: COLORS.textPrimary };
  const secs = Math.round((Date.now() - t0) / 1000);
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 md:p-6" style={{ backgroundColor: "rgba(0,0,0,0.72)" }} data-testid="transcriber">
      <div style={panel} className="rounded-2xl border w-full max-w-[1400px] max-h-full flex flex-col overflow-hidden">
        <div style={{ borderColor: COLORS.border }} className="flex items-center gap-3 px-4 py-3 border-b">
          <p style={{ color: COLORS.textPrimary }} className="text-sm font-bold flex-1 truncate">{stage === "name" ? "Name the speakers" : "Transcribing"} · {file.name}</p>
          {stage === "name" && <button type="button" onClick={download} style={btn} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Download .txt</button>}
          <button type="button" onClick={() => { if (abort.current) abort.current.abort(); onCancel(); }} style={btn} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">{stage === "name" ? "Close" : "Cancel"}</button>
        </div>

        {(stage === "upload" || stage === "work" || stage === "start") && (
          <div className="p-8 flex flex-col gap-3 items-center text-center" data-testid="transcriber-progress">
            <p style={{ color: COLORS.textPrimary }} className="text-sm font-semibold">{stage === "work" ? "ElevenLabs is transcribing it and telling the speakers apart…" : `Sending the video to ElevenLabs… ${Math.round(progress * 100)}%`}</p>
            <div className="w-full max-w-md h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "rgba(255,255,255,0.08)" }}>
              <div style={{ width: `${stage === "work" ? 100 : Math.round(progress * 100)}%`, backgroundColor: COLORS.teal, height: "100%" }} className={stage === "work" ? "animate-pulse" : ""} />
            </div>
            <p style={{ color: COLORS.textMuted }} className="text-xs">{secs}s · a 10-minute video usually takes under a minute once it's uploaded · keep this tab open</p>
          </div>
        )}
        {stage === "error" && (
          <div className="p-8 flex flex-col gap-3 items-center text-center">
            <p style={{ color: COLORS.danger }} className="text-sm font-semibold" data-testid="transcriber-error">{err}</p>
            <button type="button" onClick={go} style={btn} className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Try again</button>
          </div>
        )}

        {stage === "name" && (
          <div className="flex-1 min-h-0 grid gap-3 p-3 overflow-hidden" style={{ gridTemplateColumns: "minmax(0, 1.25fr) minmax(320px, 1fr)" }}>
            <div className="flex flex-col gap-3 min-h-0">
              <video ref={vRef} src={url} controls playsInline data-testid="transcriber-video"
                onTimeUpdate={(e) => { const t = e.currentTarget.currentTime; setNow(t); if (stopAt.current != null && t >= stopAt.current) { e.currentTarget.pause(); stopAt.current = null; } }}
                onSeeking={() => {}} style={{ width: "100%", maxHeight: "42vh", backgroundColor: "#000", borderRadius: 10 }} />
              <div ref={listRef} style={{ ...panel, backgroundColor: COLORS.bg }} className="rounded-xl border flex-1 min-h-0 overflow-y-auto relative" data-testid="transcriber-lines">
                {lines.map((l) => {
                  const on = playing && playing.id === l.id;
                  return (
                    <div key={l.id} data-line={l.id} className="flex items-start gap-2 px-3 py-1.5" style={{ backgroundColor: on ? "rgba(45,212,196,0.10)" : "transparent", borderBottom: `1px solid ${COLORS.border}` }}>
                      <button type="button" onClick={() => play(l.start, null)} style={{ color: COLORS.textMuted, fontVariantNumeric: "tabular-nums" }} className="font-mono text-[11px] pt-0.5 w-[58px] shrink-0 text-left hover:underline">{tc(l.start)}</button>
                      <select value={l.speaker} onChange={(e) => moveLine(l.id, e.target.value)} aria-label="Who says this" style={{ ...field, color: (people[l.speaker] || {}).anchor ? "#F2784B" : COLORS.teal }} className="rounded-md border px-1 py-0.5 text-[11px] font-semibold w-[150px] shrink-0">
                        {order.map((id, k) => <option key={id} value={id}>{labelOf(people[id], `Speaker ${k + 1}`)}</option>)}
                        <option value="__new">+ Someone else</option>
                      </select>
                      <button type="button" onClick={() => play(l.start, null)} style={{ color: COLORS.textPrimary }} className="text-[13px] leading-snug text-left flex-1">{l.text}</button>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-col gap-2 min-h-0 overflow-y-auto pr-1">
              <p style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">Press ▶ to see who it is. Tick <b>Anchor</b> for the channel's own anchor or reporter and type their name; for anyone else type <b>Name, Title</b>. Don't know? Write what they are (<i>Witness</i>). A line on the wrong person: change it on the left.</p>
              {order.map((id, k) => {
                const p = people[id] || {}, h = hints[id], first = lines.find((l) => l.speaker === id);
                const on = playing && playing.speaker === id;
                return (
                  <div key={id} style={{ ...panel, backgroundColor: COLORS.bg, borderColor: on ? COLORS.teal : COLORS.border }} className="rounded-xl border p-3 flex flex-col gap-2" data-testid={`speaker-${k + 1}`}>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => first && play(first.start, first.end)} aria-label={`Play speaker ${k + 1}`} style={btn} className="rounded-lg border w-8 h-8 flex items-center justify-center text-xs">▶</button>
                      <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-bold">Speaker {k + 1}</span>
                      <span style={{ color: COLORS.textMuted }} className="text-xs">· {count(id)} line{count(id) === 1 ? "" : "s"} · first at {first ? tc(first.start) : ""}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 text-xs shrink-0" style={{ color: COLORS.textMuted }}>
                        <input type="checkbox" checked={!!p.anchor} onChange={(e) => setP(id, { anchor: e.target.checked })} data-testid={`speaker-${k + 1}-anchor`} /> Anchor
                      </label>
                      <input value={p.name || ""} onChange={(e) => setP(id, { name: e.target.value })} placeholder={p.anchor ? "Their name" : "Name, Title"} data-testid={`speaker-${k + 1}-name`}
                        style={field} className="flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-[13px] outline-none" />
                    </div>
                    {h && !(p.name && p.name === h.name) && (
                      <button type="button" onClick={() => setP(id, { name: h.name, anchor: h.anchor })} style={{ color: COLORS.teal }} className="text-left text-xs" data-testid={`speaker-${k + 1}-hint`}>
                        Use “{h.anchor ? `ANCHOR ${h.name}` : h.name}”{h.why ? <span style={{ color: COLORS.textMuted }}> · {h.why}</span> : null}
                      </button>
                    )}
                    {order.length > 1 && (
                      <select value="" onChange={(e) => e.target.value && merge(id, e.target.value)} style={{ ...field, color: COLORS.textMuted }} className="rounded-md border px-1.5 py-1 text-[11px] self-start">
                        <option value="">Same person as…</option>
                        {order.filter((o) => o !== id).map((o) => <option key={o} value={o}>{labelOf(people[o], `Speaker ${order.indexOf(o) + 1}`)}</option>)}
                      </select>
                    )}
                  </div>
                );
              })}
              <button type="button" onClick={finish} data-testid="transcriber-use" style={{ backgroundColor: COLORS.teal, color: "#04211D" }} className="rounded-lg px-4 py-2.5 text-sm font-bold mt-1">Use this transcript</button>
              <p style={{ color: COLORS.textMuted }} className="text-[11px]">The video is also kept for this task's timeline as the source video, so you don't add it again.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
