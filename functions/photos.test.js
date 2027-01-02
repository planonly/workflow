const assert = require("assert"); const P = require("./photos");
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(900)]);
const res = (body, { status = 200, headers = {} } = {}) => new Response(status >= 300 && status < 400 ? null : body, { status, headers });
const pub = async () => [{ address: "93.184.216.34" }];
(async () => {
  let sent; const f1 = async (u, o) => { sent = { u: new URL(u), ...o }; return res(JSON.stringify({ results: [
    { title: "A", url: "https://www.news.com/story", source: "news.com", thumbnail: { src: "https://t/a" }, properties: { url: "https://cdn.news.com/a.jpg", width: 2000, height: 1300 } }, { title: "dup", url: "https://news.com/2", properties: { url: "https://cdn.news.com/a.jpg" } },
    { title: "stock", url: "https://www.gettyimages.com/x", properties: { url: "https://media.gettyimages.com/x.jpg" } }, { title: "tiny", url: "https://x.com", properties: { url: "https://x.com/t.jpg", width: 100 } }, { title: "no picture", url: "https://x.com" }] })); };
  const r = await P.search({ q: " rubio paris " }, "K", { fetch: f1 });
  assert.equal(sent.headers["X-Subscription-Token"], "K"); assert.equal(sent.u.searchParams.get("q"), "rubio paris"); assert.equal(r.length, 1); assert.deepEqual([r[0].site, r[0].w, r[0].thumb], ["news.com", 2000, "https://t/a"]);
  const bad = (status, code) => P.search({ q: "x" }, "K", { fetch: async () => res(JSON.stringify({ error: { code } }), { status }) });
  await assert.rejects(bad(422, "SUBSCRIPTION_TOKEN_INVALID"), /refused the key/); await assert.rejects(bad(400, "OPTION_NOT_IN_PLAN"), /plan/);
  await assert.rejects(bad(402, "QUOTA_LIMITED"), /monthly limit/); await assert.rejects(bad(429, "RATE_LIMITED"), /Too many/);
  for (const ip of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "172.20.0.1", "192.168.1.1", "100.100.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) assert(P.isPrivate(ip), ip);
  for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700::1111"]) assert(!P.isPrivate(ip), ip);
  await assert.rejects(P.grab({ image: "http://169.254.169.254/computeMetadata/v1/" }, { fetch: async () => res(jpg), lookup: pub }), /isn't allowed/);
  await assert.rejects(P.grab({ image: "file:///etc/passwd" }, { lookup: pub }), /allowed/);
  // a redirect to a private address is refused too
  await assert.rejects(P.grab({ image: "https://a.com/x.jpg" }, { lookup: pub, fetch: async () => res("", { status: 302, headers: { location: "http://10.0.0.1/" } }) }), /isn't allowed/);
  const html = '<p>Photo by Someone Else</p>' + "x".repeat(3000) + '<figure><img src="https://cdn.news.com/2026/rubio-paris-01.jpg?w=900" alt="Rubio speaks"><figcaption>Marco Rubio in Paris. (AP Photo/Jane Q. Doe)</figcaption></figure>';
  const ok = await P.grab({ image: "https://cdn.news.com/2026/rubio-paris-01.jpg", page: "https://news.com/s" }, { lookup: pub, fetch: async (u) => (/\.jpg/.test(u) ? res(jpg, { headers: { "content-type": "text/plain" } }) : res(html)) });
  assert.equal(ok.type, "image/jpeg"); assert.equal(Buffer.from(ok.data, "base64").length, jpg.length); assert.equal(ok.credit, "AP Photo/Jane Q. Doe");
  assert.equal(P.creditFrom('<img src="/big-photo-2.jpg"><span>Chip Somodevilla/Getty Images</span>', "https://a.com/big-photo-2.jpg"), "Chip Somodevilla/Getty Images");
  assert.equal(P.creditFrom('<img src="/big-photo-2.jpg"><span>Saul Loeb/AFP via Getty Images</span>', "https://a.com/big-photo-2.jpg"), "Saul Loeb/AFP via Getty Images");
  assert.equal(P.creditFrom("<p>AP Photo/Other Person</p>", "https://a.com/big-photo-2.jpg"), "");
  await assert.rejects(P.grab({ image: "https://a.com/x.jpg" }, { lookup: pub, fetch: async () => res("no", { status: 403 }) }), /doesn't let/);
  await assert.rejects(P.grab({ image: "https://a.com/x.jpg" }, { lookup: pub, fetch: async () => res("<html>") }), /isn't a photo/);
  await assert.rejects(P.grab({ image: "https://a.com/x.jpg" }, { lookup: pub, fetch: async () => res(Buffer.alloc(8e6)) }), /too big/);
  console.log("photos: ok");
})().catch((e) => { console.error(e); process.exit(1); });
// who may call it, through the real entry point
(async () => {
  const Module = require("module"), load = Module._load, docs = { "profiles/u1": {}, "meta/aiConfig": {} };
  const db = { collection: (c) => ({ doc: (d) => ({ get: async () => ({ exists: `${c}/${d}` in docs, get: (k) => (docs[`${c}/${d}`] || {})[k] }) }) }) };
  Module._load = function (r, ...a) { if (r === "firebase-admin/app") return { initializeApp() {} }; if (r === "firebase-admin/firestore") return { getFirestore: () => db }; return load.call(this, r, ...a); };
  const f = require("./index")._photos;
  await assert.rejects(f({ op: "search", q: "x" }, {}), /Sign in/);
  await assert.rejects(f({ op: "get", image: "https://a.com/x.jpg" }, { auth: { uid: "stranger" } }), /isn't on the team/);
  await assert.rejects(f({ op: "search", q: "x" }, { auth: { uid: "u1" } }), /No photo search key/);
  console.log("photos: only the team, ok");
})().catch((e) => { console.error(e); process.exit(1); });
