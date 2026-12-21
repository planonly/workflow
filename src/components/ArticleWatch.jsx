import React, { useEffect, useMemo, useState } from "react";
import { COLORS, displayNameFor } from "../lib/core";
import firebase from "../lib/firebase";
import CATALOG from "../../functions/providers.json";

// Settings → Watch news sites: the news providers whose new articles become
// Explainer Desk tasks on their own. The watcher itself is a Firebase function
// (watchArticles in functions/index.js) that runs every five minutes and
// reads this same record, meta/articleWatch.

const ref = () => firebase.firestore().collection("meta").doc("articleWatch");
const cid = () => Math.random().toString(36).slice(2, 10);
const now = () => new Date().toISOString();
const ago = (iso) => {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
// every provider on the list, the starting set switched on
const starting = () => CATALOG.map((p) => ({ ...p, on: p.feeds.some((f) => f.on), assignToUid: "", ourChannelId: "", primedAt: null, error: "" }));
const GROUPS = ["Wire services", "TV networks", "Political news sites", "Newspapers", "Opinion and commentary", "Added by you"];
const textBadge = (p) => (p.text === "feed" ? { t: "Full text in the feed", c: COLORS.teal } : p.text === "page" ? { t: "Full text from its page", c: COLORS.teal }
  : p.paywalled ? { t: "Paywalled: headline and summary", c: COLORS.orange } : { t: "Headline and link only", c: COLORS.orange });

const field = { backgroundColor: COLORS.bg, borderColor: COLORS.border, color: COLORS.textPrimary };
const sel = "rounded-lg border px-2.5 min-h-[36px] text-[13px] outline-none focus:ring-2 focus:ring-[rgba(45,212,196,0.35)] min-w-0";

export default function ArticleWatch({ profiles, channels, Card, Field, StatusLine, initial }) {
  const [cfg, setCfg] = useState(initial || null);
  const [msg, setMsg] = useState("");
  const [addUrl, setAddUrl] = useState("");
  const [addName, setAddName] = useState("");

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

  return (
    <>
      <Card title="Watch news sites" testid="art-watch"
        sub="Checked every five minutes. Each new article from the sites switched on below becomes an Explainer Desk task with its headline, link and picture, and the article's text when the page is free to read. Articles already up when a site is switched on are skipped, and the same story from two sites becomes one task with both links."
        right={<StatusLine ok={!!cfg.enabled && running} okText={`Watching · checked ${ago(cfg.lastRunAt)}`} noText={!cfg.enabled ? "Switched off" : cfg.lastRunAt ? `Not running · last check ${ago(cfg.lastRunAt)}` : "Waiting for the watcher to start"} compact />}>
        {cfg.lastRunError && <p style={{ color: COLORS.danger }} className="text-[13px]">The last check failed: {cfg.lastRunError}</p>}
        {testPending && <p style={{ color: COLORS.violet }} className="text-[13px]" data-testid="art-test-pending">Test run asked for. The watcher does it at its next check, within about five minutes. Tasks it makes are labelled "Test run".</p>}
        {lastTest && !testPending && (
          <div style={{ borderColor: COLORS.border, backgroundColor: COLORS.bg }} className="rounded-xl border px-4 py-3 flex flex-col gap-1.5" data-testid="art-test-result">
            <span style={{ color: COLORS.violet }} className="text-[13px] font-bold">
              Test run {ago(lastTest.at)} · {lastTest.items.filter((i) => i.result === "task").length} task{lastTest.items.filter((i) => i.result === "task").length === 1 ? "" : "s"} made, labelled "Test run"
            </span>
            {lastTest.items.map((i, k) => (
              <span key={k} style={{ color: i.result === "error" ? COLORS.danger : i.result === "task" ? COLORS.textPrimary : COLORS.textMuted }} className="text-xs leading-relaxed">
                <b>{i.provider}</b>: {i.result === "task" ? `made a task${i.hasText ? " with the article's text" : `, link only${i.why ? ` (${i.why})` : ""}`}: ${i.title}` : i.result === "already a task" ? `its newest article is already a task (${i.title})` : i.result === "error" ? i.error : i.result}
                {i.problems ? <span style={{ color: COLORS.orange }}> · {i.problems}</span> : null}
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-3 flex-wrap">
          <button type="button" role="switch" aria-checked={!!cfg.enabled} data-testid="art-enabled"
            // switching on after a break starts fresh: articles posted while it was off don't all arrive at once
            onClick={() => save(cfg.enabled ? { enabled: false } : { enabled: true, providers: list.map((p) => ({ ...p, feeds: (p.feeds || []).map((f) => ({ ...f, primedAt: null })) })) }, cfg.enabled ? "Switched off" : "Switched on: new articles from now")}
            disabled={!cfg.enabled && !onCount}
            style={{ backgroundColor: cfg.enabled ? COLORS.teal : COLORS.bg, borderColor: cfg.enabled ? COLORS.teal : COLORS.border, color: cfg.enabled ? "#0B0A0D" : COLORS.textPrimary }}
            className="rounded-xl border px-4 min-h-[44px] text-sm font-bold disabled:opacity-40">{cfg.enabled ? "On: making tasks" : "Off: switch on"}</button>
          <button type="button" onClick={() => testRun(null)} disabled={!onCount || testPending} data-testid="art-test-all"
            style={{ borderColor: COLORS.violet, color: COLORS.violet }} className="rounded-xl border px-4 min-h-[44px] text-sm font-bold disabled:opacity-40">
            {testPending ? "Test run in progress…" : `Test run: newest article from each of the ${onCount} sites on`}
          </button>
          {msg && <span style={{ color: COLORS.teal }} className="text-[13px] font-semibold">{msg}</span>}
        </div>
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}>
          <Field label="Send every new task to" hint={cfg.overrideUid ? `Every site's tasks go to ${nameOf(cfg.overrideUid)} until you switch this back.` : "Each site's own choice, below."}>
            <select value={cfg.overrideUid || ""} onChange={(e) => save({ overrideUid: e.target.value })} style={{ ...field, borderColor: cfg.overrideUid ? COLORS.orange : COLORS.border }} className={sel} data-testid="art-override">
              <option value="">Each site's choice</option>
              {editors.map((e) => <option key={e.uid} value={e.uid}>{e.name}</option>)}
            </select>
          </Field>
          <Field label="Put the tasks in" hint="Which of our channels the tasks belong to.">
            <select value={cfg.defaultOurChannelId || ""} onChange={(e) => save({ defaultOurChannelId: e.target.value })} style={field} className={sel} data-testid="art-our-channel">
              <option value="">Choose a channel</option>
              {(channels || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        </div>
      </Card>

      <Card title={`News sites (${onCount} on of ${list.length})`} testid="art-providers"
        right={list.length === 0 ? <button type="button" onClick={() => save({ providers: starting() }, `Added ${CATALOG.length} sites`)} style={{ borderColor: COLORS.teal, color: COLORS.teal }} className="rounded-xl border px-3.5 min-h-[40px] text-[13px] font-bold" data-testid="art-seed">Add the {CATALOG.length} news sites</button> : null}>
        {list.length === 0 && <p style={{ color: COLORS.textMuted }} className="text-[13px]">Adds every site on the list. AP, UPI, Yahoo News, Fox News, MS NOW, Axios, and WSJ and Washington Post opinion start switched on; the rest are there to switch on.</p>}
        {GROUPS.map((g) => {
          const rows = list.filter((p) => (p.group || "Added by you") === g);
          if (!rows.length) return null;
          return (
            <div key={g} className="flex flex-col">
              <p style={{ color: COLORS.textFaint }} className="font-mono text-[11px] tracking-[0.16em] uppercase pt-3 pb-1">{g}</p>
              {rows.map((p) => {
                const on = p.on !== false && (p.feeds || []).some((f) => f.on);
                const b = textBadge(p);
                return (
                  <div key={p.id} style={{ borderColor: COLORS.border }} className="border-t py-3 flex flex-col gap-2" data-testid={`art-row-${p.id}`}>
                    <div className="flex items-start gap-3 flex-wrap">
                      <label className="flex items-center gap-2 min-w-[180px] flex-1 cursor-pointer">
                        <input type="checkbox" checked={on} onChange={(e) => setProv(p.id, e.target.checked
                          ? { on: true, feeds: (p.feeds || []).some((f) => f.on) ? p.feeds.map((f) => ({ ...f, primedAt: f.on ? null : f.primedAt })) : p.feeds.map((f, i) => (i === 0 ? { ...f, on: true, primedAt: null } : f)) }
                          : { on: false })} data-testid={`art-on-${p.id}`} />
                        <span style={{ color: on ? COLORS.textPrimary : COLORS.textMuted }} className="text-sm font-semibold">{p.name}</span>
                        <span style={{ color: b.c, borderColor: b.c }} className="rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap">{b.t}</span>
                      </label>
                      <div className="flex gap-2 flex-wrap items-center">
                        <select value={p.assignToUid || ""} onChange={(e) => setProv(p.id, { assignToUid: e.target.value })} style={field} className={sel} aria-label={`Assign ${p.name}'s tasks to`}>
                          <option value="">Unassigned</option>
                          {editors.map((e) => <option key={e.uid} value={e.uid}>{e.name}</option>)}
                        </select>
                        <button type="button" onClick={() => testRun([p.id])} disabled={testPending} title="Make a task from this site's newest article now"
                          style={{ color: COLORS.violet }} className="text-[13px] font-semibold px-1 disabled:opacity-40" data-testid={`art-test-${p.id}`}>Test</button>
                        {p.group === "Added by you" && (
                          <button type="button" aria-label={`Remove ${p.name}`} onClick={() => { if (window.confirm(`Remove ${p.name}?`)) save({ providers: list.filter((x) => x.id !== p.id) }, "Removed"); }}
                            style={{ color: COLORS.textFaint }} className="px-2 min-h-[36px] text-lg leading-none hover:opacity-80">×</button>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-1.5 flex-wrap items-center pl-6">
                      {(p.feeds || []).map((f) => (
                        <button key={f.url} type="button" onClick={() => setFeed(p, f.url, !f.on)} aria-pressed={!!f.on} title={f.url}
                          style={{ backgroundColor: f.on ? "rgba(45,212,196,0.10)" : COLORS.bg, borderColor: f.on ? COLORS.teal : COLORS.border, color: f.on ? COLORS.teal : COLORS.textMuted }}
                          className="rounded-lg border px-2.5 py-1 text-xs font-semibold">{f.on ? "✓ " : ""}{f.label}{f.opinion ? " · opinion" : ""}</button>
                      ))}
                      <span style={{ color: p.error ? COLORS.danger : COLORS.textFaint }} className="text-xs">
                        {p.error ? p.error : p.lastItemAt ? `Last task ${ago(p.lastItemAt)}${p.lastItemTitle ? ` · ${p.lastItemTitle.slice(0, 60)}` : ""}` : on && cfg.enabled ? "Watching for the next article" : p.note || ""}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
        {list.length > 0 && (
          <div style={{ borderColor: COLORS.border }} className="border-t pt-3 flex gap-2 flex-wrap">
            <input value={addName} onChange={(e) => setAddName(e.target.value)} placeholder="Site name" style={field} className="w-40 rounded-xl border px-3.5 min-h-[44px] text-sm outline-none" />
            <input value={addUrl} onChange={(e) => setAddUrl(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && addUrl.trim()) addFeed(); }}
              placeholder="https://example.com/feed" style={field} className="flex-1 min-w-[240px] rounded-xl border px-3.5 min-h-[44px] text-sm outline-none" data-testid="art-add-input" />
            <button type="button" onClick={addFeed} disabled={!addUrl.trim()} style={{ borderColor: COLORS.border, color: COLORS.textPrimary }} className="rounded-xl border px-4 min-h-[44px] text-sm font-semibold disabled:opacity-40">Add a site's feed</button>
          </div>
        )}
      </Card>
    </>
  );
}
