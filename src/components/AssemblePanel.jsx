import React, { useState, useEffect, useRef, useMemo } from "react";
import { COLORS } from "../lib/core";
import { clock, srcClock, len, searchUrl, WHERE_LABEL } from "../lib/voPlan";
import { putAsset, dropAsset, listAssets, describeFile } from "../lib/assetStore";
import { TW, TH, deskOf, DESK_NAME, drawThumb, thumbDefaults } from "../lib/thumbTemplates";
import { shortFontsReady } from "../lib/shortVideo";
import { loadPeople, searchPeople } from "../lib/congressId";

const OR = "#FF5A26";
const nameOf = (it) => (it.type === "open" ? "Cold open" : it.type === "vo" ? `Voice-over ${it.number}` : `Source clip ${it.number}`);
const card = { backgroundColor: COLORS.bg, borderColor: COLORS.border };

// Assemble: every file the video needs, in timeline order. The editor fills the slots;
// the files stay in this browser. The thumbnail for the video's desk is made here too.
export default function AssemblePanel({ plan, items, packageId, verticalFor, setVertical, format, title, meta, short }) {
  const pkg = packageId || "unsaved";
  const [files, setFiles] = useState({}); // slot -> { name, kind, w, h, duration, thumb, blob, ... }
  const [err, setErr] = useState("");
  useEffect(() => { let on = true; listAssets(pkg).then((f) => { if (on) setFiles(f || {}); }).catch(() => {}); return () => { on = false; }; }, [pkg]);

  const add = async (slot, file, opts = {}) => {
    if (!file) return;
    setErr("");
    const d = await describeFile(file);
    if (opts.accept && !opts.accept.includes(d.kind)) { setErr(`${file.name} isn't ${opts.accept.join(" or ")}.`); return; }
    const rec = { ...d, name: file.name, type: file.type, size: file.size, blob: file, at: Date.now(), ...(opts.extra || {}) };
    setFiles((f) => ({ ...f, [slot]: rec }));
    try { await putAsset(pkg, slot, rec); } catch (e) { setErr("This browser couldn't keep the file (storage full?). It works until the page reloads."); }
    // a vertical photo or clip goes in a Pillar unless the editor already chose
    if (opts.shot && d.w && d.h && d.h > d.w && !verticalFor(slot)) setVertical(slot, "pillar");
  };
  const drop = async (slot) => { setFiles((f) => { const { [slot]: _x, ...rest } = f; return rest; }); try { await dropAsset(pkg, slot); } catch (e) { /* gone */ } };

  const shots = plan.shots || [];
  const needsSource = items.some((it) => it.type === "clip" || it.type === "open");
  const filled = shots.filter((s) => files[s.id]).length;
  const total = shots.length + (needsSource ? 1 : 0);
  const done = filled + (needsSource && files.source ? 1 : 0);
  const unreadable = Object.entries(files).filter(([, f]) => f.unreadable);

  const Slot = ({ slot, label, sub, accept, shot, finds }) => {
    const f = files[slot];
    const inputRef = useRef(null);
    const vert = shot && verticalFor(slot);
    return (
      <div style={{ ...card, borderStyle: f ? "solid" : "dashed" }} className="rounded-xl border px-3 py-2.5 flex gap-3 items-center"
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(slot, e.dataTransfer.files && e.dataTransfer.files[0], { accept, shot }); }} data-testid={`slot-${slot}`}>
        <button type="button" onClick={() => inputRef.current && inputRef.current.click()} className="shrink-0 rounded-lg overflow-hidden flex items-center justify-center"
          style={{ width: 88, height: 50, backgroundColor: f && f.thumb ? "#000" : "transparent", border: f && f.thumb ? "none" : `1px dashed ${COLORS.border}` }} aria-label={f ? `Change the file for ${label}` : `Add a file for ${label}`}>
          {f && f.thumb ? <img src={f.thumb} alt="" style={{ maxWidth: "100%", maxHeight: "100%" }} /> : <span style={{ color: COLORS.textMuted }} className="text-[11px]">{f ? f.kind || "file" : "Add"}</span>}
        </button>
        <input ref={inputRef} type="file" accept={accept.map((k) => `${k === "photo" ? "image" : k}/*`).join(",")} className="hidden" onChange={(e) => { add(slot, e.target.files && e.target.files[0], { accept, shot }); e.target.value = ""; }} />
        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
          <p style={{ color: COLORS.textPrimary }} className="text-sm font-semibold truncate">{label}</p>
          <p style={{ color: COLORS.textMuted }} className="text-xs">
            {sub}
            {f ? ` · ${f.name}${f.duration ? ` · ${len(f.duration)}` : ""}${f.w ? ` · ${f.w}×${f.h}` : ""}` : " · drop a file or click Add"}
            {f && f.unreadable ? " · this browser can't read it" : ""}
          </p>
          {vert ? <p className="text-xs" style={{ color: OR }}>Vertical: goes in a {vert === "strip" ? "window beside the strip" : "Pillar"} · <button type="button" className="underline" onClick={() => setVertical(slot, vert === "strip" ? "pillar" : "strip")}>{vert === "strip" ? "use Pillar" : "use With strip"}</button> · <button type="button" className="underline" onClick={() => setVertical(slot, "")}>full frame</button></p> : null}
          {!f && finds && finds.length > 0 && <div className="flex gap-1.5 flex-wrap mt-0.5">{finds.slice(0, 3).map((x) => <a key={x.q} href={searchUrl(x)} target="_blank" rel="noopener noreferrer" style={{ backgroundColor: "rgba(255,255,255,0.06)", color: COLORS.textMuted }} className="rounded-md px-2 py-0.5 text-[11px]"><span className="font-bold">{WHERE_LABEL[x.where] || "Search"}:</span> {x.q}</a>)}</div>}
        </div>
        {f ? <button type="button" onClick={() => drop(slot)} className="text-xs underline shrink-0" style={{ color: COLORS.textMuted }}>Remove</button> : <span className="text-xs shrink-0" style={{ color: COLORS.orange }}>Empty</span>}
      </div>
    );
  };

  const music = files.music;
  const setLevel = async (v) => { const rec = { ...music, level: v }; setFiles((f) => ({ ...f, music: rec })); try { await putAsset(pkg, "music", rec); } catch (e) { /* kept in memory */ } };

  return (
    <div className="flex flex-col gap-4" data-testid="vo-assemble">
      <div style={card} className="rounded-2xl border p-4 flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p style={{ color: COLORS.textPrimary }} className="text-base font-bold">Assemble</p>
          <span style={{ color: COLORS.textMuted }} className="text-xs">{done} of {total} filled · {len(plan.total)}</span>
        </div>
        <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "rgba(255,255,255,0.08)" }}><div style={{ width: `${total ? Math.round((done / total) * 100) : 0}%`, backgroundColor: OR, height: "100%" }} /></div>
        <p style={{ color: COLORS.textMuted }} className="text-xs">Fill each slot with the photo or clip its line asks for. Files stay in this browser on this computer; nothing is uploaded. Empty slots are fine: they show the plate and graphics only. The preview, MP4 export and Premiere project use these files.</p>
        {unreadable.length > 0 && <p style={{ color: OR }} className="text-xs font-semibold">{unreadable.length} file{unreadable.length > 1 ? "s" : ""} can't be read in this browser (often iPhone HEVC or ProRes): convert to MP4 (H.264), or use them in Premiere.</p>}
        {err && <p style={{ color: OR }} className="text-xs font-semibold">{err}</p>}
      </div>

      <section className="flex flex-col gap-2">
        <p style={{ color: COLORS.textMuted }} className="text-[11px] font-bold tracking-[0.12em] uppercase">Sources</p>
        {needsSource && <Slot slot="source" label="Source video" sub="the clips are cut from it automatically" accept={["video"]} />}
        <Slot slot="music" label="Music (optional)" sub="ducks under the voice and clips, fades in and out" accept={["audio"]} />
        {music && (
          <label className="flex items-center gap-3 px-1">
            <span style={{ color: COLORS.textMuted }} className="text-xs">Music level</span>
            <input type="range" min="0" max="100" step="5" value={music.level == null ? 50 : music.level} onChange={(e) => setLevel(+e.target.value)} className="flex-1" />
            <span style={{ color: COLORS.textMuted, fontVariantNumeric: "tabular-nums" }} className="text-xs w-8">{music.level == null ? 50 : music.level}</span>
          </label>
        )}
        {music && <p style={{ color: COLORS.textMuted }} className="text-xs px-1">Use music the channel is licensed for (the YouTube Audio Library, for example): a Content ID claim can take the video's revenue.</p>}
      </section>

      {items.map((it) => {
        const its = shots.filter((s) => s.blockId === it.id);
        if (it.type !== "vo" && !its.length) {
          return (
            <section key={it.id} className="flex flex-col gap-2">
              <p style={{ color: COLORS.textMuted }} className="text-[11px] font-bold tracking-[0.12em] uppercase">{nameOf(it)} · {clock(it.at)}–{clock(it.at + it.seconds)}</p>
              <div style={card} className="rounded-xl border px-3 py-2.5">
                <p style={{ color: COLORS.textPrimary }} className="text-sm font-semibold">{it.speaker || it.label || "From the source"}</p>
                <p style={{ color: COLORS.textMuted }} className="text-xs">{it.sourceIn != null ? `From the source, ${srcClock(it.sourceIn)} to ${srcClock(it.sourceOut)} · ` : ""}{files.source ? "cut automatically" : "add the source video above"}{it.sourceName ? ` · from ${it.sourceName}` : ""}</p>
              </div>
            </section>
          );
        }
        if (!its.length) return null;
        return (
          <section key={it.id} className="flex flex-col gap-2">
            <p style={{ color: COLORS.textMuted }} className="text-[11px] font-bold tracking-[0.12em] uppercase">{nameOf(it)} · {clock(it.at)}–{clock(it.at + it.seconds)}{it.label ? ` · ${it.label}` : ""}</p>
            {its.map((s) => <Slot key={s.id} slot={s.id} shot label={s.show || "Footage or photo"} sub={`${clock(s.at)}–${clock(s.at + s.seconds)}${s.from ? ` · or the source at ${s.from}` : ""}`} accept={["photo", "video"]} finds={s.searches} />)}
          </section>
        );
      })}

      <ThumbStudio pkg={pkg} desk={deskOf(format)} title={title} meta={meta} short={short} strip={(plan.strips && plan.strips[0] && plan.strips[0].fields) || null} files={files} add={add} drop={drop} />
    </div>
  );
}

function ThumbStudio({ pkg, desk, title, meta, short, strip, files, add, drop }) {
  const key = `thumb-${pkg}`;
  const [fields, setFields] = useState(() => {
    try { const s = JSON.parse(localStorage.getItem(key) || "null"); if (s) return s; } catch (e) { /* none */ }
    return thumbDefaults(desk, { meta: meta || {}, strip, short, title });
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(fields)); } catch (e) { /* private mode */ } }, [key, fields]);
  const set = (k) => (e) => setFields((f) => ({ ...f, [k]: e.target.value }));
  const [imgs, setImgs] = useState({});
  const canvasRef = useRef(null), miniRef = useRef(null);
  // the pictures: thumbnail slots, or Congress ID portraits for Hill Desk
  useEffect(() => {
    let on = true;
    (async () => {
      const out = {};
      for (const k of ["a", "b"]) {
        const f = files[`thumb-${k}`];
        if (f && f.blob) { try { out[k] = await createImageBitmap(f.blob); } catch (e) { /* unreadable */ } }
        else if (fields[`photo${k.toUpperCase()}`]) { try { const im = new Image(); im.crossOrigin = "anonymous"; im.src = fields[`photo${k.toUpperCase()}`]; await im.decode(); out[k] = im; } catch (e) { /* unreachable */ } }
      }
      if (on) setImgs(out);
    })();
    return () => { on = false; };
  }, [files["thumb-a"], files["thumb-b"], fields.photoA, fields.photoB]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let on = true;
    shortFontsReady().then(() => { if (!on || !canvasRef.current) return; const c = canvasRef.current.getContext("2d"); drawThumb(c, desk, fields, imgs); if (miniRef.current) { const m = miniRef.current.getContext("2d"); m.clearRect(0, 0, 336, 189); m.drawImage(canvasRef.current, 0, 0, 336, 189); } });
    return () => { on = false; };
  }, [desk, fields, imgs]);
  const download = () => {
    const c = canvasRef.current; if (!c) return;
    try {
      c.toBlob((b) => { if (!b) return; const url = URL.createObjectURL(b); const a = document.createElement("a"); a.href = url; a.download = `thumbnail-${String(title || "video").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50)}.png`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); }, "image/png");
    } catch (e) { alertNote("This portrait can't be saved into a file. Add the photo yourself instead."); }
  };
  const [note, alertNote] = useState("");
  const input = (k, label, ph) => (
    <label className="flex flex-col gap-1 min-w-0"><span style={{ color: COLORS.textMuted }} className="text-[11px] font-bold">{label}</span>
      <input value={fields[k] == null ? "" : fields[k]} onChange={set(k)} placeholder={ph || ""} style={{ backgroundColor: COLORS.bg, borderColor: COLORS.border, color: COLORS.textPrimary }} className="rounded-lg border px-2.5 py-1.5 text-sm" /></label>
  );
  return (
    <section className="flex flex-col gap-2" data-testid="vo-thumb">
      <p style={{ color: COLORS.textMuted }} className="text-[11px] font-bold tracking-[0.12em] uppercase">Thumbnail · {DESK_NAME[desk]}</p>
      <div style={card} className="rounded-2xl border p-4 flex flex-col lg:flex-row gap-4">
        <div className="flex flex-col gap-2 shrink-0" style={{ width: "min(100%, 480px)" }}>
          <canvas ref={canvasRef} width={TW} height={TH} style={{ width: "100%", borderRadius: 10 }} role="img" aria-label={`${DESK_NAME[desk]} thumbnail preview`} />
          <div className="flex items-center gap-3">
            <canvas width={336} height={189} ref={miniRef} style={{ width: 168, borderRadius: 6 }} aria-hidden="true" />
            <span style={{ color: COLORS.textMuted }} className="text-xs">How it looks in the feed</span>
          </div>
          <button type="button" onClick={download} style={{ backgroundColor: OR, color: "#0B0B0C" }} className="rounded-lg px-3 py-2 text-sm font-bold">Download thumbnail (PNG)</button>
          {note && <p style={{ color: OR }} className="text-xs">{note}</p>}
        </div>
        <div className="flex flex-col gap-3 min-w-0 flex-1">
          {desk === "hill" && <>
            {input("quote", "Their words (exact, short)", "You misled Congress")}
            <div className="grid grid-cols-2 gap-3">
              <PersonPick label="First person" name={fields.nameA} onPick={(p) => setFields((f) => ({ ...f, nameA: p.name, photoA: p.photo }))} onName={set("nameA")} />
              <PersonPick label="Second person" name={fields.nameB} onPick={(p) => setFields((f) => ({ ...f, nameB: p.name, photoB: p.photo }))} onName={set("nameB")} />
            </div>
            <PhotoRow files={files} add={add} drop={drop} slots={[["thumb-a", "Own photo, left"], ["thumb-b", "Own photo, right"]]} />
          </>}
          {desk === "news" && <>
            <div className="grid grid-cols-2 gap-3">{input("tag", "Tag", "JUST IN")}{input("place", "Place", "PARIS")}</div>
            {input("line1", "Headline, first line", "FRANCE SENDS")}
            {input("line2", "Second line (on the orange block)", "70,000 POLICE")}
            <PhotoRow files={files} add={add} drop={drop} slots={[["thumb-a", "The photo"]]} />
          </>}
          {desk === "explainer" && <>
            <div className="grid grid-cols-3 gap-3">{input("n", "Number", "1")}{input("of", "Out of (for dots)", "50")}{input("figure", "Or a figure", "$4.2B")}</div>
            {input("claim", "The claim (on the orange block)", "ONLY NEW JERSEY")}
            <PhotoRow files={files} add={add} drop={drop} slots={[["thumb-a", "The photo"]]} />
          </>}
          <p style={{ color: COLORS.textMuted }} className="text-xs">Keep words short: the feed shows this at about 170 pixels wide. Nothing goes in the bottom-right corner, where YouTube shows the length.</p>
        </div>
      </div>
    </section>
  );
}

function PhotoRow({ files, add, drop, slots }) {
  return (
    <div className="flex gap-2 flex-wrap">
      {slots.map(([slot, label]) => (
        <label key={slot} className="rounded-lg px-2.5 py-1.5 text-xs cursor-pointer border flex items-center gap-2" style={{ borderColor: COLORS.border, color: files[slot] ? OR : COLORS.textMuted }}>
          {files[slot] && files[slot].thumb && <img src={files[slot].thumb} alt="" style={{ height: 22 }} />}
          {files[slot] ? `${label} · change` : `Add ${label.charAt(0).toLowerCase()}${label.slice(1)}`}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => { add(slot, e.target.files && e.target.files[0], { accept: ["photo"] }); e.target.value = ""; }} />
          {files[slot] && <button type="button" onClick={(e) => { e.preventDefault(); drop(slot); }} className="underline">remove</button>}
        </label>
      ))}
    </div>
  );
}

// A name, with Congress ID's people as suggestions (their official portrait comes with them)
function PersonPick({ label, name, onPick, onName }) {
  const [people, setPeople] = useState(null), [open, setOpen] = useState(false);
  const hits = useMemo(() => (people && name && open ? searchPeople(people, name, 6) : []), [people, name, open]);
  return (
    <div className="flex flex-col gap-1 relative min-w-0">
      <span style={{ color: COLORS.textMuted }} className="text-[11px] font-bold">{label}</span>
      <input value={name || ""} onChange={(e) => { onName(e); setOpen(true); }} onFocus={() => { setOpen(true); if (!people) loadPeople().then(setPeople).catch(() => setPeople([])); }} onBlur={() => setTimeout(() => setOpen(false), 200)}
        placeholder="Name (Congress ID suggests)" style={{ backgroundColor: COLORS.bg, borderColor: COLORS.border, color: COLORS.textPrimary }} className="rounded-lg border px-2.5 py-1.5 text-sm" />
      {hits.length > 0 && (
        <div style={{ backgroundColor: COLORS.card || COLORS.bg, borderColor: COLORS.border }} className="absolute top-full left-0 right-0 z-10 rounded-lg border mt-1 overflow-hidden">
          {hits.map((p) => (
            <button key={p.id} type="button" onMouseDown={() => { onPick(p); setOpen(false); }} className="w-full text-left px-2.5 py-1.5 text-xs flex items-center gap-2" style={{ color: COLORS.textPrimary }}>
              {p.photo && <img src={p.photo} alt="" style={{ width: 22, height: 26, objectFit: "cover", borderRadius: 3 }} />}{p.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
