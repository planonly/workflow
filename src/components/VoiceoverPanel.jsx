import React, { useState, useEffect, useRef, useMemo } from "react";
import { COLORS } from "../lib/core";
import { buildPlan, clock, srcClock, len, textHash, words } from "../lib/voPlan";
import { speak, audioSeconds } from "../lib/eleven";
import MotionCard, { GFX, gfxName } from "./MotionCard";

// The voice-over video Clip Studio wrote: a cold open, narration blocks and
// source clips, shown as a running order (Package) or as edit tracks
// (Timeline). Narration audio is made per block through ElevenLabs, saved to
// storage and recorded on the package, so everyone opening it later hears the
// same audio and the timeline uses its real length.

const TONE = {
  open: { solid: "#F2784B", soft: "rgba(242,120,75,0.16)", text: "#F7A27F", ink: "#2A1200", border: "#7A3A22" },
  vo: { solid: "#2DD4C4", soft: "rgba(45,212,196,0.16)", text: "#2DD4C4", ink: "#04211D", border: "#1F5F59" },
  clip: { solid: "#A78BFA", soft: "rgba(167,139,250,0.18)", text: "#C9B8FB", ink: "#14101F", border: "#4C3F78" },
  gfx: GFX,
  vis: { solid: "#60A5FA", soft: "rgba(96,165,250,0.16)", text: "#93C5FD", ink: "#06182E", border: "#2F5687" },
};
const nameOf = (it) => (it.type === "open" ? "Cold open" : it.type === "vo" ? `Voice-over ${it.number}` : `Source clip ${it.number}`);
const errText = (e, admin) => (admin && e && e.detail ? `${e.message} (${e.detail})` : (e && e.message) || "Something went wrong.");
const safe = (s) => (s || "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40).toLowerCase();

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function Chip({ kind, children }) {
  return <span style={{ backgroundColor: TONE[kind].soft, color: TONE[kind].text }} className="text-xs font-bold rounded-full px-2.5 py-1 whitespace-nowrap">{children}</span>;
}
function Label({ children, color }) {
  return <span style={{ color: color || COLORS.textMuted }} className="font-mono text-[11px] tracking-[0.12em] uppercase">{children}</span>;
}
const ghost = "min-h-[40px] px-3 rounded-lg border text-[13px] font-semibold hover:brightness-125 transition-all disabled:opacity-40";

export default function VoiceoverPanel({ result, transcript, packageId, serverPkg, aiConfig, isSupervisor, onUpdatePackage, onUploadAudio, title }) {
  const vo = result && result.voiceover;
  const [view, setViewState] = useState(() => { try { return localStorage.getItem("vo-view") === "timeline" ? "timeline" : "package"; } catch (e) { return "package"; } });
  const setView = (v) => { setViewState(v); try { localStorage.setItem("vo-view", v); } catch (e) {} };
  const [localAudio, setLocalAudio] = useState({});
  const [localEdits, setLocalEdits] = useState({});
  const [busyIds, setBusyIds] = useState({});
  const [errors, setErrors] = useState({});
  const [notSaved, setNotSaved] = useState({});
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState("");
  const [selected, setSelected] = useState(null);
  const [playing, setPlaying] = useState(null);
  const [allBusy, setAllBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const audioRef = useRef(null);
  const cancelAllRef = useRef(false);

  // A different package on screen starts clean.
  const pkgKey = packageId || (result && result.createdAt) || "live";
  useEffect(() => {
    setLocalAudio({}); setLocalEdits({}); setErrors({}); setNotSaved({}); setEditing(null); setSelected(null);
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    setPlaying(null);
  }, [pkgKey]);
  useEffect(() => () => { if (audioRef.current) audioRef.current.pause(); }, []);

  const server = serverPkg || result || {};
  const audio = { ...(server.voAudio || {}), ...localAudio };
  const edits = { ...(server.voEdits || {}), ...localEdits };
  const cfg = aiConfig || {};
  const speed = Number(cfg.elevenSpeed) || 1;
  const plan = useMemo(() => buildPlan(vo, transcript, { audio, edits, speed }), [vo, transcript, JSON.stringify(audio, (k, v) => (k === "blob" ? undefined : v)), JSON.stringify(edits), speed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!plan) return null;
  const items = plan.items;
  const sel = items.find((i) => i.id === selected) || items.find((i) => i.type === "clip") || items[0];
  const pending = items.filter((i) => i.type === "vo" && (!i.audio || i.stale));
  const pendingChars = pending.reduce((s, i) => s + (i.text || "").length, 0);
  const ready = !!(cfg.elevenKey && cfg.elevenVoiceId);
  const posOf = (it) => items.indexOf(it) + 1;
  const fileName = (it) => `${String(posOf(it)).padStart(2, "0")}-voice-over-${it.number}${title ? "-" + safe(title) : ""}.mp3`;

  const makeAudio = async (it) => {
    setBusyIds((b) => ({ ...b, [it.id]: true }));
    setErrors((e) => { const { [it.id]: _x, ...rest } = e; return rest; });
    try {
      const blob = await speak({ key: cfg.elevenKey, voiceId: cfg.elevenVoiceId, modelId: cfg.elevenModel, text: it.text, speed });
      const seconds = (await audioSeconds(blob)) || Math.max(1, Math.round(words(it.text) / 2.5 / speed));
      const rec = { seconds, textHash: textHash(it.text), chars: it.text.length, voiceId: cfg.elevenVoiceId, at: new Date().toISOString() };
      setLocalAudio((a) => ({ ...a, [it.id]: { ...rec, url: URL.createObjectURL(blob), blob } }));
      let saved = false;
      if (packageId && onUploadAudio && onUpdatePackage) {
        const url = await onUploadAudio(packageId, it.id, blob);
        if (url) saved = await onUpdatePackage(packageId, { [`voAudio.${it.id}`]: { ...rec, url } });
      }
      setNotSaved((n) => ({ ...n, [it.id]: !saved }));
    } catch (e) {
      if (!e.cancelled) setErrors((x) => ({ ...x, [it.id]: errText(e, isSupervisor) }));
      return false;
    } finally {
      setBusyIds((b) => { const { [it.id]: _x, ...rest } = b; return rest; });
    }
    return true;
  };
  const makeAll = async () => {
    setAllBusy(true); cancelAllRef.current = false;
    for (const it of pending) {
      if (cancelAllRef.current) break;
      const ok = await makeAudio(it); // eslint-disable-line no-await-in-loop
      if (!ok) break;
    }
    setAllBusy(false);
  };
  const play = (it) => {
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    if (playing === it.id) { setPlaying(null); return; }
    const a = new Audio(it.audio.url);
    a.onended = () => setPlaying(null);
    a.play().catch(() => setPlaying(null));
    audioRef.current = a; setPlaying(it.id);
  };
  const download = async (it) => {
    const local = localAudio[it.id];
    if (local && local.blob) { saveBlob(local.blob, fileName(it)); return; }
    try {
      const res = await fetch(it.audio.url);
      if (!res.ok) throw new Error(String(res.status));
      saveBlob(await res.blob(), fileName(it));
    } catch (e) {
      window.open(it.audio.url, "_blank", "noopener");
    }
  };
  const saveEdit = async (it) => {
    const text = draft.trim();
    setEditing(null);
    if (!text || text === it.text) return;
    setLocalEdits((x) => ({ ...x, [it.id]: text }));
    if (packageId && onUpdatePackage) onUpdatePackage(packageId, { [`voEdits.${it.id}`]: text });
  };
  const copyScript = async () => {
    const out = items.map((it) => (it.type === "vo" ? `${nameOf(it).toUpperCase()}\n${it.text}` : `[${nameOf(it).toUpperCase()}${it.speaker ? " — " + it.speaker : ""}: "${it.startsWith || ""}" … "${it.endsWith || ""}"]`)).join("\n\n");
    try { await navigator.clipboard.writeText(out); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (e) { /* clipboard blocked */ }
  };

  const box = { backgroundColor: COLORS.bgCard, borderColor: COLORS.border };
  const clipFacts = (it) => (
    <div className="flex flex-col gap-1.5">
      <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">
        Cut in at <b style={{ color: COLORS.textPrimary }}>"{it.startsWith}"</b> · out at <b style={{ color: COLORS.textPrimary }}>"{it.endsWith}"</b>
      </span>
      {it.sourceIn != null && <span style={{ color: COLORS.textMuted, fontVariantNumeric: "tabular-nums" }} className="text-xs">In the source: around {srcClock(it.sourceIn)} to {srcClock(it.sourceOut)}</span>}
      {!it.found && <span style={{ color: COLORS.orange }} className="text-xs font-semibold" data-testid={`vo-notfound-${it.id}`}>These words weren't found exactly in the transcript. Check them before cutting.</span>}
    </div>
  );

  const header = (
    <div className="flex flex-col gap-3" data-testid="vo-panel">
      <div className="flex flex-wrap items-center gap-2.5">
        <div role="group" aria-label="View" style={{ borderColor: COLORS.border, backgroundColor: COLORS.bg }} className="flex p-[3px] rounded-xl border">
          {[["package", "Package"], ["timeline", "Timeline"]].map(([v, l]) => (
            <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v} data-testid={`vo-view-${v}`}
              style={view === v ? { backgroundColor: COLORS.tealSoft, color: COLORS.teal } : { color: COLORS.textMuted }}
              className="min-h-[38px] px-4 rounded-lg text-[13px] font-bold">{l}</button>
          ))}
        </div>
        <span className="flex-1" />
        <button type="button" onClick={copyScript} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className={ghost} data-testid="vo-copy-script">{copied ? "Copied" : "Copy full script"}</button>
        {pending.length > 0 && (allBusy ? (
          <button type="button" onClick={() => { cancelAllRef.current = true; }} style={{ borderColor: COLORS.border, color: COLORS.textMuted }} className={ghost}>Stop after this one</button>
        ) : (
          <button type="button" onClick={makeAll} disabled={!ready || Object.keys(busyIds).length > 0} data-testid="vo-make-all"
            style={{ backgroundColor: COLORS.teal, color: "#04211D" }} className="min-h-[44px] px-4 rounded-xl text-sm font-bold disabled:opacity-40">
            Generate all audio · {pending.length} left · {pendingChars.toLocaleString("en-US")} characters
          </button>
        ))}
      </div>
      <p className="text-[13px] flex flex-wrap gap-x-4 gap-y-1" style={{ color: COLORS.textMuted }} data-testid="vo-summary">
        <span style={{ color: COLORS.textPrimary }} className="font-semibold">{items.length} blocks · about {len(plan.total)}</span>
        <span>Voice-over {len(plan.voSeconds)} ({plan.voShare}%) · source clips {len(plan.clipSeconds)}</span>
        <span>{plan.withAudio} of {plan.voCount} voice-overs have audio</span>
      </p>
      {vo.angle && <p style={{ color: "#C9CED8" }} className="text-sm leading-relaxed">{vo.angle}</p>}
      {!ready && <p style={{ color: COLORS.orange }} className="text-xs" data-testid="vo-not-ready">{isSupervisor ? "Add the ElevenLabs key and pick a voice in Profile → Voice-over audio to make audio." : "Voice-over audio isn't set up yet. Tell an admin."}</p>}
      {!packageId && <p style={{ color: COLORS.orange }} className="text-xs">This package isn't saved yet, so audio you make now stays on this device only. Download it before you leave.</p>}
      {!items.some((i) => i.type === "open") && <p style={{ color: COLORS.orange }} className="text-xs font-semibold" data-testid="vo-no-open">No cold open from the source was picked. Ask for one with the refine box, or generate again.</p>}
      {!items.some((i) => i.type === "clip") && <p style={{ color: COLORS.orange }} className="text-xs font-semibold" data-testid="vo-no-clips">No source clips in this video. Ask for clips with the refine box, or generate again.</p>}
      {plan.voShare < 50 && <p style={{ color: COLORS.orange }} className="text-xs">Source clips are more than half the running time. Videos that are mostly another outlet's footage risk YouTube's reused-content rules.</p>}
    </div>
  );

  const voBody = (it) => {
    const busy = !!busyIds[it.id];
    return (
      <div className="flex flex-col gap-3">
        {editing === it.id ? (
          <div className="flex flex-col gap-2">
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={5} aria-label={`${nameOf(it)} script`} data-testid={`vo-edit-${it.id}`}
              style={{ backgroundColor: COLORS.bg, borderColor: COLORS.border, color: COLORS.textPrimary }} className="rounded-xl border px-3.5 py-3 text-[15px] leading-relaxed outline-none focus:ring-2" />
            <div className="flex gap-2">
              <button type="button" onClick={() => saveEdit(it)} style={{ backgroundColor: COLORS.teal, color: "#04211D" }} className="min-h-[40px] px-4 rounded-lg text-[13px] font-bold" data-testid={`vo-edit-save-${it.id}`}>Save script</button>
              <button type="button" onClick={() => setEditing(null)} style={{ borderColor: COLORS.border, color: COLORS.textMuted }} className={ghost}>Cancel</button>
            </div>
          </div>
        ) : (
          <p style={{ color: COLORS.textPrimary }} className="text-[15px] leading-relaxed whitespace-pre-wrap" data-testid={`vo-text-${it.id}`}>{it.text}</p>
        )}
        <div style={{ backgroundColor: COLORS.bg, borderColor: it.audio && !it.stale ? COLORS.border : "#3A4250", borderStyle: it.audio && !it.stale ? "solid" : "dashed" }}
          className="rounded-xl border px-3 py-2.5 flex flex-wrap items-center gap-2.5" data-testid={`vo-audio-${it.id}`}>
          {it.audio && !it.stale ? (
            <React.Fragment>
              <button type="button" onClick={() => play(it)} aria-label={playing === it.id ? "Stop" : `Play ${nameOf(it)}`} data-testid={`vo-play-${it.id}`}
                style={{ backgroundColor: COLORS.teal, color: "#04211D" }} className="w-10 h-10 rounded-full flex items-center justify-center shrink-0">
                {playing === it.id
                  ? <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16" /><rect x="14" y="4" width="5" height="16" /></svg>
                  : <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z" /></svg>}
              </button>
              <span style={{ color: COLORS.textPrimary, flex: "1 1 120px", fontVariantNumeric: "tabular-nums" }} className="text-sm">{clock(it.seconds)}{notSaved[it.id] ? <span style={{ color: COLORS.orange }} className="text-xs ml-2">Not saved — download it now</span> : null}</span>
              <button type="button" onClick={() => download(it)} style={{ borderColor: "#3A4250", color: COLORS.textPrimary }} className={ghost} data-testid={`vo-download-${it.id}`}>Download</button>
              <button type="button" onClick={() => makeAudio(it)} disabled={busy || !ready || allBusy} style={{ borderColor: "transparent", color: COLORS.textMuted }} className={ghost}>{busy ? "Making…" : "Regenerate"}</button>
            </React.Fragment>
          ) : (
            <React.Fragment>
              <span style={{ color: it.stale ? COLORS.orange : COLORS.textMuted, flex: "1 1 200px" }} className="text-[13px]">
                {busy ? "Making the audio…" : it.stale ? "The script changed after this audio was made." : `No audio yet · ${it.text.length.toLocaleString("en-US")} characters`}
              </span>
              <button type="button" onClick={() => makeAudio(it)} disabled={busy || !ready || allBusy} data-testid={`vo-make-${it.id}`}
                style={{ backgroundColor: COLORS.tealSoft, color: COLORS.teal }} className="min-h-[40px] px-3.5 rounded-lg text-[13px] font-bold disabled:opacity-40">{busy ? "Making…" : it.stale ? "Regenerate audio" : "Generate audio"}</button>
            </React.Fragment>
          )}
          {editing !== it.id && <button type="button" onClick={() => { setEditing(it.id); setDraft(it.text); }} style={{ borderColor: "transparent", color: COLORS.textMuted }} className={ghost} data-testid={`vo-edit-open-${it.id}`}>Edit the script</button>}
        </div>
        {errors[it.id] && <p style={{ color: "#F08A8A" }} className="text-xs" data-testid={`vo-error-${it.id}`}>{errors[it.id]}</p>}
        {(it.visuals || (it.searchTerms || []).length > 0) && (
          <div className="flex flex-col gap-2">
            <Label color={TONE.vis.text}>On screen while this plays</Label>
            {it.visuals && <span style={{ color: "#C9CED8" }} className="text-sm leading-relaxed">{it.visuals}</span>}
            {(it.searchTerms || []).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {it.searchTerms.map((s) => <a key={s} href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(s)}`} target="_blank" rel="noopener noreferrer" style={{ backgroundColor: TONE.vis.soft, color: TONE.vis.text }} className="rounded-lg px-2.5 py-1.5 text-xs hover:brightness-125">{s}</a>)}
              </div>
            )}
          </div>
        )}
        {(it.graphics || []).length > 0 && (
          <div className="flex flex-col gap-2" data-testid={`vo-gfx-${it.id}`}>
            <Label color={GFX.text}>Animation{it.graphics.length > 1 ? "s" : ""} over this voice-over</Label>
            {it.graphics.map((g) => <MotionCard key={g.id} g={g} />)}
          </div>
        )}
      </div>
    );
  };

  const packageView = (
    <div className="flex flex-col gap-3" data-testid="vo-package">
      {items.map((it) => {
        const kind = it.type;
        return (
          <article key={it.id} style={{ ...box, borderColor: kind === "open" ? TONE.open.border : COLORS.border }} className="rounded-2xl border p-4 sm:p-5 flex flex-col gap-3" data-testid={`vo-item-${it.id}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <Chip kind={kind}>{nameOf(it)} · {clock(it.at)}</Chip>
              <span style={{ color: COLORS.textMuted }} className="text-[13px]">
                {kind === "vo" ? `${words(it.text)} words · ${it.estimated ? "about " : ""}${len(it.seconds)}${it.estimated ? " (estimated until the audio exists)" : ""}` : `${it.speaker ? it.speaker + " · " : ""}about ${len(it.seconds)}`}
                {it.edited ? " · script edited" : ""}
              </span>
              {it.label && kind !== "open" && <span style={{ color: COLORS.textMuted }} className="text-[13px]">· {it.label}</span>}
            </div>
            {kind === "vo" ? voBody(it) : (
              <React.Fragment>
                {it.quote && <p style={{ color: "#C9CED8" }} className="text-[15px] leading-relaxed">"{it.quote}"</p>}
                {clipFacts(it)}
                {it.why && <span style={{ color: COLORS.textMuted }} className="text-xs">Why: {it.why}</span>}
              </React.Fragment>
            )}
          </article>
        );
      })}
      {plan.otherClips.length > 0 && (
        <section style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border }} className="rounded-2xl border p-4 sm:p-5 flex flex-col gap-3" data-testid="vo-other">
          <Label>Other clips worth finding</Label>
          {plan.otherClips.map((o, i) => (
            <div key={i} className="flex flex-col gap-0.5">
              <span style={{ color: COLORS.textPrimary }} className="text-sm leading-relaxed">{o.what}</span>
              {o.search && <span style={{ color: COLORS.textMuted }} className="text-xs">{o.search}</span>}
            </div>
          ))}
        </section>
      )}
    </div>
  );

  // Timeline: four tracks on one time scale. Every block takes its share of
  // the width by length; the other tracks leave a gap there.
  // Every block is placed by its own start time and length, so a block on one
  // track always sits exactly over the same stretch on the others.
  const span = Math.max(1, plan.total);
  const place = (at, seconds) => ({ position: "absolute", top: 0, bottom: 0, left: `calc(${(at / span) * 100}% + 1px)`, width: `calc(${(Math.max(0.5, seconds) / span) * 100}% - 2px)` });
  const cell = (it, on, content) => {
    if (!on) return null;
    const at = content.at != null ? content.at : it.at;
    const seconds = content.seconds != null ? content.seconds : it.seconds;
    const key = content.key || it.id;
    const active = content.selectId ? selected === content.selectId : sel && sel.id === it.id;
    return (
      <button key={key} type="button" onClick={() => setSelected(content.selectId || it.id)} aria-label={`${content.text || nameOf(it)}, ${clock(at)}, ${len(seconds)}`} aria-pressed={!!active} title={content.text}
        style={{ ...place(at, seconds), ...content.style, outline: active ? `2px solid ${COLORS.textPrimary}` : "none", outlineOffset: 1 }}
        className="min-w-0 px-2 rounded-md text-xs font-semibold text-left truncate overflow-hidden" data-testid={content.testid}>{content.text}</button>
    );
  };
  const ruler = [];
  const step = plan.total > 1200 ? 120 : 60;
  for (let s = 0; s < plan.total; s += step) ruler.push({ s, w: Math.min(step, plan.total - s) });
  const tracks = [
    ...(plan.graphics.length ? [["V3", "Animations", (it) => it.type === "vo" ? (it.graphics || []).map((g) => cell(it, true, { key: g.id, at: g.at, seconds: g.seconds, selectId: it.id, style: { backgroundColor: GFX.solid, color: GFX.ink }, text: gfxName(g), testid: `tl-gfx-${g.id}` })) : null]] : []),
    ["V2", "Visuals over VO", (it) => cell(it, it.type === "vo" && !!it.visuals, { style: { backgroundColor: TONE.vis.soft, color: TONE.vis.text, border: `1px solid ${TONE.vis.solid}` }, text: it.visuals, testid: `tl-vis-${it.id}` })],
    ["V1", "Source video", (it) => cell(it, it.type !== "vo", { style: { backgroundColor: TONE[it.type].solid, color: TONE[it.type].ink }, text: nameOf(it), testid: `tl-v1-${it.id}` })],
    ["A1", "Voice-over", (it) => cell(it, it.type === "vo", { style: it.estimated ? { backgroundColor: "rgba(45,212,196,0.08)", color: TONE.vo.text, border: `1px dashed ${TONE.vo.solid}` } : { backgroundColor: TONE.vo.solid, color: TONE.vo.ink }, text: `VO ${it.number} · ${it.estimated ? "~" : ""}${len(it.seconds)}`, testid: `tl-a1-${it.id}` })],
    ["A2", "Source audio", (it) => cell(it, it.type !== "vo", { style: { backgroundColor: "rgba(167,139,250,0.28)", color: TONE.clip.text }, text: "Source audio", testid: `tl-a2-${it.id}` })],
  ];
  const prev = sel ? items[items.indexOf(sel) - 1] : null;
  const next = sel ? items[items.indexOf(sel) + 1] : null;
  const timelineView = (
    <div className="flex flex-col gap-4" data-testid="vo-timeline">
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs" style={{ color: COLORS.textMuted }}>
        {[["open", "Cold open"], ["clip", "Source clip"], ["vo", "Voice-over"], ["vis", "Visuals"], ...(plan.graphics.length ? [["gfx", "Animation"]] : [])].map(([k, l]) => (
          <span key={k} className="inline-flex items-center gap-1.5"><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: TONE[k].solid }} />{l}</span>
        ))}
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, border: `1px dashed ${TONE.vo.solid}` }} />Voice-over with no audio yet (length estimated)</span>
      </div>
      <div style={{ borderColor: COLORS.border, backgroundColor: "#0E1014" }} className="rounded-2xl border overflow-x-auto">
        <div style={{ minWidth: Math.max(900, items.length * 70) }} className="flex flex-col">
          <div style={{ borderColor: COLORS.border }} className="flex border-b">
            <span style={{ borderColor: COLORS.border, color: COLORS.textMuted }} className="w-[110px] shrink-0 px-3 py-2 text-[11px] border-r">Time</span>
            <div className="flex-1 flex">
              <div className="relative flex-1 h-8">
                {ruler.map((r) => <span key={r.s} style={{ ...place(r.s, r.w), left: `${(r.s / span) * 100}%`, width: `${(r.w / span) * 100}%`, borderColor: COLORS.border, color: COLORS.textMuted, fontVariantNumeric: "tabular-nums" }} className="px-1.5 py-2 text-[11px] border-l">{clock(r.s)}</span>)}
              </div>
            </div>
          </div>
          {tracks.map(([code, name, render]) => (
            <div key={code} style={{ borderColor: "#1C2028" }} className="flex border-b" data-testid={`tl-track-${code}`}>
              <div style={{ borderColor: COLORS.border }} className="w-[110px] shrink-0 px-3 py-2 border-r flex flex-col justify-center">
                <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-bold">{code}</span>
                <span style={{ color: COLORS.textMuted }} className="text-[11px]">{name}</span>
              </div>
              <div className="flex-1 py-2"><div className="relative h-10">{items.map(render)}</div></div>
            </div>
          ))}
        </div>
      </div>
      {sel && (
        <div className="flex flex-wrap gap-4" data-testid="tl-selected">
          <div style={{ ...box, borderColor: TONE[sel.type].solid, flex: "999 1 440px" }} className="min-w-0 rounded-2xl border p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <Chip kind={sel.type}>{nameOf(sel)}{sel.label && sel.type !== "open" ? ` · ${sel.label}` : ""}</Chip>
              <span style={{ color: COLORS.textMuted }} className="text-[13px]">Sits at {clock(sel.at)} to {clock(sel.at + sel.seconds)} on your timeline · {sel.estimated ? "about " : ""}{len(sel.seconds)}</span>
            </div>
            {sel.type === "vo" ? voBody(sel) : (
              <React.Fragment>
                {sel.sourceIn != null && (
                  <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
                    {[["In, in the source", srcClock(sel.sourceIn)], ["Out, in the source", srcClock(sel.sourceOut)], ["Length", len(sel.seconds)]].map(([l, v]) => (
                      <div key={l} style={{ backgroundColor: COLORS.bg, borderColor: COLORS.border }} className="rounded-xl border px-3 py-2.5 flex flex-col gap-0.5">
                        <span style={{ color: COLORS.textMuted }} className="text-[11px]">{l}</span>
                        <span style={{ color: COLORS.textPrimary, fontVariantNumeric: "tabular-nums" }} className="text-lg font-bold">{v}</span>
                      </div>
                    ))}
                  </div>
                )}
                {sel.quote && <p style={{ color: "#C9CED8" }} className="text-[15px] leading-relaxed">"{sel.quote}"</p>}
                {clipFacts(sel)}
              </React.Fragment>
            )}
          </div>
          <div style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border, flex: "1 1 260px" }} className="min-w-0 rounded-2xl border p-4 sm:p-5 flex flex-col gap-2.5">
            <Label>Around it</Label>
            <span style={{ color: COLORS.textPrimary }} className="text-sm leading-relaxed">Before: {prev ? `${nameOf(prev)}${prev.type === "vo" ? ` — ends "…${(prev.text || "").split(/\s+/).slice(-6).join(" ")}"` : ""}` : "nothing, this opens the video"}</span>
            <span style={{ color: COLORS.textPrimary }} className="text-sm leading-relaxed">After: {next ? nameOf(next) : "nothing, this ends the video"}</span>
            {plan.withAudio < plan.voCount && <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">Times move once audio is made, because estimated voice-over lengths are replaced by real ones.</span>}
            {!plan.hasTimecodes && <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">This transcript has no timestamps, so clips are found by their first and last words only.</span>}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <section style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border }} className="rounded-2xl border p-4 sm:p-5 flex flex-col gap-4">
      {header}
      {view === "timeline" ? timelineView : packageView}
    </section>
  );
}
