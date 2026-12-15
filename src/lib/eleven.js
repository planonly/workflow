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

// One block of narration -> an MP3 blob.
export async function speak({ key, voiceId, modelId, text, speed = 1, signal }) {
  if (!voiceId) { const e = new Error("No voice is chosen for voice-overs yet. Tell an admin."); e.detail = "Pick a voice in settings."; throw e; }
  const res = await call(`/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, key, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({
      text,
      model_id: modelId || "eleven_multilingual_v2",
      voice_settings: { stability: 0.5, similarity_boost: 0.75, speed: Math.min(1.2, Math.max(0.7, speed || 1)) },
    }),
    signal,
  });
  return res.blob();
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
