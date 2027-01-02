// FIND PHOTOS, the app's side: asks our own Firebase function (functions/photos.js) to search the live web for pictures (Brave Search) and to
// bring the chosen photo in, because a browser can't read a file off another site.
import firebase from "./firebase";

const URL_ = "https://us-central1-tracktheedit.cloudfunctions.net/photos";

async function call(data, signal) {
  const u = firebase.auth().currentUser;
  if (!u) throw new Error("Sign in first.");
  let r;
  try {
    r = await fetch(URL_, { method: "POST", signal, headers: { "Content-Type": "application/json", Authorization: `Bearer ${await u.getIdToken()}` }, body: JSON.stringify({ data }) });
  } catch (e) { if (e.name === "AbortError") throw e; throw new Error("The photo search couldn't be reached. Check the connection and try again."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error((j.error && j.error.message && j.error.message !== "INTERNAL" && j.error.message) || "The photo search isn't answering. Try again in a moment.");
  return j.result || {};
}

// The searches worth running for a still, best first: image searches, then news, then the rest.
export const photoQueries = (finds) => {
  const order = { images: 0, news: 1, video: 2, x: 3 };
  const seen = new Set();
  return (finds || []).filter((f) => f && f.q && !seen.has(f.q) && seen.add(f.q)).sort((a, b) => (order[a.where] ?? 0) - (order[b.where] ?? 0)).slice(0, 4);
};

export const searchPhotos = async (q, signal) => (await call({ op: "search", q }, signal)).results || [];

// The chosen photo as a file, and who to credit: the photographer or agency when the page names them beside it, else the site.
export async function bringPhoto(r) {
  const { type, data, credit } = await call({ op: "get", image: r.image, page: r.page });
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const name = (r.title || "photo").replace(/[^\p{L}\p{N} _-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "photo";
  return { file: new File([bytes], `${name}.${type.split("/")[1].replace("jpeg", "jpg")}`, { type }), source: credit || r.name || r.site, exact: !!credit };
}

// Premiere can't open every web format, so anything but a JPG or PNG is saved as a JPG.
export async function forEditing(file) {
  if (/jpeg|png/.test(file.type)) return file;
  const img = await createImageBitmap(file), c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0);
  const b = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.95));
  return new File([b], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" });
}

// Settings → Photo search: does the saved key work? One small real search.
export const testPhotoKey = async () => (await searchPhotos("US Capitol building")).length;
