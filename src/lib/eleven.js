// Text-to-speech through ElevenLabs, called straight from the browser with
// the key an admin saved in settings. That key is readable by anyone signed
// in to the app — the settings screen says so.

const BASE = "https://api.elevenlabs.io/v1";

// Editors only ever see a neutral message; admins get the provider's own words.
function failure(status, detail) {
  let msg = "Couldn't make the audio. Try again in a minute.";
  if (status === 401) msg = "The voice-over service rejected the key. An admin needs to check it in settings.";
  else if (/library voice|upgrade your subscription|not available on (the )?free/i.test(detail || "")) msg = "This voice needs a paid ElevenLabs plan. An admin needs to pick one of the default voices in Profile, or upgrade the plan.";
  else if (status === 402 || /quota|credit/i.test(detail || "")) msg = "The voice-over service is out of credits. Tell an admin.";
  else if (status === 429) msg = "The voice-over service is busy. Wait a moment and try again.";
  else if (status === 0) msg = "Couldn't connect. Check your internet and try again.";
  const err = new Error(msg);
  err.detail = `ElevenLabs ${status || "network"}: ${detail || ""}`.trim();
  return err;
}

async function call(path, key, init = {}) {
  if (!key) { const e = new Error("Voice-over audio isn't set up yet. Tell an admin."); e.detail = "No ElevenLabs key saved in settings."; throw e; }
  let res;
  try {
    res = await fetch(BASE + path, { ...init, headers: { "xi-api-key": key, ...(init.headers || {}) } });
  } catch (e) {
    if (e && e.name === "AbortError") { const err = new Error("Cancelled"); err.cancelled = true; throw err; }
    throw failure(0, e && e.message);
  }
  if (!res.ok) {
    let detail = "";
    try { const j = await res.json(); detail = (j.detail && (j.detail.message || j.detail.status || JSON.stringify(j.detail))) || JSON.stringify(j); } catch (e) { detail = res.statusText; }
    throw failure(res.status, detail);
  }
  return res;
}

export async function listVoices(key) {
  const res = await call("/voices", key);
  const j = await res.json();
  return (j.voices || []).map((v) => ({
    id: v.voice_id, name: v.name, preview: v.preview_url || "", category: v.category || "",
    desc: [v.labels && v.labels.accent, v.labels && v.labels.gender, v.labels && (v.labels.description || v.labels.use_case), v.category].filter(Boolean).join(" · "),
    // everything ElevenLabs says about the voice, for the search box
    search: [v.name, v.description, ...Object.values(v.labels || {}), v.category].filter((x) => typeof x === "string").join(" ").toLowerCase(),
  }));
}

// ElevenLabs' Voice Library: every shared voice, not just the ones on this account
export async function searchLibrary(key, q, signal) {
  const params = new URLSearchParams({ page_size: "30", ...(q ? { search: q } : { sort: "trending" }) });
  const res = await call(`/shared-voices?${params}`, key, { signal });
  const j = await res.json();
  return (j.voices || []).map((v) => ({
    id: v.voice_id, owner: v.public_owner_id, name: v.name, preview: v.preview_url || "", category: v.category || "library", library: true,
    desc: [v.accent, v.gender, v.age, v.use_case || v.category, v.descriptive].filter(Boolean).map((x) => String(x).replace(/_/g, " ")).join(" · "),
    users: v.cloned_by_count || v.usage_character_count_1y || 0,
  }));
}
// adds a Voice Library voice to this account (needed before it can speak); returns its id on the account
export async function addLibraryVoice(key, owner, id, name) {
  const res = await call(`/voices/add/${encodeURIComponent(owner)}/${encodeURIComponent(id)}`, key, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ new_name: name }) });
  const j = await res.json();
  return j.voice_id || id;
}

export async function listModels(key) {
  const res = await call("/models", key);
  const j = await res.json();
  return (Array.isArray(j) ? j : []).filter((m) => m.can_do_text_to_speech !== false).map((m) => ({ id: m.model_id, name: m.name || m.model_id }));
}

// Characters used and allowed this billing period; null when the key can't read it.
export async function credits(key) {
  try {
    const res = await call("/user/subscription", key);
    const j = await res.json();
    return { tier: j.tier || "", used: j.character_count || 0, limit: j.character_limit || 0, resetsAt: j.next_character_count_reset_unix ? j.next_character_count_reset_unix * 1000 : null };
  } catch (e) {
    return null;
  }
}

// The voice's own settings as saved in ElevenLabs, fetched once per voice.
const settingsCache = {};
// The settings ElevenLabs offers for each model family, exactly as its own Text to Speech panel shows them:
//   Multilingual v2 (and Flash / Turbo): Speed, Stability, Similarity, Style Exaggeration, Speaker boost
//   Eleven v3: Stability (Creative 0 / Natural 0.5 / Robust 1)
//   Eleven v4 (and v4 Turbo): Stability, Similarity, Clone strength
export const familyOf = (modelId) => (/v4/.test(modelId || "") ? "v4" : /v3/.test(modelId || "") ? "v3" : "v2");
export const FIELDS = { v2: ["speed", "stability", "similarity", "style", "speakerBoost"], v3: ["stability"], v4: ["stability", "similarity", "clone"] };
export const speedWorksWith = (modelId) => familyOf(modelId) === "v2";
// Audio tags ([serious], [dry]...) are followed by Eleven v3 and v4; older models would read them out, so they get the plain text.
export const tagsWorkWith = (modelId) => familyOf(modelId) !== "v2";
const clamp01 = (x) => Math.min(1, Math.max(0, Number(x)));
const V3_STEPS = [0, 0.5, 1];
const snapV3 = (v) => V3_STEPS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

// a voice's own saved settings (what ElevenLabs' panel shows before anything is changed)
export async function voiceOwnSettings(key, voiceId) {
  if (!(voiceId in settingsCache)) {
    settingsCache[voiceId] = call(`/voices/${encodeURIComponent(voiceId)}/settings`, key).then((r) => r.json()).catch(() => null);
  }
  const v = (await settingsCache[voiceId]) || {};
  return {
    speed: v.speed != null ? v.speed : 1, stability: v.stability != null ? v.stability : 0.5,
    similarity: v.similarity_boost != null ? v.similarity_boost : 0.75, style: v.style != null ? v.style : 0,
    speakerBoost: v.use_speaker_boost != null ? !!v.use_speaker_boost : true, clone: v.clone_strength != null ? v.clone_strength : 0,
  };
}

// A block's reading nudges the stability set for the model: Steady a little higher, More expression a little lower
// (on v3, one step of its three). vary=false leaves every block on the set value.
export const READING_SHIFT = 0.15;
export function stabilityFor(modelId, base, tone, vary = true) {
  const fam = familyOf(modelId);
  if (fam === "v3") {
    const i = V3_STEPS.indexOf(snapV3(base));
    const k = !vary || !tone || tone === "natural" ? i : tone === "steady" ? Math.min(2, i + 1) : Math.max(0, i - 1);
    return V3_STEPS[k];
  }
  const d = !vary || !tone ? 0 : tone === "steady" ? READING_SHIFT : tone === "expressive" ? -READING_SHIFT : 0;
  return Math.round(clamp01(base + d) * 100) / 100;
}

// The voice_settings sent: for the model's own fields only, the admin's value for that model family where set,
// else the voice's own. `opts` = { [family]: { speed, stability, similarity, style, speakerBoost, clone }, vary }
async function voiceSettings(key, voiceId, modelId, tone, opts) {
  const own = await voiceOwnSettings(key, voiceId);
  const fam = familyOf(modelId), set = { ...own, ...(((opts || {})[fam]) || {}) };
  const out = { stability: stabilityFor(modelId, Number(set.stability), tone, !opts || opts.vary !== false) };
  if (fam === "v2") {
    out.similarity_boost = clamp01(set.similarity); out.style = clamp01(set.style); out.use_speaker_boost = !!set.speakerBoost;
    out.speed = Math.min(1.2, Math.max(0.7, Number(set.speed) || 1));
  } else if (fam === "v4") {
    out.similarity_boost = clamp01(set.similarity); out.clone_strength = clamp01(set.clone);
  }
  return out;
}
// The narration either side of a block, so its delivery carries on from the last one
// (the v3 model doesn't take it, so it's left out there).
const context = (modelId, previous, next) => (/v3/.test(modelId || "") ? {} : {
  ...(previous ? { previous_text: String(previous).slice(-600) } : {}),
  ...(next ? { next_text: String(next).slice(0, 600) } : {}),
});

// One block of narration -> an MP3 blob.
// The playground's voice: no ElevenLabs call and no credits. A quiet tick on each word, at a
// news reader's pace, with word timings, so everything timed to the voice can be tested.
export const PLAYGROUND_KEY = "playground";
// The playground's real voice: Kokoro, a small open text-to-speech model that runs in this browser
// (about 90 MB, downloaded once and kept by the browser). Free, no account. Word timings are spread by
// word length across the audio. If it can't load, the tick track below stands in.
let kworker = null, kseq = 0;
const kwait = new Map();
// one request at a time to the voice's own thread (it is one model; a queue keeps the page responsive)
let kqueue = Promise.resolve();
function kokoroSay(text) {
  if (!kworker) {
    kworker = new Worker(new URL("./kokoroWorker.js", import.meta.url), { type: "module" });
    kworker.onmessage = (e) => { const w = kwait.get(e.data.id); if (w) { kwait.delete(e.data.id); if (e.data.error) w.rej(new Error(e.data.error)); else w.res(e.data); } };
    kworker.onerror = (e) => { kwait.forEach((w) => w.rej(new Error((e && e.message) || "voice failed"))); kwait.clear(); kworker = null; };
  }
  const run = () => new Promise((res, rej) => {
    const id = ++kseq; kwait.set(id, { res, rej });
    kworker.postMessage({ id, text });
    setTimeout(() => { if (kwait.has(id)) { kwait.delete(id); rej(new Error("The free voice took too long.")); } }, 300000);
  });
  const p = kqueue.then(run, run); kqueue = p.catch(() => {}); return p;
}
async function kokoroVoice(text) {
  const clean = String(text || "").replace(/\[[^\]]{1,30}\]/g, " ").replace(/\s+/g, " ").trim();
  const { pcm, sr: rate } = await kokoroSay(clean);
  const sr = rate || 24000, n = pcm.length;
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  // timings: each word gets a share of the spoken time by its length
  const ws = clean.split(" ").filter(Boolean), total = n / sr, lead = 0.1, span = Math.max(0.5, total - 0.25);
  const weights = ws.map((x) => x.replace(/[^a-z0-9]/gi, "").length + 2), sum = weights.reduce((a, b) => a + b, 0);
  const W = [], S = [], E = []; let acc = lead;
  ws.forEach((x, i) => { const d = (weights[i] / sum) * (span - lead); W.push(normWord(x).split(" ")[0] || x.toLowerCase()); S.push(Math.round(acc * 100) / 100); E.push(Math.round((acc + d * 0.9) * 100) / 100); acc += d; });
  return { blob: new Blob([buf], { type: "audio/wav" }), timing: { w: W, s: S, e: E } };
}
async function playgroundSpeak(text) { try { return await kokoroVoice(text); } catch (e) { return playgroundVoice(text); } }
export function playgroundVoice(text) {
  const ws = String(text || "").replace(/\[[^\]]{1,30}\]/g, " ").split(/\s+/).filter(Boolean);
  const per = 1 / 2.6, sr = 22050, secs = Math.max(1, ws.length * per + 0.3), n = Math.round(secs * sr);
  const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  const W = [], S = [], E = [];
  ws.forEach((word, i) => {
    const t0 = 0.15 + i * per; W.push(normWord(word).split(" ")[0] || word.toLowerCase()); S.push(Math.round(t0 * 100) / 100); E.push(Math.round((t0 + per * 0.85) * 100) / 100);
    const at = Math.round(t0 * sr);
    for (let k = 0; k < 600 && at + k < n; k++) v.setInt16(44 + (at + k) * 2, Math.round(Math.sin((k / sr) * 2 * Math.PI * 660) * 2400 * (1 - k / 600)), true);
  });
  return { blob: new Blob([buf], { type: "audio/wav" }), timing: { w: W, s: S, e: E } };
}

export async function speak({ key, voiceId, modelId, text, speed = 1, signal, previous = "", next = "", tone = "", spoken = "", opts = null }) {
  if (key === PLAYGROUND_KEY) return (await playgroundSpeak(text)).blob;
  if (spoken && tagsWorkWith(modelId)) text = spoken;
  if (!voiceId) { const e = new Error("No voice is chosen for voice-overs yet. Tell an admin."); e.detail = "Pick a voice in settings."; throw e; }
  const res = await call(`/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, key, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({
      text,
      model_id: modelId || "eleven_multilingual_v2",
      voice_settings: await voiceSettings(key, voiceId, modelId, tone, opts),
      ...context(modelId, previous, next),
    }),
    signal,
  });
  return res.blob();
}

// One block of narration -> { blob, timing }: the MP3 plus when each word is
// spoken. timing is { w: [words], s: [start seconds], e: [end seconds] } with
// the words split the same way the timeline splits the script, so a sentence
// can be found in it. If the timed endpoint fails, plain audio with no timing.
const normWord = (t) => (t || "").toLowerCase().replace(/[^a-z0-9$%.\s]/g, " ").replace(/\s+/g, " ").trim();
export async function speakTimed({ key, voiceId, modelId, text, speed = 1, signal, previous = "", next = "", tone = "", spoken = "", opts = null }) {
  if (key === PLAYGROUND_KEY) return playgroundSpeak(text);
  if (!voiceId) return { blob: await speak({ key, voiceId, modelId, text, speed, signal, previous, next, tone, spoken, opts }), timing: null };
  const plain = text;
  if (spoken && tagsWorkWith(modelId)) text = spoken;
  let data;
  try {
    const res = await call(`/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`, key, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        text,
        model_id: modelId || "eleven_multilingual_v2",
        voice_settings: await voiceSettings(key, voiceId, modelId, tone, opts),
        ...context(modelId, previous, next),
      }),
      signal,
    });
    data = await res.json();
  } catch (e) {
    if (e && (e.cancelled || e.name === "AbortError")) throw e;
    return { blob: await speak({ key, voiceId, modelId, text: plain, speed, signal, previous, next, tone, spoken, opts }), timing: null };
  }
  const bin = atob(data.audio_base64 || "");
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: "audio/mpeg" });
  return { blob, timing: timingFrom(data.alignment || data.normalized_alignment) };
}

// characters with start/end times -> words with start/end times
export function timingFrom(al) {
  if (!al || !Array.isArray(al.characters)) return null;
  const ch = al.characters, st = al.character_start_times_seconds || [], en = al.character_end_times_seconds || [];
  const w = [], s = [], e = [];
  let tok = "", t0 = null, t1 = null;
  const flush = () => {
    if (tok) {
      // one spoken token can be several script words ("fifty-one" -> "fifty", "one"); share its time between them
      const parts = normWord(tok).split(" ").filter(Boolean);
      const span = (t1 - t0) / Math.max(1, parts.length);
      parts.forEach((p, i) => { w.push(p); s.push(Math.round((t0 + span * i) * 100) / 100); e.push(Math.round((t0 + span * (i + 1)) * 100) / 100); });
    }
    tok = ""; t0 = null; t1 = null;
  };
  let inTag = false; // audio tags ([serious]) are in the alignment but aren't words of the script
  ch.forEach((c, i) => {
    if (c === "[") { flush(); inTag = true; return; }
    if (inTag) { if (c === "]") inTag = false; return; }
    if (/\s/.test(c)) { flush(); return; }
    if (t0 === null) t0 = +st[i] || 0;
    t1 = +en[i] || t0;
    tok += c;
  });
  flush();
  return w.length ? { w, s, e } : null;
}

// How long an audio file runs, read by the browser. Falls back to null.
export function audioSeconds(blob) {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(blob);
      const a = new Audio();
      const done = (v) => { URL.revokeObjectURL(url); resolve(v); };
      a.preload = "metadata";
      a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? Math.round(a.duration * 10) / 10 : null);
      a.onerror = () => done(null);
      setTimeout(() => done(null), 8000);
      a.src = url;
    } catch (e) {
      resolve(null);
    }
  });
}

// Transcribe a video or audio file with Scribe v3: speakers told apart, every word timed. keyterms are names
// and terms it should spell right (Congress members, the people in the story). The file goes up as it is (up to
// 5 GB); onProgress(0..1) follows the upload. Returns ElevenLabs' result: { text, words: [{ text, start, end, type, speaker_id }] }.
export function transcribe({ key, file, keyterms = [], signal, onProgress }) {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append("model_id", "scribe_v3");
    fd.append("file", file, file.name || "video.mp4");
    fd.append("diarize", "true");
    fd.append("timestamps_granularity", "word");
    fd.append("tag_audio_events", "false");
    const terms = [...new Set(keyterms.map((t) => String(t).replace(/[<>{}[\]\\]/g, "").replace(/\s+/g, " ").trim()).filter((t) => t && t.length < 50 && t.split(" ").length <= 5))].slice(0, 1000);
    terms.forEach((t) => fd.append("keyterms", t));
    const x = new XMLHttpRequest();
    x.open("POST", BASE + "/speech-to-text");
    x.setRequestHeader("xi-api-key", key);
    x.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    x.onload = () => {
      let body = null; try { body = JSON.parse(x.responseText); } catch (e) { /* not JSON */ }
      if (x.status >= 200 && x.status < 300 && body) { resolve({ ...body, keyterms: terms.length }); return; }
      const msg = body && body.detail ? (typeof body.detail === "string" ? body.detail : body.detail.message || JSON.stringify(body.detail)) : x.statusText;
      reject(Object.assign(new Error(x.status === 401 ? "The ElevenLabs key was refused. Check it in Profile → Voice-over audio." : `ElevenLabs couldn't transcribe this (${x.status}${msg ? `: ${msg}` : ""}).`), { status: x.status }));
    };
    x.onerror = () => reject(new Error("The upload to ElevenLabs failed. Check the connection and try again."));
    if (signal) signal.addEventListener("abort", () => { x.abort(); reject(Object.assign(new Error("Stopped"), { cancelled: true })); });
    x.send(fd);
  });
}
