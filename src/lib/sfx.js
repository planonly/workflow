// The house sound: the Newswire set. Short strings, xylophone and low drums, tapping like a teletype, one made for
// each transition and logo and timed to it, and four to drop in by hand. Same files in the preview and the MP4.
// Built from public-domain (CC0) recordings: VS Chamber Orchestra Community Edition and Wyzowl's SFX Kit.
import whip1 from "../assets/sfx/whip-1.mp3";
import whip2 from "../assets/sfx/whip-2.mp3";
import whip3 from "../assets/sfx/whip-3.mp3";
import press1 from "../assets/sfx/press-1.mp3";
import press2 from "../assets/sfx/press-2.mp3";
import press3 from "../assets/sfx/press-3.mp3";
import zoom from "../assets/sfx/zoom.mp3";
import print from "../assets/sfx/print.mp3";
import through from "../assets/sfx/through.mp3";
import next from "../assets/sfx/next.mp3";
import story from "../assets/sfx/story.mp3";
import topic from "../assets/sfx/topic.mp3";
import tag from "../assets/sfx/tag.mp3";
import breaking from "../assets/sfx/breaking.mp3";
import opener from "../assets/sfx/opener.mp3";
import close from "../assets/sfx/close.mp3";
import whoosh from "../assets/sfx/whoosh.mp3";
import hit from "../assets/sfx/hit.mp3";
import riser from "../assets/sfx/riser.mp3";
import tick from "../assets/sfx/tick.mp3";

const FILES = { "whip-1": whip1, "whip-2": whip2, "whip-3": whip3, "press-1": press1, "press-2": press2, "press-3": press3, zoom, print, through, next, story, topic, tag, breaking, opener, close, whoosh, hit, riser, tick };
export const SFX_KINDS = [
  { kind: "whoosh", label: "Whoosh" },
  { kind: "hit", label: "Hit" },
  { kind: "riser", label: "Riser" },
  { kind: "tick", label: "Tick" },
];

const raw = new Map(); // one download per file, whatever asks for it
export async function sfxBuffer(ctx, kind) {
  const url = FILES[kind];
  if (!url) return null;
  if (!raw.has(kind)) raw.set(kind, fetch(url).then((r) => { if (!r.ok) throw new Error("sound"); return r.arrayBuffer(); }));
  // (decoding empties the bytes it's given, so it gets a copy)
  try { return await ctx.decodeAudioData((await raw.get(kind)).slice(0)); } catch (e) { raw.delete(kind); return null; }
}
