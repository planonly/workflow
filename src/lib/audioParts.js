// The sound of a stretch of a file, read straight from that stretch: a three-hour hearing costs no more memory than
// the minute of it a clip uses. (Reading a whole file at once runs out of memory on long ones.)
let libP = null;
const lib = () => libP || (libP = import("mediabunny"));
const open = new WeakMap(); // one reader per file

const WHOLE_MAX = 400e6; // small enough to read whole, for a browser that can't decode the file in parts
async function openSound(blob) {
  const mb = await lib();
  const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
  const track = await input.getPrimaryAudioTrack();
  if (!track) return { state: "none" };
  if (await track.canDecode()) return { state: "ok", sink: new mb.AudioBufferSink(track) };
  return { state: "whole" };
}
export function soundOf(blob) {
  if (!open.has(blob)) open.set(blob, openSound(blob).catch(() => ({ state: "whole" })));
  return open.get(blob);
}
let ac = null;
const wholes = new WeakMap();
function whole(blob) {
  if (!wholes.has(blob)) {
    const p = (async () => {
      if (blob.size > WHOLE_MAX) return null;
      if (!ac) ac = new OfflineAudioContext(2, 1, 48000);
      try { return await ac.decodeAudioData(await blob.arrayBuffer()); } catch (e) { return null; }
    })();
    wholes.set(blob, p);
  }
  return wholes.get(blob);
}

// { buffer, offset } of the sound from `from` to `to` seconds (offset: where `from` is in the buffer),
// or { missing: "none" (the file has no sound) | "unreadable" }
export async function readSound(blob, from, to) {
  const s = await soundOf(blob), a = Math.max(0, from), b = Math.max(a + 0.01, to);
  if (s.state === "none") return { missing: "none" };
  if (s.state === "ok") {
    try {
      let out = null, got = 0;
      for await (const { buffer, timestamp } of s.sink.buffers(a, b)) {
        if (!out) out = new AudioBuffer({ numberOfChannels: Math.min(2, buffer.numberOfChannels), length: Math.ceil((b - a) * buffer.sampleRate), sampleRate: buffer.sampleRate });
        const at = Math.round((timestamp - a) * out.sampleRate), skip = Math.max(0, -at), n = Math.min(buffer.length - skip, out.length - Math.max(0, at));
        if (n <= 0) continue;
        for (let c = 0; c < out.numberOfChannels; c += 1) out.copyToChannel(buffer.getChannelData(c).subarray(skip, skip + n), c, Math.max(0, at));
        got += n;
      }
      if (out && got > 0) return { buffer: out, offset: 0 };
    } catch (e) { /* try it whole */ }
  }
  const w = await whole(blob);
  return w ? { buffer: w, offset: a } : { missing: "unreadable" };
}

// how loud a stretch is, as `n` bars from 0 to 1 (for the waveform of a source clip)
export async function soundBars(blob, from, to, n = 240) {
  const r = await readSound(blob, from, to);
  if (!r.buffer) return null;
  const d = r.buffer.getChannelData(0), i0 = Math.floor(r.offset * r.buffer.sampleRate), len = Math.min(d.length - i0, Math.ceil((to - from) * r.buffer.sampleRate));
  if (len <= 0) return null;
  const out = new Array(n), step = len / n; let top = 0.02;
  for (let k = 0; k < n; k += 1) {
    let m = 0; const e = Math.min(d.length, i0 + Math.ceil((k + 1) * step)), hop = Math.max(1, Math.floor(step / 400));
    for (let i = i0 + Math.floor(k * step); i < e; i += hop) { const v = Math.abs(d[i]); if (v > m) m = v; }
    out[k] = m; if (m > top) top = m;
  }
  return out.map((v) => Math.min(1, v / top));
}
