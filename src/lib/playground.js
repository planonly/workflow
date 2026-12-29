// The Clip Studio playground: one finished package per desk, made up for testing, opened in the real
// panel. Nothing is generated (no AI), the voice is the free test voice, and nothing is saved to the team.
import { pressTemplate } from "./pressTemplates";

const pkg = (type, f, desk) => ({ kind: "custom", pkg: type, overlay: ["strip", "lowerThird", "twoGuests", "locator", "source", "sourcePlace"].includes(type), covers: f.covers, title: f.headline || f.name || type, code: pressTemplate(type, { ...f, desk }), fields: { ...f, desk } });

const EXPLAINER = () => {
  const d = "EXPLAINER";
  return {
    title: "Playground · Explainer Desk: New Jersey's home-school forms",
    format: "article",
    transcript: "New Jersey Gov. Mikie Sherrill is the latest Democrat to opt her state into the federal school choice program. (Playground article: made-up test copy.)",
    result: {
      videos: [{ titleDescriptive: "New Jersey Wants Doctor-Signed Forms From Home-Schoolers", packaging: { thumb: { layout: "number", n: 1, of: 50, claim: "ONLY NEW JERSEY", photos: [{ slot: "a", what: "A family home-schooling at a kitchen table", look: { frame: "Medium shot, parent and child side by side", detail: "A parent helping a child with a workbook at a kitchen table, both looking at the page, warm daylight", when: "Any recent photo; New Jersey if a news photo is available", avoid: "A classroom, a stock image with a watermark, children facing the camera", else: "A close-up of hands on a workbook at a kitchen table" }, find: [{ q: "home school family kitchen table", where: "images" }] }] }, confirm: "paperwork no other state asks for" } }],
      voiceover: {
        house: true,
        angle: "New Jersey opens school choice and tightens home-schooling at once",
        morph: { beats: [
          { block: "v1", at: "New Jersey just opened its doors", layout: "column", shape: "count", n: 60, big: "1.5M", label: "STUDENTS ELIGIBLE", unit: "Each dot = 25,000 students" },
          { block: "v1", at: "In the same month", layout: "column", shape: "flow", big: "", label: "NEW PAPERWORK", unit: "" },
          { block: "v2", at: "They would also need a wellness form", layout: "overprint", shape: "window", n: 30, of: 35, big: "30", label: "DAYS FOR THE EXAM", unit: "" },
          { block: "v3", at: "No other state asks for that", layout: "letterbox", shape: "oneOf", of: 50, big: "1 OF 50", label: "ONLY NEW JERSEY", unit: "" },
        ] },
        packageChosen: 0, packageWhy: "The clearest story, and its claim is the most surprising fact in the article.",
        packages: [
          { story: "New Jersey wants rules for home-schoolers that no other state has", question: "What would the bill make families do?", promise: "Exactly what the forms require and why no other state asks for them", ending: "Where the bill goes next", title: "New Jersey Wants Doctor-Signed Forms From Home-Schoolers", opening: "Say the bill asks for paperwork no other state does", thumb: { layout: "number", n: 1, of: 50, claim: "ONLY NEW JERSEY" } },
          { story: "The state opened school choice and tightened home-schooling in the same month", question: "Why both at once?", promise: "How the two moves fit together", ending: "What families do next", title: "New Jersey Opened School Choice, Then Went After Home-Schoolers", opening: "Say both happened in the same month", thumb: { layout: "photo", place: "Trenton", line1: "SAME", line2: "MONTH" } },
          { story: "Would the bill have saved the girl it was written for?", question: "Would the forms have changed what happened?", promise: "What the record shows about the case", ending: "Why that matters for the bill", title: "The Case Behind New Jersey's Home-School Bill", opening: "Say police had been called eight times", thumb: { layout: "quote", quote: "It wouldn't have changed it" } },
        ],
        blocks: [
          { id: "v1", type: "vo", label: "The news", text: "New Jersey just opened its doors to school choice. About one and a half million students can now apply for federal scholarships. In the same month, the state Senate passed a bill that puts new paperwork on families who teach at home, paperwork no other state asks for.",
            shots: [{ covers: "New Jersey just opened its doors to school choice.", show: "Gov. Mikie Sherrill at a press event", look: { frame: "Waist up, at a podium", detail: "Sherrill speaking, mid-sentence, the New Jersey state seal or flags behind her", when: "Her school choice announcement, December 2026", avoid: "Her congressional portrait or campaign photos from 2025", else: "Any recent photo of her at a Trenton press conference" }, find: [{ q: "Mikie Sherrill school choice", where: "news" }] },
              { covers: "In the same month, the state Senate passed a bill that puts new paperwork on families who teach at home, paperwork no other state asks for.", show: "New Jersey State Senate floor", find: [{ q: "New Jersey Senate session December 2026", where: "video" }] }],
            graphics: [pkg("strip", { type: "strip", headline: "New Jersey joins school choice", topic: "Education", place: "Trenton", covers: "New Jersey just opened its doors to school choice." }, d)] },
          { id: "v2", type: "vo", label: "The forms", text: "Today, a family that home-schools doesn't have to tell the state anything. Under the bill, they would file a withdrawal form with their school district every year. They would also need a wellness form, signed by a medical professional who examined the child within thirty days.",
            shots: [{ covers: "Today, a family that home-schools doesn't have to tell the state anything.", show: "A family teaching at a kitchen table", find: [{ q: "home school family New Jersey", where: "images" }] },
              { covers: "They would also need a wellness form, signed by a medical professional who examined the child within thirty days.", show: "A pediatrician's office", find: [{ q: "pediatrician exam room", where: "images" }] }],
            graphics: [pkg("strip", { type: "strip", headline: "A doctor's form every year", topic: "Education", place: "Trenton", covers: "Under the bill, they would file a withdrawal form with their school district every year." }, d)] },
          { id: "v3", type: "vo", label: "No other state", text: "No other state asks for that, according to the Home School Legal Defense Association. The bill now goes to the Assembly, where families plan to fight it.",
            shots: [{ covers: "The bill now goes to the Assembly, where families plan to fight it.", show: "Families rallying outside the New Jersey State House", find: [{ q: "New Jersey State House home school rally", where: "news" }] }],
            graphics: [pkg("strip", { type: "strip", headline: "Only New Jersey asks this", topic: "Education", place: "Trenton", covers: "No other state asks for that, according to the Home School Legal Defense Association." }, d),
              pkg("quoteCard", { type: "quoteCard", quote: "No other state has such a requirement.", highlights: ["No other state"], name: "Home School Legal Defense Association", role: "Advocacy group", said: "December 2026", context: "On the New Jersey bill", source: "HSLDA", covers: "No other state asks for that, according to the Home School Legal Defense Association." }, d)] },
        ],
        short: {
          title: "NJ wants a doctor's note to home-school", headline: "NJ home-school rules", pinnedComment: "The full story is linked below.", words: 33,
          lines: [
            { say: "New Jersey wants a doctor's note to home-school.", big: ["A DOCTOR'S", "NOTE TO", "HOME-SCHOOL"], hl: [1], shape: "window", n: 30, of: 35, label: "EXAM WITHIN 30 DAYS", show: "A pediatrician's office", find: [] },
            { say: "No other state asks for that.", big: ["NO OTHER", "STATE DOES", "THIS"], hl: [0], shape: "oneOf", of: 50, label: "ONLY NEW JERSEY", show: "New Jersey State House", find: [] },
            { say: "How families plan to stop it is in the full video.", big: ["HOW THEY'LL", "FIGHT IT"], hl: [0], shape: "none", label: "", show: "", find: [] },
          ],
        },
      },
    },
  };
};

const NEWS = () => {
  const d = "NEWS";
  return {
    title: "Playground · News Desk: France deploys police for protests",
    format: "segment",
    transcript: [
      "[00:00:00-00:00:06] Anchor: Good evening. France is deploying seventy thousand police officers across the country tonight.",
      "[00:00:06-00:00:14] Anchor: The interior ministry says the move comes ahead of nationwide protests over the cost of living.",
      "[00:00:14-00:00:20] Anchor: Our correspondent is in Paris.",
      "[00:00:20-00:00:31] Minister Laurent Duval: We will protect the right to protest, and we will protect every citizen who is not protesting.",
      "[00:00:31-00:00:40] Reporter: Unions say more than two hundred marches are planned for Saturday.",
    ].join("\n"),
    result: {
      videos: [{ titleDescriptive: "France sends 70,000 police ahead of protests", packaging: { thumb: { layout: "photo", place: "Paris, France", line1: "FRANCE SENDS", line2: "70,000 POLICE", photos: [{ slot: "a", what: "French riot police lined up on a Paris street", find: [{ q: "France riot police Paris protests", where: "news" }] }] }, confirm: "France is deploying seventy thousand police officers" } }],
      voiceover: {
        house: true,
        angle: "France braces for Saturday",
        coldOpen: { speaker: "Anchor", startsWith: "Good evening. France is deploying", endsWith: "over the cost of living.", timecode: "00:00:00-00:00:14", quote: "Good evening. France is deploying seventy thousand police officers across the country tonight. The interior ministry says the move comes ahead of nationwide protests over the cost of living." },
        blocks: [
          { id: "v1", type: "vo", label: "Our anchor", text: "The government wants the officers in place by Friday night. The minister in charge says the goal is to keep marches peaceful, not to stop them.",
            shots: [{ covers: "The government wants the officers in place by Friday night.", show: "French riot police lined up in Paris", find: [{ q: "France police deployment protests", where: "news" }] }],
            graphics: [pkg("strip", { type: "strip", headline: "France sends 70,000 police", topic: "World", place: "Paris", covers: "The government wants the officers in place by Friday night." }, d)] },
          { id: "c1", type: "clip", speaker: "Minister Laurent Duval", startsWith: "We will protect the right", endsWith: "who is not protesting.", timecode: "00:00:20-00:00:31", quote: "We will protect the right to protest, and we will protect every citizen who is not protesting.",
            graphics: [pkg("lowerThird", { type: "lowerThird", name: "Laurent Duval", role: "Interior minister (playground)", place: "Paris", covers: "" }, d)] },
          { id: "v2", type: "vo", label: "Saturday", text: "Unions say more than two hundred marches are planned for Saturday. It would be the largest day of protest in France this year.",
            shots: [{ covers: "Unions say more than two hundred marches are planned for Saturday.", show: "Union banners at a Paris march", find: [{ q: "Paris union march cost of living", where: "news" }] }],
            graphics: [pkg("strip", { type: "strip", headline: "200 marches set for Saturday", topic: "World", place: "Paris", covers: "Unions say more than two hundred marches are planned for Saturday." }, d)] },
        ],
      },
    },
  };
};

const HILL = () => {
  const d = "HILL";
  return {
    title: "Playground · Hill Desk: a hearing clash",
    format: "clipAnalysis",
    transcript: [
      "[00:00:00-00:00:09] Sen. Ross: You told this committee in March that the program had no backlog. Was that true?",
      "[00:00:09-00:00:18] Attorney General Hale: Senator, the numbers I gave you were the numbers I had at the time.",
      "[00:00:18-00:00:24] Sen. Ross: Then you misled Congress.",
    ].join("\n"),
    result: {
      videos: [{ titleDescriptive: "Senator to attorney general: you misled Congress", packaging: { thumb: { layout: "faceoff", quote: "You misled Congress", nameA: "Sen. Ross", nameB: "AG Hale", photos: [{ slot: "a", what: "The senator mid-question, leaning in", find: [] }, { slot: "b", what: "The attorney general answering", find: [] }] }, confirm: "Then you misled Congress" } }],
      voiceover: {
        house: true,
        angle: "A backlog the department said didn't exist",
        blocks: [
          { id: "c1", type: "clip", speaker: "Sen. Ross (playground)", startsWith: "You told this committee", endsWith: "Was that true?", timecode: "00:00:00-00:00:09", quote: "You told this committee in March that the program had no backlog. Was that true?" },
          { id: "v1", type: "vo", label: "What's at stake", text: "The backlog matters because the law gives the department ninety days. Miss that, and a court can step in.",
            shots: [{ covers: "The backlog matters because the law gives the department ninety days.", show: "The Justice Department building", find: [{ q: "Justice Department building Washington", where: "images" }] }] },
          { id: "c2", type: "clip", speaker: "Attorney General Hale (playground)", startsWith: "Senator, the numbers I gave", endsWith: "I had at the time.", timecode: "00:00:09-00:00:18", quote: "Senator, the numbers I gave you were the numbers I had at the time." },
        ],
      },
    },
  };
};

export const PLAYGROUNDS = [
  { id: "explainer", name: "Explainer Desk", note: "An article video: three voice-overs, the morphing animation, headline strips, a quote card, the vertical Short and the thumbnail.", make: EXPLAINER },
  { id: "news", name: "News Desk", note: "A news segment: the anchor's cold open, a soundbite with a lower third, strips and the thumbnail.", make: NEWS },
  { id: "hill", name: "Hill Desk", note: "A hearing clash: two clips, an analysis voice-over and the two-face thumbnail.", make: HILL },
];
