import React from "react";
import { COLORS } from "../lib/core";

// The live view of a run: where it is, what it is writing right now, and the
// video taking shape as each stage finishes (the package it chose, the script's
// outline, the shots and animations). Everything here comes from the run itself.

const WS = { text: "#E8EAED", soft: "#B4BAC5", muted: "#8A92A0", faint: "#5C6472", line: "#262B35", bar: "#14171D", card: "#111419" };
const label = { color: WS.muted, fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" };

export const VO_STAGES = [
  { key: "script", label: "Research and script", short: "Script", weight: 0.35 },
  { key: "writer", label: "Writer pass", short: "Writer pass", weight: 0.1 },
  { key: "review", label: "Viewer's read", short: "Viewer's read", weight: 0.08 },
  { key: "visuals", label: "Planning animations and footage", short: "Shots", weight: 0.1 },
  { key: "animations", label: "Drawing the animations", short: "Animations", weight: 0.32 },
  { key: "meta", label: "Titles and description", short: "Titles", weight: 0.05 },
];

const ANIM = {
  waiting: { text: "Waiting", color: WS.muted, bg: "transparent" },
  designing: { text: "Designing", color: COLORS.teal, bg: "rgba(45,212,196,0.08)" },
  map: { text: "Drawing the map", color: COLORS.teal, bg: "rgba(45,212,196,0.08)" },
  checking: { text: "Checking", color: COLORS.teal, bg: "rgba(45,212,196,0.08)" },
  fixing: { text: "Fixing", color: "#F2B25C", bg: "rgba(242,178,92,0.08)" },
  done: { text: "Ready", color: COLORS.teal, bg: "rgba(45,212,196,0.12)" },
  warn: { text: "Ready · check it", color: "#F2B25C", bg: "rgba(242,178,92,0.1)" },
  failed: { text: "Failed", color: "#F09595", bg: "rgba(226,75,74,0.1)" },
};

export const clock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

// The last sentence or two of the model's running thoughts, without markdown.
function lastThought(text) {
  const t = String(text || "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  if (!t) return "";
  const parts = t.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [t];
  const out = parts.slice(-2).join(" ").trim();
  return out.length > 240 ? `…${out.slice(-240)}` : out;
}

export function progressOf(stages, anims) {
  let p = 0;
  VO_STAGES.forEach((s) => {
    const st = stages[s.key];
    if (!st) return;
    if (st.state === "done" || st.state === "failed") p += s.weight;
    else if (s.key === "animations" && anims.length) p += s.weight * (anims.filter((a) => ["done", "warn", "failed"].includes(a.state)).length / anims.length);
    else p += s.weight * 0.3;
  });
  return Math.min(1, p);
}

// what a finished stage produced, in a few words
function stageResult(key, shape, anims, searches) {
  const sc = shape.script;
  if (key === "script" && sc) return `${searches.length ? `${searches.length} search${searches.length === 1 ? "" : "es"} · ` : ""}${sc.blocks.length} blocks · ${sc.words} words`;
  if ((key === "writer" || key === "review") && sc && sc.final) return `${sc.words} words of narration`;
  if (key === "visuals" && shape.visuals) return `${shape.visuals.shots} shots · ${shape.visuals.custom + shape.visuals.house} graphics`;
  if (key === "animations" && anims.length) return `${anims.filter((a) => ["done", "warn"].includes(a.state)).length} of ${anims.length} drawn`;
  return "";
}

// ---- the left rail during a run: the stages as a checklist, each with what it made ----
export function VoRail({ stages, anims, searches = [], shape = {}, elapsedMs, desk, typicalMs }) {
  const pct = progressOf(stages, anims);
  const left = typicalMs && elapsedMs < typicalMs ? typicalMs - elapsedMs : null;
  return (
    <div className="flex flex-col gap-4 px-2" data-testid="vo-rail">
      <div className="flex flex-col gap-1">
        <span style={label}>{desk || "This run"}</span>
        <span style={{ color: WS.text }} className="text-2xl font-bold tabular-nums leading-none mt-1">{clock(elapsedMs)}</span>
        <span style={{ color: WS.muted }} className="text-[11px]">{left != null ? `usually about ${Math.max(1, Math.round(left / 60000))} min more` : typicalMs ? "taking longer than usual" : "elapsed"}</span>
        <div className="relative h-1 rounded-full overflow-hidden mt-2" style={{ background: "#1C2028" }}>
          <div className="absolute inset-y-0 left-0 rounded-full transition-all duration-700" style={{ width: `${Math.max(3, pct * 100)}%`, backgroundColor: COLORS.teal }} />
        </div>
      </div>
      <ol className="flex flex-col" data-testid="vo-stages">
        {VO_STAGES.map((s, i) => {
          const st = stages[s.key] || {};
          const state = st.state || "waiting";
          const on = state === "active", done = state === "done", failed = state === "failed";
          const took = st.t0 != null ? ((st.t1 != null ? st.t1 : elapsedMs) - st.t0) : null;
          const res = (done || on) ? stageResult(s.key, shape, anims, searches) : "";
          return (
            <li key={s.key} className="flex gap-3" data-testid={`vo-stage-${s.key}`}>
              <span className="flex flex-col items-center" style={{ width: 18 }}>
                <span style={{ width: 18, height: 18, borderRadius: 9, flex: "none", fontSize: 10, fontWeight: 800, marginTop: 2, background: done ? COLORS.teal : failed ? "#E24B4A" : "transparent",
                  border: done || failed ? "none" : `2px solid ${on ? COLORS.teal : "#3A4250"}`, color: "#0B0A0D" }} className={`flex items-center justify-center ${on ? "cs-pulse" : ""}`}>{done ? "✓" : failed ? "!" : ""}</span>
                {i < VO_STAGES.length - 1 && <span style={{ width: 2, flex: 1, minHeight: 14, background: done ? "rgba(45,212,196,0.45)" : WS.line, margin: "3px 0" }} />}
              </span>
              <span className="flex-1 min-w-0 pb-3">
                <span style={{ color: on ? COLORS.teal : done ? WS.text : WS.muted }} className="block text-[13px] font-semibold leading-snug">{s.label}</span>
                <span style={{ color: WS.muted }} className="block text-[11px] tabular-nums mt-0.5 leading-snug">
                  {[res, on ? `working · ${clock(took || 0)}` : done && took != null ? clock(took) : failed ? "didn't finish" : ""].filter(Boolean).join(" · ") || (state === "waiting" ? "" : "")}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// a small stand-in for the thumbnail: its words, in the house way
function ThumbMock({ words }) {
  const w = String(words || "").split(" · ").slice(0, 2);
  return (
    <div style={{ width: 168, aspectRatio: "16 / 9", background: "linear-gradient(135deg,#23262d,#0e0f12)", borderRadius: 8, border: `1px solid ${WS.line}` }} className="relative overflow-hidden shrink-0">
      <span style={{ position: "absolute", left: 6, top: 6, width: 10, height: 10, background: "#FF5A26", borderRadius: 2 }} />
      <div style={{ position: "absolute", left: 8, right: 8, bottom: 8 }} className="flex flex-col items-start gap-0.5">
        {w.map((x, i) => <span key={i} style={{ background: i ? "#FF5A26" : "transparent", color: i ? "#0B0B0C" : "#F5F3EE", fontWeight: 900, fontSize: 12, lineHeight: 1.05, padding: i ? "1px 3px" : 0, textTransform: "uppercase", letterSpacing: "-0.01em" }}>{x}</span>)}
      </div>
    </div>
  );
}

function Skeleton({ rows = 3 }) {
  return <div className="flex flex-col gap-2">{Array.from({ length: rows }, (_, i) => <div key={i} className="app-skel" style={{ height: 14, width: `${92 - i * 14}%` }} />)}</div>;
}

export default function VoProgress({ stages, anims, thought, preview, searches, steps, now, shape = {} }) {
  const ready = anims.filter((a) => ["done", "warn"].includes(a.state)).length;
  const active = VO_STAGES.filter((s) => stages[s.key] && stages[s.key].state === "active");
  const stageLine = active.length ? active.map((s) => s.label).join(" · ") : "Starting…";
  // a bare field name ("Voice-over 2") isn't a sentence: say the stage instead, the writing box shows the field
  const headline = now && !(preview && preview.field && now === preview.field) && !/^(title|voice-over \d+|clip \d+|description)$/i.test(now) ? now : stageLine;
  const think = lastThought(thought);
  const pkg = shape.package, sc = shape.script, vis = shape.visuals;
  const scriptOn = stages.script && stages.script.state === "active";
  return (
    <div className="flex flex-col gap-6 max-w-[1100px]" data-testid="vo-progress">
      {/* now */}
      <div className="flex flex-col gap-3">
        <span style={{ color: COLORS.teal }} className="text-xs font-semibold flex items-center gap-2"><span className="cs-pulse" style={{ width: 7, height: 7, borderRadius: 4, background: COLORS.teal, display: "inline-block" }} />Now</span>
        <h1 className="text-[26px] font-bold" style={{ letterSpacing: "-0.015em", lineHeight: 1.2 }} data-testid="ws-now">{headline}</h1>
        {(preview && preview.value) || think ? (
          <div style={{ background: WS.bar, border: `1px solid ${WS.line}`, borderRadius: 14 }} className="px-4 py-3.5 flex flex-col gap-2" data-testid="vo-live">
            {preview && preview.value && (
              <div>
                <p style={label}>Writing · {preview.field}</p>
                <p style={{ color: WS.text }} className="text-[16px] leading-relaxed mt-1" data-testid="vo-preview">{preview.value}<span className="cs-caret" style={{ color: COLORS.teal }}>▍</span></p>
              </div>
            )}
            {think && <p style={{ color: WS.muted }} className="text-[13px] leading-relaxed italic" data-testid="vo-thought">{think}</p>}
          </div>
        ) : null}
      </div>

      {/* the video, taking shape */}
      <div className="flex flex-col gap-3">
        <p style={label}>The video so far</p>

        {/* 1. the package it chose */}
        <section style={{ background: WS.card, border: `1px solid ${WS.line}`, borderRadius: 14 }} className="p-4 flex gap-4 items-start flex-wrap" data-testid="vo-shape-package">
          {pkg ? (
            <>
              <ThumbMock words={pkg.thumb} />
              <div className="flex flex-col gap-1.5 min-w-[240px] flex-1">
                <span style={label}>Package{pkg.others > 0 ? ` · chosen from ${pkg.others + 1}` : ""}</span>
                <span style={{ color: WS.text }} className="text-[17px] font-bold leading-snug">{pkg.title}</span>
                {pkg.promise && <span style={{ color: WS.soft }} className="text-[13px] leading-relaxed">{pkg.promise}</span>}
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-2 flex-1">
              <span style={label}>Package</span>
              <span style={{ color: WS.muted }} className="text-[13px]">Deciding what this video is: the thumbnail, the title and the story they promise. The script is written from it.</span>
            </div>
          )}
        </section>

        {/* 2. the script's outline */}
        <section style={{ background: WS.card, border: `1px solid ${WS.line}`, borderRadius: 14 }} className="p-4 flex flex-col gap-3" data-testid="vo-shape-script">
          <div className="flex items-baseline gap-3 flex-wrap">
            <span style={label}>Script</span>
            {sc && <span style={{ color: WS.muted }} className="text-xs">{sc.words} words of narration{sc.clips ? ` · ${sc.clips} clip${sc.clips === 1 ? "" : "s"}` : ""}{sc.final ? " · final" : " · first draft"}</span>}
          </div>
          {sc ? (
            <ol className="flex flex-col gap-1.5">
              {sc.blocks.map((b, i) => (
                <li key={i} className="flex gap-3 items-start">
                  <span style={{ width: 3, alignSelf: "stretch", borderRadius: 2, background: b.type === "clip" ? COLORS.violet : COLORS.teal, opacity: 0.8, flex: "none" }} />
                  <span className="flex-1 min-w-0 text-[13px] leading-relaxed" style={{ color: b.type === "clip" ? WS.soft : WS.text }}>
                    {b.type === "clip" ? <><b style={{ color: COLORS.violet }}>Clip{b.speaker ? ` · ${b.speaker}` : ""}</b> <span className="italic">“{b.text}{b.text.length >= 140 ? "…" : ""}”</span></> : <>{b.text}{b.text.length >= 160 ? "…" : ""}</>}
                  </span>
                  {b.type === "vo" && <span style={{ color: WS.faint }} className="text-[11px] tabular-nums shrink-0">{b.words}w</span>}
                </li>
              ))}
            </ol>
          ) : scriptOn || pkg ? <Skeleton rows={4} /> : <span style={{ color: WS.muted }} className="text-[13px]">Written after the package, from the source and the research.</span>}
        </section>

        {/* 3. shots and animations */}
        <section style={{ background: WS.card, border: `1px solid ${WS.line}`, borderRadius: 14 }} className="p-4 flex flex-col gap-3" data-testid="vo-shape-visuals">
          <div className="flex items-baseline gap-3 flex-wrap">
            <span style={label}>Shots and animations</span>
            {vis && <span style={{ color: WS.muted }} className="text-xs">{vis.shots} shots with search terms · {vis.house} house graphic{vis.house === 1 ? "" : "s"} · {vis.custom} custom animation{vis.custom === 1 ? "" : "s"}</span>}
            {!vis && anims.length > 0 && <span style={{ color: WS.muted }} className="text-xs">{ready} of {anims.length} animations drawn</span>}
          </div>
          {anims.length > 0 ? (
            <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }} data-testid="vo-anims">
              {anims.map((a, i) => {
                const k = ANIM[a.state] || ANIM.waiting;
                return (
                  <div key={i} style={{ background: k.bg, border: `1px solid ${a.state === "waiting" ? WS.line : k.color}`, borderRadius: 10, opacity: a.state === "waiting" ? 0.55 : 1 }} className="px-3 py-2 flex flex-col gap-0.5" title={a.note || ""}>
                    <span style={{ color: WS.text }} className="text-[13px] font-semibold leading-snug">{i + 1}. {a.title}</span>
                    <span style={{ color: k.color }} className={`text-[11px] font-semibold ${["designing", "fixing", "checking", "map"].includes(a.state) ? "cs-pulse" : ""}`}>{k.text}</span>
                  </div>
                );
              })}
            </div>
          ) : <span style={{ color: WS.muted }} className="text-[13px]">{sc && sc.final ? "Planning a shot for every line and the few animations it needs…" : "Planned once the script is final."}</span>}
        </section>

        {/* 4. what it looked up */}
        {searches.length > 0 && (
          <section style={{ background: WS.card, border: `1px solid ${WS.line}`, borderRadius: 14 }} className="p-4 flex flex-col gap-2">
            <span style={label}>Looked up · {searches.length}</span>
            <ul className="flex flex-col gap-1">
              {searches.slice(-10).map((q, i) => (
                <li key={i} className="text-[13px] leading-snug" style={{ color: WS.soft }}>“{q.query}”{q.sources ? <span style={{ color: WS.muted }}> · {q.sources}</span> : null}</li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <details>
        <summary style={{ ...label, cursor: "pointer" }} className="select-none">Everything it did · {steps.length} events</summary>
        <div style={{ background: WS.bar, border: `1px solid ${WS.line}`, borderRadius: 14 }} className="mt-2">
          {[...steps].reverse().map((st, i) => (
            <div key={`${st.t}-${st.text}-${i}`} className="flex items-start gap-3 px-4 py-2.5" style={i ? { borderTop: `1px solid ${WS.line}` } : undefined}>
              <span style={{ color: WS.muted, width: 44 }} className="text-xs tabular-nums shrink-0">{clock(st.t)}</span>
              <span className="flex-1 min-w-0">
                <span style={{ color: WS.soft }} className="block text-[13px]">{st.text}</span>
                {st.detail && <span style={{ color: WS.muted }} className="block text-xs mt-0.5">{st.detail}</span>}
              </span>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
