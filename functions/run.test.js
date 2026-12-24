// The watcher's whole run, with an in-memory Firestore and a fake YouTube.
const Module = require("module");
const store = {}; // path -> data
const docRef = (col, id) => ({
  id, path: `${col}/${id}`,
  get: async () => snapOf(`${col}/${id}`, id),
  set: async (d, o) => { store[`${col}/${id}`] = o && o.merge ? { ...(store[`${col}/${id}`] || {}), ...d } : d; },
});
const snapOf = (path, id) => ({ id, exists: path in store, data: () => store[path], get: (k) => (store[path] || {})[k] });
let autoId = 0;
const fakeDb = {
  collection: (col) => ({
    doc: (id) => docRef(col, id || `auto${++autoId}`),
    where: (f, op, v) => ({ get: async () => { const out = []; Object.entries(store).filter(([p, d]) => p.startsWith(col + "/") && (d[f] ?? null) === v).forEach(([p, d]) => out.push(snapOf(p, p.split("/")[1]))); return { forEach: (fn) => out.forEach(fn) }; } }),
  }),
  batch: () => { const ops = []; return { set: (r, d, o) => ops.push(() => r.set(d, o)), commit: async () => { for (const op of ops) await op(); } }; },
  getAll: async (...refs) => refs.map((r) => snapOf(r.path, r.id)),
  runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d, o) => { r.set(d, o); } }),
};
const origLoad = Module._load;
Module._load = function (req, ...a) {
  if (req === "firebase-admin/app") return { initializeApp: () => {} };
  if (req === "firebase-admin/firestore") return { getFirestore: () => fakeDb };
  return origLoad.call(this, req, ...a);
};
// fake YouTube
let feedVideos = { UCnbc: ["old1", "old2"], UCfox: ["fold1"] };
const vids = {
  new1: { id: "new1", snippet: { title: "Oil birds", liveBroadcastContent: "none", publishedAt: "2026-12-16T16:00:00Z", thumbnails: { maxres: { url: "https://i.ytimg.com/vi/new1/maxresdefault.jpg" } } }, contentDetails: { duration: "PT5M2S" } },
  short1: { id: "short1", snippet: { title: "Short", liveBroadcastContent: "none" }, contentDetails: { duration: "PT40S" } },
  live1: { id: "live1", snippet: { title: "LIVE", liveBroadcastContent: "live" }, contentDetails: { duration: "P0D" }, liveStreamingDetails: {} },
  fox1: { id: "fox1", snippet: { title: "Fox story", liveBroadcastContent: "none" }, contentDetails: { duration: "PT3M" } },
};
global.fetch = async (url, init) => {
  const u = String(url);
  const ok = (body, status = 200) => ({ ok: status < 400, status, text: async () => body, json: async () => JSON.parse(body) });
  if (u.includes("/feeds/videos.xml")) {
    const id = new URL(u).searchParams.get("channel_id");
    return ok(`<feed>${(feedVideos[id] || []).map((v) => `<entry><yt:videoId>${v}</yt:videoId><title>${v}</title><published>2026-12-16T16:00:00+00:00</published></entry>`).join("")}</feed>`);
  }
  if (u.includes("/youtube/v3/channels")) {
    const h = decodeURIComponent((u.match(/forHandle=([^&]+)/) || [])[1] || "");
    const map = { "@NBCNews": { id: "UCnbc", snippet: { title: "NBC News", customUrl: "@nbcnews", thumbnails: {} } }, "@FoxNews": { id: "UCfox", snippet: { title: "Fox News", customUrl: "@foxnews", thumbnails: {} } } };
    return ok(JSON.stringify({ items: map[h] ? [map[h]] : [] }));
  }
  if (u.includes("/youtube/v3/videos")) {
    const ids = decodeURIComponent(u.match(/id=([^&]+)/)[1]).split(",");
    return ok(JSON.stringify({ items: ids.map((i) => vids[i]).filter(Boolean) }));
  }
  if (u.includes("/shorts/")) return { ok: true, status: u.includes("short1") ? 200 : 303 };
  throw new Error("unexpected fetch " + u);
};
const { _run } = require("./index.js");
const assert = (c, m) => { if (!c) { console.error("FAIL", m); process.exitCode = 1; } else console.log("ok  ", m); };
global.__first = (async () => {
  store["meta/youtubeWatch"] = { enabled: true, apiKey: "k", overrideUid: "", defaultOurChannelId: "fp",
    channels: [{ id: "c1", input: "https://www.youtube.com/@NBCNews/videos", assignToUid: "sam", outputType: "voiceover", on: true },
               { id: "c2", input: "https://www.youtube.com/@FoxNews/videos", assignToUid: "", on: true },
               { id: "c3", input: "@doesnotexist", on: true }] };
  store["tasks/x"] = { assignedToUid: "sam", order: 4 };
  let r = await _run();
  const cfg = () => store["meta/youtubeWatch"];
  assert(r.created === 0, "first run creates nothing");
  assert(cfg().channels[0].channelId === "UCnbc" && cfg().channels[0].name === "NBC News" && cfg().channels[0].primedAt, "NBC resolved and primed");
  assert(store["ytSeen/old1"] && store["ytSeen/fold1"], "existing videos remembered");
  assert(cfg().channels[2].error && !cfg().channels[2].channelId, "bad channel gets an error: " + cfg().channels[2].error);
  // new uploads
  feedVideos.UCnbc = ["new1", "short1", "live1", "old1", "old2"];
  feedVideos.UCfox = ["fox1", "fold1"];
  r = await _run();
  const tasks = Object.entries(store).filter(([p, d]) => p.startsWith("tasks/") && d.autoSource).map(([, d]) => d);
  assert(r.created === 2 && tasks.length === 2, "two tasks: the regular NBC and Fox videos");
  const nbc = tasks.find((t) => t.autoSource.videoId === "new1");
  assert(nbc && nbc.assignedToUid === "sam" && nbc.order === 5 && nbc.channelId === "fp" && nbc.sourceThumbnail.includes("maxres"), "NBC task: Samuel, end of his queue, our channel, thumbnail");
  const fox = tasks.find((t) => t.autoSource.videoId === "fox1");
  assert(fox && fox.assignedToUid === null, "Fox task unassigned");
  assert(store["ytSeen/short1"].result === "short", "Short skipped");
  assert(!store["ytSeen/live1"], "live stream left to check again later");
  r = await _run();
  assert(r.created === 0, "nothing created twice");
  // the override
  feedVideos.UCfox = ["fox2", "fox1", "fold1"];
  vids.fox2 = { id: "fox2", snippet: { title: "Fox two", liveBroadcastContent: "none" }, contentDetails: { duration: "PT6M" } };
  store["meta/youtubeWatch"].overrideUid = "joe";
  r = await _run();
  const fox2 = Object.values(store).find((d) => d.autoSource && d.autoSource.videoId === "fox2");
  assert(fox2 && fox2.assignedToUid === "joe", "override sends it to the chosen editor");
  // the live stream finishes: skipped, not a task
  vids.live1 = { id: "live1", snippet: { title: "LIVE", liveBroadcastContent: "none" }, contentDetails: { duration: "PT2H" }, liveStreamingDetails: { actualEndTime: "x" } };
  r = await _run();
  assert(store["ytSeen/live1"].result === "livestream" && r.created === 0, "finished livestream skipped");
  store["meta/youtubeWatch"].enabled = false;
  r = await _run();
  assert(r.skipped === "switched off", "switched off does nothing");
})();

// ---- the test run ----
(async () => {
  await global.__first;
  store["meta/youtubeWatch"].enabled = false;
  // a fresh channel nobody has checked yet, and NBC whose latest regular video is already a task
  feedVideos.UCcbs = ["cbsShort", "cbsNew", "cbsOld"];
  Object.assign(vids, {
    cbsShort: { id: "cbsShort", snippet: { title: "short", liveBroadcastContent: "none" }, contentDetails: { duration: "PT30S" } },
    cbsNew: { id: "cbsNew", snippet: { title: "CBS latest", liveBroadcastContent: "none" }, contentDetails: { duration: "PT4M" } },
    cbsOld: { id: "cbsOld", snippet: { title: "CBS older", liveBroadcastContent: "none" }, contentDetails: { duration: "PT4M" } },
  });
  global.fetch = ((orig) => async (url, init) => (String(url).includes("/shorts/cbsShort") ? { ok: true, status: 200 } : orig(url, init)))(global.fetch);
  store["meta/youtubeWatch"].channels.push({ id: "c4", channelId: "UCcbs", name: "CBS News", on: true });
  store["meta/youtubeWatch"].testRequest = { id: "test1", channelIds: ["c1", "c4"] };
  const r = await _run();
  const res = store["meta/youtubeWatch"].testResult;
  assert(r.skipped === "switched off" && res && res.id === "test1", "test run done while switched off");
  const cbs = res.items.find((i) => i.channel === "CBS News"), nbc = res.items.find((i) => i.channel === "NBC News");
  assert(cbs.result === "task" && cbs.title === "CBS latest", "test run picks the latest regular video, past a Short");
  const t = store[`tasks/${cbs.taskId}`];
  assert(t && t.autoSource.test === true && t.assignedToUid === "joe" && t.description.startsWith("Test run"), "test task marked as a test");
  assert(nbc.result === "already a task", "a video that already has a task isn't made twice");
  assert(store["ytSeen/cbsOld"] && store["meta/youtubeWatch"].channels.find((c) => c.id === "c4").primedAt, "the channel's other videos are counted as already there");
  const r2 = await _run();
  assert(Object.values(store).filter((d) => d.autoSource && d.autoSource.test).length === 1, "the same test isn't run twice");
})();

// ---- the feed refuses (503): the API's uploads playlist stands in, at most every 3 minutes a channel ----
(async () => {
  await new Promise((r) => setTimeout(r, 4000));
  let apiCalls = 0;
  global.fetch = ((orig) => async (url, init) => {
    const u = String(url);
    if (u.includes("/feeds/videos.xml") && u.includes("UCabc")) return { ok: false, status: 503, text: async () => "" };
    if (u.includes("/youtube/v3/playlistItems")) {
      apiCalls += 1;
      assert(u.includes("playlistId=UUabc"), "the API reads the channel's uploads playlist");
      const items = feedVideos.UCabc.map((v, i) => ({ snippet: { title: v, publishedAt: `2026-12-2${4 - i}T10:00:00Z` }, contentDetails: { videoId: v, videoPublishedAt: `2026-12-2${4 - i}T10:00:00Z` } }));
      return { ok: true, status: 200, json: async () => ({ items }), text: async () => "" };
    }
    return orig(url, init);
  })(global.fetch);
  feedVideos.UCabc = ["abcOld"];
  vids.abcNew = { id: "abcNew", snippet: { title: "ABC new", liveBroadcastContent: "none" }, contentDetails: { duration: "PT5M" } };
  const cfg = store["meta/youtubeWatch"];
  cfg.enabled = true; delete cfg.testRequest;
  cfg.channels = [{ id: "c9", channelId: "UCabc", name: "ABC News", on: true }];
  await _run(); // primes through the API
  const c0 = store["meta/youtubeWatch"].channels[0];
  assert(apiCalls === 1 && store["ytSeen/abcOld"] && c0.apiAt && !c0.error, "a refused feed falls back to the API");
  feedVideos.UCabc = ["abcNew", "abcOld"];
  let r = await _run(); // within 3 minutes: no API call, no error shown
  assert(apiCalls === 1 && r.created === 0 && !store["meta/youtubeWatch"].channels[0].error, "the API isn't asked again within 3 minutes, and that's not shown as a failure");
  store["meta/youtubeWatch"].channels[0].apiAt = new Date(Date.now() - 4 * 60 * 1000).toISOString();
  r = await _run();
  assert(apiCalls === 2 && r.created === 1 && Object.values(store).some((d) => d.autoSource && d.autoSource.videoId === "abcNew"), "after 3 minutes the API is read again and the new video becomes a task");
})();
