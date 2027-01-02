// The finished video, made in the browser: every layer of the timeline drawn frame by frame and the sound
// mixed, into one 1920x1080 MP4. Bottom to top: the plate; the source video under clips and the editor's
// V2 photos and clips; the animations (their green keyed over the footage); vertical-footage layouts; the
// headline strip; the source credit of the footage on screen. Sound: the voice-over, the source clips'
// own sound, and the music ducked under both.
import { makeUnder, keyGreen, overShot } from "./footage";
import { drawMorph } from "./morphTemplate";
import { gainOf, dbGain, slotOf, pictureSlot, soundSlot } from "./voPlan";
import { sfxBuffer } from "./sfx";
import { readSound } from "./audioParts";
import { drawTransition } from "./transitions";
import { shortFontsReady } from "./shortVideo";

const W = 1920, H = 1080;
const isKeyed = (g, code) => !!g.overlay || !!g.half || !!g.stripClock || ["pillar", "verticalStrip", "quoteCard", "strip", "lowerThird", "twoGuests", "locator", "source", "sourcePlace"].includes(g.pkg) || /window\(|00B140|chroma/i.test(code || "");
const cardDur = (g) => (g.stripClock ? Math.max(1, Math.round((g.seconds || 8) * 30) / 30) : Math.max(4, Math.min(20, Math.round(g.seconds || 8))));

function plate(ctx, T) {
  ctx.fillStyle = "#0E0E10"; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(255,255,255,0.03)"; ctx.lineWidth = 2;
  const d = Math.floor(T * 15) % 96;
  for (let x = -d; x < W; x += 96) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 96) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke(); }
}
function credit(ctx, text) {
  const t = (/^(FILE|SOURCE): /i.test(text) ? String(text) : `FILE: ${text}`).toUpperCase().slice(0, 60);
  ctx.save(); ctx.font = '700 26px "JetBrains Mono", monospace';
  const w = ctx.measureText(t).width;
  ctx.fillStyle = "rgba(11,11,12,0.78)"; ctx.fillRect(W - w - 104, 56, w + 48, 48);
  ctx.fillStyle = "#FF5A26"; ctx.fillRect(W - w - 104, 56, 6, 48);
  ctx.fillStyle = "#F5F3EE"; ctx.fillText(t, W - w - 76, 89);
  ctx.restore();
}

// The credit as a tab on top of the headline strip, at the right end of its label row: "SOURCE: FOX NEWS" while the
// outlet's footage plays, "FILE: …" over a file the editor credited. It slides in as its footage starts.
function stripCredit(ctx, text, k) {
  const t = String(text).toUpperCase().slice(0, 60);
  ctx.save(); ctx.font = '700 19px "JetBrains Mono", monospace'; if ("letterSpacing" in ctx) ctx.letterSpacing = "2px";
  const w = ctx.measureText(t).width + 44, x = 1824 - w, y = 830, e = 1 - Math.pow(1 - Math.max(0, Math.min(1, k)), 3);
  ctx.beginPath(); ctx.rect(x - 4, y, w + 4, 44); ctx.clip(); ctx.translate(w * (1 - e), 0);
  ctx.fillStyle = "#0B0B0C"; ctx.fillRect(x, y, w, 44); ctx.fillStyle = "#FF5A26"; ctx.fillRect(x, y, 6, 44);
  ctx.fillStyle = "#F5F3EE"; ctx.textBaseline = "middle"; ctx.fillText(t, x + 24, y + 23);
  ctx.restore();
}

const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
// The sound: 48 kHz stereo, the length of the video. Any sound that should be there and couldn't be read goes in
// `missing` (it used to come out silent without a word).
async function mixSound({ plan, items, files, voiceBlob, seconds, signal, missing }) {
  const len = Math.ceil((seconds + 0.2) * 48000);
  const ctx = new OfflineAudioContext(2, len, 48000);
  const dec = async (blob) => { if (!blob) return null; try { return await ctx.decodeAudioData(await blob.arrayBuffer()); } catch (e) { return null; } };
  const speech = []; // when someone is talking: the music ducks
  for (const it of items) {
    if (signal && signal.aborted) throw Object.assign(new Error("Stopped"), { cancelled: true });
    if (it.type !== "vo") continue;
    const buf = await dec(await voiceBlob(it));
    if (!buf) { if (it.audio && !it.stale) missing.push(`voice-over ${it.number || ""} at ${mmss(it.at)} (couldn't be loaded: check the connection)`); continue; }
    const s = ctx.createBufferSource(); s.buffer = buf;
    const g = ctx.createGain(); g.gain.value = gainOf(plan, it); s.connect(g); g.connect(ctx.destination); s.start(it.at);
    speech.push([it.at, it.at + Math.min(buf.duration, it.seconds)]);
  }
  const clips = items.filter((it) => (it.type === "clip" || it.type === "open") && it.sourceIn != null);
  // each clip's sound from the file its words come from (the source video, or the editor's own): only that clip's stretch is read
  for (const it of clips) {
    if (signal && signal.aborted) throw Object.assign(new Error("Stopped"), { cancelled: true });
    const f = files[soundSlot(it)]; if (!f || !f.blob) continue;
    const from = Math.max(0, it.sourceIn), long = Math.max(0.1, it.seconds), r = await readSound(f.blob, from, from + long);
    if (!r.buffer) { missing.push(`${it.type === "open" ? "cold open" : `source clip ${it.number || ""}`} at ${mmss(it.at)} (${f.name || "its file"} ${r.missing === "none" ? "has no sound" : "couldn't be read"})`); continue; }
    const s = ctx.createBufferSource(); s.buffer = r.buffer;
    const g = ctx.createGain(); g.gain.value = gainOf(plan, it); s.connect(g); g.connect(ctx.destination);
    s.start(it.at, r.offset, long);
    speech.push([it.at, it.at + it.seconds]);
  }
  // the music stays down under a logo: it has its own
  (plan.stings || []).forEach((s) => speech.push([Math.max(0, s.at), s.at + s.seconds]));
  if (files.music && files.music.blob) {
    const mus = await dec(files.music.blob);
    if (!mus) missing.push(`the music (${files.music.name || "file"} couldn't be read)`);
    if (mus) {
      // level 50: the bed sits about 9 dB down in the gaps and about 18 dB down under speech
      const mix = plan.mix || {};
      const base = 0.7 * ((files.music.level == null ? 50 : files.music.level) / 100) * dbGain(mix.A3), low = base * 0.35;
      const fin = Math.max(0, Number(mix.fadeIn == null ? 1 : mix.fadeIn)), fout = Math.max(0, Number(mix.fadeOut == null ? 2 : mix.fadeOut));
      const s = ctx.createBufferSource(); s.buffer = mus; s.loop = true;
      const g = ctx.createGain(); s.connect(g); g.connect(ctx.destination);
      // the music's level, point by point in time order: up in the gaps, down under speech, faded at both ends
      const runs = speech.sort((a, b) => a[0] - b[0]).reduce((m, r) => { const l = m[m.length - 1]; if (l && r[0] <= l[1] + 0.8) l[1] = Math.max(l[1], r[1]); else m.push([...r]); return m; }, []);
      const level = (t) => (runs.some(([a, b]) => t >= a && t < b) ? low : base);
      const pts = fin > 0 ? [[0, 0], [fin, level(fin)]] : [[0, level(0)]];
      runs.forEach(([a, b]) => { pts.push([a - 0.35, level(a - 0.4)], [a, low], [b, low], [b + 0.5, level(b + 0.55)]); });
      if (fout > 0) pts.push([seconds - fout, level(seconds - fout)], [seconds, 0]);
      // inside the fades the level is scaled down toward the edge, under speech or not
      const fade = (t) => Math.min(1, fin > 0 ? t / fin : 1, fout > 0 ? (seconds - t) / fout : 1);
      const ordered = pts.filter(([t]) => t >= 0 && t <= seconds).sort((a, b) => a[0] - b[0]).filter((p, k, arr) => !k || p[0] > arr[k - 1][0] + 0.01);
      const gp = g.gain; gp.setValueAtTime(ordered[0][1], 0);
      ordered.slice(1).forEach(([t, v]) => gp.linearRampToValueAtTime(Math.max(0, v * Math.max(0, fade(t))), t));
      s.start(0);
    }
  }
  // sound effects on A4: the house sounds, or the editor's own files
  for (const x of plan.sfx || []) {
    let buf = null;
    if (x.kind === "file") { const f = files[`sfx:${x.id}`]; buf = f && f.blob ? await dec(f.blob) : null; } else buf = await sfxBuffer(ctx, x.kind);
    if (!buf) { missing.push(`the sound effect at ${mmss(x.at)}`); continue; }
    const s = ctx.createBufferSource(); s.buffer = buf;
    const g = ctx.createGain(); g.gain.value = gainOf(plan, x); s.connect(g); g.connect(ctx.destination); s.start(x.at, x.skip || 0);
  }
  return ctx.startRendering();
}

// Draws any moment of the edit, every layer, into a canvas of any size: the same picture the finished MP4
// gets, so the viewer on the timeline shows exactly what the export makes. hidden: { V1..V5: true } leaves a
// track out (viewer only). live: real-time playback (videos play on their own; the source's sound comes out).
export async function makeCompositor({ plan, items, files, graphics, verticals = [], codeFor, dataFor, slug = "", w = W, h = H }) {
  const { createRunner } = await import("./bespoke/sandbox");
  if ((plan.stings || []).length) await shortFontsReady();
  const under = makeUnder({ plan, items, files });
  const layers = [
    ...graphics.filter((g) => !g.stripClock && !g.overlay).map((g) => ({ g, z: 1, track: "V3" })),
    ...verticals.map((g) => ({ g, z: 2, track: "V2" })),
    // name plates, locators, the source line: their own track, over everything but the strip
    ...graphics.filter((g) => !g.stripClock && g.overlay).map((g) => ({ g, z: 2.5, track: "V4" })),
    ...graphics.filter((g) => g.stripClock).map((g) => ({ g, z: 3, track: "V5" })),
  ].map((l) => ({ ...l, code: codeFor(l.g), dur: cardDur(l.g), from: l.g.at, to: l.g.at + Math.max(cardDur(l.g), l.g.seconds || 0) }))
    .filter((l) => l.code && l.g.at != null).sort((a, b) => a.z - b.z || a.from - b.from);
  const runners = new Map();
  const tmp = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const tx = tmp.getContext("2d", { willReadFrequently: true });
  const sx = w / W;
  let bad = 0;
  const runnerFor = (i) => {
    if (!runners.has(i)) { const l = layers[i]; runners.set(i, dataFor(l.g).then((d) => createRunner(l.code, d, { timeout: 15000 })).catch(() => null)); }
    return runners.get(i);
  };
  const shot = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const comp = {
    get bad() { return bad; },
    // the layers that play at T (to warm their runners before playback reaches them)
    warm(T, ahead = 4) { layers.forEach((l, i) => { if (l.from < T + ahead && l.to > T) runnerFor(i); }); },
    // a logo plays over everything, strip and all. In its own time nothing plays under it: the last frame before it holds until
    // it covers the screen, then the first frame after it
    async draw(ctx, T, opt = {}) {
      const g = (opt.hidden || {}).V7 ? null : (plan.stings || []).find((s) => T >= s.at && T < s.at + s.seconds + (s.kind === "close" ? 1 : 0));
      if (!g) return comp.drawEdit(ctx, T, opt);
      const own = T >= g.gapAt && T < g.cut + (g.kind === "close" ? 1 : 0), p = Math.min(0.9999, (T - g.at) / g.seconds);
      const under1 = !own ? T : p < 0.5 || g.kind === "close" ? g.gapAt - 0.02 : g.cut;
      if (under1 < 0) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "#0B0B0C"; ctx.fillRect(0, 0, w, h); ctx.restore(); }
      else await comp.drawEdit(ctx, under1, own ? { ...opt, live: false, sound: false } : opt);
      const sc = shot.getContext("2d"); sc.clearRect(0, 0, w, h); sc.drawImage(ctx.canvas, 0, 0, w, h);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      drawTransition(ctx, g.kind, p, w, h, shot, shot, { n: opt.live ? 6 : 14, words: g.words, desk: g.desk });
      ctx.restore(); return undefined;
    },
    async drawEdit(ctx, T, opt = {}) {
      const hidden = opt.hidden || {};
      ctx.save(); ctx.setTransform(sx, 0, 0, sx, 0, 0);
      plate(ctx, T);
      const mb = hidden.V6 ? null : (plan.morph || []).find((m) => T >= m.at && T < m.at + m.seconds);
      const uopt = { live: !!opt.live, sound: !!opt.sound, volume: opt.volume, volumeOf: (c) => gainOf(plan, c), skip: { clips: !!hidden.V1, shots: !!hidden.V2 } };
      let footage;
      if (mb) { await drawMorph(ctx, T, { beats: plan.morph, slug }, (c, tt, ww, hh) => under.draw(c, tt, ww, hh, uopt)); footage = true; }
      else footage = await under.draw(ctx, T, W, H, uopt);
      ctx.restore();
      let covered = false;
      for (let i = 0; i < layers.length; i += 1) {
        const l = layers[i];
        if (T < l.from || T >= l.to) { if (!opt.keep && T >= l.to + 6 && runners.has(i)) { runners.get(i).then((r) => r && r.dispose()); runners.delete(i); } continue; }
        if (hidden[l.track]) continue;
        const r = await runnerFor(i);
        if (!r) { bad += 1; continue; }
        let b;
        try { b = await r.frame(Math.min(T - l.from, l.dur + 1.9), l.dur); } catch (e) { if (/took too long|Stopped/.test((e && e.message) || "") && !opt.forgiving) throw e; bad += 1; continue; }
        if (isKeyed(l.g, l.code)) {
          tx.clearRect(0, 0, w, h); tx.drawImage(b, 0, 0, w, h);
          tx.putImageData(keyGreen(tx.getImageData(0, 0, w, h)), 0, 0);
          ctx.drawImage(tmp, 0, 0);
        } else { ctx.drawImage(b, 0, 0, w, h); if (l.z === 1) covered = true; }
        b.close();
      }
      if (footage && !covered) {
        // whose footage this is: the outlet's own clip (credited on the strip), or a file the editor credited
        const over = hidden.V2 ? null : overShot(plan, files, T);
        const clip = !over && !hidden.V1 && items.find((it) => it.type !== "vo" && T >= it.at && T < it.at + it.seconds);
        const s = over || !clip && plan.shots.filter((x) => !x.over && T >= x.at && T < x.at + x.seconds).pop();
        const f = s && files[slotOf(s, files).slot];
        const mine = clip && clip.own && files[pictureSlot(clip)];
        const text = clip && clip.own ? (mine && mine.source ? `${clip.own.mode === "full" ? "SOURCE" : "FILE"}: ${mine.source}` : "") : clip ? (plan.credit ? `SOURCE: ${plan.credit}` : "") : f && f.source ? `FILE: ${f.source}` : "";
        const strip = !hidden.V5 && (plan.strips || []).find((x) => T >= x.at && T < x.at + x.seconds);
        const from = clip ? clip.at : s ? s.at : T;
        if (text) {
          ctx.save(); ctx.setTransform(sx, 0, 0, sx, 0, 0);
          // on the strip once it has built in (it starts with the video); before that, and with no strip, top right
          if (strip && T >= (plan.strips[0].at + 1.1)) stripCredit(ctx, text, Math.min((T - Math.max(from, plan.strips[0].at + 1.1)) / 0.35, 1));
          else if (!strip) credit(ctx, text);
          ctx.restore();
        }
      }
    },
    pause() { under.pauseAll(); },
    still: (slot, ww, hh) => under.still(slot, ww, hh),
    dispose() { for (const p of runners.values()) p.then((r) => r && r.dispose()); runners.clear(); under.dispose(); },
  };
  return comp;
}

export async function renderFinished({ plan, items, files, graphics, codeFor, dataFor, voiceBlob, verticals = [], onProgress, onStage, signal, slug = "", size = 1080, fps = 30, silentOk = false }) {
  const OW = size >= 2160 ? 3840 : size <= 720 ? 1280 : W, OH = Math.round((OW * 9) / 16);
  const { encodeVideo } = await import("./motion");
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const seconds = Math.max(1, plan.total);
  onStage && onStage("Mixing the sound…");
  const missing = [];
  const sound = await mixSound({ plan, items, files, voiceBlob, seconds, signal, missing });
  // never a finished video with a hole in its sound unless the editor said so
  if (missing.length && !silentOk) throw Object.assign(new Error(`Some of the sound couldn't be added: ${missing.join("; ")}.`), { missingSound: missing });
  const comp = await makeCompositor({ plan, items, files, graphics, verticals, codeFor, dataFor, slug, w: OW, h: OH });
  onStage && onStage("Making the video…");
  try {
    const made = await encodeVideo(seconds, (ctx, T) => comp.draw(ctx, T), { width: OW, height: OH, fps, audio: sound, onProgress, signal });
    return made ? { ...made, bad: comp.bad } : null;
  } finally {
    comp.dispose();
  }
}
