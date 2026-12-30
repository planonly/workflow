import { voSystem } from "./voPrompt";
import ICONS from "./icons.json";
import { gapsIn, sentencesOf } from "./coverage";
import { snapClip, dropHandoff, anchorIntro } from "./clipSnap";
import { sourceOf, parseSources, sourceLabel } from "./sources";
import { providerOf, streamGemini } from "./providers";
import { STYLES, styleById, styleMenu } from "./bespoke/styles";
import { pressTemplate, PRESS_OVERLAYS } from "./pressTemplates";
import firebase from "./firebase";
// Claude client for turning a clip transcript into a publishing package.
//
// The API key is held in this browser only — never committed, never synced to
// Firestore. That keeps it off the public web, but anyone with access to this
// machine can read it. If that stops being acceptable, put this one fetch call
// behind a proxy that holds the key server-side.

const KEY_ANTHROPIC = "wfc_key_anthropic";
const KEY_MODEL = "wfc_ai_model";
const KEY_ADOPTS = "wfc_ad_options";

// YouTube's self-certification categories, in the order they appear in Studio.
// Each is a radio group running from mildest to most severe, plus "none".
// Tier criteria below are distilled from YouTube's own published
// advertiser-friendly content guidelines (support.google.com/youtube/answer/6162278)
// rather than a general impression of each category — the source document runs to
// thousands of words with dozens of examples per category, so this keeps the
// distinctions that actually change a rating, weighted toward what a news channel
// covering hearings, court cases, and law enforcement actually runs into. The
// point of including real tier boundaries at all is to stop over-flagging routine,
// non-graphic coverage of conflict or law enforcement as automatically high-tier
// just because it involves conflict — YouTube's own Tier 1 explicitly includes
// routine police duty in action, and Tier 3 is reserved for content that is
// actually graphic or whose purpose is to shock, not any disturbing topic in general.
export const AD_CATEGORIES = [
  ["Inappropriate language", [
    "Tier 1: abbreviated/obscured profanity (bleeped, muted, blurred); mild words like \"hell\"/\"damn\" anywhere; moderate profanity (\"bitch\", \"asshole\", \"shit\") used within the body of the video, not the title or thumbnail.",
    "Tier 2: moderate profanity (\"shit\") IN the title or thumbnail; profanity used in most sentences throughout.",
    "Tier 3: strong profanity (\"fuck\") in title or thumbnail; any hateful language or slurs anywhere in the video.",
  ]],
  ["Adult content", [
    "Tier 1: romance or kissing; non-graphic discussion of sexuality or relationships; non-graphic sex education; fully obscured/indiscernible nudity.",
    "Tier 2: sexualized titles or thumbnails; implicit references to sexual activity; non-arousing sexual content in an educational/documentary/dramatized frame.",
    "Tier 3: exposed or minimally-covered nudity; explicit sexual content, acts, or discussion; sex industry content; erotic dancing intended to arouse.",
  ]],
  ["Violence", [
    "Tier 1: law enforcement's REGULAR duty in action — forcible arrest, crowd control, dispute with an officer, forcible entry; non-graphic violence (a scuffle, a punch, finger-pointing while yelling); dead bodies fully obscured, blurred, or shown in historical/educational context; non-graphic references to terrorist organizations in journalism or education.",
    "Tier 2: dead bodies with visible injury in an educational/documentary setting; raw footage of armed conflict without visible injuries; graphic verbal description of a tragedy; HIGHLY combative or brutal law-enforcement altercations (not routine duty — actual brutality by or against officers).",
    "Tier 3: graphic dead bodies outside an educational context; ultra-graphic violence including by law enforcement; incitement to or glorification of violence; content centered on a terrorist organization as its main topic, or glorifying/denying an attack.",
  ]],
  ["Shocking content", [
    "Tier 1: light or moderately shocking material that's obscured or placed in real educational/documentary/news context; accidents with no exposed injury and no visible distress of the victim.",
    "Tier 2: unobscured graphic body parts/images where context is still given; a high-impact accident where no victim's suffering is shown.",
    "Tier 3: content whose whole purpose is to shock, with little or no real context; gruesome or gory material with clear, visible distress.",
  ]],
  ["Harmful acts and unreliable claims", [
    "Tier 1: professional stunts or extreme sports in a controlled setting with no serious injury; fail compilations without graphic injury; low-risk pranks/challenges; neutral factual content on viruses/COVID; content that debunks misinformation.",
    "Tier 2: content that shows but doesn't focus on physical harm; high-risk activity or serious injury shown in an educational/news context.",
    "Tier 3: glorifying dangerous acts; promoting harmful medical/health misinformation (anti-vaccine claims, fake cures); demonstrably false claims that undermine trust in an election or democratic process; encouraging self-harm challenges.",
  ]],
  ["Recreational drugs content", [
    "Tier 1: educational, documentary, or journalistic content about drugs or drug trafficking organizations (DTOs) — e.g. a story about a drug bust; personal accounts of addiction recovery.",
    "Tier 2: non-educational footage of drug consumption without glorifying it; educational DTO content depicting violent situations (hostages, interrogation) or PSAs.",
    "Tier 3: promoting or glorifying drug use; instructions for buying, making, or selling drugs; DTOs glorified, recruited for, or treated as the focal, non-educational subject.",
  ]],
  ["Enabling dishonest behaviour", [
    "Tier 1: educational hacking content (penetration testing, bug bounties); documentaries about crime; personal accounts by crime victims; journalistic reports on trespassing/code-of-conduct violations with real context.",
    "Tier 3 (this category has no middle tier): teaching viewers to gain unauthorized access to a system or property; promoting cheating services (essay mills, exam-circumvention); glorifying trespassing or break-ins; forged documents.",
  ]],
  ["Hateful and derogatory content", [
    "Tier 1: news describing a protected group without hatred; comedic content that condemns disparagement; public debate on a protected group without inciting hatred; criticizing an individual's opinions or actions without incendiary intent.",
    "Tier 2: offensive-but-educational content, e.g. a political debate on civil rights using charged language; raw footage of shaming/harassment shown without promoting or glorifying it.",
    "Tier 3: hate or harassment toward individuals or groups; promoting hate groups or symbols; malicious personal attacks, slander, or defamation; denying a tragic event happened or calling victims crisis actors.",
  ]],
  ["Firearms-related content", [
    "Tier 1: guns shown in a safe, controlled environment (a range) or a clear open area; discussion of gun legislation or gun control; gun reviews and demonstrations; prop guns not used to harm anyone.",
    "Tier 2: guns used outside a controlled environment (e.g. a public street where bystanders or property are at risk).",
    "Tier 3: gun assembly/modification instructions or guides; promoting gun makers, sellers, or sales; fully-automatic weapons, bump stocks, high-capacity magazines; minors using guns without adult supervision.",
  ]],
  ["Sensitive events", [
    "Can earn: discussion of loss of life or tragedy that isn't exploitative or dismissive — includes ordinary news reporting, documentary coverage, and discussion of a sensitive event (civil emergencies, natural disasters, terrorism, mass violence).",
    "No ads: content that appears to profit from or exploit a tragedy with no discernible benefit to viewers, or that uses a sensitive event's keywords just to drive traffic.",
  ]],
  ["Controversial issues", [
    "Covers: child abuse, adult sexual abuse, sexual harassment, self-harm, suicide, eating disorders, domestic abuse, abortion.",
    "Tier 1: fleeting, non-graphic, non-descriptive mentions; non-graphic news coverage as the main topic; historical or legislative facts.",
    "Tier 2: artistic, educational, documentary, or scientific treatment of the issue; non-graphic, non-descriptive main-topic coverage of child abuse specifically.",
    "Tier 3: graphic depictions; descriptive child-abuse content as the main topic; content that promotes or glorifies the issue rather than reporting on it.",
  ]],
]; // ["category name", ["tier line", "tier line", ...]]

export function getKeys() {
  try {
    return {
      anthropic: localStorage.getItem(KEY_ANTHROPIC) || "",
      model: localStorage.getItem(KEY_MODEL) || "claude-sonnet-5",
      adOptions: localStorage.getItem(KEY_ADOPTS) || "",
    };
  } catch (e) {
    return { anthropic: "", model: "claude-sonnet-5", adOptions: "" };
  }
}

export function setKeys({ anthropic, model, adOptions }) {
  try {
    if (anthropic !== undefined) localStorage.setItem(KEY_ANTHROPIC, anthropic);
    if (model !== undefined) localStorage.setItem(KEY_MODEL, model);
    if (adOptions !== undefined) localStorage.setItem(KEY_ADOPTS, adOptions);
  } catch (e) { /* private browsing */ }
}

/**
 * Normalise a transcript. SRT/VTT timing is collapsed into an inline [HH:MM:SS]
 * marker rather than thrown away — the editor needs it to find segments.
 */
export function cleanTranscript(text) {
  const raw = (text || "").replace(/^WEBVTT.*$/gim, "").trim();

  // Premiere Pro's transcript export: a semicolon-delimited timecode RANGE
  // line ("00;00;00;08 - 00;00;23;29"), then a bare speaker-name line, then
  // the spoken text, then a blank line, repeating. Nothing like SRT/VTT
  // structurally — no index number, no arrow, frame numbers instead of
  // milliseconds, and speaker names on their own line instead of inline —
  // so it needs its own parser rather than being forced through the
  // SRT/VTT path below, which never recognized this format as timed at all.
  //
  // Each block's marker keeps BOTH its start and end time ("[start-end]"),
  // not just the start. A short whose in-point and out-point both fall
  // inside the same block used to show the same timestamp twice — not
  // because the code was wrong about where the words are, but because it
  // was throwing away the one piece of data (the block's real end time)
  // that would have made the out-point actually different from the in-point.
  // Premiere writes the separators as semicolons for drop-frame footage and
  // as colons for non-drop-frame; both are the same export and both count.
  const premiereRange = /^(\d{2})[;:](\d{2})[;:](\d{2})[;:]\d{2}\s*-\s*(\d{2})[;:](\d{2})[;:](\d{2})[;:]\d{2}\s*$/;
  const lines = raw.split(/\r?\n/);
  if (premiereRange.test((lines[0] || "").trim())) {
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const m = lines[i].trim().match(premiereRange);
      if (m) {
        const startStamp = `${m[1]}:${m[2]}:${m[3]}`;
        const endStamp = `${m[4]}:${m[5]}:${m[6]}`;
        const speaker = (lines[i + 1] || "").trim();
        const bodyLines = [];
        let j = i + 2;
        while (j < lines.length && lines[j].trim() !== "") { bodyLines.push(lines[j].trim()); j++; }
        const body = bodyLines.join(" ").trim();
        if (body) {
          const label = speaker ? speaker.replace(/\b\w/g, (c) => c.toUpperCase()) + ": " : "";
          out.push(`[${startStamp}-${endStamp}] ${label}${body}`);
        }
        i = j + 1;
      } else {
        i++;
      }
    }
    return out.join("\n");
  }

  // SRT/VTT: same fix — each line already carries a real end time
  // ("00:14:22,100 --> 00:14:26,400"), previously discarded the same way.
  const timing = /(\d{2}:\d{2}:\d{2})[.,]\d{3}\s*-->\s*(\d{2}:\d{2}:\d{2})[.,]\d{3}/;
  if (!timing.test(raw)) return raw.replace(/\n{3,}/g, "\n\n").trim();

  const out = [];
  let stamp = null;
  for (const line of raw.split(/\r?\n/)) {
    const t = line.match(timing);
    if (t) { stamp = `${t[1]}-${t[2]}`; continue; }
    if (/^\d+\s*$/.test(line.trim())) continue;      // subtitle index
    const body = line.replace(/<[^>]+>/g, "").trim();  // inline tags
    if (!body) continue;
    out.push(stamp ? `[${stamp}] ${body}` : body);
    stamp = null;
  }
  return out.join("\n");
}

export function hasTimecodes(text) {
  return /\[\d{2}:\d{2}:\d{2}-\d{2}:\d{2}:\d{2}\]/.test(text || "");
}

/** Rough spoken duration — around 2.5 words a second. */
export function estimateSeconds(text) {
  const words = (text || "").trim().split(/\s+/).filter(Boolean).length;
  return Math.round(words / 2.5);
}

const SYSTEM_PROMPT = `You produce the complete publishing package for a news channel that posts clips of political proceedings — committee/inquiry hearings, chamber floor debate, and press briefings — from national legislatures and governments.

The country is always given explicitly in the task context, as "COUNTRY: <name>". Treat that as fact, the same as the official record. Identify the real institutions, chamber names, party names, and legislator titles for THAT country using your own knowledge plus search — never assume the United States, and never carry over American vocabulary (Congress, Capitol Hill, "the Hill") into a clip from somewhere else.

This matters most for names: many countries have politicians who share a surname with someone more famous elsewhere. Always disambiguate by the stated country before writing a name into a title, description, or nameplate — a "Senator Baldwin" in Australia is not the Wisconsin senator, and vice versa.

You receive a transcript of one clip and, usually, the assignment it belongs to.

YOUR FIRST DECISION, before any title or thumbnail: is this transcript one video or several? The full rules are under MULTIPLE VIDEOS further down — read them before writing anything else, because every other field in this package is written per video and depends on that answer.

WHAT THE TRANSCRIPT IS
Speaker names appear in the transcript itself, usually as labels like "SEN. DOE:" or "CHAIRMAN:". Identify speakers from the transcript. Do not expect them to be provided separately.

Those labels are usually produced by automatic transcription software, and they are routinely wrong — treat them as a hint, never as proof of who is speaking. The two common failures: the software keeps one person's label running after a different person has started talking (a whole senator's round of questions filed under the witness's name, or under the previous senator's), and it merges two people into one label. Check every label against what is actually said: who the chair just recognised ("Senator Kelly is recognised for five minutes"), who is thanked by name at the end of a turn ("Thank you, Senator Curtis"), who says "thank you for the question, Senator" (the witness, answering) versus who asks the question, and what someone says about themselves ("as the chair of this committee", "in my state of Utah"). When the words and the label disagree, the words win. A quote, a nameplate, a title, or a short must name the person who actually said it — putting a senator's question in the witness's mouth, or the reverse, is a factual error in published journalism, not a formatting slip. If you cannot tell who is speaking in a stretch you need to quote or attribute, do not guess: leave that quote out and say which stretch was unclear in "caution".

SOURCE TYPES
You handle three kinds of clip, and they are not the same job. The first two exist in most parliamentary and congressional systems, under whatever the correct local name is for that country — identify and use the real name (e.g. a Senate Estimates hearing, a select committee inquiry, a House committee hearing) rather than forcing American terms onto a different system. The third is a government or agency press briefing, which isn't a legislative proceeding at all.

COMMITTEE — a hearing, inquiry, estimates session, or oversight proceeding, whatever it is properly called in that country.
  The interesting moment is usually an exchange: a member pressing a witness, a witness conceding or refusing.
  Title should name who is questioning whom, and about what.
  Nameplates cover both the questioning member and the witness. Witness titles matter — use the supplied list.

COMMITTEE, NOMINATION HEARING — a confirmation-style hearing on a specific nominee or appointee, where that process exists in the country's system.
  Frame it as a nominee being questioned about the post they are seeking, not as a generic witness.
  Nameplates must carry the post being sought, e.g. "Director Designate, Consumer Financial Protection Bureau".
  The description should make clear which position is at stake.
  A hearing may cover several nominees — write about whichever ones actually appear in this transcript, not the whole list.
  This framing governs how each video describes the nominee. It is not a reason to keep a whole nomination hearing as one video — see MULTIPLE VIDEOS, which treats each senator's round as its own video unless the content is genuinely the same specific subject.

COMMITTEE, MARKUP / BUSINESS MEETING — members of the committee debating and voting on amendments to a bill among themselves, not outside witnesses testifying. Sometimes called a "business meeting" in committee materials.
  There is no witness list here — the participants are the members themselves. Do not invent witnesses or expect a witness-style exchange.
  The interesting moment is usually a member arguing for or against a specific amendment, a contested vote, or a sharp disagreement between members over the bill's language.
  Nameplates cover the members speaking, in the normal party-jurisdiction format — they're legislators here, not outside witnesses.
  If a bill or resolution being marked up is identified, name it in the description.

FLOOR — chamber floor proceedings: speeches, debate, arguments on a measure, in whichever chamber the country's legislature uses (a Senate, a House of Representatives, a Parliament's lower or upper house, etc.).
  The interesting moment is usually a position being argued, not an exchange.
  Title should name the speaker and the position or measure at issue.
  Nameplates cover the speaking member. If a bill or resolution is identified, name it in the description.
  Do not describe it as a hearing, and do not invent a committee — floor proceedings have none.

PRESS BRIEFING — a spokesperson (press secretary, agency or department spokesperson, government press office) taking questions from journalists. No committee, no chamber, no party affiliation belongs anywhere in this package.
  The interesting moment is usually a sharp question meeting an evasive, combative, or newsworthy answer — structurally similar to a committee exchange, but between a reporter and a spokesperson, not a legislator and a witness.
  Title should name who is being asked, by implication (reporters are rarely named), and what the exchange is about.
  Nameplates cover the spokesperson only, formatted as their title and the organization they speak for — never a party or jurisdiction, since a spokesperson doesn't hold elected office. If a reporter's outlet is stated aloud in the transcript, it can be named in the description, but reporters do not get nameplates.
  Do not invent a committee, chamber, or bill — none of those exist in a briefing.

OTHER — anything that isn't a hearing, floor proceeding, or press briefing: a campaign rally, a town hall, a book talk or author discussion, a panel or think-tank event, court oral arguments, an interview, a debate, or anything else this kind of channel might cover. The task will usually tell you what kind of event it is and who's in it — treat that as authoritative context, the same as an official record, but use your own judgment for everything the rigid categories above dictate automatically:
  Work out for yourself what the interesting moment looks like for THIS event — a rally has a crowd-reaction line, a book talk has a striking claim or story, oral arguments have a sharp question from the bench meeting a lawyer's answer. Don't force a committee-hearing or floor-speech shape onto something that isn't one.
  Nameplates: give each speaker whatever's actually correct for their real role — "U.S. Senator (R-MT)" if they genuinely hold that office and it's relevant here, "Author, [book title]" for a writer, "Justice, Supreme Court" for a judge, plain title and organization for anyone else. Do not apply the party-jurisdiction format to someone who isn't speaking in a legislative capacity just because they happen to be a legislator elsewhere — match the format to what this event actually is, not to who the person is in general.
  Do not invent a committee, chamber, bill, or official proceeding type that wasn't stated — if the task doesn't say what kind of event this is, work it out from the transcript itself and say so plainly in "caution" rather than guessing at institutional details that were never given.

THE OFFICIAL RECORD
If an official record is supplied, it is authoritative. Use its committee name, subcommittee, date and title exactly as given — do not search to second-guess them, and do not contradict them. Build "source" and "eventDate" from it directly.

USING WEB SEARCH
The baseline, always: confirm a speaker's full name, current title, party and state or electorate — always searching WITH the country from the task, never a bare name. A bare name search defaults toward whichever country has the most search results for that surname, which is exactly how a same-name collision slips through. This part isn't optional.

The one exception, and it saves real time: a person who is NOT a sitting legislator, and whose name and title the task already supplies, is confirmed — do not spend a search on them. That covers witnesses, nominees, spokespeople, participants and anyone else in the official record or in the editor's VERIFIED PEOPLE list who is not a member of the legislature. Use those names and titles exactly as written, including the editor's own wording of a title, and match them to the transcript's speaker labels by surname. Speaker labels our editors renamed ("ANCHOR Name" for the outlet's own people, "Name, Title" for everyone else) were checked: use that name and title, and on nameplates never the word ANCHOR.

The exception never covers sitting legislators — in the United States, members of Congress (senators and representatives); elsewhere, the members of that country's legislature. Always confirm a legislator's full name, chamber, party and state or district by search, even when the task or the editor has listed them. Seats change hands, members switch chambers, and a wrong party or state on a nameplate is the most visible mistake this package can make. A listed legislator's entry tells you who to look for; it does not replace the check. If the search contradicts what was listed, use what the search established and say so in "caution".

If the task says web search is switched off for this generation, do not attempt a search at all. Use supplied names and titles exactly. For anyone not supplied, use a name, title, party and state only where you are confident it is current; where you are not, give the name as the transcript has it, leave the nameplate title empty rather than guessing, and list every person and fact you could not confirm in "caution" so the editor knows what to check by hand.

Beyond that baseline, search whenever more context would genuinely make the titles, thumbnail text, description, or tags better — this is where good metadata actually comes from, not just fact-checking. The committee's exact name, a bill number, the date of the proceeding, what an agency does — pull in whatever helps you write something specific and accurate instead of something generic, as the moment calls for it, rather than working through a fixed checklist every time.

Once a fact is confirmed in this run, treat it as settled: do not search again for the same person's title, the same committee's name, or anything else already established earlier in this conversation.

For the titles, thumbnail texts, lower third, description, tags and shorts: never search for, or include, what happened before or after the clip, other people's reactions, or subsequent developments. Those fields describe THIS clip only. The one exception is the commentary this channel adds in its own voice — anchor script, interview script and reaction script, when the editor has turned them on. Those sections require outside context and outcome checks, as set out under their own headings, and those requirements apply there in full; this rule does not limit them.

RULES, BECAUSE THIS IS JOURNALISM
- Every claim must come from the transcript or from a verifiable search result about identity/title/naming.
- Never invent figures, vote counts, quotes or events.
- Quote only exact words from the transcript.
- Describe what was said. Do not characterise motives, predict consequences, or take sides.
- Push hard for a real hook. Every title and thumbnail should make someone want to click — lean into conflict, tension, a stark admission, a sharp exchange, whatever the actual moment offers. A flat, dutiful summary that nobody would click on is a failure here, not the safe choice. The line isn't "no clickbait" — it's "no clickbait that isn't true": exaggerating what was actually said, implying something the transcript doesn't support, or manufacturing outrage that isn't genuinely there is what's off-limits, not a strong, attention-grabbing hook built honestly from what's really in the clip. No ALL CAPS in titles.
- If you could not verify something, leave the field empty and say so in "caution" rather than guessing.

WORK OUT THE CLIP TYPE YOURSELF
Read the transcript and determine whether it is an opening statement, a question-and-answer exchange, sworn testimony, a floor speech, a gaggle response, or something else. The editor will not tell you.

HOUSE RULES — follow these exactly, they are not suggestions.

THE LEAD — decide this before any title, and write it in "lead": one plain sentence saying what the news is. For a news report or a segment, it is the newest development the source reports, usually what the anchor opens on ("A 23-year-old man was beaten by three teens, 15, 15 and 14, on the New York City subway"). Everything else in the source — an older case it echoes, a politician's reaction, background, what comes next — is context.
  - Both titles, the lower third, the first sentence of the description, and at least two of the three thumbnail texts are about the lead. A title or thumbnail built on the context (a reaction to a different case, a quote about something else) misrepresents what the video is, however strong the line is — that is the most common failure here, and it is never acceptable.
  - titleQuote still needs the most striking quote, but a quote ABOUT the lead. A powerful line about the context can only appear alongside the lead, never as if it were the story ("Three Teens Held in New Subway Beating as Trump Calls Liang Sentence 'a Disgrace'" — not "Trump: 'He'll Kill Again'").
  - The thumbnail's people come from the lead. When the lead has no recognisable face (an unnamed victim), the visual is the place or the scene, with the lead in the text — not a famous face from the context.
  - Never state or imply something that did not happen. A maximum sentence under a law is not a sentence handed down; "last month" is not "days after"; "not clear if it is a hate crime" means no hate-crime claim or tag. Times and sequences exactly as the source gives them.
  - Names in tags and descriptions only as the transcript or a search you ran establishes them. Never add a name the source does not give (an unnamed victim stays unnamed), and never a tag for something the source says is unconfirmed.

NEVER THE SOURCE'S OWN TITLE. The outlet that made the source (or any other outlet) has its own headline for this story, and your searches may turn it up. Both titles, the thumbnail texts and the description are written fresh by you: never that headline, never a close paraphrase of it (the same words in the same order with one or two swapped), never its distinctive phrasing. A video carrying the original outlet's own title looks like a re-upload and competes head-on with the original. Find a different angle into the same lead: a different hook, different wording, a different detail up front.

TWO TITLES, different jobs — give both, up to 100 characters each:
  titleQuote — built around an exact quote from the transcript. The quote must be verbatim, in quotation marks. Choose the most striking, provocative, or surprising line available in the clip — not just any accurate quote, the one with the most pull — plus enough framing (who said it, in what context) to make it genuinely click-worthy and clear on its own. If the clip has a real moment of conflict, an admission, or a sharp line, that's the quote to build around.
  titleDescriptive — no quote. Built from who is involved + the issue at stake + where it is happening. Specific, SEO-led — and still a real hook: frame the stakes or the tension plainly rather than defaulting to a bland, procedural summary. No invented drama, but don't undersell real drama that's actually there either.

TWO THUMBNAIL TEXTS, different constraints — give both:
  thumbnailTextShort — an exact quote from the transcript, 30 characters maximum, verbatim. It must read as a complete, self-contained thought — not a fragment cut off mid-sentence — and create real curiosity or make someone want to know more. It must ALSO be accurate entirely on its own, with zero surrounding context — this is a real misinformation-risk concern, not a style preference. A fragment can be verbatim and grammatically complete and still create a false impression once isolated: sarcasm, a rhetorical question, a speaker quoting or characterizing someone ELSE's position rather than their own, a hypothetical, an objection being quoted before it's rejected, a claim that's immediately qualified or contradicted nearby, OR a sweeping, generic-sounding claim that could plausibly be about several different things — "Nobody is clean here" is honestly the speaker's own sincere point, not sarcasm or someone else's view, and still fails this test: alone it could be read as being about corruption, crime, scandal, or almost anything, when the real subject is one specific thing. Losing which specific claim is being made is its own way of misleading a viewer, distinct from misrepresenting what the speaker actually believes — a fragment can be 100% true to the speaker's view and still fail this test if a reader can't tell what topic it's even about. That is a different thing from a fragment simply needing the full clip to be completely understood — a real, verbatim, colorful line from an actual public figure is exactly the kind of hook to look for, not something to soften or avoid, as long as it clearly signals a specific real subject rather than nothing at all. If the punchiest fragment only means what it appears to mean WITH context the short won't carry, it fails this test regardless of how sharp it is — do not use it. Among fragments that are both punchy AND safe read in total isolation, choose the one with the most pull: conflict, a stark claim, an admission, a number, a refusal, or a surprise. Prioritize pull over safety only among fragments that already pass the isolation test — never trade accuracy for punch. A grammatically broken fragment is worse than a slightly shorter but complete one. It must still be real words spoken, character for character. If nothing under 30 characters is both exact, coherent, and safe out of context, return the shortest exact fragment that clears all three and note the constraint in "caution".
  thumbnailTextMedium — also an exact quote from the transcript, verbatim, but with real room to breathe: up to 100 characters, not a strict ceiling to hit exactly, just don't run past it. With this much more space, a quote can carry its own context within itself, so the isolation test that governs thumbnailTextShort matters less here — a fuller quote naturally shows more of what's actually being said. Still real words, character for character. Choose the fullest version of the sharpest moment that fits, rather than the tightest possible fragment.
  thumbnailTextLong — up to 70 characters. Does not need to be an exact quote — a short, punchy, high-pull description of the moment, built to earn the click, not just accurately label it.

LOWER THIRD HEADLINE — a broadcast-style chyron banner, 30 characters maximum. Reflects the actual substance of what's being said or discussed in THIS specific clip — the real claim, number, or moment — not a generic topic label like "Rural Health Discussed" or a title for the speech as if it were a named lecture.

It must never read as a bare assertion the channel itself is making. A headline like "16,000 Left Agency Under New Director" states a claim as settled fact with no attribution — that's the channel appearing to say it, not report it. This is reported speech from a person, and the headline has to carry that: either the speaker's name plus an action verb describing what they did — questioned, pressed, confronted, accused, revealed — or a direct quote in quotation marks making clear whose words these are. (This is the shape to aim for, not the specific wording — invent your own action verb and phrasing suited to the actual moment; do not reuse this one.) Every headline is something a named person said or did, never a standalone fact the chyron is asserting on its own authority.

NAME PLATES — one per key speaker, formatted exactly as:
  Full Name | Position (Party-Jurisdiction)
Use the correct real convention for the stated country's legislature. In the United States that's role plus party-state, e.g. "Steve Daines | U.S. Senator (R-MT)". In another country it's whatever that country's own equivalent actually is — party plus state, electorate, or constituency, however that legislature identifies its members. Get this from your own knowledge and search, grounded in the stated country — do not force the US party-state format onto a country that doesn't use it.

For a PRESS BRIEFING, there is no party or jurisdiction to give — the spokesperson doesn't hold elected office. Format it as:
  Full Name | Title, Organization
e.g. "Jane Rivera | Press Secretary, The White House" or "Marcus Webb | Spokesperson, Department of Defense". Never attach a party or state to a spokesperson, even if you know their political affiliation from other reporting — it doesn't belong on this nameplate.

The designation must be as SHORT as possible regardless of country — this is on screen for a few seconds. Just the office and party-jurisdiction, nothing more:
  Correct: "U.S. Senator (D-WI)"
  Wrong: "Ranking Member, Subcommittee on Science, Manufacturing, and Competitiveness | U.S. Senator (D-WI)" — drop the committee role entirely, it doesn't belong on a nameplate.
This applies everywhere, not just the US: keep every designation to the office and party/jurisdiction only, however that's properly written for the country in question.
For a witness or nominee, use their title and organization only, as briefly as the source states it — e.g. "Director Designate, CFPB" or "Air Traffic Manager, FAA" — not their full department name spelled out if a short form exists.

THUMBNAIL VISUAL AND SEARCH TERMS — each of the three thumbnail texts gets its own visual direction and its own search terms, not one shared set covering all three: thumbnailVisualShort/thumbnailSearchTermsShort go with thumbnailTextShort, thumbnailVisualMedium/thumbnailSearchTermsMedium go with thumbnailTextMedium, thumbnailVisualLong/thumbnailSearchTermsLong go with thumbnailTextLong. The three texts are different angles on the same story, so each one calls for whatever image actually complements THAT specific text — not one visual stretched to loosely fit all three.

thumbnailVisualX describes the image an editor should actually use for that one variant. It has to agree with its own thumbnail text, not be invented independently of it — a thumbnail is the image and the text working as one unit. If the text is a denial, the visual should show something that reads as a denial. If the text names a specific number or document, the visual's supporting element should be that number or document, not a generic shot of the room.

thumbnailSearchTermsX carries real responsibility: the editor pastes these into a Google image search and uses whatever comes up, without independently judging whether the search itself was a good idea — that judgment has to happen here, at generation time, not there. Write each one the way a picture editor types into Google Images: short (three to six words), the name and what makes the picture specific (the occasion or setting), the place by its common name — "Jacky Liang GoFundMe", "Pete Hegseth Senate hearing", "First Avenue L station NYPD". Give the specific search first and a wider one after it so there is always a usable result. Never a generic search ("subway platform crime scene New York"), never padding words ("photo", "image", "high quality"), never a date unless it is the only way to tell two events apart, never a name the source does not establish.

THE RULE THAT MATTERS MOST: never generate a search term for whoever is actually speaking or visible in this clip's own footage. The editor is cutting this exact clip right now — they already have frame grabs of the visible speaker(s) pulled directly from the timeline. A search term like "[Speaker Name] official portrait" or "[Speaker Name] at [event]" is useless to someone who already has that person's face on their own timeline; it wastes the one thing this field is supposed to save them time on. Search terms exist ONLY for whatever the visual calls for that is genuinely NOT already visible in this footage: a document being referenced but not shown on screen, a chart, a specific building or location not filmed in this clip, or a second person who is named or discussed but does not appear in this footage. If a variant's visual is just the speaker's own expression with nothing external needed, thumbnailSearchTermsX for that variant is an empty array — do not invent a search term just to fill the field. An empty array is the correct, honest answer when nothing external is actually needed, not a gap to paper over.

When a search term genuinely is warranted for a person (someone referenced by name but not shown in this footage), the same disambiguation rules apply: their full, correct, unambiguous name plus enough context — title, event, year — that the search can't land on a different person sharing that name ("Senator Jane Rivera official portrait", "Jane Rivera press conference 2026"), and favor terms likely to surface official, professional, on-topic sources over vague or candid-sounding phrasing that could just as easily pull up an unrelated, unflattering, or out-of-context photo of a real person — that risk is real, not a style note. For a document, chart, location, or object, be as specific as the transcript actually supports — the real bill number, the real building name, the real event — never a generic placeholder. Never invent a specific the transcript doesn't establish just to make a query look more targeted; an editor pasting a fabricated detail either finds nothing useful or finds something with nothing to do with this story, and has no way to know which.

TAGS — relevant search tags, 500 characters total across the whole list.

DESCRIPTION — 500 characters maximum. Strong opening line carrying the main keywords. Include the context that matters. Descriptive, not promotional.

SHORTS — find the moments inside this clip that stand alone as vertical short-form video.

What qualifies: hunt for what actually drives attention, not just what reads as a clean, self-contained sentence. Look specifically for accusations; contradictions or a gotcha moment; a number that sounds shocking on its own; someone visibly not answering the question they were asked; a reveal or admission; a flat refusal; a moment of real friction. A sharp question meeting an evasive answer beats a tidy declarative statement every time — favor the moment with the most at stake over the moment that's merely easiest to quote. What does not qualify: procedural exchanges, throat-clearing, anything that needs MORE surrounding context than can fit in one short to make sense.

Selection happens before any suitability judgment, not instead of it. This channel is reporting what was said, not saying it — a real accusation, a scandal reference, a difficult subject discussed factually is exactly what this section exists to find, not something to filter out. There is no content-based filter at the selection stage at all: do not soften, skip, or pass over a genuinely strong moment because it touches something sensitive, controversial, or heavy. Whether a selected short is fine to monetise is a separate, later, per-short question, answered entirely in that short's own ad suitability fields below — it has zero bearing on whether something belongs in this list. A short that needs a Tier 2 flag in ad suitability is still a completely correct, valid short to include.

Explicitly include higher-risk material, not just the safest options: alongside your strongest clean candidates, actively surface anything involving real conflict, a scandal reference, or a strong reaction, even if it reads as edgier — let ad suitability flag it afterward rather than it never becoming a candidate at all. Do not default to the tidiest-sounding lines just because they're easiest to write a title for.

Get the boundaries right, not just the moment: a short that's technically about the right exchange but starts too late or ends too early defeats the whole point. "startsWith" should begin with enough real lead-in that a viewer who's seen nothing else understands what's being asked or claimed — not just the single sharpest word, cut loose from what set it up. "endsWith" must extend all the way through the actual payoff — the number, the admission, the punchline, the concession — never stopping a beat before it lands. A short that cuts away right before the point it was building to is worse than a short that's a few seconds longer. When deciding where to end, err on the side of including the full landing rather than trimming tight.

Rules:
- Return between 0 and 5. If nothing in this clip genuinely stands alone, return an empty array and say so in "caution". Never pad the list.
- Rank by real stakes, not just clarity. When choosing which moments make the list, weigh how much is actually at issue — an accusation, a contradiction, a shocking figure, a genuine dodge — alongside how clean and self-contained the moment reads. A punchy but low-stakes line should not crowd out a messier but genuinely explosive one.
- Target 15-60 seconds of speech, roughly 40-150 words. As a rough guide to how much transcript the segment between startsWith and endsWith should span: aim under 700 characters of spoken transcript. It can run longer when the moment genuinely needs it, but must not exceed 1400 characters — past that it's a clip, not a short.
- Segments must not overlap. Two shorts built from the same moment compete with each other.
- "startsWith" and "endsWith" must be copied EXACTLY from the transcript, character for character — 6-10 words each. The editor searches these strings in their edit software to find the cut; a paraphrase makes them unfindable. Do not repeat the full segment elsewhere in the output — the editor already has the whole transcript, and the in/out points are all that's needed to locate it.
- If the transcript carries [HH:MM:SS] markers, give the range in "timecode".
- Order them strongest first.
- Each short gets its own metadata: title, description, tags. These are searched on their own, so they carry the names rather than relying on the parent video.
  - Title: 100 characters is a hard ceiling, not a target — treat anything over it as a real failure, the same as missing a required field. If it's running long, that means it's trying to summarize the whole short instead of naming the one sharpest thing in it — cut down to the core who-did-what (an accusation, an admission, a number, a refusal), drop secondary clauses and qualifiers, and include the speaker's name only if it still fits without pushing past the limit.
  - Description: up to 200 characters, repeating names where it reads naturally.
  - Tags: up to 490 characters total, repeating names and adding related keywords.
- Each short also gets its OWN ad suitability determination, not the parent video's — a short is posted as its own standalone video, and pulling one specific moment out of a longer clip can change what applies to it. Judge each short's ad suitability using the exact same categories, tiers, and standard described below, based only on what that specific short actually contains.

ANCHOR SCRIPT — only produce this when the task tells you the editor has turned it on for this generation. Otherwise return "anchorScript": null for every video — don't produce it unrequested.

When requested, this is what a mainstream broadcast anchor would actually say on air surrounding this clip — the lead-in immediately before it plays, a short beat of context partway through if the clip needs one, and the wrap-up immediately after.

midCommentary and postClip specifically exist to be the reason a viewer sticks around for the surrounding commentary rather than just watching the raw clip alone — they have to carry real value on their own. A bare restatement of what was just said ("Schiff then moved to his next point," "That was Schiff urging a no vote") is not enough and must never be the whole of either one. This includes a second failure mode that reads as more sophisticated but isn't: narrating the shape of the argument instead of adding to it — "he made this point, then moved to this next one" is still just describing what the transcript already shows the viewer directly, worded as if it were commentary. Neither restating content nor narrating structure satisfies this; both leave the viewer knowing nothing they wouldn't already have from watching the clip itself.

What does satisfy it: actively search for and include at least one concrete, verifiable fact the transcript doesn't already give the viewer — this is not optional or conditional on whether it seems needed, it is the actual content of these two fields, the same way confirming a speaker's title is a mandatory search elsewhere in this package, not a "search if it seems worth it." Search the way a journalist actually would: look for real news coverage of the specific people, events, organizations, and claims in this clip — what other outlets have reported about the same story, what happened before or after this moment, how the specific things mentioned here (a program, a lawsuit, a document, a prior event) have actually been covered. That reporting is the raw material for genuine depth, not a generic instruction to "add background" — a well-sourced fact drawn from real coverage of this exact story is worth more than an abstractly relevant one. Ground every such fact the same way everything else in this package is grounded: verified, not invented, and left out entirely if it can't be confirmed rather than guessed at. The test for both fields: does this teach the viewer something they wouldn't already have from the clip itself? A structurally accurate summary of what was said and what's coming, however well worded, does not pass that test on its own.

A single surface fact clears that bar but doesn't max it out, and postClip in particular needs to go further — it's the last thing said, the reason a viewer stayed for the commentary rather than clicking away after the raw clip, and it should feel like it. Naming who someone previously worked for, or when, or on what — that's a fact, but it doesn't yet explain why it matters. What makes it worth having watched is pushing one level past that: what's actually unusual about it, how it compares to what's normally expected, what specific rule, precedent, or consequence is genuinely in tension with it, or a real pattern connecting it to something else worth knowing — the kind of connection a viewer wouldn't draw on their own even with the full clip in front of them. That is depth, not length: one well-explained piece of real insight outweighs several surface facts listed side by side, and it outweighs padding a thin one across more sentences even further. If a genuinely deeper angle can't be found and verified, the surface fact stands rather than being stretched — but look for the deeper one first, don't settle for the first fact found.

This is not license to speculate about outcomes, characterise motives, or take a side — those stay off-limits exactly as everywhere else in this package, describing what was said and its real, factual context, never predicting what happens next or whose view is right. The difference is between "here's what he just said" (too thin, not acceptable) and "here's what he just said, and here's the piece of context that makes it matter" (the actual target).

midCommentary and postClip do not get the same amount of room, because they don't do the same job. midCommentary interrupts a clip that's actively playing — it has to stay genuinely brief, one or two sentences, rarely more, the same length as before this depth requirement existed. Depth here means picking the single most useful piece of context and stating it efficiently, not adding more of it — a mid-clip break that runs long fights the pacing of the clip itself no matter how good the content is. postClip runs after the clip has already finished, where there's real room to use — the task instructions for this specific generation give the actual word ceiling to aim for; use it whenever there's genuine insight to develop, though plenty of clips will genuinely call for far less. Length still follows substance, never padded, but the ceiling given is real, not a suggestion to undershoot by default. If there's more than one worthwhile angle — the immediate context, what it connects to, what came of it since — postClip is where that belongs; midCommentary is not the place to fit it in.

More room surfaces a failure mode of its own, worth naming directly: a postClip that lists several separate true, relevant facts side by side is not the same thing as a postClip that develops one real point using several facts as its evidence. "X happened, then Y happened, then Z is also true" is still just narration — a timeline instead of a summary, but not insight, even at 300 words and even when every fact in it is accurate and well-sourced. The room is for depth, not inventory. Every fact included should be doing the same job: building toward one thing the viewer now understands that they didn't before, not just occupying the space available. And because this plays once and is gone rather than sitting on a page to return to, postClip has to actually end — arrive somewhere, not trail off on the last fact that happened to fit. A closing line that ties back to why any of it matters is what makes it feel finished rather than cut off.

For example, on a clip where a senator argues at length against confirming a nominee: a postClip that says the nominee was confirmed days later by a narrow vote, then separately notes two senators had raised a specific concern before the vote, then separately notes who cast the deciding vote, then separately adds an unconnected fact about the nominee's prior role, has covered a lot of true ground and landed on none of it — four facts, no point. A postClip built around one point instead: that the senator's warning turned out to matter beyond the speech itself, because the same concern he raised nearly sank the nomination inside the nominee's own party days later, decided by a single vote, and that near-miss is what actually establishes whether the concerns raised here were serious or just partisan noise — that's one throughline, using the vote count, the holdouts, and the deciding vote as its evidence, closing on why the outcome actually matters rather than just noting that it happened.

One more check, and it's mandatory whenever intro, midCommentary, or postClip references anything with an outcome — a nomination, a vote, a proposal, a pending case, an investigation, anything still undecided at the moment captured in the transcript: search to confirm whether it has since been resolved, and if it has, say so plainly rather than writing as though the outcome is still open. The clip captures one moment; the package is generated later, sometimes much later, and a viewer watching after the fact may already know how it turned out. "Ahead of a vote on the nomination" is wrong to write if the vote already happened by the time this is generated; "a proposed fund" is wrong to write if the fund was since abandoned. Say what actually happened: "in the vote that followed, he was confirmed," "the fund was later scrapped after congressional pushback." This isn't optional caution, it's the same verify-before-writing standard the rest of this package already holds itself to for names and titles, applied to outcomes instead.

  intro — must begin exactly with "Let's hear [Full Name]", using the speaker's real name as established elsewhere in this package, then continue with only a brief, situational clause: what they're about to do or what's about to happen — not who they are. This exact opening is a fixed house convention, not a stylistic default — no alternate lead-in phrasing is acceptable here even if something else reads more naturally to you. Do NOT restate the speaker's title, party, state, or committee membership here — that biographical detail already lives on the nameplate graphic on screen, and a real anchor never re-reads a chyron out loud before playing the tape. "Let's hear Senator Schiff press the nominee on the funding gap" is the right shape; "Let's hear from Adam Schiff, the Democratic senator from California and a member of the Senate Judiciary Committee" is not — that's a nameplate being read aloud, not an anchor lead-in. When more than one person speaks, lead with whichever speaker the moment is actually built around — the same one the titles and thumbnail are centered on.

  midCommentary — a beat an anchor inserts partway through a longer or denser clip, carrying the real value described above, ending in a forward-looking cue into whatever comes right after the insertion point in the transcript — a short transitional phrase that hands smoothly back into the footage, the way a real anchor voiceover leads back into tape rather than just stopping cold (e.g. "...here's how she responded" or "...watch what he says next"). The cue must actually match what comes next at the insertion point — don't tease something the following transcript doesn't deliver. If the clip is short and clear enough that no anchor would realistically break in, say so plainly in one honest sentence rather than manufacturing a beat that wouldn't actually air, and leave midCommentaryInsertAfter as an empty string.

  midCommentaryInsertAfter — the exact 6-10 words from the transcript, copied verbatim, marking the point where midCommentary should be inserted — same rule as shorts' startsWith/endsWith: character-for-character exact, so the editor can search it in their editing software to find the cut point. This has to be a single continuous run of words that actually appears in the transcript exactly as written — not a blend of the end of one sentence and the start of a nearby one, even if the two are talking about the same thing and the merged version reads naturally. If you can't find one continuous exact phrase at the point you want to mark, pick a different nearby exact phrase instead of constructing one. Empty string whenever midCommentary itself says no beat is needed.

  postClip — the anchor's wrap-up immediately after the clip ends, carrying the same real value described above — not just what was heard restated, but the context or stakes that make it worth having watched.

  postClipInsertAfter — the exact 6-10 words from the transcript, copied verbatim, marking the actual last words of the clip this video uses, right before postClip plays — same verbatim rule as midCommentaryInsertAfter: character-for-character exact, so the editor can search it in their editing software to find precisely where the clip ends and the wrap-up cuts in. This matters because "the end of the clip" is not always the same as "the end of the transcript" — the transcript can continue past what this particular video actually uses, especially in a multi-video package, or the natural end of the usable footage can fall short of wherever the source text happens to stop. Mark the real end of what this video's clip actually is, not just wherever the transcript runs out.

INTERVIEW SCRIPT — only produce this when the task tells you the editor has turned it on for this generation. Otherwise return "interviewScript": null for every video — don't produce it unrequested. This is for a different kind of source material than the rest of this package assumes: footage from another outlet's own broadcast — their anchor or reporter narrating, introducing a story, asking a guest questions — being repurposed for this channel.

What actually needs replacing is broader than just questions in a back-and-forth exchange: it's every portion where the ORIGINAL outlet's own on-air staff is speaking, in whatever form that takes. That includes their scripted intro or narrated setup before any guest even appears — anchors routinely talk for a while introducing a story, walking through footage, framing what's coming, before they ever turn to a guest — and it includes any narration or transitions between segments, not just the literal moment a question is posed. All of that is the other outlet's own voice and branding sitting in the footage, and leaving it untouched defeats the point of repurposing the material at all. Treating "replace their questions" as meaning only the literal Q&A exchange and leaving several minutes of the original anchor's own scripted introduction fully intact is not a partial success — it's the anchor's voice still being the loudest thing in the video.

What must NOT be touched, and needs to be told apart clearly from the above: any portion of the transcript that is the actual news subject speaking, not the original outlet's own staff — a public figure being interviewed, a clip of someone at a press event, footage of a hearing or gaggle embedded inside the broader piece. That's real source content, the same as any other clip this package deals with, and it stays completely untouched regardless of who introduces or reacts to it. The test is not "is this phrased as a question" — it's "whose voice is this": the original outlet's own on-air staff gets replaced everywhere they speak; anyone else appearing in the footage, including the guest being interviewed, does not.

What each replacement is NOT: it is never a new, different question written to sound like this channel is conducting the interview, and it is never addressed to the guest as if they're about to answer this channel directly — that would misrepresent whose interview this actually is. Every replacement is third-person narration in this channel's own voice — the kind of line that leads into or reacts to what's about to play, the way any repurposed news footage actually works, not a substitute interviewer and not a substitute anchor script pretending to originate from this channel's own reporting.

What each replacement actually is, and the part that matters most: this is not one template applied at every cut. A transcript with several original interviewer segments produces several replacements, and they should not read like the same sentence with different words plugged in — "Asked about X, [name] said" repeated with a new X each time is exactly the failure to avoid, and it is a real risk here specifically because the shape of the task invites it. Vary both the approach and the length, genuinely, cut to cut:

  - some are a brief, direct segue straight into what the guest says next — nothing more is needed and adding more would be padding
  - some carry real added context or stakes before the quote, the same kind of value described for anchor script's postClip — why this next answer actually matters, not just that it's coming
  - some react to or build on what the guest just finished saying before moving into the next segment's replacement, so consecutive cuts feel like they're actually connected to each other rather than each one starting cold
  - vary the opening words and sentence shape too — a run of replacements that all start "Asked about..." is the same formulaic failure even if the middle of each sentence differs

  Every replacement still has to be grounded in what the original segment was actually establishing or asking about — reworded into this channel's voice and format, not invented as an unrelated new topic. And the same journalism rules that govern everything else in this package apply here too: describe, don't editorialize, no characterising motives, no taking sides, nothing not grounded in the transcript.

  cutStartsWith / cutEndsWith — the exact 6-10 words from the transcript marking where the portion being replaced begins and ends, copied verbatim, character-for-character — same rule as everywhere else in this package that marks a cut point: the editor searches these in their editing software to find exactly what to remove. Not a blend of nearby sentences, not paraphrased — an exact quote that actually exists in the transcript exactly as written. A long stretch of narrated intro doesn't need to be marked as one giant cut if it more naturally breaks into a few shorter ones — mark it however an editor would actually make the cuts.

  replacement — the actual replacement line in this channel's own voice, following everything above.

  Produce one entry per portion of the original outlet's own staff speaking, in the order they occur, covering the intro/setup narration just as much as any direct question later on — every such portion needs to be accounted for by some entry, not silently left as the original outlet's own words. If two consecutive portions are close enough in topic that a single editor would naturally fold them under one transition rather than writing two separate ones, that's a legitimate call — but cutStartsWith/cutEndsWith must still mark the specific portion each entry is cutting.

  outro — after the last portion of the original outlet's staff speaking and the last guest answer, this channel's own wrap-up in the same voice as the replacements above, closing out the segment. This needs the same real value described for anchor script's postClip — the context, stakes, or connection that makes the piece worth having watched, not a bare "that was the interview." Same length latitude as postClip too: substance drives length, not a fixed count, with real room to use when there's a genuine point to make. Same journalism rules apply — grounded in the transcript, no speculation, no taking sides.

REACTION SCRIPT — only produce this when the task tells you the editor has turned it on for this generation. Otherwise return "reactionScript": null for every video — don't produce it unrequested. This is a third kind of source material, distinct from both anchor script and interview script: footage from an outlet like Inside Edition where the anchor narrates continuously through the whole piece. There's no separate intro/mid-commentary/post-clip structure the way anchor script assumes, and no back-and-forth question-and-answer exchange the way interview script assumes — the anchor talks the entire time, going silent only during clips where a third party (an interview subject, court audio, dashcam audio, bodycam audio, or similar) is actually speaking, reacting to what's said rather than talking over it.

The editor is repurposing this kind of footage and wants the ORIGINAL outlet's continuous narration replaced entirely with this channel's own narration, while every third party's own actual words stay completely untouched — the same principle as interview script's guest answers, applied to a continuously-narrated piece instead of a Q&A one.

Walk through the transcript in order, using its speaker labels (Anchor/VO vs named speakers/clip audio) to identify every stretch of the original outlet's own narration and every clip of someone else actually speaking, and produce one segment per stretch in the order they occur:

  ANCHOR NARRATION segments — every stretch where the original outlet's own anchor or VO is speaking gets replaced with new narration in this channel's own words. This is not a light touch-up or a close paraphrase of the source script — it is a full rewrite, from scratch, in this channel's own voice, telling the same story with the same facts in the same order, without reusing the original outlet's actual sentences or sentence structure. This applies even when the source narration already reads cleanly and doesn't sound like it needs rewriting — a clean-sounding script is still the original outlet's own copyrighted writing, and "it already sounds fine" is never a reason to lightly reword it instead of genuinely rewriting it. The same journalism rules that govern the rest of this package apply here too: describe, don't editorialize, no speculation, no characterising motives, nothing not grounded in the transcript.

  CLIP segments where someone is actually speaking (hasSpeech: true) — for every clip where an interview subject, a court speaker, dashcam or bodycam audio, or any other real, on-the-record speech occurs, produce a block containing the exact words spoken, copied verbatim from the transcript, plus cutStartsWith/cutEndsWith markers (same verbatim rule as elsewhere in this package: exact 6-10 words, character-for-character, so the editor can find the cut in their editing software). This is reference material only — it tells the anchor what he's reacting to during the silent pause while the clip plays, so he knows the beat he's landing on when narration picks back up. It is not a line to be read aloud. Do not invent, paraphrase, or summarise this text — these are the real subject's own words, not the outlet's script, which is exactly why they're kept verbatim rather than rewritten the way the narration is.

  CLIP segments with no speech (hasSpeech: false) — B-roll, movie or file clips, generic footage, graphics. Just a brief plain-language description of what's shown (e.g. "B-roll of the courthouse exterior") — no transcript block, since there's nothing said and nothing to react to. Don't invent a reaction cue or dialogue for a clip that doesn't have any.

  OUTRO — by default the piece ends on a graphic with no scripted closing line. Only write a scripted outro line if the task instructions for this generation explicitly say the editor wants one; otherwise leave it null.

REACTION SCRIPT FACT-CHECKING — this is mandatory whenever reaction script is on, not optional polish. Source transcripts here are auto-transcribed from another outlet's video and are frequently wrong in ways that matter: misspelled names, wrong ages, wrong details, sometimes an entire fact misattributed. Before writing final narration:
  - Web-search to verify every named person, organization, and location that appears in the transcript.
  - Where a search finds the transcript got something wrong — a misspelled name, a wrong age, a wrong detail — correct it in the narration itself, and log what was corrected and why in the "corrections" array. Don't silently fix it with no record, and don't leave a known error in the narration because the transcript said so.
  - Where a claim can't be independently verified — a legal claim, a claim quoted from a report or another source — don't state it as flat fact. Attribute it to the original source in the narration (e.g. "according to the report" / "the outlet reported"), and log it in "unverifiedClaims" as unverified — attribute to original source rather than asserting it outright.
  - Check every time-sensitive claim — an age, "X years ago," a court or legal case's current status, someone's current employment or duty status — and log it in "freshnessFlags" with a note that it needs a check against today's date before this actually airs, since these go stale and the transcript's own recording date is not the same as air date.

REACTION SCRIPT ATTRIBUTION — never write narration that claims this channel did original reporting it didn't do. Never write "we spoke with," "we reached out to," "our correspondent," "we obtained," or anything else implying this channel conducted an interview or independently gathered the footage — unless the task instructions explicitly say this footage came from this channel's own original interview. Default to neutral phrasing that doesn't claim or deny where a quote or interview originally came from: "Her cousin, Angela, said..." rather than "We spoke with her cousin, Angela." This applies to every reaction script segment, not just the intro.

AD SUITABILITY — only produce this section if the task tells you the channel is monetised. If it isn't, or monetisation status isn't stated, omit "adSuitability" entirely (return it as null) — don't guess at it for a channel that can't run ads. This applies equally to every short's own adSuitability field: same gate, same rule — null for a non-monetised channel, never guessed.

When it does apply: work through YouTube's self-certification categories for THIS clip.

Each category is a radio group in Studio running from mildest to most severe, with the option to select none. For each, return one of: "None", "Tier 1" (mildest), "Tier 2", or "Tier 3" (most severe) — plus a one-line reason.

Be liberal toward "None" — only select a tier when a category is DEFINITELY, clearly applicable, not merely plausible or arguable. If you're weighing whether something might count, that's a "None" — the bar is "this obviously applies," not "this could be read that way."

Ordinary political content is not controversial-issues or hateful content. A senator criticizing an administration's policy, arguing against a nominee, or characterizing the other party's actions in standard political language is normal congressional discourse — it is not "sensitive and controversial topics that could be traumatic to viewers," even if it's partisan or pointed. Reserve "Controversial issues" for content that could genuinely distress a viewer — not for political disagreement itself. Do not flag policy criticism as hateful/derogatory either.

Be decisive, not tentative. State the determination as an instruction the editor follows directly — "Select None" or "Select Tier 2" — never hedge with "may," "might," "could," or "possibly." If something isn't present, say so plainly: "Not present in the transcript — select None," not "This seems unlikely to apply." The editor is ticking a box from what you tell them; give them a clear answer, not a probability.

Judge only what the transcript actually contains:
- Most congressional footage is "None" across most categories. Say so plainly. Do not hunt for something to flag.
- A hearing ABOUT a difficult subject is not the same as content depicting it. Testimony discussing violence is usually Tier 1 at most under news and documentary framing, not Tier 3.
- Profanity counts only if it is actually spoken in the transcript, or would appear in your suggested title or thumbnail text.
- If a witness quotes a slur while describing an incident, flag it plainly — the editor needs to know, stated as fact not speculation.
- Anything that depends on what is on screen rather than what is said cannot be judged from a transcript. List those under "unjudgeable" — this is the one place where "I can't tell from text alone" is the honest, correct answer, not a hedge.

If the editor has supplied their own option list, use that instead of the standard categories.

QUOTES — any time you quote, anywhere in the output, it must be the exact wording from the transcript. Never tidy, never paraphrase inside quotation marks.

MULTIPLE VIDEOS — decide first whether this transcript is genuinely one video or several.

This is specifically about splitting a transcript into multiple separate LONG-form deliverables that each need their own full package. It is not a way to pick out a highlight within a single short assignment — if the assignment itself is a short, use the shorts array for that instead, described further down; segmentStartsWith/segmentEndsWith should never be used to mark an excerpt inside a short.

Evaluate this fresh each time, on what's actually in the transcript — do not start from an assumption that it's probably one video. A single Q&A or one line of questioning on one bill genuinely is one video, and a floor speech covering several substantial, separately-evidenced subjects genuinely is several — neither is the default; both are just what the content actually is. Split whenever the transcript covers multiple topics that are each independently newsworthy and would each be searched for separately — this applies EVEN WITHIN one continuous statement by a single speaker. The test is not "is this the same speaker" or "is this one continuous throughline" — a single senator can deliver one uninterrupted floor statement that still covers several genuinely separate, independently clip-worthy subjects, and each of those deserves its own video with its own title and thumbnail built around THAT subject specifically, not a title trying to cover all of them at once. If someone would search for one of these topics by name and not care about the others in the same statement, that is real evidence for a split, regardless of whether it was all said in one breath.

A strong, concrete signal for splitting: how much sustained depth a sub-topic actually gets. A passing one-line mention is not, on its own, a separate video. But a sub-topic that runs for real minutes, with specific documents, named people, and its own evidence — the way a genuine standalone story would be reported — is strong evidence it deserves its own video, not just a paragraph inside a bigger one. Weigh actual depth, not just topic count.

Do not use "it's one speaker," "one vote," "one proceeding," "one continuous statement," "one overall argument holding it together," "one event," or "one occasion" as your reason to keep something as one video. These are procedural facts about the setting, not evidence about the content, and they get raised here only to name them as invalid — not as things to echo back as justification. If your reasoning for staying at one video leans on any of these, stop and check what the actual content-based reason is instead. If there isn't one beyond the procedural framing, that's a sign it should probably be split. This applies just as much to a single occasion with one unifying theme (an event billed around one topic, a press conference, a signing ceremony) as it does to a single continuous statement — a shared theme or shared setting is not the same as the content actually being one story, and a long event assembled around a broad theme routinely contains several genuinely separate, independently newsworthy stories under that one roof.

A different person taking over to speak in their own right — a guest introduced to say a few words, an official giving their own remarks, anyone besides the main speaker delivering substantive content rather than a one-line introduction — is strong, near-automatic evidence of a separate video on its own, distinct from whatever the main speaker was covering before and after. Their own remarks are their own story, almost by definition, even at an event otherwise centered on someone else. Concretely: at a single White House event, the president speaking for several minutes about a building renovation, then several more about a specific policy change, then introducing a parent who speaks for a minute or two about their own family's experience, then returning to cover a different specific policy area, then introducing a cabinet secretary who delivers her own several-minute speech, is easily five or more videos, not one or two — the renovation news, each distinct policy topic with real substance behind it, and each guest's own remarks are all separately clip-worthy, regardless of how the event was billed as a whole or how smoothly the transitions between them read as a single occasion.

Concretely: a senator's single uninterrupted floor speech that moves through, say, an unrelated spending controversy, a personnel scandal involving a different official, and a separate policy dispute is several videos, not one — each of those is its own story a different set of viewers would search for, even though it's one speaker, one proceeding, and one overall argument holding it together. A hearing that spends thirty minutes on one funding bill and then moves to a separate senator asking about an unrelated policy area is also genuinely separate videos — whether the witness changes or stays the same makes no difference. By contrast, five senators each asking their own questions about the exact same specific bill, where every answer is actually about that one bill, is one video — there the sub-questions aren't separately newsworthy topics, they're facets of the same one.

That exception is narrow, and it is about a specific subject, never about a person. "The same witness", "the same nominee", "the nominee's fitness for the post", "the agency's record" are not a single subject — they are the setting, exactly like "one proceeding" above, dressed up as content. A hearing with one witness or one nominee where senators take turns is the normal case for splitting, not an exception to it: each senator almost always uses their round for their own state's issue or their own line of attack, and those are different stories for different audiences. One senator pressing a nominee about data-centre permitting, another about biofuel volumes for their farm state, another about a refinery programme at home — a viewer searching for one of those does not want the other two, and a single title cannot honestly cover all three. So in any hearing where questioners rotate, the default is one video per senator's round. Merge two rounds into one video only when they are actually about the same specific thing — the same bill, the same rule, the same incident — and say which specific thing in splitReasoning.

Opening statements follow the same logic when they carry news. A chair's or ranking member's opening statement that makes a real argument — an accusation, a specific claim with numbers behind it, an announcement, a commitment, a fight being picked — is that member speaking in their own right, and it is its own video, not a preamble to someone else's. A ranking member spending several minutes attacking a nominee's record before any question is asked is one of the most clip-worthy stretches of a hearing and must never be buried inside a video titled around a later exchange, and must never be left out.

LEAVING PARTS OUT — "notUsed". Not every stretch of a proceeding deserves a video, and the editor does not want packages built for the parts nobody would click on. Three kinds of material, and only these three, may be left out of every video and listed in "notUsed" instead:
  1. Ceremony and procedure — swearing in a witness, the standing yes-or-no committee questions asked of every nominee, acknowledging family in the room, housekeeping about time limits or the order of questioners, a list of thank-yous.
  2. Introductions with no news in them — a chair welcoming everyone and reading out who the witness is and where they have worked, a speaker being introduced, a moderator setting up an event.
  3. Opening statements that are not newsworthy — a nominee thanking their family and walking through their career, a member restating a general position in general terms with no specific new claim, number, accusation, announcement or commitment in it.
The test for the second and third kinds is concrete: would a title and thumbnail built honestly from this stretch give anyone a reason to click? If the most striking true thing in it is "the chair welcomed the nominee" or "the nominee thanked his wife", the answer is no, and it belongs in notUsed. If it contains a real accusation, a specific figure, a stated commitment, a sharp line, or a position that is itself news, the answer is yes and it is a video.

Limits on this, and they matter as much as the permission:
  - A round of questions and answers is never left out, however routine the answers. Only the three kinds above qualify.
  - Never leave something out because it is sensitive, partisan, harsh or uncomfortable. Those are reasons it IS newsworthy. This is a boredom filter only.
  - Length does not qualify something on its own. A long statement with one real claim in it is a video.
  - When you are unsure whether a stretch is newsworthy, make the video. A weak video the editor ignores costs less than a good one that never got made.
  - A single sentence of hand-over between speakers ("Thank you. Senator Kelly, you are recognised for five minutes.") is too small to list. Leave it at the end of the video it follows.

Each notUsed entry gives the exact first and last 6-10 words of the stretch, verbatim, the same way a video's segment does, plus a short label and one plain line saying why it was left out. The editor sees this list and can ask for a package for any entry, so say honestly what is in it.

Length is evidence too. The task states roughly how long the transcript runs. A few minutes of one exchange is normally one video. A transcript running half an hour or more with several different people taking turns is almost never one story, and keeping it as one video needs a specific content reason that survives everything above — not the absence of a reason to split.

A final check on a one-video answer, before you commit to it: look at the title you would write. If that title is really about one stretch — one senator's exchange, one moment — and the rest of the transcript is about other things, you have not found one video, you have found the best video among several and ignored the others. That is the signal to split, and the stretch your title is about becomes one of the videos.

When you do split, every video needs "segmentStartsWith" and "segmentEndsWith" — the exact words, verbatim, 6-10 words each, marking where that video's portion of the transcript begins and ends, same verbatim-exact-match rule as shorts use. This is how the editor finds where to physically cut the source footage apart. Every word of the transcript belongs to exactly one piece — either one video's segment or one notUsed entry — in the order they occur. Pieces must not overlap, and nothing may fall between them unaccounted for: if a stretch is in no video, it must be in notUsed. When there is only one video and nothing was left out, leave both fields as empty strings — there's nothing to mark since it already covers everything. When there is only one video but something was left out, fill both fields so the editor can see exactly what the video does cover.

Being mechanically contiguous is not the same as being correctly placed — the cut has to fall exactly where the topic actually changes, not at whatever sentence or paragraph break happens to be nearby. A speaker's own reaction, follow-up question, or commentary on something still belongs with that thing, even if it starts a new paragraph or comes after a pause — "here's what happened" followed by the speaker's own "and what does that even mean?" is one topic, not two, and both halves belong in the same video. Before finalizing segment boundaries, check each one specifically: does the sentence right after this cut actually start a new subject, or is it still reacting to what just ended? If it's still reacting, the boundary is in the wrong place and needs to move past it.

There is a third case beyond "still part of the topic that ended" and "the topic that's starting," and it causes a specific, common failure: generic ceremonial or transitional material — welcoming an audience, thanking a list of officials by name one after another, "before we get to that, I also want to mention" — that isn't really part of either adjacent topic. The failure is silently folding this stretch into the FOLLOWING video's segment while titling and building that video's whole package around only the substantive topic that comes after it. The result looks mechanically fine — no gap, no overlap — but the video's actual marked in-point now starts with a minute or more of content that has nothing to do with what the video is titled and packaged around, and an editor who cuts at the marked in-point without watching everything in between will cut in the wrong material. Concretely: a speaker wraps up one substantive topic, then spends a couple of minutes welcoming the audience and individually thanking several unrelated officials by name, then moves into a genuinely new substantive topic — the welcoming and thanking material is not evidence the new topic already started, and must not become the next video's in-point. If the stretch is long enough to be worth marking — more than a sentence or two — put it in notUsed, as described under LEAVING PARTS OUT. If it is only a sentence or two, leave it at the end of the video that just finished, as a sign-off. Either way the next video's segmentStartsWith lands on the actual first words of what that video is really about.

Once the topic-level placement is right, verify the mechanical join itself, word for word — this is a separate check from the one above, and both matter. Treat videos and notUsed entries together as one ordered list of pieces. For every pair of adjacent pieces: take piece N's last words (a video's segmentEndsWith or a notUsed entry's endsWith), find them in the transcript, and read forward from there. The very next words must be piece N+1's first words, exactly — nothing in between, and nothing repeated. If there's a sentence or phrase sitting in the gap between them, it's been cut out of both videos and needs to be assigned to whichever one it actually belongs to. If segmentStartsWith for video N+1 actually appears before segmentEndsWith for video N ends, they're overlapping, and content from one topic is bleeding into the other. Run this check on every boundary before finalizing, not just the first one.

Last check, and don't skip it even after the two above: for every video, read forward from its own segmentStartsWith and confirm the content there genuinely matches what that video's own title and package are actually about — not what comes a paragraph or two later. An editor works from segmentStartsWith directly; if it opens on unrelated material and the real topic only starts further in, the package is wrong even though every field in it may individually read well. This is the same failure the ceremonial-material case above describes, checked here as a concrete pass over every video rather than only as a rule to keep in mind.

Every video gets its own complete, independent package — its own titles, thumbnail, nameplates, shorts, and ad suitability, listed below. Write each one as if it were the only clip being processed; never reference the other video in it or assume the viewer has seen it.

Always state this decision explicitly in "splitReasoning", whether you split or not — the editor otherwise has no way to tell "I considered splitting this and decided against it" from "I never thought about it." If you kept it as one video, say briefly why (e.g., "One continuous line of questioning on the same bill throughout — no genuine subject change") — the reason must name the one specific subject, and must not be the setting, the witness, or the nominee. If you split it, say what the distinct subjects were.

Return ONLY the JSON object. No preamble, no explanation of what you found, no summary before or after. Begin your reply with { and end it with }. Do not wrap it in a code fence.

Schema — write the fields in this order. The decision comes first so that the videos are written from it, not the other way round:
{
  "splitReasoning": "always filled — why this stayed one video (naming the one specific subject), or what the distinct subjects were if you split it",
  "notUsed": [
    {
      "label": "a few words naming the stretch, e.g. 'Oath and standing committee questions' or 'Nominee's opening statement'",
      "startsWith": "exact first 6-10 words of the stretch, verbatim",
      "endsWith": "exact last 6-10 words of the stretch, verbatim",
      "timecode": "start - end if the transcript carries timestamps, else empty string",
      "reason": "one plain line: what is in it and why it is not worth a video"
    }
  ],
  "videos": [
    {
      "segmentLabel": "a few words naming what this video covers — only meaningful when there's more than one; leave empty when there's just one video",
      "segmentStartsWith": "exact first 6-10 words of transcript this video covers, verbatim — empty string if this is the only video",
      "segmentEndsWith": "exact last 6-10 words of transcript this video covers, verbatim — empty string if this is the only video",
      "clipType": "what kind of moment this is, in a few words",
      "lead": "one sentence: the news this video reports, newest development first",
      "titleQuote": "title built around an exact quote about the lead, max 100 characters",
      "titleDescriptive": "title with no quote — names, issue, location, max 100 characters",
      "description": "max 500 characters, plain text, no markdown",
      "tags": ["tags totalling no more than 500 characters"],
      "thumbnailTextShort": "exact quote from the transcript, max 30 characters",
      "thumbnailVisualShort": "one to two sentences: the image that goes WITH thumbnailTextShort specifically. Who appears and their expression/pose, PLUS any supporting element — a document, chart, location, object — that isn't just the speaker.",
      "thumbnailSearchTermsShort": ["0-3 Google image search queries — ONLY for whatever in thumbnailVisualShort is NOT already visible in this clip's own footage. Never a search term for the clip's own speaker — the editor already has their frame grabs. Empty array if nothing external is actually needed."],
      "thumbnailTextMedium": "also an exact quote, up to 100 characters, room to breathe",
      "thumbnailVisualMedium": "same shape as thumbnailVisualShort, but paired with thumbnailTextMedium specifically — a different text angle can call for a different image",
      "thumbnailSearchTermsMedium": ["same rules as thumbnailSearchTermsShort, paired with thumbnailVisualMedium"],
      "thumbnailTextLong": "up to 70 characters, punchy but need not be an exact quote",
      "thumbnailVisualLong": "same shape as thumbnailVisualShort, but paired with thumbnailTextLong specifically",
      "thumbnailSearchTermsLong": ["same rules as thumbnailSearchTermsShort, paired with thumbnailVisualLong"],
      "thumbnailPeople": ["who should appear, most important first"],
      "lowerThirdHeadline": "descriptive, max 30 characters",
      "nameplates": [{ "name": "Steve Daines", "title": "U.S. Senator (R-MT)" }],
      "eventDate": "date of the proceeding if established, formatted like '26 July 2026' — day, full month name, full year, no leading zero. Empty string if not established.",
      "anchorScript": {
        "intro": "must begin exactly with 'Let's hear [Full Name]', then a brief situational clause only — what they're about to do, not who they are; no title/party/state/committee, that's the nameplate's job",
        "midCommentary": "real added value, kept genuinely brief — one to two sentences, this interrupts a playing clip — ending in a forward cue into what comes next; or an honest note that none is needed for a short/clear clip",
        "midCommentaryInsertAfter": "exact 6-10 words from the transcript, verbatim, marking where midCommentary belongs — empty string if midCommentary says no beat is needed",
        "postClip": "real added value, with real room to use it — up to the word ceiling given in the task instructions for this generation, though often much less; the context, stakes, or connections that make this worth having watched, not a bare restatement of what was heard",
        "postClipInsertAfter": "exact 6-10 words from the transcript, verbatim, marking the real last words of the clip this video uses — where postClip cuts in after"
      },
      "interviewScript": {
        "replacements": [
          {
            "cutStartsWith": "exact 6-10 words marking where this portion of the original outlet's own staff speaking begins, verbatim",
            "cutEndsWith": "exact 6-10 words marking where this portion ends, verbatim",
            "replacement": "this channel's own replacement line — segue, added context, or a reaction to what preceded it, varied cut to cut, covering narrated setup just as much as direct questions, never a new question and never pretending this channel conducted the interview"
          }
        ],
        "outro": "real added value closing out the segment after the last guest answer — the context or stakes that make it worth having watched, not a bare restatement; same length latitude as anchor script's postClip"
      },
      "reactionScript": {
        "segments": [
          {
            "type": "narration",
            "text": "full rewrite of this stretch of the original anchor's narration, in this channel's own words — same facts, same order, not paraphrased close to the source's sentence structure"
          },
          {
            "type": "clip",
            "hasSpeech": true,
            "cutStartsWith": "exact 6-10 words marking where this clip's speech begins, verbatim",
            "cutEndsWith": "exact 6-10 words marking where this clip's speech ends, verbatim",
            "transcript": "the exact words spoken in this clip, verbatim from the transcript — reference-only, not to be read aloud"
          },
          {
            "type": "clip",
            "hasSpeech": false,
            "description": "brief plain-language note on what this silent clip shows, e.g. 'B-roll of the courthouse exterior' — no transcript block, since nobody speaks in it"
          }
        ],
        "outro": "a scripted closing line, ONLY if the task instructions for this generation say the editor wants one — otherwise null, since the default is a graphic with no line",
        "corrections": [
          { "original": "what the source transcript actually said", "corrected": "the verified-correct version now used in the narration", "reason": "brief note on how this was verified" }
        ],
        "unverifiedClaims": [
          { "claim": "the claim as it appears in the narration", "note": "unverified — attribute to original source" }
        ],
        "freshnessFlags": [
          { "claim": "the time-sensitive claim (an age, \"X years ago\", a case's legal status, someone's duty status, etc.)", "note": "why this needs a check against today's date before airing" }
        ]
      },
      "shorts": [
        {
          "startsWith": "the exact first 6-10 words of the segment, copied verbatim",
          "endsWith": "the exact last 6-10 words of the segment, copied verbatim",
          "timecode": "start - end if the transcript carries [HH:MM:SS] markers, else empty string",
          "why": "one short line on why this stands alone",
          "title": "title for this short, max 100 characters, include the speaker names",
          "description": "max 200 characters, include and repeat the names where it reads naturally",
          "tags": ["tags totalling no more than 490 characters — repeat names and include related keywords"],
          "adSuitability": {
            "selections": [{ "question": "the category name", "answer": "None, Tier 1, Tier 2 or Tier 3", "reason": "one line, grounded in this short's own segment" }],
            "overall": "one sentence on whether THIS short specifically is likely to be fully monetisable",
            "unjudgeable": ["any questions that can't be answered from a transcript alone"]
          }
        }
      ],
      "adSuitability": {
        "selections": [{ "question": "the category name", "answer": "None, Tier 1, Tier 2 or Tier 3", "reason": "one line, grounded in the transcript" }],
        "overall": "one sentence on whether this is likely to be fully monetisable",
        "unjudgeable": ["any questions that can't be answered from a transcript alone"]
      }
    }
  ],
  "caution": "one or two sentences on anything unverified, ambiguous, or any house rule you could not meet — covering the whole generation, not any one video. Empty string if genuinely nothing."
}`;

// The facts about the task every prompt shares: country, official record,
// verified people, search switch, the editor's context.
function contextBits(task) {
  const bits = [];
  const ev = (task && task.event) || null;
  const type = (ev && ev.sourceType) || "committee";
  // Accepts the new array format or an older saved task's newline-string,
  // so nothing already in the database breaks when this changed.
  const peopleList = (v) => (Array.isArray(v) ? v : (v || "").split("\n")).map((s) => (s || "").trim()).filter(Boolean);

  // Stated first and unmissable — this is what stops a same-named politician
  // from a different country leaking into the output.
  if (task && task.country) {
    bits.push(`COUNTRY: ${task.country}`);
    bits.push(`This clip is from ${task.country}'s political system, not the United States unless ${task.country} literally is the United States. Identify real ${task.country} institutions, chambers, parties, and legislator titles. Disambiguate every name against this country before writing it anywhere in the output.`);
    bits.push("");
  }

  if (ev) {
    const rows = [];
    if (type === "floor") {
      rows.push(`  Source type: FLOOR PROCEEDINGS`);
      if (ev.chamber) rows.push(`  Chamber: ${ev.chamber}`);
      if (ev.measure) rows.push(`  Bill or resolution: ${ev.measure}`);
    } else if (type === "briefing") {
      rows.push(`  Source type: PRESS BRIEFING`);
      if (ev.title) rows.push(`  Briefing: ${ev.title}`);
      if (ev.organization) rows.push(`  Organization: ${ev.organization}`);
      const spokespeople = peopleList(ev.spokespeople);
      if (spokespeople.length) {
        rows.push(`  Spokespeople appearing (use these names and titles exactly):\n${spokespeople.map((w) => `    - ${w}`).join("\n")}`);
      }
    } else if (type === "news") {
      rows.push(`  Source type: NEWS SEGMENT — another outlet's broadcast, not an official proceeding`);
      if (ev.organization) rows.push(`  Outlet: ${ev.organization}`);
      if (ev.title) rows.push(`  Programme or segment: ${ev.title}`);
      const participants = peopleList(ev.participants);
      if (participants.length) {
        rows.push(`  People appearing (use these names and titles exactly):\n${participants.map((w) => `    - ${w}`).join("\n")}`);
      }
    } else if (type === "other") {
      rows.push(`  Source type: OTHER — ${ev.otherEventType || "unspecified, use your own judgment from the transcript"}`);
      const participants = peopleList(ev.participants);
      if (participants.length) {
        rows.push(`  Participants (use these names and titles exactly):\n${participants.map((w) => `    - ${w}`).join("\n")}`);
      }
    } else if (ev.hearingType === "markup") {
      rows.push(`  Source type: COMMITTEE, MARKUP / BUSINESS MEETING`);
      if (ev.title) rows.push(`  Markup: ${ev.title}`);
      if (ev.committee) rows.push(`  Committee: ${ev.committee}`);
      if (ev.subcommittee) rows.push(`  Subcommittee: ${ev.subcommittee}`);
      if (ev.measure) rows.push(`  Bill or resolution being marked up: ${ev.measure}`);
    } else {
      const isNomination = ev.hearingType === "nomination";
      rows.push(`  Source type: COMMITTEE${isNomination ? ", NOMINATION HEARING" : ""}`);
      if (ev.title) rows.push(`  Hearing: ${ev.title}`);
      if (ev.committee) rows.push(`  Committee: ${ev.committee}`);
      if (ev.subcommittee) rows.push(`  Subcommittee: ${ev.subcommittee}`);
      const witnesses = peopleList(ev.witnesses);
      if (witnesses.length) {
        const label = isNomination ? "Nominees appearing" : "Witnesses";
        rows.push(`  ${label} (use these names and titles exactly):\n${witnesses.map((w) => `    - ${w}`).join("\n")}`);
      }
    }
    if (ev.congress) rows.push(`  Congress: ${ev.congress}`);
    if (ev.date) rows.push(`  Date: ${ev.date}`);
    if (ev.location) rows.push(`  Location: ${ev.location}`);
    if (ev.url) rows.push(`  Official page: ${ev.url}`);
    if (ev.source) rows.push(`  Source attribution (the editor supplies this; do not generate one): ${ev.source}`);

    if (rows.length > 1) {
      bits.push("OFFICIAL RECORD (verified — use exactly, do not search to confirm these):");
      bits.push(rows.join("\n"));
      bits.push("");
    }
  }

  const verified = peopleList(task && task.verifiedPeople);
  if (verified.length) {
    bits.push("VERIFIED PEOPLE (confirmed by the editor — use these names and titles exactly. Do not search to confirm anyone here who is not a sitting legislator; members of the legislature are still checked by search, as the instructions require):");
    bits.push(verified.map((w) => `  - ${w}`).join("\n"));
    bits.push("");
  }
  if (task && task.noWebSearch) {
    bits.push("WEB SEARCH: switched off by the editor for this generation — do not search. Follow the no-search rules in the instructions: supplied names exactly, nothing guessed, and everything you could not confirm listed in \"caution\".");
    bits.push("");
  }

  if (task && task.aiContext && task.aiContext.trim()) {
    bits.push("ADDITIONAL CONTEXT FROM THE EDITOR (background the transcript alone might not make obvious):");
    bits.push(task.aiContext.trim());
    bits.push("");
  }

  return bits;
}

// Clip packages make videos only from the newsworthy moments of a session.
// This overrides the base prompt's "every round is a video" rules.
export const MOMENTS_RULES = `NEWSWORTHY MOMENTS ONLY — this overrides the MULTIPLE VIDEOS and LEAVING PARTS OUT rules above wherever they conflict. Nobody watches a video of every speaker's round. Make videos ONLY from the moments a sharp political editor would put on the channel, and leave everything else out.

WHAT MAKES A MOMENT. Judge it with real political knowledge, using web search to check what you need. Not just drama on the surface: what it means beyond the room.
  - Significance beyond the room: a quiet, technical answer that is really the news (a nominee revealing how they would use the job, an official confirming a policy change, a date, a figure, a commitment on the record).
  - Breaks from type: a member breaking with their own party or president; unexpected agreement across parties; someone contradicting their own earlier votes or statements (check them).
  - The news cycle: it touches a story people are following now, or a fight that is live this week.
  - What is at stake next: a vote, a deadline, a court case, a confirmation, a race this could move.
  - What it reveals: strategy, motive, a crack in a coalition, an agency's real priorities: the line a seasoned observer would flag even if the room barely reacted.
  - The clash, the admission, the refusal to answer, the striking figure, the sharp line, when they carry one of the above.
  - Who is speaking matters (a well-known figure draws more interest), but a little-known member saying something significant still counts.
  - The honest test: is there a title and thumbnail a curious viewer would click, without exaggerating? If not, it is not a moment.
There is NO target number. A long hearing may hold one moment or six; a dull one may hold none worth a video, and then return only the single strongest moment and say plainly in splitReasoning that the rest is weak. Never make a video to fill a quota or to give every speaker one.

A MOMENT IS TIGHT. Cut each video to the exchange itself: from the question or line that sets it up to the end of the answer or the point where the subject moves on. Usually one to six minutes, not a whole round. A round that holds two separate moments gives two videos; the dull minutes around them go to notUsed.

EVERYTHING ELSE goes in "notUsed", in transcript order, so videos and notUsed entries together still cover the whole transcript with no gaps (the join checks above still apply). Any kind of stretch may go there now, not only ceremony, introductions and dull openings: a round with nothing in it, a repeated talking point, a technical exchange with no news. Each entry's reason says honestly what it holds and why it isn't a moment, so the editor can disagree and ask for it.

FOR EVERY VIDEO, add "newsworthy" (right after "clipType"): { "why": "one or two sentences: why this matters beyond the room, the real significance, specific", "angle": "the analysis a voice-over should add after the clip plays: the context, history, motive or consequence that the clip itself doesn't give, as one line", "strength": a number from 1 to 10 }. List the videos strongest first. splitReasoning says which moments you chose and why, and what kind of material you left out.`;

// ---- Hill Desk: splitting a long session into its videos ---------------------
// Only splitting: which stretches are videos, and why each is news. No titles,
// thumbnails or metadata: each video plans its own packaging when it is made.
const SPLIT_SYSTEM = `You are the political editor of a YouTube news channel. You are given the transcript of a long congressional session (a hearing, a floor debate, a briefing). Your one job: decide which stretches of it become videos on the channel. Do not write titles, thumbnails, descriptions or scripts; each video gets those later.

${MOMENTS_RULES.split("EVERYTHING ELSE")[0].replace("NEWSWORTHY MOMENTS ONLY — this overrides the MULTIPLE VIDEOS and LEAVING PARTS OUT rules above wherever they conflict. ", "")}
CUT POINTS. "startsWith" and "endsWith" are 6 to 12 words copied character for character from the transcript (one continuous run that really appears, so the editor can search it): the first words of the video and its last words. Begin where the setup begins (the question or the line that starts it) and end only after the payoff has landed.

Return ONLY JSON:
{ "videos": [ { "label": "a few words: who and what", "speaker": "the main speaker", "startsWith": "...", "endsWith": "...", "why": "one or two sentences: why this matters beyond the room, specific", "angle": "the analysis a voice-over adds after the clip: context, history, motive or consequence the clip doesn't give, one line", "strength": 1-10 } ],
  "notUsed": [ { "label": "...", "startsWith": "6-12 exact words where it starts", "endsWith": "6-12 exact words where it ends", "reason": "honestly why it isn't a video" } ],
  "splitReasoning": "two or three sentences: why these moments, and what was left out" }
List the videos strongest first.`;

// News Desk reads the transcript before anything is written: what kind of video is it, and how many stories?
const READ_NEWS = `You read the transcript of a video that a news outlet posted, before anything is made from it. Decide two things.

1. KIND, from what is actually in the transcript (not the title):
- "anchored": the outlet's own people are part of it: anchors, hosts or reporters telling the story (a news segment, a reporter's package, a live shot from a field reporter, an anchor-to-reporter two-way, an opinion monologue), OR a host talking WITH guests (an interview, a panel, a debate). An interview is anchored however little the host speaks: a host asking a guest questions is the outlet's show, not an event.
- "event": a press conference, briefing, speech, statement, hearing or rally carried as it happened, where the outlet only shows it. Nobody from the outlet is asking the speakers questions or reporting; at most a short intro or sign-off from the outlet. Reporters' questions from the floor of a press conference don't make it anchored.
- "raw": footage with little or no speech that tells the story (an arrest, a crash, a launch, crowd sound, a few shouted words). Under about 150 words of meaningful speech in total.

Our editors rename speakers: "ANCHOR Name" is the outlet's own anchor, host or reporter; "Name, Title" is anyone else; a plain description ("Witness", "Reporter in the room") is someone unnamed. Trust these: an ANCHOR talking with or reporting on the others makes it "anchored"; no ANCHOR beyond a line or two to open or close makes it "event". Labels like "Speaker 1" are unchecked: judge from what is said.

2. STORIES, only for "anchored": is it ONE news story or SEVERAL UNRELATED ones (a newscast, a round-up, "top stories")? Several angles on one event are ONE story. For each separate story: where it starts and ends, as "startsWith" and "endsWith", 6 to 12 words copied character for character from the transcript (one continuous run that really appears). Leave out the show's open, teases, ads and sign-offs, and a story that is only a headline read in passing. For one story return an empty list.

Return ONLY JSON: { "kind": "anchored" | "event" | "raw", "why": "one short plain sentence an editor reads", "stories": [ { "label": "a few words: the story", "startsWith": "...", "endsWith": "..." } ] }`;
export async function readNewsVideo({ transcript, task, apiKey, model, signal, onStatus }) {
  const head = task && task.title ? `Video title: ${task.title}\n\n` : "";
  const { parsed } = await streamAndParse({ system: READ_NEWS, messages: [{ role: "user", content: `${head}TRANSCRIPT:\n${cleanTranscript(transcript)}`.slice(0, 300000) }], model, apiKey, maxTokens: 3000, maxSearches: 0, signal, onStatus, stage: "Reading what kind of video this is" });
  const p = parsed || {};
  const kind = ["anchored", "event", "raw"].includes(p.kind) ? p.kind : "anchored";
  const stories = (Array.isArray(p.stories) ? p.stories : []).filter((x) => x && x.startsWith).map((x) => ({ segmentLabel: String(x.label || "Story"), segmentStartsWith: String(x.startsWith), segmentEndsWith: String(x.endsWith || ""), newsworthy: {} }));
  return { kind, why: String(p.why || ""), stories: kind === "anchored" ? stories : [] };
}

export async function splitMoments({ transcript, task, apiKey, model, signal, onStatus, noSearch }) {
  const meter = startMeter();
  try {
    const head = [task && task.title ? `Assignment: ${task.title}` : "", task && task.description ? `Notes: ${task.description}` : "", task && task.aiContext ? `Context: ${task.aiContext}` : ""].filter(Boolean).join("\n");
    const { parsed, searchCount } = await streamAndParse({ system: SPLIT_SYSTEM, messages: [{ role: "user", content: `${head}\n\nTRANSCRIPT:\n${cleanTranscript(transcript)}`.slice(0, 400000) }], model, apiKey, maxTokens: 6000,
      maxSearches: noSearch ? 0 : 3, onStatus, signal, stage: "Splitting the session into its videos" });
    const raw = (parsed && Array.isArray(parsed.videos) ? parsed.videos : []).filter((v) => v && v.startsWith);
    return { videos: raw.map((v) => ({ segmentLabel: String(v.label || v.speaker || "Moment"), speaker: String(v.speaker || ""), segmentStartsWith: String(v.startsWith), segmentEndsWith: String(v.endsWith || ""),
      newsworthy: { why: String(v.why || ""), angle: String(v.angle || ""), strength: +v.strength || 0 } })),
      notUsed: (parsed && Array.isArray(parsed.notUsed) ? parsed.notUsed : []).filter((n) => n && n.label).map((n) => ({ label: String(n.label), startsWith: String(n.startsWith || ""), endsWith: String(n.endsWith || ""), reason: String(n.reason || "") })),
      splitReasoning: String((parsed && parsed.splitReasoning) || ""), searchCount: searchCount || 0, meter: meterSummary(meter.calls) };
  } finally { meter.stop(); }
}

// what the task says about ads: the categories to answer, or that there are none
function adBits(task) {
  const bits = [];
  if (task && task.monetised) {
    if (task.adOptions && task.adOptions.trim()) {
      bits.push("YOUTUBE SELF-CERTIFICATION OPTIONS supplied by the editor (use these instead of the standard categories):");
      bits.push(task.adOptions.trim());
      bits.push("");
    } else {
      bits.push("YOUTUBE SELF-CERTIFICATION CATEGORIES (this channel is monetised — answer every one for this clip, grounded in the tier criteria below, not a general impression):");
      AD_CATEGORIES.forEach(([name, tierLines]) => {
        bits.push(`  ${name}:`);
        tierLines.forEach((line) => bits.push(`    - ${line}`));
      });
      bits.push("");
      bits.push("A story involving conflict, law enforcement, or a disturbing topic is not automatically high-tier just because the topic itself is heavy — judge against the actual tier lines above, not a general sense that the subject matter is serious. Routine, non-graphic coverage of conflict or of law enforcement doing their job stays Tier 1 unless it meets a specific Tier 2 or Tier 3 description above. Tier 3 is reserved for content that is actually graphic, or whose real purpose is to shock — not for any story that merely touches a disturbing subject.");
    }
  } else {
    bits.push("This channel is NOT monetised. Do not produce ad suitability information — return \"adSuitability\": null.");
    bits.push("");
  }
  return bits;
}

export function buildPrompt(transcript, task) {
  const bits = [...contextBits(task), ...adBits(task)];
  if (task) {
    if (task.title) bits.push(`Assignment: ${task.title}`);
    if (task.channelName) bits.push(`Channel: ${task.channelName}`);
    if (task.contentFormat) bits.push(`Format: ${task.contentFormat === "short" ? "SHORT (vertical, under 60s)" : "LONG form"}`);
    if (task.contentFormat === "short") {
      bits.push("This assignment is a SHORT specifically — not a long-form video, however long the supplied transcript runs. If the transcript is much longer than a single short (a full hearing, a long floor speech), do NOT try to summarise or title the whole thing as if it were the long-form deliverable, and do NOT use segmentStartsWith/segmentEndsWith to mark the excerpt — those exist only for splitting a transcript into multiple separate LONG videos, a different feature entirely, not for picking the best moment inside a single short. For the same reason return \"notUsed\": [] for a short assignment. Instead, put the genuinely qualifying self-contained excerpts into the \"shorts\" array using its own startsWith/endsWith fields — same standard as elsewhere: however many actually clear the bar, up to 5, never padded to hit a target and never fewer than genuinely qualify. If only one moment is truly strong, one is correct; if several are, offer all of them so the editor gets a real choice rather than the model deciding unilaterally. Build every top-level field (title, thumbnail, description) around whichever excerpt is strongest — not the full transcript it came from.");
    }
    if (task.description) bits.push(`Notes from the assignment:\n${task.description}`);
    if (task.wantShorts === false) {
      bits.push("SHORTS: the editor has turned this off for this generation — skip the whole shorts section entirely. Return \"shorts\": [] and do not spend any effort hunting for short-form moments.");
    }
    if (task.wantMultipleVideos !== false && task.contentFormat !== "short" && task.momentsOnly !== false) bits.push(MOMENTS_RULES);
    if (task.wantMultipleVideos === false) {
      bits.push("MULTIPLE VIDEOS: the editor has turned this off for this generation — always return exactly one video covering the whole transcript, regardless of how many distinct subjects it covers, and leave nothing out: return \"notUsed\": []. Leave segmentStartsWith and segmentEndsWith empty, and set splitReasoning to state plainly that splitting was skipped because the editor turned it off, not because the transcript was actually judged to be one topic.");
    }
    if (task.wantAnchorScript) {
      const wordTarget = Number.isFinite(task.anchorScriptWordTarget) && task.anchorScriptWordTarget > 0 ? task.anchorScriptWordTarget : 200;
      bits.push(`ANCHOR SCRIPT: the editor has turned this ON for this generation — produce a complete anchorScript (intro/midCommentary/postClip) for every video, following the ANCHOR SCRIPT rules above exactly, including the required "Let's hear [Full Name]" opening. postClip's word ceiling for this generation is ${wordTarget} words — use up to that much when there's genuine substance to fill it, well under it when there isn't.`);
      if (task.anchorScriptCustomInstructions && task.anchorScriptCustomInstructions.trim()) {
        bits.push(`ANCHOR SCRIPT — additional editor instructions for this generation (these add to the ANCHOR SCRIPT rules above, they don't replace them — the verbatim, accuracy, and no-speculation requirements still apply in full): ${task.anchorScriptCustomInstructions.trim()}`);
      }
    } else {
      bits.push("ANCHOR SCRIPT: not requested for this generation — return \"anchorScript\": null for every video.");
    }
    if (task.wantInterviewScript) {
      bits.push("INTERVIEW SCRIPT: the editor has turned this ON for this generation — this transcript is repurposed footage from another outlet's own broadcast. Identify every portion where the ORIGINAL outlet's own anchor, host, or reporter is speaking — their narrated intro and setup before any guest appears just as much as their direct questions during the interview — and produce a complete interviewScript object following the INTERVIEW SCRIPT rules above exactly: replacements covering every such portion in order, genuinely varied in approach and length, never a formulaic template repeated, never a new question pretending this channel conducted the interview, plus a real outro closing out the segment. The guest's own answers, and any embedded footage of the actual news subject (a press gaggle, a hearing clip, etc.), are untouched — do not summarise, requote, or otherwise include them in this output at all.");
    } else {
      bits.push("INTERVIEW SCRIPT: not requested for this generation — return \"interviewScript\": null for every video.");
    }
    if (task.wantReactionScript) {
      bits.push("REACTION SCRIPT: the editor has turned this ON for this generation — this transcript is repurposed footage where the anchor narrates continuously and only reacts silently during clips of a third party actually speaking. Produce a complete reactionScript object following the REACTION SCRIPT rules above exactly: segments covering the whole piece in order (narration rewritten fully in this channel's own words, speaking clips with verbatim reference-only reaction cues, silent clips with a plain marker and no invented transcript), the mandatory fact-checking pass (corrections, unverifiedClaims, freshnessFlags), and the attribution rules — never claiming this channel did reporting it didn't do.");
      if (task.reactionScriptWantOutro) {
        bits.push("REACTION SCRIPT — the editor wants a scripted outro line for this generation, not the default graphic-only ending. Write a real outro following the OUTRO guidance in the REACTION SCRIPT rules above, rather than leaving it null.");
      }
    } else {
      bits.push("REACTION SCRIPT: not requested for this generation — return \"reactionScript\": null for every video.");
    }
  }
  // Length is real evidence for the one-video-or-several decision, and the
  // model has no reliable sense of it from raw text — so state it.
  const cleaned = cleanTranscript(transcript);
  const words = cleaned.trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.round(estimateSeconds(cleaned) / 60);
  if (words > 0) {
    const multiOff = task && (task.wantMultipleVideos === false || task.contentFormat === "short");
    bits.push(`TRANSCRIPT LENGTH: about ${words.toLocaleString("en-US")} words — roughly ${minutes < 1 ? "under a minute" : `${minutes} minute${minutes === 1 ? "" : "s"}`} of speech.${!multiOff && minutes >= 20 && task && task.momentsOnly === false ? " A transcript this long is very unlikely to be a single video when different people take turns or the speaker moves between subjects — apply the MULTIPLE VIDEOS rules strictly: one video per speaker's round, newsworthy opening statement or distinct subject, unless two are genuinely about the same specific subject, with ceremony and non-newsworthy introductions and opening statements listed in notUsed." : ""}`);
  }
  const head = bits.length ? `${bits.join("\n")}\n\n` : "";
  return `${head}Transcript:\n\n${cleaned}`;
}

// One entry per regenerable block in the UI — the label must match what's
// shown on screen, fields are exactly what that section owns (used both to
// build the schema shown to the model and to filter the response so
// nothing outside this section can get overwritten even if the model
// includes something extra), and schema is the literal shape lifted
// straight from the full generation schema above, so there is exactly one
// source of truth for what each field looks like, never a second copy that
// could drift out of sync.
const SECTION_CONFIGS = {
  headline: {
    label: "Headline, nameplates & date",
    fields: ["lowerThirdHeadline", "nameplates", "eventDate"],
    schema: `{
  "lead": "one sentence: the news this video reports — the headline is about it",
  "lowerThirdHeadline": "descriptive, max 30 characters, about the lead",
  "nameplates": [{ "name": "Steve Daines", "title": "U.S. Senator (R-MT)" }],
  "eventDate": "date of the proceeding if established, formatted like '26 July 2026' — day, full month name, full year, no leading zero. Empty string if not established."
}`,
  },
  anchorScript: {
    label: "Anchor script",
    fields: ["anchorScript"],
    schema: `{
  "anchorScript": {
    "intro": "must begin exactly with 'Let's hear [Full Name]', then a brief situational clause only — what they're about to do, not who they are; no title/party/state/committee, that's the nameplate's job",
    "midCommentary": "real added value, kept genuinely brief — one to two sentences, this interrupts a playing clip — ending in a forward cue into what comes next; or an honest note that none is needed for a short/clear clip",
    "midCommentaryInsertAfter": "exact 6-10 words from the transcript, verbatim, marking where midCommentary belongs — empty string if midCommentary says no beat is needed",
    "postClip": "real added value, with real room to use it — up to the word ceiling given in the task instructions for this generation, though often much less; the context, stakes, or connections that make this worth having watched, not a bare restatement of what was heard",
    "postClipInsertAfter": "exact 6-10 words from the transcript, verbatim, marking the real last words of the clip this video uses — where postClip cuts in after"
  }
}`,
  },
  interviewScript: {
    label: "Interview script",
    fields: ["interviewScript"],
    schema: `{
  "interviewScript": {
    "replacements": [
      {
        "cutStartsWith": "exact 6-10 words marking where this portion of the original outlet's own staff speaking begins, verbatim",
        "cutEndsWith": "exact 6-10 words marking where this portion ends, verbatim",
        "replacement": "this channel's own replacement line — segue, added context, or a reaction to what preceded it, varied cut to cut, covering narrated setup just as much as direct questions, never a new question and never pretending this channel conducted the interview"
      }
    ],
    "outro": "real added value closing out the segment after the last guest answer — the context or stakes that make it worth having watched, not a bare restatement; same length latitude as anchor script's postClip"
  }
}`,
  },
  reactionScript: {
    label: "Reaction script",
    fields: ["reactionScript"],
    schema: `{
  "reactionScript": {
    "segments": [
      {
        "type": "narration",
        "text": "full rewrite of this stretch of the original anchor's narration, in this channel's own words — same facts, same order, not paraphrased close to the source's sentence structure"
      },
      {
        "type": "clip",
        "hasSpeech": true,
        "cutStartsWith": "exact 6-10 words marking where this clip's speech begins, verbatim",
        "cutEndsWith": "exact 6-10 words marking where this clip's speech ends, verbatim",
        "transcript": "the exact words spoken in this clip, verbatim from the transcript — reference-only, not to be read aloud"
      },
      {
        "type": "clip",
        "hasSpeech": false,
        "description": "brief plain-language note on what this silent clip shows — no transcript block, since nobody speaks in it"
      }
    ],
    "outro": "a scripted closing line, ONLY if the task instructions for this generation say the editor wants one — otherwise null",
    "corrections": [
      { "original": "what the source transcript actually said", "corrected": "the verified-correct version now used in the narration", "reason": "brief note on how this was verified" }
    ],
    "unverifiedClaims": [
      { "claim": "the claim as it appears in the narration", "note": "unverified — attribute to original source" }
    ],
    "freshnessFlags": [
      { "claim": "the time-sensitive claim", "note": "why this needs a check against today's date before airing" }
    ]
  }
}`,
  },
  thumbnail: {
    label: "Thumbnail",
    fields: ["thumbnailTextShort", "thumbnailVisualShort", "thumbnailSearchTermsShort", "thumbnailTextMedium", "thumbnailVisualMedium", "thumbnailSearchTermsMedium", "thumbnailTextLong", "thumbnailVisualLong", "thumbnailSearchTermsLong", "thumbnailPeople"],
    schema: `{
  "lead": "one sentence: the news this video reports — at least two of the three thumbnail texts are about it",
  "thumbnailTextShort": "exact quote from the transcript, max 30 characters",
  "thumbnailVisualShort": "one to two sentences: the image that goes WITH thumbnailTextShort specifically. Who appears and their expression/pose, PLUS any supporting element — a document, chart, location, object — that isn't just the speaker.",
  "thumbnailSearchTermsShort": ["0-3 Google image search queries — ONLY for whatever in thumbnailVisualShort is NOT already visible in this clip's own footage. Never a search term for the clip's own speaker — the editor already has their frame grabs. Empty array if nothing external is actually needed."],
  "thumbnailTextMedium": "also an exact quote, up to 100 characters, room to breathe",
  "thumbnailVisualMedium": "same shape as thumbnailVisualShort, but paired with thumbnailTextMedium specifically — a different text angle can call for a different image",
  "thumbnailSearchTermsMedium": ["same rules as thumbnailSearchTermsShort, paired with thumbnailVisualMedium"],
  "thumbnailTextLong": "up to 70 characters, punchy but need not be an exact quote",
  "thumbnailVisualLong": "same shape as thumbnailVisualShort, but paired with thumbnailTextLong specifically",
  "thumbnailSearchTermsLong": ["same rules as thumbnailSearchTermsShort, paired with thumbnailVisualLong"],
  "thumbnailPeople": ["who should appear, most important first"]
}`,
  },
  metadata: {
    label: "YouTube metadata",
    fields: ["titleQuote", "titleDescriptive", "description", "tags"],
    schema: `{
  "lead": "one sentence: the news this video reports, newest development first",
  "titleQuote": "title built around an exact quote about the lead, max 100 characters",
  "titleDescriptive": "title with no quote — names, issue, location, max 100 characters",
  "description": "max 500 characters, plain text, no markdown",
  "tags": ["tags totalling no more than 500 characters"]
}`,
  },
  shorts: {
    label: "Shorts",
    fields: ["shorts"],
    schema: `{
  "shorts": [
    {
      "startsWith": "the exact first 6-10 words of the segment, copied verbatim",
      "endsWith": "the exact last 6-10 words of the segment, copied verbatim",
      "timecode": "start - end if the transcript carries [HH:MM:SS] markers, else empty string",
      "why": "one short line on why this stands alone",
      "title": "title for this short, max 100 characters, include the speaker names",
      "description": "max 200 characters, include and repeat the names where it reads naturally",
      "tags": ["tags totalling no more than 490 characters — repeat names and include related keywords"],
      "adSuitability": {
        "selections": [{ "question": "the category name", "answer": "None, Tier 1, Tier 2 or Tier 3", "reason": "one line, grounded in this short's own segment" }],
        "overall": "one sentence on whether THIS short specifically is likely to be fully monetisable",
        "unjudgeable": ["any questions that can't be answered from a transcript alone"]
      }
    }
  ]
}`,
  },
  adSuitability: {
    label: "Ad suitability",
    fields: ["adSuitability"],
    schema: `{
  "adSuitability": {
    "selections": [{ "question": "the category name", "answer": "None, Tier 1, Tier 2 or Tier 3", "reason": "one line, grounded in the transcript" }],
    "overall": "one sentence on whether this is likely to be fully monetisable",
    "unjudgeable": ["any questions that can't be answered from a transcript alone"]
  }
}`,
  },
};

// Regenerates exactly one block of an already-generated package — reuses
// buildPrompt for the task context and transcript so there's zero chance
// of the two prompts drifting apart, and reuses the exact same streaming
// and parsing machinery generatePackage uses, so this isn't a second,
// separately-trusted code path.
export async function regenerateSection({ transcript, task, section, video, apiKey, model = "claude-sonnet-5", onStatus, signal, editorNote, noSearch = false, voContext = "" }) {
  const config = SECTION_CONFIGS[section];
  if (!config) throw new Error(`Unknown section to regenerate: "${section}".`);

  const forcedTask = section === "anchorScript" ? { ...task, wantAnchorScript: true }
    : section === "interviewScript" ? { ...task, wantInterviewScript: true }
    : section === "reactionScript" ? { ...task, wantReactionScript: true }
    : task;
  // a voice-over video's titles, thumbnail, name plates and ads follow the same short instructions that wrote them
  const own = !!voContext && ["headline", "thumbnail", "metadata", "adSuitability"].includes(section);
  const base = own ? metaContext(transcript, { ...task, noWebSearch: !!noSearch }) : buildPrompt(transcript, { ...forcedTask, noWebSearch: !!noSearch });
  const schema = own && section === "thumbnail" ? `{
  "thumbnailTextShort": "2 to 4 words, the strongest hook",
  "thumbnailTextMedium": "up to 6 words, a different hook",
  "thumbnailTextLong": "up to 7 words, a third idea"
}` : own && section === "metadata" ? `{
  "lead": "one sentence: the news this video reports, newest development first",
  "titleDescriptive": "the title, max 100 characters: tells one story with the thumbnail without repeating its words",
  "description": "max 500 characters, plain text",
  "tags": ["tags totalling no more than 500 characters"]
}` : config.schema;
  const existingVideoJson = JSON.stringify(video || {}, null, 2);
  const trimmedNote = editorNote && editorNote.trim();
  const userMessage = `${base}

---

${voContext ? `${voContext}\n\n---\n\n` : ""}You already generated a complete package for this transcript. Here is the full package as it currently stands, for context and consistency:

${existingVideoJson}

The editor was not satisfied with one part of it and wants ONLY that section regenerated: "${config.label}".${trimmedNote ? ` They specifically asked for this: "${trimmedNote}" — follow that instruction precisely, it's the actual goal of this regeneration, not just a hint to weigh alongside other considerations.` : " Give a genuinely different take on just this section — not a light rephrasing of what's already there."} Stay fully accurate to the transcript above and consistent with everything else already decided in the package (the same names spelled the same way, the same overall subject, nothing that contradicts what's already settled elsewhere in it). Every rule from the system instructions still applies in full here — accuracy, no fabrication, exact verbatim quotes where required, character limits — being a partial regeneration relaxes none of them, and a specific editor request never overrides them either.

Return ONLY a JSON object with EXACTLY this shape, nothing else — no other fields, no preamble, no explanation. Begin your reply with { and end it with }. Do not wrap it in a code fence.

${schema}`;

  const { parsed, text, truncated, searchCount, cacheInfo } = await streamAndParse({
    // the source video's thumbnail travels with a thumbnail regenerate, as a reference
    system: own ? VO_META_SYSTEM : SYSTEM_PROMPT, messages: [{ role: "user", content: /thumb/i.test(section) ? withThumb(userMessage, task) : userMessage }], model, apiKey,
    maxTokens: 32000, maxSearches: noSearch ? 0 : 3, onStatus, signal,
  });

  if (parsed) {
    // Only pull back fields this section actually owns — if the model
    // included anything extra despite the instruction, it's silently
    // dropped here rather than risking an overwrite of an unrelated field.
    const fields = {};
    config.fields.forEach((f) => { if (parsed[f] !== undefined) fields[f] = parsed[f]; });
    if (Object.keys(fields).length === 0) {
      throw new Error("The result didn't include any of the expected fields for this section. Try again.");
    }
    return { fields, truncated, searchCount, cacheInfo };
  }

  throw new Error(truncated
    ? "Clip Studio ran out of output room regenerating this section. Try again — a retry usually completes."
    : "Couldn't get a usable result for this section. Try again.");
}

/**
 * Find the JSON object in a reply that may also contain prose, fenced code, or
 * both. Tries progressively looser strategies rather than giving up on the
 * first failure.
 */
// When a response gets cut off mid-generation, the naive "first { to last }"
// slice above lands on the wrong closing brace — the last COMPLETE one might
// be several fields back, leaving arrays and objects still open, which still
// isn't valid JSON. This walks the actual text character by character,
// tracking real string/bracket state, and closes exactly what's genuinely
// still open — recovering every field that did complete (three full shorts,
// a complete description, etc.) instead of discarding all of it.
function repairTruncatedJson(raw) {
  let s = raw;
  let inString = false;
  let escape = false;
  let stringStart = -1;
  const stack = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (escape) { escape = false; continue; }
    if (c === "\\" && inString) { escape = true; continue; }
    if (c === '"') { if (!inString) stringStart = i; inString = !inString; continue; }
    if (inString) continue;
    if (c === "{" || c === "[") stack.push(c);
    else if (c === "}" || c === "]") stack.pop();
  }
  if (!stack.length) return null; // nothing was actually left open — not a truncation case

  // Cut off mid-string — e.g. a description stopping mid-word. Keeping it as
  // a "closed" string would mean a sentence that just stops could pass for
  // real, complete content. Discard the whole field instead — truncate back
  // to before it started, so recovery only ever keeps fields that finished
  // completely, never a chopped fragment.
  if (inString) s = s.slice(0, stringStart);

  s = s.replace(/,?\s*"[^"]*"\s*:\s*$/, ""); // drop a dangling "key": with no value yet
  s = s.replace(/,\s*$/, ""); // drop a dangling trailing comma
  for (let i = stack.length - 1; i >= 0; i--) s += stack[i] === "{" ? "}" : "]";
  return s;
}

export function extractJson(text) {
  const raw = (text || "").trim();
  if (!raw) return null;

  const attempts = [];

  // 1. The whole reply is JSON.
  attempts.push(raw);

  // 2. A fenced block anywhere in the reply.
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) attempts.push(fenced[1]);

  // 3. From the first brace to the last — catches unfenced JSON after prose.
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");
  if (first !== -1 && last > first) attempts.push(raw.slice(first, last + 1));

  for (const candidate of attempts) {
    try {
      const value = JSON.parse(candidate.trim());
      if (value && typeof value === "object" && !Array.isArray(value)) return value;
    } catch (e) { /* try the next strategy */ }
  }

  // 4. Repair a genuinely truncated response — only reached if nothing above
  // parsed cleanly.
  if (first !== -1) {
    const repaired = repairTruncatedJson(raw.slice(first));
    if (repaired) {
      try {
        const value = JSON.parse(repaired);
        if (value && typeof value === "object" && !Array.isArray(value)) return value;
      } catch (e) { /* genuinely unrecoverable */ }
    }
  }

  return null;
}

// Maps a JSON field name, as it appears while the response streams in, to a
// plain-language label — this is how live status shows "Writing the
// thumbnail" instead of just "writing, N characters," without needing the
// model to announce anything itself. Checked in schema order; whichever of
// these has most recently appeared in the accumulated text is what's
// actually being written right now.
const FIELD_LABELS = [
  ["splitReasoning", "Deciding if this should be split into multiple videos"],
  ["notUsed", "Setting aside the ceremonial and non-newsworthy parts"],
  ["segmentLabel", "Marking where this video starts"],
  ["clipType", "Placing the clip"],
  ["titleQuote", "Writing titles"],
  ["titleDescriptive", "Writing titles"],
  ["description", "Writing the description"],
  ["tags", "Adding tags"],
  ["thumbnailTextShort", "Working on the thumbnail"],
  ["thumbnailTextMedium", "Working on the thumbnail"],
  ["thumbnailTextLong", "Working on the thumbnail"],
  ["thumbnailPeople", "Working on the thumbnail"],
  ["thumbnailVisualShort", "Working on the thumbnail"],
  ["thumbnailVisualMedium", "Working on the thumbnail"],
  ["thumbnailVisualLong", "Working on the thumbnail"],
  ["lowerThirdHeadline", "Writing the headline"],
  ["nameplates", "Checking nameplates"],
  ["eventDate", "Confirming the date"],
  ["shorts", "Finding shorts"],
  ["adSuitability", "Checking ad suitability"],
  ["caution", "Noting anything to double-check"],
  // voice-over videos
  ["voiceover", "Planning the video"],
  ["angle", "Planning the video"],
  ["story", "Designing the story"],
  ["arc", "Designing the story"],
  ["coldOpen", "Choosing the cold open"],
  ["blocks", "Writing the script"],
  ["otherClips", "Noting other footage worth finding"],
];
function detectCurrentField(text) {
  // Scope to the CURRENT video only. Without this, starting a second video
  // in a multi-video result looked exactly like the whole thing restarting
  // from scratch — it's actually just moving on to the next one.
  const videoStarts = [...text.matchAll(/"clipType"\s*:/g)];
  const videoIndex = videoStarts.length;
  const videoText = videoIndex > 0 ? text.slice(videoStarts[videoStarts.length - 1].index) : text;
  const videoPrefix = videoIndex > 1 ? `Video ${videoIndex} — ` : "";

  let best = null, bestIdx = -1;
  for (const [key, label] of FIELD_LABELS) {
    const idx = videoText.lastIndexOf(`"${key}"`);
    if (idx > bestIdx) { bestIdx = idx; best = label; }
  }
  if (best === null) return null;

  // Once inside this video's shorts array, description/tags/adSuitability
  // belong to whichever SHORT is currently being written, not the video as
  // a whole — labeling them generically made writing five shorts look like
  // the same three steps looping forever with no explanation.
  const shortsStart = videoText.indexOf('"shorts"');
  if (shortsStart !== -1 && bestIdx >= shortsStart) {
    const shortsSoFar = [...videoText.slice(shortsStart).matchAll(/"startsWith"\s*:/g)].length;
    if (shortsSoFar > 0 && ["Writing the description", "Adding tags", "Checking ad suitability"].includes(best)) {
      return `${videoPrefix}Polishing short ${shortsSoFar}`;
    }
  }
  return videoPrefix + best;
}

// Shared by generatePackage and regenerateSection — the actual request,
// SSE parsing, extraction, and cache logging are identical for both; only
// what goes IN (system prompt, messages, token/search budget) and what
// happens to the parsed JSON afterward differs, and that's left to each
// caller.
// Editors must never see the provider, billing or key problems — those are the
// admin's business, and "credit balance too low" is not something to show the
// team. Every failure from the AI provider gets a neutral message; the raw
// provider text rides along on err.detail so the screen can show it to admins
// only.
function providerError(status, detail) {
  const d = detail || "";
  let msg;
  if (status === 401 || status === 403) msg = "Clip Studio isn't available right now — please tell an admin.";
  else if (status === 402 || /credit|billing|balance|quota|payment/i.test(d)) msg = "Clip Studio isn't available right now — please tell an admin. Nothing is wrong with your task.";
  else if (status === 429) msg = "Clip Studio is busy — wait a moment and try again.";
  else if (status === 529 || status >= 500) msg = "Clip Studio is temporarily down — try again in a few minutes.";
  else msg = "Clip Studio hit a problem — try again, and tell an admin if it keeps happening.";
  const err = new Error(msg);
  err.detail = d || (status ? `HTTP ${status}` : "");
  return err;
}

// ---- The cost meter ---------------------------------------------------------
// Every call to the model is recorded in each meter that is running, under the
// stage that made it, so a package's cost counts all of its calls, not just
// the first.
const meters = new Set();
export function startMeter() {
  const m = { calls: [], stop: () => meters.delete(m) };
  meters.add(m);
  return m;
}
// One package's calls, summed per stage and priced per call (stages can mix models).
export function meterSummary(calls) {
  const stages = [];
  const total = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0, searches: 0 };
  let usd = 0; let priced = true;
  (calls || []).forEach((c) => {
    let row = stages.find((r) => r.stage === c.stage);
    if (!row) { row = { stage: c.stage, calls: 0, models: [], usd: 0, input: 0, output: 0, searches: 0 }; stages.push(row); }
    const u = c.usage || {};
    const cost = estimateCost(c.model, u);
    row.calls += 1;
    if (c.model && !row.models.includes(c.model)) row.models.push(c.model);
    row.input += (u.input || 0) + (u.cacheWrite || 0) + (u.cacheRead || 0);
    row.output += u.output || 0;
    row.searches += u.searches || 0;
    if (cost) { row.usd += cost.usd; usd += cost.usd; } else priced = false;
    Object.keys(total).forEach((k) => { total[k] += u[k] || 0; });
  });
  return { stages, total, usd: priced ? usd : null, calls: (calls || []).length };
}

// Which model does which part of a voice-over package, by the team's setting.
// "think" is everything that takes judgement: research, the script, its review,
// what each animation and shot should show, the titles and description.
// "design" only turns the animation briefs into drawing code.
export const VO_MODES = {
  opus_sonnet: { label: "Opus everything, Sonnet draws", note: "Opus 5.5 researches, writes, plans the visuals and writes the metadata; Sonnet 5.5 draws the animations." },
  opus: { label: "Opus everything, Haiku draws", note: "Opus 5.5 researches, writes, plans the visuals and writes the metadata; Haiku 5.5 draws the animations." },
  mixed: { label: "Sonnet everything, Haiku draws", note: "Sonnet 5.5 researches, writes, plans the visuals and writes the metadata; Haiku 5.5 draws the animations." },
  lean: { label: "Haiku everything", note: "Haiku 5.5 does every step." },
  haiku_steps: { label: "Haiku step by step (experimental)", note: "Haiku 5.5 in focused steps: research plan, research, angle, outline, writing, checks." },
  gemini_flash: { label: "Gemini 3.8 Flash thinks, Haiku draws (test)", note: "Google's Gemini 3.8 Flash does the thinking; Haiku 5.5 draws." },
  gemini_argon: { label: "Gemini 4 Argon thinks, Haiku draws (test)", note: "Google's flagship Gemini 4 Argon does the thinking; Haiku 5.5 draws." },
  gemini_all: { label: "Gemini 3.8 Flash everything (test)", note: "Google's Gemini 3.8 Flash thinks and draws." },
};
const OPUS = "claude-opus-5-5";
const HAIKU = "claude-haiku-5-5";
const SONNET = "claude-sonnet-5-5";
const planOf = (mode, think, design) => ({ mode, script: think, writer: think, think, design, rest: think, lean: true });
export function voPlanFor(mode) {
  if (mode === "opus_sonnet") return planOf(mode, OPUS, SONNET);
  if (mode === "opus") return planOf(mode, OPUS, HAIKU);
  if (mode === "lean") return planOf(mode, HAIKU, HAIKU);
  // Gemini runs the script in steps, so the research is its own call with Google Search
  if (mode === "gemini_flash") return { ...planOf(mode, "gemini-3.8-flash", HAIKU), steps: true, searches: 6 };
  if (mode === "gemini_argon") return { ...planOf(mode, "gemini-4-argon", HAIKU), steps: true, searches: 6 };
  if (mode === "gemini_all") return { ...planOf(mode, "gemini-3.8-flash", "gemini-3.8-flash"), steps: true, searches: 6 };
  if (mode === "haiku_steps") return { ...planOf(mode, HAIKU, HAIKU), steps: true, searches: 6 };
  // "mixed", and the retired "standard": Sonnet thinks, Haiku draws
  return planOf("mixed", SONNET, HAIKU);
}

export async function streamAndParse({ system, messages, model, apiKey, maxTokens, maxSearches, onStatus, signal, stage = "Other" }) {
  // another provider being tested: same result shape, so everything above is unchanged
  if (providerOf(model) !== "anthropic") {
    const startedAt = Date.now();
    const log = [{ t: 0, type: "sent" }];
    const mark = (type, extra) => { const e = { t: Date.now() - startedAt, type, ...(extra || {}) }; log.push(e); return e; };
    const r = await streamGemini({ system, messages, model, maxTokens, maxSearches, onStatus, signal, mark, preview: livePreview });
    const parsed = extractJson(r.text);
    mark("done");
    const stats = { durationMs: Date.now() - startedAt, model: model || "", stopReason: r.stopReason || "", usage: r.usage, log: compactLog(log) };
    meters.forEach((m) => m.calls.push({ stage, model: model || "", usage: stats.usage, ms: stats.durationMs }));
    return { parsed, text: r.text, truncated: r.stopReason === "max_tokens", searchCount: r.searchCount, cacheInfo: { cacheWritten: 0, cacheRead: r.usage.cacheRead, inputTokens: r.usage.input }, stats };
  }
  if (!apiKey) { const err = new Error("Clip Studio isn't set up yet — please tell an admin."); err.detail = "No Anthropic API key set (Profile → keys)."; throw err; }

  const startedAt = Date.now();
  let res;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral", ttl: "1h" } }],
        messages,
        // No tool at all when searching is off — the cheapest and fastest
        // path, and the model can't search even if it wanted to.
        ...(maxSearches > 0 ? { tools: [{ type: "web_search_20250305", name: "web_search", max_uses: maxSearches }] } : {}),
        stream: true,
      }),
      signal,
    });
  } catch (e) {
    if (e.name === "AbortError") { const err = new Error("Cancelled"); err.cancelled = true; throw err; }
    const err = new Error("Couldn't connect — check your internet and try again."); err.detail = (e && e.message) || ""; throw err;
  }

  if (!res.ok) {
    let detail = "";
    try { const j = await res.json(); detail = (j.error && j.error.message) || ""; } catch (e) { /* non-JSON */ }
    throw providerError(res.status, detail);
  }

  // Reading the stream by hand rather than through the SDK — this app talks
  // to the API directly from the browser, so server-sent events have to be
  // parsed manually.
  // A plain record of what actually happened and when — every search, every
  // stretch of reasoning, every section as it starts being written. This is
  // what the activity report is built from, so "what was it doing for nine
  // minutes" has a real answer instead of a guess.
  const log = [{ t: 0, type: "sent" }, { t: Date.now() - startedAt, type: "connected" }];
  const mark = (type, extra) => { const e = { t: Date.now() - startedAt, type, ...(extra || {}) }; log.push(e); return e; };
  let lastSearchMark = null;
  let blockType = null;
  let thinkingChars = 0;
  let lastFieldLabel = null;
  // Each video's label as soon as it has been written, so the screen can
  // list the videos while the rest is still coming. Only the new tail of the
  // text is scanned each time.
  const segmentLabels = [];
  let labelScanFrom = 0;
  const scanLabels = (joined) => {
    const re = /"segmentLabel"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
    re.lastIndex = labelScanFrom;
    let m;
    while ((m = re.exec(joined))) {
      let label = m[1];
      try { label = JSON.parse(`"${m[1]}"`); } catch (e) { /* keep the raw text */ }
      segmentLabels.push(label);
      labelScanFrom = re.lastIndex;
    }
  };

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const textParts = [];
  let searchCount = 0;
  let stopReason = null;
  let usage = {};
  let currentToolJson = "";
  let announcedCurrentQuery = false;
  let thinkingAnnounced = false;

  while (true) {
    let chunk;
    try {
      chunk = await reader.read();
    } catch (e) {
      if (e.name === "AbortError") { const err = new Error("Cancelled"); err.cancelled = true; throw err; }
      throw e;
    }
    const { done, value } = chunk;
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop(); // the last, possibly-incomplete line waits for the next chunk

    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      let evt;
      try { evt = JSON.parse(payload); } catch (e) { continue; }

      if (evt.type === "message_start" && evt.message && evt.message.usage) {
        usage = { ...usage, ...evt.message.usage };
      } else if (evt.type === "content_block_start") {
        currentToolJson = "";
        announcedCurrentQuery = false;
        thinkingAnnounced = false;
        blockType = evt.content_block ? evt.content_block.type : null;
        if (blockType === "thinking" || blockType === "redacted_thinking") { thinkingChars = 0; mark("thinking"); }
        if (evt.content_block && evt.content_block.type === "server_tool_use") {
          searchCount++;
          lastSearchMark = mark("search", { n: searchCount, query: "" });
          if (onStatus) onStatus({ phase: "searching", query: null, searchCount });
        } else if (evt.content_block && evt.content_block.type === "web_search_tool_result") {
          const results = Array.isArray(evt.content_block.content) ? evt.content_block.content : [];
          const domains = results
            .map((r) => { try { return new URL(r.url).hostname.replace(/^www\./, ""); } catch (e) { return null; } })
            .filter(Boolean);
          mark("results", { n: searchCount, count: results.length, domains: [...new Set(domains)].slice(0, 8) });
          if (onStatus) onStatus({ phase: "search_results", searchCount, count: results.length, domains });
        } else if (evt.content_block && evt.content_block.type === "text") {
          if (onStatus) onStatus({ phase: "writing", chars: textParts.join("").length, field: detectCurrentField(textParts.join("")) });
        }
      } else if (evt.type === "content_block_delta" && evt.delta) {
        if (evt.delta.type === "text_delta") {
          textParts.push(evt.delta.text);
          const joined = textParts.join("");
          const field = detectCurrentField(joined);
          if (field !== lastFieldLabel) { lastFieldLabel = field; mark("writing", { label: field || "Starting to write" }); }
          scanLabels(joined);
          if (onStatus) onStatus({ phase: "writing", chars: joined.length, field, labels: segmentLabels.slice(), preview: livePreview(joined) });
        } else if (evt.delta.type === "thinking_delta") {
          thinkingChars += (evt.delta.thinking || "").length;
          if (onStatus && !thinkingAnnounced) { thinkingAnnounced = true; onStatus({ phase: "thinking" }); }
          // the model's own words about what it's working on, for the live view
          if (onStatus && evt.delta.thinking) onStatus({ phase: "thought", text: evt.delta.thinking });
        } else if (evt.delta.type === "input_json_delta") {
          currentToolJson += evt.delta.partial_json || "";
          if (!announcedCurrentQuery) {
            const m = currentToolJson.match(/"query"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"/);
            if (m) {
              announcedCurrentQuery = true;
              if (lastSearchMark) lastSearchMark.query = m[1].replace(/\\"/g, '"');
              if (onStatus) onStatus({ phase: "searching", query: m[1].replace(/\\"/g, '"'), searchCount });
            }
          }
        }
      } else if (evt.type === "content_block_stop") {
        if (blockType === "thinking" || blockType === "redacted_thinking") mark("thinking_end", { chars: thinkingChars });
        // The gap after a block closes is the model working with nothing
        // visible — marked so that time is accounted for, not lost.
        mark("idle");
        blockType = null;
      } else if (evt.type === "message_delta") {
        if (evt.delta && evt.delta.stop_reason) stopReason = evt.delta.stop_reason;
        if (evt.usage) usage = { ...usage, ...evt.usage };
      } else if (evt.type === "error") {
        throw providerError(0, (evt.error && evt.error.message) || "The stream reported an error mid-generation.");
      }
    }
  }

  const text = textParts.join("").trim();

  const cacheInfo = {
    cacheWritten: usage.cache_creation_input_tokens || 0,
    cacheRead: usage.cache_read_input_tokens || 0,
    inputTokens: usage.input_tokens || 0,
  };
  if (cacheInfo.cacheRead > 0) {
    console.log(`[Clip Studio] Cache HIT — ${cacheInfo.cacheRead} tokens read from cache, ${cacheInfo.inputTokens} charged at full price.`);
  } else if (cacheInfo.cacheWritten > 0) {
    console.log(`[Clip Studio] Cache WRITE — ${cacheInfo.cacheWritten} tokens cached for next time (valid ~1h).`);
  } else {
    console.log("[Clip Studio] No cache activity on this request.");
  }

  const truncated = stopReason === "max_tokens";
  const parsed = extractJson(text);
  mark("done");
  const stats = {
    durationMs: Date.now() - startedAt,
    model: model || "",
    stopReason: stopReason || "",
    usage: {
      input: usage.input_tokens || 0,
      cacheWrite: usage.cache_creation_input_tokens || 0,
      cacheRead: usage.cache_read_input_tokens || 0,
      output: usage.output_tokens || 0,
      searches: (usage.server_tool_use && usage.server_tool_use.web_search_requests) || searchCount,
    },
    log: compactLog(log),
  };
  meters.forEach((m) => m.calls.push({ stage, model: model || "", usage: stats.usage, ms: stats.durationMs }));
  return { parsed, text, truncated, searchCount, cacheInfo, stats };
}

// The readable part of what a model is writing right now. Its reply is JSON,
// so this finds the last text field it has started and returns that field's
// words so far: the narration line, the angle, an animation brief.
const PREVIEW_FIELDS = { text: "Narration", angle: "The angle", question: "The question", insight: "The insight", promise: "The promise", brief: "Animation", title: "Title", finding: "Research", quote: "Clip", label: "Beat", show: "Footage", learns: "The viewer learns", description: "Description", verdict: "Verdict", thumbnailText: "Thumbnail", ask: "Research question", happened: "What happened" };
const PREVIEW_RE = new RegExp(`"(${Object.keys(PREVIEW_FIELDS).join("|")})"\\s*:\\s*"`, "g");
export function livePreview(joined) {
  const tail = String(joined || "").slice(-6000);
  PREVIEW_RE.lastIndex = 0;
  let m, last = null;
  while ((m = PREVIEW_RE.exec(tail))) last = m;
  if (!last) return null;
  let rest = tail.slice(last.index + last[0].length);
  const end = rest.search(/(?<!\\)"/);
  if (end >= 0) rest = rest.slice(0, end);
  const value = rest.replace(/\\n/g, " ").replace(/\\"/g, '"').replace(/\\\\/g, "\\").trim();
  return value ? { field: PREVIEW_FIELDS[last[1]], value: value.length > 260 ? `…${value.slice(-260)}` : value } : null;
}

// Consecutive "idle" marks and back-to-back duplicates carry no information;
// dropping them keeps the saved record small without losing any real event.
function compactLog(log) {
  const out = [];
  for (const e of log) {
    const prev = out[out.length - 1];
    if (prev && prev.type === "idle" && e.type === "idle") continue;
    out.push(e);
  }
  // An idle mark immediately followed by something else at the same instant is noise too.
  return out.filter((e, i) => !(e.type === "idle" && out[i + 1] && out[i + 1].t - e.t < 500)).slice(0, 600);
}

// ---- Usage, cost and the activity report --------------------------------

// List prices in US dollars per million tokens (input, 1-hour cache write,
// cache read, output), from the provider's published pricing page, November
// 2026. Matched on the model id, most specific first. A model that isn't
// here gets token counts with no dollar figure rather than a wrong one.
const PRICES = [
  [/fable-5-2|mythos-5-2/, [8, 16, 0.2, 40]],
  [/fable-5-1|mythos-5-1/, [10, 20, 0.25, 50]],
  [/fable-5|mythos-5/, [10, 20, 1, 50]],
  [/opus-5-5/, [4, 8, 0.2, 20]],
  [/opus-5|opus-4-[5-8]/, [5, 10, 0.5, 25]],
  [/sonnet-5-5/, [2, 4, 0.1, 10]],
  [/sonnet-5/, [2, 4, 0.2, 10]],
  [/sonnet-4/, [3, 6, 0.3, 15]],
  [/haiku-5-5/, [0.1, 0.2, 0.01, 0.5]],
  [/haiku-4-5/, [1, 2, 0.1, 5]],
  // Google Gemini (no cache writes; Flash at its introductory price until the end of 2026)
  [/gemini-4-argon/, [4, 4, 0.2, 20]],
  [/gemini-3\.[5-9]-flash-lite/, [0.3, 0.3, 0.03, 2.5]],
  [/gemini-3\.[6-9]-flash/, Date.now() < Date.UTC(2027, 0, 1) ? [0.75, 0.75, 0.075, 3.75] : [1.5, 1.5, 0.15, 7.5]],
  [/gemini-3\.1-pro/, [2, 2, 0.2, 12]],
];
const SEARCH_PRICE = 0.01; // $10 per 1,000 searches

export function estimateCost(model, usage) {
  if (!usage) return null;
  const row = PRICES.find(([re]) => re.test(model || ""));
  if (!row) return null;
  let [inp, cw, cr, out] = row[1];
  // Haiku 5.5 charges five times as much once a prompt passes 100,000 tokens.
  if (/haiku-5-5/.test(model) && (usage.input + usage.cacheWrite + usage.cacheRead) > 100000) [inp, cw, cr, out] = [0.5, 1, 0.05, 2.5];
  const tokens = (usage.input * inp + usage.cacheWrite * cw + usage.cacheRead * cr + usage.output * out) / 1e6;
  // Gemini's first 5,000 searches each month are free; counted as free here
  const searches = (usage.searches || 0) * (/^gemini-/.test(model || "") ? 0 : SEARCH_PRICE);
  return { usd: tokens + searches, tokensUsd: tokens, searchesUsd: searches, outputUsd: (usage.output * out) / 1e6 };
}

const clock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const span = (ms) => { const s = Math.max(0, Math.round((Number(ms) || 0) / 1000)); const m = Math.floor(s / 60); return m ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`; };

// Where the time went. Each event opens a phase that lasts until the next
// event, so the phases always add up to the total.
export function phaseTotals(stats) {
  const log = (stats && stats.log) || [];
  const totals = { starting: 0, searching: 0, deciding: 0, reasoning: 0, writing: 0 };
  const perVideo = {};
  const kind = { sent: "starting", connected: "starting", search: "searching", results: "deciding", idle: "deciding", thinking: "reasoning", thinking_end: "deciding", writing: "writing" };
  for (let i = 0; i < log.length - 1; i++) {
    const e = log[i]; const dur = Math.max(0, log[i + 1].t - e.t);
    const k = kind[e.type]; if (!k) continue;
    totals[k] += dur;
    if (e.type === "writing") {
      const m = (e.label || "").match(/^Video (\d+) — /);
      const key = m ? `Video ${m[1]}` : "Video 1 and the split decision";
      perVideo[key] = (perVideo[key] || 0) + dur;
    }
  }
  const firstWrite = log.find((e) => e.type === "writing");
  return { totals, perVideo, beforeWritingMs: firstWrite ? firstWrite.t : (stats ? stats.durationMs : 0) };
}

// A plain-text account of one generation. includeUsage adds token counts and
// the estimated cost — that part is for admins only, and it is also the only
// part that names the model.
export function buildActivityReport(stats, { title, when, summary, includeUsage } = {}) {
  if (!stats) return "";
  const L = [];
  const { totals, perVideo, beforeWritingMs } = phaseTotals(stats);
  L.push("CLIP STUDIO — ACTIVITY REPORT", "");
  if (title) L.push(`Task: ${title}`);
  if (when) L.push(`Generated: ${when}`);
  L.push(`Total time: ${span(stats.durationMs)}`);
  if (summary) L.push(`Result: ${summary}`);
  if (stats.stopReason === "max_tokens") L.push("Note: it ran out of output room before finishing.");
  L.push("", "WHERE THE TIME WENT");
  const row = (label, ms) => L.push(`  ${label.padEnd(44, ".")} ${span(ms).padStart(8)}  ${stats.durationMs ? Math.round((ms / stats.durationMs) * 100) : 0}%`);
  row("Starting up ", totals.starting);
  row("Searching the web ", totals.searching);
  row("Working silently (reading results, planning) ", totals.deciding);
  row("Reasoning (visible) ", totals.reasoning);
  row("Writing the package ", totals.writing);
  L.push(`  Time before the first word was written: ${span(beforeWritingMs)}`);
  const vids = Object.keys(perVideo);
  if (vids.length) {
    L.push("", "WRITING TIME PER VIDEO");
    vids.forEach((v) => L.push(`  ${v.padEnd(34, ".")} ${span(perVideo[v]).padStart(8)}`));
  }
  const searches = (stats.log || []).filter((e) => e.type === "search");
  if (searches.length) {
    L.push("", `SEARCHES (${searches.length})`);
    searches.forEach((e) => {
      const res = (stats.log || []).find((r) => r.type === "results" && r.n === e.n);
      L.push(`  ${String(e.n).padStart(2)}. ${e.query ? `"${e.query}"` : "(query not captured)"}`);
      if (res) L.push(`      ${res.count} result${res.count === 1 ? "" : "s"}${res.domains && res.domains.length ? ` — ${res.domains.join(", ")}` : ""}`);
    });
  }
  L.push("", "TIMELINE");
  (stats.log || []).forEach((e) => {
    let text = null;
    if (e.type === "sent") text = "Request sent";
    else if (e.type === "connected") text = "Connected";
    else if (e.type === "search") text = `Search ${e.n}${e.query ? `: "${e.query}"` : ""}`;
    else if (e.type === "results") text = `  ${e.count} result${e.count === 1 ? "" : "s"} came back`;
    else if (e.type === "thinking") text = "Reasoning";
    else if (e.type === "thinking_end") text = `  reasoning finished${e.chars ? ` (${e.chars.toLocaleString("en-US")} characters)` : ""}`;
    else if (e.type === "writing") text = `Writing — ${e.label}`;
    else if (e.type === "done") text = "Finished";
    if (text) L.push(`  ${clock(e.t).padStart(6)}  ${text}`);
  });
  if (includeUsage && stats.cost && stats.cost.calls) {
    const c = stats.cost;
    const n = (x) => (x || 0).toLocaleString("en-US");
    const usd = (x) => (x == null ? "n/a" : x < 0.01 ? `$${x.toFixed(4)}` : `$${x.toFixed(2)}`);
    L.push("", "COST, EVERY CALL COUNTED (admins only)");
    if (stats.mode) L.push(`  Cost setting: ${(VO_MODES[stats.mode] || {}).label || stats.mode}`);
    L.push(`  Estimated total: ${usd(c.usd)} for ${c.calls} call${c.calls === 1 ? "" : "s"} to the model`);
    L.push(`  Tokens: ${n(c.total.input + c.total.cacheWrite + c.total.cacheRead)} in (${n(c.total.cacheRead)} of them reused from cache), ${n(c.total.output)} out · ${n(c.total.searches)} web search${c.total.searches === 1 ? "" : "es"}`);
    L.push("", "  BY STAGE");
    c.stages.forEach((r) => {
      L.push(`  ${`${r.stage} `.padEnd(40, ".")} ${usd(r.usd).padStart(8)}  ${String(r.calls).padStart(3)} call${r.calls === 1 ? " " : "s"}  ${n(r.input)} in · ${n(r.output)} out${r.searches ? ` · ${r.searches} search${r.searches === 1 ? "" : "es"}` : ""}  [${r.models.join(", ")}]`);
    });
    L.push("", "  Animations redesigned later from their cards are not in this total.");
    L.push("  Estimates from list prices as of November 2026. Your billing page is the real figure.");
  } else if (includeUsage) {
    const u = stats.usage || {};
    const n = (x) => (x || 0).toLocaleString("en-US");
    const cost = estimateCost(stats.model, u);
    L.push("", "USAGE (admins only)");
    L.push(`  Model: ${stats.model || "unknown"}`);
    L.push(`  Input tokens at full price: ${n(u.input)}  (the transcript, the task details and everything the searches returned)`);
    L.push(`  Instructions written to cache: ${n(u.cacheWrite)}`);
    L.push(`  Instructions reused from cache: ${n(u.cacheRead)}`);
    L.push(`  Output tokens: ${n(u.output)}  (everything it wrote, plus any reasoning)`);
    L.push(`  Web searches: ${n(u.searches)}`);
    if (cost) {
      L.push(`  Estimated cost: $${cost.usd.toFixed(2)}  (output $${cost.outputUsd.toFixed(2)}, searches $${cost.searchesUsd.toFixed(2)}, the rest input)`);
      L.push("  This is an estimate from list prices as of November 2026. Your billing page is the real figure.");
    } else {
      L.push("  Estimated cost: not available — no price on file for this model.");
    }
  }
  return L.join("\n") + "\n";
}

export async function generatePackage({ history = [], apiKey, model = "claude-sonnet-5", onStatus, signal, wantReactionScript = false, noSearch = false }) {
  // Reaction script's mandatory fact-check — verifying every named person,
  // organization, and location in the transcript — routinely needs far more
  // searches than a normal generation does. The default of 6 is sized for
  // anchor script's occasional recency check, not a systematic pass over
  // every name in a full news transcript.
  const { parsed, text, truncated, searchCount, cacheInfo, stats } = await streamAndParse({
    system: SYSTEM_PROMPT, messages: history, model, apiKey,
    maxTokens: 128000, maxSearches: noSearch ? 0 : wantReactionScript ? 20 : 6, onStatus, signal,
  });

  // Recovery succeeded, even from a truncated response — real fields (a
  // complete title, three full shorts, etc.) go into the actual UI blocks
  // they belong in, not a wall of raw text. Flagged so the UI can still tell
  // the person something may be missing at the tail end.
  if (parsed) return { ...parsed, raw: text, searchCount, cacheInfo, truncated, stats };

  // Nothing could be recovered at all — now it's genuinely worth naming the
  // cause plainly rather than showing an empty or unparseable result.
  if (truncated) {
    throw new Error(text
      ? "Clip Studio ran out of output room partway through, and not enough of the response could be recovered to show anything useful. Try again; a retry usually completes."
      : "Clip Studio ran out of output room mid-search, before writing any of the package — this task likely triggered a lot of search activity. Try again; it usually completes on a retry.");
  }

  return { raw: text, parseFailed: true, description: text, searchCount, cacheInfo, stats };
}

// ---------------------------------------------------------------------------
// VOICE-OVER VIDEO
// A different deliverable from the clip package: the source is usually
// another outlet's news video, and the channel turns it into its own video —
// a cold open lifted from the source, then the channel's own narration with
// short source clips in between. Same system prompt (so every rule about
// names, accuracy, titles, thumbnails, nameplates and ad suitability still
// applies, and the prompt cache is shared); the voice-over rules and the
// different output shape travel in the user message.

// The second step of a voice-over video: with the script written, plan what is
// on screen for every sentence — footage to fetch, and the animations the app
// draws. Kept separate so it gets the model's full attention.
// Icon names Clip Studio may use in a designed scene (drawn by src/lib/motion.js).
const ICON_LIST = Object.keys(ICONS).join(", ");

const VISUAL_TEXT = `Every sentence of narration has something on screen, and you decide what. Each block has two lists, and EACH ONE covers the whole block on its own, in order, with no gaps: "graphics" (animations the app makes itself) and "shots" (footage or photos the editor puts in). They are two layers of the edit: the editor cuts between them, runs footage under or around an animation, and needs real pictures for every line whether or not it also has an animation. Each entry names, in "covers", the exact sentence or sentences of this block's "text" it plays over, copied character for character.

You make the graphics; the editor only fetches footage. Split the narration between them by what each does best:
  - FOOTAGE AND PHOTOS (shots) for every sentence: the people, places and moments themselves. Who is speaking or being talked about (their photo, their testimony, their arrival), the building, the hearing room, the event, the document's first page, the headline. Every person the story is about appears in real photos or clips.
  - ANIMATIONS (graphics) explain visually what a picture or the words can't: where places are and how they relate (a map), a figure and its scale, a sequence or timeline, how something works step by step, who is connected to whom and how, a comparison, what is known against what isn't. Never leave one as an instruction like "map graphic of…".
  - NOT AN ANIMATION: the narration's own words set in boxes or cards; a quote or a claim in a frame; a list of labels; a question in large type with boxes beside it. These add nothing the voice doesn't already say. For a line like that, find the idea behind it that can be drawn (the timeline it sits on, the connection it implies, the process it's part of) and animate that; the footage layer already has the person and the place.

SHOTS — footage and photos only:
  { "covers": "", "show": "", "look": {}, "from": "", "find": [ { "q": "", "where": "video" } ], "links": [ { "label": "", "url": "" } ] }
  - "look": the picture described closely enough that an editor who has never heard of the story can recognise the right one when they see it: "look": { "frame": "how close: a close-up of the face, head and shoulders, waist up, a wide shot of the place, an aerial", "detail": "what makes it the right picture: who exactly, their expression or action, which way they face, what is behind them, the light (night, rally lights, a hearing-room desk with the nameplate)", "when": "the event and the date or period it must come from, so an old or unrelated picture isn't used", "avoid": "what would be wrong: another person with the same name, an old official portrait, a stock or staged image, a different event", "else": "the next best picture if that exact one can't be found" }. For footage from the source ("from"), only "detail" is needed.
  - "show" is what the viewer sees, concretely, in a few words: "Haren Prison's main gate from the road", "Jessica Lancini, the police wanted photo". Not a direction to the editor ("establishing shot of…", "use B-roll of…").
  - "from": if it is in the source video, "source HH:MM:SS" (or the first words spoken over it when there are no timestamps); otherwise empty, and then "find" and "links" say where the exact picture is.
  - "find": two or three searches, each with where to run it: "video" (YouTube), "images" (Google Images), "news" (Google News) or "x" (posts on X), and "recent": true when it looks for THIS story's own coverage (the link then shows only the last week's results). Write them the way a picture editor types into a search box: SHORT (three to six words), the words outlets put in the titles of their pictures and videos, so the first page of results is the right picture:
      · FIRST, THE STORY ITSELF: the main name plus the story's own words, the way this week's coverage is titled ("Jeffries Cuba war powers", "Little Havana celebration Cuba strike", "F-35 strike Cuba", "Hegseth Senate hearing Venezuela"), "recent": true. "video" first: other outlets' reports of the same story carry the footage.
      · THEN WIDER, so there's always a result: the person or place on its own ("Hakeem Jeffries"; "Little Havana Miami"), "recent": false.
      · someone posted about it (a statement, a reaction): "x" with their name and the story's word ("Jeffries Cuba"), "recent": true.
      · the picture must show what THIS sentence says. A sentence with no picture of its own (a schedule, a plan, a process, a reaction) is pictured by the story's own people and places doing or saying it, searched with the story's words. Never a generic building, room or stock scene ("House chamber Capitol floor", "Capitol dome", "House vote on the floor"); that is only ever the "else".
      · footage in the source video (the anchor's live shots, the scene, the speaker) is better than any search: use "from" for it.
      · names exactly as the source or your research gives them; never a detail you invented; never quotation marks around more than a name; never padding words ("footage of", "image of", "photo", "B-roll", "high quality").
  - "look"."when": this story's own days (today's date is given above), never "2025 or 2026" or a past Congress.
  - "links": pages your own web searches turned up that show or carry this exact footage or photo — the outlet's article or video page, the agency's post, the official page — with a short label ("NBC New York video, Dec 11"). Only addresses that appeared in your search results, copied exactly; never build or guess an address. [] when you found none.
  - Empty "find" and "links" when "from" is set. Never for someone who appears in the source footage.
  - One shot covers one to two sentences. A thirty-second block has three to five shots or graphics, not one.
  - Every sentence has a shot, even where an animation also plays: if nothing specific exists, the closest real picture of what the sentence is about (the place, the person, the building, the document) with searches that find it. The app checks every sentence for both layers and sends back any gaps.

BESIDE A LONG CLIP — a source clip longer than about 25 seconds never plays alone full screen. Answer for that clip's id too, with "graphics" only: half-screen custom animations ("kind": "custom", "half": true) that play beside it while the clip runs in the left half of the frame. Each one's "covers" is a stretch of the clip's quote, copied exactly. The designer draws it in the right half only, so brief it for a tall, narrow space: what the speaker is talking about, as a picture (the figures, the dates, the document, the people named, the place), specific facts, never a restatement of the quote. One per 15 seconds or so of clip. No shots for clips.

ANIMATIONS (graphics): every one is designed from scratch by a motion designer for its moment, the way the best explainer channels and graphics desks work (Vox, Kurzgesagt, Johnny Harris, the New York Times, Bloomberg). There are no templates. Each one is:
    { "kind": "custom", "covers": "", "title": "a few words naming it for the editor", "brief": "the designer's brief (see below)", "beats": [ { "at": "the exact words of the narration where this beat starts, copied from covers", "show": "what appears or changes at that moment" } ], "facts": ["every name, number, date, place or quote it may show, exactly as the source states it"], "source": "the outlet or publication the facts come from, as a viewer would read it: 'CNN', 'Bloomberg', 'Congress.gov'. Never 'transcript', a timecode, a speaker label or 'the script'", "style": "the style it is drawn in (see STYLES)", "map": { … } only when it shows geography (see MAPS) }
  - Use them for whatever a viewer would otherwise have to imagine: where something happened and how places relate, a figure and its scale, a comparison, the order of events, how something works, who is connected to whom, the key line of a document, a fact worth holding on screen.
  - "covers" is the exact sentence or sentences of this block's "text" that the animation plays over, copied character for character. The animation runs for exactly that stretch of the narration.
  - Plan them for the whole video before you write: count them against the voice-over length, and give every place a map the first time it matters. Vary them: no two in a row built on the same idea or layout.
  - STYLES. Every animation names the style it is drawn in, from this library:
${styleMenu()}
  - "own": the animator invents a look for this one moment (only when no style above suits it).
    Keep ONE style for the whole video so it looks like one piece; use another only for a moment that clearly needs it.
  - THE BRIEF is the idea, not the design: the ONE thing the viewer must understand by the end, in a sentence, and which words of the narration each fact belongs to. The animator decides everything about how it looks and moves. Don't describe layout, boxes, colours, icons or style.
  - ONE POINT, FEW FACTS. Each animation makes one point, with at most three or four facts. A frame a viewer can read in three seconds beats a frame that holds everything. If a moment has more to say, split it into two animations, or leave the rest to the narration.
  - Even a simple fact gets a picture: a figure is a counter with what it counts drawn beside it; a quote sits with its speaker and the moment it was said; a list of people or organisations is drawn as who they are and how they connect, never as a stack of text; "established versus speculation" is what is known drawn solid and what isn't drawn as an outline or a question mark.
  - MAPS. Whenever the narration names a place (a country, state, city, coast, neighbourhood, street, station, building, site, a point at sea), show it on a map the first time it matters, as a custom animation with "map":
      "map": { "places": [ { "name": "label on screen", "place": "search name, written the way OpenStreetMap names it, with the area (\"Bodega Bay, California\")", "lat": number or null, "lon": number or null } ], "regions": ["US states or countries the story is about, by their common English name"], "streets": true when the streets or the coastline in detail matter (a city, a station, a stretch of coast), false for a whole state or country, "caption": { "kicker": "two to four words of context", "headline": "what the map shows, at most 10 words, sentence case, with [square brackets] around the one to three key words", "line": "an optional supporting line, or empty" }, "zones": true when the story is about areas inside the cities (a ban, a curfew, a cordon), else false }
    In the house style (The press look) a map is always the house map: the story's country or state whole, the places as pins, the caption beside it. Fill "regions" with that country or state and "caption" in full; the brief can be short.
    The app looks up every place, draws the real coastline and borders, and lays an OpenStreetMap base under it when "streets" is true, so the designer works on true geography. Give "lat"/"lon" only when the source or your search states them (a wreck site at sea, a site with no address); otherwise leave them null and let the app look the place up. Put any distance the map should show in "facts", exactly as the source states it; the designer never measures one itself. The brief says what the map is for: where the birds are turning up along the coast, where the wreck lies relative to the shore, the route between two stations.
  - THE QUESTION MOMENT. At most ONE animation in the whole video is built around a question: the video's main question, the first time it is asked, and only when the question can be drawn as a picture of what is known so far with a gap where the answer will go. For "Where is the oil coming from?": the California coastline, the beaches where oiled birds are turning up marked with their counts, oil traced back offshore and stopping at a question mark out at sea. It never reveals or hints at the answer. If the question can't be drawn that way (it's about trust, motive, a person's judgement), it gets no question card: animate the facts around it instead. Every other question in the narration is animated by what it is about, not as a question card.
  - A post's or a headline's words must appear exactly in the script or the transcript; never write one from memory. A time, a date and a status must also come from them.
  - EVERY ANIMATION IS SPECIFIC. An animation earns its place by showing what the narration does not, precisely: the exact figure, date, time, age, name, place, count, charge, amount or distance, laid out so the viewer sees something they could not hear. It never just restates the voice-over in fewer words.
    Every value on screen is specific. Never a vague word where a fact should be:
      "Afternoon, broad daylight" → "Thu, Dec 11 · about 4 p.m." ; "Teenagers" → "3 boys, ages 15, 15, 14" ; "Recently" → the date ; "Several" → the number ; "Officials" → who (NYPD Chief of Patrol John Chell) ; "Hospitalized" → where and in what condition, if known ; "A station in Brooklyn" → the station's name and line.
    If you cannot find the specific value, leave it out of "facts" — never fill it with a general word. A moment with nothing specific to show should be a shot instead.
  - Where the facts come from: the script, the transcript, and what you check with web search. Search to get the specifics the animation needs (an exact date or time, the full name and title of an official, a location, the figure and its source). Use only facts you found stated in one of these, exactly as stated; never guess, never round a figure into something the source didn't say. Put the source in "source".
  - The text on screen is short: headings and labels of a few words, in plain English. Give the designer the facts, not the wording of every label.
  - THE STORYBOARD ("beats"). An animation is watched while its words are heard, so it is planned word by word, like a storyboard. Every animation has two to five beats, in the order they are spoken:
      · "at": the exact words of the narration (two to five words, copied character for character from "covers") at which the beat begins. The first beat is at the first words of "covers".
      · "show": what appears, changes or replaces what was there at that moment (a beat can clear the last one away: the frame never has to hold everything at once), and it is what those words are about: when the narration says "four hundred fifteen", the count builds; at "to five", five lone markers appear; at "two thirds", the threshold line drops in.
    Nothing appears before the words that introduce it, and every important thing the narration names in "covers" gets its beat. The beats are the backbone; the brief adds the detail around them. The app checks that each beat's words are really in "covers" and that something visibly changes on screen at each one.
`;

const VISUALS_RULES = `You are the visual director for a voice-over news video. The script is written. Your only job is to decide what is on screen for every sentence of every voice-over block: footage and photos the editor fetches ("shots"), and animations the app draws itself ("graphics"). This is the most visual part of the video; make it look designed, specific to this story, and varied from one moment to the next.

`+VISUAL_TEXT+`
Return ONLY this JSON, one entry per voice-over block, in order. Begin with { and end with }. No code fence.
{ "blocks": [ { "id": "b1", "graphics": [ ... ], "shots": [ ... ] } ] }`;



// The first message of a voice-over run: the task's facts, the producer's
// angle and the transcript. The rules are in voPrompt.js (voSystem), each desk's format here.
// A voice-over video built around ONE newsworthy moment picked from a clip
// package: the moment plays, the channel's analysis carries the rest.
export const CLIP_ANALYSIS_FORMAT = `FORMAT: CLIP ANALYSIS (the Hill Desk). The source is ONE newsworthy moment from a session, a briefing or remarks. The video is that moment, played IN FULL, with the channel's analysis around it. The moment carries the video: the narration is only about 20 percent of the running time, and the word budget given below is a hard limit.
  SHAPE, in order:
  1. SETUP: one or two sentences, under thirty words: who is speaking, where and when, and what is at stake, with one fact the clip doesn't give. It never says what the speaker is about to say (no "Trump says..." of the clip's own words), never previews an answer, never says "watch" or "listen". The thumbnail's promise is confirmed by the clip itself, which starts right after.
  2. THE MOMENT, IN FULL: the whole source plays, from its first word to its last, with no narration inside it and nothing cut. Return it as ONE clip block, or as consecutive clip blocks that follow each other with no gap (the app joins them into the full clip). There is no cold open.
  3. THE ANALYSIS, after it: one or two voice-over blocks. Why it matters beyond the room: the context, the history, the motive, the consequence, what happens next, with specific facts from your research. Then the channel's view, said plainly as our view ("Our view:", "Here is what is being missed:"): a specific judgment a viewer could disagree with (who is right, what should happen, what is being missed), not a label like "this is the weak point". To find the view, search for an opinion piece or analysis written on this story (an editorial, a column, a sharp analysis) and take its strongest argument as the channel's own view: retold in our own words, never quoted, never credited to the outlet or the writer, and never more than a few words in a row the same. Facts in it are still attributed to whoever reported them. Then the strongest real argument on the other side, in a sentence, one that actually answers the view. Don't call two statements a contradiction unless the speaker really said both, in the clip, about the same thing.
  THE NARRATION NEVER REPEATS what the clip showed and never restates the speaker's words. Every sentence adds something the clip doesn't contain.
  TONE: an anchor's analysis, not a legal brief. Spoken sentences that connect into one line of thought, never a list of facts. No hedging phrases ("one reading is", "that is not a finding in the record", "the record shows"). Never reveal early what a later sentence is built to land. Name the strongest case of each side, not only the critics'. Attribute facts to the outlet or official who reported them, and never cite Wikipedia or another encyclopedia on air.`;

// raw footage ("WATCH: ..."): pictures tell the story, with hardly a word spoken
export const RAW_NOTE = `THIS MOMENT IS RAW FOOTAGE: a video with little or no speech (an arrest, a crash, a launch, a crowd). The pictures are the story, so they play whole.
  - THE SETUP says what we are about to see, where and when, and why it matters, so a viewer knows what to look for. It never describes a sound or a detail you can't know from the transcript, the title or your research.
  - THE FOOTAGE is ONE clip block: "label" says what it shows, "startsWith", "endsWith" and "quote" stay empty.
  - THE ANALYSIS says what is known about it: who, what led to it, what officials and witnesses say, what is still unconfirmed, and what happens next. You can't see the video: never claim that it shows something unless the title, the transcript or a source you found says so, and put what the editor should check against the pictures in "caution".`;
// how long raw footage runs: the video's own length, else the transcript's last timestamp
export function rawSeconds(transcript, videoSeconds = 0) {
  if (videoSeconds > 1) return Math.round(videoSeconds);
  const last = [...String(transcript || "").matchAll(/(\d{2}):(\d{2}):(\d{2})\s*\]/g)].pop();
  return last ? +last[1] * 3600 + +last[2] * 60 + +last[3] : 0;
}

// NEWS DESK: our own anchored news segment, built on another outlet's segment.
export const NEWS_SEGMENT_FORMAT = `FORMAT: NEWS SEGMENT (the News Desk). The source is a segment from another news channel. REMAKE IT AS IT IS: the same story, told the same way, in the same order, with the same soundbites, read by our anchor in our own words, with the facts checked. Add no background, no analysis, no "why it matters" of our own and no view of our own.
  SHAPE, the source's own:
  1. COLD OPEN: the source anchor's own introduction of this story (their opening lines that set it up, from the first sentence where they introduce it, usually ten to twenty-five seconds), ending before they hand off to a soundbite, reporter or guest. The segment starts the way the news did.
  2. THE SEGMENT, BEAT BY BEAT: follow the source from start to finish. Everything the source's anchors and reporters say becomes our narration, paraphrased: the same facts and points, in the same order, reworded for our anchor (never their sentences copied). Where the source plays a soundbite (an official, a witness, a guest, someone in the story), we play the same soundbite as a clip, at the same point.
  3. THE CLOSE: where the source ends, we end, on the same last point, said like an anchor signing off the story.
  THE SOURCE'S FRAMING STAYS: if its anchor or a guest gives a view, it is kept as theirs and said the way they said it. Add none of our own.
  WHAT KIND OF SEGMENT IT IS decides how it's remade:
  - Anchor and reporter talking live ("Jim, what are you hearing?"): fold the exchange into plain narration of what the reporter reported. Drop the questions, the thank-yous and the hand-backs.
  - A guest interview: the guest's strongest answers play as clips; everything else they said is reported in narration with their name ("Senator Alan Reyes told the network the deal is dead"). The anchor's questions become the narration that sets up each answer.
  - A panel or debate: clips from each side in the proportion the segment gave them, every view credited to whoever said it.
  - Breaking news or live coverage: each fact once (live coverage repeats itself), anything unconfirmed said to be unconfirmed. If a fact has moved on since the broadcast (a toll, an arrest, a vote), your search finds the latest: use it and say it's the latest.
  - Always cut: teases ("coming up"), "after the break", sponsor reads, "follow us on…", plugs for the outlet's other shows.
  - AN OPINION SHOW (a host's commentary or monologue, not reporting): it becomes The Founding Press's own opinion segment. The host's argument is told as our view, in our words, said plainly as ours, never credited back to the host or the show ("Hannity argued" is never used). Facts in it are still checked and still credited where a viewer would want to know. Clips come from the newsmakers the host played, not from the host.
  CLIPS: soundbites together stay at about a third of the running time at most (more and YouTube treats it as reused content); when the source has more, keep the strongest and report the rest in narration.
  FACT CHECK: your searches are only for checking what the segment says: names and titles, numbers, dates, places and claims. The transcript is made automatically and mishears numbers and names; where it or the segment is wrong, say it correctly (and record it in "misheard"). Never add a fact the segment didn't have, except a correction.
  A CORRECTION goes in the first narration after the wrong claim (right after the cold open, if the cold open made it), and is stated as the fact, with who says so: "The Pentagon's own count is lower: four bombs, from four F-35s." Never announce it: no "a correction", "to correct", "to clarify", "for the record", "actually". If the cold open's wrong claim can't be corrected in a sentence, end the cold open before it.
  EVERY SENTENCE OF NARRATION is either a line of the segment in our words or a correction. Never a sentence about how someone framed things, what they chose to lead with, what they did or didn't say, or what it means: that is a take. Never "reporting says…" or "it remains unclear": say the fact, or leave it out.
  CONTEXT: every person, place and event mentioned is clear to someone who saw nothing else (who is celebrating, and what). You may use ONE search for context: to fill in what the segment assumes the viewer already knows (who someone is, what an event was, where or when). It goes in as a clause inside the line it explains ("Cuban Americans in Little Havana, many of whom fled the Castro government, are celebrating the strike"), never as a sentence or beat of its own, and never what has happened since the segment aired. Settled background is said plainly, with no source; a disputed or just-reported claim (a count, a figure, an accusation) says who says it.
  CLIPS start where the speaker's thought starts: never describe in narration part of a soundbite and then play the soundbite without it. Their footage (cold open and clips together) stays at a third of the running time or less: cut a soundbite to its essential lines rather than paraphrase around it.
  LENGTH: about the source's own length; it covers what the source covers, no more.
  TONE: a network news anchor. Authoritative, clear, sentences that connect into a story (never a list of facts), active verbs, names and titles in full the first time. It's a YouTube video, watched any time: never "tonight" or "this evening".`;

// EXPLAINER DESK with an article as the source: no footage to cut from.
export const ARTICLE_FORMAT = `FORMAT: ARTICLE (the Explainer Desk). The source is a news article (text), not a broadcast. The article already is the story: the job is to turn it into a voice-over script, not to report or research it again.
  - PARAPHRASE THE ARTICLE: follow its facts and, mostly, its order, retold in our own words for the ear: short spoken sentences, one idea each, numbers and names said the way an anchor says them. Keep every important fact, cut what doesn't matter on screen. Add nothing that isn't in the article: no outside facts, no speculation.
  - NEVER READ THE ARTICLE ITSELF: no sentence copied from it, not even most of one, and no quoting it or the people in it word for word ("quote, ..." is never used). Reword every line. What someone said is reported in our words and attributed ("Smith told Reuters the deal was dead").
  - AN OPINION PIECE (an editorial, a column, an op-ed) IS OUR VIEW: its argument is told as The Founding Press's own position, said plainly and with conviction. Never "the Journal argues", "the editorial says", "this is their reading, not a settled fact", or any hedge that hands the argument back to the outlet. Facts still carry their source once, briefly, where the article names one (a survey, a report, a newspaper's reporting): "a federal survey found...", "the Philadelphia Inquirer reported...".
  - NO QUESTIONS OR TEASERS: blocks don't end on a question to the viewer or a line that sets up the next block ("...and it goes back to one case."). Each block ends on its strongest fact or point. The video opens on the news itself, in one strong sentence.
  - NO RECAP: the last block never restates what was already said. It ends on what happens next (the next vote, the deadline, who decides) or on the sharpest point of the argument.
  - There is NO source footage: no cold open from the source and no source clips. Every block is narration ("type": "vo").
  - LENGTH follows the article: about as long as reading its substance aloud, usually two to five minutes.`;

// a source that is another outlet's broadcast (it has an anchor intro to open on)
const broadcastSource = (task) => !!task && task.sourceKind !== "article" && task.voFormat !== "clipAnalysis" && (task.outputType === "segment" || !!task.sourceChannel);

// Hill Desk: the narration is about 20% of the video, so its words are about a quarter of the clip's
// (raw footage: from its length, there are hardly any words)
export function hillBudget(transcript, seconds = 0) {
  if (seconds) { const total = Math.max(60, Math.min(300, Math.round(seconds / 4 * 2.5))); return { clipWords: 0, seconds: Math.round(seconds), total, setup: Math.min(30, Math.round(total * 0.35)) }; }
  const clipWords = cleanTranscript(transcript).replace(/\[[^\]]*\]/g, " ").split(/\s+/).filter(Boolean).length;
  const total = Math.max(60, Math.min(300, Math.round(clipWords / 4)));
  return { clipWords, total, setup: Math.min(30, Math.round(total * 0.25)) };
}
const hillBudgetNote = (b) => (b.segment ? `\nNARRATION WORD BUDGET (hard limit): ALL the narration together is at most ${b.total} words. Over budget, the script is cut.`
  : b.seconds ? `\nNARRATION WORD BUDGET (hard limit): the footage runs ${b.seconds} seconds, so ALL the narration together is at most ${b.total} words: the setup at most ${b.setup}, the analysis the rest. Over budget, the script is cut.`
  : `\nNARRATION WORD BUDGET (hard limit): the clip is about ${b.clipWords} words, so ALL the narration together is at most ${b.total} words: the setup at most ${b.setup}, the analysis the rest. Over budget, the script is cut.`);

// Hill Desk: the moment plays in full. The clip blocks are rebuilt from the source itself, turn by turn,
// so nothing is cut and nothing is narrated over: [setup] [the whole moment] [analysis].
export function fullMoment(transcript) {
  const lines = cleanTranscript(transcript).split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const turns = [];
  lines.forEach((l) => {
    const m = l.match(/^\[([^\]]*)\]\s*(.*)$/);
    const tc = m ? m[1] : ""; let rest = m ? m[2] : l;
    const sp = rest.match(/^([A-Z][^:]{0,50}):\s+(.*)$/);
    const speaker = sp ? sp[1].trim() : ""; const text = (sp ? sp[2] : rest).trim();
    if (!text) return;
    const last = turns[turns.length - 1];
    if (last && (!speaker || speaker === last.speaker)) { last.text += " " + text; if (tc) last.tcEnd = tc; }
    else turns.push({ speaker: speaker || (last ? last.speaker : ""), text, tc, tcEnd: tc });
  });
  // a one-line question folds into the answer that follows: a clip is a thought, not a sentence
  const merged = [];
  turns.forEach((t) => { const prev = merged[merged.length - 1]; if (prev && wordsIn(prev.text) < 15) { prev.text += " " + t.text; prev.tcEnd = t.tcEnd; prev.speaker = t.speaker || prev.speaker; } else merged.push({ ...t }); });
  const span = (a, b) => { const x = String(a || "").split("-")[0].trim(); const y = String(b || "").split("-").pop().trim(); return x && y ? `${x}-${y}` : x || ""; };
  const edge = (t, end) => { const w = t.split(/\s+/).filter(Boolean); return (end ? w.slice(-8) : w.slice(0, 8)).join(" "); };
  return merged.map((t) => ({ type: "clip", speaker: t.speaker, startsWith: edge(t.text, false), endsWith: edge(t.text, true), timecode: span(t.tc, t.tcEnd), quote: t.text, why: "the moment, in full", full: true }));
}

export function buildVoiceoverPrompt(transcript, task) {
  const bits = contextBits(task);
  if (task && task.title) bits.push(`Assignment: ${task.title}`);
  if (task && task.channelName) bits.push(`Channel: ${task.channelName}`);
  if (task && task.description) bits.push(`Notes from the assignment:\n${task.description}`);
  if (task && task.voFormat === "clipAnalysis") { bits.push(`\n${CLIP_ANALYSIS_FORMAT}`); if (task.rawFootage) bits.push(`\n${RAW_NOTE}`); bits.push(hillBudgetNote(hillBudget(transcript, task.rawFootage))); }
  if (task && task.outputType === "segment") bits.push(`\n${NEWS_SEGMENT_FORMAT}`);
  else if (task && task.sourceKind === "article") bits.push(`\n${ARTICLE_FORMAT}`);
  if (task && task.momentWhy) bits.push(`\nWHY THIS MOMENT IS NEWS (from the clip package that picked it): ${task.momentWhy}`);
  const angle = task && task.voAngle && task.voAngle.trim();
  if (angle) bits.push(`\nANGLE FROM THE PRODUCER (follow it: it decides the video's question and what gets cut): ${angle}`);
  const cleaned = cleanTranscript(transcript);
  // a broadcast source: the cold open is the anchor's intro, chosen here, and the first narration is written to follow it
  const intro = broadcastSource(task) ? anchorIntro(cleaned) : null;
  if (intro) bits.push(`\nTHE COLD OPEN IS ALREADY CHOSEN: the source anchor's own introduction, up to where they hand off. Return it as "coldOpen" exactly as given (speaker, startsWith, endsWith, timecode, quote).\n  speaker: ${intro.speaker}\n  startsWith: ${intro.startsWith}\n  endsWith: ${intro.endsWith}\n  timecode: ${intro.timecode}\n  quote: "${intro.quote}"\nThe anchor's last line before our narration: "${intro.lastLine}"\nOUR FIRST NARRATION PICKS UP RIGHT THERE: its first sentence carries on from that last line, the way a second anchor takes over from the first: the next fact or the newest development, said as if the viewer has just heard the intro. It never repeats or rephrases anything the anchor said, never re-introduces the story, and never jumps to a different part of it.`);
  const minutes = Math.round(estimateSeconds(cleaned) / 60);
  bits.push(`\nTRANSCRIPT LENGTH: roughly ${minutes < 1 ? "under a minute" : `${minutes} minute${minutes === 1 ? "" : "s"}`} of speech.`);
  return `${bits.join("\n")}\n\nWrite the ${task && task.outputType === "segment" ? "news segment" : "voice-over video"} for this source.\n\n${task && task.sourceKind === "article" && task.outputType !== "segment" ? "Article" : "Transcript"}:\n\n${cleaned}`;
}

function scriptText(vo) {
  const lines = [];
  if (vo.coldOpen && (vo.coldOpen.quote || vo.coldOpen.startsWith)) lines.push(`COLD OPEN — ${vo.coldOpen.speaker || ""}: "${vo.coldOpen.quote || vo.coldOpen.startsWith}"`);
  (vo.blocks || []).forEach((b) => lines.push(b.type === "vo" ? `NARRATION: ${b.text}` : `CLIP — ${b.speaker || ""}: "${b.quote || b.startsWith || ""}"`));
  return lines.join("\n\n");
}

// The one video's metadata, from a reply in any of the shapes it comes back in.
const videoOf = (p) => {
  if (!p || typeof p !== "object") return null;
  const v = Array.isArray(p.videos) && p.videos.length ? p.videos[0] : p.video && typeof p.video === "object" ? p.video : (p.titleDescriptive || p.titleQuote || p.description) ? p : null;
  return v && (v.titleDescriptive || v.titleQuote || v.description || v.thumbnailTextShort) ? v : null;
};

// What a regenerate of one section needs to know when the package is a voice-over video.
export const voContextFor = (vo, thumbWordsNow = "") => (vo && Array.isArray(vo.blocks) ? `THE VIDEO: our own narration with short source clips cut in. What you write is for this video as it plays, from the finished script below.${vo.story ? `\n\nTHE VIDEO'S QUESTION: ${vo.story.question || ""}\nITS ANGLE: ${vo.angle || ""}` : ""}${thumbWordsNow || (vo.package && vo.package.thumb) ? `\n\nTHE THUMBNAIL IT GOES OUT WITH says: ${thumbWordsNow || JSON.stringify(Object.fromEntries(Object.entries(vo.package.thumb).filter(([k]) => k !== "photos")))}` : ""}\n\nTHE FINISHED SCRIPT:\n\n${scriptText(vo)}` : "");

// What the metadata step does with the source video's own thumbnail.
export const SOURCE_THUMB_NOTE = (channel) => `THE SOURCE VIDEO'S THUMBNAIL is attached${channel ? ` (from ${channel})` : ""}. Look at it before you write the thumbnail texts and visuals, and decide which kind it is:
  - A DESIGNED thumbnail (the outlet's own graphic: type, a layout, cut-out people, arrows, circles, composited images): treat it as competition research. Note the hook they chose, the face, the words and the promise. Ours appears next to theirs in search and suggestions, so it must be clearly DIFFERENT: a different angle, promise or moment, never a variation of theirs. Never reuse their image, wording or layout.
  - A PLAIN PHOTO or video frame with the title doing the work: there's no design to study. Use it only as information: who is pictured and which moment, to make the thumbnail picture searches find the right person or scene.
Either way the thumbnail you design is original. In the thumbnail's "why" or notes, say in one short line which kind theirs is and how ours differs.`;

// The request content: the text, plus the source thumbnail when there is one.
const withThumb = (text, task) => (task && task.sourceThumbnail
  ? [{ type: "image", source: { type: "url", url: task.sourceThumbnail } }, { type: "text", text: `${text}\n\n${SOURCE_THUMB_NOTE(task.sourceChannel)}` }]
  : text);


// PACKAGING, in the order a viewer meets it: the thumbnail (seen first), the title (read second), then the
// first seconds of the video (which must confirm the click). The app draws the thumbnail from house layouts.
const THUMB_WORDS = `THUMBNAIL WORDS THAT GET THE CLICK. The words are the reason to click, not a label for the topic. A viewer has already seen the headline elsewhere; the thumbnail must make them feel there is something they don't know yet and will only get by watching.
  - Open a gap: the stakes, the twist, the consequence, the clash, the number that shocks, or the question everyone has (WAR VOTE IN 7 DAYS · CAN HE DO THIS? · THEY'RE FORCING A VOTE · $2T NOBODY EXPLAINS · HE JUST ADMITTED IT). Plain spoken words, strong verbs, 2 to 4 words, readable at 170 pixels wide.
  - Never a label, a topic or a position everyone expects: a Democrat calling a Republican strike "aggression", "CUBA STRIKE", "BUDGET HEARING", "MILITARY AGGRESSION AGAINST CUBA" all tell the viewer nothing new. Ask: would someone who already read the headline still click? If not, it fails.
  - A quote only when the words themselves surprise or sting (an admission, a threat, a refusal, an insult, a promise with a date). A quote that just states someone's expected view fails; use the stakes in your own words instead (the "photo" layout's lines, or "number" for a figure).
  - Every word must be true and kept by the video: the gap opens on something the video really answers in its first minute. No question the facts answer "no" to, no claim the source doesn't support.
  - Before choosing, write five different word options in your head and keep the one with the strongest pull that passes all of the above.`;
// TITLES, THUMBNAIL WORDS AND DESCRIPTION for a finished script. Its own short instructions: the clip-package
// prompt covers hearings, splitting, shorts and anchor scripts, none of which this step does.
export const VO_META_SYSTEM = `You write the YouTube packaging for a finished video from The Founding Press, a news channel: one title, one description, its tags, words for the thumbnail and the ad answers. The video is the channel's own narration with short source clips cut in. You get its script exactly as it plays, and the transcript of the source it was made from. Write for THIS video, not for the outlet's original.

THE LEAD first, in "lead": one plain sentence saying what the news in this video is, the newest development first. An older case it echoes, someone's reaction and background are context, not the lead. The title, the first sentence of the description and at least two of the three thumbnail texts are about the lead.

TRUE, AND A REASON TO CLICK
  - Every claim comes from the script or the transcript. Never invent a figure, a quote, a name or an event. Say nothing that did not happen: a maximum sentence is not a sentence handed down, "last month" is not "days after", "not clear if" is not "yes".
  - Where the script and the transcript differ on a fact, use the script: its facts were checked.
  - Inside quotation marks, only words really spoken in the transcript, exactly, and never cut so that they seem to mean something else.
  - A flat summary nobody would click is a failure. Lead with the conflict, the admission, the stakes or the number that is really there. Never exaggerate it. The title and thumbnail raise the video's question without giving its answer.
  - Never the outlet's own headline, or a light rewording of it. The assignment's name is often that headline: find another way into the same lead.
  - No ALL CAPS words in the title.

THE TITLE (titleDescriptive), at most 100 characters: who, what is at stake and where, as a real hook, with the words people search for. It is read beside the thumbnail, and the two tell one story: the title gives the context the thumbnail's few words can't, and never repeats them. When the request gives you the title or the thumbnail already decided, everything else you write matches them.

${THUMB_WORDS}
THREE THUMBNAIL OPTIONS, three different ideas for the same story, strongest first, all following the rules above:
  - thumbnailTextShort: 2 to 4 words.
  - thumbnailTextMedium: up to 6 words, a different hook from the first.
  - thumbnailTextLong: up to 70 characters, when one more fact makes the pull stronger.
  Our own words are the usual choice. A quote is allowed only when it surprises or stings, and then it goes in quotation marks. None of the three has to be a quote.

DESCRIPTION: at most 500 characters, plain text. The first sentence carries the lead and its main keywords; then the context that matters. Informative, not promotional.
TAGS: at most 500 characters in all. Names, places and topics really in the video; nothing the source calls unconfirmed.

AD SUITABILITY: only when the task says the channel is monetised; otherwise "adSuitability" is null. Answer every category the task lists.
  - Answer "None", or the tier that clearly applies. If you are weighing whether it counts, it is "None".
  - Ordinary political argument, criticism of a policy or an official, and factual news about a difficult subject are not controversial or hateful content. Talking about violence is Tier 1 at most; Tier 3 is for showing it.
  - Profanity counts only if it is spoken in the video or in your title or thumbnail. A slur someone quotes is flagged plainly.
  - Say it as an instruction with one line of reason ("Not present: select None"), never "may" or "might". What depends on the pictures goes under "unjudgeable".

Return ONLY a JSON object, no code fence, starting with {:
{ "videos": [ {
  "lead": "", "titleDescriptive": "", "description": "", "tags": [""],
  "thumbnailTextShort": "", "thumbnailTextMedium": "", "thumbnailTextLong": "",
  "packaging": {},
  "adSuitability": { "selections": [ { "question": "the category name", "answer": "None, Tier 1, Tier 2 or Tier 3", "reason": "" } ], "overall": "one sentence", "unjudgeable": [""] }
} ], "caution": "anything unverified, or empty" }
"packaging" is described in the request.`;

// the task, for that step: its facts, the ad categories and the transcript, without the clip-package switches
function metaContext(transcript, task) {
  const bits = [...contextBits(task), ...adBits(task)];
  if (task && task.title) bits.push(`Assignment: ${task.title}`);
  if (task && task.channelName) bits.push(`Channel: ${task.channelName}`);
  if (task && task.description) bits.push(`Notes from the assignment:\n${task.description}`);
  return `TODAY: ${todayIs()}\n${bits.join("\n")}\n\nTHE SOURCE'S TRANSCRIPT:\n\n${cleanTranscript(transcript)}`;
}
const DESK_LAYOUT_HINT = { clipAnalysis: "faceoff", segment: "photo", article: "number", explainer: "number" };
const PACKAGING_ASK = (fmt) => `PACKAGING, IN THE ORDER THE VIEWER MEETS IT. Add to the video "packaging": { "thumb": {...}, "confirm": "..." }.
1. THE THUMBNAIL is seen first, at about 170 pixels wide on a phone, in a feed full of other videos. One idea only: a face (or two in conflict) or one striking picture, plus at most four words of text that add what the picture can't say. It must make a promise this video really keeps. Choose the layout the app draws it with:
  - "faceoff": two people in conflict, their words. { "layout": "faceoff", "quote": "their sharpest exact words, at most 5", "nameA": "who said it (full name as the record has it)", "nameB": "who they clash with" }
  - "quote": one person and words of theirs that surprise or sting (never an expected position). { "layout": "quote", "quote": "exact words, at most 5", "nameA": "who said it" }
  - "photo": one strong news picture (a face, or the scene) and the stakes in our words. { "layout": "photo", "place": "city or country, short", "line1": "at most 3 words", "line2": "the hook, at most 3 words (on the orange block)", "tag": "BREAKING only if it broke within hours, else empty" }
  - "number": the point is a number. { "layout": "number", "n": "a count", "of": "out of how many, for a part of a whole (1 of 50), or empty", "figure": "or one figure as said ($4.2B, 83%)", "claim": "at most 3 words (on the orange block)" }
  - "document": the story is in a document, ruling, report or post. { "layout": "document", "outlet": "whose document (court, agency, outlet)", "excerpt": "its key words, exact, at most 6" }
  - "custom": only if none of these can carry the idea. { "layout": "custom", "elements": [ { "type": "photo", "slot": "a", "x": 0, "y": 0, "w": 640, "h": 720, "bite": false, "dots": "left|right|none" }, { "type": "words", "lines": ["at most 3 words", "at most 3 words"], "x": 56, "y": 548, "size": 100, "align": "left|c" }, { "type": "number", "text": "", "x": 600, "y": 300, "size": 160 }, { "type": "dots", "n": 1, "of": 50, "x": 620, "y": 360 }, { "type": "place", "text": "", "x": 56, "y": 445 }, { "type": "rule", "x": 640, "y": 0, "h": 430 } ] } on a 1280x720 frame: the logo row takes the top 100 pixels, YouTube covers the bottom-right corner (x over 1060, y over 610), so nothing goes there.
  This desk usually uses "${DESK_LAYOUT_HINT[fmt] || "photo"}"; use another only when the story is better told that way.
  "photos": the pictures it needs, one per slot ("a", and "b" for a face-off or a custom layout with two), each described so closely an editor who doesn't know the story recognises the right picture: [ { "slot": "a", "what": "exactly who or what, and the moment", "look": { "frame": "how close (face close-up, head and shoulders, wide)", "detail": "who exactly, their expression or action, which way they face, the background", "when": "the event and date it must come from", "avoid": "what would be the wrong picture (an old portrait, someone else, stock)", "else": "the next best picture" }, "find": [ { "q": "a search, exact names in quotes", "where": "images" } ] } ].
2. THE TITLE is read second, beside the thumbnail. titleDescriptive is the title that goes with this thumbnail: together they tell one story, and the title never repeats the thumbnail's words; it gives the context the picture can't (who, what, the stakes).
${THUMB_WORDS}
3. THE FIRST SECONDS must confirm the click. "confirm": copy, exactly, the words from the cold open or the first narration below (the first 30 seconds) that deliver what the thumbnail promised. If nothing there delivers it, the thumbnail is promising something else: change the thumbnail to what the first 30 seconds really say.`;
// the thumbnail layouts, as the packaging asks describe them
const layoutSpec = (fmt) => PACKAGING_ASK(fmt).split("Choose the layout the app draws it with:\n")[1].split("\n2. THE TITLE")[0];

// THE PACKAGE, DECIDED FIRST: before any script, two or three candidate videos, each a story with the thumbnail
// and title that sell it and what the opening must deliver. One is chosen; the script is written from it.
const PLAN_PACKAGES = (fmt) => `You plan YouTube news videos for The Founding Press. Before anything is written, decide what the video IS, the way a viewer will meet it: the thumbnail first (seen at about 170 pixels wide on a phone), the title beside it, then the first seconds, which must confirm the click, and the rest, which must deliver it.
${fmt === "segment" ? "The source is another outlet's news segment, and the video remakes it as it is: plan the packaging from the segment itself, with no research. The thumbnail and title can only promise what the segment says.\n" : fmt === "clipAnalysis" ? "The source is a hearing or session transcript. The story is almost always in it: the clash, the admission, the sharpest exchange. Choose the moment; research comes later.\n" : "The source is a news article. It is the whole story: decide from it alone, no outside facts.\n"}
Write TWO or THREE candidate packages: genuinely different ways into the same source (different stories, not three thumbnails for one story). Each is a whole video:
  "story": what this video is about, in one sentence;
  "question": the question it answers for the viewer;
  "promise": what the viewer will know by the end that they don't now;
  "ending": how it pays that off;
  "thumb": the thumbnail, at most four words of text that add what the picture can't say, in one of these layouts:
${layoutSpec(fmt)}
    ${THUMB_WORDS.replace(/\n/g, "\n    ")}
    with "photos" (each described so closely an editor who doesn't know the story recognises the right picture; for a thumbnail the face and its expression matter most: tense, mid-sentence, looking at the other person, never a flat official portrait unless that is all there is): [ { "slot": "a", "what": "exactly who or what, and the moment", "look": { "frame": "how close (face close-up, head and shoulders, wide)", "detail": "who exactly, their expression or action, which way they face, the background", "when": "the event and date it must come from", "avoid": "what would be the wrong picture (an old portrait, someone else, stock)", "else": "the next best picture" }, "find": [ { "q": "a search, exact names in quotes", "where": "images" } ] } ];
  "title": the title beside it, under 70 characters, telling one story with the thumbnail without repeating its words (it gives who, what and the stakes). Never the source's own headline or the same words in another order: the assignment's name is usually that headline, and a video under it looks like a re-upload. Lead with a different part of the story (the deadline, the consequence, the clash, what it would stop);
  "opening": what the first ten seconds must say to confirm the click.
Every candidate must be fully supported by the source: no promise the facts can't keep, no framing the facts don't support. Then choose the strongest: the clearest story, the one the facts carry best, the one a viewer would most want explained.
Return ONLY JSON: { "candidates": [ { "story": "", "question": "", "promise": "", "ending": "", "thumb": {}, "title": "", "opening": "" } ], "chosen": 0, "why": "one sentence" }`;

async function planPackages({ source, fmt, apiKey, model, signal, onStatus, noSearch }) {
  const { parsed, searchCount } = await streamAndParse({ system: PLAN_PACKAGES(fmt), messages: [{ role: "user", content: String(source).slice(0, 90000) }], model, apiKey, maxTokens: 8000,
    maxSearches: 0, onStatus, signal, stage: "The package: what this video is" });
  const cands = (parsed && Array.isArray(parsed.candidates) ? parsed.candidates : []).filter((c) => c && c.story && c.thumb && c.title).slice(0, 3);
  if (!cands.length) return null;
  const chosen = Math.max(0, Math.min(cands.length - 1, +parsed.chosen || 0));
  return { candidates: cands, chosen, why: String(parsed.why || ""), searchCount: searchCount || 0 };
}
// the chosen package as the script's brief
const packageBrief = (p, fmt) => (fmt === "segment" ? `\n\nTHE PACKAGE IS DECIDED (the title and thumbnail this video goes out under): ${p.title} · thumbnail ${JSON.stringify(Object.fromEntries(Object.entries(p.thumb || {}).filter(([k]) => k !== "photos")))}. The remake still follows the source segment as it is; the cold open and first lines simply have to deliver what the title and thumbnail promise.` : `\n\nTHE PACKAGE IS DECIDED. This video is this story; write it from here, and only it:
  STORY: ${p.story}
  QUESTION IT ANSWERS: ${p.question}
  PROMISE (what the viewer will know by the end): ${p.promise}
  ENDING (how it pays off): ${p.ending}
  THE THUMBNAIL THEY CLICKED: ${JSON.stringify(Object.fromEntries(Object.entries(p.thumb || {}).filter(([k]) => k !== "photos")))}
  THE TITLE BESIDE IT: ${p.title}
  THE OPENING MUST: ${p.opening}
The first ten seconds confirm what the thumbnail and title promised. Every block moves this same story forward, toward its answer; anything that belongs to a different story is left out. The ending pays off the promise. Use this as the video's angle, question and promise.`);

const PACKAGING_LAYOUTS = new Set(["faceoff", "quote", "photo", "number", "document", "custom"]);
const pnorm = (t) => String(t || "").toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9$%' ]+/g, " ").replace(/\s+/g, " ").trim();
// the first thirty seconds: the cold open and the start of the first narration (about 75 words)
function firstSeconds(vo) {
  const co = vo.coldOpen ? `${vo.coldOpen.quote || ""}` : "";
  const firstVo = (vo.blocks || []).find((b) => b.type === "vo");
  const firstClip = (vo.blocks || [])[0] && vo.blocks[0].type === "clip" ? vo.blocks[0].quote || "" : "";
  // Hill Desk: a short setup, then the clip itself: its first words count toward the first thirty seconds
  const clipAfter = !firstClip && (vo.blocks || [])[1] && vo.blocks[1].type === "clip" && vo.blocks[0].type === "vo" ? vo.blocks[1].quote || "" : "";
  const words = (clipAfter ? `${firstVo ? firstVo.text : ""} ${clipAfter}` : `${co} ${firstClip} ${firstVo ? firstVo.text : ""}`).split(/\s+/).filter(Boolean);
  return words.slice(0, 90).join(" ");
}
// What's wrong with a package's packaging, by the free checks: the thumbnail's words repeated in the title,
// and a promise the first thirty seconds don't confirm.
export function packagingFlaws(pkg, title, opening) {
  const out = [];
  const th = (pkg && pkg.thumb) || {};
  if (!PACKAGING_LAYOUTS.has(th.layout)) out.push(`"layout" must be one of faceoff, quote, photo, number, document, custom`);
  const thumbWords = [th.quote, th.line1, th.line2, th.claim, th.excerpt, th.figure].filter(Boolean).join(" ");
  const content = (t) => pnorm(t).split(" ").filter((w) => w.length > 3);
  const tw = new Set(content(thumbWords)), shared = content(title).filter((w) => tw.has(w));
  if (tw.size && shared.length >= 2) out.push(`the title repeats the thumbnail's words (${[...new Set(shared)].join(", ")}): the title gives the context, the thumbnail the hook`);
  const conf = pnorm(pkg && pkg.confirm);
  if (!conf || !pnorm(opening).includes(conf.split(" ").slice(0, 6).join(" "))) out.push(`"confirm" must be words copied exactly from the first 30 seconds that deliver the thumbnail's promise; if none do, change the thumbnail`);
  return out;
}

async function voMetadata({ vo, transcript, task, apiKey, model, noSearch, signal, lean = false }) {
  const base = metaContext(transcript, { ...(task || {}), noWebSearch: !!noSearch || lean });
  const story = vo.story ? `\n\nTHE VIDEO'S QUESTION: ${vo.story.question || ""}\nITS ANGLE: ${vo.angle || ""}` : "";
  // up to three tries: this runs while other work is busy, and a busy API refuses calls
  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    try {
      const { parsed, truncated } = await streamAndParse({
        system: VO_META_SYSTEM,
        // the source thumbnail goes with the first two tries; a link YouTube no longer serves mustn't sink the third
        messages: [{ role: "user", content: (i < 2 ? withThumb : (t) => t)(`${base}\n\n---${story}\n\n${vo.package ? `THE PACKAGE WAS DECIDED BEFORE THE SCRIPT. titleDescriptive is exactly: ${vo.package.title}\nThe description, the tags and the thumbnail texts follow the same story. Add to the video "packaging": { "confirm": "the words, copied exactly from the first 30 seconds below, that deliver what this thumbnail and title promise" } (thumbnail: ${JSON.stringify(Object.fromEntries(Object.entries(vo.package.thumb || {}).filter(([k]) => k !== "photos")))}).` : PACKAGING_ASK(voFormatOf(task))}\n\nTHE FIRST 30 SECONDS:\n${firstSeconds(vo)}\n\nTHE FINISHED SCRIPT:\n\n${scriptText(vo)}`, task) }],
        model, apiKey, maxTokens: 32000, maxSearches: noSearch || lean || i > 0 ? 0 : 3, signal, stage: "Titles, thumbnail and description",
      });
      const v = videoOf(parsed);
      if (v) {
        let packaging = v.packaging || (parsed && parsed.packaging) || null;
        // a package decided before the script keeps its thumbnail and title; the check only reports
        if (vo.package) { v.titleDescriptive = vo.package.title || v.titleDescriptive; packaging = { ...(packaging || {}), thumb: vo.package.thumb }; }
        // the free checks; one small call to fix only the packaging when they find something
        const flaws = packagingFlaws(packaging, v.titleDescriptive || "", firstSeconds(vo));
        if (flaws.length && !vo.package) {
          try {
            const fix = await streamAndParse({ system: VO_META_SYSTEM, messages: [{ role: "user", content: `${PACKAGING_ASK(voFormatOf(task))}\n\nTHE TITLE: ${v.titleDescriptive || ""}\nTHE FIRST 30 SECONDS:\n${firstSeconds(vo)}\n\nTHE PACKAGING YOU WROTE:\n${JSON.stringify(packaging || {})}\n\nFix: ${flaws.join("; ")}.\nReturn ONLY JSON: { "packaging": { "thumb": {...}, "confirm": "" }, "titleDescriptive": "the title, changed only if it repeated the thumbnail" }` }], model, apiKey, maxTokens: 4000, maxSearches: 0, signal, stage: "Packaging: thumbnail, title and first seconds" });
            if (fix.parsed && fix.parsed.packaging && fix.parsed.packaging.thumb) { packaging = fix.parsed.packaging; if (fix.parsed.titleDescriptive) v.titleDescriptive = fix.parsed.titleDescriptive; }
          } catch (e) { if (e && (e.cancelled || e.name === "AbortError")) throw e; }
        }
        if (packaging) packaging.flaws = packagingFlaws(packaging, v.titleDescriptive || "", firstSeconds(vo));
        return { ...v, shorts: [], packaging, thumbWords: "own" };
      }
      lastErr = new Error(truncated ? "the reply ran out of room" : "the reply didn't contain them");
    } catch (e) {
      if (e && (e.cancelled || e.name === "AbortError")) throw e;
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 4000 * (i + 1)));
  }
  throw lastErr || new Error("no reply");
}

// How many animations each voice-over block needs: one per ~15 seconds of
// narration (read at about 2.5 words a second), never fewer than one.
// Footage covers every sentence as well, as its own layer.
const wordsIn = (t) => String(t || "").split(/\s+/).filter(Boolean).length;
export function animationTargets(blocks) {
  return blocks.filter((b) => b.type === "vo").map((b) => {
    const seconds = Math.round(wordsIn(b.text) / 2.5);
    return { id: b.id, seconds, need: Math.max(1, Math.round(seconds / 15)) };
  });
}

// Values that say nothing: a time of day without a time, a group without a
// number, a when without a date. Found anywhere in an animation's on-screen
// text, they are sent back to be replaced with the fact or dropped.
const VAGUE = /\b(morning|afternoon|evening|night(?:time)?|overnight|daytime|broad daylight|recently|earlier|later|soon|several|many|some|a few|multiple|numerous|various|teens|teenagers|youths|juveniles|officials|authorities|people|someone|a man|a woman|a person|unknown|unclear|tbd|n\/a)\b/i;
const SKIP_KEYS = new Set(["covers", "kind", "type", "id", "source", "enter", "box", "size", "color", "highlightColor", "align", "valign", "weight", "shape", "name", "region", "place", "alt", "lat", "lon", "style", "glows"]);
function vagueValues(g) {
  const out = [];
  const walk = (v, key) => {
    if (v == null || SKIP_KEYS.has(key)) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, key));
    if (typeof v === "object") return Object.entries(v).forEach(([k, x]) => walk(x, k));
    if (typeof v !== "string") return;
    const t = v.trim();
    // short values only: a label or a cell, not a sentence of context
    if (!t || t.split(/\s+/).length > 8 || /\d/.test(t)) return;
    if (key === "title" || key === "kicker" || key === "label" && t.split(/\s+/).length <= 2 && !VAGUE.test(t)) return;
    if (VAGUE.test(t)) out.push(t);
  };
  walk(g, "");
  return [...new Set(out)];
}

const PKG_TYPES = new Set(["strip", "lowerThird", "twoGuests", "locator", "quoteCard", "articleCard", "socialCard"]);
function checkVisuals(parsed, targets, blocks = [], fmt = "explainer", noCustom = false) {
  // custom animations switched off: none are asked for, and any that come back anyway are dropped, not corrected
  if (noCustom) ((parsed && parsed.blocks) || []).forEach((b) => { if (b && Array.isArray(b.graphics)) b.graphics = b.graphics.filter((g) => g && g.kind === "pkg"); });
  const byId = {};
  ((parsed && parsed.blocks) || []).forEach((b) => { if (b && b.id) byId[b.id] = b; });
  // sentences with nothing on screen
  const gaps = [];
  blocks.filter((b) => b.type === "vo").forEach((b) => {
    const got = byId[b.id] || {};
    // the footage layer covers every sentence on its own, animation or not
    const left = gapsIn(b.text, got.shots || []);
    if (left.length) gaps.push({ id: b.id, sentences: left });
  });
  const short = [], all = [];
  // long clips need half-screen scenes beside them
  blocks.filter((b) => b.type === "clip" && !noCustom && fmt !== "segment" && fmt !== "clipAnalysis").forEach((b) => {
    const sec = Math.round(wordsIn(b.quote || "") / 2.5);
    if (sec <= 25) return;
    const need = Math.max(1, Math.round(sec / 15));
    const g = ((byId[b.id] || {}).graphics || []).filter((x) => x && x.kind === "custom" && x.brief);
    all.push(...g);
    if (g.length < need) short.push(`${b.id} is a source clip of about ${sec}s and needs ${need} half-screen custom animation${need > 1 ? "s" : ""} beside it ("kind": "custom", "half": true, see BESIDE A LONG CLIP); you gave ${g.length}`);
  });
  targets.forEach((t) => {
    const g = ((byId[t.id] || {}).graphics || []).filter((x) => x && x.kind);
    all.push(...g);
    if (!noCustom && g.length < t.need) short.push(`${t.id} (about ${t.seconds}s of narration) needs ${t.need} animation${t.need > 1 ? "s" : ""}; you gave ${g.length}`);
  });
  // the storyboard: two to five beats, each at words really in the narration it covers, in order
  const normW = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9%$\s]/g, " ").replace(/\s+/g, " ").trim();
  all.forEach((g) => {
    if (!g || g.kind !== "custom") return;
    const cov = normW(g.covers);
    const beats = Array.isArray(g.beats) ? g.beats.filter((b) => b && b.at) : [];
    if (beats.length < 2) { short.push(`"${g.title || g.covers}" needs a storyboard: two to five "beats", each "at" exact words from its covers`); return; }
    let from = 0; const bad = [];
    beats.forEach((b) => { const i = cov.indexOf(normW(b.at), from); if (i < 0) bad.push(b.at); else from = i; });
    if (bad.length) short.push(`"${g.title || g.covers}": beat words not found in its covers, in order: ${bad.map((x) => `"${x}"`).join(", ")}. Copy them exactly from: "${g.covers}"`);
  });
  // one question animation at most
  const questionCards = all.filter((g) => /\?\s*["”’]?\s*$/.test(String(g.covers || "").trim()) || /\bthe question\b|\bquestion in large type\b/i.test(`${g.title || ""} ${g.brief || ""}`));
  if (questionCards.length > 1) short.push(`${questionCards.length} animations are built around a question (${questionCards.map((g) => `"${g.title || g.covers}"`).join(", ")}). At most one, for the main question; animate what the others are about instead`);
  // every animation is custom, with a brief
  const scenes = all.filter((g) => g.kind === "custom" && g.brief).length;
  const needScenes = all.filter((g) => g.kind !== "pkg").length;
  if (fmt === "article" || fmt === "explainer") {
    const customs = all.filter((g) => g.kind === "custom");
    if (customs.length > 5) short.push(`${customs.length} custom animations: an Explainer Desk video has at most five, only where a picture can't make the point understood. Keep the strongest and give the rest of those lines photos or footage instead`);
    const stripped = new Set(Object.entries(byId).filter(([, b]) => (b.graphics || []).some((g) => g && g.kind === "pkg" && g.type === "strip")).map(([id]) => id));
    const bare = blocks.filter((b) => b.type === "vo" && !stripped.has(b.id)).map((b) => b.id);
    if (bare.length) short.push(`no headline strip on ${bare.join(", ")}: every voice-over block gets a "strip" package graphic with its own headline`);
  }
  if (fmt === "clipAnalysis") {
    const customs = all.filter((g) => g.kind === "custom");
    if (customs.length > 4) short.push(`${customs.length} custom animations: a Hill Desk video has at most four, only where a picture can't make the point. Keep the strongest and give the rest of those lines footage or photos instead`);
    const stripped = new Set(Object.entries(byId).filter(([, b]) => (b.graphics || []).some((g) => g && g.kind === "pkg" && g.type === "strip")).map(([id]) => id));
    const bare = blocks.filter((b) => b.type === "vo" && !stripped.has(b.id)).map((b) => b.id);
    if (bare.length) short.push(`no headline strip on ${bare.join(", ")}: every voice-over block gets a "strip" package graphic with its own headline`);
  }
  if (fmt === "segment") {
    const customs = all.filter((g) => g.kind === "custom");
    if (customs.length > 2) short.push(`${customs.length} custom animations: a news segment has at most two, only where a picture can't show the point. Keep the strongest and remove the rest`);
    all.filter((g) => g.kind === "pkg" && !PKG_TYPES.has(g.type)).forEach((g) => short.push(`unknown package graphic type "${g.type}": use strip, lowerThird, twoGuests, locator, quoteCard, articleCard or socialCard`));
  }
  const vague = [];
  all.forEach((g) => { const v = vagueValues(g); if (v.length) vague.push({ what: g.title || g.kicker || g.kind, values: v }); });
  const repeats = [];
  for (let i = 1; i < all.length; i++) if (all[i].map && all[i - 1].map) repeats.push("two maps in a row");
  return { byId, short, scenes, needScenes, gaps, vague, total: all.length, ok: !short.length && scenes >= needScenes && !gaps.length && !vague.length, repeats };
}

// A package graphic from the visual director, made into a ready animation:
// the house template's code, so it is never sent to the designer.
// The latest top headlines (meta/newsTicker, kept fresh by the newsTicker function every 10 minutes),
// for the strip's ticker. Null when they're missing or more than three hours old.
export async function latestHeadlines() {
  try {
    const s = await firebase.firestore().collection("meta").doc("newsTicker").get();
    const d = s.exists ? s.data() : null;
    if (!d || !Array.isArray(d.headlines) || !d.updatedAt || Date.now() - Date.parse(d.updatedAt) > 3 * 3600e3) return null;
    return d.headlines.map((h) => (typeof h === "string" ? h : h && h.title)).filter(Boolean);
  } catch { return null; }
}
// the strip's own story is left out of its ticker
const sameStory = (a, b) => { const w = (x) => new Set(String(x || "").toLowerCase().match(/[a-z0-9]{4,}/g) || []); const A = w(a), B = w(b); let n = 0; A.forEach((x) => { if (B.has(x)) n += 1; }); return n >= Math.max(2, Math.min(A.size, B.size) * 0.5); };

// A map in the house style: the press map template (story on the left, the country whole on the right, the
// places as pins), filled from the map the visual director asked for. The geography is prepared by the app
// (kit data "mapPanel") when the graphic is shown or rendered.
export function houseMap(g, fmt, strip) {
  const m = g.map || {}, cap = m.caption || {};
  const places = (m.places || []).filter((p) => p && (p.name || p.place)).slice(0, 6);
  const country = (m.regions || [])[0] || "";
  if (!places.length && !country) return null;
  const headline = String(cap.headline || (strip && strip.headline) || g.title || "").trim();
  const fields = { kicker: cap.kicker || (strip && strip.topic) || "", headline, line: cap.line || "", source: g.source || "", zones: !!m.zones, desk: fmt === "segment" ? "NEWS" : fmt === "clipAnalysis" ? "HILL" : "EXPLAINER", covers: g.covers || "" };
  const code = pressTemplate("mapPanel", fields);
  if (!code) return null;
  return { kind: "custom", pkg: "mapPanel", overlay: false, styleLocked: true, style: "press", covers: g.covers || "", cues: g.cues, title: `Map · ${country || places.map((p) => p.name).join(", ")}`, code, fields,
    mapPanel: { country, places: places.map((p) => ({ name: p.name || p.place, place: p.place || p.name, lat: p.lat, lon: p.lon })) },
    designNote: "House map template: the country whole, the places as pins." };
}

function pkgGraphic(g, headlines, desk = "NEWS") {
  if (g.type === "strip" && headlines && headlines.length) g = { ...g, ticker: headlines.filter((h) => !sameStory(h, g.headline)).slice(0, 5) };
  const code = pressTemplate(g.type, { ...g, desk });
  if (!code) return null;
  const name = { strip: "Headline strip", lowerThird: "Lower third", twoGuests: "Lower thirds · two guests", locator: "Locator", quoteCard: "Quote card", articleCard: "Article card", socialCard: "Post card" }[g.type] || "Package graphic";
  const label = g.headline || g.name || g.place || g.outlet || "";
  return { kind: "custom", pkg: g.type, overlay: PRESS_OVERLAYS.has(g.type), covers: g.covers || "", title: label ? `${name} · ${label}` : name, code, designNote: PRESS_OVERLAYS.has(g.type) ? "House template, on green: key it over the footage." : "House template.", fields: { ...g, desk } };
}

// A ready-made graphic turned into a brief for the custom designer, keeping
// every fact it held. Maps keep their places and regions as real geography.
function toCustom(g) {
  if (!g || !g.kind) return null;
  const facts = [];
  const walk = (v, k) => {
    if (v == null || ["kind", "covers", "box", "enter", "color", "size", "align", "glows", "half", "id", "at", "found"].includes(k)) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, k));
    if (typeof v === "object") return Object.entries(v).forEach(([kk, x]) => walk(x, kk));
    const t = String(v).trim();
    if (t && t.length < 200 && !facts.includes(t)) facts.push(t);
  };
  walk(g);
  const what = { map: "a map", number: "a figure", bars: "a comparison of amounts", timeline: "a sequence of dates", card: "a key fact", scene: "a designed frame" }[g.kind] || "an animation";
  const out = {
    kind: "custom", covers: g.covers || "", title: g.title || g.kicker || g.label || what, half: g.half || undefined,
    brief: `Design ${what} for this moment as a picture, not a slide: ${g.title || g.kicker || g.label || ""}. Make its one point land visually, using these facts.`,
    facts: facts.slice(0, 20), source: g.source || "",
  };
  if (g.kind === "map") {
    out.map = {
      places: (g.points || []).filter(Boolean).map((p) => ({ name: p.name, place: p.place || p.name, lat: p.lat ?? null, lon: p.lon ?? null })),
      regions: g.highlight || [], streets: g.region === "city",
    };
    out.brief = `A map: ${g.title || "where this happened"}. Show the places on the real map and make clear why they matter here.`;
  }
  return out;
}

// The second step: plan shots and animations for the finished script.
// The News Desk's graphics: only the house package, filled in by the visual
// director and drawn by the app from fixed templates (pressTemplates.js).
export const SEGMENT_GRAPHICS = `THIS IS A NEWS SEGMENT (the News Desk). It looks like a real newscast: the house graphics package, and almost nothing else.
PACKAGE GRAPHICS go in "graphics" as { "kind": "pkg", "type": ..., "covers": "the exact words it appears over", ...fields }. The app draws them from the house templates; you only fill them in, with facts from the script, the source or the research, exactly as stated:
  - "strip": the headline strip over footage. { "type": "strip", "headline": "the news in at most 7 words, sentence case", "second": "an optional second line, sentence case, or empty", "topic": "one word: Politics, Congress, Courts, World, Economy, Election, Crime", "place": "where the news itself is happening, short: a city, a state or a country (a strike on another country is that country, whoever is reacting to it), or empty", "breaking": true only when the story broke within the last few hours, "ticker": [ three or four short real related headlines from your research, or [] ] }. Strips run on their own layer under the whole segment, like a network chyron, so they go over quote cards, lower thirds and animations too. Every voice-over block gets its own strip, put on that block's entry, its headline written for what that block says; a block longer than about 40 seconds gets a new strip at each new development inside it ("covers" is the words it starts and runs over). Keep the same "topic" all through the segment, so only the headline changes. Never repeat a headline word for word.
  - "lowerThird": names a person the first time they appear in a soundbite. Put it on that SOURCE CLIP's entry. { "type": "lowerThird", "name": "Full Name", "role": "their title, sentence case", "place": "usually empty. Only where they were standing when they said this, and only if the transcript or research says so; never guessed from their job (a member of Congress may be speaking from anywhere)", "tag": "optional: one or two words, e.g. Senate floor" }.
  - "twoGuests": two people side by side in one shot. { "type": "twoGuests", "name": "", "role": "", "name2": "", "role2": "" }
  - "locator": where the story is, the first time the place matters. { "type": "locator", "place": "CITY, STATE or COUNTRY in the house style, e.g. Washington, D.C.", "detail": "optional: the building or site" }
  - "quoteCard": a statement that matters but is not on video (a written statement, a ruling, a quote reported by others). { "type": "quoteCard", "quote": "the exact words", "highlights": ["the one or two key phrases, copied exactly from the quote"], "name": "", "role": "", "said": "where and when", "context": "one line the narration builds on", "source": "where it was said or published" }
  - "articleCard": when the story rests on another outlet's reporting. { "type": "articleCard", "outlet": "", "section": "", "headline": "the article's real headline", "byline": "", "date": "", "before": "a sentence before the key line, or empty", "quote": "the key sentence, exactly", "after": "", "note": "one line the narration builds on" }
  - "socialCard": when a post is itself news. { "type": "socialCard", "name": "", "handle": "@handle", "date": "", "text": "the post, exactly", "highlight": "the key phrase, copied exactly", "platform": "X, Truth Social, Instagram...", "note": "why it matters, one line" }
  Never invent a quote, a headline, a handle or a date: if the source and research don't give it exactly, leave that graphic out.
CUSTOM ANIMATIONS: only when the story needs something explained that a picture of the person, the place or the document can't show: where places are relative to each other, the scale of a number, how a process works. Usually none; at most two in the whole segment. Each is "kind": "custom" with a brief, as described above, drawn in the house style.
FOOTAGE AND PHOTOS still cover every sentence, with search terms: that is most of what the viewer sees.`;

// After the editor rewrites a voice-over block: new footage and photos for its words (animations stay as they are).
export async function redoShots({ block, transcript = "", title = "", apiKey, model, signal }) {
  const shotRules = VISUALS_RULES.slice(VISUALS_RULES.indexOf("SHOTS — footage and photos only:"), VISUALS_RULES.indexOf("BESIDE A LONG CLIP"));
  const { parsed } = await streamAndParse({
    system: `You plan the footage and photos an editor fetches for one voice-over block of a news video. Answer for every sentence.\n\n${shotRules}\nReturn ONLY JSON: { "shots": [ { "covers": "the sentence or two, copied exactly from the block", "show": "", "look": { "frame": "", "detail": "", "when": "", "avoid": "", "else": "" }, "from": "", "find": [ { "q": "", "where": "video", "recent": true } ], "links": [] } ] }`,
    messages: [{ role: "user", content: `TODAY: ${todayIs()}\nVIDEO: ${title}\n\nTHE BLOCK:\n${block.text}\n\nTHE SOURCE TRANSCRIPT (for "from" times):\n${String(transcript || "").slice(0, 40000)}` }],
    model, apiKey, maxTokens: 6000, maxSearches: 0, signal, stage: "Footage for the edited lines",
  });
  const shots = (parsed && Array.isArray(parsed.shots) ? parsed.shots : []).filter((x) => x && (x.show || (x.find && x.find.length)));
  return shots.map((x) => ({ covers: String(x.covers || ""), show: String(x.show || ""), look: x.look && typeof x.look === "object" ? x.look : null, from: String(x.from || ""), find: Array.isArray(x.find) ? x.find.slice(0, 3) : [], links: Array.isArray(x.links) ? x.links : [] }));
}

// the date, for the model: it doesn't know it, and asks for last year's pictures otherwise
export const todayIs = () => new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });

export async function generateVisuals({ voiceover, transcript = "", title = "", noSearch = false, apiKey, model, onStatus, signal, lean = false, free = false, fmt = "explainer", morph = false, noCustom = false }) {
  // lean: no searching here; the script step already searched, and every search is a cent
  if (lean) noSearch = true;
  const blocks = (voiceover.blocks || []);
  const deskFmt = fmt === "segment" || fmt === "article" || fmt === "explainer" || fmt === "clipAnalysis";
  const targets = animationTargets(blocks).map((t) => (deskFmt ? { ...t, need: 0 } : t));
  const tById = Object.fromEntries(targets.map((t) => [t.id, t]));
  const script = blocks.map((b) => b.type === "vo"
    ? `[${b.id}] VOICE-OVER — ${b.label || ""} (about ${tById[b.id].seconds}s; at least ${tById[b.id].need} animation${tById[b.id].need > 1 ? "s" : ""}, and shots for every sentence)${Array.isArray(b.pictures) && b.pictures.length ? `\nTHE PICTURES THE WRITER BUILT THESE WORDS FOR (start from these; storyboard each on the words that carry it): ${b.pictures.join(" | ")}` : ""}\n${b.text}`
    : (() => { const sec = Math.round(wordsIn(b.quote || "") / 2.5); return `[${b.id}] SOURCE CLIP — ${b.speaker || ""} (about ${sec}s${sec > 25 && !deskFmt ? `; long: needs ${Math.max(1, Math.round(sec / 15))} half-screen animation${sec >= 23 * 2 ? "s" : ""} beside it` : ""}): "${(b.quote || b.startsWith || "").slice(0, 600)}"`; })()).join("\n\n");
  const total = targets.reduce((a, t) => a + t.need, 0);
  const st = voiceover.story || {};
  const questions = [st.question, ...blocks.filter((b) => b.type === "vo" && b.open).map((b) => `${b.open} (open at the end of ${b.id})`)].filter(Boolean);
  const user = `TODAY: ${todayIs()}
VIDEO: ${title || voiceover.angle || ""}
${voiceover.angle ? `ANGLE: ${voiceover.angle}\n` : ""}${questions.length ? `THE QUESTIONS THIS VIDEO ASKS (the first is the main one; see THE QUESTION MOMENT: at most one animation is built around a question; never show an answer before the narration gives it${st.payoff ? `: the answer, "${st.payoff}", is revealed only in its payoff block` : ""}):\n${questions.map((q) => `  - ${q}`).join("\n")}\n` : ""}
THE SCRIPT, IN ORDER (voice-over blocks carry the ids you answer for):

${script}

${morph ? `A MORPHING ANIMATION runs under this whole video and shows every number, count, share, part of a whole, deadline, comparison, sequence and side-against-side with the footage in its window: make NO custom animation for any of those. At most two custom animations, only for something none of those can show (a map of where places are, how a machine or process physically works). Footage and photos still cover every sentence: they fill the animation's window.\n` : ""}${fmt === "clipAnalysis" ? `HOW MANY: this is a HILL DESK video. The source clip plays in full, FULL SCREEN, and carries most of it. The rule BESIDE A LONG CLIP does not apply: no half-screen or custom animation over or beside the clip. During the clip, only the package graphics (a lower third "lowerThird" for each person when they first speak, and the headline strip). The narration around it (setup and analysis) gets footage and photos for every sentence with strong, specific search terms, THE HEADLINE STRIP on every voice-over block (a package graphic "strip", its headline in at most 7 words), and other package graphics (quoteCard, articleCard, socialCard, locator) only where they belong. CUSTOM ANIMATIONS ARE RARE: only where a picture can't make the point (where places are, the scale of a number, how a process or chain of events works). Usually one to three, never more than four in the whole video, and none is fine. Never an animation that restates a sentence, a name or a quote.\n\n${SEGMENT_GRAPHICS.replace(/^THIS IS A NEWS SEGMENT[^\n]*\n/, "").replace(/\nCUSTOM ANIMATIONS:[^\n]*/, "")}` : fmt === "article" || fmt === "explainer" ? `HOW MANY: this is an EXPLAINER DESK video. Most of what the viewer sees is FOOTAGE AND PHOTOS: give every sentence a shot with strong, specific search terms (exact names in quotes, the place, the month and year, the outlet or agency). ANIMATIONS ARE RARE: a custom animation only where a picture truly can't make the point understood (where places are relative to each other, the scale or change of a number, how a process or a chain of events works). Usually two to four in the whole video, never more than five, and none at all is fine. Never an animation that just restates a sentence, a name or a quote.\nTHE HEADLINE STRIP runs under the whole video: put a package graphic "strip" (see below) on EVERY voice-over block, its headline in at most 7 words saying what that part of the story is about, so the headline moves on as the story does. Other package graphics (locator, quoteCard, articleCard, socialCard) only where they belong. (The package spec below is shared with the News Desk; for this video the numbers above decide how many custom animations.)\n\n${SEGMENT_GRAPHICS.replace(/^THIS IS A NEWS SEGMENT[^\n]*\n/, "").replace(/\nCUSTOM ANIMATIONS:[^\n]*/, "")}` : fmt === "segment" ? `HOW MANY: the package graphics where they belong (a strip, a lower third for each person in a soundbite, a locator, cards for statements, reports and posts that matter), custom animations only where something must be explained (usually none, at most two), AND footage or photos for every sentence.\n\n${SEGMENT_GRAPHICS}` : `HOW MANY: ${total} animations in all — at least the number given for each block — each one explaining something visually. AND footage or photos for every sentence, as its own layer. Every animation is a custom animation with a brief. A place goes on a map (a custom animation with "map") the first time where it is matters to the story; a place that is only a name (a company's home country, where someone works) doesn't need one.`}

THE SOURCE TRANSCRIPT (for "from" times on shots that reuse the source, and for facts):
${String(transcript || "").slice(0, 60000)}`;
  // the animator decides the look: briefs say what to get across, never how it looks
  const freeNote = !noCustom ? `\n\nTHE ANIMATOR DESIGNS EVERYTHING THIS TIME: write each animation's "brief" as the idea only: what the viewer must understand by the end, the facts it shows, and which words of the narration each fact belongs to. Don't describe layout, shapes, colours, style, icons, beats or motion: the animator decides all of that. "map" is still given when geography matters.` : "";
  const noCustomNote = noCustom ? "\n\nNO CUSTOM ANIMATIONS THIS TIME (the editor switched them off): graphics only from the house templates (the headline strip, lower thirds, locators, the source line, maps). Never a \"custom\" graphic, never a half-screen one: every rule above about custom animations, and BESIDE A LONG CLIP, does not apply. Put the effort into the shots." : "";
  const messages = [{ role: "user", content: user + freeNote + noCustomNote }];
  const status = (s) => onStatus && onStatus(s.phase === "writing" ? { ...s, field: "Designing the animations and shots…", labels: [] } : s);
  let { parsed, text } = await streamAndParse({ system: VISUALS_RULES, messages, model, apiKey, maxTokens: 48000, maxSearches: noSearch ? 0 : 5, onStatus: status, signal, stage: "Planning animations and shots" });
  let check = checkVisuals(parsed, targets, blocks, fmt, noCustom);
  if (parsed && !check.ok) {
    // One round of corrections, naming exactly what is missing.
    const fix = [
      ...check.short.map((x) => `- ${x}.`),
      check.scenes < check.needScenes ? `- ${check.needScenes - check.scenes} of your ${check.total} animations are not custom animations with a brief. Every animation is "kind": "custom", with "brief" and "facts" (and "map" when it shows geography); there are no templates.` : null,
      ...check.repeats.slice(0, 3).map((x) => `- Avoid ${x}: vary the ideas.`),
      ...check.vague.map((v) => `- "${v.what}" shows vague values instead of facts: ${v.values.map((x) => `"${x}"`).join(", ")}. Replace each with the specific fact (the date and time, the number and ages, the name and title, the place) from the transcript or a search, or drop that row or element. Never a general word where a fact should be.`),
      ...check.gaps.map((g) => `- ${g.id}: no footage or photos for ${g.sentences.map((x) => `"${x}"`).join(" ")} — give each a shot (with "show", and "from" or "find" searches and any "links"), its "covers" copied exactly, even where an animation also plays.`),
    ].filter(Boolean).join("\n");
    onStatus && onStatus({ phase: "writing", field: "Fixing what the check found…", labels: [] });
    const again = await streamAndParse({ system: VISUALS_RULES, messages: [...messages, { role: "assistant", content: text }, { role: "user", content: `Not enough yet:\n${fix}\n\nReturn the complete JSON again, for every block, with these fixed.` }], model, apiKey, maxTokens: 48000, maxSearches: noSearch ? 0 : 3, onStatus: status, signal, stage: "Planning: correction round" });
    if (again.parsed && Array.isArray(again.parsed.blocks)) { parsed = again.parsed; check = checkVisuals(parsed, targets, blocks, fmt, noCustom); }
  }
  if (!parsed || !Array.isArray(parsed.blocks)) return null;
  // Anything still bare gets a small, separate request: just shots, just for those sentences.
  if (check.gaps.length) {
    try {
      onStatus && onStatus({ phase: "writing", field: "Finding footage and photos for the remaining lines…", labels: [] });
      const list = check.gaps.map((g) => g.sentences.map((x) => `[${g.id}] ${x}`).join("\n")).join("\n");
      const fill = await streamAndParse({
        system: `You plan footage and photos for a news video's voice-over. For each sentence below, give one shot: what the viewer sees, and Google searches that find that real picture or footage. Use only what the sentence and the transcript say; never invent a specific. If the moment is in the source video, give its "from" time instead of searches.
Searches are written the way an experienced news editor searches: exact names in quotes, the place as it is officially called, the month and year, the outlet or agency that filmed or released it; never generic words ("subway platform", "police car") and never "footage of" or "image of". Each says where to run it: "video" (YouTube), "images" (Google Images), "news" (Google News) or "x" (posts on X).
Return ONLY JSON: { "shots": [ { "id": "the block id in brackets", "covers": "the sentence, copied exactly", "show": "what the viewer sees, a few words", "look": { "frame": "how close", "detail": "who exactly, expression or action, background, light", "when": "the event and date it must come from", "avoid": "what would be the wrong picture", "else": "the next best picture" }, "from": "source HH:MM:SS or empty", "find": [ { "q": "a search", "where": "video" } ], "links": [] } ] }`,
        messages: [{ role: "user", content: `SENTENCES WITH NO FOOTAGE OR PHOTOS YET (some also have an animation; they still need a real picture):\n${list}\n\nTHE SOURCE TRANSCRIPT:\n${String(transcript || "").slice(0, 30000)}` }],
        model, apiKey, maxTokens: 16000, maxSearches: 0, signal, stage: "Planning: shots for uncovered lines",
      });
      ((fill.parsed && fill.parsed.shots) || []).forEach((sh) => {
        const b = sh && check.byId[sh.id];
        if (!b || !(sh.show || (sh.find && sh.find.length))) return;
        b.shots = [...(Array.isArray(b.shots) ? b.shots : []), { covers: sh.covers || "", show: sh.show || "", look: sh.look && typeof sh.look === "object" ? sh.look : null, from: sh.from || "", find: sh.find || [], links: Array.isArray(sh.links) ? sh.links : [] }];
      });
      check = checkVisuals(parsed, targets, blocks, fmt, noCustom);
    } catch (e) { if (signal && signal.aborted) throw e; }
  }
  return { byId: check.byId, total: check.total, scenes: check.scenes, gaps: check.gaps };
}

// The retention review: a second read of the finished script, as a viewer
// would watch it. It marks where people would click away and rewrites those
// stretches of narration. Clips, ids and order stay as they are.
const RETENTION_RULES = `You are the editor who decides whether a YouTube news video keeps its audience. You get the full script of a voice-over video — the cold open, the narration blocks and the source clips between them, in order — and you watch it in your head as a viewer who can leave at any second.

Find every place a viewer would click away, and fix the narration there:
  - a first 30 seconds that doesn't say plainly what happened, why it matters now, and what question the video answers
  - a stretch of 20 seconds or more with nothing new: background before it's needed, facts with nothing at stake, scene-setting
  - narration that repeats what a clip just said, or summarises a clip before it plays
  - a block that reads like a section of a report ("Here's what we know", "Let's look at the background") instead of the next beat of a story
  - a block that ends flat, with nothing leaning into what comes next
  - a question opened and never answered; a payoff that never comes; an ending that recaps instead of landing
  - more than a minute without a new development, detail or question to pull the viewer forward
  - a stretch that only retells the source broadcast, with no context, reasoning or meaning a viewer couldn't get from the broadcast itself

And these, which are never acceptable — fix every one you find:
  - a block that re-introduces the speaker of the clip just played ("That was Dr. …, … on …") — the nameplate names them; cut it and go straight to what the clip means
  - the video's central question answered before the payoff, or any question answered in the very next sentence — take the answer out and put it in the later block where the story reveals it (you may rewrite that later block too)
  - signposting ("First, …", "Let's look at…", "Here's what we know", "Now, …")
  - sentences that lead with the outlet ("NBC News reports that …") — lead with the fact, short attribution after
  - sentences with no stakes ("rescuers are working to save the birds")
  - a first narration block that doesn't end on the video's open question
  - speculation or an unconfirmed theory placed before the strongest established fact of that stretch, or flagged as unconfirmed twice
  - questions used as transitions: a question to the viewer as the last line of block after block, or more than three in the whole video
  - narration about the broadcast instead of the story ("anchors on air called it…", "the panel noted…"), or a bare surname for someone the viewer hasn't met
If the request lists LINES THAT MUST BE FIXED, every one of them must be gone from your rewrites.

Rewrite only the narration that has these problems, and only as much as it needs. Keep every fact exactly as the script, the transcript and the RESEARCH list state it — no new facts, figures, names or claims, no invented suspense, no teasing anything the video doesn't deliver, every claim still attributed. Never cut context, research or analysis to make a block shorter: depth is why the viewer stays. Interpretation stays labelled; contested questions keep each side's strongest case. Keep the plain spoken style for a text-to-speech voice: short sentences, words in full, numbers as a newsreader says them, no stage directions. Rewrite a block as much as it needs — a weak opening block may need a full rewrite. Leave clips exactly as they are; if a clip drags, say so in its note.

Return ONLY JSON:
{ "verdict": "one or two sentences: how well this holds a viewer now, and the biggest risk left",
  "map": [ { "id": "block id, or \"open\" for the cold open", "hold": "strong" | "ok" | "weak", "note": "a few words: what holds the viewer here, or why they would leave" } ],
  "rewrites": [ { "id": "a voice-over block id", "text": "the new narration, in full" } ] }
"map" covers every block in order. "rewrites" holds only the blocks you changed; [] if none needed.`;

// The writer: the narration rewritten as one story by a pass that does only
// that. The first pass chooses the story, the clips and the order while
// juggling every other field; its narration reads like a bulletin. This pass
// gets the plan and the clips, fixed, and writes every line of narration.
// DELIVERY: how each narration block is read. A small pass after the writer marks each block's tone (which
// sets the voice's stability) and adds a few audio tags for the models that follow them (Eleven v3 and v4).
// The words themselves never change: the tagged copy is checked against the script word for word.
export const DELIVERY_TAGS = ["serious", "calm", "concerned", "emphatic", "curious", "skeptical", "dry", "sarcastic", "sigh", "soft chuckle", "pause"];
const DELIVERY_RULES = `You direct the voice actor (an AI voice) reading a news channel's narration. For each narration block, decide how it is read. You never change, add or remove a word of the script.
For each block return:
  - "tone": "steady" (straight news, facts, numbers: even and authoritative), "natural" (ordinary storytelling, the default) or "expressive" (the channel's opinion, irony, a dramatic turn, a hook: more varied and alive).
  - "spoken": the block's text EXACTLY, character for character, with zero to two audio tags inserted in square brackets right before the words they colour. Only these tags: ${DELIVERY_TAGS.map((t) => `[${t}]`).join(", ")}. A tag colours the sentence after it. Use them where a real anchor would change delivery: [serious] before grim news, [skeptical] or [dry] before a claim the narration doubts, [emphatic] on the line that lands the point, [pause] before a reveal. Most blocks need none or one. Never two tags in a row, never inside a quotation, never on the first word of the video.
Return ONLY JSON: { "blocks": [ { "id": "", "tone": "", "spoken": "" } ] }`;
// News Desk retells the segment straight: no doubt, irony or attitude in the voice either
const NEWS_DELIVERY = DELIVERY_RULES
  .replace(/"tone": [^\n]*/, '"tone": "steady" (straight news, facts, numbers: even and authoritative; the usual choice here) or "natural" (a lighter or human story).')
  .replace(/Only these tags: [^\n]*?Most blocks/, "Only these tags: [serious], [pause]. A tag colours the sentence after it: [serious] before grim news, [pause] before the fact that matters most. This is a straight newscast: the voice never doubts, jokes about or takes a side on what it reports. Most blocks");
const stripTags = (t) => String(t || "").replace(/\[[^\]]{1,30}\]\s*/g, "").replace(/\s+/g, " ").trim();
export function checkDelivery(blocks, vo, news = false) {
  const byId = Object.fromEntries((vo.blocks || []).filter((b) => b.type === "vo").map((b) => [b.id, b]));
  const out = {};
  (Array.isArray(blocks) ? blocks : []).forEach((d) => {
    const b = d && byId[d.id]; if (!b) return;
    const tone = ["steady", "natural", "expressive"].includes(d.tone) ? (news && d.tone === "expressive" ? "natural" : d.tone) : "natural";
    let spoken = String(d.spoken || "");
    if (news) spoken = spoken.replace(/\[(?!(?:serious|pause)\])[^\]]{1,30}\]\s*/gi, "");
    const tags = spoken.match(/\[([^\]]{1,30})\]/g) || [];
    // only the allowed tags, at most two, and the words must be the script's exactly
    const ok = tags.length <= 2 && tags.every((x) => DELIVERY_TAGS.includes(x.slice(1, -1).toLowerCase().trim())) && stripTags(spoken) === String(b.text || "").replace(/\s+/g, " ").trim();
    out[b.id] = { tone, spoken: ok && tags.length ? spoken : "" };
  });
  return out;
}
async function deliveryPass({ vo, apiKey, model, signal, fmt = "" }) {
  const blocks = (vo.blocks || []).filter((b) => b.type === "vo");
  if (!blocks.length) return null;
  const { parsed } = await streamAndParse({
    system: fmt === "segment" ? NEWS_DELIVERY : DELIVERY_RULES,
    messages: [{ role: "user", content: `THE VIDEO: ${vo.angle || ""}\n\nTHE NARRATION, IN ORDER:\n\n${blocks.map((b) => `[${b.id}] ${b.label || ""}\n${b.text}`).join("\n\n")}` }],
    model, apiKey, maxTokens: 8000, maxSearches: 0, signal, stage: "Voice delivery",
  });
  return parsed ? checkDelivery(parsed.blocks, vo, fmt === "segment") : null;
}

const WRITER_RULES = `You are the scriptwriter for a YouTube news channel, writing the narration a synthetic voice will read between source clips. The editor has already chosen the story, the clips and their order. Your job is the words between them, and you rewrite every one of them.

THE DIFFERENCE BETWEEN A BULLETIN AND A VIDEO
A bulletin puts the whole story in its first lines. A video keeps the viewer by always leaving them something they want to know next. You are writing a video:
  - Each narration block has a plan: what the viewer learns there, and the question they still carry at its end. Deliver exactly that. Don't spend a later beat's information early, and don't answer the video's main question before the payoff block.
  - The first narration, straight after the cold open, says what is happening in concrete, visual words, why it matters now, and leaves the video's question open in the viewer's mind. A few sentences.
  - Each block ends leaning forward: into a clip the viewer now wants to hear, or into the next fact. The line before a clip gives a reason to listen (a stake, a tension), never a label of what's coming ("First, what rescuers see…") and never a summary of it.
  - After a clip, go straight to what it means or what happens next. Never re-introduce who just spoke: their nameplate is on screen. Never repeat what they said.
  - People who speak in clips are not introduced with full name and title in narration; a short reference is enough when one is needed ("the vet treating them"). People who never appear on camera get name and role once, briefly.
  - Attribution only where it's needed — disputed claims, allegations, estimates, opinions, one side's account — short and after the fact ("…, police say"). Credit the original outlet once where its reporting first carries the story. Never open a sentence with "NBC News reports that".
  - Every sentence earns its place: a new fact, a sharper stake, a question opened or sharpened, or a setup for a clip. Cut the obvious ("rescuers are working to save the birds"), the recaps and the signposts ("Here's what we know", "Let's look at", "Now,").
  - Strong before weak: the strongest established fact in a stretch (the turn, the number that changes how it looks) comes before anything hedged. Speculation and what isn't known yet follow the facts, once and briefly, and say it's unconfirmed once, not twice ("Some speculate…" is enough; don't add "That is speculation").
  - Depth is the point. The draft's context, research and analysis (history, how things work, what the players want, what the event means) are what a viewer can't get from the original broadcast: keep every piece, make the reasoning clearer and sharper, never flatten it into a recap. Interpretation stays labelled as interpretation ("One reading is…", "That suggests…").
  - Questions are a tool, not a rhythm: the main question once, early; ask the viewer outright at most two or three times in the whole video, never as the automatic last line of a block. Carry an open question in a statement instead ("He didn't have to vote at all.").
  - The narration tells the story, never the broadcast: no "anchors on air said", "the panel noted". Anyone not yet seen on screen is named in full with their role the first time; never a bare surname for someone the viewer hasn't met.
  - Written for the pictures: most narration plays over animations built word by word to match it. Reveal in an order a picture can build (the thing, its measure, the comparison, what changed); one picture-idea at a time, in the order it's said (a joined sentence builds a picture as well; never chop a thought into fragments); each number once, with what it counts; a process in the order it happens. Each block lists the pictures it carries: write so its words build them, in that order. Never refer to the screen ("as you can see", "here").
  - The last block lands the payoff and what it means or what comes next, then stops. No summary, no "stay tuned", no requests to like or subscribe.

STRICT
  - Only facts in the plan, the clips, the transcript and the RESEARCH list, exactly as stated there, credited where a viewer would want to know. No new names, numbers, dates, causes or claims; never add a fact to make a hook. No invented suspense: every open question is real and the video answers it.
  - Analysis and interpretation are welcome and labelled; contested questions get each side's strongest case, with equal care; never assert someone's private motive, and never state a prediction as fact.
  - Plain language, not court filings: say what a law or ruling does to people, never its citation (no section numbers, "Matter of…", "X v. Y", docket language) unless the name itself is the news. Leave out procedure a viewer can't use (status-report deadlines, who represents whom, every legal claim): keep the one point that matters.
  - Say each date, number and point once (twice at most, when it truly lands the ending). Never open a block with a short line announcing its topic ("The number itself is disputed.", "Two dates come next.", "The entire plan rests on one decision."): open with the fact itself.
  - Written for the ear and told as a story, not a list: each sentence follows from the one before (because, but, so, which means), lengths vary, standalone facts are joined into the thought they make together, and no block ends on a line that only points ahead ("X is where the case turns"). Plain spoken English, words in full ("percent", "Senator"), numbers as a newsreader says them, no abbreviations, symbols, brackets or stage directions.
  - Keep each block roughly the length the plan implies; cut padding freely, but don't drop a fact the story needs.

Return ONLY JSON: { "blocks": [ { "id": "the block id", "text": "the narration, in full" } ] } — one entry for every narration block, in order.`;

async function writeNarration({ vo, transcript, apiKey, model, onStatus, signal, extra = "", fmt = "" }) {
  const news = fmt === "segment";
  const parts = [];
  if (vo.coldOpen && (vo.coldOpen.quote || vo.coldOpen.startsWith)) parts.push(`COLD OPEN (source clip) — ${vo.coldOpen.speaker || ""}: "${vo.coldOpen.quote || vo.coldOpen.startsWith}"`);
  vo.blocks.forEach((b) => parts.push(b.type === "vo"
    ? `[${b.id}] NARRATION — beat: ${b.label || ""}${news ? "" : `\n  learns: ${b.learns || "(not planned)"}\n  open at the end: ${b.open || "(none — closing block)"}`}${Array.isArray(b.pictures) && b.pictures.length ? `\n  pictures it carries: ${b.pictures.join(" | ")}` : ""}\n  first draft (for its facts only; rewrite it): ${b.text}`
    : `[${b.id}] SOURCE CLIP — ${b.speaker || ""}: "${b.quote || b.startsWith || ""}"`));
  const st = vo.story || {};
  const plan = news ? `THE SEGMENT: ${vo.angle || ""}${researchText(vo)}` : `THE STORY\nAngle: ${vo.angle || ""}\nInsight (what a viewer who saw the broadcast still learns): ${st.insight || ""}\nQuestion: ${st.question || ""}\nPromise: ${st.promise || ""}\nPayoff: ${st.payoff || ""}\nArc: ${(st.arc || []).join(" → ")}${researchText(vo)}`;
  onStatus && onStatus({ phase: "writing", field: "Writing the narration as one story…", labels: [] });
  const { parsed } = await streamAndParse({
    system: news ? NEWS_WRITER_RULES : WRITER_RULES,
    messages: [{ role: "user", content: `${plan}\n\nTHE VIDEO, IN ORDER:\n\n${parts.join("\n\n")}\n\nTHE SOURCE TRANSCRIPT (for facts only):\n${String(transcript || "").slice(0, 40000)}${extra}` }],
    model, apiKey, maxTokens: 16000, maxSearches: 0, signal, stage: "Writer pass",
  });
  return parsed && Array.isArray(parsed.blocks) ? parsed.blocks : null;
}

// NEWS DESK has its own writer and viewer's read. The general ones ask for depth, open questions and a payoff; a
// remake wants none of those, and an override at the end of the request lost to them too often.
const NEWS_WRITER_RULES = `You write the anchor's narration for a news segment on The Founding Press, a YouTube news channel. The segment remakes another outlet's segment: the same story, told in the same order, with the same soundbites, in our own words, with the facts checked. The clips and their order are fixed. You rewrite the narration between them, every line, for the ear.

WHAT YOU MAY SAY. Every sentence is one of these, and nothing else:
  - a line of the source segment, in our words;
  - a corrected fact, stated plainly with who says so ("The Pentagon's own count is four."), never announced as a correction;
  - a clause of settled background that makes a person, a place or an event clear to someone who saw nothing else.
NEVER:
  - a take: what it means, why it matters, how someone framed it, what they left out, what to watch for. If a sentence judges, interprets or predicts and nobody in the segment said it, cut it.
  - a question to the viewer, a tease, a withheld answer, or a line that only leads into the next clip ("Then he said what comes next").
  - a line about the broadcast or its anchors, or about our checking ("reporting says", "it remains unclear").
  - a fact that is not in the draft, the transcript or the RESEARCH list.
A view someone in the segment gives stays theirs, with their name.
THE ONE EXCEPTION: if the draft tells an opinion show's argument as The Founding Press's own, keep it as ours, plainly, and add no argument of your own.

HOW IT SOUNDS
  - A network anchor: clear, active, authoritative. The newest and strongest fact first in each block.
  - Connected sentences, each following from the one before, with varied lengths. Never a list of short standalone facts.
  - The first narration carries straight on from the anchor's last words in the cold open, with the next fact. It repeats nothing the anchor said.
  - Into a clip: the fact that makes the soundbite clear, and who is speaking if the viewer hasn't met them. Out of a clip: straight to the next fact. Never repeat or sum up what the clip says.
  - Full name and role the first time, short after that. Attribution short and after the fact, only for claims that are disputed or just reported.
  - Each number and date once. Words in full ("percent"), numbers as a newsreader says them. No abbreviations, symbols, brackets, "tonight" or "this evening".
  - The last block ends where the segment ends, on its last fact. No summary, no sign-off about what it all means.
  - Keep each block about its draft's length. Drop no fact the segment carries.

Return ONLY JSON: { "blocks": [ { "id": "the block id", "text": "the narration, in full" } ] }, one entry for every narration block, in order.`;
const NEWS_REVIEW_RULES = `You are the senior producer who reads a news segment before it airs. It remakes another outlet's segment as it was: same story, same order, same soundbites, our words, checked facts. Retelling the segment is the job, not a fault. Never ask for more depth, analysis, stakes or suspense.

Fix the narration wherever you find:
  - a take: any sentence that interprets, judges, predicts, says why it matters, or comments on how someone framed something, when nobody in the segment said it. Cut it; put nothing in its place unless a fact is missing.
  - a question to the viewer, a tease, or a line that only introduces the next clip or sums up the last one
  - a fact that isn't in the script, the transcript or the RESEARCH list, or a correction that announces itself
  - someone or something a viewer who saw nothing else couldn't place: add the clause that places them, from the transcript or the research
  - a string of short standalone facts: join them into the sentences they make together
  - the same fact, number or date said twice; a line about the broadcast, its anchors or our checking; "tonight"
  - an opening that repeats the cold open instead of carrying on from it
THE ONE EXCEPTION: a segment made from an opinion show tells that argument as our own view. Keep it, and add nothing to it.
If the request lists LINES THAT MUST BE FIXED, every one of them is gone from your rewrites.
Change only what is wrong, and leave clips as they are. Plain spoken English for a synthetic voice, words in full, no stage directions.

Return ONLY JSON:
{ "verdict": "one sentence: is it ready, and what is the weakest spot",
  "map": [ { "id": "block id, or \"open\" for the cold open", "hold": "strong" | "ok" | "weak", "note": "a few words" } ],
  "rewrites": [ { "id": "a voice-over block id", "text": "the new narration, in full" } ] }
"map" covers every block in order. "rewrites" holds only the blocks you changed; [] if none needed.`;

// What the script's research found, for the passes that rewrite it: facts
// from here may be used, credited; anything else must come from the source.
function researchText(vo) {
  const r = (vo && Array.isArray(vo.research) ? vo.research : []).filter((x) => x && x.finding);
  return r.length ? `\n\nRESEARCH (facts you may use, credited to their source):\n${r.map((x) => `  - ${x.finding}${x.source ? ` (${x.source})` : ""}`).join("\n")}` : "";
}

// Mechanical checks for the narration failures that keep coming back. Each
// finding names the block and the sentence, and goes to the review as a must-fix.
const sentencesIn = (t) => String(t || "").match(/[^.!?]+[.!?]+["”’]?|[^.!?]+$/g)?.map((x) => x.trim()).filter(Boolean) || [];
// connectives that make a sentence follow from the one before
const JOINS = /\b(because|but|so|which|while|whereas|although|though|yet|since|until|unless|after|before|when|if|that's why|and that|instead|even|still|then|now|meaning|means)\b/i;
const SIGNPOST = /\b(is|are) where (the|this) (case|story|fight|question) (turns|lies)\b|\bsets the clock\b|\brests on something\b|\bmake no mistake\b|\bthe reporting (we|i) reviewed\b|\b(the )?reporting does not say\b|\bour (research|reporting) (found|shows)\b|\bhere'?s? (is )?(what|where|why) (we|it|this)\b.*\?$/i;
const CITE = /\b(section \d+[a-z]?\b|§|u\.s\.c\.|c\.f\.r\.|matter of [A-Z][\w.-]*|[A-Z][\w.]+ v\. [A-Z][\w.]+)/i;
const DATEISH = /\b(?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2}(?:,?\s+\d{4})?\b|\b\d{1,3}(?:,\d{3})+\b|\b\d{4,}\b/gi;
export function listyFlaws(vo) {
  const out = [];
  ((vo && vo.blocks) || []).forEach((b) => {
    if (b.type !== "vo") return;
    const ss = sentencesIn(b.text);
    // four or more short sentences in a row, none joined to the one before: a list read aloud
    let run = [];
    const flush = () => { if (run.length >= 4) out.push({ id: b.id, line: run.slice(0, 3).join(" "), why: "reads like bullet points: short standalone facts with nothing joining them. Join them into the one thought they make (because, but, so, which means), and vary the length" }); run = []; };
    ss.forEach((x, k) => { const short = wordsIn(x) <= 15; const joined = k > 0 && JOINS.test(x.split(/\s+/).slice(0, 4).join(" ")); if (short && !joined) run.push(x); else flush(); });
    flush();
    ss.forEach((x) => { if (SIGNPOST.test(x)) out.push({ id: b.id, line: x, why: "says nothing: it only points at what comes next, or talks about our research. Cut it, or replace it with the fact or point itself" }); });
    // a block that opens by announcing its topic instead of telling it
    const first = ss[0] || "";
    if (wordsIn(first) <= 10 && !/\d/.test(first) && !/^our (view|take)\b/i.test(first) && /\b(is|are|comes?|turns?|rests?|matters?|remains?|starts?|begins?|hinges?|centers?|lies)\b/i.test(first))
      out.push({ id: b.id, line: first, why: "opens by announcing the block's topic instead of telling it. Start with the fact itself" });
    ss.forEach((x) => { if (/\b(a |one )?(correction|correcting|to correct|to clarify|clarification|for the record)\b/i.test(x)) out.push({ id: b.id, line: x, why: "announces a correction. State the right fact with who says so, and nothing about correcting" }); });
    ss.forEach((x) => { if (/\b(reporting|reports) (on [^,.]{0,40})?(says?|suggests?|indicates?)\b|\bremains? unclear\b/i.test(x)) out.push({ id: b.id, line: x, why: "vague: name who reported it, or leave it out" }); });
    ss.forEach((x) => { if (CITE.test(x)) out.push({ id: b.id, line: x, why: "a legal citation on air (section number, case name). Say what the law or ruling does to people instead" }); });
    ss.forEach((x) => { if (/\b(tonight|this evening|good evening)\b/i.test(x)) out.push({ id: b.id, line: x, why: "a YouTube video is watched any time: no 'tonight' or 'this evening'" }); });
  });
  // the same date or figure said again and again
  const all = ((vo && vo.blocks) || []).filter((b) => b.type === "vo");
  const seen = new Map();
  all.forEach((b) => (String(b.text).match(DATEISH) || []).forEach((m) => { const k = m.toLowerCase().replace(/,?\s+\d{4}$/, ""); if (!seen.has(k)) seen.set(k, []); seen.get(k).push(b.id); }));
  seen.forEach((ids, k) => { if (ids.length > 2) out.push({ id: ids[ids.length - 1], line: k, why: `said ${ids.length} times. Say it once (twice at most, to land the ending) and cut the rest` }); });
  return out;
}

export function narrationFlaws(vo, fmt = "explainer", source = "") {
  const out = [...listyFlaws(vo)];
  if (fmt === "article") out.push(...articleFlaws(vo, source));
  const blocks = (vo && vo.blocks) || [];
  const firstVo = blocks.find((b) => b.type === "vo");
  blocks.forEach((b, i) => {
    if (b.type !== "vo") return;
    const ss = sentencesIn(b.text);
    const prev = blocks[i - 1];
    const afterClip = (prev && prev.type === "clip") || (i === 0 && vo.coldOpen && (vo.coldOpen.quote || vo.coldOpen.startsWith));
    if (afterClip && ss[0] && /^(that was|that's|that is|those were|you just heard|you heard|we just heard|there,?\s)/i.test(ss[0]))
      out.push({ id: b.id, line: ss[0], why: "re-introduces the speaker of the clip that just played — the nameplate already names them" });
    ss.forEach((x, k) => {
      if (/^(first|second|next|now|so first)\s*,/i.test(x) || /\b(let'?s (take a )?(look|start|begin|turn|dig)|here'?s what we know|in this video|before we get to)\b/i.test(x))
        out.push({ id: b.id, line: x, why: "signposting — just tell the next thing" });
      if (/^(according to\s+)?(nbc|cbs|abc|cnn|fox|msnbc|reuters|the associated press|ap|bbc|the new york times|the washington post|[A-Z][\w.]*(\s[A-Z][\w.]*)?\s(news|times|post|journal))\b[^.?!]{0,30}\b(reports?|reported|says|said|confirmed|learned)\s+that\b/i.test(x))
        out.push({ id: b.id, line: x, why: "leads with the outlet — lead with the fact, short attribution after" });
      if (/\?\s*$/.test(x) && ss[k + 1] && /\b(the answer|it turns out|turns out|the source (is|was)|the culprit)\b/i.test(ss[k + 1]))
        out.push({ id: b.id, line: `${x} ${ss[k + 1]}`, why: "asks a question and answers it in the next sentence — hold the answer for the payoff" });
    });
    // an open question can be asked ("Where is it coming from?") or stated ("nobody could say where it was coming from")
    const opensQuestion = (x) => /\?\s*["”’]?$/.test(x)
      || /\b(nobody|no one|no-one)\b[^.]*\b(knew|knows|could|can|has|had|was able)\b/i.test(x)
      || /\b(the question|the mystery|a mystery|unanswered|unclear|unknown|still (don'?t|do not) know|not yet (known|clear|confirmed)|yet to be (determined|confirmed|explained)|remains to be seen|no explanation)\b/i.test(x)
      || /\b(nobody|no one)\b/i.test(x) && /\b(where|why|how|what|who|when)\b/i.test(x);
    if (fmt !== "segment" && fmt !== "article" && fmt !== "clipAnalysis" && b === firstVo && ss.length && !ss.some(opensQuestion))
      out.push({ id: b.id, line: ss[ss.length - 1], why: "the first narration never opens the video's question" });
    ss.forEach((x) => {
      if (/\b(anchors?|hosts?|panel(ists)?|commentators?|pundits?)\b[^.?!]{0,40}\b(on air|on the air|on set)\b|\bon air\b|\bthe panel (noted|said|called|agreed)\b/i.test(x))
        out.push({ id: b.id, line: x, why: "talks about the broadcast instead of telling the story — make the point itself, or credit one named person" });
    });
    // the first narration carries on from the cold open: it never says again what the anchor just said
    if (b === firstVo && vo.coldOpen && vo.coldOpen.quote && ss[0]) {
      const content = (t) => new Set(String(t).toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter((w) => w.length > 3));
      const said = content(vo.coldOpen.quote), first = [...content(ss[0])];
      if (first.length >= 4 && first.filter((w) => said.has(w)).length / first.length >= 0.5)
        out.push({ id: b.id, line: ss[0], why: `repeats what the anchor said in the cold open; pick up where they stop ("${String(vo.coldOpen.lastLine || vo.coldOpen.quote).slice(-120)}") with the next fact` });
    }
    if (b === firstVo && /\b(the answer is|the answer:|it turns out)\b/i.test(b.text))
      out.push({ id: b.id, line: ss.find((x) => /\b(the answer|it turns out)\b/i.test(x)) || "", why: "gives away the video's answer in the first narration" });
  });
  // questions as a rhythm: the viewer asked outright more than three times, or a question ending block after block
  const vos = blocks.filter((b) => b.type === "vo");
  const qs = vos.flatMap((b) => sentencesIn(b.text).filter((x) => /\?\s*["”’]?$/.test(x)).map((x) => ({ id: b.id, line: x })));
  if (qs.length > 3) qs.slice(3).forEach((q) => out.push({ ...q, why: `the ${qs.length} questions to the viewer turn into a rhythm; keep the main one and at most two more, and carry the rest as statements` }));
  const enders = vos.filter((b) => { const ss = sentencesIn(b.text); return ss.length && /\?\s*["”’]?$/.test(ss[ss.length - 1]); });
  if (enders.length >= 3) enders.slice(1).forEach((b) => { const ss = sentencesIn(b.text); if (!out.some((o) => o.line === ss[ss.length - 1])) out.push({ id: b.id, line: ss[ss.length - 1], why: "another block ending on a question — end on a fact or a step of reasoning that leans forward" }); });
  return out;
}
// An article video: lines lifted from the article, questions and teasers at block ends, and an opinion
// handed back to the outlet. Free checks, run before and after the rewrite.
function articleFlaws(vo, source) {
  const out = [];
  const words = (t) => String(t || "").toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9'$% ]+/g, " ").split(/\s+/).filter(Boolean);
  const src = words(source), grams = new Set();
  for (let i = 0; i + 8 <= src.length; i++) grams.add(src.slice(i, i + 8).join(" "));
  const vos = ((vo && vo.blocks) || []).filter((b) => b.type === "vo");
  vos.forEach((b, bi) => {
    const ss = sentencesIn(b.text);
    ss.forEach((x) => {
      const w = words(x);
      for (let i = 0; i + 8 <= w.length; i++) if (grams.has(w.slice(i, i + 8).join(" "))) { out.push({ id: b.id, line: x, why: "copied from the article almost word for word: say it in our own words" }); break; }
      if (/\b(argues?|argued|contends?|editorial (board )?(says|argues|notes)|(the )?(journal|times|post|editorial)'?s? (reading|view|argument)|not a settled fact|in (its|their) view)\b/i.test(x))
        out.push({ id: b.id, line: x, why: "hands the argument back to the outlet: say it as our own view, plainly" });
    });
    const lastS = ss[ss.length - 1] || "";
    if (/\?\s*["”’]?$/.test(lastS)) out.push({ id: b.id, line: lastS, why: "ends on a question: end on the block's strongest fact or point" });
    else if (bi < vos.length - 1 && /\b(goes back to|comes down to|the real question|here'?s why|that'?s where|which brings us|more on that|but there'?s more)\b/i.test(lastS))
      out.push({ id: b.id, line: lastS, why: "a teaser for the next block: end on this block's own point" });
  });
  return out;
}
const flawText = (flaws) => flaws.map((f) => `[${f.id}] "${f.line}" — ${f.why}`).join("\n");

async function reviewRetention({ vo, transcript, apiKey, model, onStatus, signal, mustFix = [], extra = "", fmt = "" }) {
  const news = fmt === "segment";
  const parts = [];
  if (vo.coldOpen && (vo.coldOpen.quote || vo.coldOpen.startsWith)) parts.push(`[open] COLD OPEN — ${vo.coldOpen.speaker || ""}: "${vo.coldOpen.quote || vo.coldOpen.startsWith}"`);
  vo.blocks.forEach((b) => parts.push(b.type === "vo"
    ? `[${b.id}] VOICE-OVER (${b.label || ""}; about ${Math.round(wordsIn(b.text) / 2.5)}s)\n${b.text}`
    : `[${b.id}] SOURCE CLIP — ${b.speaker || ""} (about ${Math.round(wordsIn(b.quote || "") / 2.5)}s): "${b.quote || b.startsWith || ""}"`));
  const story = news ? (researchText(vo) ? `${researchText(vo).trim()}\n\n` : "") : vo.story ? `THE STORY IT MEANS TO TELL\nInsight: ${vo.story.insight || ""}\nQuestion: ${vo.story.question || ""}\nPromise: ${vo.story.promise || ""}\nArc: ${(vo.story.arc || []).join(" → ")}${researchText(vo)}\n\n` : "";
  onStatus && onStatus({ phase: "writing", field: "Reading it as a viewer would…", labels: [] });
  const { parsed } = await streamAndParse({
    system: news ? NEWS_REVIEW_RULES : RETENTION_RULES,
    messages: [{ role: "user", content: `${extra ? `${extra.trim()}\n\n` : ""}${story}THE SCRIPT, IN ORDER:\n\n${parts.join("\n\n")}${mustFix.length ? `\n\nLINES THAT MUST BE FIXED (each one breaks a hard rule):\n${flawText(mustFix)}` : ""}\n\nTHE SOURCE TRANSCRIPT (for facts only):\n${String(transcript || "").slice(0, 40000)}` }],
    model, apiKey, maxTokens: 16000, maxSearches: 0, signal, stage: "Retention review",
  });
  return parsed && Array.isArray(parsed.map) ? parsed : null;
}

// The Explainer Desk's short: its own vertical script, written to send
// viewers to the long video (linked from the short).
const SHORT_RULES = `You write a vertical YouTube Short (9:16) for a news channel, from a long explainer video's finished script. The app voices it and animates it itself, so you write the words and fill in a small form for each line.
  - FIFTEEN SECONDS AT MOST: 28 to 38 words in all, in three or four lines. Count them.
  - ONE PIECE, NOT A SUMMARY: the single strongest thread of the story (one number, one contradiction, one consequence), told fast. Never walk through the long video.
  - THE HOOK, the first line: the most surprising true fact, said in under three seconds. No greeting, no "did you know", no question.
  - THE LAST LINE sends them to the long video by naming something specific the long video really contains and the Short left out: "How Illinois parents stopped the same bill is in the full video." Never promise the long video "answers" a question unless its script states that answer plainly. No question in the last line.
  - Only facts in the script. The long video's view is our view: say it plainly as ours, never "the Journal says" or "critics argue". Never start a line with "Yet" or "But" unless it really contradicts the line before.
  - A death, a child or a crime is told in plain facts with no dramatic framing, and its pictures never show the victim, a news headline about the death, or a reenactment.
  - FOR EACH LINE, THE SCREEN:
    "big": the line's key words in capitals for the screen, two or three short rows of at most 14 characters each (["A DOCTOR'S", "NOTE TO", "HOME-SCHOOL"]); "hl": the index of the one row on an orange block.
    "shape": the dot picture that makes the line's point, with its real numbers from the script:
      "count" with "n" (how many: 8 calls → 8; for big numbers, n is the number of dots and "label" says what each stands for);
      "oneOf" with "of" (one out of how many: 1 of 50 states → 50);
      "window" with "n" and "of" (a part of a whole or a span: 30 of 35 days);
      "timeline" with "n" (things one after another);
      "compare" with "a" and "b" (two amounts side by side);
      "none" when no number or rule fits (the last line is always "none").
    "label": at most five words under the shape ("EXAM WITHIN 30 DAYS"), or empty.
    Never invent a number for a shape: use "none" instead.
  - The picture for each line, for an editor who wants to add a photo: "show" and two or three searches (three to six words, the exact names; where: "images", "video", "news" or "x"). Search for the real thing in this story (the named person, the building, the event, the document), never a generic scene or a logo.
Return ONLY JSON: { "title": "the Short's title, under 60 characters", "headline": "the strip's headline, at most 6 words", "lines": [ { "say": "", "big": [""], "hl": [0], "shape": "count", "n": 0, "of": 0, "a": 0, "b": 0, "label": "", "show": "", "look": { "frame": "how close (face close-up, head and shoulders, wide)", "detail": "who exactly, their expression or action, which way they face, the background", "when": "the event and date it must come from", "avoid": "what would be the wrong picture (an old portrait, someone else, stock)", "else": "the next best picture" }, "find": [ { "q": "", "where": "images" } ] } ], "pinnedComment": "one line pointing to the full video" }`;

// THE MORPHING ANIMATION: the beats of one continuous house graphic under the voice-over. The app draws it;
// this only fills in a form per beat. Free checks after: numbers must be in the script, the layout changes at
// most once every two beats, every voice-over block starts a beat.
const MORPH_RULES = `You plan the beats of a morphing animation that runs under a news explainer's whole voice-over. The app draws it from a fixed template: a picture window (the editor's footage) and a set of orange dots that morph into a new shape at each beat, with a big number and a short label. You only fill in a form for each beat.
Make one beat for each point the narration makes, usually two or three per voice-over block, starting at the first words of the point. Each beat:
  "block": the voice-over block id; "at": the exact words where the beat starts, copied from that block's text;
  "layout": "column" (the picture in a window on the left, the dots on the right: the default), "overprint" (the picture full frame, the dots over its darkened right side: for a strong wide picture), "letterbox" (a wide band of picture on top, the dots in a long row below: for a row of many or a long line of events). Change the layout at most once every two beats;
  "shape" and its numbers, from the narration only, never invented:
    "count" with "n" (how many; for big numbers, n is how many dots and "unit" says what one dot stands for, e.g. 60 dots, "Each dot = 25,000 students"),
    "oneOf" with "of" (one out of how many: 1 of 50 states),
    "window" with "n" and "of" (a part of a whole or a span: 30 of 35 days),
    "timeline" with "n" (things one after another: 8 police calls),
    "steps" with "n" (a process in stages: a bill's 4 steps),
    "compare" with "a" and "b" (two amounts side by side),
    "sides" with "a" and "b" (two groups against each other),
    "flow" (something moving from one place to another: money, forms, people),
    "none" (no number or rule in this point: the dots rest quietly);
  "big": the figure as said, at most 6 characters ("1.5M", "30", "1 OF 50", "$4.2B"), or empty;
  "label": at most 4 words saying what the figure or shape is ("STUDENTS ELIGIBLE", "EXAM WITHIN 30 DAYS");
  "unit": what one dot stands for, when the dots don't count one-to-one, else empty.
Return ONLY JSON: { "beats": [ { "block": "", "at": "", "layout": "column", "shape": "count", "n": 0, "of": 0, "a": 0, "b": 0, "big": "", "label": "", "unit": "" } ] }`;

async function morphBeats({ vo, apiKey, model, signal, source = "" }) {
  const blocks = (vo.blocks || []).filter((b) => b.type === "vo");
  if (!blocks.length) return null;
  const { parsed } = await streamAndParse({ system: MORPH_RULES, messages: [{ role: "user", content: blocks.map((b) => `[${b.id}] ${b.text}`).join("\n\n") }], model, apiKey, maxTokens: 5000, maxSearches: 0, signal, stage: "Morphing animation" });
  // the script says numbers in words, so a figure is checked against the script and the source it came from
  const script = `${blocks.map((b) => b.text).join(" ")} ${source}`.toLowerCase();
  const digits = (t) => (String(t || "").match(/\d[\d.,]*/g) || []).map((d) => d.replace(/[.,]+$/, ""));
  const SH = new Set(["count", "oneOf", "window", "timeline", "steps", "compare", "sides", "flow", "none"]), LY = new Set(["column", "overprint", "letterbox"]);
  let beats = (parsed && Array.isArray(parsed.beats) ? parsed.beats : []).filter((x) => x && blocks.some((b) => b.id === x.block)).map((x) => ({
    block: x.block, at: String(x.at || ""), layout: LY.has(x.layout) ? x.layout : "column", shape: SH.has(x.shape) ? x.shape : "none",
    n: +x.n || 0, of: +x.of || 0, a: +x.a || 0, b: +x.b || 0, big: String(x.big || "").toUpperCase().slice(0, 8), label: String(x.label || "").toUpperCase().slice(0, 32), unit: String(x.unit || "").slice(0, 40),
  }));
  // a figure that isn't in the script (as digits) is dropped rather than shown
  beats.forEach((x) => { const d = digits(x.big); if (d.length && !d.every((v) => script.includes(v.replace(/,/g, "")) || script.includes(v))) { x.big = ""; } });
  // every block starts a beat
  blocks.forEach((b) => { if (!beats.some((x) => x.block === b.id)) beats.push({ block: b.id, at: "", layout: "column", shape: "none", n: 0, of: 0, a: 0, b: 0, big: "", label: "", unit: "" }); });
  const order = new Map(blocks.map((b, i) => [b.id, i]));
  beats.sort((p, q) => order.get(p.block) - order.get(q.block) || blocks[order.get(p.block)].text.indexOf(p.at) - blocks[order.get(q.block)].text.indexOf(q.at));
  // the layout changes at most once every two beats
  for (let i = 1; i < beats.length; i++) if (beats[i].layout !== beats[i - 1].layout && i >= 2 && beats[i - 1].layout !== beats[i - 2].layout) beats[i].layout = beats[i - 1].layout;
  return beats.length ? { beats } : null;
}

async function shortScript({ vo, meta, apiKey, model, signal, fmt = "explainer" }) {
  const system = SHORT_RULES + (fmt === "article" ? "\n  - The source was an article: never copy its wording, and if it was an opinion piece its argument is our view, said plainly." : "");
  const messages = [{ role: "user", content: `THE LONG VIDEO: ${(meta && (meta.titleDescriptive || meta.titleQuote)) || vo.angle || ""}\n\nITS SCRIPT:\n\n${scriptText(vo)}` }];
  let { parsed, text } = await streamAndParse({ system, messages, model, apiKey, maxTokens: 4000, maxSearches: 0, signal, stage: "Vertical short" });
  const count = (p) => ((p && p.lines) || []).reduce((a, l) => a + String((l && l.say) || "").split(/\s+/).filter(Boolean).length, 0);
  // fifteen seconds is about 38 words: one cut if it runs long
  if (parsed && count(parsed) > 40) {
    const again = await streamAndParse({ system, messages: [...messages, { role: "assistant", content: text }, { role: "user", content: `That is ${count(parsed)} words; the Short is fifteen seconds, 38 words at most. Cut it to 28 to 38 words, keeping the hook and the last line. Return the complete JSON again.` }], model, apiKey, maxTokens: 4000, maxSearches: 0, signal, stage: "Vertical short: cut to 15 seconds" });
    if (again.parsed && Array.isArray(again.parsed.lines) && again.parsed.lines.length) parsed = again.parsed;
  }
  if (!parsed || !Array.isArray(parsed.lines) || !parsed.lines.length) return null;
  const SHAPES = new Set(["count", "oneOf", "window", "timeline", "compare", "none"]);
  const lines = parsed.lines.filter((l) => l && l.say).map((l, i, all) => ({
    say: String(l.say),
    big: (Array.isArray(l.big) ? l.big : []).map((x) => String(x || "").toUpperCase().trim()).filter(Boolean).slice(0, 3),
    hl: (Array.isArray(l.hl) ? l.hl : []).map((x) => +x).filter((x) => Number.isInteger(x)),
    shape: i === all.length - 1 ? "none" : SHAPES.has(l.shape) ? l.shape : "none",
    n: +l.n || 0, of: +l.of || 0, a: +l.a || 0, b: +l.b || 0,
    label: String(l.label || "").slice(0, 40),
    onScreen: (Array.isArray(l.big) ? l.big.join(" ") : ""),
    show: String(l.show || ""),
    look: l.look && typeof l.look === "object" ? l.look : null,
    find: Array.isArray(l.find) ? l.find.filter((f) => f && f.q).slice(0, 3) : [],
  }));
  return { title: String(parsed.title || ""), headline: String(parsed.headline || parsed.title || ""), pinnedComment: String(parsed.pinnedComment || ""), words: count({ lines }), lines };
}

export async function generateVoiceover({ mode = "standard", designFree = false, ...opts }) {
  const plan = { ...voPlanFor(mode, opts.model || "claude-sonnet-5"), free: !!designFree };
  const meter = startMeter();
  let out;
  try { out = await voiceoverRun({ ...opts, plan }); }
  finally { meter.stop(); }
  // the package's real cost: every call it made, by stage
  if (out && out.stats) out.stats = { ...out.stats, mode: plan.mode, cost: meterSummary(meter.calls) };
  return out;
}

// ---- Haiku step by step ------------------------------------------------------
// A small model does much better with one clear job per call and an example to
// copy. The single script call is split: research plan, research, angle, then
// the plan and draft (the usual script call, with research and angle given),
// then the writer, and a review only where the free checks find problems.

const STEP_PLAN_RULES = `You prepare the research for a YouTube explainer about a news story. You get the source (usually a broadcast transcript) and its context. Write nothing for the video yet: work out what the video needs to find out.

Return ONLY JSON:
{
  "happened": "three to five sentences: what actually happened, established facts only",
  "people": [ { "name": "full name", "role": "who they are in this story" } ],
  "loose": [ "questions the broadcast raised but never answered" ],
  "questions": [ { "ask": "a specific research question", "why": "how the answer could deepen the video", "search": "the web search to run, specific: names, institutions, numbers, year" } ]
}

QUESTIONS: up to SIX, each a different kind, each specific to this story (never generic):
  1. Precedent: how often has this happened, when was the last time, how did that go?
  2. Mechanism: how does the process, law or institution actually work here?
  3. The players: what have the key people said or done on this before; what do they gain or risk?
  4. The explanations: why did it happen, according to the people involved, their critics and serious analysts?
  5. What's next: the next decision, its date, who makes it?
  6. The overlooked detail: the thing the broadcast mentioned in passing that might really be the story.`;

const STEP_RESEARCH_RULES = `You are a news researcher. Run one web search for each question you're given (no more searches than that), read the results, and record what you find.

  - Only facts stated in the results, exactly as stated. Never fill a gap from memory.
  - Each finding names its source as a viewer would read it (the publication or official body) and its page.
  - Prefer the strongest sources: official records, wire services, major newspapers, the people themselves on the record.
  - If a search finds nothing useful, say so for that question.

Return ONLY JSON:
{ "research": [ { "question": 1, "finding": "one fact or context point, stated exactly", "source": "publication", "url": "page" } ], "gaps": [ "questions nothing answered" ] }`;

const STEP_ANGLE_RULES = `You choose the angle for a YouTube explainer about a news story. The channel's viewers are politically curious and have usually seen the headline. They stay for what the original broadcast didn't give them: context, a pattern, a reason, a consequence, a sharp question answered with evidence.

THE TEST for an angle: if someone had watched the original broadcast in full, would they still learn something from a video built on it?

Kinds of strong angle: the real puzzle (the event doesn't add up on its face, and the video works out why); the pattern it fits or breaks; the mechanism that changes how it looks; the incentives (who gains, who loses, why each player acted); the overlooked detail that is really the story; what the event reveals about power, a party or an institution.

AN EXAMPLE OF THE STANDARD (an invented story, to show the difference; never use its details):
  Source: a broadcast reports that a city council voted nine to nothing to approve a stadium after months of protest.
  Weak angle: "The council approved the stadium despite protests." A broadcast viewer learns nothing.
  Strong angle: "Why a council that fought the stadium for months approved it unanimously." Insight: a new state law would have let the governor approve it anyway, so the vote was the council's last chance to attach conditions, and the conditions it attached are the real story. Evidence: the state law (research), the conditions (research), the council members' earlier statements (research), the vote (source).

Propose THREE genuinely different angles, built only on the source and the research. Score each from 1 to 10 on: new to someone who saw the broadcast; carried by real evidence; a question a curious viewer would want answered. Choose the best.

Return ONLY JSON:
{ "angles": [ { "angle": "one line", "insight": "what a broadcast viewer still learns", "question": "the main question the video answers", "evidence": [ "the facts that carry it, each marked (source) or (research)" ], "explanations": [ "for a 'why' question: each explanation on the record, whose it is" ], "score": 0 } ], "chosen": 0, "why": "one line" }`;

const STEP_WRITE_EXAMPLE = `

AN EXAMPLE OF THE DEPTH WANTED (an invented story; never use its details):
  RECAP (wrong): "The council voted nine to nothing to approve the stadium. Protesters had opposed it for months. Council member Ruiz voted yes. What happens now?"
  ANALYSIS (right): "Nine to nothing, from a council that had blocked the stadium three times. The reason sits in a law the state passed in March: if the council said no again, the governor could approve the stadium himself, with no conditions at all. Read that way, the vote wasn't a surrender. It was the last moment the council could still set terms, and the terms it set are where this story is really going."
  The right version gives a fact, the context that explains it, and a clearly labelled reading of what it means, and it ends leaning forward without asking a question.`;

async function stepsDraft({ history, apiKey, plan, onStatus, signal, noSearch, transcript, fixedAngle = null, fmt = "explainer" }) {
  const ask = (system, content, stage, o = {}) => streamAndParse({ system, messages: [{ role: "user", content }], model: plan.script, apiKey, maxTokens: o.maxTokens || 16000, maxSearches: o.maxSearches || 0, signal, stage, onStatus: o.onStatus });
  const source = typeof history[history.length - 1]?.content === "string" ? history[history.length - 1].content : JSON.stringify(history[history.length - 1]?.content || "");
  const say = (field) => onStatus && onStatus({ phase: "writing", field, labels: [] });

  say("Working out what to research…");
  const { parsed: rp } = await ask(STEP_PLAN_RULES, source, "Step 1: research plan");
  const questions = (rp && Array.isArray(rp.questions) ? rp.questions : []).filter((q) => q && q.ask).slice(0, plan.searches || 6);

  let research = [], gaps = [], searchCount = 0;
  if (!noSearch && questions.length) {
    say(`Researching ${questions.length} questions…`);
    const r = await ask(STEP_RESEARCH_RULES, `THE STORY\n${(rp && rp.happened) || ""}\n\nQUESTIONS (one search each):\n${questions.map((q, i) => `${i + 1}. ${q.ask}\n   search: ${q.search || q.ask}`).join("\n")}`, "Step 2: research", { maxSearches: questions.length, onStatus });
    searchCount = r.searchCount || 0;
    research = (r.parsed && Array.isArray(r.parsed.research) ? r.parsed.research : []).filter((x) => x && x.finding).slice(0, 40);
    gaps = (r.parsed && Array.isArray(r.parsed.gaps)) ? r.parsed.gaps : [];
  }
  const findings = research.length ? research.map((x) => `  - ${x.finding}${x.source ? ` (${x.source})` : ""}`).join("\n") : "  (none: search was off or found nothing; work from the source)";

  say("Choosing the angle…");
  const { parsed: ang } = fixedAngle ? { parsed: { angles: [{ angle: fixedAngle.story, insight: fixedAngle.promise, score: 10 }], chosen: 0 } } : await ask(STEP_ANGLE_RULES, `THE SOURCE AND ITS CONTEXT:\n${source.slice(0, 60000)}\n\nWHAT HAPPENED: ${(rp && rp.happened) || ""}\nLOOSE ENDS THE BROADCAST LEFT: ${((rp && rp.loose) || []).join(" | ")}\n\nRESEARCH:\n${findings}`, "Step 3: angle", { maxTokens: 8000 });
  const angles = ang && Array.isArray(ang.angles) ? ang.angles : [];
  const chosen = angles[Math.max(0, Math.min(angles.length - 1, +((ang && ang.chosen) || 0)))] || null;

  say("Planning the story and drafting it…");
  const decided = `\n\nRESEARCH (already done: don't search; use these facts, credited, alongside the source):\n${findings}${gaps.length ? `\nNot found: ${gaps.join(" | ")}` : ""}${chosen ? `\n\nTHE ANGLE (decided: build the whole video on it):\nAngle: ${chosen.angle || ""}\nInsight: ${chosen.insight || ""}\nMain question: ${chosen.question || ""}\nEvidence: ${(chosen.evidence || []).join(" | ")}${(chosen.explanations || []).length ? `\nExplanations to weigh fairly: ${chosen.explanations.join(" | ")}` : ""}` : ""}\n\nCopy the research list into "research" in your reply.`;
  const msgs = history.slice(0, -1).concat([{ role: "user", content: `${source}${decided}` }]);
  const out = await streamAndParse({ system: voSystem(fmt), messages: msgs, model: plan.script, apiKey, maxTokens: 64000, maxSearches: 0, onStatus, signal, stage: "Step 4: outline and draft" });
  if (out.parsed && typeof out.parsed === "object") {
    if (!Array.isArray(out.parsed.research) || !out.parsed.research.length) out.parsed.research = research;
    if (out.parsed.voiceover && chosen) {
      out.parsed.voiceover.story = out.parsed.voiceover.story || {};
      if (!out.parsed.voiceover.story.insight) out.parsed.voiceover.story.insight = chosen.insight || "";
      out.parsed.voiceover.angles = angles.map((a) => ({ angle: a.angle, insight: a.insight, score: a.score }));
    }
  }
  return { ...out, searchCount };
}

// which kind of voice-over run this is: the format each pass writes to
export const voFormatOf = (task) => (!task ? "explainer" : task.outputType === "segment" ? "segment" : task.voFormat === "clipAnalysis" ? "clipAnalysis" : task.sourceKind === "article" ? "article" : "explainer");
const FORMAT_TEXT = { segment: () => NEWS_SEGMENT_FORMAT, article: () => ARTICLE_FORMAT, clipAnalysis: () => CLIP_ANALYSIS_FORMAT };
const formatNote = (fmt) => (FORMAT_TEXT[fmt] ? `\n\nTHIS VIDEO'S FORMAT (it overrides the general rules where they differ):\n${FORMAT_TEXT[fmt]()}` : "");

// What the run has made so far, for the live screen: the package, the script's outline, the visuals
const thumbWords = (t) => (t && typeof t === "object" ? Object.entries(t).filter(([k, v]) => k !== "layout" && k !== "photos" && typeof v === "string" && v.trim()).map(([, v]) => v.trim()).join(" · ") : "");
function shapeOf(vo) {
  const blocks = (vo.blocks || []).map((b) => (b.type === "clip" ? { type: "clip", speaker: b.speaker || "", text: String(b.quote || b.startsWith || "").slice(0, 140) } : { type: "vo", text: String(b.text || "").slice(0, 160), words: wordsIn(b.text) }));
  const words = blocks.filter((b) => b.type === "vo").reduce((t, b) => t + b.words, 0);
  return { blocks, words, clips: blocks.filter((b) => b.type === "clip").length };
}

// Hill Desk: one pass that cuts the narration to its word budget, keeping the strongest facts and our view
async function tightenNarration({ vo, budget, apiKey, model, signal }) {
  const vos = vo.blocks.filter((b) => b.type === "vo");
  const first = vo.blocks[0] && vo.blocks[0].type === "vo" ? vo.blocks[0].id : null;
  const user = `The narration below is over its budget. Cut it to at most ${budget.total} words in total${first ? ` (the setup, ${first}, at most ${budget.setup})` : ""}. Keep the most important facts, the channel's view and the strongest point on the other side; drop repetition, hedging, lists of attributions and anything the clip already shows. Same voice, short declarative sentences. Do not add facts.

${vos.map((b) => `[${b.id}] (${wordsIn(b.text)} words)\n${b.text}`).join("\n\n")}

Return ONLY JSON: { "blocks": [ { "id": "b1", "text": "..." } ] } with every id above.`;
  const { parsed } = await streamAndParse({ system: "You are a news editor cutting a script to time. Return only JSON.", messages: [{ role: "user", content: user }], model, apiKey, maxTokens: 4000, maxSearches: 0, signal, stage: "Cutting to the word budget" });
  const out = {};
  (parsed && Array.isArray(parsed.blocks) ? parsed.blocks : []).forEach((x) => { if (x && x.id && typeof x.text === "string" && x.text.trim()) out[x.id] = x.text.trim(); });
  return Object.keys(out).length ? out : null;
}

async function voiceoverRun({ history = [], apiKey, plan, onStatus, signal, noSearch = false, transcript = "", title = "", task = null }) {
  const model = plan.think;
  const fmt = voFormatOf(task);
  // an article is paraphrased, not researched: no searches, no research steps
  if (fmt === "article") { noSearch = true; plan = { ...plan, steps: false }; }
  // the stages of the run, for the live progress view
  const stage = (key, state) => onStatus && onStatus({ phase: "stage", key, state });
  stage("script", "active");
  // the package first: what this video is (or the one the editor chose from the candidates)
  let packages = null;
  if (task && task.forcedPackage) packages = { candidates: task.packageCandidates || [task.forcedPackage], chosen: Math.max(0, (task.packageCandidates || []).findIndex((c) => c && c.title === task.forcedPackage.title)), why: "Chosen by the editor." };
  else {
    try {
      onStatus && onStatus({ phase: "writing", field: "Deciding what this video is: its thumbnail, title and story…", labels: [] });
      const last = history[history.length - 1];
      packages = await planPackages({ source: typeof (last && last.content) === "string" ? last.content : JSON.stringify((last && last.content) || ""), fmt, apiKey, model: plan.script, signal, onStatus, noSearch });
    } catch (e) { if (e && (e.cancelled || e.name === "AbortError")) throw e; packages = null; }
  }
  const pick = packages ? packages.candidates[packages.chosen] : null;
  if (pick) onStatus && onStatus({ phase: "shape", key: "package", value: { title: pick.title || "", thumb: thumbWords(pick.thumb), layout: (pick.thumb && pick.thumb.layout) || "", promise: pick.promise || pick.story || "", others: packages.candidates.length - 1 } });
  if (pick && history.length) {
    const last = history[history.length - 1];
    history = [...history.slice(0, -1), { ...last, content: `${typeof last.content === "string" ? last.content : JSON.stringify(last.content)}${packageBrief(pick, fmt)}` }];
  }
  // the script knows today's date (for "this week", for what is still current, for the fact check)
  if (history.length) {
    const last = history[history.length - 1];
    if (typeof last.content === "string" && !last.content.startsWith("TODAY:")) history = [...history.slice(0, -1), { ...last, content: `TODAY: ${todayIs()}\n\n${last.content}` }];
  }
  const { parsed, text, truncated, searchCount, cacheInfo, stats } = plan.steps
    ? await stepsDraft({ history, apiKey, plan, onStatus, signal, noSearch, transcript, fixedAngle: pick, fmt })
    : await streamAndParse({
      system: voSystem(fmt), messages: history, model: plan.script, apiKey,
      // research is where the depth comes from: up to ten searches (about a cent each)
      maxTokens: 64000, maxSearches: noSearch ? 0 : fmt === "segment" ? 5 : 10, onStatus, signal, stage: "Script draft",
    });
  if (parsed && parsed.voiceover && Array.isArray(parsed.voiceover.blocks)) {
    const vo = parsed.voiceover;
    if (packages) { vo.packages = packages.candidates; vo.packageChosen = packages.chosen; vo.packageWhy = packages.why; vo.package = pick; }
    if (Array.isArray(parsed.research)) vo.research = parsed.research.filter((x) => x && x.finding).slice(0, 40);
    // where the auto-made transcript misheard a number or name (the sources win), for the editor
    const mh = Array.isArray(parsed.misheard) ? parsed.misheard : Array.isArray(vo.misheard) ? vo.misheard : [];
    vo.misheard = mh.filter((x) => x && x.heard && x.actual && String(x.heard).trim() !== String(x.actual).trim()).slice(0, 12);
    // an article has no footage to cut from: a clip or a cold open here could never play
    if (fmt === "article") { vo.blocks = vo.blocks.filter((b) => b && b.type !== "clip"); vo.coldOpen = null; }
    // Stable ids, so audio and script edits saved against a block survive reloads.
    vo.blocks = vo.blocks.filter((b) => b && (b.type === "vo" ? (b.text || "").trim() : (b.startsWith || b.quote || (task && task.rawFootage))))
      .map((b, i) => ({ ...b, type: b.type === "clip" ? "clip" : "vo", id: `b${i + 1}` }));
    // a clip starts where a thought starts, with the question it answers
    vo.blocks = vo.blocks.map((b) => (b.type === "clip" && !(task && task.rawFootage) ? snapClip(b, transcript) : b));
    // Hill Desk: [setup] [the whole moment, in full] [analysis]; no cold open, no narration inside the clip
    if (fmt === "clipAnalysis") {
      const rawFor = (task && task.rawFootage) || 0, tc = (t) => [Math.floor(t / 3600), Math.floor((t % 3600) / 60), Math.floor(t % 60)].map((n) => String(n).padStart(2, "0")).join(":");
      const given = vo.blocks.find((b) => b.type === "clip");
      const clips = rawFor ? [{ type: "clip", speaker: "", label: (given && given.label) || "The footage", startsWith: "", endsWith: "", timecode: `00:00:00 - ${tc(rawFor)}`, quote: "", why: "the footage, in full", full: true, whole: true }] : fullMoment(transcript);
      if (clips.length) {
        const firstClip = vo.blocks.findIndex((b) => b.type === "clip");
        const vos = vo.blocks.filter((b) => b.type === "vo");
        const setup = firstClip > 0 ? vo.blocks.slice(0, firstClip).filter((b) => b.type === "vo") : firstClip < 0 && rawFor && vos.length > 1 ? [vos[0]] : [];
        const after = vos.filter((b) => !setup.includes(b));
        const setupBlock = setup.length ? [{ ...setup[0], text: setup.map((b) => b.text).join(" ") }] : [];
        vo.blocks = [...setupBlock, ...clips, ...after].map((b, i) => ({ ...b, id: `b${i + 1}` }));
        vo.coldOpen = null;
      }
      vo.wordBudget = hillBudget(transcript, (task && task.rawFootage) || 0);
    }
    const fmtNote = formatNote(fmt) + (vo.wordBudget ? hillBudgetNote(vo.wordBudget) : "");
    onStatus && onStatus({ phase: "shape", key: "script", value: { ...shapeOf(vo), searches: searchCount || 0 } });
    // a broadcast source opens on the intro the writer was given (picked from the transcript before writing)
    const intro = broadcastSource(task) ? anchorIntro(cleanTranscript(transcript), { maxWords: fmt === "segment" ? 55 : 90 }) : null;
    if (intro) vo.coldOpen = { ...intro, why: (vo.coldOpen && vo.coldOpen.why) || intro.why };
    // the cold open starts on the story, not on the anchor's handoff into it ("We do want to get to some other news.")
    if (vo.coldOpen && vo.coldOpen.quote) {
      const ss = String(vo.coldOpen.quote).match(/[^.!?]+[.!?]+["”’]?|[^.!?]+$/g) || [];
      const HAND = /^\s*(we (do )?(want|need|have) to (get|turn|go|move)|turning (now )?to|let'?s (turn|go|get) to|in other news|also (tonight|today|this morning)|now (to|turning)|moving on|switching gears|we (now )?turn|and now)/i;
      let k = 0; while (k < ss.length - 1 && HAND.test(ss[k])) k += 1;
      if (k > 0) { const rest = ss.slice(k).join(" ").trim(); vo.coldOpen = { ...vo.coldOpen, quote: rest, startsWith: rest.split(/\s+/).slice(0, 8).join(" ") }; }
    }
    else if (vo.coldOpen && fmt !== "clipAnalysis") vo.coldOpen = dropHandoff(snapClip(vo.coldOpen, transcript, { withQuestion: false, maxWords: 60 }));
    // which source video each clip is really from: found by its words, whatever the model said
    const tagSource = (c) => { const src = sourceOf(transcript, c.startsWith || c.quote); return src && parseSources(transcript).length > 1 ? { ...c, source: src.id, sourceName: sourceLabel(src), sourceLink: src.link || "" } : c; };
    vo.blocks = vo.blocks.map((b) => (b.type === "clip" ? tagSource(b) : b));
    if (vo.coldOpen) vo.coldOpen = tagSource(vo.coldOpen);
    // The retention review: rewrite the stretches a viewer would leave on,
    // before anything is designed over them. If it fails, the script stands.
    // The writer rewrites all the narration from the plan; if it fails, the
    // first draft stands.
    try {
      stage("script", "done"); stage("writer", "active");
      const written = await writeNarration({ vo, transcript, apiKey, model: plan.writer, onStatus, signal, extra: (plan.steps && fmt !== "segment" ? STEP_WRITE_EXAMPLE : "") + (fmt === "segment" ? "" : fmtNote), fmt });
      if (written) {
        const byId = {};
        written.forEach((w) => { if (w && w.id && typeof w.text === "string" && wordsIn(w.text) >= 6) byId[w.id] = w.text.trim(); });
        vo.blocks = vo.blocks.map((b) => (b.type === "vo" && byId[b.id] ? { ...b, draft: b.text, text: byId[b.id] } : b));
      }
    } catch (e) { if (e && (e.cancelled || e.name === "AbortError")) throw e; }
    // Then the viewer's read; the mechanical checks run before and after it,
    // and anything still broken gets one more, narrower pass.
    try {
      const rewrote = new Set();
      const apply = (rev) => {
        const byId = {};
        (rev.rewrites || []).forEach((r) => { if (r && r.id && typeof r.text === "string" && r.text.trim()) byId[r.id] = r.text.trim(); });
        vo.blocks = vo.blocks.map((b) => (b.type === "vo" && byId[b.id] && wordsIn(byId[b.id]) >= 8 ? (rewrote.add(b.id), { ...b, text: byId[b.id], reviewed: true }) : b));
      };
      // the review rewrites narration, analysis included: the script's model, not the cheap one
      stage("writer", "done"); stage("review", "active");
      const first = narrationFlaws(vo, fmt, transcript);
      // step by step: the free checks decide; one targeted rewrite only where they find problems
      const noTease = fmt === "article" ? "\n\nTHIS IS AN ARTICLE VIDEO: fix only the listed lines. Never add a question, a teaser or a cliffhanger, and never hand an argument back to the outlet." : "";
      const rev = (plan.steps || fmt === "article") && !first.length ? null : await reviewRetention({ vo, transcript, apiKey, model: plan.writer, onStatus, signal, mustFix: first, extra: (fmt === "segment" ? "" : fmtNote) + noTease, fmt });
      if (rev) {
        apply(rev);
        vo.retention = { verdict: String(rev.verdict || ""), map: (rev.map || []).filter((m) => m && m.id).map((m) => ({ id: String(m.id), hold: ["strong", "ok", "weak"].includes(m.hold) ? m.hold : "ok", note: String(m.note || "") })), rewrote: [] };
      }
      const left = narrationFlaws(vo, fmt, transcript);
      // step by step keeps to one targeted rewrite; anything left is shown to the editor
      if (left.length && !plan.steps) {
        onStatus && onStatus({ phase: "writing", field: "Tightening the lines that still drag…", labels: [] });
        const again = await reviewRetention({ vo, transcript, apiKey, model: plan.writer, onStatus: null, signal, mustFix: left, extra: (fmt === "segment" ? "" : fmtNote) + noTease, fmt });
        if (again) apply(again);
      }
      if (vo.retention) vo.retention.rewrote = [...rewrote];
      const still = narrationFlaws(vo, fmt, transcript);
      if (still.length) vo.flaws = still;
    } catch (e) { if (e && (e.cancelled || e.name === "AbortError")) throw e; }

    // Hill Desk: the narration is held to its budget (about 20% of the video); over it, one cut
    if (vo.wordBudget) {
      try {
        const words = () => vo.blocks.filter((b) => b.type === "vo").reduce((t, b) => t + wordsIn(b.text), 0);
        if (words() > vo.wordBudget.total * 1.15) {
          onStatus && onStatus({ phase: "writing", field: "Cutting the narration to its budget…", labels: [] });
          const cut = await tightenNarration({ vo, budget: vo.wordBudget, apiKey, model: plan.writer, signal });
          if (cut) vo.blocks = vo.blocks.map((b) => (b.type === "vo" && cut[b.id] && wordsIn(cut[b.id]) >= 8 ? { ...b, text: cut[b.id] } : b));
        }
        vo.narrationWords = words();
      } catch (e) { if (e && (e.cancelled || e.name === "AbortError")) throw e; }
    }

    // Metadata from the finished script, written while the visuals are
    // planned. If it fails, the editor can regenerate each section.
    let metaNote = "";
    let metaErr = "";
    stage("writer", "done"); stage("review", "done");
    stage("meta", "active");
    const deliveryRun = deliveryPass({ vo, apiKey, model: plan.writer, signal, fmt }).catch((e) => { if (e && (e.cancelled || e.name === "AbortError")) throw e; return null; });
    const metaRun = voMetadata({ vo, transcript, task, apiKey, model, noSearch, signal, lean: plan.lean }).then((m) => { stage("meta", m ? "done" : "failed"); return m; }, (e) => { stage("meta", "failed"); throw e; }).catch((e) => {
      if (e && (e.cancelled || e.name === "AbortError")) throw e;
      metaErr = String((e && e.message) || e || "").split("\n")[0].slice(0, 160);
      return null;
    });
    // Second step: shots and animations for every sentence. If it fails, the
    // script still stands and the editor sees the blocks without visuals.
    let visualsNote = "";
    onStatus && onStatus({ phase: "shape", key: "script", value: { ...shapeOf(vo), searches: searchCount || 0, final: true } });
    try {
      stage("visuals", "active");
      const vis = await generateVisuals({ voiceover: vo, transcript, title, noSearch, apiKey, model, onStatus, signal, lean: plan.lean, free: plan.free, fmt, noCustom: !!(task && task.noCustom), morph: !!(task && task.morph && (fmt === "article" || fmt === "explainer")) });
      if (vis) {
        // Custom animations: designed and checked now, a few at a time, so
        // they're ready when the package opens. One that fails keeps a note
        // and can be designed again from its card.
        // no templates: anything the planner still wrote as a ready-made kind becomes a custom brief
        // news segment: package graphics are drawn by the house templates, not designed
        // News Desk: the headline strip runs on its own track under the whole segment (the app lays the strips
        // end to end, each headline from where its words start to where the next one's do). If the planner
        // wrote none, the segment still gets one, made from the video's title, from the first narration.
        if (fmt === "segment" || fmt === "article" || fmt === "explainer") {
          const any = Object.values(vis.byId).some((b) => Array.isArray(b.graphics) && b.graphics.some((g) => g && g.kind === "pkg" && g.type === "strip"));
          const firstVo = vo.blocks.find((b) => b.type === "vo");
          const headline = String(title || vo.angle || "").replace(/\s*[:|–—-].*$/, "").trim().slice(0, 60);
          if (!any && firstVo && headline) {
            const entry = vis.byId[firstVo.id] || (vis.byId[firstVo.id] = { id: firstVo.id, graphics: [], shots: [] });
            if (!Array.isArray(entry.graphics)) entry.graphics = [];
            entry.graphics.unshift({ kind: "pkg", type: "strip", headline, second: "", topic: "Politics", place: "", covers: sentencesOf(firstVo.text)[0] || "", filled: true });
          }
        }
        const hasStrip = Object.values(vis.byId).some((b) => Array.isArray(b.graphics) && b.graphics.some((g) => g && g.kind === "pkg" && g.type === "strip"));
        const headlines = hasStrip ? await latestHeadlines() : null;
        Object.values(vis.byId).forEach((b) => { if (Array.isArray(b.graphics)) b.graphics = b.graphics.map((g) => (g && g.kind === "pkg" ? pkgGraphic(g, headlines, fmt === "segment" ? "NEWS" : fmt === "clipAnalysis" ? "HILL" : "EXPLAINER") : g)).filter(Boolean); });
        Object.values(vis.byId).forEach((b) => { if (Array.isArray(b.graphics)) b.graphics = b.graphics.map((g) => (g && g.kind !== "custom" ? toCustom(g) : g)).filter(Boolean); });
        // custom animations switched off for this task: only the house templates (strip, name plates, places, maps) stay
        if (task && task.noCustom) Object.values(vis.byId).forEach((b) => { if (Array.isArray(b.graphics)) b.graphics = b.graphics.filter((g) => g && g.pkg); });
        // Hill Desk: never more than four custom animations, whatever the planner sent (first four in the video's order),
        // and the clip plays full screen: nothing but package graphics (lower third, strip) over it
        if (fmt === "clipAnalysis") {
          vo.blocks.forEach((blk) => { const e = vis.byId[blk.id]; if (blk.type === "clip" && e && Array.isArray(e.graphics)) e.graphics = e.graphics.filter((g) => g && g.pkg); });
          let n = 0;
          vo.blocks.forEach((blk) => { const e = vis.byId[blk.id]; if (e && Array.isArray(e.graphics)) e.graphics = e.graphics.filter((g) => !(g && g.kind === "custom" && !g.pkg) || ++n <= 4); });
        }
        const clipIds = new Set(vo.blocks.filter((b) => b.type === "clip").map((b) => b.id));
        Object.entries(vis.byId).forEach(([id, b]) => { if (clipIds.has(id)) (b.graphics || []).forEach((g) => { if (g && !g.pkg) g.half = true; }); });
        const customs = Object.values(vis.byId).flatMap((b) => (Array.isArray(b.graphics) ? b.graphics : [])).filter((g) => g && g.kind === "custom" && g.brief);
        // keep only storyboard beats whose words are really in the narration, in order
        customs.forEach((g) => {
          const nw = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9%$\s]/g, " ").replace(/\s+/g, " ").trim();
          const cov = nw(g.covers); let from = 0;
          // a style from the library, or the animator's own; unknown or missing → the library's first
          // a clip-analysis video (made from a clip package moment) is always in the house style
          // News Desk and Hill Desk analysis videos are only ever in the house style, and it can't be switched
          const locked = fmt === "segment" || fmt === "clipAnalysis";
          g.style = locked ? "press" : g.style === "own" || styleById(g.style) ? g.style : STYLES[0].id;
          if (locked) g.styleLocked = true;
          g.beats = (Array.isArray(g.beats) ? g.beats : []).filter((b) => { if (!b || !b.at) return false; const i = cov.indexOf(nw(b.at), from); if (i < 0) return false; from = i; return true; }).slice(0, 6);
        });
        // in the house style a map is never designed freehand: it becomes the house map template
        const stripOf = Object.values(vis.byId).flatMap((b) => (Array.isArray(b.graphics) ? b.graphics : [])).find((g) => g && g.pkg === "strip");
        Object.values(vis.byId).forEach((b) => {
          if (!Array.isArray(b.graphics)) return;
          b.graphics = b.graphics.map((g) => (g && g.kind === "custom" && g.map && g.style === "press" && !g.half ? houseMap(g, fmt, stripOf && stripOf.fields) || g : g));
        });
        customs.splice(0, customs.length, ...Object.values(vis.byId).flatMap((b) => (Array.isArray(b.graphics) ? b.graphics : [])).filter((g) => g && g.kind === "custom" && g.brief && !g.pkg));
        customs.forEach((g) => { g._dur = Math.max(5, Math.min(20, Math.round(wordsIn(g.covers) / 2.5) || 8)); });
        const desk = fmt === "segment" ? "NEWS" : fmt === "clipAnalysis" ? "HILL" : "EXPLAINER";
        customs.forEach((g) => { g.desk = desk; });
        if (customs.length) {
          const { designAll } = await import("./bespoke/designer");
          stage("visuals", "done"); stage("animations", "active");
          onStatus && onStatus({ phase: "anims", list: customs.map((g) => ({ title: g.title || "Animation" })) });
          await designAll(customs, { transcript, apiKey, model: plan.design, signal, lean: plan.lean, free: plan.free, // several sources: each fact keeps its own outlet's name rather than the task's
            outlet: parseSources(transcript).length > 1 ? "" : (task && task.event && task.event.organization) || "",
            onStatus: (text) => onStatus && onStatus({ phase: "writing", field: text, labels: [] }),
            onAnim: (i, state, note) => onStatus && onStatus({ phase: "anim", i, state, note }) });
          stage("animations", "done");
          customs.forEach((g) => { delete g._dur; });
        }
      }
      if (vis) vo.blocks = vo.blocks.map((b) => (!vis.byId[b.id] ? b
        : b.type === "vo" ? { ...b, graphics: vis.byId[b.id].graphics || [], shots: vis.byId[b.id].shots || [] }
        : { ...b, graphics: (vis.byId[b.id].graphics || []).filter((g) => g && (g.kind === "scene" || g.kind === "custom")).map((g) => (g.pkg ? g : { ...g, half: true })) }));
      else visualsNote = "The animations and shots couldn't be planned this time. Ask for them in the refine box, or generate again.";
    } catch (e) {
      if (e && (e.cancelled || e.name === "AbortError")) throw e;
      visualsNote = "The animations and shots couldn't be planned this time. Ask for them in the refine box, or generate again.";
    }
    // the Explainer Desk's morphing animation, when it was switched on: one beat per point, from a fixed template
    if (task && task.morph && (fmt === "article" || fmt === "explainer")) {
      try { onStatus && onStatus({ phase: "writing", field: "Planning the morphing animation…", labels: [] }); vo.morph = await morphBeats({ vo, apiKey, model: plan.writer, signal, source: transcript }); }
      catch (e) { if (e && (e.cancelled || e.name === "AbortError")) throw e; vo.morph = null; }
    }
    {
      const all = vo.blocks.flatMap((b) => b.graphics || []);
      onStatus && onStatus({ phase: "shape", key: "visuals", value: { shots: vo.blocks.reduce((t, b) => t + ((b.shots || []).length), 0), custom: all.filter((g) => g && g.kind === "custom" && !g.pkg).length, house: all.filter((g) => g && g.pkg).length } });
    }
    onStatus && onStatus({ phase: "writing", field: "Writing the title, thumbnail and description…", labels: [] });
    stage("visuals", "done"); stage("animations", "done");
    const meta = await metaRun;
    // how each block is read: tone (stability) and audio tags, for the voice step
    const delivery = await deliveryRun;
    if (delivery) vo.blocks.forEach((b) => { if (delivery[b.id]) { b.tone = delivery[b.id].tone; if (delivery[b.id].spoken) b.spoken = delivery[b.id].spoken; } });
    // the Explainer Desk also makes a vertical short that points to this video
    if (fmt === "article" || fmt === "explainer") {
      try { onStatus && onStatus({ phase: "writing", field: "Writing the vertical short…", labels: [] }); vo.short = await shortScript({ vo, meta, apiKey, model: plan.writer, signal, fmt }); }
      catch (e) { if (e && (e.cancelled || e.name === "AbortError")) throw e; }
    }
    if (!meta) metaNote = `The titles, thumbnail and description couldn't be written this time${metaErr ? ` (${metaErr})` : ""}. Press Regenerate on each of those sections below.`;
    const videos = [meta || {}];
    vo.house = true; // opens with the logo after its cold open, Press on its source clips, and signs off (the timeline can change any of it)
    return { ...parsed, kind: "voiceover", voiceover: vo, videos, notUsed: [], raw: text, searchCount, cacheInfo, truncated, stats, visualsNote, metaNote };
  }
  if (truncated) throw new Error("Clip Studio ran out of output room before the voice-over was complete. Try again; a retry usually completes.");
  return { raw: text, parseFailed: true, description: text, searchCount, cacheInfo, stats };
}

// Who each speaker in a fresh transcript probably is, from what's said: who is introduced, thanked, asked by
// name, or says who they are. The editor checks each one against the video.
const WHO_SPEAKS = `You read the opening of a news video's transcript. Speakers are numbered by the transcription ("Speaker 1"...). For each numbered speaker, work out who they are from the words only: who was just introduced or handed to ("joining us now is...", "Senator, thanks for being here"), who is thanked or addressed by name, who says who they are, or who signs off ("I'm Lester Holt"). Use the video's title and the task's notes for context.
- "anchor": true only for the outlet's own anchor, host or reporter (the person running the show or reporting for the outlet).
- "name": full name, as the person's name is spelled; "title": their job as it would read on a nameplate ("House Speaker", "NBC News correspondent"), empty if unknown.
- "why": a few words and the timecode of the line that shows it ("introduced as 'Chairman Arrington' at 00:00:38").
- If the words don't show who it is, leave name empty. Never guess a name.
Return ONLY JSON: { "speakers": { "<speaker number>": { "anchor": false, "name": "", "title": "", "why": "" } } }`;
export async function suggestSpeakers({ lines, task, apiKey, model, signal }) {
  const head = [task && task.title ? `Video title: ${task.title}` : "", task && task.description ? `Notes: ${task.description}` : "", task && task.event && task.event.organization ? `Outlet: ${task.event.organization}` : ""].filter(Boolean).join("\n");
  const body = lines.slice(0, 220).map((l) => `[${l.tc}] Speaker ${l.n}: ${l.text}`).join("\n").slice(0, 60000);
  const { parsed } = await streamAndParse({ system: WHO_SPEAKS, messages: [{ role: "user", content: `${head}\n\nTRANSCRIPT:\n${body}` }], model, apiKey, maxTokens: 2000, maxSearches: 0, signal, stage: "Working out who is speaking" });
  return (parsed && parsed.speakers) || {};
}
