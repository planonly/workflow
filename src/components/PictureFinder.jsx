import React, { useEffect, useRef, useState } from "react";
import { COLORS } from "../lib/core";
import { findPictures, creditedStill, creditLine } from "../lib/pictures";

// Pictures for one shot: found on their own from the shot's searches (free,
// openly licensed sources only), shown as thumbnails. Choosing one makes a
// 1920x1080 still with the photographer and licence in the corner.
export default function PictureFinder({ shot }) {
  const [state, setState] = useState("looking"); // looking | done | failed
  const [pics, setPics] = useState([]);
  const [chosen, setChosen] = useState(null);
  const [still, setStill] = useState(null); // { url, blob }
  const [err, setErr] = useState("");
  const boxRef = useRef(null);

  // search once the card is on screen
  useEffect(() => {
    const ac = new AbortController();
    let started = false;
    const start = () => {
      if (started) return; started = true;
      findPictures(shot, { signal: ac.signal })
        .then((p) => { setPics(p); setState("done"); if (p.length) choose(p[0]); })
        .catch(() => { if (!ac.signal.aborted) setState("failed"); });
    };
    const el = boxRef.current;
    if (el && "IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: "300px" });
      io.observe(el);
      return () => { io.disconnect(); ac.abort(); };
    }
    start();
    return () => ac.abort();
  }, [shot.find, shot.show]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (still) URL.revokeObjectURL(still.url); }, [still]);

  const choose = async (p) => {
    setChosen(p); setErr(""); setStill(null);
    try { const blob = await creditedStill(p); setStill({ url: URL.createObjectURL(blob), blob }); }
    catch (e) { setErr(e.message || "Couldn't make the picture."); }
  };
  const fileName = (p) => `photo-${(shot.show || p.title || "picture").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40).toLowerCase()}.jpg`;

  return (
    <div ref={boxRef} className="flex flex-col gap-2" data-testid={`pics-${shot.id}`}>
      {state === "looking" && <span style={{ color: COLORS.textMuted }} className="text-xs">Looking for free pictures…</span>}
      {state === "failed" && <span style={{ color: COLORS.textMuted }} className="text-xs">The picture search didn't answer. Use the searches below.</span>}
      {state === "done" && !pics.length && <span style={{ color: COLORS.textMuted }} className="text-xs">No free picture found for this. Use the searches below.</span>}
      {pics.length > 0 && (
        <React.Fragment>
          <span style={{ color: COLORS.textMuted }} className="text-xs">Free to use with credit. The first is ready below; pick another to swap it:</span>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {pics.map((p) => (
              <button key={p.id} type="button" onClick={() => choose(p)} title={`${p.title}\n${creditLine(p)}`}
                style={{ borderColor: chosen && chosen.id === p.id ? "#FCD34D" : "transparent" }}
                className="shrink-0 rounded-lg border-2 overflow-hidden" data-testid={`pic-${p.id}`}>
                <img src={p.thumb} alt={p.title} loading="lazy" className="block h-20 w-auto max-w-[160px] object-cover" />
              </button>
            ))}
          </div>
        </React.Fragment>
      )}
      {chosen && (
        <div className="flex flex-col gap-1.5">
          {still ? <img src={still.url} alt="" className="w-full max-w-[480px] rounded-lg" /> : !err && <span style={{ color: COLORS.textMuted }} className="text-xs">Adding the credit…</span>}
          <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">{chosen.title ? `${chosen.title} · ` : ""}{creditLine(chosen)} · <a href={chosen.page} target="_blank" rel="noopener noreferrer" className="underline">source page</a></span>
          {still && <a href={still.url} download={fileName(chosen)} style={{ backgroundColor: "#FBBF24", color: "#2A1E00" }} className="self-start rounded-lg px-3 py-2 text-xs font-bold" data-testid={`pic-download-${shot.id}`}>Download with credit</a>}
          {err && <span style={{ color: "#F08A8A" }} className="text-xs">{err}</span>}
        </div>
      )}
    </div>
  );
}
