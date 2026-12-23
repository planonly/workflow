import React, { useState, useEffect, useRef, useMemo } from "react";
import { COLORS } from "../lib/core";
import { buildPlan, clock, srcClock, len, textHash, words, searchUrl, WHERE_LABEL } from "../lib/voPlan";
import { speakTimed, audioSeconds, familyOf, tagsWorkWith } from "../lib/eleven";
import MotionCard, { GFX, gfxName } from "./MotionCard";
import ShortStudio from "./ShortStudio";
import { useAssets, FileSlot, FilesBar, ThumbSection, LookNote } from "./AssemblePanel";
import { makeUnder } from "../lib/footage";
import { mapData } from "./CustomCard";
import MorphCard from "./MorphCard";
import { deskOf } from "../lib/thumbTemplates";
import { pressTemplate, PRESS_OVERLAYS } from "../lib/pressTemplates";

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

export default function VoiceoverPanel({ onUsePackage = null, sharedFilesId = null, result, transcript, packageId, serverPkg, aiConfig, aiConfigReady = true, isSupervisor, onUpdatePackage, onUploadAudio, onUploadAsset, onDesign, title, clipAnalysis = false, format = "" }) {
  // Screenshots and photos editors add to 3D animations: shown at once from
  // this browser, then saved with the package so everyone sees them.
  const [localAssets, setLocalAssets] = useState({});
  // Custom animations designed again from their card: kept on the package
  const [localDesigns, setLocalDesigns] = useState({});
  const designFor = (gid) => localDesigns[gid] || (((serverPkg || {}).bespoke || {})[gid]) || null;
  const saveDesign = (gid, rec) => {
    setLocalDesigns((d) => ({ ...d, [gid]: rec }));
    if (packageId && onUpdatePackage) onUpdatePackage(packageId, { [`bespoke.${gid}`]: rec });
  };
  // A B-roll shot that turns out to be vertical (phone footage): the editor marks it, and it gets one of the
  // house's vertical layouts (pillar, or the clip beside a shortened strip) filled from this video's own strip and
  // locator, for the shot's length. No AI call. Kept on the package.
  const [localVertical, setLocalVertical] = useState({});
  // an editor's change to how a block is read (steady / natural / expressive): kept on the package
  const [localTone, setLocalTone] = useState({});
  const setTone = (id, v) => {
    setLocalTone((m) => ({ ...m, [id]: v }));
    if (packageId && onUpdatePackage) onUpdatePackage(packageId, { [`voTone.${id}`]: v });
  };
  const planRef = useRef(null), underRef = useRef(null);
  const assets = useAssets(packageId, (sid) => verticalFor(sid), (sid, v) => setVertical(sid, v), sharedFilesId);
  const verticalFor = (sid) => (localVertical[sid] !== undefined ? localVertical[sid] : (((serverPkg || {}).verticalShots || {})[sid] || ""));
  const setVertical = (sid, v) => {
    setLocalVertical((m) => ({ ...m, [sid]: v }));
    if (packageId && onUpdatePackage) onUpdatePackage(packageId, { [`verticalShots.${sid}`]: v });
  };
  const verticalGraphic = (x, kind, story) => {
    const desk = format === "segment" ? "NEWS" : clipAnalysis ? "HILL" : "EXPLAINER";
    const st = story.strip || {}, loc = story.loc || {};
    const covers = String(x.covers || "");
    const g = kind === "pillar"
      ? { place: st.place || loc.place || "", detail: loc.detail || "", kicker: st.topic || "", headline: st.headline || title || "", line: covers.length > 160 ? `${covers.slice(0, 157).replace(/\s+\S*$/, "")}…` : covers, desk }
      : { headline: st.headline || title || "", second: st.second || "", topic: st.topic || "", place: st.place || loc.place || "", breaking: !!st.breaking, kicker: st.topic || "", line: covers.length > 120 ? "" : covers, desk };
    const seconds = Math.max(4, Math.min(30, Math.round(x.seconds || 6)));
    const code = (pressTemplate(kind === "pillar" ? "pillar" : "verticalStrip", g) || "").replace(/return \{ seconds: \d+/, `return { seconds: ${seconds}`);
    return { id: `vert-${x.id}-${kind}`, under: !!(plan && plan.strips && plan.strips.length), kind: "custom", pkg: kind === "pillar" ? "pillar" : "verticalStrip", styleLocked: true, code, covers, at: x.at, seconds, title: kind === "pillar" ? "Vertical clip · pillar" : "Vertical clip · with strip" };
  };
  // A package overlay (strip, lower third, locator...) whose footage turns out to be vertical: the same facts
  // in a vertical layout, for that graphic only
  const verticalFromGraphic = (g, kind) => {
    const f = g.fields || {}, st = story.strip || {}, loc = story.loc || {};
    const desk = format === "segment" ? "NEWS" : clipAnalysis ? "HILL" : "EXPLAINER";
    const fields = kind === "pillar"
      ? { place: f.place || st.place || loc.place || "", detail: f.detail || loc.detail || "", kicker: f.topic || st.topic || "", headline: f.headline || st.headline || title || "", line: f.headline ? f.second || "" : "", name: f.name || "", role: f.role || "", source: f.outlet || "", desk }
      : { headline: f.headline || st.headline || title || "", second: f.headline ? f.second || "" : st.second || "", topic: f.topic || st.topic || "", place: f.place || st.place || loc.place || "", breaking: !!(f.breaking || st.breaking), kicker: f.name ? f.role || "" : f.topic || st.topic || "", line: f.name || f.place || st.place || loc.place || "", desk };
    const seconds = Math.max(4, Math.min(30, Math.round(g.seconds || 6)));
    const code = (pressTemplate(kind === "pillar" ? "pillar" : "verticalStrip", fields) || "").replace(/return \{ seconds: \d+/, `return { seconds: ${seconds}`);
    return { id: `vert-${g.id}-${kind}`, under: !!g.under, kind: "custom", pkg: kind === "pillar" ? "pillar" : "verticalStrip", styleLocked: true, code, covers: g.covers, at: g.at, seconds, cues: g.cues, title: kind === "pillar" ? "Vertical footage · pillar" : "Vertical footage · with strip" };
  };
  const gfxWithVertical = (g, key) => {
    if (!g || !PRESS_OVERLAYS.has(g.pkg) || g.stripClock) return <MotionCard key={key} {...cardProps(g)} />;
    const v = verticalFor(g.id);
    return (
      <div key={key} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5" data-testid={`gfx-vertical-${g.id}`}>
          {!v ? (
            <button type="button" onClick={() => setVertical(g.id, g.pkg === "strip" ? "strip" : "pillar")} style={{ borderColor: GFX.text, color: GFX.text }}
              className="rounded-lg border px-2.5 py-1 text-xs font-semibold" data-testid={`gfx-vertical-${g.id}-go`}>Regenerate for vertical footage</button>
          ) : (
            <>
              <span style={{ color: COLORS.textMuted }} className="text-xs">Vertical footage:</span>
              {[["pillar", "Pillar"], ["strip", "With strip"]].map(([k, l]) => (
                <button type="button" key={k} onClick={() => setVertical(g.id, k)}
                  style={{ backgroundColor: v === k ? GFX.text : "transparent", color: v === k ? COLORS.bg : GFX.text, borderColor: GFX.text }}
                  className="rounded-lg border px-2 py-1 text-xs font-semibold" data-testid={`gfx-vertical-${g.id}-${k}`}>{l}</button>
              ))}
              <button type="button" onClick={() => setVertical(g.id, "")} style={{ color: COLORS.textMuted }} className="px-1.5 py-1 text-xs font-semibold" data-testid={`gfx-vertical-${g.id}-undo`}>Back to normal</button>
            </>
          )}
        </div>
        {v ? <MotionCard g={verticalFromGraphic(g, v)} lockStyle saved={null} /> : <MotionCard {...cardProps(g)} />}
      </div>
    );
  };
  const atOf = (g) => { const x = ((planRef.current && planRef.current.graphics) || []).find((y) => y.id === g.id); return x ? x.at : g.at != null ? g.at : null; };
  const cardProps = (g) => ({ lockStyle: format === "segment" || clipAnalysis, g, saved: designFor(g.id), onDesign, onSave: saveDesign, under: underRef.current, at: atOf(g) });
  const assetsFor = (gid) => ({ ...(((serverPkg || {}).motionAssets || {})[gid] || {}), ...(localAssets[gid] || {}) });
  const saveAsset = async (gid, slot, file) => {
    const local = URL.createObjectURL(file);
    setLocalAssets((a) => ({ ...a, [gid]: { ...(a[gid] || {}), [slot]: local } }));
    if (!packageId || !onUploadAsset || !onUpdatePackage) return "local";
    const url = await onUploadAsset(packageId, `${gid}-${slot}`, file);
    if (!url) return "local";
    await onUpdatePackage(packageId, { [`motionAssets.${gid}.${slot}`]: url });
    return "saved";
  };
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
    setLocalAudio({}); setLocalEdits({}); setLocalTone({}); setLocalVertical({}); setErrors({}); setNotSaved({}); setEditing(null); setSelected(null);
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    setPlaying(null);
  }, [pkgKey]);
  useEffect(() => () => { if (audioRef.current) audioRef.current.pause(); }, []);

  const server = serverPkg || result || {};
  const audio = { ...(server.voAudio || {}), ...localAudio };
  const edits = { ...(server.voEdits || {}), ...localEdits };
  const cfg = aiConfig || {};
  // the model and its settings as set in Settings → Voice-over audio
  const MODEL = cfg.elevenModel || "eleven_v4";
  const speed = 1;
  const opts = { ...(cfg.elevenSettings || {}), vary: false };
  // each block's reading: the editor's choice, else the one Clip Studio set, else natural
  const toneOf = (b) => (localTone[b.id] || ((server.voTone || {})[b.id]) || b.tone || "natural");
  // the settings this model's audio is made with: when they change, existing audio is out of date
  const voiceKey = JSON.stringify([(opts[familyOf(MODEL)] || null), opts.vary]);
  const voice = { speed, voiceId: cfg.elevenVoiceId || "", model: MODEL, voiceKey };
  const plan = useMemo(() => buildPlan(vo, transcript, { audio, edits, speed, voice }), [vo, transcript, JSON.stringify(audio, (k, v) => (k === "blob" ? undefined : v)), JSON.stringify(edits), speed, voice.voiceId, voice.model, JSON.stringify(localTone), JSON.stringify(server.voTone || {}), voiceKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!plan) return null;
  const items = plan.items;
  // the editor's files under the graphics, for footage in their green
  const under = useMemo(() => makeUnder({ plan, items, files: assets.files }), [plan, assets.files]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => under.dispose(), [under]);
  planRef.current = plan; underRef.current = under;
  // the finished video: made here from the timeline, the files and the voice-over
  const [finishing, setFinishing] = useState(null); // { stage, progress } while making
  const [finishNote, setFinishNote] = useState("");
  const finishAbort = useRef(null);
  const voiceBlob = async (it) => {
    if (!it.audio || it.stale) return null;
    const local = localAudio[it.id];
    if (local && local.blob) return local.blob;
    try { const r = await fetch(it.audio.url); return r.ok ? await r.blob() : null; } catch (e) { return null; }
  };
  const makeFinished = async () => {
    if (finishing) return;
    const left = finishChecks.filter((c) => !c.ok);
    if (left.length && !window.confirm(`Still missing: ${left.map((c) => c.label).join("; ")}.\n\nMake the video anyway? Empty shots show the plate, blocks without audio are silent.`)) return;
    setFinishNote(""); setFinishing({ stage: "Starting…", progress: 0 });
    const ac = new AbortController(); finishAbort.current = ac;
    try {
      const { renderFinished } = await import("../lib/finishVideo");
      const verticals = plan.shots.filter((x) => verticalFor(x.id) && assets.files[x.id]).map((x) => ({ ...verticalGraphic(x, verticalFor(x.id), story), at: x.at, seconds: x.seconds }));
      const made = await renderFinished({
        plan, items, files: assets.files, graphics: [...plan.graphics, ...(plan.strips || [])], verticals,
        codeFor: (g) => ((designFor(g.id) || {}).code) || g.code || "", dataFor: (g) => mapData(g), voiceBlob, slug: `EXPLAINER DESK${title ? ` · ${String(title).slice(0, 24)}` : ""}`,
        onStage: (st) => setFinishing((f) => ({ ...(f || {}), stage: st })), onProgress: (p) => setFinishing((f) => ({ ...(f || {}), progress: p })), signal: ac.signal,
      });
      if (!made) throw new Error("This browser can't make MP4 files. Use Chrome or Edge on a computer.");
      const url = URL.createObjectURL(made.blob);
      const a = document.createElement("a"); a.href = url; a.download = `${String(title || "video").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}.mp4`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 8000);
      setFinishNote(made.bad ? `Downloaded. ${made.bad} animation frame${made.bad > 1 ? "s" : ""} failed to draw and were left out; redesign that animation and make it again.` : "Downloaded.");
    } catch (e) { if (!e.cancelled) setFinishNote((e && e.message) || "Couldn't make the video."); }
    setFinishing(null);
  };
  // what's left before the video can be finished, in the order an editor works through it
  const finishChecks = (() => {
    const f = assets.files, out = [];
    const clipsNeed = items.filter((it) => it.type === "clip" || it.type === "open");
    const untimed = clipsNeed.filter((it) => it.sourceIn == null);
    if (untimed.length) out.push({ key: "cliptimes", ok: false, label: `${untimed.length} clip${untimed.length > 1 ? "s" : ""} can't be cut automatically`, detail: "the transcript has no timestamps for them, so they'd be blank: cut them in Premiere", jump: untimed[0].id });
    if (clipsNeed.length) out.push({ key: "source", ok: !!f.source, label: f.source ? "Source video added" : "Add the source video", detail: `${clipsNeed.length} clip${clipsNeed.length > 1 ? "s" : ""} come from it` });
    const empty = plan.shots.filter((x) => !f[x.id]);
    out.push({ key: "shots", ok: !empty.length, label: empty.length ? `${empty.length} of ${plan.shots.length} shots have no photo or clip` : "Every shot has its photo or clip", detail: empty.length ? `first: ${clock(empty[0].at)} ${empty[0].show || ""}` : "", jump: empty[0] && empty[0].id });
    const noSrc = plan.shots.filter((x) => f[x.id] && !String(f[x.id].source || "").trim());
    if (plan.shots.some((x) => f[x.id])) out.push({ key: "credit", ok: !noSrc.length, label: noSrc.length ? `${noSrc.length} file${noSrc.length > 1 ? "s" : ""} without a source credit` : "Every file has its source", detail: noSrc.length ? `first at ${clock(noSrc[0].at)}` : "", jump: noSrc[0] && noSrc[0].id });
    const bad = plan.shots.filter((x) => f[x.id] && f[x.id].unreadable);
    if (bad.length) out.push({ key: "unreadable", ok: false, label: `${bad.length} file${bad.length > 1 ? "s" : ""} this browser can't read`, detail: "convert to MP4 (H.264)", jump: bad[0].id });
    const noAudio = items.filter((it) => it.type === "vo" && !(it.audio && !it.stale));
    out.push({ key: "audio", ok: !noAudio.length, label: noAudio.length ? `${noAudio.length} voice-over block${noAudio.length > 1 ? "s" : ""} without audio` : "All voice-over audio made", detail: noAudio.length ? `first: ${clock(noAudio[0].at)}` : "", jump: noAudio[0] && noAudio[0].id });
    const broken = plan.graphics.filter((g) => g.kind === "custom" && !g.code && !(designFor(g.id) || {}).code);
    if (broken.length) out.push({ key: "gfx", ok: false, label: `${broken.length} animation${broken.length > 1 ? "s" : ""} not designed yet`, detail: broken[0].title || "", jump: broken[0].id });
    return out;
  })();
  // this video's own strip and locator, for the vertical layouts
  const story = (() => {
    const gs = [...(plan.strips || []), ...items.flatMap((it) => it.graphics || [])];
    const f = (type) => ((gs.find((g) => g && g.pkg === type) || {}).fields || null);
    return { strip: f("strip"), loc: f("locator") };
  })();
  const selMorph = (plan.morph || []).find((m) => m.id === selected) || null;
  const selGfx = plan.graphics.find((g) => g.id === selected) || (plan.strips || []).find((g) => g.id === selected) || null;
  const selShot = selGfx || selMorph ? null : plan.shots.find((sh) => sh.id === selected) || null;
  const sel = (selGfx && items.find((i) => i.id === selGfx.blockId)) || (selShot && items.find((i) => i.id === selShot.blockId)) || items.find((i) => i.id === selected) || items.find((i) => i.type === "clip") || items[0];
  const pending = items.filter((i) => i.type === "vo" && (!i.audio || i.stale));
  const pendingChars = pending.reduce((s, i) => s + (i.text || "").length, 0);
  const ready = !!(cfg.elevenKey && cfg.elevenVoiceId);
  const posOf = (it) => items.indexOf(it) + 1;
  const fileName = (it) => `${String(posOf(it)).padStart(2, "0")}-voice-over-${it.number}${title ? "-" + safe(title) : ""}.mp3`;

  const makeAudio = async (it) => {
    setBusyIds((b) => ({ ...b, [it.id]: true }));
    setErrors((e) => { const { [it.id]: _x, ...rest } = e; return rest; });
    try {
      // the audio, and when each word is spoken in it (animations time themselves to it)
      // the narration either side, so the voice carries on from one block to the next
      const vos = items.filter((x) => x.type === "vo"), k = vos.indexOf(it);
      const { blob, timing } = await speakTimed({ key: cfg.elevenKey, voiceId: cfg.elevenVoiceId, modelId: MODEL, text: it.text, tone: toneOf(it), opts, spoken: !it.edited && it.spoken && it.spoken.replace(/\[[^\]]{1,30}\]\s*/g, "").replace(/\s+/g, " ").trim() === String(it.text).replace(/\s+/g, " ").trim() ? it.spoken : "", previous: k > 0 ? vos[k - 1].text : "", next: k >= 0 && k < vos.length - 1 ? vos[k + 1].text : "" });
      const seconds = (await audioSeconds(blob)) || Math.max(1, Math.round(words(it.text) / 2.5 / speed));
      const rec = { seconds, textHash: textHash(it.text), chars: it.text.length, voiceId: cfg.elevenVoiceId, model: voice.model, speed, tone: toneOf(it), voiceKey, at: new Date().toISOString(), ...(timing ? { timing } : {}) };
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
    const out = items.map((it) => (it.type === "vo" ? `${nameOf(it).toUpperCase()}\n${it.text}` : `[${nameOf(it).toUpperCase()}${it.sourceName ? " · " + it.sourceName : ""}${it.speaker ? " — " + it.speaker : ""}: "${it.startsWith || ""}" … "${it.endsWith || ""}"]`)).join("\n\n");
    try { await navigator.clipboard.writeText(out); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (e) { /* clipboard blocked */ }
  };

  const box = { backgroundColor: COLORS.bgCard, borderColor: COLORS.border };
  const clipFacts = (it) => (
    <div className="flex flex-col gap-1.5">
      <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">
        Cut in at <b style={{ color: COLORS.textPrimary }}>"{it.startsWith}"</b> · out at <b style={{ color: COLORS.textPrimary }}>"{it.endsWith}"</b>
      </span>
      {it.sourceName && <span style={{ color: COLORS.violet }} className="text-xs font-semibold" data-testid={`vo-source-${it.id}`}>From: {it.sourceLink ? <a href={it.sourceLink} target="_blank" rel="noreferrer" className="underline underline-offset-2">{it.sourceName}</a> : it.sourceName}</span>}
      {it.sourceIn != null && <span style={{ color: COLORS.textMuted, fontVariantNumeric: "tabular-nums" }} className="text-xs">In {it.sourceName ? "that video" : "the source"}: around {srcClock(it.sourceIn)} to {srcClock(it.sourceOut)}</span>}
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
      {(vo.story || vo.retention) && (
        <div style={{ backgroundColor: COLORS.bg, borderColor: COLORS.border }} className="rounded-xl border px-3.5 py-3 flex flex-col gap-2" data-testid="vo-story">
          {vo.story && vo.story.question && <span style={{ color: COLORS.textPrimary }} className="text-sm leading-relaxed"><span style={{ color: COLORS.textMuted }} className="text-xs font-bold uppercase tracking-wider mr-2">The question</span>{vo.story.question}</span>}
          {vo.story && vo.story.insight && <span style={{ color: COLORS.textPrimary }} className="text-sm leading-relaxed" data-testid="vo-insight"><span style={{ color: COLORS.textMuted }} className="text-xs font-bold uppercase tracking-wider mr-2">The insight</span>{vo.story.insight}</span>}
          {vo.story && vo.story.promise && <span style={{ color: "#C9CED8" }} className="text-[13px] leading-relaxed"><span style={{ color: COLORS.textMuted }} className="text-xs font-bold uppercase tracking-wider mr-2">By the end</span>{vo.story.promise}</span>}
          {vo.story && Array.isArray(vo.story.arc) && vo.story.arc.length > 0 && (
            <ol className="flex flex-col gap-0.5 pl-4 list-decimal" style={{ color: "#C9CED8" }}>
              {vo.story.arc.map((b, i) => <li key={i} className="text-[13px] leading-relaxed">{b}</li>)}
            </ol>
          )}
          {Array.isArray(vo.research) && vo.research.length > 0 && (
            <details className="text-[13px]" data-testid="vo-research">
              <summary style={{ color: COLORS.textMuted }} className="text-xs font-bold uppercase tracking-wider cursor-pointer select-none">Research · {vo.research.length} finding{vo.research.length === 1 ? "" : "s"} beyond the source (check before publishing)</summary>
              <ul className="flex flex-col gap-1 mt-1.5 pl-4 list-disc" style={{ color: "#C9CED8" }}>
                {vo.research.map((r, i) => (
                  <li key={i} className="leading-relaxed">{r.finding}{r.source ? <span style={{ color: COLORS.textMuted }}> — {/^https?:\/\//.test(r.url || "") ? <a href={r.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{r.source}</a> : r.source}</span> : null}</li>
                ))}
              </ul>
            </details>
          )}
          {Array.isArray(vo.flaws) && vo.flaws.length > 0 && (
            <div style={{ color: COLORS.orange }} className="text-xs leading-relaxed flex flex-col gap-0.5" data-testid="vo-flaws">
              <span className="font-bold">Still needs a human pass:</span>
              {vo.flaws.slice(0, 6).map((f, i) => <span key={i}>“{f.line}” — {f.why}</span>)}
            </div>
          )}
          {vo.retention && vo.retention.verdict && <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed"><span className="font-bold">Retention check:</span> {vo.retention.verdict}{vo.retention.rewrote && vo.retention.rewrote.length ? ` · ${vo.retention.rewrote.length} block${vo.retention.rewrote.length > 1 ? "s" : ""} rewritten to hold viewers` : ""}</span>}
        </div>
      )}
      {!ready && aiConfigReady && <p style={{ color: COLORS.orange }} className="text-xs" data-testid="vo-not-ready">{isSupervisor ? "Add the ElevenLabs key and pick a voice in Profile → Voice-over audio to make audio." : "Voice-over audio isn't set up yet. Tell an admin."}</p>}
      {!packageId && <p style={{ color: COLORS.orange }} className="text-xs">This package isn't saved yet, so audio you make now stays on this device only. Download it before you leave.</p>}
      {result.metaNote && <p style={{ color: COLORS.orange }} className="text-xs font-semibold">{result.metaNote}</p>}
      {result.visualsNote && <p style={{ color: COLORS.orange }} className="text-xs font-semibold" data-testid="vo-visuals-note">{result.visualsNote}</p>}
      {format !== "article" && format !== "segment" && !items.some((i) => i.type === "open") && <p style={{ color: COLORS.orange }} className="text-xs font-semibold" data-testid="vo-no-open">No cold open from the source was picked. Ask for one with the refine box, or generate again.</p>}
      {format !== "article" && !items.some((i) => i.type === "clip") && <p style={{ color: COLORS.orange }} className="text-xs font-semibold" data-testid="vo-no-clips">No source clips in this video. Ask for clips with the refine box, or generate again.</p>}
      {(clipAnalysis ? plan.voShare < 30 : plan.voShare < 50) && <p style={{ color: COLORS.orange }} className="text-xs">{clipAnalysis ? `The narration is only ${plan.voShare}% of the running time; aim for 30 to 45%. Cut the exchange down or add analysis.` : "Source clips are more than half the running time. Videos that are mostly another outlet's footage risk YouTube's reused-content rules."}</p>}
      {vo.short && Array.isArray(vo.short.lines) && vo.short.lines.length > 0 && (
        <ShortStudio short={vo.short} longTitle={title} ready={ready} voice={{ key: cfg.elevenKey, voiceId: cfg.elevenVoiceId, modelId: MODEL, opts }} />
      )}
    </div>
  );

  // one footage or photo shot, with its vertical-footage switch
  const shotCard = (x) => (
              <div key={x.id} style={{ backgroundColor: COLORS.bg, borderColor: COLORS.border }} className="rounded-xl border px-3.5 py-3 flex flex-col gap-1.5" data-testid={`shot-${x.id}`}>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span style={{ color: TONE.vis.text, fontVariantNumeric: "tabular-nums" }} className="text-xs font-bold">{x.whole ? `${clock(x.at)}–${clock(x.at + x.seconds)} · whole block` : `${clock(x.at)}–${clock(x.at + x.seconds)}`}</span>
                  <span style={{ color: COLORS.textPrimary }} className="text-sm font-semibold">{x.show}</span>
                </div>
                {x.covers && <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">Over: "{x.covers}"</span>}
                <LookNote look={x.look} />
                <div className="flex flex-wrap items-center gap-1.5" data-testid={`shot-vertical-${x.id}`}>
                  {!verticalFor(x.id) ? (
                    <button type="button" onClick={() => setVertical(x.id, "pillar")} style={{ borderColor: TONE.vis.text, color: TONE.vis.text }}
                      className="rounded-lg border px-2.5 py-1 text-xs font-semibold" data-testid={`shot-vertical-${x.id}-go`}>Regenerate for vertical footage</button>
                  ) : (
                    <>
                      <span style={{ color: COLORS.textMuted }} className="text-xs">Vertical footage:</span>
                      {[["pillar", "Pillar"], ["strip", "With strip"]].map(([k, l]) => (
                        <button type="button" key={k} onClick={() => setVertical(x.id, k)}
                          style={{ backgroundColor: verticalFor(x.id) === k ? TONE.vis.text : "transparent", color: verticalFor(x.id) === k ? COLORS.bg : TONE.vis.text, borderColor: TONE.vis.text }}
                          className="rounded-lg border px-2 py-1 text-xs font-semibold" data-testid={`shot-vertical-${x.id}-${k}`}>{l}</button>
                      ))}
                      <button type="button" onClick={() => setVertical(x.id, "")} style={{ color: COLORS.textMuted }} className="px-1.5 py-1 text-xs font-semibold" data-testid={`shot-vertical-${x.id}-undo`}>Back to normal</button>
                    </>
                  )}
                </div>
                {verticalFor(x.id) && <MotionCard g={verticalGraphic(x, verticalFor(x.id), story)} lockStyle saved={null} />}
                <div className="flex flex-wrap items-center gap-1.5">
                  {x.from && <span style={{ backgroundColor: TONE.clip.soft, color: TONE.clip.text }} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold">From the source · {x.from.replace(/^source\s*/i, "")}</span>}
                  {(x.searches || []).map((f) => <a key={f.where + f.q} href={searchUrl(f)} target="_blank" rel="noopener noreferrer" style={{ backgroundColor: TONE.vis.soft, color: TONE.vis.text }} className="rounded-lg px-2.5 py-1.5 text-xs hover:brightness-125"><span className="font-bold">{WHERE_LABEL[f.where]}:</span> {f.q}</a>)}
                  {(x.links || []).map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" style={{ borderColor: TONE.vis.text, color: TONE.vis.text }} className="rounded-lg border px-2.5 py-1.5 text-xs hover:brightness-125">↗ {l.label}</a>)}
                </div>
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
        {editing !== it.id && (() => {
          const tags = !it.edited && it.spoken ? (it.spoken.match(/\[[^\]]{1,30}\]/g) || []) : [];
          const t = toneOf(it);
          return (
            <div className="flex flex-wrap items-center gap-1.5 text-xs" style={{ color: COLORS.textMuted }} data-testid={`vo-delivery-${it.id}`}>
              {tags.length > 0 && <span>Audio tags: {tags.join(" ")}{tagsWorkWith(MODEL) ? "" : " (not sent: this model would read them out)"}</span>}
            </div>
          );
        })()}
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
        {(it.gaps || []).length > 0 && (
          <div style={{ backgroundColor: COLORS.bg, borderColor: COLORS.orange }} className="rounded-xl border border-dashed px-3.5 py-3 flex flex-col gap-2" data-testid={`vo-gaps-${it.id}`}>
            <span style={{ color: COLORS.orange }} className="text-xs font-bold">Nothing planned for {it.gaps.length === 1 ? "this line" : `these ${it.gaps.length} lines`}. Put footage, a photo or an animation over {it.gaps.length === 1 ? "it" : "them"}:</span>
            {it.gaps.map((g) => (
              <div key={g.text} className="flex flex-col gap-1">
                <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">"{g.text}"</span>
              </div>
            ))}
          </div>
        )}
        {((it.shots || []).length > 0 || (it.graphics || []).length > 0) && (
          <div className="flex flex-col gap-2" data-testid={`vo-screen-${it.id}`}>
            <Label color={TONE.vis.text}>On screen, line by line</Label>
            {[...(it.shots || []).map((x) => ({ ...x, isShot: true })), ...(it.graphics || [])].sort((x, y) => x.at - y.at).map((x) => x.isShot ? (
              shotCard(x)
            ) : gfxWithVertical(x, x.id))}
          </div>
        )}
      </div>
    );
  };

  const stripSection = (plan.strips || []).length > 0 && (
    <section style={{ ...box, borderColor: GFX.border }} className="rounded-2xl border p-4 sm:p-5 flex flex-col gap-3" data-testid="vo-strips">
      <Label color={GFX.text}>Headline strip · V5, its own track</Label>
      <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">One clip per headline. Put them on V5 end to end, each at its start time, and the strip never leaves the screen: the first builds in, the rest change only the headline, the last wipes out. Each clip runs 2 seconds past its end, so you can drag a cut either way and trim the rest. Everything else plays under it.</span>
      {plan.strips.map((g) => (
        <div key={g.id} className="flex flex-col gap-1.5">
          <span className="text-xs" style={{ fontVariantNumeric: "tabular-nums", color: COLORS.textMuted }}>{clock(g.at)} to {clock(g.at + g.seconds)}</span>
          {gfxWithVertical(g, g.id)}
        </div>
      ))}
    </section>
  );

  const packageView = (
    <div className="flex flex-col gap-3" data-testid="vo-package">
      {stripSection}
      {items.map((it) => {
        const kind = it.type;
        return (
          <article key={it.id} style={{ ...box, borderColor: kind === "open" ? TONE.open.border : COLORS.border }} className="rounded-2xl border p-4 sm:p-5 flex flex-col gap-3" data-testid={`vo-item-${it.id}`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <Chip kind={kind}>{nameOf(it)} · {clock(it.at)}</Chip>
              <span style={{ color: COLORS.textMuted }} className="text-[13px]">
                {kind === "vo" ? `${words(it.text)} words · ${it.estimated ? "about " : ""}${len(it.seconds)}${it.estimated ? " (estimated until the audio exists)" : ""}` : `${it.sourceName ? it.sourceName + " · " : ""}${it.speaker ? it.speaker + " · " : ""}about ${len(it.seconds)}`}
                {it.edited ? " · script edited" : ""}
              </span>
              {it.label && kind !== "open" && <span style={{ color: COLORS.textMuted }} className="text-[13px]">· {it.label}</span>}
              {(() => {
                const m = vo.retention && (vo.retention.map || []).find((x) => x.id === it.id);
                const note = (m && m.note) || it.keeps;
                if (!note) return null;
                const tone = m && m.hold === "weak" ? COLORS.orange : m && m.hold === "strong" ? COLORS.teal : COLORS.textMuted;
                return <span style={{ color: tone, borderColor: tone }} className="text-[12px] rounded-full border px-2 py-0.5" data-testid={`vo-hold-${it.id}`}>{m && m.hold === "weak" ? "Viewers may leave: " : "Holds: "}{note}</span>;
              })()}
            </div>
            {kind === "vo" ? voBody(it) : (
              <React.Fragment>
                {it.quote && <p style={{ color: "#C9CED8" }} className="text-[15px] leading-relaxed">"{it.quote}"</p>}
                {clipFacts(it)}
                {it.why && <span style={{ color: COLORS.textMuted }} className="text-xs">Why: {it.why}</span>}
                {(it.graphics || []).length > 0 && (
                  <div className="flex flex-col gap-2" data-testid={`clip-side-${it.id}`}>
                    <Label color={TONE.vis.text}>Beside this clip</Label>
                    <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">A long clip shouldn't play alone. Put the animation full screen, then the clip on top at 50% size in the left half: 960 × 540, top-left corner at 0, 270.</span>
                    {it.graphics.map((g) => gfxWithVertical(g, g.id))}
                  </div>
                )}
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

  const prev = sel ? items[items.indexOf(sel) - 1] : null;
  const next = sel ? items[items.indexOf(sel) + 1] : null;
  const timelineView = (
    <div className="flex flex-col gap-4" data-testid="vo-timeline">
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs" style={{ color: COLORS.textMuted }}>
        {[["open", "Cold open"], ["clip", "Source clip"], ["vo", "Voice-over"], ["vis", "Footage & photos"], ...(plan.graphics.length ? [["gfx", "Animation"]] : [])].map(([k, l]) => (
          <span key={k} className="inline-flex items-center gap-1.5"><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: TONE[k].solid }} />{l}</span>
        ))}
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, border: `1px dashed ${TONE.vo.solid}` }} />Voice-over with no audio yet (length estimated)</span>
      </div>
      <FilesBar assets={assets} plan={plan} items={items} finish={{ busy: finishing, note: finishNote, make: makeFinished, cancel: () => finishAbort.current && finishAbort.current.abort() }} checks={finishChecks} onJump={(id) => { setSelected(id); setTimeout(() => { const el = document.querySelector('[data-testid="tl-selected-shot"], [data-testid="tl-selected-gfx"], [data-testid="tl-selected"]'); if (el) el.scrollIntoView({ behavior: "smooth", block: "center" }); }, 50); }} />
      <Tracks plan={plan} files={assets.files} selectedId={selGfx ? selGfx.id : selShot ? selShot.id : sel && sel.id} onSelect={setSelected} />
      {selMorph && (
        <div style={{ ...box, borderColor: "#F5F3EE" }} className="rounded-2xl border p-4 sm:p-5 flex flex-col gap-3" data-testid="tl-selected-morph">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Chip kind="gfx">Morphing animation</Chip>
            <span style={{ color: COLORS.textMuted }} className="text-[13px]">{clock(selMorph.at)} to {clock(selMorph.at + selMorph.seconds)}</span>
          </div>
          <MorphCard beat={selMorph} beats={plan.morph} under={under} slug={`EXPLAINER DESK${title ? ` · ${String(title).slice(0, 24)}` : ""}`} />
        </div>
      )}
      {selGfx && (
        <div style={{ ...box, borderColor: GFX.solid }} className="rounded-2xl border p-4 sm:p-5 flex flex-col gap-3" data-testid="tl-selected-gfx">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Chip kind="gfx">{gfxName(selGfx)}</Chip>
            <span style={{ color: COLORS.textMuted }} className="text-[13px]">Over {nameOf(sel)} · {clock(selGfx.at)} to {clock(selGfx.at + selGfx.seconds)}</span>
          </div>
          {gfxWithVertical(selGfx, selGfx.id)}
        </div>
      )}
      {selShot && (
        <div style={{ ...box, borderColor: TONE.vis.solid }} className="rounded-2xl border p-4 sm:p-5 flex flex-col gap-3" data-testid="tl-selected-shot">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Chip kind="vis">Footage & photos</Chip>
            <span style={{ color: COLORS.textMuted }} className="text-[13px]">Over {nameOf(sel)} · {clock(selShot.at)} to {clock(selShot.at + selShot.seconds)}</span>
          </div>
          <FileSlot assets={assets} slot={selShot.id} shot label={assets.files[selShot.id] ? "This shot's file" : "Add this shot's photo or clip"} sub={`${clock(selShot.at)}–${clock(selShot.at + selShot.seconds)}`} accept={["photo", "video"]} finds={selShot.searches} verticalFor={verticalFor} setVertical={setVertical} />
          {shotCard(selShot)}
        </div>
      )}
      {sel && !selGfx && !selShot && (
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
      <ThumbSection onUsePackage={onUsePackage} packages={vo.packages} packageChosen={vo.packageChosen} packageWhy={vo.packageWhy} desk={deskOf(clipAnalysis ? "clipAnalysis" : format)} title={title} meta={(result.videos && result.videos[0]) || {}} short={vo.short} strip={(plan.strips && plan.strips[0] && plan.strips[0].fields) || null} assets={assets} />
    </div>
  );

  return (
    <section style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border }} className="rounded-2xl border p-4 sm:p-5 flex flex-col gap-4">
      {header}
      {view === "timeline" ? timelineView : packageView}
    </section>
  );
}


// The edit as tracks on one time scale. Zoomable; labels shrink to fit their
// block; the selected stretch is highlighted down every track.
const ZOOMS = [["fit", 1, "Fit"], ["2x", 2, "2×"], ["4x", 4, "4×"]];
const HEAD = 124;
function Tracks({ plan, selectedId, onSelect, files = {} }) {
  const items = plan.items;
  const [zoom, setZoomState] = useState(() => { try { return Number(localStorage.getItem("vo-zoom")) || 1; } catch (e) { return 1; } });
  const setZoom = (z) => { setZoomState(z); try { localStorage.setItem("vo-zoom", String(z)); } catch (e) { /* ignore */ } };
  const boxRef = useRef(null);
  const [width, setWidth] = useState(1000);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth || 1000);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const total = Math.max(1, plan.total);
  const lane = Math.max(640, width - HEAD - 2) * zoom;
  const pps = lane / total;
  const x = (sec) => sec * pps;

  // Ruler: minor ticks at least ~22px apart, labels at least ~80px apart.
  const minor = [1, 2, 5, 10, 15, 30, 60].find((s) => s * pps >= 22) || 60;
  const major = [5, 10, 15, 30, 60, 120, 300].find((s) => s * pps >= 80 && s % minor === 0) || 300;
  const ticks = [];
  for (let s = 0; s <= total; s += minor) ticks.push({ s, major: s % major === 0 });

  const selItem = items.find((i) => i.id === selectedId);
  const selG = plan.graphics.find((g) => g.id === selectedId) || (plan.strips || []).find((g) => g.id === selectedId) || plan.shots.find((sh) => sh.id === selectedId);
  const band = selG ? { at: selG.at, seconds: selG.seconds } : selItem ? { at: selItem.at, seconds: selItem.seconds } : null;

  const block = ({ key, at, seconds, id, title, short, sub, style, testid }) => {
    const w = Math.max(3, x(seconds) - 3);
    const mode = w >= 96 ? "full" : w >= 40 ? "short" : "none";
    const active = selectedId === id;
    return (
      <button key={key} type="button" onClick={() => onSelect(id)} title={`${title} · ${clock(at)}–${clock(at + seconds)} (${len(seconds)})`}
        aria-label={`${title}, ${clock(at)} to ${clock(at + seconds)}`} aria-pressed={active} data-testid={testid}
        style={{ position: "absolute", top: 0, bottom: 0, left: x(at) + 1.5, width: w, ...style, boxShadow: active ? `0 0 0 2px ${COLORS.textPrimary}` : "none" }}
        className="rounded-md text-left overflow-hidden px-2 flex flex-col justify-center hover:brightness-110 transition-[filter]">
        {mode === "full" && <React.Fragment>
          <span className="text-[13px] font-bold truncate leading-tight">{title}</span>
          {sub && <span className="text-[11px] font-medium truncate leading-tight opacity-75 mt-0.5" style={{ fontVariantNumeric: "tabular-nums" }}>{sub}</span>}
        </React.Fragment>}
        {mode === "short" && <span className="text-[12px] font-bold truncate">{short}</span>}
      </button>
    );
  };

  const voStyle = (it) => it.estimated
    ? { backgroundColor: "rgba(45,212,196,0.08)", color: TONE.vo.text, border: `1px dashed ${TONE.vo.solid}` }
    : { backgroundColor: TONE.vo.solid, color: TONE.vo.ink };
  const tracks = [
    ...((plan.strips || []).length ? [["V5", "Headline strip", plan.strips.map((g, i) => block({ key: g.id, id: g.id, at: g.at, seconds: g.seconds,
      title: (g.fields && g.fields.headline) || g.title, short: `Strip ${i + 1}`, sub: `${i === 0 ? "Builds in" : "Headline changes"}${g.stripClock && g.stripClock.last ? " · wipes out" : ""} · ${len(g.seconds)}`,
      style: { backgroundColor: "#FF5A26", color: "#0B0B0C" }, testid: `tl-strip-${g.id}` }))]] : []),
    ...((plan.morph || []).length ? [["V4", "Morphing animation", plan.morph.map((m) => block({ key: m.id, id: m.id, at: m.at, seconds: m.seconds,
      title: m.label || ({ count: "Count", oneOf: "One of many", window: "Part of a whole", timeline: "Timeline", steps: "Steps", compare: "Compare", sides: "Two sides", flow: "Flow", none: "Resting" })[m.shape] || "Beat", short: m.big || "Beat", sub: `${({ column: "Column", overprint: "Overprint", letterbox: "Letterbox" })[m.layout] || ""} · ${len(m.seconds)}`,
      style: { backgroundColor: "#F5F3EE", color: "#0B0B0C" }, testid: `tl-morph-${m.id}` }))]] : []),
    ...(plan.graphics.length ? [["V3", "Animations", plan.graphics.map((g) => block({ key: g.id, id: g.id, at: g.at, seconds: g.seconds,
      title: gfxName(g), short: ({ map: "Map", number: "Number", bars: "Chart", timeline: "Timeline", card: "Fact", scene: "Anim.", custom: "Custom" })[g.kind] || "Anim.", sub: len(g.seconds),
      style: { backgroundColor: GFX.solid, color: GFX.ink }, testid: `tl-gfx-${g.id}` }))]] : []),
    ["V2", "Footage & photos", plan.shots.map((sh) => block({ key: sh.id, id: sh.id, at: sh.at, seconds: sh.seconds,
      title: sh.show, short: sh.from ? "Source" : "Photo", sub: files[sh.id] ? `Added${files[sh.id].source ? ` · ${files[sh.id].source}` : " · needs its source"}` : sh.from ? `From the source · ${sh.from.replace(/^source\s*/i, "")}` : (sh.searches && sh.searches[0]) ? `Find: ${sh.searches[0].q}` : "",
      style: files[sh.id] ? { backgroundColor: TONE.vis.solid, color: TONE.vis.ink || "#0B0B0C", border: `1px solid ${TONE.vis.solid}` } : { backgroundColor: TONE.vis.soft, color: TONE.vis.text, border: `1px dashed ${TONE.vis.border}` }, testid: `tl-vis-${sh.id}` }))],
    ["V1", "Source video", items.filter((it) => it.type !== "vo").map((it) => block({ key: it.id, id: it.id, at: it.at, seconds: it.seconds,
      title: `${it.speaker || nameOf(it)}${it.source ? ` · ${it.source}` : ""}`, short: it.type === "open" ? "Open" : `Clip ${it.number}`,
      sub: `${it.type === "open" ? "Cold open" : `Clip ${it.number}`} · ${len(it.seconds)}${it.sourceIn != null ? ` · from ${srcClock(it.sourceIn)}` : ""}${it.found === false ? " · not found" : ""}`,
      style: { backgroundColor: TONE[it.type].solid, color: TONE[it.type].ink }, testid: `tl-v1-${it.id}` }))],
    ["A1", "Voice-over", items.filter((it) => it.type === "vo").map((it) => block({ key: it.id, id: it.id, at: it.at, seconds: it.seconds,
      title: `VO ${it.number}${it.label ? ` · ${it.label}` : ""}`, short: `VO ${it.number}`,
      sub: `${it.estimated ? "~" : ""}${len(it.seconds)} · ${it.audio && !it.stale ? "audio ready" : "no audio yet"}`,
      style: voStyle(it), testid: `tl-a1-${it.id}` }))],
    ["A2", "Source audio", items.filter((it) => it.type !== "vo").map((it) => block({ key: it.id, id: it.id, at: it.at, seconds: it.seconds,
      title: it.speaker || "Source audio", short: "Audio", sub: len(it.seconds),
      style: { backgroundColor: "rgba(167,139,250,0.22)", color: TONE.clip.text }, testid: `tl-a2-${it.id}` }))],
  ];

  // Left/right arrows step through the running order.
  const order = items.map((i) => i.id);
  const onKey = (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const cur = selG ? selG.blockId : selectedId;
    const i = order.indexOf(cur);
    const n = e.key === "ArrowRight" ? Math.min(order.length - 1, i + 1) : Math.max(0, i - 1);
    if (n !== i && n >= 0) { e.preventDefault(); onSelect(order[n]); }
  };
  // keep the selected block in view when zoomed in
  useEffect(() => {
    const el = boxRef.current;
    if (!el || !band || zoom === 1) return;
    const left = HEAD + x(band.at), right = HEAD + x(band.at + band.seconds);
    if (left < el.scrollLeft + HEAD || right > el.scrollLeft + el.clientWidth) el.scrollTo({ left: Math.max(0, left - HEAD - 40), behavior: "smooth" });
  }, [selectedId, zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  const rowBg = "#0E1014";
  const grid = ticks.map((t) => <span key={t.s} aria-hidden="true" style={{ position: "absolute", top: 0, bottom: 0, left: x(t.s), width: 1, backgroundColor: t.major ? "rgba(255,255,255,0.07)" : "rgba(255,255,255,0.025)" }} />);
  const bandEl = band && <span aria-hidden="true" style={{ position: "absolute", top: 0, bottom: 0, left: x(band.at), width: x(band.seconds), backgroundColor: "rgba(255,255,255,0.045)", borderLeft: "1px solid rgba(255,255,255,0.25)", borderRight: "1px solid rgba(255,255,255,0.25)" }} />;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span style={{ color: COLORS.textMuted }} className="text-xs">Click a block for details. Use ← → to step through.</span>
        <div role="group" aria-label="Zoom" style={{ backgroundColor: COLORS.bg, borderColor: COLORS.border }} className="inline-flex rounded-lg border p-0.5">
          {ZOOMS.map(([k, z, l]) => (
            <button key={k} type="button" onClick={() => setZoom(z)} aria-pressed={zoom === z} data-testid={`tl-zoom-${k}`}
              style={zoom === z ? { backgroundColor: "#262B35", color: COLORS.textPrimary } : { color: COLORS.textMuted }}
              className="px-3 py-1.5 rounded-md text-xs font-bold">{l}</button>
          ))}
        </div>
      </div>
      <div ref={boxRef} tabIndex={0} onKeyDown={onKey} style={{ borderColor: COLORS.border, backgroundColor: rowBg }} className="rounded-2xl border overflow-x-auto outline-none focus-visible:ring-2" data-testid="tl-scroller">
        <div style={{ width: HEAD + lane }} className="flex flex-col">
          <div style={{ borderColor: COLORS.border }} className="flex border-b">
            <span style={{ width: HEAD, backgroundColor: rowBg, borderColor: COLORS.border, color: COLORS.textMuted }} className="sticky left-0 z-20 shrink-0 px-3 py-2 text-[11px] border-r">Time</span>
            <div className="relative h-8" style={{ width: lane }}>
              {ticks.map((t) => (
                <span key={t.s} aria-hidden={!t.major} style={{ position: "absolute", left: x(t.s), bottom: 0, height: t.major ? 12 : 6, width: 1, backgroundColor: t.major ? "#4A5160" : "#2A2F39" }} />
              ))}
              {ticks.filter((t) => t.major).map((t) => (
                <span key={`l${t.s}`} style={{ position: "absolute", left: x(t.s) + 4, top: 6, color: COLORS.textMuted, fontVariantNumeric: "tabular-nums" }} className="text-[11px]">{clock(t.s)}</span>
              ))}
            </div>
          </div>
          {tracks.map(([code, name, blocks]) => (
            <div key={code} style={{ borderColor: "#1C2028" }} className="flex border-b last:border-b-0" data-testid={`tl-track-${code}`}>
              <div style={{ width: HEAD, backgroundColor: rowBg, borderColor: COLORS.border }} className="sticky left-0 z-20 shrink-0 px-3 py-2 border-r flex flex-col justify-center">
                <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-bold">{code}</span>
                <span style={{ color: COLORS.textMuted }} className="text-[11px] leading-tight">{name}</span>
              </div>
              <div className="relative py-2" style={{ width: lane }}>
                <div className="absolute inset-0">{grid}{bandEl}</div>
                <div className="relative h-12">{blocks}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
