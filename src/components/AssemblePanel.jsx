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
  // the words are written with the video's metadata; the editor only adds the photo
  const fields = useMemo(() => {
    const t = meta && meta.thumb;
    const base = thumbDefaults(desk, { meta: meta || {}, strip, short, title });
    return t && typeof t === "object" ? { ...base, ...Object.fromEntries(Object.entries(t).filter(([, v]) => v !== "" && v != null)) } : base;
  }, [desk, meta, strip, short, title]);
  const [imgs, setImgs] = useState({});
  const [portraits, setPortraits] = useState({});
  const [note, setNote] = useState("");
  const canvasRef = useRef(null), miniRef = useRef(null);
  // Hill Desk: the two people's official portraits from Congress ID, found by name
  useEffect(() => {
    if (desk !== "hill") return undefined;
    let on = true;
    loadPeople().then((people) => {
      const pick = (n) => { if (!n) return null; const h = searchPeople(people, n, 1)[0]; return h && h.photo ? h : null; };
      if (on) setPortraits({ a: pick(fields.nameA), b: pick(fields.nameB) });
    }).catch(() => {});
    return () => { on = false; };
  }, [desk, fields.nameA, fields.nameB]);
  useEffect(() => {
    let on = true;
    (async () => {
      const out = {};
      for (const k of ["a", "b"]) {
        const f = files[`thumb-${k}`];
        if (f && f.blob) { try { out[k] = await createImageBitmap(f.blob); } catch (e) { /* unreadable */ } }
        else if (portraits[k]) { try { const im = new Image(); im.crossOrigin = "anonymous"; im.src = portraits[k].photo; await im.decode(); out[k] = im; } catch (e) { /* unreachable */ } }
      }
      if (on) setImgs(out);
    })();
    return () => { on = false; };
  }, [files["thumb-a"], files["thumb-b"], portraits]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let on = true;
    shortFontsReady().then(() => {
      if (!on || !canvasRef.current) return;
      drawThumb(canvasRef.current.getContext("2d"), desk, fields, imgs);
      if (miniRef.current) { const m = miniRef.current.getContext("2d"); m.clearRect(0, 0, 336, 189); m.drawImage(canvasRef.current, 0, 0, 336, 189); }
    });
    return () => { on = false; };
  }, [desk, fields, imgs]);
  const download = () => {
    const c = canvasRef.current; if (!c) return;
    setNote("");
    try {
      c.toBlob((b) => { if (!b) return; const url = URL.createObjectURL(b); const a = document.createElement("a"); a.href = url; a.download = `thumbnail-${String(title || "video").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50)}.png`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); }, "image/png");
    } catch (e) { setNote("The Congress ID portrait can't be saved into a file from here. Add the photos yourself and download again."); }
  };
  const slots = desk === "hill"
    ? [["thumb-a", portraits.a ? `Left: ${fields.nameA} (Congress ID portrait) · replace` : `Left: ${fields.nameA || "first person"}`], ["thumb-b", portraits.b ? `Right: ${fields.nameB} (Congress ID portrait) · replace` : `Right: ${fields.nameB || "second person"}`]]
    : [["thumb-a", desk === "news" ? "The story's strongest photo" : "The photo"]];
  const missing = desk === "hill" ? ["a", "b"].filter((k) => !imgs[k] && (k === "a" ? fields.nameA : fields.nameB)).length : imgs.a ? 0 : 1;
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
        </div>
        <div className="flex flex-col gap-3 min-w-0 flex-1">
          <p style={{ color: COLORS.textPrimary }} className="text-sm font-semibold">{missing ? (desk === "hill" ? "Add the photos the template is waiting for." : "Add the photo, then download.") : "Ready to download."}</p>
          <div className="flex flex-col gap-2">
            {slots.map(([slot, label]) => (
              <label key={slot} className="rounded-lg px-3 py-2 text-sm cursor-pointer border flex items-center gap-3" style={{ borderColor: files[slot] ? OR : COLORS.border, borderStyle: files[slot] ? "solid" : "dashed", color: COLORS.textPrimary }}>
                {files[slot] && files[slot].thumb ? <img src={files[slot].thumb} alt="" style={{ height: 36, borderRadius: 4 }} /> : <span style={{ color: COLORS.textMuted }} className="text-xs">{/ · replace$/.test(label) ? "Replace" : "Add"}</span>}
                <span className="min-w-0 flex-1">{files[slot] ? `${label.replace(/ \(Congress ID portrait\) · replace$/, "")} · your photo · change` : label.replace(/ · replace$/, "")}</span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => { add(slot, e.target.files && e.target.files[0], { accept: ["photo"] }); e.target.value = ""; }} />
                {files[slot] && <button type="button" onClick={(e) => { e.preventDefault(); drop(slot); }} className="text-xs underline" style={{ color: COLORS.textMuted }}>remove</button>}
              </label>
            ))}
          </div>
          <button type="button" onClick={download} style={{ backgroundColor: OR, color: "#0B0B0C" }} className="rounded-lg px-3 py-2 text-sm font-bold self-start">Download thumbnail (PNG)</button>
          {note && <p style={{ color: OR }} className="text-xs">{note}</p>}
          {!(meta && meta.thumb) && <p style={{ color: COLORS.textMuted }} className="text-xs">This package was made before thumbnails were written with the video, so its words come from the headline and script. Generate again for words written for the thumbnail.</p>}
        </div>
      </div>
    </section>
  );
}
