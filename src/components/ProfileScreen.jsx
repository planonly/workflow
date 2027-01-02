import { testPhotoKey } from "../lib/photoSearch";
import React, { useState, useEffect, useMemo, useRef } from "react";
import { COLORS, displayNameFor } from "../lib/core";
import { LogOut, Plus, X } from "./Icon";
import firebase from "../lib/firebase";
import { listVoices, listModels, credits, speak, familyOf, FIELDS, voiceOwnSettings, searchLibrary, addLibraryVoice } from "../lib/eleven";
import YouTubeWatch from "./YouTubeWatch";
import ArticleWatch from "./ArticleWatch";

// Settings: your own account for everyone; the team, Clip Studio and the
// voice-over voice for admins. One section at a time, picked from the menu.

const ROLES = [
  { id: "editor", label: "Editor", what: "Works on tasks in the channels they're added to." },
  { id: "partner", label: "Partner", what: "Sees their channels, read-only." },
  { id: "supervisor", label: "Supervisor", what: "Runs the work across every channel: tasks, attendance, workflows." },
  { id: "admin", label: "Admin", what: "Everything a supervisor can do, plus accounts, roles and settings." },
  { id: "none", label: "No access", what: "Can sign in but sees nothing." },
];
const ROLE = Object.fromEntries(ROLES.map((r) => [r.id, r]));
const ROLE_TONE = { admin: COLORS.orange, supervisor: COLORS.teal, editor: COLORS.violet, partner: "#7FA2FF", none: COLORS.textFaint };
// Who writes a voice-over script, and roughly what a whole video costs.
const VO_MODE_CHOICES = [
  { id: "opus_sonnet", label: "Opus everything, Sonnet draws", price: "≈ $3.50", note: "The deepest analysis and the most polished animations" },
  { id: "opus", label: "Opus everything, Haiku draws", price: "≈ $2.30", note: "The deepest analysis; simpler animation code" },
  { id: "mixed", label: "Sonnet everything, Haiku draws", price: "≈ $1.20", note: "Strong analysis; the everyday choice" },
  { id: "lean", label: "Haiku everything", price: "≈ $0.30", note: "Cheapest; thinner analysis" },
  { id: "gemini_flash", label: "Gemini 3.8 Flash thinks, Haiku draws", price: "≈ $0.50", note: "Google's fast model", test: true, needs: "gemini" },
  { id: "gemini_argon", label: "Gemini 4 Argon thinks, Haiku draws", price: "≈ $2.40", note: "Google's flagship", test: true, needs: "gemini" },
  { id: "gemini_all", label: "Gemini 3.8 Flash everything", price: "≈ $1.00", note: "Google's fast model thinks and draws", test: true, needs: "gemini" },
  { id: "haiku_steps", label: "Haiku step by step (experimental)", price: "≈ $0.18", note: "Haiku in focused steps: research plan, research, angle, outline, writing, checks" },
]
// A titled set of choices, one row of cards.
function ChoiceGroup({ title, hint, choices, value, onPick, testid }) {
  return (
    <div className="flex flex-col gap-2" data-testid={testid}>
      <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-semibold">{title}</span>
      {hint && <span style={{ color: COLORS.textMuted }} className="text-xs leading-snug">{hint}</span>}
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))" }} role="radiogroup">
        {choices.map((m) => {
          const on = value === m.id;
          return (
            <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => onPick(m.id)}
              style={{ borderColor: on ? COLORS.teal : COLORS.border, backgroundColor: on ? COLORS.tealSoft : COLORS.bg }} className="rounded-xl border px-3 py-2.5 text-left flex flex-col gap-0.5">
              <span style={{ color: on ? COLORS.teal : COLORS.textPrimary }} className="text-sm font-semibold">{m.label}</span>
              <span style={{ color: COLORS.textMuted }} className="text-xs leading-snug">{m.note}</span>
              {m.price && <span style={{ color: on ? COLORS.teal : COLORS.textPrimary }} className="text-xs font-semibold mt-0.5">{m.price} a video</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", note: "Best judgement; slower and costs most" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", note: "Strong and quicker; the usual choice" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", note: "Fastest and cheapest; weaker results" },
];

const field = { backgroundColor: COLORS.bg, borderColor: COLORS.border, color: COLORS.textPrimary };
const inputCls = "w-full rounded-xl border px-3.5 min-h-[44px] text-sm outline-none focus:ring-2 focus:ring-[rgba(45,212,196,0.35)]";
const primaryBtn = { backgroundColor: COLORS.teal, color: "#04211D" };
const quietBtn = { borderColor: COLORS.border, color: COLORS.textPrimary };

function initials(name, email) {
  const s = String(name || email || "?").trim();
  const parts = s.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0] || "?")[0] + (parts[1] ? parts[1][0] : "")).toUpperCase();
}
function Avatar({ name, email, role, size = 40 }) {
  const tone = ROLE_TONE[role] || COLORS.textMuted;
  return (
    <span aria-hidden="true" style={{ width: size, height: size, backgroundColor: `${tone}22`, color: tone, fontSize: size * 0.38 }}
      className="rounded-full flex items-center justify-center font-bold shrink-0">{initials(name, email)}</span>
  );
}
function RolePill({ role }) {
  const tone = ROLE_TONE[role] || COLORS.textMuted;
  return <span style={{ color: tone, borderColor: `${tone}66` }} className="rounded-full border px-2.5 py-0.5 text-xs font-semibold shrink-0">{(ROLE[role] || { label: role }).label}</span>;
}
function Card({ title, sub, right, children, testid }) {
  return (
    <section style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="rounded-2xl border p-5 sm:p-6 flex flex-col gap-4" data-testid={testid}>
      {(title || right) && (
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex flex-col gap-1 min-w-0">
            {title && <h3 style={{ color: COLORS.textPrimary }} className="text-base font-bold">{title}</h3>}
            {sub && <p style={{ color: COLORS.textMuted }} className="text-[13px] leading-relaxed max-w-prose">{sub}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}
function Field({ label, hint, children }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-semibold">{label}</span>
      {children}
      {hint && <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed">{hint}</span>}
    </label>
  );
}
function Note({ tone = "teal", children }) {
  const c = tone === "danger" ? COLORS.danger : tone === "warn" ? COLORS.orange : COLORS.teal;
  return <p style={{ color: c }} className="text-[13px] leading-relaxed">{children}</p>;
}
// a password-style input with a show/hide toggle
function Secret({ value, onChange, placeholder, testid }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input type={show ? "text" : "password"} value={value} onChange={onChange} placeholder={placeholder} autoComplete="off" spellCheck={false} data-testid={testid}
        style={field} className={`${inputCls} pr-16 font-mono`} />
      <button type="button" onClick={() => setShow((s) => !s)} style={{ color: COLORS.textMuted }} className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-xs font-semibold">{show ? "Hide" : "Show"}</button>
    </div>
  );
}
// role choice as cards that say what each role can do
function RoleChoice({ value, onChange, disabled }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))" }} role="radiogroup">
      {ROLES.map((r) => {
        const on = value === r.id, tone = ROLE_TONE[r.id];
        return (
          <button key={r.id} type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => onChange(r.id)}
            style={{ borderColor: on ? tone : COLORS.border, backgroundColor: on ? `${tone}14` : COLORS.bg }}
            className="rounded-xl border px-3 py-2.5 text-left flex flex-col gap-0.5 disabled:opacity-50 transition-colors">
            <span style={{ color: on ? tone : COLORS.textPrimary }} className="text-sm font-semibold">{r.label}</span>
            <span style={{ color: COLORS.textMuted }} className="text-xs leading-snug">{r.what}</span>
          </button>
        );
      })}
    </div>
  );
}
function ChannelChoice({ channels, value, onToggle }) {
  if (!channels || !channels.length) return <span style={{ color: COLORS.textMuted }} className="text-[13px]">No channels yet.</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {channels.map((c) => {
        const on = value.includes(c.id);
        return (
          <button key={c.id} type="button" aria-pressed={on} onClick={() => onToggle(c.id)}
            style={{ borderColor: on ? COLORS.violet : COLORS.border, backgroundColor: on ? COLORS.violetSoft : COLORS.bg, color: on ? COLORS.violet : COLORS.textMuted }}
            className="rounded-full border px-3 min-h-[36px] text-[13px] font-semibold">{on ? "✓ " : ""}{c.name}</button>
        );
      })}
    </div>
  );
}

export default function ProfileScreen({ user, profiles, myRole, isAdmin, channels, tasks, onUpdateName, onUpdateUserRole, onUpdateUserName, onSetUserChannels, onCreateUser, aiConfig, aiConfigReady = true, onSaveAiConfig, onBack, onSignOut }) {
  const people = useMemo(() => Object.keys(profiles || {}).map((uid) => ({
    uid, name: displayNameFor(uid, profiles), email: (profiles[uid] && profiles[uid].email) || "", role: (profiles[uid] && profiles[uid].role) || "none",
  })).sort((a, b) => a.name.localeCompare(b.name)), [profiles]);

  const sections = [
    { id: "account", label: "Your account" },
    ...(isAdmin ? [{ id: "team", label: "Team", count: people.length }] : []),
    { id: "studio", label: "Clip Studio" },
    { id: "voice", label: "Voice-over audio" },
    ...(isAdmin ? [{ id: "photos", label: "Photo search" }] : []),
    ...(isAdmin ? [{ id: "youtube", label: "Watch YouTube" }] : []),
    ...(isAdmin ? [{ id: "news", label: "Watch news sites" }] : []),
  ];
  const [section, setSection] = useState(() => {
    try { const s = sessionStorage.getItem("settingsSection"); return sections.some((x) => x.id === s) ? s : "account"; } catch (e) { return "account"; }
  });
  useEffect(() => { try { sessionStorage.setItem("settingsSection", section); } catch (e) { /* private mode */ } }, [section]);

  const me = { name: displayNameFor(user.uid, profiles, user.email), email: user.email, role: myRole };

  return (
    <div className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 fade-in">
      <div className="flex items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={me.name} email={me.email} role={myRole} size={44} />
          <div className="min-w-0">
            <h2 style={{ color: COLORS.textPrimary }} className="text-2xl font-bold leading-tight">Settings</h2>
            <p style={{ color: COLORS.textMuted }} className="text-[13px] truncate">{me.name} · {(ROLE[myRole] || { label: myRole }).label}</p>
          </div>
        </div>
        <button onClick={onBack} aria-label="Close settings" style={{ borderColor: COLORS.border, color: COLORS.textMuted }} className="rounded-full border w-11 h-11 flex items-center justify-center hover:opacity-80"><X size={18} /></button>
      </div>

      <div className="flex flex-col md:flex-row gap-5 md:gap-8">
        {/* the menu: a sidebar on wide screens, a row of tabs on narrow ones */}
        <nav aria-label="Settings sections" className="md:w-56 shrink-0">
          <div className="flex md:flex-col gap-1 overflow-x-auto md:sticky md:top-6 pb-1 md:pb-0">
            {sections.map((s) => {
              const on = section === s.id;
              return (
                <button key={s.id} type="button" onClick={() => setSection(s.id)} aria-current={on ? "page" : undefined} data-testid={`settings-${s.id}`}
                  style={{ backgroundColor: on ? COLORS.bgCard : "transparent", color: on ? COLORS.textPrimary : COLORS.textMuted, borderColor: on ? COLORS.border : "transparent" }}
                  className="rounded-xl border px-3.5 min-h-[44px] text-sm font-semibold text-left whitespace-nowrap flex items-center justify-between gap-3">
                  {s.label}
                  {s.count != null && <span style={{ color: COLORS.textFaint }} className="text-xs tabular-nums">{s.count}</span>}
                </button>
              );
            })}
            <button type="button" onClick={onSignOut} style={{ color: COLORS.danger }} className="hidden md:flex items-center gap-2 rounded-xl px-3.5 min-h-[44px] text-sm font-semibold mt-4 hover:opacity-80">
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </nav>

        <main className="flex-1 min-w-0 flex flex-col gap-5">
          {section === "account" && <AccountSection user={user} me={me} isAdmin={isAdmin} onUpdateName={onUpdateName} onSignOut={onSignOut} />}
          {section === "team" && isAdmin && (
            <TeamSection user={user} people={people} channels={channels || []}
              onUpdateUserRole={onUpdateUserRole} onUpdateUserName={onUpdateUserName} onSetUserChannels={onSetUserChannels} onCreateUser={onCreateUser} />
          )}
          {section === "studio" && <StudioSection isAdmin={isAdmin} aiConfig={aiConfig} onSave={onSaveAiConfig} />}
          {section === "voice" && <VoiceSettings isAdmin={isAdmin} aiConfig={aiConfig} aiConfigReady={aiConfigReady} onSave={onSaveAiConfig} />}
          {section === "photos" && isAdmin && <PhotoSearchSection aiConfig={aiConfig} onSave={onSaveAiConfig} />}
          {section === "youtube" && isAdmin && <YouTubeWatch profiles={profiles} channels={channels || []} tasks={tasks || []} Card={Card} Field={Field} Secret={Secret} StatusLine={StatusLine} />}
          {section === "news" && isAdmin && <ArticleWatch profiles={profiles} channels={channels || []} tasks={tasks || []} Card={Card} Field={Field} StatusLine={StatusLine} />}
        </main>
      </div>
    </div>
  );
}

// ---------- your account ----------

function AccountSection({ user, me, isAdmin, onUpdateName, onSignOut }) {
  const [name, setName] = useState(me.name);
  const [nameState, setNameState] = useState("");
  const [cur, setCur] = useState(""), [next, setNext] = useState("");
  const [pw, setPw] = useState({ busy: false, err: "", ok: false });
  const [resetSent, setResetSent] = useState(false);
  const dirty = name.trim() && name.trim() !== me.name;

  const saveName = async () => {
    setNameState("saving");
    try { await onUpdateName(name.trim()); setNameState("saved"); setTimeout(() => setNameState(""), 2000); }
    catch (e) { setNameState("error"); }
  };
  const changePassword = async (e) => {
    e.preventDefault();
    setPw({ busy: true, err: "", ok: false });
    try {
      await user.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(user.email, cur));
      await user.updatePassword(next);
      setCur(""); setNext("");
      setPw({ busy: false, err: "", ok: true });
    } catch (err) {
      const code = (err && err.code) || "";
      const msg = /wrong-password|invalid-credential/.test(code) ? "Your current password isn't right."
        : /weak-password/.test(code) ? "Pick a longer password: at least 6 characters."
        : /too-many-requests/.test(code) ? "Too many tries. Wait a few minutes, or use the reset email."
        : ((err && err.message) || "Couldn't change it.").replace("Firebase: ", "");
      setPw({ busy: false, err: msg, ok: false });
    }
  };
  const sendReset = async () => {
    try { await firebase.auth().sendPasswordResetEmail(user.email); setResetSent(true); } catch (e) { /* stays unsent */ }
  };

  return (
    <>
      <Card title="Profile" sub="Your name is what the team sees on tasks, attendance and the dashboard.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Display name">
            <div className="flex gap-2">
              <input value={name} onChange={(e) => { setName(e.target.value); setNameState(""); }} onKeyDown={(e) => { if (e.key === "Enter" && dirty) saveName(); }}
                style={field} className={inputCls} data-testid="profile-name" />
              {(dirty || nameState) && (
                <button type="button" onClick={saveName} disabled={!dirty || nameState === "saving"} style={primaryBtn} className="rounded-xl px-4 min-h-[44px] text-sm font-bold disabled:opacity-50 shrink-0">
                  {nameState === "saving" ? "Saving…" : nameState === "saved" ? "Saved ✓" : "Save"}
                </button>
              )}
            </div>
            {nameState === "error" && <Note tone="danger">Couldn't save. Check your connection and try again.</Note>}
          </Field>
          <Field label="Sign-in email">
            <div style={{ ...field, color: COLORS.textMuted }} className={`${inputCls} flex items-center`}>{user.email}</div>
          </Field>
        </div>
        <div style={{ borderColor: COLORS.border }} className="border-t pt-4 flex items-center gap-3 flex-wrap">
          <span style={{ color: COLORS.textMuted }} className="text-[13px]">Your role</span>
          <RolePill role={me.role} />
          <span style={{ color: COLORS.textMuted }} className="text-[13px]">{(ROLE[me.role] || {}).what || ""}{!isAdmin ? " Only an admin can change roles." : ""}</span>
        </div>
      </Card>

      <Card title="Password" sub="You'll need your current password to set a new one.">
        <form onSubmit={changePassword} className="grid gap-4 sm:grid-cols-2">
          <Field label="Current password">
            <input type="password" required value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" style={field} className={inputCls} />
          </Field>
          <Field label="New password" hint="At least 6 characters.">
            <input type="password" required minLength={6} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" style={field} className={inputCls} />
          </Field>
          <div className="sm:col-span-2 flex items-center gap-3 flex-wrap">
            <button type="submit" disabled={pw.busy || !cur || next.length < 6} style={primaryBtn} className="rounded-xl px-5 min-h-[44px] text-sm font-bold disabled:opacity-40">
              {pw.busy ? "Changing…" : "Change password"}
            </button>
            <button type="button" onClick={sendReset} disabled={resetSent} style={{ color: COLORS.textMuted }} className="text-[13px] font-semibold hover:opacity-80 disabled:opacity-100">
              {resetSent ? `Reset link sent to ${user.email}` : "Forgot it? Email me a reset link"}
            </button>
          </div>
          {pw.err && <div className="sm:col-span-2"><Note tone="danger">{pw.err}</Note></div>}
          {pw.ok && <div className="sm:col-span-2"><Note>Password changed.</Note></div>}
        </form>
      </Card>

      <button type="button" onClick={onSignOut} style={{ borderColor: COLORS.border, color: COLORS.danger }}
        className="md:hidden flex items-center justify-center gap-2 rounded-2xl border min-h-[48px] text-sm font-semibold">
        <LogOut size={16} /> Sign out
      </button>
    </>
  );
}

// ---------- the team ----------

function TeamSection({ user, people, channels, onUpdateUserRole, onUpdateUserName, onSetUserChannels, onCreateUser }) {
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState("all");
  const [adding, setAdding] = useState(false);
  const [openUid, setOpenUid] = useState(null);
  const [created, setCreated] = useState(null);

  const channelsOf = (uid) => channels.filter((c) => (c.memberUids || []).includes(uid));
  const counts = useMemo(() => people.reduce((a, p) => ({ ...a, [p.role]: (a[p.role] || 0) + 1 }), {}), [people]);
  const shown = people.filter((p) => {
    const s = q.trim().toLowerCase();
    if (s && !`${p.name} ${p.email}`.toLowerCase().includes(s)) return false;
    if (roleFilter !== "all" && p.role !== roleFilter) return false;
    if (channelFilter === "none" && channelsOf(p.uid).length) return false;
    if (channelFilter !== "all" && channelFilter !== "none" && !channelsOf(p.uid).some((c) => c.id === channelFilter)) return false;
    return true;
  });

  return (
    <>
      <Card title={`Team · ${people.length}`} sub="Everyone who can sign in. Click a person to change their name, role or channels."
        right={<button type="button" onClick={() => { setAdding((a) => !a); setCreated(null); }} style={adding ? quietBtn : primaryBtn} className={`rounded-xl px-4 min-h-[44px] text-sm font-bold flex items-center gap-1.5 ${adding ? "border" : ""}`} data-testid="team-add">
          {adding ? <><X size={14} /> Close</> : <><Plus size={15} /> Add person</>}
        </button>}>
        {created && <CreatedNote info={created} onDone={() => setCreated(null)} />}
        {adding && <AddPerson channels={channels} onCreateUser={onCreateUser} onCreated={(info) => { setCreated(info); setAdding(false); }} />}

        <div className="flex flex-col gap-3">
          <div className="flex gap-2 flex-wrap">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" aria-label="Search the team" style={field} className={`${inputCls} flex-1 min-w-[200px]`} />
            {channels.length > 0 && (
              <select value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)} aria-label="Filter by channel" style={field} className="rounded-xl border px-3 min-h-[44px] text-sm outline-none">
                <option value="all">All channels</option>
                {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                <option value="none">Not on a channel</option>
              </select>
            )}
          </div>
          <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Filter by role">
            {[{ id: "all", label: "Everyone", n: people.length }, ...ROLES.map((r) => ({ id: r.id, label: r.label, n: counts[r.id] || 0 }))].filter((r) => r.id === "all" || r.n > 0).map((r) => {
              const on = roleFilter === r.id;
              return (
                <button key={r.id} type="button" aria-pressed={on} onClick={() => setRoleFilter(r.id)}
                  style={{ backgroundColor: on ? COLORS.bgElevated : "transparent", borderColor: on ? COLORS.textFaint : COLORS.border, color: on ? COLORS.textPrimary : COLORS.textMuted }}
                  className="rounded-full border px-3 min-h-[34px] text-[13px] font-semibold">{r.label} <span style={{ color: COLORS.textFaint }} className="tabular-nums">{r.n}</span></button>
              );
            })}
          </div>
        </div>

        <ul style={{ borderColor: COLORS.border }} className="rounded-xl border divide-y overflow-hidden" data-testid="team-list">
          {shown.map((p) => (
            <PersonRow key={p.uid} person={p} isSelf={p.uid === user.uid} channels={channels} memberOf={channelsOf(p.uid)}
              open={openUid === p.uid} onToggle={() => setOpenUid((u) => (u === p.uid ? null : p.uid))}
              onUpdateUserRole={onUpdateUserRole} onUpdateUserName={onUpdateUserName} onSetUserChannels={onSetUserChannels} />
          ))}
          {shown.length === 0 && <li style={{ color: COLORS.textMuted }} className="px-4 py-6 text-sm text-center">No one matches.</li>}
        </ul>
      </Card>
    </>
  );
}

function PersonRow({ person, isSelf, channels, memberOf, open, onToggle, onUpdateUserRole, onUpdateUserName, onSetUserChannels }) {
  const [name, setName] = useState(person.name);
  const [nameSaved, setNameSaved] = useState(false);
  const [pendingRole, setPendingRole] = useState(null);
  useEffect(() => { if (!open) { setPendingRole(null); setName(person.name); } }, [open, person.name]);
  const ids = memberOf.map((c) => c.id);
  const scoped = person.role === "editor" || person.role === "partner";

  return (
    <li style={{ borderColor: COLORS.border, backgroundColor: open ? COLORS.bgElevated : "transparent" }}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-[rgba(255,255,255,0.02)]">
        <Avatar name={person.name} email={person.email} role={person.role} />
        <span className="flex-1 min-w-0 flex flex-col">
          <span style={{ color: COLORS.textPrimary }} className="text-sm font-semibold truncate">{person.name}{isSelf ? <span style={{ color: COLORS.textMuted }} className="font-normal"> (you)</span> : null}</span>
          <span style={{ color: COLORS.textMuted }} className="text-xs truncate">{person.email}</span>
        </span>
        <span className="hidden sm:flex flex-wrap justify-end gap-1 max-w-[45%]">
          {scoped && memberOf.length === 0 && <span style={{ color: COLORS.orange }} className="text-xs font-semibold">No channel</span>}
          {memberOf.map((c) => <span key={c.id} style={{ backgroundColor: COLORS.violetSoft, color: COLORS.violet }} className="rounded-full px-2 py-0.5 text-xs font-semibold">{c.name}</span>)}
        </span>
        <RolePill role={person.role} />
        <span aria-hidden="true" style={{ color: COLORS.textFaint, transform: open ? "rotate(90deg)" : "none" }} className="transition-transform text-sm">›</span>
      </button>

      {open && (
        <div className="px-4 pb-5 pt-1 flex flex-col gap-5">
          <Field label="Name">
            <div className="flex gap-2 max-w-md">
              <input value={name} onChange={(e) => { setName(e.target.value); setNameSaved(false); }} style={field} className={inputCls} />
              {name.trim() && name.trim() !== person.name && (
                <button type="button" onClick={() => { onUpdateUserName(person.uid, name.trim()); setNameSaved(true); }} style={primaryBtn} className="rounded-xl px-4 min-h-[44px] text-sm font-bold shrink-0">Save</button>
              )}
              {nameSaved && name.trim() === person.name && <span style={{ color: COLORS.teal }} className="self-center text-[13px] font-semibold">Saved ✓</span>}
            </div>
          </Field>

          <div className="flex flex-col gap-2">
            <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-semibold">Role</span>
            {isSelf ? <Note tone="warn">You can't change your own role. Ask another admin.</Note> : (
              <>
                <RoleChoice value={pendingRole || person.role} onChange={(r) => setPendingRole(r === person.role ? null : r)} />
                {pendingRole && (
                  <div style={{ backgroundColor: COLORS.orangeSoft, borderColor: `${COLORS.orange}66` }} className="rounded-xl border px-3.5 py-3 flex items-center gap-3 flex-wrap">
                    <span style={{ color: COLORS.textPrimary }} className="text-[13px] flex-1 min-w-[200px]">Change {person.name} from <b>{ROLE[person.role] ? ROLE[person.role].label : person.role}</b> to <b>{ROLE[pendingRole].label}</b>?</span>
                    <button type="button" onClick={() => setPendingRole(null)} style={quietBtn} className="rounded-xl border px-3.5 min-h-[40px] text-[13px] font-semibold">Cancel</button>
                    <button type="button" onClick={() => { onUpdateUserRole(person.uid, pendingRole); setPendingRole(null); }} style={{ backgroundColor: COLORS.orange, color: "#2A1206" }} className="rounded-xl px-3.5 min-h-[40px] text-[13px] font-bold">Change role</button>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-semibold">Channels</span>
            {!scoped && <span style={{ color: COLORS.textMuted }} className="text-xs">{ROLE[person.role] ? ROLE[person.role].label : "This role"}s aren't limited by channel, so this only matters if their role changes.</span>}
            <ChannelChoice channels={channels} value={ids} onToggle={(id) => onSetUserChannels(person.uid, ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])} />
          </div>
          <span style={{ color: COLORS.textFaint }} className="text-xs">The sign-in email can't be changed here. They can change it themselves, or you can in the Firebase console.</span>
        </div>
      )}
    </li>
  );
}

function AddPerson({ channels, onCreateUser, onCreated }) {
  const [name, setName] = useState(""), [email, setEmail] = useState(""), [pw, setPw] = useState("");
  const [role, setRole] = useState("editor"), [chans, setChans] = useState([]);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const firstRef = useRef(null);
  useEffect(() => { if (firstRef.current) firstRef.current.focus(); }, []);
  const ok = email.trim() && /@/.test(email) && pw.length >= 6 && !busy;
  const suggest = () => {
    const words = ["river", "maple", "harbor", "cedar", "summit", "lumen", "falcon", "copper", "atlas", "orbit"];
    const a = new Uint32Array(3); crypto.getRandomValues(a);
    setPw(`${words[a[0] % 10]}-${words[a[1] % 10]}-${100 + (a[2] % 900)}`);
  };
  const submit = async (e) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    const problem = await onCreateUser({ email: email.trim(), password: pw, displayName: name.trim(), role, channelIds: chans });
    setBusy(false);
    if (problem) setErr(problem);
    else onCreated({ name: name.trim() || email.trim(), email: email.trim(), password: pw });
  };
  return (
    <form onSubmit={submit} style={{ backgroundColor: COLORS.bgElevated, borderColor: COLORS.border }} className="rounded-xl border p-4 sm:p-5 flex flex-col gap-4" data-testid="team-add-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input ref={firstRef} value={name} onChange={(e) => setName(e.target.value)} placeholder="Samuel Ray" style={field} className={inputCls} /></Field>
        <Field label="Email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" style={field} className={inputCls} /></Field>
        <Field label="Temporary password" hint="They should change it from their own Settings after signing in.">
          <div className="flex gap-2">
            <input value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 6 characters" spellCheck={false} style={field} className={`${inputCls} font-mono`} />
            <button type="button" onClick={suggest} style={quietBtn} className="rounded-xl border px-3 min-h-[44px] text-[13px] font-semibold shrink-0">Suggest</button>
          </div>
        </Field>
      </div>
      <div className="flex flex-col gap-2"><span style={{ color: COLORS.textPrimary }} className="text-[13px] font-semibold">Role</span><RoleChoice value={role} onChange={setRole} /></div>
      {(role === "editor" || role === "partner") && (
        <div className="flex flex-col gap-2"><span style={{ color: COLORS.textPrimary }} className="text-[13px] font-semibold">Channels</span><ChannelChoice channels={channels} value={chans} onToggle={(id) => setChans((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))} /></div>
      )}
      {err && <Note tone="danger">{err}</Note>}
      <div><button type="submit" disabled={!ok} style={primaryBtn} className="rounded-xl px-5 min-h-[44px] text-sm font-bold disabled:opacity-40">{busy ? "Creating…" : "Create account"}</button></div>
    </form>
  );
}

function CreatedNote({ info, onDone }) {
  const [copied, setCopied] = useState(false);
  const text = `Your Workflow Controller account:\nhttps://planonly.github.io/workflow/\nEmail: ${info.email}\nTemporary password: ${info.password}\nPlease change the password from Settings after you sign in.`;
  return (
    <div style={{ backgroundColor: COLORS.tealSoft, borderColor: `${COLORS.teal}55` }} className="rounded-xl border px-4 py-3 flex items-center gap-3 flex-wrap" data-testid="team-created">
      <span style={{ color: COLORS.textPrimary }} className="text-[13px] flex-1 min-w-[220px]"><b>{info.name}</b> can sign in now. Send them their sign-in details.</span>
      <button type="button" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => {})} style={primaryBtn} className="rounded-xl px-3.5 min-h-[40px] text-[13px] font-bold">{copied ? "Copied ✓" : "Copy sign-in details"}</button>
      <button type="button" onClick={onDone} aria-label="Dismiss" style={{ color: COLORS.textMuted }} className="px-2 min-h-[40px]"><X size={14} /></button>
    </div>
  );
}

// ---------- Clip Studio ----------

function StudioSection({ isAdmin, aiConfig, onSave }) {
  const cfg = aiConfig || {};
  const start = { anthropicKey: cfg.anthropicKey || "", model: cfg.model || "claude-sonnet-5-5", adOptions: cfg.adOptions || "", voMode: !cfg.voMode || cfg.voMode === "standard" ? "mixed" : cfg.voMode, geminiKey: cfg.geminiKey || "", designFree: !!cfg.designFree };
  const [v, setV0] = useState(start);
  const [saved, setSaved] = useState(false);
  const known = MODELS.some((m) => m.id === v.model);
  const [custom, setCustom] = useState(!known);
  // The team settings can arrive after this screen opens. Until someone edits
  // the form, it follows them, so it never shows empty keys over saved ones.
  const [touched, setTouched] = useState(false);
  const setV = (next) => { setTouched(true); setV0(next); };
  const startSig = JSON.stringify(start);
  useEffect(() => { if (!touched) setV0(start); }, [startSig]); // eslint-disable-line react-hooks/exhaustive-deps
  const [geminiTest, setGeminiTest] = useState(null); // null | "testing" | { ok, text }
  const testGemini = async () => {
    setGeminiTest("testing");
    try {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": v.geminiKey } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setGeminiTest({ ok: false, text: `Google refused it: ${(j.error && j.error.message) || `HTTP ${r.status}`}` }); return; }
      const names = (j.models || []).map((m) => String(m.name || "").replace(/^models\//, ""));
      const want = ["gemini-3.8-flash", "gemini-4-argon"];
      const missing = want.filter((w) => !names.includes(w));
      setGeminiTest({ ok: !missing.length, text: missing.length ? `The key works, but this account can't use ${missing.join(" or ")} yet.` : "Connected: the key works and both Gemini models are available." });
    } catch (e) {
      setGeminiTest({ ok: false, text: `Couldn't reach Google: ${(e && e.message) || "unknown error"}` });
    }
  };
  const dirty = v.anthropicKey !== start.anthropicKey || v.model !== start.model || v.adOptions !== start.adOptions || v.voMode !== start.voMode || v.geminiKey !== start.geminiKey || v.designFree !== start.designFree;

  if (!isAdmin) {
    return (
      <Card title="Clip Studio" sub="Clip Studio writes titles, scripts and animations with Claude. An admin sets it up for the whole team.">
        <StatusLine ok={!!cfg.anthropicKey} okText="Ready to use." noText="Not set up yet. Ask an admin." />
      </Card>
    );
  }
  const save = () => { onSave(v); setTouched(false); setSaved(true); setTimeout(() => setSaved(false), 2500); };
  return (
    <>
      <Card title="Clip Studio" sub="Set once here and it works for the whole team. Stored in the app's database behind sign-in, never in the code."
        right={<StatusLine ok={!!start.anthropicKey} okText="Connected" noText="No key yet" compact />}>
        <Field label="Anthropic API key" hint="From console.anthropic.com → API keys. Give it a monthly spending limit there.">
          <Secret value={v.anthropicKey} onChange={(e) => setV({ ...v, anthropicKey: e.target.value.trim() })} placeholder="sk-ant-…" testid="studio-key" />
        </Field>
        <ChoiceGroup title="Models" testid="vo-mode"
          hint="The first model does all the thinking, for voice-over videos and clip packages alike: research, scripts, titles, thumbnails and descriptions, and what each animation and shot should show. The second only draws the animations from those plans. Prices are for one voice-over video, roughly; each package shows what it really cost."
          choices={VO_MODE_CHOICES.filter((m) => !m.test)} value={v.voMode} onPick={(id) => setV({ ...v, voMode: id })} />
        <div style={{ borderColor: COLORS.border }} className="rounded-xl border px-3.5 py-3 flex flex-col gap-3" data-testid="other-providers">
          <ChoiceGroup title="Testing other providers" testid="vo-mode-test"
            hint="Other companies' models, so you can compare them with Claude on the same task. Each needs its own API key below."
            choices={VO_MODE_CHOICES.filter((m) => m.test).map((m) => ({ ...m, note: m.needs === "gemini" && !v.geminiKey ? `${m.note} · add a Gemini key first` : m.note }))} value={v.voMode} onPick={(id) => setV({ ...v, voMode: id })} />
          <Field label="Google Gemini API key" hint="From aistudio.google.com → Get API key. Give it a budget in Google Cloud billing. The first 5,000 Google searches a month are free.">
            <Secret value={v.geminiKey} onChange={(e) => { setGeminiTest(null); setV({ ...v, geminiKey: e.target.value.trim() }); }} placeholder="AIza…" testid="gemini-key" />
          </Field>
          <div className="flex items-center gap-3 flex-wrap -mt-1" data-testid="gemini-status">
            <StatusLine ok={!!start.geminiKey && v.geminiKey === start.geminiKey} okText="Key saved" noText={v.geminiKey && v.geminiKey !== start.geminiKey ? "Not saved yet: press Save for everyone below" : "No key yet"} compact />
            {v.geminiKey && <button type="button" onClick={testGemini} disabled={geminiTest === "testing"} style={quietBtn} className="rounded-lg border px-3 min-h-[34px] text-xs font-semibold disabled:opacity-50" data-testid="gemini-test">{geminiTest === "testing" ? "Testing…" : "Test the key"}</button>}
            {geminiTest && geminiTest !== "testing" && <span style={{ color: geminiTest.ok ? COLORS.teal : COLORS.orange }} className="text-xs leading-snug">{geminiTest.text}</span>}
          </div>
        </div>
        <Field label="Ad-suitability options (optional)" hint="Your own self-certification categories, if they differ from YouTube's standard list. One per line.">
          <textarea value={v.adOptions} onChange={(e) => setV({ ...v, adOptions: e.target.value })} rows={4} style={field} className="w-full rounded-xl border px-3.5 py-3 text-sm outline-none leading-relaxed focus:ring-2 focus:ring-[rgba(45,212,196,0.35)]" />
        </Field>
        <SaveBar dirty={dirty} saved={saved} canSave={!!v.anthropicKey} onSave={save} onReset={() => { setV0(start); setTouched(false); setCustom(!MODELS.some((m) => m.id === start.model)); }} />
      </Card>
    </>
  );
}

// ---------- photo search ----------

function PhotoSearchSection({ aiConfig, onSave }) {
  const saved = (aiConfig && aiConfig.braveKey) || "";
  const [key, setKey] = useState(saved), [touched, setTouched] = useState(false), [done, setDone] = useState(false);
  const [test, setTest] = useState(null); // null | "testing" | { ok, text }
  useEffect(() => { if (!touched) setKey(saved); }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const check = async () => {
    setTest("testing");
    try { const n = await testPhotoKey(); setTest({ ok: n > 0, text: n ? `Working: a test search found ${n} photos.` : "The key works, but the test search found nothing. Try again in a moment." }); }
    catch (e) { setTest({ ok: false, text: e.message }); }
  };
  return (
    <Card title="Photo search" sub="Find photos on every photo slot, and Photos in Tools: live pictures from the web, news sites included." right={<StatusLine ok={!!saved} okText="Key saved" noText="No key yet" compact />} testid="photo-settings">
      <Field label="Brave Search API key" hint="From api-dashboard.search.brave.com → API keys, on the Search plan. Each month starts with $5 of credit, about 1,000 searches.">
        <Secret value={key} onChange={(e) => { setTouched(true); setTest(null); setKey(e.target.value.trim()); }} placeholder="Paste the key" testid="brave-key" />
      </Field>
      {saved && key === saved && <div className="flex items-center gap-3 flex-wrap">
        <button type="button" onClick={check} disabled={test === "testing"} style={quietBtn} className="rounded-lg border px-3 min-h-[36px] text-xs font-semibold disabled:opacity-50" data-testid="photo-test">{test === "testing" ? "Testing…" : "Test the key"}</button>
        {test && test !== "testing" && <span style={{ color: test.ok ? COLORS.teal : COLORS.orange }} className="text-xs leading-snug">{test.text}</span>}
      </div>}
      <SaveBar dirty={key !== saved} saved={done} canSave onSave={() => { onSave({ braveKey: key }); setTouched(false); setDone(true); setTimeout(() => setDone(false), 2500); }} onReset={() => { setKey(saved); setTouched(false); }} />
    </Card>
  );
}

function StatusLine({ ok, okText, noText, compact }) {
  const c = ok ? COLORS.teal : COLORS.orange;
  return (
    <span style={{ color: c }} className={`flex items-center gap-2 ${compact ? "text-xs" : "text-sm"} font-semibold`}>
      <span aria-hidden="true" style={{ backgroundColor: c }} className="w-2 h-2 rounded-full" />{ok ? okText : noText}
    </span>
  );
}
function SaveBar({ dirty, saved, canSave, onSave, onReset, label = "Save for everyone", testid }) {
  return (
    <div style={{ borderColor: COLORS.border }} className="border-t pt-4 flex items-center gap-3 flex-wrap">
      <button type="button" onClick={onSave} disabled={!dirty || !canSave} style={primaryBtn} className="rounded-xl px-5 min-h-[44px] text-sm font-bold disabled:opacity-40" data-testid={testid}>{label}</button>
      {dirty && <button type="button" onClick={onReset} style={{ color: COLORS.textMuted }} className="text-[13px] font-semibold">Undo changes</button>}
      {saved && !dirty && <Note>Saved for the whole team.</Note>}
      {!dirty && !saved && <span style={{ color: COLORS.textFaint }} className="text-[13px]">No changes</span>}
    </div>
  );
}

// ---------- voice-over audio ----------

// Voice-over audio for Clip Studio's voice-over videos. Admins set the key and
// pick a voice from their ElevenLabs account; everyone else sees whether it's ready.
// a titled block inside a settings card
function Section({ title, right, children, testid }) {
  return (
    <section style={{ backgroundColor: COLORS.bg, borderColor: COLORS.border }} className="rounded-2xl border p-4 flex flex-col gap-3" data-testid={testid}>
      <div className="flex items-center justify-between gap-3">
        <h3 style={{ color: COLORS.textPrimary }} className="text-sm font-semibold">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

export function VoiceSettings({ isAdmin, aiConfig, aiConfigReady = true, onSave }) {
  const cfg = aiConfig || {};
  const [key, setKey] = useState(cfg.elevenKey || "");
  const [voiceId, setVoiceId] = useState(cfg.elevenVoiceId || "");
  const [voiceName, setVoiceName] = useState(cfg.elevenVoiceName || "");
  const [model, setModel] = useState(cfg.elevenModel || "eleven_v4");
  // the admin's settings for each model family (as in ElevenLabs' panel); anything not set is the voice's own
  const [sets, setSets] = useState(cfg.elevenSettings || {});
  const [own, setOwn] = useState(null);
  const [showVoices, setShowVoices] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [voices, setVoices] = useState(null);
  const [voiceQuery, setVoiceQuery] = useState("");
  const [usableOnly, setUsableOnly] = useState(true);
  const [lib, setLib] = useState({ q: "", list: null, busy: false, err: "" });
  const [adding, setAdding] = useState("");
  useEffect(() => {
    const q = voiceQuery.trim();
    if (!showVoices && voices && voices.some((v) => v.id === voiceId)) return undefined;
    if (!key.trim() || q.length < 2) { setLib({ q, list: null, busy: false, err: "" }); return undefined; }
    const ac = new AbortController();
    const t = setTimeout(() => {
      setLib((l) => ({ ...l, q, busy: true, err: "" }));
      searchLibrary(key.trim(), q, ac.signal).then((list) => setLib({ q, list, busy: false, err: "" }))
        .catch((e) => { if (!e.cancelled) setLib({ q, list: [], busy: false, err: `${e.message}${e.detail ? ` (${e.detail})` : ""}` }); });
    }, 400);
    return () => { clearTimeout(t); ac.abort(); };
  }, [voiceQuery, key, showVoices]); // eslint-disable-line react-hooks/exhaustive-deps
  const addAndUse = async (v) => {
    setAdding(v.id); setErr("");
    try {
      const id = await addLibraryVoice(key.trim(), v.owner, v.id, v.name);
      const all = await listVoices(key.trim());
      setVoices([...all].sort((a, b) => (a.category === "premade" ? 0 : 1) - (b.category === "premade" ? 0 : 1)));
      touched.current = true; setVoiceId(id); setVoiceName(v.name);
    } catch (e) { setErr(`Couldn't add ${v.name}: ${e.message}${e.detail ? ` (${e.detail})` : ""}`); }
    setAdding("");
  };
  const [models, setModels] = useState(null);
  const [credit, setCredit] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  const [playing, setPlaying] = useState(null);
  const audioRef = useRef(null);
  useEffect(() => () => { if (audioRef.current) audioRef.current.pause(); }, []);

  const load = async () => {
    setLoading(true); setErr("");
    try {
      const [v, m, c] = await Promise.all([listVoices(key.trim()), listModels(key.trim()).catch(() => null), credits(key.trim())]);
      // Default (premade) voices first: they're the only ones a free plan can use through the API.
      setVoices([...v].sort((a, b) => (a.category === "premade" ? 0 : 1) - (b.category === "premade" ? 0 : 1)));
      setModels(m); setCredit(c);
    } catch (e) {
      setErr(`${e.message}${e.detail ? ` (${e.detail})` : ""}`);
    }
    setLoading(false);
  };
  // The team settings can arrive after this screen opens (a reload straight onto Settings): until the admin
  // changes something here, the fields follow what's saved, and the voice list loads once a key is there.
  const touched = useRef(false);
  useEffect(() => {
    if (touched.current) return;
    setKey(cfg.elevenKey || ""); setVoiceId(cfg.elevenVoiceId || ""); setVoiceName(cfg.elevenVoiceName || "");
    setModel(cfg.elevenModel || "eleven_v4"); setSets(cfg.elevenSettings || {});
  }, [cfg.elevenKey, cfg.elevenVoiceId, cfg.elevenVoiceName, cfg.elevenModel, JSON.stringify(cfg.elevenSettings || null)]);
  // the chosen voice's own settings: where every slider starts until it's changed
  useEffect(() => {
    let live = true; setOwn(null);
    if (key.trim() && voiceId) voiceOwnSettings(key.trim(), voiceId).then((o) => { if (live) setOwn(o); }).catch(() => {});
    return () => { live = false; };
  }, [key, voiceId]); // eslint-disable-line react-hooks/exhaustive-deps
  const triedLoad = useRef(false);
  useEffect(() => {
    if (!isAdmin || !key.trim() || voices || triedLoad.current || key !== (cfg.elevenKey || "")) return;
    triedLoad.current = true; load();
  }, [isAdmin, key, cfg.elevenKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const preview = (v) => {
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    if (playing === v.id || !v.preview) { setPlaying(null); return; }
    const a = new Audio(v.preview);
    a.onended = () => setPlaying(null);
    a.play().catch(() => setPlaying(null));
    audioRef.current = a; setPlaying(v.id);
  };
  // a short sample with exactly the settings on screen (saved or not), so a reading can be heard before saving
  const [testing, setTesting] = useState(false);
  const testSpeed = async (tone) => {
    setTesting(typeof tone === "string" ? tone : true); setErr("");
    try {
      const blob = await speak({ key: key.trim(), voiceId, modelId: model, tone: typeof tone === "string" ? tone : "", opts: { ...sets, vary: false }, text: "France has deployed seventy thousand police officers nationwide, ahead of new protests over the cost of living." });
      if (audioRef.current) audioRef.current.pause();
      const a = new Audio(URL.createObjectURL(blob)); a.onended = () => setPlaying(null); audioRef.current = a; a.play().catch(() => {});
    } catch (e) { setErr(`${e.message}${e.detail ? ` (${e.detail})` : ""}`); }
    setTesting(false);
  };
  const dirty = key.trim() !== (cfg.elevenKey || "") || voiceId !== (cfg.elevenVoiceId || "") || model !== (cfg.elevenModel || "eleven_v4") || JSON.stringify(sets) !== JSON.stringify(cfg.elevenSettings || {});
  const save = () => {
    onSave({ elevenKey: key.trim(), elevenVoiceId: voiceId, elevenVoiceName: voiceName, elevenModel: model, elevenSettings: sets, elevenVary: false });
    touched.current = false; setSaved(true); setTimeout(() => setSaved(false), 2500);
  };
  const reset = () => { touched.current = false; setModel(cfg.elevenModel || "eleven_v4"); setSets(cfg.elevenSettings || {}); setKey(cfg.elevenKey || ""); setVoiceId(cfg.elevenVoiceId || ""); setVoiceName(cfg.elevenVoiceName || ""); };
  const freePlan = !!(credit && credit.tier === "free");
  const chosen = voices && voices.find((v) => v.id === voiceId);
  const chosenLocked = freePlan && chosen && chosen.category !== "premade";
  const words = voiceQuery.toLowerCase().split(/\s+/).filter(Boolean);
  // the Voice Library: searched as the admin types (the website's search), for voices not on the account yet
  const shown = (voices || []).filter((v) => v.id !== voiceId && (!freePlan || !usableOnly || v.category === "premade")
    && words.every((w) => (v.search || `${v.name} ${v.desc}`.toLowerCase()).includes(w)));
  const left = credit && credit.limit > 0 ? Math.max(0, credit.limit - credit.used) : null;

  if (!isAdmin) {
    return (
      <Card title="Voice-over audio" sub="Clip Studio reads voice-over scripts aloud with ElevenLabs. An admin picks the voice for the whole team." testid="voice-settings">
        <StatusLine ok={!!(cfg.elevenKey && cfg.elevenVoiceId)} okText={`Ready to use${cfg.elevenVoiceName ? ` · voice: ${cfg.elevenVoiceName}` : ""}`} noText="Not set up yet. Ask an admin." />
      </Card>
    );
  }
  // until the team settings arrive, say so (rather than an empty form that looks unset)
  if (!aiConfigReady) {
    return (
      <Card title="Voice-over audio" sub="Clip Studio reads voice-over scripts aloud with ElevenLabs, in the voice you pick here." testid="voice-settings">
        <div className="flex items-center gap-2.5 py-2" data-testid="voice-settings-loading">
          <span aria-hidden="true" className="inline-block w-4 h-4 rounded-full border-2 animate-spin" style={{ borderColor: COLORS.border, borderTopColor: COLORS.teal }} />
          <span style={{ color: COLORS.textMuted }} className="text-[13px]">Loading the team's voice settings…</span>
        </div>
      </Card>
    );
  }
  const playBtn = (v) => (
    <button type="button" onClick={() => preview(v)} disabled={!v.preview} aria-label={playing === v.id ? "Stop" : `Play a sample of ${v.name}`}
      style={{ backgroundColor: COLORS.bgElevated, color: COLORS.textPrimary, borderColor: COLORS.border }} className="w-10 h-10 rounded-full border flex items-center justify-center shrink-0 disabled:opacity-30 text-xs">
      {playing === v.id ? "■" : "▶"}
    </button>
  );
  return (
    <Card title="Voice-over audio" sub="Clip Studio reads voice-over scripts aloud with ElevenLabs, with the voice and settings you choose here."
      right={<StatusLine ok={!!(cfg.elevenKey && cfg.elevenVoiceId)} okText="Ready" noText="Not set up" compact />} testid="voice-settings">
      {err && <Note tone="danger">{err}</Note>}

      <Section title="Voice" right={voices ? <button type="button" onClick={() => setShowVoices((x) => !x)} style={{ color: COLORS.teal }} className="text-[13px] font-bold" data-testid="eleven-change-voice">{showVoices ? "Done" : chosen ? "Change voice" : "Pick a voice"}</button> : null} testid="eleven-voice">
        {chosenLocked && <Note tone="warn">The voice in use ({chosen.name}) needs a paid plan, so audio will fail. Pick a default voice and save.</Note>}
        {chosen ? (
          <div className="flex items-center gap-3" data-testid="eleven-current">
            {playBtn(chosen)}
            <span className="flex-1 min-w-0 flex flex-col">
              <span style={{ color: COLORS.textPrimary }} className="text-[15px] font-semibold truncate">{chosen.name}</span>
              {chosen.desc && <span style={{ color: COLORS.textMuted }} className="text-xs truncate">{chosen.desc}</span>}
            </span>
            <span style={{ color: COLORS.teal }} className="text-xs font-bold shrink-0">{voiceId === (cfg.elevenVoiceId || "") ? "✓ In use" : "Selected · save to use"}</span>
          </div>
        ) : (
          <span style={{ color: COLORS.textMuted }} className="text-[13px]">{loading ? <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="inline-block w-3.5 h-3.5 rounded-full border-2 animate-spin" style={{ borderColor: COLORS.border, borderTopColor: COLORS.teal }} />Loading the voices from ElevenLabs…</span> : voiceName ? <>In use: <b style={{ color: COLORS.textPrimary }}>{voiceName}</b></> : !key.trim() ? "Add the ElevenLabs key below first." : "Load the voices to pick one."}</span>
        )}
        {(showVoices || (voices && !chosen)) && (
          <div className="flex flex-col gap-2">
        {voices && (
          <>
                        <div className="flex flex-wrap items-center gap-3">
              <input type="search" value={voiceQuery} onChange={(e) => setVoiceQuery(e.target.value)} placeholder="Search: name, accent, male, news…" aria-label="Search voices" data-testid="eleven-search" style={field} className={`${inputCls} flex-1 min-w-[200px]`} />
              {freePlan && (
                <label style={{ color: COLORS.textMuted }} className="flex items-center gap-2 text-[13px]">
                  <input type="checkbox" checked={usableOnly} onChange={(e) => setUsableOnly(e.target.checked)} data-testid="eleven-usable-only" /> Only voices this plan can use
                </label>
              )}
            </div>
            {freePlan && <span style={{ color: COLORS.textMuted }} className="text-xs leading-relaxed" data-testid="eleven-free-note">On ElevenLabs' free plan only the default voices work through the API. Voices added from the Voice Library are marked and won't work until the plan is upgraded.</span>}
            <div style={{ borderColor: COLORS.border }} className="rounded-xl border divide-y max-h-[420px] overflow-y-auto" data-testid="eleven-voices">
              {voices.length === 0 && <p style={{ color: COLORS.textMuted }} className="px-4 py-5 text-sm">No voices on this account yet.</p>}
              {voices.length > 1 && shown.length === 0 && <p style={{ color: COLORS.textMuted }} className="px-4 py-5 text-sm">No voice on your account matches{voiceQuery ? ` "${voiceQuery}"` : ""}{freePlan && usableOnly ? " among the ones this plan can use" : ""}.</p>}
              {voiceQuery.trim().length >= 2 && shown.length > 0 && <p style={{ color: COLORS.textMuted, backgroundColor: COLORS.bg }} className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider">On your account</p>}
              {shown.map((v) => {
                const locked = freePlan && v.category !== "premade", on = voiceId === v.id;
                return (
                  <div key={v.id} style={{ borderColor: COLORS.border, backgroundColor: on ? COLORS.tealSoft : "transparent" }} className="px-3 py-2.5 flex items-center gap-3">
                    <button type="button" onClick={() => preview(v)} disabled={!v.preview} aria-label={playing === v.id ? "Stop" : `Play a sample of ${v.name}`}
                      style={{ backgroundColor: COLORS.bgElevated, color: COLORS.textPrimary, borderColor: COLORS.border }} className="w-10 h-10 rounded-full border flex items-center justify-center shrink-0 disabled:opacity-30 text-xs">
                      {playing === v.id ? "■" : "▶"}
                    </button>
                    <span className="flex-1 min-w-0 flex flex-col">
                      <span style={{ color: COLORS.textPrimary }} className="text-sm font-semibold truncate">{v.name}</span>
                      {v.desc && <span style={{ color: COLORS.textMuted }} className="text-xs truncate">{v.desc}</span>}
                      {locked && <span style={{ color: COLORS.orange }} className="text-xs font-semibold" data-testid={`eleven-locked-${v.id}`}>Needs a paid plan</span>}
                    </span>
                    <button type="button" onClick={() => { touched.current = true; setVoiceId(v.id); setVoiceName(v.name); }} aria-pressed={on} data-testid={`eleven-use-${v.id}`}
                      style={on ? { color: COLORS.teal } : quietBtn} className={`rounded-xl px-3 min-h-[38px] text-[13px] font-bold shrink-0 ${on ? "" : "border"}`}>{on ? "✓ Selected" : "Use"}</button>
                  </div>
                );
              })}
              {voiceQuery.trim().length >= 2 && (() => {
                const mine = new Set((voices || []).map((v) => v.id));
                const list = (lib.list || []).filter((v) => !mine.has(v.id));
                return (
                  <div data-testid="eleven-library">
                    <p style={{ color: COLORS.textMuted, backgroundColor: COLORS.bg }} className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider">From the ElevenLabs Voice Library{lib.busy ? " · searching…" : lib.list ? ` · ${list.length}` : ""}</p>
                    {lib.err && <p style={{ color: COLORS.danger }} className="px-4 py-3 text-xs">{lib.err}</p>}
                    {lib.list && !lib.busy && !list.length && !lib.err && <p style={{ color: COLORS.textMuted }} className="px-4 py-4 text-sm">Nothing in the Voice Library matches "{lib.q}".</p>}
                    {list.map((v) => (
                      <div key={v.id} style={{ borderColor: COLORS.border }} className="px-3 py-2.5 flex items-center gap-3 border-t">
                        <button type="button" onClick={() => preview(v)} disabled={!v.preview} aria-label={playing === v.id ? "Stop" : `Play a sample of ${v.name}`}
                          style={{ backgroundColor: COLORS.bgElevated, color: COLORS.textPrimary, borderColor: COLORS.border }} className="w-10 h-10 rounded-full border flex items-center justify-center shrink-0 disabled:opacity-30 text-xs">{playing === v.id ? "■" : "▶"}</button>
                        <span className="flex-1 min-w-0 flex flex-col">
                          <span style={{ color: COLORS.textPrimary }} className="text-sm font-semibold truncate">{v.name}</span>
                          <span style={{ color: COLORS.textMuted }} className="text-xs truncate">{v.desc}{v.users ? ` · used by ${v.users.toLocaleString("en-US")}` : ""}</span>
                          {freePlan && <span style={{ color: COLORS.orange }} className="text-xs font-semibold">Needs a paid plan</span>}
                        </span>
                        <button type="button" onClick={() => addAndUse(v)} disabled={!!adding} data-testid={`eleven-lib-use-${v.id}`}
                          style={quietBtn} className="rounded-xl border px-3 min-h-[38px] text-[13px] font-bold shrink-0 disabled:opacity-40">{adding === v.id ? "Adding…" : "Add and use"}</button>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
            {voiceQuery.trim().length < 2 && <span style={{ color: COLORS.textMuted }} className="text-xs">Type at least two letters to search the whole ElevenLabs Voice Library too, not just the voices on this account.</span>}
          </>
        )}
          </div>
        )}
      </Section>

      <Section title="Model and settings" testid="eleven-model-settings">
        {models && models.length ? (
          <select value={model} onChange={(e) => { touched.current = true; setModel(e.target.value); }} style={field} className={inputCls} data-testid="eleven-model">
            {!models.some((m) => m.id === model) && <option value={model}>{model}</option>}
            {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        ) : <input value={model} onChange={(e) => { touched.current = true; setModel(e.target.value); }} style={field} className={`${inputCls} font-mono`} data-testid="eleven-model" />}
        {(() => {
          // the voice settings for this model, as ElevenLabs' own panel lays them out
          const fam = familyOf(model), base = own || { speed: 1, stability: 0.5, similarity: 0.75, style: 0, speakerBoost: true, clone: 0 };
          const val = { ...base, ...(sets[fam] || {}) };
          const setVal = (k, v) => { touched.current = true; setSets((all) => ({ ...all, [fam]: { ...(all[fam] || {}), [k]: v } })); };
          const changed = !!(sets[fam] && Object.keys(sets[fam]).length);
          const SL = {
            speed: ["Speed", "Slower", "Faster", 0.7, 1.2, 0.01],
            stability: fam === "v2" ? ["Stability", "More variable", "More stable", 0, 1, 0.01] : fam === "v3" ? ["Stability", "Creative", "Robust", 0, 1, 0.5] : ["Stability", "Creative", "Robust", 0, 1, 0.01],
            similarity: ["Similarity", "Low", "High", 0, 1, 0.01],
            style: ["Style Exaggeration", "None", "Exaggerated", 0, 1, 0.01],
            clone: ["Clone strength", "Low", "High", 0, 1, 0.01],
          };
          return (
            <div className="flex flex-col gap-4" data-testid="eleven-settings">
              <div className="flex items-center justify-between">
                <span style={{ color: COLORS.textMuted }} className="text-xs">{changed ? "Changed from the voice's own" : "The voice's own settings, as in ElevenLabs"}</span>
                {changed && <button type="button" onClick={() => { touched.current = true; setSets((all) => { const n = { ...all }; delete n[fam]; return n; }); }} style={{ color: COLORS.textMuted }} className="text-xs font-semibold" data-testid="eleven-reset-values">Reset values (the voice's own)</button>}
              </div>
              {FIELDS[fam].map((k) => k === "speakerBoost" ? (
                <label key={k} className="flex items-center justify-between text-[13px]" style={{ color: COLORS.textPrimary }}>
                  <span className="font-semibold">Speaker boost</span>
                  <input type="checkbox" checked={!!val.speakerBoost} onChange={(e) => setVal("speakerBoost", e.target.checked)} data-testid="eleven-speakerBoost" />
                </label>
              ) : (
                <div key={k} className="flex flex-col gap-1" data-testid={`eleven-${k}`}>
                  <div className="flex items-baseline justify-between">
                    <span style={{ color: COLORS.textPrimary }} className="text-[13px] font-semibold">{SL[k][0]}</span>
                    <span style={{ color: COLORS.textMuted }} className="text-xs tabular-nums">{fam === "v3" && k === "stability" ? ({ 0: "Creative", 0.5: "Natural", 1: "Robust" })[Number(val[k])] || Number(val[k]).toFixed(2) : Number(val[k]).toFixed(2)}</span>
                  </div>
                  <input type="range" style={{ accentColor: COLORS.teal }} className="w-full" min={SL[k][3]} max={SL[k][4]} step={SL[k][5]} value={Number(val[k])} onChange={(e) => setVal(k, Number(e.target.value))} aria-label={SL[k][0]} />
                  <div style={{ color: COLORS.textMuted }} className="flex justify-between text-[11px]"><span>{SL[k][1]}</span><span>{SL[k][2]}</span></div>
                </div>
              ))}
              {!own && key.trim() && voiceId && <span style={{ color: COLORS.textMuted }} className="text-xs">Loading the voice's own settings…</span>}
              {key.trim() && voiceId && (
                <button type="button" onClick={() => testSpeed("natural")} disabled={!!testing} style={{ backgroundColor: COLORS.tealSoft, color: COLORS.teal }} className="self-start rounded-xl px-4 min-h-[40px] text-[13px] font-bold inline-flex items-center gap-2 disabled:opacity-60" data-testid="eleven-hear">
                  {testing ? <span aria-hidden="true" className="inline-block w-3.5 h-3.5 rounded-full border-2 animate-spin" style={{ borderColor: COLORS.border, borderTopColor: COLORS.teal }} /> : <span aria-hidden="true">▶</span>}
                  {testing ? "Making a sample…" : "Hear a sample with these settings"}
                </button>
              )}
            </div>
          );
        })()}
      </Section>

      {left != null && (() => {
        const used = Math.min(credit.limit, credit.used), pct = Math.round((used / credit.limit) * 100), low = left / credit.limit < 0.25;
        const resets = credit.resetsAt ? new Date(credit.resetsAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—";
        const videos = Math.floor(left / 4000);
        return (
          <Section title="Usage this period" right={credit.tier ? <span style={{ color: COLORS.textMuted }} className="text-xs">{credit.tier} plan · {credit.limit.toLocaleString("en-US")} characters a month</span> : null} testid="eleven-credit">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span style={{ color: low ? COLORS.orange : COLORS.teal }} className="text-2xl font-bold tabular-nums">{left.toLocaleString("en-US")}</span>
              <span style={{ color: COLORS.textMuted }} className="text-[13px]">characters left · about {videos} voice-over video{videos === 1 ? "" : "s"} · resets {resets}</span>
            </div>
            <div className="flex items-center gap-3">
              <div style={{ backgroundColor: COLORS.border }} className="flex-1 h-1.5 rounded-full overflow-hidden" aria-hidden="true">
                <div style={{ width: `${Math.max(1, pct)}%`, backgroundColor: low ? COLORS.orange : COLORS.teal }} className="h-full rounded-full" />
              </div>
              <span style={{ color: COLORS.textMuted }} className="text-xs tabular-nums shrink-0">{used.toLocaleString("en-US")} used ({pct}%)</span>
            </div>
            {low && <span style={{ color: COLORS.orange }} className="text-xs">Running low. Audio stops working when this reaches zero, until it resets or the plan is upgraded.</span>}
          </Section>
        );
      })()}

      <Section title="ElevenLabs key" right={cfg.elevenKey && !showKey ? <button type="button" onClick={() => setShowKey(true)} style={{ color: COLORS.teal }} className="text-[13px] font-bold" data-testid="eleven-change-key">Change key</button> : null} testid="eleven-key-section">
        {cfg.elevenKey && !showKey ? (
          <span style={{ color: COLORS.textMuted }} className="text-[13px]">Saved{credit ? " and working" : ""}. The key is used from the browser, so anyone signed in to the app can read it: keep a monthly credit limit on it in ElevenLabs.</span>
        ) : (
          <>
            <div className="flex gap-2">
              <div className="flex-1 min-w-0"><Secret value={key} onChange={(e) => { touched.current = true; setKey(e.target.value); }} placeholder="sk_…" testid="eleven-key" /></div>
              <button type="button" onClick={load} disabled={!key.trim() || loading} data-testid="eleven-load" style={quietBtn} className="rounded-xl border px-4 min-h-[44px] text-sm font-semibold disabled:opacity-40 shrink-0">{loading ? "Loading…" : voices ? "Reload voices" : "Load voices"}</button>
            </div>
            <span style={{ color: COLORS.textMuted }} className="text-xs">The key is used from the browser, so anyone signed in to the app can read it. Give it a monthly credit limit in ElevenLabs.</span>
          </>
        )}
      </Section>
      <SaveBar dirty={dirty} saved={saved} canSave={!!key.trim() && !!voiceId} onSave={save} onReset={reset} label={!voiceId ? "Pick a voice to save" : "Save for everyone"} testid="eleven-save" />
    </Card>
  );
}
