// The playground's free voice, in its own thread so the page stays responsive while it speaks.
import { KokoroTTS } from "kokoro-js";

let tts = null;
self.onmessage = async (e) => {
  const { id, text } = e.data || {};
  try {
    if (!tts) tts = KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "wasm" }).catch((err) => { tts = null; throw err; });
    const m = await tts;
    const out = await m.generate(text, { voice: "am_michael", speed: 1 });
    const pcm = out.audio instanceof Float32Array ? out.audio : new Float32Array(out.audio);
    self.postMessage({ id, pcm, sr: out.sampling_rate || 24000 }, [pcm.buffer]);
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
