// The motion designer: writes a custom animation as code for one brief, runs
// it in the sandbox, looks at stills of it, and fixes what's wrong.

import { streamAndParse } from "../ai";
import { stills, changesAt } from "./sandbox";
import { prepareGeo, describeGeo } from "./geo";
import { estimateCues } from "../voPlan";

const KIT_DOC = `THE KIT (the only things you may use besides the canvas 2D API on ctx)
  kit.W = 1920, kit.H = 1080, kit.FPS = 30
  kit.colors: bg0 "#17131A", bg1 "#0B0A0D", white, soft (72% white), faint (45% white), dim (18% white), red "#E3261E", redBright "#FF4A3D", blue "#2F5BFF", blueBright "#4F7BFF", peach "#FF9A6B", panel "#1C181D", panelEdge "#2E282F", paper "#EDE6D9", paperInk "#1A1714"
  kit.font(weight, size) / kit.serif(weight, size) → a ctx.font string (Figtree sans; Source Serif for quotes and documents)
  kit.ease.push / out / outQuart / inOut / in / back / spring / linear (x 0..1 → 0..1); push is the house arrival curve (cubic-bezier 0.16, 1, 0.3, 1), kit.step(t, start, duration) → 0..1, kit.clamp, kit.lerp(a, b, p)
  kit.rand(seed) → a function giving the same sequence every time (never use Math.random); kit.noise(x, seed) smooth 0..1
  kit.hexA("#E3261E", 0.4) → rgba string
  kit.background(ctx) — the house background; call it first in every frame
  kit.glow(ctx, x, y, radius, color, strength 0..1, squash) — a soft pool of light behind the focus
  kit.text(ctx, str, { x, y, size, weight, color, align, maxWidth, lineHeight, serif, alpha, maxLines, tracking, upper, baseline }) → { width, height, lines, size } — wraps inside maxWidth, and sets the text smaller (down to about half size) rather than drop words when it needs more than maxLines, so give it room; y is the top of the first line by default
  kit.fit(ctx, str, maxWidth, size, weight, min, serif) → the largest size that fits one line
  kit.kicker(ctx, str, x, y, { alpha, color, size }) — small red letter-spaced label
  kit.num(value, decimals, { prefix, suffix }) → "12,345.6"
  kit.roundRect(ctx, x, y, w, h, r) (a path), kit.panel(ctx, x, y, w, h, { alpha, fill, edge, radius }) — a glass card
  kit.path(ctx, [[x, y], …], progress 0..1, { color, width, dash }) → draws a line up to progress, returns its tip
  kit.arrow(ctx, x1, y1, x2, y2, { progress, color, width, head })
  kit.ring(ctx, x, y, radius, progress 0..1, { color, width }) — a call-out circle that draws itself around something
  kit.stagger(i, start, gap = 0.12) → the start time of the i-th item in a staggered row
  BUILDING BLOCKS (well-made common pieces; use them as parts of your own design, styled and placed for this moment, never as the whole idea):
    kit.arc(ctx, x1, y1, x2, y2, { progress, lift 0.25, flip, color, width, dash, head }) → a curved route or flow drawn to progress; returns its tip
    kit.bars(ctx, t, { x, y, w, rowH, labelW, items: [{ label, value, color, note }], max, start, gap, dur, highlight, prefix, suffix, decimals }) → horizontal bars that grow in turn with labels and counting values; returns each row's { x, y, w, h }
    kit.timeline(ctx, t, { x, y, w, start, draw, labelW, events: [{ date, label, at 0..1, start, color }] }) → a time axis that draws itself with events popping in, labels alternating above and below; returns each event's { x, y }
  kit.icon(ctx, name, cx, cy, size, { color, alpha }) — any Phosphor icon (about 1,500) by its Phosphor name, duotone, centred: e.g. bird, fish, boat, anchor, drop, waves, fire, factory, gas-pump, police-car, siren, person, users-three, buildings, house, hospital, ambulance, car, train, airplane, money, scales, gavel, newspaper, microphone, shield, warning, flag, globe, map-pin, lifebuoy, first-aid, syringe, heartbeat, thermometer, lightning, wind, tree, mountains, paw-print, leaf. kit.hasIcon(name) says whether one exists; a missing one draws nothing
  kit.cue(phrase, fallback) → when the narrator says these words, in seconds from the animation's start (the first word's time; phrase copied from the narration, case and punctuation ignored; fallback if it isn't found). kit.cue.end → when the last word is said
  kit.geo — real geography, when the animation has a MAP (see MAPS):
    kit.geo.ready (true when there is a map), kit.geo.base(ctx, { alpha }) draws the real map image filling the frame (OpenStreetMap, no labels; credit added automatically)
    kit.geo.places → [{ name, x, y }] at their true positions; kit.geo.place(name) → one of them
    kit.geo.project(lon, lat) → [x, y] for a coordinate given in the FACTS
    kit.geo.region(ctx, name, { fill, fillAlpha, stroke, width, progress }) draws a real state or country outline (progress draws the stroke on)
    kit.geo.zoom(ctx, x, y, scale) pushes in on a point (inside ctx.save()/restore(); draw the base map and what sits on it after it)
  kit.finish(ctx, t, { source, sourceX, vignette, grain }) — vignette, film grain, "Source: …" and the quill; call it LAST in every frame`;

const DESIGNER_RULES = `You are the motion designer for Founding Press, a YouTube channel that makes explainer videos about the news: what happened, how it works and why it matters. You design ONE animation for a moment in a voice-over explainer, and you build it as JavaScript that draws each frame on a 1920x1080 canvas.

THE BAR
  The best explainer channels and graphics desks: Vox, Kurzgesagt, Johnny Harris, Wendover Productions, The New York Times, Bloomberg, the BBC. If it wouldn't survive in one of their videos, it isn't done. An animation's job is to make something click: the viewer understands in three seconds, as a picture, what the narration takes fifteen to say.

ONE IDEA, BUILT IN BEATS, RICH IN DETAIL
  - One idea per animation, but not one element. Like the best explainers, the frame is a small world that builds up as the narrator speaks: a subject drawn with care (a coastline with its bays and beaches, a ship in cross-section with its tanks, a field of birds), then layer on layer of what explains it: the data, the annotations, the comparison, the scale, the second thing that changes how the first one looks.
  - Build it in beats that follow the narration: usually two to four. Each beat adds something new or transforms what's there (the samples appear; the traces draw; they slide together; MATCH; the tally of samples fills). By the end the frame is dense with meaning, yet the eye always knows where to look, because each new beat is the brightest, largest or only moving thing at its moment and what came before dims a little.
  - Depth and craft: a lit focus and supporting layers behind it, fine secondary detail (tick marks, small labels, gridlines, texture, a dashed ghost of where something started, a scale bar), real proportions. Detail that rewards a second look, never clutter that hides the point.
  - The subject is drawn, not described: shapes, icons, maps and data you construct. Never a slide of text, bullet points or a stack of sentences, and never one small object floating in an empty frame.
  - Shared elements move rather than being redrawn: a number or a marker that matters in two beats travels from one place to the other. Premium motion is one thing growing or turning into another, never a fade from one picture to a different picture.

THE HOUSE LOOK (Founding Press)
  - The dark house background, kit.background. White for the main subject; red for the focus, danger or the thing that changed; blue for contrast or the other side; peach sparingly. At most three colours at once, and every colour means something.
  - Flat, clean, stylised vector drawing with consistent line weights; shapes with a sense of depth (a lit focus with kit.glow behind it, supporting elements dimmer, a soft shadow or a frosted kit.panel). Icons for small objects.
  - Type: Figtree. A headline, if it helps, 72 to 110 px weight 600; the hero number 140 px or more; labels 30 to 40 px; nothing under 28 px (small secondary labels and tick marks may be 24 px). Words are for labels, numbers and short headings; around 35 words on screen at most by the final beat. Labels sit right next to what they label. A short kicker above a headline is optional.
  - Grids and rows are symmetrical: equal sizes, equal gaps. A lopsided layout reads as a mistake.

TIMED TO THE NARRATION
  - When a STORYBOARD is given, it is the plan: one beat per entry, in order, each entering at kit.cue(its words) - 0.15, and what each beat shows is what those words are about. Only a base layer (the map, the stage the beats build on) is there before the first beat. Everything else comes in at its own beat, never earlier, so the picture follows the voice.
  - The animation plays over the narration line above, and the viewer hears it while watching. Each element that the narration names arrives as its words are said: start its entrance a beat before its cue, const tPin = kit.cue("Monterey", 2.0) - 0.15. Elements arrive in the order the narrator says them.
  - Copy cue phrases from the narration exactly as written there ("four hundred twenty one" if that is how it's written, not "421"); use one to three distinctive words. Always give a fallback time.
  - Things the narration doesn't name (the base map, the hero's ghost, supporting marks) arrive in reading order around the cued ones; the hero or its ghost is still on screen from the first frame.
  - Compute cue times once at the top (const T = { pin: kit.cue("Monterey", 2), count: kit.cue("four hundred", 3) }) and use them in draw. Never hard-code the times from the NARRATION TIMING list: they change when the real voice is recorded, and kit.cue follows them.

MOTION
  - Something is on screen from the first frame: by 0.3 s the hero (or its ghost) is already there. An empty opening second gets cut by the editor.
  - Elements that aren't cued arrive in reading order, staggered by a beat (0.08 to 0.15 s apart), never all at once (that reads as a slide transition).
  - Easing: kit.ease.push (fast start, long soft landing) for things arriving and growing; kit.ease.inOut for things travelling from A to B; a spring with a small settle only for something physical landing. Never linear, except a counter or a line being drawn at constant speed.
  - Lines and routes are drawn on (kit.path with progress), never switched on. A marker circle draws itself around the thing it calls out (kit.ring), then its label appears.
  - Numbers count up to their exact value (kit.num), never jump.
  - The finished frame stays alive in the hold: calm loops on the focus and gentle life in the layers (a pulse, rings rippling from markers, particles drifting, a shimmer along a slick, light breathing), never anything that pulls the eye away from the point.

EXPLAINER MOVES THAT WORK
  Pick the one that makes THIS idea click; vary them across a video.
  - How it works: the mechanism drawn step by step (a valve opening, oil seeping from a hull, money moving between accounts), each step appearing as the narration reaches it, with the current step lit.
  - Cutaway or cross-section: open the thing up to show what's inside or underneath (a ship on the seafloor with its tanks, layers of rock, the floors of a building).
  - Zoom from big to small (or back): start wide (the coast, the country, the whole system), then push in to the one place or part that matters, so the viewer always knows where they are.
  - Scale made visible: the number drawn to its true proportion (100 birds as 100 marks, a distance as a ruler along a coast), or compared to something familiar the facts give (a length in football fields, a weight in cars).
  - Comparison: two or three things side by side at the same scale, so the difference is obvious without reading.
  - Route, flow or spread: a line drawn from one place to another, a pulse travelling along a connection and the node it reaches answering, a shape growing across a map-like drawing.
  - Change over time: the same object at two moments with a date chip that flips, or a timeline treated as a physical path the viewer travels along.
  - Call-out: a ring draws around one thing inside a picture, then its label.
  - Counter: a number that grows to its exact value, with what it counts drawn beside it.
  - Grid: many identical tiles, then one breaks the pattern or lights up.
  - The open question: what is known drawn as a picture, with a clear gap (a question mark, a dashed outline) where the answer will go.

NEVER
  - Typewriter text, text that bounces, glow or gradients on text, outlines on text.
  - Emoji, clip art, grey placeholder bars, fake UI, real logos of brands or outlets.
  - A table of text, bullet points, or a stack of sentences.
  - Fading everything out at the end, or anything snapping or jumping.
  - Saying "the reason" or "caused by" in on-screen text when the facts only support "one reason" or a link.

MAPS
  When the brief has a MAP, kit.geo holds the real geography and the places at their true positions. Build the design on it:
  - Draw kit.geo.base(ctx) first (dim it with alpha 0.5 to 0.8 so your drawing reads on top), then everything that sits on the map.
  - Never draw a coastline, border, river or landmass yourself. The geography comes only from kit.geo: the base image and kit.geo.region outlines.
  - Put every marker, label, route and highlight at its kit.geo position. A place that couldn't be found stays off the map.
  - Never measure or label a distance yourself. Show a distance only when it is in the FACTS, worded exactly as given.
  - Make the map explain, not just locate: light up the region that matters, draw the route or the spread, ring the one place, count what happened there, push in from the wide view to the place (kit.geo.zoom). Labels sit next to their markers, large enough to read.

FACTS
  Every name, number, date, place and quote on screen comes from the FACTS you are given, exactly as written. Nothing invented to fill a gap; a scale or a count drawn to the true proportion. If a fact you'd like isn't given, design without it. Put the source in kit.finish(ctx, t, { source }).

HOW TO WRITE IT
  - Write the BODY of a function that receives (kit, data). Prepare everything once at the top (geometry, positions, random values via kit.rand), then return { seconds, draw }, where draw(ctx, t, dur) draws the whole frame for time t (seconds) from scratch. The frame must depend only on t — no state carried between calls, no Math.random, no Date.
  - Timing: every element is in place by about 70% of seconds. From then on the finished picture stays up and readable and KEEPS MOVING in a gentle loop: the focus pulses or glows softly, a slick or a line shimmers, particles drift, markers ripple outward, the light breathes. Write this ambient motion as a function of t (Math.sin(t * …), (t * speed) % 1) so it never stops and never jumps. draw is called for t beyond seconds too (the export runs 2 seconds past it, so the editor can hold the shot); at those times everything stays in its final place while the loop keeps going. Nothing new enters in the last 30%, nothing exits or fades out, and nothing breaks or snaps when t passes seconds.
  - Text is drawn on top of everything automatically, whatever order you draw in, so don't plan shapes to cover text. Keep every piece of text clear of other text, and of the shapes it sits beside, by giving it its own space.
  - Frame safety: keep everything inside x 120–1800 and y 90–960; the bottom-left is kept for the source line (y about 1000) and the bottom-right for the quill. Text never overlaps text and never runs off the frame — use maxWidth and kit.fit.
  - Start every frame with kit.background(ctx) and end with kit.finish(ctx, t, { source }). Use ctx.save()/ctx.restore() around transforms and alpha.
  - Only the canvas 2D API and the kit. No DOM, no network, no images except kit icons, no async, no ctx.filter, no shadowBlur over large areas. It must draw a frame in under about 25 ms: keep it to a few thousand shapes per frame at most.
  - Plain modern JavaScript, readable, up to about 400 lines: spend them on craft and detail, not on boilerplate.

${KIT_DOC}

Reply with ONE fenced code block (\`\`\`js … \`\`\`) holding the function body, ending with "return { seconds: N, draw };" — and nothing else.`;

// The animator decides: no house look, no style or motion direction. Only
// what keeps it correct and usable stays: the facts, real geography, timing
// to the narration, and the technical rules of the canvas.
const section = (name) => { const i = DESIGNER_RULES.indexOf(`\n${name}\n`); if (i < 0) return ""; const j = DESIGNER_RULES.indexOf("\n\n", i + name.length + 2); return DESIGNER_RULES.slice(i + 1, j < 0 ? undefined : j); };
const FREE_RULES = `You are a motion designer. You design ONE animation for a moment in a YouTube explainer video about the news, and you build it as JavaScript that draws each frame on a 1920x1080 canvas.

THE LOOK IS YOURS
  You decide everything about how it looks and moves: the concept, the visual style, the colours, the background, the type sizes, the composition and the motion. There is no house style to follow. Make whatever best explains this moment and is best to watch.

${section("TIMED TO THE NARRATION")}

${section("MAPS")}

${section("FACTS")}

HOW TO WRITE IT
  - Write the BODY of a function that receives (kit, data). Prepare everything once at the top, then return { seconds, draw }, where draw(ctx, t, dur) draws the whole frame for time t (seconds) from scratch. Use kit.rand for anything random (never Math.random), so every frame is the same each time it's drawn.
  - Every element is in place by about 70% of seconds; after that the picture stays up and readable. It must keep drawing correctly for times past seconds too (the video holds the last moment for two seconds).
  - Text is drawn on top of everything automatically. Keep every piece of text clear of other text and inside the frame (use maxWidth).
  - Keep the bottom-left corner (around y 1000) free for the source line and the bottom-right for the channel's mark. Paint your own background, or use kit.background(ctx). End every frame with kit.finish(ctx, t, { source }).
  - Only the canvas 2D API and the kit. No DOM, no network, no images except kit icons, no async, no ctx.filter. It must draw a frame in under about 25 ms.
  - Plain modern JavaScript, up to about 400 lines.

${KIT_DOC}

Reply with ONE fenced code block (\`\`\`js … \`\`\`) holding the function body, ending with "return { seconds: N, draw };" — and nothing else.`;


const REVIEW_RULES = `You are the art director checking an animation before it goes into a Founding Press video. You get the brief, the facts, the code, and stills from the animation at the times given.

Look hard at the stills (and the small copy of the finished frame) and check, in this order:
  - Broken: text cut off or running off the frame, text overlapping text or a shape, something drawn in the wrong place, a missing icon (a gap where one should be), elements in the source line's or quill's corner. Anything listed under MEASURED BY THE APP is certain and must be fixed.
  - The first frame: is the hero (or its ghost) already on screen in the earliest still? An empty or near-empty opening fails.
  - The idea: pause on the finished frame. Does the point of the brief read from that single still, as a picture, without the narration? Is it rich (a drawn subject with layers of data and annotation that explain it) or thin (one shape and a label, small things floating in empty space, a slide of text)? Thin fails: add the layers the facts support.
  - Thumbnail test: in the small copy, can you still tell what it shows and read the key number or label? If not, the hero or the type is too small.
  - Craft: symmetrical grids and equal gaps; labels next to what they label; type at house sizes (nothing under 28 px); at most three colours, each meaning something; depth and light; no typewriter text, bouncing text, glow or gradients on text, emoji or clip art.
  - Narration timing (from the code): every element the narration names enters at its kit.cue, in the order it is said, never at hard-coded times.
  - Motion (from the stills over time and the code): elements arriving with a stagger, one clear change, lines drawn on rather than switched on, house easing (not linear), and a calm loop keeping the finished picture alive in the hold rather than freezing.
  - Facts: every name, number, date and place exactly as in the FACTS; nothing invented; no causal claim the facts don't support.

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

// What the animation may print as its source: the outlet or publication,
// never our own working references. "CNN transcript, Anchor 3 (00:02:21-…)"
// is how the planner found a fact, not something a viewer should read.
const TIMECODE = /\d{1,2}:\d{2}(?::\d{2})?(?::\d{2})?/;
export function onScreenSource(src, outlet = "") {
  const out = [];
  const add = (x) => { const v = String(x || "").replace(/\s+/g, " ").replace(/^[\s,;:.–—-]+|[\s,;:.–—-]+$/g, "").trim(); if (v && !out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v); };
  String(src || "").split(/;|\s+and\s+(?=[A-Z])|\n/).forEach((part0) => {
    let part = part0.replace(/\([^)]*\)/g, (m) => (TIMECODE.test(m) || /transcript|speaker|anchor|script/i.test(m) ? "" : m));
    const fromTranscript = /transcript|\b(speaker|anchor|reporter|host|guest)\s*\d+\b/i.test(part0) || TIMECODE.test(part0);
    part = part.replace(/,?\s*as (cited|reported|quoted) in the (script|transcript)/ig, "")
      .replace(/\b(speaker|anchor|reporter|host|guest)\s*\d+\b/ig, "")
      .replace(/\b(interview )?transcript\b/ig, "")
      .replace(new RegExp(TIMECODE.source + "(\\s*[-–]\\s*" + TIMECODE.source + ")?", "g"), "");
    if (/^\s*(the )?(script|narration|our script)\s*$/i.test(part)) return; // our own script is no source
    if (fromTranscript) { if (outlet) add(outlet); else if (/[A-Za-z]{3}/.test(part)) add(part.replace(/,.*$/, "")); return; }
    add(part.replace(/\b(report|reporting)\b$/i, (m) => m));
  });
  return out.join("; ").slice(0, 120);
}

const describe = (g, dur) => { const onScreen = onScreenSource(g.source, g._outlet); return [
  `THE MOMENT IT PLAYS OVER (narration): "${g.covers || ""}"`,
  `DURATION: about ${Math.round(dur)} seconds`,
  `BRIEF: ${g.brief || g.title || ""}`,
  Array.isArray(g.beats) && g.beats.length ? `STORYBOARD (build exactly these beats, in this order; each one starts as its words are spoken, at kit.cue(those words) - 0.15, and nothing in a beat appears before its words):\n${g.beats.map((b, i) => `  ${i + 1}. at "${b.at}": ${b.show || ""}`).join("\n")}` : "",
  `FACTS (the only facts you may show):\n${(Array.isArray(g.facts) ? g.facts : [g.facts]).filter(Boolean).map((f) => `  - ${f}`).join("\n") || "  (none beyond the narration)"}`,
  `SOURCE LINE ON SCREEN: ${onScreen ? `kit.finish(ctx, t, { source: ${JSON.stringify(onScreen)} }) — exactly this, nothing added` : "none: call kit.finish(ctx, t, {}) with no source"}`,
  g.half ? "LAYOUT: half screen. The source clip plays in the left half of the frame (x 0–960, y 270–810), so draw everything in the right half only (x 1010–1800), on the house background." : "",
].filter(Boolean).join("\n\n"); };

// The narration's words with when each is spoken, for the designer to cue from.
const describeCues = (cues) => (cues && cues.length
  ? `\n\nNARRATION TIMING (seconds from the animation's start; estimated now, the real voice's timing replaces it when the audio is made, so cue by the words with kit.cue, never by these numbers):\n  ${cues.map((c) => `${c.w} ${c.t.toFixed(1)}`).join(" · ")}`
  : "");

// stills: early, mid-build, the finished frame, and one inside the hold after it
// stills: the opening, early build, mid-build, the finished frame, and one inside the hold after it
const at = (dur) => [0.3, Math.min(1.2, dur * 0.2), Math.min(3.2, dur * 0.5), Math.max(0.5, dur - 0.4), dur + 1.5];

async function tryRun(code, dur, data = {}) {
  // the whole timeline is drawn once too (cheap, local), so an error at any moment is caught and fixed here
  try { return { shots: await stills(code, data, dur, at(dur), { sweep: dur + 2 }) }; }
  catch (e) { return { error: (e && e.message) || String(e) }; }
}

// A small copy of a still, for the thumbnail test.
async function shrink(url, width) {
  try {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement("canvas"); c.width = width; c.height = Math.round((width * 9) / 16);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85);
  } catch (e) { return null; }
}

// The storyboard, checked for free: is each beat's moment cued in the code,
// and does the picture visibly change when its words are spoken?
const nwords = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9$%.\s]/g, " ").replace(/\s+/g, " ").trim().split(" ").filter(Boolean).map((w) => w.replace(/\.$/, ""));
function cueTime(cues, phrase) {
  const want = nwords(phrase);
  const words = (cues || []).map((c) => nwords(c.w).join(" "));
  for (let i = 0; want.length && i + want.length <= words.length; i++) {
    let ok = true;
    for (let k = 0; k < want.length; k++) if (words[i + k] !== want[k]) { ok = false; break; }
    if (ok) return +cues[i].t || 0;
  }
  return null;
}
async function beatProblems(code, g, cues, dur, data) {
  const beats = Array.isArray(g.beats) ? g.beats.filter((b) => b && b.at) : [];
  if (beats.length < 2) return [];
  const cued = [...code.matchAll(/kit\.cue\s*\(\s*(["'`])([^"'`]+)\1/g)].map((m) => nwords(m[2]).join(" "));
  const out = [];
  const timed = [];
  beats.forEach((b, i) => {
    const w = nwords(b.at);
    const head = w.slice(0, 2).join(" ");
    if (!cued.some((c) => c.includes(head) || head.includes(c))) out.push(`Beat ${i + 1} ("${b.at}": ${b.show || ""}) isn't cued: start it at kit.cue("${b.at}", fallback) - 0.15.`);
    const t = cueTime(cues, b.at);
    if (t != null && t > 0.4) timed.push({ i, b, t });
  });
  if (timed.length) {
    try {
      const ch = await changesAt(code, data, dur, timed.map((x) => x.t));
      ch.forEach((c, k) => { if (c.change < Math.max(0.004, c.noise * 1.6 + 0.002)) { const { i, b, t } = timed[k]; out.push(`At beat ${i + 1} ("${b.at}", about ${t.toFixed(1)} s) nothing visibly changes on screen. Make "${b.show || "this beat"}" enter there, clearly.`); } });
    } catch (e) { /* drawing errors are caught elsewhere */ }
  }
  return out;
}

// The layout problems the sandbox measured in the stills, as lines for a prompt.
function measuredText(shots) {
  const lines = [];
  (shots || []).forEach((s) => (s.issues || []).forEach((i) => lines.push(`  - at ${s.t.toFixed(1)} s: ${i}`)));
  return lines.slice(0, 16).join("\n");
}

// Design one custom animation. Returns { code, note } or throws.
export async function designCustom(g0, { dur = 8, transcript = "", note = "", previous = "", apiKey, model, signal, onStatus, lean = false, outlet = "", free = false } = {}) {
  const RULES = free ? FREE_RULES : DESIGNER_RULES;
  const g = { ...g0, _outlet: outlet };
  const ask = (system, content, stage = "Animation: design", maxTokens = 20000) => streamAndParse({ system, messages: [{ role: "user", content }], model, apiKey, maxTokens, maxSearches: 0, signal, stage });
  // real geography first, so the design is built on it
  let geo = null;
  if (g.map) { onStatus && onStatus(`Drawing the map for “${g.title || "animation"}”…`); try { geo = await prepareGeo(g); } catch (e) { geo = null; } }
  // when each narrated word lands (estimated now; the real voice's timing replaces it at render)
  const cues = Array.isArray(g.cues) && g.cues.length ? g.cues : estimateCues(g.covers || "", dur);
  const data = { ...(geo ? { geo } : {}), cues };
  const context = `${describe(g, dur)}${describeCues(cues)}${describeGeo(geo)}${transcript ? `\n\nFROM THE SOURCE (context only; facts come from FACTS):\n${String(transcript).slice(0, 6000)}` : ""}`;
  onStatus && onStatus(`Designing “${g.title || "animation"}”…`);
  const first = await ask(RULES, `${context}${previous ? `\n\nTHE LAST VERSION (make a new one${note ? "" : " with a different idea"}):\n\`\`\`js\n${previous}\n\`\`\`` : ""}${note ? `\n\nTHE EDITOR'S NOTE FOR THIS VERSION: ${note}` : ""}`);
  let code = codeOf(first.text);
  if (!code) {
    // once more, asking plainly for the code and nothing else, and shorter
    onStatus && onStatus(`Asking again for “${g.title || "animation"}”…`);
    const again = await ask(RULES, `${context}\n\nReply with ONLY the code: one fenced \`\`\`js block holding the function body, ending with "return { seconds, draw };". No explanation. Keep it under 200 lines.`, "Animation: asking again");
    code = codeOf(again.text);
  }
  if (!code) throw new Error("The designer didn't return usable code twice. Try Design it again.");

  // make it run: up to two fixes for errors
  let run = await tryRun(code, dur, data);
  for (let i = 0; i < 2 && run.error; i++) {
    onStatus && onStatus(`Fixing an error in “${g.title || "animation"}”…`);
    const fix = await ask(RULES, `${context}\n\nThis code fails when it runs:\n\`\`\`js\n${code}\n\`\`\`\n\nTHE ERROR:\n${run.error}\n\nReturn the corrected function body.`, "Animation: fixing an error");
    const next = codeOf(fix.text);
    if (!next) break;
    code = next; run = await tryRun(code, dur, data);
  }
  if (run.error) throw new Error(`The animation code doesn't run: ${run.error.split("\n")[0]}`);

  // lean: no art-director call. The app's own measurements (free) decide
  // whether one layout fix is needed.
  if (lean) {
    const left = measuredText(run.shots || []);
    // timed to the words: the code has to read the narration's cues, not fixed seconds
    const untimed = cues.length > 1 && !/kit\.cue\s*\(/.test(code);
    const beatsOff = untimed ? [] : await beatProblems(code, g, cues, dur, data);
    if (!left && !untimed && !beatsOff.length) return { code, note: "Measured: no overlaps or text off the frame; each beat lands on its words." };
    onStatus && onStatus(`Fixing “${g.title || "animation"}”…`);
    const problems = [left ? `The app measured these layout problems in the drawn frames. Fix every one: move, shorten, wrap (maxWidth) or resize the text, or move what it collides with.\n${left}` : "", untimed ? "It isn't timed to the narration: it never calls kit.cue. Build the STORYBOARD: each beat enters at kit.cue(its words, fallback) - 0.15, in order, with the times computed once at the top." : "", beatsOff.length ? `The storyboard isn't followed:\n${beatsOff.join("\n")}` : ""].filter(Boolean).join("\n\n");
    const fix = await ask(RULES, `${context}\n\nTHE CODE:\n\`\`\`js\n${code}\n\`\`\`\n\n${problems}\n\nChange nothing else. Return the corrected function body.`, (untimed || beatsOff.length) && !left ? "Animation: timing fix" : "Animation: layout fix");
    const next = codeOf(fix.text);
    if (next) {
      const r2 = await tryRun(next, dur, data);
      if (!r2.error) {
        code = next;
        const stillOff = /kit\.cue\s*\(/.test(code) ? (await beatProblems(code, g, cues, dur, data)).length : 1;
        return { code, note: measuredText(r2.shots) ? "Fixed in part; check the text placement." : stillOff ? "Layout clean, but some beats don't land on their words; check the timing." : "Fixed: no overlaps, each beat lands on its words." };
      }
    }
    return { code, note: left ? "Some text overlaps or runs off the frame; check it before using." : "Some beats don't land on their words; Redesign if it's out of step." };
  }

  // look at it and fix what's wrong, once
  onStatus && onStatus(`Checking “${g.title || "animation"}”…`);
  const times = at(dur);
  const images = run.shots.map((s) => [{ type: "text", text: `Still at ${s.t.toFixed(1)} s:` }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: s.url.split(",")[1] } }]).flat();
  const measured = measuredText(run.shots);
  const fin = run.shots[run.shots.length - 2];
  if (fin) {
    const small = await shrink(fin.url, 240);
    if (small) images.push({ type: "text", text: "The finished frame at thumbnail size (240 px wide):" }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: small.split(",")[1] } });
  }
  const review = await streamAndParse({
    system: REVIEW_RULES,
    messages: [{ role: "user", content: [{ type: "text", text: `${describe(g, dur)}${describeCues(cues)}${describeGeo(geo)}\n\nTHE CODE:\n\`\`\`js\n${code}\n\`\`\`\n\nStills at ${times.map((t) => `${t.toFixed(1)} s`).join(", ")} follow.${measured ? `\n\nMEASURED BY THE APP (exact, from the drawn text; each one must be fixed, so the verdict cannot be OK while any remain):\n${measured}` : ""}` }, ...images] }],
    model, apiKey, maxTokens: 20000, maxSearches: 0, signal, stage: "Animation: art-director check",
  });
  const verdict = /VERDICT:\s*OK/i.test(review.text) && !measured ? "ok" : "fix";
  let notes = "";
  if (verdict === "fix") {
    const fixed = codeOf(review.text);
    notes = String(review.text || "").split("```")[0].replace(/VERDICT:\s*FIX/i, "").trim().slice(0, 600);
    if (fixed) {
      const again = await tryRun(fixed, dur, data);
      if (!again.error) { code = fixed; run = again; }
    }
    // text the app still measures as overlapping or off the frame: one more, narrower fix
    const left = measuredText(run.shots || []);
    if (left) {
      onStatus && onStatus(`Fixing the layout of “${g.title || "animation"}”…`);
      const fix = await ask(RULES, `${context}\n\nTHE CODE:\n\`\`\`js\n${code}\n\`\`\`\n\nThe app measured these layout problems in the drawn frames. Fix every one, changing nothing else: move, shorten, wrap (maxWidth) or resize the text, or move what it collides with.\n${left}\n\nReturn the corrected function body.`, "Animation: layout fix");
      const next = codeOf(fix.text);
      if (next) { const r2 = await tryRun(next, dur, data); if (!r2.error) code = next; }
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
      // its own number in the list, so four running at once read 1, 2, 3, 4 of 8
      const n = graphics.length - queue.length + 1;
      const g = queue.shift();
      const anim = (state, note) => opts.onAnim && opts.onAnim(n - 1, state, note);
      anim("designing");
      try {
        const r = await designCustom(g, { ...opts, dur: g._dur || 8, onStatus: (s) => {
          if (/^(Fixing|Asking again)/.test(s)) anim("fixing", s);
          else if (/^Checking/.test(s)) anim("checking", s);
          else if (/^Drawing the map/.test(s)) anim("map", s);
          opts.onStatus && opts.onStatus(`${s} (${n} of ${graphics.length}${done ? ` · ${done} done` : ""})`);
        } });
        g.code = r.code; g.designNote = r.note; delete g.designError;
        anim(/check (the|it)|not timed|in part|before using|don't land/i.test(r.note || "") ? "warn" : "done", r.note);
      } catch (e) {
        if (opts.signal && opts.signal.aborted) throw e;
        g.designError = (e && e.message) || "Couldn't design this animation.";
        anim("failed", g.designError);
      }
      done += 1;
    }
  };
  // four at a time: every animation in a video is custom now
  await Promise.all([worker(), worker(), worker(), worker()]);
}
