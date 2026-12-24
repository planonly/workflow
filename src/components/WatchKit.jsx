import React, { useEffect, useState } from "react";
import { COLORS } from "../lib/core";

// Shared pieces for the two watcher pages (Settings → Watch YouTube, Watch news sites).
// Top to bottom: is it working (and the switch, and the test run), what it has brought
// in lately (the tasks themselves, with their pictures), the sources, and the setup.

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
const DAY = 86400000;

// opens a task in Clip Studio, the same way the task list does
export const openInStudio = (taskId) => {
  try { localStorage.setItem("wfc-studio-task", JSON.stringify({ task: taskId, at: Date.now() })); } catch (e) { /* private mode */ }
  window.open(`${window.location.origin}${window.location.pathname}#/studio`, "wfc-studio");
};

function useTick(on, ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => { if (!on) return undefined; const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [on, ms]);
}

export function Switch({ on, onChange, disabled, label, testid, size = "md" }) {
  const w = size === "sm" ? 34 : 46, h = size === "sm" ? 20 : 26, k = h - 6;
  return (
    <button type="button" role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} data-testid={testid}
      style={{ width: w, height: h, borderRadius: h, backgroundColor: on ? COLORS.teal : "rgba(255,255,255,0.12)", transition: "background-color .2s" }}
      className="relative shrink-0 disabled:opacity-40">
      <span style={{ width: k, height: k, borderRadius: k, top: 3, left: on ? w - k - 3 : 3, transition: "left .2s", backgroundColor: on ? "#0B0A0D" : "rgba(255,255,255,0.75)" }} className="absolute" />
    </button>
  );
}

// ---- the top: working or not, the switch, the test run --------------------------
export function WatchHeader({ title, what, enabled, canEnable, onToggle, running, lastRunAt, lastRunError, everyMin, testLabel, onTest, testDisabled, testDisabledWhy, testPending, msg, testid }) {
  useTick(!!enabled, 1000);
  const next = lastRunAt ? Math.max(0, Math.round((Date.parse(lastRunAt) + everyMin * 60000 - Date.now()) / 1000)) : null;
  const state = !enabled ? { c: COLORS.textMuted, t: "Off", d: "Not making tasks. Switched on, it starts from new uploads; older ones don't flood in." }
    : lastRunError ? { c: COLORS.danger, t: "The last check failed", d: lastRunError }
    : running ? { c: COLORS.teal, t: "Watching", d: `Checked ${ago(lastRunAt)}${next != null ? ` · next check ${next > 0 ? `in ${next >= 60 ? `${Math.floor(next / 60)}:${String(next % 60).padStart(2, "0")}` : `${next}s`}` : "any moment"}` : ""}` }
    : { c: COLORS.orange, t: "Not running", d: lastRunAt ? `No check since ${ago(lastRunAt)}. The watcher may be stopped.` : "Waiting for the watcher's first check." };
  return (
    <section style={card} className="rounded-2xl border p-5 sm:p-6 flex flex-col gap-4" data-testid={testid}>
      <div className="flex items-start gap-4 flex-wrap">
        <div className="flex flex-col gap-1.5 min-w-0 flex-1">
          <h3 style={{ color: COLORS.textPrimary }} className="text-xl font-bold tracking-tight">{title}</h3>
          <div className="flex items-center gap-2.5 min-w-0">
            <span aria-hidden="true" className="relative w-2.5 h-2.5 shrink-0">
              {enabled && running && !lastRunError && <span style={{ backgroundColor: state.c }} className="absolute inset-0 rounded-full animate-ping opacity-60" />}
              <span style={{ backgroundColor: state.c }} className="absolute inset-0 rounded-full" />
            </span>
            <span style={{ color: state.c }} className="text-sm font-bold whitespace-nowrap">{state.t}</span>
            <span style={{ color: COLORS.textMuted }} className="text-[13px] tabular-nums truncate">{state.d}</span>
          </div>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button type="button" onClick={onTest} disabled={testDisabled || testPending} data-testid={`${testid}-test-all`} title={testDisabled ? testDisabledWhy : "Makes a task from the newest item of each source now, labelled \"Test run\", whether the watcher is on or off."}
            style={{ borderColor: "rgba(167,139,250,0.5)", color: COLORS.violet, backgroundColor: "rgba(167,139,250,0.10)" }}
            className="rounded-xl border px-4 min-h-[42px] text-sm font-bold disabled:opacity-45">{testPending ? "Testing…" : testLabel}</button>
          <div style={{ borderColor: enabled ? `${COLORS.teal}66` : COLORS.border, backgroundColor: enabled ? "rgba(45,212,196,0.08)" : COLORS.bg }} className="rounded-xl border pl-3.5 pr-2 min-h-[42px] flex items-center gap-3">
            <span style={{ color: enabled ? COLORS.teal : COLORS.textMuted }} className="text-sm font-bold">{enabled ? "On" : "Off"}</span>
            <Switch on={enabled} onChange={onToggle} disabled={!enabled && !canEnable} label="Make tasks from new uploads" testid={`${testid}-enabled`} />
          </div>
        </div>
      </div>
      <p style={{ color: COLORS.textMuted }} className="text-[13px] leading-relaxed max-w-[640px]">{what}</p>
      {testDisabled && testDisabledWhy && <p style={{ color: COLORS.orange }} className="text-xs">{testDisabledWhy}</p>}
      {msg && <p style={{ color: COLORS.teal }} className="text-[13px] font-semibold">{msg}</p>}
    </section>
  );
}

// ---- a task the watcher made, as a card with its picture ----------------------------
function TaskCard({ task, source, profiles, tag }) {
  const a = task.autoSource || {};
  const p = profiles[task.assignedToUid] || {};
  const who = task.assignedToUid ? p.displayName || p.name || "Someone" : "";
  const st = task.status === "done" ? { t: "Done", c: COLORS.teal } : task.status === "in_progress" ? { t: "In progress", c: COLORS.orange } : null;
  return (
    <button type="button" onClick={() => openInStudio(task.id)} title="Open in Clip Studio"
      style={{ borderColor: tag ? "rgba(167,139,250,0.45)" : COLORS.border, backgroundColor: COLORS.bg }}
      className="rounded-xl border overflow-hidden flex flex-col text-left hover:brightness-125 transition w-[230px] shrink-0 snap-start">
      <div className="relative w-full" style={{ aspectRatio: "16 / 9", backgroundColor: COLORS.bgElevated }}>
        {a.thumbnail && <img src={a.thumbnail} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
        {!a.thumbnail && <span style={{ color: COLORS.textFaint }} className="absolute inset-0 flex items-center justify-center text-xs font-semibold px-3 text-center">{source}</span>}
        {tag && <span style={{ backgroundColor: COLORS.violet, color: "#0B0A0D" }} className="absolute top-2 left-2 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide">{tag}</span>}
        {a.kind === "article" && !a.hasText && <span style={{ backgroundColor: COLORS.orange, color: "#0B0A0D" }} className="absolute top-2 right-2 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide" title="The article's text couldn't be read: paste it in Clip Studio">{a.paywalled ? "Paywalled" : "Link only"}</span>}
        {a.seconds > 0 && <span style={{ backgroundColor: "rgba(0,0,0,0.75)", color: "#fff" }} className="absolute bottom-1.5 right-1.5 rounded px-1 text-[10px] font-semibold tabular-nums">{Math.floor(a.seconds / 60)}:{String(a.seconds % 60).padStart(2, "0")}</span>}
      </div>
      <div className="p-2.5 flex flex-col gap-1 flex-1">
        <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-semibold leading-snug line-clamp-2">{task.title}</span>
        <span style={{ color: COLORS.textMuted }} className="text-[11px] truncate">{source} · {ago(task.createdAt)}</span>
        <span className="flex items-center gap-1.5 mt-auto pt-0.5">
          <span style={{ color: who ? COLORS.textPrimary : COLORS.textFaint }} className="text-[11px] font-semibold truncate">{who || "Unassigned"}</span>
          {st && <span style={{ color: st.c }} className="text-[11px] font-semibold ml-auto">{st.t}</span>}
        </span>
      </div>
    </button>
  );
}

// ---- what it has brought in lately ---------------------------------------------------
export function RecentStrip({ tasks, profiles, sourceOf, emptyText, testid }) {
  const now = Date.now();
  const today = tasks.filter((t) => now - Date.parse(t.createdAt || 0) < DAY && !(t.autoSource && t.autoSource.test)).length;
  const week = tasks.filter((t) => now - Date.parse(t.createdAt || 0) < 7 * DAY && !(t.autoSource && t.autoSource.test)).length;
  const recent = tasks.slice(0, 16);
  return (
    <section style={card} className="rounded-2xl border p-5 sm:p-6 flex flex-col gap-4" data-testid={testid}>
      <div className="flex items-baseline gap-4 flex-wrap">
        <h3 style={{ color: COLORS.textPrimary }} className="text-base font-bold mr-auto">Brought in lately</h3>
        <span style={{ color: COLORS.textMuted }} className="text-[13px]"><b style={{ color: COLORS.textPrimary }} className="tabular-nums">{today}</b> today</span>
        <span style={{ color: COLORS.textMuted }} className="text-[13px]"><b style={{ color: COLORS.textPrimary }} className="tabular-nums">{week}</b> this week</span>
      </div>
      {recent.length ? (
        <div className="flex gap-3 overflow-x-auto pb-1 snap-x" style={{ scrollbarWidth: "thin" }}>
          {recent.map((t) => <TaskCard key={t.id} task={t} source={sourceOf(t)} profiles={profiles} tag={t.autoSource && t.autoSource.test ? "Test run" : ""} />)}
        </div>
      ) : <p style={{ color: COLORS.textMuted }} className="text-[13px]">{emptyText}</p>}
    </section>
  );
}

// ---- the test run: waiting, then what it did ------------------------------------------
export function TestPanel({ pending, askedAt, everyMin, result, sourceOf, onClear, tasksById, profiles, describeMade, testid }) {
  useTick(!!pending);
  if (pending) {
    const waited = askedAt ? Math.max(0, Math.round((Date.now() - Date.parse(askedAt)) / 1000)) : 0;
    const limit = everyMin * 60 + 30;
    const late = waited > limit + 60;
    return (
      <section style={{ ...card, borderColor: late ? `${COLORS.orange}66` : "rgba(167,139,250,0.45)" }} className="rounded-2xl border p-5 flex flex-col gap-3" data-testid={`${testid}-pending`}>
        <div className="flex items-center gap-3">
          <span className="cs-spin" style={{ width: 14, height: 14, borderRadius: 7, border: `2px solid ${late ? COLORS.orange : COLORS.violet}`, borderTopColor: "transparent", display: "inline-block" }} />
          <span style={{ color: COLORS.textPrimary }} className="text-sm font-bold">Test run: waiting for the watcher's next check</span>
          <span style={{ color: COLORS.textMuted }} className="text-xs tabular-nums ml-auto">{waited < 60 ? `${waited}s` : `${Math.floor(waited / 60)}m ${waited % 60}s`}</span>
        </div>
        <div style={{ backgroundColor: "rgba(255,255,255,0.06)" }} className="h-1 rounded-full overflow-hidden">
          <div style={{ width: `${Math.min(96, (waited / limit) * 100)}%`, backgroundColor: late ? COLORS.orange : COLORS.violet, transition: "width 1s linear" }} className="h-full rounded-full" />
        </div>
        <span style={{ color: late ? COLORS.orange : COLORS.textMuted }} className="text-xs leading-relaxed">
          {late ? "This is taking longer than a check should. If nothing comes, the watcher may be stopped." : `It runs within about ${everyMin === 1 ? "a minute" : `${everyMin} minutes`}. You can leave; the result waits here.`}
        </span>
      </section>
    );
  }
  if (!result) return null;
  const made = result.items.filter((i) => i.result === "task");
  const bad = result.items.filter((i) => i.result === "error");
  const skipped = result.items.filter((i) => i.result !== "task" && i.result !== "error");
  const verdict = bad.length ? { c: COLORS.orange, t: `${result.items.length - bad.length} of ${result.items.length} sources worked` } : { c: COLORS.teal, t: made.length ? "Every source worked" : "Nothing new to make" };
  return (
    <section style={{ ...card, borderColor: `${verdict.c}55` }} className="rounded-2xl border p-5 sm:p-6 flex flex-col gap-4" data-testid={`${testid}-result`}>
      <div className="flex items-center gap-3 flex-wrap">
        <span style={{ color: verdict.c }} className="text-base font-bold">Test run · {verdict.t}</span>
        <span style={{ color: COLORS.textMuted }} className="text-[13px]">{ago(result.at)} · {made.length} task{made.length === 1 ? "" : "s"} made{skipped.length ? ` · ${skipped.length} had nothing new` : ""}{bad.length ? ` · ${bad.length} failed` : ""}</span>
        <button type="button" onClick={onClear} style={{ color: COLORS.textMuted, borderColor: COLORS.border }} className="rounded-lg border px-2.5 min-h-[30px] text-xs font-semibold ml-auto hover:opacity-80">Close</button>
      </div>
      {bad.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {bad.map((i, k) => (
            <div key={k} style={{ borderColor: `${COLORS.danger}44`, backgroundColor: "rgba(225,90,90,0.07)" }} className="rounded-lg border px-3 py-2 flex gap-2 text-xs leading-relaxed">
              <b style={{ color: COLORS.textPrimary }} className="shrink-0">{sourceOf(i)}</b><span style={{ color: COLORS.danger }}>{i.error}</span>
            </div>
          ))}
        </div>
      )}
      {result.items.filter((i) => i.problems).map((i, k) => <p key={`w${k}`} style={{ color: COLORS.orange }} className="text-xs leading-relaxed"><b>{sourceOf(i)}</b> worked, but {i.problems}.</p>)}
      {made.length > 0 && <p style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed"><b style={{ color: COLORS.textPrimary }}>{made.length} task{made.length === 1 ? "" : "s"} made</b> from {made.map((i) => sourceOf(i)).join(", ")}. They're first in Brought in lately, tagged Test run.</p>}
      {skipped.length > 0 && (
        <p style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">
          <b style={{ color: COLORS.textPrimary }}>Nothing new from</b> {skipped.map((i) => `${sourceOf(i)}${i.result === "already a task" ? "" : ` (${i.result})`}`).join(", ")}. Their newest was already a task.
        </p>
      )}
    </section>
  );
}

// the small tag a source row shows during and after a test run (only when there's something to say)
export function testChip(item, waiting) {
  if (waiting) return { t: "Testing…", c: COLORS.violet };
  if (item && item.result === "error") return { t: "Test failed", c: COLORS.danger };
  return null;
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

// who gets a source's tasks: a quiet chip, a dropdown only when touched
export function AssigneeChip({ value, editors, onChange, label }) {
  const name = value ? ((editors.find((e) => e.uid === value) || {}).name || "Someone") : "";
  return (
    <label style={{ borderColor: value ? COLORS.border : "transparent", backgroundColor: value ? COLORS.bg : "transparent" }}
      className="relative rounded-lg border px-2 min-h-[30px] flex items-center gap-1.5 cursor-pointer hover:brightness-150 w-[132px] shrink-0" title={label}>
      <span style={{ backgroundColor: value ? COLORS.tealSoft : "rgba(255,255,255,0.06)", color: value ? COLORS.teal : COLORS.textFaint }} className="w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0">{name ? name[0].toUpperCase() : "–"}</span>
      <span style={{ color: value ? COLORS.textPrimary : COLORS.textFaint }} className="text-xs font-semibold truncate">{name || "Unassigned"}</span>
      <span style={{ color: COLORS.textFaint }} className="text-[10px] ml-auto">▾</span>
      <select value={value || ""} onChange={(e) => onChange(e.target.value)} aria-label={label} className="absolute inset-0 opacity-0 cursor-pointer">
        <option value="">Unassigned</option>
        {editors.map((e) => <option key={e.uid} value={e.uid}>{e.name}</option>)}
      </select>
    </label>
  );
}

// a source's tasks in the last week
export const weekCount = (tasks, match) => tasks.filter((t) => match(t) && !(t.autoSource && t.autoSource.test) && Date.now() - Date.parse(t.createdAt || 0) < 7 * DAY).length;

// the one-time setup, folded away once it's done
export function SetupCard({ title = "Setup", done, children, testid }) {
  const [open, setOpen] = useState(!done);
  return (
    <section style={card} className="rounded-2xl border" data-testid={testid}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between gap-3 px-5 sm:px-6 min-h-[52px] text-left">
        <span style={{ color: COLORS.textPrimary }} className="text-sm font-bold">{title}</span>
        <span style={{ color: done ? COLORS.textMuted : COLORS.orange }} className="text-xs font-semibold">{open ? "Hide" : done ? "Done ▾" : "Needs doing ▾"}</span>
      </button>
      {open && <div className="px-5 sm:px-6 pb-6 flex flex-col gap-4">{children}</div>}
    </section>
  );
}
