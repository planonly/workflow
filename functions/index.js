// Firebase functions for the Workflow Controller.
//
// watchYouTube runs every minute: it turns each new regular video on a
// watched YouTube channel into a task (see watch.js for the rules). It is
// switched on, configured and fed its YouTube API key from the app's
// Settings, in meta/youtubeWatch; with that switched off it does nothing.

const functions = require("firebase-functions/v1");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const W = require("./watch");

initializeApp();
const db = getFirestore();

const getJson = async (url) => {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || `YouTube answered ${r.status}`);
  return j;
};

// A Short opens at /shorts/<id>; any other video is redirected to /watch.
async function isShort(videoId) {
  try {
    const r = await fetch(`https://www.youtube.com/shorts/${videoId}`, { method: "HEAD", redirect: "manual" });
    return r.status === 200;
  } catch (e) { return false; }
}

async function resolveChannel(ch, key) {
  const p = W.parseChannelInput(ch.input || ch.handle || ch.channelId);
  if (!p) throw new Error("That doesn't look like a YouTube channel link.");
  const q = p.channelId ? `id=${p.channelId}` : `forHandle=${encodeURIComponent("@" + p.handle)}`;
  const j = await getJson(`${W.API}/channels?part=snippet&${q}&key=${key}`);
  const it = j.items && j.items[0];
  if (!it) throw new Error("YouTube has no channel at that link.");
  return { channelId: it.id, name: it.snippet.title, handle: (it.snippet.customUrl || "").replace(/^@/, "") || p.handle || "", thumb: W.bestThumb(it.snippet.thumbnails), error: "" };
}

async function nextOrder(uid) {
  const q = await db.collection("tasks").where("assignedToUid", "==", uid || null).get();
  let max = 0;
  q.forEach((d) => { const o = d.get("order"); if (typeof o === "number" && o > max) max = o; });
  return max + 1;
}

// A TEST RUN (asked for from Settings): for each chosen channel, the latest
// regular video becomes a task now, marked as a test, whether or not the
// watcher is switched on. A video that already has a task isn't made twice.
async function testRun(cfgRef, cfg) {
  const req = cfg.testRequest;
  const key = encodeURIComponent(cfg.apiKey);
  const now = new Date().toISOString();
  const all = Array.isArray(cfg.channels) ? cfg.channels : [];
  const chosen = all.filter((c) => (Array.isArray(req.channelIds) && req.channelIds.length ? req.channelIds.includes(c.id) : c.on !== false));
  const patch = {};
  const items = [];
  for (const c0 of chosen) {
    let ch = c0;
    const label = () => ch.name || ch.handle || ch.input;
    try {
      if (!ch.channelId) { const r = await resolveChannel(ch, key); patch[ch.id] = { ...(patch[ch.id] || {}), ...r }; ch = { ...ch, ...r }; }
      const fr = await fetch(W.FEED(ch.channelId));
      if (!fr.ok) throw new Error(`YouTube's feed answered ${fr.status}`);
      const entries = W.parseFeed(await fr.text());
      if (!entries.length) { items.push({ channel: label(), result: "no videos" }); continue; }
      const j = await getJson(`${W.API}/videos?part=snippet,contentDetails,liveStreamingDetails&id=${entries.map((e) => e.videoId).join(",")}&key=${key}`);
      const det = {};
      (j.items || []).forEach((v) => { det[v.id] = v; });
      let picked = null;
      for (const e of entries) {
        const d = det[e.videoId];
        if (!d) continue;
        const secs = W.isoSeconds(d.contentDetails && d.contentDetails.duration);
        const short = secs > 0 && secs <= 180 ? await isShort(e.videoId) : false;
        if (W.classify(d, { isShort: short }) === "task") { picked = { video: e, d }; break; }
      }
      if (!picked) { items.push({ channel: label(), result: "no regular video among its latest uploads" }); continue; }
      const seenRef = db.collection("ytSeen").doc(picked.video.videoId);
      const seen = await seenRef.get();
      if (seen.exists && seen.get("result") === "task") { items.push({ channel: label(), title: picked.d.snippet.title, result: "already a task" }); continue; }
      const assignee = cfg.overrideUid || ch.assignToUid || null;
      const taskRef = db.collection("tasks").doc();
      const task = W.taskFor({ video: picked.video, details: picked.d, ch, cfg, order: await nextOrder(assignee), now, newId: taskRef.id });
      task.autoSource.test = true;
      task.autoSource.testRunId = req.id;
      task.description = `Test run: the latest video from ${task.autoSource.channelName} on YouTube.`;
      await db.runTransaction(async (tx) => {
        tx.set(taskRef, task);
        tx.set(seenRef, { channelId: ch.channelId, at: now, result: "task", taskId: taskRef.id, test: true });
      });
      // the channel's other current videos count as already there, so the watcher doesn't then add them
      if (!ch.primedAt) {
        const b = db.batch();
        entries.forEach((e) => { if (e.videoId !== picked.video.videoId) b.set(db.collection("ytSeen").doc(e.videoId), { channelId: ch.channelId, at: now, result: "already there" }, { merge: true }); });
        await b.commit();
        patch[ch.id] = { ...(patch[ch.id] || {}), primedAt: now };
      }
      items.push({ channel: label(), title: task.title, result: "task", taskId: taskRef.id });
    } catch (e) {
      items.push({ channel: label(), result: "error", error: String(e.message || e).slice(0, 200) });
    }
  }
  await db.runTransaction(async (tx) => {
    const s = await tx.get(cfgRef);
    const cur = (s.exists && s.data()) || {};
    const channels = (cur.channels || []).map((c) => (patch[c.id] ? { ...c, ...patch[c.id] } : c));
    tx.set(cfgRef, { channels, testResult: { id: req.id, at: now, items } }, { merge: true });
  });
  return items;
}

async function run() {
  const cfgRef = db.collection("meta").doc("youtubeWatch");
  let snap = await cfgRef.get();
  if (!snap.exists) return { skipped: "not set up" };
  let cfg = snap.data() || {};
  // a test run waiting to be done goes first, whether the watcher is on or off
  if (cfg.apiKey && cfg.testRequest && cfg.testRequest.id && (!cfg.testResult || cfg.testResult.id !== cfg.testRequest.id)) {
    await testRun(cfgRef, cfg);
    snap = await cfgRef.get();
    cfg = snap.data() || {};
  }
  if (!cfg.enabled) return { skipped: "switched off" };
  if (!cfg.apiKey) return { skipped: "no API key" };
  const key = encodeURIComponent(cfg.apiKey);
  const now = new Date().toISOString();
  const patch = {}; // channel id -> fields to update
  const put = (id, f) => { patch[id] = { ...(patch[id] || {}), ...f }; };

  // 1. channels added by link get their YouTube id, name and picture
  const channels = Array.isArray(cfg.channels) ? cfg.channels : [];
  for (const ch of channels) {
    if (ch.on === false || ch.channelId) continue;
    try { put(ch.id, await resolveChannel(ch, key)); } catch (e) { put(ch.id, { error: e.message }); }
  }
  const active = channels.map((c) => ({ ...c, ...(patch[c.id] || {}) })).filter((c) => c.on !== false && c.channelId);

  // 2. every feed, at once
  const feeds = await Promise.all(active.map(async (ch) => {
    try {
      const r = await fetch(W.FEED(ch.channelId));
      if (!r.ok) throw new Error(`YouTube's feed answered ${r.status}`);
      return { ch, entries: W.parseFeed(await r.text()) };
    } catch (e) { return { ch, error: e.message }; }
  }));

  // 3. what's new: not seen before. A channel's first look only remembers
  // what's already there, so adding a channel never floods Tasks.
  const candidates = [];
  for (const f of feeds) {
    if (f.error) { put(f.ch.id, { error: f.error, lastCheckedAt: now }); continue; }
    put(f.ch.id, { lastCheckedAt: now, error: "" });
    if (!f.ch.primedAt) {
      const b = db.batch();
      f.entries.forEach((e) => b.set(db.collection("ytSeen").doc(e.videoId), { channelId: f.ch.channelId, at: now, result: "already there" }, { merge: true }));
      await b.commit();
      put(f.ch.id, { primedAt: now });
      continue;
    }
    if (!f.entries.length) continue;
    const refs = f.entries.map((e) => db.collection("ytSeen").doc(e.videoId));
    const seen = await db.getAll(...refs);
    f.entries.forEach((e, i) => { if (!seen[i].exists) candidates.push({ video: e, ch: f.ch }); });
  }
  if (!candidates.length) { await savePatch(cfgRef, patch, now); return { created: 0 }; }

  // 4. their details, fifty at a time
  const details = {};
  for (let i = 0; i < candidates.length; i += 50) {
    const ids = candidates.slice(i, i + 50).map((c) => c.video.videoId).join(",");
    const j = await getJson(`${W.API}/videos?part=snippet,contentDetails,liveStreamingDetails&id=${ids}&key=${key}`);
    (j.items || []).forEach((v) => { details[v.id] = v; });
  }

  // 5. a task for each regular video
  let created = 0;
  for (const c of candidates) {
    const id = c.video.videoId;
    const d = details[id];
    const seenRef = db.collection("ytSeen").doc(id);
    if (!d) { await seenRef.set({ channelId: c.ch.channelId, at: now, result: "not available" }); continue; }
    const secs = W.isoSeconds(d.contentDetails && d.contentDetails.duration);
    const short = secs > 0 && secs <= 180 ? await isShort(id) : false;
    const what = W.classify(d, { isShort: short });
    if (what === "wait") continue;
    if (what === "skip") { await seenRef.set({ channelId: c.ch.channelId, at: now, result: short ? "short" : "livestream" }); continue; }
    const assignee = cfg.overrideUid || c.ch.assignToUid || null;
    const order = await nextOrder(assignee);
    const taskRef = db.collection("tasks").doc();
    const task = W.taskFor({ video: c.video, details: d, ch: c.ch, cfg, order, now, newId: taskRef.id });
    const made = await db.runTransaction(async (tx) => {
      const s = await tx.get(seenRef);
      if (s.exists) return false;
      tx.set(taskRef, task);
      tx.set(seenRef, { channelId: c.ch.channelId, at: now, result: "task", taskId: taskRef.id });
      return true;
    });
    if (made) { created += 1; put(c.ch.id, { lastVideoAt: task.autoSource.publishedAt, lastVideoTitle: task.title }); }
  }
  await savePatch(cfgRef, patch, now);
  return { created };
}

// Channel updates merged into whatever Settings holds now, so an edit made
// while this ran is never overwritten.
async function savePatch(cfgRef, patch, now) {
  await db.runTransaction(async (tx) => {
    const s = await tx.get(cfgRef);
    const cur = (s.exists && s.data()) || {};
    const channels = (cur.channels || []).map((c) => (patch[c.id] ? { ...c, ...patch[c.id] } : c));
    tx.set(cfgRef, { channels, lastRunAt: now, lastRunError: "" }, { merge: true });
  });
}

exports.watchYouTube = functions
  .runWith({ timeoutSeconds: 55, memory: "256MB" })
  .pubsub.schedule("every 1 minutes")
  .onRun(async () => {
    try {
      const r = await run();
      if (r && r.created) functions.logger.info(`Created ${r.created} task(s)`);
    } catch (e) {
      functions.logger.error(e);
      await db.collection("meta").doc("youtubeWatch").set({ lastRunAt: new Date().toISOString(), lastRunError: String(e.message || e).slice(0, 300) }, { merge: true }).catch(() => {});
    }
    return null;
  });

exports._run = run; // for tests

// ---- the news ticker (see news.js) ----
const N = require("./news");
async function refreshTicker() {
  const ref = db.collection("meta").doc("newsTicker");
  const r = await fetch(N.FEED, { headers: { "User-Agent": "Mozilla/5.0 (compatible; FoundingPressTicker/1.0)" } });
  if (!r.ok) throw new Error(`Google News answered ${r.status}`);
  const headlines = N.parseNews(await r.text()).slice(0, 12);
  if (!headlines.length) throw new Error("no headlines in the feed");
  await ref.set({ headlines, updatedAt: new Date().toISOString(), error: "" });
  return headlines.length;
}
exports.newsTicker = functions
  .runWith({ timeoutSeconds: 30, memory: "256MB" })
  .pubsub.schedule("every 10 minutes")
  .onRun(async () => {
    try { await refreshTicker(); } catch (e) {
      functions.logger.error(e);
      await db.collection("meta").doc("newsTicker").set({ error: String(e.message || e).slice(0, 300) }, { merge: true }).catch(() => {});
    }
    return null;
  });
exports._refreshTicker = refreshTicker;
