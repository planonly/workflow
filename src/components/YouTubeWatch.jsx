import React, { useEffect, useMemo, useState } from "react";
import { COLORS, displayNameFor } from "../lib/core";
import firebase from "../lib/firebase";

// Settings → Watch YouTube: the channels whose new uploads become tasks on
// their own. The watcher itself is a Firebase function (functions/index.js)
// that runs every minute and reads this same record, meta/youtubeWatch.

export const STARTER_CHANNELS = [
  "https://www.youtube.com/@NBCNews/videos", "https://www.youtube.com/@CNBCtelevision/videos", "https://www.youtube.com/@nypost/videos",
  "https://www.youtube.com/@NewsNation/videos", "https://www.youtube.com/@PBSNewsHour/videos", "https://www.youtube.com/@NPR/videos",
  "https://www.youtube.com/@livenowfox/videos", "https://www.youtube.com/@FoxBusiness/videos", "https://www.youtube.com/@CBSNews/videos",
  "https://www.youtube.com/@ABCNews/videos", "https://www.youtube.com/@msnow/videos", "https://www.youtube.com/@CNN/videos",
  "https://www.youtube.com/@FoxNews/videos", "https://www.youtube.com/@thehill/videos",
];
const OUTPUTS = [["segment", "News Desk"], ["voiceover", "Explainer Desk"], ["package", "Hill Desk"]];

const ref = () => firebase.firestore().collection("meta").doc("youtubeWatch");
const cid = () => Math.random().toString(36).slice(2, 10);
const handleOf = (input) => { const m = String(input || "").match(/@([\w.-]+)/); return m ? m[1] : ""; };
const ago = (iso) => {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
// a channel link -> its name and picture, straight from YouTube (when a key is set)
async function lookUp(input, key) {
  const id = (String(input).match(/(UC[\w-]{22})/) || [])[1];
  const h = handleOf(input) || (!id && /^[\w.-]+$/.test(String(input).trim()) ? String(input).trim() : "");
  if (!id && !h) throw new Error("That doesn't look like a YouTube channel link.");
  const q = id ? `id=${id}` : `forHandle=${encodeURIComponent("@" + h)}`;
  const r = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=snippet&${q}&key=${encodeURIComponent(key)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || "YouTube didn't answer.");
  const it = j.items && j.items[0];
  if (!it) throw new Error("YouTube has no channel at that link.");
  const t = it.snippet.thumbnails || {};
  return { channelId: it.id, name: it.snippet.title, handle: (it.snippet.customUrl || "").replace(/^@/, "") || h, thumb: (t.medium || t.default || {}).url || "", error: "" };
}

const field = { backgroundColor: COLORS.bg, borderColor: COLORS.border, color: COLORS.textPrimary };
const sel = "rounded-lg border px-2.5 min-h-[36px] text-[13px] outline-none focus:ring-2 focus:ring-[rgba(45,212,196,0.35)] min-w-0";

export default function YouTubeWatch({ profiles, channels, Card, Field, Secret, StatusLine }) {
  const [cfg, setCfg] = useState(null);
  const [keyDraft, setKeyDraft] = useState(null);
  const [adding, setAdding] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => ref().onSnapshot((s) => setCfg(s.exists ? s.data() : { enabled: false, apiKey: "", overrideUid: "", defaultOurChannelId: "", channels: [] }), () => setCfg({ error: true })), []);

  const editors = useMemo(() => Object.keys(profiles || {}).filter((u) => ["editor", "supervisor", "admin"].includes((profiles[u] || {}).role))
    .map((u) => ({ uid: u, name: displayNameFor(u, profiles) })).sort((a, b) => a.name.localeCompare(b.name)), [profiles]);
  const nameOf = (u) => (editors.find((e) => e.uid === u) || { name: "someone" }).name;

  if (!cfg) return <Card title="Watch YouTube channels"><span style={{ color: COLORS.textMuted }} className="text-sm">Loading…</span></Card>;
  if (cfg.error) return <Card title="Watch YouTube channels"><span style={{ color: COLORS.danger }} className="text-sm">Couldn't load this setting.</span></Card>;

  const list = Array.isArray(cfg.channels) ? cfg.channels : [];
  const save = async (patch, note = "Saved") => {
    try { await ref().set(patch, { merge: true }); setMsg(note); setTimeout(() => setMsg(""), 2000); } catch (e) { setMsg("Couldn't save. Try again."); }
  };
  const setChannel = (id, patch) => save({ channels: list.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const now = () => new Date().toISOString();
  const add = async (inputs) => {
    const fresh = inputs.map((s) => s.trim()).filter(Boolean)
      .filter((s) => !list.some((c) => (handleOf(c.input) && handleOf(c.input).toLowerCase() === handleOf(s).toLowerCase()) || c.input === s));
    if (!fresh.length) { setMsg("Already watching that."); return; }
    setBusy("Adding…");
    const made = [];
    for (const input of fresh) {
      const ch = { id: cid(), input, handle: handleOf(input), channelId: "", name: "", thumb: "", assignToUid: "", ourChannelId: "", outputType: "segment", on: true, addedAt: now(), primedAt: null, error: "" };
      if (cfg.apiKey) { try { Object.assign(ch, await lookUp(input, cfg.apiKey)); } catch (e) { ch.error = e.message; } }
      made.push(ch);
    }
    await save({ channels: [...list, ...made] }, made.length > 1 ? `Added ${made.length} channels` : "Added");
    setAdding(""); setBusy("");
  };
  // a test run: the watcher picks it up at its next check (within a minute), on or off
  const testPending = !!(cfg.testRequest && cfg.testRequest.id && (!cfg.testResult || cfg.testResult.id !== cfg.testRequest.id));
  const testRun = (channelIds) => save({ testRequest: { id: cid(), at: now(), channelIds: channelIds || null } }, "Test run asked for");
  const lastTest = cfg.testResult && cfg.testRequest && cfg.testResult.id === cfg.testRequest.id ? cfg.testResult : null;
  // a channel is checked by the watcher within a minute of a run; older than 5 min means it isn't running
  const running = cfg.lastRunAt && Date.now() - Date.parse(cfg.lastRunAt) < 5 * 60 * 1000;
  const key = keyDraft == null ? cfg.apiKey || "" : keyDraft;

  return (
    <>
      <Card title="Watch YouTube channels" testid="yt-watch"
        sub="Checked every minute. Each new regular video on these channels (not Shorts or livestreams) becomes a task, with its link and thumbnail. Videos already up when a channel is added are skipped."
        right={<StatusLine ok={!!cfg.enabled && running} okText={`Watching · checked ${ago(cfg.lastRunAt)}`} noText={!cfg.enabled ? "Switched off" : cfg.lastRunAt ? `Not running · last check ${ago(cfg.lastRunAt)}` : "Waiting for the watcher to start"} compact />}>
        {cfg.lastRunError && <p style={{ color: COLORS.danger }} className="text-[13px]">The last check failed: {cfg.lastRunError}</p>}
        {testPending && <p style={{ color: COLORS.violet }} className="text-[13px]" data-testid="yt-test-pending">Test run asked for. The watcher does it at its next check, within about a minute. Tasks it makes are labelled "Test run".</p>}
        {lastTest && !testPending && (
          <div style={{ borderColor: COLORS.border, backgroundColor: COLORS.bg }} className="rounded-xl border px-4 py-3 flex flex-col gap-1.5" data-testid="yt-test-result">
            <span style={{ color: COLORS.violet }} className="text-[13px] font-bold">
              Test run {ago(lastTest.at)} · {lastTest.items.filter((i) => i.result === "task").length} task{lastTest.items.filter((i) => i.result === "task").length === 1 ? "" : "s"} made, labelled "Test run"
            </span>
            {lastTest.items.map((i, k) => (
              <span key={k} style={{ color: i.result === "error" ? COLORS.danger : i.result === "task" ? COLORS.textPrimary : COLORS.textMuted }} className="text-xs leading-relaxed">
                <b>{i.channel}</b>: {i.result === "task" ? `made a task: ${i.title}` : i.result === "already a task" ? `its latest video is already a task (${i.title})` : i.result === "error" ? i.error : i.result}
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-3 flex-wrap">
          <button type="button" role="switch" aria-checked={!!cfg.enabled} data-testid="yt-enabled"
            // switching on after a break starts fresh: videos posted while it was off don't all arrive at once
            onClick={() => save(cfg.enabled ? { enabled: false } : { enabled: true, channels: list.map((c) => ({ ...c, primedAt: null })) }, cfg.enabled ? "Switched off" : "Switched on: new uploads from now")}
            disabled={!cfg.enabled && !cfg.apiKey}
            style={{ backgroundColor: cfg.enabled ? COLORS.teal : COLORS.bg, borderColor: cfg.enabled ? COLORS.teal : COLORS.border, color: cfg.enabled ? "#0B0A0D" : COLORS.textPrimary }}
            className="rounded-xl border px-4 min-h-[44px] text-sm font-bold disabled:opacity-40">{cfg.enabled ? "On: making tasks" : "Off: switch on"}</button>
          <button type="button" onClick={() => testRun(null)} disabled={!cfg.apiKey || !list.length || testPending} data-testid="yt-test-all"
            style={{ borderColor: COLORS.violet, color: COLORS.violet }} className="rounded-xl border px-4 min-h-[44px] text-sm font-bold disabled:opacity-40">
            {testPending ? "Test run in progress…" : "Test run: latest video from each channel"}
          </button>
          {!cfg.apiKey && <span style={{ color: COLORS.textMuted }} className="text-[13px]">Add the YouTube API key first.</span>}
          {msg && <span style={{ color: COLORS.teal }} className="text-[13px] font-semibold">{msg}</span>}
        </div>
        <Field label="YouTube API key" hint="From Google Cloud: YouTube Data API v3 → Credentials. Restrict it to the YouTube Data API.">
          <div className="flex gap-2 flex-wrap">
            <div className="flex-1 min-w-[240px]"><Secret value={key} onChange={(e) => setKeyDraft(e.target.value.trim())} placeholder="AIza…" testid="yt-key" /></div>
            {keyDraft != null && keyDraft !== (cfg.apiKey || "") && (
              <button type="button" onClick={async () => { await save({ apiKey: keyDraft }, "Key saved"); setKeyDraft(null); }} style={{ backgroundColor: COLORS.teal, color: "#0B0A0D" }} className="rounded-xl px-4 min-h-[44px] text-sm font-bold">Save key</button>
            )}
          </div>
        </Field>
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}>
          <Field label="Send every new task to" hint={cfg.overrideUid ? `Every channel's tasks go to ${nameOf(cfg.overrideUid)} until you switch this back.` : "Each channel's own choice, below."}>
            <select value={cfg.overrideUid || ""} onChange={(e) => save({ overrideUid: e.target.value })} style={{ ...field, borderColor: cfg.overrideUid ? COLORS.orange : COLORS.border }} className={sel} data-testid="yt-override">
              <option value="">Each channel's choice</option>
              {editors.map((e) => <option key={e.uid} value={e.uid}>{e.name}</option>)}
            </select>
          </Field>
          <Field label="Put the tasks in" hint="Which of our channels the tasks belong to.">
            <select value={cfg.defaultOurChannelId || ""} onChange={(e) => save({ defaultOurChannelId: e.target.value })} style={field} className={sel} data-testid="yt-our-channel">
              <option value="">Choose a channel</option>
              {(channels || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        </div>
      </Card>

      <Card title={`Channels (${list.length})`} testid="yt-channels"
        right={list.length === 0 ? <button type="button" onClick={() => add(STARTER_CHANNELS)} disabled={!!busy} style={{ borderColor: COLORS.teal, color: COLORS.teal }} className="rounded-xl border px-3.5 min-h-[40px] text-[13px] font-bold">Add the 14 news channels</button> : null}>
        <div className="flex gap-2 flex-wrap">
          <input value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && adding.trim()) add([adding]); }}
            placeholder="https://www.youtube.com/@channel" style={field} className="flex-1 min-w-[240px] rounded-xl border px-3.5 min-h-[44px] text-sm outline-none" data-testid="yt-add-input" />
          <button type="button" onClick={() => adding.trim() && add([adding])} disabled={!!busy || !adding.trim()} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className="rounded-xl border px-4 min-h-[44px] text-sm font-semibold disabled:opacity-40">{busy || "Add channel"}</button>
        </div>
        {list.length > 0 && (
          <div className="flex flex-col">
            {list.map((c) => (
              <div key={c.id} style={{ borderColor: COLORS.border, opacity: c.on === false ? 0.55 : 1 }} className="border-t py-3 grid gap-3 items-center"
                // channel · assign to · task type · on · remove
                data-testid={`yt-row-${c.id}`}>
                <div className="flex items-center gap-3 min-w-0">
                  {c.thumb ? <img src={c.thumb} alt="" className="w-9 h-9 rounded-full shrink-0" /> : <span style={{ backgroundColor: COLORS.bgElevated }} className="w-9 h-9 rounded-full shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <a href={c.channelId ? `https://www.youtube.com/channel/${c.channelId}/videos` : c.input} target="_blank" rel="noreferrer" style={{ color: COLORS.textPrimary }} className="text-sm font-semibold truncate hover:underline">{c.name || (c.handle ? `@${c.handle}` : c.input)}</a>
                      {c.handle && c.name && <span style={{ color: COLORS.textFaint }} className="text-xs">@{c.handle}</span>}
                    </div>
                    <span style={{ color: c.error ? COLORS.danger : COLORS.textMuted }} className="text-xs">
                      {c.error ? c.error : c.lastVideoAt ? `Last task: ${ago(c.lastVideoAt)}${c.lastVideoTitle ? ` · ${c.lastVideoTitle.slice(0, 60)}` : ""}` : c.primedAt ? "Watching for the next upload" : c.channelId ? "Starts at the next check" : "Found at the next check"}
                    </span>
                  </div>
                  <button type="button" aria-label={`Stop watching ${c.name || c.handle}`} onClick={() => { if (window.confirm(`Stop watching ${c.name || c.handle || "this channel"}?`)) save({ channels: list.filter((x) => x.id !== c.id) }, "Removed"); }}
                    style={{ color: COLORS.textFaint }} className="px-2 min-h-[36px] text-lg leading-none hover:opacity-80">×</button>
                </div>
                <div className="flex gap-2 flex-wrap items-center">
                  <select value={c.assignToUid || ""} onChange={(e) => setChannel(c.id, { assignToUid: e.target.value })} style={field} className={`${sel} flex-1`} aria-label="Assign its tasks to">
                    <option value="">Unassigned</option>
                    {editors.map((e) => <option key={e.uid} value={e.uid}>{e.name}</option>)}
                  </select>
                  <select value={c.outputType || "voiceover"} onChange={(e) => setChannel(c.id, { outputType: e.target.value })} style={field} className={`${sel} flex-1`} aria-label="Kind of task">
                    {OUTPUTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  {(channels || []).length > 1 && (
                    <select value={c.ourChannelId || ""} onChange={(e) => setChannel(c.id, { ourChannelId: e.target.value })} style={field} className={`${sel} flex-1`} aria-label="Our channel">
                      <option value="">Default channel</option>
                      {(channels || []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  )}
                  <button type="button" onClick={() => testRun([c.id])} disabled={!cfg.apiKey || testPending} title="Make a task from this channel's latest video now"
                    style={{ color: COLORS.violet }} className="text-[13px] font-semibold px-1 disabled:opacity-40" data-testid={`yt-test-${c.id}`}>Test</button>
                  <label style={{ color: COLORS.textMuted }} className="flex items-center gap-1.5 text-[13px] px-1">
                    <input type="checkbox" checked={c.on !== false} onChange={(e) => setChannel(c.id, { on: e.target.checked, ...(e.target.checked ? { primedAt: null } : {}) })} /> Watch
                  </label>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
