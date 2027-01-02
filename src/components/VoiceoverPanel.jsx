import React, { useState, useEffect, useRef, useMemo } from "react";
import { COLORS } from "../lib/core";
import { rateOf, buildPlan, clock, srcClock, len, textHash, words, searchUrl, WHERE_LABEL, slotOf, SFX_LEN, soundSlot } from "../lib/voPlan";
import { speakTimed, audioSeconds, familyOf, tagsWorkWith } from "../lib/eleven";
import MotionCard, { GFX, gfxName } from "./MotionCard";
import ShortStudio from "./ShortStudio";
import ClipPicker from "./ClipPicker";
import { useAssets, FileSlot, FilesBar, ThumbSection, LookNote, ClipTrimmer, ReplaceClip } from "./AssemblePanel";
import { makeUnder } from "../lib/footage";
import { mapData } from "./CustomCard";
import MorphCard from "./MorphCard";
import Editor from "./Timeline";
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

export default function VoiceoverPanel({ ideas = null, onUsePackage = null, sharedFilesId = null, sourceName = "", result, transcript, packageId, serverPkg, aiConfig, aiConfigReady = true, isSupervisor, onUpdatePackage, onUploadAudio, onUploadAsset, onDesign, title, clipAnalysis = false, format = "" }) {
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
  const assets = useAssets(packageId, (sid) => verticalFor(sid), (sid, v) => setVertical(sid, v), sharedFilesId, title || "");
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
  const cardProps = (g) => ({ lockStyle: format === "segment" || clipAnalysis, g, saved: g.edited ? null : designFor(g.id), onDesign, onSave: saveDesign, under: underRef.current, at: atOf(g) });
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
  // footage redone after the editor rewrote a block's words (saved on the package as voShots)
  const [localShots, setLocalShots] = useState({});
  const shotsOver = { ...((serverPkg || {}).voShots || {}), ...localShots };
  const vo0 = result && result.voiceover;
  const vo = useMemo(() => (vo0 && Object.keys(shotsOver).length ? { ...vo0, blocks: (vo0.blocks || []).map((b) => (shotsOver[b.id] ? { ...b, shots: shotsOver[b.id] } : b)) } : vo0), [vo0, JSON.stringify(shotsOver)]); // eslint-disable-line react-hooks/exhaustive-deps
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
    setLocalCut(null); setLocalThumb(null); setLocalMarkers(null); cutPast.current = []; cutFuture.current = [];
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
  // the editor's trims and moves on the timeline (kept on the package), with undo and redo
  const [localCut, setLocalCut] = useState(null);
  const cut = localCut || ((serverPkg || result || {}).timelineEdit) || {};
  const cutPast = useRef([]), cutFuture = useRef([]);
  // an edit that couldn't be saved says so (it used to be lost on the next reload without a word)
  const [saveNote, setSaveNote] = useState("");
  const keepOnPackage = (fields) => { if (!packageId || !onUpdatePackage) return; Promise.resolve(onUpdatePackage(packageId, fields)).then((ok) => setSaveNote(ok === false ? "Your last edit isn't saved: check the connection, then make any edit to save them all. Don't close this tab yet." : ""), () => setSaveNote("Your last edit isn't saved: check the connection. Don't close this tab yet.")); };
  const saveCut = (next) => { setLocalCut(next); keepOnPackage({ timelineEdit: next }); };
  const [localThumb, setLocalThumb] = useState(null);
  const thumbTimer = useRef(0);
  const thumbEdit = localThumb || ((serverPkg || result || {}).thumbEdit) || {};
  const saveThumb = (next) => { setLocalThumb(next); clearTimeout(thumbTimer.current); thumbTimer.current = setTimeout(() => keepOnPackage({ thumbEdit: next }), 700); };
  const applyCut = (fn) => { const next = fn(cut); cutPast.current.push(cut); cutFuture.current = []; saveCut(next); };
  // markers: the editor's notes at points in the video
  const [localMarkers, setLocalMarkers] = useState(null);
  const markers = localMarkers || ((serverPkg || result || {}).timelineMarkers) || [];
  const saveMarkers = (list) => { setLocalMarkers(list); if (packageId && onUpdatePackage) onUpdatePackage(packageId, { timelineMarkers: list }); };
  const plan = useMemo(() => buildPlan(vo, transcript, { audio, edits, speed, voice, cut, sourceName, desk: format === "segment" ? "News Desk" : clipAnalysis ? "Hill Desk" : "Explainer Desk" }), [sourceName, vo, transcript, JSON.stringify(audio, (k, v) => (k === "blob" ? undefined : v)), JSON.stringify(edits), JSON.stringify(cut), speed, voice.voiceId, voice.model, JSON.stringify(localTone), JSON.stringify(server.voTone || {}), voiceKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!plan) return null;
  const items = plan.items;
  // the editor's files under the graphics, for footage in their green
  const under = useMemo(() => makeUnder({ plan, items, files: assets.files }), [plan, assets.files]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => under.dispose(), [under]);
  planRef.current = plan; underRef.current = under;
  // the finished video: made here from the timeline, the files and the voice-over
  const [finishing, setFinishing] = useState(null); // { stage, progress } while making
  const [exportAs, setExportAsState] = useState(() => { try { return { size: 1080, fps: 30, ...JSON.parse(localStorage.getItem("vo-export") || "{}") }; } catch (e) { return { size: 1080, fps: 30 }; } });
  const setExportAs = (patch) => setExportAsState((x) => { const n = { ...x, ...patch }; try { localStorage.setItem("vo-export", JSON.stringify(n)); } catch (e) { /* private */ } return n; });
  const [finishNote, setFinishNote] = useState("");
  const finishAbort = useRef(null);
  const voiceBlob = async (it) => {
    if (!it.audio || it.stale) return null;
    const local = localAudio[it.id];
    if (local && local.blob) return local.blob;
    try { const r = await fetch(it.audio.url); return r.ok ? await r.blob() : null; } catch (e) { return null; }
  };
  const makeFinished = async (opt) => {
    if (finishing && !(opt && opt.silentOk)) return;
    const silentOk = !!(opt && opt.silentOk);
    const left = finishChecks.filter((c) => !c.ok);
    if (!silentOk && left.length && !window.confirm(`Still missing: ${left.map((c) => c.label).join("; ")}.\n\nMake the video anyway? Empty shots show the plate, blocks without audio are silent.`)) return;
    setFinishNote(""); setFinishing({ stage: "Starting…", progress: 0 });
    const ac = new AbortController(); finishAbort.current = ac;
    try {
      const { renderFinished } = await import("../lib/finishVideo");
      const verticals = plan.shots.filter((x) => verticalFor(x.id) && assets.files[x.id]).map((x) => ({ ...verticalGraphic(x, verticalFor(x.id), story), at: x.at, seconds: x.seconds }));
      const made = await renderFinished({
        plan, items, files: assets.files, graphics: [...plan.graphics, ...(plan.strips || [])], verticals,
        codeFor: (g) => (g.edited && g.code) || ((designFor(g.id) || {}).code) || g.code || "", dataFor: (g) => mapData(g), voiceBlob, slug: `EXPLAINER DESK${title ? ` · ${String(title).slice(0, 24)}` : ""}`,
        size: exportAs.size, fps: exportAs.fps, silentOk,
        onStage: (st) => setFinishing((f) => ({ ...(f || {}), stage: st })), onProgress: (p) => setFinishing((f) => ({ ...(f || {}), progress: p })), signal: ac.signal,
      });
      if (!made) throw new Error("This browser can't make MP4 files. Use Chrome or Edge on a computer.");
      const url = URL.createObjectURL(made.blob);
      const a = document.createElement("a"); a.href = url; a.download = `${String(title || "video").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}.mp4`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 8000);
      setFinishNote(made.bad ? `Downloaded. ${made.bad} animation frame${made.bad > 1 ? "s" : ""} failed to draw and were left out; redesign that animation and make it again.` : "Downloaded.");
    } catch (e) {
      if (e && e.missingSound && window.confirm(`These would be silent in the video:\n\n${e.missingSound.map((x) => `• ${x}`).join("\n")}\n\nMake it anyway? Cancel to fix them first (add the file again, or make its audio again).`)) { await makeFinished({ silentOk: true }); return; }
      if (!e.cancelled) setFinishNote((e && e.message) || "Couldn't make the video.");
    }
    setFinishing(null);
  };
  // the edits model the timeline drags against: what each block's edges and body can do
  const fr = (v) => Math.round(v * 30) / 30;
  const mixSet = cut.mix ? Object.entries(cut.mix).filter(([k, v]) => (k === "vol" ? Object.keys(v || {}).length : (k === "fadeIn" ? v !== 1 : k === "fadeOut" ? v !== 2 : v !== 0))).length : 0;
  const cutCount = ["clip", "cut", "gfx", "strip", "drop", "split", "fx", "frame", "stripText", "stripHead", "own", "plate", "addClips", "addShots", "addPlates", "addStrips", "stripDrop", "sting", "speed"].reduce((n, k) => n + Object.keys(cut[k] || {}).length, 0) + (cut.sfx || []).length + mixSet + (cut.fxAll !== undefined ? 1 : 0) + (cut.signoff !== undefined ? 1 : 0) + (cut.order ? 1 : 0);
  const uid = () => Math.random().toString(36).slice(2, 9);
  // ONE CLIP SWAPPED for the editor's own file (kept in its own slot, so the source video and every other clip stay)
  const setOwnPart = (c, it, patch) => { const o = (c.own || {})[it.own.key]; return !o ? c : { ...c, own: { ...c.own, [it.own.key]: { ...o, parts: (o.parts || []).map((p) => ((p.k || "") === it.own.k ? { ...p, ...patch } : p)) } } }; };
  const replaceClip = async (it, file) => {
    if (!file) return;
    const slot = `own-${uid()}`;
    const d = await assets.add(slot, file, { accept: it.sourceIn == null ? ["video"] : ["video", "photo"] });
    if (!d) return;
    // the clip's length to start with (or the whole file, if it's shorter); the editor sets in and out from there
    const part = { slot, in: 0, out: fr(Math.max(0.5, Math.min(d.duration || it.seconds, it.seconds))) };
    applyCut((c) => {
      // the old picture's framing isn't the new one's
      const { [it.id]: _f, ...frame } = c.frame || {};
      const o = it.own && it.own.mode === "full" ? (c.own || {})[it.own.key] : null;
      if (o && o.parts.length > 1) return { ...setOwnPart(c, it, part), frame };
      const key = it.own ? it.own.key : it.id;
      return { ...c, frame, own: { ...(c.own || {}), [key]: d.kind === "photo" ? { mode: "picture", slot, off: 0 } : { mode: "full", parts: [{ k: "", ...part }] } } };
    });
    setSelected(it.id);
  };
  const restoreClip = (it) => { if (it.added && !it.quote) { applyCut((c) => ({ ...c, drop: { ...(c.drop || {}), [it.id]: true } })); return; } applyCut((c) => { const { [it.own.key]: _o, ...own } = c.own || {}; const { [it.id]: _f, ...frame } = c.frame || {}; return { ...c, own, frame }; }); setSelected(it.own.key); };
  // picture and sound, or the picture only with the source's words under it
  const clipMode = (it, mode) => {
    if (it.own.mode === mode) return;
    const f = assets.files[it.own.slot] || {};
    if (mode === "picture") assets.update(it.own.slot, { inAt: it.sourceIn || 0, outAt: null });
    applyCut((c) => ({ ...c, own: { ...(c.own || {}), [it.own.key]: mode === "picture" ? { mode, slot: it.own.slot, off: 0 }
      : { mode, parts: [{ k: "", slot: it.own.slot, in: fr((f.inAt || 0) + (it.own.off || 0)), out: fr(Math.max((f.inAt || 0) + (it.own.off || 0) + 0.5, Math.min(f.duration || 1e9, (f.inAt || 0) + (it.own.off || 0) + it.seconds))) }] } } }));
  };
  // ADDING AND MOVING. Strips edited before they had keys of their own were kept by their place in the row: they get
  // their keys before anything can change that place.
  const rekey = (c) => {
    const by = Object.fromEntries((plan.strips || []).map((g) => [g.id, g.key])), fix = (m) => (m ? Object.fromEntries(Object.entries(m).map(([k, v]) => [by[k] || k, v])) : m);
    return { ...c, ...(c.stripText ? { stripText: fix(c.stripText) } : {}), ...(c.strip ? { strip: fix(c.strip) } : {}) };
  };
  const runOrder = () => items.filter((x) => x.type !== "open").map((x) => x.id);
  const blockAt = (T) => items.find((x) => T < x.at + x.seconds) || items[items.length - 1] || null; // (on a logo: the block it leads into)
  const baseOf = (id) => String(id || "open").split(/[@~]/)[0];
  const moveBlock = (id, index) => { const rest = runOrder().filter((x) => x !== id); rest.splice(Math.max(0, Math.min(rest.length, index)), 0, id); if (rest.join() !== runOrder().join()) applyCut((c) => ({ ...rekey(c), order: rest })); };
  const [picker, setPicker] = useState(null); // the block a new clip goes after
  const addClip = (blk, own = null) => {
    const id = `x${uid()}`, a = picker, ord = runOrder(); ord.splice(a && a.type !== "open" ? ord.indexOf(a.id) + 1 : 0, 0, id);
    applyCut((c) => ({ ...rekey(c), order: ord, addClips: [...(c.addClips || []), { ...blk, id, after: baseOf(a && a.id) }], ...(own ? { own: { ...(c.own || {}), [id]: { mode: "full", parts: [{ k: "", ...own }] } } } : {}) }));
    setPicker(null); setSelected(id);
  };
  const addOwnClip = async (file) => {
    const slot = `own-${uid()}`, d = await assets.add(slot, file, { accept: ["video"] });
    if (d) addClip({ speaker: "", quote: "", label: "Your clip" }, { slot, in: 0, out: fr(Math.max(0.5, Math.min(d.duration || 10, 20))) }); else setPicker(null);
  };
  const fxPartIn = (c, id, patch) => { const now = (c.fx || {})[id] || (plan.fx && plan.fx.all), o = now && typeof now === "object" ? now : { k: now }; const { on: _on, ...rest } = o; return { ...c, fx: { ...(c.fx || {}), [id]: { ...rest, ...patch } } }; };
  const stingIn = (c, id, patch) => {
    const g = (plan.stings || []).find((x) => x.id === `sting:${id}`), now = g ? { k: g.kind, ...(g.words ? { w: g.words } : {}), ...(g.sound ? {} : { q: true }) } : {}, o = patch ? { ...now, ...patch } : false;
    return id === "end" ? { ...c, signoff: o } : { ...c, sting: { ...(c.sting || {}), [id]: o } };
  };
  const editsApi = {
    // a block earlier or later in the running order (the cold open stays first)
    move: (id, by) => { const o = runOrder(), i = o.indexOf(id); if (i >= 0) moveBlock(id, i + by); },
    canMove: (id, by) => { const o = runOrder(), i = o.indexOf(id); return i >= 0 && i + by >= 0 && i + by < o.length; },
    // something new at the playhead; returns what to tell the editor
    add: (kind, T) => {
      const it = blockAt(T); if (!it) return "";
      const id = `n${uid()}`, off = fr(Math.max(0, Math.min(it.seconds - 0.5, T - it.at)));
      if (kind === "clip") { setPicker(it); return ""; }
      if (kind === "shot") {
        const here = plan.shots.filter((x) => T >= x.at - 0.02 && T < x.at + x.seconds).pop();
        const bare = here && !assets.files[slotOf(here, assets.files).slot];
        if (bare && (T - here.at < 1 || here.seconds < 4)) { setSelected(here.id); return "This shot is still empty, so use it: add its photo or clip."; }
        if (it.type !== "vo") {
          const T0 = Math.max(it.at, Math.min(T, it.at + it.seconds - 1)), next = plan.shots.find((x) => x.over && x.at > T0 + 0.5), cutShort = here && here.over && T0 - here.at >= 0.5;
          const at0 = here && here.over && !cutShort ? Math.min(here.at + here.seconds, it.at + it.seconds - 0.5) : T0;
          applyCut((c) => ({ ...c, addShots: [...(c.addShots || []).map((x) => (cutShort && x.id === here.id ? { ...x, seconds: fr(T0 - here.at) } : x)),
            { id, over: true, blockId: it.splitOf || it.id, off: fr(at0 - it.at), ...(it.sourceIn != null ? { src: fr(it.sourceIn + (at0 - it.at)) } : {}), seconds: fr(Math.max(0.5, Math.min(5, (next ? next.at : Infinity) - at0))) }] }));
          setSelected(id); return "Shot added over the clip; its sound carries on underneath. Add its photo or clip, and drag its edges for its length.";
        }
        // right on another shot's start, the new one takes its second half
        if (here && T - here.at < 0.5) { applyCut((c) => ({ ...c, addShots: [...(c.addShots || []), { id, blockId: it.id, off: fr(here.at - it.at + here.seconds / 2) }] })); setSelected(id); return "Shot added in the second half of the one that was here. Add its photo or clip."; }
        applyCut((c) => ({ ...c, addShots: [...(c.addShots || []), { id, blockId: it.id, off }] })); setSelected(id); return "Shot added at the playhead. Add its photo or clip.";
      }
      if (kind === "strip") { applyCut((c) => ({ ...rekey(c), addStrips: [...(c.addStrips || []), { id, blockId: it.id, off, headline: "New headline" }] })); setSelected(id); return "The headline changes here. Write its words."; }
      // never under another plate: it starts when that one ends, or takes over from it
      const secs = Math.min(5, it.seconds), taken = plan.graphics.filter((g) => g.overlay && g.at < it.at + it.seconds && g.at + g.seconds > it.at).sort((a, b) => a.at - b.at);
      let at0 = it.at + Math.min(off, Math.max(0, it.seconds - secs)), moved = false;
      taken.forEach((g) => { if (at0 < g.at + g.seconds - 0.05 && at0 + 1.5 > g.at) { at0 = g.at + g.seconds; moved = true; } });
      const after = taken.find((g) => g.at >= at0 - 0.01); let room = Math.min(it.at + it.seconds, after ? after.at : Infinity) - at0;
      // no room after it: the one there ends at the playhead, and the new one takes over
      const on = taken.find((g) => T >= g.at && T < g.at + g.seconds), end = on && Math.min(on.at + on.seconds, it.at + it.seconds), takes = room < 1.5 && on && on.blockId === it.id && T - on.at >= 1.5 && end - T >= 1.5;
      if (takes) { at0 = T; room = end - T; moved = false; }
      if (room < 1.5) { const g = taken.find((x) => T < x.at + x.seconds) || taken[taken.length - 1]; if (g) setSelected(g.id); return "There's no room for another plate in this block. Shorten or take out the one selected first."; }
      const note = takes ? " The one that was here now ends where this starts." : moved ? " There was already a plate here, so it starts when that one ends." : "";
      const st = story.strip || {}, [name, ...role] = String(it.type === "vo" ? "" : it.speaker || "").replace(/^ANCHOR\s+/, "").split(",");
      const fields = { desk: format === "segment" ? "NEWS" : clipAnalysis ? "HILL" : "EXPLAINER", ...(kind === "locator" ? { place: st.place || "Place", detail: "" } : { name: name.trim() || "Full name", role: role.join(",").trim() || "Title", place: "", tag: "" }) };
      applyCut((c) => ({ ...c, ...(takes ? { gfx: { ...(c.gfx || {}), [on.id]: { off: fr(on.at - it.at), seconds: fr(T - on.at) } } } : {}), addPlates: [...(c.addPlates || []), { id, blockId: it.id, off: fr(at0 - it.at), seconds: fr(Math.min(secs, room)), pkg: kind, fields }] })); setSelected(id);
      return (kind === "locator" ? "Location added. Write the place." : "Name plate added. Check the name and title.") + note;
    },
    count: cutCount, canUndo: cutPast.current.length > 0, canRedo: cutFuture.current.length > 0,
    undo: () => { if (!cutPast.current.length) return; cutFuture.current.push(cut); saveCut(cutPast.current.pop()); },
    redo: () => { if (!cutFuture.current.length) return; cutPast.current.push(cut); saveCut(cutFuture.current.pop()); },
    reset: () => { if (window.confirm("Put every trim, cut, level, framing, strip edit, transition and sound effect back to how Clip Studio made it?")) applyCut(() => ({})); },
    // take blocks out (a sound effect is removed from the list), one or several, as one step to undo
    drop: (id) => editsApi.dropMany([id]),
    dropMany: (ids) => {
      ids.forEach((id) => { if ((cut.sfx || []).some((x) => x.id === id)) assets.drop(`sfx:${id}`); });
      applyCut((c0) => ids.reduce((c, id) => {
        const st = (plan.strips || []).find((x) => x.id === id);
        if (st) return { ...c, stripDrop: { ...(c.stripDrop || {}), [st.key]: true } };
        if (String(id).startsWith("fx:sting:")) return stingIn(c, id.slice(9), { q: true });
        if (String(id).startsWith("sting:")) return stingIn(c, id.slice(6), null);
        if (String(id).startsWith("fx:")) return fxPartIn(c, id.slice(3), { q: true });
        if ((c.sfx || []).some((x) => x.id === id)) return { ...c, sfx: c.sfx.filter((x) => x.id !== id) };
        return { ...c, drop: { ...(c.drop || {}), [id]: true } };
      }, ids.some((id) => (plan.strips || []).some((x) => x.id === id)) ? rekey(c0) : c0));
    },
    // SEVERAL BLOCKS AT ONCE: the same value for all of them, or one block's own look given to the others
    setMany: (ids, what, v) => applyCut((c) => {
      const put = (key, val) => { const m = { ...(c[key] || {}) }; ids.forEach((id) => { if (val == null) delete m[id]; else m[id] = val; }); return { ...c, [key]: m }; };
      if (what === "vol") return { ...c, mix: { ...(c.mix || {}), vol: { ...((c.mix || {}).vol || {}), ...Object.fromEntries(ids.map((id) => [id, v])) } } };
      if (what === "speed") return put("speed", v);
      if (what === "frame") return put("frame", v);
      return put("fx", v);
    }),
    // a run of blocks earlier or later in the running order, keeping their own order
    moveMany: (ids, by) => {
      const o = runOrder(), mine = o.filter((x) => ids.includes(x)), rest = o.filter((x) => !ids.includes(x)); if (!mine.length) return;
      const first = o.indexOf(mine[0]), at = Math.max(0, Math.min(rest.length, o.slice(0, first).filter((x) => !ids.includes(x)).length + by));
      rest.splice(at, 0, ...mine); if (rest.join() !== o.join()) applyCut((c) => ({ ...rekey(c), order: rest }));
    },
    // how fast a V2 clip plays
    setSpeed: (id, v) => applyCut((c) => { const m = { ...(c.speed || {}) }, sh = plan.shots.find((x) => x.id === id); if (v === 1 && !(sh && sh.fileOf)) delete m[id]; else m[id] = v; return { ...c, speed: m }; }),
    // the razor: a shot's cut is kept from its block's start, a clip's in seconds of the source
    split: (o, T) => {
      if (o.own && o.own.mode === "full") {
        // the editor's own file: its part in two
        const at0 = fr(o.sourceIn + (T - o.at));
        applyCut((c) => ({ ...c, own: { ...(c.own || {}), [o.own.key]: { ...c.own[o.own.key], parts: c.own[o.own.key].parts.flatMap((p) => ((p.k || "") === o.own.k ? [{ ...p, out: at0 }, { ...p, k: uid(), in: at0 }] : [p])) } } }));
      } else if (o.blockId) {
        const blk = items.find((x) => x.id === o.blockId); if (!blk) return;
        // a shot the editor added: the second half is another one, carrying the same file on
        if (o.over) { applyCut((c) => ({ ...c, addShots: (c.addShots || []).flatMap((x) => (x.id !== o.id ? [x] : [{ ...x, seconds: fr(T - o.at) }, { ...x, id: `n${uid()}`, off: fr((Number(x.off) || 0) + (T - o.at)), ...(x.src != null ? { src: fr(x.src + (T - o.at)) } : {}), seconds: fr(o.seconds - (T - o.at)), from: o.fileOf || o.id, skip: fr((o.mediaOffset || 0) + (T - o.at)) }])) })); return; }
        if (o.added) { applyCut((c) => ({ ...c, addShots: [...(c.addShots || []), { id: `n${uid()}`, blockId: o.blockId, off: fr(T - blk.at), from: o.fileOf || o.id, skip: fr((o.mediaOffset || 0) + (T - o.at)) }] })); return; }
        const base = o.fileOf || o.id, off = fr(T - blk.at);
        applyCut((c) => ({ ...c, split: { ...(c.split || {}), [base]: [...(((c.split || {})[base]) || []), off] } }));
      } else if (o.sourceIn != null) {
        const base = o.splitOf || o.id, src = fr(o.sourceIn + (T - o.at));
        applyCut((c) => ({ ...c, split: { ...(c.split || {}), [base]: [...(((c.split || {})[base]) || []), src] },
          // a swapped picture carries on over the cut
          ...(o.own ? { own: { ...(c.own || {}), [`${base}@${src}`]: { ...c.own[o.own.key], off: fr((o.own.off || 0) + (T - o.at)) } } } : {}) }));
      }
    },
    setMix: (patch) => applyCut((c) => ({ ...c, mix: { ...(c.mix || {}), ...patch } })),
    // a clip's or shot's framing (null puts it back to filling the frame)
    setFrame: (id, fr) => applyCut((c) => {
      const f = { ...(c.frame || {}) };
      if (!fr || (Number(fr.s || 1) === 1 && !Number(fr.x) && !Number(fr.y))) delete f[id];
      else f[id] = { s: Math.round(Number(fr.s || 1) * 100) / 100, x: Math.round(Number(fr.x || 0) * 1000) / 1000, y: Math.round(Number(fr.y || 0) * 1000) / 1000 };
      return { ...c, frame: f };
    }),
    // a strip's words (null: back to Clip Studio's), and the topic and place on every strip
    setStripText: (id, text) => applyCut((c) => { const t = { ...(c.stripText || {}) }; if (text == null) delete t[id]; else t[id] = String(text).slice(0, 90); return { ...c, stripText: t }; }),
    setStripHead: (patch) => applyCut((c) => ({ ...c, stripHead: { ...(c.stripHead || {}), ...patch } })),
    // a name plate's words (null: back to Clip Studio's)
    setPlate: (id, patch) => applyCut((c) => { const p = { ...(c.plate || {}) }; if (!patch) delete p[id]; else p[id] = { ...(p[id] || {}), ...patch }; return { ...c, plate: p }; }),
    setVol: (id, db) => applyCut((c) => ({ ...c, mix: { ...(c.mix || {}), vol: { ...((c.mix || {}).vol || {}), [id]: db } } })),
    setFx: (id, v) => applyCut((c) => ({ ...c, fx: { ...(c.fx || {}), [id]: v } })),
    // one part of a block's transition (its length, its sound), on top of what it has now
    setFxPart: (id, patch) => applyCut((c) => fxPartIn(c, id, patch)),
    // one transition for every cut, or for every source clip (in and out); null: cuts everywhere, and no block keeps its own
    setFxAll: (v) => applyCut((c) => { const { fx: _f, ...rest } = c; return { ...rest, fxAll: v || null }; }),
    // a logo before a block ("end": the sign-off), or a part of it changed (its words, its sound); null takes it out
    setSting: (id, patch) => applyCut((c) => stingIn(c, id, patch)),
    // Press into and out of every source clip, the opener after the cold open, the sign-off at the end
    houseSet: () => applyCut((c) => { const { fx: _f, ...rest } = c; return { ...rest, fxAll: { k: "press", on: "clips" }, signoff: { k: "close" }, ...(items[0] && items[0].type === "open" && items[1] ? { sting: { ...(c.sting || {}), [items[1].id]: { k: "opener" } } } : {}) }; }),
    // a sound effect at a time, or a whoosh as every animation comes in
    addSfx: (kind, t) => {
      if (kind === "auto") {
        const have = cut.sfx || [];
        const add = [...plan.graphics, ...(plan.strips || []).slice(0, 1)].map((g) => fr(Math.max(0, g.at - 0.3))).filter((tt) => !have.some((x) => Math.abs(x.t - tt) < 0.4)).map((tt) => ({ id: uid(), t: tt, kind: "whoosh", db: -6 }));
        if (add.length) applyCut((c) => ({ ...c, sfx: [...(c.sfx || []), ...add] }));
        return;
      }
      applyCut((c) => ({ ...c, sfx: [...(c.sfx || []), { id: uid(), t: fr(t), kind }] }));
    },
    addSfxFile: async (file, t) => {
      const id = uid();
      const seconds = await new Promise((res) => { const a = new Audio(); const u = URL.createObjectURL(file); a.preload = "metadata"; a.onloadedmetadata = () => { res(a.duration || 1); URL.revokeObjectURL(u); }; a.onerror = () => res(1); a.src = u; setTimeout(() => res(1), 4000); });
      await assets.add(`sfx:${id}`, file, { accept: ["audio"] });
      applyCut((c) => ({ ...c, sfx: [...(c.sfx || []), { id, t: fr(t || 0), kind: "file", name: file.name.replace(/\.[a-z0-9]+$/i, ""), seconds: fr(Math.min(30, seconds)) }] }));
    },
    handles: (kind, o, ghost) => {
      const done = (fn) => (v) => { ghost(null); if (v != null) applyCut(fn(fr(v))); };
      if (kind === "shot") {
        const it = items.find((x) => x.id === o.blockId); if (!it) return null;
        if (o.over) {
          // over a source clip a shot has its own start and length, and moves freely between its neighbours
          const near = plan.shots.filter((x) => x.over && x.id !== o.id), end = o.at + o.seconds, first = items.find((x) => x.type !== "vo" && (x.splitOf || x.id) === (it.splitOf || it.id));
          const lo = Math.max(first.at, ...near.filter((x) => x.at < o.at).map((x) => x.at + x.seconds)), hi = Math.min(o.until, ...near.filter((x) => x.at > o.at).map((x) => x.at));
          const put = (at, seconds) => (c) => { const p = items.find((x) => x.type !== "vo" && (x.splitOf || x.id) === (it.splitOf || it.id) && at >= x.at - 0.01 && at < x.at + x.seconds) || it;
            return { ...c, addShots: (c.addShots || []).map((x) => (x.id === o.id ? { ...x, off: fr(at - p.at), ...(p.sourceIn != null ? { src: fr(p.sourceIn + (at - p.at)) } : {}), seconds: fr(seconds) } : x)) }; };
          const show = (f) => (v) => ghost(v == null ? null : { [o.id]: f(v) });
          return {
            left: { value: o.at, min: lo, max: end - 0.5, ignore: [o.at], preview: show((v) => ({ at: v, seconds: end - v })), commit: done((v) => put(v, end - v)) },
            right: { value: end, min: o.at + 0.5, max: hi, ignore: [end], preview: show((v) => ({ at: o.at, seconds: v - o.at })), commit: done((v) => put(o.at, v - o.at)) },
            move: { value: o.at, min: lo, max: Math.max(lo, hi - o.seconds), ignore: [o.at, end], preview: show((v) => ({ at: v, seconds: o.seconds })), commit: done((v) => put(v, o.seconds)) },
          };
        }
        const sib = plan.shots.filter((x) => !x.over && x.blockId === o.blockId); const i = sib.findIndex((x) => x.id === o.id);
        const prev = sib[i - 1], next = sib[i + 1];
        const set = (id) => (v) => (c) => ({ ...c, cut: { ...(c.cut || {}), [id]: fr(v - it.at) } });
        return {
          left: prev ? { value: o.at, min: prev.at + 0.5, max: o.at + o.seconds - 0.5, ignore: [o.at], preview: (v) => ghost(v == null ? null : { [prev.id]: { at: prev.at, seconds: v - prev.at }, [o.id]: { at: v, seconds: o.at + o.seconds - v } }), commit: done(set(o.id)) } : null,
          right: next ? { value: next.at, min: o.at + 0.5, max: next.at + next.seconds - 0.5, ignore: [next.at], preview: (v) => ghost(v == null ? null : { [o.id]: { at: o.at, seconds: v - o.at }, [next.id]: { at: v, seconds: next.at + next.seconds - v } }), commit: done(set(next.id)) } : null,
        };
      }
      if (kind === "gfx") {
        const it = items.find((x) => x.id === o.blockId); if (!it) return null;
        const end = o.at + o.seconds, bEnd = it.at + it.seconds;
        const set = (at, seconds) => (c) => ({ ...c, gfx: { ...(c.gfx || {}), [o.id]: { off: fr(at - it.at), seconds: fr(seconds) } } });
        return {
          left: { value: o.at, min: it.at, max: end - 1, ignore: [o.at], preview: (v) => ghost(v == null ? null : { [o.id]: { at: v, seconds: end - v } }), commit: done((v) => set(v, end - v)) },
          right: { value: end, min: o.at + 1, max: bEnd, ignore: [end], preview: (v) => ghost(v == null ? null : { [o.id]: { at: o.at, seconds: v - o.at } }), commit: done((v) => set(o.at, v - o.at)) },
          move: { value: o.at, min: it.at, max: Math.max(it.at, bEnd - o.seconds), ignore: [o.at, end], preview: (v) => ghost(v == null ? null : { [o.id]: { at: v, seconds: o.seconds } }), commit: done((v) => set(v, o.seconds)) },
        };
      }
      // dragged along the timeline, a block passes a neighbour once its leading edge is over that one's middle
      const mover = () => (o.type === "open" || items.length < 3 ? null : { value: o.at, min: 0, max: Math.max(0, plan.total - o.seconds), ignore: [o.at, o.at + o.seconds], preview: (v) => ghost(v == null ? null : { [o.id]: { at: v, seconds: o.seconds } }),
        commit: (v) => { ghost(null); moveBlock(o.id, items.filter((x) => x.type !== "open" && x.id !== o.id && (x.at > o.at ? v + o.seconds > x.at + x.seconds / 2 : v > x.at + x.seconds / 2)).length); } });
      if (kind === "vo") return { move: mover() };
      if (kind === "clip") {
        const key = o.trimKey || o.id, full = o.own && o.own.mode === "full";
        const end = o.at + o.seconds, prior = (cut.clip || {})[key] || {};
        const fileEnd = full && assets.files[o.own.slot] && assets.files[o.own.slot].duration;
        const set = (dIn, dOut) => (c) => (full ? setOwnPart(c, o, { in: fr(Math.max(0, o.sourceIn + dIn)), out: fr(o.sourceOut + dOut) }) : { ...c, clip: { ...(c.clip || {}), [key]: o.sourceIn != null && o.sourceOut != null
          ? { srcIn: fr(Math.max(0, o.sourceIn + dIn)), srcOut: fr(o.sourceOut + dOut) }
          : { in: fr((Number(prior.in) || 0) + dIn), out: fr((Number(prior.out) || 0) + dOut) } } });
        return {
          move: mover(),
          left: { value: o.at, min: o.at - (o.sourceIn != null ? Math.min(30, o.sourceIn) : 10), max: end - 0.5, ignore: [o.at], preview: (v) => ghost(v == null ? null : { [o.id]: { at: o.at, seconds: o.seconds - (v - o.at) } }), commit: done((v) => set(v - o.at, 0)) },
          right: { value: end, min: o.at + 0.5, max: end + (fileEnd ? Math.max(0, Math.min(30, fileEnd - o.sourceOut)) : 30), ignore: [end], preview: (v) => ghost(v == null ? null : { [o.id]: { at: o.at, seconds: v - o.at } }), commit: done((v) => set(0, v - end)) },
        };
      }
      if (kind === "sfx" && o.auto) return null;
      if (kind === "sfx") {
        const set = (v) => (c) => ({ ...c, sfx: (c.sfx || []).map((x) => (x.id === o.id ? { ...x, t: v } : x)) });
        return { move: { value: o.at, min: 0, max: Math.max(0, plan.total - 0.1), ignore: [o.at, o.at + o.seconds], preview: (v) => ghost(v == null ? null : { [o.id]: { at: v, seconds: o.seconds } }), commit: done(set) } };
      }
      if (kind === "strip") {
        const list = plan.strips || []; const i = list.findIndex((x) => x.id === o.id);
        const prev = list[i - 1], next = list[i + 1];
        const offOf = (g, v) => { const b = items.find((x) => x.id === g.blockId); return fr(v - (b ? b.at : 0)); };
        const set = (g) => (v) => (c) => ({ ...c, strip: { ...(c.strip || {}), [g.key || g.id]: { off: offOf(g, v) } } });
        return {
          left: prev ? { value: o.at, min: prev.at + 1, max: o.at + o.seconds - 1, ignore: [o.at], preview: (v) => ghost(v == null ? null : { [prev.id]: { at: prev.at, seconds: v - prev.at }, [o.id]: { at: v, seconds: o.at + o.seconds - v } }), commit: done(set(o)) } : null,
          right: next ? { value: next.at, min: o.at + 1, max: next.at + next.seconds - 1, ignore: [next.at], preview: (v) => ghost(v == null ? null : { [o.id]: { at: o.at, seconds: v - o.at }, [next.id]: { at: v, seconds: next.at + next.seconds - v } }), commit: done(set(next)) } : null,
        };
      }
      return null;
    },
  };
  const verticalsNow = () => plan.shots.filter((x) => verticalFor(x.id) && assets.files[x.id]).map((x) => ({ ...verticalGraphic(x, verticalFor(x.id), story), at: x.at, seconds: x.seconds }));
  const slugNow = `EXPLAINER DESK${title ? ` · ${String(title).slice(0, 24)}` : ""}`;
  const compositorArgs = () => ({ plan, items, files: assets.files, graphics: [...plan.graphics, ...(plan.strips || [])], verticals: verticalsNow(), codeFor: (g) => (g.edited && g.code) || ((designFor(g.id) || {}).code) || g.code || "", dataFor: (g) => mapData(g), slug: slugNow });
  // what's left before the video can be finished, in the order an editor works through it
  const finishChecks = (() => {
    const f = assets.files, out = [];
    const clipsAll = items.filter((it) => it.type === "clip" || it.type === "open");
    const clipsNeed = clipsAll.filter((it) => soundSlot(it) === "source"), swaps = clipsAll.filter((it) => it.own);
    const lost = swaps.filter((it) => !f[it.own.slot] || f[it.own.slot].unreadable);
    if (lost.length) out.push({ key: "own", ok: false, label: `${lost.length} replaced clip${lost.length > 1 ? "s" : ""} without a file this browser can read`, detail: "add the file again, or go back to the source clip", jump: lost[0].id });
    const uncredited = swaps.filter((it) => f[it.own.slot] && !String(f[it.own.slot].source || "").trim());
    if (uncredited.length) out.push({ key: "owncredit", ok: false, label: `${uncredited.length} replaced clip${uncredited.length > 1 ? "s" : ""} without a source credit`, detail: "add who it's from, so it prints on screen", jump: uncredited[0].id });
    const untimed = clipsNeed.filter((it) => it.sourceIn == null);
    if (untimed.length) out.push({ key: "cliptimes", ok: false, label: `${untimed.length} clip${untimed.length > 1 ? "s" : ""} can't be cut automatically`, detail: "the transcript has no timestamps for them, so they'd be blank: cut them in Premiere", jump: untimed[0].id });
    if (clipsNeed.length) out.push({ key: "source", ok: !!f.source, label: f.source ? "Source video added" : "Add the source video", detail: `${clipsNeed.length} clip${clipsNeed.length > 1 ? "s" : ""} come from it` });
    const empty = plan.shots.filter((x) => !f[slotOf(x, f).slot]);
    out.push({ key: "shots", ok: !empty.length, label: empty.length ? `${empty.length} of ${plan.shots.length} shots have no photo or clip` : "Every shot has its photo or clip", detail: empty.length ? `first: ${clock(empty[0].at)} ${empty[0].show || ""}` : "", jump: empty[0] && empty[0].id });
    const noSrc = plan.shots.filter((x) => f[x.id] && !String(f[x.id].source || "").trim());
    if (plan.shots.some((x) => f[slotOf(x, f).slot])) out.push({ key: "credit", ok: !noSrc.length, label: noSrc.length ? `${noSrc.length} file${noSrc.length > 1 ? "s" : ""} without a source credit` : "Every file has its source", detail: noSrc.length ? `first at ${clock(noSrc[0].at)}` : "", jump: noSrc[0] && noSrc[0].id });
    const bad = plan.shots.filter((x) => f[x.id] && f[x.id].unreadable);
    if (bad.length) out.push({ key: "unreadable", ok: false, label: `${bad.length} file${bad.length > 1 ? "s" : ""} this browser can't read`, detail: "convert to MP4 (H.264)", jump: bad[0].id });
    const noAudio = items.filter((it) => it.type === "vo" && !(it.audio && !it.stale));
    out.push({ key: "audio", ok: !noAudio.length, label: noAudio.length ? `${noAudio.length} voice-over block${noAudio.length > 1 ? "s" : ""} without audio` : "All voice-over audio made", detail: noAudio.length ? `first: ${clock(noAudio[0].at)}` : "", jump: noAudio[0] && noAudio[0].id });
    const blank = [...plan.graphics.filter((g) => g.added && ["Full name", "Title", "Place"].some((w) => [(g.fields || {}).name, (g.fields || {}).role, (g.fields || {}).place].includes(w))), ...(plan.strips || []).filter((g) => g.added && (g.fields || {}).headline === "New headline")];
    if (blank.length) out.push({ key: "blank", ok: false, label: `${blank.length} added graphic${blank.length > 1 ? "s" : ""} still to be written`, detail: "a name, title, place or headline is a placeholder", jump: blank[0].id });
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
  const selGfx = plan.graphics.find((g) => g.id === selected) || (plan.strips || []).find((g) => g.id === selected || g.key === selected) || null;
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
  // a block whose words the editor changed, with footage still planned over words that are no longer there
  const normW = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const shotsStale = (it) => !!edits[it.id] && !shotsOver[it.id] && (it.shots || []).some((x) => !x.whole && x.covers && !normW(it.text).includes(normW(x.covers).slice(0, 60)));
  const [redoing, setRedoing] = useState({});
  const redoFootage = async (it) => {
    setRedoing((r) => ({ ...r, [it.id]: "busy" }));
    try {
      const { redoShots, getKeys } = await import("../lib/ai");
      const keys = getKeys();
      if (!keys.anthropic) throw new Error("Add the Anthropic key in Profile → Clip Studio first.");
      const shots = await redoShots({ block: { text: it.text }, transcript, title, apiKey: keys.anthropic, model: "claude-haiku-5-5" });
      if (!shots.length) throw new Error("No footage came back. Try again.");
      setLocalShots((x) => ({ ...x, [it.id]: shots }));
      if (packageId && onUpdatePackage) onUpdatePackage(packageId, { [`voShots.${it.id}`]: shots });
      setRedoing((r) => { const { [it.id]: _x, ...rest } = r; return rest; });
    } catch (e) { setRedoing((r) => ({ ...r, [it.id]: (e && e.message) || "Couldn't plan the footage." })); }
  };
  const saveEdit = async (it) => {
    const text = draft.trim();
    setEditing(null);
    if (!text || text === it.text) return;
    setLocalEdits((x) => ({ ...x, [it.id]: text }));
    if (shotsOver[it.id]) { setLocalShots((x) => { const { [it.id]: _x, ...rest } = x; return rest; }); if (packageId && onUpdatePackage) onUpdatePackage(packageId, { [`voShots.${it.id}`]: null }); }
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
          {Array.isArray(vo.misheard) && vo.misheard.length > 0 && (
            <div style={{ color: COLORS.orange }} className="text-xs leading-relaxed flex flex-col gap-0.5" data-testid="vo-misheard">
              <span className="font-bold">The transcript probably misheard these (it's made automatically). The script uses what the sources say; check what the clip really says:</span>
              {vo.misheard.map((m, i) => <span key={i}>“{m.heard}” → <b>{m.actual}</b>{m.source ? ` (${m.source})` : ""}</span>)}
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
            {shotsStale(it) && (
              <div style={{ backgroundColor: "rgba(255,90,38,0.08)", borderColor: "rgba(255,90,38,0.4)" }} className="rounded-xl border px-3 py-2 flex flex-wrap items-center gap-3" data-testid={`vo-shots-stale-${it.id}`}>
                <span style={{ color: COLORS.textPrimary }} className="text-xs flex-1 min-w-[220px]">You changed these words, but the footage below was planned for the old ones.</span>
                <button type="button" disabled={!!redoing[it.id]} onClick={() => redoFootage(it)} style={{ backgroundColor: COLORS.orange, color: "#0B0B0C" }} className="rounded-lg px-3 py-1.5 text-xs font-bold" data-testid={`vo-shots-redo-${it.id}`}>
                  {redoing[it.id] === "busy" ? "Planning the footage…" : "Update the footage"}
                </button>
                {redoing[it.id] && redoing[it.id] !== "busy" && <span style={{ color: COLORS.orange }} className="text-xs w-full">{redoing[it.id]}</span>}
              </div>
            )}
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
  // what the selected block is and what can be done to it: beside the viewer on a wide screen, under the tracks on a narrow one
  const selectedPanel = (
    <div className="flex flex-col gap-4">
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
          <FileSlot assets={assets} slot={selShot.id} need={selShot.seconds * rateOf(plan, selShot.id)} rate={rateOf(plan, selShot.id)} shot label={assets.files[selShot.id] ? "This shot's file" : "Add this shot's photo or clip"} sub={`${clock(selShot.at)}–${clock(selShot.at + selShot.seconds)}`} accept={["photo", "video"]} finds={selShot.searches} look={selShot.look} what={selShot.show} noteBelow verticalFor={verticalFor} setVertical={setVertical} />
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
                <ReplaceClip key={`r-${sel.id}`} it={sel} file={sel.own ? assets.files[sel.own.slot] : null} others={items.filter((x) => x.type !== "vo" && x.id !== sel.id).length}
                  onFile={(file) => replaceClip(sel, file)} onRestore={() => restoreClip(sel)} onMode={(m) => clipMode(sel, m)} canPicture={!(sel.own && sel.own.mode === "full" && sel.pieces > 1) && !(sel.own && !sel.own.timed)} />
                {sel.own && assets.files[sel.own.slot] && (
                  <FileSlot assets={assets} slot={sel.own.slot} label="Your file for this clip" sub={sel.own.mode === "full" ? "picture and sound" : "picture only"} accept={["video", "photo"]} shot={sel.own.mode === "picture"} need={(sel.own.off || 0) + sel.seconds} onPick={(file) => replaceClip(sel, file)} onRemove={() => restoreClip(sel)} />
                )}
                {(() => {
                  // the video its words come from, to set its in and out
                  const f = assets.files[soundSlot(sel)], full = sel.own && sel.own.mode === "full", key = sel.trimKey || sel.id;
                  return f && f.blob && !f.unreadable && f.kind !== "photo" ? (
                    <ClipTrimmer key={`${sel.id}-${soundSlot(sel)}`} f={f} clip={full ? sel : { ...sel, own: null }} name={nameOf(sel)}
                      onSet={(srcIn, srcOut) => applyCut((c) => (full ? setOwnPart(c, sel, { in: fr(srcIn), out: fr(srcOut) }) : { ...c, clip: { ...(c.clip || {}), [key]: { srcIn: fr(srcIn), srcOut: fr(srcOut) } } }))}
                      onReset={!full && (cut.clip || {})[key] ? () => applyCut((c) => { const { [key]: _x, ...rest } = c.clip || {}; return { ...c, clip: rest }; }) : null} />
                  ) : null;
                })()}
                {soundSlot(sel) === "source" && (() => {
                  const n = items.filter((x) => x.type !== "vo" && soundSlot(x) === "source").length;
                  return <FileSlot assets={assets} slot="source" label={assets.files.source ? "The source video" : "Add the source video"} sub={n > 1 ? `shared by ${n} clips on this timeline` : "this clip is cut from it"} accept={["video"]} askSource={false} sharedBy={n} />;
                })()}
                {sel.sourceIn != null && !(sel.own && sel.own.mode === "full") && (
                  <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
                    {[["In, in the source", srcClock(sel.sourceIn)], ["Out, in the source", srcClock(sel.sourceOut)], ["Length", len(sel.seconds)]].map(([l, v]) => (
                      <div key={l} style={{ backgroundColor: COLORS.bg, borderColor: COLORS.border }} className="rounded-xl border px-3 py-2.5 flex flex-col gap-0.5">
                        <span style={{ color: COLORS.textMuted }} className="text-[11px]">{l}</span>
                        <span style={{ color: COLORS.textPrimary, fontVariantNumeric: "tabular-nums" }} className="text-lg font-bold">{v}</span>
                      </div>
                    ))}
                  </div>
                )}
                {!(sel.own && sel.own.mode === "full") && sel.quote && <p style={{ color: "#C9CED8" }} className="text-[15px] leading-relaxed">"{sel.quote}"</p>}
                {!(sel.own && sel.own.mode === "full") && clipFacts(sel)}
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
  const timelineView = (
    <div className="flex flex-col gap-4" data-testid="vo-timeline">
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs" style={{ color: COLORS.textMuted }}>
        {[["open", "Cold open"], ["clip", "Source clip"], ["vo", "Voice-over"], ["vis", "Footage & photos"], ...(plan.graphics.length ? [["gfx", "Animation"]] : [])].map(([k, l]) => (
          <span key={k} className="inline-flex items-center gap-1.5"><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: TONE[k].solid }} />{l}</span>
        ))}
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, border: `1px dashed ${TONE.vo.solid}` }} />Voice-over with no audio yet (length estimated)</span>
      </div>
      {picker && <ClipPicker transcript={transcript} after={nameOf(picker).toLowerCase()} hasSource={!!assets.files.source} onAdd={(c) => addClip({ ...c, label: "" })} onFile={addOwnClip} onClose={() => setPicker(null)} />}
      <FilesBar assets={assets} plan={plan} items={items} finish={{ busy: finishing, note: finishNote, make: makeFinished, cancel: () => finishAbort.current && finishAbort.current.abort(), as: exportAs, setAs: setExportAs }} checks={finishChecks} onJump={(id) => { setSelected(id); setTimeout(() => { const el = document.querySelector('[data-testid="tl-selected-shot"], [data-testid="tl-selected-gfx"], [data-testid="tl-selected"]'); if (el) el.scrollIntoView({ behavior: "smooth", block: "center" }); }, 50); }} />
      <Editor plan={plan} files={assets.files} under={under} compositorArgs={compositorArgs} voiceBlob={voiceBlob} title={title}
        onDropFile={(slot, file, where) => { if (String(slot).startsWith("own:")) { const c = items.find((x) => x.id === slot.slice(4)); if (c) replaceClip(c, file); return; } if (slot === "sfx") { editsApi.addSfxFile(file, where && where.t); return; } assets.add(slot, file, { accept: slot === "source" ? ["video"] : slot === "music" ? ["audio"] : ["photo", "video"], shot: slot !== "source" && slot !== "music" }); if (slot !== "music") setSelected(slot === "source" ? (items.find((x) => x.type !== "vo") || {}).id : slot); }}
        compKey={`${Object.entries(localDesigns).map(([k, v]) => `${k}:${(v && v.code ? v.code.length : 0)}`).join(",")}|${JSON.stringify(localVertical)}|${JSON.stringify(((serverPkg || {}).verticalShots) || {})}`}
        selectedId={selected === "music" || (plan.stings || []).some((x) => x.id === selected) || (plan.sfx || []).some((x) => x.id === selected) ? selected : selGfx ? selGfx.id : selShot ? selShot.id : selMorph ? selMorph.id : sel && sel.id} onSelect={setSelected}
        markers={markers} onMarkers={saveMarkers} edits={editsApi} saveNote={saveNote} panel={selectedPanel}
        onGrabFrame={async (T) => {
          const c = Object.assign(document.createElement("canvas"), { width: 1920, height: 1080 });
          if (!(await under.draw(c.getContext("2d"), T, 1920, 1080))) return "There's no footage at the playhead to use.";
          const b = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.93));
          await assets.add("thumb-a", new File([b], `frame-${clock(T).replace(":", "m")}s.jpg`, { type: "image/jpeg" }), { accept: ["photo"] });
          return "This frame is now the thumbnail's photo. The thumbnail is below the timeline.";
        }} />
      <ThumbSection ideas={ideas} onUsePackage={onUsePackage} packages={vo.packages} packageChosen={vo.packageChosen} packageWhy={vo.packageWhy} desk={deskOf(clipAnalysis ? "clipAnalysis" : format)} title={title} meta={(result.videos && result.videos[0]) || {}} short={vo.short} strip={(plan.strips && plan.strips[0] && plan.strips[0].fields) || null} assets={assets} saved={thumbEdit} onSave={saveThumb} />
    </div>
  );

  return (
    <section style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border }} className="rounded-2xl border p-4 sm:p-5 flex flex-col gap-4">
      {header}
      {view === "timeline" ? timelineView : packageView}
    </section>
  );
}
