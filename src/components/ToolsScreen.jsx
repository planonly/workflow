import React, { useEffect, useMemo, useRef, useState } from "react";
import { COLORS } from "../lib/core";
import { ScreenHeader } from "./shared";
import PlaygroundScreen from "./PlaygroundScreen";
import { PhotosPage } from "./PhotoFinder";
import { pressTemplate, PRESS_OVERLAYS } from "../lib/pressTemplates";

// Tools → Graphics: any of the house graphics (The Founding Press look) made
// from a short form, previewed live, and downloaded as an MP4 (on green for
// overlays), a transparent PNG sequence or a PNG still. Open to the whole team.

const TYPES = [
  { group: "Overlays", items: [
    { id: "lowerThird", name: "Lower third", fields: ["person", "name", "role", "place"] },
    { id: "twoGuests", name: "Two guests", fields: ["name", "role", "name2", "role2"] },
    { id: "strip", name: "Headline strip", fields: ["headline", "second", "topic", "place", "breaking", "ticker"] },
    { id: "source", name: "Source", fields: ["outlet"] },
    { id: "sourcePlace", name: "Source + place", fields: ["place", "outlet"] },
    { id: "locator", name: "Place", fields: ["place", "detail"] },
    { id: "subscribe", name: "Subscribe", fields: [] },
  ] },
  { group: "Vertical footage", items: [
    { id: "pillar", name: "Pillar", fields: ["place", "detail", "kicker", "headline", "line", "name", "role", "source"] },
    { id: "verticalStrip", name: "With strip", fields: ["headline", "second", "topic", "place", "breaking", "kicker", "number", "quote", "name"] },
  ] },
  { group: "Full frame", items: [
    { id: "mapPanel", name: "Map", fields: ["country", "places", "kicker", "headline", "line", "source", "zones"] },
    { id: "photo", name: "Photo stylizer", fields: ["person", "photo", "name", "role", "kicker", "full", "accent", "step"] },
    { id: "number", name: "Big number", fields: ["kicker", "number", "headline", "line", "source"] },
    { id: "quoteCard", name: "Quote card", fields: ["quote", "highlights", "name", "role", "source"] },
    { id: "articleCard", name: "Article card", fields: ["outlet", "section", "headline", "byline", "date", "before", "quote", "after", "note"] },
    { id: "socialCard", name: "Post card", fields: ["name", "handle", "platform", "date", "text", "highlight", "note"] },
  ] },
];
const ALL = TYPES.flatMap((g) => g.items);

const FIELD = {
  name: { label: "Name", ph: "Maria Cantwell" }, role: { label: "Role", ph: "U.S. Senator, D-Washington" },
  name2: { label: "Second name" }, role2: { label: "Second role" },
  place: { label: "Place", ph: "Capitol Hill" }, detail: { label: "Detail (optional)", ph: "Washington, D.C." },
  headline: { label: "Headline", ph: "France deploys 70,000 police for protests" }, second: { label: "Second line (optional)" },
  topic: { label: "Topic", ph: "Politics" }, outlet: { label: "Source / outlet", ph: "C-SPAN" },
  kicker: { label: "Kicker (small line above)", ph: "Spending bill" }, number: { label: "Number", ph: "$1.2 trillion" },
  line: { label: "Supporting line" }, source: { label: "Source" },
  quote: { label: "Quote", area: true }, highlights: { label: "Words to highlight (from the quote)" },
  section: { label: "Section" }, byline: { label: "Byline" }, date: { label: "Date" },
  before: { label: "Text before the quote", area: true }, after: { label: "Text after the quote", area: true },
  note: { label: "Why it matters (optional)" }, handle: { label: "Handle", ph: "@SenatorCantwell" }, platform: { label: "Platform", ph: "X" },
  text: { label: "Post text", area: true }, highlight: { label: "Words to highlight" },
  ticker: { label: "Ticker headlines, one per line", area: true },
  country: { label: "Country or US state (shown whole)", ph: "France" },
  places: { label: "Places to pin, one per line", ph: "Lyon\nMarseille", area: true },
  zones: { label: "Ring the places (an area inside each: a ban, a curfew)", check: true },
  breaking: { label: "Breaking (orange bar, Just In)", check: true }, full: { label: "Full-frame photo", check: true },
  accent: { label: "Orange accent band", check: true }, step: { label: "Dot size", range: [6, 18] },
};
const DESKS = [["NEWS", "News Desk"], ["HILL", "Hill Desk"], ["EXPLAINER", "Explainer Desk"]];
const slugOf = (s) => String(s || "graphic").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40).toLowerCase() || "graphic";
const inputCls = "w-full min-h-[38px] rounded-lg border px-3 text-[13px] outline-none";
const inputStyle = { backgroundColor: COLORS.bgElevated, borderColor: COLORS.border, color: COLORS.textPrimary };

function codeFor(type, f, desk, hold, loop) {
  const g = { ...f, desk, noLoop: !loop, ticker: String(f.ticker || "").split("\n").map((x) => x.trim()).filter(Boolean), highlights: f.highlights ? String(f.highlights).split(/[;|]/).map((x) => x.trim()) : [], step: f.step || 10 };
  const code = pressTemplate(type, g);
  if (!code) return { code: "", seconds: 6 };
  const m = code.match(/return \{ seconds: (\d+)/);
  const base = m ? +m[1] : 6, seconds = hold ? Math.max(3, Math.min(30, Math.round(hold))) : base;
  return { code: code.replace(/return \{ seconds: \d+/, `return { seconds: ${seconds}`), seconds };
}

function PersonPicker({ onPick }) {
  const [people, setPeople] = useState(null);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { import("../lib/congressId").then(({ loadPeople }) => loadPeople()).then(setPeople).catch((e) => setErr(e.message)); }, []);
  const [hits, setHits] = useState([]);
  useEffect(() => { if (!people || !q.trim()) { setHits([]); return; } import("../lib/congressId").then(({ searchPeople }) => setHits(searchPeople(people, q))); }, [q, people]);
  return (
    <div className="relative" data-testid="tools-person">
      <span style={{ color: COLORS.textMuted }} className="text-xs font-semibold">Find in Congress ID</span>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={people ? "Type a name, e.g. Cantwell" : err || "Loading Congress ID…"} className={inputCls} style={inputStyle} disabled={!people} />
      {hits.length > 0 && (
        <div style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="absolute z-20 left-0 right-0 mt-1 rounded-lg border max-h-[280px] overflow-y-auto">
          {hits.map((p) => (
            <button type="button" key={p.id} onClick={() => { onPick(p); setQ(""); setHits([]); }} className="w-full flex items-center gap-2 px-2 py-1.5 text-left hover:brightness-150" style={{ color: COLORS.textPrimary }}>
              <img src={p.photo} alt="" className="w-8 h-8 rounded object-cover bg-black" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
              <span className="text-[13px]"><b>{p.name}</b><span style={{ color: COLORS.textMuted }}> · {p.kind === "member" ? `${p.chamber === "senate" ? "Sen." : "Rep."} ${p.party}-${p.state}` : p.title}</span></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// the two tools, one click apart
const TABS = [["graphics", "Graphics"], ["photos", "Photos"]];
const Tabs = ({ on, pick }) => (
  <div className="flex gap-1 mb-4" role="tablist" aria-label="Tools">
    {TABS.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={on === id} onClick={() => pick(id)} style={{ backgroundColor: on === id ? COLORS.bgCard : "transparent", borderColor: on === id ? COLORS.border : "transparent", color: on === id ? COLORS.textPrimary : COLORS.textMuted }} className="rounded-xl border px-4 min-h-[40px] text-sm font-semibold" data-testid={`tools-${id}`}>{name}</button>)}
  </div>
);

export default function ToolsScreen({ onClose, start = "graphics", onTab = null }) {
  const [tab, setTab] = useState(start);
  useEffect(() => { setTab(start); }, [start]);
  const pick = (id) => { setTab(id); if (onTab) onTab(id); };
  if (tab === "photos") return <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6"><ScreenHeader title="Tools · Photos" onClose={onClose} /><Tabs on="photos" pick={pick} /><PhotosPage /></div>;
  if (tab === "playground") return <PlaygroundScreen onClose={onClose} onBack={() => setTab("graphics")} />;
  return <GraphicsTool tabs={<Tabs on="graphics" pick={pick} />} onClose={onClose} onPlayground={() => setTab("playground")} />;
}

function GraphicsTool({ tabs, onClose, onPlayground }) {
  const [type, setType] = useState("lowerThird");
  const [forms, setForms] = useState({});
  const [desk, setDesk] = useState("NEWS");
  const [hold, setHold] = useState(0);
  const [loop, setLoop] = useState(true);
  const [photo, setPhoto] = useState(null); // ImageBitmap
  const [roles, setRoles] = useState([]);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(null); // { label, p }
  const canvasRef = useRef(null), runnerRef = useRef(null), abortRef = useRef(null);
  const def = ALL.find((x) => x.id === type) || ALL[0];
  const f = forms[type] || {};
  const set = (k, v) => setForms((all) => ({ ...all, [type]: { ...(all[type] || {}), [k]: v } }));
  const overlay = PRESS_OVERLAYS.has(type);
  const { code, seconds } = useMemo(() => codeFor(type, f, desk, hold, loop), [type, f, desk, hold, loop]);
  const total = type === "subscribe" ? seconds : seconds + 2; // the subscribe bug leaves by itself
  // the moment shown when nothing is scrubbed: the built graphic (before a cycling label starts to change)
  const restAt = type === "subscribe" ? 2.2 : loop && (type === "strip" || type === "lowerThird" || type === "verticalStrip") ? Math.min(2.6, seconds - 0.05) : seconds - 0.05;

  // a sandbox for the current graphic (rebuilt shortly after the form stops changing)
  useEffect(() => {
    if (!code) return undefined;
    let live = true; setReady(false);
    const timer = setTimeout(() => {
      Promise.all([import("../lib/bespoke/sandbox"), dataFor()]).then(([{ createRunner }, data]) => createRunner(code, data)).then(async (r) => {
        if (!live) { r.dispose(); return; }
        if (runnerRef.current) runnerRef.current.dispose();
        runnerRef.current = r; setReady(true); setErr("");
        await paint(playing ? 0 : Math.min(t || restAt, total));
      }).catch((e) => live && setErr(`This graphic doesn't draw: ${String((e && e.message) || e).split("\n")[0]}`));
    }, 350);
    return () => { live = false; clearTimeout(timer); };
  }, [code, photo, type === "mapPanel" ? `${f.country || ""}|${f.places || ""}` : ""]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (runnerRef.current) runnerRef.current.dispose(); if (abortRef.current) abortRef.current.abort(); }, []);

  const paint = async (tt) => {
    const r = runnerRef.current, cv = canvasRef.current; if (!r || !cv) return;
    const bmp = await r.frame(tt, seconds); const x = cv.getContext("2d");
    x.clearRect(0, 0, cv.width, cv.height); x.drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close();
  };
  useEffect(() => {
    if (!playing || !ready) return undefined;
    let stop = false; const t0 = performance.now() - t * 1000;
    (async () => {
      while (!stop) {
        const tt = (performance.now() - t0) / 1000;
        if (tt >= total) { setT(0); setPlaying(false); break; }
        setT(tt);
        try { await paint(tt); } catch { break; }
      }
    })();
    return () => { stop = true; };
  }, [playing, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickPerson = async (p) => {
    const { rolesFor } = await import("../lib/congressId");
    const rs = rolesFor(p); setRoles(rs);
    setForms((all) => ({ ...all, [type]: { ...(all[type] || {}), name: p.name, role: rs[0] || "" } }));
    if (type === "photo") {
      try { setPhoto(await createImageBitmap(await (await fetch(p.photo)).blob())); } catch { setErr("Couldn't load that photo. Upload one instead."); }
    }
  };
  const fillHeadlines = async () => {
    const { latestHeadlines } = await import("../lib/ai");
    const h = await latestHeadlines();
    if (!h || !h.length) { setErr("No fresh headlines right now. Type a few instead."); return; }
    set("ticker", h.slice(0, 5).join("\n"));
  };

  // what the sandbox needs besides the code: the photo, or the map's geography
  const dataFor = async () => {
    if (type === "photo") return { photo };
    if (type === "mapPanel") {
      const { prepareMapPanel } = await import("../lib/bespoke/geo");
      const places = String(f.places || "").split("\n").map((x) => x.trim()).filter(Boolean).map((n) => ({ name: n, place: f.country ? `${n}, ${f.country}` : n }));
      const mapPanel = await prepareMapPanel({ country: f.country || "", places }).catch(() => null);
      if (!mapPanel) throw new Error("couldn't find that country or those places on the map");
      return { mapPanel };
    }
    return {};
  };
  const fileBase = type === "subscribe" ? "fp-subscribe" : `fp-${type}-${slugOf(f.headline || f.name || f.place || f.outlet || f.number || f.quote)}`;
  const save = (blob, name) => { const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); };
  const withRunner = async (alpha, fn) => {
    const { createRunner } = await import("../lib/bespoke/sandbox");
    const data = await dataFor(); if (alpha) data.__alpha = true;
    const r = await createRunner(code, data, { timeout: 15000 });
    try { return await fn(r); } finally { r.dispose(); }
  };
  const run = async (label, job) => {
    if (busy) return;
    setErr(""); setBusy({ label, p: 0 }); const ac = new AbortController(); abortRef.current = ac;
    try { await job(ac.signal, (p) => setBusy({ label, p })); }
    catch (e) { if (!e.cancelled) setErr(`${label} didn't finish: ${String((e && e.message) || e).split("\n")[0].slice(0, 140)}`); }
    setBusy(null);
  };
  const dlMp4 = () => run("Making the MP4", async (signal, prog) => {
    const { encodeVideo } = await import("../lib/motion");
    await withRunner(false, async (r) => {
      const made = await encodeVideo(total, async (ctx, tt) => { const b = await r.frame(tt, seconds); ctx.drawImage(b, 0, 0); b.close(); }, { onProgress: prog, signal });
      if (!made) throw new Error("this browser can't make MP4 files. Use Chrome or Edge on a computer");
      save(made.blob, `${fileBase}.mp4`);
    });
  });
  const dlSequence = () => run("Making the transparent sequence", async (signal, prog) => {
    const { zip } = await import("fflate");
    const { FPS } = await import("../lib/motion");
    await withRunner(true, async (r) => {
      const c = document.createElement("canvas"); c.width = 1920; c.height = 1080; const x = c.getContext("2d");
      const n = Math.round(total * FPS), files = {};
      for (let i = 0; i < n; i++) {
        if (signal.aborted) { const e = new Error("Cancelled"); e.cancelled = true; throw e; }
        const b = await r.frame(i / FPS, seconds); x.clearRect(0, 0, 1920, 1080); x.drawImage(b, 0, 0); b.close();
        const png = await new Promise((res) => c.toBlob(res, "image/png"));
        files[`${fileBase}/${fileBase}_${String(i).padStart(4, "0")}.png`] = [new Uint8Array(await png.arrayBuffer()), { level: 0 }];
        if (i % 5 === 0) prog(i / n);
      }
      const out = await new Promise((res, rej) => zip(files, (e, d) => (e ? rej(e) : res(d))));
      save(new Blob([out], { type: "application/zip" }), `${fileBase}-transparent.zip`);
    });
  });
  const dlStill = (alpha) => run("Making the still", async () => {
    await withRunner(alpha, async (r) => {
      const c = document.createElement("canvas"); c.width = 1920; c.height = 1080; const x = c.getContext("2d");
      const b = await r.frame(Math.max(0, t || restAt), seconds); x.drawImage(b, 0, 0); b.close();
      save(await new Promise((res) => c.toBlob(res, "image/png")), `${fileBase}${alpha ? "-transparent" : ""}.png`);
    });
  });

  const field = (k) => {
    const d = FIELD[k];
    if (k === "person") return <PersonPicker key={k} onPick={pickPerson} />;
    if (k === "photo") return (
      <label key={k} className="flex flex-col gap-1">
        <span style={{ color: COLORS.textMuted }} className="text-xs font-semibold">Photo {photo ? "· loaded" : ""}</span>
        <input type="file" accept="image/*" onChange={async (e) => { const file = e.target.files && e.target.files[0]; if (file) { try { setPhoto(await createImageBitmap(file)); } catch { setErr("That file isn't a picture this browser can read."); } } }} className="text-[13px]" style={{ color: COLORS.textPrimary }} data-testid="tools-photo" />
      </label>
    );
    if (d.check) return (
      <label key={k} className="flex items-center gap-2 text-[13px]" style={{ color: COLORS.textPrimary }}>
        <input type="checkbox" checked={!!f[k]} onChange={(e) => set(k, e.target.checked)} /> {d.label}
      </label>
    );
    if (d.range) return (
      <label key={k} className="flex flex-col gap-1">
        <span style={{ color: COLORS.textMuted }} className="text-xs font-semibold">{d.label}</span>
        <input type="range" min={d.range[0]} max={d.range[1]} step="1" value={f[k] || 10} onChange={(e) => set(k, +e.target.value)} />
      </label>
    );
    return (
      <label key={k} className="flex flex-col gap-1">
        <span style={{ color: COLORS.textMuted }} className="text-xs font-semibold flex items-center justify-between">{d.label}
          {k === "ticker" && <button type="button" onClick={fillHeadlines} style={{ color: COLORS.teal }} className="text-xs font-bold">Use the latest headlines</button>}
        </span>
        {d.area ? <textarea rows={3} value={f[k] || ""} onChange={(e) => set(k, e.target.value)} placeholder={d.ph || ""} className={`${inputCls} py-2`} style={inputStyle} />
          : <input value={f[k] || ""} onChange={(e) => set(k, e.target.value)} placeholder={d.ph || ""} className={inputCls} style={inputStyle} list={k === "role" && roles.length ? "tools-roles" : undefined} />}
      </label>
    );
  };
  const btn = { backgroundColor: COLORS.tealSoft, color: COLORS.teal };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6" data-testid="tools-screen">
      <ScreenHeader title="Tools · Graphics" onClose={onClose} />
      {tabs}
      <div className="flex flex-wrap items-center gap-2 mb-4"><button type="button" onClick={onPlayground} className="rounded-lg px-3 py-1.5 text-xs font-bold border" style={{ borderColor: "#FF5A26", color: "#FF5A26" }} data-testid="open-playground">Clip Studio playground →</button><span style={{ color: COLORS.textMuted }} className="text-xs">Test the timeline, files, Short and thumbnails on sample packages without spending credits.</span></div>
      <datalist id="tools-roles">{roles.map((r) => <option key={r} value={r} />)}</datalist>
      <div className="grid gap-4 lg:grid-cols-[180px_minmax(0,1fr)_300px]">
        <nav aria-label="Graphics" className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
          {TYPES.map((g) => (
            <React.Fragment key={g.group}>
              <span style={{ color: COLORS.textFaint }} className="hidden lg:block text-[11px] font-bold uppercase tracking-wider mt-3 mb-1 px-2">{g.group}</span>
              {g.items.map((it) => (
                <button type="button" key={it.id} onClick={() => { setType(it.id); setT(0); setPlaying(false); setRoles([]); }} data-testid={`tools-type-${it.id}`}
                  style={{ backgroundColor: type === it.id ? COLORS.bgCard : "transparent", color: type === it.id ? COLORS.textPrimary : COLORS.textMuted, borderColor: type === it.id ? COLORS.border : "transparent" }}
                  className="shrink-0 text-left rounded-lg border px-2.5 py-1.5 text-[13px] font-semibold">{it.name}</button>
              ))}
            </React.Fragment>
          ))}
        </nav>

        <div className="flex flex-col gap-2">
          <div className="relative rounded-xl overflow-hidden aspect-video" style={{ backgroundColor: overlay ? "#00B140" : "#0E0E10", backgroundImage: "none" }}>
            <canvas ref={canvasRef} width={960} height={540} className="w-full h-full block" data-testid="tools-preview" />
            {!ready && <span style={{ color: COLORS.textMuted }} className="absolute inset-0 flex items-center justify-center text-xs">Drawing…</span>}
            {type === "photo" && !photo && <span style={{ color: COLORS.textMuted }} className="absolute left-3 bottom-3 text-xs">Pick someone from Congress ID or upload a photo</span>}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setPlaying((p) => !p)} disabled={!ready} style={btn} className="min-h-[34px] px-3 rounded-lg text-[13px] font-bold" data-testid="tools-play">{playing ? "Pause" : "Play"}</button>
            <input type="range" min="0" max={total} step="0.05" value={t} onChange={(e) => { const v = +e.target.value; setPlaying(false); setT(v); paint(v).catch(() => {}); }} className="flex-1" aria-label="Scrub" />
            <span style={{ color: COLORS.textMuted }} className="text-xs tabular-nums w-[84px] text-right">{t.toFixed(1)}s / {total}s</span>
          </div>
          {err && <span style={{ color: COLORS.danger }} className="text-xs">{err}</span>}
          <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">
            {overlay ? "Overlays come on green for keying, or as a transparent PNG sequence (drop the folder into Premiere as an image sequence: no keying)." : type === "pillar" || type === "verticalStrip" ? "Key your vertical clip into the green window (it's 9:16). For a headline in the pillar, put [square brackets] around the key words to set them on orange." : "Full-frame graphics are on the house plate."} {type === "subscribe" ? "It sits top right, clear of the strip, name tags and cards. Put it on its own track above the strip at 1:30 and about every 90 seconds after. Every file is 1920×1080 at 30 fps; Length sets how long it stays up." : "Every file is 1920×1080 at 30 fps and holds 2 seconds past the last move."}
          </span>
        </div>

        <div style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="rounded-xl border p-3 flex flex-col gap-2.5 self-start">
          {def.fields.map(field)}
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1"><span style={{ color: COLORS.textMuted }} className="text-xs font-semibold">Desk (slug)</span>
              <select value={desk} onChange={(e) => setDesk(e.target.value)} className={inputCls} style={inputStyle}>{DESKS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="flex flex-col gap-1"><span style={{ color: COLORS.textMuted }} className="text-xs font-semibold">Length (s)</span>
              <input type="number" min="3" max="30" value={hold || seconds} onChange={(e) => setHold(+e.target.value || 0)} className={inputCls} style={inputStyle} /></label>
          </div>
          {(type === "strip" || type === "lowerThird" || type === "verticalStrip") && (
            <label className="flex items-center gap-2 text-[13px]" style={{ color: COLORS.textPrimary }}><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> Cycle the label while it holds</label>
          )}
          <div style={{ borderColor: COLORS.border }} className="border-t pt-2.5 flex flex-col gap-2">
            {busy ? (
              <div className="flex items-center gap-2">
                <span style={{ color: COLORS.textPrimary }} className="text-[13px] flex-1">{busy.label}… {Math.round(busy.p * 100)}%</span>
                <button type="button" onClick={() => abortRef.current && abortRef.current.abort()} style={{ color: COLORS.textMuted }} className="text-[13px] font-semibold">Cancel</button>
              </div>
            ) : (
              <>
                <button type="button" onClick={dlMp4} disabled={!ready} style={btn} className="min-h-[38px] rounded-lg text-[13px] font-bold disabled:opacity-40" data-testid="tools-mp4">Download MP4{overlay ? " (on green)" : ""}</button>
                {overlay && <button type="button" onClick={dlSequence} disabled={!ready} style={btn} className="min-h-[38px] rounded-lg text-[13px] font-bold disabled:opacity-40" data-testid="tools-seq">Download transparent (PNG sequence)</button>}
                <button type="button" onClick={() => dlStill(overlay)} disabled={!ready} style={btn} className="min-h-[38px] rounded-lg text-[13px] font-bold disabled:opacity-40" data-testid="tools-png">Download PNG still{overlay ? " (transparent)" : ""}</button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
