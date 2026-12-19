// The YouTube watcher: every minute, every watched channel's public feed is
// read; a new upload that is a regular video (not a Short, not a livestream)
// becomes a task in Tasks, the same shape the task form makes.
//
// Everything is configured in Firestore, in meta/youtubeWatch, from the app's
// Settings:
//   { enabled, apiKey, overrideUid, defaultOurChannelId,
//     channels: [{ id, input, handle, channelId, name, thumb, assignToUid,
//                  ourChannelId, outputType, on, addedAt, primedAt,
//                  lastVideoAt, lastCheckedAt, error }] }
// Videos already handled are remembered in ytSeen/{videoId}.

const FEED = (id) => `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(id)}`;
const API = "https://www.googleapis.com/youtube/v3";

// ---- small pure helpers (tested in watch.test.js) ----

// "https://www.youtube.com/@NBCNews/videos", "@NBCNews", a /channel/UC… link or a bare UC id
function parseChannelInput(input) {
  const s = String(input || "").trim();
  const id = s.match(/(?:channel\/)?(UC[\w-]{22})\b/);
  if (id) return { channelId: id[1] };
  const h = s.match(/@([\w.\-]+)/);
  if (h) return { handle: h[1] };
  if (/^[\w.\-]+$/.test(s)) return { handle: s };
  return null;
}

const unescapeXml = (t) => String(t || "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");

// The entries of a channel's Atom feed: newest first, as YouTube lists them.
function parseFeed(xml) {
  const out = [];
  const re = /<entry>([\s\S]*?)<\/entry>/g;
  let m;
  while ((m = re.exec(String(xml || "")))) {
    const e = m[1];
    const get = (tag) => { const x = e.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`)); return x ? unescapeXml(x[1].trim()) : ""; };
    const videoId = get("yt:videoId");
    if (!videoId) continue;
    const link = (e.match(/<link[^>]*href="([^"]+)"/) || [])[1] || `https://www.youtube.com/watch?v=${videoId}`;
    out.push({ videoId, title: get("title"), published: get("published"), link: unescapeXml(link) });
  }
  return out;
}

// ISO 8601 duration ("PT4M12S") in seconds
function isoSeconds(d) {
  const m = String(d || "").match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
}

// What to do with an upload, from its YouTube details:
//   "wait"  — live now or scheduled: not yet decided (it stays unseen)
//   "skip"  — a livestream (now over) or a Short
//   "task"  — a regular video
function classify(v, { isShort }) {
  const live = v && v.snippet && v.snippet.liveBroadcastContent;
  if (live === "live" || live === "upcoming") return "wait";
  if (v && v.liveStreamingDetails) return "skip";
  if (isShort) return "skip";
  return "task";
}

const bestThumb = (t) => {
  t = t || {};
  const x = t.maxres || t.standard || t.high || t.medium || t.default;
  return x ? x.url : "";
};

// The task document, in the shape the app's task form produces.
function taskFor({ video, details, ch, cfg, order, now, newId }) {
  const watch = `https://www.youtube.com/watch?v=${video.videoId}`;
  const name = ch.name || ch.handle || "YouTube";
  const published = (details && details.snippet && details.snippet.publishedAt) || video.published || now;
  const assignedToUid = cfg.overrideUid || ch.assignToUid || null;
  return {
    id: newId,
    title: (details && details.snippet && details.snippet.title) || video.title || "New video",
    description: `New video from ${name} on YouTube.`,
    aiContext: "", editorNote: "", editorNoteImages: [], editorNoteImage: null,
    links: [{ label: `${name} on YouTube`, url: watch }],
    originalLink: watch,
    event: {
      sourceType: "news", organization: name, title: (details && details.snippet && details.snippet.title) || video.title || "",
      date: String(published).slice(0, 10), url: watch, source: name,
      hearingType: "other", congress: "", committee: "", subcommittee: "", witnesses: [], chamber: "", measure: "",
      spokespeople: [], otherEventType: "", participants: [], location: "",
    },
    // every watched upload is another outlet's news segment: a News Desk task
    outputType: "segment", voAngle: "",
    taskType: "edit", script: "", recordingLink: null, longFormCount: 0, shortsCount: 0,
    editorUid: null, contentType: null, sourceRecordingId: null,
    channelId: ch.ourChannelId || cfg.defaultOurChannelId || null,
    dueDate: null,
    order,
    assignedToUid,
    assignedByUid: "youtube-watcher",
    status: "pending",
    createdAt: now,
    // where it came from, for the app to show and for Clip Studio's metadata
    autoSource: {
      kind: "youtube", videoId: video.videoId, channelId: ch.channelId, channelName: name,
      publishedAt: published, seconds: details ? isoSeconds(details.contentDetails && details.contentDetails.duration) : 0,
      thumbnail: bestThumb(details && details.snippet && details.snippet.thumbnails) || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`,
    },
    sourceThumbnail: bestThumb(details && details.snippet && details.snippet.thumbnails) || `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`,
  };
}

module.exports = { FEED, API, parseChannelInput, parseFeed, isoSeconds, classify, bestThumb, taskFor };
