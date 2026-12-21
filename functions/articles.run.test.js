// The article watcher's whole run, with an in-memory Firestore and fake news sites.
const Module = require("module");
const store = {};
const snapOf = (path, id) => ({ id, exists: path in store, data: () => store[path], get: (k) => (store[path] || {})[k] });
const docRef = (col, id) => ({
  id, path: `${col}/${id}`,
  get: async () => snapOf(`${col}/${id}`, id),
  set: async (d, o) => { store[`${col}/${id}`] = o && o.merge ? { ...(store[`${col}/${id}`] || {}), ...d } : d; },
});
let autoId = 0;
const ops = { "==": (a, b) => a === b, ">=": (a, b) => a >= b };
const fakeDb = {
  collection: (col) => ({
    doc: (id) => docRef(col, id || `auto${++autoId}`),
    where: (f, op, v) => ({ get: async () => { const out = Object.entries(store).filter(([p, d]) => p.startsWith(col + "/") && ops[op](d[f] ?? null, v)).map(([p]) => snapOf(p, p.split("/")[1])); return { forEach: (fn) => out.forEach(fn) }; } }),
  }),
  batch: () => { const q = []; return { set: (r, d, o) => q.push(() => r.set(d, o)), commit: async () => { for (const op of q) await op(); } }; },
  getAll: async (...refs) => refs.map((r) => snapOf(r.path, r.id)),
  runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d, o) => { r.set(d, o); } }),
};
const origLoad = Module._load;
Module._load = function (req, ...a) {
  if (req === "firebase-admin/app") return { initializeApp: () => {} };
  if (req === "firebase-admin/firestore") return { getFirestore: () => fakeDb };
  return origLoad.call(this, req, ...a);
};
const NOW = Date.now();
const iso = (minAgo) => new Date(NOW - minAgo * 60000).toUTCString();
let feeds = {
  "https://fox.test/feed": [{ t: "Old Fox story about the budget fight", u: "https://fox.test/old", m: 30 }],
  "https://ap.test/feed": [{ t: "Old AP story about the weather", u: "https://ap.test/old", m: 30 }],
  "https://wsj.test/opinion": [{ t: "Old opinion piece", u: "https://wsj.test/old", m: 30 }],
};
const long = "A paragraph of the article that is long enough to count as real text here. ".repeat(8);
const pages = { "https://ap.test/senate": `<article><p>${long}</p><p>${long}</p></article><meta property="og:image" content="https://ap.test/p.jpg">`, "https://ap.test/blocked": null };
const rssOf = (list) => `<rss><channel>${list.map((i) => `<item><title>${i.t}</title><link>${i.u}</link><pubDate>${iso(i.m)}</pubDate>${i.full ? `<content:encoded><![CDATA[<p>${long}</p>]]></content:encoded>` : ""}</item>`).join("")}</channel></rss>`;
global.fetch = async (url) => {
  const u = String(url);
  const ok = (body, status = 200) => ({ ok: status < 400, status, text: async () => body });
  if (feeds[u]) return ok(rssOf(feeds[u]));
  if (u === "https://broken.test/feed") return ok("", 500);
  if (u in pages) return pages[u] ? ok(pages[u]) : ok("denied", 403);
  throw new Error("unexpected fetch " + u);
};
const { _runArticles } = require("./index.js");
const assert = (c, m) => { if (!c) { console.error("FAIL", m); process.exitCode = 1; } else console.log("ok  ", m); };
const tasks = () => Object.entries(store).filter(([p]) => p.startsWith("tasks/")).map(([p, d]) => ({ id: p.split("/")[1], ...d })).filter((t) => t.assignedByUid === "article-watcher");
(async () => {
  store["meta/articleWatch"] = { enabled: true, overrideUid: "", defaultOurChannelId: "fp", providers: [
    { id: "fox", name: "Fox News", text: "feed", on: true, assignToUid: "sam", feeds: [{ label: "Latest", url: "https://fox.test/feed", on: true }] },
    { id: "ap", name: "AP", text: "page", on: true, feeds: [{ label: "Top", url: "https://ap.test/feed", on: true }] },
    { id: "wsj", name: "Wall Street Journal", text: "none", paywalled: true, on: true, feeds: [{ label: "Opinion", url: "https://wsj.test/opinion", on: true, opinion: true }, { label: "U.S.", url: "https://wsj.test/us", on: false }] },
    { id: "bad", name: "Broken", text: "page", on: true, feeds: [{ label: "All", url: "https://broken.test/feed", on: true }] },
    { id: "off", name: "Off", text: "page", on: false, feeds: [{ label: "All", url: "https://off.test/feed", on: true }] },
  ] };
  // first look: what's there is remembered, nothing is made
  let r = await _runArticles();
  assert(r.created === 0 && tasks().length === 0, "first look makes no tasks");
  const cfg1 = store["meta/articleWatch"];
  assert(cfg1.providers.find((p) => p.id === "fox").feeds[0].primedAt, "feed primed");
  assert(/Broken|500/.test(cfg1.providers.find((p) => p.id === "bad").error), "broken feed's error shown on its provider");

  // new articles arrive
  feeds["https://fox.test/feed"].unshift({ t: "Senate passes $900 billion defense bill, sending it to Trump", u: "https://fox.test/senate?utm_source=rss", m: 5, full: true });
  feeds["https://ap.test/feed"].unshift({ t: "Senate passes defense bill worth $900 billion, sends it to Trump's desk", u: "https://ap.test/senate", m: 3 });
  feeds["https://ap.test/feed"].unshift({ t: "Storm warnings issued across the Midwest and Plains", u: "https://ap.test/blocked", m: 2 });
  feeds["https://ap.test/feed"].push({ t: "A story from three days ago", u: "https://ap.test/ancient", m: 3 * 24 * 60 });
  feeds["https://wsj.test/opinion"].unshift({ t: "The case against the defense bill's earmarks", u: "https://wsj.test/op1", m: 1 });
  r = await _runArticles();
  const ts = tasks();
  assert(r.created === 3 && ts.length === 3, `three tasks made (made ${ts.length})`);
  const senate = ts.find((t) => /Senate passes \$900/.test(t.title));
  assert(senate && senate.outputType === "voiceover" && senate.sourceKind === "article" && senate.assignedToUid === "sam" && senate.channelId === "fp", "Explainer Desk task, assigned, in our channel");
  assert(senate.links.length === 2 && senate.links[1].url === "https://ap.test/senate", "AP's version of the same story joins the Fox task");
  assert(store[`transcripts/task-${senate.id}`] && /^=== SOURCE A · Fox News · /.test(store[`transcripts/task-${senate.id}`].transcript), "Fox's full text stored for Clip Studio");
  assert(senate.sources && senate.sources[0].outlet === "Fox News", "task lists its source");
  const storm = ts.find((t) => /Storm/.test(t.title));
  assert(storm && !storm.autoSource.hasText && !store[`transcripts/task-${storm.id}`] && /couldn't be read \(the page answered 403\)/.test(storm.description) && storm.autoSource.textError === "the page answered 403", "unreadable page: link only, editor told");
  const op = ts.find((t) => /earmarks/.test(t.title));
  assert(op && op.autoSource.opinion && /paywall/.test(op.description), "paywalled opinion: headline and link, marked opinion");
  assert(store[`artSeen/${require("./articles").seenId("https://ap.test/ancient")}`].result === "too old", "old article skipped");
  assert(!ts.some((t) => /Off/.test(t.autoSource.channelName)), "switched-off provider ignored");

  // nothing new: nothing made, and nothing twice
  r = await _runArticles();
  assert(r.created === 0 && tasks().length === 3, "no repeats");

  // a test run: newest article of a chosen provider, labelled
  store["meta/articleWatch"].enabled = false;
  store["meta/articleWatch"].testRequest = { id: "T1", providerIds: ["wsj"] };
  feeds["https://wsj.test/opinion"].unshift({ t: "A newer opinion piece on tariffs", u: "https://wsj.test/op2", m: 0 });
  r = await _runArticles();
  const res = store["meta/articleWatch"].testResult;
  assert(r.skipped === "switched off" && res.id === "T1" && res.items[0].result === "task", "test run made a task while switched off");
  assert(tasks().some((t) => t.autoSource.test && /tariffs/.test(t.title)), "test task labelled");
})();
