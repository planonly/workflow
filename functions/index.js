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

// A channel's latest uploads. The free RSS feed first (no quota); it often refuses Google's own servers
// (503), so it's tried twice, then YouTube's API reads the channel's uploads playlist instead (1 unit of the
// 10,000-a-day quota). allowApi false: feed only (the every-minute run limits how often it falls back).
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function latestUploads(ch, key, { allowApi = true } = {}) {
  let feedErr = "";
  for (let k = 0; k < 2; k += 1) {
    try {
      const r = await fetch(W.FEED(ch.channelId));
      if (r.ok) return { entries: W.parseFeed(await r.text()), via: "feed" };
      feedErr = `YouTube's feed answered ${r.status}`;
    } catch (e) { feedErr = `YouTube's feed couldn't be reached`; }
    if (k === 0) await wait(700 + Math.random() * 600);
  }
  if (!allowApi || !key) throw new Error(feedErr);
  const uploads = "UU" + String(ch.channelId).slice(2);
  const j = await getJson(`${W.API}/playlistItems?part=snippet,contentDetails&maxResults=15&playlistId=${uploads}&key=${key}`);
  const entries = (j.items || []).map((it) => {
    const id = it.contentDetails && it.contentDetails.videoId;
    return id ? { videoId: id, title: (it.snippet && it.snippet.title) || "", published: (it.contentDetails && it.contentDetails.videoPublishedAt) || (it.snippet && it.snippet.publishedAt) || "", link: `https://www.youtube.com/watch?v=${id}` } : null;
  }).filter(Boolean).sort((a, b) => String(b.published).localeCompare(String(a.published)));
  return { entries, via: "api" };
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
      const { entries } = await latestUploads(ch, key);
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

  // 2. every channel's latest uploads, a few at a time. When the feed refuses, the API stands in, at most
  // once every 3 minutes a channel (about 7,000 of the 10,000 daily quota units if every feed kept failing)
  const API_EVERY = 3 * 60 * 1000;
  const feeds = [];
  for (let i = 0; i < active.length; i += 4) {
    feeds.push(...await Promise.all(active.slice(i, i + 4).map(async (ch) => {
      const allowApi = !ch.apiAt || Date.now() - Date.parse(ch.apiAt) >= API_EVERY;
      try {
        const r = await latestUploads(ch, key, { allowApi });
        if (r.via === "api") put(ch.id, { apiAt: now });
        return { ch, entries: r.entries, via: r.via };
      } catch (e) { return { ch, error: e.message, waiting: !allowApi }; }
    })));
  }

  // 3. what's new: not seen before. A channel's first look only remembers
  // what's already there, so adding a channel never floods Tasks.
  const candidates = [];
  for (const f of feeds) {
    // a refused feed while the API's turn hasn't come round isn't a failure: the next run reads it
    if (f.error && f.waiting) continue;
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

// ---- the article watcher (see articles.js) ----
// Every five minutes each news provider switched on in Settings → Watch news
// sites is read; each new article becomes an Explainer Desk task.
const A = require("./articles");
const UA = "Mozilla/5.0 (compatible; FoundingPressWatcher/1.0; +https://planonly.github.io/workflow/)";
const MAX_PER_RUN = 30;          // the rest wait for the next run
const MAX_AGE_MS = 48 * 3600e3;  // older articles are never made into tasks
const STORY_WINDOW_MS = 12 * 3600e3;

async function getText(url, ms = 10000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/rss+xml,application/xml;q=0.9,*/*;q=0.8" }, redirect: "follow", signal: ac.signal });
    if (!r.ok) throw new Error(`answered ${r.status}`);
    return await r.text();
  } catch (e) {
    throw new Error(e && e.name === "AbortError" ? "took too long to answer" : String((e && e.message) || e));
  } finally { clearTimeout(t); }
}

const isGoogle = (u) => /news\.google\.com\//.test(u);
async function readFeed(feed) {
  const items = A.parseFeed(await getText(feed.url, 12000));
  if (isGoogle(feed.url)) items.forEach((i) => { const s = A.splitSource(i.title); i.title = s.title; });
  return items;
}

// The article's text and picture, by the provider's kind: straight from the
// feed, from its free page, or none (paywalled, or a site that turns readers away).
async function articleBody(prov, item) {
  if (prov.text === "feed" && item.contentText && item.contentText.length >= 400) return { text: item.contentText.slice(0, 40000), image: item.image };
  if (prov.text === "page" || prov.text === "feed") {
    let html;
    try { html = await getText(item.link); } catch (e) { return { text: "", image: item.image, why: `the page ${e.message}` }; }
    const x = A.extractArticle(html);
    return { text: x.text, image: item.image || x.image, why: x.text ? "" : "no article text found on its page" };
  }
  return { text: "", image: item.image, why: prov.paywalled ? "" : "this site's pages aren't read" };
}

const activeFeeds = (p) => (p.on === false ? [] : (p.feeds || []).filter((f) => f.on));

// One new article -> a task (or its link added to the task of the same story)
async function makeArticleTask({ c, cfg, now, stories, test }) {
  const { prov, feed, item } = c;
  const key = A.seenId(item.link);
  const seenRef = db.collection("artSeen").doc(key);
  if (!test) {
    const same = stories.find((s) => A.sameStory(s.title, item.title));
    if (same) {
      const taskRef = db.collection("tasks").doc(same.taskId);
      await db.runTransaction(async (tx) => {
        const s = await tx.get(seenRef);
        if (s.exists) return;
        const t = await tx.get(taskRef);
        if (t.exists) {
          const links = Array.isArray(t.get("links")) ? t.get("links") : [];
          if (!links.some((l) => l && l.url === item.link)) tx.set(taskRef, { links: [...links, { label: `${prov.name}${feed.opinion ? " (opinion)" : ""}`, url: item.link }] }, { merge: true });
        }
        tx.set(seenRef, { providerId: prov.id, at: now, result: "same story", taskId: same.taskId });
      });
      return { result: "same story", taskId: same.taskId };
    }
  }
  const body = await articleBody(prov, item);
  const assignee = cfg.overrideUid || prov.assignToUid || null;
  const taskRef = db.collection("tasks").doc();
  const task = A.taskFor({ item, prov, feed, cfg, order: await nextOrder(assignee), now, newId: taskRef.id, text: body.text, image: body.image, why: body.why });
  if (test) { task.autoSource.test = true; task.autoSource.testRunId = test; task.description = `Test run: ${task.description}`; }
  const made = await db.runTransaction(async (tx) => {
    const s = await tx.get(seenRef);
    if (s.exists && (!test || s.get("result") === "task")) return false;
    tx.set(taskRef, task);
    tx.set(seenRef, { providerId: prov.id, at: now, result: "task", taskId: taskRef.id, ...(test ? { test: true } : {}) });
    tx.set(db.collection("artStories").doc(taskRef.id), { title: item.title, taskId: taskRef.id, providerId: prov.id, at: now });
    return true;
  });
  if (!made) return { result: "already a task" };
  if (body.text) {
    await db.collection("transcripts").doc(`task-${taskRef.id}`).set({
      transcript: A.composeSource({ outlet: prov.name, name: item.title, link: item.link, text: body.text }), taskId: taskRef.id,
    });
  }
  stories.push({ title: item.title, taskId: taskRef.id });
  return { result: "task", taskId: taskRef.id, title: task.title, hasText: !!body.text, why: body.why || "" };
}

// Providers' changes merged into whatever Settings holds now
async function saveProviders(ref, patch, extra) {
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const cur = (s.exists && s.data()) || {};
    const providers = (cur.providers || []).map((p) => {
      const d = patch[p.id];
      if (!d) return p;
      const { feedsPrimed, ...rest } = d;
      const feeds = feedsPrimed ? (p.feeds || []).map((f) => (feedsPrimed[f.url] ? { ...f, primedAt: feedsPrimed[f.url] } : f)) : p.feeds;
      return { ...p, ...rest, feeds };
    });
    tx.set(ref, { providers, ...extra }, { merge: true });
  });
}

async function recentStories(now) {
  const cutoff = new Date(Date.parse(now) - STORY_WINDOW_MS).toISOString();
  const q = await db.collection("artStories").where("at", ">=", cutoff).get();
  const out = [];
  q.forEach((d) => out.push({ title: d.get("title"), taskId: d.get("taskId") }));
  return out;
}

// A TEST RUN from Settings: for each chosen provider, its newest article
// becomes a task now, labelled "Test run", whether the watcher is on or off.
async function articleTestRun(ref, cfg) {
  const req = cfg.testRequest;
  const now = new Date().toISOString();
  const all = Array.isArray(cfg.providers) ? cfg.providers : [];
  const chosen = all.filter((p) => (Array.isArray(req.providerIds) && req.providerIds.length ? req.providerIds.includes(p.id) : activeFeeds(p).length));
  const items = [];
  const patch = {};
  for (const prov of chosen) {
    const feeds = activeFeeds(prov).length ? activeFeeds(prov) : (prov.feeds || []);
    let picked = null;
    const problems = [];
    for (const feed of feeds) {
      try {
        const list = await readFeed(feed);
        if (!picked && list.length) picked = { prov, feed, item: list[0] };
        // a provider's other current articles count as already there, so switching it on doesn't flood Tasks
        if (!feed.primedAt) {
          const b = db.batch();
          list.forEach((i) => b.set(db.collection("artSeen").doc(A.seenId(i.link)), { providerId: prov.id, at: now, result: "already there" }, { merge: true }));
          await b.commit();
          patch[prov.id] = { ...(patch[prov.id] || {}), feedsPrimed: { ...((patch[prov.id] || {}).feedsPrimed || {}), [feed.url]: now } };
        }
      } catch (e) { problems.push(`${feed.label}: ${e.message}`); }
    }
    if (!picked) { items.push({ provider: prov.name, result: "error", error: problems.join("; ") || "no articles in its feeds" }); continue; }
    try {
      const r = await makeArticleTask({ c: picked, cfg, now, stories: [], test: req.id });
      items.push({ provider: prov.name, title: picked.item.title, result: r.result, taskId: r.taskId, hasText: r.hasText, why: r.why || "", problems: problems.join("; ") });
    } catch (e) { items.push({ provider: prov.name, result: "error", error: String(e.message || e).slice(0, 200) }); }
  }
  await saveProviders(ref, patch, { testResult: { id: req.id, at: now, items } });
  return items;
}

async function runArticles() {
  const ref = db.collection("meta").doc("articleWatch");
  let snap = await ref.get();
  if (!snap.exists) return { skipped: "not set up" };
  let cfg = snap.data() || {};
  if (cfg.testRequest && cfg.testRequest.id && (!cfg.testResult || cfg.testResult.id !== cfg.testRequest.id)) {
    await articleTestRun(ref, cfg);
    snap = await ref.get();
    cfg = snap.data() || {};
  }
  if (!cfg.enabled) return { skipped: "switched off" };
  const now = new Date().toISOString();
  const patch = {};
  const put = (id, f) => { patch[id] = { ...(patch[id] || {}), ...f, ...(f.feedsPrimed ? { feedsPrimed: { ...((patch[id] || {}).feedsPrimed || {}), ...f.feedsPrimed } } : {}) }; };
  const providers = (Array.isArray(cfg.providers) ? cfg.providers : []).filter((p) => activeFeeds(p).length);

  // 1. every switched-on feed, at once
  const reads = await Promise.all(providers.flatMap((prov) => activeFeeds(prov).map(async (feed) => {
    try { return { prov, feed, items: await readFeed(feed) }; } catch (e) { return { prov, feed, error: e.message }; }
  })));

  // 2. what's new: not seen before. A feed's first look only remembers what's
  // already there, so switching a provider on never floods Tasks.
  const errors = {};
  const byKey = new Map();
  for (const r of reads) {
    if (r.error) { (errors[r.prov.id] = errors[r.prov.id] || []).push(`${r.feed.label}: ${r.error}`); continue; }
    if (!r.feed.primedAt) {
      const b = db.batch();
      r.items.forEach((i) => b.set(db.collection("artSeen").doc(A.seenId(i.link)), { providerId: r.prov.id, at: now, result: "already there" }, { merge: true }));
      await b.commit();
      put(r.prov.id, { feedsPrimed: { [r.feed.url]: now } });
      continue;
    }
    for (const item of r.items) {
      const k = A.seenId(item.link);
      if (!byKey.has(k)) byKey.set(k, { prov: r.prov, feed: r.feed, item, key: k });
    }
  }
  providers.forEach((p) => put(p.id, { lastCheckedAt: now, error: (errors[p.id] || []).join("; ").slice(0, 300) }));
  let fresh = [...byKey.values()];
  if (fresh.length) {
    const seen = [];
    for (let i = 0; i < fresh.length; i += 100) seen.push(...(await db.getAll(...fresh.slice(i, i + 100).map((c) => db.collection("artSeen").doc(c.key)))));
    fresh = fresh.filter((c, i) => !seen[i].exists);
  }
  // too old to be news: remembered, never made into a task
  const old = fresh.filter((c) => Date.parse(c.item.published) < Date.parse(now) - MAX_AGE_MS);
  if (old.length) { const b = db.batch(); old.forEach((c) => b.set(db.collection("artSeen").doc(c.key), { providerId: c.prov.id, at: now, result: "too old" })); await b.commit(); }
  fresh = fresh.filter((c) => !old.includes(c))
    .sort((a, b) => (Date.parse(a.item.published) || 0) - (Date.parse(b.item.published) || 0))
    .slice(0, MAX_PER_RUN);
  if (!fresh.length) { await saveProviders(ref, patch, { lastRunAt: now, lastRunError: "" }); return { created: 0 }; }

  // 3. a task for each, oldest first; the same story from a second provider joins the first task
  const stories = await recentStories(now);
  let created = 0;
  for (const c of fresh) {
    try {
      const r = await makeArticleTask({ c, cfg, now, stories });
      if (r.result === "task") { created += 1; put(c.prov.id, { lastItemAt: now, lastItemTitle: c.item.title }); }
    } catch (e) { functions.logger.warn(`article ${c.item.link}: ${e.message}`); }
  }
  await saveProviders(ref, patch, { lastRunAt: now, lastRunError: "" });
  return { created };
}

exports.watchArticles = functions
  .runWith({ timeoutSeconds: 240, memory: "512MB" })
  .pubsub.schedule("every 5 minutes")
  .onRun(async () => {
    try {
      const r = await runArticles();
      if (r && r.created) functions.logger.info(`Created ${r.created} article task(s)`);
    } catch (e) {
      functions.logger.error(e);
      await db.collection("meta").doc("articleWatch").set({ lastRunAt: new Date().toISOString(), lastRunError: String(e.message || e).slice(0, 300) }, { merge: true }).catch(() => {});
    }
    return null;
  });
exports._runArticles = runArticles;

// ---- Find photos (see photos.js) ----
// The app calls this for a shot's photo. Only people with a profile in the app. The Serper key comes from Settings (meta/aiConfig).
const P = require("./photos");
async function photos(data, context) {
  const no = (code, msg) => new functions.https.HttpsError(code, msg);
  if (!context || !context.auth) throw no("unauthenticated", "Sign in first.");
  if (!(await db.collection("profiles").doc(context.auth.uid).get()).exists) throw no("permission-denied", "Your account isn't on the team yet.");
  const d = data || {};
  try {
    if (d.op === "get") return await P.grab({ image: String(d.image || ""), page: String(d.page || "") });
    const cfg = await db.collection("meta").doc("aiConfig").get(), key = cfg.exists ? cfg.get("serperKey") : "";
    if (!key) throw new Error("No photo search key yet. An admin adds it in Profile → Clip Studio.");
    return { results: await P.search(d, key) };
  } catch (e) { throw no("failed-precondition", String((e && e.message) || "That didn't work.").slice(0, 300)); }
}
exports.photos = functions.runWith({ timeoutSeconds: 60, memory: "256MB", maxInstances: 5 }).https.onCall(photos);
exports._photos = photos;
