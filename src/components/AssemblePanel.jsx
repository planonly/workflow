import React, { useState, useEffect, useRef, useMemo } from "react";
import { COLORS } from "../lib/core";
import { len, searchUrl, WHERE_LABEL, soundSlot } from "../lib/voPlan";
import { putAsset, putAbout, dropAsset, listAssets, describeFile } from "../lib/assetStore";
import FilesKept from "./FilesKept";
import PhotoFinder from "./PhotoFinder";
import { TW, TH, DESK_NAME, drawThumb, thumbDefaults, LAYOUTS, LAYOUT_NAME, photoSlots } from "../lib/thumbTemplates";
import { THUMB_STYLES, THUMB_COLORS, styleSlots, wordsOf, drawStyle, faceAt } from "../lib/thumbStyles";
import { shortFontsReady } from "../lib/shortVideo";
import { loadPeople, searchPeople } from "../lib/congressId";

const OR = "#FF5A26";
const card = { backgroundColor: COLORS.bg, borderColor: COLORS.border };

// How to recognise the right picture: framing, the details that make it right, when it's from, what would be
// wrong, and the next best thing. For editors who haven't read the story.
export function LookNote({ look }) {
  if (!look || typeof look !== "object") return null;
  const rows = [["Frame", look.frame], ["Look for", look.detail], ["From", look.when], ["Not", look.avoid], ["If not found", look.else]].filter(([, v]) => v && String(v).trim());
  if (!rows.length) return null;
  return (
    <div className="flex flex-col gap-0.5 rounded-lg px-2.5 py-1.5" style={{ backgroundColor: "rgba(255,255,255,0.04)" }} data-testid="look-note">
      {rows.map(([k, v]) => <p key={k} className="text-[12px] leading-snug" style={{ color: COLORS.textMuted }}><span className="font-bold" style={{ color: k === "Not" ? OR : COLORS.textPrimary }}>{k}:</span> {v}</p>)}
    </div>
  );
}

// The editor's files for a package (footage, photos, source video, music), kept in this browser.
export function useAssets(packageId, verticalFor, setVertical, sharedId, title = "") {
  const pkg = packageId || "unsaved";
  // a Hill Desk moment: the source video is the same hearing for every moment, so it's kept once per task
  const home = (slot) => (sharedId && slot === "source" ? sharedId : pkg);
  const [files, setFiles] = useState({});
  const [err, setErr] = useState(""), [saves, setSaves] = useState(0);
  useEffect(() => {
    let on = true;
    Promise.all([listAssets(pkg), sharedId ? listAssets(sharedId) : Promise.resolve({})]).then(([f, sh]) => {
      if (!on) return;
      const all = { ...(f || {}) };
      // the task's shared source video wins; a package that kept its own (made before sharing) still has it
      if (sharedId && sh && sh.source) all.source = sh.source;
      setFiles(all);
    }).catch(() => {});
    return () => { on = false; };
  }, [pkg, sharedId]);
  const save = async (slot, rec) => { setFiles((f) => ({ ...f, [slot]: rec })); try { await putAsset(home(slot), slot, rec); setSaves((n) => n + 1); putAbout(home(slot), { title, taskId: sharedId ? String(sharedId).replace(/^hill:/, "") : "" }).catch(() => {}); } catch (e) { setErr("This browser couldn't keep the file (storage full?). It works until the page reloads."); } };
  const add = async (slot, file, opts = {}) => {
    if (!file) return null;
    setErr("");
    const d = await describeFile(file);
    if (opts.accept && !opts.accept.includes(d.kind)) { setErr(`${file.name} isn't ${opts.accept.join(" or ")}.`); return null; }
    const prev = files[slot] || {};
    await save(slot, { ...d, name: file.name, type: file.type, size: file.size, blob: file, at: Date.now(), source: opts.source != null ? opts.source : prev.source || "" });
    // a vertical photo or clip goes in a Pillar unless the editor already chose
    if (opts.shot && d.w && d.h && d.h > d.w && verticalFor && !verticalFor(slot)) setVertical(slot, "pillar");
    return d;
  };
  const update = (slot, patch) => { const rec = files[slot]; if (rec) save(slot, { ...rec, ...patch }); };
  const drop = async (slot) => { setFiles((f) => { const { [slot]: _x, ...rest } = f; return rest; }); try { await dropAsset(home(slot), slot); } catch (e) { /* gone */ } };
  return { pkg, homes: [pkg, ...(sharedId ? [sharedId] : [])], saves, files, add, update, drop, err };
}

// One file slot: the file, its source (printed on screen as the credit), and for shots the vertical choice.
// A video on V2: which part of it plays. The editor scrubs it and sets an in point (and an out point if they
// want); the shot uses its length from the in point, and anything past that isn't used. Nothing is cut from the file.
function Trimmer({ f, need, rate = 1, onSet }) {
  const vRef = useRef(null);
  const [url, setUrl] = useState("");
  const [t, setT] = useState(f.inAt || 0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => { const u = URL.createObjectURL(f.blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [f.blob]);
  const dur = f.duration || (vRef.current && vRef.current.duration) || 0;
  const inAt = f.inAt || 0, outAt = f.outAt != null ? f.outAt : null;
  const end = outAt != null ? outAt : dur;
  const range = Math.max(0, end - inAt);
  const used = Math.min(range, need || range);
  const go = (v) => { const x = Math.max(0, Math.min(dur || 0, v)); setT(x); if (vRef.current) vRef.current.currentTime = x; };
  useEffect(() => { go(inAt); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  const pct = (v) => `${dur ? (v / dur) * 100 : 0}%`;
  const fmt = (v) => `${Math.floor(v / 60)}:${(v % 60).toFixed(1).padStart(4, "0")}`;
  const setIn = () => onSet({ inAt: Math.round(t * 10) / 10, ...(outAt != null && outAt <= t ? { outAt: null } : {}) });
  const setOut = () => { if (t > inAt + 0.2) onSet({ outAt: Math.round(t * 10) / 10 }); };
  const onKey = (e) => { if (e.key === "i" || e.key === "I") { e.preventDefault(); e.stopPropagation(); setIn(); } if (e.key === "o" || e.key === "O") { e.preventDefault(); e.stopPropagation(); setOut(); } };
  return (
    <div className="flex flex-col gap-2" onKeyDown={onKey} data-testid="trimmer">
      <div className="flex gap-3 flex-wrap items-start">
        <video ref={vRef} src={url} muted playsInline onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onPause={() => setPlaying(false)} onPlay={() => setPlaying(true)}
          style={{ width: 320, maxWidth: "100%", aspectRatio: "16 / 9", background: "#000", borderRadius: 8 }} />
        <div className="flex flex-col gap-1.5 min-w-[220px] flex-1 text-xs" style={{ color: COLORS.textMuted }}>
          <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-semibold">Which part of this video plays</span>
          <span>This shot is <b style={{ color: COLORS.textPrimary }}>{((need || 0) / rate).toFixed(1)}s</b> on the timeline{rate !== 1 ? `, so at ${rate}× it uses ${(need || 0).toFixed(1)}s of the video` : ""}. It plays from your in point{outAt != null ? " to your out point" : ""}.</span>
          {range > (need || 0) + 0.05 && <span>Your part is {range.toFixed(1)}s, so the last {(range - need).toFixed(1)}s aren't used.</span>}
          {range + 0.05 < (need || 0) && <span style={{ color: OR }}>Your part is only {range.toFixed(1)}s: the last frame holds for {((need - range) / rate).toFixed(1)}s. Set the in point earlier, or the out point later.</span>}
          <span>Keys: <b>I</b> in, <b>O</b> out (click the video first).</span>
        </div>
      </div>
      <div className="relative h-7 rounded-md" style={{ background: "rgba(255,255,255,0.06)" }}>
        <div className="absolute top-0 bottom-0 rounded-md" style={{ left: pct(inAt), width: pct(range), background: "rgba(96,165,250,0.18)" }} title="your part" />
        <div className="absolute top-0 bottom-0 rounded-md" style={{ left: pct(inAt), width: pct(used), background: "rgba(96,165,250,0.55)" }} title="what plays" />
        <div className="absolute top-0 bottom-0" style={{ left: pct(t), width: 2, marginLeft: -1, background: "#3B8EF0" }} />
        <input type="range" min="0" max={dur || 0} step="0.04" value={t} onChange={(e) => go(Number(e.target.value))} aria-label="Scrub the video" className="absolute inset-0 w-full opacity-0 cursor-pointer" />
      </div>
      <div className="flex items-center gap-2 flex-wrap text-xs">
        <button type="button" onClick={() => { const v = vRef.current; if (!v) return; if (v.paused) v.play().catch(() => {}); else v.pause(); }} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className="rounded-lg border px-2.5 py-1 font-semibold">{playing ? "Pause" : "Play"}</button>
        <span style={{ color: COLORS.textPrimary }} className="font-mono tabular-nums">{fmt(t)}</span>
        <button type="button" onClick={setIn} style={{ backgroundColor: "#60A5FA", color: "#06182E" }} className="rounded-lg px-2.5 py-1 font-bold" data-testid="trim-in">Set in · {fmt(inAt)}</button>
        <button type="button" onClick={setOut} style={{ borderColor: "#60A5FA", color: "#93C5FD" }} className="rounded-lg border px-2.5 py-1 font-bold" data-testid="trim-out">Set out{outAt != null ? ` · ${fmt(outAt)}` : ""}</button>
        {outAt != null && <button type="button" onClick={() => onSet({ outAt: null })} style={{ color: COLORS.textMuted }} className="underline">no out point</button>}
        <button type="button" onClick={() => go(inAt)} style={{ color: COLORS.textMuted }} className="underline">go to in</button>
      </div>
    </div>
  );
}

// A source clip (or the cold open): its in and out points set against the source video itself. Scrub, play,
// set in and out; the clip's length follows and everything after it on the timeline moves with it.
export function ClipTrimmer({ f, clip, name, onSet, onReset }) {
  const vRef = useRef(null);
  const [url, setUrl] = useState("");
  const [t, setT] = useState(clip.sourceIn || 0);
  const [playing, setPlaying] = useState(false);
  const [dur, setDur] = useState(f.duration || 0);
  const stopAt = useRef(null);
  useEffect(() => { const u = URL.createObjectURL(f.blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [f.blob]);
  const inAt = clip.sourceIn != null ? clip.sourceIn : 0, outAt = clip.sourceOut != null ? clip.sourceOut : inAt + (clip.seconds || 5);
  const go = (v) => { const x = Math.max(0, Math.min(dur || 1e9, v)); setT(x); if (vRef.current) vRef.current.currentTime = x; };
  useEffect(() => { if (url) setTimeout(() => go(inAt), 50); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  const pct = (v) => `${dur ? (v / dur) * 100 : 0}%`;
  const fmt = (v) => { const s = Math.max(0, v); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${(s % 60).toFixed(1).padStart(4, "0")}`; };
  const setIn = () => { if (t < outAt - 0.3) onSet(t, outAt); else onSet(t, t + (outAt - inAt)); };
  const setOut = () => { if (t > inAt + 0.3) onSet(inAt, t); };
  const playPart = () => { const v = vRef.current; if (!v) return; stopAt.current = outAt; v.currentTime = inAt; v.muted = false; v.play().catch(() => {}); };
  const onTime = (e) => { const v = e.currentTarget; setT(v.currentTime); if (stopAt.current != null && v.currentTime >= stopAt.current) { v.pause(); stopAt.current = null; } };
  const onKey = (e) => {
    const k = e.key;
    if (k === "i" || k === "I") { e.preventDefault(); e.stopPropagation(); setIn(); }
    else if (k === "o" || k === "O") { e.preventDefault(); e.stopPropagation(); setOut(); }
    else if (k === " ") { e.preventDefault(); e.stopPropagation(); const v = vRef.current; if (v) { if (v.paused) { v.muted = false; v.play().catch(() => {}); } else v.pause(); } }
    else if (k === "ArrowLeft" || k === "ArrowRight") { e.preventDefault(); e.stopPropagation(); go(t + (k === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 1 : 1 / 30)); }
  };
  return (
    <div style={{ ...card }} className="rounded-xl border px-3 py-3 flex flex-col gap-2" tabIndex={0} onKeyDown={onKey} data-testid="clip-trimmer">
      <div className="flex gap-3 flex-wrap items-start">
        <video ref={vRef} src={url} playsInline onTimeUpdate={onTime} onLoadedMetadata={(e) => setDur(e.currentTarget.duration || f.duration || 0)} onPause={() => setPlaying(false)} onPlay={() => setPlaying(true)}
          style={{ width: 400, maxWidth: "100%", aspectRatio: "16 / 9", background: "#000", borderRadius: 8 }} />
        <div className="flex flex-col gap-1.5 min-w-[220px] flex-1 text-xs" style={{ color: COLORS.textMuted }}>
          <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-semibold">Where {name.toLowerCase()} starts and ends in {clip.own ? "your file" : "the source"}</span>
          <span>Now <b style={{ color: COLORS.textPrimary }}>{fmt(inAt)}</b> to <b style={{ color: COLORS.textPrimary }}>{fmt(outAt)}</b> · {(outAt - inAt).toFixed(1)}s on the timeline.</span>
          <span>Find the first word, press <b>Set in</b>; find the last, press <b>Set out</b>. Everything after this clip moves with it.</span>
          <span>Keys (click here first): <b>Space</b> play, <b>← →</b> a frame (Shift: a second), <b>I</b> in, <b>O</b> out.</span>
        </div>
      </div>
      <div className="relative h-7 rounded-md" style={{ background: "rgba(255,255,255,0.06)" }}>
        <div className="absolute top-0 bottom-0 rounded-md" style={{ left: pct(inAt), width: pct(outAt - inAt), background: "rgba(242,120,75,0.6)" }} title="the clip" />
        <div className="absolute top-0 bottom-0" style={{ left: pct(t), width: 2, marginLeft: -1, background: "#3B8EF0" }} />
        <input type="range" min="0" max={dur || 0} step="0.033" value={t} onChange={(e) => go(Number(e.target.value))} aria-label="Scrub the source video" className="absolute inset-0 w-full opacity-0 cursor-pointer" />
      </div>
      <div className="flex items-center gap-2 flex-wrap text-xs">
        <button type="button" onClick={() => { const v = vRef.current; if (!v) return; if (v.paused) { v.muted = false; v.play().catch(() => {}); } else v.pause(); }} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className="rounded-lg border px-2.5 py-1 font-semibold">{playing ? "Pause" : "Play"}</button>
        <button type="button" onClick={playPart} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className="rounded-lg border px-2.5 py-1 font-semibold" data-testid="clip-play-part">Play the clip</button>
        <span style={{ color: COLORS.textPrimary }} className="font-mono tabular-nums">{fmt(t)}</span>
        <button type="button" onClick={setIn} style={{ backgroundColor: "#F2784B", color: "#2A1200" }} className="rounded-lg px-2.5 py-1 font-bold" data-testid="clip-in">Set in · {fmt(inAt)}</button>
        <button type="button" onClick={setOut} style={{ borderColor: "#F2784B", color: "#F7A27F" }} className="rounded-lg border px-2.5 py-1 font-bold" data-testid="clip-out">Set out · {fmt(outAt)}</button>
        <button type="button" onClick={() => go(inAt)} style={{ color: COLORS.textMuted }} className="underline">go to in</button>
        <button type="button" onClick={() => go(outAt)} style={{ color: COLORS.textMuted }} className="underline">go to out</button>
        {onReset && <button type="button" onClick={onReset} style={{ color: COLORS.textMuted }} className="underline ml-auto">back to Clip Studio's points</button>}
      </div>
    </div>
  );
}

export function FileSlot({ assets, slot, label, sub, accept, shot, finds, look = null, what = "", noteBelow = false, verticalFor, setVertical, askSource = true, need = null, rate = 1, sharedBy = 0, onRemove = null, onPick = null }) {
  const { files, add, update, drop } = assets;
  const f = files[slot];
  const inputRef = useRef(null);
  const [src, setSrc] = useState((f && f.source) || "");
  useEffect(() => { setSrc((f && f.source) || ""); }, [f && f.source, slot]); // eslint-disable-line react-hooks/exhaustive-deps
  const vert = shot && verticalFor && verticalFor(slot);
  // the source video is behind several clips at once: say so before changing it for all of them
  const put = (file) => { if (!file) return; if (onPick) { onPick(file); return; } if (f && sharedBy > 1 && !window.confirm(`This replaces the source video behind all ${sharedBy} clips on this timeline, not just one. To change one clip, select it and use "Replace this clip".\n\nReplace it for all of them?`)) return; add(slot, file, { accept, shot }); };
  const takeOut = () => { if (onRemove) { onRemove(); return; } if (sharedBy > 1 && !window.confirm(`This takes the source video out from behind all ${sharedBy} clips on this timeline. Take it out?`)) return; drop(slot); };
  return (
    <div style={{ ...card, borderStyle: f ? "solid" : "dashed" }} className="rounded-xl border px-3 py-2.5 flex flex-col gap-2"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); put(e.dataTransfer.files && e.dataTransfer.files[0]); }} data-testid={`slot-${slot}`}>
      <div className="flex gap-3 items-center">
        <button type="button" onClick={() => inputRef.current && inputRef.current.click()} className="shrink-0 rounded-lg overflow-hidden flex items-center justify-center"
          style={{ width: 88, height: 50, backgroundColor: f && f.thumb ? "#000" : "transparent", border: f && f.thumb ? "none" : `1px dashed ${COLORS.border}` }} aria-label={f ? `Change the file for ${label}` : `Add a file for ${label}`}>
          {f && f.thumb ? <img src={f.thumb} alt="" style={{ maxWidth: "100%", maxHeight: "100%" }} /> : <span style={{ color: COLORS.textMuted }} className="text-[11px]">{f ? f.kind || "file" : "Add"}</span>}
        </button>
        <input ref={inputRef} type="file" accept={accept.map((k) => `${k === "photo" ? "image" : k}/*`).join(",")} className="hidden" onChange={(e) => { put(e.target.files && e.target.files[0]); e.target.value = ""; }} />
        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
          <p style={{ color: COLORS.textPrimary }} className="text-sm font-semibold truncate">{label}</p>
          <p style={{ color: COLORS.textMuted }} className="text-xs">
            {sub}{f ? ` · ${f.name}${f.duration ? ` · ${len(f.duration)}` : ""}${f.w ? ` · ${f.w}×${f.h}` : ""}` : `${sub ? " · " : ""}drop a file or click Add`}
            {f && f.unreadable ? " · this browser can't read it" : ""}
          </p>
          {vert ? <p className="text-xs" style={{ color: OR }}>Vertical: goes in a {vert === "strip" ? "window beside the strip" : "Pillar"} · <button type="button" className="underline" onClick={() => setVertical(slot, vert === "strip" ? "pillar" : "strip")}>{vert === "strip" ? "use Pillar" : "use With strip"}</button> · <button type="button" className="underline" onClick={() => setVertical(slot, "")}>full frame</button></p> : null}
        </div>
        {f ? <button type="button" onClick={takeOut} className="text-xs underline shrink-0" style={{ color: COLORS.textMuted }}>{sharedBy > 1 ? `Remove from all ${sharedBy}` : "Remove"}</button> : <span className="text-xs shrink-0" style={{ color: COLORS.orange }}>Empty</span>}
      </div>
      {f && askSource && (
        <label className="flex items-center gap-2">
          <span style={{ color: src.trim() ? COLORS.textMuted : OR }} className="text-xs font-bold shrink-0">Source</span>
          <input value={src} onChange={(e) => setSrc(e.target.value)} onBlur={() => { if (src.trim() !== ((f && f.source) || "")) update(slot, { source: src.trim() }); }}
            placeholder="Who it's from: Reuters, AP Photo / Jane Doe, C-SPAN, X / @handle" style={{ backgroundColor: "transparent", borderColor: src.trim() ? COLORS.border : OR, color: COLORS.textPrimary }} className="flex-1 min-w-0 rounded-lg border px-2.5 py-1 text-xs" />
        </label>
      )}
      {f && askSource && !src.trim() && <p style={{ color: OR }} className="text-[11px]">Add where this came from: it prints on screen as the credit.</p>}
      {f && shot && f.kind === "video" && f.blob && !f.unreadable && <Trimmer f={f} need={need} rate={rate} onSet={(patch) => update(slot, patch)} />}
      {!f && !noteBelow && <LookNote look={look} />}
      {accept.includes("photo") && shot && !onPick && <PhotoFinder finds={finds} look={look} label={what || label} again={!!f} onPick={(file, source) => add(slot, file, { accept, shot, source })} />}
      {!f && finds && finds.length > 0 && <div className="flex gap-1.5 flex-wrap">{finds.slice(0, 3).map((x) => <a key={x.q} href={searchUrl(x)} target="_blank" rel="noopener noreferrer" style={{ backgroundColor: "rgba(255,255,255,0.06)", color: COLORS.textMuted }} className="rounded-md px-2 py-0.5 text-[11px]"><span className="font-bold">{WHERE_LABEL[x.where] || "Search"}:</span> {x.q}</a>)}</div>}
    </div>
  );
}

// One clip on V1, on its own: swap it for another file (the source video and the other clips stay), choose
// whether the file's sound comes with it, or go back to the source clip.
export function ReplaceClip({ it, file, others = 0, onFile, onRestore, onMode, canPicture = true }) {
  const ref = useRef(null);
  const what = it.type === "open" ? "the cold open" : "this clip";
  const pick = <input ref={ref} type="file" accept="video/*,image/*" className="hidden" data-testid="clip-replace-file" onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) onFile(f); }} />;
  const photo = file && file.kind === "photo";
  const mode = (m, l) => (
    <button type="button" key={m} onClick={() => onMode(m)} aria-pressed={it.own.mode === m} data-testid={`clip-mode-${m}`}
      style={it.own.mode === m ? { backgroundColor: "rgba(59,142,240,0.16)", color: "#7DB6F7", borderColor: "#3B8EF0" } : { color: COLORS.textMuted, borderColor: COLORS.border }} className="rounded-lg border px-2.5 py-1 text-xs font-semibold">{l}</button>
  );
  return (
    <div style={card} className="rounded-xl border px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="clip-replace"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) onFile(f); }}>
      {pick}
      <button type="button" onClick={() => ref.current && ref.current.click()} style={{ backgroundColor: it.own ? "transparent" : "#60A5FA", color: it.own ? COLORS.textPrimary : "#06182E", borderColor: it.own ? COLORS.border : "#60A5FA" }} className="rounded-lg border px-3 py-1.5 text-xs font-bold" data-testid="clip-replace-go">{it.own ? "Use a different file" : `Replace ${what}`}</button>
      {it.own ? (
        <>
          {!photo && canPicture && file && <span className="flex items-center gap-1.5">{mode("full", "Its picture and sound")}{mode("picture", "Picture only, keep the source's words")}</span>}
          <button type="button" onClick={onRestore} style={{ color: COLORS.textMuted }} className="text-xs underline" data-testid="clip-restore">Back to the source clip</button>
          <span style={{ color: file ? COLORS.textMuted : OR }} className="text-xs w-full">{!file ? "The file for this clip isn't in this browser: add it again, or go back to the source clip." : it.own.mode === "picture" ? "Your picture plays over what the speaker says in the source." : "Your file plays with its own sound. If someone else is speaking now, change the name plate and check that the narration around it still fits."}</span>
        </>
      ) : <span style={{ color: COLORS.textMuted }} className="text-xs flex-1 min-w-[220px]">Drop a video or photo here. Only {what} changes{others ? `; the other ${others === 1 ? "clip keeps" : `${others} clips keep`} using the source video` : ""}.</span>}
    </div>
  );
}

// Above the timeline: how much is filled, the source video and the music.
export function FilesBar({ assets, plan, items, checks = [], onJump = null, finish = null }) {
  const { files, update, err } = assets;
  const shots = plan.shots || [];
  const onSource = items.filter((it) => (it.type === "clip" || it.type === "open") && soundSlot(it) === "source").length;
  const needsSource = onSource > 0;
  const own = (s) => files[s.id] || (s.fileOf && files[s.fileOf]);
  const filled = shots.filter(own).length;
  const total = shots.length + (needsSource ? 1 : 0);
  const done = filled + (needsSource && files.source ? 1 : 0);
  const noSource = shots.filter((s) => files[s.id] && !files[s.id].source).length;
  const unreadable = Object.values(files).filter((f) => f && f.unreadable).length;
  const music = files.music;
  return (
    <div style={card} className="rounded-2xl border p-4 flex flex-col gap-3" data-testid="vo-files">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p style={{ color: COLORS.textPrimary }} className="text-sm font-bold">Files</p>
        <span style={{ color: COLORS.textMuted }} className="text-xs">{done} of {total} filled{noSource ? ` · ${noSource} without a source` : ""} · click a Footage & photos block to add its file</span>
      </div>
      <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "rgba(255,255,255,0.08)" }}><div style={{ width: `${total ? Math.round((done / total) * 100) : 0}%`, backgroundColor: OR, height: "100%" }} /></div>
      {checks.length > 0 && (
        <div className="flex flex-col gap-1" data-testid="vo-finish">
          <p style={{ color: COLORS.textPrimary }} className="text-xs font-bold">{checks.every((c) => c.ok) ? "Ready to finish: nothing missing." : `To finish the video: ${checks.filter((c) => !c.ok).length} thing${checks.filter((c) => !c.ok).length > 1 ? "s" : ""} left`}</p>
          {checks.map((c) => (
            <div key={c.key} className="flex items-baseline gap-2 text-xs">
              <span aria-hidden="true" style={{ color: c.ok ? "#4FD1A5" : OR, width: 12, display: "inline-block" }}>{c.ok ? "✓" : "●"}</span>
              <span style={{ color: c.ok ? COLORS.textMuted : COLORS.textPrimary }} className="min-w-0">{c.label}{c.detail ? <span style={{ color: COLORS.textMuted }}> · {c.detail}</span> : null}</span>
              {!c.ok && c.jump && onJump && <button type="button" onClick={() => onJump(c.jump)} className="underline shrink-0" style={{ color: OR }}>Show me</button>}
            </div>
          ))}
        </div>
      )}
      {finish && (
        <div className="flex flex-col gap-1.5" data-testid="vo-make-video">
          {finish.busy ? (
            <>
              <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "rgba(255,255,255,0.08)" }}><div style={{ width: `${Math.round((finish.busy.progress || 0) * 100)}%`, backgroundColor: OR, height: "100%" }} /></div>
              <div className="flex items-center justify-between gap-3"><span style={{ color: COLORS.textMuted }} className="text-xs">{finish.busy.stage} {Math.round((finish.busy.progress || 0) * 100)}% · keep this tab open</span>
                <button type="button" onClick={finish.cancel} className="text-xs underline" style={{ color: COLORS.textMuted }}>Cancel</button></div>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={finish.make} style={{ backgroundColor: OR, color: "#0B0B0C" }} className="rounded-lg px-4 py-2 text-sm font-bold">Make the finished video (MP4)</button>
              {finish.as && finish.setAs && (
                <span className="flex items-center gap-2" data-testid="vo-export-settings">
                  <select value={finish.as.size} onChange={(e) => finish.setAs({ size: Number(e.target.value) })} data-testid="vo-export-size" style={{ backgroundColor: COLORS.bg, color: COLORS.textPrimary, borderColor: COLORS.border }} className="rounded-lg border px-2 py-1.5 text-xs font-semibold">
                    <option value={720}>720p</option><option value={1080}>1080p</option><option value={2160}>4K</option>
                  </select>
                  <select value={finish.as.fps} onChange={(e) => finish.setAs({ fps: Number(e.target.value) })} data-testid="vo-export-fps" style={{ backgroundColor: COLORS.bg, color: COLORS.textPrimary, borderColor: COLORS.border }} className="rounded-lg border px-2 py-1.5 text-xs font-semibold">
                    <option value={24}>24 fps</option><option value={25}>25 fps</option><option value={30}>30 fps</option><option value={60}>60 fps</option>
                  </select>
                </span>
              )}
              <span style={{ color: COLORS.textMuted }} className="text-xs">{(() => { const a = finish.as || { size: 1080, fps: 30 }; const px = a.size >= 2160 ? "3840×2160" : a.size <= 720 ? "1280×720" : "1920×1080"; const slow = (a.size >= 2160 ? 4 : a.size <= 720 ? 0.6 : 1) * (a.fps / 30); return `Everything on the timeline, in one ${px} file at ${a.fps} fps. ${slow >= 2 ? `About ${Math.round(slow)}× as long to make as 1080p at 30 fps.` : "Takes a few minutes."} Chrome or Edge on a computer.`; })()}</span>
            </div>
          )}
          {finish.note && <p style={{ color: /^Downloaded\.$/.test(finish.note) ? "#4FD1A5" : OR }} className="text-xs font-semibold">{finish.note}</p>}
        </div>
      )}
      <div className="grid gap-2 md:grid-cols-2">
        {needsSource && <FileSlot assets={assets} slot="source" label="Source video" sub={`${onSource} clip${onSource > 1 ? "s are" : " is"} cut from it`} accept={["video"]} askSource={false} sharedBy={onSource} />}
        <FileSlot assets={assets} slot="music" label="Music (optional)" sub="ducks under the voice and clips" accept={["audio"]} askSource={false} />
      </div>
      {music && (
        <label className="flex items-center gap-3">
          <span style={{ color: COLORS.textMuted }} className="text-xs">Music level</span>
          <input type="range" min="0" max="100" step="5" value={music.level == null ? 50 : music.level} onChange={(e) => update("music", { level: +e.target.value })} className="flex-1" />
          <span style={{ color: COLORS.textMuted, fontVariantNumeric: "tabular-nums" }} className="text-xs w-8">{music.level == null ? 50 : music.level}</span>
        </label>
      )}
      <FilesKept pkgs={assets.homes} bump={assets.saves} />
      <p style={{ color: COLORS.textMuted }} className="text-xs">Files stay in this browser on this computer; nothing is uploaded. Empty slots show the plate and graphics only.{music ? " Use music the channel is licensed for: a Content ID claim can take the video's revenue." : ""}</p>
      {unreadable > 0 && <p style={{ color: OR }} className="text-xs font-semibold">{unreadable} file{unreadable > 1 ? "s" : ""} can't be read in this browser (often iPhone HEVC or ProRes): convert to MP4 (H.264), or use them in Premiere.</p>}
      {err && <p style={{ color: OR }} className="text-xs font-semibold">{err}</p>}
    </div>
  );
}

// what the editor can change on a thumbnail; every change shows on all the looks at once
function ThumbControls({ look, o, edit, set, setPhoto, hooks, place, ideas }) {
  const words = wordsOf(String(o.text || "").replace(/\n/g, " ")), hl = o.hl || [];
  const [text, setText] = useState(o.text || "");
  useEffect(() => { setText(o.text || ""); }, [o.text]);
  const chip = (on) => ({ style: on ? { backgroundColor: "rgba(59,142,240,0.16)", color: "#7DB6F7", borderColor: "#3B8EF0" } : { color: COLORS.textMuted, borderColor: COLORS.border }, className: "rounded-lg border px-2.5 py-1 text-xs font-semibold" });
  const Row = ({ label, children }) => <div className="flex items-center gap-2 flex-wrap"><span style={{ color: COLORS.textMuted, width: 78 }} className="text-xs shrink-0">{label}</span>{children}</div>;
  const field = { backgroundColor: COLORS.bg, borderColor: COLORS.border, color: COLORS.textPrimary };
  const photo = (k) => { const q = o[k] || {}; return (
    <>
      <input type="range" min="50" max="300" value={Math.round((q.s || 1) * 100)} onChange={(e) => setPhoto(k, { ...q, s: Number(e.target.value) / 100 })} aria-label="Photo zoom" data-testid={`thumb-zoom-${k}`} style={{ width: 130, accentColor: "#3B8EF0" }} />
      <span style={{ color: COLORS.textMuted }} className="text-[11px] w-9">{Math.round((q.s || 1) * 100)}%</span>
      <button type="button" onClick={() => setPhoto(k, { ...q, flip: !q.flip })} aria-pressed={!!q.flip} {...chip(!!q.flip)}>Flip</button>
      {(q.s || q.x || q.y || q.flip) && <button type="button" onClick={() => setPhoto(k, null)} className="text-xs underline" style={{ color: COLORS.textMuted }}>reset</button>}
    </>); };
  const n = Object.keys(edit).filter((k) => k !== "style").length;
  return (
    <div className="flex flex-col gap-2.5" data-testid="thumb-controls">
      {(hooks.length > 1 || ideas) && Row({ label: "Ideas", children: [...hooks.map((h) => <button type="button" key={h.text} onClick={() => set({ text: h.text, hl: h.hl })} {...chip(edit.text === h.text)}>{h.text}</button>), ideas && <button type="button" key="more" disabled={ideas.busy} onClick={ideas.more} data-testid="thumb-more-ideas" title="Clip Studio writes three new hooks for this video" style={{ color: "#7DB6F7" }} className="px-1.5 py-1 text-xs font-semibold underline disabled:opacity-50">{ideas.busy ? "Writing…" : "New ideas"}</button>, ideas && ideas.error && <span key="err" style={{ color: OR }} className="text-xs">{ideas.error}</span>] })}
      {Row({ label: "Words", children: <textarea value={text} rows={2} maxLength={80} data-testid="thumb-words" placeholder="2 to 4 words. A new line starts a new row" onChange={(e) => { const t = e.target.value, c = wordsOf(t).length; setText(t); set({ text: t, hl: edit.picked ? hl.filter((i) => i < c) : Array.from({ length: Math.floor(c / 2) }, (_, i) => c - Math.floor(c / 2) + i) }); }} style={field} className="flex-1 min-w-[220px] rounded-lg border px-2.5 py-1.5 text-sm font-semibold uppercase" /> })}
      {look !== "banner" && words.length > 0 && Row({ label: "In colour", children: words.map((w, i) => { const on = hl.includes(i); return <button type="button" key={`${w}-${i}`} aria-pressed={on} data-testid={`thumb-hl-${i}`} onClick={() => set({ text: o.text, picked: true, hl: on ? hl.filter((x) => x !== i) : [...hl, i].sort((a, b) => a - b) })} style={on ? { backgroundColor: o.color, color: "#0B0B0C", borderColor: o.color } : { color: COLORS.textPrimary, borderColor: COLORS.border }} className="rounded-lg border px-2 py-1 text-xs font-bold uppercase">{w}</button>; }) })}
      {Row({ label: "Colour", children: THUMB_COLORS.map(([c, name]) => <button type="button" key={c} onClick={() => set({ color: c })} aria-label={name} title={name} aria-pressed={o.color === c} style={{ width: 26, height: 26, borderRadius: 7, backgroundColor: c, border: `2px solid ${o.color === c ? "#3B8EF0" : "transparent"}` }} />) })}
      {Row({ label: "Text size", children: <><input type="range" min="60" max="140" value={Math.round((o.size || 1) * 100)} onChange={(e) => set({ size: Number(e.target.value) / 100 })} aria-label="Text size" data-testid="thumb-size" style={{ width: 130, accentColor: "#3B8EF0" }} /><span style={{ color: COLORS.textMuted }} className="text-[11px] w-9">{Math.round((o.size || 1) * 100)}%</span></> })}
      {Row({ label: "Text sits", children: <>
        {[["left", "Left"], ...(["side", "paper"].includes(look) ? [] : [["center", "Centre"]]), ["right", "Right"]].map(([k, l]) => <button type="button" key={k} onClick={() => set({ h: k })} aria-pressed={(o.h || "left") === k} data-testid={`thumb-h-${k}`} {...chip((o.h || "left") === k)}>{l}</button>)}
        {["full", "banner", "punch"].includes(look) && <><span style={{ width: 6 }} />{[["bottom", "Bottom"], ["top", "Top"]].map(([k, l]) => <button type="button" key={k} onClick={() => set({ v: k })} aria-pressed={(o.v || "bottom") === k} data-testid={`thumb-v-${k}`} {...chip((o.v || "bottom") === k)}>{l}</button>)}</>}</> })}
      {Row({ label: look === "split" ? "First photo" : "Photo", children: photo("photo") })}
      {look === "split" && Row({ label: "Second", children: photo("photo2") })}
      {Row({ label: "Photo look", children: [["natural", "Natural"], ["punchy", "Punchy"], ["dark", "Dark"], ["bw", "Black and white"]].map(([k, l]) => <button type="button" key={k} onClick={() => set({ look: k })} aria-pressed={(o.look || "natural") === k} data-testid={`thumb-look-filter-${k}`} {...chip((o.look || "natural") === k)}>{l}</button>) })}
      {Row({ label: "Extras", children: <>
        <button type="button" onClick={() => set({ logo: o.logo === false ? undefined : false })} aria-pressed={o.logo !== false} {...chip(o.logo !== false)}>Logo</button>
        <button type="button" onClick={() => set({ breaking: o.breaking ? undefined : true })} aria-pressed={!!o.breaking} data-testid="thumb-breaking" {...chip(!!o.breaking)}>Breaking</button>
        <button type="button" onClick={() => set({ arrow: o.arrow ? undefined : { x: 0.6, y: 0.4 } })} aria-pressed={!!o.arrow} data-testid="thumb-arrow" {...chip(!!o.arrow)}>Arrow</button>
        <button type="button" onClick={() => set({ circle: o.circle ? undefined : { x: 0.7, y: 0.4 } })} aria-pressed={!!o.circle} data-testid="thumb-circle" {...chip(!!o.circle)}>Circle</button></> })}
      {Row({ label: "Small line", children: <>
        <input value={o.place || ""} onChange={(e) => set({ place: e.target.value || undefined })} maxLength={26} placeholder={place ? `Over the words, e.g. ${place}` : "A few words over the headline"} aria-label="Small line over the words" data-testid="thumb-place" style={field} className="flex-1 min-w-[150px] rounded-lg border px-2.5 py-1 text-xs" /></> })}
      <div className="flex items-center gap-3"><span style={{ color: COLORS.textFaint }} className="text-[11px] flex-1">Drag the photo, the arrow or the circle on the picture to move it.</span>
        {n > 0 && <button type="button" onClick={() => set(Object.fromEntries(Object.keys(edit).filter((k) => k !== "style").map((k) => [k, undefined])))} className="text-xs underline" style={{ color: COLORS.textMuted }} data-testid="thumb-reset">Undo all my changes</button>}</div>
    </div>
  );
}

export function ThumbSection(props) { return <ThumbStudio {...props} />; }

function ThumbStudio({ desk, title, meta, short, strip, assets, packages = null, packageChosen = 0, packageWhy = "", onUsePackage = null, saved = null, onSave = null, ideas = null }) {
  const { files, add, drop } = assets;
  // the packaging is written with the video's metadata, in the viewer's order (thumbnail, title, first
  // seconds); the editor only adds the photos it asks for
  const pack = (meta && meta.packaging) || null;
  // the candidate being looked at (click one to see its thumbnail and title); the chosen one by default
  const [viewing, setViewing] = useState(null);
  const cand = Array.isArray(packages) && viewing != null && viewing !== packageChosen ? packages[viewing] : null;
  const fields = useMemo(() => {
    const t = cand ? cand.thumb : (pack && pack.thumb) || (meta && meta.thumb);
    const base = thumbDefaults(desk, { meta: meta || {}, strip, short, title });
    return t && typeof t === "object" ? { ...base, ...Object.fromEntries(Object.entries(t).filter(([, v]) => v !== "" && v != null)) } : base;
  }, [desk, meta, strip, short, title, pack, cand]);
  const layout = LAYOUTS[fields.layout] ? fields.layout : ({ hill: "faceoff", news: "photo", explainer: "number" })[desk];
  const asks = Array.isArray(fields.photos) ? fields.photos : [];
  // THE LOOKS: the layout Clip Studio chose when it's one of the special ones (two people, a quote, a number, a
  // document), then six ways to lay out the same photo. The editor's changes are kept on the package.
  const special = layout !== "photo";
  const looks = useMemo(() => [...(special ? ["house"] : []), ...Object.keys(THUMB_STYLES)], [special]);
  const [mine, setMine] = useState({}); // in a preview of another candidate, changes stay on screen only
  const edit = cand ? mine : saved || {};
  const set = (patch) => { const next = { ...edit, ...patch }; Object.keys(next).forEach((k) => next[k] === undefined && delete next[k]); if (cand || !onSave) setMine(next); else onSave(next); };
  // a photo's place and zoom belong to one look: what fits the full frame doesn't fit a column
  const setPhoto = (k, v) => { const all = edit.photos || {}, mineNow = { ...(all[look] || {}) }; if (v) mineNow[k] = v; else delete mineNow[k]; set({ photos: { ...all, [look]: mineNow } }); };
  const look = looks.includes(edit.style) ? edit.style : looks[0];
  // the words to choose from: the thumbnail decided with the video, then the other hooks written for it
  const hooks = useMemo(() => {
    const out = [], put = (t, hl) => { const text = String(t || "").toUpperCase().replace(/\s+/g, " ").trim(), n = wordsOf(text).length; if (!n || n > 7 || out.some((h) => h.text === text)) return; out.push({ text, hl: hl || Array.from({ length: Math.max(1, Math.floor(n / 2)) }, (_, i) => n - Math.max(1, Math.floor(n / 2)) + i) }); };
    if (layout === "photo") { const a = wordsOf(fields.line1).length, b = wordsOf(fields.line2).length; put(`${fields.line1 || ""} ${fields.line2 || ""}`, b ? Array.from({ length: b }, (_, i) => a + i) : null); }
    else if (layout === "custom") (fields.elements || []).filter((e) => e && e.type === "words").forEach((e) => put(Array.isArray(e.lines) ? e.lines.join(" ") : e.text));
    else if (layout === "number") put(`${fields.of ? `${fields.n} OF ${fields.of}` : fields.figure || fields.n || ""} ${fields.claim || ""}`);
    else { const q = String(fields.quote || fields.excerpt || "").replace(/^["“]|["”]$/g, ""); if (q) put(`“${q}”`); }
    if (!cand && meta && meta.thumbWords === "own") [meta.thumbnailTextShort, meta.thumbnailTextMedium, meta.thumbnailTextLong].forEach((t) => put(t));
    if (!out.length) put(wordsOf(title).slice(0, 4).join(" "));
    return out;
  }, [fields, layout, meta, title, cand]);
  // until the editor sets the words, each look shows a different hook, so the choice is of words as well as layout
  const optsFor = (key) => { const h = hooks[Math.max(0, looks.indexOf(key) - (special ? 1 : 0)) % Math.max(1, hooks.length)] || { text: "", hl: [] }; return { ...(edit.text == null ? h : {}), color: THUMB_COLORS[0][0], ...edit, ...((edit.photos || {})[key] || {}) }; };
  const o = optsFor(look);
  const slots = look === "house" ? photoSlots(layout, fields) : styleSlots(look);
  const [imgs, setImgs] = useState({});
  const [portraits, setPortraits] = useState({});
  const [note, setNote] = useState("");
  const canvasRef = useRef(null), miniRef = useRef(null);
  const drawLook = (ctx, key) => (key === "house" ? drawThumb(ctx, layout, fields, imgs, desk) : drawStyle(ctx, key, optsFor(key), imgs));
  const nameFor = (k) => (k === "a" ? fields.nameA : k === "b" ? fields.nameB : "");
  // people's official portraits from Congress ID, found by name (face-off and quote layouts)
  useEffect(() => {
    if (layout !== "faceoff" && layout !== "quote") { setPortraits({}); return undefined; }
    let on = true;
    loadPeople().then((people) => {
      const pick = (n) => { if (!n) return null; const h = searchPeople(people, n, 1)[0]; return h && h.photo ? h : null; };
      if (on) setPortraits({ a: pick(fields.nameA), b: layout === "faceoff" ? pick(fields.nameB) : null });
    }).catch(() => {});
    return () => { on = false; };
  }, [layout, fields.nameA, fields.nameB]);
  useEffect(() => {
    let on = true;
    (async () => {
      const out = {};
      for (const k of ["a", "b", "c"]) {
        const f = files[`thumb-${k}`];
        if (f && f.blob) { try { out[k] = await createImageBitmap(f.blob); } catch (e) { /* unreadable */ } }
        else if (portraits[k]) { try { const im = new Image(); im.crossOrigin = "anonymous"; im.src = portraits[k].photo; await im.decode(); out[k] = im; } catch (e) { /* unreachable */ } }
      }
      if (out.a) out.faceA = faceAt(out.a);
      if (out.b) out.faceB = faceAt(out.b);
      if (on) setImgs(out);
    })();
    return () => { on = false; };
  }, [files["thumb-a"], files["thumb-b"], files["thumb-c"], portraits]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let on = true;
    shortFontsReady().then(() => {
      if (!on || !canvasRef.current) return;
      drawLook(canvasRef.current.getContext("2d"), look);
      if (miniRef.current) { const m = miniRef.current.getContext("2d"); m.clearRect(0, 0, 336, 189); m.drawImage(canvasRef.current, 0, 0, 336, 189); }
    });
    return () => { on = false; };
  }, [layout, desk, fields, imgs, look, JSON.stringify(o)]); // eslint-disable-line react-hooks/exhaustive-deps
  // the small pictures of every look, redrawn a moment after the last change
  const tileRefs = useRef({});
  useEffect(() => {
    let on = true;
    const t = setTimeout(() => shortFontsReady().then(() => {
      const big = document.createElement("canvas"); big.width = TW; big.height = TH; const bc = big.getContext("2d");
      looks.forEach((k) => { const cv = tileRefs.current[k]; if (!on || !cv) return; bc.clearRect(0, 0, TW, TH); drawLook(bc, k); const x = cv.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(big, 0, 0, cv.width, cv.height); });
    }), 120);
    return () => { on = false; clearTimeout(t); };
  }, [layout, desk, fields, imgs, looks, hooks, JSON.stringify(edit)]); // eslint-disable-line react-hooks/exhaustive-deps
  // drag on the picture: the arrow or the circle if the pointer is on one, else the photo under it
  const dragRef = useRef(null);
  const BOX = { full: [1280, 720], punch: [1280, 720], side: [720, 720], paper: [670, 720], banner: [1280, 544], split: [705, 720] };
  const at = (e) => { const b = canvasRef.current.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
  const onDown = (e) => {
    if (look === "house") return;
    const [x, y] = at(e), near = (q, dx = 0) => q && Math.hypot((x - q.x) * 16, (y - q.y) * 9) < 1.6 + dx;
    const what = near(o.arrow, 0.6) ? "arrow" : near(o.circle) ? "circle" : look === "split" && x > 0.5 ? "photo2" : "photo";
    dragRef.current = { what, x, y, from: { x: 0, y: 0, ...(o[what] || {}) } }; e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    const d = dragRef.current; if (!d) return;
    const [x, y] = at(e), dx = x - d.x, dy = y - d.y, r3 = (v) => Math.round(v * 1000) / 1000;
    if (d.what === "arrow" || d.what === "circle") set({ [d.what]: { x: r3(Math.max(0.02, Math.min(0.98, d.from.x + dx))), y: r3(Math.max(0.02, Math.min(0.98, d.from.y + dy))) } });
    else { const [w, h] = BOX[look]; const lim = (v) => Math.max(-1, Math.min(1, v)); setPhoto(d.what, { ...d.from, x: r3(lim(d.from.x + (dx * TW) / w)), y: r3(lim(d.from.y + (dy * TH) / h)) }); }
  };
  const onUp = () => { dragRef.current = null; };
  const saveAs = (cv, name) => new Promise((res, rej) => { try { cv.toBlob((b) => { if (!b) { rej(new Error("empty")); return; } const url = URL.createObjectURL(b); const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => { URL.revokeObjectURL(url); }, 4000); res(); }, "image/png"); } catch (e) { rej(e); } });
  const base = `thumbnail-${String(title || "video").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50)}`;
  // every look that has its photos, one file each: ready for YouTube's thumbnail test
  const downloadAll = async () => {
    setNote("");
    for (const k of looks) {
      if ((k === "house" ? photoSlots(layout, fields) : styleSlots(k)).some((x) => !imgs[x])) continue;
      const cv = Object.assign(document.createElement("canvas"), { width: TW, height: TH }); drawLook(cv.getContext("2d"), k);
      try { await saveAs(cv, `${base}-${k}.png`); } catch (e) { setNote("One of the pictures can't be saved from here. Add the photo yourself and download again."); }
      await new Promise((x) => setTimeout(x, 350));
    }
  };
  const download = () => { if (canvasRef.current) { setNote(""); saveAs(canvasRef.current, `${base}.png`).catch(() => setNote("The Congress ID portrait can't be saved into a file from here. Add the photos yourself and download again.")); } };
  const missing = slots.filter((k) => !imgs[k]).length;
  const videoTitle = cand ? cand.title : (meta && meta.titleDescriptive) || title;
  return (
    <section className="flex flex-col gap-2" data-testid="vo-thumb">
      <p style={{ color: COLORS.textMuted }} className="text-[11px] font-bold tracking-[0.12em] uppercase">Packaging · {DESK_NAME[desk]} · {look === "house" ? LAYOUT_NAME[layout] : THUMB_STYLES[look]}</p>
      <div style={card} className="rounded-2xl border p-4 flex flex-col lg:flex-row gap-4">
        <div className="flex flex-col gap-3 shrink-0" style={{ width: "min(100%, 560px)" }}>
          <canvas ref={canvasRef} width={TW} height={TH} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} data-testid="thumb-canvas" title={look === "house" ? undefined : "Drag the photo to move it"}
            style={{ width: "100%", borderRadius: 10, cursor: look === "house" ? "default" : "move", touchAction: look === "house" ? undefined : "none" }} role="img" aria-label={`${DESK_NAME[desk]} thumbnail preview`} />
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(116px, 1fr))" }} data-testid="thumb-looks">
            {looks.map((k) => (
              <button type="button" key={k} onClick={() => set({ style: k })} aria-pressed={look === k} data-testid={`thumb-look-${k}`} style={{ borderColor: look === k ? OR : "transparent" }} className="rounded-lg border-2 p-0.5 flex flex-col gap-1 text-left">
                <canvas ref={(el) => { tileRefs.current[k] = el; }} width={320} height={180} style={{ width: "100%", borderRadius: 5, display: "block" }} aria-hidden="true" />
                <span style={{ color: look === k ? COLORS.textPrimary : COLORS.textMuted }} className="text-[11px] font-semibold px-0.5">{k === "house" ? LAYOUT_NAME[layout] : THUMB_STYLES[k]}</span>
              </button>
            ))}
          </div>
          {/* how the viewer meets it: the thumbnail small, the title beside it */}
          <div className="flex gap-3 items-start">
            <canvas width={336} height={189} ref={miniRef} style={{ width: 168, borderRadius: 6, flexShrink: 0 }} aria-hidden="true" />
            <div className="min-w-0 flex flex-col gap-1">
              <p style={{ color: COLORS.textPrimary }} className="text-sm font-semibold leading-snug">{videoTitle}</p>
              <p style={{ color: COLORS.textMuted }} className="text-xs">The Founding Press · as it shows in the feed</p>
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-3 min-w-0 flex-1">
          <p style={{ color: COLORS.textPrimary }} className="text-sm font-semibold">{missing ? (missing > 1 ? "Add the photos the thumbnail is waiting for." : "Add the photo, then download.") : "Ready to download."}</p>
          <div className="flex flex-col gap-2">
            {slots.map((k) => {
              const slot = `thumb-${k}`, ask = asks.find((x) => x && (x.slot || "a") === k) || {};
              const who = nameFor(k), portrait = portraits[k];
              const label = ask.what || (who ? who : k === "a" ? "The photo" : "Second photo");
              return (
                <div key={slot} className="flex flex-col gap-1">
                  <label className="rounded-lg px-3 py-2 text-sm cursor-pointer border flex items-center gap-3" style={{ borderColor: files[slot] ? OR : COLORS.border, borderStyle: files[slot] ? "solid" : "dashed", color: COLORS.textPrimary }}>
                    {files[slot] && files[slot].thumb ? <img src={files[slot].thumb} alt="" style={{ height: 36, borderRadius: 4 }} /> : <span style={{ color: COLORS.textMuted }} className="text-xs">{portrait ? "Replace" : "Add"}</span>}
                    <span className="min-w-0 flex-1">{label}{files[slot] ? " · your photo · change" : portrait ? " · Congress ID portrait in place" : ""}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => { add(slot, e.target.files && e.target.files[0], { accept: ["photo"] }); e.target.value = ""; }} />
                    {files[slot] && <button type="button" onClick={(e) => { e.preventDefault(); drop(slot); }} className="text-xs underline" style={{ color: COLORS.textMuted }}>remove</button>}
                  </label>
                  {!files[slot] && !portrait && <LookNote look={ask.look} />}
                  <PhotoFinder finds={Array.isArray(ask.find) && ask.find.length ? ask.find : who ? [{ q: who, where: "images" }] : []} look={ask.look} label={label} again={!!files[slot]} onPick={(file, source) => add(slot, file, { accept: ["photo"], source })} />
                  {!files[slot] && !portrait && Array.isArray(ask.find) && ask.find.length > 0 && <div className="flex gap-1.5 flex-wrap">{ask.find.slice(0, 3).map((x) => <a key={x.q} href={searchUrl(x)} target="_blank" rel="noopener noreferrer" style={{ backgroundColor: "rgba(255,255,255,0.06)", color: COLORS.textMuted }} className="rounded-md px-2 py-0.5 text-[11px]"><span className="font-bold">{WHERE_LABEL[x.where] || "Search"}:</span> {x.q}</a>)}</div>}
                </div>
              );
            })}
          </div>
          {look === "house" ? <p style={{ color: COLORS.textMuted }} className="text-xs">This is the layout Clip Studio chose for this story. Pick any other look to change the words, the photo's position, colours and more.</p>
            : <ThumbControls look={look} o={o} edit={edit} set={set} setPhoto={setPhoto} hooks={hooks} place={fields.place} ideas={cand ? null : ideas} />}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={download} style={{ backgroundColor: OR, color: "#0B0B0C" }} className="rounded-lg px-3 py-2 text-sm font-bold" data-testid="thumb-download">Download thumbnail (PNG)</button>
            <button type="button" onClick={downloadAll} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className="rounded-lg border px-3 py-2 text-sm font-semibold" data-testid="thumb-download-all" title="One file per look, for YouTube's thumbnail test">Download every look</button>
          </div>
          {note && <p style={{ color: OR }} className="text-xs">{note}</p>}
          {pack && pack.confirm && <p style={{ color: COLORS.textMuted }} className="text-xs"><span className="font-bold" style={{ color: COLORS.textPrimary }}>Confirms the click:</span> the first seconds say “{pack.confirm}”</p>}
          {pack && Array.isArray(pack.flaws) && pack.flaws.length > 0 && <p style={{ color: OR }} className="text-xs">Packaging check: {pack.flaws.join("; ")}.</p>}
          {Array.isArray(packages) && packages.length > 1 && (
            <div className="flex flex-col gap-2 mt-1" data-testid="vo-candidates">
              <p style={{ color: COLORS.textPrimary }} className="text-xs font-bold">The video it could have been · {packages.length} candidates{packageWhy ? ` · chosen because: ${packageWhy}` : ""}</p>
              {packages.map((c, i) => (
                <div key={i} role="button" tabIndex={0} aria-pressed={(viewing == null ? packageChosen : viewing) === i}
                  onClick={() => setViewing(i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setViewing(i); } }}
                  className="rounded-lg border px-3 py-2 flex flex-col gap-1 cursor-pointer" style={{ borderColor: (viewing == null ? packageChosen : viewing) === i ? OR : COLORS.border, backgroundColor: (viewing == null ? packageChosen : viewing) === i ? "rgba(255,90,38,0.06)" : "transparent" }}>
                  <p style={{ color: COLORS.textPrimary }} className="text-xs font-semibold">{i === packageChosen ? "This video · " : ""}{c.title}{(viewing == null ? packageChosen : viewing) === i && i !== packageChosen ? " · previewing" : ""}</p>
                  <p style={{ color: COLORS.textMuted }} className="text-xs">{c.story}</p>
                  <p style={{ color: COLORS.textMuted }} className="text-[11px]">Thumbnail: {LAYOUT_NAME[(c.thumb || {}).layout] || "—"} · {[c.thumb && (c.thumb.quote || c.thumb.line2 || c.thumb.claim || c.thumb.excerpt || c.thumb.figure)].filter(Boolean).join("")}</p>
                  {i !== packageChosen && !onUsePackage && <span style={{ color: COLORS.textMuted }} className="text-[11px]">Click to see its thumbnail. In a real package you can make the video from it.</span>}
                  {i !== packageChosen && onUsePackage && <button type="button" onClick={(e) => { e.stopPropagation(); if (window.confirm(`Write the video again as: ${c.title}? The script, visuals and packaging are made again from this story.`)) onUsePackage(c, packages); }} className="self-start text-xs font-bold underline" style={{ color: OR }}>Make the video from this one</button>}
                </div>
              ))}
            </div>
          )}
          {!pack && <p style={{ color: COLORS.textMuted }} className="text-xs">This package was made before packaging was written with the video, so its thumbnail words come from the headline and script. Generate again for a thumbnail, title and opening written together.</p>}
        </div>
      </div>
    </section>
  );
}
