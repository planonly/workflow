// FIND PHOTOS: live image results for a shot (Brave Search), and the chosen photo fetched for the browser,
// which can't read other sites' files itself. Only signed-in team members reach this (see index.js).
const dns = require("dns").promises;
const net = require("net");

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36";
const MAX_BYTES = 7 * 1024 * 1024; // a reply can carry 10 MB, and a photo grows by a third on the way

// Stock sites only show previews with a watermark across them
const STOCK = /(^|\.)(gettyimages|istockphoto|alamy|shutterstock|dreamstime|depositphotos|123rf|agefotostock|stock\.adobe|bigstockphoto|vecteezy|freepik|newscom|apimages|newsroom\.ap|imago-images|profimedia)\./i;
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };

// Brave's reply, as the app shows it
function toResults(j) {
  const seen = new Set();
  return ((j && j.results) || []).map((x) => {
    const p = x.properties || {}, site = host(x.url) || String(x.source || "");
    return { title: String(x.title || "").slice(0, 200), image: String(p.url || ""), w: +p.width || 0, h: +p.height || 0, thumb: String((x.thumbnail && x.thumbnail.src) || ""), page: String(x.url || ""), site, name: site };
  }).filter((x) => /^https?:\/\//.test(x.image) && !STOCK.test(`${x.site}.`) && !STOCK.test(`${host(x.image)}.`) && !(x.w && x.w < 320) && !seen.has(x.image) && seen.add(x.image));
}

async function search({ q }, key, { fetch: f = fetch } = {}) {
  const query = String(q || "").trim().slice(0, 200);
  if (!query) throw new Error("Type what to look for.");
  // one request brings up to 100, so "More results" costs nothing
  const r = await f(`https://api.search.brave.com/res/v1/images/search?${new URLSearchParams({ q: query, country: "US", search_lang: "en", count: "100", safesearch: "strict" })}`, { headers: { "X-Subscription-Token": key, Accept: "application/json" } });
  const j = await r.json().catch(() => ({})), code = String((j.error && j.error.code) || "");
  if (code === "OPTION_NOT_IN_PLAN") throw new Error("This Brave plan doesn't include image search. An admin needs Brave's Search plan.");
  if (r.status === 401 || r.status === 403 || /TOKEN/.test(code)) throw new Error("Brave refused the key. An admin can check it in Settings → Photo search.");
  if (r.status === 402 || /QUOTA|USAGE_LIMIT/.test(code)) throw new Error("The photo search has reached its monthly limit. An admin can change it in the Brave dashboard.");
  if (!r.ok) throw new Error(r.status === 429 ? "Too many searches at once. Try again in a moment." : `The photo search answered ${r.status}. Try again in a moment.`);
  return toResults(j);
}

// Never an address inside Google's own network or anyone's private one
function isPrivate(ip) {
  const v = ip.toLowerCase().replace(/^::ffff:/, "");
  if (net.isIPv4(v)) { const [a, b] = v.split(".").map(Number); return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19)); }
  return !/^[23]/.test(v); // only public IPv6
}
async function checkUrl(u, lookup) {
  let x; try { x = new URL(u); } catch (e) { throw new Error("That isn't a web address."); }
  if (!/^https?:$/.test(x.protocol) || (x.port && !["80", "443"].includes(x.port)) || x.username) throw new Error("That address isn't allowed.");
  const name = x.hostname.replace(/^\[|\]$/g, "");
  const ips = net.isIP(name) ? [{ address: name }] : await lookup(name, { all: true }).catch(() => []);
  if (!ips.length) throw new Error("That site couldn't be found.");
  if (ips.some((i) => isPrivate(i.address))) throw new Error("That address isn't allowed.");
  return x.href;
}
async function get(u, { headers, max, fetch: f, lookup, ms = 15000 }) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try {
    let at = u;
    for (let hop = 0; hop < 5; hop += 1) {
      at = await checkUrl(at, lookup);
      const r = await f(at, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", ...headers }, redirect: "manual", signal: ac.signal });
      if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { at = new URL(r.headers.get("location"), at).href; continue; }
      if (!r.ok) throw Object.assign(new Error(`answered ${r.status}`), { status: r.status });
      if (+r.headers.get("content-length") > max) throw Object.assign(new Error("too big"), { big: true });
      const parts = []; let n = 0;
      for await (const c of r.body) { n += c.length; if (n > max) throw Object.assign(new Error("too big"), { big: true }); parts.push(Buffer.from(c)); }
      return Buffer.concat(parts);
    }
    throw new Error("redirected too many times");
  } finally { clearTimeout(t); }
}

// what the bytes really are, whatever the site calls them
function kindOf(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b.slice(0, 8).toString("latin1") === "\x89PNG\r\n\x1a\n") return "image/png";
  if (b.slice(0, 4).toString("latin1") === "RIFF" && b.slice(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (b.slice(4, 8).toString("latin1") === "ftyp" && /avif|avis/.test(b.slice(8, 32).toString("latin1"))) return "image/avif";
  if (b.slice(0, 4).toString("latin1") === "GIF8") return "image/gif";
  return "";
}

// The photographer's or agency's credit, read beside that photo on its page; empty when it isn't plainly there
// (a credit from elsewhere on the page would be someone else's).
const NAME = "[A-Z][\\p{L}.'’-]+(?:[ ]+[A-Z][\\p{L}.'’-]+){0,3}";
const CREDITS = [
  new RegExp(`AP Photo\\s*/\\s*${NAME}`, "u"), new RegExp(`REUTERS\\s*/\\s*${NAME}`, "u"),
  new RegExp(`${NAME}\\s*/\\s*(?:[A-Z][\\w ]{1,24}\\s*(?:/|via)\\s*)?(?:Getty Images|AFP|AP|Reuters|Bloomberg|EPA|UPI)\\b(?: via Getty Images)?`, "u"),
  new RegExp(`(?:${NAME}|AFP|CQ-Roll Call)\\s+via\\s+(?:Getty Images|AP|Reuters)`, "u"), /\b(?:AP Photo|Getty Images)\b/,
  new RegExp(`Photo(?:graph)?(?: by|:)\\s+${NAME}`, "u"),
];
const plain = (s) => s.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;|&#39;|&rsquo;/g, "'").replace(/&nbsp;|\s+/g, " ");
function creditFrom(html, image) {
  const file = (() => { try { return decodeURIComponent(new URL(image).pathname.split("/").pop()).replace(/\.\w+$/, ""); } catch (e) { return ""; } })();
  if (!file || file.length < 6) return "";
  for (let i = html.indexOf(file), k = 0; i >= 0 && k < 6; i = html.indexOf(file, i + file.length), k += 1) {
    const near = html.slice(Math.max(0, i - 200), i + 2500), alt = (near.match(/(?:alt|data-credit|data-caption|"credit(?:Text)?")\s*[=:]\s*"([^"]{3,400})"/i) || [])[1] || "";
    for (const text of [alt, plain(near.slice(near.indexOf(">") + 1))]) for (const re of CREDITS) { const m = text.match(re); if (m) return m[0].replace(/\s+/g, " ").replace(/\s*\/\s*/g, "/").slice(0, 90); }
  }
  return "";
}

async function grab({ image, page }, { fetch: f = fetch, lookup = dns.lookup } = {}) {
  const o = { fetch: f, lookup };
  let referer = ""; try { referer = `${new URL(page).origin}/`; } catch (e) { /* none */ }
  const html = page ? get(page, { ...o, max: 4e6, ms: 9000, headers: { Accept: "text/html" } }).then((b) => b.toString("utf8")).catch(() => "") : Promise.resolve("");
  let b;
  try { b = await get(image, { ...o, max: MAX_BYTES, headers: { Accept: "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8", ...(referer ? { Referer: referer } : {}) } }); }
  catch (e) { throw new Error(e.big ? "That photo is too big to bring in. Open its page and save it from there." : e.status ? "That site doesn't let its photos be downloaded. Open its page, or pick another." : e.name === "AbortError" ? "That site took too long. Try again, or pick another." : /allowed|found/.test(e.message) ? e.message : "That photo couldn't be downloaded. Open its page, or pick another."); }
  const type = kindOf(b);
  if (!type) throw new Error("That link isn't a photo any more. Open its page, or pick another.");
  return { type, data: b.toString("base64"), credit: creditFrom(await html, image) };
}

module.exports = { search, grab, toResults, isPrivate, checkUrl, kindOf, creditFrom };
