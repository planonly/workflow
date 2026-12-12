// Which sentences of a voice-over block have nothing on screen.
// A block's graphics and shots each name, in "covers", the sentence or
// sentences they play over; a sentence counts as covered when an entry's
// stretch takes in at least half of its words.

const norm = (t) => String(t || "").toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9'$% ]+/g, " ").replace(/\s+/g, " ").trim();

export function sentencesOf(text) {
  const parts = String(text || "").match(/[^.!?]+(?:[.!?]+["”’)]*|$)/g) || [];
  return parts.map((s) => s.trim()).filter((s) => norm(s).split(" ").filter(Boolean).length >= 3);
}

// The word range [from, to) of "covers" inside "text", or null. Matches on the
// first few words, then on the last few, so a covers that drifts slightly in
// the middle still lands.
function rangeOf(all, covers) {
  const want = norm(covers).split(" ").filter(Boolean);
  if (!want.length) return null;
  const n = Math.min(5, want.length);
  const head = want.slice(0, n).join(" "), tail = want.slice(-n).join(" ");
  let a = -1, b = -1;
  for (let i = 0; i + n <= all.length; i++) {
    const w = all.slice(i, i + n).join(" ");
    if (a < 0 && w === head) a = i;
    if (w === tail && (a < 0 || i >= a)) b = i + n;
  }
  if (a >= 0) return [a, b > a ? b : Math.min(all.length, a + want.length)];
  if (b >= 0) return [Math.max(0, b - want.length), b];
  return null;
}

export function gapsIn(text, entries) {
  const all = norm(text).split(" ").filter(Boolean);
  const ranges = (entries || []).map((e) => e && rangeOf(all, e.covers)).filter(Boolean);
  const out = [];
  let pos = 0;
  sentencesOf(text).forEach((s) => {
    const len = norm(s).split(" ").filter(Boolean).length;
    // find where this sentence starts, from where the last one ended
    const first = norm(s).split(" ").slice(0, Math.min(4, len)).join(" ");
    let at = pos;
    for (let i = pos; i + 4 <= all.length + 4 && i < all.length; i++) if (all.slice(i, i + Math.min(4, len)).join(" ") === first) { at = i; break; }
    const from = at, to = at + len;
    pos = to;
    const covered = ranges.some(([a, b]) => Math.min(b, to) - Math.max(a, from) >= len * 0.5);
    if (!covered) out.push(s);
  });
  return out;
}

// A rough image search for a line nobody planned a picture for: its names and
// nouns, without the small words.
const SMALL = new Set("a an the and or but if of to in on at by for with from as is was were be been are it its this that these those he she they his her their them who which what when where how than then there here has have had do did does not no so up out over into about after before also just only very more most can could would should will may might said says say".split(" "));
export function searchFor(sentence) {
  const ws = String(sentence || "").replace(/[“”"‘’]/g, "").split(/\s+/).map((w) => w.replace(/[^A-Za-z0-9'$%-]/g, "")).filter((w) => w && !SMALL.has(w.toLowerCase()));
  return ws.slice(0, 7).join(" ");
}
