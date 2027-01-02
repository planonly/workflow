// The page the automatic check opens (scripts/check/run.mjs). Never part of the app.
import firebase from "../../src/lib/firebase";
import React from "react";
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import ToolsScreen from "../../src/components/ToolsScreen.jsx";
import ProfileScreen from "../../src/components/ProfileScreen.jsx";
import PlaygroundScreen from "../../src/components/PlaygroundScreen.jsx";
import { generateVoiceover, buildVoiceoverPrompt } from "../../src/lib/ai.js";
import { buildPlan } from "../../src/lib/voPlan.js";
import { renderFinished } from "../../src/lib/finishVideo.js";
import { describeFile } from "../../src/lib/assetStore.js";
import { pressTemplate } from "../../src/lib/pressTemplates.js";
import { makeUnder } from "../../src/lib/footage.js";
import { readSound } from "../../src/lib/audioParts.js";

createRoot(document.getElementById("r")).render(<div style={{ width: 1180 }}><PlaygroundScreen onClose={() => {}} onBack={() => {}} /></div>);

// ---- the writing steps, with a stand-in for the AI: every desk must turn a plain reply into a usable video
const T = `[00:00:00-00:00:06] ANCHOR Dana Cole: Tonight the city council voted nine to nothing to approve the new stadium after months of protest.
[00:00:06-00:00:12] Maria Ruiz, Council member: We were never going to win that fight, so we set the terms while we still could.
[00:00:12-00:00:18] ANCHOR Dana Cole: The mayor signs it on Friday. Work starts in the spring.`;
const draft = {
  caution: "", misheard: [], research: [{ finding: "The vote was nine to nothing.", source: "City records", url: "" }],
  voiceover: { angle: "Why the council said yes", story: { insight: "i", question: "Why did it say yes?", promise: "p", payoff: "p", arc: [] }, coldOpen: { speaker: "Dana Cole", startsWith: "Tonight the city council voted", endsWith: "after months of protest.", timecode: "00:00:00 - 00:00:06", quote: "Tonight the city council voted nine to nothing to approve the new stadium after months of protest." },
    blocks: [{ type: "vo", label: "the vote", learns: "l", open: "o", pictures: ["nine dots"], text: "Nine votes to none, from a council that had blocked the stadium three times." },
      { type: "clip", label: "Ruiz", speaker: "Maria Ruiz", startsWith: "We were never going to win", endsWith: "while we still could.", timecode: "00:00:06 - 00:00:12", quote: "We were never going to win that fight, so we set the terms while we still could." },
      { type: "vo", label: "next", learns: "l", open: "", pictures: [], text: "The mayor signs it on Friday, and work starts in the spring." }] },
};
const seen = [];
function standIn() {
  const real = window.fetch;
  window.fetch = async (url, o) => {
    if (!/api\.anthropic\.com/.test(String(url))) return real(url, o);
    const body = JSON.parse(o.body), sys = Array.isArray(body.system) ? body.system.map((x) => x.text).join("\n") : String(body.system || "");
    seen.push({ sys, user: JSON.stringify(body.messages) });
    const text = /Begin your reply with \{ and end it with \}/.test(sys) && /"voiceover": \{/.test(sys) ? JSON.stringify(draft) : "{}";
    const ev = [{ type: "message_start", message: { id: "m", role: "assistant", content: [], usage: { input_tokens: 1, output_tokens: 1 } } }, { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }, { type: "content_block_stop", index: 0 }, { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 1 } }, { type: "message_stop" }];
    return new Response(ev.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), { status: 200, headers: { "content-type": "text/event-stream" } });
  };
  return () => { window.fetch = real; };
}
const DESKS = {
  news: { outputType: "segment" }, hill: { outputType: "voiceover", voFormat: "clipAnalysis" }, raw: { outputType: "voiceover", voFormat: "clipAnalysis", rawFootage: 90 },
  article: { outputType: "voiceover", sourceKind: "article" }, explainer: { outputType: "voiceover" },
};
async function write(desk) {
  const undo = standIn(); seen.length = 0;
  try {
    const task = { title: "Council approves stadium", ...DESKS[desk] }, out = await generateVoiceover({ history: [{ role: "user", content: buildVoiceoverPrompt(T, task) }], apiKey: "none", model: "claude-sonnet-5-6", mode: "standard", transcript: T, title: task.title, task, noSearch: true });
    const vo = out && out.voiceover, plan = vo && buildPlan(vo, T, {});
    const script = seen.find((x) => /"voiceover": \{/.test(x.sys));
    return { blocks: vo && vo.blocks.map((b) => b.type).join(" "), open: !!(vo && vo.coldOpen), total: plan ? plan.total : 0, clips: plan ? plan.items.filter((x) => x.type === "clip").map((x) => [x.sourceIn, x.sourceOut, x.found]) : [], prompt: script ? script.sys.length : 0, format: script ? (script.user.match(/FORMAT: [A-Z ]+|RAW FOOTAGE/g) || []).join(" + ") : "", calls: seen.length };
  } finally { undo(); }
}

// ---- a short export: a cold open with sound, a line with no audio, a transition, two logos, the strip
async function shortExport({ broken = false } = {}) {
  const file = broken ? new File(["not a video"], "broken.mp4", { type: "video/mp4" }) : new File([await (await fetch(new URL("./sample.mp4", import.meta.url))).blob()], "sample.mp4", { type: "video/mp4" });
  const files = { source: { ...(broken ? { kind: "video", duration: 24 } : await describeFile(file)), name: file.name, blob: file, at: 1 } };
  const strip = { headline: "A test headline", desk: "NEWS", topic: "TEST", place: "" };
  const vo = { house: true, coldOpen: { ...draft.voiceover.coldOpen }, blocks: [{ id: "b1", type: "vo", text: "Nine votes to none.", graphics: [{ kind: "custom", pkg: "strip", overlay: true, covers: "Nine votes", title: strip.headline, code: pressTemplate("strip", strip), fields: strip }] }, { id: "b2", ...draft.voiceover.blocks[1] }] };
  const plan = buildPlan(vo, T, { cut: { clip: { open: { srcIn: 1, srcOut: 2.5 }, b2: { srcIn: 6, srcOut: 7.5 } }, sting: { b1: { k: "next" } } } });
  try {
    const made = await renderFinished({ plan, items: plan.items, files, graphics: [...plan.graphics, ...(plan.strips || [])], codeFor: (g) => g.code || "", dataFor: async () => null, voiceBlob: async () => null, size: 720, fps: 10 });
    const at = (id) => plan.items.find((x) => x.id === id).at;
    const loud = async (t) => { const r = await readSound(made.blob, t, t + 0.8); if (!r.buffer) return 0; const d = r.buffer.getChannelData(0); let s = 0; for (const v of d) s += v * v; return Math.sqrt(s / d.length); };
    const v = document.createElement("video"); v.muted = true; v.src = URL.createObjectURL(made.blob); await new Promise((a, b) => { v.onloadeddata = a; v.onerror = b; });
    const c = Object.assign(document.createElement("canvas"), { width: 64, height: 36 }), x = c.getContext("2d");
    const spread = async (t) => { v.currentTime = t; await new Promise((a) => { v.onseeked = a; }); x.drawImage(v, 0, 0, 64, 36); const d = x.getImageData(0, 0, 64, 36).data; const set = new Set(); for (let i = 0; i < d.length; i += 4) set.add(`${d[i] >> 5},${d[i + 1] >> 5},${d[i + 2] >> 5}`); return set.size; };
    return { planned: plan.total, seconds: v.duration, bad: made.bad, open: await loud(at("open") + 0.3), clip: await loud(at("b2") + 0.5), colours: await spread(at("open") + 0.7), stings: plan.stings.map((s) => s.kind) };
  } catch (e) { return { error: e.message, missing: e.missingSound || null }; }
}
// the Photos page and its settings, over the top of everything
function showPhotos(saved) {
  const el = document.body.appendChild(Object.assign(document.createElement("div"), { id: "photos-over" }));
  el.style.cssText = "position:fixed;inset:0;z-index:99;overflow:auto;background:#0A0B0E";
  try { sessionStorage.setItem("settingsSection", "photos"); } catch (e) { /* none */ }
  const root = createRoot(el);
  root.render(saved ? <ProfileScreen user={{ uid: "u", email: "a@b.c" }} profiles={{ u: { role: "admin", displayName: "Check" } }} myRole="admin" isAdmin channels={[]} tasks={[]} aiConfig={{ braveKey: "x" }} onSaveAiConfig={() => {}} onBack={() => {}} onSignOut={() => {}} /> : <ToolsScreen start="photos" onClose={() => {}} />);
  window.check.hidePhotos = () => { root.unmount(); el.remove(); };
}
// a photo laid over a source clip: its picture in the finished video and while playing, the clip's own sound under both
async function overClip() {
  const file = new File([await (await fetch(new URL("./sample.mp4", import.meta.url))).blob()], "sample.mp4", { type: "video/mp4" });
  const k = Object.assign(document.createElement("canvas"), { width: 1280, height: 720 }), kx = k.getContext("2d"); kx.fillStyle = "#00c8ff"; kx.fillRect(0, 0, 1280, 720);
  const pic = new File([await new Promise((r) => k.toBlob(r, "image/png"))], "p.png", { type: "image/png" });
  const files = { source: { ...(await describeFile(file)), name: file.name, blob: file, at: 1 }, n1: { kind: "photo", name: "p.png", blob: pic, at: 2, source: "AP" } };
  const vo = { house: true, blocks: [{ id: "b1", type: "vo", text: "Nine votes to none.", graphics: [] }, { ...draft.voiceover.blocks[1], id: "b2", graphics: [] }] };
  const cut = { clip: { b2: { srcIn: 6, srcOut: 10 } }, sting: { b1: false }, signoff: false }, clip0 = buildPlan(vo, T, { cut }).items.find((x) => x.type === "clip");
  const plan = buildPlan(vo, T, { cut: { ...cut, addShots: [{ id: "n1", over: true, blockId: clip0.id, src: 7.5, seconds: 1.5 }] } }), clip = plan.items.find((x) => x.type === "clip"), sh = plan.shots.find((x) => x.id === "n1");
  // the clip razored and trimmed: the shot stays on its words
  const cut2 = { ...cut, clip: { b2: { srcIn: 7, srcOut: 10 } }, split: { [clip0.id]: [8] }, addShots: [{ id: "n1", over: true, blockId: clip0.id, src: 8.5, seconds: 1 }] }, p2 = buildPlan(vo, T, { cut: cut2 }), s2 = p2.shots.find((x) => x.id === "n1"), c2 = p2.items.find((x) => s2 && x.id === s2.blockId);
  const blue = (d) => d.every((v, i) => (i % 4 === 2 ? v > 180 : i % 4 === 0 ? v < 90 : i % 4 === 1 ? v > 140 : true)), px = (src) => { const c = Object.assign(document.createElement("canvas"), { width: 16, height: 9 }), x = c.getContext("2d"); x.drawImage(src, 0, 0, 16, 9); return [...x.getImageData(1, 1, 14, 5).data]; };
  const made = await renderFinished({ plan, items: plan.items, files, graphics: [], codeFor: () => "", dataFor: async () => null, voiceBlob: async () => null, size: 720, fps: 10 });
  const v = document.createElement("video"); v.muted = true; v.src = URL.createObjectURL(made.blob); await new Promise((a, b) => { v.onloadeddata = a; v.onerror = b; });
  const see = async (t) => { v.currentTime = t; await new Promise((a) => { v.onseeked = a; }); return blue(px(v)); };
  const r = await readSound(made.blob, sh.at + 0.2, sh.at + 1.2), d = r.buffer ? r.buffer.getChannelData(0) : [0]; let s = 0; for (const q of d) s += q * q;
  // playing live
  const vids = [], mk = document.createElement.bind(document); document.createElement = (n, ...a) => { const e = mk(n, ...a); if (n === "video") vids.push(e); return e; };
  const under = makeUnder({ plan, items: plan.items, files }), c = mk("canvas"); c.width = 320; c.height = 180;
  await under.draw(c.getContext("2d"), sh.at + 0.5, 320, 180, { live: true, sound: true, volume: 1 }); document.createElement = mk; await new Promise((a) => setTimeout(a, 200));
  const live = { blue: blue(px(c)), heard: vids.some((e) => !e.paused && !e.muted), at: vids[0] && vids[0].currentTime }; under.pauseAll();
  return { at: sh.at - clip.at, before: await see(sh.at - 0.7), during: await see(sh.at + 0.7), after: await see(sh.at + 2), sound: Math.sqrt(s / d.length), live, stays: s2 && c2 ? c2.sourceIn + (s2.at - c2.at) : null };
}
window.check = { overClip, showPhotos, signIn: () => Object.defineProperty(firebase.auth(), "currentUser", { configurable: true, value: { uid: "check", getIdToken: async () => "check" } }), write, shortExport };
