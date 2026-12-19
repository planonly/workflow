// Runs AI-written animation code where it can do no harm.
//
// The code runs in a worker started inside a sandboxed iframe. The iframe has
// an opaque origin (no allow-same-origin), so nothing in it can read the app's
// storage, cookies, sign-in or keys, and its content security policy blocks
// all network access. The worker gives the code its own thread, so a runaway
// loop can't freeze the app: a frame that takes too long gets the whole
// sandbox thrown away.

import workerSrc from "./worker.js?raw";
import ICONS from "../icons.json";
import quillUrl from "../../assets/fp-quill.png";
import f400 from "@fontsource/figtree/files/figtree-latin-400-normal.woff2";
import f500 from "@fontsource/figtree/files/figtree-latin-500-normal.woff2";
import f600 from "@fontsource/figtree/files/figtree-latin-600-normal.woff2";
import f700 from "@fontsource/figtree/files/figtree-latin-700-normal.woff2";
import s400 from "@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff2";
import s600 from "@fontsource/source-serif-4/files/source-serif-4-latin-600-normal.woff2";
import i500 from "@fontsource/inter-tight/files/inter-tight-latin-500-normal.woff2";
import i700 from "@fontsource/inter-tight/files/inter-tight-latin-700-normal.woff2";
import i800 from "@fontsource/inter-tight/files/inter-tight-latin-800-normal.woff2";
import m500 from "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2";
import m700 from "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2";

const HTML = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; img-src blob: data:; font-src blob: data:; connect-src 'none'">
</head><body><script>
let worker = null;
window.addEventListener("message", (e) => {
  if (e.source !== window.parent) return;
  const m = e.data || {};
  if (m.type === "boot") {
    const url = URL.createObjectURL(new Blob([m.src], { type: "text/javascript" }));
    worker = new Worker(url);
    worker.onmessage = (ev) => { const d = ev.data || {}; window.parent.postMessage(d, "*", d.bmp ? [d.bmp] : []); };
    worker.onerror = (ev) => { ev.preventDefault(); window.parent.postMessage({ type: "error", id: -1, error: String(ev.message || "worker error") }, "*"); };
    window.parent.postMessage({ type: "booted" }, "*");
    return;
  }
  if (worker) worker.postMessage(m, m.logo ? [m.logo] : []);
});
window.parent.postMessage({ type: "loaded" }, "*");
</script></body></html>`;

let assetsP = null;
function brandAssets() {
  if (!assetsP) {
    const fonts = [["FP Figtree", 400, f400], ["FP Figtree", 500, f500], ["FP Figtree", 600, f600], ["FP Figtree", 700, f700], ["FP Serif", 400, s400], ["FP Serif", 600, s600],
      ["FP Inter Tight", 500, i500], ["FP Inter Tight", 700, i700], ["FP Inter Tight", 800, i800], ["FP Mono", 500, m500], ["FP Mono", 700, m700]];
    assetsP = Promise.all([
      Promise.all(fonts.map(([family, weight, url]) => fetch(url).then((r) => r.arrayBuffer()).then((buf) => ({ family, weight, buf })).catch(() => null))),
      fetch(quillUrl).then((r) => r.blob()).catch(() => null),
      // the full Phosphor set, under Phosphor's names; the small house set if it can't load
      fetch(`${(import.meta.env && import.meta.env.BASE_URL) || "/"}bespoke-icons.json`).then((r) => (r.ok ? r.json() : ICONS)).catch(() => ICONS),
    ]).then(([fs, logoBlob, icons]) => ({ fonts: fs.filter(Boolean), logoBlob, icons }));
  }
  return assetsP;
}

// Start a sandbox for one animation. Resolves to { seconds, frame(t, dur), dispose() }.
export async function createRunner(code, data = {}, { timeout = 8000 } = {}) {
  const { fonts, logoBlob, icons } = await brandAssets();
  const iframe = document.createElement("iframe");
  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;width:1px;height:1px;left:-10px;top:-10px;border:0;opacity:0;pointer-events:none";
  iframe.srcdoc = HTML;
  let nextId = 1, dead = false, missing = [];
  const waiting = new Map();
  let onBoot = null, onLoad = null;
  const listener = (e) => {
    if (e.source !== iframe.contentWindow) return;
    const m = e.data || {};
    if (m.type === "loaded") { if (onLoad) onLoad(); return; }
    if (m.type === "booted") { if (onBoot) onBoot(); return; }
    if (m.id === -1) { waiting.forEach((w) => w.reject(new Error(m.error))); waiting.clear(); return; }
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    clearTimeout(w.timer);
    if (m.type === "error") w.reject(new Error(m.error)); else w.resolve(m);
  };
  window.addEventListener("message", listener);
  const dispose = () => {
    if (dead) return;
    dead = true;
    window.removeEventListener("message", listener);
    waiting.forEach((w) => { clearTimeout(w.timer); w.reject(new Error("Stopped")); });
    waiting.clear();
    iframe.remove();
  };
  const ask = (msg, ms, transfer = []) => new Promise((resolve, reject) => {
    if (dead) { reject(new Error("Stopped")); return; }
    const id = nextId++;
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error("The animation took too long to draw a frame.")); dispose(); }, ms);
    waiting.set(id, { resolve, reject, timer });
    iframe.contentWindow.postMessage({ ...msg, id }, "*", transfer);
  });

  const loaded = new Promise((r) => { onLoad = r; });
  document.body.appendChild(iframe);
  await Promise.race([loaded, new Promise((_, rej) => setTimeout(() => rej(new Error("The animation sandbox didn't start.")), 8000))]).catch((e) => { dispose(); throw e; });
  const booted = new Promise((r) => { onBoot = r; });
  iframe.contentWindow.postMessage({ type: "boot", src: workerSrc }, "*");
  await Promise.race([booted, new Promise((_, rej) => setTimeout(() => rej(new Error("The animation sandbox didn't start.")), 8000))]).catch((e) => { dispose(); throw e; });

  const logo = logoBlob ? await createImageBitmap(logoBlob).catch(() => null) : null;
  // fonts are copied, not transferred, so they can be sent to every sandbox
  const ready = await ask({ type: "init", code, data, fonts, icons, logo }, timeout, logo ? [logo] : []).catch((e) => { dispose(); throw e; });
  return {
    seconds: ready.seconds,
    // one frame as an ImageBitmap
    async frame(t, dur) { const r = await ask({ type: "frame", t, dur }, timeout); if (r.missing && r.missing.length) missing = r.missing; return r.bmp; },
    // a frame plus the layout problems measured in it
    async audit(t, dur) { const r = await ask({ type: "frame", t, dur, audit: true }, timeout); if (r.missing && r.missing.length) missing = r.missing; return { bmp: r.bmp, issues: r.issues || [] }; },
    // icon names the code asked for that don't exist
    get missing() { return missing; },
    dispose,
  };
}

// A few stills from an animation, as small JPEG data URLs, for review.
export async function stills(code, data, dur, times, { width = 960, sweep = 0 } = {}) {
  const r = await createRunner(code, data);
  try {
    // every fifth of a second through the whole animation and its hold: a
    // frame that throws anywhere would break the MP4 download later
    if (sweep > 0) {
      for (let t = 0; t <= sweep + 1e-6; t += 0.2) {
        try { const b = await r.frame(t, dur); b.close(); }
        catch (e) { throw new Error(`At ${t.toFixed(1)} s: ${(e && e.message) || e}`); }
      }
    }
    const c = document.createElement("canvas"); c.width = width; c.height = Math.round((width * 9) / 16);
    const x = c.getContext("2d");
    const out = [];
    for (const t of times) {
      const { bmp, issues } = await r.audit(t, dur);
      x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
      out.push({ t, url: c.toDataURL("image/jpeg", 0.82), issues });
    }
    return out;
  } finally { r.dispose(); }
}


// How much the picture changes around given moments: for each time T, the
// change from just before T to a beat after it, against the background
// change (grain, gentle loops) over a similar span just before. Used to check
// that something really happens on screen when the narration reaches a beat.
export async function changesAt(code, data, dur, times) {
  const r = await createRunner(code, data);
  const c = document.createElement("canvas"); c.width = 192; c.height = 108;
  const x = c.getContext("2d", { willReadFrequently: true });
  const grab = async (t) => { const b = await r.frame(Math.max(0, t), dur); x.drawImage(b, 0, 0, 192, 108); b.close(); return x.getImageData(0, 0, 192, 108).data; };
  const diff = (a, b) => { let d = 0; for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return d / (a.length / 4) / 765; };
  try {
    const out = [];
    for (const T of times) {
      const a = await grab(T - 0.6), b = await grab(T - 0.25), c2 = await grab(T + 0.9);
      out.push({ t: T, noise: diff(a, b), change: diff(b, c2) });
    }
    return out;
  } finally { r.dispose(); }
}
