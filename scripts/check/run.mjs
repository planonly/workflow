// The automatic check, run before every deploy (and by hand: npm run check). Opens every desk in a real browser,
// runs the writing steps with a stand-in for the AI, edits a timeline and makes a short video. No keys, no credits.
import { createServer } from "vite";
import { chromium } from "playwright-core";

const fails = [], ok = (name, good, got) => { console.log(`${good ? "ok  " : "FAIL"} ${name}${good ? "" : `  got: ${JSON.stringify(got)}`}`); if (!good) fails.push(name); };
const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: "error" });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: "chrome" }), args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1400, height: 1200 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => d.accept());
try {
  await page.goto(`${base}scripts/check/index.html`, { waitUntil: "load" });
  await page.waitForFunction("window.check", null, { timeout: 120000 });

  const want = {
    news: { blocks: "vo clip vo", open: true, format: /NEWS SEGMENT/, max: 14000 }, hill: { blocks: /^vo( clip)+ vo$/, open: false, format: /CLIP ANALYSIS/, max: 14000 },
    raw: { blocks: "vo clip vo", open: false, format: /CLIP ANALYSIS.*RAW FOOTAGE/, max: 14000 }, article: { blocks: "vo vo", open: false, format: /ARTICLE/, max: 9000 }, explainer: { blocks: "vo clip vo", format: /^$/, max: 26000 },
  };
  for (const [desk, w] of Object.entries(want)) {
    const r = await page.evaluate((d) => window.check.write(d).catch((e) => ({ error: e.message })), desk);
    ok(`${desk}: a script becomes a timeline`, !r.error && (w.blocks instanceof RegExp ? w.blocks.test(r.blocks) : r.blocks === w.blocks) && r.total > 0, r);
    ok(`${desk}: gets its own instructions only`, !r.error && w.format.test(r.format || "") && r.prompt > 0 && r.prompt < w.max, r);
    if (w.open != null && !r.error) ok(`${desk}: ${w.open ? "opens on the anchor" : "has no cold open"}`, r.open === w.open, r);
    if (desk === "raw" && !r.error) ok("raw: the whole footage plays", r.clips.length === 1 && r.clips[0][0] === 0 && r.clips[0][1] === 90, r.clips);
  }

  const desks = await page.$$eval('[data-testid="playground"] button[aria-pressed]', (e) => e.map((x) => x.textContent));
  for (const c of desks) {
    const before = errors.length, name = c.slice(0, 24);
    await page.click(`[data-testid="playground"] button[aria-pressed]:has-text(${JSON.stringify(c.slice(0, 30))})`);
    for (const v of ["package", "timeline"]) { const b = await page.$(`[data-testid="vo-view-${v}"]`); if (b) await b.click(); await page.waitForTimeout(700); }
    ok(`${name}: opens, both views`, !!(await page.$('[data-testid="tl-editor"]')) && errors.length === before, errors.slice(before));
    const count = () => page.$$eval('[data-testid^="tl-a1-"]:not([data-testid*="trim"])', (e) => e.length);
    const n = await count(), first = (await page.$$('[data-testid^="tl-a1-"] > button'))[0];
    if (first) {
      await first.click(); await page.keyboard.press("Delete"); await page.waitForTimeout(300); const m = await count();
      await page.keyboard.press("Control+z"); await page.waitForTimeout(300);
      ok(`${name}: take out and undo`, m === n - 1 && (await count()) === n && errors.length === before, { n, m, now: await count(), errors: errors.slice(before) });
    }
  }

  // + Add: every kind, with the playhead on a source clip, on a voice-over and on a logo, adds something and selects it
  for (const c of desks.slice(1, 3)) {
    await page.click(`[data-testid="playground"] button[aria-pressed]:has-text(${JSON.stringify(c.slice(0, 30))})`);
    const t = await page.$('[data-testid="vo-view-timeline"]'); if (t) await t.click(); await page.waitForTimeout(500);
    const keys = () => page.$$eval('[data-testid^="tl-vis-"],[data-testid^="tl-ov-"],[data-testid^="tl-strip-strip-"]', (e) => e.map((x) => x.dataset.testid).filter((x) => !/-fx$|trim/.test(x)));
    const bad = [], before = errors.length;
    for (const at of ['[data-testid="tl-v1-c1"]', '[data-testid="tl-a1-v1"]', '[data-testid^="tl-sting"]']) for (const k of ["shot", "lowerThird", "locator", "strip"]) {
      const el = await page.$(at); if (!el) continue;
      const bb = await el.boundingBox(), rb = await (await page.$('[data-testid="tl-ruler"]')).boundingBox();
      await page.mouse.click(bb.x + bb.width * 0.4, rb.y + rb.height / 2); await page.waitForTimeout(120);
      const n = (await keys()).length; await page.click('[data-testid="tl-add"]'); await page.click(`[data-testid="tl-add-${k}"]`); await page.waitForTimeout(250);
      if ((await keys()).length !== n + 1 || !(await page.$('[data-testid="tl-note"]'))) bad.push(`${k} on ${at}`);
      await page.keyboard.press("Control+z"); await page.waitForTimeout(120);
      if ((await keys()).length !== n) bad.push(`undo ${k} on ${at}`);
    }
    ok(`${c.slice(0, 24)}: + Add adds it, wherever the playhead is`, !bad.length && errors.length === before, { bad, errors: errors.slice(before) });
  }
  const ov = await page.evaluate(() => window.check.overClip().catch((e) => ({ error: e.message })));
  ok("a shot over a clip: its picture, for its length", !ov.error && !ov.before && ov.during && !ov.after && Math.abs(ov.at - 1.5) < 0.05, ov);
  ok("a shot over a clip: the clip's sound goes on, in the video and while playing", !ov.error && ov.sound > 0.01 && ov.live.blue && ov.live.heard, ov);
  ok("a shot over a clip: stays on its words when the clip is trimmed and cut", !ov.error && Math.abs(ov.stays - 8.5) < 0.05, ov);

  // Find photos: search, a site that refuses, then one that comes in with its credit (our own function is played by the check)
  {
    const before = errors.length, asked = [];
    await page.evaluate(() => window.check.signIn());
    const shot = (await page.screenshot({ type: "jpeg", clip: { x: 0, y: 0, width: 1200, height: 800 } })).toString("base64");
    await page.route("https://us-central1-tracktheedit.cloudfunctions.net/photos", async (rt) => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      if (rt.request().method() === "OPTIONS") return rt.fulfill({ status: 204, headers });
      const d = rt.request().postDataJSON().data; asked.push(d);
      if (d.op === "search") return rt.fulfill({ headers, json: { result: { results: ["no", "yes", "c", "d", "e"].map((n, i) => ({ title: `Photo ${n}: Rubio at the ceasefire talks in Paris`, image: `https://pics.test/${n}.jpg`, w: i === 2 ? 640 : 2000, h: i === 2 ? 420 : 1300, thumb: `data:image/jpeg;base64,${shot}`, page: "https://news.test/story", site: "news.test", name: "News" })) } } });
      if (/no\.jpg/.test(d.image)) return rt.fulfill({ status: 400, headers, json: { error: { status: "FAILED_PRECONDITION", message: "That site doesn't let its photos be downloaded. Open its page, or pick another." } } });
      return rt.fulfill({ headers, json: { result: { type: "image/jpeg", data: shot, credit: "AP Photo/Jane Doe" } } });
    });
    for (const c of desks) {
      await page.click(`[data-testid="playground"] button[aria-pressed]:has-text(${JSON.stringify(c.slice(0, 30))})`);
      const t = await page.$('[data-testid="vo-view-timeline"]'); if (t) await t.click(); await page.waitForTimeout(500);
for (let k = 0; k < 6; k += 1) { const s = await page.$('[data-testid="tl-next-empty"]'); if (!s) break; await s.click(); await page.waitForTimeout(300); if (await page.$('[data-testid="tl-selected-shot"] [data-testid="find-photos"]')) break; }
      if (await page.$('[data-testid="tl-selected-shot"] [data-testid="find-photos"]')) break;
    }
    const btn = await page.$('[data-testid="tl-selected-shot"] [data-testid="find-photos"]');
    ok("find photos: on a shot's slot", !!btn);
    if (btn) {
      await btn.click(); await page.waitForSelector('[data-testid="photo-result"]', { timeout: 8000 }).catch(() => {});
      const cards = await page.$$('[data-testid="photo-result"]');
      ok("find photos: searches the shot's own words", cards.length === 5 && asked[0] && asked[0].q.length > 3, { cards: cards.length, asked });
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/finder.png` });
      if (cards.length === 5) {
        await (await cards[0].$("button")).click(); await page.waitForTimeout(500);
        ok("find photos: a site that refuses says so", /doesn't let/.test(await cards[0].textContent()));
        await (await cards[1].$("button")).click(); await page.waitForTimeout(1500);
        const src = await page.$eval('[data-testid="tl-selected-shot"] input[placeholder^="Who it"]', (e) => e.value).catch(() => "");
        ok("find photos: the photo lands in the slot with its credit", src === "AP Photo/Jane Doe" && !(await page.$('[data-testid="photo-finder"]')) && errors.length === before, { src, errors: errors.slice(before) });
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/after.png` });
      }
    }
  }

  // the Photos page: search, open one, download it with its credit; then the key's own settings
  {
    const before = errors.length, shots = process.env.SHOTS;
    await page.evaluate(() => window.check.showPhotos());
    await page.fill('[data-testid="photos-q"]', "Rubio Paris ceasefire"); await page.keyboard.press("Enter");
    await page.waitForSelector('[data-testid="photos-result"]', { timeout: 8000 }).catch(() => {});
    const cards = await page.$$('[data-testid="photos-result"]');
    ok("photos page: a search shows results", cards.length === 5, cards.length);
    if (cards.length) {
      await cards[1].click();
      const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 8000 }).catch(() => null), page.click('[data-testid="photo-download"]')]);
      await page.waitForSelector('[data-testid="photo-credit"]', { timeout: 4000 }).catch(() => {});
      const credit = await page.$eval('[data-testid="photo-credit"]', (e) => e.textContent).catch(() => "");
      ok("photos page: downloads, and shows the credit", !!dl && /\.jpg$/.test(dl.suggestedFilename()) && /AP Photo\/Jane Doe/.test(credit), { file: dl && dl.suggestedFilename(), credit });
      if (shots) await page.screenshot({ path: `${shots}/page.png` });
      await cards[0].click(); await page.click('[data-testid="photo-download"]'); await page.waitForTimeout(500);
      ok("photos page: a site that refuses says so", /doesn't let/.test(await page.textContent('[data-testid="photo-detail"]')));
    }
    await page.evaluate(() => { window.check.hidePhotos(); window.check.showPhotos(true); });
    await page.click('[data-testid="photo-test"]'); await page.waitForTimeout(500);
    ok("settings: the photo key can be tested", /found 5 photos/.test(await page.textContent('[data-testid="photo-settings"]')) && errors.length === before, errors.slice(before));
    if (shots) await page.screenshot({ path: `${shots}/settings.png` });
    await page.evaluate(() => window.check.hidePhotos());
  }

  const x = await page.evaluate(() => window.check.shortExport());
  ok("export: a video of the right length", !x.error && Math.abs(x.seconds - x.planned) < 0.4, x);
  ok("export: every clip has its sound", !x.error && x.open > 0.02 && x.clip > 0.02, x);
  ok("export: the picture is there, no failed frames", !x.error && x.colours > 12 && !x.bad, x);
  const y = await page.evaluate(() => window.check.shortExport({ broken: true }));
  ok("export: missing sound stops it and says so", !!y.missing && y.missing.length >= 1, y);
  ok("no errors on the page", !errors.length, errors);
} catch (e) { ok("the check ran to the end", false, e.message); }
await browser.close(); await server.close();
console.log(fails.length ? `\n${fails.length} failed` : "\nall good");
process.exit(fails.length ? 1 : 0);
