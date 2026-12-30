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

  for (const c of await page.$$eval('[data-testid="playground"] button[aria-pressed]', (e) => e.map((x) => x.textContent))) {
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
