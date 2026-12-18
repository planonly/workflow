import React, { useState, useEffect } from "react";
import { COLORS } from "../lib/core";
import { lookUpVideo, youTubeId } from "../lib/linkInfo";
import { hasTimecodes } from "../lib/ai";

// Where a transcript is from: asked every time a file is added. A YouTube
// link fills in the outlet and name; without a link they're typed.
export default function SourceDialog({ initial, adding, onCancel, onConfirm }) {
  const [outlet, setOutlet] = useState(initial.outlet || "");
  const [name, setName] = useState(initial.name || "");
  const [link, setLink] = useState(initial.link || "");
  const [looking, setLooking] = useState(false);
  useEffect(() => {
    if (!youTubeId(link)) return undefined;
    let live = true; setLooking(true);
    const t = setTimeout(async () => {
      const info = await lookUpVideo(link).catch(() => null);
      if (!live) return;
      setLooking(false);
      if (info) { setOutlet((o) => o.trim() || info.outlet); setName((n) => n.trim() || info.title); }
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [link]); // eslint-disable-line react-hooks/exhaustive-deps
  const field = { background: "#0F1217", border: "1px solid #2A303B", color: "#E8EAED", borderRadius: 10 };
  const ok = outlet.trim().length > 0;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.6)" }} onClick={onCancel} data-testid="source-dialog">
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#14171D", border: "1px solid #262B35", borderRadius: 16, width: "min(560px, 100%)", color: "#E8EAED" }} className="p-5 flex flex-col gap-3.5">
        <div>
          <h2 className="text-lg font-bold">{adding ? "Add a source: where is it from?" : "Where is this transcript from?"}</h2>
          <p style={{ color: "#8A92A0" }} className="text-xs mt-1 break-all">{initial.fileName} · {String(initial.text || "").split(/\s+/).filter(Boolean).length.toLocaleString("en-US")} words{hasTimecodes(initial.text) ? " · timecodes found" : ""}</p>
        </div>
        {Array.isArray(initial.links) && initial.links.length > 0 && (
          <label className="flex flex-col gap-1">
            <span className="text-[13px] font-semibold">Which of the task's videos is it?</span>
            <select value={(initial.links.find((l) => l.url === link) || {}).url || ""} onChange={(e) => { const l = initial.links.find((x) => x.url === e.target.value); if (l) { setLink(l.url); setName(l.label || name); } }}
              style={field} className="px-3 min-h-[42px] text-sm outline-none" data-testid="source-pick-link">
              <option value="">Not one of them</option>
              {initial.links.map((l) => <option key={l.url} value={l.url}>{l.label || l.url}</option>)}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-semibold">Outlet</span>
          <input autoFocus value={outlet} onChange={(e) => setOutlet(e.target.value)} placeholder="e.g. CNN" style={field} className="px-3 min-h-[42px] text-sm outline-none" data-testid="source-outlet" />
          <span style={{ color: "#8A92A0" }} className="text-xs">Who aired it. The narration and the animations credit this name.</span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-semibold">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Capitol Hill reaction segment" style={field} className="px-3 min-h-[42px] text-sm outline-none" data-testid="source-name" />
          <span style={{ color: "#8A92A0" }} className="text-xs">So you can tell which video each clip comes from.</span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-semibold">Link to the video (optional)</span>
          <input value={link} onChange={(e) => setLink(e.target.value.trim())} placeholder="https://www.youtube.com/watch?v=…" style={field} className="px-3 min-h-[42px] text-sm outline-none" data-testid="source-link" />
          <span style={{ color: "#8A92A0" }} className="text-xs">{looking ? "Looking up the video…" : "A YouTube link fills in the outlet and name."}</span>
        </label>
        <div className="flex gap-2 justify-end mt-1">
          <button type="button" onClick={onCancel} style={{ color: "#B4BAC5" }} className="px-4 min-h-[42px] text-sm font-semibold">Cancel</button>
          <button type="button" disabled={!ok} onClick={() => onConfirm({ outlet: outlet.trim(), name: name.trim(), link: /^https?:\/\//.test(link) ? link : "" })}
            style={{ background: COLORS.teal, color: "#04211D", opacity: ok ? 1 : 0.4 }} className="px-5 min-h-[42px] rounded-xl text-sm font-bold" data-testid="source-confirm">{adding ? "Add source" : "Use this transcript"}</button>
        </div>
      </div>
    </div>
  );
}
