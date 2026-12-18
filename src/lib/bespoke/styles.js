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
];

export const styleById = (id) => STYLES.find((s) => s.id === id) || null;

// For the planner: the menu it chooses from.
export const styleMenu = () => STYLES.map((s) => `  - "${s.id}" (${s.name}): ${s.suits}`).join("\n");
