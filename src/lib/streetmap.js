// Street-level maps for animations: a city, a neighbourhood, a station, an
// address. Map data is OpenStreetMap (© OpenStreetMap contributors, ODbL),
// served free by OpenFreeMap; MapLibre draws it once, off screen, in the
// Founding Press dark style, and the animation then moves over that picture.

const SOURCE = "https://tiles.openfreemap.org/planet";
const GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
export const OSM_CREDIT = "© OpenStreetMap contributors";

const C = {
  bg: "#0F0D11", water: "#121826", waterLine: "#1A2236", park: "#121813", land: "#141116",
  building: "#1D1A20", buildingEdge: "#27222A",
  minor: "#29252D", major: "#3A3440", motorway: "#4A414C",
  rail: "#2B2A3A", subway: "#3F6BFF", label: "#8E8794", labelHalo: "#0F0D11", place: "#B9B2BE",
};

function style(labels = true) {
  const road = (id, classes, color, widths, extra = {}) => ({
    id, type: "line", source: "omt", "source-layer": "transportation",
    filter: ["in", ["get", "class"], ["literal", classes]],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": color, "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 10, widths[0], 14, widths[1], 17, widths[2]], ...extra },
  });
  const out = {
    version: 8,
    glyphs: GLYPHS,
    sources: { omt: { type: "vector", url: SOURCE } },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": C.land } },
      { id: "landcover", type: "fill", source: "omt", "source-layer": "landcover", filter: ["in", ["get", "class"], ["literal", ["grass", "wood", "farmland"]]], paint: { "fill-color": C.park, "fill-opacity": 0.7 } },
      { id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": C.park } },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": C.water } },
      { id: "waterway", type: "line", source: "omt", "source-layer": "waterway", paint: { "line-color": C.waterLine, "line-width": 1.2 } },
      { id: "building", type: "fill", source: "omt", "source-layer": "building", minzoom: 13, paint: { "fill-color": C.building, "fill-outline-color": C.buildingEdge } },
      road("road-minor", ["minor", "service", "track", "path"], C.minor, [0.4, 1.6, 6]),
      road("road-mid", ["tertiary", "secondary"], C.major, [0.8, 2.6, 9]),
      road("road-major", ["primary", "trunk"], C.major, [1.2, 3.4, 12]),
      road("road-motorway", ["motorway"], C.motorway, [1.4, 4, 14]),
      { id: "rail", type: "line", source: "omt", "source-layer": "transportation", filter: ["all", ["==", ["get", "class"], "rail"], ["!=", ["get", "subclass"], "subway"]],
        paint: { "line-color": C.rail, "line-width": 1.4, "line-dasharray": [3, 2] } },
      { id: "subway", type: "line", source: "omt", "source-layer": "transportation", filter: ["any", ["==", ["get", "subclass"], "subway"], ["==", ["get", "class"], "transit"]],
        paint: { "line-color": C.subway, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1, 14, 2.4, 17, 4], "line-opacity": 0.75 } },
      { id: "border-state", type: "line", source: "omt", "source-layer": "boundary", filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]],
        paint: { "line-color": "#4A4250", "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.6, 8, 1.4], "line-dasharray": [3, 2] } },
      { id: "border-country", type: "line", source: "omt", "source-layer": "boundary", filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1], ["!=", ["get", "disputed"], 1]],
        paint: { "line-color": "#6A6170", "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.8, 6, 2] } },
      { id: "street-names", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 14,
        layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 12 },
        paint: { "text-color": C.label, "text-halo-color": C.labelHalo, "text-halo-width": 1.2, "text-opacity": 0.8 } },
      { id: "water-names", type: "symbol", source: "omt", "source-layer": "water_name",
        layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Italic"], "text-size": 14 },
        paint: { "text-color": "#46506A", "text-halo-color": C.water, "text-halo-width": 1 } },
      { id: "countries", type: "symbol", source: "omt", "source-layer": "place", filter: ["==", ["get", "class"], "country"], maxzoom: 7,
        layout: { "text-field": ["upcase", ["coalesce", ["get", "name:en"], ["get", "name"]]], "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 2, 11, 6, 16], "text-letter-spacing": 0.2, "text-max-width": 7 },
        paint: { "text-color": "#8A8290", "text-halo-color": C.labelHalo, "text-halo-width": 1.2 } },
      { id: "states", type: "symbol", source: "omt", "source-layer": "place", filter: ["==", ["get", "class"], "state"], minzoom: 3, maxzoom: 8,
        layout: { "text-field": ["upcase", ["coalesce", ["get", "name:en"], ["get", "name"]]], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-letter-spacing": 0.2, "text-max-width": 7 },
        paint: { "text-color": "#6E6774", "text-halo-color": C.labelHalo, "text-halo-width": 1 } },
      { id: "places", type: "symbol", source: "omt", "source-layer": "place", filter: ["in", ["get", "class"], ["literal", ["suburb", "neighbourhood", "quarter", "town", "city", "borough", "village"]]],
        layout: { "text-field": ["upcase", ["coalesce", ["get", "name:en"], ["get", "name"]]], "text-font": ["Noto Sans Regular"], "text-size": ["match", ["get", "class"], ["city"], 18, ["borough", "town"], 15, 12], "text-letter-spacing": 0.18, "text-max-width": 8 },
        paint: { "text-color": C.place, "text-halo-color": C.labelHalo, "text-halo-width": 1.5, "text-opacity": 0.75 } },
    ],
  };
  // without labels: only the map itself, for designs that set their own type
  if (!labels) out.layers = out.layers.filter((l) => l.type !== "symbol");
  return out;
}

// MapLibre does its tile work in a separate worker file; ship it as an asset
// and point MapLibre at it, since a bundler can't follow how it finds it.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

let libLoading = null;
const lib = () => (libLoading = libLoading || import("maplibre-gl").then((m) => {
  const ml = m.default || m;
  if (ml.setWorkerUrl) ml.setWorkerUrl(new URL(workerUrl, location.href).href);
  return ml;
}));

// Render the map for these places into an image the size of the frame (or of
// a scene's box), with the places inside `pad`. Resolves to
// { img, project(lon, lat) -> [x, y] } in that image's pixels, or null.
export async function renderStreetMap({ points = [], width, height, pad, zoom, bounds, maxZoom = 15.5, geoms = [], also = [], ladderFrom = null, labels = true }) {
  const maplibregl = await lib();
  const div = document.createElement("div");
  Object.assign(div.style, { position: "fixed", left: "-20000px", top: "0", width: `${width}px`, height: `${height}px`, pointerEvents: "none" });
  document.body.appendChild(div);
  const lons = points.map((p) => p.lon), lats = points.map((p) => p.lat);
  if (!lons.length && bounds) { lons.push((bounds[0][0] + bounds[1][0]) / 2); lats.push((bounds[0][1] + bounds[1][1]) / 2); }
  const map = new maplibregl.Map({
    container: div, style: style(labels), interactive: false, attributionControl: false,
    preserveDrawingBuffer: true, fadeDuration: 0, pixelRatio: 1,
    center: [lons.reduce((a, b) => a + b, 0) / lons.length, lats.reduce((a, b) => a + b, 0) / lats.length],
    zoom: zoom || 14,
  });
  try {
    if (bounds) map.fitBounds(bounds, { padding: pad, maxZoom, duration: 0 });
    else if (points.length > 1 && !zoom) {
      map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: pad, maxZoom, duration: 0 });
    }
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("The street map took too long to load.")), 25000);
      map.once("idle", () => { clearTimeout(timer); resolve(); });
      map.once("error", (e) => { if (e && e.error && /Failed to fetch|NetworkError|Load failed/i.test(String(e.error.message))) { clearTimeout(timer); reject(new Error("Couldn't reach the map server. Check your internet connection and try again.")); } });
    });
    const src = map.getCanvas();
    const img = document.createElement("canvas"); img.width = width; img.height = height;
    img.getContext("2d").drawImage(src, 0, 0, width, height);
    const project = (lon, lat) => { const p = map.project([lon, lat]); return [p.x, p.y]; };
    const proj = points.map((p) => project(p.lon, p.lat));
    // shapes to draw over the map (highlighted countries or states), in pixels
    const rings = geoms.map((g) => {
      if (!g) return [];
      const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
      return polys.flatMap((poly) => poly.map((ring) => ring.map(([lo, la]) => project(lo, la))));
    });
    const alsoProj = also.map(([lo, la]) => project(lo, la));
    // the image's geographic edges (Web Mercator, no rotation), so any point can be placed on it later
    const nw = map.unproject([0, 0]), se = map.unproject([width, height]);
    const view = { west: nw.lng, north: nw.lat, east: se.lng, south: se.lat };
    // the zoom ladder: the same spot at wider zooms, for a fall from country to street
    const ladder = [];
    const zEnd = map.getZoom();
    if (ladderFrom != null) {
      const c = map.getCenter();
      for (let z = ladderFrom; z < zEnd - 0.4; z += 1.25) {
        map.jumpTo({ center: c, zoom: z });
        await new Promise((resolve) => { const tm = setTimeout(resolve, 15000); map.once("idle", () => { clearTimeout(tm); resolve(); }); });
        const im = document.createElement("canvas"); im.width = width; im.height = height;
        im.getContext("2d").drawImage(map.getCanvas(), 0, 0, width, height);
        ladder.push({ z, img: im });
      }
    }
    return { img, proj, rings, alsoProj, zoom: zEnd, ladder, view };
  } finally {
    map.remove(); div.remove();
  }
}

// Straight-line distance in miles and kilometres between two places.
export function distance(a, b) {
  const R = 6371, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  const km = 2 * R * Math.asin(Math.sqrt(h));
  return { km, mi: km * 0.621371 };
}
