import React from "react";
import { COLORS } from "../lib/core";

// The live view of a voice-over run: where it is in the pipeline, what the
// model is thinking and writing right now, what it searched, and each
// animation's state. Everything here comes from the run itself.

const WS = { text: "#E8EAED", soft: "#B4BAC5", muted: "#8A92A0", line: "#262B35", bar: "#14171D" };
const label = { color: WS.muted, fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" };

export const VO_STAGES = [
  { key: "script", label: "Research and script", weight: 0.35 },
  { key: "writer", label: "Writer pass", weight: 0.1 },
  { key: "review", label: "Viewer's read", weight: 0.08 },
  { key: "visuals", label: "Planning animations and footage", weight: 0.1 },
  { key: "animations", label: "Drawing the animations", weight: 0.32 },
  { key: "meta", label: "Titles and description", weight: 0.05 },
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

const clock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

// The last sentence or two of the model's running thoughts, without markdown.
function lastThought(text) {
  const t = String(text || "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  if (!t) return "";
  const parts = t.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [t];
  const out = parts.slice(-2).join(" ").trim();
  return out.length > 320 ? `…${out.slice(-320)}` : out;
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

export default function VoProgress({ stages, anims, thought, preview, searches, steps, now, elapsedMs }) {
  const pct = progressOf(stages, anims);
  const ready = anims.filter((a) => ["done", "warn"].includes(a.state)).length;
  const active = VO_STAGES.filter((s) => stages[s.key] && stages[s.key].state === "active");
  const headline = now || (active.length ? active.map((s) => s.label).join(" · ") : "Starting…");
  const think = lastThought(thought);
  return (
    <div className="flex flex-col gap-5" data-testid="vo-progress">
      <div className="flex flex-col gap-2.5">
        <span style={{ color: COLORS.teal }} className="text-xs font-semibold">Now</span>
        <h1 className="text-2xl font-bold" style={{ letterSpacing: "-0.01em", lineHeight: 1.25 }} data-testid="ws-now">{headline}</h1>
        <div className="flex items-center gap-3">
          <div className="relative h-1.5 rounded-full overflow-hidden flex-1" style={{ background: "#1C2028" }}>
            <div className="absolute inset-y-0 left-0 rounded-full transition-all duration-700" style={{ width: `${Math.max(3, pct * 100)}%`, backgroundColor: COLORS.teal }} />
          </div>
          <span style={{ color: WS.muted }} className="text-xs tabular-nums w-10 text-right">{Math.round(pct * 100)}%</span>
        </div>
      </div>

      {/* the pipeline */}
      <ol className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))" }} data-testid="vo-stages">
        {VO_STAGES.map((s) => {
          const st = stages[s.key] || {};
          const state = st.state || "waiting";
          const on = state === "active", done = state === "done", failed = state === "failed";
          const took = st.t0 != null ? ((st.t1 != null ? st.t1 : elapsedMs) - st.t0) : null;
          return (
            <li key={s.key} style={{ background: on ? "rgba(45,212,196,0.07)" : WS.bar, border: `1px solid ${on ? COLORS.teal : WS.line}`, borderRadius: 12 }} className="px-3 py-2.5 flex items-start gap-2.5" data-testid={`vo-stage-${s.key}`}>
              <span style={{ width: 20, height: 20, borderRadius: 10, flex: "none", fontSize: 11, fontWeight: 800, background: done ? COLORS.teal : failed ? "#E24B4A" : "transparent", border: done || failed ? "none" : `2px solid ${on ? COLORS.teal : "#3A4250"}`, color: "#0B0E12" }}
                className={`flex items-center justify-center mt-0.5 ${on ? "cs-pulse" : ""}`}>{done ? "✓" : failed ? "!" : ""}</span>
              <span className="flex-1 min-w-0">
                <span style={{ color: on || done ? WS.text : WS.muted }} className="block text-[13px] font-semibold leading-snug">{s.label}</span>
                <span style={{ color: WS.muted }} className="block text-[11px] tabular-nums mt-0.5">
                  {s.key === "animations" && anims.length ? `${ready} of ${anims.length} ready${took != null ? ` · ${clock(took)}` : ""}` : on ? `working · ${clock(took || 0)}` : done ? `done${took != null ? ` · ${clock(took)}` : ""}` : failed ? "didn't finish" : "waiting"}
                </span>
              </span>
            </li>
          );
        })}
      </ol>

      {/* what the model is thinking and writing */}
      {(think || preview || searches.length > 0) && (
        <div style={{ background: WS.bar, border: `1px solid ${WS.line}`, borderRadius: 14 }} className="px-4 py-3.5 flex flex-col gap-3" data-testid="vo-live">
          {think && (
            <div>
              <p style={label}>Thinking</p>
              <p style={{ color: WS.soft }} className="text-sm leading-relaxed mt-1 italic" data-testid="vo-thought">{think}</p>
            </div>
          )}
          {preview && preview.value && (
            <div>
              <p style={label}>Writing · {preview.field}</p>
              <p style={{ color: WS.text }} className="text-[15px] leading-relaxed mt-1" data-testid="vo-preview">{preview.value}<span className="cs-caret" style={{ color: COLORS.teal }}>▍</span></p>
            </div>
          )}
          {searches.length > 0 && (
            <div>
              <p style={label}>Searched · {searches.length}</p>
              <ul className="flex flex-col gap-1 mt-1">
                {searches.slice(-8).map((q, i) => (
                  <li key={i} className="text-[13px] leading-snug" style={{ color: WS.soft }}>
                    “{q.query}”{q.sources ? <span style={{ color: WS.muted }}> — {q.sources}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* each animation */}
      {anims.length > 0 && (
        <div>
          <p style={label} className="mb-2">Animations · {ready} of {anims.length} ready</p>
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))" }} data-testid="vo-anims">
            {anims.map((a, i) => {
              const k = ANIM[a.state] || ANIM.waiting;
              return (
                <div key={i} style={{ background: k.bg, border: `1px solid ${a.state === "waiting" ? WS.line : k.color}`, borderRadius: 10, opacity: a.state === "waiting" ? 0.6 : 1 }} className="px-3 py-2 flex flex-col gap-0.5" title={a.note || ""}>
                  <span style={{ color: WS.text }} className="text-[13px] font-semibold leading-snug">{i + 1}. {a.title}</span>
                  <span style={{ color: k.color }} className={`text-[11px] font-semibold ${["designing", "fixing", "checking", "map"].includes(a.state) ? "cs-pulse" : ""}`}>{k.text}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <details>
        <summary style={{ ...label, cursor: "pointer" }} className="select-none">Full timeline · {steps.length} events</summary>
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
