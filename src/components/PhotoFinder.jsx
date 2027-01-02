import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { COLORS } from "../lib/core";
import { LookNote } from "./AssemblePanel";
import { photoQueries, searchPhotos, bringPhoto, forEditing } from "../lib/photoSearch";

const OR = "#FF5A26";
const STEP = 24;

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

function usePhotoSearch() {
  const [asked, setAsked] = useState(""); // what the results on screen are for
  const [list, setList] = useState([]), [shown, setShown] = useState(STEP);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const ctl = useRef(null);
  useEffect(() => () => { if (ctl.current) ctl.current.abort(); }, []);
  const run = async (query) => {
    if (!query.trim()) return;
    if (ctl.current) ctl.current.abort();
    const c = new AbortController(); ctl.current = c;
    setBusy(true); setErr(""); setList([]); setShown(STEP); setAsked(query);
    try { const got = await searchPhotos(query, c.signal); if (!c.signal.aborted) setList(got); }
    catch (e) { if (e.name !== "AbortError" && !c.signal.aborted) setErr(e.message); }
    finally { if (!c.signal.aborted) setBusy(false); }
  };
  return { asked, list, shown, busy, err, run, more: () => setShown((n) => n + STEP) };
}

// Tools → Photos: the same search with a page of its own, for anything that isn't a slot yet: look around, open one
// large, and take it as a file Premiere can read, with its credit ready to paste.
const RECENT = "photoSearches";
const readRecent = () => { try { const x = JSON.parse(localStorage.getItem(RECENT) || "[]"); return Array.isArray(x) ? x.filter((v) => typeof v === "string").slice(0, 8) : []; } catch (e) { return []; } };
export function PhotosPage() {
  const { asked, list, shown, busy, err, run, more } = usePhotoSearch();
  const [q, setQ] = useState(""), [open, setOpen] = useState(null), [recent, setRecent] = useState(readRecent);
  const go = (x) => { const v = x.trim(); if (!v) return; setQ(v); setOpen(null); run(v); setRecent((l) => { const n = [v, ...l.filter((y) => y.toLowerCase() !== v.toLowerCase())].slice(0, 8); try { localStorage.setItem(RECENT, JSON.stringify(n)); } catch (e) { /* private mode */ } return n; }); };
  return (
    <div className="flex flex-col gap-4" data-testid="photos-page">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); go(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder="Who or what, and where: Rubio Paris ceasefire talks" aria-label="Search for photos" style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border, color: COLORS.textPrimary }} className="flex-1 min-w-0 rounded-xl border px-4 min-h-[48px] text-base" data-testid="photos-q" />
        <button type="submit" disabled={!q.trim() || busy} style={{ backgroundColor: OR, color: "#0B0B0C" }} className="rounded-xl px-5 min-h-[48px] text-sm font-bold disabled:opacity-50">{busy ? "Searching…" : "Search"}</button>
      </form>
      {recent.length > 0 && <div className="flex flex-wrap items-center gap-1.5"><span style={{ color: COLORS.textMuted }} className="text-xs">Recent:</span>{recent.map((x) => <button key={x} type="button" onClick={() => go(x)} style={{ backgroundColor: asked === x ? "rgba(255,90,38,0.14)" : "rgba(255,255,255,0.06)", color: asked === x ? OR : COLORS.textMuted }} className="rounded-md px-2.5 py-1 text-xs">{x}</button>)}</div>}
      {err && <p style={{ color: OR }} className="text-sm font-semibold" role="alert">{err}</p>}
      {!asked && !err && <p style={{ color: COLORS.textMuted }} className="text-sm">Search the web for a photo, news sites included. Names, places and events work best: three to six words.</p>}
      <div className={open ? "grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] items-start" : ""}>
        <div className="grid gap-3 order-2 lg:order-1" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))" }}>
          {list.slice(0, shown).map((r) => (
            <button key={r.image} type="button" onClick={() => setOpen(r)} aria-pressed={open === r} className="text-left flex flex-col gap-1 min-w-0" data-testid="photos-result">
              <span className="block w-full rounded-lg overflow-hidden" style={{ height: 150, backgroundColor: "#000", outline: open === r ? `2px solid ${OR}` : "none", outlineOffset: 2 }}><img src={r.thumb || r.image} alt="" loading="lazy" referrerPolicy="no-referrer" style={{ width: "100%", height: "100%", objectFit: "contain" }} /></span>
              <span style={{ color: COLORS.textPrimary }} className="text-xs leading-snug line-clamp-2">{r.title}</span>
              <span style={{ color: COLORS.textMuted }} className="text-[11px]">{r.site}{r.w ? ` · ${r.w}×${r.h}` : ""}{r.w && r.w < 1000 ? <span style={{ color: OR }}> · small</span> : null}</span>
            </button>
          ))}
        </div>
        {open && <PhotoDetail key={open.image} r={open} onClose={() => setOpen(null)} />}
      </div>
      {!busy && !err && asked && !list.length && <p style={{ color: COLORS.textMuted }} className="text-sm">Nothing found for “{asked}”. Try fewer words, or just the name and the place.</p>}
      {!busy && list.length > shown && <button type="button" onClick={more} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className="self-center rounded-lg border px-4 min-h-[40px] text-sm font-semibold">More results</button>}
      <p style={{ color: COLORS.textMuted }} className="text-xs">A credit isn't permission: most news photos belong to AP, Reuters, Getty or the outlet. Results from <a href="https://search.brave.com" target="_blank" rel="noopener noreferrer" className="underline">Brave Search</a>.</p>
    </div>
  );
}

function PhotoDetail({ r, onClose }) {
  const [src, setSrc] = useState(r.image);
  const [state, setState] = useState(""), [got, setGot] = useState(null), [copied, setCopied] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const save = async () => {
    setState("busy");
    try {
      const x = got || await bringPhoto(r);
      const file = await forEditing(x.file);
      if (!alive.current) return;
      const u = URL.createObjectURL(file), a = document.createElement("a");
      a.href = u; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 20000);
      setGot(x); setState("done");
    } catch (e) { if (alive.current) setState(e.message); }
  };
  const btn = "rounded-lg px-3 min-h-[40px] text-sm font-bold inline-flex items-center justify-center";
  return (
    <aside style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="order-1 lg:order-2 lg:sticky lg:top-4 rounded-2xl border p-4 flex flex-col gap-3" data-testid="photo-detail">
      <div className="rounded-lg overflow-hidden flex items-center justify-center" style={{ background: r.thumb ? `#000 url("${r.thumb}") center / contain no-repeat` : "#000", minHeight: 200 }}><img src={src} alt="" referrerPolicy="no-referrer" onError={() => { if (src !== r.thumb && r.thumb) setSrc(r.thumb); }} style={{ maxWidth: "100%", maxHeight: 360 }} /></div>
      <p style={{ color: COLORS.textPrimary }} className="text-sm font-semibold leading-snug">{r.title}</p>
      <p style={{ color: COLORS.textMuted }} className="text-xs">{r.site}{r.w ? ` · ${r.w}×${r.h}` : ""}{r.w && r.w < 1000 ? <span style={{ color: OR }}> · small: it will look soft full screen</span> : null}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={save} disabled={state === "busy"} style={{ backgroundColor: OR, color: "#0B0B0C" }} className={`${btn} flex-1 disabled:opacity-60`} data-testid="photo-download">{state === "busy" ? "Downloading…" : state === "done" ? "Download again" : "Download"}</button>
        {r.page && <a href={r.page} target="_blank" rel="noopener noreferrer" style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className={`${btn} border`}>Open its page</a>}
      </div>
      {got && (
        <div className="flex flex-col gap-1" data-testid="photo-credit">
          <div className="flex items-center gap-2"><span style={{ color: COLORS.textPrimary }} className="text-sm flex-1 min-w-0"><b>Credit:</b> {got.source}</span>
            <button type="button" onClick={() => navigator.clipboard.writeText(got.source).then(() => setCopied(true)).catch(() => {})} style={{ color: OR }} className="text-xs font-bold underline">{copied ? "Copied" : "Copy"}</button></div>
          {!got.exact && <p style={{ color: OR }} className="text-xs">That's only the site. Its page may name the photographer or agency.</p>}
        </div>
      )}
      {state && !["busy", "done"].includes(state) && <p style={{ color: OR }} className="text-xs font-semibold" role="alert">{state}</p>}
      <p style={{ color: COLORS.textMuted }} className="text-xs">Open its page to check when it was taken.</p>
      <button type="button" onClick={onClose} style={{ color: COLORS.textMuted }} className="self-start text-xs underline">Close</button>
    </aside>
  );
}

function Finder({ finds, look, label, onPick, onClose }) {
  const qs = photoQueries(finds);
  const [q, setQ] = useState(qs[0] ? qs[0].q : "");
  const { asked, list, shown, busy, err, run, more } = usePhotoSearch();
  const [taking, setTaking] = useState(""), [failed, setFailed] = useState({});
  const alive = useRef(true), box = useRef(null);
  useEffect(() => {
    alive.current = true;
    if (qs[0]) run(qs[0].q);
    if (box.current) box.current.focus();
    const was = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { alive.current = false; document.body.style.overflow = was; };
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
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setFailed({}); run(q); }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Who or what, and where: Rubio Paris ceasefire talks" aria-label="Search for" style={field} className="flex-1 min-w-[200px] rounded-lg border px-3 min-h-[40px] text-sm" data-testid="photo-q" />
          <button type="submit" disabled={!q.trim()} style={{ backgroundColor: OR, color: "#0B0B0C" }} className="rounded-lg px-4 min-h-[40px] text-sm font-bold disabled:opacity-50">Search</button>
        </form>
        {qs.length > 1 && <div className="flex flex-wrap gap-1.5">{qs.map((x) => <button key={x.q} type="button" onClick={() => { setQ(x.q); run(x.q); }} style={{ backgroundColor: asked === x.q ? "rgba(255,90,38,0.14)" : "rgba(255,255,255,0.06)", color: asked === x.q ? OR : COLORS.textMuted }} className="rounded-md px-2.5 py-1 text-xs">{x.q}</button>)}</div>}
        <div className="overflow-y-auto min-h-[180px] flex-1 flex flex-col gap-3">
          {err && <p style={{ color: OR }} className="text-sm font-semibold" role="alert">{err}</p>}
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))" }}>
            {list.slice(0, shown).map((r) => {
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
          {!busy && !err && asked && !list.length && <p style={{ color: COLORS.textMuted }} className="text-sm">Nothing found for “{asked}”. Try fewer words, or just the name and the place.</p>}
          {!busy && list.length > shown && <button type="button" onClick={() => more()} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className="self-center rounded-lg border px-4 min-h-[36px] text-sm font-semibold">More results</button>}
        </div>
        <p style={{ color: COLORS.textMuted }} className="text-[11px]">Click a photo to add it. Open its page to check the date, and check the credit it comes in with. A credit isn't permission: most news photos belong to AP, Reuters, Getty or the outlet. Results from <a href="https://search.brave.com" target="_blank" rel="noopener noreferrer" className="underline">Brave Search</a>.</p>
      </div>
    </div>
  );
}
