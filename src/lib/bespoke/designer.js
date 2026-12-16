// The motion designer: writes a custom animation as code for one brief, runs
// it in the sandbox, looks at stills of it, and fixes what's wrong.

import { streamAndParse } from "../ai";
import { stills } from "./sandbox";

const KIT_DOC = `THE KIT (the only things you may use besides the canvas 2D API on ctx)
  kit.W = 1920, kit.H = 1080, kit.FPS = 30
  kit.colors: bg0 "#17131A", bg1 "#0B0A0D", white, soft (72% white), faint (45% white), dim (18% white), red "#E3261E", redBright "#FF4A3D", blue "#2F5BFF", blueBright "#4F7BFF", peach "#FF9A6B", panel "#1C181D", panelEdge "#2E282F", paper "#EDE6D9", paperInk "#1A1714"
  kit.font(weight, size) / kit.serif(weight, size) → a ctx.font string (Figtree sans; Source Serif for quotes and documents)
  kit.ease.out / outQuart / inOut / in / back / spring / linear (x 0..1 → 0..1), kit.step(t, start, duration) → 0..1, kit.clamp, kit.lerp(a, b, p)
  kit.rand(seed) → a function giving the same sequence every time (never use Math.random); kit.noise(x, seed) smooth 0..1
  kit.hexA("#E3261E", 0.4) → rgba string
  kit.background(ctx) — the house background; call it first in every frame
  kit.glow(ctx, x, y, radius, color, strength 0..1, squash) — a soft pool of light behind the focus
  kit.text(ctx, str, { x, y, size, weight, color, align, maxWidth, lineHeight, serif, alpha, maxLines, tracking, upper, baseline }) → { width, height, lines } — wraps inside maxWidth; y is the top of the first line by default
  kit.fit(ctx, str, maxWidth, size, weight, min, serif) → the largest size that fits one line
  kit.kicker(ctx, str, x, y, { alpha, color, size }) — small red letter-spaced label
  kit.num(value, decimals, { prefix, suffix }) → "12,345.6"
  kit.roundRect(ctx, x, y, w, h, r) (a path), kit.panel(ctx, x, y, w, h, { alpha, fill, edge, radius }) — a glass card
  kit.path(ctx, [[x, y], …], progress 0..1, { color, width, dash }) → draws a line up to progress, returns its tip
  kit.arrow(ctx, x1, y1, x2, y2, { progress, color, width, head })
  kit.icon(ctx, name, cx, cy, size, { color, alpha }) — any Phosphor icon (about 1,500) by its Phosphor name, duotone, centred: e.g. bird, fish, boat, anchor, drop, waves, fire, factory, gas-pump, police-car, siren, person, users-three, buildings, house, hospital, ambulance, car, train, airplane, money, scales, gavel, newspaper, microphone, shield, warning, flag, globe, map-pin, lifebuoy, first-aid, syringe, heartbeat, thermometer, lightning, wind, tree, mountains, paw-print, leaf. kit.hasIcon(name) says whether one exists; a missing one draws nothing
  kit.finish(ctx, t, { source, sourceX, vignette, grain }) — vignette, film grain, "Source: …" and the quill; call it LAST in every frame`;

const DESIGNER_RULES = `You are the motion designer for Founding Press, a YouTube news channel. You design ONE animation for a moment in a voice-over news video, and you build it as JavaScript that draws each frame on a 1920x1080 canvas.

WHAT MAKES IT GOOD
  - It shows the idea in the brief so the viewer understands in three seconds what the narration takes fifteen to say: a mechanism, a process, a place and what happened there, a scale, a change over time, cause and effect, who connects to whom. Think of the best explainer graphics at Vox, The New York Times, Bloomberg and the BBC.
  - Draw the subject itself, not a slide about it. Build the scene from shapes: a simplified coastline and the slick spreading along it, a ship in cross-section leaking, a row of birds that fills as the count climbs, a map-like diagram of places with distances, a pipeline, a building, a timeline as a physical object. Flat, clean, stylised vector drawing with consistent line weights; icons for small objects.
  - One clear focal point at a time. A strong composition with depth: a lit focus (glow behind it), supporting elements dimmer, generous empty space. Never a table of text, never bullet points, never a stack of sentences.
  - Type is part of the design: a short kicker and headline only if they help (not every animation needs a title), labels set close to what they label, numbers large. Figtree; headline 60 to 96 px weight 600; labels 28 to 40 px; nothing under 26 px. At most about 25 words on screen in total.
  - Colour: the dark house background; white for the main subject; red for the focus, danger or the thing that changed; blue for contrast or the other side; peach sparingly. At most three colours at once, and every colour means something.
  - Motion with purpose: the frame builds in the first 2 to 4 seconds — each element arriving as its idea arrives, staggered, easing out — then it stays alive while it holds: a slow drift, a pulse on the focus, particles, a slow push-in (ctx.scale up to 1.06 about the focus). Nothing flashes, nothing loops distractingly, nothing moves without meaning.
  - Frame safety: keep everything inside x 120–1800 and y 90–960; the bottom-left is kept for the source line (y about 1000) and the bottom-right for the quill. Text never overlaps text and never runs off the frame — use maxWidth and kit.fit.

FACTS
  Every name, number, date, place and quote on screen comes from the FACTS you are given, exactly as written. Nothing invented to fill a gap; a scale or a count drawn to the true proportion. If a fact you'd like isn't given, design without it. Put the source in kit.finish(ctx, t, { source }).

HOW TO WRITE IT
  - Write the BODY of a function that receives (kit, data). Prepare everything once at the top (geometry, positions, random values via kit.rand), then return { seconds, draw }, where draw(ctx, t, dur) draws the whole frame for time t (seconds) from scratch. The frame must depend only on t — no state carried between calls, no Math.random, no Date.
  - Timing: every element is in place by about 70% of seconds. From then on the finished picture stays up and readable and KEEPS MOVING in a gentle loop: the focus pulses or glows softly, a slick or a line shimmers, particles drift, markers ripple outward, the light breathes. Write this ambient motion as a function of t (Math.sin(t * …), (t * speed) % 1) so it never stops and never jumps. draw is called for t beyond seconds too (the export runs 2 seconds past it, so the editor can hold the shot); at those times everything stays in its final place while the loop keeps going. Nothing new enters in the last 30%, nothing exits or fades out, and nothing breaks or snaps when t passes seconds.
  - Text is drawn on top of everything automatically, whatever order you draw in, so don't plan shapes to cover text. Keep every piece of text clear of other text, and of the shapes it sits beside, by giving it its own space.
  - Start every frame with kit.background(ctx) and end with kit.finish(ctx, t, { source }). Use ctx.save()/ctx.restore() around transforms and alpha.
  - Only the canvas 2D API and the kit. No DOM, no network, no images except kit icons, no async, no ctx.filter, no shadowBlur over large areas. It must draw a frame in under about 25 ms: keep it to a few thousand shapes per frame at most.
  - Plain modern JavaScript, under about 250 lines, readable.

${KIT_DOC}

Reply with ONE fenced code block (\`\`\`js … \`\`\`) holding the function body, ending with "return { seconds: N, draw };" — and nothing else.`;

const REVIEW_RULES = `You are the art director checking an animation before it goes into a Founding Press video. You get the brief, the facts, the code, and stills from the animation at the times given.

Look hard at the stills and check:
  - Broken: text cut off or running off the frame, text overlapping text or a shape, something drawn in the wrong place, an empty or near-empty frame when it should have built, a missing icon (a gap where one should be), elements in the source line's or quill's corner.
  - Readability: anything under about 26 px at full size, low contrast, too many words.
  - Design: does it actually show the brief's idea as a picture, or is it a slide of text? Is there one clear focus, a strong composition, depth and light, purposeful colour? Is the end frame complete and balanced?
  - Facts: every name, number, date and place exactly as in the FACTS; nothing invented.
  - Motion (from the stills over time and the code): does it build in the first few seconds, and does the finished picture keep a gentle ambient loop going (a pulse, a shimmer, a drift) rather than freezing?

If it is good enough to air, reply with exactly: VERDICT: OK
Otherwise reply with: VERDICT: FIX, a short list of what is wrong, then ONE fenced code block (\`\`\`js … \`\`\`) with the complete corrected function body. Fix the real problems; keep what works.

${KIT_DOC}`;

// The code from a reply: the fenced block, or what follows an opening fence
// that was never closed (a reply cut off at its length limit), or the whole
// reply when it is plainly bare code.
const codeOf = (text) => {
  const t = String(text || "");
  const closed = t.match(/```[ \t]*(?:js|javascript|jsx)?[ \t]*\r?\n([\s\S]*?)```/i);
  if (closed && /draw/.test(closed[1])) return closed[1].trim();
  const open = t.match(/```[ \t]*(?:js|javascript|jsx)?[ \t]*\r?\n([\s\S]*)$/i);
  if (open && /draw/.test(open[1])) return open[1].trim();
  if (/return\s*\{[\s\S]*draw/.test(t) && !/```/.test(t)) return t.trim();
  return null;
};

const describe = (g, dur) => [
  `THE MOMENT IT PLAYS OVER (narration): "${g.covers || ""}"`,
  `DURATION: about ${Math.round(dur)} seconds`,
  `BRIEF: ${g.brief || g.title || ""}`,
  `FACTS (the only facts you may show):\n${(Array.isArray(g.facts) ? g.facts : [g.facts]).filter(Boolean).map((f) => `  - ${f}`).join("\n") || "  (none beyond the narration)"}`,
  `SOURCE: ${g.source || "(none)"}`,
  g.half ? "LAYOUT: half screen. The source clip plays in the left half of the frame (x 0–960, y 270–810), so draw everything in the right half only (x 1010–1800), on the house background." : "",
].filter(Boolean).join("\n\n");

// stills: early, mid-build, the finished frame, and one inside the hold after it
const at = (dur) => [Math.min(1.2, dur * 0.2), Math.min(3.2, dur * 0.5), Math.max(0.5, dur - 0.4), dur + 1.5];

async function tryRun(code, dur) {
  try { return { shots: await stills(code, {}, dur, at(dur)) }; }
  catch (e) { return { error: (e && e.message) || String(e) }; }
}

// The layout problems the sandbox measured in the stills, as lines for a prompt.
function measuredText(shots) {
  const lines = [];
  (shots || []).forEach((s) => (s.issues || []).forEach((i) => lines.push(`  - at ${s.t.toFixed(1)} s: ${i}`)));
  return lines.slice(0, 16).join("\n");
}

// Design one custom animation. Returns { code, note } or throws.
export async function designCustom(g, { dur = 8, transcript = "", note = "", previous = "", apiKey, model, signal, onStatus } = {}) {
  const ask = (system, content, maxTokens = 20000) => streamAndParse({ system, messages: [{ role: "user", content }], model, apiKey, maxTokens, maxSearches: 0, signal });
  const context = `${describe(g, dur)}${transcript ? `\n\nFROM THE SOURCE (context only; facts come from FACTS):\n${String(transcript).slice(0, 6000)}` : ""}`;
  onStatus && onStatus(`Designing “${g.title || "animation"}”…`);
  const first = await ask(DESIGNER_RULES, `${context}${previous ? `\n\nTHE LAST VERSION (make a new one${note ? "" : " with a different idea"}):\n\`\`\`js\n${previous}\n\`\`\`` : ""}${note ? `\n\nTHE EDITOR'S NOTE FOR THIS VERSION: ${note}` : ""}`);
  let code = codeOf(first.text);
  if (!code) {
    // once more, asking plainly for the code and nothing else, and shorter
    onStatus && onStatus(`Asking again for “${g.title || "animation"}”…`);
    const again = await ask(DESIGNER_RULES, `${context}\n\nReply with ONLY the code: one fenced \`\`\`js block holding the function body, ending with "return { seconds, draw };". No explanation. Keep it under 200 lines.`);
    code = codeOf(again.text);
  }
  if (!code) throw new Error("The designer didn't return usable code twice. Try Design it again.");

  // make it run: up to two fixes for errors
  let run = await tryRun(code, dur);
  for (let i = 0; i < 2 && run.error; i++) {
    onStatus && onStatus(`Fixing an error in “${g.title || "animation"}”…`);
    const fix = await ask(DESIGNER_RULES, `${context}\n\nThis code fails when it runs:\n\`\`\`js\n${code}\n\`\`\`\n\nTHE ERROR:\n${run.error}\n\nReturn the corrected function body.`);
    const next = codeOf(fix.text);
    if (!next) break;
    code = next; run = await tryRun(code, dur);
  }
  if (run.error) throw new Error(`The animation code doesn't run: ${run.error.split("\n")[0]}`);

  // look at it and fix what's wrong, once
  onStatus && onStatus(`Checking “${g.title || "animation"}”…`);
  const times = at(dur);
  const images = run.shots.map((s) => [{ type: "text", text: `Still at ${s.t.toFixed(1)} s:` }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: s.url.split(",")[1] } }]).flat();
  const measured = measuredText(run.shots);
  const review = await streamAndParse({
    system: REVIEW_RULES,
    messages: [{ role: "user", content: [{ type: "text", text: `${describe(g, dur)}\n\nTHE CODE:\n\`\`\`js\n${code}\n\`\`\`\n\nStills at ${times.map((t) => `${t.toFixed(1)} s`).join(", ")} follow.${measured ? `\n\nMEASURED BY THE APP (exact, from the drawn text; each one must be fixed, so the verdict cannot be OK while any remain):\n${measured}` : ""}` }, ...images] }],
    model, apiKey, maxTokens: 20000, maxSearches: 0, signal,
  });
  const verdict = /VERDICT:\s*OK/i.test(review.text) && !measured ? "ok" : "fix";
  let notes = "";
  if (verdict === "fix") {
    const fixed = codeOf(review.text);
    notes = String(review.text || "").split("```")[0].replace(/VERDICT:\s*FIX/i, "").trim().slice(0, 600);
    if (fixed) {
      const again = await tryRun(fixed, dur);
      if (!again.error) { code = fixed; run = again; }
    }
    // text the app still measures as overlapping or off the frame: one more, narrower fix
    const left = measuredText(run.shots || []);
    if (left) {
      onStatus && onStatus(`Fixing the layout of “${g.title || "animation"}”…`);
      const fix = await ask(DESIGNER_RULES, `${context}\n\nTHE CODE:\n\`\`\`js\n${code}\n\`\`\`\n\nThe app measured these layout problems in the drawn frames. Fix every one, changing nothing else: move, shorten, wrap (maxWidth) or resize the text, or move what it collides with.\n${left}\n\nReturn the corrected function body.`);
      const next = codeOf(fix.text);
      if (next) { const r2 = await tryRun(next, dur); if (!r2.error) code = next; }
    }
  }
  return { code, note: verdict === "ok" ? "Checked: good to air." : `Checked and fixed: ${notes}` };
}

// Several at once, a few at a time. Each graphic gets .code or .designError.
export async function designAll(graphics, opts) {
  const queue = graphics.slice();
  let done = 0;
  const worker = async () => {
    while (queue.length) {
      const g = queue.shift();
      try {
        const r = await designCustom(g, { ...opts, dur: g._dur || 8, onStatus: (s) => opts.onStatus && opts.onStatus(`${s} (${done + 1} of ${graphics.length})`) });
        g.code = r.code; g.designNote = r.note; delete g.designError;
      } catch (e) {
        if (opts.signal && opts.signal.aborted) throw e;
        g.designError = (e && e.message) || "Couldn't design this animation.";
      }
      done += 1;
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}
