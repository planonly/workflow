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
    let start = null;
    const st = rest.match(/^\[(\d{1,2}:\d{2}:\d{2})(?:-\d{1,2}:\d{2}:\d{2})?\]\s*/);
    if (st) { start = st[1]; rest = rest.slice(st[0].length); }
    let speaker = "";
    const sp = rest.match(/^([A-Z][\w.'’ -]{0,40}):\s+/);
    if (sp) { speaker = sp[1].trim(); rest = rest.slice(sp[0].length); }
    rest.split(/\s+/).filter(Boolean).forEach((raw) => words.push({ raw, n: norm(raw), start, speaker }));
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

// A news broadcast opens on its anchor introducing the story. This takes that
// intro from the top of the transcript: the first speaker's words, to the end
// of a sentence, about ten to twenty-five seconds (roughly 25 to 70 words).
export function anchorOpen(transcript) {
  const words = wordsOf(transcript);
  if (words.length < 25) return null;
  const who = words[0].speaker;
  // Only a real broadcast intro: a named first speaker who hands off to
  // someone else. A single-speaker source (a speech) or an unlabelled one
  // has no intro to lift, and the script makes its own opening.
  if (!who || !words.some((w) => w.speaker && w.speaker !== who)) return null;
  let end = -1;
  for (let k = 0; k < Math.min(words.length, 75); k++) {
    if (who && words[k].speaker !== who) break;
    if (ends(words[k].raw) && k >= 24) end = k;
  }
  if (end < 0) return null;
  const last = words.slice(end + 1).find((w) => w.start);
  const tc = words[0].start ? `${words[0].start} - ${(last && last.start) || words[end].start || words[0].start}` : "";
  return {
    speaker: who || "Anchor", startsWith: words.slice(0, 8).map((w) => w.raw).join(" "),
    endsWith: words.slice(Math.max(0, end - 7), end + 1).map((w) => w.raw).join(" "),
    timecode: tc, quote: words.slice(0, end + 1).map((w) => w.raw).join(" "),
    why: "The anchor's own introduction: the video starts the way the news did.", anchorIntro: true,
  };
}

// Where a phrase sits in the transcript, as a word position (-1 if not found).
export function wordIndexOf(transcript, phrase) { return find(wordsOf(transcript), phrase); }
