// Several source videos in one transcript. Each source's transcript sits under
// a header line naming it, so one stored text carries every source and where
// each one is from:
//   === SOURCE A · CNN · House overrides the veto · https://youtu.be/… ===

const HEADER = /^=== SOURCE ([A-Z]) · (.*?) · (.*?)(?: · (https?:\/\/\S+))? ===\s*$/;

export function parseSources(text) {
  const lines = String(text || "").split(/\r?\n/);
  const out = [];
  let cur = null;
  for (const line of lines) {
    const m = line.match(HEADER);
    if (m) { cur = { id: m[1], outlet: m[2].trim(), name: m[3].trim(), link: m[4] || "", lines: [] }; out.push(cur); continue; }
    if (cur) cur.lines.push(line);
  }
  return out.map(({ lines: l, ...s }) => ({ ...s, text: l.join("\n").trim() }));
}

const clean = (s) => String(s || "").replace(/[·\r\n]+/g, " ").replace(/\s+/g, " ").trim();

export function composeSources(list) {
  return list.map((s, i) => {
    const id = String.fromCharCode(65 + i);
    return `=== SOURCE ${id} · ${clean(s.outlet) || `Source ${id}`} · ${clean(s.name) || "Transcript"}${/^https?:\/\//.test(s.link || "") ? ` · ${s.link.trim()}` : ""} ===\n${String(s.text || "").trim()}`;
  }).join("\n\n");
}

// A readable name for a transcript file: "SOURCE_TRANSCRIPTHouse_overrides_Trump_s…txt" → "House overrides Trump s…"
export function nameFromFile(fileName) {
  return String(fileName || "")
    .replace(/\.(txt|srt|vtt)$/i, "")
    .replace(/^(source[_ -]?)?transcript[_ -]?/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

const norm = (t) => String(t || "").toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

// Which source a clip's words are in, or null when there's only one source
// (or the words can't be found).
export function sourceOf(text, phrase) {
  const list = parseSources(text);
  if (list.length < 2) return list.length === 1 ? list[0] : null;
  const want = norm(phrase).split(" ").slice(0, 8).join(" ");
  if (!want) return null;
  for (const s of list) if (norm(s.text).includes(want)) return s;
  const short = want.split(" ").slice(0, 4).join(" ");
  for (const s of list) if (norm(s.text).includes(short)) return s;
  return null;
}

export const sourceLabel = (s) => (s ? `${s.outlet}${s.name ? ` · ${s.name}` : ""}` : "");
