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

// The voice's own settings as saved in ElevenLabs (stability, similarity,
// style, speaker boost): the same ones its preview uses. Only the speed is
// ours. Fetched once per voice; the old fixed values if they can't be read.
const settingsCache = {};
// speed 1 ("Normal") means the voice's own saved speed. Eleven v3, v4 and v4 Turbo have no speed setting, so
// none is sent there.
export const speedWorksWith = (modelId) => !/v3|v4/.test(modelId || "");
// Audio tags ([serious], [dry]...) are followed by Eleven v3 and v4; older models would read them out, so they get the plain text.
export const tagsWorkWith = (modelId) => /v3|v4/.test(modelId || "");
// A block's reading (steady / natural / expressive) sets how stable the voice is: lower is more varied and
// alive. Admins set the level for each reading in Settings (null = the voice's own); these are the defaults.
// v3 only takes 0, 0.5 or 1, so a level is rounded to the nearest of those there.
export const STABILITY_DEFAULTS = { steady: 0.65, natural: null, expressive: 0.35, similarity: null, clone: null };
export function stabilityFor(modelId, tone, own, levels) {
  const L = { ...STABILITY_DEFAULTS, ...(levels || {}) };
  let v = tone && L[tone] != null ? Number(L[tone]) : own;
  if (v == null || Number.isNaN(v)) return own;
  v = Math.min(1, Math.max(0, v));
  return /v3/.test(modelId || "") ? [0, 0.5, 1].reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) : Math.round(v * 100) / 100;
}
async function voiceSettings(key, voiceId, speed, modelId, tone, levels) {
  if (!(voiceId in settingsCache)) {
    settingsCache[voiceId] = call(`/voices/${encodeURIComponent(voiceId)}/settings`, key).then((r) => r.json()).catch(() => null);
  }
  const v = (await settingsCache[voiceId]) || { stability: 0.5, similarity_boost: 0.75 };
  const sp = speed && Number(speed) !== 1 ? Number(speed) : v.speed || 1;
  // similarity and clone strength: the admin's setting, else the voice's own (null = the voice's own)
  const lv = levels || {};
  const sim = lv.similarity != null ? Math.min(1, Math.max(0, Number(lv.similarity))) : v.similarity_boost;
  const out = { stability: stabilityFor(modelId, tone, v.stability, levels), similarity_boost: sim };
  // clone strength only exists on v4 (for professional clones fine-tuned for it)
  if (/v4/.test(modelId || "")) {
    const cs = lv.clone != null ? Number(lv.clone) : v.clone_strength;
    if (cs != null && !Number.isNaN(Number(cs))) out.clone_strength = Math.min(1, Math.max(0, Number(cs)));
  }
  if (speedWorksWith(modelId)) out.speed = Math.min(1.2, Math.max(0.7, sp));
  // v4 has only Stability and Similarity (no Style, no Speaker boost), so those stay off its requests
  if (!/v4/.test(modelId || "")) {
    if (v.style != null) out.style = v.style;
    if (v.use_speaker_boost != null) out.use_speaker_boost = v.use_speaker_boost;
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
export async function speak({ key, voiceId, modelId, text, speed = 1, signal, previous = "", next = "", tone = "", spoken = "", levels = null }) {
  if (spoken && tagsWorkWith(modelId)) text = spoken;
  if (!voiceId) { const e = new Error("No voice is chosen for voice-overs yet. Tell an admin."); e.detail = "Pick a voice in settings."; throw e; }
  const res = await call(`/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, key, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({
      text,
      model_id: modelId || "eleven_multilingual_v2",
      voice_settings: await voiceSettings(key, voiceId, speed, modelId, tone, levels),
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
export async function speakTimed({ key, voiceId, modelId, text, speed = 1, signal, previous = "", next = "", tone = "", spoken = "", levels = null }) {
  if (!voiceId) return { blob: await speak({ key, voiceId, modelId, text, speed, signal, previous, next, tone, spoken, levels }), timing: null };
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
        voice_settings: await voiceSettings(key, voiceId, speed, modelId, tone, levels),
        ...context(modelId, previous, next),
      }),
      signal,
    });
    data = await res.json();
  } catch (e) {
    if (e && (e.cancelled || e.name === "AbortError")) throw e;
    return { blob: await speak({ key, voiceId, modelId, text: plain, speed, signal, previous, next, tone, spoken, levels }), timing: null };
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
