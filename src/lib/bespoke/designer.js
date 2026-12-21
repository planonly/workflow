// The motion designer: writes a custom animation as code for one brief, runs
// it in the sandbox, looks at stills of it, and fixes what's wrong.

import { streamAndParse } from "../ai";
import { stills, changesAt } from "./sandbox";
import { prepareGeo, describeGeo } from "./geo";
import { estimateCues } from "../voPlan";
import { styleById, STYLES } from "./styles";

// What the animator gets besides the canvas: only plumbing (timing to the
// narration, real geography, the source line). No house look, no ready-made
// pieces: it draws everything itself with the canvas 2D API.
const KIT_DOC = `WHAT YOU HAVE
  The canvas 2D API on ctx, nothing else for drawing. Fonts: "FP Figtree" (weights 400, 500, 600, 700) and "FP Serif" (400, 600), or the generic sans-serif, serif and monospace. The frame starts black each time; paint your own background.
  kit.W = 1920, kit.H = 1080
  kit.rand(seed) → a function giving the same random sequence every time (never use Math.random)
  kit.cue(phrase, fallback) → when the narrator says these words, in seconds from the animation's start (phrase copied from the narration, case and punctuation ignored; fallback if it isn't found). kit.cue.end → when the last word is said
  kit.geo — real geography, when the animation has a MAP:
    kit.geo.ready (true when there is a map), kit.geo.base(ctx, { alpha }) draws the real map image filling the frame (OpenStreetMap, no labels; credit added automatically)
    kit.geo.places → [{ name, x, y }] at their true positions; kit.geo.place(name) → one of them
    kit.geo.project(lon, lat) → [x, y] for a coordinate given in the FACTS
    kit.geo.region(ctx, name, { fill, fillAlpha, stroke, width, progress }) draws a real state or country outline (any name in kit.geo.land too)
    kit.geo.land → the names of every state (US map) or country in view; kit.geo.drawLand(ctx, { fill, stroke, width, except: [names] }) draws them all, so the land can be your own colours instead of the base image
    kit.geo.zoom(ctx, x, y, scale) pushes in on a point (inside ctx.save()/restore(); draw the base map and what sits on it after it)
  kit.finish(ctx, t, { source, vignette: 0, grain: 0, light }) — the source line and the channel's small mark in the bottom-right; call it LAST in every frame, exactly as given under SOURCE LINE ON SCREEN, adding light: true when your background there is light (they are then drawn in dark ink)
  OffscreenCanvas is available: make textures (grain, paper, halftone) and pre-drawn objects ONCE at the top, then drawImage them each frame
  THE PRESS LOOK (style "press", the house style) adds kit.press, its fonts "FP Inter Tight" (500, 700, 800) and "FP Mono" (500, 700) through kit.press.sans(weight, size) and kit.press.mono(weight, size), and in it kit.finish draws the proof (crop marks, slug, logo row, orange edge, source) instead of the mark. In that style: kit.press.frame first, kit.finish last, its helpers for every signature move, and NO serif, Figtree, grain, vignette, glow, paper texture or street map.`;

const RULES = `You are a motion designer making ONE animation for a political explainer on YouTube: the kind of video that explains what happened in politics, how the system works and why it matters. You build it as JavaScript that draws each frame on a 1920x1080 canvas.

THE LOOK
  When a STYLE is given below the brief, it overrides everything else here (fonts, textures, the craft notes): draw in it: its surface, palette, objects, motion and recipe, with your own concept and composition for this moment. When the style is "own", you decide everything: the concept, the look, the colours, the background, the type and the motion. Either way there are no templates: the picture is designed for this one moment.

CLEAR, NOT CROWDED
  - One point per animation, and one focal point on screen at a time. The viewer gets it in three seconds, while also listening.
  - Text is the exception, not the material. At any moment, no more than about 25 words are on screen in total, labels included. Short labels of a few words; no paragraphs, no sentences explaining sentences, no lists of more than three items, no small print, no letter-spaced kicker labels stacked over headings.
  - Show it as a picture: a thing drawn, a count, a scale, a comparison, a route, a before and after, who is connected to whom. Not a slide of cards and panels full of text.
  - Big and few: type large enough to read on a phone (nothing under about 36 px), generous empty space, a few elements rather than many.
  - Beats move the story on: a new beat may clear or replace what came before, or dim it. The frame never has to hold everything that was said.

DEPTH IS IN THE DRAWING, NOT THE TEXT
  Few words never means a bare frame. Spend the effort on the picture, like Kurzgesagt, Vox or a good newspaper graphics desk:
  - Draw the subject itself, as an illustration built from paths: the courthouse with its columns, steps and pediment; the Capitol dome; the chamber with every seat drawn and coloured by party; a person as a clean silhouette at a lectern or a witness table; the document with its lines of type, a seal and a signature; the stack of money at true scale; the border, the plane, the ship. Not dots and lines standing in for things.
  - Build a scene in layers: a background that sets the place (a gradient sky or wall, a floor or horizon, a faint relevant texture: paper, a map, a grid of seats, a skyline), the subject in the middle ground, the labels in front.
  - Light and depth: gradients on shapes, soft shadows under them, a glow behind the focus, things further back dimmer and smaller, perspective where it helps, a slow camera push or drift over the whole animation.
  - Fine detail that rewards a second look, drawn rather than written: windows and columns, the ridges of a seal, tick marks on a scale, the folds of a flag, small figures for scale.
  - A concrete visual idea for the point: two doors and one is barred; a scale that tips; a road that splits and one branch is blocked; a wall of seats filling in. The idea is drawn, and the few words only label it.
  - Write small drawing functions at the top (drawCourthouse, drawPerson, drawSeat) and reuse them; loops make rich detail cheap.

CRAFT (from the best explainer and motion designers; choose what fits, it is not a style)
  - Cards and images, not lines. A single line or bar moving across an empty screen reads as static. Every shot is made of objects: drawn things, paper or glass cards with real content on them, documents, seats, buildings, people, that move in depth with small shadows.
  - One object changing shape, never a fade from one thing to another: a seat count grows into a majority bar; a bill's page folds into a stamp; a map pin opens into the place. A shared element (a name, a number) travels to its new place; it is never duplicated or retyped.
  - Leave a ghost: a faint dashed outline where something started, so the eye sees where it came from and what changed.
  - Depth: layers pulled apart toward one shared vanishing point; the focus forward and sharp, the rest further back, dimmer and smaller; small drop shadows under cards; a slow push-in.
  - Cause and effect visible: a line is drawn by a pulse travelling along it, and the node answers when it arrives (a ring, a brighter fill).
  - Things stage in one after another, each a beat after the last, in reading order. Nothing pops in all at once. Springs with a little overshoot for objects landing; no bouncing text, no typewriter text.
  - Every element carries real content from the FACTS: no grey filler bars, no placeholder cards, no fake UI.
  - Explainer moves that work: a call-out ring drawing itself around one thing, then its label; a grid of identical tiles where one breaks the pattern; a counter that builds as marks; before and after on the same object; two things side by side at true scale; a lens or spotlight over the one line of a document that matters.
  - Texture and finish if it suits the story: paper grain, halftone dots, torn paper edges, film grain, a soft vignette. Grids symmetrical, equal sizes and gaps.
  - Stunning or it isn't done: if the frame wouldn't stop someone scrolling, it needs more picture.

TIMED TO THE NARRATION
  - Each beat in the STORYBOARD starts as its words are spoken: compute its time once at the top with kit.cue(its words, fallback) - 0.15, and nothing in a beat appears before then.
  - Every element is in place by about 70% of seconds; after that the picture stays up and readable, with gentle movement so it never freezes. It must keep drawing correctly for times past seconds too (the video holds the last moment for two seconds).

MAPS
  When there is a MAP, the geography comes only from kit.geo: draw kit.geo.base(ctx) or kit.geo.region outlines, and put every marker and label at its kit.geo position. Never draw a coastline or border yourself, and never measure a distance yourself.

FACTS
  Every name, number, date, place and quote on screen comes from the FACTS exactly as written. Nothing invented to fill space: no made-up headings, labels, case names, section numbers or legal-sounding phrases. If a fact you'd like isn't given, design without it.

HOW TO WRITE IT
  - Write the BODY of a function that receives (kit, data). Prepare everything once at the top, then return { seconds, draw }, where draw(ctx, t, dur) draws the whole frame for time t (seconds) from scratch. The frame depends only on t: no state carried between calls, no Math.random, no Date.
  - Keep everything inside x 100–1820 and y 80–960; the bottom-left (y about 1000) is for the source line and the bottom-right for the channel's mark. Text never overlaps text or runs off the frame: measure it with ctx.measureText and give it room. Text is drawn on top of everything automatically.
  - No DOM, no network, no images, no async, no ctx.filter, no large shadowBlur. Under about 25 ms a frame.
  - Plain modern JavaScript, up to about 450 lines: spend them on the drawing.

${KIT_DOC}

Reply with ONE fenced code block (\`\`\`js … \`\`\`) holding the function body, ending with "return { seconds: N, draw };" — and nothing else.`;

const REVIEW_RULES = `You are checking an animation before it goes into a political explainer video. You get the brief, the facts, the code, and stills from the animation at the times given.

Look hard at the stills (and the small copy of the finished frame) and check, in this order:
  - Broken: text cut off, off the frame or overlapping, something in the wrong place, anything in the source line's or the mark's corner. Anything under MEASURED BY THE APP is certain and must be fixed.
  - Crowded: more than about 25 words on screen at once, panels or cards full of text, more than one thing competing for the eye, small print. Crowded fails: cut it down to the one point.
  - The idea: pause on the finished frame. Does the point read from that one still, as a picture, without the narration?
  - Bare: dots, lines and labels standing in for things, an empty background, no drawn subject, no depth or light. Bare fails: draw the subject as an illustration, set it in a scene with layers, light and detail.
  - Style: when a STYLE is given, the frame must be in it. In the press look that means the near-black plate and grid, the proof chrome from kit.finish, Inter Tight and mono type, orange type blocks, pictures and charts printed in halftone dots (that is the look, never "bare"), and no serif, paper, grain or glow. Off-style fails: redraw it in the style with the kit.press helpers.
  - Thumbnail test: in the small copy, can you still tell what it shows and read the key word or number?
  - Timing (from the code): each beat starts at its kit.cue, in the order it's said.
  - Facts: every name, number, date and place exactly as in the FACTS; nothing invented, including headings and labels.

If it is good enough to air, reply with exactly: VERDICT: OK
Otherwise reply with: VERDICT: FIX, a short list of what is wrong, then ONE fenced code block (\`\`\`js … \`\`\`) with the complete corrected function body.

${KIT_DOC}`;

// Helpers from the old house kit. They still exist (older animations use
// them), but new designs draw for themselves.
const HOUSE_KIT = /kit\.(background|panel|kicker|text|fit|glow|icon|bars|timeline|arc|colors|font|serif|ring|path|arrow|roundRect|hexA|stagger|num)\b/g;
const houseKitUsed = (code) => [...new Set([...String(code || "").matchAll(HOUSE_KIT)].map((m) => `kit.${m[1]}`))];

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
  g.style !== "own" && styleById(g.style || STYLES[0].id) ? `STYLE: ${styleById(g.style || STYLES[0].id).look}` : "STYLE: own (invent the look for this moment)",
  Array.isArray(g.beats) && g.beats.length ? `STORYBOARD (build exactly these beats, in this order; each one starts as its words are spoken, at kit.cue(those words) - 0.15, and nothing in a beat appears before its words):\n${g.beats.map((b, i) => `  ${i + 1}. at "${b.at}": ${b.show || ""}`).join("\n")}` : "",
  `FACTS (the only facts you may show):\n${(Array.isArray(g.facts) ? g.facts : [g.facts]).filter(Boolean).map((f) => `  - ${f}`).join("\n") || "  (none beyond the narration)"}`,
  `SOURCE LINE ON SCREEN: ${onScreen ? `kit.finish(ctx, t, { source: ${JSON.stringify(onScreen)}, vignette: 0, grain: 0 }) — exactly this, nothing added` : "none: call kit.finish(ctx, t, { vignette: 0, grain: 0 }) with no source"}`,
  g.desk && (g.style || STYLES[0].id) === "press" ? `JOB SLUG: pass code: "${g.desk}" to kit.press.frame (the desk this video comes from), with the topic word as slug.` : "",
  g.desk === "NEWS" ? "THE HEADLINE STRIP IS ON ITS OWN TRACK: in this News Desk segment the house headline strip plays over everything, across the bottom of the frame (y 820 to 1026). Never draw kit.press.strip, and keep everything you draw above y 800." : "",
  g.half && (g.style || STYLES[0].id) === "press"
    ? `LAYOUT: beside the clip. The source clip is keyed into a green window on the left: draw it with kit.press.window(ctx, t, 96, 200, 1040, 585, { label: <where the clip is from, e.g. \"Senate Budget Committee\">, from: \"full\", at: 0.3, dur: 0.8 }) (the first animation beside a clip starts full screen with from: \"full\"; later ones leave from out, so the window is in place from the first frame). Your graphic goes on a card to its right, kit.press.card(ctx, t, 1176, 200, 648, 585, { at }), drawn in ink on the paper. ${g.desk === "NEWS" ? "" : "Under them, kit.press.strip(ctx, t, { headline: <the point, as a news headline>, topic: <one word> }). "}Nothing may cover the green window.`
    : g.half ? "LAYOUT: half screen. The source clip plays in the left half of the frame (x 0–960, y 270–810), so draw everything in the right half only (x 1010–1800), and keep the left half empty." : "",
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

// Whether code follows its style. Only the press look has hard rules today.
function styleProblems(code, g) {
  if ((g.style || STYLES[0].id) !== "press") return [];
  const c = String(code || ""), out = [];
  if (!/kit\.press/.test(c) || !/\.frame\s*\(/.test(c)) out.push("it never calls kit.press.frame(ctx, t, { slug }) first in each frame, so there is no plate, grid or slug");
  if (!/kit\.finish\s*\(/.test(c)) out.push("it never calls kit.finish(ctx, t, { source }) last in each frame");
  if (/kit\.(serif|grain|vignette|background|glow)\b|FP Serif|Figtree|Georgia|["'\s]serif["']/.test(c)) out.push("it uses the old look (serif type, grain, vignette, glow or the old background); use kit.press.sans and kit.press.mono, and nothing soft");
  if (/geo\.base\s*\(/.test(c)) out.push("it draws the street map image; in the press look the land is printed in dots (kit.press.art with kit.geo.drawLand, then kit.press.dots)");
  if (!/\.(headline|hero|dots|dotBars|columns|kicker)\s*\(/.test(c)) out.push("it uses none of the press look's signature moves (type blocks, the off-register hero number, press dots, column rules, the kicker); use at least three");
  return out;
}
const styleFix = (probs) => `IT IS NOT IN THE STYLE. This animation must be drawn in the press look (the STYLE above), and the app found:\n${probs.map((p) => `  - ${p}`).join("\n")}\nRedraw it in the press look with the kit.press helpers, keeping the same idea, facts and timing. Return the complete function body.`;

// Design one custom animation. Returns { code, note } or throws.
export async function designCustom(g0, { dur = 8, transcript = "", note = "", previous = "", apiKey, model, signal, onStatus, lean = false, outlet = "", free = false } = {}) {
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

  // in the house style, or sent back once to be redrawn in it
  const offStyle = styleProblems(code, g);
  if (offStyle.length) {
    onStatus && onStatus(`Fixing the style of “${g.title || "animation"}”…`);
    const fix = await ask(RULES, `${context}\n\nTHE CODE:\n\`\`\`js\n${code}\n\`\`\`\n\n${styleFix(offStyle)}`, "Animation: style fix");
    const next = codeOf(fix.text);
    if (next) { const r2 = await tryRun(next, dur, data); if (!r2.error) { code = next; run = r2; } }
  }

  // lean: no art-director call. The app's own measurements (free) decide
  // whether one layout fix is needed.
  if (lean) {
    const left = measuredText(run.shots || []);
    // timed to the words: the code has to read the narration's cues, not fixed seconds
    const untimed = cues.length > 1 && !/kit\.cue\s*\(/.test(code);
    const beatsOff = untimed ? [] : await beatProblems(code, g, cues, dur, data);
    const house = houseKitUsed(code);
    const stillOff = styleProblems(code, g);
    if (!left && !untimed && !beatsOff.length && !house.length && !stillOff.length) return { code, note: "Measured: no overlaps or text off the frame; each beat lands on its words; in the house style." };
    if (!left && !untimed && !beatsOff.length && !house.length) return { code, note: "Not fully in the house style after a redraw; press Redesign." };
    onStatus && onStatus(`Fixing “${g.title || "animation"}”…`);
    const problems = [left ? `The app measured these layout problems in the drawn frames. Fix every one: move, shorten, wrap (maxWidth) or resize the text, or move what it collides with.\n${left}` : "", untimed ? "It isn't timed to the narration: it never calls kit.cue. Build the STORYBOARD: each beat enters at kit.cue(its words, fallback) - 0.15, in order, with the times computed once at the top." : "", beatsOff.length ? `The storyboard isn't followed:\n${beatsOff.join("\n")}` : "", house.length ? `It uses ${house.join(", ")}, which are not available. Draw those parts yourself with ctx and the fonts given.` : ""].filter(Boolean).join("\n\n");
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
  const houseNow = houseKitUsed(code);
  const measured = [measuredText(run.shots), houseNow.length ? `  - the code uses ${houseNow.join(", ")}, which are not available: draw those parts with ctx` : ""].filter(Boolean).join("\n");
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
