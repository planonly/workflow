// Turns a generated voice-over video into a running order the editor can cut
// from: every block with its length, where it sits on the edit, and — for
// source clips — where to find it in the source. Pure functions, no React.

import { cleanTranscript } from "./ai";
import { gapsIn, searchFor } from "./coverage";
import { pressTemplate } from "./pressTemplates";
import { dropHandoff } from "./clipSnap";
import { fxKind, stingKind } from "./transitions";

const WORDS_PER_SEC = 2.5;
const MARK = /\[(\d{2}:\d{2}:\d{2})-(\d{2}:\d{2}:\d{2})\]/g;

export const toSec = (hms) => {
  const m = (hms || "").match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null;
};
export function parseRange(tc) {
  const m = (tc || "").match(/(\d{1,2}:\d{2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2}:\d{2})/);
  if (!m) return null;
  const a = toSec(m[1]), b = toSec(m[2]);
  return a != null && b != null && b > a ? [a, b] : null;
}
// 0:45, 3:13, 1:02:05
export function clock(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}
// 00:28:05 as the source's own timecode
export const srcClock = (sec) => [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), Math.floor(sec % 60)].map((n) => String(n).padStart(2, "0")).join(":");
// "31s", "1m 04s"
export function len(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}
// Where an animation sits inside a voice-over block: the share of the block's
// words before and through the line it covers. Null when the line isn't found.
const norm = (t) => (t || "").toLowerCase().replace(/[^a-z0-9$%.\s]/g, " ").replace(/\s+/g, " ").trim();
// When each word of a line is spoken, estimated at an even pace until the real
// audio exists: [{ w, t }] with t in seconds from the line's start.
export function estimateCues(text, seconds) {
  const ws = norm(text).split(" ").filter(Boolean);
  if (!ws.length) return [];
  const per = seconds ? seconds / ws.length : 1 / WORDS_PER_SEC;
  return ws.map((w, k) => ({ w, t: Math.round(k * per * 100) / 100 }));
}

export function coverSpan(text, covers) {
  const all = norm(text).split(" ").filter(Boolean);
  const want = norm(covers).split(" ").filter(Boolean);
  if (!all.length || !want.length) return null;
  const head = want.slice(0, Math.min(6, want.length)).join(" ");
  for (let i = 0; i + Math.min(6, want.length) <= all.length; i++) {
    if (all.slice(i, i + Math.min(6, want.length)).join(" ") === head) {
      const end = Math.min(all.length, i + want.length);
      return { from: i / all.length, to: end / all.length, i, j: end };
    }
  }
  return null;
}
// A shot's searches, each with where to run it. Older packages have one plain
// search in "find" and more in "extra" or "also"; those count as image searches.
const WHERE = ["video", "images", "news", "x"];
export function searchesOf(sh) {
  if (!sh) return [];
  const list = Array.isArray(sh.find) ? sh.find : [sh.find, ...(Array.isArray(sh.extra) ? sh.extra : []), ...(Array.isArray(sh.also) ? sh.also : [])];
  const seen = new Set();
  return list.map((f) => (typeof f === "string" ? { q: f, where: "images" } : f && typeof f.q === "string" ? { q: f.q, where: WHERE.includes(f.where) ? f.where : "images", recent: !!f.recent } : null))
    .filter((f) => f && f.q.trim() && !seen.has(f.where + f.q) && seen.add(f.where + f.q)).slice(0, 4);
}
// Page links Clip Studio found while researching: kept only if they look like real web addresses.
function linksOf(sh) {
  return (Array.isArray(sh && sh.links) ? sh.links : []).filter((l) => l && typeof l.url === "string" && /^https?:\/\/[^\s/]+\.[^\s]+$/.test(l.url.trim())).map((l) => ({ label: String(l.label || "").trim() || new URL(l.url.trim()).hostname.replace(/^www\./, ""), url: l.url.trim() })).slice(0, 4);
}
// A search as a link. "recent" (a search for this story's own coverage) shows only the last week's results:
// YouTube's "this week" filter, Google's past-week filter; X is always newest first.
export const searchUrl = ({ q, where, recent }) => where === "video" ? `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}${recent ? "&sp=EgIIAw%253D%253D" : ""}`
  : where === "news" ? `https://www.google.com/search?tbm=nws&q=${encodeURIComponent(q)}${recent ? "&tbs=qdr:w" : ""}`
  : where === "x" ? `https://x.com/search?q=${encodeURIComponent(q)}&f=live`
  : `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}${recent ? "&tbs=qdr:w" : ""}`;
export const WHERE_LABEL = { video: "YouTube", images: "Images", news: "News", x: "X" };

const GRAPHIC_KINDS = ["map", "number", "bars", "timeline", "card", "scene", "custom"];

// A map is never one panel among designed elements: the street map and our own
// pieces look wrong side by side. A scene that holds a map becomes a full-frame
// map, its headline as the map's title and a short line as its caption.
function mapOutOfScene(g) {
  if (!g || g.kind !== "scene" || !Array.isArray(g.elements)) return g;
  const m = g.elements.find((e) => e && e.type === "map");
  if (!m) return g;
  const texts = g.elements.filter((e) => e && e !== m && (e.type === "text" || e.type === "number") && (e.text || e.value)).map((e) => String(e.text || e.value));
  const { type, box, enter, exitCue, cue, frame, ...mapPart } = m;
  return { ...mapPart, kind: "map", covers: g.covers, title: g.title || texts[0] || "", caption: texts.filter((x) => x !== g.title).slice(0, 2).join(" · "), source: g.source || "" };
}

export const words = (t) => (t || "").trim().split(/\s+/).filter(Boolean).length;

// Short fingerprint of a script, so audio made from an older wording is spotted.
export function textHash(t) {
  let h = 5381;
  const s = (t || "").trim();
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// A searchable version of the transcript: lowercase letters and digits with
// single spaces, timestamps dropped, and a map back to the real positions —
// so a phrase still matches when the model's punctuation or spacing differs.
function index(text) {
  const norm = [];
  const pos = [];
  let lastSpace = true;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "[" && /^\[\d{2}:\d{2}:\d{2}-\d{2}:\d{2}:\d{2}\]/.test(text.slice(i, i + 19))) { i += 18; continue; }
    const c = text[i].toLowerCase();
    if (/[a-z0-9]/.test(c)) { norm.push(c); pos.push(i); lastSpace = false; }
    else if (!lastSpace && c !== "'" && c !== "’") { norm.push(" "); pos.push(i); lastSpace = true; }
  }
  return { norm: norm.join(""), pos };
}
const normPhrase = (p) => index(p || "").norm.trim();

// When the word at idx is spoken: inside its timestamped line, by its share of the line's words.
// A line's stamp is whole seconds for the whole line, so a clip that starts or ends mid-line gets its time
// from where in the line its words fall, not the line's start or end.
function timeAt(text, idx, edge) {
  let last = null, next = null, m;
  MARK.lastIndex = 0;
  while ((m = MARK.exec(text))) { if (m.index <= idx) last = m; else { next = m; break; } }
  if (!last) return null;
  const a = toSec(last[1]), b = toSec(last[2]);
  const from = last.index + last[0].length, to = next ? next.index : text.length;
  const count = (s) => (s.match(/[A-Za-z0-9][^\s]*/g) || []).length;
  const all = count(text.slice(from, to)), before = count(text.slice(from, idx));
  if (!all) return edge === "end" ? b : a;
  // the start of a word is when it begins; the end of the clip's last word is when it ends
  const share = Math.min(1, (before + (edge === "end" ? 1 : 0)) / all);
  return a + (b - a) * share;
}

function blockAt(text, idx) {
  let last = null;
  MARK.lastIndex = 0;
  let m;
  while ((m = MARK.exec(text)) && m.index <= idx) last = m;
  return last ? { start: toSec(last[1]), end: toSec(last[2]) } : null;
}

// Where a clip is in the source, and how long it runs.
export function locateClip(transcript, clip) {
  const text = transcript || "";
  const ix = index(text);
  const a = normPhrase(clip.startsWith), b = normPhrase(clip.endsWith);
  const ai = a ? ix.norm.indexOf(a) : -1;
  const bi = b && ai !== -1 ? ix.norm.indexOf(b, ai) : -1;
  const model = parseRange(clip.timecode);
  // raw footage plays whole, words or not
  if (clip.whole && model) return { found: true, seconds: model[1] - model[0], sourceIn: model[0], sourceOut: model[1] };
  if (ai !== -1 && bi !== -1) {
    const spoken = ix.norm.slice(ai, bi + b.length);
    const startAt = ix.pos[ai], endAt = ix.pos[Math.min(bi + b.length - 1, ix.pos.length - 1)];
    const s = timeAt(text, startAt, "start"), e = timeAt(text, endAt, "end");
    // with timestamps, the clip lasts as long as the source says (what the editor cuts); without, from its words
    if (s != null && e != null && e > s) {
      const sourceIn = Math.floor(s), sourceOut = Math.ceil(e);
      return { found: true, seconds: Math.max(1, Math.round(e - s)), sourceIn, sourceOut };
    }
    const seconds = Math.max(1, Math.round(words(spoken) / WORDS_PER_SEC));
    return { found: true, seconds, sourceIn: model ? model[0] : null, sourceOut: model ? model[1] : null };
  }
  return {
    found: false,
    seconds: model ? model[1] - model[0] : Math.max(1, Math.round(words(clip.quote) / WORDS_PER_SEC)),
    sourceIn: model ? model[0] : null, sourceOut: model ? model[1] : null,
  };
}

// Levels in dB (the editor's mix): 0 dB is as made; -60 or below is silent.
export const dbGain = (db) => { const d = Number(db) || 0; return d <= -60 ? 0 : Math.pow(10, d / 20); };
// the loudness of one block or sound: its track's level and its own
export function gainOf(plan, it) {
  const m = (plan && plan.mix) || {};
  const track = it.type === "vo" ? m.A1 : it.type === "sfx" ? m.A4 : m.A2;
  return dbGain(track) * dbGain((m.vol || {})[it.id] != null ? m.vol[it.id] : it.db);
}
// the file a V2 shot plays: its own, else (a piece cut from another shot) the one it was cut from, further in
export function slotOf(sh, files) {
  if (!sh) return null;
  if (files && files[sh.id]) return { slot: sh.id, offset: 0 };
  if (sh.fileOf && files && files[sh.fileOf]) return { slot: sh.fileOf, offset: sh.mediaOffset || 0 };
  return { slot: sh.id, offset: 0 };
}
// how fast a V2 clip plays (1: as filmed); the second half of a razored shot keeps the first's until it has its own
export const rateOf = (plan, id, fileOf) => { const s = (plan && plan.speed) || {}; return Math.max(0.25, Math.min(4, Number(s[id] != null ? s[id] : fileOf ? s[fileOf] : 1) || 1)); };
// where a source clip's picture and its sound come from: the source video, or the editor's own file for that clip
export const pictureSlot = (it) => (it && it.own ? it.own.slot : "source");
export const soundSlot = (it) => (it && it.own && it.own.mode === "full" ? it.own.slot : "source");
// the words an editor can change on a name plate, a locator or a source line
export const PLATE_FIELDS = {
  lowerThird: [["name", "Name", 60], ["role", "Title", 80], ["place", "Place", 30], ["tag", "Tag", 24]],
  twoGuests: [["name", "Left name", 60], ["role", "Left title", 80], ["name2", "Right name", 60], ["role2", "Right title", 80]],
  locator: [["place", "Place", 40], ["detail", "Detail", 40]],
  source: [["outlet", "Outlet", 40]],
};
// the transition into a block: { kind, seconds, sound } or null (a cut). A block's own choice wins over the one set
// for every cut; "clips" sets it only going into a source clip and coming back out of one.
export function fxInto(plan, id) {
  const fx = (plan && plan.fx) || {};
  // a block that comes in behind a logo has no transition of its own
  if ((plan.stings || []).some((s) => s.into === id)) return null;
  const own = fx.each && fx.each[id];
  const v = own || fx.all || null;
  const o = v && typeof v === "object" ? v : { k: v }, d = fxKind(o.k);
  if (!d) return null;
  const items = plan.items || [], sh = (plan.shots || []).find((x) => x.id === id), it = sh ? items.find((x) => x.id === sh.blockId) : items.find((x) => x.id === id);
  if ((sh ? sh.at : it ? it.at : 0) < 0.05) return null; // nothing before it to come from
  if (!own && sh && sh.over) return null; // laid over a clip: a plain cut unless the editor picks one
  if (!own && o.on === "clips") {
    if (it && !sh && it.piece > 1) return null; // a cut the editor made inside one clip stays a cut
    const i = items.indexOf(it), first = sh && Math.abs(sh.at - it.at) < 0.05 && items[i - 1] && items[i - 1].type !== "vo";
    if (!(it && it.type === "clip" && !sh) && !first) return null;
  }
  // the cut is in its middle: half of it over the end of the picture before, half over the start of this one
  const room = sh ? sh.seconds : it ? it.seconds : 9, before = sh && (it.shots || [])[(it.shots || []).indexOf(sh) - 1], prior = sh && sh.over ? it : before || items[items.indexOf(it) - 1];
  const seconds = Math.max(0.1, Math.min(Number(o.s) || d.seconds, room, prior ? prior.seconds : 9));
  return { kind: d.kind, seconds, pre: seconds / 2, sound: o.q === true ? "" : d.sound, takes: d.takes || 0, lead: d.seconds / 2 };
}
// how long each house sound runs (sfx.js); a transition's or a logo's starts 0.1s before it does
export const SFX_LEN = { whip: 0.78, press: 1.27, zoom: 0.97, print: 1.27, through: 1.31, next: 1.89, story: 2.34, topic: 2.42, tag: 2.06, breaking: 2.73, opener: 3.67, close: 3.48, whoosh: 0.75, hit: 1.21, riser: 2.18, tick: 0.35 };

// The whole running order. audio: { [blockId]: { seconds, textHash, url } };
// edits: { [blockId]: text }; speed: the voice's speaking speed (1 = normal).
// cut: the editor's trims and moves on the timeline, kept on the package:
//   clip[id] = { in, out }  seconds taken off (+) or added (−) at the clip's start, added (+) at its end (ripples)
//   cut[shotId] = s         where a shot starts, in seconds from its voice-over block's start (the cut before it)
//   gfx[id] = { off, seconds }  an animation's start from its block's start, and its length
//   strip[id] = { off }     where a headline change happens, from its block's start
//   drop[id] = true         a block taken out (voice-over, clip, cold open, shot, animation); the rest closes up
//   split[id] = [..]        cuts made with the razor: a shot's, in seconds from its block's start; a clip's, in seconds of the source
//   mix = { A1, A2, A3, A4, vol: { [id]: dB }, fadeIn, fadeOut }   levels in dB, the music's fades in seconds
//   fxAll, fx[id]           transitions into every cut, or into one block: a kind ("dissolve"), or { k: kind, s: seconds, q: true for
//                           no sound (false: with one), on: "clips" (fxAll only) }; "cut" undoes it for one block
//   sting[blockId] = { k, w, q }   a logo before a block, with its own time (k: opener, next, story, topic, tag, breaking; w: its
//                           words; q: true for no sound); false: none there. signoff: { k: "close", q } at the end, or false
//   sfx = [{ id, t, kind, db, name, seconds }]   sound effects on A4 (kind: whoosh, hit, riser, tick, file)
//   frame[id] = { s, x, y }  a clip's or shot's framing: scale (1 fills the frame), and a shift as a share of the frame
//   speed[shotId] = 0.25 to 4   how fast a V2 clip plays
//   stripText[id] = "..."   a headline strip's words, as the editor wrote them; stripHead = { topic, place, source } for every strip
//                           (source: the outlet credited on the strip's tab while their footage plays)
//   own[id]                 one source clip (or the cold open) swapped for the editor's own file, the others untouched:
//                           { mode: "full", parts: [{ k, slot, in, out }] }  its picture and its sound; its length is the part used
//                           { mode: "picture", slot, off }                  only the picture: the source's words play under it
//   order = [ids]           the running order as the editor set it (the cold open always first); a block not in it keeps its neighbour
//   addClips = [{ id, after, speaker, startsWith, endsWith, quote }]   source clips the editor added, each after a block
//   addShots = [{ id, blockId, off }]                                  shots added over a voice-over, off seconds into it
//   addShots = [{ id, blockId, off, src, seconds, over: true }]        ones laid over a source clip, whose own sound goes on: from a
//                                                                      moment of the source (src; off when that isn't known), for its own length
//   addPlates = [{ id, blockId, off, seconds, pkg, fields }]           name plates and locations added
//   addStrips = [{ id, blockId, off, headline }], stripDrop[key]       headlines added, and ones taken out (the one before holds on)
//   plate[id] = { name, role, place, ... }   a name plate's or locator's words, as the editor wrote them
export function buildPlan(voiceover, transcript, { audio = {}, edits = {}, speed = 1, voice = null, cut = null, sourceName = "", desk = "News Desk" } = {}) {
  if (!voiceover) return null;
  const clean = cleanTranscript(transcript || "");
  const items = [];
  // a cold open never ends on the anchor's handoff to someone the video doesn't play (packages made before this rule too)
  const co = dropHandoff(voiceover.coldOpen);
  // a clip's trim: its in and out moved, its length with them
  const trimmed = (id, loc) => {
    const t = cut && cut.clip && cut.clip[id];
    if (!t) return loc;
    const dIn = Number(t.in) || 0, dOut = Number(t.out) || 0;
    // set against the video itself (srcIn/srcOut, seconds into the source), else moved from where it was found
    const sourceIn = t.srcIn != null ? Math.max(0, Number(t.srcIn)) : loc.sourceIn != null ? Math.max(0, loc.sourceIn + dIn) : null;
    const sourceOut = t.srcOut != null ? Number(t.srcOut) : loc.sourceOut != null ? loc.sourceOut + dOut : null;
    const seconds = sourceIn != null && sourceOut != null ? Math.max(0.5, sourceOut - sourceIn) : Math.max(0.5, loc.seconds - dIn + dOut);
    return { ...loc, sourceIn, sourceOut, seconds, trimmed: true, found: loc.found || (t.srcIn != null && t.srcOut != null) };
  };
  const drop = (cut && cut.drop) || {};
  // a clip cut with the razor: one piece per stretch of the source, each trimmed and taken out on its own.
  // Pieces are named by the source second they start at, so cutting again never renames the others.
  const pieces = (base, loc) => {
    const sp = cut && cut.split && cut.split[base.id];
    if (!Array.isArray(sp) || !sp.length || loc.sourceIn == null || loc.sourceOut == null) return [{ ...base, ...loc }];
    const pts = [...new Set(sp.map(Number).filter((x) => x > loc.sourceIn + 0.2 && x < loc.sourceOut - 0.2))].sort((a, b) => a - b);
    if (!pts.length) return [{ ...base, ...loc }];
    const edges = [loc.sourceIn, ...pts, loc.sourceOut];
    return edges.slice(0, -1).map((a, k) => {
      const id = k ? `${base.id}@${pts[k - 1]}` : base.id;
      const own = trimmed(k ? id : `${base.id}@start`, { ...loc, sourceIn: a, sourceOut: edges[k + 1], seconds: Math.max(0.2, edges[k + 1] - a) });
      return { ...base, ...own, id, splitOf: base.id, trimKey: k ? id : `${base.id}@start`, piece: k + 1, pieces: edges.length - 1, graphics: k ? [] : base.graphics };
    });
  };
  // a clip swapped for the editor's own file. A full swap cut with the razor is several parts, the first keeping
  // the clip's id (so its name plate, framing and level stay with it)
  const swapped = (it) => {
    const o = cut && cut.own && cut.own[it.id];
    if (!o) return [it];
    if (o.mode === "picture") return [{ ...it, own: { key: it.id, mode: "picture", timed: it.sourceIn != null, slot: o.slot, off: Number(o.off) || 0 } }];
    const parts = Array.isArray(o.parts) ? o.parts : [];
    if (!parts.length) return [it];
    return parts.map((p, i) => ({ ...it, id: p.k ? `${it.id}~${p.k}` : it.id, sourceIn: Number(p.in) || 0, sourceOut: Number(p.out) || 0, seconds: Math.max(0.2, (Number(p.out) || 0) - (Number(p.in) || 0)), found: true,
      own: { key: it.id, mode: "full", timed: it.sourceIn != null, slot: p.slot, k: p.k || "" }, graphics: i ? [] : it.graphics, ...(parts.length > 1 ? { piece: i + 1, pieces: parts.length } : {}) }));
  };
  if (co && (co.startsWith || co.quote)) items.push(...pieces({ id: "open", type: "open", label: "Cold open", ...co }, trimmed("open", locateClip(clean, co))).flatMap(swapped));
  let n = { vo: 0, clip: 0 };
  // the script's blocks, with the editor's own clips put in where they were added
  const script = [...(voiceover.blocks || [])], firsts = [];
  ((cut && cut.addClips) || []).forEach((c) => {
    if (!c || !c.id) return;
    const blk = { type: "clip", graphics: [], ...c, added: true }, i = script.findIndex((b) => b.id === c.after);
    if (i >= 0) script.splice(i + 1, 0, blk); else if (c.after === "open" || !c.after) firsts.push(blk); else script.push(blk);
  });
  script.unshift(...firsts);
  script.forEach((b) => {
    if (b.type === "clip") {
      n.clip += 1;
      items.push(...pieces({ ...b, number: n.clip }, trimmed(b.id, locateClip(clean, b))).flatMap(swapped));
    } else {
      n.vo += 1;
      const text = edits[b.id] != null ? edits[b.id] : b.text;
      const au = audio[b.id] || null;
      // out of date when the words changed, or the voice settings it was made with did (speed, voice, model)
      const stale = !!(au && (au.textHash !== textHash(text)
        || (voice && au.speed != null && Number(au.speed) !== Number(voice.speed))
        || (voice && au.voiceId && voice.voiceId && au.voiceId !== voice.voiceId)
        || (voice && au.model && voice.model && au.model !== voice.model)
        // or its reading, or the stability that reading stands for, changed
        || (voice && voice.toneOf && au.tone != null && au.tone !== voice.toneOf(b))
        || (voice && voice.voiceKey != null && au.voiceKey != null && au.voiceKey !== voice.voiceKey)));
      const estimate = Math.max(1, Math.round(words(text) / WORDS_PER_SEC / (speed || 1)));
      items.push({ ...b, number: n.vo, text, edited: edits[b.id] != null && edits[b.id] !== b.text, audio: au, stale,
        seconds: au && !stale && au.seconds ? au.seconds : estimate, estimated: !(au && !stale && au.seconds) });
    }
  });
  // blocks the editor took out: the edit closes up behind them
  for (let k = items.length - 1; k >= 0; k -= 1) if (drop[items[k].id]) items.splice(k, 1);
  if (cut && Array.isArray(cut.order) && cut.order.length) {
    const was = [...items], by = new Map(was.map((x) => [x.id, x])), out = cut.order.map((id) => by.get(id)).filter((x) => x && x.type !== "open"), put = new Set(out);
    was.forEach((x, i) => { if (put.has(x) || x.type === "open") return; let j = i - 1; while (j >= 0 && !put.has(was[j])) j -= 1; out.splice(j >= 0 ? out.indexOf(was[j]) + 1 : 0, 0, x); put.add(x); });
    items.splice(0, items.length, ...was.filter((x) => x.type === "open"), ...out);
  }
  // numbered as they now run (the pieces of one razored clip share its number)
  if (cut && (cut.order || cut.addClips)) {
    const seen = new Map(); let a = 0, c = 0;
    items.forEach((x) => { if (x.type === "vo") { a += 1; x.number = a; } else if (x.type === "clip") { const base = String(x.id).split(/[@~]/)[0]; if (!seen.has(base)) { c += 1; seen.set(base, c); } x.number = seen.get(base); } });
  }
  // THE LOGOS: each in its own time between two blocks, a little over the end of one and the start of the next. A video made
  // since these came in opens with one after its cold open and signs off with one, until the editor says otherwise.
  let at = 0;
  const stings = [], house = !!voiceover.house, setSting = (cut && cut.sting) || {};
  items.forEach((it, i) => {
    const own = setSting[it.id], o = own !== undefined ? own : house && i === 1 && items[0].type === "open" ? { k: "opener" } : null, d = o && o.k !== "close" && stingKind(o.k);
    if (d) {
      const lead = Math.min(d.lead, i ? items[i - 1].seconds / 2 : 0), gap = d.seconds - lead - d.tail;
      stings.push({ id: `sting:${it.id}`, type: "sting", blockId: it.id, into: it.id, kind: d.kind, words: d.words ? String(o.w || d.words) : "", desk, at: at - lead, seconds: d.seconds, gapAt: at, gap, cut: at + gap, sound: o.q ? "" : d.kind });
      at += gap;
    }
    it.at = at; at += it.seconds;
  });
  const end = cut && cut.signoff !== undefined ? cut.signoff : house ? { k: "close" } : null;
  if (end && items.length) {
    const d = stingKind("close"), gap = d.seconds - d.lead;
    stings.push({ id: "sting:end", type: "sting", blockId: "", into: "", kind: "close", words: "", desk, at: at - d.lead, seconds: d.seconds, gapAt: at, gap, cut: at + gap, sound: end.q ? "" : "close" });
    at += gap;
  }
  // Animations: each one placed over the line of narration it covers.
  const graphics = [], shots = [], strips = [];
  const isStrip = (g) => g && g.kind === "custom" && g.pkg === "strip";
  items.forEach((it) => {
    // News Desk headline strips go on their own track (V5): taken out here, laid end to end below
    if (Array.isArray(it.graphics) && it.graphics.some(isStrip)) {
      const text = it.type === "vo" ? it.text : it.quote || "";
      it.graphics.filter(isStrip).forEach((g, k) => { const sp = coverSpan(text, g.covers); strips.push({ key: `${it.id}/s${k}`, g, at: it.at + (sp ? sp.from : 0) * it.seconds, blockId: it.id }); });
      it.graphics = it.graphics.filter((g) => !isStrip(g));
    }
    if (it.type === "clip" && Array.isArray(it.graphics) && it.graphics.length) {
      // half-screen scenes that play beside a long clip, over the stretch of the quote they cover
      it.graphics = it.graphics.filter((g) => g && ((g.kind === "scene" && Array.isArray(g.elements) && g.elements.length) || (g.kind === "custom" && (g.brief || g.code)))).map((g, i, arr) => {
        const spanOf = coverSpan(it.quote || "", g.covers);
        const from = spanOf ? spanOf.from : i / arr.length, to = spanOf ? spanOf.to : (i + 1) / arr.length;
        const seconds = Math.max(4, (to - from) * it.seconds);
        const o = cut && cut.gfx && cut.gfx[`${it.id}-g${i + 1}`];
        if (o) { const s2 = Math.max(1, Math.min(it.seconds, Number(o.seconds) || seconds)); return { ...g, half: true, id: `${it.id}-g${i + 1}`, blockId: it.id, at: it.at + Math.max(0, Math.min(it.seconds - s2, Number(o.off) || 0)), seconds: s2, found: !!spanOf, cues: estimateCues(g.covers, s2), cuesFrom: "estimate", moved: true }; }
        return { ...g, half: true, id: `${it.id}-g${i + 1}`, blockId: it.id, at: it.at + from * it.seconds, seconds, found: !!spanOf, cues: estimateCues(g.covers, seconds), cuesFrom: "estimate" };
      });
      it.graphics = it.graphics.filter((g) => !drop[g.id]);
      graphics.push(...it.graphics);
      return;
    }
    if (it.type !== "vo") return;
    // real word timings from the voice audio, when they match this text
    const tm = it.audio && !it.stale && it.audio.timing && Array.isArray(it.audio.timing.w) ? it.audio.timing : null;
    const textWords = norm(it.text).split(" ").filter(Boolean);
    const timed = tm && tm.w.length === textWords.length ? tm : null;
    it.graphics = (Array.isArray(it.graphics) ? it.graphics : []).map(mapOutOfScene).filter((g) => g && GRAPHIC_KINDS.includes(g.kind) && (g.kind !== "scene" || (Array.isArray(g.elements) && g.elements.length)) && (g.kind !== "custom" || g.brief || g.code)).map((g, i) => {
      const spanOf = coverSpan(it.text, g.covers);
      const from = spanOf ? spanOf.from : 0, to = spanOf ? spanOf.to : 1;
      const wi = spanOf ? spanOf.i : 0, wj = spanOf ? spanOf.j : textWords.length;
      if (timed && wj > wi) {
        // starts on its first word, ends a beat after its last, with every word's time from its start
        const t0 = timed.s[wi], t1 = timed.e[wj - 1];
        const cues = timed.w.slice(wi, wj).map((w, k) => ({ w, t: Math.round((timed.s[wi + k] - t0) * 100) / 100 }));
        return { ...g, id: `${it.id}-g${i + 1}`, blockId: it.id, at: it.at + t0, seconds: Math.max(3, t1 - t0 + 0.4), found: !!spanOf, cues, cuesFrom: "audio" };
      }
      const seconds = Math.max(3, (to - from) * it.seconds);
      return { ...g, id: `${it.id}-g${i + 1}`, blockId: it.id, at: it.at + from * it.seconds, seconds, found: !!spanOf, cues: estimateCues(g.covers, seconds), cuesFrom: "estimate" };
    });
    // two animations on the same line play one after the other, not on top
    it.graphics.sort((a, b) => a.at - b.at).forEach((g, i, arr) => {
      if (i === 0) return;
      const prev = arr[i - 1];
      // (one timed to the real voice stays on its words; it just ends where the next begins)
      if (g.at < prev.at + prev.seconds) {
        if (g.cuesFrom === "audio") prev.seconds = Math.max(2, g.at - prev.at);
        else g.at = Math.min(prev.at + prev.seconds, it.at + it.seconds - 3);
      }
    });
    // the editor's moves and trims, kept inside the block
    it.graphics.forEach((g) => {
      const o = cut && cut.gfx && cut.gfx[g.id];
      if (!o) return;
      const seconds = Math.max(1, Math.min(it.seconds, Number(o.seconds) || g.seconds));
      g.at = it.at + Math.max(0, Math.min(it.seconds - seconds, Number(o.off) || 0)); g.seconds = seconds; g.moved = true;
      if (g.cuesFrom !== "audio") g.cues = estimateCues(g.covers, seconds);
    });
    it.graphics = it.graphics.filter((g) => !drop[g.id]);
    graphics.push(...it.graphics);
    // Shots: footage or photos the editor puts in, each over its own line.
    // Older packages have one "visuals" line for the whole block instead.
    const raw = Array.isArray(it.shots) && it.shots.length ? it.shots
      : it.visuals ? [{ covers: "", show: it.visuals, from: "", find: (it.searchTerms || [])[0] || "", extra: (it.searchTerms || []).slice(1), whole: true }] : [];
    // sentences nothing was planned for, so the editor is told rather than left with a gap
    it.gaps = it.type === "vo" && (raw.length || (it.graphics || []).length)
      ? gapsIn(it.text, [...(it.graphics || []), ...raw.filter((sh) => sh && !sh.whole)]).map((x) => ({ text: x, search: searchFor(x) }))
      : [];
    it.shots = raw.filter((sh) => sh && (sh.show || searchesOf(sh).length)).map((sh, i) => {
      const spanOf = sh.whole ? null : coverSpan(it.text, sh.covers);
      const from = spanOf ? spanOf.from : 0, to = spanOf ? spanOf.to : 1;
      return { ...sh, searches: searchesOf(sh), links: linksOf(sh), id: `${it.id}-s${i + 1}`, blockId: it.id, at: it.at + from * it.seconds, seconds: Math.max(1, (to - from) * it.seconds), found: !!spanOf || !!sh.whole };
    }).sort((a, b) => a.at - b.at);
    // V2 never has a hole inside a voice-over: the first picture starts with the block, each one stays up
    // until the next begins, and the last holds to the end of the block
    it.shots.forEach((sh, i, arr) => {
      const start = i === 0 ? it.at : sh.at;
      const end = i + 1 < arr.length ? arr[i + 1].at : it.at + it.seconds;
      if (start < sh.at - 0.05 || end > sh.at + sh.seconds + 0.05) sh.held = true;
      sh.wordsAt = sh.at; sh.at = start; sh.seconds = Math.max(1, end - start);
    });
    // the razor: a shot cut in two (or more). Each piece shows the same file, carried on from where the cut is,
    // until the editor puts something else in it
    const splitShots = [];
    it.shots.forEach((sh) => {
      const sp = cut && cut.split && cut.split[sh.id];
      const pts = Array.isArray(sp) ? [...new Set(sp.map(Number))].map((o) => it.at + o).filter((t) => t > sh.at + 0.3 && t < sh.at + sh.seconds - 0.3).sort((a, b) => a - b) : [];
      if (!pts.length) { splitShots.push(sh); return; }
      const edges = [sh.at, ...pts, sh.at + sh.seconds];
      edges.slice(0, -1).forEach((a, k) => {
        const off = Math.round((a - it.at) * 1000) / 1000;
        splitShots.push(k ? { ...sh, id: `${sh.id}@${off}`, fileOf: sh.id, mediaOffset: a - sh.at, at: a, seconds: edges[k + 1] - a, piece: k + 1 }
          : { ...sh, seconds: edges[1] - a, piece: 1 });
      });
    });
    // shots taken out: the one before holds on (the first left starts with the block)
    it.shots = splitShots.filter((sh) => !drop[sh.id]);
    // shots the editor added: each runs from where it was put until the next one starts
    ((cut && cut.addShots) || []).filter((x) => x && !x.over && it.type === "vo" && x.blockId === it.id && !drop[x.id] && Number(x.off) < it.seconds - 0.4).forEach((x) => {
      it.shots.push({ id: x.id, show: "Your shot", searches: [], links: [], blockId: it.id, at: it.at + Math.max(it.shots.length ? 0.5 : 0, Number(x.off) || 0), seconds: 1, found: true, added: true, ...(x.from ? { fileOf: x.from, mediaOffset: Number(x.skip) || 0 } : {}) });
    });
    it.shots.sort((a, b) => a.at - b.at);
    it.shots.forEach((sh, i, arr) => {
      const start = i === 0 ? it.at : sh.at;
      const end = i + 1 < arr.length ? arr[i + 1].at : it.at + it.seconds;
      if (sh.fileOf) sh.mediaOffset += start - sh.at;
      sh.at = start; sh.seconds = Math.max(0.5, end - start);
    });
    // the editor's cuts: where each shot after the first starts (the shot before it ends there)
    it.shots.forEach((sh, i, arr) => {
      const c = cut && cut.cut && cut.cut[sh.id];
      if (c == null || i === 0) return;
      const prev = arr[i - 1], end = sh.at + sh.seconds;
      const at = Math.max(prev.at + 0.5, Math.min(end - 0.5, it.at + Number(c)));
      if (sh.fileOf) sh.mediaOffset += at - sh.at;
      prev.seconds = at - prev.at; sh.seconds = end - at; sh.at = at; sh.moved = true;
    });
    shots.push(...it.shots);
  });
  // shots laid over a source clip: they stay on the words they were put on, whatever is trimmed or razored around them
  ((cut && cut.addShots) || []).filter((x) => x && x.over && !drop[x.id]).forEach((x) => {
    const ps = items.filter((y) => y.type !== "vo" && (y.splitOf || y.id) === x.blockId); if (!ps.length) return;
    const src = x.src != null && ps.every((y) => y.sourceIn != null) ? Number(x.src) : null;
    const it = src == null ? ps[0] : ps.find((y) => src >= y.sourceIn - 0.01 && src < y.sourceIn + y.seconds - 0.05) || ps.reduce((m, y) => { const d = (z) => Math.min(Math.abs(src - z.sourceIn), Math.abs(src - z.sourceIn - z.seconds)); return d(y) < d(m) ? y : m; });
    let i = items.indexOf(it), end = it.at + it.seconds;
    while (items[i + 1] && ps.includes(items[i + 1]) && Math.abs(items[i + 1].at - end) < 0.05) { i += 1; end = items[i].at + items[i].seconds; }
    const at0 = it.at + Math.max(0, Math.min(it.seconds - 0.5, src == null ? Number(x.off) || 0 : src - it.sourceIn));
    const who = String(it.speaker || "").replace(/^ANCHOR\s+/, "").split(",")[0].trim();
    shots.push({ id: x.id, show: `Your shot over ${who || "the source clip"}`, searches: [], links: [], blockId: it.id, at: at0, seconds: Math.max(0.5, Math.min(end - at0, Number(x.seconds) || 5)), until: end, found: true, added: true, over: true, ...(x.from ? { fileOf: x.from, mediaOffset: Number(x.skip) || 0 } : {}) });
  });
  shots.sort((a, b) => a.at - b.at);
  const vo = items.filter((i) => i.type === "vo");
  const voSeconds = vo.reduce((s, i) => s + i.seconds, 0);
  // THE STRIP TRACK: one clip per headline, each from where its words start to where the next headline's do,
  // so they butt together and the strip never leaves the screen. It starts with the first narration and runs
  // to the end. Every clip carries the first strip's topic, ticker and place, so only the headline changes.
  const track = [], stripOut = (cut && cut.stripDrop) || {};
  for (let k = strips.length - 1; k >= 0; k -= 1) if (stripOut[strips[k].key]) strips.splice(k, 1);
  // the script's first headline is up from the start; one the editor adds later in the cold open changes it there
  if (strips.length) strips.reduce((m, x) => (x.at < m.at ? x : m)).at = 0;
  ((cut && cut.addStrips) || []).forEach((x) => { const it = x && items.find((y) => y.id === x.blockId); if (it && !stripOut[x.id]) strips.push({ key: x.id, added: true, at: it.at + Math.max(0, Math.min(it.seconds - 0.5, Number(x.off) || 0)), blockId: it.id, g: { kind: "custom", pkg: "strip", overlay: true, title: "Headline strip", fields: { headline: x.headline || "" } } }); });
  strips.sort((a, b) => a.at - b.at).forEach((x) => {
    const f = x.g.fields || {}, last = track[track.length - 1];
    if (last && !x.added && String((last.g.fields || {}).headline || "").trim().toLowerCase() === String(f.headline || "").trim().toLowerCase()) return;
    if (last && !x.added && !last.added && x.at - last.at < 3) { last.g = x.g; last.key = x.key; return; } // too close to the one before: it takes that place
    track.push({ ...x });
  });
  // the strip is up from the first frame, over the cold open too
  if (track.length) track[0].at = 0;
  // the editor's moves of a headline change
  track.forEach((x, i) => {
    const o = i > 0 && cut && cut.strip && (cut.strip[x.key] || cut.strip[`strip-${i + 1}`]);
    const blk = o && items.find((y) => y.id === x.blockId);
    if (o && blk) x.at = Math.max(track[i - 1].at + 1, blk.at + (Number(o.off) || 0));
  });
  for (let i = 1; i < track.length; i += 1) if (track[i].at <= track[i - 1].at + 1) track[i].at = track[i - 1].at + 1;
  // the editor's own words for a strip, and the topic and place every strip carries
  const sText = (cut && cut.stripText) || {}, sHead = (cut && cut.stripHead) || {};
  // (kept by the strip's own key; by its place in the row on edits made before strips could be added or moved)
  const ownText = (i) => (sText[track[i].key] != null ? sText[track[i].key] : sText[`strip-${i + 1}`]);
  const headOf = (i) => (ownText(i) != null ? String(ownText(i)) : String((track[i].g.fields || {}).headline || ""));
  const head = track.length ? { ...(track[0].g.fields || {}), ...Object.fromEntries(Object.entries(sHead).filter(([, v]) => v != null)) } : {};
  const stripTrack = track.map((x, i) => {
    const end = i + 1 < track.length ? track[i + 1].at : at;
    const f = { ...(x.g.fields || {}), headline: headOf(i), second: "", topic: head.topic || (x.g.fields || {}).topic, ticker: head.ticker || [], place: head.place || "", breaking: !!head.breaking, desk: head.desk || "NEWS", edited: !x.added && ownText(i) != null };
    const prev = i ? { headline: headOf(i - 1) } : null;
    const seconds = Math.max(1, end - x.at);
    return {
      ...x.g, fields: f, code: pressTemplate("strip", f) || x.g.code, id: `strip-${i + 1}`, key: x.key, added: !!x.added, blockId: x.blockId, at: x.at, seconds, found: true,
      title: `Strip ${i + 1} of ${track.length} · ${f.headline || ""}`,
      stripClock: { off: Math.round((x.at - track[0].at) * 1000) / 1000, from: prev ? prev.headline || "" : "", fromSecond: "", last: i === track.length - 1, out: seconds },
    };
  });
  // THE MORPHING ANIMATION (Explainer Desk, when switched on): its beats placed on the voice-over, each running
  // until the next; it pauses over source clips, where the source video plays
  const mbeats = (voiceover.morph && Array.isArray(voiceover.morph.beats) ? voiceover.morph.beats : []).map((bt) => {
    const it = items.find((x) => x.id === bt.block && x.type === "vo"); if (!it) return null;
    const sp = bt.at ? coverSpan(it.text, bt.at) : null;
    return { ...bt, blockId: it.id, at: it.at + (sp ? sp.from : 0) * it.seconds, blockEnd: it.at + it.seconds };
  }).filter(Boolean).sort((p, q) => p.at - q.at);
  const morph = mbeats.map((bt, i) => {
    const next = mbeats[i + 1];
    // it runs on into the next beat unless a source clip plays in between
    const clipBetween = next && items.some((x) => x.type !== "vo" && x.at >= bt.blockEnd - 0.05 && x.at < next.at);
    const end = next && !clipBetween ? next.at : bt.blockEnd;
    return { ...bt, id: `morph-${i + 1}`, seconds: Math.max(1, end - bt.at) };
  });
  // name plates and locations the editor added
  ((cut && cut.addPlates) || []).forEach((x) => {
    const it = x && !drop[x.id] && items.find((y) => y.id === x.blockId), code = it && pressTemplate(x.pkg, x.fields || {});
    if (!code) return;
    const o = (cut.gfx && cut.gfx[x.id]) || x, seconds = Math.max(1.5, Math.min(it.seconds, Number(o.seconds) || 5));
    graphics.push({ kind: "custom", pkg: x.pkg, overlay: true, added: true, id: x.id, blockId: it.id, fields: x.fields || {}, code, seconds, at: it.at + Math.max(0, Math.min(it.seconds - seconds, Number(o.off) || 0)), found: true, cues: [], cuesFrom: "estimate", covers: "",
      title: `${x.pkg === "locator" ? "Location" : "Name plate"} · ${(x.fields || {}).name || (x.fields || {}).place || ""}` });
  });
  // name plates and locators in the editor's own words
  graphics.forEach((g) => {
    const w = cut && cut.plate && cut.plate[g.id];
    if (!w || !PLATE_FIELDS[g.pkg]) return;
    const f = { ...(g.fields || {}), ...w }, code = pressTemplate(g.pkg, f);
    if (!code) return;
    g.fields = f; g.code = code; g.edited = true;
    g.title = `${String(g.title || "").split(" · ")[0]} · ${f.name || f.place || f.outlet || ""}`;
  });
  // the graphics under it leave the bottom band to the strip
  if (stripTrack.length) graphics.forEach((g) => { g.under = true; });
  const plan = {
    items, stings, total: at, voSeconds, clipSeconds: at - voSeconds - stings.reduce((s, x) => s + x.gap, 0),
    voShare: at ? Math.round((voSeconds / at) * 100) : 0,
    voCount: vo.length, withAudio: vo.filter((i) => i.audio && !i.stale).length,
    hasTimecodes: /\[\d{2}:\d{2}:\d{2}-\d{2}:\d{2}:\d{2}\]/.test(clean),
    graphics, shots, strips: stripTrack, morph,
    mix: { A1: 0, A2: 0, A3: 0, A4: 0, vol: {}, fadeIn: 1, fadeOut: 2, ...((cut && cut.mix) || {}) },
    fx: { all: cut && cut.fxAll !== undefined ? cut.fxAll : house ? { k: "press", on: "clips" } : null, each: (cut && cut.fx) || {} },
    frame: { ...((cut && cut.frame) || {}) }, speed: (cut && cut.speed) || {},
    credit: String((cut && cut.stripHead && cut.stripHead.source != null ? cut.stripHead.source : sourceName) || "").trim(),
    sfx: (Array.isArray(cut && cut.sfx) ? cut.sfx : []).filter((x) => x && x.t >= 0 && x.t < at).map((x) => ({ ...x, type: "sfx", at: x.t, seconds: Math.max(0.1, Math.min(at - x.t, Number(x.seconds) || SFX_LEN[x.kind] || 1)) })).sort((a, b) => a.at - b.at),
    otherClips: (voiceover.otherClips || []).filter((o) => o && o.what),
  };
  // a logo comes in to the first picture of its block
  stings.forEach((s) => { const it = items.find((x) => x.id === s.blockId); if (it && it.type === "vo" && it.shots && it.shots[0]) s.into = it.shots[0].id; });
  // each transition's and logo's own sound, on A4 with the rest (it follows the cut; taking it out makes that one silent).
  // Kinds with more than one take of their sound go round them, so a run of cuts isn't the same one every time.
  const turn = {}, auto = (id, kind, from, db) => ({ id, auto: true, type: "sfx", kind, db, at: Math.max(0, from), skip: Math.max(0, -from), seconds: Math.max(0.1, Math.min((SFX_LEN[kind.split("-")[0]] || 1) - Math.max(0, -from), at - Math.max(0, from))) });
  const fxSounds = [...shots, ...items.filter((x) => x.type !== "vo")].sort((a, b) => a.at - b.at).map((o) => ({ o, fx: fxInto(plan, o.id) })).filter((x) => x.fx && x.fx.sound)
    .map(({ o, fx }) => { const n = turn[fx.sound] = (turn[fx.sound] || 0) + 1; return auto(`fx:${o.id}`, fx.takes ? `${fx.sound}-${((n - 1) % fx.takes) + 1}` : fx.sound, o.at - fx.lead - 0.1, 0); });
  stings.filter((s) => s.sound).forEach((s) => fxSounds.push(auto(`fx:${s.id}`, s.sound, s.at - 0.1, 0)));
  plan.sfx = [...plan.sfx, ...fxSounds].sort((a, b) => a.at - b.at);
  return plan;
}

// The transcript as turns of words, to pick a new source clip from: [{ speaker, tc, words }]
export function transcriptTurns(transcript) {
  const text = cleanTranscript(transcript || ""), parts = text.split(/(\[\d{2}:\d{2}:\d{2}(?:-\d{2}:\d{2}:\d{2})?\])/), out = [];
  let tc = "";
  parts.forEach((p) => {
    if (/^\[\d{2}:/.test(p)) { tc = p.slice(1, -1); return; }
    p.split(/\n+/).map((x) => x.trim()).filter(Boolean).forEach((line) => {
      const m = line.match(/^([A-Z][^:.!?"]{1,70}):\s+(.*)$/), speaker = m ? m[1].trim() : "", body = m ? m[2] : line, last = out[out.length - 1];
      const w = body.split(/\s+/).filter(Boolean); if (!w.length) return;
      if (!speaker && last && last.tc === tc) last.words.push(...w); else out.push({ speaker: speaker || (last ? last.speaker : ""), tc, words: w });
    });
  });
  return out;
}
