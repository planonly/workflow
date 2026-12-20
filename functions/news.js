// The news ticker: every ten minutes the top US headlines are read from
// Google News' public top-stories feed and kept in meta/newsTicker, so a
// headline strip made in Clip Studio carries what's in the news right then.
//   meta/newsTicker = { headlines: [{ title, source }], updatedAt, error }

const FEED = "https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en";

const unescapeXml = (t) => String(t || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

// "Senate passes bill - The New York Times" -> { title: "Senate passes bill", source: "The New York Times" }
function splitSource(raw) {
  const t = unescapeXml(raw).replace(/\s+/g, " ").trim();
  const m = t.match(/^(.*\S)\s+[-–—|]\s+([^-–—|]{2,60})$/);
  return m ? { title: m[1].trim(), source: m[2].trim() } : { title: t, source: "" };
}

// A headline fit for a ticker: short, no "WATCH:"/"LIVE:" tags, no lists, no clickbait question marks
function tickerReady(title) {
  const t = String(title || "").replace(/^(watch|live|video|opinion|analysis|breaking|exclusive|photos?)\s*[:|-]\s*/i, "").replace(/\s+/g, " ").trim();
  if (t.length < 20 || t.length > 95) return "";
  if (/\?$/.test(t) || /^(how|why|what|here'?s|these|this is)\b/i.test(t)) return "";
  return t;
}

function parseNews(xml) {
  const out = [], seen = new Set();
  const re = /<item>([\s\S]*?)<\/item>/g; let m;
  while ((m = re.exec(String(xml || "")))) {
    const x = m[1].match(/<title[^>]*>([\s\S]*?)<\/title>/); if (!x) continue;
    const { title, source } = splitSource(x[1]);
    const t = tickerReady(title); if (!t) continue;
    const k = t.toLowerCase(); if (seen.has(k)) continue; seen.add(k);
    out.push({ title: t, source });
  }
  return out;
}

module.exports = { FEED, splitSource, tickerReady, parseNews };
