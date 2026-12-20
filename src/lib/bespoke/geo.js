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
  const { loadAtlas, findFeature, mainland } = await import("../motion.js");
  const places = [];
  for (const p of raw) {
    // a whole country or US state is placed at the middle of its real outline;
    // a place search for "China" can land on China, Maine
    const whole = await wholeRegion(p.place || p.name, { loadAtlas, findFeature, mainland });
    if (finite(p.lat) && finite(p.lon)) places.push({ name: p.name || p.place, lat: +p.lat, lon: +p.lon, found: "given" });
    else if (whole) places.push({ name: p.name || p.place, lat: whole.c[1], lon: whole.c[0], found: "outline", bounds: whole.b });
    else {
      const r = await locate({ name: p.name, place: p.place || p.name, alt: p.alt || [] });
      if (r && finite(r.lat)) places.push({ name: p.name || p.place, lat: +r.lat, lon: +r.lon, found: r.found });
      else places.push({ name: p.name || p.place, lat: null, lon: null, found: null });
    }
  }
  const located = places.filter((p) => p.lat !== null);

  // 2. regions: real outlines from the atlas (US states, else countries)
  const regions = [];
  for (const name of (m.regions || []).slice(0, 8)) {
    let f = null, d3 = null;
    // a true match in either atlas first: "United States" is the country, not the US Virgin Islands
    const exact = (x) => String(x || "").toLowerCase().replace(/^the /, "").trim();
    for (const region of ["us", "world"]) {
      const a = await loadAtlas(region);
      d3 = a.d3;
      const hit = findFeature(a.features, name, region);
      if (hit && (exact(hit.properties.name) === exact(name) || region === "world")) { f = hit; break; }
    }
    if (!f) {
      const a = await loadAtlas("us");
      f = findFeature(a.features, name, "us");
    }
    if (f) regions.push({ name, f, main: mainland(f, d3), d3 });
  }

  // 3. the area to show: the places, or the regions when there are no places
  let west, east, south, north;
  // a whole country shows all of itself, not just its middle
  const pts = located.flatMap((p) => (p.bounds ? [[p.bounds[0][0], p.bounds[0][1]], [p.bounds[1][0], p.bounds[1][1]], [p.lon, p.lat]] : [[p.lon, p.lat]]));
  if (located.length) {
    west = Math.min(...pts.map((p) => p[0])); east = Math.max(...pts.map((p) => p[0]));
    south = Math.min(...pts.map((p) => p[1])); north = Math.max(...pts.map((p) => p[1]));
  } else if (regions.length) {
    const d3 = regions[0].d3;
    const b = regions.map((r) => d3.geoBounds(r.main));
    west = Math.min(...b.map((x) => x[0][0])); east = Math.max(...b.map((x) => x[1][0]));
    south = Math.min(...b.map((x) => x[0][1])); north = Math.max(...b.map((x) => x[1][1]));
  } else return { places, regions: [], base: null, view: null, credit: "", note: "None of the places could be found on a map." };
  // across the Pacific (the US and China, say): the short way round, not across Europe
  const wide = east - west > 180;
  if (wide) {
    const lons = pts.map((p) => (p[0] < 0 ? p[0] + 360 : p[0]));
    if (lons.length) { west = Math.min(...lons); east = Math.max(...lons); }
    else { const w = west; west = east; east = w + 360; }
  }
  // never closer than a neighbourhood for streets, a stretch of country otherwise
  const minSpan = m.streets ? 0.03 : 0.6;
  if (east - west < minSpan) { const c = (east + west) / 2; west = c - minSpan / 2; east = c + minSpan / 2; }
  if (north - south < minSpan * 0.6) { const c = (north + south) / 2; south = c - minSpan * 0.3; north = c + minSpan * 0.3; }

  // room around the places: the top is kept for a headline, the bottom for the source line
  const pad = half ? { top: 260, bottom: 220, left: 1100, right: 180 } : { top: 280, bottom: 220, left: 300, right: 300 };
  let base = null, view = null, credit = "";
  try {
    // street tiles are for a city or a stretch of country; a hemisphere is drawn from the outlines
    if (wide || east - west > 100) throw new Error("too wide for tiles");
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
  // every state (on a US map) or every country in view, as outlines: for styles that draw the land themselves
  let land = [];
  try {
    const inUS = (lon, lat) => lon > -170 && lon < -60 && lat > 17 && lat < 72;
    const usMap = !wide && (located.some((p) => inUS(p.lon, p.lat)) || regions.some((r) => r.f && r.f.properties && regions[0].d3 && inUS(...regions[0].d3.geoCentroid(r.main))));
    const atlas = await loadAtlas(usMap ? "us" : "world");
    const d3 = atlas.d3;
    const vw = view.west, ve = view.east;
    atlas.features.forEach((f) => {
      const b = d3.geoBounds(f);
      if (!usMap && (b[1][0] < vw - 5 || b[0][0] > ve + 5)) return;
      const rings = ringsOf(f.geometry).map((ring) => { const out = []; let lx = 1e9, ly = 1e9; ring.forEach(([x, y]) => { x = Math.round(x); y = Math.round(y); if (x !== lx || y !== ly) { out.push([x, y]); lx = x; ly = y; } }); return out; })
        .filter((ring) => ring.length > 2 && ring.some(([x, y]) => x > -400 && x < W + 400 && y > -400 && y < H + 400));
      if (rings.length) land.push({ name: f.properties.name, rings });
    });
  } catch (e) { land = []; }
  return {
    base, view, credit, land,
    places: places.map(({ bounds, ...p }) => (p.lat === null ? { ...p, x: null, y: null } : { ...p, ...xy(proj(p.lon, p.lat)) })),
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
  // a longitude is taken on the turn of the globe the view shows
  const unwrap = (lon) => { let l = lon; while (l < x0 - 90) l += 360; while (l >= x0 + 270) l -= 360; return l; };
  return (lon, lat) => [((unwrap(lon) - x0) / (x1 - x0)) * W, ((mercY(lat) - y0) / (y1 - y0)) * H];
}

// A plain dark land-and-water map from the atlas, when tiles can't be reached.
async function atlasBase(b, pad) {
  try {
    const { loadAtlas } = await import("../motion.js");
    const world = await loadAtlas("world"), us = await loadAtlas("us");
    const d3 = world.d3;
    const box = { type: "Feature", geometry: { type: "MultiPoint", coordinates: [[b.west, b.south], [b.east, b.north]] } };
    const projection = d3.geoMercator().rotate([-(b.west + b.east) / 2, 0]).fitExtent([[pad.left, pad.top], [W - pad.right, H - pad.bottom]], box);
    const c = new OffscreenCanvas(W, H), ctx = c.getContext("2d");
    ctx.fillStyle = "#121826"; ctx.fillRect(0, 0, W, H);
    const path = d3.geoPath(projection, ctx);
    ctx.fillStyle = "#141116"; ctx.strokeStyle = "#4A4250"; ctx.lineWidth = 1.2;
    world.features.forEach((f) => { ctx.beginPath(); path(f); ctx.fill(); ctx.stroke(); });
    ctx.setLineDash([4, 3]);
    us.features.forEach((f) => { ctx.beginPath(); path(f); ctx.stroke(); });
    const nw = projection.invert([0, 0]), se = projection.invert([W, H]);
    // the view's longitudes run continuously west to east, even across the date line
    let west = nw[0], east = se[0];
    while (east <= west) east += 360;
    return { base: c.transferToImageBitmap(), view: { west, north: nw[1], east, south: se[1] } };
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
${pl || "  (none)"}${rg ? `\n  Outlines available with kit.geo.region(ctx, name, …): ${rg}` : ""}${geo.land && geo.land.length ? `\n  All ${geo.land.length} ${geo.land.length > 40 && geo.land.some((l) => l.name === "Texas") ? "states" : "countries"} in view are in kit.geo.land (draw them all with kit.geo.drawLand), and any of them can be drawn by name with kit.geo.region.` : ""}`;
}

// The middle of a country or US state, when a place is one by name.
async function wholeRegion(name, { loadAtlas, findFeature, mainland }) {
  const n = String(name || "").trim();
  if (!n || n.includes(",")) return null;
  const clean = (x) => String(x || "").toLowerCase().replace(/^the /, "").trim();
  for (const region of ["us", "world"]) {
    try {
      const a = await loadAtlas(region);
      const f = findFeature(a.features, n, region);
      // only a true match: "Georgia" the state, never a fuzzy one
      if (f && (clean(f.properties.name) === clean(n) || region === "world" && ["united states", "usa", "us", "america", "uk", "britain", "russia", "south korea", "north korea"].includes(clean(n)))) {
        const main = mainland(f, a.d3);
        return { c: a.d3.geoCentroid(main), b: a.d3.geoBounds(main) };
      }
    } catch (e) { /* no atlas: fall back to the place search */ }
  }
  return null;
}

// THE HOUSE MAP (press map template): the story's country or US state whole in a 984 × 840 panel, every
// neighbour in view, and the places as points, all in panel pixels. spec = { country, places: [{ name, place, lat, lon }] }
const PANEL = { w: 984, h: 840 };
const panelCache = new Map();
export function prepareMapPanel(spec) {
  const key = JSON.stringify(spec || {});
  if (!panelCache.has(key)) panelCache.set(key, buildPanel(spec || {}).catch((e) => { panelCache.delete(key); throw e; }));
  return panelCache.get(key);
}
async function buildPanel(spec) {
  const { loadAtlas, findFeature, mainland } = await import("../motion.js");
  const { locate } = await import("../geocode.js");
  // the places first: they decide the country when none was named
  const pts = [];
  for (const p of (spec.places || []).slice(0, 6)) {
    if (finite(p.lat) && finite(p.lon)) pts.push({ name: p.name, lat: +p.lat, lon: +p.lon });
    else {
      const r = await locate({ name: p.name, place: p.place || p.name, alt: [] }).catch(() => null);
      if (r && finite(r.lat)) pts.push({ name: p.name, lat: +r.lat, lon: +r.lon });
    }
  }
  // the focus: a US state on the US atlas, else a country; or the country holding the first place
  let atlas = null, focus = null;
  if (spec.country) {
    const us = await loadAtlas("us"), hitUs = findFeature(us.features, spec.country, "us");
    const exact = (x) => String(x || "").toLowerCase().replace(/^the /, "").trim();
    if (hitUs && exact(hitUs.properties.name) === exact(spec.country)) { atlas = us; focus = hitUs; }
    else { const w = await loadAtlas("world"); const hit = findFeature(w.features, spec.country, "world"); if (hit) { atlas = w; focus = hit; } }
  }
  if (!focus && pts.length) {
    const w = await loadAtlas("world");
    const hit = w.features.find((f) => w.d3.geoContains(f, [pts[0].lon, pts[0].lat]));
    if (hit) { atlas = w; focus = hit; }
  }
  if (!focus) return null;
  const d3 = atlas.d3, main = mainland(focus, d3);
  // frame the mainland, and any place outside it
  const frameOf = { type: "FeatureCollection", features: [main, ...pts.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] } }))] };
  const proj = d3.geoMercator().fitExtent([[70, 60], [PANEL.w - 70, PANEL.h - 60]], frameOf);
  const ringsOf = (geom) => {
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
    return polys.flatMap((poly) => poly.map((ring) => ring.map((pt) => proj(pt)).map(([x, y]) => [Math.round(x), Math.round(y)])));
  };
  const inView = (r) => r.length > 2 && r.some(([x, y]) => x > -300 && x < PANEL.w + 300 && y > -300 && y < PANEL.h + 300);
  // neighbours: from the world atlas (a US state's neighbours from the US atlas)
  const land = atlas.features.map((f) => ({ name: f.properties.name, focus: f === focus, rings: ringsOf(f === focus ? main.geometry : f.geometry).filter(inView) })).filter((l) => l.rings.length);
  if (atlas !== (await loadAtlas("world"))) {
    // a US state: Canada and Mexico too, when they're in view
    const w = await loadAtlas("world");
    w.features.filter((f) => /canada|mexico/i.test(f.properties.name)).forEach((f) => { const rings = ringsOf(f.geometry).filter(inView); if (rings.length) land.push({ name: f.properties.name, focus: false, rings }); });
  }
  // the places, with their label on the side that has room (and not on top of the one above)
  const cities = pts.map((p) => { const [x, y] = proj([p.lon, p.lat]); return { name: p.name, x: Math.round(x), y: Math.round(y) }; })
    .filter((c) => c.x > 0 && c.x < PANEL.w && c.y > 0 && c.y < PANEL.h);
  cities.forEach((c, i) => {
    c.side = c.x > PANEL.w * 0.66 ? "left" : "right";
    const clash = cities.slice(0, i).find((o) => Math.abs(o.y - c.y) < 56 && o.side === c.side && Math.abs(o.x - c.x) < 260);
    if (clash) c.side = c.side === "left" ? "right" : "left";
  });
  return { w: PANEL.w, h: PANEL.h, land, cities };
}
