// The editor's footage, photos and music for a package, kept in this browser (IndexedDB):
// too big for Firebase, and they never leave the editor's computer.
const DB = "fp-assemble", STORE = "files";
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbp;
}
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(STORE, mode); const out = fn(t.objectStore(STORE)); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); }); };
// ask the browser to never delete these by itself when the disk fills up (Chrome decides without a prompt)
export async function keepSafe() {
  try { if (!navigator.storage || !navigator.storage.persist) return false; return (await navigator.storage.persisted()) || (await navigator.storage.persist()); } catch (e) { return false; }
}
let asked = false;
export const putAsset = (pkg, slot, rec) => { if (!asked) { asked = true; keepSafe(); } return tx("readwrite", (s) => s.put(rec, `${pkg}:${slot}`)); };
// what a package's files belong to, so the list of kept files can name it later ("about|" never clashes with a package's own keys)
export const putAbout = (pkg, about) => tx("readwrite", (s) => s.put(about, `about|${pkg}`));
export async function storageState() {
  try { const e = await navigator.storage.estimate(); return { usage: e.usage || 0, quota: e.quota || 0, safe: await navigator.storage.persisted() }; } catch (e) { return { usage: 0, quota: 0, safe: false }; }
}
// every package with files here: [{ pkg, title, taskId, bytes, n, at, first }]
export async function filesKept() {
  const d = await db();
  return new Promise((res, rej) => {
    const by = {}, about = {}, t = d.transaction(STORE, "readonly"), r = t.objectStore(STORE).openCursor();
    r.onsuccess = () => {
      const c = r.result; if (!c) return;
      const k = String(c.key), v = c.value || {};
      if (k.startsWith("about|")) about[k.slice(6)] = v;
      else {
        // "sfx:<id>" slots have a colon of their own, and so does a task's shared "hill:<id>"
        const m = k.match(/^((?:hill:)?[^:]+):(.+)$/); if (m) { const g = by[m[1]] || (by[m[1]] = { pkg: m[1], bytes: 0, n: 0, at: 0, first: "" }); g.bytes += v.size || (v.blob && v.blob.size) || 0; g.n += 1; g.at = Math.max(g.at, v.at || 0); if (!g.first || m[2] === "source") g.first = v.name || g.first; }
      }
      c.continue();
    };
    t.oncomplete = () => res(Object.values(by).map((g) => ({ ...g, title: (about[g.pkg] || {}).title || "", taskId: (about[g.pkg] || {}).taskId || (g.pkg.startsWith("hill:") ? g.pkg.slice(5) : "") })));
    t.onerror = () => rej(t.error);
  });
}
export const clearKept = (pkgs) => tx("readwrite", (s) => { pkgs.forEach((p) => { s.delete(IDBKeyRange.bound(`${p}:`, `${p}:\uffff`)); s.delete(`about|${p}`); }); });
export const dropAsset = (pkg, slot) => tx("readwrite", (s) => s.delete(`${pkg}:${slot}`));
export async function listAssets(pkg) {
  const d = await db();
  return new Promise((res, rej) => {
    const out = {}, t = d.transaction(STORE, "readonly"), r = t.objectStore(STORE).openCursor(IDBKeyRange.bound(`${pkg}:`, `${pkg}:\uffff`));
    r.onsuccess = () => { const c = r.result; if (c) { out[String(c.key).slice(pkg.length + 1)] = c.value; c.continue(); } };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error);
  });
}

// What a file is: picture or video, its size, its length, a small thumbnail.
export async function describeFile(file) {
  const kind = file.type.startsWith("image/") ? "photo" : file.type.startsWith("video/") ? "video" : file.type.startsWith("audio/") ? "audio" : "";
  const url = URL.createObjectURL(file);
  try {
    if (kind === "photo") {
      const img = new Image(); img.src = url; await img.decode();
      return { kind, w: img.naturalWidth, h: img.naturalHeight, duration: 0, thumb: thumbOf(img, img.naturalWidth, img.naturalHeight) };
    }
    if (kind === "video" || kind === "audio") {
      const el = document.createElement(kind); el.preload = "metadata"; el.muted = true; el.src = url;
      await new Promise((res, rej) => { el.onloadedmetadata = res; el.onerror = () => rej(new Error("unreadable")); setTimeout(() => rej(new Error("unreadable")), 15000); });
      if (kind === "audio") return { kind, duration: el.duration || 0 };
      el.currentTime = Math.min(1, (el.duration || 2) / 3);
      await new Promise((res) => { el.onseeked = res; setTimeout(res, 3000); });
      return { kind, w: el.videoWidth, h: el.videoHeight, duration: el.duration || 0, thumb: el.videoWidth ? thumbOf(el, el.videoWidth, el.videoHeight) : "" };
    }
    return { kind: "" };
  } catch (e) { return { kind, unreadable: true }; }
  finally { URL.revokeObjectURL(url); }
}
function thumbOf(src, w, h) {
  const c = document.createElement("canvas"), s = 160 / Math.max(w, h);
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.7);
}
