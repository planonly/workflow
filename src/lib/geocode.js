// Finds where a named place is, so Clip Studio never has to know coordinates.
// Uses OpenStreetMap's Nominatim search (free, light use: one request a second,
// results cached in this browser). Clip Studio gives a search name, a few
// alternatives and its own rough estimate; the result nearest that estimate wins.

const CACHE_KEY = "fp-geocode-v1";
let cache = {};
try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}"); } catch (e) { cache = {}; }
const save = () => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch (e) { /* full or blocked */ } };

let queue = Promise.resolve();
let last = 0;
function search(q) {
  if (cache[q] !== undefined) return Promise.resolve(cache[q]);
  const run = queue.then(async () => {
    const wait = Math.max(0, last + 1100 - Date.now());
    if (wait) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`, { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(`lookup ${r.status}`);
    const list = (await r.json()).map((x) => ({ lat: +x.lat, lon: +x.lon, label: x.display_name, type: x.type }));
    cache[q] = list; save();
    return list;
  });
  queue = run.catch(() => {});
  return run;
}

const km = (a, b) => {
  const R = 6371, rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

// point: { name, place, alt: [], lat, lon } -> { name, lat, lon, found: "looked-up" | "estimate" | null }
export async function locate(point, { near } = {}) {
  const est = isFinite(+point.lat) && isFinite(+point.lon) && (+point.lat || +point.lon) ? { lat: +point.lat, lon: +point.lon } : null;
  const tries = [point.place, ...(Array.isArray(point.alt) ? point.alt : []), point.name && near ? `${point.name}, ${near}` : null, point.name]
    .filter((q, i, a) => q && String(q).trim() && a.indexOf(q) === i).slice(0, 4);
  for (const q of tries) {
    let list;
    try { list = await search(String(q)); } catch (e) { break; } // lookup unavailable: fall back to the estimate
    if (!list.length) continue;
    // nearest to the estimate, and not absurdly far from it
    const pick = est ? list.slice().sort((a, b) => km(a, est) - km(b, est))[0] : list[0];
    if (est && km(pick, est) > 40) continue;
    return { name: point.name, lat: pick.lat, lon: pick.lon, found: "looked-up" };
  }
  return est ? { name: point.name, lat: est.lat, lon: est.lon, found: "estimate" } : { name: point.name, lat: null, lon: null, found: null };
}

export async function locateAll(points, opts) {
  const out = [];
  for (const p of points || []) out.push(p ? await locate(p, opts) : null); // in order: the lookup service allows one request a second
  return out;
}
