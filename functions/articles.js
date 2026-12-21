// The article watcher: every few minutes the news providers switched on in
// Settings → Watch news sites are read; each new article becomes an Explainer
// Desk task ("Source: an article"), with its headline, link, picture and, when
// the page is free to read, the article's text attached so Clip Studio loads it.
//
// Configured in Firestore, in meta/articleWatch:
//   { enabled, overrideUid, defaultOurChannelId,
//     providers: [{ id, name, group, text, paywalled, note, on, assignToUid, ourChannelId,
//                   feeds: [{ label, url, on, opinion }],
//                   primedAt, lastItemAt, lastItemTitle, lastCheckedAt, error }],
//     testRequest, testResult, lastRunAt, lastRunError }
// Articles already handled are remembered in artSeen/{hash of the link}.
// Stories made into tasks are kept in artStories, so the same story from a
// second provider adds its link to the first task instead of making another.

const crypto = require("crypto");
const CATALOG = require("./providers.json");

// ---- text helpers ----
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", mdash: "—", ndash: "–", hellip: "…" };
const decode = (t) => String(t || "")
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => (ENT[n.toLowerCase()] != null ? ENT[n.toLowerCase()] : m));

// HTML to plain paragraphs
function htmlToText(html) {
  const s = String(html || "")
    .replace(/<(script|style|noscript|figure|figcaption|aside|iframe|svg|form|button)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ");
  return decode(s).split(/\n/).map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// "Senate passes bill - Reuters" -> { title, source }
function splitSource(raw) {
  const t = decode(raw).replace(/\s+/g, " ").trim();
  const m = t.match(/^(.*\S)\s+[-–—|]\s+([^-–—|]{2,60})$/);
  return m ? { title: m[1].trim(), source: m[2].trim() } : { title: t, source: "" };
}

// ---- feeds (RSS 2.0 and Atom) ----
function parseFeed(xml) {
  const src = String(xml || "");
  const out = [];
  const re = /<(item|entry)[\s>]([\s\S]*?)<\/\1>/g;
  let m;
  while ((m = re.exec(src))) {
    const e = m[2];
    const tag = (name) => { const x = e.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, "i")); return x ? x[1].trim() : ""; };
    const attr = (name, a) => { const x = e.match(new RegExp(`<${name}\\s[^>]*${a}=["']([^"']+)["']`, "i")); return x ? decode(x[1]) : ""; };
    let link = decode(tag("link")).trim();
    if (!/^https?:/.test(link)) link = attr("link[^>]*rel=[\"']alternate[\"']", "href") || attr("link", "href") || "";
    if (!/^https?:/.test(link)) { const g = decode(tag("guid")); if (/^https?:/.test(g)) link = g; }
    if (!link) continue;
    const content = tag("content:encoded") || (/<content[\s>]/i.test(e) ? tag("content") : "");
    const summary = tag("description") || tag("summary");
    const image = attr("media:content", "url") || attr("media:thumbnail", "url") || attr("enclosure[^>]*type=[\"']image", "url") || attr("enclosure", "url")
      || (decode(content || summary).match(/<img[^>]+src=["']([^"']+)["']/i) || [])[1] || "";
    out.push({
      title: htmlToText(decode(tag("title"))),
      link,
      published: decode(tag("pubDate") || tag("published") || tag("updated") || tag("dc:date")),
      summary: htmlToText(decode(summary)).slice(0, 600),
      contentText: content ? htmlToText(decode(content)) : "",
      image: /^https?:/.test(image) ? image : "",
      author: htmlToText(decode(tag("dc:creator") || tag("author"))).replace(/\s+/g, " ").slice(0, 80),
      source: decode(tag("source")),
    });
  }
  return out;
}

// One key per article, whichever feed it came from
function normLink(u) {
  try {
    const x = new URL(u);
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "cmpid", "taid", "ref", "intcmp", "ito", "dicbo"].forEach((k) => x.searchParams.delete(k));
    x.hash = "";
    return `${x.host.replace(/^www\./, "")}${x.pathname.replace(/\/$/, "")}${x.search}`.toLowerCase();
  } catch (e) { return String(u || "").toLowerCase(); }
}
const seenId = (u) => crypto.createHash("sha1").update(normLink(u)).digest("hex").slice(0, 28);

// ---- the same story from two providers ----
const STOP = new Set("a an the and or but of to in on at for with by from as is are was were be been it its this that after over into about says say said new how why what who will would could may might up out than then not no more most amid us u.s".split(" "));
const words = (t) => String(t || "").toLowerCase().replace(/[’']s\b/g, "").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
// Two headlines are the same story when most of their key words match.
function sameStory(a, b) {
  const A = new Set(words(a)), B = new Set(words(b));
  if (A.size < 3 || B.size < 3) return false;
  let both = 0; A.forEach((w) => { if (B.has(w)) both += 1; });
  return both >= 4 && both / Math.min(A.size, B.size) >= 0.6;
}

// ---- the article page ----
// The text of a free page: the article body that the page itself declares
// (JSON-LD), else its paragraphs. Too little text means a paywall or a
// page the watcher can't read, and the task gets the link only.
function extractArticle(html) {
  const h = String(html || "");
  const meta = (p) => { const x = h.match(new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]*content=["']([^"']*)["']`, "i")) || h.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${p}["']`, "i")); return x ? decode(x[1]) : ""; };
  let text = "";
  const ld = h.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const block of ld) {
    const m = block.match(/"articleBody"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (m) { try { text = JSON.parse(`"${m[1]}"`); } catch (e) { text = ""; } if (text.length > 400) break; }
  }
  if (text.length < 400) {
    // the page's own article blocks (the longest one wins: the first can be a
    // small teaser), then <main>, then every paragraph on the page
    const parasOf = (html) => (html.match(/<p[\s>][\s\S]*?<\/p>/gi) || []).map(htmlToText)
      .filter((p) => p.length > 60 && !/^(sign up|subscribe|advertisement|read more|click here|copyright|©|all rights reserved)/i.test(p)).join("\n\n");
    const blocks = [...(h.match(/<article[\s>][\s\S]*?<\/article>/gi) || []), ...(h.match(/<main[\s>][\s\S]*?<\/main>/gi) || [])];
    let best = "";
    for (const b of blocks) { const t = parasOf(b); if (t.length > best.length) best = t; }
    if (best.length < 400) { const t = parasOf(h); if (t.length > best.length) best = t; }
    if (best.length > text.length) text = best;
  }
  text = String(text).replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  return { text: text.length >= 400 ? text.slice(0, 40000) : "", image: meta("og:image") || meta("twitter:image"), title: meta("og:title") };
}

// ---- the task ----
const CLEAN = (s) => String(s || "").replace(/[·\r\n]+/g, " ").replace(/\s+/g, " ").trim();
// The stored source text, in the format Clip Studio reads (src/lib/sources.js)
const composeSource = ({ outlet, name, link, text }) => `=== SOURCE A · ${CLEAN(outlet) || "Source A"} · ${CLEAN(name) || "Article"}${/^https?:\/\//.test(link || "") ? ` · ${link.trim()}` : ""} ===\n${String(text || "").trim()}`;

const isoDate = (d, now) => { const t = Date.parse(d); return Number.isFinite(t) ? new Date(t).toISOString() : now; };

function taskFor({ item, prov, feed, cfg, order, now, newId, text, image, why }) {
  const name = prov.name;
  const published = isoDate(item.published, now);
  const opinion = !!(feed && feed.opinion);
  const headline = item.title || "New article";
  const assignedToUid = cfg.overrideUid || prov.assignToUid || null;
  const how = text ? "The article's text is attached." : prov.paywalled ? "It's behind a paywall, so paste the article's text in Clip Studio before making the video."
    : `Its text couldn't be read${why ? ` (${why})` : ""}, so paste it in Clip Studio from the link before making the video.`;
  const thumb = image || item.image || "";
  return {
    id: newId,
    title: headline,
    description: `${opinion ? "Opinion piece" : "New article"} from ${name}. ${how}`,
    aiContext: "", editorNote: "", editorNoteImages: [], editorNoteImage: null,
    links: [{ label: `${name}${opinion ? " (opinion)" : ""}`, url: item.link }],
    originalLink: item.link,
    event: {
      sourceType: "news", organization: name, title: headline,
      date: published.slice(0, 10), url: item.link, source: name,
      hearingType: "other", congress: "", committee: "", subcommittee: "", witnesses: [], chamber: "", measure: "",
      spokespeople: [], otherEventType: "", participants: [], location: "",
    },
    // every watched article is an Explainer Desk task with an article as its source
    outputType: "voiceover", sourceKind: "article", voAngle: "",
    taskType: "edit", script: "", recordingLink: null, longFormCount: 0, shortsCount: 0,
    editorUid: null, contentType: null, sourceRecordingId: null,
    channelId: prov.ourChannelId || cfg.defaultOurChannelId || null,
    dueDate: null,
    order,
    assignedToUid,
    assignedByUid: "article-watcher",
    status: "pending",
    createdAt: now,
    ...(text ? { sources: [{ outlet: name, name: headline.slice(0, 120), link: item.link }] } : {}),
    autoSource: {
      kind: "article", providerId: prov.id, channelName: name, feed: (feed && feed.label) || "",
      url: item.link, publishedAt: published, author: item.author || "", summary: item.summary || "",
      opinion, paywalled: !!prov.paywalled, hasText: !!text, ...(text ? {} : { textError: why || (prov.paywalled ? "paywalled" : "") }), thumbnail: thumb, seconds: 0,
    },
    sourceThumbnail: thumb,
  };
}

// The providers as Settings first shows them: every one on the list, the
// starting set switched on.
const defaultProviders = () => CATALOG.map((p) => ({ ...p, on: p.feeds.some((f) => f.on), assignToUid: "", ourChannelId: "", primedAt: null, error: "" }));

module.exports = { CATALOG, decode, htmlToText, splitSource, parseFeed, normLink, seenId, words, sameStory, extractArticle, composeSource, taskFor, defaultProviders };
