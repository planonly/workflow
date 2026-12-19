// The style library. Each style is a look the animator can be asked to draw
// in: what it suits, how it looks, and the techniques (with code) that make it
// work on a canvas. The planner picks one per animation; the animator gets
// only that style's page. Add a style by adding an entry here.

export const STYLES = [
  {
    id: "press",
    name: "The press look (house style)",
    suits: "The Founding Press house style, the default for every voice-over video and clip package: numbers and what they mean, trends and comparisons, people and their roles, quotes, how a rule or a vote works, places, and the analysis beside a hearing clip. Use another style only for a moment it clearly cannot carry.",
    look: `THE PRESS LOOK (The Founding Press broadcast style)
  The feel: every frame is a printer's proof on a near-black plate. Hard, confident type; one orange-red; pictures printed in halftone dots; nothing glows, nothing is soft. A viewer should recognise the channel from any single frame without the logo.
  - Colours, exactly: plate #0E0E10 (the background, with a 96px grid at 3% white), ink #0B0B0C, paper #F5F3EE (type on the plate, and card panels), signal #FF5A26 (the one accent: type blocks, kickers, the hero number's impression, the highlighted bar), text on ink #D9D5CC, labels #8F8A80, text on paper #4A463E. Breaking #E0400F only for breaking news; chroma #00B140 only for a keyed picture window. No other colours: no blue, no gradients, no glow, no vignette, no grain.
  - Type: Inter Tight 800 at -0.02em for headlines, names and numbers (kit.press.sans(800, size)); Inter Tight 500 for second lines in sentence case (kit.press.sans(500, size)); JetBrains Mono caps for kickers, labels, tags, years and credits (kit.press.mono(700 or 500, size)). Sizes: hero number 230 to 330, headline 64 to 96, name 110 to 130, second lines 28 to 34, column values 34 to 40, labels 20.
  - Frame: 1920x1080, title-safe 96px left and right, 54px top and bottom. The logo row (top left), the slug and registration target (top right), crop marks, the orange right edge and the source line (bottom left) are drawn for you by kit.finish. Keep content between y 170 and y 940 and x 96 to 1824.

  THE SIX SIGNATURE MOVES. Every frame uses at least three; together they are only ours. Each is a kit.press helper: use them, never redraw them.
  1. THE CORNER BITE: the logo's notch, cut from the bottom-left corner of every photo window, tag, card, block and bar. kit.press.bite(ctx, x, y, w, h, fill) draws any rectangle with it; never draw a plain rectangle for a panel.
  2. TYPE BLOCKS: the key one or two words of a headline sit on solid orange blocks, set in ink, like a slug of metal type. kit.press.headline(ctx, t, "Up [two thirds] in ten years", { x, y, size, maxWidth, at }) — square brackets mark the blocks (at most two per headline: the words that carry the point).
  3. PRESS DOTS: pictures are printed in halftone, never drawn smooth. kit.press.dots(ctx, t, picture, x, y, { step, at, dur, accent: { x0, x1, y0, color } }) prints any picture made with kit.press.art(w, h, (g, w, h) => { ...draw white and grey shapes... }); built in: kit.press.capitol(w, h), kit.press.person(w, h) (a portrait placeholder), kit.press.disc(w, h). Draw your own pictures as simple white silhouettes with real shading (a gavel, a ballot box, a building, a state, a ship), then pr.shade(canvas) to light them from the top left: brightness becomes dot size, so the dots must shrink across the shadow side, never print all the same size. Dot pictures get the corner bite automatically (no dots in the bottom-left notch). accent prints a slice in signal orange (the part that matters: the share that voted yes, the state in question). Charts are dots too: kit.press.dotBars(ctx, t, [{ label, value, hi }], x, y, w, h, { at }) — the hi bar is orange, the rest grey.
  4. OFF-REGISTER: the hero number of the frame carries an orange impression knocked slightly out of line. kit.press.hero(ctx, t, "67", x, baselineY, { size, at, count: { to: 67, prefix, suffix, decimals } }). ONE per frame, at most.
  5. SLUG AND CROP MARKS: every frame is a proof with a job slug. Call kit.press.frame(ctx, t, { slug: "CONGRESS" }) FIRST every frame: slug is one word for the topic (CONGRESS, DATA, PROFILE, QUOTE, COURTS, ELECTION, MAP), and sample: true only when the numbers are illustrative. kit.finish draws the marks.
  6. COLUMN RULES: supporting details sit in newspaper columns divided by thin rules: kit.press.columns(ctx, t, [{ label: "Role", value: "Counts the votes" }, ...], x, y, w, { at, size }) — two to four columns, a mono label over a short value each.
  Also: kit.press.kicker(ctx, "The override math", x, y, { t, at }) — the mono orange line above a headline (every frame has one); kit.press.line(ctx, t, "one sentence-case line", x, y, { size, maxWidth }) — a muted second line; kit.press.tag(ctx, "Congress", x, y, { t, at }) — a small orange tag; kit.press.card(ctx, t, x, y, w, h, { at }) — a paper panel (with the bite and an orange top edge) when a graphic needs a light ground: on a card, type is ink and labels are #4A463E; kit.press.window(ctx, t, x, y, w, h, { label, from: "full", at, dur }) — a chroma-green picture window the editor keys footage or a photo into (sizes: 1280x720, 840x472, 804x452, 560x760 for a quote photo; from: "full" starts as the whole frame and settles into place); kit.press.strip(ctx, t, { headline, topic, second, breaking, ticker, at }) — the package's headline strip at the bottom (only over footage or a window layout; never with a lower third).

  COMPOSITION, from the house boards:
  - A number: the picture in dots on the left (x 96 to 900), the kicker, the hero number and a type-block headline stacked on the right from x 1000.
  - A trend: kicker, type-block headline and one muted line top left, the hero change (+66%) large bottom left; a thin vertical rule at x 966; dot bars on the right.
  - A person: a dot portrait (or a 560x760 window for a real photo) on the left; kicker, the name with the first name as a type block, the role in mono caps, then a full-width rule and three columns (Role, Needs, Stance).
  - A quote: the kicker, then the quote huge across the frame (Inter Tight 800, about 110 px, curly quotes) with its two key phrases as type blocks; under a full-width rule, a small dot portrait with the name and role, then columns SAID (where and when) and CONTEXT (one line).
  - A process or a rule: numbered steps as columns, the number of each in mono orange; the step that matters as the type block.
  - A map: the land printed in dots, never the street base: const land = pr.art(1920, 1080, (g) => kit.geo.drawLand(g, { fill: "#bbb", stroke: false, except: ["Wisconsin"] })), const hit = pr.art(1920, 1080, (g) => kit.geo.region(g, "Wisconsin", { fill: "#fff", fillAlpha: 1, stroke: false })); print land in paper dots and hit in signal-orange dots (pr.dots(ctx, t, hit, 0, 0, { color: C.signal, step: 12, at })), then a mono label with a thin leader line. Ranked figures beside it go in columns or a short ruled list.
  - Large empty plate is part of the look. Align everything to the 96px grid. One accent colour, one hero number, at most two type blocks per frame.

  MOTION (the house curve is kit.press.ease, cubic-bezier(.22, 1, .36, 1); kit.press.p(t, start, dur) gives its progress):
  - Things wipe on left to right (12 frames, 0.4 s, 4 frames apart), dots print in a left-to-right sweep, the hero number rises into place while it counts and its orange impression slips out of line as it lands, blocks slam in behind their words.
  - No bounce, no spin, no springs, no fades on type, no drifting decoration. Hold the finished frame still. Every helper takes an "at" (seconds): stagger them to the narration's beats with kit.cue.

  THE RECIPE (copy and adapt):
  \`\`\`js
  const pr = kit.press, C = pr.colors;
  const pic = pr.capitol(860, 560);        // or pr.art(w, h, (g, w, h) => { g.fillStyle = "#fff"; ...; g.fillStyle = "#999"; ... })
  const tNum = kit.cue("sixty-seven", 0.5), tLine = kit.cue("override", 1.2);
  return (ctx, t) => {
    pr.frame(ctx, t, { slug: "CONGRESS" });                                  // FIRST: the plate and grid
    pr.dots(ctx, t, pic, 110, 300, { step: 12, at: 0.2, dur: 1.0, accent: { x0: 0, x1: 0.36, y0: 0.68 } });
    pr.kicker(ctx, "The override math", 1008, 215, { t, at: tNum - 0.2 });
    pr.hero(ctx, t, "67", 1000, 520, { size: 330, at: tNum, count: { to: 67 } });
    pr.headline(ctx, t, "[Senators] must vote yes to [override] a veto, if all 100 vote.", { x: 1008, y: 640, size: 64, maxWidth: 800, at: tLine });
    kit.finish(ctx, t, { source: "U.S. Constitution, Article I, Section 7" });  // LAST: slug, crop marks, logo row, edge, source
  };
  \`\`\``,
  },
  {
    id: "grain",
    name: "Grainy illustration",
    suits: "Explaining how something works or what happened: procedures, institutions, documents, votes, money, people and places, drawn as objects. The default for most explainer moments.",
    look: `GRAINY ILLUSTRATION
  The feel: a modern editorial illustration, like a magazine spread that moves. Chunky 2.5D objects with soft gradient shading, grain gathered in the shadows, darker contour lines just inside each shape, small cast shadows, floating shapes around the subject, a dry-brush stroke behind it.
  - Surface: an off-white ground (#f3f2ee) with a faint dot grid, and on it a large rounded panel in a soft pastel (lavender #d5def6, or pale mint, cream or sky) with a soft drop shadow. The panel is the stage. Objects may break out over its edge (a scroll pouring off it, a shape overlapping its border): that makes it feel alive.
  - Palette: ink navy #1d2350 for text; warm orange to red (#ffb36b to #e2532c) for what matters; teal (#8fe3c8 to #2f9f8f), lime (#d8f25a to #4f8a1e), sun yellow (#fff27a to #e8c22a), pastel blue brush (#96aaf9), wood (#e2a86b to #6d3f1f), paper (#fffdf6 to #d8cfbd). Light from the top left: every gradient runs light at the top left to dark at the bottom right.
  - Objects: the real things of the story drawn as chunky objects: a lectern, a gavel, a rubber stamp, the bill as a sheet of paper with lines of type and a gold seal, ballot chips, a scroll, a building with columns, a flag, a coin stack, a phone, an envelope. Build each from several parts (body, top, trim, seal, bands) so it has weight. No drawn hands, faces or people in detail (they go wrong); a person, if needed, is a simple rounded silhouette or a chair, a nameplate, a microphone.
  - Decoration (two to four per frame, drifting slowly): a grainy sphere, a two-tone pyramid, a bowtie shape, a tape roll, a light bulb with rays, a leaf, a dry-brush swoosh, short orange spark strokes at a moment of impact. Keep them clear of text.
  - Motion: objects spring into place with a little overshoot; things are stamped, slammed, poured, stacked, filled; a burst of spark strokes on impact; a slight shake of what was hit. Counters count; chips drop in row by row and light up in a sweep.
  - Text: navy, Figtree 700 for the heading (about 64 to 72 px) in the panel's top-left, a short subline in 500 weight; numbers big in the accent orange. Source line and mark drawn with light: true.
  - Make every object once, at the top, on an OffscreenCanvas (a sprite), and drawImage it each frame. Only what changes (a filling gauge, an unrolling scroll) is drawn live.

  THE RECIPE (copy and adapt):
  \`\`\`js
  const rnd = kit.rand(11);
  function speckles(size, color, density) {
    const c = new OffscreenCanvas(size, size), g = c.getContext("2d"); g.fillStyle = color;
    for (let i = 0; i < size * size * density; i++) { g.globalAlpha = 0.3 + rnd() * 0.7; g.fillRect(Math.floor(rnd() * size), Math.floor(rnd() * size), rnd() < 0.85 ? 1 : 2, rnd() < 0.85 ? 1 : 2); }
    return c;
  }
  const darkSp = speckles(256, "#1b1630", 0.14), lightSp = speckles(256, "#ffffff", 0.1);
  // fill a path with a gradient, gather grain on the shadow side, light grain on the lit side, a contour inside the edge
  function grainy(g, path, light, dark, x0, y0, x1, y1, o = {}) {
    g.save(); path(g);
    const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, light); gr.addColorStop(1, dark); g.fillStyle = gr; g.fill(); g.clip();
    const w = g.canvas.width, h = g.canvas.height;
    for (const [sp, a0, a1] of [[darkSp, 0, 0.8], [lightSp, 0.5, 0]]) {
      const t = new OffscreenCanvas(w, h), tg = t.getContext("2d");
      tg.fillStyle = tg.createPattern(sp, "repeat"); tg.fillRect(0, 0, w, h);
      tg.globalCompositeOperation = "destination-in"; const m = tg.createLinearGradient(x0, y0, x1, y1);
      m.addColorStop(0, \`rgba(0,0,0,\${a0})\`); m.addColorStop(1, \`rgba(0,0,0,\${a1})\`); tg.fillStyle = m; tg.fillRect(0, 0, w, h);
      g.drawImage(t, 0, 0);
    }
    if (o.edge) { path(g); g.strokeStyle = o.edge; g.lineWidth = o.edgeW || 7; g.stroke(); }
    g.restore();
  }
  const sprite = (w, h, fn) => { const c = new OffscreenCanvas(w, h); fn(c.getContext("2d"), w, h); return c; };
  const circ = (x, y, r) => (g) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); };
  const poly = (pts) => (g) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
  const spring = (x) => { x = Math.min(1, Math.max(0, x)); return 1 - Math.exp(-6 * x) * Math.cos(9 * x); };
  // e.g. a lectern body: grainy(g, poly([[60,130],[360,130],[330,520],[90,520]]), "#c98e57", "#6d3f1f", 80, 140, 350, 520, { edge: "rgba(80,40,15,0.55)" });
  // e.g. a teal sphere: sprite(280, 280, (g) => grainy(g, circ(140, 140, 130), "#8fe3c8", "#2f9f8f", 60, 40, 240, 260));
  // a dry-brush swoosh: ~100 overlapping translucent strokes (rgba(150,170,250,0.04-0.12), width 5-25) along one curve, each nudged sideways a little
  // the panel: ctx.shadowColor = "rgba(40,50,110,0.2)"; ctx.shadowBlur = 50; ctx.shadowOffsetY = 22; fill a roundRect(70, 60, 1780, 890, 44) in the pastel
  \`\`\``,
  },
  {
    id: "newsprint",
    name: "Newsprint documentary",
    suits: "Maps, data over time (polls, votes, trends), history and serious documentary moments: where something is, how it changed, who stands where. Strong for US states, borders, elections and long-running trends.",
    look: `NEWSPRINT DOCUMENTARY
  The feel: a serious documentary explainer printed on old paper, in the manner of newspaper opinion videos: ink on rough off-white stock, printed a little out of register, slightly worn, with the gentle weave and flicker of film.
  - Paper: off-white (#e9e6df) with soft blotches, fine dark and light specks, short fibres and darker edges, made ONCE as a sprite; the whole frame shifts a pixel or two each 1/24 s (film weave), with a faint flicker, a dust speck or two and an occasional thin vertical scratch.
  - Ink: near-black (#16130f), a muted brick red (#b4423a) for what matters, a dusty blue (#4f86bd) for the other side. Nothing bright, nothing glossy, no gradients on objects. Every ink layer is worn: rub it with paper-coloured specks (destination-out) so it looks printed.
  - Misregistration: everything inked is printed three times: a red copy a few pixels up-left and a blue copy a few pixels down-right, both at about half strength, under the ink itself. Coloured fringes on every edge are the signature of the style.
  - Type: a condensed newspaper serif ("FP Serif" 600, narrowed to about 84% width) for headlines and labels; numbers big in the same serif; small caps-like serif for axis years. No sans-serif except the source line.
  - Maps: the land drawn in solid ink with thin paper-coloured borders (kit.geo.drawLand), the states or countries that matter in brick red (kit.geo.region with fill and fillAlpha 1), labels in paper colour inside big states and in ink outside small ones with a short leader line. Leave out Alaska, Hawaii and the territories unless they matter.
  - Charts: dot-and-line series (filled dots joined by thin lines) in red and blue, the start and end values big beside the line ends, a heavy ink baseline with tick marks and years; a black ink spot (a big worn circle, with a thin paper ring) behind the one moment that matters.
  - Title lockups: words of different sizes locked into one block, newspaper-poster style: one word in paper colour on a dusty-blue box, one big condensed ink word, a small blue word set inside it; over a thin ink outline of the place (a single stroked outline, not a filled map).
  - Collage: things drawn as flat cut-out shapes (a flag, a document with a big word on it, a row of small walking figures in dusty blue fading into the distance, a crowd as a dark strip of rounded silhouettes along the bottom edge) with a paper-coloured edge and a small shadow, placed around the subject like pieces pasted on. No faces or detailed people.
  - Frames and accents: red-and-paper flag stripes down both sides for an American story; a black worn spot behind a key number; a paper cut-out silhouette edge (paper colour with a thin shadow) where something is "cut out".
  - Motion: ink appears with a short flicker; things are stamped on (a quick scale from 1.06 to 1); lines draw on west to east or left to right; numbers count up; red fills arrive one by one in reading order. Calm and deliberate, never bouncy.
  - Source line and mark drawn with light: true.

  THE RECIPE (copy and adapt):
  \`\`\`js
  const rnd = kit.rand(3), INK = "#16130f", RED = "#b4423a", BLUE = "#4f86bd", PAPER = "#e9e6df";
  const off = (w, h, fn) => { const c = new OffscreenCanvas(w, h); fn(c.getContext("2d")); return c; };
  const tint = (src, color) => off(src.width, src.height, (g) => { g.drawImage(src, 0, 0); g.globalCompositeOperation = "source-in"; g.fillStyle = color; g.fillRect(0, 0, src.width, src.height); });
  const specks = (n, col, maxA, size = 2) => off(512, 512, (g) => { g.fillStyle = col; for (let i = 0; i < n; i++) { g.globalAlpha = rnd() * maxA; const s = rnd() < 0.9 ? 1 : size; g.fillRect(rnd() * 512, rnd() * 512, s, s); } });
  const paper = off(1960, 1120, (g) => {
    g.fillStyle = PAPER; g.fillRect(0, 0, 1960, 1120);
    for (let i = 0; i < 260; i++) { const x = rnd() * 1920, y = rnd() * 1080, r = 40 + rnd() * 220, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rnd() < 0.5 ? "rgba(90,80,60,0.05)" : "rgba(255,255,255,0.08)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    g.fillStyle = g.createPattern(specks(60000, "#3a342b", 0.35), "repeat"); g.fillRect(0, 0, 1960, 1120);
    g.fillStyle = g.createPattern(specks(40000, "#ffffff", 0.6), "repeat"); g.fillRect(0, 0, 1960, 1120);
    const v = g.createRadialGradient(960, 540, 430, 960, 540, 1130); v.addColorStop(0, "rgba(40,30,20,0)"); v.addColorStop(1, "rgba(40,30,20,0.28)"); g.fillStyle = v; g.fillRect(0, 0, 1960, 1120);
  });
  const rub = specks(26000, PAPER, 0.55, 3);
  const wear = (c, amt = 1) => { const g = c.getContext("2d"); g.save(); g.globalCompositeOperation = "destination-out"; g.globalAlpha = 0.55 * amt; g.fillStyle = g.createPattern(rub, "repeat"); g.fillRect(0, 0, c.width, c.height); g.restore(); return c; };
  // a map layer, made once; its red and blue copies make the misregistration
  const land = wear(off(1920, 1080, (g) => kit.geo.drawLand(g, { fill: INK, stroke: "rgba(233,230,223,0.55)", width: 1.6, except: ["Alaska", "Hawaii", "Puerto Rico"] })));
  const landR = tint(land, RED), landB = tint(land, BLUE);
  // each frame: ctx.globalAlpha = 0.5; ctx.drawImage(landR, -5, -2); ctx.drawImage(landB, 5, 2); ctx.globalAlpha = 1; ctx.drawImage(land, 0, 0);
  function inkText(ctx, s, x, y, size, color, align = "left", weight = 600) {
    ctx.save(); ctx.font = \`\${weight} \${size}px 'FP Serif'\`; ctx.textAlign = align; ctx.translate(x, y); ctx.scale(0.84, 1);
    ctx.globalAlpha *= 0.55; ctx.fillStyle = RED; ctx.fillText(s, -3, -1); ctx.fillStyle = BLUE; ctx.fillText(s, 3, 1);
    ctx.globalAlpha /= 0.55; ctx.fillStyle = color; ctx.fillText(s, 0, 0); ctx.restore();
  }
  // film weave, at the top of draw(): const f = Math.floor(t * 24), fr = kit.rand(f + 1); ctx.save(); ctx.translate((fr() - 0.5) * 2.4, (fr() - 0.5) * 2.4); ctx.drawImage(paper, -20, -20); … ctx.restore();
  \`\`\``,
  },
  {
    id: "blueprint",
    name: "Blueprint paper",
    suits: "Processes, steps and lists (how a bill becomes law, how a case moves through the courts), breakdowns of time or money, a profile of a person or group in numbers, a document, letter, post or message shown on screen. Friendly and clear; less for grave or violent stories.",
    look: `BLUEPRINT PAPER
  The feel: a bright YouTube explainer on textured sky-blue watercolour paper with a white grid, with paper cut-outs, pixel-art badges and pink pill labels: clear, friendly, made by hand.
  - Page: sky blue (#7cc3e7), mottled with soft lighter and darker patches, with a cold-press paper texture (thousands of tiny short strokes, light and dark, at one angle) and thin white grid lines (about 2 px, 45% white, every 112 px, very slightly uneven). Made once as a sprite.
  - Paper cut-outs: cream cards (#eeece6) with rounded corners, fine grain, a light top-left sheen and a soft blue-black drop shadow (shadowBlur 30 to 40, offset down about 16 px), often tilted a few degrees: a document, a letter or email card (a dark header bar, lines of text, a pink button), a profile card, a phone. Cut-paper shapes: soft white clouds with a shaded underside; a circular hole cut into the page with an inner shadow, the text inside it.
  - Pixel-art badges: yellow (#f2df3a) discs built from square cells (about 13 px), revealed cell by cell in random order, each with a navy (#1b1d33) silhouette icon inside; pixel-art number badges and pixel shapes (a magnifier, a heart) for accents.
  - Pink pills: hot pink (#e8436a) rounded labels with white text, with a small dark shadow; numbers in pills in an italic serif. A yellow pill with navy italic serif for a side note ("24 yrs old", "Sundays excepted").
  - Type: big numbers in heavy italic sans (Figtree 700 italic, navy, like "$1M" or "3.1M" with a small caps label under: "FOLLOWERS"); accents in a pink or white italic serif (FP Serif italic, "15 mins", "10 days"); plain labels in Figtree 600 white on pink.
  - Connectors: thin white lines (2 to 3 px) with right-angle elbows or straight diagonals, from a card to the items it leads to, ending in a small dot; drawn on.
  - Charts: a donut in paper textures (cream and greys, one white slice), with clock-like numbers round the inside in white and a big yellow number in the middle; slices labelled with pink pills on elbow connectors. Step lists: "STEP" in heavy white sans, a pixel number badge, and the step's text in white italic serif coming into focus from a blur (draw it several times offset, then once sharp).
  - Motion: cards drop on with a spring and settle their tilt; pixels arrive cell by cell; icons and pills pop in with a spring; labels slide out of what they label; lines draw on; text writes on left to right (a widening clip).
  - Source line and mark: the default (light on the blue page).

  THE RECIPE (copy and adapt):
  \`\`\`js
  const rnd = kit.rand(17), NAVY = "#1b1d33", PINK = "#e8436a", YEL = "#f2df3a", CREAM = "#eeece6", SKY = "#7cc3e7";
  const off = (w, h, fn) => { const c = new OffscreenCanvas(w, h); fn(c.getContext("2d")); return c; };
  const bg = off(1920, 1080, (g) => {
    g.fillStyle = SKY; g.fillRect(0, 0, 1920, 1080);
    for (let i = 0; i < 140; i++) { const x = rnd() * 1920, y = rnd() * 1080, r = 120 + rnd() * 380, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rnd() < 0.55 ? "rgba(30,110,170,0.06)" : "rgba(255,255,255,0.09)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    for (let i = 0; i < 26000; i++) { const x = rnd() * 1920, y = rnd() * 1080, a = -0.6 + (rnd() - 0.5) * 0.6, l = 2 + rnd() * 5; g.strokeStyle = rnd() < 0.5 ? \`rgba(255,255,255,\${0.05 + rnd() * 0.12})\` : \`rgba(10,60,100,\${0.05 + rnd() * 0.12})\`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    g.strokeStyle = "rgba(255,255,255,0.42)"; g.lineWidth = 2;
    for (let x = 48; x < 1920; x += 112) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (rnd() - 0.5) * 3, 1080); g.stroke(); }
    for (let y = 36; y < 1080; y += 112) { g.beginPath(); g.moveTo(0, y); g.lineTo(1920, y + (rnd() - 0.5) * 3); g.stroke(); }
  });
  const grain = off(256, 256, (g) => { for (let i = 0; i < 9000; i++) { g.fillStyle = rnd() < 0.5 ? "rgba(255,255,255,0.35)" : "rgba(60,50,40,0.18)"; g.fillRect(rnd() * 256, rnd() * 256, 1, 1); } });
  // a paper card: cream, grain, sheen; draw it with ctx.shadowColor = "rgba(10,40,80,0.38)"; ctx.shadowBlur = 34; ctx.shadowOffsetY = 18
  const card = (w, h) => off(w, h, (g) => { g.fillStyle = CREAM; g.beginPath(); g.roundRect(0, 0, w, h, 18); g.fill(); g.save(); g.clip(); g.fillStyle = g.createPattern(grain, "repeat"); g.fillRect(0, 0, w, h); const sh = g.createLinearGradient(0, 0, w, h); sh.addColorStop(0, "rgba(255,255,255,0.35)"); sh.addColorStop(1, "rgba(80,70,60,0.12)"); g.fillStyle = sh; g.fillRect(0, 0, w, h); g.restore(); });
  // a pixel badge: square cells inside a circle, revealed in a random order
  const CELL = 13, R = 112, cells = []; for (let y = -R; y <= R; y += CELL) for (let x = -R; x <= R; x += CELL) if (Math.hypot(x + CELL / 2, y + CELL / 2) <= R) cells.push([x, y, rnd()]);
  const order = cells.sort((a, b) => a[2] - b[2]);
  // each frame: const n = Math.floor(order.length * progress); fill a shadow copy offset (5, 7) in rgba(20,50,90,0.22), then the cells in YEL
  function pill(ctx, text, x, y, size, bg, fg, font) {
    ctx.save(); ctx.font = font || \`600 \${size}px 'FP Figtree'\`; const w = ctx.measureText(text).width + size * 1.1, h = size * 1.45;
    ctx.fillStyle = "rgba(20,40,80,0.25)"; ctx.beginPath(); ctx.roundRect(x - w / 2 + 3, y - h / 2 + 5, w, h, h / 2); ctx.fill();
    ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); ctx.fill();
    ctx.fillStyle = fg; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(text, x, y + 1); ctx.restore();
  }
  \`\`\``,
  },
  {
    id: "felt",
    name: "Conceptual felt",
    suits: "The big idea behind a story, told as one visual metaphor: division and polarization, power and who holds it, institutions as machines, people against a system, isolation, coordination. Openers, turning points and conclusions; not for detailed data or step lists.",
    look: `CONCEPTUAL FELT
  The feel: a magazine-cover conceptual illustration that moves: one felt-textured green ground seen from high above, tiny people with soft shadows, one big symbolic object or event, one orange accent, a lot of empty space. The metaphor carries the whole point; the words only name it.
  - Ground: one soft felt green (#6ea36b), mottled with lighter and darker patches and covered in fine short fibres in every direction. Made once as a sprite, larger than the frame so it can move.
  - The metaphor, built into the ground: a chasm or trench that opens (two plates of felt pulling apart over dark depth, #173d27, with one visible wall in darker green, #2f6b40, striated with short vertical streaks); a giant gear or wheel cut into the ground with a smaller orange one turning inside; a hole, a ramp, a maze of trenches, a wall, a podium, a long table, a huge chair; a giant object entering from the edge of the frame (a hand pointing, a pen, a gavel) drawn as simple flat shapes with a soft shadow.
  - People: small (about 90 to 120 px tall), seen from a high three-quarter view: shoes, dark trousers or a dress, a plain shirt (off-white, pale blue, slate, teal, brick red) with arms that swing, a collar, a neck, a skin-tone head with dark hair, a shaded side, a long soft shadow down and to the right. In groups, scattered naturally, seated on chairs, in a line or a circle when the idea needs it. They walk, turn, gather, drift apart. Never faces.
  - Props make the scene: the idea is staged with real things, painted in grainy orange with a shaded edge and a soft shadow: a long table with chairs, chairs in a circle, a podium, music stands, a ladder, a door, a ballot box. The props that matter move with the story (a table split in two, a chair tipping into the gap, an empty seat).
  - TEXTURE IS THE LOOK: coarse grain over the WHOLE frame, people and props included (a speck pattern filled over everything at the end of each frame), painterly dabs in the ground, light falling across it (brighter top-left, darker bottom-right), grain on the walls of anything cut into the ground. A smooth, clean frame is wrong for this style.
  - One orange (#e5603a) thing per frame: the figure, dot or object the eye must go to. Everything else stays green, white, slate and dark.
  - Depth and light: things that are cut into the ground have a lit rim (a thin pale green line) and a shaded wall; shadows are soft and short; the camera drifts down slowly (a scale from about 1.07 to 1) over the whole animation.
  - Type: a white heading in Figtree 600 (about 90 px) in a corner; a small white serif caption under it (FP Serif, about 30 px), one line; numbers big in white Figtree with a small serif label under. Few words: the picture says it.
  - Motion: slow and deliberate: the ground splits, the gear turns, the hand reaches in, the people drift. Eased in and out, no springs or bounces.
  - Source line and mark: the default (light on the green).

  THE RECIPE (copy and adapt):
  \`\`\`js
  const rnd = kit.rand(23), FELT = "#6ea36b", DEEP = "#173d27", WALL = "#2f6b40", ORANGE = "#e5603a", W = kit.W, H = kit.H;
  const off = (w, h, fn) => { const c = new OffscreenCanvas(w, h); fn(c.getContext("2d")); return c; };
  const felt = off(2320, 1280, (g) => {
    const w = 2320, h = 1280; g.fillStyle = FELT; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { const x = rnd() * w, y = rnd() * h, r = 80 + rnd() * 300, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rnd() < 0.5 ? "rgba(40,80,45,0.10)" : "rgba(190,220,160,0.10)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    // painterly dabs: soft-edged strokes of slightly different greens
    for (let i = 0; i < 2600; i++) { const x = rnd() * w, y = rnd() * h, r = 10 + rnd() * 40; g.fillStyle = \`rgba(\${rnd() < 0.5 ? "95,150,90" : "130,180,115"},\${0.05 + rnd() * 0.07})\`; g.beginPath(); g.ellipse(x, y, r * 1.6, r * 0.6, rnd() * Math.PI, 0, Math.PI * 2); g.fill(); }
    // fibres, stronger
    for (let i = 0; i < 110000; i++) { const x = rnd() * w, y = rnd() * h, a = rnd() * Math.PI, l = 1.5 + rnd() * 4.5; g.strokeStyle = rnd() < 0.5 ? \`rgba(205,235,175,\${0.12 + rnd() * 0.22})\` : \`rgba(25,65,35,\${0.12 + rnd() * 0.22})\`; g.lineWidth = rnd() < 0.8 ? 1 : 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    // light across the ground: brighter top-left, darker bottom-right
    const lg = g.createLinearGradient(0, 0, w, h); lg.addColorStop(0, "rgba(230,250,200,0.16)"); lg.addColorStop(0.55, "rgba(0,0,0,0)"); lg.addColorStop(1, "rgba(10,40,20,0.22)"); g.fillStyle = lg; g.fillRect(0, 0, w, h);
  });
  // grain over the whole picture, people and props included: coarse light and dark specks
  const grainAll = off(512, 512, (g) => { for (let i = 0; i < 30000; i++) { const s = rnd() < 0.85 ? 1.5 : 2.5; g.fillStyle = rnd() < 0.5 ? \`rgba(255,255,235,\${0.06 + rnd() * 0.12})\` : \`rgba(10,30,15,\${0.08 + rnd() * 0.16})\`; g.fillRect(rnd() * 512, rnd() * 512, s, s); } });
  const paint = off(256, 256, (g) => { g.fillStyle = "#e5603a"; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 7000; i++) { g.fillStyle = rnd() < 0.5 ? \`rgba(255,200,160,\${0.1 + rnd() * 0.2})\` : \`rgba(120,30,10,\${0.1 + rnd() * 0.22})\`; g.fillRect(rnd() * 256, rnd() * 256, 1.5, 1.5); } });
  // a wall of cut earth: striated
  const wallTex = off(256, 256, (g) => { g.fillStyle = WALL; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { const x = rnd() * 256, y = rnd() * 256; g.strokeStyle = rnd() < 0.5 ? \`rgba(120,170,110,\${0.1 + rnd() * 0.2})\` : \`rgba(10,35,20,\${0.1 + rnd() * 0.25})\`; g.lineWidth = 1 + rnd(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 2, y + 6 + rnd() * 20); g.stroke(); } });
  // a plate of ground: clip to its outline (a Path2D), then ctx.drawImage(felt, -200 + shift, -100); props standing on it are drawn inside the same clip and shift
  // an orange chair seen from above (pat = ctx.createPattern(paint, "repeat")); side -1 = its back away from a table above it
  function chair(ctx, x, y, side, pat) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = "rgba(10,35,18,0.3)"; ctx.beginPath(); ctx.ellipse(10, 12, 26, 9, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pat; ctx.beginPath(); ctx.roundRect(-17, -14, 34, 30, 5); ctx.fill();
    ctx.fillStyle = "rgba(120,30,10,0.35)"; ctx.fillRect(-17, 10, 34, 6);
    // the back, on the side away from the table
    const by = side < 0 ? -22 : 14; ctx.fillStyle = pat; ctx.beginPath(); ctx.roundRect(-18, by, 36, 10, 4); ctx.fill(); ctx.fillStyle = "rgba(120,30,10,0.45)"; ctx.fillRect(-18, by + 6, 36, 4);
    ctx.restore();
  }
  // a person: shoes, legs or a dress, shirt, arms that swing, a collar, neck, head and hair, a long soft shadow
  function person(ctx, x, y, shirt, s = 1, step = 0, face = 1, dress = false) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s * face, s);
    // a long soft shadow, down and to the right
    const sg = ctx.createLinearGradient(0, 0, 60, 18); sg.addColorStop(0, "rgba(10,35,18,0.38)"); sg.addColorStop(1, "rgba(10,35,18,0)"); ctx.fillStyle = sg; ctx.beginPath(); ctx.ellipse(28, 7, 36, 8, 0.32, 0, Math.PI * 2); ctx.fill();
    const sw = Math.sin(step) * 3.2;
    // shoes and legs (a lit side and a shaded side)
    ctx.fillStyle = "#14171c"; ctx.beginPath(); ctx.ellipse(-4 + sw * 0.35, 1, 4.5, 2.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.ellipse(5 - sw * 0.35, 1, 4.5, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    if (dress) { ctx.fillStyle = "#26303a"; ctx.fillRect(-5 + sw * 0.3, -14, 3.5, 15); ctx.fillRect(2.5 - sw * 0.3, -14, 3.5, 15);
      ctx.fillStyle = shirt; ctx.beginPath(); ctx.moveTo(-8, -46); ctx.lineTo(8, -46); ctx.lineTo(12, -12); ctx.lineTo(-12, -12); ctx.closePath(); ctx.fill(); }
    else { ctx.fillStyle = "#2a3441"; ctx.beginPath(); ctx.roundRect(-7 + sw * 0.3, -24, 6.5, 25, 2.5); ctx.fill(); ctx.fillStyle = "#1e2630"; ctx.beginPath(); ctx.roundRect(0.5 - sw * 0.3, -24, 6.5, 25, 2.5); ctx.fill();
      ctx.fillStyle = shirt; ctx.beginPath(); ctx.roundRect(-9.5, -50, 19, 29, 6); ctx.fill(); }
    // arms hanging, swinging a little
    ctx.strokeStyle = shirt; ctx.lineWidth = 5; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(-9, -46); ctx.lineTo(-11 - sw * 0.4, -26); ctx.moveTo(9, -46); ctx.lineTo(11 + sw * 0.4, -26); ctx.stroke();
    ctx.fillStyle = "#e1b48d"; ctx.beginPath(); ctx.arc(-11 - sw * 0.4, -24, 2.6, 0, Math.PI * 2); ctx.arc(11 + sw * 0.4, -24, 2.6, 0, Math.PI * 2); ctx.fill();
    // shade on the right side of the body, a collar
    ctx.fillStyle = "rgba(0,0,0,0.14)"; ctx.fillRect(2, -49, 7, dress ? 36 : 27);
    ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.beginPath(); ctx.moveTo(-4, -50); ctx.lineTo(0, -45); ctx.lineTo(4, -50); ctx.closePath(); ctx.fill();
    // neck, head, hair
    ctx.fillStyle = "#d9a882"; ctx.fillRect(-2.5, -54, 5, 5);
    ctx.fillStyle = "#e1b48d"; ctx.beginPath(); ctx.arc(0, -60, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.12)"; ctx.beginPath(); ctx.arc(2, -59, 6, -0.6, 1.6); ctx.fill();
    ctx.fillStyle = "#2b211b"; ctx.beginPath(); ctx.arc(0, -62, 8, Math.PI * 1.0, Math.PI * 2.05); ctx.fill(); if (dress) { ctx.beginPath(); ctx.ellipse(-6, -56, 3.5, 7, 0.2, 0, Math.PI * 2); ctx.ellipse(6, -56, 3.5, 7, -0.2, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  // LAST in every frame, over everything (people and props too): ctx.fillStyle = ctx.createPattern(grainAll, "repeat"); ctx.fillRect(0, 0, W, H);
  \`\`\``,
  },
];

export const styleById = (id) => STYLES.find((s) => s.id === id) || null;

// For the planner: the menu it chooses from.
export const styleMenu = () => STYLES.map((s) => `  - "${s.id}" (${s.name}): ${s.suits}`).join("\n");
