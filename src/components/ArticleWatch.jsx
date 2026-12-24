import React, { useEffect, useMemo, useState } from "react";
import { COLORS, displayNameFor } from "../lib/core";
import firebase from "../lib/firebase";
import CATALOG from "../../functions/providers.json";
import { WatchHeader, TestPanel, RecentStrip, SetupCard, Pills, Switch, AssigneeChip, testChip, weekCount, field, sel, ago } from "./WatchKit";

// Settings → Watch news sites: the news providers whose new articles become
// Explainer Desk tasks on their own. The watcher itself is a Firebase function
// (watchArticles in functions/index.js) that runs every five minutes and
// reads this same record, meta/articleWatch.

const ref = () => firebase.firestore().collection("meta").doc("articleWatch");
const cid = () => Math.random().toString(36).slice(2, 10);
const now = () => new Date().toISOString();
// every provider on the list, the starting set switched on
const starting = () => CATALOG.map((p) => ({ ...p, on: p.feeds.some((f) => f.on), assignToUid: "", ourChannelId: "", primedAt: null, error: "" }));
const GROUPS = ["Wire services", "TV networks", "Political news sites", "Newspapers", "Opinion and commentary", "Added by you"];
const textBadge = (p) => (p.text === "feed" ? { t: "Full text in the feed", c: COLORS.teal } : p.text === "page" ? { t: "Full text from its page", c: COLORS.teal }
  : p.paywalled ? { t: "Paywalled: headline and summary", c: COLORS.orange } : { t: "Headline and link only", c: COLORS.orange });


export default function ArticleWatch({ profiles, channels, tasks = [], Card, Field, StatusLine, initial }) {
  const [cfg, setCfg] = useState(initial || null);
  const [msg, setMsg] = useState("");
  const [addUrl, setAddUrl] = useState("");
  const [addName, setAddName] = useState("");
  const [filter, setFilter] = useState("on");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState("");
  const [hiddenTest, setHiddenTest] = useState(() => { try { return localStorage.getItem("art-test-hidden") || ""; } catch (e) { return ""; } });
  useEffect(() => { try { localStorage.setItem("art-test-hidden", hiddenTest); } catch (e) { /* private mode */ } }, [hiddenTest]);

  useEffect(() => (initial ? undefined : ref().onSnapshot((s) => setCfg(s.exists ? s.data() : { enabled: false, overrideUid: "", defaultOurChannelId: "", providers: [] }), () => setCfg({ error: true }))), [initial]);

  const editors = useMemo(() => Object.keys(profiles || {}).filter((u) => ["editor", "supervisor", "admin"].includes((profiles[u] || {}).role))
    .map((u) => ({ uid: u, name: displayNameFor(u, profiles) })).sort((a, b) => a.name.localeCompare(b.name)), [profiles]);
  const nameOf = (u) => (editors.find((e) => e.uid === u) || { name: "someone" }).name;

  if (!cfg) return <Card title="Watch news sites"><span style={{ color: COLORS.textMuted }} className="text-sm">Loading…</span></Card>;
  if (cfg.error) return <Card title="Watch news sites"><span style={{ color: COLORS.danger }} className="text-sm">Couldn't load this setting.</span></Card>;

  const list = Array.isArray(cfg.providers) ? cfg.providers : [];
  const save = async (patch, note = "Saved") => {
    if (initial) { setCfg((c) => ({ ...c, ...patch })); setMsg(note); return; }
    try { await ref().set(patch, { merge: true }); setMsg(note); setTimeout(() => setMsg(""), 2000); } catch (e) { setMsg("Couldn't save. Try again."); }
  };
  const setProv = (id, patch) => save({ providers: list.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  // a feed switched on starts fresh: what's in it now is skipped, new articles from then on
  const setFeed = (p, url, on) => setProv(p.id, { feeds: p.feeds.map((f) => (f.url === url ? { ...f, on, primedAt: null } : f)), ...(on ? { on: true } : {}) });
  const onCount = list.filter((p) => p.on !== false && (p.feeds || []).some((f) => f.on)).length;

  const testPending = !!(cfg.testRequest && cfg.testRequest.id && (!cfg.testResult || cfg.testResult.id !== cfg.testRequest.id));
  const testRun = (providerIds) => save({ testRequest: { id: cid(), at: now(), providerIds: providerIds || null } }, "Test run asked for");
  const lastTest = cfg.testResult && cfg.testRequest && cfg.testResult.id === cfg.testRequest.id ? cfg.testResult : null;
  const running = cfg.lastRunAt && Date.now() - Date.parse(cfg.lastRunAt) < 12 * 60 * 1000;
  const addFeed = () => {
    let host = "";
    try { host = new URL(addUrl.trim()).host.replace(/^www\./, ""); } catch (e) { setMsg("That doesn't look like a feed link."); return; }
    const p = { id: `own-${cid()}`, name: addName.trim() || host, group: "Added by you", text: "page", paywalled: false, note: "", on: true, assignToUid: "", ourChannelId: "", primedAt: null, error: "",
      feeds: [{ label: "Feed", url: addUrl.trim(), on: true }] };
    save({ providers: [...list, p] }, "Added");
    setAddUrl(""); setAddName("");
  };

  const problems = list.filter((p) => p.error);
  const newest = list.map((p) => p.lastItemAt).filter(Boolean).sort().pop();
  const shownTest = lastTest && hiddenTest !== lastTest.id ? lastTest : null;
  const testedIds = testPending ? (cfg.testRequest.providerIds || list.filter((p) => p.on !== false && (p.feeds || []).some((f) => f.on)).map((p) => p.id)) : [];
  const itemFor = (p) => (shownTest ? shownTest.items.find((i) => i.provider === p.name) : null);
  const isOn = (p) => p.on !== false && (p.feeds || []).some((f) => f.on);
  const q = search.trim().toLowerCase();
  const view = list.filter((p) => (filter === "on" ? isOn(p) : filter === "problems" ? !!p.error : true) && (!q || p.name.toLowerCase().includes(q)));
  const mine = tasks.filter((t) => t.assignedByUid === "article-watcher").sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));
  const tasksById = Object.fromEntries(mine.map((t) => [t.id, t]));
  const textNote = (p) => (p.text === "feed" ? { t: "Full text", c: COLORS.teal } : p.text === "page" ? { t: "Full text", c: COLORS.teal } : p.paywalled ? { t: "Paywalled", c: COLORS.orange } : { t: "Link only", c: COLORS.orange });

  return (
    <>
      <WatchHeader testid="art-watch" title="Watch news sites"
        what="New articles from the sites switched on below become Explainer Desk tasks, with the headline, link and picture, and the article's text when the page is free to read. The same story from two sites becomes one task."
        enabled={!!cfg.enabled} canEnable={!!onCount}
        // switching on after a break starts fresh: articles posted while it was off don't all arrive at once
        onToggle={() => save(cfg.enabled ? { enabled: false } : { enabled: true, providers: list.map((p) => ({ ...p, feeds: (p.feeds || []).map((f) => ({ ...f, primedAt: null })) })) }, cfg.enabled ? "Switched off" : "Switched on: new articles from now")}
        running={running} lastRunAt={cfg.lastRunAt} lastRunError={cfg.lastRunError} everyMin={5}
        testLabel={`Test run · ${onCount} site${onCount === 1 ? "" : "s"}`} onTest={() => { setHiddenTest(""); testRun(null); }} testDisabled={!onCount} testDisabledWhy="Switch a site on first."
        testPending={testPending} msg={msg} />

      <TestPanel testid="art-test" pending={testPending} askedAt={cfg.testRequest && cfg.testRequest.at} everyMin={5} result={shownTest}
        sourceOf={(i) => i.provider} onClear={() => setHiddenTest(lastTest.id)}
        describeMade={(i) => [i.hasText ? "With the article's text" : `Link only${i.why ? ` (${i.why})` : ""}`, i.problems].filter(Boolean).join(" · ")} tasksById={tasksById} profiles={profiles} />

      <RecentStrip testid="art-recent" tasks={mine} profiles={profiles} sourceOf={(t) => (t.autoSource && t.autoSource.channelName) || (t.event && t.event.source) || "News"}
        emptyText={cfg.enabled ? "Nothing yet. New articles from the sites below appear here as they become tasks." : "Nothing yet. Switch it on, or run a test, and the tasks it makes appear here."} />

      <section style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="rounded-2xl border p-5 sm:p-6 flex flex-col gap-3" data-testid="art-providers">
        <div className="flex items-center gap-3 flex-wrap">
          <h3 style={{ color: COLORS.textPrimary }} className="text-base font-bold mr-auto">News sites <span style={{ color: COLORS.textFaint }} className="font-semibold">· {onCount} of {list.length} on</span></h3>
          {list.length > 0 && <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a site" style={field} className="rounded-xl border px-3 min-h-[38px] text-[13px] outline-none w-[160px]" />}
          {list.length > 0 && <Pills value={filter} onChange={setFilter} options={[{ id: "on", label: "On", n: onCount }, { id: "all", label: "All", n: list.length }, ...(problems.length ? [{ id: "problems", label: "Problems", n: problems.length, tone: COLORS.danger }] : [])]} />}
        </div>
        {list.length === 0 && (
          <div className="flex items-center gap-3 flex-wrap">
            <button type="button" onClick={() => save({ providers: starting() }, `Added ${CATALOG.length} sites`)} style={{ borderColor: COLORS.teal, color: COLORS.teal }} className="rounded-xl border px-4 min-h-[40px] text-sm font-bold">Add the {CATALOG.length} news sites</button>
            <span style={{ color: COLORS.textMuted }} className="text-[13px]">AP, UPI, Yahoo News, Fox News, MS NOW, Axios, and WSJ and Washington Post opinion start switched on; the rest are there to switch on.</span>
          </div>
        )}
        {GROUPS.map((g) => {
          const rows = view.filter((p) => (p.group || "Added by you") === g);
          if (!rows.length) return null;
          return (
            <div key={g} className="flex flex-col">
              <p style={{ color: COLORS.textFaint }} className="font-mono text-[11px] tracking-[0.16em] uppercase pt-3 pb-1.5">{g}</p>
              {rows.map((p) => {
                const on = isOn(p);
                const b = textNote(p);
                const it = itemFor(p);
                const chip = testChip(it, testedIds.includes(p.id));
                const feedsOn = (p.feeds || []).filter((f) => f.on).length;
                const lastT = mine.find((t) => t.autoSource && t.autoSource.providerId === p.id && !t.autoSource.test);
                const lastAt = lastT ? lastT.createdAt : p.lastItemAt;
                const lastTitle = lastT ? lastT.title : p.lastItemTitle;
                const open = openId === p.id;
                return (
                  <div key={p.id} style={{ borderColor: COLORS.border }} className="border-t py-2.5 flex flex-col gap-2 group" data-testid={`art-row-${p.id}`}>
                    <div className="flex items-center gap-3 flex-wrap">
                      <Switch size="sm" on={on} testid={`art-on-${p.id}`} label={`Watch ${p.name}`} onChange={(v) => setProv(p.id, v
                        ? { on: true, feeds: (p.feeds || []).some((f) => f.on) ? p.feeds.map((f) => ({ ...f, primedAt: f.on ? null : f.primedAt })) : p.feeds.map((f, i) => (i === 0 ? { ...f, on: true, primedAt: null } : f)) }
                        : { on: false })} />
                      <div className="flex flex-col min-w-0 flex-1" style={{ opacity: on ? 1 : 0.55 }}>
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                          <span style={{ color: COLORS.textPrimary }} className="text-sm font-semibold">{p.name}</span>
                          <span title={textBadge(p).t} style={{ color: b.c }} className="text-[11px] font-semibold">{b.t}</span>
                          {chip && <span title={it ? (it.error || it.title || it.result) : ""} style={{ color: chip.c, borderColor: `${chip.c}55` }} className="rounded-full border px-2 py-px text-[11px] font-semibold whitespace-nowrap">{chip.t}</span>}
                        </div>
                        <span style={{ color: p.error ? COLORS.danger : COLORS.textMuted }} className="text-xs truncate">
                          {p.error ? p.error : !on ? (p.note || "Off") : lastAt ? `${ago(lastAt)} · ${lastTitle || "last task"}` : cfg.enabled ? "No task yet · watching for the next article" : "No task yet"}
                        </span>
                      </div>
                      <button type="button" onClick={() => setOpenId(open ? "" : p.id)} aria-expanded={open} style={{ color: COLORS.textMuted, borderColor: COLORS.border }}
                        className="rounded-lg border px-2.5 min-h-[32px] min-w-[104px] text-xs font-semibold whitespace-nowrap">{feedsOn} of {(p.feeds || []).length} feed{(p.feeds || []).length === 1 ? "" : "s"} {open ? "▴" : "▾"}</button>
                      <span title="Tasks this week" style={{ color: COLORS.textMuted }} className="text-xs tabular-nums w-[64px] text-right shrink-0"><b style={{ color: COLORS.textPrimary }}>{weekCount(mine, (t) => t.autoSource && t.autoSource.providerId === p.id)}</b> this wk</span>
                      <AssigneeChip value={p.assignToUid} editors={editors} onChange={(v) => setProv(p.id, { assignToUid: v })} label={`Who gets ${p.name}'s tasks`} />
                      <button type="button" onClick={() => { setHiddenTest(""); testRun([p.id]); }} disabled={testPending} title="Make a task from this site's newest article now"
                        style={{ color: COLORS.violet, borderColor: "rgba(167,139,250,0.35)" }} className="rounded-lg border px-2.5 min-h-[32px] text-xs font-semibold disabled:opacity-40" data-testid={`art-test-${p.id}`}>Test</button>
                    </div>
                    {open && (
                      <div className="flex gap-1.5 flex-wrap items-center pl-[46px]">
                        {(p.feeds || []).map((f) => (
                          <button key={f.url} type="button" onClick={() => setFeed(p, f.url, !f.on)} aria-pressed={!!f.on} title={f.url}
                            style={{ backgroundColor: f.on ? "rgba(45,212,196,0.10)" : COLORS.bg, borderColor: f.on ? COLORS.teal : COLORS.border, color: f.on ? COLORS.teal : COLORS.textMuted }}
                            className="rounded-lg border px-2.5 py-1 text-xs font-semibold">{f.on ? "✓ " : ""}{f.label}{f.opinion ? " · opinion" : ""}</button>
                        ))}
                        <span style={{ color: COLORS.textFaint }} className="text-xs">{textBadge(p).t}{p.note ? ` · ${p.note}` : ""}</span>
                        {p.group === "Added by you" && (
                          <button type="button" onClick={() => { if (window.confirm(`Remove ${p.name}?`)) save({ providers: list.filter((x) => x.id !== p.id) }, "Removed"); }}
                            style={{ color: COLORS.danger }} className="text-xs font-semibold ml-auto">Remove this site</button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
        {list.length > 0 && !view.length && <p style={{ color: COLORS.textMuted }} className="text-[13px]">{filter === "on" ? "No sites are on. Switch to All to choose some." : "Nothing here."}</p>}
        {list.length > 0 && filter === "on" && view.length > 0 && <button type="button" onClick={() => setFilter("all")} style={{ color: COLORS.teal }} className="text-[13px] font-semibold self-start pt-1">Show all {list.length} sites to switch more on</button>}
      </section>

      <SetupCard testid="art-setup" done={!!cfg.defaultOurChannelId} title="Setup and adding a site">
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}>
          <Field label="Put the tasks in" hint="Which of our channels the tasks belong to.">
            <select value={cfg.defaultOurChannelId || ""} onChange={(e) => save({ defaultOurChannelId: e.target.value })} style={field} className={sel} data-testid="art-our-channel">
              <option value="">Choose a channel</option>
              {(channels || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Send every new task to" hint={cfg.overrideUid ? `Every site's tasks go to ${nameOf(cfg.overrideUid)}, whatever its row says, until you switch this back.` : "Off: each site's row decides."}>
            <select value={cfg.overrideUid || ""} onChange={(e) => save({ overrideUid: e.target.value })} style={{ ...field, borderColor: cfg.overrideUid ? COLORS.orange : COLORS.border }} className={sel} data-testid="art-override">
              <option value="">Each site's choice</option>
              {editors.map((e) => <option key={e.uid} value={e.uid}>{e.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Add a site that isn't listed" hint="Its RSS or Atom feed link. It goes under Added by you, switched on.">
          <div className="flex gap-2 flex-wrap">
            <input value={addName} onChange={(e) => setAddName(e.target.value)} placeholder="Site name" style={field} className="w-40 rounded-xl border px-3.5 min-h-[40px] text-sm outline-none" />
            <input value={addUrl} onChange={(e) => setAddUrl(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && addUrl.trim()) addFeed(); }}
              placeholder="https://example.com/feed" style={field} className="flex-1 min-w-[240px] rounded-xl border px-3.5 min-h-[40px] text-sm outline-none" data-testid="art-add-input" />
            <button type="button" onClick={addFeed} disabled={!addUrl.trim()} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className="rounded-xl border px-4 min-h-[40px] text-sm font-semibold disabled:opacity-40">Add</button>
          </div>
        </Field>
      </SetupCard>
    </>
  );
}
