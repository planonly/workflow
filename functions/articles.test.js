// The article watcher's pure helpers.
const assert = require("assert");
const A = require("./articles");

// the catalog: every provider has feeds, and the starting set is switched on
assert.ok(A.CATALOG.length >= 38);
const on = A.defaultProviders().filter((p) => p.on).map((p) => p.id).sort();
assert.deepStrictEqual(on, ["ap", "axios", "fox", "msnow", "upi", "wapo", "wsj", "yahoo"]);
const wsj = A.defaultProviders().find((p) => p.id === "wsj");
assert.deepStrictEqual(wsj.feeds.filter((f) => f.on).map((f) => f.label), ["Opinion"]);
A.CATALOG.forEach((p) => p.feeds.forEach((f) => assert.ok(/^https:\/\//.test(f.url), p.id)));

// RSS with full text, a picture and entities
const rss = `<rss><channel><item><title><![CDATA[Senate passes the defense bill &amp; heads home]]></title><link>https://www.foxnews.com/politics/senate-defense-bill?utm_source=rss</link>
<pubDate>Mon, 21 Dec 2026 15:00:00 GMT</pubDate><description>Short &lt;b&gt;summary&lt;/b&gt;</description>
<content:encoded><![CDATA[<p>First paragraph of the story.</p><p>Second paragraph.</p>]]></content:encoded>
<media:content url="https://a57.foxnews.com/pic.jpg" medium="image"/><dc:creator>Jane Doe</dc:creator></item>
<item><title>No link here</title></item></channel></rss>`;
const items = A.parseFeed(rss);
assert.strictEqual(items.length, 1);
assert.strictEqual(items[0].title, "Senate passes the defense bill & heads home");
assert.strictEqual(items[0].summary, "Short summary");
assert.strictEqual(items[0].contentText, "First paragraph of the story.\n\nSecond paragraph.");
assert.strictEqual(items[0].image, "https://a57.foxnews.com/pic.jpg");
assert.strictEqual(items[0].author, "Jane Doe");

// Atom
const atom = `<feed><entry><title>Atom story</title><link rel="alternate" href="https://example.com/a"/><updated>2026-12-21T10:00:00Z</updated><summary>S</summary></entry></feed>`;
assert.strictEqual(A.parseFeed(atom)[0].link, "https://example.com/a");

// one key per article, tracking tags ignored
assert.strictEqual(A.seenId("https://www.foxnews.com/politics/x?utm_source=rss#top"), A.seenId("https://foxnews.com/politics/x/"));
assert.notStrictEqual(A.seenId("https://foxnews.com/politics/x"), A.seenId("https://foxnews.com/politics/y"));

// Google News headlines carry the outlet's name
assert.deepStrictEqual(A.splitSource("Fed holds rates steady - Reuters"), { title: "Fed holds rates steady", source: "Reuters" });

// the same story from two providers
assert.ok(A.sameStory("Senate passes $900 billion defense bill, sending it to Trump", "Senate passes defense bill worth $900 billion, sends it to Trump's desk"));
assert.ok(!A.sameStory("Senate passes defense bill", "House passes farm bill"));
assert.ok(!A.sameStory("Fed holds rates steady as inflation cools", "Storm warnings issued across the Midwest and Plains"));

// a free page: the body the page declares; a paywalled one: nothing
const long = "This is a sentence of the article that goes on for a while. ".repeat(10);
const page = `<html><head><meta property="og:image" content="https://cdn/p.jpg"><script type="application/ld+json">{"@type":"NewsArticle","articleBody":"${long}\\nMore."}</script></head><body></body></html>`;
const x = A.extractArticle(page);
assert.ok(x.text.startsWith("This is a sentence") && x.image === "https://cdn/p.jpg");
const paras = `<article><p>${long}</p><p>Subscribe to our newsletter for more on this and other things.</p><p>${long}</p></article>`;
assert.ok(A.extractArticle(paras).text.split("\n\n").length === 2);
// a small teaser <article> first on the page doesn't hide the story
const teaser = `<article><p>A related story teaser that is long enough to pass the paragraph filter here.</p></article><div class="body"><p>${long}</p><p>${long}</p></div>`;
assert.ok(A.extractArticle(teaser).text.length > 800, "teaser first");
const two = `<article><p>Teaser paragraph text that is long enough to count as a paragraph here ok.</p></article><article><p>${long}</p></article>`;
assert.ok(A.extractArticle(two).text.startsWith("This is a sentence"), "longest article block wins");
assert.strictEqual(A.extractArticle("<article><p>Subscribe to keep reading this story about the Senate vote today.</p></article>").text, "");

// the task: Explainer Desk, article source, text attached when there is some
const prov = { id: "fox", name: "Fox News", paywalled: false, assignToUid: "sam", ourChannelId: "" };
const t = A.taskFor({ item: items[0], prov, feed: { label: "Politics" }, cfg: { overrideUid: "", defaultOurChannelId: "fp" }, order: 3, now: "2026-12-21T15:05:00.000Z", newId: "t1", text: "Body", image: "" });
assert.strictEqual(t.outputType, "voiceover");
assert.strictEqual(t.sourceKind, "article");
assert.strictEqual(t.assignedToUid, "sam");
assert.strictEqual(t.channelId, "fp");
assert.strictEqual(t.assignedByUid, "article-watcher");
assert.strictEqual(t.sourceThumbnail, "https://a57.foxnews.com/pic.jpg");
assert.strictEqual(t.event.date, "2026-12-21");
assert.deepStrictEqual(t.sources, [{ outlet: "Fox News", name: "Senate passes the defense bill & heads home", link: items[0].link }]);
assert.ok(t.autoSource.kind === "article" && t.autoSource.hasText && !t.autoSource.opinion);
const op = A.taskFor({ item: items[0], prov: { id: "wsj", name: "Wall Street Journal", paywalled: true }, feed: { label: "Opinion", opinion: true }, cfg: { overrideUid: "joe" }, order: 1, now: "n", newId: "t2", text: "" });
const nt = A.taskFor({ item: items[0], prov, feed: {}, cfg: {}, order: 1, now: "n", newId: "t3", text: "", why: "the page answered 403" });
assert.ok(/\(the page answered 403\)/.test(nt.description) && nt.autoSource.textError === "the page answered 403" && !nt.autoSource.hasText);
assert.ok(op.description.startsWith("Opinion piece from Wall Street Journal") && /paywall/.test(op.description));
assert.ok(!op.sources && op.assignedToUid === "joe" && op.autoSource.opinion && op.links[0].label === "Wall Street Journal (opinion)");

// the stored text Clip Studio reads
assert.strictEqual(A.composeSource({ outlet: "AP", name: "Title · with dot", link: "https://apnews.com/x", text: "Body" }), "=== SOURCE A · AP · Title with dot · https://apnews.com/x ===\nBody");
console.log("article tests passed");
