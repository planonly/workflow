// A clip starts where a thought starts. The script picks a clip by its first
// words; when those fall mid-sentence, or the clip is an answer whose question
// was left out ("…he said, you guys may want to focus on that"), the clip is
// moved back to the start of the sentence, and to the question before it.

const norm = (w) => String(w || "").toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9']/g, "");
const ends = (raw) => /[.?!]["”’)\]]*$/.test(raw);

// The cleaned transcript: "[HH:MM:SS-HH:MM:SS] Speaker: words" per line, or plain lines.
function wordsOf(transcript) {
  const words = [];
  String(transcript || "").split(/\r?\n/).forEach((line) => {
    let rest = line.trim();
    if (!rest) return;
    let start = null, end = null;
    const st = rest.match(/^\[(\d{1,2}:\d{2}:\d{2})(?:-(\d{1,2}:\d{2}:\d{2}))?\]\s*/);
    if (st) { start = st[1]; end = st[2] || null; rest = rest.slice(st[0].length); }
    let speaker = "";
    const sp = rest.match(/^([A-Z][\w.'’ -]{0,40}):\s+/);
    if (sp) { speaker = sp[1].trim(); rest = rest.slice(sp[0].length); }
    rest.split(/\s+/).filter(Boolean).forEach((raw) => words.push({ raw, n: norm(raw), start, end, speaker }));
  });
  return words;
}

function find(words, phrase) {
  const target = String(phrase || "").split(/\s+/).map(norm).filter(Boolean);
  for (let k = Math.min(6, target.length); k >= 3; k--) {
    const t = target.slice(0, k);
    for (let i = 0; i + k <= words.length; i++) {
      let ok = true;
      for (let m = 0; m < k; m++) if (words[i + m].n !== t[m]) { ok = false; break; }
      if (ok) return i;
    }
  }
  return -1;
}

// Back from word i to the start of its sentence (same speaker, within limit words).
function sentenceStart(words, i, limit) {
  let j = i;
  while (j > 0 && !ends(words[j - 1].raw) && i - j < limit) {
    if (words[j - 1].speaker && words[i].speaker && words[j - 1].speaker !== words[i].speaker) break;
    j--;
  }
  if (j > 0 && !ends(words[j - 1].raw) && !(words[j - 1].speaker && words[j - 1].speaker !== words[i].speaker)) return i; // too far back: leave it
  return j;
}

export function snapClip(clip, transcript, { withQuestion = true, maxWords = 45 } = {}) {
  if (!clip || !(clip.startsWith || clip.quote)) return clip;
  const words = wordsOf(transcript);
  const i = find(words, clip.startsWith || clip.quote);
  if (i < 0) return clip;
  let j = sentenceStart(words, i, 30);
  // an answer keeps its question: the sentence just before, if it asks one
  if (withQuestion && j > 0 && /\?["”’)\]]*$/.test(words[j - 1].raw)) {
    const q = sentenceStart(words, j - 1, 30);
    if (q < j - 1 && i - q <= maxWords) j = q;
  }
  if (j >= i || i - j > maxWords) return clip;
  const prefix = words.slice(j, i).map((w) => w.raw).join(" ");
  const out = { ...clip, quote: `${prefix} ${clip.quote || clip.startsWith}`.trim(), startsWith: words.slice(j, j + 8).map((w) => w.raw).join(" "), snapped: i - j };
  const tc = String(clip.timecode || "").match(/^\s*(\d{1,2}:\d{2}:\d{2})\s*-\s*(\d{1,2}:\d{2}:\d{2})\s*$/);
  if (tc && words[j].start && words[j].start < tc[1]) out.timecode = `${words[j].start} - ${tc[2]}`;
  return out;
}

// A cold open never ends on the anchor's handoff ("Here is the FBI's director, Kash Patel, on Saturday…",
// "Take a listen", "Joining us now…"): the viewer would be promised someone the video never plays. The handoff
// sentence (and anything after it) is dropped, as long as at least one sentence of the intro is left.
const HANDOFF = /^(?:here(?:'s| is| are| was)\b|take a listen|listen to\b|let's (?:listen|hear|go|take a listen)|we (?:go|turn) (?:now )?to\b|joining (?:us|me)\b|.{0,60}\bjoins us\b|more (?:now )?from\b|(?:he|she|they) (?:spoke|sat down|talked) (?:with|to)\b|watch\b)/i;
export function dropHandoff(clip) {
  if (!clip || !clip.quote) return clip;
  const sentences = String(clip.quote).match(/[^.!?]+(?:[.!?]+["”’)]*|$)/g) || [];
  let k = sentences.length;
  while (k > 1 && HANDOFF.test(sentences[k - 1].trim().replace(/^["“‘(]+/, ""))) k--;
  if (k === sentences.length) return clip;
  const quote = sentences.slice(0, k).join("").trim();
  const tail = quote.split(/\s+/).slice(-8).join(" ");
  return { ...clip, quote, endsWith: tail, droppedHandoff: sentences.slice(k).join("").trim() };
}

// THE ANCHOR'S INTRO, picked from the transcript before the script is written, so the first narration can be
// written to pick up exactly where it stops. It is the first speaker's opening lines about the story (a greeting
// or sign-on before them is skipped), up to where they hand off: to another speaker, or with a handoff line
// ("Here is the FBI's director…"), which is left out. Null when the source has no such intro (a speech, a
// hearing, raw footage): the script then chooses its own opening.
const GREETING = /^(?:good (?:morning|afternoon|evening)|welcome (?:back|to)|hello|hi\b|thanks? (?:you )?for (?:joining|watching|being)|i'?m [A-Z]|this is [A-Z])/i;
const secs = (hms) => { const m = String(hms || "").match(/^(\d{1,2}):(\d{2}):(\d{2})$/); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null; };
export function anchorIntro(transcript, { maxWords = 90, maxBite = 40 } = {}) {
  const words = wordsOf(transcript);
  if (words.length < 20) return null;
  const who = words[0].speaker;
  // sentences of the opening speaker, in order, as word ranges
  const sentences = [];
  let from = 0, handedOff = false, otherAt = -1;
  for (let k = 0; k < words.length && k < maxWords + 60; k++) {
    if (who && words[k].speaker && words[k].speaker !== who) { handedOff = true; otherAt = k; break; }
    if (ends(words[k].raw)) { sentences.push([from, k]); from = k + 1; }
  }
  const text = ([a, b]) => words.slice(a, b + 1).map((w) => w.raw).join(" ");
  // the first handoff line ends the intro
  let end = sentences.findIndex((r) => HANDOFF.test(text(r).replace(/^["“‘(]+/, "")));
  if (end >= 0) handedOff = true; else end = sentences.length;
  // with no labels and no handoff line, there's no telling where an intro ends: leave it to the script
  if (!handedOff) return null;
  let start = 0;
  while (start < end && GREETING.test(text(sentences[start]))) start++;
  let last = end - 1;
  while (last >= start && sentences[last][1] - sentences[start][0] + 1 > maxWords) last--;
  if (last < start) return null;
  const a = sentences[start][0], b = sentences[last][1];
  if (b - a + 1 < 15) return null;
  // proceedings (a hearing, a floor session, a briefing opening) are not a news anchor's intro
  if (/\b(come to order|the committee will|i (?:now )?recognize|the gentle(?:man|woman|lady)|without objection|pledge of allegiance|the chair (?:recognizes|will))\b/i.test(text([a, b]))) return null;
  // THE SOUNDBITE IT THROWS TO: when the anchor's very last line is the handoff and the next speaker starts right
  // after it, that speaker's stretch (until someone else speaks) plays straight after the intro, so the throw keeps
  // its promise. Only a short one (up to maxBite seconds); a long one, or one we can't place, ends the intro
  // before the throw instead.
  const soundbite = (() => {
    const hand = sentences[end];
    if (!hand || end !== sentences.length - 1 || otherAt !== hand[1] + 1 || last !== end - 1) return null;
    const s2 = words[otherAt].speaker;
    let z = otherAt;
    while (z + 1 < words.length && words[z + 1].speaker === s2) z++;
    const t0 = secs(words[otherAt].start), t1 = secs(words[z].end || words[z].start);
    if (t0 == null || t1 == null || t1 - t0 < 3 || t1 - t0 > maxBite) return null;
    return {
      type: "clip", speaker: s2, startsWith: words.slice(otherAt, otherAt + 8).map((w) => w.raw).join(" "),
      endsWith: words.slice(Math.max(otherAt, z - 7), z + 1).map((w) => w.raw).join(" "),
      timecode: `${words[otherAt].start} - ${words[z].end || words[z].start}`,
      quote: words.slice(otherAt, z + 1).map((w) => w.raw).join(" "), throwLine: text(hand), seconds: t1 - t0,
    };
  })();
  const b2 = soundbite ? sentences[end][1] : b;
  const quote = words.slice(a, b2 + 1).map((w) => w.raw).join(" ");
  if (soundbite) return {
    speaker: who || "Anchor", startsWith: words.slice(a, a + 8).map((w) => w.raw).join(" "),
    endsWith: words.slice(Math.max(a, b2 - 7), b2 + 1).map((w) => w.raw).join(" "),
    timecode: words[a].start ? `${words[a].start} - ${words[b2].end || words[b2].start}` : "",
    quote, lastLine: text(sentences[end]), soundbite,
    why: "The anchor's own introduction and the soundbite it throws to: the video starts the way the news did.", anchorIntro: true,
  };
  return {
    speaker: who || "Anchor", startsWith: words.slice(a, a + 8).map((w) => w.raw).join(" "),
    endsWith: words.slice(Math.max(a, b - 7), b + 1).map((w) => w.raw).join(" "),
    timecode: words[a].start ? `${words[a].start} - ${words[b].end || words[b].start}` : "",
    quote, lastLine: text(sentences[last]),
    why: "The anchor's own introduction, up to where they hand off: the video starts the way the news did.", anchorIntro: true,
  };
}

// Where a phrase sits in the transcript, as a word position (-1 if not found).
export function wordIndexOf(transcript, phrase) { return find(wordsOf(transcript), phrase); }
