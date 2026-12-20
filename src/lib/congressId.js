// People from the Congress ID site (the UMBP-USA repo on the same GitHub
// Pages origin): members of Congress and executive/agency newsmakers, with the
// editors' name and photo corrections from Firestore (congress-id-overrides).
// Used by Tools → Graphics to fill a lower third or a photo card from a name.
import firebase from "./firebase";

const BASES = ["/UMBP-USA/", "/umbp-usa/"];
const STATES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", DC: "District of Columbia", PR: "Puerto Rico", GU: "Guam", VI: "U.S. Virgin Islands", AS: "American Samoa", MP: "Northern Mariana Islands" };

// the roles a person can carry on a lower third, most useful first
export function rolesFor(m) {
  if (m.kind === "newsmaker") return [m.title, [m.title, m.org].filter(Boolean).join(", ")].filter((x, i, a) => x && a.indexOf(x) === i);
  const st = STATES[m.state] || m.state, senate = m.chamber === "senate";
  const base = senate ? `U.S. Senator, ${m.party}-${st}` : `U.S. Representative, ${m.party}-${st}${m.district ? ` ${m.district}` : ""}`;
  const lead = (m.committees || []).filter((c) => !c.is_sub && /chair|ranking/i.test(c.title || "")).map((c) => `${c.title}, ${String(c.name).replace(/^(Senate|House) Committee on /, "").replace(/^(Senate|House) /, "")} Committee`);
  return [base, ...lead, senate ? `Sen. (${m.party}-${m.state})` : `Rep. (${m.party}-${m.state})`];
}

let loaded = null;
export function loadPeople() {
  if (loaded) return loaded;
  loaded = (async () => {
    let base = null, members = [], news = [];
    for (const b of BASES) {
      try {
        const r = await fetch(`${b}members.json`); if (!r.ok) continue;
        members = await r.json(); base = b;
        news = await fetch(`${b}newsmakers.json`).then((x) => (x.ok ? x.json() : [])).catch(() => []);
        break;
      } catch { /* try the next spelling */ }
    }
    if (!base) throw new Error("Couldn't reach the Congress ID site.");
    let over = {};
    try { (await firebase.firestore().collection("congress-id-overrides").get()).forEach((d) => { over[d.id] = d.data(); }); } catch { over = {}; }
    const people = [
      ...members.map((m) => ({ ...m, kind: "member", id: m.bio, name: (over[m.bio] && over[m.bio].name) || m.full, photo: (over[m.bio] && over[m.bio].photoDataUrl) || `${base}photos/${m.bio}.jpg` })),
      ...news.map((p) => ({ ...p, kind: "newsmaker", id: p.slug, name: (over[p.slug] && over[p.slug].name) || p.name, photo: (over[p.slug] && over[p.slug].photoDataUrl) || `${base}photos_people/${p.slug}.jpg` })),
    ];
    return people;
  })();
  loaded.catch(() => { loaded = null; });
  return loaded;
}

const fold = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function searchPeople(people, q, n = 8) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return people.filter((p) => { const h = fold(`${p.name} ${p.last || ""} ${p.state || ""} ${STATES[p.state] || ""} ${p.title || ""} ${p.org || ""}`); return words.every((w) => h.includes(w)); })
    .sort((a, b) => (fold(a.name).startsWith(words[0]) ? 0 : 1) - (fold(b.name).startsWith(words[0]) ? 0 : 1))
    .slice(0, n);
}
