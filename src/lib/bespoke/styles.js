// The style library. Each style is a look the animator can be asked to draw
// in: what it suits, how it looks, and the techniques (with code) that make it
// work on a canvas. The planner picks one per animation; the animator gets
// only that style's page. Add a style by adding an entry here.

export const STYLES = [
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
];

export const styleById = (id) => STYLES.find((s) => s.id === id) || null;

// For the planner: the menu it chooses from.
export const styleMenu = () => STYLES.map((s) => `  - "${s.id}" (${s.name}): ${s.suits}`).join("\n");
