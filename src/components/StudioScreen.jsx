import React, { useState, useMemo, useEffect, useRef } from "react";
import { FilesAbout } from "../lib/filesAbout";
import { createPortal } from "react-dom";
import { COLORS, displayNameFor, formatDuration } from "../lib/core";
import { HomeIcon } from "./Icon";
import { pickerGroups } from "../lib/taskOrder";
import VoiceoverPanel from "./VoiceoverPanel";
import { setProviderKeys } from "../lib/providers";
import VoProgress, { VoRail } from "./VoProgress";
import { parseSources, composeSources, nameFromFile } from "../lib/sources";
import SourceDialog from "./SourceDialog";
import Transcriber, { isMedia } from "./Transcriber";
import { getKeys, setKeys, generatePackage, generateVoiceover, splitMoments, readNewsVideo, rawSeconds, suggestSpeakers, buildVoiceoverPrompt, buildPrompt, cleanTranscript, hasTimecodes, regenerateSection, voContextFor, estimateCost, buildActivityReport, voPlanFor } from "../lib/ai";

// "00:14:22 - 00:14:51" -> 29. Returns null if the range can't be parsed.
function parseTimecodeSeconds(range) {
  if (!range) return null;
  const parts = range.split(/-|–/).map((p) => p.trim());
  if (parts.length !== 2) return null;
  const toSecs = (t) => {
    const m = t.match(/^(\d{2}):(\d{2}):(\d{2})$/);
    if (!m) return null;
    return (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]);
  };
  const a = toSecs(parts[0]), b = toSecs(parts[1]);
  if (a == null || b == null || b <= a) return null;
  return b - a;
}

function taskCode(id) {
  return id ? id.slice(-6).toUpperCase() : "";
}

function formatWhen(iso) {
  try {
    return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  } catch (e) { return ""; }
}

function Label({ children }) {
  return (
    <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-1.5">
      {children}
    </p>
  );
}

function CopyBlock({ label, value, multiline }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (e) { /* clipboard unavailable */ }
  };
  return (
    <div className="mb-3">
      <div className="flex items-center justify-between">
        <Label>{label}</Label>
        <button onClick={copy}
          style={{ color: copied ? COLORS.teal : "rgba(255,255,255,0.4)" }}
          className="cs-copy font-mono text-[10px] mb-1.5">
          {copied ? "Copied ✓" : "Copy"}
        </button>
      </div>
      <div style={{ background: "rgba(255,255,255,0.06)", border: "0.5px solid rgba(255,255,255,0.14)", color: "#fff" }}
        className={`cs-glass-row rounded-lg px-3 py-2.5 text-sm ${multiline ? "whitespace-pre-wrap leading-relaxed" : ""}`}>
        {value}
      </div>
    </div>
  );
}

// Groups one thumbnail text option with its own visual direction and its own
// search terms — the three text options are different angles on the story,
// so each needs its own matching image, not one image loosely shared across
// all three. Renders nothing at all if this variant has no text (keeps a
// package that only used one or two options from showing empty groups).
function ThumbnailVariant({ optionLabel, textLabel, text, visual, searchTerms, first }) {
  if (!text) return null;
  return (
    <div className={first ? "mb-1" : "mt-4 mb-1 pt-3"} style={first ? {} : { borderTop: "0.5px solid rgba(255,255,255,0.1)" }}>
      <p style={{ color: COLORS.orange }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-2">{optionLabel}</p>
      <CopyBlock label={textLabel} value={text} />
      <CopyBlock label="Visual direction" value={visual} multiline />
      {Array.isArray(searchTerms) && searchTerms.length > 0 && (
        <div className="mt-1">
          <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-2">
            Image search — paste into Google, use whatever comes up
          </p>
          {searchTerms.map((term, i) => (
            <CopyBlock key={i} label={`Search ${i + 1}`} value={term} />
          ))}
        </div>
      )}
    </div>
  );
}

// labels — for sections like the anchor script where the parts are read at
// different points (before/during/after the clip) rather than back to back,
// so a plain concatenation without labels would misrepresent how they're
// actually used.
function CopyAllButton({ label = "Copy all", getText }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(getText());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (e) { /* clipboard unavailable */ }
  };
  return (
    <button onClick={copy}
      style={{ color: copied ? COLORS.teal : "rgba(255,255,255,0.75)" }}
      className="cs-glass-btn cs-spring rounded-lg px-3 py-1.5 text-xs font-semibold mb-3">
      {copied ? "Copied all ✓" : label}
    </button>
  );
}

// Each output section gets its own card with a colored accent, so an editor
// can tell titles from thumbnail direction from ad suitability at a glance
// instead of scanning one long undifferentiated block.
function formatAgo(timestamp) {
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours} hr${hours === 1 ? "" : "s"} ago`;
}

// A quick, best-effort line identifying what a past version actually
// said — not exhaustive, just enough to tell versions apart at a glance
// before deciding whether to restore one.
function previewSnapshot(fields) {
  for (const key of ["titleQuote", "titleDescriptive", "lowerThirdHeadline", "thumbnailTextShort", "description"]) {
    if (typeof fields[key] === "string" && fields[key]) return fields[key];
  }
  if (Array.isArray(fields.shorts)) return `${fields.shorts.length} short${fields.shorts.length === 1 ? "" : "s"}`;
  if (fields.adSuitability && fields.adSuitability.overall) return fields.adSuitability.overall;
  if (fields.anchorScript && fields.anchorScript.intro) return fields.anchorScript.intro;
  if (Array.isArray(fields.nameplates) && fields.nameplates.length) return fields.nameplates.map((n) => n.name).join(", ");
  return "Previous version";
}

function Section({ accent, title, children, delay = 0, onRegenerate, regenerating, regenerateError, regenerateStatus, history, onRestore, onCancelRegenerate }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const confirmRegenerate = () => {
    onRegenerate(noteDraft);
    setNoteOpen(false);
    setNoteDraft("");
  };
  return (
    <div
      style={{ animationDelay: `${delay}ms` }}
      className="cs-glass cs-glass-hover cs-spring rounded-2xl p-5 cs-rise">
      <div className="flex items-center justify-between gap-2 mb-3">
        <p style={{ color: accent }} className="font-mono text-[11px] tracking-[0.2em] uppercase font-bold">{title}</p>
        <div className="flex items-center gap-3 shrink-0">
          {history && history.length > 0 && (
            <button onClick={() => setHistoryOpen((o) => !o)}
              style={{ color: "rgba(255,255,255,0.4)" }}
              className="cs-brighten font-mono text-[10px]">
              {historyOpen ? "Hide" : `${history.length} earlier`}
            </button>
          )}
          {onRegenerate && (
            <button onClick={() => setNoteOpen((o) => !o)} disabled={regenerating}
              className="cs-glass-btn cs-spring flex items-center gap-1 font-mono text-[10px] px-2.5 py-1 disabled:cursor-not-allowed disabled:opacity-50">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" className={regenerating ? "cs-spin" : ""}>
                <path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M18 4v4h-4M6 20v-4h4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {regenerating ? "Regenerating…" : "Regenerate"}
            </button>
          )}
        </div>
      </div>
      {noteOpen && !regenerating && (
        <div className="cs-rise flex items-center gap-2 mb-3 pb-3" style={{ borderBottom: "0.5px solid rgba(255,255,255,0.16)" }}>
          <input autoFocus value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") confirmRegenerate();
              if (e.key === "Escape") { setNoteOpen(false); setNoteDraft(""); }
            }}
            placeholder="What do you want changed? (optional)"
            style={{ background: "rgba(255,255,255,0.08)", borderColor: "rgba(255,255,255,0.2)", color: "#fff" }}
            className="cs-field flex-1 min-w-0 rounded-lg border px-2.5 py-1.5 text-xs outline-none" />
          <button onClick={confirmRegenerate} style={{ color: accent }}
            className="cs-glass-btn cs-spring rounded-lg px-3 py-1.5 text-xs font-semibold shrink-0">
            Go
          </button>
        </div>
      )}
      {historyOpen && history && history.length > 0 && (
        <div className="flex flex-col gap-2 mb-3 pb-3" style={{ borderBottom: "0.5px solid rgba(255,255,255,0.16)" }}>
          {history.map((v, i) => (
            <div key={v.at} style={{ background: "rgba(255,255,255,0.06)" }} className="cs-spring cs-glass-row flex items-center justify-between gap-2 rounded-lg px-3 py-2">
              <div className="min-w-0 flex-1">
                <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px]">{formatAgo(v.at)}</p>
                <p style={{ color: "rgba(255,255,255,0.6)" }} className="text-xs truncate">{previewSnapshot(v.fields)}</p>
              </div>
              <button onClick={() => onRestore(i)} style={{ color: accent }} className="cs-brighten font-mono text-[10px] shrink-0">Restore</button>
            </div>
          ))}
        </div>
      )}
      {regenerating && (
        <div key={regenerateStatus ? regenerateStatus.text : "starting"} className="cs-status-text-in flex items-center justify-between gap-2 mb-3 pb-3" style={{ borderBottom: "0.5px solid rgba(255,255,255,0.16)" }}>
          <div className="flex items-center gap-2 min-w-0">
            <StatusIcon kind={regenerateStatus ? regenerateStatus.icon : "think"} />
            <span style={{ color: "rgba(255,255,255,0.6)" }} className="text-xs truncate">{regenerateStatus ? regenerateStatus.text : "Starting…"}</span>
          </div>
          {onCancelRegenerate && (
            <button onClick={onCancelRegenerate} style={{ color: "rgba(255,255,255,0.5)" }} className="cs-brighten font-mono text-[10px] shrink-0">Cancel</button>
          )}
        </div>
      )}
      {children}
      {regenerateError && <p style={{ color: "#F09595" }} className="text-[11px] mt-3 leading-relaxed">{regenerateError}</p>}
    </div>
  );
}

// One calm, changing icon instead of a growing checklist — search,
// reasoning, and writing each get a distinct, simple mark so the phase
// reads at a glance even before the text is parsed.
function StatusIcon({ kind }) {
  const stroke = COLORS.teal;
  const common = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke, strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };
  if (kind === "search") {
    return (
      <svg {...common}><circle cx="10.5" cy="10.5" r="6.5" /><path d="M20 20l-4.7-4.7" /></svg>
    );
  }
  if (kind === "think") {
    return (
      <svg {...common}><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.5.4.8 1 .8 1.6v.5h5.4v-.5c0-.6.3-1.2.8-1.6A6 6 0 0 0 12 3z" /></svg>
    );
  }
  if (kind === "write") {
    return (
      <svg {...common}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></svg>
    );
  }
  // "read" — the initial, brief state before anything else has happened yet.
  return (
    <svg {...common}><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v18H6.5A2.5 2.5 0 0 1 4 18.5v-13z" /><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H12v18h5.5a2.5 2.5 0 0 0 2.5-2.5v-13z" /></svg>
  );
}

// A small "i" that expands into the full note on click instead of
// permanently taking up space in the container — used for Claude's own
// commentary (caution, split reasoning) which is worth having available
// but doesn't need to always be visible to read the actual package.
// The transcript lines of one moment, from its in-point to the end of the line
// holding its out-point (timecodes kept, so clips still point at the source).
function momentExcerpt(transcript, startsWith, endsWith) {
  const t = String(transcript || "");
  if (!startsWith) return t;
  const norm = (x) => String(x || "").replace(/\s+/g, " ").trim();
  let a = t.indexOf(startsWith);
  if (a < 0) { const n = norm(startsWith).slice(0, 40); a = n ? t.indexOf(n) : -1; }
  if (a < 0) return t;
  a = t.lastIndexOf("\n", a) + 1;
  let b = endsWith ? t.indexOf(endsWith, a) : -1;
  if (b < 0 && endsWith) { const n = norm(endsWith).slice(-40); b = n ? t.indexOf(n, a) : -1; }
  if (b < 0) return t.slice(a);
  const e = t.indexOf("\n", b + (endsWith || "").length);
  return t.slice(a, e < 0 ? t.length : e).trim();
}

function InfoNote({ children, accent = COLORS.orange }) {
  const [open, setOpen] = useState(false);
  const modal = (
    <div onClick={() => setOpen(false)} className="cs-status-text-in"
      style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div onClick={(e) => e.stopPropagation()} className="cs-glass" style={{ borderRadius: 16, padding: 20, maxWidth: 400, maxHeight: "70vh", overflowY: "auto", borderColor: `${accent}66` }}>
        <div className="flex items-center justify-between gap-4 mb-3">
          <span style={{ color: accent }} className="font-mono text-[10px] tracking-[0.15em] uppercase font-bold">Note</span>
          <button onClick={() => setOpen(false)} aria-label="Close" style={{ color: "rgba(255,255,255,0.6)" }} className="cs-brighten shrink-0">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M18 6L6 18M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        </div>
        <p style={{ color: "#fff" }} className="text-sm leading-relaxed">{children}</p>
      </div>
    </div>
  );
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="More info" aria-expanded={open}
        className="cs-spring inline-flex items-center justify-center rounded-full"
        style={{ width: 16, height: 16, color: accent, border: `1px solid ${accent}`, fontSize: 10, fontWeight: 700, lineHeight: 1, background: "transparent" }}>
        i
      </button>
      {open && typeof document !== "undefined" && createPortal(modal, document.body)}
    </>
  );
}

function NameplateRow({ np }) {
  return (
    <div className="grid grid-cols-2 gap-2 mb-2">
      <CopyBlock label="Name" value={np.name} />
      <CopyBlock label="Designation" value={np.title} />
    </div>
  );
}

// Neutral message for everyone; the provider's own words (billing, keys…)
// only for admins, who are the ones who can act on them.
const errorText = (e, isSupervisor) => {
  const base = (e && e.message) || "Something went wrong.";
  return isSupervisor && e && e.detail ? `${base}\n\nAdmin detail: ${e.detail}` : base;
};

export default function StudioScreen({ loading = false, packagesLoading = false, tasks, channels, workflows, aiConfig, aiConfigReady = true, clipPackages, onSavePackage, onSaveTranscript, onFetchTranscript, onFetchTaskTranscript, onFetchTaskPackages, isSupervisor, onBack, profiles, onCreateShortsTask, onCreateScriptTask, onCreateAnalysisTask, layoutPref, onSetLayoutPref, onSetVideoDone, onStudioBeat, onUpdatePackage, onUploadVoAudio, onUploadAsset, onFetchPackageBody, onSaveTaskSources, onUpdateTask, getSaveError }) {
  // Two layouts over the same logic: "classic" is the original two-column
  // screen; "workspace" puts the videos in a list down the left. Everything
  // underneath — generating, saving, history, regenerating — is shared, so a
  // fix or a prompt change always applies to both.
  // the classic two-column layout is retired: everyone gets the workspace
  const ws = true;
  const [taskId, setTaskId] = useState("");
  // "Open in Clip Studio" on the Tasks screen leaves a note saying which task
  // to open. Read on arrival, and again if the note changes while this tab is
  // already open (the button reuses the same tab).
  useEffect(() => {
    const take = () => {
      let note = null;
      try { note = JSON.parse(localStorage.getItem("wfc-studio-task") || "null"); } catch (e) { note = null; }
      if (!note) return;
      try { localStorage.removeItem("wfc-studio-task"); } catch (e) {}
      if (note.task && Date.now() - (note.at || 0) < 120000) setTaskId(note.task);
    };
    take();
    const onStorage = (e) => { if (e.key === "wfc-studio-task") take(); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  // Time in Clip Studio counts toward the editor's day. A beat goes out about
  // once a minute, but only while this tab is in front and has actually been
  // used in the last five minutes — an open tab on a second screen is not work.
  const lastUseRef = useRef(Date.now());
  const beatRef = useRef(null);
  beatRef.current = onStudioBeat ? () => { if (busy) lastUseRef.current = Date.now(); if (Date.now() - lastUseRef.current <= 5 * 60000) onStudioBeat(taskId); } : null;
  useEffect(() => {
    const used = () => { lastUseRef.current = Date.now(); };
    ["pointerdown", "keydown", "wheel"].forEach((ev) => window.addEventListener(ev, used, { passive: true }));
    const id = setInterval(() => {
      if (!beatRef.current || document.visibilityState !== "visible") return;
      beatRef.current(); // waiting on a generation counts as use
    }, 60000);
    return () => { clearInterval(id); ["pointerdown", "keydown", "wheel"].forEach((ev) => window.removeEventListener(ev, used)); };
  }, []);
  const [transcript, setTranscript] = useState("");
  const [fileName, setFileName] = useState("");
  // The live generation for this session — what "current" means.
  const [liveResult, setLiveResult] = useState(null);
  const [liveHistory, setLiveHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Tracks the background Firestore save independently from generation
  // itself — a save that's slow or failing (e.g. a Firestore quota issue)
  // must never hide already-completed AI work from the person who's
  // waiting on it. null = nothing to save or not started, "saving",
  // "saved", or "failed".
  const [saveStatus, setSaveStatus] = useState(null);
  const [refine, setRefine] = useState("");
  // A past package pulled up for reference. Separate from liveResult so
  // looking at history never loses or overwrites what you just generated.
  const [viewedPkg, setViewedPkg] = useState(null);

  const result = viewedPkg || liveResult;
  const viewingHistory = !!viewedPkg;
  const [selectedVideoIndex, setSelectedVideoIndex] = useState(0);
  const [optionsOpen, setOptionsOpen] = useState(false);
  // Workspace only: "home" is the starting screen (tasks, transcript, earlier
  // runs). Going home never discards the current run — it is one click back.
  const [showHome, setShowHome] = useState(true);
  const pendingOpenRef = useRef(null);
  // The task that was selected when the transcript on screen was loaded, so a
  // transcript left over from another task can be pointed out before it's used.
  const [transcriptTaskId, setTranscriptTaskId] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  // While a generation runs: the real steps so far, and each video's label
  // as soon as it has been written.
  const [liveSteps, setLiveSteps] = useState([]);
  const [liveLabels, setLiveLabels] = useState([]);
  const runStartRef = useRef(0);
  // The live view of a voice-over run: its stages, each animation, and what
  // the model is thinking and writing right now (throttled to a few paints a second).
  const [voStages, setVoStages] = useState({});
  const [voAnims, setVoAnims] = useState([]);
  const [voThought, setVoThought] = useState("");
  const [voPreview, setVoPreview] = useState(null);
  const [voSearches, setVoSearches] = useState([]);
  const [voShape, setVoShape] = useState({});
  const thoughtRef = useRef("");
  const paintRef = useRef({ thought: 0, preview: 0 });
  const pushStep = (text, detail) => setLiveSteps((steps) => {
    const last = steps[steps.length - 1];
    if (last && last.text === text) return steps;
    return [...steps, { t: Date.now() - runStartRef.current, text, detail: detail || "" }].slice(-200);
  });
  // The saved id of the package on screen, once it has one — ticking a video
  // as done is stored on that saved package.
  const [savedPkgId, setSavedPkgId] = useState(null);
  const [localDone, setLocalDone] = useState({});
  const [doneError, setDoneError] = useState("");
  // Old saved packages, and anything from before this existed, are one flat
  // object with no "videos" wrapper at all — treated as a single video here
  // so nothing already saved breaks. A genuinely new multi-video result uses
  // the real array.
  const videos = result && !result.parseFailed
    ? (result.videos && result.videos.length ? result.videos : [result])
    : [];
  const activeVideo = videos[selectedVideoIndex] || videos[0] || {};
  // A new result normally starts on its first video. Making a video out of a
  // left-out part is the exception — it should land on the video just made —
  // so that path leaves the index it wants here for this effect to pick up.
  const pendingSelectRef = useRef(null);
  useEffect(() => {
    setSelectedVideoIndex(pendingSelectRef.current != null ? pendingSelectRef.current : 0);
    pendingSelectRef.current = null;
  }, [result]);
  // Stretches the model judged not worth a video (ceremony, introductions
  // and opening statements with no news in them). Shown so nothing vanishes
  // silently, each with a way to overrule the call.
  const notUsed = result && !result.parseFailed && Array.isArray(result.notUsed)
    ? result.notUsed.filter((n) => n && (n.label || n.startsWith))
    : [];
  const [skippedBusy, setSkippedBusy] = useState(null);
  const [skippedErrors, setSkippedErrors] = useState({});
  useEffect(() => { setSkippedErrors({}); }, [result]);

  const [selectedShortIndices, setSelectedShortIndices] = useState(() => new Set());
  const [shortsTaskFormOpen, setShortsTaskFormOpen] = useState(false);
  const [selectedScriptVideoIndices, setSelectedScriptVideoIndices] = useState(() => new Set());
  const [scriptTaskFormOpen, setScriptTaskFormOpen] = useState(false);
  // Selection is scoped to whichever video is active — each video has its
  // own source footage, so a selection made against one doesn't carry any
  // real meaning if you switch to a different video.
  useEffect(() => { setSelectedShortIndices(new Set()); setShortsTaskFormOpen(false); }, [selectedVideoIndex, result]);
  const toggleShortSelected = (i) => {
    setSelectedShortIndices((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i); else next.add(i);
      return next;
    });
  };

  const toggleScriptVideoSelected = (i) => {
    setSelectedScriptVideoIndices((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i); else next.add(i);
      return next;
    });
  };

  const local = getKeys();
  const keys = {
    anthropic: (aiConfig && aiConfig.anthropicKey) || local.anthropic,
    // one setting for the whole studio: clip packages use the same thinking model as voice-overs
    model: voPlanFor((aiConfig && aiConfig.voMode) || "mixed").think,
    adOptions: (aiConfig && aiConfig.adOptions) || local.adOptions,
    voMode: (aiConfig && aiConfig.voMode) || "standard",
    designFree: !!(aiConfig && aiConfig.designFree),
  };
  // keys for other providers being tested
  setProviderKeys({ gemini: (aiConfig && aiConfig.geminiKey) || "" });
  const missingKey = !keys.anthropic;
  // only say there's no key once the team settings have actually loaded
  const showMissingKey = missingKey && aiConfigReady;

  const taskContext = useMemo(() => {
    const t = (tasks || []).find((x) => x.id === taskId);
    if (!t) return null;
    const ch = (channels || []).find((c) => c.id === t.channelId);
    const wf = (workflows || []).find((w) => w.channelId === t.channelId);
    return {
      title: t.title,
      description: t.description,
      channelId: t.channelId || null,
      channelName: ch ? ch.name : null,
      contentFormat: wf ? wf.contentType : null,
      monetised: !!(ch && ch.monetised),
      country: (ch && ch.country) || null,
      event: t.event || null,
      links: t.links || [],
      sources: t.sources || [],
      // The task form's "Extra context for Clip Studio" — it was saved on the
      // task but never reached the prompt until now.
      aiContext: t.aiContext || "",
      outputType: t.outputType || "package",
      voAngle: t.voAngle || "",
      // a voice-over made from one moment of a clip package
      voFormat: t.voFormat || "",
      sourceKind: t.sourceKind || "",
      momentWhy: t.momentWhy || "",
      // the source video's own thumbnail (tasks made from a YouTube upload)
      sourceThumbnail: t.sourceThumbnail || (t.autoSource && t.autoSource.thumbnail) || "",
      sourceChannel: (t.autoSource && t.autoSource.channelName) || "",
    };
  }, [taskId, tasks, channels, workflows]);

  // The live feed only carries the newest 200 packages team-wide, so a task
  // finished a while ago can have history that's simply not in it. For a done
  // task, ask the database for that task's packages directly (once per task
  // per visit) and merge them in — otherwise opening an old done task would
  // show an empty history even though its output exists.
  const pickerView = useMemo(
    () => pickerGroups(tasks, { includeDone: !!isSupervisor, profiles }),
    [tasks, isSupervisor, profiles]
  );
  // the outlet whose footage this is, credited on the headline strip ("SOURCE: FOX NEWS")
  const sourceOutlet = (taskContext && ((taskContext.event && taskContext.event.organization) || (taskContext.autoSource && taskContext.autoSource.channelName))) || "";
  const [olderPackages, setOlderPackages] = useState({});
  const selectedTask = (tasks || []).find((x) => x.id === taskId);
  const selectedDone = !!(selectedTask && selectedTask.status === "done");
  const isVoTask = !!(selectedTask && (selectedTask.outputType === "voiceover" || selectedTask.outputType === "segment"));
  const isSegment = !!(selectedTask && selectedTask.outputType === "segment");
  // Explainer Desk only: the morphing animation, switched on before generating (remembered per task)
  const isExplainer = !!(selectedTask && selectedTask.outputType === "voiceover");
  const [morphOn, setMorphOnState] = useState(false);
  useEffect(() => { try { setMorphOnState(!!(selectedTask && localStorage.getItem(`wfc-morph-${selectedTask.id}`) === "1")); } catch (e) { setMorphOnState(false); } }, [selectedTask && selectedTask.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const setMorphOn = (v) => { setMorphOnState(v); try { if (selectedTask) localStorage.setItem(`wfc-morph-${selectedTask.id}`, v ? "1" : "0"); } catch (e) { /* private mode */ } };
  const morphToggle = isExplainer ? (
    <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none" style={{ color: morphOn ? "#FF5A26" : "rgba(255,255,255,0.7)" }} data-testid="ws-morph-toggle"
      title="One continuous animation under the voice-over: your photos in its window, the numbers drawn in dots. Fewer separate custom animations.">
      <input type="checkbox" checked={morphOn} onChange={(e) => setMorphOn(e.target.checked)} style={{ accentColor: "#FF5A26" }} />
      Morphing animation
    </label>
  ) : null;
  // every desk: custom animations (the designed ones on V3) can be switched off before generating (remembered per task);
  // the strip, name plates, places and maps are house templates and stay
  const [customOn, setCustomOnState] = useState(true);
  useEffect(() => { try { setCustomOnState(!(selectedTask && localStorage.getItem(`wfc-nocustom-${selectedTask.id}`) === "1")); } catch (e) { setCustomOnState(true); } }, [selectedTask && selectedTask.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const setCustomOn = (v) => { setCustomOnState(v); try { if (selectedTask) localStorage.setItem(`wfc-nocustom-${selectedTask.id}`, v ? "0" : "1"); } catch (e) { /* private mode */ } };
  const customToggle = selectedTask ? (
    <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none" style={{ color: customOn ? "rgba(255,255,255,0.7)" : "#FF5A26" }} data-testid="ws-custom-toggle"
      title="Custom animations are designed one by one for V3. Off: only the house graphics (strip, name plates, places, maps). Cheaper and faster.">
      <input type="checkbox" checked={customOn} onChange={(e) => setCustomOn(e.target.checked)} style={{ accentColor: "#FF5A26" }} />
      Custom animations
    </label>
  ) : null;
  // an Explainer Desk task whose source is an article (the article watcher's, or one made by hand):
  // its source text is the article, so the screen asks for that, not a transcript
  const isArticle = !!(selectedTask && selectedTask.outputType === "voiceover" && selectedTask.sourceKind === "article");
  const [pasteText, setPasteText] = useState("");
  useEffect(() => { setPasteText(""); }, [taskId]);
  // A finished run is also kept in this browser until it's saved, so closing
  // the tab before the save lands (or a save that fails) doesn't lose it.
  const runBackupRef = useRef("");
  const keepBackup = (id, out, text) => {
    const key = `cs-unsaved:${id || "none"}:${Date.now()}`;
    try { localStorage.setItem(key, JSON.stringify({ key, at: new Date().toISOString(), taskId: id || null, out, transcript: text })); runBackupRef.current = key; } catch (e) { runBackupRef.current = ""; /* storage full or private mode */ }
  };
  const dropBackup = (key) => { try { if (key) localStorage.removeItem(key); } catch (e) { /* private mode */ } };
  const [unsaved, setUnsaved] = useState(null);
  // the newest run on this task that was kept here but never saved
  useEffect(() => {
    try {
      const keys = Object.keys(localStorage).filter((k) => k.startsWith(`cs-unsaved:${taskId || "none"}:`)).sort();
      const b = keys.length ? JSON.parse(localStorage.getItem(keys[keys.length - 1]) || "null") : null;
      setUnsaved(b && b.out ? { ...b, key: b.key || keys[keys.length - 1], more: keys.length - 1 } : null);
    } catch (e) { setUnsaved(null); }
  }, [taskId]); // eslint-disable-line react-hooks/exhaustive-deps
  // closing the tab while a run is being made or saved asks first
  useEffect(() => {
    if (!busy && saveStatus !== "saving") return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; return ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy, saveStatus]);
  const saveUnsaved = async () => {
    const b = unsaved; if (!b || !onSavePackage) return;
    setUnsaved({ ...b, saving: true });
    const id = await Promise.resolve(onSavePackage(b.taskId || null, b.out)).catch(() => null);
    if (id) { if (onSaveTranscript && b.transcript) onSaveTranscript(id, b.transcript); dropBackup(b.key); setUnsaved(null); }
    else setUnsaved({ ...b, saving: false, failed: true });
  };
  // the article's text, kept with the task so it's there next time
  const keepArticle = (text, name) => {
    if (!isArticle || !onSaveTaskSources || !taskId) return;
    const outlet = (selectedTask && selectedTask.autoSource && selectedTask.autoSource.channelName) || taskOutlet || "Source A";
    onSaveTaskSources(taskId, [{ outlet, name: name || (selectedTask && selectedTask.title) || "Article", link: taskLink, text }]);
  };
  useEffect(() => {
    if (!taskId || !selectedDone || !onFetchTaskPackages || olderPackages[taskId]) return;
    let cancelled = false;
    onFetchTaskPackages(taskId).then((list) => {
      if (!cancelled) setOlderPackages((m) => ({ ...m, [taskId]: list || [] }));
    }).catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line
  }, [taskId, selectedDone]);
  const taskPackages = useMemo(() => {
    const live = (clipPackages || []).filter((p) => p.taskId === taskId && !p.parentPkgId);
    const seen = new Set(live.map((p) => p.id));
    const extra = (olderPackages[taskId] || []).filter((p) => !seen.has(p.id) && !p.parentPkgId);
    return [...live, ...extra].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  }, [clipPackages, taskId, olderPackages]);
  // Which anchor scripts already have a script task created from this
  // editing task — matched on the intro line itself rather than the video
  // title, since a title like "Video 1" repeats across separate
  // generations but the generated intro text genuinely doesn't. Without
  // this there was no way to tell a script had already been handed off,
  // so the same video could silently get turned into a duplicate task.
  const alreadyScriptedIntros = useMemo(() => {
    const set = new Set();
    (tasks || []).forEach((t) => {
      if (t.taskType === "record" && t.sourceTaskId === taskId && Array.isArray(t.scriptsData)) {
        t.scriptsData.forEach((s) => { if (s.anchorScript && s.anchorScript.intro) set.add(s.anchorScript.intro); });
      }
    });
    return set;
  }, [tasks, taskId]);
  const yieldStats = useMemo(() => ({
    count: taskPackages.length,
    shorts: taskPackages.reduce((s, p) => s + ((p.shorts || []).length), 0),
  }), [taskPackages]);

  // Every transcript file is added with where it's from: the outlet, a name,
  // and the video's link if there is one. Several sources live in one text,
  // each under its own header (see lib/sources.js).
  const [pendingSource, setPendingSource] = useState(null);
  const addSourceRef = useRef(null); // { mode, fileName, text, outlet, name, link }
  const taskOutlet = (taskContext && taskContext.event && taskContext.event.organization) || "";
  const taskLink = (taskContext && taskContext.links && taskContext.links[0] && taskContext.links[0].url) || "";
  // Which of the task's links a transcript file belongs to, by its file name:
  // "CNN_2.txt" goes with the link labelled "cnn_2".
  const taskLinks = (taskContext && taskContext.links) || [];
  const linkForFile = (name) => {
    const n = String(name || "").toLowerCase().replace(/\.(txt|srt|vtt)$/, "").replace(/[^a-z0-9]+/g, " ").trim();
    const ok = taskLinks.filter((l) => l && l.label && l.url);
    return ok.find((l) => l.label.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === n)
      || ok.find((l) => { const lab = l.label.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); return lab && (` ${n} `).includes(` ${lab} `); })
      || null;
  };
  const sourceFromFile = (fileName, text, base = {}) => {
    const l = linkForFile(fileName);
    return { fileName, text, outlet: base.outlet != null ? base.outlet : taskOutlet, name: l ? l.label : nameFromFile(fileName), link: l ? l.url : (base.link || "") };
  };
  // a video or audio file dropped where a transcript goes: transcribe it here, then name its speakers
  const [transFile, setTransFile] = useState(null);
  const transKeyterms = () => {
    const t = taskContext || {};
    const txt = [t.title, t.description, t.aiContext, t.voAngle, verifiedPeople].filter(Boolean).join("\n");
    const names = txt.match(/\b[A-Z][a-zA-Z'’.-]+(?:\s+(?:[A-Z][a-zA-Z'’.-]+|de|van|von|al|bin)){1,3}\b/g) || [];
    const lines = String(verifiedPeople || "").split(/\n|;/).map((x) => x.split(/[,(—–-]/)[0].trim()).filter((x) => x && x.split(" ").length <= 5);
    return [...new Set([...lines, ...names, ...(t.event && t.event.organization ? [t.event.organization] : [])])].slice(0, 200);
  };
  const doneTranscribing = async (text, name, file) => {
    setTransFile(null);
    const clean = cleanTranscript(text);
    setTranscript(clean); setFileName(name); setTranscriptTaskId(taskId || "");
    // the same video is this task's source video on the timeline
    if (taskId && file) {
      try {
        const { putAsset, describeFile } = await import("../lib/assetStore");
        const d = await describeFile(file);
        if (d.kind === "video") await putAsset(`hill:${taskId}`, "source", { ...d, name: file.name, type: file.type, size: file.size, blob: file, at: Date.now(), source: "" });
      } catch (e) { /* the editor can still add it on the timeline */ }
    }
  };
  const loadFile = async (file, mode = "replace") => {
    if (!file) return;
    if (isMedia(file)) { setTransFile(file); return; }
    const text = cleanTranscript(await file.text());
    // the first transcript (or a replacement) just loads, as always
    if (mode === "replace" || !transcript.trim()) {
      setTranscript(text); setFileName(file.name); setTranscriptTaskId(taskId || "");
      if (isArticle) keepArticle(text);
      return;
    }
    // another source for the same video: say where it's from (pre-filled from the task's links)
    setPendingSource({ mode: "add", ...sourceFromFile(file.name, text, { outlet: taskOutlet }), links: taskLinks.filter((l) => l && l.url) });
  };
  const sourcesNow = useMemo(() => parseSources(transcript), [transcript]);
  // A task that came with transcripts: load them when it's picked, unless a
  // transcript for this task is already on screen.
  const [taskTranscriptNote, setTaskTranscriptNote] = useState("");
  const taskSourcesSig = taskContext && taskContext.sources && taskContext.sources.length ? `${taskId}:${taskContext.sources.length}` : "";
  useEffect(() => {
    if (!taskSourcesSig || !onFetchTaskTranscript) return undefined;
    if (transcript.trim() && transcriptTaskId === taskId) return undefined;
    let live = true;
    setTaskTranscriptNote("");
    onFetchTaskTranscript(taskId).then((t) => {
      if (!live) return;
      if (!t) { setTaskTranscriptNote("This task lists transcripts, but none are stored with it. Add them here, or on the task (Edit)."); return; }
      setTranscript(t); setTranscriptTaskId(taskId);
      setFileName(parseSources(t).map((x) => x.name).join(" + "));
    }).catch((e) => { if (live) setTaskTranscriptNote(`The transcripts added on the task couldn't be loaded${e && e.message ? ` (${e.message})` : ""}. Add them here for now.`); });
    return () => { live = false; };
  }, [taskSourcesSig]); // eslint-disable-line react-hooks/exhaustive-deps
  const confirmSource = ({ outlet, name, link }) => {
    const p = pendingSource; if (!p) return;
    let list = [];
    if (p.mode === "add" && transcript.trim()) {
      list = sourcesNow.length ? sourcesNow.slice()
        : [(() => { const f = sourceFromFile(fileName, transcript, { outlet: taskOutlet || "Source A", link: taskLink }); return { outlet: f.outlet, name: f.name || (taskContext && taskContext.title) || "Transcript", link: f.link, text: transcript }; })()];
    }
    list.push({ outlet, name, link, text: p.text });
    setTranscript(composeSources(list));
    setFileName(list.map((x) => x.name).join(" + "));
    setTranscriptTaskId(taskId || "");
    setPendingSource(null);
  };
  const removeSource = (i) => {
    const list = sourcesNow.filter((_, k) => k !== i);
    setTranscript(list.length ? composeSources(list) : "");
    setFileName(list.map((x) => x.name).join(" + "));
  };

  // A task with several videos: one transcript per video, matched by hand.
  // The transcript on screen as a list, even when it's a single plain one.
  const linkedLinks = taskLinks.filter((l) => l && l.url);
  const perLink = isVoTask && linkedLinks.length > 1;
  const sourceList = sourcesNow.length ? sourcesNow
    : transcript.trim() ? [(() => { const f = sourceFromFile(fileName, transcript, { outlet: taskOutlet || "Source A" }); return { outlet: f.outlet, name: f.name, link: f.link, text: transcript }; })()] : [];
  const saveList = (list) => {
    // in the order of the task's links, then anything else
    const rank = (x) => { const i = linkedLinks.findIndex((l) => l.url === x.link); return i < 0 ? 99 : i; };
    const sorted = list.slice().sort((a, b) => rank(a) - rank(b));
    setTranscript(sorted.length ? composeSources(sorted) : "");
    setFileName(sorted.map((x) => x.name).join(" + "));
    setTranscriptTaskId(taskId || "");
  };
  const setFileForLink = async (link, file) => {
    if (!file) return;
    const text = cleanTranscript(await file.text());
    const rest = sourceList.filter((x) => x.link !== link.url);
    saveList([...rest, { outlet: taskOutlet || "Source", name: link.label || nameFromFile(file.name), link: link.url, text }]);
  };
  const assignSource = (i, url) => {
    const l = linkedLinks.find((x) => x.url === url);
    const list = sourceList.map((x, k) => (k === i ? { ...x, link: l ? l.url : "", name: l ? (l.label || x.name) : x.name } : x))
      // a video has one transcript: another one already on it is unassigned
      .map((x, k) => (k !== i && l && x.link === l.url ? { ...x, link: "" } : x));
    saveList(list);
  };
  const removeListed = (i) => saveList(sourceList.filter((_, k) => k !== i));

  const [currentStatus, setCurrentStatus] = useState(null); // { icon, text }
  const [sourcesChecked, setSourcesChecked] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const lastStatusAtRef = useRef(0);
  const abortControllerRef = useRef(null);
  const lastQueryRef = useRef(null);
  const sourcesCheckedRef = useRef(0);
  const lastPhaseRef = useRef(null);
  const lastVoStageRef = useRef(null);
  const [voBusy, setVoBusy] = useState(false);
  const heartbeatCountRef = useRef(0);

  // A continuously ticking clock, always visible while busy — not just
  // during a stall. This is what actually guarantees the screen never looks
  // frozen: even if the status text itself hasn't changed, the number is
  // always moving, which is the clearest possible "this is still alive"
  // signal there is.
  useEffect(() => {
    if (!busy) { setElapsedSeconds(0); return; }
    const startedAt = Date.now();
    const id = setInterval(() => setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(id);
  }, [busy]);

  // Real status events don't fire on any fixed schedule — there can be
  // genuine server-side reasoning between tool calls with no visible event
  // at all, which is exactly what can turn into a long silent stretch with
  // nothing on screen. There's genuinely nothing more specific available
  // from the API during that gap — every event type it documents is
  // already being watched — so this leans on what's actually already
  // known (how many sources, which phase it was last confirmed in) rather
  // than a disconnected generic phrase.
  useEffect(() => {
    if (!busy) { heartbeatCountRef.current = 0; return; }
    const id = setInterval(() => {
      const quietFor = Date.now() - lastStatusAtRef.current;
      if (quietFor < 7000) return;
      const n = heartbeatCountRef.current;
      heartbeatCountRef.current += 1;
      lastStatusAtRef.current = Date.now();
      const phase = lastPhaseRef.current;
      const sources = sourcesCheckedRef.current;
      let text;
      if (phase === "search" && sources > 0) {
        text = n % 2 === 0
          ? `Weighing what ${sources} source${sources === 1 ? "" : "s"} actually said`
          : `Deciding whether ${sources} source${sources === 1 ? "" : "s"} is enough, or another search is needed`;
      } else if (phase === "search") {
        text = "Still searching — this one's taking a moment to come back";
      } else if (phase === "write") {
        text = n % 2 === 0
          ? "Still working through the wording on this section"
          : "Still putting this section together";
      } else {
        text = "Reading through the transcript in detail";
      }
      setCurrentStatus({ icon: "think", text });
    }, 2000);
    return () => clearInterval(id);
  }, [busy]);
  const [wantShorts, setWantShorts] = useState(true);
  // Names and titles the editor has already confirmed, one per line. Anyone
  // listed here is never searched for. Remembered per task on this device so
  // a second generation doesn't mean typing them again.
  const verifiedKey = `cs-verified-${taskId || "none"}`;
  const [verifiedPeople, setVerifiedPeople] = useState("");
  useEffect(() => {
    let saved = "";
    try { saved = window.localStorage.getItem(verifiedKey) || ""; } catch (e) { /* storage unavailable — start empty */ }
    setVerifiedPeople(saved);
  }, [verifiedKey]);
  const changeVerifiedPeople = (v) => {
    setVerifiedPeople(v);
    try { if (v.trim()) window.localStorage.setItem(verifiedKey, v); else window.localStorage.removeItem(verifiedKey); } catch (e) { /* not saved, still usable this session */ }
  };
  const [webSearch, setWebSearch] = useState(true);
  const [wantMultipleVideos, setWantMultipleVideos] = useState(true);
  const [wantAnchorScript, setWantAnchorScript] = useState(false);
  const [anchorScriptWordTarget, setAnchorScriptWordTarget] = useState(200);
  const [anchorScriptCustomInstructions, setAnchorScriptCustomInstructions] = useState("");
  const [wantInterviewScript, setWantInterviewScript] = useState(false);
  const [wantReactionScript, setWantReactionScript] = useState(false);
  const [reactionScriptWantOutro, setReactionScriptWantOutro] = useState(false);

  // The scripts are built on outside context, so they can't run without
  // search — switching one on overrides the "no web search" choice.
  const scriptsOn = wantAnchorScript || wantInterviewScript || wantReactionScript;
  const noSearch = !webSearch && !scriptsOn;

  // A voice-over task, or a refinement of a voice-over result, uses the
  // voice-over generator; everything else is the normal clip package.
  // a package the editor chose from the candidates: the next run writes the video from it
  const forcedPackageRef = useRef(null);
  const hillRunRef = useRef(false);
  const run = async (message, prior, voRun = !!(liveResult && liveResult.kind === "voiceover" && prior.length)) => {
    const forced = forcedPackageRef.current; forcedPackageRef.current = null;
    const hillRun = hillRunRef.current; hillRunRef.current = false;
    setBusy(true); setError(""); setViewedPkg(null); setCurrentStatus(null); setSourcesChecked(0); // a new generation is always "current"
    runStartRef.current = Date.now();
    setShowHome(false);
    setLiveSteps([{ t: 0, text: "Started", detail: "" }]); setLiveLabels([]); setSavedPkgId(null);
    setVoStages({}); setVoAnims([]); setVoThought(""); setVoPreview(null); setVoSearches([]); setVoShape({}); thoughtRef.current = "";
    lastStatusAtRef.current = Date.now();
    lastQueryRef.current = null;
    sourcesCheckedRef.current = 0;
    lastPhaseRef.current = null; lastVoStageRef.current = null; setVoBusy(!!voRun);
    heartbeatCountRef.current = 0;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    try {
      const next = [...prior, { role: "user", content: message }];
      const out = await (voRun ? generateVoiceover : hillRun ? hillSplit : generatePackage)({
        history: next, apiKey: keys.anthropic, model: keys.model, mode: keys.voMode, designFree: keys.designFree,
        signal: controller.signal, wantReactionScript: voRun ? false : wantReactionScript, noSearch,
        transcript, title: selectedTask ? selectedTask.title : "",
        task: voRun ? { ...(taskContext || {}), verifiedPeople, adOptions: keys.adOptions, ...(isExplainer && morphOn ? { morph: true } : {}), ...(customOn ? {} : { noCustom: true }), ...(forced || {}) } : undefined,
        onStatus: (s) => {
          lastStatusAtRef.current = Date.now();
          const nowMs = Date.now() - runStartRef.current;
          if (voRun && s.phase === "stage") {
            setVoStages((prev) => (prev[s.key] && prev[s.key].state === s.state ? prev : { ...prev, [s.key]: { ...(prev[s.key] || {}), state: s.state, ...(s.state === "active" && !(prev[s.key] && prev[s.key].t0 != null) ? { t0: nowMs } : {}), ...(s.state !== "active" ? { t1: nowMs } : {}) } }));
            // a new stage: its own thoughts and writing, not the last one's
            if (s.state === "active" && s.key !== "meta") { thoughtRef.current = ""; setVoThought(""); setVoPreview(null); }
            return;
          }
          if (voRun && s.phase === "anims") { setVoAnims(s.list.map((a) => ({ ...a, state: "waiting" }))); return; }
          if (s.phase === "shape") { setVoShape((m) => ({ ...m, [s.key]: s.value })); if (s.key === "package" && s.value && s.value.title) pushStep("Package chosen", s.value.title); return; }
          if (voRun && s.phase === "anim") { setVoAnims((prev) => prev.map((a, i) => (i === s.i ? { ...a, state: s.state, note: s.note || a.note } : a))); return; }
          if (s.phase === "thought") {
            thoughtRef.current = (thoughtRef.current + s.text).slice(-2000);
            if (Date.now() - paintRef.current.thought > 250) { paintRef.current.thought = Date.now(); setVoThought(thoughtRef.current); }
            return;
          }
          if (voRun && s.phase === "writing" && s.preview && Date.now() - paintRef.current.preview > 150) { paintRef.current.preview = Date.now(); setVoPreview(s.preview); }
          if (voRun && s.phase === "searching" && s.query) setVoSearches((prev) => (prev.some((q) => q.query === s.query) ? prev : [...prev, { query: s.query, sources: "" }]));
          if (voRun && s.phase === "search_results") setVoSearches((prev) => { const out = prev.slice(); const last = out[out.length - 1]; if (last && !last.sources) out[out.length - 1] = { ...last, sources: (s.domains || []).slice(0, 4).join(", ") || `${s.count} results` }; return out; });
          if (s.phase === "searching") {
            if (s.query) lastQueryRef.current = s.query;
            lastPhaseRef.current = "search";
            setCurrentStatus({ icon: "search", text: s.query ? `Searching: "${s.query}"` : "Starting a search…" });
            if (s.query) pushStep(`Search ${s.searchCount}: "${s.query}"`);
          } else if (s.phase === "search_results") {
            // The real payoff for the pause after a search fires — actual
            // source names, attached to the same line as the query that
            // found them, not a description of "searching" with nothing
            // behind it.
            lastPhaseRef.current = "search";
            setSourcesChecked((n) => { sourcesCheckedRef.current = n + s.count; return sourcesCheckedRef.current; });
            const resultInfo = s.count === 0
              ? "no results"
              : s.domains.length
              ? `found ${s.domains.slice(0, 2).join(", ")}${s.domains.length > 2 ? `, +${s.domains.length - 2} more` : ""}`
              : `${s.count} result${s.count === 1 ? "" : "s"}`;
            setCurrentStatus({ icon: "search", text: lastQueryRef.current ? `"${lastQueryRef.current}" — ${resultInfo}` : resultInfo });
            pushStep(`Search ${s.searchCount}: ${s.count} result${s.count === 1 ? "" : "s"} came back`, (s.domains || []).slice(0, 6).join(", "));
          } else if (s.phase === "thinking") {
            setCurrentStatus({ icon: "think", text: "Reasoning through what it found…" });
            pushStep("Reasoning through what it found");
          } else if (s.phase === "writing") {
            lastPhaseRef.current = "write";
            setCurrentStatus({ icon: "write", text: s.field || "Starting to write the package…" });
            const labels = s.labels || [];
            if (voRun) {
              // one video, written in stages: note each stage once, as it starts
              const stage = s.field || "Writing";
              if (lastVoStageRef.current !== stage) { lastVoStageRef.current = stage; pushStep(stage); }
              return;
            }
            if (!labels.length) pushStep("Started writing — deciding how to split it");
            setLiveLabels((prev) => {
              if (labels.length > prev.length) labels.slice(prev.length).forEach((label, k) => pushStep(`Video ${prev.length + k + 1} started`, label));
              return labels.length === prev.length ? prev : labels;
            });
          }
        },
      });
      setLiveResult(out);
      setLiveHistory([...next, { role: "assistant", content: out.raw || "" }]);
      // Clear busy the instant generation itself succeeds — the person's
      // work is done and ready to see. The save below happens afterward,
      // in the background, and must never be able to make already-finished
      // work invisible just because Firestore is slow or unavailable.
      abortControllerRef.current = null;
      setBusy(false);
      // The transcript itself is saved separately (see onSaveTranscript
      // below) rather than embedded here — this package document is part
      // of a live-synced list capped at 200 items, and embedding a full
      // transcript in every one of them would add real bandwidth to every
      // app load for data that's only ever needed for whichever single
      // package someone actually tries to regenerate.
      if (onSavePackage && !out.parseFailed) {
        keepBackup(taskId, out, transcript);
        setSaveStatus("saving");
        // A Firestore issue (quota exhaustion, backoff, connectivity) can
        // leave its own promise pending far longer than anyone should have
        // to wait on it — race it against a timeout so the UI always
        // recovers, while leaving the real save running in case it still
        // completes on its own after this stops watching it.
        const timedOut = Symbol("timeout");
        const timeout = new Promise((resolve) => setTimeout(() => resolve(timedOut), 20000));
        const savedP = Promise.race([onSavePackage(taskId || null, out), timeout])
          .then((savedId) => {
            if (savedId === timedOut) { setSaveStatus("failed"); return null; }
            setSaveStatus(savedId ? "saved" : "failed");
            if (savedId) { setSavedPkgId(savedId); dropBackup(runBackupRef.current); }
            if (savedId && onSaveTranscript) onSaveTranscript(savedId, transcript);
            return savedId || null;
          })
          .catch(() => { setSaveStatus("failed"); return null; });
        // Hill Desk: the same Generate goes on to make every moment's video (the clip, then our analysis)
        if (!voRun && out.kind === "hill" && Array.isArray(out.videos) && out.videos.length) savedP.then((pid) => makeAllAnalyses(out, pid));
      }
      return;
    } catch (e) {
      if (!e.cancelled) setError(errorText(e, isSupervisor));
    }
    abortControllerRef.current = null;
    setBusy(false);
  };

  // What this generation actually did, as a text file: every search, where
  // the time went, how long each video took to write. Admins also get token
  // counts and an estimated cost; everyone else gets the same report with
  // that section left out.
  const stats = result && result.stats ? result.stats : null;
  // a voice-over package counts every call it made; older packages only had the first
  const cost = stats && isSupervisor ? (stats.cost && stats.cost.usd != null ? { usd: stats.cost.usd } : estimateCost(stats.model, stats.usage)) : null;
  const shownUsage = stats && stats.cost && stats.cost.total ? stats.cost.total : stats && stats.usage;
  // a run that made its videos one by one (News Desk, Hill Desk): the report adds up every video's own package
  const runStats = () => {
    if (!result || result.kind !== "hill") return stats;
    const kids = (result.videos || []).map((v) => { const a = analysisFor(v); return a && a.aPkg && a.aPkg.stats; }).filter((x) => x && x.cost);
    if (!kids.length) return stats;
    const stages = [], total = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0, searches: 0 };
    let usd = 0, calls = 0, priced = true, ms = 0;
    kids.forEach((k) => {
      ms += k.durationMs || 0; calls += k.cost.calls || 0;
      if (k.cost.usd == null) priced = false; else usd += k.cost.usd;
      Object.keys(total).forEach((x) => { total[x] += (k.cost.total && k.cost.total[x]) || 0; });
      (k.cost.stages || []).forEach((r) => { let row = stages.find((y) => y.stage === r.stage); if (!row) { row = { ...r, models: [...(r.models || [])] }; stages.push(row); return; } ["usd", "calls", "input", "output", "searches"].forEach((x) => { row[x] = (row[x] || 0) + (r[x] || 0); }); (r.models || []).forEach((m) => { if (!row.models.includes(m)) row.models.push(m); }); });
    });
    return { ...kids[0], durationMs: ms, log: kids.length === 1 ? kids[0].log : [], usage: { ...total }, cost: { stages, total, usd: priced ? usd : null, calls } };
  };
  const downloadReport = () => {
    const stats = runStats();
    if (!stats) return;
    const leftOut = notUsed.length;
    const summary = `${videos.length} video${videos.length === 1 ? "" : "s"}${leftOut ? `, ${leftOut} part${leftOut === 1 ? "" : "s"} left out` : ""}, ${stats.usage ? stats.usage.searches : 0} search${stats.usage && stats.usage.searches === 1 ? "" : "es"}`;
    const title = (taskContext && taskContext.title) || (activeVideo.titleDescriptive || "Unlinked transcript");
    const text = buildActivityReport(stats, { title, when: result.createdAt ? formatWhen(result.createdAt) : formatWhen(new Date().toISOString()), summary, includeUsage: !!isSupervisor });
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `clip-studio-report-${title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 50) || "package"}.txt`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  // Overrules a "left out" call: builds a full package for just that stretch
  // and adds it to this result as another video, in transcript order.
  const makeVideoFromSkipped = async (entry) => {
    if (busy || skippedBusy !== null || !result) return;
    const key = entry.startsWith || entry.label;
    const fail = (msg) => setSkippedErrors((e) => ({ ...e, [key]: msg }));
    if (missingKey) { fail(isSupervisor ? "Add your Anthropic API key in Profile first." : "Clip Studio isn't set up yet — please tell an admin."); return; }
    const portion = sliceBetween(transcript, entry.startsWith, entry.endsWith);
    if (result.kind === "hill") {
      if (!portion) { fail("Couldn't find this part in the loaded transcript. Load the same transcript this run was made from and try again."); return; }
      const newVideo = { segmentLabel: entry.label || "Added part", segmentStartsWith: entry.startsWith, segmentEndsWith: entry.endsWith, newsworthy: { why: "", angle: "" } };
      const pos = (v) => (v.segmentStartsWith ? transcript.indexOf(v.segmentStartsWith) : -1);
      let nextVideos = [...(result.videos || []), newVideo];
      if (nextVideos.every((v) => pos(v) !== -1)) nextVideos = [...nextVideos].sort((a, b) => pos(a) - pos(b));
      const { id: _drop, ...rest } = result;
      const next = { ...rest, videos: nextVideos, notUsed: (result.notUsed || []).filter((n) => n !== entry), doneKeys: doneKeysNow };
      pendingSelectRef.current = nextVideos.indexOf(newVideo);
      if (viewedPkg) setViewedPkg(null);
      setLiveResult(next);
      const sid = onSavePackage ? await Promise.resolve(onSavePackage(taskId || null, next)).catch(() => null) : null;
      if (sid) { setSavedPkgId(sid); setSaveStatus("saved"); if (onSaveTranscript) onSaveTranscript(sid, transcript); }
      makeAllAnalyses(next, sid, momentKeyOf(newVideo));
      return;
    }
    if (!portion) { fail("Couldn't find this part in the loaded transcript, so it can't be generated on its own. Load the same transcript this package was made from and try again."); return; }
    setSkippedBusy(key); setSkippedErrors((e) => ({ ...e, [key]: "" }));
    try {
      const ctx = { ...(taskContext || {}), verifiedPeople, noWebSearch: noSearch, adOptions: keys.adOptions, wantShorts, wantMultipleVideos: false, wantAnchorScript, anchorScriptWordTarget, anchorScriptCustomInstructions, wantInterviewScript: false, wantReactionScript: false };
      const note = `NOTE FROM THE EDITOR: this transcript is one stretch ("${entry.label || "untitled"}") taken out of a longer proceeding. It was first set aside as not worth a video; the editor disagrees and wants a full package for this stretch on its own. Build the best honest package this material supports.\n\n`;
      const out = await generatePackage({ history: [{ role: "user", content: note + buildPrompt(portion, ctx) }], apiKey: keys.anthropic, model: keys.model, noSearch });
      const made = out && !out.parseFailed && out.videos && out.videos[0];
      if (!made) { fail("Couldn't get a usable package for this part. Try again."); return; }
      const newVideo = { ...made, segmentLabel: entry.label || made.segmentLabel || "Added part", segmentStartsWith: entry.startsWith, segmentEndsWith: entry.endsWith };
      const prevVideos = result.videos && result.videos.length ? result.videos : null;
      if (!prevVideos) { fail("This package is in an older format that can't take an added video. Generate it again first."); return; }
      let nextVideos = [...prevVideos, newVideo];
      // Keep videos in the order they occur in the footage when every one of
      // them can be located; otherwise the new one simply goes last.
      const pos = (v) => (v.segmentStartsWith ? transcript.indexOf(v.segmentStartsWith) : -1);
      if (nextVideos.every((v) => pos(v) !== -1)) nextVideos = [...nextVideos].sort((a, b) => pos(a) - pos(b));
      const { id: _dropId, ...rest } = result;
      const next = { ...rest, videos: nextVideos, notUsed: (result.notUsed || []).filter((n) => n !== entry), doneKeys: doneKeysNow };
      pendingSelectRef.current = nextVideos.indexOf(newVideo);
      (viewedPkg ? setViewedPkg : setLiveResult)(viewedPkg ? { ...next, id: result.id } : next);
      // Saved as a new version, same as any other generation, so the added
      // video isn't lost on reload. A failed save never hides the result.
      if (onSavePackage) {
        setSaveStatus("saving");
        Promise.resolve(onSavePackage(taskId || null, next))
          .then((savedId) => { setSaveStatus(savedId ? "saved" : "failed"); if (savedId && !viewedPkg) setSavedPkgId(savedId); if (savedId && onSaveTranscript) onSaveTranscript(savedId, transcript); })
          .catch(() => setSaveStatus("failed"));
      }
    } catch (e) {
      if (!e.cancelled) fail(errorText(e, isSupervisor));
    } finally {
      setSkippedBusy(null);
    }
  };

  // write the video again from another of its candidate packages
  const usePackage = (pkg, all) => {
    if (!transcript.trim() || busy) return;
    forcedPackageRef.current = { forcedPackage: pkg, packageCandidates: all };
    setLiveHistory([]);
    run(buildVoiceoverPrompt(transcript, { ...(taskContext || {}), verifiedPeople, noWebSearch: noSearch, adOptions: keys.adOptions }), [], true);
  };
  // ---- Hill Desk: each moment's video, made in the same task -------------------
  // One Generate: the package picks the moments, then each moment gets its
  // analysis voice-over, timeline and animations. Each is saved as its own run
  // under this task (so the timeline's audio and files keep their own place),
  // linked to the package by parentPkgId and to its moment by momentKey.
  // how long a run like this usually takes: the median of the last dozen saved voice-over runs
  const typicalRunMs = useMemo(() => {
    const t = (clipPackages || []).filter((p) => p.kind === "voiceover" && p.stats && p.stats.durationMs > 30000).slice(0, 12).map((p) => p.stats.durationMs).sort((a, b) => a - b);
    return t.length >= 3 ? t[Math.floor(t.length / 2)] : null;
  }, [clipPackages]);
  // the desk this task's run belongs to, by name
  const runDesk = selectedTask && selectedTask.outputType === "segment" ? "News Desk" : isVoTask ? "Explainer Desk" : "Hill Desk";
  const hillDesk = !isVoTask && !(taskContext && taskContext.contentFormat === "short") && !wantInterviewScript && !wantReactionScript;
  // a long session is split into its videos; a short clip (or Split switched off) is one video, with no call at all
  const hillSplit = async ({ signal, onStatus }) => {
    const words = cleanTranscript(transcript).split(/\s+/).filter(Boolean).length;
    const t0 = Date.now();
    if (!isSegment && (words < 1200 || !wantMultipleVideos)) {
      return { kind: "hill", videos: [{ segmentLabel: (taskContext && taskContext.title) || "This clip", segmentStartsWith: "", segmentEndsWith: "", newsworthy: {} }], notUsed: [], splitReasoning: "", raw: "",
        stats: { model: keys.model, usage: { input: 0, output: 0, searches: 0, cacheRead: 0, cacheWrite: 0 }, cost: { usd: 0 }, steps: [], totalMs: Date.now() - t0 } };
    }
    if (isSegment) {
      // News Desk reads the transcript first: an anchored segment stays here (a round-up splits into its stories);
      // a press conference or speech carried live is Hill Desk work, so the task moves there and is made as Hill Desk
      const read = await readNewsVideo({ transcript, task: taskContext, apiKey: keys.anthropic, model: keys.model, signal, onStatus }).catch((e) => { if (e && e.cancelled) throw e; return { kind: "anchored", why: "", stories: [] }; });
      const stat = { model: keys.model, usage: { input: 0, output: 0, searches: 0, cacheRead: 0, cacheWrite: 0 }, cost: { usd: 0 }, steps: [], totalMs: Date.now() - t0 };
      // raw footage ("WATCH: ...") is Hill Desk work too: it plays whole, with a setup before it and what is known after
      if (read.kind === "raw") {
        const { listAssets } = await import("../lib/assetStore");
        const kept = taskId ? await listAssets(`hill:${taskId}`).catch(() => ({})) : {}, long = rawSeconds(transcript, kept.source && kept.source.duration);
        if (long) {
          if (onUpdateTask && taskId) onUpdateTask(taskId, { outputType: "package" });
          return { kind: "hill", desk: "hill", switchedFrom: "news", videos: [{ segmentLabel: (taskContext && taskContext.title) || "The footage", segmentStartsWith: "", segmentEndsWith: "", newsworthy: {}, rawFootage: long }], notUsed: [], raw: "", stats: stat,
            splitReasoning: `Moved to Hill Desk: ${read.why || "this is raw footage with hardly any speech."} The footage plays whole${long > 240 ? ", and it's long: trim it to its strongest part on the timeline" : ""}.` };
        }
      }
      if (read.kind === "event" || read.kind === "raw") {
        if (onUpdateTask && taskId) onUpdateTask(taskId, { outputType: "package" });
        const note = `Moved to Hill Desk: ${read.why || "this is a press conference or speech carried live, not an anchored segment."}`;
        if (words < 1200 || !wantMultipleVideos) return { kind: "hill", desk: "hill", switchedFrom: "news", videos: [{ segmentLabel: (taskContext && taskContext.title) || "This clip", segmentStartsWith: "", segmentEndsWith: "", newsworthy: {} }], notUsed: [], splitReasoning: note, raw: "", stats: stat };
        const sp = await splitMoments({ transcript, task: taskContext, apiKey: keys.anthropic, model: keys.model, signal, onStatus, noSearch });
        if (!sp.videos.length) throw new Error("The split found no moments in this transcript.");
        return { kind: "hill", desk: "hill", switchedFrom: "news", videos: sp.videos, notUsed: sp.notUsed, splitReasoning: `${note} ${sp.splitReasoning || ""}`.trim(), raw: "", stats: stat };
      }
      const many = wantMultipleVideos && read.stories.length > 1;
      const videos = many ? read.stories : [{ segmentLabel: (taskContext && taskContext.title) || "This story", segmentStartsWith: "", segmentEndsWith: "", newsworthy: {} }];
      return { kind: "hill", desk: "news", videos, notUsed: [], splitReasoning: many ? `${read.stories.length} separate stories in this video: each is its own video.` : "", raw: "", stats: stat };
    }
    const sp = await splitMoments({ transcript, task: taskContext, apiKey: keys.anthropic, model: keys.model, signal, onStatus, noSearch });
    if (!sp.videos.length) throw new Error("The split found no moments in this transcript. Check it's the full session, or switch Split off in Options to make it one video.");
    return { kind: "hill", videos: sp.videos, notUsed: sp.notUsed, splitReasoning: sp.splitReasoning, raw: "",
      stats: { model: keys.model, usage: (sp.meter && sp.meter.total) || { input: 0, output: 0, searches: sp.searchCount }, cost: sp.meter, steps: [], totalMs: Date.now() - t0 } };
  };
  const momentKeyOf = (v) => (v && (v.segmentStartsWith || v.titleDescriptive || v.titleQuote || v.segmentLabel)) || "";
  const [analyses, setAnalyses] = useState({}); // made this session: key -> { forResult, out, id }
  const [hillProg, setHillProg] = useState(null); // { key, i, n, stage }
  const [hillErr, setHillErr] = useState({});
  // closing the tab while a moment's video is being made asks first, same as any other run
  useEffect(() => {
    if (!hillProg) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; return ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [!!hillProg]); // eslint-disable-line react-hooks/exhaustive-deps
  const [hillVo, setHillVo] = useState({ stages: {}, anims: [], thought: "", preview: null, searches: [] });
  const [, setHillTick] = useState(0);
  useEffect(() => { if (!hillProg) return undefined; const t = setInterval(() => setHillTick((x) => x + 1), 1000); return () => clearInterval(t); }, [!!hillProg]); // eslint-disable-line react-hooks/exhaustive-deps
  // a moment's own video: made this session, or saved under this task (this package's, else the newest for the same moment)
  const analysisFor = (v) => {
    const key = momentKeyOf(v);
    const pkgId = viewedPkg ? viewedPkg.id : savedPkgId;
    const mine = analyses[key] && analyses[key].forResult === (viewedPkg ? null : liveResult) ? analyses[key] : null;
    const forKey = !mine ? [...(clipPackages || []), ...(olderPackages[taskId] || [])].filter((p) => p.parentPkgId && p.taskId === (taskId || null) && p.momentKey === key).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)) : [];
    const server = forKey.find((p) => pkgId && p.parentPkgId === pkgId) || forKey[0] || null;
    return { key, pkgId, server, aId: mine ? mine.id : server ? server.id : null, aPkg: mine ? mine.out : server ? (bodies[server.id] || server) : null };
  };
  const [bodies, setBodies] = useState({});
  const bodyAsked = useRef(new Set());
  // News Desk and Hill Desk: the page's own result is only the list of videos; each video's titles, description,
  // tags, name plates and ad answers are in its own package. These sections read and write that one.
  const innerRun = result && result.kind === "hill" && !result.parseFailed ? analysisFor(activeVideo) : null;
  const innerPkg = innerRun && innerRun.aPkg && Array.isArray(innerRun.aPkg.videos) ? innerRun.aPkg : null;
  const metaVideo = innerPkg ? innerPkg.videos[0] || {} : activeVideo;
  // a video made here (any desk) has one title, one description and its tags, to go with its thumbnail; its name plates
  // and thumbnail are made on the timeline. Only the older clip packages, cut in Premiere, still list those as text.
  const oneSet = !!(innerPkg || (result && result.kind === "voiceover"));
  const thumbWordsNow = () => { const id = innerRun ? innerRun.aId : viewedPkg ? viewedPkg.id : savedPkgId, p = (clipPackages || []).find((x) => x.id === id); return (p && p.thumbEdit && p.thumbEdit.text) || ""; };
  // which video the files kept in this browser belong to, and whether its task is done (for clearing them)
  const aboutFiles = (k) => {
    const p = String(k).startsWith("hill:") ? null : [...(clipPackages || []), ...Object.values(olderPackages).flat()].find((x) => x && x.id === k), tid = p ? p.taskId : String(k).startsWith("hill:") ? String(k).slice(5) : "";
    const t = tid ? (tasks || []).find((x) => x.id === tid) : null;
    return t ? { key: t.id, title: t.title || "", done: t.status === "done", known: true } : p ? { key: tid || p.id, title: "", done: false } : null;
  };
  const hillAbortRef = useRef(null);
  const makeAnalysis = async (video, parentId, forResult, signal, i, n, forced) => {
    const key = momentKeyOf(video);
    const news = !!(forResult && forResult.desk === "news");
    const nw = video.newsworthy || {};
    const excerpt = momentExcerpt(transcript, video.segmentStartsWith, video.segmentEndsWith);
    const ctx = news ? { ...(taskContext || {}), ...(customOn ? {} : { noCustom: true }), title: video.segmentLabel && video.segmentStartsWith ? video.segmentLabel : (taskContext && taskContext.title) || "", verifiedPeople, noWebSearch: noSearch, adOptions: keys.adOptions, ...(forced || {}) }
      : { ...(taskContext || {}), ...(customOn ? {} : { noCustom: true }), outputType: "voiceover", voFormat: "clipAnalysis", ...(video.rawFootage ? { rawFootage: video.rawFootage } : {}), voAngle: nw.angle || "", momentWhy: nw.why || "",
      title: video.titleDescriptive || video.titleQuote || (taskContext && taskContext.title) || "", verifiedPeople, noWebSearch: noSearch, adOptions: keys.adOptions, ...(forced || {}) };
    setHillProg({ key, i, n, stage: "Starting", t0: Date.now() });
    setHillVo({ stages: {}, anims: [], thought: "", preview: null, searches: [] });
    let thought = ""; let lastPaint = 0;
    setHillErr((e) => ({ ...e, [key]: "" }));
    const out = await generateVoiceover({
      history: [{ role: "user", content: buildVoiceoverPrompt(excerpt, ctx) }], apiKey: keys.anthropic, model: keys.model, mode: keys.voMode, designFree: keys.designFree,
      signal, wantReactionScript: false, noSearch, transcript: excerpt, title: ctx.title, task: ctx,
      onStatus: (st) => {
        if (st.phase === "stage") {
          setHillVo((v) => ({ ...v, stages: { ...v.stages, [st.key]: { ...(v.stages[st.key] || {}), state: st.state } } }));
          if (st.state === "active") { thought = ""; setHillVo((v) => ({ ...v, thought: "", preview: null })); setHillProg((p) => (p && p.key === key ? { ...p, stage: st.label || st.key } : p)); }
          return;
        }
        if (st.phase === "anims") { setHillVo((v) => ({ ...v, anims: st.list.map((a) => ({ ...a, state: "waiting" })) })); return; }
        if (st.phase === "shape") { setHillVo((v) => ({ ...v, shape: { ...(v.shape || {}), [st.key]: st.value } })); return; }
        if (st.phase === "anim") { setHillVo((v) => ({ ...v, anims: v.anims.map((a, j) => (j === st.i ? { ...a, state: st.state, note: st.note || a.note } : a)) })); return; }
        if (st.phase === "thought") { thought = (thought + st.text).slice(-2000); if (Date.now() - lastPaint > 250) { lastPaint = Date.now(); const t = thought; setHillVo((v) => ({ ...v, thought: t })); } return; }
        if (st.phase === "writing" && st.preview) { setHillVo((v) => ({ ...v, preview: st.preview })); }
        if (st.phase === "searching" && st.query) setHillVo((v) => (v.searches.some((q) => q.query === st.query) ? v : { ...v, searches: [...v.searches, { query: st.query, sources: "" }] }));
        if (st.phase === "writing" && st.field) setHillProg((p) => (p && p.key === key && p.stage !== st.field ? { ...p, stage: st.field } : p));
      },
    });
    if (!out || out.parseFailed) throw new Error("The analysis video came back unusable. Try this moment again.");
    const pkg = { ...out, parentPkgId: parentId || null, momentKey: key, voFormat: news ? "segment" : "clipAnalysis", momentExcerpt: excerpt };
    setAnalyses((m) => ({ ...m, [key]: { forResult, out: pkg, id: null } }));
    if (onSavePackage) {
      const id = await Promise.resolve(onSavePackage(taskId || null, pkg)).catch(() => null);
      if (id) setAnalyses((m) => (m[key] && m[key].out === pkg ? { ...m, [key]: { ...m[key], id } } : m));
      if (id && onSaveTranscript) onSaveTranscript(id, excerpt);
    }
  };
  const makeAllAnalyses = async (pkgOut, parentId, only, forced) => {
    if (missingKey) return;
    const controller = new AbortController(); hillAbortRef.current = controller;
    const list = (pkgOut.videos || []).filter((v) => !only || momentKeyOf(v) === only);
    try {
      for (let i = 0; i < list.length; i++) {
        if (controller.signal.aborted) break;
        try { await makeAnalysis(list[i], parentId, pkgOut, controller.signal, i, list.length, forced); }
        catch (e) { if (e && e.cancelled) break; setHillErr((m) => ({ ...m, [momentKeyOf(list[i])]: errorText(e, isSupervisor) })); }
      }
    } finally { hillAbortRef.current = null; setHillProg(null); }
  };

  const generate = () => {
    if (!transcript.trim()) return;
    setLiveHistory([]);
    // News Desk: a long video may be a round-up of several stories; split it, one video per story
    if (isSegment) { hillRunRef.current = true; run("News Desk", [], false); return; }
    if (isVoTask) {
      run(buildVoiceoverPrompt(transcript, { ...(taskContext || {}), verifiedPeople, noWebSearch: noSearch, adOptions: keys.adOptions }), [], true);
      return;
    }
    // Hill Desk: split a long session into its videos (a short clip is one video), then make each video
    if (hillDesk) { hillRunRef.current = true; run("Hill Desk", [], false); return; }
    run(buildPrompt(transcript, { ...(taskContext || {}), verifiedPeople, noWebSearch: noSearch, adOptions: keys.adOptions, wantShorts, wantMultipleVideos, wantAnchorScript, anchorScriptWordTarget, anchorScriptCustomInstructions, wantInterviewScript, wantReactionScript, reactionScriptWantOutro }), []);
  };

  // Regenerating one block — headline, thumbnail, metadata, shorts, or ad
  // suitability — without re-running the whole package. Tracked per section
  // so regenerating one block never disables or misrepresents the state of
  // any other, even though only one is ever actually in flight at a time in
  // this UI.
  const [analysisBusy, setAnalysisBusy] = useState(null);
  const [regeneratingSection, setRegeneratingSection] = useState(null);
  const [regenerateErrors, setRegenerateErrors] = useState({});
  const [regenerateStatus, setRegenerateStatus] = useState(null); // { icon, text } for whichever section is currently regenerating
  // Every past version of every regenerated section, scoped per video —
  // switching videos or loading a different package starts fresh, since an
  // old version from a different result has no business being restorable
  // into this one. Capped at 5 versions back per section, most recent first.
  const [sectionHistory, setSectionHistory] = useState({});
  const historyKey = (section) => `${selectedVideoIndex}-${section}`;
  useEffect(() => { setSectionHistory({}); }, [viewedPkg ? viewedPkg.id : "", result ? result.raw : ""]); // (not on every change of the result: a rewrite must stay undoable)

  const applyFieldsToVideo = (fields) => {
    // kept on the saved package too, so a rewritten title is still there after a reload
    const saveVideos = (id, list) => { if (id && onUpdatePackage) onUpdatePackage(id, { videos: JSON.parse(JSON.stringify(list)) }); };
    if (innerPkg) {
      const next = innerPkg.videos.map((v, i) => (i === 0 ? { ...v, ...fields } : v)), { key, aId } = innerRun;
      if (analyses[key] && analyses[key].out === innerPkg) setAnalyses((m) => ({ ...m, [key]: { ...m[key], out: { ...m[key].out, videos: next } } }));
      else if (aId) setBodies((b) => ({ ...b, [aId]: { ...innerPkg, videos: next } }));
      saveVideos(aId, next);
      return;
    }
    if (result && Array.isArray(result.videos) && result.videos.length) saveVideos(viewedPkg ? viewedPkg.id : savedPkgId, result.videos.map((v, i) => (i === selectedVideoIndex ? { ...v, ...fields } : v)));
    const setter = viewedPkg ? setViewedPkg : setLiveResult;
    setter((prev) => {
      if (!prev) return prev;
      if (prev.videos && prev.videos.length) {
        return { ...prev, videos: prev.videos.map((v, i) => (i === selectedVideoIndex ? { ...v, ...fields } : v)) };
      }
      // Legacy flat-shape result — the single video IS the result object itself.
      return { ...prev, ...fields };
    });
  };

  const restoreVersion = (section, versionIndex) => {
    const key = historyKey(section);
    const history = sectionHistory[key] || [];
    const version = history[versionIndex];
    if (!version) return;
    // Restoring is itself undo-able — the version being replaced goes back
    // onto the stack rather than just vanishing, so restoring the wrong
    // one isn't a dead end.
    const currentSnapshot = {};
    Object.keys(version.fields).forEach((k) => { currentSnapshot[k] = metaVideo[k]; });
    setSectionHistory((h) => {
      const rest = history.filter((_, i) => i !== versionIndex);
      return { ...h, [key]: [{ fields: currentSnapshot, at: Date.now() }, ...rest].slice(0, 5) };
    });
    applyFieldsToVideo(version.fields);
  };

  const regenLastQueryRef = useRef(null);
  const regenAbortControllerRef = useRef(null);
  const regenLastStatusAtRef = useRef(0);
  const regenHeartbeatCountRef = useRef(0);

  // Same real gap as full generation had — there can be a genuine stretch
  // of invisible model reasoning with no event to show for it, which is
  // exactly what "stuck on Starting" looks like from the outside. This
  // fills that gap the same way: a plain reassurance that cycles rather
  // than freezing on a single repeated message.
  useEffect(() => {
    if (!regeneratingSection) { regenHeartbeatCountRef.current = 0; return; }
    const MESSAGES = [
      "Still working on it — this can take a moment",
      "Still going — reasoning through the details",
      "Still working — hang tight",
    ];
    const id = setInterval(() => {
      const quietFor = Date.now() - regenLastStatusAtRef.current;
      if (quietFor < 7000) return;
      const msgIdx = regenHeartbeatCountRef.current % MESSAGES.length;
      regenHeartbeatCountRef.current += 1;
      regenLastStatusAtRef.current = Date.now();
      setRegenerateStatus({ icon: "think", text: MESSAGES[msgIdx] });
    }, 2000);
    return () => clearInterval(id);
  }, [regeneratingSection]);

  const handleRegenerate = async (section, editorNote) => {
    if (regeneratingSection) return; // one at a time, already in flight
    if (missingKey) { setRegenerateErrors((e) => ({ ...e, [section]: (isSupervisor ? "Add your Anthropic API key in Profile first." : "Clip Studio isn't set up yet — please tell an admin.") })); return; }
    if (!transcript.trim()) {
      setRegenerateErrors((e) => ({ ...e, [section]: transcriptLoading
        ? "Still loading the transcript for this package — try again in a moment."
        : "No transcript is available for this package to regenerate against — this is likely an older package saved before this feature existed. Paste the transcript back into the box above, then try again." }));
      return;
    }
    setRegeneratingSection(section);
    setRegenerateErrors((e) => ({ ...e, [section]: null }));
    regenLastQueryRef.current = null;
    regenLastStatusAtRef.current = Date.now();
    regenHeartbeatCountRef.current = 0;
    setRegenerateStatus(null);
    const controller = new AbortController();
    regenAbortControllerRef.current = controller;
    try {
      const { fields } = await regenerateSection({
        transcript: innerPkg && innerPkg.momentExcerpt ? innerPkg.momentExcerpt : transcript,
        noSearch: noSearch && !["anchorScript", "interviewScript", "reactionScript"].includes(section),
        task: { ...(taskContext || {}), verifiedPeople, adOptions: keys.adOptions, wantAnchorScript, anchorScriptWordTarget, anchorScriptCustomInstructions, wantInterviewScript, wantReactionScript, reactionScriptWantOutro },
        section,
        video: metaVideo,
        // a voice-over package: write for the video as it plays, from its script
        voContext: innerPkg ? voContextFor(innerPkg.voiceover, thumbWordsNow()) : result && result.kind === "voiceover" ? voContextFor(result.voiceover, thumbWordsNow()) : "",
        apiKey: keys.anthropic,
        // a voice-over package's sections are rewritten by the model its cost setting uses after the script
        model: keys.model,
        signal: controller.signal,
        editorNote,
        onStatus: (s) => {
          regenLastStatusAtRef.current = Date.now();
          // Same phase names, same phrasing as full generation, so this
          // reads as familiar rather than a second, different-feeling
          // status system — but kept fully separate from that handler so
          // regeneration can never affect its state or vice versa.
          if (s.phase === "searching") {
            if (s.query) regenLastQueryRef.current = s.query;
            setRegenerateStatus({ icon: "search", text: s.query ? `Searching: "${s.query}"` : "Starting a search…" });
          } else if (s.phase === "search_results") {
            const resultInfo = s.count === 0
              ? "no results"
              : s.domains.length
              ? `found ${s.domains.slice(0, 2).join(", ")}${s.domains.length > 2 ? `, +${s.domains.length - 2} more` : ""}`
              : `${s.count} result${s.count === 1 ? "" : "s"}`;
            setRegenerateStatus({ icon: "search", text: regenLastQueryRef.current ? `"${regenLastQueryRef.current}" — ${resultInfo}` : resultInfo });
          } else if (s.phase === "thinking") {
            setRegenerateStatus({ icon: "think", text: "Reasoning through what it found…" });
          } else if (s.phase === "writing") {
            setRegenerateStatus({ icon: "write", text: "Writing the new version…" });
          }
        },
      });
      const previousSnapshot = {};
      Object.keys(fields).forEach((k) => { previousSnapshot[k] = metaVideo[k]; });
      setSectionHistory((h) => {
        const key = historyKey(section);
        const existing = h[key] || [];
        return { ...h, [key]: [{ fields: previousSnapshot, at: Date.now() }, ...existing].slice(0, 5) };
      });
      applyFieldsToVideo(oneSet && section === "thumbnail" ? { ...fields, thumbWords: "own" } : fields);
    } catch (e) {
      if (!e.cancelled) setRegenerateErrors((errs) => ({ ...errs, [section]: errorText(e, isSupervisor) || "Regeneration failed. Try again." }));
    } finally {
      regenAbortControllerRef.current = null;
      setRegeneratingSection(null);
      setRegenerateStatus(null);
    }
  };

  const sendRefinement = () => {
    if (!refine.trim() || !liveHistory.length) return;
    const msg = refine.trim();
    setRefine("");
    run(msg, liveHistory);
  };

  // Preview a past package without touching the live one — "Back to current" undoes this.
  const [transcriptLoading, setTranscriptLoading] = useState(false);
  const loadHistoryItem = async (pkg) => {
    setViewedPkg(pkg); setError(""); setShowHome(false); setFileName("");
    setTranscriptTaskId(pkg.taskId || "");
    // a run too big for one document keeps its animations in a file: put them back
    if (pkg.bodyPath && onFetchPackageBody) onFetchPackageBody(pkg).then((full) => setViewedPkg((cur) => (cur && cur.id === pkg.id ? full : cur))).catch(() => {});
    if (!onFetchTranscript) return;
    setTranscriptLoading(true);
    const t = await onFetchTranscript(pkg.id);
    // Clears rather than leaving whatever was previously in the box —
    // an empty result here means genuinely nothing was found (either an
    // older package saved before transcripts were stored this way, or a
    // fetch error), and a stale, mismatched transcript sitting in the box
    // would be worse than an honest blank, since regenerating against the
    // wrong source text is a real correctness problem, not just a missing feature.
    setTranscript(t || "");
    setTranscriptLoading(false);
  };
  const backToCurrent = () => { setViewedPkg(null); setShowHome(false); };
  // Opens a saved run from anywhere, switching to its task first if needed.
  const openRun = (pkg) => {
    if (pkg.taskId && pkg.taskId !== taskId) { pendingOpenRef.current = pkg; setTaskId(pkg.taskId); }
    else loadHistoryItem(pkg);
  };
  // A different task means a different set of runs: a past run from the old
  // task must not stay on screen under the new task's name.
  useEffect(() => {
    const pending = pendingOpenRef.current; pendingOpenRef.current = null;
    if (pending) { loadHistoryItem(pending); return; }
    setViewedPkg(null); setShowHome(true);
  }, [taskId]); // eslint-disable-line react-hooks/exhaustive-deps

  const field = { background: "rgba(255,255,255,0.08)", borderColor: "rgba(255,255,255,0.2)", color: "#fff" };
  const fieldCls = "cs-field w-full rounded-lg border px-3 py-2 text-sm";


  // ---- pieces both layouts use, each written once ------------------------
  const allAnchorScriptsText = () => videos
    .filter((v) => v.anchorScript)
    .map((v, i) => {
      const a = v.anchorScript;
      return `VIDEO ${i + 1} — ${v.segmentLabel || `Video ${i + 1}`}\n\nINTRO\n${a.intro}\n\nMID-CLIP COMMENTARY\n${a.midCommentary}\n\nPOST-CLIP VALUE\n${a.postClip}`;
    })
    .join("\n\n\n");

  const styleEl = (
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
        @keyframes cs-rise { from { opacity: 0; transform: translateY(10px) scale(.98) } to { opacity: 1; transform: none } }
        @keyframes cs-pulse { 0%,100% { opacity: .35 } 50% { opacity: 1 } }
        @keyframes cs-sweep { 0% { transform: translateX(-100%) } 100% { transform: translateX(300%) } }
        @keyframes cs-status-in { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
        @keyframes cs-pulse-ring { 0% { transform: scale(.85); opacity: .9 } 70% { transform: scale(1.35); opacity: 0 } 100% { opacity: 0 } }
        @keyframes cs-spin { to { transform: rotate(360deg) } }
        @keyframes cs-pool-drift { 0%,100% { transform: translate(0,0) scale(1) } 50% { transform: translate(2%,-3%) scale(1.05) } }
        @keyframes checkDraw { from { stroke-dashoffset: 32 } to { stroke-dashoffset: 0 } }
        /* Apple's own sheet-presentation curve (reverse-engineered from UIKit) for
           things that open or settle into place, and a slight-overshoot "spring"
           curve for anything meant to feel pressed or toggled — this is what
           actually reads as "iOS" rather than a generic ease. */
        .cs-rise { animation: cs-rise .5s cubic-bezier(.32,.72,0,1) both; }
        .cs-spring { transition: transform .35s cubic-bezier(.34,1.56,.64,1), background .2s cubic-bezier(.32,.72,0,1), border-color .2s cubic-bezier(.32,.72,0,1); }
        .cs-pulse { animation: cs-pulse 1.4s ease-in-out infinite; }
        .cs-sweep { animation: cs-sweep 1.6s ease-in-out infinite; }
        .cs-status-icon-in { animation: cs-status-in .4s cubic-bezier(.32,.72,0,1) both; }
        .cs-status-text-in { animation: cs-status-in .4s cubic-bezier(.32,.72,0,1) both .05s; }
        .cs-pulse-ring { animation: cs-pulse-ring 1.8s cubic-bezier(.2,.7,.3,1) infinite; }
        .cs-spin { animation: cs-spin .8s linear infinite; }
        .cs-field { transition: border-color .18s cubic-bezier(.32,.72,0,1), box-shadow .18s cubic-bezier(.32,.72,0,1), background .18s cubic-bezier(.32,.72,0,1); }
        .cs-field:focus { outline: none; border-color: rgba(255,255,255,0.5); box-shadow: 0 0 0 3px rgba(255,255,255,0.12); }
        .cs-copy { transition: color .15s cubic-bezier(.32,.72,0,1), opacity .15s ease; }
        .cs-copy:hover { color: #2DD4C4 !important; }
        .cs-brighten { transition: color .15s cubic-bezier(.32,.72,0,1); }
        .cs-brighten:hover { color: #fff !important; }
        .cs-toggle-row { transition: background .15s cubic-bezier(.32,.72,0,1); border-radius: 8px; margin-left: -8px; margin-right: -8px; padding-left: 8px; padding-right: 8px; }
        .cs-toggle-row:hover { background: rgba(255,255,255,0.06); }
        .cs-toggle-track:active { transform: scale(0.93); }
        .cs-tab { transition: background .15s cubic-bezier(.32,.72,0,1), border-color .15s cubic-bezier(.32,.72,0,1); }
        .cs-tab:hover { background: rgba(255,255,255,0.16) !important; border-color: rgba(255,255,255,0.4) !important; }
        .cs-glass-cta {
          backdrop-filter: blur(18px) saturate(160%); -webkit-backdrop-filter: blur(18px) saturate(160%);
          border-top: 0.5px solid rgba(255,255,255,0.5); color: #fff;
          transition: transform .2s cubic-bezier(.32,.72,0,1), background .2s cubic-bezier(.32,.72,0,1);
        }
        .cs-glass-cta:hover { transform: translateY(-1px); }
        .cs-glass-cta:active { transform: scale(.97) translateY(0); }
        .cs-glass-cta-violet { background: rgba(167,139,250,0.22); border: 0.5px solid rgba(167,139,250,0.5); }
        .cs-glass-cta-violet:hover { background: rgba(167,139,250,0.34) !important; }
        .cs-scroll-outer {
          border-radius: 20px; padding: 3px;
          background: rgba(255,255,255,0.03); border: 0.5px solid rgba(255,255,255,0.18);
        }
        .cs-scroll-inner {
          border-radius: 18px; padding: 12px;
          mask-image: linear-gradient(to bottom, transparent, black 20px, black calc(100% - 20px), transparent);
          -webkit-mask-image: linear-gradient(to bottom, transparent, black 20px, black calc(100% - 20px), transparent);
        }
        .cs-dropzone { transition: background .15s cubic-bezier(.32,.72,0,1), border-color .15s cubic-bezier(.32,.72,0,1); }
        .cs-dropzone:hover { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.4) !important; }

        /* The scene glass actually refracts — soft, blurred, related-hue pools,
           drifting very slowly so the whole screen feels quietly alive rather
           than static, the way Liquid Glass is meant to. */
        .cs-backdrop { position: fixed; inset: 0; z-index: 0; overflow: hidden; background: #141213; pointer-events: none; }
        .cs-pool { position: absolute; border-radius: 50%; filter: blur(60px); animation: cs-pool-drift 14s ease-in-out infinite; }

        /* One glass surface, used everywhere — sections, cards, buttons,
           inputs, modals. Real translucency plus a bright top edge, which is
           the actual visual signature of light catching a glass rim. */
        .cs-glass {
          background: rgba(15,12,10,0.46);
          border: 0.5px solid rgba(255,255,255,0.2);
          border-top: 0.5px solid rgba(255,255,255,0.4);
          backdrop-filter: blur(18px) saturate(150%);
          -webkit-backdrop-filter: blur(18px) saturate(150%);
        }
        .cs-glass-hover:hover { background: rgba(15,12,10,0.36); border-top-color: rgba(255,255,255,0.62); transform: translateY(-1px); }
        .cs-glass-btn {
          background: rgba(255,255,255,0.1); border: 0.5px solid rgba(255,255,255,0.28);
          color: rgba(255,255,255,0.85); border-radius: 100px;
        }
        .cs-glass-btn:hover { background: rgba(255,255,255,0.92); color: #26211d; }
        .cs-glass-btn:active { transform: scale(.96); }
        .cs-glass-row { transition: background .15s cubic-bezier(.32,.72,0,1), border-color .15s cubic-bezier(.32,.72,0,1); border-radius: 6px; }
        .cs-glass-row:hover { background: rgba(255,255,255,0.08); border-color: rgba(255,255,255,0.28) !important; }
        .cs-glass-row:hover .cs-copy-reveal { opacity: 0.75 !important; }

        @media (prefers-reduced-motion: reduce) { .cs-rise, .cs-pulse, .cs-sweep, .cs-status-icon-in, .cs-status-text-in, .cs-pulse-ring, .cs-spin, .cs-pool { animation: none !important; } .cs-spring, .cs-glass-hover, .cs-glass-btn { transition: none !important; } }
        /* Apple's own accessibility pattern for Liquid Glass: Reduced
           Transparency makes glass frostier and more opaque instead of
           removing the effect outright. */
        @media (prefers-reduced-transparency: reduce) { .cs-glass { background: rgba(10,8,7,0.92) !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; } }
      `}</style>
  );

  const taskSelectEl = (
            <select value={taskId} onChange={(e) => setTaskId(e.target.value)} style={field} className={`${fieldCls} mb-1.5`}>
              <option value="">Not linked to a task</option>
              {/* Same order as the Tasks screen: each person's own queue in
                  priority order, numbered as on their task cards. Done tasks
                  are for supervisors only, in their own group at the end, so
                  their Clip Studio output can still be looked back at. */}
              {pickerView.groups.map((g) => {
                const opts = g.items.map(({ task: t, rank }) => (
                  <option key={t.id} value={t.id}>
                    {g.done
                      ? `${t.title} — ${displayNameFor(t.assignedToUid, profiles)}`
                      : `${rank}. ${t.title}`}
                  </option>
                ));
                return pickerView.labelled
                  ? <optgroup key={g.key} label={g.label}>{opts}</optgroup>
                  : <React.Fragment key={g.key}>{opts}</React.Fragment>;
              })}
            </select>
  );

  const optionsEl = (
    <>
            <button onClick={() => setWantShorts((w) => !w)} disabled={busy}
              className="cs-toggle-row w-full flex items-center justify-between gap-2 mt-4 py-1.5 disabled:cursor-not-allowed">
              <span style={{ color: "rgba(255,255,255,0.6)" }} className="text-xs font-semibold">Find shorts too</span>
              <span style={{ backgroundColor: wantShorts ? COLORS.teal : "rgba(255,255,255,0.2)", opacity: busy ? 0.5 : 1 }}
                className="cs-spring cs-toggle-track relative w-9 h-5 rounded-full shrink-0">
                <span style={{ backgroundColor: "#fff", left: wantShorts ? 18 : 2 }}
                  className="cs-spring absolute top-0.5 w-4 h-4 rounded-full" />
              </span>
            </button>

            <button onClick={() => setWantMultipleVideos((w) => !w)} disabled={busy}
              className="cs-toggle-row w-full flex items-center justify-between gap-2 mt-2 py-1.5 disabled:cursor-not-allowed">
              <span style={{ color: "rgba(255,255,255,0.6)" }} className="text-xs font-semibold">Split into multiple videos if needed</span>
              <span style={{ backgroundColor: wantMultipleVideos ? COLORS.teal : "rgba(255,255,255,0.2)", opacity: busy ? 0.5 : 1 }}
                className="cs-spring cs-toggle-track relative w-9 h-5 rounded-full shrink-0">
                <span style={{ backgroundColor: "#fff", left: wantMultipleVideos ? 18 : 2 }}
                  className="cs-spring absolute top-0.5 w-4 h-4 rounded-full" />
              </span>
            </button>

            <button onClick={() => setWebSearch((w) => !w)} disabled={busy} data-testid="toggle-search"
              className="cs-toggle-row w-full flex items-center justify-between gap-2 mt-2 py-1.5 disabled:cursor-not-allowed">
              <span style={{ color: "rgba(255,255,255,0.6)" }} className="text-xs font-semibold">Look up names and titles on the web</span>
              <span style={{ backgroundColor: !noSearch ? COLORS.teal : "rgba(255,255,255,0.2)", opacity: busy ? 0.5 : 1 }}
                className="cs-spring cs-toggle-track relative w-9 h-5 rounded-full shrink-0">
                <span style={{ backgroundColor: "#fff", left: !noSearch ? 18 : 2 }}
                  className="cs-spring absolute top-0.5 w-4 h-4 rounded-full" />
              </span>
            </button>
            <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[11px] leading-relaxed mt-0.5 mb-1" data-testid="search-note">
              {!webSearch && scriptsOn
                ? "A script is switched on, and scripts need the web for context — so searching stays on for this run."
                : noSearch
                ? "Off: faster and cheaper, but nobody is checked — not even members of Congress. It uses the names below and what it already knows, and lists anything it couldn't confirm under Caution."
                : "On: it always checks members of Congress, and anyone else not listed below. Witnesses, nominees and others you list are not searched for."}
            </p>
            <p style={{ color: "rgba(255,255,255,0.5)" }} className="font-mono text-[10px] tracking-[0.15em] uppercase mt-2 mb-1">Names you've confirmed (optional)</p>
            <textarea value={verifiedPeople} onChange={(e) => changeVerifiedPeople(e.target.value)} disabled={busy} rows={3} data-testid="verified-people"
              placeholder={"One per line, exactly as it should appear:\nMark Kelly | U.S. Senator (D-AZ)\nJustin Schwab | Assistant Administrator Nominee, EPA"}
              style={{ backgroundColor: "rgba(255,255,255,0.06)", borderColor: "rgba(255,255,255,0.16)", color: "#fff" }}
              className="w-full rounded-lg border px-3 py-2 text-xs leading-relaxed outline-none" />

            <button onClick={() => setWantAnchorScript((w) => !w)} disabled={busy}
              className="cs-toggle-row w-full flex items-center justify-between gap-2 mt-2 py-1.5 disabled:cursor-not-allowed">
              <span style={{ color: "rgba(255,255,255,0.6)" }} className="text-xs font-semibold">Anchor script (intro, commentary, post-clip value)</span>
              <span style={{ backgroundColor: wantAnchorScript ? COLORS.teal : "rgba(255,255,255,0.2)", opacity: busy ? 0.5 : 1 }}
                className="cs-spring cs-toggle-track relative w-9 h-5 rounded-full shrink-0">
                <span style={{ backgroundColor: "#fff", left: wantAnchorScript ? 18 : 2 }}
                  className="cs-spring absolute top-0.5 w-4 h-4 rounded-full" />
              </span>
            </button>

            {wantAnchorScript && (
              <div className="cs-rise flex flex-col gap-3 mt-1 mb-1">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <Label>Post-clip length</Label>
                    <span style={{ color: COLORS.teal }} className="font-mono text-xs">{anchorScriptWordTarget} words</span>
                  </div>
                  <input type="range" min={50} max={300} step={10} value={anchorScriptWordTarget} disabled={busy}
                    onChange={(e) => setAnchorScriptWordTarget(Number(e.target.value))}
                    className="w-full accent-current" style={{ color: COLORS.teal }} />
                </div>
                <div>
                  <Label>Anchor script — extra instructions (optional)</Label>
                  <textarea value={anchorScriptCustomInstructions} disabled={busy}
                    onChange={(e) => setAnchorScriptCustomInstructions(e.target.value)}
                    placeholder="e.g. always mention the final vote count in the post-clip value"
                    rows={2} style={field} className={fieldCls} />
                  <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[11px] mt-1 leading-relaxed">
                    Added on top of the built-in anchor script rules — accuracy and sourcing requirements still apply.
                  </p>
                </div>
              </div>
            )}

            <button onClick={() => setWantInterviewScript((w) => !w)} disabled={busy}
              className="cs-toggle-row w-full flex items-center justify-between gap-2 mt-2 py-1.5 disabled:cursor-not-allowed">
              <span style={{ color: "rgba(255,255,255,0.6)" }} className="text-xs font-semibold">Interview script (replace the interviewer's questions)</span>
              <span style={{ backgroundColor: wantInterviewScript ? COLORS.teal : "rgba(255,255,255,0.2)", opacity: busy ? 0.5 : 1 }}
                className="cs-spring cs-toggle-track relative w-9 h-5 rounded-full shrink-0">
                <span style={{ backgroundColor: "#fff", left: wantInterviewScript ? 18 : 2 }}
                  className="cs-spring absolute top-0.5 w-4 h-4 rounded-full" />
              </span>
            </button>
            {wantInterviewScript && (
              <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[11px] leading-relaxed mt-0.5 mb-1">
                For repurposed interview footage — the original interviewer's questions get replaced with this channel's own segues and commentary. The guest's own answers are left completely untouched.
              </p>
            )}

            <button onClick={() => setWantReactionScript((w) => !w)} disabled={busy}
              className="cs-toggle-row w-full flex items-center justify-between gap-2 mt-2 py-1.5 disabled:cursor-not-allowed">
              <span style={{ color: "rgba(255,255,255,0.6)" }} className="text-xs font-semibold">Reaction script (continuous narration, react to clips)</span>
              <span style={{ backgroundColor: wantReactionScript ? COLORS.teal : "rgba(255,255,255,0.2)", opacity: busy ? 0.5 : 1 }}
                className="cs-spring cs-toggle-track relative w-9 h-5 rounded-full shrink-0">
                <span style={{ backgroundColor: "#fff", left: wantReactionScript ? 18 : 2 }}
                  className="cs-spring absolute top-0.5 w-4 h-4 rounded-full" />
              </span>
            </button>
            {wantReactionScript && (
              <>
                <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[11px] leading-relaxed mt-0.5 mb-1">
                  For footage like Inside Edition where the anchor narrates continuously and only reacts, silently, during clips of someone else speaking — the narration is fully rewritten, reaction cues give the anchor a verbatim reference for what's said in each clip, and names/facts get web-searched and corrected before airing.
                </p>
                <button onClick={() => setReactionScriptWantOutro((w) => !w)} disabled={busy}
                  className="cs-toggle-row w-full flex items-center justify-between gap-2 py-1.5 disabled:cursor-not-allowed">
                  <span style={{ color: "rgba(255,255,255,0.5)" }} className="text-[11px] font-semibold">Scripted outro line (default is graphic only)</span>
                  <span style={{ backgroundColor: reactionScriptWantOutro ? COLORS.teal : "rgba(255,255,255,0.2)", opacity: busy ? 0.5 : 1 }}
                    className="cs-spring cs-toggle-track relative w-8 h-4.5 rounded-full shrink-0">
                    <span style={{ backgroundColor: "#fff", left: reactionScriptWantOutro ? 16 : 2 }}
                      className="cs-spring absolute top-0.5 w-3.5 h-3.5 rounded-full" />
                  </span>
                </button>
              </>
            )}
    </>
  );

  const historyListEl = (
              <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto">
                {taskPackages.map((pkg) => {
                  // Backward compatible with packages saved before videos
                  // existed as a wrapper — those are just the flat shape.
                  const pkgVideos = pkg.videos && pkg.videos.length ? pkg.videos : [pkg];
                  const first = pkgVideos[0] || {};
                  const totalShorts = pkgVideos.reduce((n, v) => n + (v.shorts || []).length, 0);
                  return (
                    <button key={pkg.id} onClick={() => loadHistoryItem(pkg)}
                      style={{ background: "rgba(255,255,255,0.06)", border: "0.5px solid rgba(255,255,255,0.14)" }}
                      className="cs-spring cs-glass-row px-3 py-2 text-left">
                      <p style={{ color: "#fff" }} className="text-xs truncate">
                        {first.titleDescriptive || first.titleQuote || "Untitled package"}
                        {pkgVideos.length > 1 ? ` (+${pkgVideos.length - 1} more video${pkgVideos.length > 2 ? "s" : ""})` : ""}
                      </p>
                      <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] mt-0.5">
                        {formatWhen(pkg.createdAt)} · {totalShorts} short{totalShorts === 1 ? "" : "s"}{pkg.stats && pkg.stats.durationMs ? ` · took ${formatDuration(pkg.stats.durationMs / 1000)}` : ""}
                      </p>
                    </button>
                  );
                })}
              </div>
  );

  const outputEl = (
    <>
          {error && (
            <div className="cs-glass rounded-xl px-4 py-3" style={{ borderColor: "rgba(226,75,74,0.4)" }}>
              <p style={{ color: "#F09595" }} className="text-sm whitespace-pre-line">{error}</p>
            </div>
          )}

          {!result && !busy && !error && !ws && (
            <div className="cs-glass rounded-2xl p-10 text-center cs-rise">
              <div className="flex justify-center gap-1.5 mb-5" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <span key={i} style={{
                    width: i === 1 ? 34 : 20, height: 4, borderRadius: 9999,
                    backgroundColor: i === 1 ? COLORS.teal : "rgba(255,255,255,0.2)",
                  }} />
                ))}
              </div>
              <p style={{ color: "rgba(255,255,255,0.6)" }} className="text-sm font-semibold">The package appears here</p>
              <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-xs mt-2 leading-relaxed max-w-xs mx-auto">
                Title, description, tags, thumbnail direction, lower thirds, ad suitability and shorts.
              </p>
            </div>
          )}

          {busy && !ws && (
            <div className="cs-glass rounded-2xl p-8 cs-rise">
              <div className="relative h-1 rounded-full overflow-hidden mb-6" style={{ background: "rgba(255,255,255,0.14)" }}>
                <div className="cs-sweep absolute inset-y-0 w-1/3 rounded-full" style={{ backgroundColor: COLORS.teal }} />
              </div>
              <div className="flex flex-col items-center text-center gap-3 py-2">
                <div key={currentStatus ? currentStatus.icon : "idle"} className="cs-status-icon-in relative flex items-center justify-center"
                  style={{ width: 44, height: 44 }}>
                  <span className="cs-pulse-ring absolute inset-0 rounded-full" style={{ backgroundColor: COLORS.tealSoft }} />
                  <StatusIcon kind={currentStatus ? currentStatus.icon : "read"} />
                </div>
                <p key={currentStatus ? currentStatus.text : "reading"} style={{ color: "#fff" }}
                  className="cs-status-text-in text-sm font-medium max-w-md leading-relaxed">
                  {currentStatus ? currentStatus.text : "Reading the transcript…"}
                </p>
                {sourcesChecked > 0 && (
                  <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] tracking-[0.1em] uppercase">
                    {sourcesChecked} source{sourcesChecked === 1 ? "" : "s"} checked
                  </p>
                )}
                {/* Deliberately outside the crossfading block above — ticks
                    every second on its own, so there's always something
                    visibly moving even in a stretch where the status text
                    genuinely has nothing new to say yet. */}
                <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] tabular-nums">
                  {Math.floor(elapsedSeconds / 60)}:{String(elapsedSeconds % 60).padStart(2, "0")}
                </p>
                <button onClick={() => abortControllerRef.current && abortControllerRef.current.abort()}
                  style={{ color: "rgba(255,255,255,0.6)" }}
                  className="cs-glass cs-glass-hover cs-spring rounded-full px-4 py-1.5 text-xs font-semibold mt-1">
                  Cancel
                </button>
              </div>
            </div>
          )}

          {saveStatus === "failed" && (
            <div className="cs-glass rounded-xl px-3 py-2.5 flex items-center justify-between gap-3 flex-wrap" style={{ borderColor: "rgba(242,120,75,0.4)" }}>
              <p style={{ color: COLORS.orange }} className="text-xs">
                Couldn't save this to your workspace yet{getSaveError && getSaveError() ? ` (${getSaveError()})` : ""}. Your generated package is still shown below and kept in this browser, so Retry save, or come back to this task later to save it.
              </p>
              <button onClick={() => {
                if (!onSavePackage || !liveResult) return;
                setSaveStatus("saving");
                onSavePackage(taskId || null, liveResult)
                  .then((savedId) => {
                    setSaveStatus(savedId ? "saved" : "failed");
                    if (savedId) { setSavedPkgId(savedId); dropBackup(runBackupRef.current); }
                    if (savedId && onSaveTranscript) onSaveTranscript(savedId, transcript);
                  })
                  .catch(() => setSaveStatus("failed"));
              }} style={{ color: COLORS.orange }} className="cs-glass-btn cs-spring rounded-lg px-3 py-1.5 text-xs font-semibold shrink-0">
                Retry save
              </button>
            </div>
          )}
          {result && !busy && (
            <>
              {viewingHistory && !ws && (
                <div className="cs-glass rounded-xl px-3 py-2 flex items-center justify-between gap-3 flex-wrap">
                  <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[11px]">
                    Viewing a past package{liveResult ? " — this isn't your current one." : "."}
                  </p>
                  {liveResult ? (
                    <button onClick={backToCurrent} style={{ color: COLORS.teal }} className="cs-brighten font-mono text-[11px] font-semibold shrink-0">
                      Back to current
                    </button>
                  ) : (
                    <span style={{ color: "rgba(255,255,255,0.4)" }} className="text-[11px] shrink-0">Generate a new one to make changes.</span>
                  )}
                </div>
              )}

              {result.kind === "voiceover" && result.voiceover && (
                <FilesAbout.Provider value={aboutFiles}><VoiceoverPanel ideas={{ more: () => handleRegenerate("thumbnail"), busy: regeneratingSection === "thumbnail", error: regenerateErrors.thumbnail || "" }} onUsePackage={isVoTask ? usePackage : null} sharedFilesId={taskId ? `hill:${taskId}` : null} sourceName={sourceOutlet} result={result} transcript={transcript} title={(taskContext && taskContext.title) || ""} clipAnalysis={!!(taskContext && taskContext.voFormat === "clipAnalysis")} format={taskContext && taskContext.outputType === "segment" ? "segment" : taskContext && taskContext.sourceKind === "article" ? "article" : ""}
                  packageId={viewedPkg ? viewedPkg.id : savedPkgId}
                  serverPkg={(clipPackages || []).find((p) => p.id === (viewedPkg ? viewedPkg.id : savedPkgId)) || viewedPkg || null}
                  aiConfig={aiConfig} aiConfigReady={aiConfigReady} isSupervisor={isSupervisor} onUpdatePackage={onUpdatePackage} onUploadAudio={onUploadVoAudio} onUploadAsset={onUploadAsset}
                  onDesign={keys.anthropic ? (g, opts) => import("../lib/bespoke/designer").then(({ designCustom }) => designCustom(g, { ...opts, transcript, outlet: (selectedTask && selectedTask.event && selectedTask.event.organization) || "", apiKey: keys.anthropic, ...(() => { const p = voPlanFor(keys.voMode); return { model: p.design, lean: p.lean, free: keys.designFree }; })() })) : null} /></FilesAbout.Provider>
              )}
              {!ws && (
                <div className="cs-glass rounded-lg px-3 py-2 cs-rise" style={{ borderColor: "rgba(242,120,75,0.4)" }}>
                  <p style={{ color: COLORS.orange }} className="text-[11px] leading-relaxed">
                    Check every name, title and figure against the footage before publishing.
                  </p>
                </div>
              )}

              {stats && !ws && (
                <div className="flex items-center gap-x-3 gap-y-1 flex-wrap cs-rise" data-testid="gen-stats">
                  <span style={{ color: "rgba(255,255,255,0.7)" }} className="font-mono text-[11px]" data-testid="gen-took">
                    Took {formatDuration(stats.durationMs / 1000)}
                  </span>
                  {isSupervisor && stats.usage && (
                    <span style={{ color: "rgba(255,255,255,0.45)" }} className="font-mono text-[10px]" data-testid="gen-usage"
                      title="Estimated from list prices. Only admins see this.">
                      {cost ? `≈ $${cost.usd < 0.1 ? cost.usd.toFixed(3) : cost.usd.toFixed(2)} · ` : ""}{stats.cost && stats.cost.calls ? `${stats.cost.calls} calls · ` : ""}{(shownUsage.input + shownUsage.cacheWrite + shownUsage.cacheRead).toLocaleString("en-US")} tokens in · {shownUsage.output.toLocaleString("en-US")} out · {shownUsage.searches} search{shownUsage.searches === 1 ? "" : "es"}
                    </span>
                  )}
                  <button onClick={downloadReport} style={{ color: COLORS.teal }} className="font-mono text-[10px] underline underline-offset-2" data-testid="gen-report">
                    Download activity report
                  </button>
                </div>
              )}

              {result.caution && !ws ? (
                <div className="flex items-center gap-2 cs-rise">
                  <span style={{ color: COLORS.orange }} className="font-mono text-[10px] tracking-[0.15em] uppercase">Caution</span>
                  <InfoNote accent={COLORS.orange}>{result.caution}</InfoNote>
                </div>
              ) : null}

              {activeVideo.clipType && !ws && (
                <div className="flex items-center gap-2 flex-wrap">
                  <span style={{ backgroundColor: COLORS.tealSoft, color: COLORS.teal }} className="font-mono text-[10px] rounded-full px-2.5 py-1">
                    {activeVideo.clipType}
                  </span>
                  {result.searchCount > 0 && (
                    <span style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px]">
                      {result.searchCount} search{result.searchCount === 1 ? "" : "es"} run
                    </span>
                  )}
                  {result.cacheInfo && result.cacheInfo.cacheRead > 0 && (
                    <span style={{ color: COLORS.violet }} className="font-mono text-[10px]" title="This request reused the cached system prompt instead of paying full price for it again.">
                      ⚡ cache hit — {result.cacheInfo.cacheRead.toLocaleString()} tokens reused
                    </span>
                  )}
                  {result.cacheInfo && result.cacheInfo.cacheRead === 0 && result.cacheInfo.cacheWritten > 0 && (
                    <span style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px]" title="First request in a while — cache created, next one within ~1h will reuse it.">
                      cache written — ready for next time
                    </span>
                  )}
                </div>
              )}

              {videos.length > 1 && !ws && (
                <div className="cs-glass rounded-xl p-3 cs-rise" style={{ borderColor: "rgba(167,139,250,0.4)" }}>
                  <p style={{ color: COLORS.violet }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-2 flex items-center gap-2">
                    This transcript covers {videos.length} separate videos
                    {result.splitReasoning && <InfoNote accent={COLORS.violet}>{result.splitReasoning}</InfoNote>}
                  </p>
                  <div className="flex gap-1.5 flex-wrap">
                    {videos.map((v, i) => (
                      <button key={i} onClick={() => setSelectedVideoIndex(i)}
                        style={{
                          backgroundColor: i === selectedVideoIndex ? COLORS.violet : "rgba(255,255,255,0.08)",
                          color: i === selectedVideoIndex ? "#fff" : "rgba(255,255,255,0.7)",
                          borderColor: i === selectedVideoIndex ? COLORS.violet : "rgba(255,255,255,0.2)",
                        }}
                        className={`cs-spring rounded-lg border px-3 py-1.5 text-xs font-semibold ${i === selectedVideoIndex ? "" : "cs-tab"}`}>
                        {i + 1}. {v.segmentLabel || `Video ${i + 1}`}
                      </button>
                    ))}
                  </div>
                  {videos.some((v) => v.anchorScript) && (
                    <div className="mt-2">
                      <CopyAllButton label="Copy all anchor scripts" getText={allAnchorScriptsText} />
                    </div>
                  )}
                  {(activeVideo.segmentStartsWith || activeVideo.segmentEndsWith) && (
                    <div className="mt-2">
                      <CopyBlock label="In-point — search this" value={activeVideo.segmentStartsWith} />
                      <CopyBlock label="Out-point — search this" value={activeVideo.segmentEndsWith} />
                    </div>
                  )}
                </div>
              )}

              {(hillDesk || (result && result.kind === "hill")) && activeVideo && (() => {
                const newsRes = !!(result && result.desk === "news");
                const nw = activeVideo.newsworthy || {};
                const { key, pkgId, server, aId, aPkg } = analysisFor(activeVideo);
                if (server && server.bodyPath && !bodies[server.id] && onFetchPackageBody && !bodyAsked.current.has(server.id)) bodyAsked.current.add(server.id), onFetchPackageBody(server).then((full) => setBodies((b) => ({ ...b, [server.id]: full }))).catch(() => {});
                const prog = hillProg && hillProg.key === key ? hillProg : null;
                const err = hillErr[key];
                return (
                  <div className="flex flex-col gap-3" data-testid="moment-video">
                    {result.switchedFrom === "news" && (
                      <div className="cs-glass rounded-xl p-3" style={{ borderColor: "rgba(53,214,196,0.45)" }} data-testid="desk-switched">
                        <p style={{ color: COLORS.teal }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-1">Moved from News Desk to Hill Desk</p>
                        <p style={{ color: "rgba(255,255,255,0.78)" }} className="text-xs leading-relaxed">{(String(result.splitReasoning || "").split(". ")[0].replace(/^Moved to Hill Desk:\s*/, "").replace(/\.?\s*$/, ".") )} So it's made the Hill Desk way: the best moments in full, with a short analysis around each. The task is now a Hill Desk task.</p>
                      </div>
                    )}
                    {(nw.why || nw.angle) && (
                      <div className="cs-glass rounded-xl p-3 cs-rise" style={{ borderColor: "rgba(255,90,38,0.45)" }}>
                        <p style={{ color: "#FF5A26" }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-1.5">Why this moment is news{Number.isFinite(Number(nw.strength)) && nw.strength ? ` · strength ${nw.strength}/10` : ""}</p>
                        {nw.why && <p style={{ color: "rgba(255,255,255,0.82)" }} className="text-xs leading-relaxed mb-1">{nw.why}</p>}
                        {nw.angle && <p style={{ color: "rgba(255,255,255,0.55)" }} className="text-xs leading-relaxed"><span style={{ color: "rgba(255,255,255,0.4)" }}>Analysis angle: </span>{nw.angle}</p>}
                      </div>
                    )}
                    {prog ? (
                      <div className="flex flex-col gap-3" data-testid="moment-video-progress">
                        <div className="cs-glass rounded-xl p-3 flex items-center gap-3" style={{ borderColor: "rgba(255,90,38,0.45)" }}>
                          <span className="cs-spin" style={{ width: 12, height: 12, borderRadius: 6, border: "2px solid #FF5A26", borderTopColor: "transparent", display: "inline-block" }} />
                          <p style={{ color: "rgba(255,255,255,0.85)" }} className="text-xs flex-1">Making {prog.n > 1 ? `video ${prog.i + 1} of ${prog.n}` : "the video"}: the packaging, {newsRes ? "the remake script" : "the analysis script"}, then the animations. It appears here when it's done.</p>
                          <button onClick={() => hillAbortRef.current && hillAbortRef.current.abort()} className="rounded-lg px-3 py-1 text-xs font-semibold" style={{ border: `1px solid ${COLORS.danger}`, color: "#fff" }}>Cancel</button>
                        </div>
                        <VoProgress stages={hillVo.stages} anims={hillVo.anims} thought={hillVo.thought} preview={hillVo.preview} searches={hillVo.searches} steps={[]} shape={hillVo.shape || {}} elapsedMs={Date.now() - (prog.t0 || Date.now())}
                          now={hillVo.anims.length && hillVo.stages.animations && hillVo.stages.animations.state === "active" ? `Drawing the animations · ${hillVo.anims.filter((x) => ["done", "warn"].includes(x.state)).length} of ${hillVo.anims.length} ready` : null} />
                      </div>
                    ) : hillProg && !aPkg ? (
                      <p style={{ color: "rgba(255,255,255,0.55)" }} className="text-xs">{newsRes ? "Waiting: the videos are made one story at a time." : "Waiting: the videos are made one moment at a time."}</p>
                    ) : null}
                    {aPkg && aPkg.voiceover && !prog && (
                      <FilesAbout.Provider value={aboutFiles}><VoiceoverPanel ideas={{ more: () => handleRegenerate("thumbnail"), busy: regeneratingSection === "thumbnail", error: regenerateErrors.thumbnail || "" }} result={aPkg} sourceName={sourceOutlet} onUsePackage={hillProg ? null : (pkgPick, all) => makeAllAnalyses(result, pkgId, key, { forcedPackage: pkgPick, packageCandidates: all })} sharedFilesId={taskId ? `hill:${taskId}` : null} transcript={aPkg.momentExcerpt || transcript} title={activeVideo.titleDescriptive || (taskContext && taskContext.title) || ""} clipAnalysis={!newsRes} format={newsRes ? "segment" : ""}
                        packageId={aId} serverPkg={(aId && (clipPackages || []).find((p) => p.id === aId)) || null}
                        aiConfig={aiConfig} aiConfigReady={aiConfigReady} isSupervisor={isSupervisor} onUpdatePackage={onUpdatePackage} onUploadAudio={onUploadVoAudio} onUploadAsset={onUploadAsset}
                        onDesign={keys.anthropic ? (g, opts) => import("../lib/bespoke/designer").then(({ designCustom }) => designCustom(g, { ...opts, transcript: aPkg.momentExcerpt || transcript, outlet: (selectedTask && selectedTask.event && selectedTask.event.organization) || "", apiKey: keys.anthropic, ...(() => { const p = voPlanFor(keys.voMode); return { model: p.design, lean: p.lean, free: keys.designFree }; })() })) : null} /></FilesAbout.Provider>
                    )}
                    {!aPkg && !prog && !busy && (
                      <div className="cs-glass rounded-xl p-3 flex flex-wrap items-center gap-3" style={{ borderColor: "rgba(255,90,38,0.45)" }}>
                        <p style={{ color: "rgba(255,255,255,0.75)" }} className="text-xs flex-1 min-w-[240px]">{err ? <span style={{ color: COLORS.danger }}>{err}</span> : newsRes ? "This story's video (the remake, with the timeline and animations) isn't made yet." : "This moment's video (the clip, then our analysis voice-over, with the timeline and animations) isn't made yet."}</p>
                        <button disabled={!!hillProg || missingKey || !transcript.trim()} onClick={() => makeAllAnalyses(result, pkgId, key)} data-testid="moment-video-make"
                          className="rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-40" style={{ background: "#FF5A26", color: "#0B0B0C", border: "1px solid #FF5A26" }}>{err ? "Try again" : "Make it here"}</button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {onCreateScriptTask && videos.some((v) => v.anchorScript) && (
                <div className="cs-glass rounded-xl p-3 cs-rise" style={{ borderColor: "rgba(167,139,250,0.4)" }}>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[10px]">
                      {selectedScriptVideoIndices.size > 0 ? `${selectedScriptVideoIndices.size} selected` : "Select anchor scripts to hand off as a task"}
                    </p>
                    {videos.filter((v) => v.anchorScript && !alreadyScriptedIntros.has(v.anchorScript.intro)).length > 1 && (
                      <button onClick={() => {
                        const allAvailable = videos
                          .map((v, i) => ({ v, i }))
                          .filter(({ v }) => v.anchorScript && !alreadyScriptedIntros.has(v.anchorScript.intro))
                          .map(({ i }) => i);
                        setSelectedScriptVideoIndices(new Set(allAvailable));
                      }} style={{ color: COLORS.violet }} className="cs-brighten font-mono text-[10px] shrink-0">
                        Select all
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5 mb-2">
                    {videos.map((v, i) => {
                      if (!v.anchorScript) return null;
                      const already = alreadyScriptedIntros.has(v.anchorScript.intro);
                      const label = v.segmentLabel || (videos.length > 1 ? `Video ${i + 1}` : (v.titleDescriptive || v.titleQuote || "This video"));
                      return (
                        <label key={i} className={`flex items-center gap-2 ${already ? "cursor-default" : "cursor-pointer"}`}>
                          <input type="checkbox" checked={already || selectedScriptVideoIndices.has(i)} disabled={already}
                            onChange={() => toggleScriptVideoSelected(i)}
                            className="accent-current" style={{ color: COLORS.violet }} />
                          <span style={{ color: already ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.7)" }} className="text-xs truncate">{label}</span>
                          {already && (
                            <span style={{ color: "rgba(255,255,255,0.35)" }} className="font-mono text-[9px] shrink-0">— already created</span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                  {selectedScriptVideoIndices.size > 0 && (
                    <button onClick={() => setScriptTaskFormOpen(true)}
                      className="cs-glass-cta cs-glass-cta-violet rounded-lg px-3 py-1.5 text-xs font-semibold">
                      Turn {selectedScriptVideoIndices.size} into a task
                    </button>
                  )}
                  {scriptTaskFormOpen && (
                    <ScriptTaskForm
                      videoCount={selectedScriptVideoIndices.size}
                      channelId={taskContext && taskContext.channelId}
                      channelName={taskContext && taskContext.channelName}
                      channels={channels} profiles={profiles}
                      onCancel={() => setScriptTaskFormOpen(false)}
                      onCreate={async (form) => {
                        const scriptsData = Array.from(selectedScriptVideoIndices).sort((a, b) => a - b).map((i) => {
                          const v = videos[i];
                          return {
                            videoTitle: v.segmentLabel || v.titleDescriptive || v.titleQuote || `Video ${i + 1}`,
                            anchorScript: v.anchorScript,
                            watchAlongText: extractWatchAlongText(transcript, v.anchorScript.midCommentaryInsertAfter),
                          };
                        });
                        await onCreateScriptTask({
                          scriptsData,
                          sourceTaskId: taskId || null,
                          channelId: taskContext && taskContext.channelId,
                          channelName: taskContext && taskContext.channelName,
                          ...form,
                        });
                        setSelectedScriptVideoIndices(new Set());
                        setScriptTaskFormOpen(false);
                      }}
                    />
                  )}
                </div>
              )}

              {videos.length === 1 && result.splitReasoning && !ws && (
                // Confirms the split question was actually considered and
                // answered "no" — without this there's no way to tell that
                // from the model never having thought about it at all.
                <div className="flex items-center gap-2 cs-rise">
                  <span style={{ color: "rgba(255,255,255,0.4)" }} className="text-[11px]">Kept as one video</span>
                  <InfoNote accent={"rgba(255,255,255,0.5)"}>{result.splitReasoning}</InfoNote>
                </div>
              )}

              {notUsed.length > 0 && !ws && (
                <div className="cs-glass rounded-xl p-3 cs-rise" data-testid="not-used">
                  <p style={{ color: "rgba(255,255,255,0.55)" }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-1">
                    Left out · {notUsed.length} part{notUsed.length === 1 ? "" : "s"}
                  </p>
                  <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[11px] leading-relaxed mb-1">
                    Everything that wasn't one of the newsworthy moments. No video was made for these. If you disagree with one, make a video from it.
                  </p>
                  {notUsed.map((n, i) => {
                    const key = n.startsWith || n.label;
                    const making = skippedBusy === key;
                    return (
                      <div key={i} style={{ borderColor: "rgba(255,255,255,0.1)" }} className="flex items-start gap-3 border-t py-2" data-testid="not-used-item">
                        <div className="flex-1 min-w-0">
                          <p style={{ color: "rgba(255,255,255,0.85)" }} className="text-xs font-semibold">
                            {n.label || `Part ${i + 1}`}
                            {n.timecode && <span style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono font-normal text-[10px] ml-2">{n.timecode}</span>}
                          </p>
                          {n.reason && <p style={{ color: "rgba(255,255,255,0.5)" }} className="text-[11px] leading-relaxed mt-0.5">{n.reason}</p>}
                          {making && <p style={{ color: COLORS.teal }} className="text-[11px] mt-1">Making a package for this part — this takes a minute or two…</p>}
                          {skippedErrors[key] && <p style={{ color: "#F09595" }} className="text-[11px] mt-1 whitespace-pre-line" data-testid="not-used-error">{skippedErrors[key]}</p>}
                        </div>
                        <button onClick={() => makeVideoFromSkipped(n)} disabled={busy || skippedBusy !== null}
                          style={{ backgroundColor: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.8)", borderColor: "rgba(255,255,255,0.2)", opacity: (busy || skippedBusy !== null) && !making ? 0.4 : 1 }}
                          className="cs-spring rounded-lg border px-3 py-1.5 text-[11px] font-semibold shrink-0" data-testid="not-used-make">
                          {making ? "Making…" : "Make a video"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {(result.kind !== "hill" || innerPkg) && (<>
              {!oneSet && <Section accent={COLORS.violet} title="Headline, nameplates & date" delay={0}
                onRegenerate={(note) => handleRegenerate("headline", note)} regenerating={regeneratingSection === "headline"} regenerateError={regenerateErrors.headline} regenerateStatus={regeneratingSection === "headline" ? regenerateStatus : null}
                  history={sectionHistory[historyKey("headline")]} onRestore={(i) => restoreVersion("headline", i)} onCancelRegenerate={() => regenAbortControllerRef.current && regenAbortControllerRef.current.abort()}>
                <CopyBlock label="Headline" value={metaVideo.lowerThirdHeadline} />
                {(metaVideo.nameplates || []).map((np, i) => <NameplateRow key={i} np={np} />)}
                <CopyBlock label="Date" value={metaVideo.eventDate} />
              </Section>}

              {metaVideo.anchorScript && (
                <Section accent={COLORS.violet} title="Anchor script" delay={35}
                  onRegenerate={(note) => handleRegenerate("anchorScript", note)} regenerating={regeneratingSection === "anchorScript"} regenerateError={regenerateErrors.anchorScript} regenerateStatus={regeneratingSection === "anchorScript" ? regenerateStatus : null}
                    history={sectionHistory[historyKey("anchorScript")]} onRestore={(i) => restoreVersion("anchorScript", i)} onCancelRegenerate={() => regenAbortControllerRef.current && regenAbortControllerRef.current.abort()}>
                  <CopyAllButton getText={() => {
                    const a = metaVideo.anchorScript;
                    const parts = [];
                    if (metaVideo.segmentStartsWith) {
                      parts.push(`INTRO — insert before: "${metaVideo.segmentStartsWith}"\n${a.intro}`);
                    } else {
                      parts.push(`INTRO\n${a.intro}`);
                    }
                    if (a.midCommentaryInsertAfter) {
                      parts.push(`MID-CLIP COMMENTARY — insert after: "${a.midCommentaryInsertAfter}"\n${a.midCommentary}`);
                    } else {
                      parts.push(`MID-CLIP COMMENTARY\n${a.midCommentary}`);
                    }
                    if (a.postClipInsertAfter) {
                      parts.push(`POST-CLIP VALUE — insert after: "${a.postClipInsertAfter}"\n${a.postClip}`);
                    } else {
                      parts.push(`POST-CLIP VALUE\n${a.postClip}`);
                    }
                    return parts.join("\n\n");
                  }} />
                  {metaVideo.segmentStartsWith ? (
                    <>
                      <CopyBlock label="Insert intro before — search this" value={metaVideo.segmentStartsWith} />
                      {!verifyVerbatim(transcript, metaVideo.segmentStartsWith) && (
                        <p style={{ color: COLORS.orange }} className="text-[11px] leading-relaxed mb-3">
                          ⚠ Not found verbatim in the transcript — this may not be an exact quote. Search manually or regenerate this section.
                        </p>
                      )}
                    </>
                  ) : (
                    <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[11px] leading-relaxed mb-3">
                      This is the only video from this transcript, so the intro plays at the very start of the footage — nothing to search for.
                    </p>
                  )}
                  <CopyBlock label="Intro" value={metaVideo.anchorScript.intro} multiline />
                  <CopyBlock label="Insert mid-commentary after — search this" value={metaVideo.anchorScript.midCommentaryInsertAfter} />
                  {metaVideo.anchorScript.midCommentaryInsertAfter && !verifyVerbatim(transcript, metaVideo.anchorScript.midCommentaryInsertAfter) && (
                    <p style={{ color: COLORS.orange }} className="text-[11px] leading-relaxed mb-3">
                      ⚠ Not found verbatim in the transcript — this may not be an exact quote. Search manually or regenerate this section.
                    </p>
                  )}
                  <CopyBlock label="Mid-clip commentary" value={metaVideo.anchorScript.midCommentary} multiline />
                  <CopyBlock label="Insert post-clip value after — search this" value={metaVideo.anchorScript.postClipInsertAfter} />
                  {metaVideo.anchorScript.postClipInsertAfter && !verifyVerbatim(transcript, metaVideo.anchorScript.postClipInsertAfter) && (
                    <p style={{ color: COLORS.orange }} className="text-[11px] leading-relaxed mb-3">
                      ⚠ Not found verbatim in the transcript — this may not be an exact quote. Search manually or regenerate this section.
                    </p>
                  )}
                  <CopyBlock label="Post-clip value" value={metaVideo.anchorScript.postClip} multiline />
                </Section>
              )}

              {metaVideo.interviewScript && metaVideo.interviewScript.replacements && metaVideo.interviewScript.replacements.length > 0 && (
                <Section accent={COLORS.violet} title="Interview script" delay={35}
                  onRegenerate={(note) => handleRegenerate("interviewScript", note)} regenerating={regeneratingSection === "interviewScript"} regenerateError={regenerateErrors.interviewScript} regenerateStatus={regeneratingSection === "interviewScript" ? regenerateStatus : null}
                    history={sectionHistory[historyKey("interviewScript")]} onRestore={(i) => restoreVersion("interviewScript", i)} onCancelRegenerate={() => regenAbortControllerRef.current && regenAbortControllerRef.current.abort()}>
                  <CopyAllButton label="Copy all replacements" getText={() => {
                    const parts = metaVideo.interviewScript.replacements
                      .map((q, i) => `CUT ${i + 1} — replaces: "${q.cutStartsWith}" … "${q.cutEndsWith}"\n${q.replacement}`);
                    if (metaVideo.interviewScript.outro) parts.push(`OUTRO\n${metaVideo.interviewScript.outro}`);
                    return parts.join("\n\n");
                  }} />
                  {metaVideo.interviewScript.replacements.map((q, i) => {
                    const startOk = verifyVerbatim(transcript, q.cutStartsWith);
                    const endOk = verifyVerbatim(transcript, q.cutEndsWith);
                    return (
                      <div key={i} className={i > 0 ? "mt-4 pt-4" : ""} style={i > 0 ? { borderTop: "0.5px solid rgba(255,255,255,0.16)" } : undefined}>
                        <Label>Cut {i + 1} — replaces this…</Label>
                        <CopyBlock label="Starts with — search this" value={q.cutStartsWith} />
                        <CopyBlock label="Ends with — search this" value={q.cutEndsWith} />
                        {(!startOk || !endOk) && (
                          <p style={{ color: COLORS.orange }} className="text-[11px] leading-relaxed mb-3">
                            ⚠ Not found verbatim in the transcript — this may not be an exact quote. Search manually or regenerate this section.
                          </p>
                        )}
                        <CopyBlock label="Replacement" value={q.replacement} multiline />
                      </div>
                    );
                  })}
                  {metaVideo.interviewScript.outro && (
                    <div className="mt-4 pt-4" style={{ borderTop: "0.5px solid rgba(255,255,255,0.16)" }}>
                      <CopyBlock label="Outro" value={metaVideo.interviewScript.outro} multiline />
                    </div>
                  )}
                </Section>
              )}

              {metaVideo.reactionScript && metaVideo.reactionScript.segments && metaVideo.reactionScript.segments.length > 0 && (
                <Section accent={COLORS.violet} title="Reaction script" delay={40}
                  onRegenerate={(note) => handleRegenerate("reactionScript", note)} regenerating={regeneratingSection === "reactionScript"} regenerateError={regenerateErrors.reactionScript} regenerateStatus={regeneratingSection === "reactionScript" ? regenerateStatus : null}
                    history={sectionHistory[historyKey("reactionScript")]} onRestore={(i) => restoreVersion("reactionScript", i)} onCancelRegenerate={() => regenAbortControllerRef.current && regenAbortControllerRef.current.abort()}>
                  <CopyAllButton label="Copy all segments" getText={() => {
                    const parts = metaVideo.reactionScript.segments.map((seg, i) => {
                      if (seg.type === "narration") return `NARRATION\n${seg.text}`;
                      if (seg.hasSpeech) return `CLIP — reference only, not to be read aloud\nCut: "${seg.cutStartsWith}" … "${seg.cutEndsWith}"\n"${seg.transcript}"`;
                      return `CLIP — silent\n${seg.description}`;
                    });
                    if (metaVideo.reactionScript.outro) parts.push(`OUTRO\n${metaVideo.reactionScript.outro}`);
                    return parts.join("\n\n");
                  }} />
                  {metaVideo.reactionScript.segments.map((seg, i) => {
                    if (seg.type === "narration") {
                      return (
                        <div key={i} className={i > 0 ? "mt-4 pt-4" : ""} style={i > 0 ? { borderTop: "0.5px solid rgba(255,255,255,0.16)" } : undefined}>
                          <CopyBlock label={`Narration ${i + 1}`} value={seg.text} multiline />
                        </div>
                      );
                    }
                    if (seg.hasSpeech) {
                      const startOk = verifyVerbatim(transcript, seg.cutStartsWith);
                      const endOk = verifyVerbatim(transcript, seg.cutEndsWith);
                      return (
                        <div key={i} className={i > 0 ? "mt-4 pt-4" : ""} style={i > 0 ? { borderTop: "0.5px solid rgba(255,255,255,0.16)" } : undefined}>
                          <Label>Clip {i + 1} — someone speaking</Label>
                          <CopyBlock label="Starts with — search this" value={seg.cutStartsWith} />
                          <CopyBlock label="Ends with — search this" value={seg.cutEndsWith} />
                          {(!startOk || !endOk) && (
                            <p style={{ color: COLORS.orange }} className="text-[11px] leading-relaxed mb-3">
                              ⚠ Not found verbatim in the transcript — this may not be an exact quote. Search manually or regenerate this section.
                            </p>
                          )}
                          <p style={{ color: "rgba(255,255,255,0.35)" }} className="font-mono text-[9px] tracking-[0.1em] uppercase mb-1">Reference only — not to be read aloud</p>
                          <CopyBlock label="What's said in this clip" value={seg.transcript} multiline />
                        </div>
                      );
                    }
                    return (
                      <div key={i} className={i > 0 ? "mt-4 pt-4" : ""} style={i > 0 ? { borderTop: "0.5px solid rgba(255,255,255,0.16)" } : undefined}>
                        <Label>Clip {i + 1} — silent</Label>
                        <p style={{ color: "rgba(255,255,255,0.55)" }} className="text-sm leading-relaxed">{seg.description}</p>
                      </div>
                    );
                  })}
                  {metaVideo.reactionScript.outro && (
                    <div className="mt-4 pt-4" style={{ borderTop: "0.5px solid rgba(255,255,255,0.16)" }}>
                      <CopyBlock label="Outro" value={metaVideo.reactionScript.outro} multiline />
                    </div>
                  )}
                  {Array.isArray(metaVideo.reactionScript.corrections) && metaVideo.reactionScript.corrections.length > 0 && (
                    <div className="mt-4 pt-4" style={{ borderTop: "0.5px solid rgba(255,255,255,0.16)" }}>
                      <p style={{ color: COLORS.teal }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-2">Corrected from source transcript</p>
                      {metaVideo.reactionScript.corrections.map((c, i) => (
                        <div key={i} className="mb-2">
                          <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-xs line-through">{c.original}</p>
                          <p style={{ color: "rgba(255,255,255,0.85)" }} className="text-xs">{c.corrected}</p>
                          <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[10px] italic">{c.reason}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  {Array.isArray(metaVideo.reactionScript.unverifiedClaims) && metaVideo.reactionScript.unverifiedClaims.length > 0 && (
                    <div className="mt-4 pt-4" style={{ borderTop: "0.5px solid rgba(255,255,255,0.16)" }}>
                      <p style={{ color: COLORS.orange }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-2">Unverified — attribute to original source</p>
                      {metaVideo.reactionScript.unverifiedClaims.map((c, i) => (
                        <p key={i} style={{ color: "rgba(255,255,255,0.7)" }} className="text-xs mb-1.5">{c.claim}</p>
                      ))}
                    </div>
                  )}
                  {Array.isArray(metaVideo.reactionScript.freshnessFlags) && metaVideo.reactionScript.freshnessFlags.length > 0 && (
                    <div className="mt-4 pt-4" style={{ borderTop: "0.5px solid rgba(255,255,255,0.16)" }}>
                      <p style={{ color: COLORS.orange }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-2">Check freshness before airing</p>
                      {metaVideo.reactionScript.freshnessFlags.map((c, i) => (
                        <div key={i} className="mb-2">
                          <p style={{ color: "rgba(255,255,255,0.7)" }} className="text-xs">{c.claim}</p>
                          <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[10px] italic">{c.note}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </Section>
              )}

              {!oneSet && <Section accent={COLORS.orange} title="Thumbnail" delay={70}
                onRegenerate={(note) => handleRegenerate("thumbnail", note)} regenerating={regeneratingSection === "thumbnail"} regenerateError={regenerateErrors.thumbnail} regenerateStatus={regeneratingSection === "thumbnail" ? regenerateStatus : null}
                  history={sectionHistory[historyKey("thumbnail")]} onRestore={(i) => restoreVersion("thumbnail", i)} onCancelRegenerate={() => regenAbortControllerRef.current && regenAbortControllerRef.current.abort()}>
                <CopyBlock label="Who to feature" value={(metaVideo.thumbnailPeople || []).join(", ")} />
                {metaVideo.thumbnailVisualShort || metaVideo.thumbnailVisualMedium || metaVideo.thumbnailVisualLong ? (
                  <>
                    <ThumbnailVariant optionLabel={metaVideo.thumbWords === "own" ? "Option 1 — strongest" : "Option 1 — short quote"} textLabel={metaVideo.thumbWords === "own" ? "Text (2–4 words)" : "Text (≤30 chars)"}
                      text={metaVideo.thumbnailTextShort} visual={metaVideo.thumbnailVisualShort} searchTerms={metaVideo.thumbnailSearchTermsShort} first />
                    <ThumbnailVariant optionLabel={metaVideo.thumbWords === "own" ? "Option 2 — another hook" : "Option 2 — fuller quote"} textLabel={metaVideo.thumbWords === "own" ? "Text (≤6 words)" : "Text (≤100 chars)"}
                      text={metaVideo.thumbnailTextMedium} visual={metaVideo.thumbnailVisualMedium} searchTerms={metaVideo.thumbnailSearchTermsMedium} />
                    <ThumbnailVariant optionLabel={metaVideo.thumbWords === "own" ? "Option 3 — with one more fact" : "Option 3 — descriptive"} textLabel={metaVideo.thumbWords === "own" ? "Text (≤70 chars)" : "Text (≤70 chars)"}
                      text={metaVideo.thumbnailTextLong} visual={metaVideo.thumbnailVisualLong} searchTerms={metaVideo.thumbnailSearchTermsLong} />
                  </>
                ) : (
                  // Older, already-saved packages generated before visuals and
                  // search terms were split per text variant — falls back to
                  // showing the one shared set they actually have rather than
                  // silently dropping data that's still perfectly usable.
                  <>
                    <CopyBlock label="Text — quote (≤30 chars)" value={metaVideo.thumbnailTextShort} />
                    <CopyBlock label="Text — quote, fuller (≤100 chars)" value={metaVideo.thumbnailTextMedium} />
                    <CopyBlock label="Text — descriptive (≤70 chars)" value={metaVideo.thumbnailTextLong} />
                    <CopyBlock label="Visual direction" value={metaVideo.thumbnailVisual} multiline />
                    {Array.isArray(metaVideo.thumbnailSearchTerms) && metaVideo.thumbnailSearchTerms.length > 0 && (
                      <div className="mt-2">
                        <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-2">
                          Image search — paste into Google, use whatever comes up
                        </p>
                        {metaVideo.thumbnailSearchTerms.map((term, i) => (
                          <CopyBlock key={i} label={`Search ${i + 1}`} value={term} />
                        ))}
                      </div>
                    )}
                  </>
                )}
              </Section>}

              <Section accent={COLORS.teal} title={oneSet ? "For YouTube" : "YouTube metadata"} delay={140}
                onRegenerate={(note) => handleRegenerate("metadata", note)} regenerating={regeneratingSection === "metadata"} regenerateError={regenerateErrors.metadata} regenerateStatus={regeneratingSection === "metadata" ? regenerateStatus : null}
                  history={sectionHistory[historyKey("metadata")]} onRestore={(i) => restoreVersion("metadata", i)} onCancelRegenerate={() => regenAbortControllerRef.current && regenAbortControllerRef.current.abort()}>
                {!oneSet && <CopyBlock label="Title — quote-led" value={metaVideo.titleQuote} />}
                <CopyBlock label={oneSet ? "Title" : "Title — descriptive"} value={metaVideo.titleDescriptive || (oneSet ? metaVideo.titleQuote : "")} />
                <CopyBlock label="Description" value={metaVideo.description} multiline />
                <CopyBlock label="Tags" value={(metaVideo.tags || []).join(", ")} multiline />
              </Section>

              {metaVideo.shorts && metaVideo.shorts.length > 0 && (
                <Section accent={COLORS.violet} title={`Shorts found (${metaVideo.shorts.length})`} delay={210}
                  onRegenerate={(note) => handleRegenerate("shorts", note)} regenerating={regeneratingSection === "shorts"} regenerateError={regenerateErrors.shorts} regenerateStatus={regeneratingSection === "shorts" ? regenerateStatus : null}
                  history={sectionHistory[historyKey("shorts")]} onRestore={(i) => restoreVersion("shorts", i)} onCancelRegenerate={() => regenAbortControllerRef.current && regenAbortControllerRef.current.abort()}>
                  <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[10px] mb-3 leading-relaxed">
                    Search the opening words in your timeline to find the in-point, the closing words for the out-point.
                  </p>
                  {onCreateShortsTask && (
                    <div className="flex items-center justify-between gap-3 mb-3">
                      <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[10px]">
                        {selectedShortIndices.size > 0 ? `${selectedShortIndices.size} selected` : "Select shorts to hand off as a task"}
                      </p>
                      {selectedShortIndices.size > 0 && (
                        <button onClick={() => setShortsTaskFormOpen(true)}
                          className="cs-glass-cta cs-glass-cta-violet rounded-lg px-3 py-1.5 text-xs font-semibold">
                          Turn {selectedShortIndices.size} into a task
                        </button>
                      )}
                    </div>
                  )}
                  <div className="flex flex-col gap-3">
                    {metaVideo.shorts.map((sh, i) => (
                      <ShortCard key={i} short={sh} index={i} transcript={transcript}
                        selectable={!!onCreateShortsTask} selected={selectedShortIndices.has(i)} onToggleSelected={() => toggleShortSelected(i)} />
                    ))}
                  </div>
                  {shortsTaskFormOpen && (
                    <ShortsToTaskForm
                      shorts={Array.from(selectedShortIndices).sort((a, b) => a - b).map((i) => metaVideo.shorts[i])}
                      videoTitle={metaVideo.titleDescriptive || metaVideo.titleQuote}
                      channelId={taskContext && taskContext.channelId}
                      channelName={taskContext && taskContext.channelName}
                      sourceLink={taskContext && taskContext.links && taskContext.links[0]}
                      channels={channels} profiles={profiles}
                      onCancel={() => setShortsTaskFormOpen(false)}
                      onCreate={async (form) => {
                        await onCreateShortsTask({
                          shorts: Array.from(selectedShortIndices).sort((a, b) => a - b).map((i) => metaVideo.shorts[i]),
                          videoTitle: metaVideo.titleDescriptive || metaVideo.titleQuote,
                          sourceLink: taskContext && taskContext.links && taskContext.links[0],
                          channelId: taskContext && taskContext.channelId,
                          ...form,
                        });
                        setSelectedShortIndices(new Set());
                        setShortsTaskFormOpen(false);
                      }}
                    />
                  )}
                </Section>
              )}

              {!innerPkg && result.kind !== "voiceover" && metaVideo.shorts && metaVideo.shorts.length === 0 && (
                <Section accent={COLORS.violet} title="Shorts" delay={210}
                  onRegenerate={(note) => handleRegenerate("shorts", note)} regenerating={regeneratingSection === "shorts"} regenerateError={regenerateErrors.shorts} regenerateStatus={regeneratingSection === "shorts" ? regenerateStatus : null}
                  history={sectionHistory[historyKey("shorts")]} onRestore={(i) => restoreVersion("shorts", i)} onCancelRegenerate={() => regenAbortControllerRef.current && regenAbortControllerRef.current.abort()}>
                  <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-xs">No segment in this clip stands alone as a short.</p>
                </Section>
              )}

              {metaVideo.adSuitability && (metaVideo.adSuitability.selections || []).length > 0 && (
                <Section accent={COLORS.orange} title="Ad suitability — what to tick" delay={280}
                  onRegenerate={(note) => handleRegenerate("adSuitability", note)} regenerating={regeneratingSection === "adSuitability"} regenerateError={regenerateErrors.adSuitability} regenerateStatus={regeneratingSection === "adSuitability" ? regenerateStatus : null}
                  history={sectionHistory[historyKey("adSuitability")]} onRestore={(i) => restoreVersion("adSuitability", i)} onCancelRegenerate={() => regenAbortControllerRef.current && regenAbortControllerRef.current.abort()}>
                  {metaVideo.adSuitability.overall && (
                    <p style={{ color: "rgba(255,255,255,0.6)" }} className="text-xs mb-3 leading-relaxed">{metaVideo.adSuitability.overall}</p>
                  )}
                  {(() => {
                    const flagged = metaVideo.adSuitability.selections.filter(
                      (sel) => !/^none$/i.test((sel.answer || "").trim())
                    );
                    if (flagged.length === 0) {
                      return (
                        <p style={{ color: COLORS.teal }} className="text-xs">
                          Nothing flagged — select "None" across every category.
                        </p>
                      );
                    }
                    return (
                      <div className="flex flex-col gap-1.5">
                        {flagged.map((sel, i) => (
                          <div key={i} style={{ background: "rgba(255,255,255,0.06)", border: "0.5px solid rgba(242,120,75,0.4)" }} className="rounded-lg px-3 py-2">
                            <div className="flex items-center gap-2">
                              <p style={{ color: "#fff" }} className="text-[11px] flex-1 leading-relaxed">{sel.question}</p>
                              <span style={{ backgroundColor: COLORS.orangeSoft, color: COLORS.orange }}
                                className="font-mono text-[10px] rounded-full px-2 py-0.5 shrink-0">
                                {sel.answer}
                              </span>
                            </div>
                            {sel.reason && (
                              <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[10px] mt-1 leading-relaxed">{sel.reason}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                  {(metaVideo.adSuitability.unjudgeable || []).length > 0 && (
                    <p style={{ color: COLORS.orange }} className="text-[11px] mt-3 leading-relaxed">
                      Judge these yourself from the footage: {metaVideo.adSuitability.unjudgeable.join("; ")}
                    </p>
                  )}
                </Section>
              )}

              </>)}
              <Section accent={"rgba(255,255,255,0.4)"} title="Source" delay={350}>
                {taskContext && taskContext.event && taskContext.event.source ? (
                  <CopyBlock label="Source" value={taskContext.event.source} multiline />
                ) : taskContext && taskContext.event && taskContext.event.url ? (
                  <CopyBlock label="Source (from the event link — no separate Source set)" value={taskContext.event.url} multiline />
                ) : (
                  <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-xs italic">
                    {taskId
                      ? "This task has no Source set — add one from Tasks → Edit → Event details."
                      : "Link a task with a Source filled in to show it here."}
                  </p>
                )}
              </Section>

              {result.parseFailed && (
                <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[11px] leading-relaxed">
                  The response didn't come back in the expected shape — raw text shown above.
                </p>
              )}

              {result.truncated && !result.parseFailed && (
                <p style={{ color: COLORS.orange }} className="text-[11px] leading-relaxed">
                  This response ran out of output budget before finishing — everything shown above is real, but something near the end (likely part of the ad suitability section or a later short) may be missing. Worth regenerating to get the complete package.
                </p>
              )}
            </>
          )}

          {result && result.kind !== "hill" && !viewingHistory && liveHistory.length > 0 && (
            <div className="flex gap-2">
              <input value={refine} onChange={(e) => setRefine(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendRefinement()}
                placeholder="Ask for changes — punchier title, different thumbnail angle…"
                style={field} className={`${fieldCls} flex-1`} />
              <button onClick={sendRefinement} disabled={busy || !refine.trim()}
                style={{ backgroundColor: COLORS.teal, color: "#04211D", opacity: (busy || !refine.trim()) ? 0.4 : 1 }}
                className="rounded-xl px-4 py-2 text-sm font-bold shrink-0">
                Send
              </button>
            </div>
          )}
    </>
  );

  // ---- workspace layout ---------------------------------------------------
  // Which videos are finished. The ticks live on the saved package, so the
  // list here is whatever the server has, with this person's own just-made
  // changes laid over the top until the server copy catches up.
  const currentPkgId = viewedPkg ? viewedPkg.id : savedPkgId;
  const pkgOnServer = currentPkgId ? (clipPackages || []).find((p) => p.id === currentPkgId) : null;
  const serverDone = (pkgOnServer && pkgOnServer.doneKeys) || (viewedPkg && viewedPkg.doneKeys) || [];
  const videoKey = (v, i) => v.segmentStartsWith || `#${i}`;
  const isDone = (v, i) => { const k = videoKey(v, i); return k in localDone ? localDone[k] : serverDone.includes(k); };
  const doneKeysNow = videos.map((v, i) => (isDone(v, i) ? videoKey(v, i) : null)).filter(Boolean);
  useEffect(() => { setLocalDone({}); setDoneError(""); }, [currentPkgId]);
  const toggleDone = async (v, i) => {
    if (!currentPkgId || !onSetVideoDone) return;
    const k = videoKey(v, i); const next = !isDone(v, i);
    setLocalDone((d) => ({ ...d, [k]: next })); setDoneError("");
    const ok = await onSetVideoDone(currentPkgId, k, next);
    if (!ok) {
      setLocalDone((d) => { const { [k]: _drop, ...rest } = d; return rest; });
      setDoneError("Couldn't save that tick — check your connection and try again.");
    }
  };

  // Where each video sits in the footage, read off the transcript's own
  // timestamps. Only as fine as the transcript's blocks, hence "about".
  const videoRanges = useMemo(
    () => videos.map((v) => fmtRange(measureSpan(transcript, v.segmentStartsWith, v.segmentEndsWith).timecode)),
    [videos, transcript],
  );
  const activeRange = videoRanges[selectedVideoIndex] || null;
  // Each pane scrolls on its own. Picking another video starts its package
  // from the top, and keeps the picked row in view in the list.
  const wsMainRef = useRef(null);
  const wsNavRef = useRef(null);
  useEffect(() => {
    if (!ws) return;
    if (wsMainRef.current) wsMainRef.current.scrollTop = 0;
    const row = wsNavRef.current && wsNavRef.current.querySelector('[aria-current="true"]');
    if (row && row.scrollIntoView) row.scrollIntoView({ block: "nearest" });
  }, [ws, selectedVideoIndex, result]);
  const wordCount = transcript.trim() ? transcript.trim().split(/\s+/).length : 0;
  const optionsSummary = isVoTask ? `${isSegment ? "News Desk" : "Explainer Desk"} · ${!noSearch ? "Search" : "No search"}${taskContext && taskContext.voAngle ? " · angle set" : ""}` : [
    wantMultipleVideos ? "Split" : null, wantShorts ? "Shorts" : null, !noSearch ? "Search" : "No search",
    wantAnchorScript ? "Anchor" : null, wantInterviewScript ? "Interview" : null, wantReactionScript ? "Reaction" : null,
  ].filter(Boolean).join(" · ");
  const WS = { bg: "#0A0B0E", bar: "#121419", rail: "#0E1014", card: "#161920", line: "#262B34", text: "#F4F5F7", soft: "#C9CED8", muted: "#9BA2B0" };
  const transcriberEl = transFile ? createPortal(
    <Transcriber file={transFile} elevenKey={(aiConfig && aiConfig.elevenKey) || ""} keyterms={transKeyterms()} moreTerms={() => import("../lib/congressId").then(({ loadPeople }) => loadPeople()).then((ps) => ps.map((x) => x.name).filter(Boolean))}
      suggest={keys.anthropic ? (lines, signal) => suggestSpeakers({ lines, task: taskContext, apiKey: keys.anthropic, model: voPlanFor("lean").think, signal }) : null}
      onDone={(text, name) => doneTranscribing(text, name, transFile)} onCancel={() => setTransFile(null)} />, document.body
  ) : null;
  const sourceDialogEl = pendingSource ? <SourceDialog initial={pendingSource} adding={pendingSource.mode === "add"} onCancel={() => setPendingSource(null)} onConfirm={confirmSource} /> : null;
  const wsBtn = { minHeight: 44, padding: "0 14px", background: WS.card, color: WS.text, borderWidth: 1, borderStyle: "solid", borderColor: WS.line, borderRadius: 10, fontSize: 13, fontWeight: 600 };
  const wsLabel = { fontSize: 11, fontWeight: 600, letterSpacing: "0.12em", textTransform: "uppercase", color: WS.muted };
  const clockOf = (ms) => { const sec = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`; };
  const atHome = !busy && (showHome || !result);
  const taskById = useMemo(() => { const m = {}; (tasks || []).forEach((t) => { m[t.id] = t; }); return m; }, [tasks]);
  // Saved runs per task, and the newest few overall, for the home screen.
  const runsByTask = useMemo(() => {
    const m = {};
    (clipPackages || []).forEach((pkg) => { if (pkg.taskId && !pkg.parentPkgId) m[pkg.taskId] = (m[pkg.taskId] || 0) + 1; });
    return m;
  }, [clipPackages]);
  const recentRuns = useMemo(
    () => (clipPackages || []).filter((pkg) => pkg.taskId && !pkg.parentPkgId && taskById[pkg.taskId])
      .slice().sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 8),
    [clipPackages, taskById],
  );
  const homeRuns = taskId ? taskPackages : recentRuns;
  const transcriptMismatch = !!transcript.trim() && transcriptTaskId !== null && transcriptTaskId !== (taskId || "");
  const taskMeta = taskContext ? [
    taskContext.channelName, taskContext.country,
    taskContext.contentFormat === "short" ? "Short" : taskContext.contentFormat ? "Long-form" : null,
    taskContext.event && taskContext.event.committee ? (taskContext.event.subcommittee || taskContext.event.committee) : null,
    taskContext.event && taskContext.event.date ? taskContext.event.date : null,
    taskContext.monetised ? "Monetised" : null,
  ].filter(Boolean).join(" · ") : "";
  // The facts the selected task hands to the run, so the editor can see what
  // is already confirmed before generating.
  const taskSupplies = (() => {
    const ev = taskContext && taskContext.event;
    if (!ev) return [];
    const list = (v) => (Array.isArray(v) ? v : (v || "").split("\n")).map((x) => (x || "").trim()).filter(Boolean);
    const people = [...list(ev.witnesses), ...list(ev.spokespeople), ...list(ev.participants)];
    return [
      ["Event", ev.title],
      ["Committee", ev.subcommittee || ev.committee],
      ["Date", ev.date],
      ["Location", ev.location],
      ["People listed", people.length ? people.join("\n") : ""],
      ["Source credit", ev.source],
    ].filter(([, v]) => v && String(v).trim());
  })();
  const wsCard = { background: WS.bar, borderWidth: 1, borderStyle: "solid", borderColor: WS.line, borderRadius: 14 };
  const stepNum = (n, ok) => (
    <span style={{ width: 26, height: 26, borderRadius: 8, flex: "none", fontSize: 12, fontWeight: 700, background: ok ? COLORS.tealSoft : "#1C2028", color: ok ? COLORS.teal : WS.soft }}
      className="flex items-center justify-center">{ok ? "✓" : n}</span>
  );

  if (ws) return (
    <div className="cs-ws cs-ws-root flex flex-col w-full fade-in" data-testid="studio-workspace"
      style={{ background: WS.bg, color: WS.text, fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif' }}>
      {styleEl}
      <style>{`
        .cs-ws .cs-glass { background: ${WS.card}; border: 1px solid ${WS.line}; border-top: 1px solid ${WS.line}; backdrop-filter: none; -webkit-backdrop-filter: none; }
        .cs-ws .cs-glass-hover:hover { background: #1A1E26; transform: none; border-top-color: ${WS.line}; }
        .cs-ws .cs-rise { animation: none; }
        .cs-ws button:focus-visible, .cs-ws select:focus-visible, .cs-ws label:focus-within { outline: 2px solid ${COLORS.teal}; outline-offset: 2px; }
        .cs-ws-row:hover { background: rgba(255,255,255,0.05); }
        .cs-ws .cs-toggle-row { text-align: left; }
        .cs-ws .cs-copy { font-size: 11px; padding: 5px 9px; margin: -5px -9px 1px 0; border-radius: 6px; }
        .cs-ws .cs-copy:hover { background: rgba(45,212,196,0.12); }
        /* The screen is exactly one window tall: the two bars stay put and the
           list, the package and the options each scroll on their own. */
        .cs-ws-root { height: 100dvh; overflow: hidden; }
        .cs-ws-body { flex: 1; min-height: 0; display: flex; position: relative; }
        .cs-ws-nav { width: 340px; flex: none; overflow-y: auto; border-right: 1px solid ${WS.line}; }
        .cs-ws-main { flex: 1; min-width: 0; overflow-y: auto; }
        .cs-ws-side { width: 380px; flex: none; overflow-y: auto; border-left: 1px solid ${COLORS.teal}; }
        .cs-ws-sticky { position: sticky; top: 0; z-index: 5; background: ${WS.bg}; }
        /* Rows keep their own height when a pane is shorter than its content — the pane scrolls instead of squashing them. */
        .cs-ws-nav > *, .cs-ws-main > *, .cs-ws-main > [data-testid="ws-video-head"] > * { flex-shrink: 0; }
        .cs-ws-nav, .cs-ws-main, .cs-ws-side { scrollbar-width: thin; scrollbar-color: #3A4250 transparent; overscroll-behavior: contain; }
        /* Mid-width screens: the options slide over the package instead of squeezing it. */
        @media (max-width: 1180px) {
          .cs-ws-side { position: absolute; top: 0; right: 0; bottom: 0; max-width: 92vw; box-shadow: -18px 0 40px rgba(0,0,0,0.5); z-index: 20; }
        }
        /* Phones: one column, the page scrolls as a whole, and the list is
           capped so the package is never a long way down. */
        @media (max-width: 760px) {
          .cs-ws-root { height: auto; min-height: 100dvh; overflow: visible; }
          .cs-ws-body { display: block; }
          .cs-ws-nav { width: auto; max-height: 42vh; border-right: 0; border-bottom: 1px solid ${WS.line}; }
          .cs-ws-main { overflow: visible; }
          .cs-ws-side { position: static; width: auto; max-width: none; border-left: 0; border-top: 1px solid ${COLORS.teal}; box-shadow: none; }
          .cs-ws-sticky { position: static; }
        }
      `}</style>

      {/* bar 1: everything needed to start a run */}
      {sourceDialogEl}
      {transcriberEl}
      <header className="flex flex-wrap items-center gap-3 px-5 py-3" style={{ background: WS.bar, borderBottom: `1px solid ${WS.line}` }}>
        <button onClick={onBack} aria-label="Home" style={{ ...wsBtn, width: 44, padding: 0 }} className="flex items-center justify-center"><HomeIcon size={18} color="#fff" /></button>
        <button onClick={() => setShowHome(true)} disabled={busy} data-testid="ws-home-link" title="Studio home"
          className="text-lg font-bold" style={{ letterSpacing: "-0.01em", color: WS.text }}>Clip Studio</button>
        {taskContext && taskContext.sourceThumbnail && (
          // the source video's thumbnail: a reference for the titles and thumbnail Clip Studio writes
          <a href={(taskContext.links && taskContext.links[0] && taskContext.links[0].url) || undefined} target="_blank" rel="noreferrer" title="The source video's thumbnail. Clip Studio looks at it when it writes the thumbnail." data-testid="ws-source-thumb">
            <img src={taskContext.sourceThumbnail} alt="Source thumbnail" className="h-11 aspect-video object-cover rounded-md" style={{ border: `1px solid ${WS.line}` }} />
          </a>
        )}
        <div className="flex-1" style={{ minWidth: 240 }}>{taskSelectEl}</div>
        <label style={{ ...wsBtn, color: COLORS.teal, borderStyle: transcript ? "solid" : "dashed", borderColor: transcript ? WS.line : COLORS.teal, opacity: busy ? 0.5 : 1 }}
          className="flex items-center cursor-pointer" title={fileName || undefined}>
          <input type="file" accept=".txt,.srt,.vtt,text/plain,video/*,audio/*" className="hidden" disabled={busy} data-testid="ws-file"
            onChange={(e) => loadFile(e.target.files && e.target.files[0])} />
          {transcript ? `${isArticle ? "Article" : "Transcript"} · ${wordCount.toLocaleString("en-US")} words` : isArticle ? "Upload article" : "Upload transcript"}
        </label>
        <button onClick={() => setOptionsOpen((o) => !o)} aria-expanded={optionsOpen} data-testid="ws-options"
          style={{ ...wsBtn, ...(optionsOpen ? { color: COLORS.teal, borderColor: COLORS.teal, background: COLORS.tealSoft } : {}) }}>
          Options <span style={{ color: WS.muted, fontWeight: 500, fontSize: 11, marginLeft: 6 }}>{optionsSummary}</span>
        </button>
        {!busy && morphToggle}
        {!busy && customToggle}
        {busy ? (
          <button onClick={() => abortControllerRef.current && abortControllerRef.current.abort()} data-testid="ws-cancel"
            style={{ ...wsBtn, borderColor: COLORS.danger, fontWeight: 700 }}>Cancel</button>
        ) : (
          <button onClick={() => { setOptionsOpen(false); generate(); }} disabled={!transcript.trim() || missingKey || !!hillProg} data-testid="ws-generate"
            style={{ ...wsBtn, background: COLORS.teal, color: "#04211D", borderColor: COLORS.teal, fontWeight: 700, padding: "0 20px", opacity: (!transcript.trim() || missingKey) ? 0.4 : 1 }}
            className="disabled:cursor-not-allowed">
            {liveResult ? "Generate again" : isSegment ? "Generate news segment" : isVoTask ? "Generate explainer video" : hillDesk ? (wantMultipleVideos ? "Generate videos" : "Generate video") : "Generate package"}
          </button>
        )}
      </header>

      {showMissingKey && (
        <p style={{ color: COLORS.orange, borderBottom: `1px solid ${WS.line}` }} className="text-sm px-5 py-2.5">No API key set — ask your admin to add one in Profile.</p>
      )}

      {/* bar 2: which run this is, and what it did */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-2.5 text-xs" style={{ color: WS.muted, borderBottom: `1px solid ${WS.line}` }} data-testid="ws-runbar">
        {busy ? (
          <>
            <span style={{ color: WS.text, fontWeight: 600 }} className="tabular-nums">Working · {clockOf(elapsedSeconds * 1000)}</span>
            {sourcesChecked > 0 && <span>{sourcesChecked} source{sourcesChecked === 1 ? "" : "s"} checked</span>}
            <span className="ml-auto">Keep this screen open until it finishes.</span>
          </>
        ) : atHome ? (
          <>
            <span style={{ color: WS.text, fontWeight: 600 }}>Studio home</span>
            <span>{taskId ? (isArticle ? "Add the article, then generate." : "Add the transcript, then generate.") : "Pick a task, add its transcript, generate."}</span>
            {result && (
              <button onClick={() => setShowHome(false)} data-testid="ws-back-to-run"
                style={{ minHeight: 32, padding: "0 12px", marginLeft: "auto", background: COLORS.violetSoft, color: WS.text, border: `1px solid ${COLORS.violet}`, borderRadius: 8, fontSize: 12, fontWeight: 600 }}>
                Back to the open run →
              </button>
            )}
          </>
        ) : (
          <>
            <button onClick={() => setShowHome(true)} data-testid="ws-go-home"
              style={{ minHeight: 32, padding: "0 12px", background: WS.card, color: WS.text, border: `1px solid ${WS.line}`, borderRadius: 8, fontSize: 12, fontWeight: 600 }}>
              ← Studio home
            </button>
            {taskId && taskPackages.length > 0 && (
              <select aria-label="Which run to show" data-testid="ws-run-select"
                value={viewedPkg ? viewedPkg.id : (liveResult ? "__current" : "")}
                onChange={(e) => {
                  if (e.target.value === "__current") { backToCurrent(); return; }
                  const pkg = taskPackages.find((x) => x.id === e.target.value);
                  if (pkg) loadHistoryItem(pkg);
                }}
                style={{ minHeight: 32, padding: "0 8px", background: WS.card, color: WS.text, border: `1px solid ${WS.line}`, borderRadius: 8, fontSize: 12, fontWeight: 600, maxWidth: 320 }}>
                {!liveResult && !viewedPkg && <option value="">Earlier runs for this task ({taskPackages.length})</option>}
                {liveResult && <option value="__current">This run</option>}
                {taskPackages.map((pkg) => {
                  const n = pkg.videos && pkg.videos.length ? pkg.videos.length : 1;
                  return <option key={pkg.id} value={pkg.id}>{formatWhen(pkg.createdAt)} · {n} video{n === 1 ? "" : "s"}</option>;
                })}
              </select>
            )}
            {transcriptLoading && <span>Loading that run's transcript…</span>}
            {result && !result.parseFailed ? (
              <>
                <span style={{ color: WS.text, fontWeight: 600 }} className="flex items-center gap-2" data-testid="ws-summary">
                  {videos.length} video{videos.length === 1 ? "" : "s"}{notUsed.length ? ` · ${notUsed.length} part${notUsed.length === 1 ? "" : "s"} left out` : ""}
                  {result.splitReasoning && <InfoNote accent={COLORS.violet}>{result.splitReasoning}</InfoNote>}
                </span>
                {stats && result.kind === "hill" ? (() => {
                  const made = videos.map((v) => analysisFor(v).aPkg).filter(Boolean);
                  const usd = (stats.cost && stats.cost.usd ? stats.cost.usd : 0) + made.reduce((t, p) => t + ((p.stats && p.stats.cost && p.stats.cost.usd) || 0), 0);
                  return <span data-testid="gen-took">{made.length} of {videos.length} video{videos.length === 1 ? "" : "s"} made{isSupervisor && usd ? ` · ≈ $${usd < 0.1 ? usd.toFixed(3) : usd.toFixed(2)} so far` : ""}</span>;
                })() : stats && <span data-testid="gen-took">Took {formatDuration(stats.durationMs / 1000)}</span>}
                {stats && result.kind !== "hill" && isSupervisor && stats.usage && (
                  <span data-testid="gen-usage" title="Estimated from list prices. Only admins see this.">
                    {cost ? `≈ $${cost.usd < 0.1 ? cost.usd.toFixed(3) : cost.usd.toFixed(2)} · ` : ""}{stats.cost && stats.cost.calls ? `${stats.cost.calls} calls · ` : ""}{(shownUsage.input + shownUsage.cacheWrite + shownUsage.cacheRead).toLocaleString("en-US")} tokens in · {shownUsage.output.toLocaleString("en-US")} out · {shownUsage.searches} search{shownUsage.searches === 1 ? "" : "es"}
                  </span>
                )}
                {stats && (
                  <button onClick={downloadReport} style={{ color: COLORS.teal, fontWeight: 600 }} className="underline underline-offset-2" data-testid="gen-report">Download activity report</button>
                )}
                {!viewingHistory && saveStatus && (
                  <span className="ml-auto" style={{ color: saveStatus === "failed" ? COLORS.orange : saveStatus === "saved" ? "#6EE7B7" : WS.muted, fontWeight: 600 }}>
                    {saveStatus === "saved" ? "Saved" : saveStatus === "saving" ? "Saving…" : `Not saved${getSaveError && getSaveError() ? `: ${getSaveError()}` : ""}`}
                  </span>
                )}
              </>
            ) : (
              <span>This run could not be read. Generate it again.</span>
            )}
          </>
        )}
      </div>

      <div className="cs-ws-body">
        {/* the videos, in footage order */}
        <nav ref={wsNavRef} aria-label="Videos" className="cs-ws-nav flex flex-col gap-1 px-3 py-4" style={{ background: WS.rail }} data-testid="ws-nav">
          {busy ? (
            <>
              {voBusy ? (
                <>
                  <VoRail stages={voStages} anims={voAnims} searches={voSearches} shape={voShape} elapsedMs={elapsedSeconds * 1000} desk={runDesk} typicalMs={typicalRunMs} />
                </>
              ) : <p style={wsLabel} className="px-2 mb-2">{hillDesk ? "Hill Desk · splitting the session" : isSegment ? "News Desk · reading the video" : "Videos · listed as they are written"}</p>}
              {!voBusy && liveLabels.length === 0 && <p style={{ color: WS.muted }} className="text-xs px-2">None yet. It decides how to split the transcript before it writes the first one.</p>}
              {liveLabels.map((label, i) => {
                const now = i === liveLabels.length - 1;
                return (
                  <div key={i} className="flex items-start gap-2.5 px-2.5 py-2" data-testid="ws-live-video">
                    <span style={{ width: 24, height: 24, borderRadius: 7, flex: "none", background: now ? COLORS.violet : COLORS.tealSoft, color: now ? "#14101F" : COLORS.teal, fontSize: 11, fontWeight: 700 }}
                      className="flex items-center justify-center tabular-nums">{now ? i + 1 : "✓"}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-semibold leading-snug">{label || `Video ${i + 1}`}</span>
                      <span style={{ color: WS.muted }} className="block text-[11px]">{now ? "Writing now" : "Written"}</span>
                    </span>
                  </div>
                );
              })}
            </>
          ) : atHome ? (
            <div data-testid="ws-task-nav">
              <p style={wsLabel} className="px-2 mb-2">{isSupervisor ? "Tasks · in priority order" : "Your tasks · in priority order"}</p>
              {pickerView.groups.length === 0 && (loading
                ? <div className="flex flex-col gap-2 px-2" data-testid="studio-tasks-loading">{[0, 1, 2].map((i) => <div key={i} className="app-skel" style={{ height: 38 }} />)}</div>
                : <p style={{ color: WS.muted }} className="text-xs leading-relaxed px-2">No tasks assigned yet. You can still generate from a transcript without one.</p>)}
              {pickerView.groups.map((g) => (
                <div key={g.key} className="mb-2">
                  {pickerView.labelled && <p style={{ color: WS.muted }} className="text-[11px] font-semibold px-2 mt-3 mb-1">{g.label}</p>}
                  {g.items.map(({ task: t, rank }) => {
                    const on = t.id === taskId; const n = runsByTask[t.id] || 0;
                    return (
                      <button key={t.id} onClick={() => setTaskId(t.id)} aria-current={on ? "true" : undefined} data-testid="ws-task"
                        style={{ minHeight: 44, border: `1px solid ${on ? COLORS.teal : "transparent"}`, background: on ? COLORS.tealSoft : undefined, borderRadius: 10, color: WS.text }}
                        className={`flex items-start gap-2.5 w-full px-2.5 py-2 text-left ${on ? "" : "cs-ws-row"}`}>
                        <span style={{ width: 24, height: 24, borderRadius: 7, flex: "none", fontSize: 11, fontWeight: 700, background: on ? COLORS.teal : "#1C2028", color: on ? "#04211D" : WS.soft }}
                          className="flex items-center justify-center tabular-nums">{g.done ? "✓" : rank}</span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-[13px] font-semibold leading-snug">{t.title}</span>
                          <span style={{ color: n ? COLORS.teal : WS.muted }} className="block text-[11px] mt-0.5">
                            {n ? `${n} run${n === 1 ? "" : "s"} saved` : "No package yet"}{g.done ? ` · ${displayNameFor(t.assignedToUid, profiles)}` : ""}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : result && !result.parseFailed ? (
            <>
              <div className="flex items-center justify-between px-2 mb-2">
                <span style={wsLabel}>Videos · in footage order</span>
                {currentPkgId && <span style={{ color: WS.muted }} className="text-[11px]" data-testid="ws-done-count">{doneKeysNow.length} of {videos.length} done</span>}
              </div>
              {videos.map((v, i) => {
                const on = i === selectedVideoIndex; const done = isDone(v, i);
                return (
                  <button key={i} onClick={() => setSelectedVideoIndex(i)} aria-current={on ? "true" : undefined} data-testid="ws-video"
                    style={{ minHeight: 44, border: `1px solid ${on ? COLORS.violet : "transparent"}`, background: on ? COLORS.violetSoft : undefined, borderRadius: 10, color: WS.text }}
                    className={`flex items-start gap-2.5 w-full px-2.5 py-2 text-left ${on ? "" : "cs-ws-row"}`}>
                    <span style={{ width: 24, height: 24, borderRadius: 7, flex: "none", fontSize: 11, fontWeight: 700,
                      background: on ? COLORS.violet : done ? COLORS.tealSoft : "#1C2028", color: on ? "#14101F" : done ? COLORS.teal : WS.soft }}
                      className="flex items-center justify-center tabular-nums">{done ? "✓" : i + 1}</span>
                    <span className="flex-1 min-w-0">
                      <span style={{ color: done && !on ? WS.muted : WS.text }} className="block text-[13px] font-semibold leading-snug">
                        {v.segmentLabel || v.titleDescriptive || v.titleQuote || `Video ${i + 1}`}
                      </span>
                      {videoRanges[i] && <span style={{ color: WS.muted }} className="block text-[11px] tabular-nums mt-0.5">{videoRanges[i]}</span>}
                    </span>
                  </button>
                );
              })}
              {notUsed.length > 0 && (
                <div className="mt-4" data-testid="ws-not-used">
                  <p style={wsLabel} className="px-2">Left out · no video made</p>
                  <p style={{ color: WS.muted }} className="text-[11px] leading-relaxed px-2 mt-1 mb-2">Ceremony, introductions and openings with no news in them.</p>
                  {notUsed.map((n, i) => {
                    const key = n.startsWith || n.label; const making = skippedBusy === key;
                    return (
                      <div key={i} style={{ border: "1px dashed #3A4250", borderRadius: 10 }} className="flex items-center gap-2.5 px-2.5 py-2 mb-1" data-testid="ws-not-used-item">
                        <span className="flex-1 min-w-0">
                          <span style={{ color: WS.soft }} className="block text-xs font-semibold">{n.label || `Part ${i + 1}`}</span>
                          <span style={{ color: WS.muted }} className="block text-[11px] leading-relaxed">{[fmtRange(n.timecode) || n.timecode, n.reason].filter(Boolean).join(" · ")}</span>
                          {making && <span style={{ color: COLORS.teal }} className="block text-[11px] mt-1">Making a package for this part…</span>}
                          {skippedErrors[key] && <span style={{ color: "#F09595" }} className="block text-[11px] mt-1 whitespace-pre-line">{skippedErrors[key]}</span>}
                        </span>
                        <button onClick={() => makeVideoFromSkipped(n)} disabled={skippedBusy !== null} data-testid="ws-not-used-make"
                          style={{ minHeight: 32, padding: "0 10px", background: "transparent", color: COLORS.teal, border: `1px solid ${WS.line}`, borderRadius: 8, fontSize: 11, fontWeight: 600, opacity: skippedBusy !== null && !making ? 0.4 : 1 }}
                          className="shrink-0 whitespace-nowrap">{making ? "Making…" : "Make a video"}</button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <p style={wsLabel} className="px-2 mb-2">Videos</p>
              <p style={{ color: WS.muted }} className="text-xs leading-relaxed px-2">The videos in this transcript are listed here once a package has been generated.</p>
            </>
          )}
        </nav>

        {/* the selected video, or what is happening right now */}
        <main ref={wsMainRef} className="cs-ws-main flex flex-col gap-4 px-6 pb-8" data-testid="ws-main">
          {(busy || (!atHome && result && result.parseFailed)) && <div style={{ height: 4 }} />}
          {busy && voBusy && (
            <div data-testid="ws-busy">
              <VoProgress stages={voStages} anims={voAnims} thought={voThought} preview={voPreview} searches={voSearches} steps={liveSteps} elapsedMs={elapsedSeconds * 1000} shape={voShape}
                now={voAnims.length && voStages.animations && voStages.animations.state === "active" ? `Drawing the animations · ${voAnims.filter((a) => ["done", "warn"].includes(a.state)).length} of ${voAnims.length} ready` : currentStatus && currentStatus.icon !== "think" ? currentStatus.text : null} />
            </div>
          )}
          {busy && !voBusy && (
            <div className="flex flex-col gap-5" data-testid="ws-busy">
              <div className="flex flex-col gap-2.5">
                <span style={{ color: COLORS.teal }} className="text-xs font-semibold">Now</span>
                <h1 className="text-2xl font-bold" style={{ letterSpacing: "-0.01em", lineHeight: 1.25 }} data-testid="ws-now">{currentStatus ? currentStatus.text : "Reading the transcript…"}</h1>
                <div className="relative h-1.5 rounded-full overflow-hidden" style={{ background: "#1C2028" }}>
                  <div className="cs-sweep absolute inset-y-0 w-1/3 rounded-full" style={{ backgroundColor: COLORS.teal }} />
                </div>
                <span style={{ color: WS.muted }} className="text-[13px]" data-testid="ws-progress">
                  {voBusy ? `${runDesk} · one video` : liveLabels.length > 1 ? `${liveLabels.length - 1} video${liveLabels.length - 1 === 1 ? "" : "s"} written so far` : liveLabels.length === 1 ? "Writing the first video" : "No video written yet"}
                </span>
              </div>
              <div>
                <p style={wsLabel} className="mb-2">What it has done so far</p>
                <div style={{ background: WS.bar, border: `1px solid ${WS.line}`, borderRadius: 14 }}>
                  {[...liveSteps].reverse().map((st, i) => (
                    <div key={`${st.t}-${st.text}`} className="flex items-start gap-3 px-4 py-3" style={i ? { borderTop: `1px solid ${WS.line}` } : undefined} data-testid="ws-step">
                      <span style={{ color: WS.muted, width: 44 }} className="text-xs tabular-nums shrink-0">{clockOf(st.t)}</span>
                      <span className="flex-1 min-w-0">
                        <span style={{ color: i ? WS.soft : WS.text, fontWeight: i ? 500 : 700 }} className="block text-sm">{st.text}</span>
                        {st.detail && <span style={{ color: WS.muted }} className="block text-xs mt-0.5">{st.detail}</span>}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {atHome && (
            <div className="flex flex-col gap-6 pt-6" data-testid="ws-home">
              <div>
                <h1 className="text-[28px] font-bold" style={{ letterSpacing: "-0.02em", lineHeight: 1.2 }} data-testid="ws-home-title">
                  {taskContext ? taskContext.title : "What are we cutting today?"}
                </h1>
                <p style={{ color: WS.soft, maxWidth: "70ch" }} className="text-[15px] leading-relaxed mt-2">
                  {taskContext
                    ? (taskMeta || "This task has no channel or event details yet.")
                    : "Pick a task from the list, add its transcript, and Clip Studio returns the titles, thumbnail text, lower thirds, description, tags and cut points for every video in it."}
                </p>
              </div>

              {error && <p style={{ color: "#F09595", ...wsCard, borderColor: "rgba(226,75,74,0.5)" }} className="text-sm whitespace-pre-line px-4 py-3">{error}</p>}

              {/* the three things a run needs, with where each one stands */}
              <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
                <div style={wsCard} className="flex flex-col gap-2.5 p-4" data-testid="ws-step-task">
                  <div className="flex items-center gap-2.5">{stepNum(1, !!taskId)}<span style={wsLabel}>Task</span></div>
                  {taskId ? (
                    <>
                      <p className="text-[15px] font-semibold leading-snug">{taskContext ? taskContext.title : "Task selected"}</p>
                      <p style={{ color: WS.muted }} className="text-xs leading-relaxed">
                        #{taskCode(taskId)}{yieldStats.count > 0 ? ` · ${yieldStats.count} run${yieldStats.count === 1 ? "" : "s"} so far` : " · no package yet"}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-[15px] font-semibold leading-snug">No task picked</p>
                      <p style={{ color: WS.muted }} className="text-xs leading-relaxed">Choose one from the list. A task supplies the channel, the event details and the names, so the package needs less checking. You can also carry on without one.</p>
                    </>
                  )}
                </div>

                <input ref={addSourceRef} data-testid="ws-add-source-input" type="file" accept=".txt,.srt,.vtt,text/plain" className="hidden" disabled={busy} onChange={(e) => { loadFile(e.target.files && e.target.files[0], "add"); e.target.value = ""; }} />
                {perLink ? (
                  <div style={{ ...wsCard }} className="flex flex-col gap-2.5 p-4" data-testid="ws-step-transcript">
                    <div className="flex items-center gap-2.5">{stepNum(2, sourceList.length > 0)}<span style={wsLabel}>Transcripts · one per video</span></div>
                    {taskTranscriptNote && !sourceList.length && <p data-testid="ws-task-transcript-note" style={{ color: "#F5A524" }} className="text-xs">{taskTranscriptNote}</p>}
                    {linkedLinks.map((l) => {
                      const k = sourceList.findIndex((x) => x.link === l.url);
                      const src = k >= 0 ? sourceList[k] : null;
                      return (
                        <div key={l.url} className="flex items-center gap-2" data-testid="ws-link-row">
                          <span style={{ width: 8, height: 8, borderRadius: 4, flex: "none", background: src ? COLORS.teal : "#3A4250" }} />
                          <span className="flex-1 min-w-0">
                            <span className="block text-[14px] font-semibold leading-snug truncate"><a href={l.url} target="_blank" rel="noreferrer" className="hover:underline">{l.label || l.url}</a></span>
                            <span style={{ color: WS.muted }} className="block text-xs">{src ? `${src.text.split(/\s+/).filter(Boolean).length.toLocaleString("en-US")} words${hasTimecodes(src.text) ? " · timecodes found" : " · no timecodes"}` : "No transcript yet"}</span>
                          </span>
                          <label style={{ ...wsBtn, minHeight: 32, fontSize: 12, color: src ? WS.soft : COLORS.teal, opacity: busy ? 0.5 : 1 }} className="flex items-center cursor-pointer shrink-0" data-testid="ws-link-file">
                            <input type="file" accept=".txt,.srt,.vtt,text/plain" className="hidden" disabled={busy} onChange={(e) => { setFileForLink(l, e.target.files && e.target.files[0]); e.target.value = ""; }} />
                            {src ? "Replace" : "Add transcript"}
                          </label>
                          {src && <button type="button" onClick={() => removeListed(k)} disabled={busy} aria-label={`Remove the transcript for ${l.label}`} style={{ color: WS.muted }} className="text-lg leading-none px-1">×</button>}
                        </div>
                      );
                    })}
                    {sourceList.map((x, i) => (linkedLinks.some((l) => l.url === x.link) ? null : (
                      <div key={`u${i}`} className="flex items-center gap-2" data-testid="ws-unmatched">
                        <span style={{ width: 8, height: 8, borderRadius: 4, flex: "none", background: COLORS.orange }} />
                        <span className="flex-1 min-w-0">
                          <span className="block text-[14px] font-semibold leading-snug truncate">{x.name || "Transcript"}</span>
                          <span style={{ color: COLORS.orange }} className="block text-xs">Not matched to a video: choose which one it is</span>
                        </span>
                        <select value="" onChange={(e) => assignSource(i, e.target.value)} disabled={busy} style={{ ...wsBtn, minHeight: 32, fontSize: 12 }} data-testid="ws-assign">
                          <option value="">Which video?</option>
                          {linkedLinks.map((l) => <option key={l.url} value={l.url}>{l.label || l.url}</option>)}
                        </select>
                        <button type="button" onClick={() => removeListed(i)} disabled={busy} aria-label="Remove" style={{ color: WS.muted }} className="text-lg leading-none px-1">×</button>
                      </div>
                    )))}
                    <p style={{ color: WS.muted }} className="text-xs leading-relaxed">Each clip in the script says which of these videos it comes from, by the same name as its download.</p>
                  </div>
                ) : sourcesNow.length > 0 ? (
                  <div style={{ ...wsCard }} className="flex flex-col gap-2.5 p-4" data-testid="ws-step-transcript"
                    onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => { e.preventDefault(); setDragOver(false); loadFile(e.dataTransfer.files && e.dataTransfer.files[0], "add"); }}>
                    <div className="flex items-center gap-2.5">{stepNum(2, true)}<span style={wsLabel}>{sourcesNow.length === 1 ? "Source" : `Sources · ${sourcesNow.length}`}</span></div>
                    {sourcesNow.map((src, i) => (
                      <div key={i} className="flex items-start gap-2" data-testid="ws-source">
                        <span style={{ width: 22, height: 22, borderRadius: 6, background: COLORS.violetSoft, color: COLORS.violet, fontSize: 11, fontWeight: 800, flex: "none" }} className="flex items-center justify-center mt-0.5">{src.id}</span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-[14px] font-semibold leading-snug">{src.outlet}{src.name ? <span style={{ color: WS.soft, fontWeight: 500 }}> · {src.name}</span> : null}</span>
                          <span style={{ color: WS.muted }} className="block text-xs">{src.text.split(/\s+/).filter(Boolean).length.toLocaleString("en-US")} words{hasTimecodes(src.text) ? " · timecodes found" : " · no timecodes"}{src.link ? <> · <a href={src.link} target="_blank" rel="noreferrer" className="underline underline-offset-2">video</a></> : " · no link"}</span>
                        </span>
                        <button type="button" onClick={() => removeSource(i)} disabled={busy} aria-label={`Remove ${src.outlet}`} style={{ color: WS.muted }} className="text-lg leading-none px-1">×</button>
                      </div>
                    ))}
                    {transcriptMismatch && (
                      <p style={{ color: COLORS.orange }} className="text-xs leading-relaxed" data-testid="ws-transcript-mismatch">
                        This transcript was loaded while a different task was selected. Replace it if it belongs to that one.
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 mt-1">
                      <label style={{ ...wsBtn, minHeight: 34, fontSize: 12, color: COLORS.teal }} className="flex items-center cursor-pointer" data-testid="ws-add-source">
                        <input type="file" accept=".txt,.srt,.vtt,text/plain" className="hidden" disabled={busy} onChange={(e) => { loadFile(e.target.files && e.target.files[0], "add"); e.target.value = ""; }} />
                        + Add another source
                      </label>
                      <label style={{ ...wsBtn, minHeight: 34, fontSize: 12 }} className="flex items-center cursor-pointer">
                        <input type="file" accept=".txt,.srt,.vtt,text/plain" className="hidden" disabled={busy} onChange={(e) => { loadFile(e.target.files && e.target.files[0], "replace"); e.target.value = ""; }} />
                        Replace all
                      </label>
                    </div>
                  </div>
                ) : isArticle && !transcript.trim() ? (
                <div style={{ ...wsCard, borderStyle: "dashed", borderColor: dragOver ? COLORS.teal : "#3A4250", background: dragOver ? COLORS.tealSoft : WS.bar }}
                  className="flex flex-col gap-2.5 p-4" data-testid="ws-step-article"
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => { e.preventDefault(); setDragOver(false); loadFile(e.dataTransfer.files && e.dataTransfer.files[0]); }}>
                  <div className="flex items-center gap-2.5">{stepNum(2, false)}<span style={wsLabel}>Article</span></div>
                  {(() => {
                    const a = (selectedTask && selectedTask.autoSource) || {};
                    const why = a.kind === "article" ? (a.paywalled ? "It's behind a paywall, so its text couldn't be read." : a.textError ? `Its text couldn't be read (${a.textError}).` : "Its text couldn't be read.") : "";
                    return (
                      <p style={{ color: WS.muted }} className="text-xs leading-relaxed" data-testid="ws-article-why">
                        {why ? `${why} ` : ""}Open the article, copy its text and paste it here.{" "}
                        {taskLink && <a href={taskLink} target="_blank" rel="noreferrer" style={{ color: COLORS.teal }} className="font-semibold underline underline-offset-2">Open the article ↗</a>}
                      </p>
                    );
                  })()}
                  <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={5} placeholder="Paste the article's text here" data-testid="ws-article-paste"
                    style={{ background: WS.bg || "#0B0A0D", color: WS.text, border: `1px solid ${WS.line}`, borderRadius: 8 }} className="w-full text-[13px] leading-relaxed p-2.5 outline-none resize-y" />
                  <div className="flex flex-wrap gap-2 items-center">
                    <button type="button" disabled={pasteText.trim().split(/\s+/).length < 40} data-testid="ws-article-use"
                      onClick={() => {
                        const outlet = (selectedTask && selectedTask.autoSource && selectedTask.autoSource.channelName) || taskOutlet || "Source A";
                        const text = cleanTranscript(pasteText);
                        setTranscript(composeSources([{ outlet, name: (taskContext && taskContext.title) || "Article", link: taskLink, text }]));
                        setFileName("Pasted article"); setTranscriptTaskId(taskId || ""); setPasteText("");
                        keepArticle(text);
                      }}
                      style={{ ...wsBtn, minHeight: 34, fontSize: 12, background: COLORS.teal, color: "#04211D", borderColor: COLORS.teal, fontWeight: 700 }} className="disabled:opacity-40">Use this text</button>
                    <label style={{ ...wsBtn, minHeight: 34, fontSize: 12 }} className="flex items-center cursor-pointer">
                      <input type="file" accept=".txt,text/plain" className="hidden" onChange={(e) => { loadFile(e.target.files && e.target.files[0]); e.target.value = ""; }} />
                      or choose a .txt file
                    </label>
                  </div>
                </div>
                ) : (
                <label style={{ ...wsCard, borderStyle: "dashed", borderColor: dragOver ? COLORS.teal : transcript ? WS.line : "#3A4250", background: dragOver ? COLORS.tealSoft : WS.bar, cursor: "pointer" }}
                  className="flex flex-col gap-2.5 p-4" data-testid="ws-step-transcript"
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => { e.preventDefault(); setDragOver(false); loadFile(e.dataTransfer.files && e.dataTransfer.files[0]); }}>
                  <input type="file" accept=".txt,.srt,.vtt,text/plain,video/*,audio/*" className="hidden" data-testid="ws-home-file"
                    onChange={(e) => loadFile(e.target.files && e.target.files[0])} />
                  <div className="flex items-center gap-2.5">{stepNum(2, !!transcript.trim())}<span style={wsLabel}>{isArticle ? "Article" : "Transcript"}</span></div>
                  {transcript.trim() ? (
                    <>
                      <p className="text-[15px] font-semibold leading-snug">{wordCount.toLocaleString("en-US")} words{isArticle ? "" : hasTimecodes(transcript) ? " · timecodes found" : " · no timecodes"}</p>
                      <p style={{ color: WS.muted }} className="text-xs leading-relaxed">{fileName ? `${fileName} · ` : ""}Click or drop a file to replace it.</p>
                      {isVoTask && (
                        <span role="button" tabIndex={0} data-testid="ws-add-source" style={{ color: COLORS.teal }} className="self-start text-xs font-semibold underline underline-offset-2"
                          onClick={(e) => { e.preventDefault(); e.stopPropagation(); addSourceRef.current && addSourceRef.current.click(); }}>
                          + Add another source video's transcript
                        </span>
                      )}
                      {transcriptMismatch && (
                        <p style={{ color: COLORS.orange }} className="text-xs leading-relaxed" data-testid="ws-transcript-mismatch">
                          This transcript was loaded while a different task was selected. Replace it if it belongs to that one.
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="text-[15px] font-semibold leading-snug">{isArticle ? "Drop the transcript here" : "Drop the video, or its transcript"}</p>
                      <p style={{ color: WS.muted }} className="text-xs leading-relaxed">{isArticle ? "or click to choose a file. .txt, .srt or .vtt — a Premiere export with timecodes gives each video its time range." : "A video is transcribed here (ElevenLabs), then you name the speakers while watching it. A transcript (.txt, .srt or .vtt from Premiere) works too."}</p>
                    </>
                  )}
                </label>
                )}

                <div style={wsCard} className="flex flex-col gap-2.5 p-4" data-testid="ws-step-generate">
                  <div className="flex items-center gap-2.5">{stepNum(3, false)}<span style={wsLabel}>Generate</span></div>
                  <p className="text-[15px] font-semibold leading-snug">{optionsSummary}</p>
                  <div className="flex flex-wrap gap-2 mt-auto">
                    <button onClick={() => { setOptionsOpen(false); generate(); }} disabled={!transcript.trim() || missingKey || !!hillProg} data-testid="ws-home-generate"
                      style={{ ...wsBtn, background: COLORS.teal, color: "#04211D", borderColor: COLORS.teal, fontWeight: 700, opacity: (!transcript.trim() || missingKey) ? 0.4 : 1 }}
                      className="disabled:cursor-not-allowed">{isSegment ? "Generate news segment" : isVoTask ? "Generate explainer video" : hillDesk ? (wantMultipleVideos ? "Generate videos" : "Generate video") : "Generate package"}</button>
                    <button onClick={() => setOptionsOpen(true)} style={wsBtn}>Change options</button>
                    {morphToggle}
                    {customToggle}
                  </div>
                  {!transcript.trim() && <p style={{ color: WS.muted }} className="text-xs">{isArticle ? "Add the article's text first." : "Add a transcript first."}</p>}
                </div>
              </div>

              {unsaved && (
                <div style={{ ...wsCard, borderColor: COLORS.orange }} className="flex flex-wrap items-center gap-3 p-4" data-testid="ws-unsaved-run">
                  <p className="text-sm flex-1 min-w-[220px]">
                    A run made {new Date(unsaved.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} on this task wasn't saved yet.{unsaved.failed ? " Saving it failed again." : ""}
                  </p>
                  <button onClick={saveUnsaved} disabled={!!unsaved.saving} style={{ ...wsBtn, background: COLORS.teal, color: "#04211D", borderColor: COLORS.teal, fontWeight: 700 }} className="disabled:opacity-40" data-testid="ws-unsaved-save">{unsaved.saving ? "Saving…" : "Save it now"}</button>
                  <button onClick={() => { setLiveResult(unsaved.out); if (unsaved.transcript) setTranscript(unsaved.transcript); setViewedPkg(null); setShowHome(false); }} style={wsBtn}>Open it</button>
                  <button onClick={() => { if (window.confirm("Discard this unsaved run? It can't be brought back.")) { dropBackup(unsaved.key); setUnsaved(null); } }} style={{ ...wsBtn, color: WS.muted }}>Discard</button>
                </div>
              )}

              {taskSupplies.length > 0 && (
                <div data-testid="ws-task-supplies">
                  <p style={wsLabel} className="mb-2.5">What this task already supplies</p>
                  <div style={wsCard} className="px-4 py-1">
                    {taskSupplies.map(([name, value], i) => (
                      <div key={name} className="flex gap-4 py-2.5" style={i ? { borderTop: `1px solid ${WS.line}` } : undefined}>
                        <span style={{ color: WS.muted, width: 120 }} className="text-xs shrink-0 pt-0.5">{name}</span>
                        <span className="text-sm leading-relaxed min-w-0 whitespace-pre-line">{value}</span>
                      </div>
                    ))}
                  </div>
                  <p style={{ color: WS.muted }} className="text-xs leading-relaxed mt-2">People listed here are used exactly as written. Members of Congress are still checked on the web.</p>
                </div>
              )}

              <div>
                <p style={wsLabel} className="mb-2.5">{taskId ? "Runs for this task" : "Recent runs"}</p>
                {homeRuns.length === 0 ? (
                  <p style={{ color: WS.muted, ...wsCard }} className="text-sm px-4 py-4">{packagesLoading ? "Loading saved runs…" : taskId ? "Nothing generated for this task yet." : "No saved runs yet. They appear here once a package has been generated."}</p>
                ) : (
                  <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
                    {homeRuns.map((pkg) => {
                      const vids = pkg.videos && pkg.videos.length ? pkg.videos : [pkg];
                      const first = vids[0] || {};
                      const done = (pkg.doneKeys || []).length; const left = (pkg.notUsed || []).length;
                      const open = result && !showHome && viewedPkg && viewedPkg.id === pkg.id;
                      return (
                        <button key={pkg.id} onClick={() => openRun(pkg)} data-testid="ws-run-card"
                          style={{ ...wsCard, color: WS.text, minHeight: 44 }} className="cs-ws-row flex flex-col gap-2 p-4 text-left">
                          {!taskId && taskById[pkg.taskId] && <span style={{ color: COLORS.teal }} className="text-[11px] font-semibold">{taskById[pkg.taskId].title}</span>}
                          <span className="text-sm font-semibold leading-snug">{first.titleDescriptive || first.titleQuote || first.segmentLabel || "Untitled package"}</span>
                          <span style={{ color: WS.muted }} className="text-xs">
                            {formatWhen(pkg.createdAt)} · {vids.length} video{vids.length === 1 ? "" : "s"}{left ? ` · ${left} left out` : ""}{pkg.stats && pkg.stats.durationMs ? ` · took ${formatDuration(pkg.stats.durationMs / 1000)}` : ""}
                          </span>
                          <span className="flex items-center gap-2.5 mt-auto">
                            <span className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: "#1C2028" }} aria-hidden="true">
                              <span className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.round((done / vids.length) * 100))}%`, background: COLORS.teal }} />
                            </span>
                            <span style={{ color: done ? COLORS.teal : WS.muted }} className="text-[11px] font-semibold tabular-nums">{done} of {vids.length} done</span>
                          </span>
                          {open && <span style={{ color: COLORS.violet }} className="text-[11px] font-semibold">Open now</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {result && !busy && !atHome && !result.parseFailed && (
            <div style={{ display: "contents" }} data-testid="ws-video-head">
              <div className="cs-ws-sticky flex flex-wrap items-start justify-between gap-3 pt-5 pb-3 -mx-6 px-6" style={{ borderBottom: `1px solid ${WS.line}` }}>
                <div className="min-w-0 flex flex-col gap-1.5">
                  <span style={{ color: COLORS.violet }} className="text-xs font-semibold" data-testid="ws-video-meta">
                    {videos.length > 1 ? `Video ${selectedVideoIndex + 1} of ${videos.length}` : "One video"}{activeRange ? ` · ${activeRange}` : ""}{activeVideo.clipType ? ` · ${activeVideo.clipType}` : ""}
                  </span>
                  <h1 className="text-2xl font-bold" style={{ letterSpacing: "-0.01em", lineHeight: 1.25 }} data-testid="ws-video-title">
                    {activeVideo.segmentLabel || activeVideo.titleDescriptive || activeVideo.titleQuote || "This video"}
                  </h1>
                </div>
                <div className="flex flex-wrap gap-2">
                  {videos.length > 1 && (
                    <>
                      <button onClick={() => setSelectedVideoIndex((i) => Math.max(0, i - 1))} disabled={selectedVideoIndex === 0} data-testid="ws-prev"
                        style={{ ...wsBtn, opacity: selectedVideoIndex === 0 ? 0.4 : 1 }}>Previous</button>
                      <button onClick={() => setSelectedVideoIndex((i) => Math.min(videos.length - 1, i + 1))} disabled={selectedVideoIndex >= videos.length - 1} data-testid="ws-next"
                        style={{ ...wsBtn, opacity: selectedVideoIndex >= videos.length - 1 ? 0.4 : 1 }}>Next</button>
                    </>
                  )}
                  <button onClick={() => toggleDone(activeVideo, selectedVideoIndex)} disabled={!currentPkgId} data-testid="ws-done"
                    aria-pressed={isDone(activeVideo, selectedVideoIndex)}
                    title={currentPkgId ? undefined : "Available once this package has been saved."}
                    style={{ ...wsBtn, fontWeight: 700, opacity: currentPkgId ? 1 : 0.4,
                      ...(isDone(activeVideo, selectedVideoIndex) ? { background: COLORS.teal, color: "#04211D", borderColor: COLORS.teal } : { background: COLORS.tealSoft, color: COLORS.teal, borderColor: COLORS.teal }) }}>
                    {isDone(activeVideo, selectedVideoIndex) ? "✓ Done" : "Mark done"}
                  </button>
                </div>
              </div>
              {doneError && <p style={{ color: COLORS.orange }} className="text-xs">{doneError}</p>}
              <div style={{ background: "rgba(242,120,75,0.10)", border: "1px solid rgba(242,120,75,0.5)", borderRadius: 12 }} className="px-3.5 py-3" data-testid="ws-check">
                <p style={{ color: WS.text }} className="text-[13px] leading-relaxed">
                  <strong style={{ color: COLORS.orange }}>Check before publishing.</strong> Every name, title and figure against the footage.
                </p>
                {result.caution && <CautionText text={result.caution} color={WS.soft} />}
              </div>
              {(activeVideo.segmentStartsWith || activeVideo.segmentEndsWith) && (
                <div className="grid sm:grid-cols-2 gap-x-4">
                  <CopyBlock label="In-point — search this" value={activeVideo.segmentStartsWith} />
                  <CopyBlock label="Out-point — search this" value={activeVideo.segmentEndsWith} />
                </div>
              )}
              {videos.length > 1 && videos.some((v) => v.anchorScript) && (
                <div><CopyAllButton label="Copy all anchor scripts" getText={allAnchorScriptsText} /></div>
              )}
            </div>
          )}

          {!atHome && outputEl}
        </main>

        {optionsOpen && (
          <aside aria-label="Options" className="cs-ws-side px-5 py-5" style={{ background: WS.card }} data-testid="ws-options-panel">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-base font-bold">Options</h2>
              <button onClick={() => setOptionsOpen(false)} style={{ minHeight: 36, padding: "0 12px", color: WS.muted, border: `1px solid ${WS.line}`, borderRadius: 8, fontSize: 12, fontWeight: 600 }}>Close</button>
            </div>
            {optionsEl}
          </aside>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col max-w-6xl w-full mx-auto px-6 py-8 sm:py-10 overflow-y-auto fade-in"
      style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif' }}>
      {styleEl}
      <div className="cs-backdrop" aria-hidden="true">
        <div className="cs-pool" style={{ top: "-15%", left: "-10%", width: "55%", height: "70%", background: "#378ADD", opacity: 0.55 }} />
        <div className="cs-pool" style={{ top: "10%", left: "55%", width: "50%", height: "60%", background: "#1D9E75", opacity: 0.5, animationDelay: "-4s" }} />
        <div className="cs-pool" style={{ top: "45%", left: "20%", width: "55%", height: "65%", background: "#7F77DD", opacity: 0.45, animationDelay: "-9s" }} />
        <div className="cs-pool" style={{ top: "55%", left: "60%", width: "40%", height: "50%", background: "#5DCAA5", opacity: 0.35, animationDelay: "-6s" }} />
      </div>

      <div style={{ position: "relative", zIndex: 1 }}>
      <div className="flex items-center justify-between mb-2">
        <h2 style={{ color: "#fff", letterSpacing: "-0.02em" }} className="text-2xl sm:text-3xl font-bold">Clip studio</h2>
        <div className="flex items-center gap-2">
          {onSetLayoutPref && (
            <button onClick={() => onSetLayoutPref("workspace")} data-testid="layout-workspace"
              style={{ color: "rgba(255,255,255,0.85)" }} className="cs-glass cs-glass-hover cs-spring rounded-full px-3 py-1.5 text-xs font-semibold">
              Try the new workspace
            </button>
          )}
          <button onClick={onBack} aria-label="Home" className="cs-glass cs-glass-hover cs-spring rounded-full p-2"><HomeIcon size={18} color="#fff" /></button>
        </div>
      </div>
      <p style={{ color: "rgba(255,255,255,0.6)" }} className="text-sm mb-6">
        Link the task, drop in the transcript. Speakers and clip type are read from the transcript itself.
      </p>

      {showMissingKey && (
        <div className="cs-glass rounded-xl px-4 py-3 mb-5" style={{ borderColor: "rgba(242,120,75,0.4)" }}>
          <p style={{ color: COLORS.orange }} className="text-sm">No API key set — ask your admin to add one in Profile.</p>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* ---------- input ---------- */}
        <div className="flex flex-col gap-4">
          <div className="cs-glass rounded-2xl p-5">
            <Label>Task</Label>
            {taskSelectEl}
            {taskContext ? (
              <div className="flex items-center justify-between flex-wrap gap-1.5">
                <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[11px]">
                  {[
                    taskContext.channelName,
                    taskContext.country,
                    taskContext.contentFormat === "short" ? "Short" : taskContext.contentFormat ? "Long-form" : null,
                    taskContext.event && taskContext.event.committee
                      ? (taskContext.event.subcommittee || taskContext.event.committee)
                      : (taskContext.event && taskContext.event.chamber ? `${taskContext.event.chamber} floor` : null),
                    taskContext.event && taskContext.event.date ? taskContext.event.date : null,
                    taskContext.monetised ? "Monetised" : null,
                  ].filter(Boolean).join(" · ")}
                </p>
                <span style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px]">#{taskCode(taskId)}</span>
              </div>
            ) : <div className="mb-1.5" />}
            {taskId && (yieldStats.count > 0) && (
              <p style={{ color: COLORS.teal }} className="font-mono text-[11px] mt-2">
                {yieldStats.count} package{yieldStats.count === 1 ? "" : "s"} generated so far · {yieldStats.shorts} short{yieldStats.shorts === 1 ? "" : "s"} found total
              </p>
            )}
          </div>

          <div className="cs-glass rounded-2xl p-5">
            {sourceDialogEl}
            {transcriberEl}
            <Label>{isArticle ? "Article" : "Transcript"}</Label>
            <label
              style={{ background: "rgba(255,255,255,0.08)", borderColor: transcript ? COLORS.teal : "rgba(255,255,255,0.22)" }}
              className="cs-dropzone flex flex-col items-center justify-center rounded-xl border-2 border-dashed py-10 px-4 cursor-pointer text-center">
              <input type="file" accept=".txt,.srt,.vtt,text/plain" className="hidden"
                onChange={(e) => loadFile(e.target.files && e.target.files[0])} />
              {transcript ? (
                <>
                  <p style={{ color: COLORS.teal }} className="text-sm font-semibold">{fileName || "Transcript loaded"}</p>
                  <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[11px] mt-1">
                    {transcript.trim().split(/\s+/).length.toLocaleString()} words
                    {hasTimecodes(transcript) ? " · timecodes found" : ""}
                  </p>
                  <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[10px] mt-2">Click to replace</p>
                </>
              ) : (
                <>
                  <p style={{ color: "rgba(255,255,255,0.6)" }} className="text-sm font-semibold">{isArticle ? "Upload the article (.txt)" : "Upload transcript"}</p>
                  <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[11px] mt-1">.txt, .srt or .vtt</p>
                </>
              )}
            </label>

            {optionsEl}

            <button onClick={generate} disabled={busy || !transcript.trim() || missingKey}
              style={{ color: COLORS.teal, opacity: (busy || !transcript.trim() || missingKey) ? 0.4 : 1 }}
              className="cs-glass cs-glass-hover cs-spring w-full rounded-xl py-3.5 text-sm font-bold disabled:cursor-not-allowed mt-2">
              {busy ? "Working…" : isSegment ? "Generate news segment" : isVoTask ? "Generate explainer video" : hillDesk ? (wantMultipleVideos ? "Generate videos" : "Generate video") : "Generate package"}
            </button>
          </div>

          {taskId && taskPackages.length > 0 && (
            <div className="cs-glass rounded-2xl p-5">
              <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[11px] tracking-[0.2em] uppercase mb-3">
                History for this task
              </p>
              {historyListEl}
            </div>
          )}
        </div>

        {/* ---------- output ---------- */}
        <div className="cs-scroll-outer sticky top-4 self-start" style={{ maxHeight: "calc(100dvh - 7rem)" }}>
        <div className="cs-scroll-inner flex flex-col gap-4 overflow-y-auto" style={{ maxHeight: "calc(100dvh - 7.6rem)" }}>
          {outputEl}
        </div>
        </div>
      </div>
      </div>
    </div>
  );
}

// Searches the actual uploaded transcript for where the short's in-point and
// out-point really sit, and returns the true character span between them.
// This is the honest check the model can't reliably do for itself — asking it
// to keep a segment "under 700 characters" requires it to precisely count
// characters across its own generation, which language models are simply bad
// at. Measuring against the real source text instead of trusting its
// self-report is what actually catches an oversized short.
// Finds the most recent [HH:MM:SS] marker before a given position in the
// transcript — used to derive a short's real timecode range directly from
// the source text, rather than trusting the model to have copied it
// correctly. Same reliability issue as character counts: asking the model to
// carry an exact value through its own generation is asking for a mistake.
// Finds the [start-end] marker for whichever block contains a given
// position — returns both times, not just the nearest preceding one. This is
// what makes the in-point and out-point genuinely different when a short
// sits entirely inside a single transcript block: the in-point uses that
// block's start, the out-point uses that SAME block's real end, instead of
// both anchors collapsing onto the one marker nearest to each of them.
function findContainingBlock(transcript, index) {
  const before = transcript.slice(0, index);
  const matches = [...before.matchAll(/\[(\d{2}:\d{2}:\d{2})-(\d{2}:\d{2}:\d{2})\]/g)];
  if (!matches.length) return null;
  const last = matches[matches.length - 1];
  return { start: last[1], end: last[2] };
}

// Same check as measureSpan below, for a single phrase rather than a start/end
// pair — whether an anchor script's midCommentaryInsertAfter is a real,
// findable quote or something the model constructed that merely reads like
// one. The model can blend the tail of one sentence into the head of a
// nearby one and produce something fluent but not actually in the source;
// searching the real transcript is the only way to catch that reliably.
// The stretch of transcript from one exact phrase through another, widened
// back to the start of its paragraph so the speaker label and timestamp that
// introduce it come along. null when either phrase can't be found.
// A long "flagged by this run" note shows two lines, with the rest one click away.
function CautionText({ text, color }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220;
  return (
    <div className="mt-1.5" data-testid="ws-caution">
      <p style={{ color, display: !open && long ? "-webkit-box" : "block", WebkitLineClamp: !open && long ? 2 : "unset", WebkitBoxOrient: "vertical", overflow: !open && long ? "hidden" : "visible" }}
        className="text-[13px] leading-relaxed whitespace-pre-line">
        <strong style={{ color: COLORS.orange }}>Flagged by this run:</strong> {text}
      </p>
      {long && <button type="button" onClick={() => setOpen((o) => !o)} style={{ color: COLORS.orange }} className="text-xs font-semibold mt-1" data-testid="ws-caution-more">{open ? "Show less" : "Show more"}</button>}
    </div>
  );
}

function sliceBetween(transcript, startsWith, endsWith) {
  if (!transcript || !startsWith || !endsWith) return null;
  const a = transcript.indexOf(startsWith);
  if (a === -1) return null;
  const b = transcript.indexOf(endsWith, a);
  if (b === -1) return null;
  // A timed transcript is one block per line ("[start-end] Speaker: text"),
  // so the block begins at the start of that line. An untimed one separates
  // speakers with blank lines.
  const timed = /\[\d{2}:\d{2}:\d{2}-\d{2}:\d{2}:\d{2}\]/.test(transcript);
  const brk = timed ? transcript.lastIndexOf("\n", a) : transcript.lastIndexOf("\n\n", a);
  return transcript.slice(brk === -1 ? 0 : brk + (timed ? 1 : 2), b + endsWith.length);
}

function verifyVerbatim(transcript, phrase) {
  if (!transcript || !phrase) return true; // nothing to check against, or nothing supplied — not a false claim either way
  return transcript.indexOf(phrase) !== -1;
}

// Pulls the stretch of transcript leading up to the mid-commentary
// insertion point, capped to a reasonable length — this is what lets a
// channel partner "watch along" with what the clip is saying before their
// line comes in, rather than just being handed the commentary in a vacuum
// with no sense of what precedes it or how it should land.
function extractWatchAlongText(transcript, insertAfter, maxChars = 400) {
  if (!transcript || !insertAfter) return "";
  const idx = transcript.indexOf(insertAfter);
  if (idx === -1) return "";
  const endIdx = idx + insertAfter.length;
  const startIdx = Math.max(0, endIdx - maxChars);
  let snippet = transcript.slice(startIdx, endIdx).trim();
  // If the cap cut through the middle of a word, start from the next whole
  // word instead of a broken fragment.
  if (startIdx > 0) {
    const firstSpace = snippet.indexOf(" ");
    if (firstSpace > 0 && firstSpace < 40) snippet = snippet.slice(firstSpace + 1);
  }
  return snippet;
}

// "00:35:50 - 00:42:19" → "35:50 – 42:19 · about 6m 29s". null when there
// is no timecode to show.
function fmtRange(timecode) {
  const m = (timecode || "").match(/^(\d{2}):(\d{2}):(\d{2}) - (\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  const a = +m[1] * 3600 + +m[2] * 60 + +m[3];
  const b = +m[4] * 3600 + +m[5] * 60 + +m[6];
  const show = (h, mi, sec) => (+h ? `${+h}:${mi}:${sec}` : `${+mi}:${sec}`);
  return `${show(m[1], m[2], m[3])} – ${show(m[4], m[5], m[6])}${b > a ? ` · about ${formatDuration(b - a)}` : ""}`;
}

function measureSpan(transcript, startsWith, endsWith) {
  if (!transcript || !startsWith || !endsWith) return { chars: null, verbatim: false, timecode: null };
  const startIdx = transcript.indexOf(startsWith);
  if (startIdx === -1) return { chars: null, verbatim: false, timecode: null };
  const endIdx = transcript.indexOf(endsWith, startIdx + startsWith.length);
  if (endIdx === -1) return { chars: null, verbatim: false, timecode: null };
  const startBlock = findContainingBlock(transcript, startIdx);
  const endBlock = findContainingBlock(transcript, endIdx + endsWith.length);
  const timecode = startBlock && endBlock ? `${startBlock.start} - ${endBlock.end}` : null;
  return { chars: (endIdx + endsWith.length) - startIdx, verbatim: true, timecode };
}

// Turns the shorts an editor picked out into a real task for anyone in the
// same channel — a reference thumbnail is required specifically so whoever
// gets assigned can tell which clip this is at a glance, without needing
// Clip Studio access themselves.
function ShortsToTaskForm({ shorts, videoTitle, channelId, channelName, sourceLink, channels, profiles, onCancel, onCreate }) {
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [assignedToUid, setAssignedToUid] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const channel = (channels || []).find((c) => c.id === channelId);
  const channelMembers = channel ? (channel.memberUids || []).map((uidVal) => ({ uid: uidVal, name: displayNameFor(uidVal, profiles) })) : [];

  const pickImage = (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    setImageFile(f);
    const reader = new FileReader();
    reader.onload = () => setImagePreview(reader.result);
    reader.readAsDataURL(f);
  };

  const submit = async () => {
    if (!imageFile) { setErr("A reference thumbnail is required — this is how whoever picks it up will know which clip it is."); return; }
    if (!assignedToUid) { setErr("Pick who this goes to."); return; }
    setErr(""); setBusy(true);
    try {
      await onCreate({ referenceImageFile: imageFile, assignedToUid, dueDate: dueDate || null });
    } catch (e) {
      setErr("Couldn't create the task — try again.");
      setBusy(false);
    }
  };

  return (
    <div className="cs-glass rounded-xl p-4 mt-3" style={{ borderColor: "rgba(167,139,250,0.4)" }}>
      <p style={{ color: COLORS.violet }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-3">
        {shorts.length === 1 ? "Turn this short into a task" : `Turn these ${shorts.length} shorts into one task`}
      </p>

      <div className="flex flex-col gap-1 mb-3">
        {shorts.map((s, i) => (
          <p key={i} style={{ color: "rgba(255,255,255,0.6)" }} className="text-xs truncate">• {s.title || "Untitled short"}</p>
        ))}
      </div>

      <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-1.5">Reference thumbnail — required</p>
      <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[10px] mb-2 leading-relaxed">
        A quick screenshot from the footage — this is how whoever gets this task will recognise which clip it is at a glance.
      </p>
      {imagePreview ? (
        <div className="flex items-center gap-2 mb-3">
          <img src={imagePreview} alt="" className="w-16 h-16 object-cover rounded-lg" style={{ borderColor: "rgba(255,255,255,0.2)" }} />
          <label style={{ color: COLORS.violet }} className="cs-brighten text-xs font-semibold cursor-pointer">
            Change image
            <input type="file" accept="image/*" onChange={pickImage} className="hidden" />
          </label>
        </div>
      ) : (
        <label style={{ borderColor: "rgba(255,255,255,0.2)", color: "rgba(255,255,255,0.6)" }}
          className="cs-dropzone flex items-center justify-center rounded-lg border border-dashed py-3 text-xs cursor-pointer mb-3">
          Choose an image
          <input type="file" accept="image/*" onChange={pickImage} className="hidden" />
        </label>
      )}

      <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-1.5">Assign to — {channelName || "this channel"}</p>
      <select value={assignedToUid} onChange={(e) => setAssignedToUid(e.target.value)}
        style={{ backgroundColor: "rgba(255,255,255,0.08)", borderColor: "rgba(255,255,255,0.2)", color: "#fff" }}
        className="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 mb-3">
        <option value="">Choose an editor</option>
        {channelMembers.map((m) => <option key={m.uid} value={m.uid}>{m.name}</option>)}
      </select>

      <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-1.5">Due date — optional</p>
      <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)}
        style={{ backgroundColor: "rgba(255,255,255,0.08)", borderColor: "rgba(255,255,255,0.2)", color: "#fff" }}
        className="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 mb-3" />

      {!sourceLink && (
        <p style={{ color: COLORS.orange }} className="text-[10px] mb-3 leading-relaxed">
          This task has no source footage link attached — add one on the original task first, or whoever picks this up won't have a way to reach the footage.
        </p>
      )}
      {err && <p style={{ color: COLORS.danger }} className="text-xs mb-3">{err}</p>}

      <div className="flex gap-2">
        <button onClick={onCancel} disabled={busy}
          className="cs-spring cs-glass-btn flex-1 py-2 text-xs font-semibold disabled:opacity-50">
          Cancel
        </button>
        <button onClick={submit} disabled={busy} style={{ opacity: busy ? 0.6 : 1 }}
          className="cs-glass-cta cs-glass-cta-violet flex-1 rounded-lg py-2 text-xs font-bold disabled:cursor-not-allowed">
          {busy ? "Creating…" : "Create task"}
        </button>
      </div>
    </div>
  );
}

// Assign-to here is scoped to channel partners specifically — this task
// type only makes sense handed to whoever will actually record the script,
// not any channel member, the way shorts tasks go to any editor.
function ScriptTaskForm({ videoCount, channelId, channelName, channels, profiles, onCancel, onCreate }) {
  const [assignedToUid, setAssignedToUid] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const channel = (channels || []).find((c) => c.id === channelId);
  const partners = channel
    ? (channel.memberUids || [])
      .filter((uidVal) => profiles[uidVal] && profiles[uidVal].role === "partner")
      .map((uidVal) => ({ uid: uidVal, name: displayNameFor(uidVal, profiles) }))
    : [];

  const submit = async () => {
    if (!assignedToUid) { setErr("Pick who this goes to."); return; }
    setErr(""); setBusy(true);
    try {
      await onCreate({ assignedToUid, dueDate: dueDate || null });
    } catch (e) {
      setErr("Couldn't create the task — try again.");
      setBusy(false);
    }
  };

  return (
    <div className="cs-glass rounded-xl p-4 mt-3" style={{ borderColor: "rgba(167,139,250,0.4)" }}>
      <p style={{ color: COLORS.violet }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-3">
        {videoCount === 1 ? "Turn this script into a task" : `Turn these ${videoCount} scripts into one task`}
      </p>

      <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-1.5">Assign to — {channelName || "this channel"}</p>
      {partners.length === 0 ? (
        <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-xs mb-3 leading-relaxed">
          No one with the partner role is on this channel yet — add one in Profile before creating this task.
        </p>
      ) : (
        <select value={assignedToUid} onChange={(e) => setAssignedToUid(e.target.value)}
          style={{ backgroundColor: "rgba(255,255,255,0.08)", borderColor: "rgba(255,255,255,0.2)", color: "#fff" }}
          className="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 mb-3">
          <option value="">Choose a channel partner</option>
          {partners.map((m) => <option key={m.uid} value={m.uid}>{m.name}</option>)}
        </select>
      )}

      <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-1.5">Due date (optional)</p>
      <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)}
        style={{ backgroundColor: "rgba(255,255,255,0.08)", borderColor: "rgba(255,255,255,0.2)", color: "#fff" }}
        className="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 mb-3" />

      {err && <p style={{ color: "#F09595" }} className="text-xs mb-3">{err}</p>}

      <div className="flex gap-2">
        <button onClick={onCancel} disabled={busy}
          className="cs-spring cs-glass-btn flex-1 py-2 text-xs font-semibold disabled:opacity-50">
          Cancel
        </button>
        <button onClick={submit} disabled={busy || partners.length === 0} style={{ opacity: busy ? 0.6 : 1 }}
          className="cs-glass-cta cs-glass-cta-violet flex-1 rounded-lg py-2 text-xs font-bold disabled:cursor-not-allowed">
          {busy ? "Creating…" : "Create task"}
        </button>
      </div>
    </div>
  );
}

function ShortCard({ short, index, transcript, selectable, selected, onToggleSelected }) {
  const [open, setOpen] = useState(index === 0);
  // This does a real search through the whole transcript — on a long
  // hearing that's genuine synchronous work. Recomputing it on every
  // render (including just opening/closing this card) was blocking the
  // click from visually registering right away, which is exactly what
  // "the button animates but doesn't open" looks like from the outside.
  const span = useMemo(() => measureSpan(transcript, short.startsWith, short.endsWith), [transcript, short.startsWith, short.endsWith]);
  // Character span is the primary, verified signal; timecode duration (when
  // present) is shown alongside it but character count is what's measured
  // against real text, not estimated.
  const timecode = span.timecode || short.timecode;
  const secsFromTimecode = parseTimecodeSeconds(timecode);
  const tooLong = span.chars != null ? span.chars > 1400 : (secsFromTimecode != null && secsFromTimecode > 60);
  const overSoftTarget = span.chars != null && span.chars > 700 && span.chars <= 1400;

  return (
    <div className="cs-glass cs-glass-hover cs-spring rounded-xl p-3" style={{ borderColor: tooLong ? COLORS.orange : selected ? COLORS.violet : "rgba(255,255,255,0.2)" }}>
      <div className="flex items-center gap-2">
        {selectable && (
          <input type="checkbox" checked={!!selected} onChange={onToggleSelected} aria-label={`Select short ${index + 1}`}
            className="shrink-0" style={{ accentColor: COLORS.violet, width: 15, height: 15 }} />
        )}
        <button onClick={() => setOpen((o) => !o)} className="flex-1 flex items-center gap-2 text-left min-w-0">
        <span style={{ backgroundColor: COLORS.violetSoft, color: COLORS.violet }}
          className="font-mono text-[10px] rounded-full px-2 py-0.5 shrink-0">
          {index + 1}
        </span>
        {span.verbatim && (
          <span className="short-verified-badge" style={{ color: COLORS.teal }} title="Checked against the real transcript — this text is genuinely there">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
              <path d="M4 12.5L9.5 18L20 6" stroke={COLORS.teal} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
                style={{ strokeDasharray: 32, animation: "checkDraw 0.4s ease-out .1s both" }} />
            </svg>
          </span>
        )}
        <span style={{ color: "#fff" }} className="text-xs flex-1 truncate">{short.title}</span>
        {span.chars != null ? (
          <span style={{ color: tooLong ? COLORS.orange : overSoftTarget ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] shrink-0">
            {span.chars} chars
          </span>
        ) : secsFromTimecode != null ? (
          <span style={{ color: tooLong ? COLORS.orange : "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] shrink-0">
            ~{secsFromTimecode}s
          </span>
        ) : null}
        <span style={{ color: COLORS.teal }} className="font-mono text-[10px] shrink-0">{open ? "Hide" : "Open"}</span>
        </button>
      </div>

      {open && (
        <div className="mt-3">
          {timecode ? (
            <p style={{ color: COLORS.teal }} className="font-mono text-[11px] mb-2">
              {timecode}{span.timecode ? "" : short.timecode ? " (unverified)" : ""}
            </p>
          ) : null}
          {short.why && (
            <p style={{ color: "rgba(255,255,255,0.4)" }} className="text-[11px] mb-3 leading-relaxed">{short.why}</p>
          )}
          {transcript && !span.verbatim && (
            <p style={{ color: COLORS.orange }} className="text-[11px] mb-3 leading-relaxed">
              Couldn't find this exact wording in the transcript — the in/out points may not be verbatim. Search for them manually before cutting.
            </p>
          )}
          {tooLong && (
            <p style={{ color: COLORS.orange }} className="text-[11px] mb-3 leading-relaxed">
              {span.chars != null
                ? `Measured at ${span.chars} characters — over the 1400 limit. Trim it or split it into two shorts.`
                : "Runs long for a short — you may need to trim it."}
            </p>
          )}
          <CopyBlock label="In-point — search this" value={short.startsWith} />
          <CopyBlock label="Out-point — search this" value={short.endsWith} />
          <CopyBlock label="Title" value={short.title} />
          <CopyBlock label="Description" value={short.description} multiline />
          <CopyBlock label="Tags" value={(short.tags || []).join(", ")} multiline />
          {short.adSuitability && (short.adSuitability.selections || []).length > 0 && (() => {
            const flagged = short.adSuitability.selections.filter((sel) => !/^none$/i.test((sel.answer || "").trim()));
            return (
              <div className="mt-2">
                <p style={{ color: "rgba(255,255,255,0.4)" }} className="font-mono text-[10px] tracking-[0.15em] uppercase mb-1.5">This short's ad suitability</p>
                {flagged.length === 0 ? (
                  <p style={{ color: COLORS.teal }} className="text-xs">Nothing flagged — select "None" across every category.</p>
                ) : (
                  <div className="flex flex-col gap-1">
                    {flagged.map((sel, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span style={{ color: "#fff" }} className="text-[11px] flex-1">{sel.question}</span>
                        <span style={{ backgroundColor: COLORS.orangeSoft, color: COLORS.orange }} className="font-mono text-[10px] rounded-full px-2 py-0.5 shrink-0">{sel.answer}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}


