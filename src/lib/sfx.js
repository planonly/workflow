// The house sound effects, made from nothing (no files to fetch or license): a whoosh for a graphic coming in,
// a hit for a big number, a riser into a reveal, a tick for a list. Same sound in the preview and the MP4.
import { SFX_LEN } from "./voPlan";

export const SFX_KINDS = [
  { kind: "whoosh", label: "Whoosh" },
  { kind: "hit", label: "Hit" },
  { kind: "riser", label: "Riser" },
  { kind: "tick", label: "Tick" },
];

// a fixed noise, so a sound is the same every time it's made
function noise(n, seed = 7) { const out = new Float32Array(n); let x = seed >>> 0; for (let i = 0; i < n; i += 1) { x = (x * 1664525 + 1013904223) >>> 0; out[i] = (x / 4294967296) * 2 - 1; } return out; }
// a band-pass filter whose centre moves over time (state-variable filter)
function sweep(src, rate, freqAt, q = 2.2) {
  const out = new Float32Array(src.length); let low = 0, band = 0;
  for (let i = 0; i < src.length; i += 1) {
    const f = 2 * Math.sin(Math.PI * Math.min(0.45, freqAt(i / rate) / rate));
    const high = src[i] - low - band / q; band += f * high; low += f * band; out[i] = band;
  }
  return out;
}

export function makeSfx(ctx, kind) {
  const rate = ctx.sampleRate, secs = SFX_LEN[kind] || 1, n = Math.ceil(secs * rate);
  const buf = ctx.createBuffer(2, n, rate);
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  if (kind === "whoosh") {
    const f = sweep(noise(n, 11), rate, (t) => 250 + 3200 * Math.sin(Math.PI * Math.min(1, t / secs)) ** 2);
    for (let i = 0; i < n; i += 1) { const t = i / rate, p = t / secs; const env = Math.sin(Math.PI * Math.min(1, p ** 0.7)) ** 2; const pan = p; L[i] = f[i] * env * 0.9 * (1.2 - pan * 0.6); R[i] = f[i] * env * 0.9 * (0.6 + pan * 0.6); }
  } else if (kind === "hit") {
    const nz = sweep(noise(n, 23), rate, () => 900, 0.8); let ph = 0;
    for (let i = 0; i < n; i += 1) { const t = i / rate; ph += (2 * Math.PI * (48 + 70 * Math.exp(-t * 18))) / rate; const v = Math.sin(ph) * Math.exp(-t * 3.2) * 0.95 + nz[i] * Math.exp(-t * 28) * 0.7; L[i] = v; R[i] = v; }
  } else if (kind === "riser") {
    const nz = sweep(noise(n, 31), rate, (t) => 300 + 4000 * (t / secs) ** 2, 3); let ph = 0;
    for (let i = 0; i < n; i += 1) { const t = i / rate, p = t / secs; ph += (2 * Math.PI * (180 + 900 * p * p)) / rate; const env = p ** 2 * (p > 0.97 ? (1 - p) / 0.03 : 1); const v = (Math.sin(ph) * 0.35 + nz[i] * 0.8) * env; L[i] = v * (1 - p * 0.2); R[i] = v * (0.8 + p * 0.2); }
  } else {
    let ph = 0;
    for (let i = 0; i < n; i += 1) { const t = i / rate; ph += (2 * Math.PI * 2100) / rate; const v = Math.sin(ph) * Math.exp(-t * 60) * 0.6; L[i] = v; R[i] = v; }
  }
  return buf;
}
