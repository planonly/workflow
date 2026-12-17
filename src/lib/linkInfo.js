// Who posted a video, its title and its thumbnail, from the link alone.
// YouTube answers this without a key (oEmbed). Anything else returns null and
// the person types the outlet.

export function youTubeId(url) {
  const s = String(url || "").trim();
  const m = s.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|live\/|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/i);
  return m ? m[1] : null;
}

const cache = new Map();
export async function lookUpVideo(url, { signal } = {}) {
  const id = youTubeId(url);
  if (!id) return null;
  if (cache.has(id)) return cache.get(id);
  const watch = `https://www.youtube.com/watch?v=${id}`;
  const tries = [
    `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`,
    `https://noembed.com/embed?url=${encodeURIComponent(watch)}`,
  ];
  for (const u of tries) {
    try {
      const r = await fetch(u, { signal });
      if (!r.ok) continue;
      const j = await r.json();
      if (!j || j.error || !j.author_name) continue;
      const out = {
        id,
        outlet: String(j.author_name).trim(),
        title: String(j.title || "").trim(),
        // the largest frame YouTube keeps; hqdefault always exists
        thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      };
      cache.set(id, out);
      return out;
    } catch (e) {
      if (signal && signal.aborted) return null;
    }
  }
  return null;
}
