import React, { useEffect, useState } from "react";
import { COLORS } from "../lib/core";

// Shared pieces for the two watcher pages (Settings → Watch YouTube, Watch news sites):
// a status header with the switch and the test run, the test run's progress and
// result, a compact source list, and the one-time setup tucked at the bottom.

export const ago = (iso) => {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
export const field = { backgroundColor: COLORS.bg, borderColor: COLORS.border, color: COLORS.textPrimary };
export const sel = "rounded-lg border px-2.5 min-h-[34px] text-[13px] outline-none focus:ring-2 focus:ring-[rgba(45,212,196,0.35)] min-w-0";
const card = { backgroundColor: COLORS.bgCard, borderColor: COLORS.border };

// opens a task in Clip Studio, the same way the task list does
export const openInStudio = (taskId) => {
  try { localStorage.setItem("wfc-studio-task", JSON.stringify({ task: taskId, at: Date.now() })); } catch (e) { /* private mode */ }
  window.open(`${window.location.origin}${window.location.pathname}#/studio`, "wfc-studio");
};

export function Switch({ on, onChange, disabled, label, testid, size = "md" }) {
  const w = size === "sm" ? 34 : 44, h = size === "sm" ? 20 : 26, k = h - 6;
  return (
    <button type="button" role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} data-testid={testid}
      style={{ width: w, height: h, borderRadius: h, backgroundColor: on ? COLORS.teal : "rgba(255,255,255,0.12)", transition: "background-color .2s" }}
      className="relative shrink-0 disabled:opacity-40">
      <span style={{ width: k, height: k, borderRadius: k, top: 3, left: on ? w - k - 3 : 3, transition: "left .2s", backgroundColor: on ? "#0B0A0D" : "rgba(255,255,255,0.75)" }} className="absolute" />
    </button>
  );
}

function useTick(on, ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => { if (!on) return undefined; const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [on, ms]);
}

// the top of the page: is it working, the switch, the numbers, and the test run
export function WatchHeader({ title, what, enabled, canEnable, enableHint, onToggle, running, lastRunAt, lastRunError, everyMin, stats = [], testLabel, onTest, testDisabled, testDisabledWhy, testPending, msg, testid }) {
  useTick(true, 15000);
  const state = !enabled ? { c: COLORS.textMuted, t: "Off", d: "No tasks are being made." }
    : lastRunError ? { c: COLORS.danger, t: "Check failed", d: lastRunError }
    : running ? { c: COLORS.teal, t: "Watching", d: `Checked ${ago(lastRunAt)} · every ${everyMin === 1 ? "minute" : `${everyMin} minutes`}` }
    : { c: COLORS.orange, t: "Not running", d: lastRunAt ? `The last check was ${ago(lastRunAt)}. The watcher may be stopped.` : "Waiting for the watcher's first check." };
  return (
    <section style={card} className="rounded-2xl border p-5 sm:p-6 flex flex-col gap-5" data-testid={testid}>
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex flex-col gap-1 min-w-0 max-w-[560px]">
          <h3 style={{ color: COLORS.textPrimary }} className="text-lg font-bold">{title}</h3>
          <p style={{ color: COLORS.textMuted }} className="text-[13px] leading-relaxed">{what}</p>
        </div>
        <div className="flex items-center gap-3">
          <span style={{ color: enabled ? COLORS.textPrimary : COLORS.textMuted }} className="text-sm font-semibold">{enabled ? "On" : "Off"}</span>
          <Switch on={enabled} onChange={onToggle} disabled={!enabled && !canEnable} label="Make tasks from new uploads" testid={`${testid}-enabled`} />
        </div>
      </div>
      <div className="flex items-stretch gap-3 flex-wrap">
        <div style={{ borderColor: `${state.c}55`, backgroundColor: `${state.c}10` }} className="rounded-xl border px-4 py-3 flex items-center gap-3 flex-1 min-w-[240px]">
          <span aria-hidden="true" style={{ backgroundColor: state.c, boxShadow: enabled && running && !lastRunError ? `0 0 0 4px ${state.c}22` : "none" }} className="w-2.5 h-2.5 rounded-full shrink-0" />
          <div className="flex flex-col min-w-0">
            <span style={{ color: state.c }} className="text-sm font-bold">{state.t}</span>
            <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">{state.d}</span>
          </div>
        </div>
        {stats.map((s) => (
          <div key={s.label} style={{ borderColor: COLORS.border }} className="rounded-xl border px-4 py-3 flex flex-col justify-center min-w-[104px]">
            <span style={{ color: s.tone || COLORS.textPrimary }} className="text-xl font-bold tabular-nums leading-none">{s.n}</span>
            <span style={{ color: COLORS.textMuted }} className="text-xs mt-1">{s.label}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        <button type="button" onClick={onTest} disabled={testDisabled || testPending} data-testid={`${testid}-test-all`}
          style={{ borderColor: COLORS.violet, color: testPending ? COLORS.textMuted : COLORS.violet, backgroundColor: "rgba(167,139,250,0.08)" }}
          className="rounded-xl border px-4 min-h-[42px] text-sm font-bold disabled:opacity-50">{testPending ? "Test run waiting…" : testLabel}</button>
        <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed max-w-[460px]">
          {testDisabled && testDisabledWhy ? testDisabledWhy : "Makes a task from the newest item of each source now, labelled \"Test run\", whether the watcher is on or off."}
        </span>
        {msg && <span style={{ color: COLORS.teal }} className="text-[13px] font-semibold ml-auto">{msg}</span>}
      </div>
    </section>
  );
}

// the test run: waiting for the watcher, then what it made, what it skipped and what went wrong
export function TestPanel({ pending, askedAt, everyMin, result, sourceOf, onClear, describeMade, testid }) {
  useTick(!!pending);
  if (pending) {
    const waited = askedAt ? Math.max(0, Math.round((Date.now() - Date.parse(askedAt)) / 1000)) : 0;
    const limit = everyMin * 60 + 30;
    const pct = Math.min(96, (waited / limit) * 100);
    const late = waited > limit + 60;
    return (
      <section style={{ ...card, borderColor: late ? `${COLORS.orange}66` : "rgba(167,139,250,0.45)" }} className="rounded-2xl border p-5 flex flex-col gap-3" data-testid={`${testid}-pending`}>
        <div className="flex items-center gap-3">
          <span className="cs-spin" style={{ width: 14, height: 14, borderRadius: 7, border: `2px solid ${COLORS.violet}`, borderTopColor: "transparent", display: "inline-block" }} />
          <span style={{ color: COLORS.textPrimary }} className="text-sm font-bold">Test run waiting for the watcher</span>
          <span style={{ color: COLORS.textMuted }} className="text-xs tabular-nums ml-auto">asked {waited < 60 ? `${waited}s` : `${Math.floor(waited / 60)}m ${waited % 60}s`} ago</span>
        </div>
        <div style={{ backgroundColor: "rgba(255,255,255,0.06)" }} className="h-1.5 rounded-full overflow-hidden">
          <div style={{ width: `${pct}%`, backgroundColor: late ? COLORS.orange : COLORS.violet, transition: "width 1s linear" }} className="h-full rounded-full" />
        </div>
        <span style={{ color: late ? COLORS.orange : COLORS.textMuted }} className="text-xs leading-relaxed">
          {late ? "This is taking longer than the watcher's check. If it doesn't finish, the watcher may be stopped." : `The watcher does it at its next check, within about ${everyMin === 1 ? "a minute" : `${everyMin} minutes`}. You can leave this page; the result waits here.`}
        </span>
      </section>
    );
  }
  if (!result) return null;
  const made = result.items.filter((i) => i.result === "task");
  const bad = result.items.filter((i) => i.result === "error");
  const skipped = result.items.filter((i) => i.result !== "task" && i.result !== "error");
  return (
    <section style={card} className="rounded-2xl border p-5 flex flex-col gap-4" data-testid={`${testid}-result`}>
      <div className="flex items-center gap-3 flex-wrap">
        <span style={{ color: COLORS.textPrimary }} className="text-sm font-bold">Test run {ago(result.at)}</span>
        <span style={{ color: COLORS.teal, borderColor: `${COLORS.teal}55` }} className="rounded-full border px-2.5 py-0.5 text-xs font-semibold">{made.length} task{made.length === 1 ? "" : "s"} made</span>
        {skipped.length > 0 && <span style={{ color: COLORS.textMuted, borderColor: COLORS.border }} className="rounded-full border px-2.5 py-0.5 text-xs font-semibold">{skipped.length} skipped</span>}
        {bad.length > 0 && <span style={{ color: COLORS.danger, borderColor: `${COLORS.danger}55` }} className="rounded-full border px-2.5 py-0.5 text-xs font-semibold">{bad.length} problem{bad.length === 1 ? "" : "s"}</span>}
        <button type="button" onClick={onClear} style={{ color: COLORS.textMuted }} className="text-xs font-semibold ml-auto hover:opacity-80">Hide</button>
      </div>
      {bad.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {bad.map((i, k) => (
            <div key={k} style={{ borderColor: `${COLORS.danger}44`, backgroundColor: "rgba(239,68,68,0.06)" }} className="rounded-lg border px-3 py-2 text-xs leading-relaxed">
              <b style={{ color: COLORS.textPrimary }}>{sourceOf(i)}</b> <span style={{ color: COLORS.danger }}>{i.error}</span>
            </div>
          ))}
        </div>
      )}
      {made.length > 0 && (
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))" }}>
          {made.map((i, k) => (
            <div key={k} style={{ borderColor: COLORS.border, backgroundColor: COLORS.bg }} className="rounded-xl border p-3 flex flex-col gap-1.5">
              <span style={{ color: COLORS.textMuted }} className="text-[11px] font-semibold uppercase tracking-wide">{sourceOf(i)}</span>
              <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-semibold leading-snug line-clamp-2">{i.title}</span>
              {describeMade && describeMade(i) && <span style={{ color: COLORS.textMuted }} className="text-[11px] leading-snug">{describeMade(i)}</span>}
              {i.taskId && <button type="button" onClick={() => openInStudio(i.taskId)} style={{ color: COLORS.teal }} className="text-xs font-semibold text-left mt-auto hover:underline">Open in Clip Studio</button>}
            </div>
          ))}
        </div>
      )}
      {skipped.length > 0 && (
        <p style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">
          <b>Skipped:</b> {skipped.map((i) => `${sourceOf(i)} (${i.result === "already a task" ? "its newest is already a task" : i.result})`).join(" · ")}
        </p>
      )}
    </section>
  );
}

// the small result chip a source row shows after a test run
export function testChip(item, waiting) {
  if (waiting) return { t: "Testing…", c: COLORS.violet };
  if (!item) return null;
  if (item.result === "task") return null; // the result panel above shows what was made
  if (item.result === "error") return { t: "Test: problem", c: COLORS.danger };
  return { t: "Test: skipped", c: COLORS.textMuted };
}

export function Pills({ value, onChange, options }) {
  return (
    <div style={{ backgroundColor: COLORS.bg, borderColor: COLORS.border }} className="rounded-xl border p-1 flex gap-1">
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)} aria-pressed={value === o.id}
          style={{ backgroundColor: value === o.id ? COLORS.bgElevated : "transparent", color: value === o.id ? COLORS.textPrimary : COLORS.textMuted }}
          className="rounded-lg px-3 min-h-[30px] text-xs font-semibold whitespace-nowrap">{o.label}{o.n != null && <span style={{ color: o.tone || COLORS.textFaint }} className="ml-1.5 tabular-nums">{o.n}</span>}</button>
      ))}
    </div>
  );
}

// the one-time setup, folded away once it's done
export function SetupCard({ title = "Setup", done, children, testid }) {
  const [open, setOpen] = useState(!done);
  return (
    <section style={card} className="rounded-2xl border" data-testid={testid}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between gap-3 px-5 sm:px-6 min-h-[56px] text-left">
        <span style={{ color: COLORS.textPrimary }} className="text-sm font-bold">{title}</span>
        <span style={{ color: COLORS.textMuted }} className="text-xs font-semibold">{open ? "Hide" : done ? "Done · show" : "Needs doing · show"}</span>
      </button>
      {open && <div className="px-5 sm:px-6 pb-6 flex flex-col gap-4">{children}</div>}
    </section>
  );
}
