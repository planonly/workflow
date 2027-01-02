import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { COLORS } from "../lib/core";
import { LookNote } from "./AssemblePanel";
import { photoQueries, searchPhotos, bringPhoto } from "../lib/photoSearch";

const OR = "#FF5A26";
const WHEN = [["week", "Past week"], ["month", "Past month"], ["year", "Past year"], ["", "Any time"]];

// Find the photo for one slot without leaving the app: real image results for the shot's own searches, beside the
// note on what the right picture looks like. One click brings it in with its credit. onPick(file, source).
export default function PhotoFinder({ finds, look, label, onPick, again = false }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={(e) => { e.preventDefault(); setOpen(true); }} style={{ borderColor: OR, color: OR }} className="self-start rounded-lg border px-2.5 min-h-[32px] text-xs font-bold" data-testid="find-photos">{again ? "Find another photo" : "Find photos"}</button>
      {open && createPortal(<Finder finds={finds} look={look} label={label} onPick={onPick} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function Finder({ finds, look, label, onPick, onClose }) {
  const qs = photoQueries(finds);
  const [q, setQ] = useState(qs[0] ? qs[0].q : "");
  const [when, setWhen] = useState(qs[0] && qs[0].recent ? "week" : "");
  const [asked, setAsked] = useState(null); // what the results on screen are for
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false), [note, setNote] = useState(""), [err, setErr] = useState("");
  const [more, setMore] = useState(false);
  const [taking, setTaking] = useState(""), [failed, setFailed] = useState({});
  const ctl = useRef(null), alive = useRef(true), box = useRef(null);

  const run = async (query, recent, page = 1) => {
    if (!query.trim()) return;
    if (ctl.current) ctl.current.abort();
    const c = new AbortController(); ctl.current = c;
    setBusy(true); setErr(""); setNote("");
    if (page === 1) { setList([]); setFailed({}); setAsked({ q: query, when: recent, page: 1 }); }
    try {
      let got = await searchPhotos({ q: query, recent, page }, c.signal), used = recent;
      // hardly anything that new: the same search over any time, said plainly
      if (page === 1 && recent && got.length < 4) { const all = await searchPhotos({ q: query, recent: "" }, c.signal); const have = new Set(got.map((x) => x.image)); got = [...got, ...all.filter((x) => !have.has(x.image))]; used = ""; setWhen(""); setNote("Hardly anything that recent, so this is from any time. Check the date on the photo's page."); }
      if (c.signal.aborted) return;
      setList((l) => { const have = new Set(page === 1 ? [] : l.map((x) => x.image)); return [...(page === 1 ? [] : l), ...got.filter((x) => !have.has(x.image))]; });
      setAsked({ q: query, when: used, page }); setMore(got.length > 0 && page < 5);
    } catch (e) { if (e.name !== "AbortError" && !c.signal.aborted) setErr(e.message); }
    finally { if (!c.signal.aborted) setBusy(false); }
  };
  useEffect(() => {
    alive.current = true;
    if (qs[0]) run(qs[0].q, qs[0].recent ? "week" : "");
    if (box.current) box.current.focus();
    const was = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { alive.current = false; if (ctl.current) ctl.current.abort(); document.body.style.overflow = was; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const take = async (r) => {
    if (taking) return;
    setTaking(r.image);
    try { const { file, source } = await bringPhoto(r); if (!alive.current) return; await onPick(file, source); if (alive.current) onClose(); }
    catch (e) { if (alive.current) setFailed((f) => ({ ...f, [r.image]: e.message })); }
    finally { if (alive.current) setTaking(""); }
  };
  const field = { backgroundColor: COLORS.bg, borderColor: COLORS.border, color: COLORS.textPrimary };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6" style={{ backgroundColor: "rgba(0,0,0,0.72)" }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") onClose(); }} onClick={(e) => e.stopPropagation()}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Find photos" style={{ backgroundColor: COLORS.card || "#16171A", borderColor: COLORS.border, maxHeight: "92vh" }} className="w-full max-w-5xl rounded-2xl border p-4 sm:p-5 flex flex-col gap-3 outline-none" data-testid="photo-finder">
        <div className="flex items-start gap-3">
          <p style={{ color: COLORS.textPrimary }} className="text-base font-bold flex-1 min-w-0">Find photos{label ? <span style={{ color: COLORS.textMuted }} className="font-normal"> · {label}</span> : null}</p>
          <button type="button" onClick={onClose} style={{ color: COLORS.textMuted }} className="text-sm font-semibold min-h-[32px] px-2">Close</button>
        </div>
        <LookNote look={look} />
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(q, when); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Who or what, and where: Rubio Paris ceasefire talks" aria-label="Search for" style={field} className="flex-1 min-w-[200px] rounded-lg border px-3 min-h-[40px] text-sm" data-testid="photo-q" />
          <select value={when} onChange={(e) => { setWhen(e.target.value); run(q, e.target.value); }} aria-label="How recent" style={field} className="rounded-lg border px-2 min-h-[40px] text-sm">{WHEN.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          <button type="submit" disabled={!q.trim()} style={{ backgroundColor: OR, color: "#0B0B0C" }} className="rounded-lg px-4 min-h-[40px] text-sm font-bold disabled:opacity-50">Search</button>
        </form>
        {qs.length > 1 && <div className="flex flex-wrap gap-1.5">{qs.map((x) => <button key={x.q} type="button" onClick={() => { const w = x.recent ? "week" : ""; setQ(x.q); setWhen(w); run(x.q, w); }} style={{ backgroundColor: asked && asked.q === x.q ? "rgba(255,90,38,0.14)" : "rgba(255,255,255,0.06)", color: asked && asked.q === x.q ? OR : COLORS.textMuted }} className="rounded-md px-2.5 py-1 text-xs">{x.q}</button>)}</div>}
        <div className="overflow-y-auto min-h-[180px] flex-1 flex flex-col gap-3">
          {note && <p style={{ color: OR }} className="text-xs">{note}</p>}
          {err && <p style={{ color: OR }} className="text-sm font-semibold" role="alert">{err}</p>}
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))" }}>
            {list.map((r) => {
              const small = r.w && r.w < 1000, why = failed[r.image];
              return (
                <div key={r.image} className="flex flex-col gap-1 min-w-0" data-testid="photo-result">
                  <button type="button" onClick={() => take(r)} disabled={!!taking} aria-label={`Use this photo: ${r.title}`} className="relative rounded-lg overflow-hidden flex items-center justify-center focus-visible:ring-2" style={{ height: 136, backgroundColor: "#000", opacity: taking && taking !== r.image ? 0.4 : 1 }}>
                    <img src={r.thumb || r.image} alt="" loading="lazy" referrerPolicy="no-referrer" style={{ maxWidth: "100%", maxHeight: "100%", width: "100%", height: "100%", objectFit: "contain" }} />
                    {taking === r.image && <span className="absolute inset-0 flex items-center justify-center text-sm font-bold" style={{ backgroundColor: "rgba(0,0,0,0.65)", color: "#fff" }}>Adding…</span>}
                  </button>
                  <p style={{ color: COLORS.textPrimary }} className="text-xs leading-snug line-clamp-2">{r.title}</p>
                  <p style={{ color: COLORS.textMuted }} className="text-[11px]">{r.page ? <a href={r.page} target="_blank" rel="noopener noreferrer" className="underline">{r.site}</a> : r.site}{r.w ? ` · ${r.w}×${r.h}` : ""}{small ? <span style={{ color: OR }}> · small</span> : null}</p>
                  {why && <p style={{ color: OR }} className="text-[11px] leading-snug">{why}</p>}
                </div>
              );
            })}
          </div>
          {busy && <p style={{ color: COLORS.textMuted }} className="text-sm">Searching…</p>}
          {!busy && !err && asked && !list.length && <p style={{ color: COLORS.textMuted }} className="text-sm">Nothing found for “{asked.q}”. Try fewer words, or just the name and the place.</p>}
          {!busy && more && list.length > 0 && <button type="button" onClick={() => run(asked.q, asked.when, asked.page + 1)} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className="self-center rounded-lg border px-4 min-h-[36px] text-sm font-semibold">More results</button>}
        </div>
        <p style={{ color: COLORS.textMuted }} className="text-[11px]">Click a photo to add it. Check the credit it comes in with. A credit isn't permission: most news photos belong to AP, Reuters, Getty or the outlet.</p>
      </div>
    </div>
  );
}
