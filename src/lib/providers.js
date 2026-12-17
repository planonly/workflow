// Other AI providers, for testing them against Claude. Each one streams a
// reply and hands back the same raw pieces the Claude path produces (text,
// usage, searches, stop reason, a timeline), so everything above it (parsing,
// the cost meter, the activity report) works unchanged.

// Keys live in the team's Clip Studio settings; the studio hands them over here.
const keys = { gemini: "" };
export function setProviderKeys(k) { Object.assign(keys, k || {}); }

export function providerOf(model) {
  const m = String(model || "");
  if (/^gemini-/.test(m)) return "gemini";
  return "anthropic";
}

export const PROVIDER_NAMES = { anthropic: "Anthropic", gemini: "Google Gemini" };

function keyError(provider) {
  const err = new Error(`${PROVIDER_NAMES[provider]} isn't set up yet — please tell an admin.`);
  err.detail = `No ${PROVIDER_NAMES[provider]} API key (Profile → Clip Studio → Other providers).`;
  return err;
}

function httpError(provider, status, detail) {
  const d = detail || "";
  let msg;
  if (/credit|prepay|billing|balance|payment/i.test(d)) msg = `${PROVIDER_NAMES[provider]} has no credit left on this account. An admin needs to add funds (for Gemini: aistudio.google.com → Billing). Nothing is wrong with your task.`;
  else if (status === 400 && /key/i.test(d)) msg = `The ${PROVIDER_NAMES[provider]} key was refused — please tell an admin.`;
  else if (status === 401 || status === 403) msg = `${PROVIDER_NAMES[provider]} refused the request — please tell an admin.`;
  else if (status === 429) msg = `${PROVIDER_NAMES[provider]} is busy or out of quota — wait a moment and try again.`;
  else if (status >= 500) msg = `${PROVIDER_NAMES[provider]} is temporarily down — try again in a few minutes.`;
  else msg = `${PROVIDER_NAMES[provider]} hit a problem — try again, and tell an admin if it keeps happening.`;
  const err = new Error(msg);
  err.detail = d || (status ? `HTTP ${status}` : "");
  return err;
}

// Claude-style message content → Gemini parts. Pictures sent as base64 go
// along as they are; a picture given only by its address is fetched and sent
// inline, and skipped (with a note) if the browser can't fetch it.
async function toParts(content) {
  if (typeof content === "string") return [{ text: content }];
  const parts = [];
  for (const b of content || []) {
    if (!b) continue;
    if (b.type === "text") parts.push({ text: b.text || "" });
    else if (b.type === "image" && b.source && b.source.type === "base64") parts.push({ inlineData: { mimeType: b.source.media_type || "image/jpeg", data: b.source.data } });
    else if (b.type === "image" && b.source && b.source.type === "url") {
      try {
        const r = await fetch(b.source.url);
        const blob = await r.blob();
        const data = await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1]); fr.onerror = no; fr.readAsDataURL(blob); });
        parts.push({ inlineData: { mimeType: blob.type || "image/jpeg", data } });
      } catch (e) {
        parts.push({ text: `(A picture was attached here but couldn't be loaded: ${b.source.url})` });
      }
    }
  }
  return parts.length ? parts : [{ text: "" }];
}

// Google Gemini: streamGenerateContent over server-sent events, with Google
// Search grounding when searching is on.
export async function streamGemini({ system, messages, model, maxTokens, maxSearches, onStatus, signal, mark, preview }) {
  if (!keys.gemini) throw keyError("gemini");
  const contents = [];
  for (const m of messages || []) contents.push({ role: m.role === "assistant" ? "model" : "user", parts: await toParts(m.content) });
  let res;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": keys.gemini },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system || "" }] },
        contents,
        ...(maxSearches > 0 ? { tools: [{ google_search: {} }] } : {}),
        // Gemini's Flash and Pro models stop at 65,536 output tokens
        // includeThoughts: Gemini sends a summary of its reasoning, shown live
        generationConfig: { maxOutputTokens: Math.min(maxTokens || 8192, 65536), thinkingConfig: { includeThoughts: true } },
      }),
      signal,
    });
  } catch (e) {
    if (e.name === "AbortError") { const err = new Error("Cancelled"); err.cancelled = true; throw err; }
    const err = new Error("Couldn't connect — check your internet and try again."); err.detail = (e && e.message) || ""; throw err;
  }
  if (!res.ok) {
    let detail = "";
    try { const j = await res.json(); detail = (j.error && j.error.message) || ""; } catch (e) { /* not JSON */ }
    throw httpError("gemini", res.status, detail);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const textParts = [];
  let usage = {}, finish = "", thinking = false;
  const queries = new Set(), domains = new Set();
  for (;;) {
    let chunk;
    try { chunk = await reader.read(); } catch (e) {
      if (e.name === "AbortError") { const err = new Error("Cancelled"); err.cancelled = true; throw err; }
      throw e;
    }
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      let evt;
      try { evt = JSON.parse(line.slice(5).trim()); } catch (e) { continue; }
      if (evt.error) throw httpError("gemini", evt.error.code || 0, evt.error.message || "");
      if (evt.usageMetadata) usage = evt.usageMetadata;
      const cand = (evt.candidates || [])[0];
      if (!cand) continue;
      if (cand.finishReason) finish = cand.finishReason;
      const gm = cand.groundingMetadata;
      if (gm) {
        (gm.webSearchQueries || []).forEach((q) => {
          if (queries.has(q)) return;
          queries.add(q);
          mark("search", { n: queries.size, query: q });
          onStatus && onStatus({ phase: "searching", query: q, searchCount: queries.size });
        });
        (gm.groundingChunks || []).forEach((c) => { const t = c.web && (c.web.title || c.web.uri); if (t) domains.add(String(t).replace(/^www\./, "")); });
      }
      for (const p of (cand.content && cand.content.parts) || []) {
        if (p.thought) {
          if (!thinking) { thinking = true; mark("thinking"); onStatus && onStatus({ phase: "thinking" }); }
          if (p.text) onStatus && onStatus({ phase: "thought", text: p.text });
          continue;
        }
        if (typeof p.text === "string" && p.text) {
          if (thinking) { thinking = false; mark("thinking_end", {}); }
          textParts.push(p.text);
          const joined = textParts.join("");
          onStatus && onStatus({ phase: "writing", chars: joined.length, preview: preview ? preview(joined) : null });
        }
      }
    }
  }
  if (domains.size) mark("results", { n: queries.size, count: domains.size, domains: [...domains].slice(0, 8) });
  const cached = usage.cachedContentTokenCount || 0;
  return {
    text: textParts.join("").trim(),
    stopReason: finish === "MAX_TOKENS" ? "max_tokens" : String(finish || "").toLowerCase(),
    searchCount: queries.size,
    usage: {
      input: Math.max(0, (usage.promptTokenCount || 0) - cached),
      cacheWrite: 0,
      cacheRead: cached,
      // thinking is billed as output
      output: (usage.candidatesTokenCount || 0) + (usage.thoughtsTokenCount || 0),
      searches: queries.size,
    },
  };
}
