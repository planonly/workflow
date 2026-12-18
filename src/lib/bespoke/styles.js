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
];

export const styleById = (id) => STYLES.find((s) => s.id === id) || null;

// For the planner: the menu it chooses from.
export const styleMenu = () => STYLES.map((s) => `  - "${s.id}" (${s.name}): ${s.suits}`).join("\n");
