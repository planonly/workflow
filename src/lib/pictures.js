// Finds openly licensed pictures for a voice-over shot, and makes a 1920x1080
// still of one with its credit in the corner, ready to download.
//
// Sources, free and keyless: the main pictures of matching Wikipedia
// articles (when they are on Commons), Wikimedia Commons (every file is free to use,
// commercially and edited, with attribution) and Openverse (filtered to
// licences that allow commercial use and changes). Both answer browser
// requests and serve their images in a way a canvas can read.

const COMMONS = "https://commons.wikimedia.org/w/api.php";
const OPENVERSE = "https://api.openverse.org/v1/images/";

const strip = (html) => {
  const d = document.createElement("div");
  d.innerHTML = String(html || "");
  return (d.textContent || "").replace(/\s+/g, " ").trim();
};

// a few searches at a time, so a long package doesn't fire dozens at once
let running = 0;
const waiting = [];
function queued(fn) {
  return new Promise((resolve, reject) => {
    const go = () => { running += 1; fn().then(resolve, reject).finally(() => { running -= 1; const n = waiting.shift(); if (n) n(); }); };
    if (running < 2) go(); else waiting.push(go);
  });
}

// One picture's details from Commons, by file name. Files that are not on
// Commons (non-free images some Wikipedia articles carry) come back missing
// and are left out.
const fromInfo = (p) => {
  const ii = (p.imageinfo || [])[0];
  if (!ii || p.missing != null || !/jpe?g|png|webp/.test(ii.mime || "") || (ii.width || 0) < 500) return null;
  const m = ii.extmetadata || {};
  const author = strip(m.Artist && m.Artist.value) || "Unknown author";
  const licence = strip(m.LicenseShortName && m.LicenseShortName.value) || "see source";
  if (/internet archive book images/i.test(author)) return null;
  return {
    id: `wm-${p.pageid || p.title}`, via: "Wikimedia Commons", title: strip(m.ObjectName && m.ObjectName.value) || String(p.title || "").replace(/^File:/, "").replace(/\.[a-z]+$/i, ""),
    thumb: ii.thumburl || ii.url, full: ii.thumburl || ii.url, page: ii.descriptionurl, width: ii.width, height: ii.height,
    author: author.length > 60 ? `${author.slice(0, 57)}…` : author, licence,
  };
};

// The main picture of the Wikipedia articles that best match: for a place, a
// building, an official, this is usually exactly the right picture.
async function wikipedia(q, signal) {
  const u = new URL("https://en.wikipedia.org/w/api.php");
  Object.entries({ action: "query", format: "json", origin: "*", generator: "search", gsrsearch: q, gsrlimit: "4", prop: "pageimages", piprop: "name" }).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u, { signal });
  if (!r.ok) return [];
  const j = await r.json();
  const files = Object.values((j.query && j.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0)).map((p) => p.pageimage).filter(Boolean);
  if (!files.length) return [];
  const c = new URL(COMMONS);
  Object.entries({ action: "query", format: "json", origin: "*", titles: files.map((f) => `File:${f}`).join("|"), prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "1920" }).forEach(([k, v]) => c.searchParams.set(k, v));
  const cr = await fetch(c, { signal });
  if (!cr.ok) return [];
  const cj = await cr.json();
  const norm = (t) => String(t || "").replace(/^File:/, "").replace(/_/g, " ").toLowerCase();
  const byName = {};
  Object.values((cj.query && cj.query.pages) || {}).forEach((p) => { byName[norm(p.title)] = p; });
  return files.map((f) => byName[norm(f)]).filter(Boolean).map(fromInfo).filter(Boolean);
}

async function commons(q, signal) {
  const u = new URL(COMMONS);
  Object.entries({ action: "query", format: "json", origin: "*", generator: "search", gsrsearch: `${q} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "12", prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "1920" })
    .forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u, { signal });
  if (!r.ok) return [];
  const j = await r.json();
  const pages = Object.values((j.query && j.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  return pages.map(fromInfo).filter((p) => p && !/obituary|directory|almanac|annual report|catalogue|catalog/i.test(p.title));
}

async function openverse(q, signal) {
  const u = new URL(OPENVERSE);
  Object.entries({ q, page_size: "12", license_type: "commercial,modification", mature: "false" }).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u, { signal });
  if (!r.ok) return [];
  const j = await r.json();
  return (j.results || []).filter((x) => x && (x.width || 1000) >= 700).map((x) => ({
    id: `ov-${x.id}`, via: `Openverse${x.source ? ` / ${x.source}` : ""}`, title: x.title || "",
    // Openverse's own copy of the image, which a canvas can read
    thumb: x.thumbnail || `${OPENVERSE}${x.id}/thumb/`, full: `${OPENVERSE}${x.id}/thumb/?full_size=true&compressed=false`,
    page: x.foreign_landing_url || x.url, width: x.width, height: x.height,
    author: x.creator ? (x.creator.length > 60 ? `${x.creator.slice(0, 57)}…` : x.creator) : "Unknown author",
    licence: `${String(x.license || "").toUpperCase() === "CC0" ? "CC0" : String(x.license || "").toUpperCase() === "PDM" ? "Public domain" : `CC ${String(x.license || "").toUpperCase()}`}${x.license_version && !/cc0|pdm/i.test(x.license || "") ? ` ${x.license_version}` : ""}`,
  }));
}

const SMALL = new Set("a an the and or of to in on at by for with from as is was were be been are it its this that about after before over into near during".split(" "));
const simpler = (q) => String(q || "").replace(/["“”]/g, "").split(/\s+/).filter((w) => w && !SMALL.has(w.toLowerCase()) && !/^\d{4}$/.test(w)).slice(0, 5).join(" ");

// Up to `want` pictures for a shot, trying its searches in turn.
export function findPictures(shot, { want = 8, signal } = {}) {
  return queued(async () => {
    const tries = [...new Set([shot.find, ...((shot.extra || []))].filter(Boolean).flatMap((q) => [q, simpler(q)]).concat(shot.show ? [simpler(shot.show)] : []).filter((q) => q && q.trim().length > 2))].slice(0, 6);
    const seen = new Set(), out = [];
    for (const q of tries) {
      if (out.length >= want) break;
      const [w, a, b] = await Promise.all([wikipedia(q, signal).catch(() => []), commons(q, signal).catch(() => []), openverse(q, signal).catch(() => [])]);
      [...w, ...a, ...b].forEach((p) => { if (!seen.has(p.id) && out.length < want) { seen.add(p.id); out.push(p); } });
    }
    return out;
  });
}

const loadImage = (src) => new Promise((resolve, reject) => {
  const im = new Image();
  im.crossOrigin = "anonymous";
  im.onload = () => resolve(im);
  im.onerror = () => reject(new Error("The picture couldn't be loaded."));
  im.src = src;
});

export const creditLine = (p) => `${p.author} · ${p.licence} · ${p.via}`;

// A 1920x1080 still: the picture whole (on a blurred, darkened copy of itself
// when its shape isn't 16:9), the credit in the bottom-right corner.
export async function creditedStill(p) {
  const im = await loadImage(p.full).catch(() => loadImage(p.thumb));
  const W = 1920, H = 1080;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d");
  const ar = im.naturalWidth / im.naturalHeight, frame = W / H;
  const cover = (k = 1) => { const s = Math.max(W / im.naturalWidth, H / im.naturalHeight) * k; const w = im.naturalWidth * s, h = im.naturalHeight * s; x.drawImage(im, (W - w) / 2, (H - h) / 2, w, h); };
  if (Math.abs(ar - frame) / frame < 0.12) cover();
  else {
    x.save(); x.filter = "blur(40px) brightness(0.45)"; cover(1.08); x.restore();
    const s = Math.min(W / im.naturalWidth, H / im.naturalHeight); const w = im.naturalWidth * s, h = im.naturalHeight * s;
    x.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
  }
  // the credit
  const text = creditLine(p);
  x.font = "500 24px Figtree, system-ui, sans-serif";
  const tw = Math.min(W - 80, x.measureText(text).width);
  const pw = tw + 36, ph = 44, px = W - pw - 32, py = H - ph - 28;
  x.fillStyle = "rgba(0,0,0,0.62)";
  x.beginPath(); x.roundRect ? x.roundRect(px, py, pw, ph, 10) : x.rect(px, py, pw, ph); x.fill();
  x.fillStyle = "rgba(255,255,255,0.92)"; x.textBaseline = "middle";
  x.fillText(text, px + 18, py + ph / 2 + 1, W - 116);
  return new Promise((resolve, reject) => {
    try { c.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't make the picture."))), "image/jpeg", 0.92); }
    catch (e) { reject(new Error("This picture's host doesn't allow it to be edited in the browser. Pick another one.")); }
  });
}
