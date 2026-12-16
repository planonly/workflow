// Real geography for custom animations. The designer's code runs in a sandbox
// with no network, and it must never draw a coastline or a border from
// memory. So before it runs, the app looks up every place, renders a real
// OpenStreetMap base image of the area (no labels, so the design sets its own
// type), and projects the states or countries the story is about onto it.
// The sandbox gets all of it as data; the kit exposes it as kit.geo.

const W = 1920, H = 1080;
const cache = new Map();

const finite = (v) => v !== null && v !== "" && isFinite(+v);
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360));

// spec.map: { places: [{ name, place, lat, lon }], regions: [names], streets }
export async function prepareGeo(g) {
  const m = g && g.map;
  if (!m || (!(m.places || []).length && !(m.regions || []).length)) return null;
  const key = JSON.stringify({ m, half: !!g.half });
  if (!cache.has(key)) cache.set(key, build(m, !!g.half).catch((e) => { cache.delete(key); throw e; }));
  return cache.get(key);
}

async function build(m, half) {
  // 1. places: coordinates the source gave, else looked up
  const raw = (m.places || []).filter((p) => p && (p.name || p.place)).slice(0, 12);
  const { locate } = await import("../geocode.js");
  const places = [];
  for (const p of raw) {
    if (finite(p.lat) && finite(p.lon)) places.push({ name: p.name || p.place, lat: +p.lat, lon: +p.lon, found: "given" });
    else {
      const r = await locate({ name: p.name, place: p.place || p.name, alt: p.alt || [] });
      if (r && finite(r.lat)) places.push({ name: p.name || p.place, lat: +r.lat, lon: +r.lon, found: r.found });
      else places.push({ name: p.name || p.place, lat: null, lon: null, found: null });
    }
  }
  const located = places.filter((p) => p.lat !== null);

  // 2. regions: real outlines from the atlas (US states, else countries)
  const { loadAtlas, findFeature, mainland } = await import("../motion.js");
  const regions = [];
  for (const name of (m.regions || []).slice(0, 8)) {
    let f = null, d3 = null;
    for (const region of ["us", "world"]) {
      const a = await loadAtlas(region);
      d3 = a.d3;
      f = findFeature(a.features, name, region);
      if (f) break;
    }
    if (f) regions.push({ name, f, main: mainland(f, d3), d3 });
  }

  // 3. the area to show: the places, or the regions when there are no places
  let west, east, south, north;
  if (located.length) {
    west = Math.min(...located.map((p) => p.lon)); east = Math.max(...located.map((p) => p.lon));
    south = Math.min(...located.map((p) => p.lat)); north = Math.max(...located.map((p) => p.lat));
  } else if (regions.length) {
    const d3 = regions[0].d3;
    const b = regions.map((r) => d3.geoBounds(r.main));
    west = Math.min(...b.map((x) => x[0][0])); east = Math.max(...b.map((x) => x[1][0]));
    south = Math.min(...b.map((x) => x[0][1])); north = Math.max(...b.map((x) => x[1][1]));
  } else return { places, regions: [], base: null, view: null, credit: "", note: "None of the places could be found on a map." };
  // never closer than a neighbourhood for streets, a stretch of country otherwise
  const minSpan = m.streets ? 0.03 : 0.6;
  if (east - west < minSpan) { const c = (east + west) / 2; west = c - minSpan / 2; east = c + minSpan / 2; }
  if (north - south < minSpan * 0.6) { const c = (north + south) / 2; south = c - minSpan * 0.3; north = c + minSpan * 0.3; }

  // room around the places: the top is kept for a headline, the bottom for the source line
  const pad = half ? { top: 260, bottom: 220, left: 1100, right: 180 } : { top: 280, bottom: 220, left: 300, right: 300 };
  let base = null, view = null, credit = "";
  try {
    const { renderStreetMap } = await import("../streetmap.js");
    const r = await renderStreetMap({
      points: located, width: W, height: H, pad, bounds: [[west, south], [east, north]],
      maxZoom: m.streets ? 15 : 9, labels: false,
    });
    if (blank(r.img)) throw new Error("The map tiles didn't load.");
    base = await createImageBitmap(r.img);
    view = r.view;
    credit = "© OpenStreetMap contributors";
  } catch (e) {
    // no map server: draw the land from the atlas instead, on the same projection
    const r = await atlasBase({ west, east, south, north }, pad);
    if (r) { base = r.base; view = r.view; }
  }
  if (!view) return { places, regions: [], base: null, view: null, credit: "", note: "The map couldn't be drawn." };

  const proj = projector(view);
  const ringsOf = (geom) => {
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
    return polys.flatMap((poly) => poly.map((ring) => ring.map(([lo, la]) => proj(lo, la))));
  };
  return {
    base, view, credit,
    places: places.map((p) => (p.lat === null ? { ...p, x: null, y: null } : { ...p, ...xy(proj(p.lon, p.lat)) })),
    regions: regions.map((r) => ({ name: r.name, rings: ringsOf(r.f.geometry) })),
  };
}

// a map whose tiles never arrived is one flat colour
function blank(img) {
  try {
    const c = new OffscreenCanvas(64, 36), x = c.getContext("2d");
    x.drawImage(img, 0, 0, 64, 36);
    const d = x.getImageData(0, 0, 64, 36).data;
    let min = 255, max = 0;
    for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; if (v < min) min = v; if (v > max) max = v; }
    return max - min < 12;
  } catch (e) { return false; }
}

const xy = ([x, y]) => ({ x: Math.round(x), y: Math.round(y) });

// lon/lat -> frame pixels for an image whose edges are `view` (Web Mercator)
export function projector(view) {
  const x0 = view.west, x1 = view.east, y0 = mercY(view.north), y1 = mercY(view.south);
  return (lon, lat) => [((lon - x0) / (x1 - x0)) * W, ((mercY(lat) - y0) / (y1 - y0)) * H];
}

// A plain dark land-and-water map from the atlas, when tiles can't be reached.
async function atlasBase(b, pad) {
  try {
    const { loadAtlas } = await import("../motion.js");
    const world = await loadAtlas("world"), us = await loadAtlas("us");
    const d3 = world.d3;
    const box = { type: "Feature", geometry: { type: "MultiPoint", coordinates: [[b.west, b.south], [b.east, b.north]] } };
    const projection = d3.geoMercator().fitExtent([[pad.left, pad.top], [W - pad.right, H - pad.bottom]], box);
    const c = new OffscreenCanvas(W, H), ctx = c.getContext("2d");
    ctx.fillStyle = "#121826"; ctx.fillRect(0, 0, W, H);
    const path = d3.geoPath(projection, ctx);
    ctx.fillStyle = "#141116"; ctx.strokeStyle = "#4A4250"; ctx.lineWidth = 1.2;
    world.features.forEach((f) => { ctx.beginPath(); path(f); ctx.fill(); ctx.stroke(); });
    ctx.setLineDash([4, 3]);
    us.features.forEach((f) => { ctx.beginPath(); path(f); ctx.stroke(); });
    const nw = projection.invert([0, 0]), se = projection.invert([W, H]);
    return { base: c.transferToImageBitmap(), view: { west: nw[0], north: nw[1], east: se[0], south: se[1] } };
  } catch (e) { return null; }
}

// What the designer is told about the map, in words.
export function describeGeo(geo) {
  if (!geo) return "";
  if (!geo.view) return `\n\nMAP: ${geo.note || "unavailable"}. Design this one without a map.`;
  const pl = geo.places.map((p) => (p.x === null ? `  - ${p.name}: could not be found; leave it off the map` : `  - ${p.name}: x ${p.x}, y ${p.y}${p.found === "estimate" ? " (approximate)" : ""}`)).join("\n");
  const rg = geo.regions.map((r) => r.name).join(", ");
  return `\n\nMAP (real geography, ready in kit.geo; see MAPS in your instructions):
  The base map fills the frame${geo.credit ? " (OpenStreetMap, no labels)" : " (outline map)"}. Places at their true positions in frame pixels:
${pl || "  (none)"}${rg ? `\n  Outlines available with kit.geo.region(ctx, name, …): ${rg}` : ""}`;
}
