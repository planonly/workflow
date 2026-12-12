// Sound effects for an animation, as a separate track the editor lays under
// the MP4. Every sound is made here from filtered noise and short resonances —
// paper, wood, felt, air — so it is textured and tactile, never a clean beep,
// and it lands on the exact frame the animation does. No samples, no licences.

import { sceneTimes, cueTime, zoomWindow } from "./motion.js";

const RATE = 48000;

// ---------- the cue list: what happens when ----------

const TEXT_TYPES = new Set(["text", "quote", "post", "banner"]);
export function buildCues(spec, dur, prep) {
  const cues = [];
  const add = (t, type, o = {}) => { if (t >= 0 && t < dur - 0.05) cues.push({ t, type, ...o }); };
  const k = spec.kind;
  if (k !== "scene" && k !== "number" && spec.title) add(0.15, "whoosh", { gain: 0.5, len: 0.7 });
  if (k === "number") {
    add(0.2, "whoosh", { gain: 0.6 });
    for (let i = 0; i < 14; i++) { const u = i / 13; add(0.3 + 1.6 * (1 - Math.pow(1 - u, 2)), "tick", { gain: 0.25 + 0.2 * u, pitch: 1 + u * 0.3 }); }
    add(1.95, "land", { gain: 0.9 });
  } else if (k === "bars") {
    (spec.items || []).slice(0, 6).forEach((_, i) => { add(0.6 + i * 0.18, "swish", { gain: 0.5, pan: -0.3 + i * 0.12 }); add(1.6 + i * 0.18, "tick", { gain: 0.35 }); });
  } else if (k === "timeline") {
    const n = Math.min(6, (spec.events || []).length) || 1, travel = 0.5 + n * 0.45;
    add(0.4, "scrape", { len: travel, gain: 0.35 });
    for (let i = 0; i < n; i++) add(0.4 + (n > 1 ? i / (n - 1) : 0) * travel - 0.05, "pop", { gain: 0.6, pan: -0.6 + (1.2 * i) / Math.max(1, n - 1) });
  } else if (k === "card") {
    add(0.1, "paper", { gain: 0.5 }); add(0.35, "land", { gain: 0.6 });
  } else if (k === "map") {
    mapCues(add, spec, dur, prep, 0);
  } else if (k === "scene") {
    const times = sceneTimes(spec, dur);
    (spec.elements || []).slice(0, 16).forEach((el, i) => {
      const t = (times[i] || {}).start || 0;
      elementCues(add, el, t, spec, dur, prep, i);
    });
    (Array.isArray(spec.camera) ? spec.camera : []).forEach((m) => { const c = m && m.cue ? cueTime(spec, m.cue, dur) : null; if (c != null) add(c, "air", { gain: 0.45, len: 1.2 }); });
  }
  // ticks closer than 60 ms blur into a buzz: keep them apart
  const sorted = cues.sort((a, b) => a.t - b.t), lastAt = {};
  return sorted.filter((c) => { if (c.type !== "tick" && c.type !== "key") return true; if (lastAt[c.type] != null && c.t - lastAt[c.type] < 0.06) return false; lastAt[c.type] = c.t; return true; });
}

function mapCues(add, el, dur, prep, t0, mp) {
  const p = mp || prep;
  const zw = p && p.ladder ? zoomWindow(p, dur) : null;
  const after = zw ? zw.end - 0.2 : 0;
  add(t0 + 0.05, "air", { gain: 0.5, len: 1.4 });
  if (zw) { add(t0 + zw.start, "riser", { len: zw.end - zw.start, gain: 0.8 }); add(t0 + zw.end - 0.05, "impact", { gain: 0.55, soft: true }); }
  (el.highlight || []).slice(0, 4).forEach((_, i) => add(t0 + after + 0.5 + i * 0.3, "swish", { gain: 0.35 }));
  (el.points || []).slice(0, 8).forEach((_, i) => add(t0 + after + 1.0 + i * 0.25, "pin", { gain: 0.55, pan: -0.4 + i * 0.2 }));
  if (el.measure || (el.route && el.route.length > 1) || el.arrow) add(t0 + after + 1.3, "scrape", { len: 1.0, gain: 0.4 });
  if (el.rings) for (let s = t0 + after + 1.2; s < dur - 0.3; s += 1) add(s, "sonar", { gain: 0.25 });
}

function elementCues(add, el, t, spec, dur, prep, i) {
  const pan = el.box ? ((+el.box[0] + +el.box[2] / 2) / 100) * 1.6 - 0.8 : 0;
  const enter = el.enter || (el.type === "arrow" || (el.type === "shape" && el.shape === "line") ? "draw" : "rise");
  // how it arrives
  if (enter === "stamp") add(t, "impact", { gain: 0.9, pan });
  else if (enter === "pop") add(t, "pop", { gain: 0.6, pan });
  else if (enter === "slide-left" || enter === "slide-right") add(t, "whoosh", { gain: 0.55, pan, len: 0.6, dir: enter === "slide-left" ? -1 : 1 });
  else if (enter === "wipe") add(t, "swish", { gain: 0.55, pan });
  else if (enter === "draw") add(t, "scrape", { gain: 0.45, len: 1.0, pan });
  else if (enter === "type") { const n = Math.min(60, String(el.text || el.headline || "").length); for (let c = 0; c < n; c += 2) add(t + c * 0.035, "key", { gain: 0.3, pan }); }
  else if (enter !== "none") add(t, "whoosh", { gain: TEXT_TYPES.has(el.type) && el.size === "s" ? 0.25 : 0.4, pan, len: 0.5 });
  // what it does once it is there
  switch (el.type) {
    case "number": case "change": for (let k = 0; k < 12; k++) { const u = k / 11; add(t + 0.1 + 1.3 * (1 - Math.pow(1 - u, 2)), "tick", { gain: 0.2 + 0.15 * u, pan }); } add(t + 1.45, "land", { gain: 0.7, pan }); break;
    case "countdown": for (let k = 0; k < 6; k++) add(t + 0.3 + k * 0.3, "tick", { gain: 0.45, pan, wood: true }); add(t + 2.0, "impact", { gain: 0.5, soft: true }); break;
    case "clock": for (let k = 0; k < 10; k++) add(t + 0.3 + k * 0.18, "tick", { gain: 0.35, pan, wood: true }); add(t + 2.1, "land", { gain: 0.6 }); break;
    case "seats": add(t + 0.2, "rustle", { len: 1.8, gain: 0.45 }); break;
    case "units": add(t + 0.2, "rustle", { len: 1.6, gain: 0.35 }); break;
    case "linechart": case "timeline": case "steps": case "path": add(t + 0.4, "scrape", { len: 1.6, gain: 0.35, pan }); break;
    case "bars": (el.items || []).slice(0, 6).forEach((_, k) => add(t + 0.2 + k * 0.15, "swish", { gain: 0.35, pan })); break;
    case "network": case "orgchart": (el.nodes || []).slice(0, 9).forEach((_, k) => add(t + 0.2 + k * 0.3, "pop", { gain: 0.4 })); break;
    case "roster": case "status": case "knowns": case "list": ((el.rows || el.items || el.known || []).slice(0, 7)).forEach((_, k) => add(t + 0.25 + k * 0.33, "tap", { gain: 0.4, pan })); if (el.type === "status" && (el.rows || []).some((r) => r && r.state === "alert")) for (let s = t + 1; s < dur - 0.3; s += 0.83) add(s, "pulse", { gain: 0.2 }); break;
    case "document": add(t, "paper", { gain: 0.7, pan }); add(t + 0.7, "marker", { len: 0.9, gain: 0.5, pan }); break;
    case "headlines": (el.items || []).slice(0, 5).forEach((_, k) => add(t + 0.2 + k * 0.45, "paper", { gain: 0.6, pan: k % 2 ? 0.3 : -0.3 })); break;
    case "post": add(t, "paper", { gain: 0.35, pan }); break;
    case "call": for (let s = t + 1.4; s < Math.min(dur - 0.3, t + 4); s += 0.5) add(s, "blip", { gain: 0.2 }); if (el.result) add(t + 2.0, "land", { gain: 0.6 }); break;
    case "inout": add(t + 0.3, "steps", { len: 1.3, gain: 0.4, pan: -0.5 }); add(t + 2.0, "swish", { gain: 0.5 }); add(t + 2.4, "steps", { len: 1.4, gain: 0.4, pan: 0.5 }); add(t + 2.8, "impact", { gain: 0.45, soft: true }); break;
    case "banner": add(t, "impact", { gain: 0.6 }); add(t + 0.1, "whoosh", { gain: 0.6, len: 0.5, dir: 1 }); break;
    case "map": { const mp = prep && prep.maps && prep.maps[i]; mapCues(add, el, dur, prep, t, mp); break; }
    default:
  }
}

// ---------- the sounds ----------

function noiseBuffer(ctx, seconds, color = "pink") {
  const n = Math.max(1, Math.floor(seconds * RATE)), buf = ctx.createBuffer(1, n, RATE), d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, last = 0, seed = 1337 + n;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
  for (let i = 0; i < n; i++) {
    const w = rnd();
    if (color === "white") d[i] = w;
    else if (color === "brown") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
  }
  return buf;
}
function roomImpulse(ctx) {
  const len = Math.floor(RATE * 0.45), buf = ctx.createBuffer(2, len, RATE);
  for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); let seed = 99 + c * 7; for (let i = 0; i < len; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = ((seed / 4294967296) * 2 - 1) * Math.pow(1 - i / len, 3.2); } }
  return buf;
}

function voice(ctx, out, cue) {
  const { t, type } = cue, g0 = cue.gain == null ? 0.5 : cue.gain;
  const pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-1, Math.min(1, cue.pan || 0)); pan.connect(out);
  const env = (node, a, d, peak, curve = 3) => { const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setTargetAtTime(0, t + a, d / curve); node.connect(g); g.connect(pan); return g; };
  const noise = (secs, color, filterType, f0, f1, q = 1) => {
    const s = ctx.createBufferSource(); s.buffer = noiseBuffer(ctx, secs, color);
    const f = ctx.createBiquadFilter(); f.type = filterType; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + secs);
    s.connect(f); s.start(t); s.stop(t + secs + 0.05); return f;
  };
  const tone = (freq, endFreq, secs, typ = "sine") => {
    const o = ctx.createOscillator(); o.type = typ; o.frequency.setValueAtTime(freq, t); if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + secs);
    o.start(t); o.stop(t + secs + 0.05); return o;
  };
  // grainy amplitude: tiny random dips, so long sounds feel physical
  const grain = (node, secs, depth = 0.35) => {
    const g = ctx.createGain(); const steps = Math.floor(secs * 90); let seed = Math.floor(t * 1000) + 7;
    for (let i = 0; i <= steps; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; g.gain.setValueAtTime(1 - depth * (seed / 4294967296), t + i / 90); }
    node.connect(g); return g;
  };
  switch (type) {
    case "whoosh": case "air": {
      const len = cue.len || (type === "air" ? 1.2 : 0.55);
      const f = noise(len, "pink", "bandpass", type === "air" ? 400 : 700, type === "air" ? 1600 : 3200, 0.9);
      const gn = grain(f, len, 0.25);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(g0 * 0.9, t + len * 0.45); g.gain.linearRampToValueAtTime(0, t + len);
      gn.connect(g); g.connect(pan);
      if (cue.dir) { pan.pan.setValueAtTime(-0.7 * cue.dir, t); pan.pan.linearRampToValueAtTime(0.7 * cue.dir, t + len); }
      break;
    }
    case "swish": { const f = noise(0.28, "white", "highpass", 1800, 5200, 0.7); env(grain(f, 0.28, 0.4), 0.06, 0.22, g0 * 0.55); break; }
    case "scrape": case "marker": {
      const len = cue.len || 1; const f = noise(len, "white", "bandpass", type === "marker" ? 2600 : 3800, type === "marker" ? 3400 : 3000, type === "marker" ? 3 : 2.2);
      const gn = grain(f, len, 0.6);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(g0 * 0.5, t + 0.05); g.gain.setValueAtTime(g0 * 0.45, t + len - 0.1); g.gain.linearRampToValueAtTime(0, t + len);
      gn.connect(g); g.connect(pan); break;
    }
    case "paper": {
      // a sheet landing: a soft slap, then crinkle
      env(noise(0.08, "white", "bandpass", 1200, 900, 0.8), 0.002, 0.07, g0 * 0.8);
      env(grain(noise(0.35, "white", "highpass", 3000, 6000, 0.5), 0.35, 0.8), 0.01, 0.3, g0 * 0.35);
      break;
    }
    case "rustle": { const len = cue.len || 1.5; const f = noise(len, "white", "bandpass", 2200, 4200, 1.2); const gn = grain(f, len, 0.85); const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(g0 * 0.4, t + 0.15); g.gain.linearRampToValueAtTime(0, t + len); gn.connect(g); g.connect(pan); break; }
    case "tick": case "tap": case "key": {
      // wood: a noise click with a small body
      const hi = type === "key" ? 4200 : cue.wood ? 1900 : 2800;
      env(noise(0.03, "white", "bandpass", hi * (cue.pitch || 1), null, 6), 0.001, 0.02, g0 * 1.8);
      env(tone(hi * 0.55 * (cue.pitch || 1), null, 0.05, "triangle"), 0.001, 0.035, g0 * 0.5);
      if (type === "tap") env(tone(180, 120, 0.1), 0.002, 0.08, g0 * 0.4);
      break;
    }
    case "pop": { env(tone(260, 170, 0.12), 0.002, 0.1, g0 * 0.7); env(noise(0.05, "pink", "lowpass", 2500, null, 0.7), 0.001, 0.04, g0 * 0.5); break; }
    case "land": { env(tone(120, 70, 0.25), 0.003, 0.22, g0 * 0.8); env(noise(0.12, "brown", "lowpass", 900, 300, 0.7), 0.002, 0.1, g0 * 0.9); env(noise(0.06, "white", "bandpass", 2200, null, 1.5), 0.001, 0.05, g0 * 0.25); break; }
    case "impact": {
      // a heavy, papery thud: low body, a cardboard crunch, a short tail
      env(tone(75, 38, 0.45), 0.003, 0.4, g0 * (cue.soft ? 0.6 : 1));
      env(noise(0.25, "brown", "lowpass", 700, 160, 0.8), 0.002, 0.22, g0 * 1.1);
      if (!cue.soft) for (let k = 0; k < 5; k++) { const tt = t + 0.004 + k * 0.011; const s = ctx.createBufferSource(); s.buffer = noiseBuffer(ctx, 0.02, "white"); const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1400 + k * 350; f.Q.value = 2; const g = ctx.createGain(); g.gain.setValueAtTime(g0 * 0.35, tt); g.gain.setTargetAtTime(0, tt, 0.006); s.connect(f); f.connect(g); g.connect(pan); s.start(tt); s.stop(tt + 0.03); }
      break;
    }
    case "riser": {
      const len = cue.len || 3;
      const f = noise(len, "pink", "highpass", 200, 3500, 0.8); const gn = grain(f, len, 0.2);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(g0 * 0.55, t + len * 0.85); g.gain.linearRampToValueAtTime(0, t + len); gn.connect(g); g.connect(pan);
      const r = tone(42, 70, len, "sine"); const rg = ctx.createGain(); rg.gain.setValueAtTime(0, t); rg.gain.linearRampToValueAtTime(g0 * 0.35, t + len * 0.8); rg.gain.linearRampToValueAtTime(0, t + len); r.connect(rg); rg.connect(pan);
      break;
    }
    case "pin": { [1, 2.76, 5.4].forEach((m, k) => env(tone(880 * m, null, 0.6, "sine"), 0.003, 0.5 - k * 0.12, g0 * (0.3 / (k + 1)))); env(noise(0.03, "white", "highpass", 5000, null, 0.7), 0.001, 0.02, g0 * 0.3); break; }
    case "sonar": { env(tone(220, 200, 0.6), 0.02, 0.5, g0 * 0.4); break; }
    case "pulse": { env(tone(60, 45, 0.3), 0.005, 0.25, g0 * 0.8); break; }
    case "blip": { env(tone(1250, 1180, 0.07, "triangle"), 0.002, 0.05, g0 * 0.3); break; }
    case "steps": { const len = cue.len || 1.2; for (let s = 0; s < len; s += 0.32) { const c = { ...cue, t: t + s, type: "tap", gain: g0 * 0.8 }; voice(ctx, out, c); } break; }
    default:
  }
}

// Render the cue list to audio, with a little room and a faint crackle bed.
export async function renderSfx(spec, seconds, prep) {
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Ctx) throw new Error("This browser can't make sound files. Use Chrome or Edge on a computer.");
  const ctx = new Ctx(2, Math.ceil(seconds * RATE), RATE);
  const master = ctx.createGain(); master.gain.value = 0.8;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.003; comp.release.value = 0.15;
  master.connect(comp); comp.connect(ctx.destination);
  const dry = ctx.createGain(); dry.gain.value = 1; dry.connect(master);
  const verb = ctx.createConvolver(); verb.buffer = roomImpulse(ctx);
  const wet = ctx.createGain(); wet.gain.value = 0.18; verb.connect(wet); wet.connect(master);
  const bus = ctx.createGain(); bus.connect(dry); bus.connect(verb);
  // texture bed: a very low crackle and air, so silence has grain too
  const bed = ctx.createBufferSource(); bed.buffer = noiseBuffer(ctx, seconds, "pink");
  const bf = ctx.createBiquadFilter(); bf.type = "bandpass"; bf.frequency.value = 2600; bf.Q.value = 0.5;
  const bg = ctx.createGain(); bg.gain.value = 0.012; bed.connect(bf); bf.connect(bg); bg.connect(master); bed.start(0);
  const crackle = ctx.createBuffer(1, Math.ceil(seconds * RATE), RATE), cd = crackle.getChannelData(0);
  let seed = 4242;
  for (let i = 0; i < cd.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; if (seed % 9000 === 0) { const amp = 0.05 + (seed % 100) / 1500; for (let j = 0; j < 40 && i + j < cd.length; j++) cd[i + j] += amp * Math.exp(-j / 6) * (j % 2 ? -1 : 1); } }
  const cs = ctx.createBufferSource(); cs.buffer = crackle; const cg = ctx.createGain(); cg.gain.value = 0.5; cs.connect(cg); cg.connect(master); cs.start(0);
  buildCues(spec, seconds, prep).forEach((c) => voice(ctx, bus, c));
  return ctx.startRendering();
}

export function wavBlob(buffer) {
  const ch = buffer.numberOfChannels, len = buffer.length, data = new DataView(new ArrayBuffer(44 + len * ch * 2));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); data.setUint32(4, 36 + len * ch * 2, true); w(8, "WAVE"); w(12, "fmt "); data.setUint32(16, 16, true);
  data.setUint16(20, 1, true); data.setUint16(22, ch, true); data.setUint32(24, buffer.sampleRate, true); data.setUint32(28, buffer.sampleRate * ch * 2, true);
  data.setUint16(32, ch * 2, true); data.setUint16(34, 16, true); w(36, "data"); data.setUint32(40, len * ch * 2, true);
  const chans = Array.from({ length: ch }, (_, c) => buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, chans[c][i])); data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
  return new Blob([data], { type: "audio/wav" });
}
