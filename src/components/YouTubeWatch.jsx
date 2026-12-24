import React, { useEffect, useMemo, useState } from "react";
import { COLORS, displayNameFor } from "../lib/core";
import firebase from "../lib/firebase";
import { WatchHeader, TestPanel, RecentStrip, SetupCard, Pills, Switch, AssigneeChip, testChip, weekCount, field, sel, ago } from "./WatchKit";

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

const ref = () => firebase.firestore().collection("meta").doc("youtubeWatch");
const cid = () => Math.random().toString(36).slice(2, 10);
const handleOf = (input) => { const m = String(input || "").match(/@([\w.-]+)/); return m ? m[1] : ""; };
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


export default function YouTubeWatch({ profiles, channels, tasks = [], Card, Field, Secret }) {
  const [cfg, setCfg] = useState(null);
  const [keyDraft, setKeyDraft] = useState(null);
  const [adding, setAdding] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [filter, setFilter] = useState("all");
  const [hiddenTest, setHiddenTest] = useState(() => { try { return localStorage.getItem("yt-test-hidden") || ""; } catch (e) { return ""; } });
  useEffect(() => { try { localStorage.setItem("yt-test-hidden", hiddenTest); } catch (e) { /* private mode */ } }, [hiddenTest]);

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

  const onList = list.filter((c) => c.on !== false);
  const problems = list.filter((c) => c.error);
  const newest = list.map((c) => c.lastVideoAt).filter(Boolean).sort().pop();
  const shownTest = lastTest && hiddenTest !== lastTest.id ? lastTest : null;
  const testedIds = testPending ? (cfg.testRequest.channelIds || list.filter((c) => c.on !== false).map((c) => c.id)) : [];
  const itemFor = (c) => (shownTest ? shownTest.items.find((i) => i.channel === (c.name || c.handle || c.input)) : null);
  const view = list.filter((c) => (filter === "on" ? c.on !== false : filter === "problems" ? !!c.error : true));
  const setupDone = !!cfg.apiKey && !!cfg.defaultOurChannelId;
  const mine = tasks.filter((t) => t.assignedByUid === "youtube-watcher").sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));
  const tasksById = Object.fromEntries(mine.map((t) => [t.id, t]));

  return (
    <>
      <WatchHeader testid="yt-watch" title="Watch YouTube channels"
        what="New regular videos (not Shorts or livestreams) on the channels below become News Desk tasks, with the video's link and thumbnail."
        enabled={!!cfg.enabled} canEnable={!!cfg.apiKey}
        // switching on after a break starts fresh: videos posted while it was off don't all arrive at once
        onToggle={() => save(cfg.enabled ? { enabled: false } : { enabled: true, channels: list.map((c) => ({ ...c, primedAt: null })) }, cfg.enabled ? "Switched off" : "Switched on: new uploads from now")}
        running={running} lastRunAt={cfg.lastRunAt} lastRunError={cfg.lastRunError} everyMin={1}
        testLabel="Test run" onTest={() => { setHiddenTest(""); testRun(null); }} testDisabled={!cfg.apiKey || !list.length} testDisabledWhy={!cfg.apiKey ? "Add the YouTube API key in Setup first." : "Add a channel first."}
        testPending={testPending} msg={msg} />

      <TestPanel testid="yt-test" pending={testPending} askedAt={cfg.testRequest && cfg.testRequest.at} everyMin={1} result={shownTest}
        sourceOf={(i) => i.channel} onClear={() => setHiddenTest(lastTest.id)} tasksById={tasksById} profiles={profiles} />

      <RecentStrip testid="yt-recent" tasks={mine} profiles={profiles} sourceOf={(t) => (t.autoSource && t.autoSource.channelName) || (t.event && t.event.source) || "YouTube"}
        emptyText={cfg.enabled ? "Nothing yet. New uploads from the channels below appear here as they become tasks." : "Nothing yet. Switch it on, or run a test, and the tasks it makes appear here."} />

      <section style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="rounded-2xl border p-5 sm:p-6 flex flex-col gap-4" data-testid="yt-channels">
        <div className="flex items-center gap-3 flex-wrap">
          <h3 style={{ color: COLORS.textPrimary }} className="text-base font-bold mr-auto">Channels <span style={{ color: COLORS.textFaint }} className="font-semibold">· {onList.length} of {list.length} on</span></h3>
          {list.length > 0 && <Pills value={filter} onChange={setFilter} options={[{ id: "all", label: "All", n: list.length }, { id: "on", label: "On", n: onList.length }, ...(problems.length ? [{ id: "problems", label: "Problems", n: problems.length, tone: COLORS.danger }] : [])]} />}
        </div>
        <div className="flex gap-2 flex-wrap">
          <input value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && adding.trim()) add([adding]); }}
            placeholder="Paste a channel link: https://www.youtube.com/@channel" style={field} className="flex-1 min-w-[240px] rounded-xl border px-3.5 min-h-[40px] text-sm outline-none" data-testid="yt-add-input" />
          <button type="button" onClick={() => adding.trim() && add([adding])} disabled={!!busy || !adding.trim()} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className="rounded-xl border px-4 min-h-[40px] text-sm font-semibold disabled:opacity-40">{busy || "Add"}</button>
          {list.length === 0 && <button type="button" onClick={() => add(STARTER_CHANNELS)} disabled={!!busy} style={{ borderColor: COLORS.teal, color: COLORS.teal }} className="rounded-xl border px-4 min-h-[40px] text-sm font-bold">Add the 14 news channels</button>}
        </div>
        {list.length > 0 && (
          <div className="flex flex-col">
            {view.map((c) => {
              const chip = testChip(itemFor(c), testedIds.includes(c.id));
              const it = itemFor(c);
              const lastT = mine.find((t) => t.autoSource && t.autoSource.channelId === c.channelId && !t.autoSource.test);
              const lastAt = lastT ? lastT.createdAt : c.lastVideoAt;
              const lastTitle = lastT ? lastT.title : c.lastVideoTitle;
              return (
                <div key={c.id} style={{ borderColor: COLORS.border }} className="border-t py-2.5 flex items-center gap-3 flex-wrap group" data-testid={`yt-row-${c.id}`}>
                  <Switch size="sm" on={c.on !== false} onChange={(v) => setChannel(c.id, { on: v, ...(v ? { primedAt: null } : {}) })} label={`Watch ${c.name || c.handle}`} />
                  {c.thumb ? <img src={c.thumb} alt="" className="w-8 h-8 rounded-full shrink-0" style={{ opacity: c.on === false ? 0.4 : 1 }} /> : <span style={{ backgroundColor: COLORS.bgElevated }} className="w-8 h-8 rounded-full shrink-0" />}
                  <div className="flex flex-col min-w-0 flex-1" style={{ opacity: c.on === false ? 0.5 : 1 }}>
                    <div className="flex items-center gap-2 min-w-0">
                      <a href={c.channelId ? `https://www.youtube.com/channel/${c.channelId}/videos` : c.input} target="_blank" rel="noreferrer" style={{ color: COLORS.textPrimary }} className="text-sm font-semibold truncate hover:underline">{c.name || (c.handle ? `@${c.handle}` : c.input)}</a>
                      {chip && <span title={it ? (it.error || it.title || it.result) : ""} style={{ color: chip.c, borderColor: `${chip.c}55` }} className="rounded-full border px-2 py-px text-[11px] font-semibold whitespace-nowrap">{chip.t}</span>}
                    </div>
                    <span style={{ color: c.error ? COLORS.danger : COLORS.textMuted }} className="text-xs truncate">
                      {c.error ? c.error : c.on === false ? "Not watched" : lastAt ? `${ago(lastAt)} · ${lastTitle || "last task"}` : c.primedAt ? "No task yet · watching for the next upload" : c.channelId ? "Starts at the next check" : "Found at the next check"}
                    </span>
                  </div>
                  <span title="Tasks this week" style={{ color: COLORS.textMuted }} className="text-xs tabular-nums w-[64px] text-right shrink-0"><b style={{ color: COLORS.textPrimary }}>{weekCount(mine, (t) => t.autoSource && t.autoSource.channelId === c.channelId)}</b> this wk</span>
                  <AssigneeChip value={c.assignToUid} editors={editors} onChange={(v) => setChannel(c.id, { assignToUid: v })} label={`Who gets ${c.name || c.handle}'s tasks`} />
                  {(channels || []).length > 1 && (
                    <select value={c.ourChannelId || ""} onChange={(e) => setChannel(c.id, { ourChannelId: e.target.value })} style={field} className={`${sel} w-[150px]`} aria-label="Our channel">
                      <option value="">Default channel</option>
                      {(channels || []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  )}
                  <button type="button" onClick={() => { setHiddenTest(""); testRun([c.id]); }} disabled={!cfg.apiKey || testPending} title="Make a task from this channel's latest video now"
                    style={{ color: COLORS.violet, borderColor: "rgba(167,139,250,0.35)" }} className="rounded-lg border px-2.5 min-h-[32px] text-xs font-semibold disabled:opacity-40" data-testid={`yt-test-${c.id}`}>Test</button>
                  <button type="button" aria-label={`Stop watching ${c.name || c.handle}`} title="Remove this channel" onClick={() => { if (window.confirm(`Stop watching ${c.name || c.handle || "this channel"}?`)) save({ channels: list.filter((x) => x.id !== c.id) }, "Removed"); }}
                    style={{ color: COLORS.textFaint }} className="w-7 min-h-[32px] text-lg leading-none opacity-40 group-hover:opacity-100 hover:!text-red-400">×</button>
                </div>
              );
            })}
            {!view.length && <p style={{ color: COLORS.textMuted }} className="border-t pt-3 text-[13px]">Nothing here.</p>}
          </div>
        )}
      </section>

      <SetupCard testid="yt-setup" done={setupDone}>
        <Field label="YouTube API key" hint="From Google Cloud: YouTube Data API v3 → Credentials. Restrict it to the YouTube Data API.">
          <div className="flex gap-2 flex-wrap">
            <div className="flex-1 min-w-[240px]"><Secret value={key} onChange={(e) => setKeyDraft(e.target.value.trim())} placeholder="AIza…" testid="yt-key" /></div>
            {keyDraft != null && keyDraft !== (cfg.apiKey || "") && (
              <button type="button" onClick={async () => { await save({ apiKey: keyDraft }, "Key saved"); setKeyDraft(null); }} style={{ backgroundColor: COLORS.teal, color: "#0B0A0D" }} className="rounded-xl px-4 min-h-[44px] text-sm font-bold">Save key</button>
            )}
          </div>
        </Field>
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}>
          <Field label="Put the tasks in" hint="Which of our channels the tasks belong to.">
            <select value={cfg.defaultOurChannelId || ""} onChange={(e) => save({ defaultOurChannelId: e.target.value })} style={field} className={sel} data-testid="yt-our-channel">
              <option value="">Choose a channel</option>
              {(channels || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Send every new task to" hint={cfg.overrideUid ? `Every channel's tasks go to ${nameOf(cfg.overrideUid)}, whatever its row says, until you switch this back.` : "Off: each channel's row decides."}>
            <select value={cfg.overrideUid || ""} onChange={(e) => save({ overrideUid: e.target.value })} style={{ ...field, borderColor: cfg.overrideUid ? COLORS.orange : COLORS.border }} className={sel} data-testid="yt-override">
              <option value="">Each channel's choice</option>
              {editors.map((e) => <option key={e.uid} value={e.uid}>{e.name}</option>)}
            </select>
          </Field>
        </div>
      </SetupCard>
    </>
  );
}
