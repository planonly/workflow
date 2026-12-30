import React, { useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { COLORS } from "../lib/core";
import { FilesAbout } from "../lib/filesAbout";
import { filesKept, clearKept, storageState, keepSafe } from "../lib/assetStore";

const OR = "#FF5A26";
export const sizeOf = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : `${Math.max(0, Math.round(b / 1e3))} KB`);

// The footage this browser keeps: how much room it takes, whether it's protected, and a way to clear finished videos.
export default function FilesKept({ pkgs = [], bump = 0 }) {
  const about = useContext(FilesAbout);
  const [st, setSt] = useState(null), [kept, setKept] = useState([]), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [note, setNote] = useState("");
  const load = async () => { const [s, k] = await Promise.all([storageState(), filesKept().catch(() => [])]); setSt(s); setKept(k); };
  useEffect(() => { load(); }, [bump, open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!st) return null;
  // one row per video: a task's shared source video sits with the videos made from it
  const rows = Object.values(kept.reduce((m, k) => {
    const a = about(k.pkg) || {}, key = a.key || k.taskId || k.pkg, r = m[key] || (m[key] = { key, pkgs: [], bytes: 0, n: 0, at: 0, title: "", done: false, known: false, here: false });
    r.pkgs.push(k.pkg); r.bytes += k.bytes; r.n += k.n; r.at = Math.max(r.at, k.at); r.title = r.title || a.title || k.title || ""; r.done = r.done || !!a.done; r.known = r.known || !!a.known; r.here = r.here || pkgs.includes(k.pkg); r.first = r.first || k.first;
    return m;
  }, {})).sort((a, b) => b.bytes - a.bytes);
  const all = rows.reduce((n, r) => n + r.bytes, 0), done = rows.filter((r) => r.done && !r.here), free = st.quota ? Math.max(0, st.quota - st.usage) : null, tight = free != null && free < 3e9;
  const clear = async (list) => {
    const what = list.length === 1 ? `"${list[0].title || list[0].first || "this video"}"` : `${list.length} finished videos`;
    if (!window.confirm(`Clear the files kept here for ${what} (${sizeOf(list.reduce((n, r) => n + r.bytes, 0))})?\n\nThis deletes the app's copies in this browser and can't be undone. Your own files on the computer, the edit, the script and the audio all stay. To export again you'd add the files again.`)) return;
    setBusy(true); setNote("");
    try { await clearKept(list.flatMap((r) => r.pkgs)); setNote("Cleared."); } catch (e) { setNote("Couldn't clear them. Reload the page and try again."); }
    await load(); setBusy(false);
  };
  const btn = { style: { color: COLORS.textPrimary, borderColor: COLORS.border }, className: "rounded-lg border px-2.5 py-1 text-xs font-semibold disabled:opacity-40" };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" data-testid="files-kept" style={{ color: COLORS.textMuted }}>
      <span>Kept in this browser: {sizeOf(all)} for {rows.length} video{rows.length === 1 ? "" : "s"}{free != null ? ` · ${sizeOf(free)} free` : ""}</span>
      {!st.safe && all > 0 && <span style={{ color: OR }} data-testid="files-unprotected">Not protected: the browser may delete them if the disk fills up. <button type="button" className="underline" onClick={async () => { const ok = await keepSafe(); setNote(ok ? "Protected." : "The browser said no. Bookmark or install the app, then try again; until then, keep your originals."); load(); }}>Protect them</button></span>}
      {tight && <span style={{ color: OR }}>Space is running low.</span>}
      <button type="button" onClick={() => setOpen(true)} className="underline" data-testid="files-manage">Manage</button>
      {note && !open && <span>{note}</span>}
      {open && createPortal((
        <div className="fixed inset-0 flex items-center justify-center p-4" style={{ zIndex: 9000, backgroundColor: "rgba(0,0,0,0.66)" }} onPointerDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }} role="dialog" aria-modal="true" aria-label="Files kept in this browser" data-testid="files-dialog">
          <div style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border, width: "min(720px, 100%)", maxHeight: "86vh" }} className="rounded-2xl border flex flex-col overflow-hidden">
            <div className="p-4 border-b flex items-start gap-3" style={{ borderColor: COLORS.border }}>
              <div className="flex-1"><p style={{ color: COLORS.textPrimary }} className="text-base font-bold">Files kept in this browser</p>
                <p style={{ color: COLORS.textMuted }} className="text-xs mt-0.5">{sizeOf(all)} in all{free != null ? `, ${sizeOf(free)} free` : ""}. {st.safe ? "Protected: the browser won't delete them by itself." : "Not protected yet."} They are only on this computer.</p></div>
              <button type="button" onClick={() => setOpen(false)} style={{ color: COLORS.textMuted }} className="text-sm font-semibold px-2 py-1">Close</button>
            </div>
            <div className="overflow-y-auto p-3 flex flex-col gap-1.5">
              {!rows.length && <p style={{ color: COLORS.textMuted }} className="text-sm p-2">Nothing kept yet.</p>}
              {rows.map((r) => (
                <div key={r.key} className="flex items-center gap-3 rounded-lg px-3 py-2" style={{ backgroundColor: "rgba(255,255,255,0.03)" }} data-testid="files-row">
                  <div className="min-w-0 flex-1"><p style={{ color: COLORS.textPrimary }} className="text-sm font-semibold truncate">{r.title || r.first || "A video"}</p>
                    <p style={{ color: COLORS.textMuted }} className="text-xs">{r.here ? "Open now" : r.done ? "Finished" : r.known ? "Not finished" : "Older video"} · {r.n} file{r.n === 1 ? "" : "s"}{r.at ? ` · last added ${new Date(r.at).toLocaleDateString()}` : ""}</p></div>
                  <span style={{ color: COLORS.textPrimary, fontVariantNumeric: "tabular-nums" }} className="text-sm font-bold shrink-0">{sizeOf(r.bytes)}</span>
                  <button type="button" disabled={busy || r.here} onClick={() => clear([r])} title={r.here ? "This is the video you have open" : undefined} {...btn}>Clear</button>
                </div>
              ))}
            </div>
            <div className="p-4 border-t flex flex-wrap items-center gap-3" style={{ borderColor: COLORS.border }}>
              <button type="button" disabled={busy || !done.length} onClick={() => clear(done)} data-testid="files-clear-done" style={done.length ? { backgroundColor: OR, color: "#0B0B0C" } : { borderColor: COLORS.border, color: COLORS.textMuted }} className="rounded-lg border border-transparent px-3 py-2 text-sm font-bold disabled:opacity-50">{done.length ? `Clear ${done.length} finished video${done.length > 1 ? "s" : ""} (${sizeOf(done.reduce((n, r) => n + r.bytes, 0))})` : "No finished videos to clear"}</button>
              <span style={{ color: COLORS.textMuted }} className="text-xs flex-1 min-w-[200px]">{note || "A video counts as finished when its task is marked done."}</span>
            </div>
          </div>
        </div>
      ), document.body)}
    </div>
  );
}
