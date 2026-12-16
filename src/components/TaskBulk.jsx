import React, { useState, useEffect, useRef } from "react";
import { COLORS } from "../lib/core";
import { X } from "./Icon";

// Selecting several tasks and changing them together. The Tasks screen owns
// which tasks are selected and what each action does; this file is the parts
// you see: the checkbox, the bar, and the note with Undo.

export const countOf = (n) => `${n} task${n === 1 ? "" : "s"}`;

// onToggle(shiftKey): shift-click picks everything since the last tick.
export function TaskCheck({ checked, some = false, onToggle, label, testid }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = some && !checked; }, [some, checked]);
  return (
    <label className="w-8 h-9 flex items-center justify-center shrink-0 cursor-pointer select-none" onClick={(e) => e.stopPropagation()}>
      <input ref={ref} type="checkbox" checked={checked} aria-label={label} data-testid={testid}
        onChange={(e) => onToggle(!!e.nativeEvent.shiftKey)} style={{ accentColor: COLORS.teal }} className="w-[18px] h-[18px] cursor-pointer" />
    </label>
  );
}

const ctl = "min-h-[38px] rounded-lg border px-3 text-[13px] font-semibold outline-none focus:ring-2";
const ctlStyle = { backgroundColor: COLORS.bgCard, borderColor: COLORS.border, color: COLORS.textPrimary };
const goStyle = { backgroundColor: COLORS.teal, borderColor: COLORS.teal, color: "#04211D" };

export function BulkBar({ count, total, onToggleAll, onClear, teamMembers, channels, onAssign, onStatus, onTop, onFields, onSkip, onDelete }) {
  const [panel, setPanel] = useState(null); // null | "edit" | "delete"
  const [channelId, setChannelId] = useState("");
  const [dueMode, setDueMode] = useState("");
  const [due, setDue] = useState("");
  // a changed selection closes the delete question, so it can never be
  // answered for a different set of tasks than the one it asked about
  useEffect(() => { setPanel((p) => (count === 0 || p === "delete" ? null : p)); }, [count]);
  const fields = { ...(channelId ? { channelId } : {}), ...(dueMode === "clear" ? { dueDate: null } : dueMode === "set" && due ? { dueDate: due } : {}) };
  const ready = Object.keys(fields).length > 0 && !(dueMode === "set" && !due);
  const toggle = (p) => setPanel(panel === p ? null : p);
  const apply = () => { onFields(fields); setPanel(null); setChannelId(""); setDueMode(""); setDue(""); };
  if (!total && !count) return null;
  return (
    <div style={{ backgroundColor: count ? "#10201F" : COLORS.bg, borderColor: count ? COLORS.teal : COLORS.border }}
      className={`border-b px-4 sm:px-6 py-2 flex flex-col gap-2 ${count ? "sticky top-0 z-30" : ""}`} data-testid="bulk-bar">
      <div className="flex flex-wrap items-center gap-2 min-h-[38px]">
        <div className="flex items-center gap-1 mr-auto">
          <TaskCheck checked={count > 0 && count >= total} some={count > 0} onToggle={onToggleAll} label="Select all tasks" testid="select-all" />
          <span style={{ color: count ? COLORS.textPrimary : COLORS.textMuted }} className="text-[13px] font-semibold" role="status" data-testid="bulk-count">
            {count ? `${count} selected` : `Select all ${total}`}
          </span>
          {count > 0 && count < total && <button type="button" onClick={() => onToggleAll()} style={{ color: COLORS.teal }} className="min-h-[38px] px-2 text-[13px] font-semibold">Select all {total}</button>}
        </div>
        {count > 0 && (
          <React.Fragment>
            <select value="" onChange={(e) => e.target.value && onAssign(e.target.value)} aria-label="Assign selected tasks" data-testid="bulk-assign" style={ctlStyle} className={ctl}>
              <option value="">Assign to…</option>
              {teamMembers.map((m) => <option key={m.uid} value={m.uid}>{m.name}</option>)}
            </select>
            <select value="" onChange={(e) => e.target.value && onStatus(e.target.value)} aria-label="Set status of selected tasks" data-testid="bulk-status" style={ctlStyle} className={ctl}>
              <option value="">Set status…</option>
              <option value="pending">Pending</option><option value="in_progress">In progress</option><option value="done">Done</option>
            </select>
            <button type="button" onClick={onTop} title="To the top of each editor's own queue" data-testid="bulk-top" style={ctlStyle} className={ctl}>Move to top</button>
            <button type="button" onClick={() => toggle("edit")} aria-expanded={panel === "edit"} data-testid="bulk-edit" style={ctlStyle} className={ctl}>Edit details</button>
            <button type="button" onClick={onSkip} title="Off every list; restore from Skipped" data-testid="bulk-skip" style={ctlStyle} className={ctl}>Skip</button>
            <button type="button" onClick={() => toggle("delete")} aria-expanded={panel === "delete"} data-testid="bulk-delete" style={{ ...ctlStyle, color: "#F08A8A" }} className={ctl}>Delete</button>
            <button type="button" onClick={onClear} aria-label="Clear selection" data-testid="bulk-clear" style={{ ...ctlStyle, color: COLORS.textMuted }} className={ctl}><X size={14} /></button>
          </React.Fragment>
        )}
      </div>
      {count > 0 && panel === "edit" && (
        <div className="flex flex-wrap items-center gap-2" data-testid="bulk-edit-panel">
          <select value={channelId} onChange={(e) => setChannelId(e.target.value)} aria-label="Channel" data-testid="bulk-channel" style={ctlStyle} className={ctl}>
            <option value="">Channel: no change</option>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={dueMode} onChange={(e) => setDueMode(e.target.value)} aria-label="Due date" data-testid="bulk-due-mode" style={ctlStyle} className={ctl}>
            <option value="">Due date: no change</option><option value="set">Set due date</option><option value="clear">Remove due date</option>
          </select>
          {dueMode === "set" && <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="New due date" data-testid="bulk-due" style={{ ...ctlStyle, colorScheme: "dark" }} className={ctl} />}
          <button type="button" disabled={!ready} onClick={apply} data-testid="bulk-apply" style={goStyle} className={`${ctl} disabled:opacity-40`}>Apply to {countOf(count)}</button>
        </div>
      )}
      {count > 0 && panel === "delete" && (
        <div className="flex flex-wrap items-center gap-2" role="alert" data-testid="bulk-delete-panel">
          <span style={{ color: COLORS.textPrimary }} className="text-[13px]">Delete {countOf(count)} for good? This can't be undone.</span>
          <button type="button" onClick={() => setPanel(null)} style={ctlStyle} className={ctl}>Keep</button>
          <button type="button" onClick={onDelete} data-testid="bulk-delete-yes" style={{ ...ctlStyle, borderColor: COLORS.danger, color: "#F08A8A" }} className={ctl}>Delete {countOf(count)}</button>
        </div>
      )}
    </div>
  );
}

export function BulkNote({ note, onUndo, onClose }) {
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(onClose, 15000);
    return () => clearTimeout(t);
  }, [note]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!note) return null;
  return (
    <div className="fixed bottom-5 left-0 right-0 z-30 flex justify-center px-4 pointer-events-none">
      <div role="status" data-testid="bulk-note" style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border, color: COLORS.textPrimary }}
        className="pointer-events-auto rounded-xl border pl-4 pr-2 py-2 flex items-center gap-3 text-[13px] font-semibold">
        {note.text}
        {note.undo && <button type="button" onClick={onUndo} data-testid="bulk-undo" style={{ color: COLORS.teal }} className="min-h-[36px] px-2">Undo</button>}
        <button type="button" onClick={onClose} aria-label="Dismiss" style={{ color: COLORS.textMuted }} className="min-h-[36px] px-2"><X size={13} /></button>
      </div>
    </div>
  );
}
