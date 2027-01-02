import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { composeSources } from "./lib/sources";
import firebase, { provisioningAuth } from "./lib/firebase";
import {
  COLORS, uid, progKey, makeDefaultWorkflow, normalizeSteps, migrateLegacy,
  dayKey, displayNameFor, lsGet, lsSet, formatScriptsForRecording, formatFullDate,
  K_WORKFLOWS, K_ACTIVE, K_PROGRESS, K_RUNS, K_PROFILES, K_CHANNELS, K_ATTENDANCE, K_TASKS,
} from "./lib/core";
import { channelRoomId, dmRoomId } from "./lib/messaging";

import LoginScreen from "./components/LoginScreen";
import Dashboard from "./components/Dashboard";
import ChannelDashboard from "./components/ChannelDashboard";
import DayDetailScreen from "./components/DayDetailScreen";
import ProfileScreen from "./components/ProfileScreen";
import TasksScreen from "./components/TasksScreen";
import TargetsScreen, { MyTargetsScreen } from "./components/TargetsScreen";
import { TargetsPill } from "./components/TargetsWidget";
import { createRevision, applyAction, canAct, withRevision } from "./lib/revisions";
import AttendanceScreen from "./components/AttendanceScreen";
import MessagesScreen from "./components/MessagesScreen";
import PartnerDashboard from "./components/PartnerDashboard";
import StudioScreen from "./components/StudioScreen";
import ToolsScreen from "./components/ToolsScreen";
import { GapPrompt, IdleNudge, DaySummary, WeekTimeScreen } from "./components/DayTime";
import { computeDay, newLogId, normalizeExpect } from "./lib/dayLog";
import ErrorBoundary from "./components/ErrorBoundary";
import InsightsScreen from "./components/InsightsScreen";
import RunMode from "./components/RunMode";
import CompleteScreen from "./components/CompleteScreen";
import EditMode from "./components/EditMode";

// ---- saving big Clip Studio runs ----
const bytesOf = (o) => new Blob([JSON.stringify(o)]).size;
// The document version of a run too big for Firestore: long animation code and
// the raw reply are left out (the full run is in the file at bodyPath).
function slimPackage(doc, bodyPath) {
  const out = JSON.parse(JSON.stringify(doc));
  const walk = (x) => {
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (!x || typeof x !== "object") return;
    Object.keys(x).forEach((k) => { if (k === "code" && typeof x[k] === "string" && x[k].length > 2000) delete x[k]; else walk(x[k]); });
  };
  walk(out);
  delete out.raw;
  return { ...out, slim: true, ...(bodyPath ? { bodyPath } : { codeLost: true }) };
}
// The document (which has later edits, like voice-over audio) with what the slim version left out
function fillFromBody(pkg, body) {
  const fill = (a, b) => {
    if (Array.isArray(a) && Array.isArray(b)) { a.forEach((x, i) => fill(x, b[i])); return; }
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return;
    if (a.code == null && typeof b.code === "string") a.code = b.code;
    Object.keys(a).forEach((k) => { if (k !== "code") fill(a[k], b[k]); });
  };
  const out = JSON.parse(JSON.stringify(pkg));
  fill(out, body);
  if (out.raw == null && body && body.raw != null) out.raw = body.raw;
  return out;
}

function WorkflowController({ user }) {
  const [workflows, setWorkflows] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [progress, setProgress] = useState({});
  const [runs, setRuns] = useState([]);
  const [lastRunId, setLastRunId] = useState(null);
  const [profiles, setProfiles] = useState({});
  const [channels, setChannels] = useState([]);
  const [attendance, setAttendance] = useState({});
  const [allTasks, setTasks] = useState([]);
  // A skipped task is kept (so the YouTube watcher never makes it again, and it
  // can be restored) but it is out of every list, count and queue.
  const tasks = useMemo(() => allTasks.filter((t) => !t.skippedAt), [allTasks]);
  const skippedTasks = useMemo(() => allTasks.filter((t) => t.skippedAt).sort((a, b) => String(b.skippedAt).localeCompare(String(a.skippedAt))), [allTasks]);
  // Daily targets for editors: { [editorUid]: {long, shorts, tasks}, _default: {...} }.
  // One small document, one listener — progress itself is never stored, it's
  // counted from runs and tasks, so there's nothing here to drift out of date.
  const [targets, setTargets] = useState({});
  const [targetsError, setTargetsError] = useState(false);
  // The API key lives here rather than in the bundle: a static site publishes
  // everything it contains, so a key in the code is a key on the open web.
  // Behind Firestore auth it stays with the team.
  const [aiConfig, setAiConfig] = useState({ anthropicKey: "", model: "claude-sonnet-5", adOptions: "" });
  // Whether the first copy of each has arrived from the database. Until then
  // nothing is known, so nothing should say "no access" or "no key".
  const [profilesSynced, setProfilesSynced] = useState(false);
  const [aiConfigSynced, setAiConfigSynced] = useState(false);
  // The first copy of each shared list; until all have arrived the app shows
  // a loading bar and "Loading…" instead of empty lists.
  const [synced, setSynced] = useState({});
  const markSynced = useCallback((k) => setSynced((s) => (s[k] ? s : { ...s, [k]: true })), []);
  // if the database never answers (offline), stop waiting after a while
  useEffect(() => {
    const t = setTimeout(() => { setProfilesSynced(true); setAiConfigSynced(true); setSynced({ channels: true, tasks: true, runs: true, clipPackages: true }); }, 8000);
    return () => clearTimeout(t);
  }, []);
  // Every package the studio has ever generated — this is the history/yield
  // data. Kept lightweight: the model's narration text isn't stored, only the
  // structured result, so a busy day of generations doesn't bloat Firestore.
  const [clipPackages, setClipPackages] = useState([]);
  // Messages for whichever room is currently open, plus this person's
  // last-read timestamp per room (for unread badges). Not a single giant
  // listener for every message ever sent — each room's messages are only
  // fetched while that room is actually open, both for cost and because a
  // narrowly-scoped query is what lets the stricter Firestore rules work.
  const [openRoomMessages, setOpenRoomMessages] = useState([]);
  const [myRoomReads, setMyRoomReads] = useState({});
  // One small doc per room — last message preview + timestamp. This is what
  // drives the room list, previews, and unread badges without syncing every
  // room's full message history just to know what's new.
  const [roomMeta, setRoomMeta] = useState({});
  const [activeRoom, setActiveRoom] = useState(null);
  // Rooms with something new since this person last opened them — a
  // per-conversation badge, not a total message count, matching how most
  // chat UIs actually communicate "you have unread things" at a glance.
  const [mode, setMode] = useState("dashboard");
  const [activeChannelId, setActiveChannelId] = useState(null);
  const [selectedDayKey, setSelectedDayKey] = useState(() => dayKey(new Date().toISOString()));
  const [dayViewChannelId, setDayViewChannelId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [direction, setDirection] = useState("forward");
  const [animKey, setAnimKey] = useState(0);
  const [syncStatus, setSyncStatus] = useState("ok"); // ok | error
  const [, forceTick] = useState(0);
  const segmentStartRef = useRef(Date.now());
  // Backup reset for any path that changes activeId without going through
  // the hash handler directly (which now resets the timer itself, since
  // relying solely on activeId's value changing had a real gap — see the
  // hash handler below for what that gap was). Refreshes lastActiveAt for
  // the same reason the hash handler does — see the comment there.
  useEffect(() => {
    segmentStartRef.current = Date.now();
    if (!activeId) return;
    const key = progKey(activeId, user.uid);
    setProgress((prev) => {
      const cur = prev[key];
      if (!cur || cur.isComplete) return prev;
      return { ...prev, [key]: { ...cur, lastActiveAt: new Date().toISOString(), rev: Date.now() } };
    });
  }, [activeId]);
  const saveTimer = useRef(null);
  const isRemoteRef = useRef(false);
  // Workflow IDs created/edited locally but not yet confirmed saved by
  // Firestore. The sync listener above uses this to avoid wiping a workflow
  // that's still in flight just because one particular snapshot doesn't have
  // it yet.
  const pendingWorkflowIdsRef = useRef(new Set());
  const pendingWriteRef = useRef(false);

  useEffect(() => {
    let wfs = null, active = null, prog = {}, runHistory = [], prof = {}, chans = null;
    const rawWfs = lsGet(K_WORKFLOWS);
    if (rawWfs) { try { wfs = JSON.parse(rawWfs); } catch (e) {} }
    if (!wfs || !wfs.length) {
      const migrated = migrateLegacy();
      if (migrated) {
        wfs = [migrated.workflow];
        prog[progKey(migrated.workflow.id, user.uid)] = { stepIndex: migrated.stepIndex, isComplete: migrated.isComplete, stepTimes: migrated.stepTimes, checkedSubsteps: {}, paused: false };
      } else {
        wfs = [makeDefaultWorkflow()];
      }
    } else {
      wfs = wfs.map((w) => ({ ...w, contentType: w.contentType || "long", steps: normalizeSteps(w.steps) }));
    }
    active = lsGet(K_ACTIVE) || wfs[0].id;
    if (!wfs.find((w) => w.id === active)) active = wfs[0].id;

    const rawProg = lsGet(K_PROGRESS);
    if (rawProg) { try { prog = { ...prog, ...JSON.parse(rawProg) }; } catch (e) {} }
    const rawRuns = lsGet(K_RUNS);
    if (rawRuns) { try { runHistory = JSON.parse(rawRuns); } catch (e) {} }
    const rawProfiles = lsGet(K_PROFILES);
    if (rawProfiles) { try { prof = JSON.parse(rawProfiles); } catch (e) {} }

    const rawChannels = lsGet(K_CHANNELS);
    if (rawChannels) { try { chans = JSON.parse(rawChannels); } catch (e) {} }
    if (!chans) {
      chans = [{ id: uid(), name: "Founding Press", memberUids: [] }];
    }

    let attend = {};
    const rawAttend = lsGet(K_ATTENDANCE);
    if (rawAttend) { try { attend = JSON.parse(rawAttend); } catch (e) {} }
    let taskList = [];
    const rawTasks = lsGet(K_TASKS);
    if (rawTasks) { try { taskList = JSON.parse(rawTasks); } catch (e) {} }

    setWorkflows(wfs);
    setActiveId(active);
    setProgress(prog);
    setRuns(runHistory);
    setProfiles(prof);
    setChannels(chans);
    setAttendance(attend);
    setTasks(taskList);
    segmentStartRef.current = Date.now();
    setLoaded(true);
  }, []);

  // One-time migration: move workflows/channels/tasks/profiles out of the old single
  // shared document into their own collections, where real per-collection security
  // rules can actually apply. Gated by an explicit marker doc (not "is the collection
  // empty?") and run inside a transaction, so it can't race against the separate
  // per-user profile bootstrap effect below or against another client's session.
  useEffect(() => {
    if (!loaded) return;
    const db = firebase.firestore();
    (async () => {
      try {
        // A plain read, no transaction, before ever touching the expensive
        // path below. Migration has almost certainly already succeeded on
        // any normal load — this confirms that with a single cheap read
        // instead of entering a transaction (and its automatic internal
        // retries) every single time, for every person, on every load.
        // That retry behavior compounding across everyone's sessions is
        // exactly what turned into a sustained quota-exhaustion storm.
        const markerRef = db.collection("meta").doc("migration");
        const cheapCheck = await markerRef.get();
        if (cheapCheck.exists) return;
        await db.runTransaction(async (tx) => {
          const markerSnap = await tx.get(markerRef);
          if (markerSnap.exists) return; // already migrated — nothing to do
          const legacyRef = db.collection("sharedData").doc("workflowController");
          const legacySnap = await tx.get(legacyRef);
          const legacy = legacySnap.exists ? legacySnap.data() : null;
          const seedWfs = (legacy && legacy.workflows && legacy.workflows.length) ? legacy.workflows : [makeDefaultWorkflow()];
          seedWfs.forEach((w) => tx.set(db.collection("workflows").doc(w.id), w));
          const seedChans = (legacy && legacy.channels && legacy.channels.length) ? legacy.channels : [{ id: uid(), name: "Founding Press", memberUids: [] }];
          seedChans.forEach((c) => tx.set(db.collection("channels").doc(c.id), c));
          const seedTasks = (legacy && legacy.tasks) || [];
          seedTasks.forEach((t) => tx.set(db.collection("tasks").doc(t.id), t));
          const seedProfiles = (legacy && legacy.profiles) || {};
          Object.keys(seedProfiles).forEach((uidKey) => tx.set(db.collection("profiles").doc(uidKey), seedProfiles[uidKey]));
          if (!seedProfiles[user.uid]) {
            // First-ever run seeds the person doing the migration as admin — there is
            // no one else yet who could grant it. Everyone after that is provisioned.
            tx.set(db.collection("profiles").doc(user.uid), { displayName: user.displayName || user.email.split("@")[0], email: user.email, role: "admin" });
          }
          tx.set(markerRef, { migratedAt: firebase.firestore.FieldValue.serverTimestamp(), migratedBy: user.email });
        });
      } catch (e) { /* best-effort — local state still works from cache either way */ }
    })();
  }, [loaded]);

  // Move historical runs out of the shared document. Runs are the only
  // unbounded collection here, so they're the one that would eventually hit
  // Firestore's 1MB per-document limit.
  useEffect(() => {
    if (!loaded) return;
    const db = firebase.firestore();
    (async () => {
      try {
        const marker = db.collection("meta").doc("runsMigration");
        const cheapCheck = await marker.get();
        if (cheapCheck.exists) return;
        await db.runTransaction(async (tx) => {
          const mSnap = await tx.get(marker);
          if (mSnap.exists) return;
          const legacySnap = await tx.get(db.collection("sharedData").doc("workflowController"));
          const legacyRuns = (legacySnap.exists && legacySnap.data().runs) || [];
          legacyRuns.forEach((r) => { if (r && r.id) tx.set(db.collection("runs").doc(r.id), r); });
          tx.set(marker, { migratedAt: firebase.firestore.FieldValue.serverTimestamp(), count: legacyRuns.length });
        });
      } catch (e) { /* legacy runs stay readable either way */ }
    })();
  }, [loaded]);

  // Workflows/channels/tasks/profiles: each lives in its own collection now, so
  // Firestore's security rules can actually restrict them independently (e.g. a
  // Partner's client is denied read access to `workflows` at the database level,
  // not just hidden by the UI).
  useEffect(() => {
    if (!loaded) return;
    const db = firebase.firestore();
    const unsubs = [
      db.collection("workflows").onSnapshot((snap) => {
        const wfs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const incoming = wfs.map((w) => ({ ...w, contentType: w.contentType || "long", steps: normalizeSteps(w.steps) }));
        // A workflow this device created or edited but hasn't yet had
        // confirmed by Firestore must not be silently dropped just because
        // this particular snapshot doesn't include it — that absence can
        // mean "hasn't landed yet" or "the write failed," not "was deleted."
        // This is exactly the gap that let a workflow disappear from its own
        // creator's browser after existing there successfully for a while.
        setWorkflows((prev) => {
          const incomingIds = new Set(incoming.map((w) => w.id));
          const stillPendingLocal = prev.filter(
            (w) => pendingWorkflowIdsRef.current.has(w.id) && !incomingIds.has(w.id)
          );
          return [...incoming, ...stillPendingLocal];
        });
      }, () => {}),
      db.collection("channels").onSnapshot((snap) => {
        setChannels(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        markSynced("channels");
      }, () => markSynced("channels")),
      db.collection("tasks").onSnapshot((snap) => {
        setTasks(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        markSynced("tasks");
      }, () => markSynced("tasks")),
      aiConfigRef().onSnapshot((snap) => {
        if (snap.exists) setAiConfig((c) => ({ ...c, ...snap.data() }));
        setAiConfigSynced(true);
      }, () => setAiConfigSynced(true)),
      targetsRef().onSnapshot((snap) => {
        setTargets(snap.exists ? snap.data() : {});
      }, () => {}),
      db.collection("runs").onSnapshot((snap) => {
        const fromCol = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        // Merge with anything still living in the old shared document rather than
        // switching over blind — nothing disappears even if migration never ran.
        setRuns((prev) => {
          const legacy = prev.filter((r) => r.__legacy);
          const seen = new Set(fromCol.map((r) => r.id));
          return [...fromCol, ...legacy.filter((r) => !seen.has(r.id))];
        });
        markSynced("runs");
      }, () => markSynced("runs")),
      db.collection("clipPackages").orderBy("createdAt", "desc").limit(200).onSnapshot((snap) => {
        setClipPackages(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        markSynced("clipPackages");
      }, () => markSynced("clipPackages")),
      // Only this person's own read-markers — one small doc per room they've
      // opened, never the messages themselves. Drives unread badges without
      // needing to sync every room's content just to know what's unread.
      db.collection("roomReads").where("uid", "==", user.uid).onSnapshot((snap) => {
        const reads = {};
        snap.docs.forEach((d) => { reads[d.data().roomId] = d.data().lastReadAt; });
        setMyRoomReads(reads);
      }, (err) => console.error("roomReads sync failed:", err)),
      // No where-clause here on purpose — Firestore filters list results
      // per-document against the security rules, so this naturally returns
      // only the rooms this person is actually allowed to see, with zero
      // app-side filtering needed for privacy.
      db.collection("roomMeta").onSnapshot((snap) => {
        const meta = {};
        snap.docs.forEach((d) => { meta[d.id] = d.data(); });
        setRoomMeta(meta);
      }, (err) => console.error("roomMeta sync failed:", err)),
      db.collection("profiles").onSnapshot((snap) => {
        const p = {};
        snap.docs.forEach((d) => { p[d.id] = d.data(); });
        setProfiles(p);
        setProfilesSynced(true);
      }, () => setProfilesSynced(true)),
    ];
    return () => unsubs.forEach((u) => u());
  }, [loaded]);

  // Local cache mirror only (no network) — keeps the instant-load-from-cache behavior.
  useEffect(() => { if (loaded) lsSet(K_ACTIVE, activeId); }, [activeId, loaded]);
  useEffect(() => { if (loaded) lsSet(K_WORKFLOWS, JSON.stringify(workflows)); }, [workflows, loaded]);
  useEffect(() => { if (loaded) lsSet(K_CHANNELS, JSON.stringify(channels)); }, [channels, loaded]);
  useEffect(() => { if (loaded) lsSet(K_TASKS, JSON.stringify(tasks)); }, [tasks, loaded]);
  useEffect(() => { if (loaded) lsSet(K_PROFILES, JSON.stringify(profiles)); }, [profiles, loaded]);

  const workflowsCol = () => firebase.firestore().collection("workflows");
  const channelsCol = () => firebase.firestore().collection("channels");
  const tasksCol = () => firebase.firestore().collection("tasks");
  const profilesCol = () => firebase.firestore().collection("profiles");
  const runsCol = () => firebase.firestore().collection("runs");
  const clipPackagesCol = () => firebase.firestore().collection("clipPackages");
  const messagesCol = () => firebase.firestore().collection("messages");
  const roomReadsCol = () => firebase.firestore().collection("roomReads");
  const roomMetaCol = () => firebase.firestore().collection("roomMeta");
  const aiConfigRef = () => firebase.firestore().collection("meta").doc("aiConfig");
  const targetsRef = () => firebase.firestore().collection("meta").doc("targets");

  // Attendance timestamps must come from Firestore's own clock, never the
  // device's — a device's system clock is something the person using it
  // controls, and punch-in/punch-out times are exactly the data someone
  // has a real incentive to falsify. serverTimestamp() only resolves once
  // actually written and read back, and never resolves inside an array
  // element at all (a genuine Firestore limitation, not an oversight here),
  // so this borrows one tiny, dedicated, non-array field for that one round
  // trip and returns a concrete ISO string — safe to use anywhere a
  // client-clock timestamp was used before, including inside the breaks
  // array, since by this point it's an ordinary value, not a live sentinel.
  const getServerTime = async () => {
    const probeRef = firebase.firestore().collection("sharedData").doc("serverTimeProbe");
    await probeRef.set({ t: firebase.firestore.FieldValue.serverTimestamp() });
    const snap = await probeRef.get({ source: "server" });
    return snap.data().t.toDate().toISOString();
  };

  // Progress, run history, and attendance stay in the shared document — every
  // role needs broad read access to these for the dashboards to work, so
  // there's no real access-control benefit to splitting them out too.
  useEffect(() => {
    if (!loaded) return;
    const docRef = firebase.firestore().collection("sharedData").doc("workflowController");
    const unsub = docRef.onSnapshot(
      (snap) => {
        if (pendingWriteRef.current) return; // we have a newer local change in flight — never let a stale echo overwrite it
        const data = snap.exists ? snap.data() : null;
        if (data) {
          isRemoteRef.current = true;
          if (data.progress) {
            // Merge per key rather than replacing wholesale, and never let an
            // incoming value roll a key backward — only accept it if its rev
            // is strictly newer than what's already showing. This is the
            // actual guarantee against steps reverting: it holds regardless
            // of exact network timing, unlike the pendingWriteRef flag alone,
            // which only covers the common case.
            setProgress((prevProgress) => {
              const merged = { ...prevProgress };
              for (const key of Object.keys(data.progress)) {
                const incoming = data.progress[key];
                const local = prevProgress[key];
                if (!local || (incoming.rev || 0) > (local.rev || 0)) {
                  merged[key] = incoming;
                }
              }
              return merged;
            });
          }
          if (data.runs) {
            const legacy = data.runs.map((r) => ({ ...r, __legacy: true }));
            setRuns((prev) => {
              const fromCol = prev.filter((r) => !r.__legacy);
              const seen = new Set(fromCol.map((r) => r.id));
              return [...fromCol, ...legacy.filter((r) => !seen.has(r.id))];
            });
          }
          if (data.attendance) {
            // The actual fix for records reverting on their own: this used to
            // be a wholesale replace, with none of the protection progress
            // already had. Any write to this shared document — even from a
            // stale, forgotten tab doing something unrelated — carries
            // whatever attendance state that tab last had in memory. Without
            // a per-key, rev-guarded merge, that stale snapshot could overwrite
            // a fresh punch-in with an old already-punched-out state, which is
            // exactly what "clocked out without doing anything" looks like
            // from the outside — it's a real, traceable race, not a mystery.
            setAttendance((prevAttendance) => {
              const merged = { ...prevAttendance };
              for (const key of Object.keys(data.attendance)) {
                const incoming = data.attendance[key];
                const local = prevAttendance[key];
                if (!local || (incoming.rev || 0) > (local.rev || 0)) {
                  merged[key] = incoming;
                }
              }
              return merged;
            });
          }
        } else {
          docRef.set({
            progress, attendance,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
            updatedBy: user.email,
          }, { merge: true }).catch(() => setSyncStatus("error"));
        }
      },
      () => {}
    );
    return unsub;
    // eslint-disable-next-line
  }, [loaded]);

  const persistNow = useCallback((prog, attend) => {
    lsSet(K_PROGRESS, JSON.stringify(prog));
    lsSet(K_ATTENDANCE, JSON.stringify(attend));
    if (isRemoteRef.current) { isRemoteRef.current = false; pendingWriteRef.current = false; return; }
    pendingWriteRef.current = true;
    // attendance is deliberately NOT included here — every attendance
    // action now writes its own record straight to Firestore immediately
    // (see writeAttendanceRecord above). Including the whole attendance
    // object in this generic, periodic write was the actual cause of
    // records reverting or advancing on their own: any tab whose local
    // copy was briefly stale would overwrite everyone's records with it,
    // on a timer, regardless of whether anything it held was current.
    firebase.firestore().collection("sharedData").doc("workflowController").set({
      progress: prog,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: user.email,
    }, { merge: true })
      .then(() => { setSyncStatus("ok"); pendingWriteRef.current = false; })
      .catch(() => { setSyncStatus("error"); pendingWriteRef.current = false; });
  }, [user]);

  const persist = useCallback((prog, attend) => {
    pendingWriteRef.current = true;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => persistNow(prog, attend), 200);
  }, [persistNow]);

  useEffect(() => {
    if (!loaded) return;
    persist(progress, attendance);
  }, [progress, attendance, loaded, persist]);

  useEffect(() => {
    if (!loaded) return;
    const id = setInterval(() => persistNow(progress, attendance), 5000);
    return () => clearInterval(id);
  }, [loaded, progress, attendance, persistNow]);

  // Create a profile record only for an account that genuinely has none yet.
  // This deliberately checks the database rather than local state: local
  // `profiles` starts empty on every load, so trusting it here would clobber
  // the signed-in user's real role before the listener had delivered it.
  // Runs at most once per session, and never touches an existing profile.
  const bootstrappedRef = useRef(false);
  useEffect(() => {
    if (!loaded || bootstrappedRef.current) return;
    bootstrappedRef.current = true;
    const ref = profilesCol().doc(user.uid);
    ref.get()
      .then((snap) => {
        if (snap.exists) return; // existing account — leave its role alone
        return ref.set({
          displayName: user.displayName || user.email.split("@")[0],
          email: user.email,
          role: "none", // an admin grants the real role; no self-elevation
        });
      })
      .catch(() => setSyncStatus("error"));
  }, [loaded, user]);

  // Four roles, with account authority (admin) deliberately separated from
  // operational authority (supervisor):
  //   admin      — creates accounts, assigns roles, creates/deletes channels. Plus everything below.
  //   supervisor — runs the work: tasks, attendance validation, workflow editing, all channels.
  //                Cannot create users or change anyone's role.
  //   editor     — their assigned channels, their tasks, their punch clock.
  //   partner    — read-only analytics for their assigned channels.
  // Unknown/missing role means no access, not full access — with accounts now
  // provisioned by an admin, a missing role is a broken account, not a legacy one.
  const myRole = (profiles[user.uid] && profiles[user.uid].role) || "none";
  const isAdmin = myRole === "admin";
  const isSupervisor = myRole === "supervisor" || isAdmin;   // supervisor-or-above
  const isRestricted = !isSupervisor;                        // scoped to assigned channels only
  const canManage = myRole === "editor" || isSupervisor;     // may see workflow steps / tasks at all
  const canManageUsers = isAdmin;                            // create accounts, set roles
  const canManageChannels = isAdmin;                         // create/delete channels
  const canManageChannelMembers = isSupervisor;              // add/remove editors within a channel

  const scopedChannels = useMemo(() => {
    if (!isRestricted || !channels) return channels || [];
    return channels.filter((c) => (c.memberUids || []).includes(user.uid));
  }, [channels, isRestricted, user.uid]);

  // One team room per channel this person is on — everyone linked to a
  // channel is a separate team, so the room list follows that exactly.
  const myChannelRooms = useMemo(() => {
    return scopedChannels.map((c) => ({
      roomId: channelRoomId(c.id), roomType: "channel", channelId: c.id, name: c.name,
    }));
  }, [scopedChannels]);

  // Who this person can start a DM with: colleagues sharing at least one of
  // their channels, plus admins/supervisors always reachable regardless of
  // channel membership (you can always message your boss). Admin can reach
  // everyone, matching their broader visibility elsewhere in the app.
  const myDmTargets = useMemo(() => {
    if (!profiles) return [];
    const others = Object.entries(profiles).filter(([uid]) => uid !== user.uid);
    if (isSupervisor) return others.map(([uid, p]) => ({ uid, name: p.displayName || p.email }));
    const myChannelUids = new Set(scopedChannels.flatMap((c) => c.memberUids || []));
    return others
      .filter(([uid, p]) => myChannelUids.has(uid) || p.role === "admin" || p.role === "supervisor")
      .map(([uid, p]) => ({ uid, name: p.displayName || p.email }));
  }, [profiles, scopedChannels, isSupervisor, user.uid]);

  // roomMeta currently syncs every room in the whole system, not just this
  // person's own (the Firestore rules protecting that were rolled back to the
  // permissive default after the messaging saga). Without cross-referencing
  // against this person's actual room list here, the unread badge would count
  // activity from conversations they were never part of — which is exactly
  // what happened: a badge showing unread messages that were never sent to
  // that person at all.
  const myRoomIds = useMemo(() => {
    const ids = new Set(myChannelRooms.map((r) => r.roomId));
    myDmTargets.forEach((t) => ids.add(dmRoomId(user.uid, t.uid)));
    return ids;
  }, [myChannelRooms, myDmTargets, user.uid]);

  const unreadRoomCount = useMemo(() => {
    return Object.values(roomMeta).filter((m) => {
      if (!myRoomIds.has(m.roomId)) return false;
      if (!m.lastMessageAt || m.lastMessageSenderUid === user.uid) return false;
      const lastRead = myRoomReads[m.roomId];
      return !lastRead || m.lastMessageAt > lastRead;
    }).length;
  }, [roomMeta, myRoomReads, myRoomIds, user.uid]);

  const scopedWorkflows = useMemo(() => {
    if (!isRestricted || !workflows) return workflows || [];
    const chIds = new Set(scopedChannels.map((c) => c.id));
    return workflows.filter((w) => w.channelId && chIds.has(w.channelId));
  }, [workflows, isRestricted, scopedChannels]);

  const scopedRuns = useMemo(() => {
    if (!isRestricted || !runs) return runs || [];
    const wfIds = new Set(scopedWorkflows.map((w) => w.id));
    return runs.filter((r) => wfIds.has(r.workflowId));
  }, [runs, isRestricted, scopedWorkflows]);

  const activeWorkflow = useMemo(() => {
    if (!workflows) return null;
    // Default to something this person is actually allowed to open, otherwise an
    // editor's "active" workflow is one they can't see, which trips guards elsewhere.
    const pool = isRestricted ? scopedWorkflows : workflows;
    return pool.find((w) => w.id === activeId) || pool[0] || null;
  }, [workflows, scopedWorkflows, isRestricted, activeId]);

  // Safety: if a restricted user has an activeId outside their scope, keep them
  // out of that workflow. Only the workflow screens care — bouncing them off
  // Tasks or Attendance for an unrelated activeWorkflow was a bug.
  useEffect(() => {
    if (!loaded || !isRestricted || !activeWorkflow) return;
    if (mode !== "run" && mode !== "edit") return;
    const allowed = scopedWorkflows.some((w) => w.id === activeWorkflow.id);
    if (!allowed) setMode("dashboard");
  }, [loaded, isRestricted, activeWorkflow, scopedWorkflows, mode]);

  // #/targets is open to everyone who does the work: supervisors get the
  // team screen, editors get their own page. Only accounts with neither role
  // are sent home — and only once this account's profile has actually loaded,
  // so a reload straight onto #/targets doesn't bounce someone by mistake.
  useEffect(() => {
    if (!loaded || canManage || !profiles[user.uid]) return;
    if (mode === "targets") setMode("dashboard");
  }, [loaded, canManage, profiles, user, mode]);

  // Safety: partners can't see workflow content, tasks, or insights, no matter how the app got here.
  useEffect(() => {
    if (!loaded || canManage) return;
    if (["run", "edit", "insights", "time", "tasks", "attendance", "studio"].includes(mode)) setMode("dashboard");
  }, [loaded, canManage, mode]);

  const activeProgress = (activeWorkflow && progress[progKey(activeWorkflow.id, user.uid)]) || { stepIndex: 0, isComplete: false, stepTimes: {}, checkedSubsteps: {}, paused: false };
  const stepIndex = activeProgress.stepIndex || 0;
  const isComplete = !!activeProgress.isComplete;
  const stepTimes = activeProgress.stepTimes || {};
  const checkedSubsteps = activeProgress.checkedSubsteps || {};
  const paused = !!activeProgress.paused;

  const updateActiveProgress = (updater) => {
    setProgress((prev) => {
      const key = progKey(activeWorkflow.id, user.uid);
      const cur = prev[key] || { stepIndex: 0, isComplete: false, stepTimes: {}, checkedSubsteps: {}, paused: false, rev: 0 };
      // lastActiveAt is what makes the "working on right now" view meaningful —
      // without it there's no way to tell someone mid-task from someone who
      // left a workflow open days ago.
      // rev is a monotonically increasing counter per workflow+user. It's the
      // real fix for steps reverting: rather than trusting a single boolean
      // flag and exact timing to keep a stale Firestore echo from winning, the
      // sync listener below refuses any incoming value whose rev isn't
      // strictly newer than what's already showing — so a race can no longer
      // silently roll the step back, regardless of network timing.
      // rev used to be a per-client counter starting at 0 — which meant a
      // brand-new tab (now the norm, since every workflow opens in its own
      // tab) could write a "low" rev before it had even loaded the real
      // progress, making a fresh click look OLDER than history everyone else
      // already had and getting silently rejected forever after. A timestamp
      // has no such reset: a fresh tab's very first click is still correctly
      // newer than anything that happened before it, no hydration race possible.
      const next = { ...updater(cur), lastActiveAt: new Date().toISOString(), uid: user.uid, workflowId: activeWorkflow.id, rev: Date.now() };
      return { ...prev, [key]: next };
    });
  };

  // Link the run to the task it's for — the task is the video, so this is what
  // turns "on step 7" into "on step 7 of the Tuesday interview".
  const setRunTask = (taskId) => {
    updateActiveProgress((cur) => ({ ...cur, taskId: taskId || null }));
    if (taskId) {
      const t = tasks.find((x) => x.id === taskId);
      if (t && t.status === "pending") updateTaskStatus(taskId, "in_progress");
    }
  };

  // "Start workflow" on a task opens the run in its own tab and leaves a note
  // saying which task it is for; this picks the note up so the editor doesn't
  // have to choose the task a second time. It never takes over a run that is
  // already under way for a different task.
  const [runTaskTick, setRunTaskTick] = useState(0);
  useEffect(() => {
    const onStorage = (e) => { if (e.key === "wfc-run-task") setRunTaskTick((n) => n + 1); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  useEffect(() => {
    if (!loaded || mode !== "run" || !activeWorkflow) return;
    let note = null;
    try { note = JSON.parse(localStorage.getItem("wfc-run-task") || "null"); } catch (e) { note = null; }
    if (!note || note.wf !== activeWorkflow.id) return;
    try { localStorage.removeItem("wfc-run-task"); } catch (e) {}
    if (!note.task || Date.now() - (note.at || 0) > 120000) return;
    if (!tasks.some((t) => t.id === note.task)) return;
    const cur = progress[progKey(activeWorkflow.id, user.uid)] || {};
    const started = !cur.isComplete && ((cur.stepIndex || 0) > 0 || Object.values(cur.stepTimes || {}).some((t) => t > 0));
    if (started && cur.taskId && cur.taskId !== note.task) return;
    if (cur.isComplete) restartWorkflowById(activeWorkflow.id);
    setRunTask(note.task);
    // eslint-disable-next-line
  }, [loaded, mode, activeWorkflow && activeWorkflow.id, runTaskTick]);

  useEffect(() => {
    if (!loaded || mode !== "run" || isComplete || paused || !activeWorkflow) return;
    const id = setInterval(() => forceTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [loaded, mode, isComplete, paused, activeWorkflow]);

  const currentStepId = activeWorkflow && activeWorkflow.steps[stepIndex] ? activeWorkflow.steps[stepIndex].id : null;

  const liveSecondsForCurrent = () => {
    if (!currentStepId) return 0;
    const base = stepTimes[currentStepId] || 0;
    if (paused || isComplete) return base;
    return base + (Date.now() - segmentStartRef.current) / 1000;
  };

  const finalizeCurrentSegment = (times) => {
    if (!currentStepId || paused) return times;
    const elapsed = (Date.now() - segmentStartRef.current) / 1000;
    return { ...times, [currentStepId]: (times[currentStepId] || 0) + elapsed };
  };

  const totalSecondsNow = () => {
    if (!activeWorkflow) return 0;
    let sum = 0;
    if (!activeWorkflow) return 0;
    for (const s of activeWorkflow.steps) sum += s.id === currentStepId ? 0 : (stepTimes[s.id] || 0);
    return sum + liveSecondsForCurrent();
  };

  const recordRun = (finalTimes) => {
    if (!activeWorkflow) return;
    const total = activeWorkflow.steps.reduce((sum, s) => sum + (finalTimes[s.id] || 0), 0);
    const stepLabels = {};
    activeWorkflow.steps.forEach((s) => { stepLabels[s.id] = s.text; });
    const run = {
      id: uid(),
      workflowId: activeWorkflow.id,
      workflowTitle: activeWorkflow.title,
      contentType: activeWorkflow.contentType || "long",
      completedAt: new Date().toISOString(),
      completedBy: user.email,
      completedByUid: user.uid,
      taskId: activeProgress.taskId || null,
      taskTitle: activeProgress.taskId
        ? ((tasks.find((t) => t.id === activeProgress.taskId) || {}).title || null)
        : null,
      totalSeconds: total,
      stepTimes: finalTimes,
      stepLabels,
      stepOrder: activeWorkflow.steps.map((s) => s.id),
    };
    setRuns((r) => [...r, run]);
    runsCol().doc(run.id).set(run).catch(() => {
      setSyncStatus("error");
      // This run's completed time never reached the shared database — the
      // small sync-status dot alone isn't enough warning for something this
      // costly to lose silently. It stays in this device's local state and
      // will be included next time a save succeeds, but the person doing the
      // work needs to know NOW that this run's time may not be recorded.
      window.alert(
        `This run ("${run.workflowTitle}") finished, but its time couldn't be saved to the shared database. ` +
        "It's kept on this device — check your connection and try another action to trigger a retry, or tell your admin if this keeps happening."
      );
    });
    // Finishing a linked workflow no longer auto-marks the task done — only
    // an explicit click on the task itself should ever change its status.
    // The task still moves to "in progress" when it's first linked (in
    // setRunTask below), that part stays.
    return run.id;
  };

  const goNext = (confirmed = false) => {
    if (!activeWorkflow) return;
    // Guards the real action, not just the button — the keyboard shortcut
    // below calls this directly, and a disabled button alone wouldn't have
    // stopped that path from advancing an unlinked run anyway.
    if (!isSupervisor && !activeProgress.taskId) return;
    const isLastStep = (activeProgress.stepIndex || 0) >= activeWorkflow.steps.length - 1;
    // Finishing the whole workflow is a deliberate, separate action from
    // advancing a step — it requires the hold-to-finish button to actually
    // complete its hold and pass confirmed=true. A stray keypress or an
    // accidental click on the last step now just does nothing, rather than
    // ending the run.
    if (isLastStep && !confirmed) return;
    const updatedTimes = finalizeCurrentSegment(activeProgress.stepTimes || {});
    segmentStartRef.current = Date.now();

    // The updater passed to setProgress must be pure — no other setState calls
    // and no side effects inside it. Calling setDirection/setAnimKey/recordRun
    // from inside this callback was the actual cause of steps silently
    // reverting: React can end up processing an impure updater more than once,
    // which re-fires those side effects and lets a stale value win the race.
    if (isLastStep) {
      updateActiveProgress((cur) => ({ ...cur, stepTimes: updatedTimes, isComplete: true }));
      setLastRunId(recordRun(updatedTimes));
    } else {
      setDirection("forward"); setAnimKey((k) => k + 1);
      updateActiveProgress((cur) => ({
        ...cur, stepTimes: updatedTimes,
        stepIndex: Math.min((cur.stepIndex || 0) + 1, activeWorkflow.steps.length - 1),
      }));
    }
  };

  const goBack = () => {
    if (!activeWorkflow) return;
    const updatedTimes = finalizeCurrentSegment(activeProgress.stepTimes || {});
    segmentStartRef.current = Date.now();
    setDirection("backward"); setAnimKey((k) => k + 1);
    updateActiveProgress((cur) => ({
      ...cur, stepTimes: updatedTimes,
      stepIndex: Math.max((cur.stepIndex || 0) - 1, 0),
    }));
  };

  const togglePause = () => {
    updateActiveProgress((cur) => {
      if (!cur.paused) {
        const updatedTimes = finalizeCurrentSegment(cur.stepTimes || {});
        return { ...cur, stepTimes: updatedTimes, paused: true };
      } else {
        segmentStartRef.current = Date.now();
        return { ...cur, paused: false };
      }
    });
  };

  const toggleSubstep = (substepId) => {
    if (!isSupervisor && !activeProgress.taskId) return;
    updateActiveProgress((cur) => {
      const cs = { ...(cur.checkedSubsteps || {}) };
      const arr = new Set(cs[currentStepId] || []);
      if (arr.has(substepId)) arr.delete(substepId); else arr.add(substepId);
      cs[currentStepId] = Array.from(arr);
      return { ...cur, checkedSubsteps: cs };
    });
  };

  const restart = () => {
    setDirection("forward"); setAnimKey((k) => k + 1);
    segmentStartRef.current = Date.now();
    updateActiveProgress(() => ({ stepIndex: 0, isComplete: false, stepTimes: {}, checkedSubsteps: {}, paused: false }));
  };

  const newIdRef = useRef(null);
  const createWorkflow = () => { if (!canManage) return; newIdRef.current = uid(); setEditingId("new"); setMode("edit"); };
  const editWorkflow = (id) => { if (!canManage) return; setEditingId(id); setMode("edit"); };

  const deleteWorkflow = (id) => {
    pendingWorkflowIdsRef.current.delete(id); // an explicit delete must actually take effect, not be protected
    workflowsCol().doc(id).delete().catch(() => setSyncStatus("error"));
    setWorkflows((wfs) => {
      const next = wfs.filter((w) => w.id !== id);
      if (next.length === 0) {
        const def = makeDefaultWorkflow();
        workflowsCol().doc(def.id).set(def).catch(() => setSyncStatus("error"));
        setActiveId(def.id);
        return [def];
      }
      if (activeId === id) setActiveId(next[0].id);
      return next;
    });
    setProgress((p) => {
      const c = {};
      Object.keys(p).forEach((k) => { if (!k.startsWith(id + "__")) c[k] = p[k]; });
      return c;
    });
  };

  const duplicateWorkflow = (id) => {
    const src = workflows.find((w) => w.id === id);
    if (!src) return;
    const clone = {
      id: uid(),
      title: src.title + " (copy)",
      channelId: src.channelId || null,
      contentType: src.contentType || "long",
      steps: src.steps.map((s) => ({ id: uid(), text: s.text, notes: s.notes || "", substeps: (s.substeps || []).map((sub) => ({ id: uid(), text: sub.text })), snippets: (s.snippets || []).map((sn) => ({ id: uid(), label: sn.label, value: sn.value })) })),
    };
    setWorkflows((wfs) => [...wfs, clone]);
    workflowsCol().doc(clone.id).set(clone).catch(() => setSyncStatus("error"));
  };

  const saveWorkflow = async (wfData) => {
    const clash = workflows.find((w) => w.id !== wfData.id && (w.title || "").trim().toLowerCase() === wfData.title.trim().toLowerCase());
    if (clash && !window.confirm(`A workflow called "${clash.title}" already exists. Save this one anyway?`)) return;
    setWorkflows((wfs) => {
      const exists = wfs.find((w) => w.id === wfData.id);
      if (exists) return wfs.map((w) => (w.id === wfData.id ? wfData : w));
      return [...wfs, wfData];
    });
    // Pending until Firestore actually confirms it — the sync listener uses
    // this so an in-flight or failed save doesn't get wiped out from under
    // this device the next time any workflow snapshot fires.
    pendingWorkflowIdsRef.current.add(wfData.id);
    // The local state update above is optimistic — it makes the workflow feel
    // instant, but it isn't real until Firestore confirms it. Proceeding to
    // "run" before that confirmation used to mean a failed save was
    // completely invisible: the workflow worked fine on this one device,
    // could be run and even completed, and simply never existed anywhere
    // else — no error, no warning, nothing to notice until someone else went
    // looking for it and it wasn't there.
    try {
      await workflowsCol().doc(wfData.id).set(wfData);
      pendingWorkflowIdsRef.current.delete(wfData.id); // confirmed — no longer needs protecting
      setSyncStatus("ok");
    } catch (err) {
      // Deliberately left in pendingWorkflowIdsRef — it stays protected
      // locally until a retry succeeds or the person gives up on it.
      setSyncStatus("error");
      window.alert(
        "This workflow couldn't be saved to the shared database — right now it only exists on this device. " +
        "Check your connection and try saving again before running it, or the work put into it may be lost."
      );
      setEditingId(null);
      return;
    }
    // Saving — even a brand-new workflow — should never itself start a run.
    // Not clocked in, not linked to a task, nothing chosen yet: none of that
    // should be decided implicitly by the act of saving.
    setMode("dashboard");
    setEditingId(null);
  };

  const createChannel = (name) => {
    const clash = channels.find((c) => (c.name || "").trim().toLowerCase() === name.trim().toLowerCase());
    if (clash && !window.confirm(`A channel called "${clash.name}" already exists. Create another one anyway?`)) return null;
    const ch = { id: uid(), name: name.trim() || "Untitled Channel", memberUids: [] };
    setChannels((c) => [...c, ch]);
    channelsCol().doc(ch.id).set(ch).catch(() => setSyncStatus("error"));
    return ch.id;
  };
  const renameChannel = (id, name) => {
    const trimmed = name.trim();
    setChannels((c) => c.map((ch) => (ch.id === id ? { ...ch, name: trimmed || ch.name } : ch)));
    if (trimmed) channelsCol().doc(id).update({ name: trimmed }).catch(() => setSyncStatus("error"));
  };
  const deleteChannel = (id) => {
    // Unassign any workflows first so they aren't left pointing at a dead channel.
    workflows.filter((w) => w.channelId === id).forEach((w) => {
      workflowsCol().doc(w.id).update({ channelId: null }).catch(() => setSyncStatus("error"));
    });
    channelsCol().doc(id).delete()
      .then(() => {
        setChannels((c) => c.filter((ch) => ch.id !== id));
        setWorkflows((wfs) => wfs.map((w) => (w.channelId === id ? { ...w, channelId: null } : w)));
        if (activeChannelId === id) { setActiveChannelId(null); setMode("dashboard"); }
      })
      .catch((err) => {
        // Don't fake success: if the database refused, say so rather than
        // removing it locally and letting it silently reappear on next sync.
        window.alert("Couldn't delete that channel: " + ((err && err.message) || "unknown error"));
      });
  };
  // Channel details beyond the name — the things you'd actually want at a glance
  // when deciding where work should go.
  const updateChannelMeta = (channelId, fields) => {
    if (!canManageChannels) return;
    setChannels((c) => c.map((ch) => (ch.id === channelId ? { ...ch, ...fields } : ch)));
    channelsCol().doc(channelId).update(fields)
      .catch((err) => window.alert("Couldn't save channel details: " + ((err && err.message) || "unknown error")));
  };

  const toggleChannelMember = (channelId, memberUid) => {
    setChannels((c) => c.map((ch) => {
      if (ch.id !== channelId) return ch;
      const members = ch.memberUids || [];
      const has = members.includes(memberUid);
      const newMembers = has ? members.filter((m) => m !== memberUid) : [...members, memberUid];
      channelsCol().doc(channelId).update({ memberUids: newMembers }).catch(() => setSyncStatus("error"));
      return { ...ch, memberUids: newMembers };
    }));
  };
  const openChannel = (id) => { setActiveChannelId(id); setMode("channel"); };
  const openDay = (dk) => { setSelectedDayKey(dk); setDayViewChannelId(null); setMode("day"); };

  const restartWorkflowById = (id) => {
    // Clear lastActiveAt too — a reset run shouldn't read as active work.
    // rev must be stamped here too, same as every other progress write — a
    // reset with no rev looks OLDER than the in-progress state it's meant to
    // replace and gets silently rejected by the sync guard, which is exactly
    // why a restart could appear to do nothing and leave the live tracker stuck.
    setProgress((p) => ({
      ...p,
      [progKey(id, user.uid)]: {
        stepIndex: 0, isComplete: false, stepTimes: {}, checkedSubsteps: {},
        paused: false, lastActiveAt: null, uid: user.uid, workflowId: id, rev: Date.now(),
      },
    }));
  };

  const deleteRun = (runId) => {
    setRuns((r) => r.filter((x) => x.id !== runId));
    runsCol().doc(runId).delete().catch(() => setSyncStatus("error"));
  };
  const updateRun = (updatedRun) => {
    setRuns((r) => r.map((x) => (x.id === updatedRun.id ? updatedRun : x)));
    // Revisions are written one at a time by their own functions below. A
    // whole-run write must never carry them along: this object can be a moment
    // out of date, and writing it back would quietly undo a revision someone
    // just added or marked fixed. merge keeps whatever is already stored there.
    const { __legacy, revisions, ...clean } = updatedRun;
    runsCol().doc(updatedRun.id).set(clean, { merge: true }).catch(() => setSyncStatus("error"));
  };

  // ---- Revisions on finished videos ----
  // Each revision is its own entry in the run's `revisions` map, written by
  // its own path, so two people acting on different revisions of the same
  // video at once can't overwrite each other.
  const writeRevision = (run, revId, rev) => {
    setRuns((all) => all.map((x) => (x.id === run.id ? withRevision(x, revId, rev) : x)));
    const doc = runsCol().doc(run.id);
    let p;
    if (run.__legacy) {
      // Still only in the old shared document — there's no run record to
      // update yet. Write the whole thing into the collection, revision
      // included, rather than creating a stub that would shadow the real run.
      const { __legacy, ...whole } = withRevision(run, revId, rev);
      p = doc.set(whole, { merge: true });
    } else {
      p = doc.update({ ["revisions." + revId]: rev || firebase.firestore.FieldValue.delete() });
    }
    return p.catch(() => {
      setSyncStatus("error");
      window.alert("That revision change couldn't be saved to the shared database, so it may not show for everyone. Check your connection and try again.");
    });
  };
  const addRevision = (run, { text, images, assignedToUid }) => {
    if (!isSupervisor) return Promise.resolve();
    const rev = createRevision({ text, images, assignedToUid, byUid: user.uid });
    if (!rev) return Promise.resolve();
    return writeRevision(run, rev.id, rev);
  };
  const revisionAction = (run, rev, action, payload) => {
    // Read the live copy rather than trusting the object the button was
    // rendered with, and let the rules in lib/revisions decide.
    const cur = runs.find((x) => x.id === run.id);
    const curRev = cur && cur.revisions && cur.revisions[rev.id];
    if (!curRev) return Promise.resolve();
    const me = { uid: user.uid, isSupervisor };
    if (action === "delete") {
      return canAct(curRev, "delete", me) ? writeRevision(cur, rev.id, null) : Promise.resolve();
    }
    const next = applyAction(curRev, action, { ...me, note: payload && payload.note });
    return next ? writeRevision(cur, rev.id, next) : Promise.resolve();
  };
  // A genuine partial update, not a full replace — this is called right at
  // the moment a workflow finishes, when only the run's id is known, not
  // its whole record. This is now the primary place a YouTube link gets
  // attached; Day View still allows adding or fixing one afterward too,
  // for whenever the link isn't ready yet at the exact moment of finishing.
  const saveRunYoutubeLink = (runId, youtubeUrl, youtubeTitle) => {
    if (!runId) return;
    setRuns((r) => r.map((x) => (x.id === runId ? { ...x, youtubeUrl, youtubeTitle: youtubeTitle || null } : x)));
    runsCol().doc(runId).update({ youtubeUrl, youtubeTitle: youtubeTitle || null }).catch(() => setSyncStatus("error"));
  };

  // ---- Attendance ----
  // Every attendance write goes straight to Firestore immediately, targeting
  // only the one record being changed — never the whole attendance map.
  // This is what actually prevents "punches out by itself" / "stays
  // punched in after punching out": the old approach relied entirely on a
  // generic, wholesale, periodic write of the ENTIRE attendance object from
  // whatever local state a given tab happened to have. Any tab whose local
  // copy was even briefly stale — because it hadn't yet received another
  // tab's update, or its own 5-second timer fired between actions — would
  // blast that stale copy over Firestore, clobbering whatever anyone else
  // had just written for a completely different record. Writing only the
  // specific record this action actually changed means a stale tab can
  // never overwrite a record it didn't itself just modify.
  const writeAttendanceRecord = (key, record) => {
    firebase.firestore().collection("sharedData").doc("workflowController")
      .set({ attendance: { [key]: record } }, { merge: true })
      .catch(() => setSyncStatus("error"));
  };
  const todayKey = () => dayKey(new Date().toISOString());
  const myAttendanceKey = todayKey() ? `${user.uid}_${todayKey()}` : null;
  const myAttendance = attendance[myAttendanceKey] || null;

  // Safety: being "on break" in attendance and "actively working a step" in
  // the tracker at the same moment directly contradicts what attendance is
  // recording. This only blocks a FRESH start (step one, nothing logged yet)
  // — someone already mid-run when a break starts elsewhere isn't yanked out
  // mid-step, only stopped from starting something new while on break.
  // Runs regardless of how the run screen was reached (link, direct URL,
  // reused tab), since that's the only way this is actually enforced.
  useEffect(() => {
    if (!loaded || mode !== "run" || !activeWorkflow || !myAttendance || !myAttendance.onBreak) return;
    const freshStart = !activeProgress.isComplete && (activeProgress.stepIndex || 0) === 0
      && !Object.values(activeProgress.stepTimes || {}).some((t) => t > 0);
    if (freshStart) {
      window.alert("You're on a break — end it before starting a workflow.");
      setMode("dashboard");
    }
  }, [loaded, mode, activeWorkflow, myAttendance, activeProgress]);

  // Shared by every attendance action that records a new moment in time:
  // fetches the real, tamper-proof server time first, and only proceeds if
  // that actually succeeds. Refusing the action on failure is deliberate —
  // silently falling back to the device's own clock here would just
  // reopen the exact hole this whole change exists to close.
  const withServerTime = async (fn) => {
    let serverNow;
    try {
      serverNow = await getServerTime();
    } catch (e) {
      setSyncStatus("error");
      window.alert("Couldn't reach the server to record the time. Check your connection and try again.");
      return;
    }
    fn(serverNow);
  };

  const punchIn = () => {
    // Catches this at the source: someone forgetting to punch out, then
    // punching in again the next day, is exactly what left Sue stuck on
    // both the 4th and 5th at once with no way to validate the 4th. A
    // warning right here, for the person themselves, is a much earlier
    // catch than a supervisor noticing it later during review.
    const stuckDays = Object.values(attendance).filter(
      (rec) => rec.uid === user.uid && !rec.punchOut && rec.date !== todayKey()
    );
    if (stuckDays.length > 0) {
      const proceed = window.confirm(
        `You still have an open punch from ${stuckDays.map((r) => r.date).join(", ")} with no punch-out recorded. ` +
        "Ask your supervisor to fix that day's hours so it can be validated. Punch in for today anyway?"
      );
      if (!proceed) return;
    }
    return withServerTime((serverNow) => {
      setAttendance((a) => {
        const rec = { uid: user.uid, date: todayKey(), punchIn: serverNow, punchOut: null, breaks: [], onBreak: false, rev: Date.now() };
        writeAttendanceRecord(myAttendanceKey, rec);
        return { ...a, [myAttendanceKey]: rec };
      });
    });
  };
  const startBreak = () => {
    return withServerTime((serverNow) => {
      setAttendance((a) => {
        const rec = a[myAttendanceKey];
        if (!rec || rec.onBreak || rec.punchOut) return a;
        const next = { ...rec, breaks: [...rec.breaks, { start: serverNow, end: null }], onBreak: true, rev: Date.now() };
        writeAttendanceRecord(myAttendanceKey, next);
        return { ...a, [myAttendanceKey]: next };
      });
    });
  };
  const endBreak = () => {
    return withServerTime((serverNow) => {
      setAttendance((a) => {
        const rec = a[myAttendanceKey];
        if (!rec || !rec.onBreak) return a;
        const breaks = [...rec.breaks];
        breaks[breaks.length - 1] = { ...breaks[breaks.length - 1], end: serverNow };
        const next = { ...rec, breaks, onBreak: false, rev: Date.now() };
        writeAttendanceRecord(myAttendanceKey, next);
        return { ...a, [myAttendanceKey]: next };
      });
    });
  };
  const punchOut = (dayNote) => {
    return withServerTime((serverNow) => {
      setAttendance((a) => {
        const rec = a[myAttendanceKey];
        if (!rec || rec.punchOut) return a;
        let breaks = rec.breaks;
        const wasOnBreak = rec.onBreak;
        if (wasOnBreak) {
          breaks = [...breaks];
          // Flagged explicitly, rather than left to be inferred later by
          // comparing timestamps, since punchOut's own end-of-break stamp and
          // its punchOut stamp both come from the same single server-time
          // fetch now, so they're identical anyway — the flag is what
          // actually marks intent, not a timestamp comparison.
          breaks[breaks.length - 1] = { ...breaks[breaks.length - 1], end: serverNow, autoClosedByPunchOut: true };
        }
        // Anything still being timed (a download, an "other work" timer) ends with the day.
        const log = {};
        Object.entries(rec.log || {}).forEach(([id, e]) => { log[id] = e && !e.e && (e.k === "dl" || e.k === "ot") ? { ...e, e: serverNow } : e; });
        const next = { ...rec, breaks, onBreak: false, punchOut: serverNow, rev: Date.now(), ...(rec.log ? { log } : {}),
          ...(typeof dayNote === "string" && dayNote ? { dayNote } : {}) };
        writeAttendanceRecord(myAttendanceKey, next);
        return { ...a, [myAttendanceKey]: next };
      });
    });
  };
  // A mistaken punch-out shouldn't be a dead end for the rest of the day —
  // this restores the original punch-in time rather than starting a fresh
  // session, so the actual hours worked stay accurate. If punch-out had
  // auto-closed a break that was genuinely still in progress, undo needs to
  // restore that too, not just clear punchOut — otherwise someone who was
  // on break when they mis-clicked ends up silently marked as having ended
  // their break at that same instant, with no way to get back into it.
  const undoPunchOut = () => {
    setAttendance((a) => {
      const rec = a[myAttendanceKey];
      if (!rec || !rec.punchOut) return a;
      let breaks = rec.breaks;
      let onBreak = rec.onBreak;
      const lastBreak = breaks[breaks.length - 1];
      if (lastBreak && lastBreak.autoClosedByPunchOut) {
        breaks = [...breaks];
        const { autoClosedByPunchOut, ...rest } = lastBreak;
        breaks[breaks.length - 1] = { ...rest, end: null };
        onBreak = true;
      }
      const next = { ...rec, breaks, onBreak, punchOut: null, rev: Date.now() };
      writeAttendanceRecord(myAttendanceKey, next);
      return { ...a, [myAttendanceKey]: next };
    });
  };

  // Edit an existing record's times/breaks (used by the Attendance screen).
  const updateAttendanceRecord = (key, fields) => {
    setAttendance((a) => {
      const rec = a[key];
      if (!rec) return a;
      const next = { ...rec, ...fields, rev: Date.now() };
      writeAttendanceRecord(key, next);
      return { ...a, [key]: next };
    });
  };
  // Supervisor sign-off that a record's hours are correct.
  const validateAttendanceRecord = (key) => {
    setAttendance((a) => {
      const rec = a[key];
      if (!rec || !rec.punchOut) return a; // hours aren't final until they've actually clocked out
      const next = { ...rec, validated: true, validatedBy: user.uid, validatedAt: new Date().toISOString(), rev: Date.now() };
      writeAttendanceRecord(key, next);
      return { ...a, [key]: next };
    });
  };
  const unvalidateAttendanceRecord = (key) => {
    setAttendance((a) => {
      const rec = a[key];
      if (!rec) return a;
      const next = { ...rec, validated: false, validatedBy: null, validatedAt: null, rev: Date.now() };
      writeAttendanceRecord(key, next);
      return { ...a, [key]: next };
    });
  };
  // Supervisor logging a day someone forgot to punch in for, or a past correction.
  const createManualAttendanceRecord = (targetUid, date, punchInTime, punchOutTime) => {
    const key = `${targetUid}_${date}`;
    const rec = {
      uid: targetUid,
      date,
      punchIn: punchInTime ? new Date(`${date}T${punchInTime}`).toISOString() : new Date(`${date}T09:00`).toISOString(),
      punchOut: punchOutTime ? new Date(`${date}T${punchOutTime}`).toISOString() : null,
      breaks: [],
      onBreak: false,
      validated: false,
      validatedBy: null,
      validatedAt: null,
      addedManuallyBy: user.uid,
      rev: Date.now(),
    };
    writeAttendanceRecord(key, rec);
    setAttendance((a) => ({ ...a, [key]: rec }));
  };
  const deleteAttendanceRecord = (key) => {
    setAttendance((a) => {
      const copy = { ...a };
      delete copy[key];
      return copy;
    });
    // The regular debounced persist elsewhere writes the whole attendance
    // object back with {merge: true}, which only ever adds or updates keys
    // within that map field — it can't remove one just because this key is
    // now missing from the object being written. Firestore keeps whatever
    // it already has for a key that isn't mentioned in a merge write, so
    // without this explicit delete sentinel on the exact nested path, the
    // "deleted" record stays in the document and the next sync from the
    // live listener brings it right back into local state.
    firebase.firestore().collection("sharedData").doc("workflowController")
      .update({ [`attendance.${key}`]: firebase.firestore.FieldValue.delete() })
      .catch(() => setSyncStatus("error"));
  };

  // ---- Tasks ----
  // Transcript files added on the task form: kept with the clip-package
  // transcripts (not in the task, which every screen syncs), under "task-<id>";
  // the task itself only records where each one is from.
  const attachTranscripts = (taskId, list) => {
    if (!taskId || !Array.isArray(list)) return null;
    const del = firebase.firestore.FieldValue.delete();
    // all removed: the stored text goes and the task stops listing any
    if (!list.length) {
      transcriptsCol().doc(`task-${taskId}`).delete().catch(() => {});
      tasksCol().doc(taskId).update({ transcriptText: del }).catch(() => {});
      return [];
    }
    const text = composeSources(list);
    // Kept apart from the task (which every screen syncs). If that save is
    // refused, the text goes on the task itself so it's never lost.
    transcriptsCol().doc(`task-${taskId}`).set({ transcript: text, taskId })
      .then(() => tasksCol().doc(taskId).update({ transcriptText: del }).catch(() => {}))
      .catch((e) => {
        console.warn("Task transcript save refused, keeping it on the task instead:", e && e.code);
        setTimeout(() => tasksCol().doc(taskId).update({ transcriptText: text }).catch(() => setSyncStatus("error")), 1500);
      });
    return list.map((x) => ({ outlet: x.outlet || "", name: x.name || "", link: x.link || "" }));
  };
  // The transcripts attached to a task: from their own store, else from the
  // task itself. Throws (with the reason) when neither can be read.
  const fetchTaskTranscript = async (taskId) => {
    if (!taskId) return null;
    let why = "";
    try { const snap = await transcriptsCol().doc(`task-${taskId}`).get(); if (snap.exists && snap.data().transcript) return snap.data().transcript; } catch (e) { why = (e && (e.code || e.message)) || "read refused"; }
    try { const t = await tasksCol().doc(taskId).get(); if (t.exists && t.data().transcriptText) return t.data().transcriptText; } catch (e) { why = why || (e && (e.code || e.message)) || "read refused"; }
    if (why) { const err = new Error(why); err.code = why; throw err; }
    return null;
  };
  const createTask = (taskDataIn) => {
    const { _transcripts, ...taskData } = taskDataIn || {};
    const task = {
      // Whatever the form actually sent comes through as-is, first — this is
      // the real fix. The old version named every field individually, which
      // meant any NEW field a form started sending (event, then separately
      // aiContext) needed someone to remember to also add it here, or it
      // vanished with no error at all. That's not a one-off typo risk, it's
      // a structural one, and it already bit two different fields on two
      // separate days. Spreading first means a future field is included
      // automatically; only things below that genuinely need a default,
      // a computed value, or to be forced rather than trusted from the
      // client need to be named explicitly — a much shorter, more stable list.
      ...taskData,
      description: taskData.description || "",
      aiContext: taskData.aiContext || "",
      links: taskData.links || [],
      event: taskData.event || null,
      taskType: taskData.taskType || "edit", // "edit" (normal) or "record" (script -> recording -> handoff)
      script: taskData.script || "",
      recordingLink: taskData.recordingLink || null,
      longFormCount: taskData.longFormCount || 0,   // expected pieces, stated up front — only meaningful on a "record" task
      shortsCount: taskData.shortsCount || 0,
      editorUid: taskData.editorUid || null,          // who the finished recording hands off to — chosen at request time, not left for later
      contentType: taskData.contentType || null,       // "long" or "short" — only set on a piece spawned from a completed recording
      sourceRecordingId: taskData.sourceRecordingId || null, // links a spawned editing task back to the recording it came from, for yield tracking
      channelId: taskData.channelId || null,
      dueDate: taskData.dueDate || null,
      // A new task starts at the end of the line by default — supervisors
      // move it up from there if it should jump the queue. This is the one
      // and only thing that decides display order; nothing gets silently
      // reshuffled by due date or status underneath someone's own ordering.
      order: taskData.order != null ? taskData.order : (Math.max(0, ...tasks.filter((t) => t.assignedToUid === taskData.assignedToUid).map((t) => t.order || 0)) + 1),
      // Server-controlled — never trust these from client input even if a
      // caller's taskData happened to include something under these names.
      id: uid(),
      assignedByUid: user.uid,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    if (_transcripts && _transcripts.length) task.sources = attachTranscripts(task.id, _transcripts);
    setTasks((t) => [...t, task]);
    tasksCol().doc(task.id).set(task).catch(() => setSyncStatus("error"));
    return task;
  };

  // Turns one or more shorts an editor picked out in Clip Studio into a real,
  // assignable task for anyone in the same channel — carrying over the exact
  // in/out points, the source footage link, and a reference thumbnail so
  // whoever picks it up can tell at a glance which clip it is, without
  // needing Clip Studio access themselves.
  const createShortsTask = async ({ shorts, videoTitle, sourceLink, channelId, referenceImageFile, assignedToUid, dueDate }) => {
    let referenceThumbnailUrl = null;
    if (referenceImageFile) {
      try {
        const path = `shorts-thumbnails/${uid()}-${referenceImageFile.name}`;
        const snap = await firebase.storage().ref(path).put(referenceImageFile);
        referenceThumbnailUrl = await snap.ref.getDownloadURL();
      } catch (e) {
        // The task is still genuinely useful without the reference image —
        // don't block creating it over an upload hiccup, just proceed without one.
      }
    }

    const title = shorts.length === 1
      ? shorts[0].title || "Short to cut"
      : `Cut ${shorts.length} shorts — ${videoTitle || "Untitled"}`;

    const description = shorts.map((s, i) => {
      const label = shorts.length > 1 ? `Short ${i + 1}: ${s.title || "Untitled"}\n` : "";
      const parts = [
        `${label}In-point — search this: "${s.startsWith || ""}"`,
        `Out-point — search this: "${s.endsWith || ""}"`,
      ];
      if (s.timecode) parts.push(`Timecode: ${s.timecode}`);
      if (s.description) parts.push(s.description);
      return parts.join("\n");
    }).join("\n\n—\n\n");

    return createTask({
      title,
      description,
      assignedToUid,
      channelId,
      dueDate,
      contentFormat: "short",
      shortsData: shorts, // full structured data, not just the text summary above
      referenceThumbnailUrl,
      links: sourceLink ? [sourceLink] : [],
    });
  };

  // Turns one or more videos' anchor scripts a supervisor picked out in Clip
  // Studio into a task assigned to a channel partner — this is the SAME
  // taskType as a regular recording task, not a separate workflow, since
  // the two are functionally identical from the partner's side: read a
  // script, record it, paste a link when done. scriptsData carries the
  // structured version (used for the combined multi-task download and for
  // Clip Studio's own duplicate-detection), while `script` carries the
  // same content pre-formatted as flat text, so it shows correctly in the
  // existing inline script display without any special-casing there.
  // sourceTaskId links back to the editing task each script came from —
  // that link is what lets the partner later see whether the actual video
  // has posted, without this task needing its own separate status to keep
  // in sync by hand.
  const createScriptTask = ({ scriptsData, sourceTaskId, channelId, channelName, assignedToUid, dueDate }) => {
    const title = scriptsData.length === 1
      ? `Record script — ${scriptsData[0].videoTitle || "Untitled"}`
      : `Record ${scriptsData.length} scripts — ${channelName || "Untitled"}`;
    return createTask({
      title,
      taskType: "record",
      assignedToUid,
      channelId,
      dueDate,
      script: formatScriptsForRecording(scriptsData),
      scriptsData,
      longFormCount: scriptsData.length,
      shortsCount: 0,
      sourceTaskId: sourceTaskId || null,
    });
  };

  // One newsworthy moment from a clip package becomes its own voice-over
  // task: the clip plays, then the channel's analysis. It carries the moment's
  // transcript (with timecodes), why it is news, and the analysis angle.
  const createAnalysisTask = ({ video, key, excerpt, sourceTaskId }) => {
    const src = (tasks || []).find((t) => t.id === sourceTaskId) || {};
    const nw = (video && video.newsworthy) || {};
    const name = (video && (video.titleDescriptive || video.titleQuote || video.segmentLabel)) || "Moment";
    const link = (src.links || []).find((l) => l && l.url);
    return createTask({
      title: `Analysis — ${name}`.slice(0, 140),
      description: [nw.why ? `Why it's news: ${nw.why}` : "", video && video.segmentLabel ? `Moment: ${video.segmentLabel}` : "", src.title ? `From: ${src.title}` : ""].filter(Boolean).join("\n"),
      outputType: "voiceover",
      voFormat: "clipAnalysis",
      voAngle: nw.angle || "",
      momentWhy: nw.why || "",
      momentKey: key || "",
      sourceTaskId: sourceTaskId || null,
      links: src.links || [],
      channelId: src.channelId || null,
      assignedToUid: src.assignedToUid || null,
      dueDate: src.dueDate || null,
      ...(src.event ? { event: src.event } : {}),
      _transcripts: excerpt ? [{ outlet: (src.autoSource && src.autoSource.channelName) || "Source", name: video && video.segmentLabel ? video.segmentLabel : name, link: link ? link.url : "", text: excerpt }] : [],
    });
  };

  const updateTaskStatus = (taskId, status) => {
    // doneAt is what lets daily targets count "tasks finished today" — status
    // alone says a task is done but not when. Moving a task back out of done
    // clears it so it stops counting toward the day it was first finished.
    const doneAt = status === "done" ? new Date().toISOString() : null;
    setTasks((t) => t.map((x) => (x.id === taskId ? { ...x, status, doneAt } : x)));
    // The status write is exactly what it always was. doneAt goes separately
    // and best-effort so that, whatever the database's rules say about which
    // fields can be touched, finishing a task can never be what fails.
    tasksCol().doc(taskId).update({ status }).catch(() => setSyncStatus("error"));
    tasksCol().doc(taskId).update({ doneAt }).catch(() => {});
  };
  // Daily targets. key is an editor's uid, or "_default" for the team default.
  // The write is optimistic; if the database refuses it, the snapshot listener
  // restores the real value and the screen says the change didn't save.
  const saveTarget = (key, value) => {
    setTargets((t) => ({ ...t, [key]: value }));
    targetsRef().set({ [key]: value }, { merge: true })
      .then(() => setTargetsError(false))
      .catch(() => setTargetsError(true));
  };
  const clearTarget = (key) => {
    setTargets((t) => { const n = { ...t }; delete n[key]; return n; });
    targetsRef().set({ [key]: firebase.firestore.FieldValue.delete() }, { merge: true })
      .then(() => setTargetsError(false))
      .catch(() => setTargetsError(true));
  };
  // Full edit of a task's content (title/description/links/assignee/channel/due date), not just its status.
  const updateTask = (taskId, fieldsIn) => {
    const { _transcripts, ...fields } = fieldsIn || {};
    if (Array.isArray(_transcripts)) fields.sources = attachTranscripts(taskId, _transcripts);
    setTasks((t) => t.map((x) => (x.id === taskId ? { ...x, ...fields } : x)));
    tasksCol().doc(taskId).update(fields).catch(() => setSyncStatus("error"));
  };
  // Closes the script -> record -> edit loop precisely: rather than one vague
  // editing task, this spawns exactly as many pieces as were expected when
  // the recording was requested — one per long-form video, one per short —
  // each going straight to whichever editor was chosen up front, each
  // carrying the recording link already attached. Tagging every spawned
  // piece with sourceRecordingId is what makes real yield tracking possible:
  // the partner can see exactly how many of the expected pieces actually
  // got made, not just "a task exists somewhere."
  const markRecorded = (taskId, link) => {
    const t = tasks.find((x) => x.id === taskId);
    if (!t) return;
    updateTask(taskId, { recordingLink: link, status: "done" });
    const longCount = t.longFormCount || 0;
    const shortCount = t.shortsCount || 0;
    const spawnOne = (contentType, index, total) => createTask({
      title: total > 1 ? `${t.title} (${contentType === "long" ? "Long-form" : "Short"} ${index + 1} of ${total})` : t.title,
      description: t.description || "",
      links: [{ url: link, label: "Recorded video (Dropbox)" }],
      assignedToUid: t.editorUid || null,
      channelId: t.channelId,
      dueDate: null,
      contentType,
      sourceRecordingId: t.id,
    });
    for (let i = 0; i < longCount; i++) spawnOne("long", i, longCount);
    for (let i = 0; i < shortCount; i++) spawnOne("short", i, shortCount);
    // A recording sent with nothing specified still needs somewhere to go —
    // fall back to one unassigned piece rather than silently producing nothing.
    if (longCount === 0 && shortCount === 0) {
      createTask({
        title: t.title, description: t.description || "",
        links: [{ url: link, label: "Recorded video (Dropbox)" }],
        assignedToUid: t.editorUid || null, channelId: t.channelId, dueDate: null,
        sourceRecordingId: t.id,
      });
    }
  };
  const deleteTask = (taskId) => {
    setTasks((t) => t.filter((x) => x.id !== taskId));
    tasksCol().doc(taskId).delete().catch(() => setSyncStatus("error"));
  };

  const updateDisplayName = async (newName) => {
    const name = newName.trim();
    if (!name) return;
    try { await user.updateProfile({ displayName: name }); } catch (e) {}
    setProfiles((p) => ({ ...p, [user.uid]: { ...(p[user.uid] || {}), displayName: name, email: user.email } }));
    profilesCol().doc(user.uid).set({ displayName: name, email: user.email }, { merge: true }).catch(() => setSyncStatus("error"));
  };

  // Only supervisors are allowed to change roles, and never their own — that combination
  // is what caused an accidental self-lockout once already, so it's blocked here as well
  // as hidden in the UI, and enforced again server-side by the Firestore rules.
  // Admin-only: create a teammate's account outright — auth user, profile with
  // their role, and channel memberships — instead of letting people sign
  // themselves up. Returns an error string on failure, or null on success.
  const createUserAccount = async ({ email, password, displayName, role, channelIds }) => {
    if (!canManageUsers) return "Only an admin can create accounts.";
    try {
      const cred = await provisioningAuth().createUserWithEmailAndPassword(email.trim(), password);
      const newUid = cred.user.uid;
      try { await cred.user.updateProfile({ displayName: displayName.trim() }); } catch (e) {}
      await profilesCol().doc(newUid).set({
        displayName: displayName.trim() || email.split("@")[0],
        email: email.trim(),
        role,
      });
      // Add them to whichever channels they were assigned at creation time.
      await Promise.all((channelIds || []).map((chId) => {
        const ch = channels.find((c) => c.id === chId);
        if (!ch) return Promise.resolve();
        const members = ch.memberUids || [];
        if (members.includes(newUid)) return Promise.resolve();
        return channelsCol().doc(chId).update({ memberUids: [...members, newUid] });
      }));
      await provisioningAuth().signOut(); // leave the isolated session clean
      return null;
    } catch (err) {
      return (err && err.message ? err.message : "Couldn't create the account").replace("Firebase: ", "");
    }
  };

  // Admin: rename a teammate. (Their sign-in email can't be changed from here —
  // Firebase only lets a signed-in user change their own email, so that needs
  // to be done by them, or reset from the Firebase console.)
  const updateUserName = (targetUid, newName) => {
    if (!canManageUsers) return;
    const name = (newName || "").trim();
    if (!name) return;
    setProfiles((p) => ({ ...p, [targetUid]: { ...(p[targetUid] || {}), displayName: name } }));
    profilesCol().doc(targetUid).set({ displayName: name }, { merge: true })
      .catch((err) => window.alert("Couldn't save that name: " + ((err && err.message) || "unknown error")));
  };

  // Admin: set exactly which channels a teammate belongs to, in one action.
  const setUserChannels = (targetUid, channelIds) => {
    if (!canManageUsers) return;
    const wanted = new Set(channelIds || []);
    channels.forEach((ch) => {
      const members = ch.memberUids || [];
      const has = members.includes(targetUid);
      const shouldHave = wanted.has(ch.id);
      if (has === shouldHave) return;
      const next = shouldHave ? [...members, targetUid] : members.filter((m) => m !== targetUid);
      channelsCol().doc(ch.id).update({ memberUids: next })
        .catch((err) => window.alert("Couldn't update channel membership: " + ((err && err.message) || "unknown error")));
    });
  };

  const saveAiConfig = (cfg) => {
    if (!canManageUsers) return;
    setAiConfig((prev) => ({ ...prev, ...cfg }));
    aiConfigRef().set(cfg, { merge: true })
      .catch((err) => window.alert("Couldn't save that: " + ((err && err.message) || "unknown error")));
  };

  // Record of a generated package, for history and yield-per-task. Not
  // gated by role beyond having studio access at all — anyone who can
  // generate can see what's already been generated for a task.
  // why the last run couldn't be saved, for Clip Studio to show
  const pkgSaveErrRef = useRef("");
  const saveClipPackage = async (taskId, result) => {
    pkgSaveErrRef.current = "";
    // Spread first, same fix as createTask earlier — this used to list
    // every field out by hand, which is exactly the pattern that silently
    // drops data the moment the shape changes. The JSON round trip drops
    // undefined values, which would otherwise make Firestore refuse the
    // whole document.
    let doc;
    try {
      doc = JSON.parse(JSON.stringify({ ...result, taskId: taskId || null, createdBy: user.uid, createdAt: new Date().toISOString() }));
    } catch (e) { pkgSaveErrRef.current = `couldn't be prepared: ${(e && e.message) || e}`; console.warn("Package couldn't be prepared for saving:", e && e.message); return null; }
    const ref = clipPackagesCol().doc();
    // Firestore keeps at most 1 MB in one document, and a run with many custom
    // animations can be bigger. Then the whole run goes to storage as a file,
    // and the document keeps everything except the animations' code and the
    // model's raw reply; opening the run puts them back (fetchPackageBody).
    let toSave = doc;
    if (bytesOf(doc) > 900000) {
      let bodyPath = "";
      try {
        const blob = new Blob([JSON.stringify(doc)], { type: "application/json" });
        const snap = await firebase.storage().ref(`motion/${ref.id}/package-${Date.now()}.json`).put(blob, { contentType: "application/json" });
        bodyPath = snap.ref.fullPath;
      } catch (e) { console.warn("Package file upload refused:", e && (e.code || e.message)); }
      toSave = slimPackage(doc, bodyPath);
    }
    try {
      await ref.set(toSave);
      return ref.id;
    } catch (e) {
      pkgSaveErrRef.current = `${(e && e.message) || (e && e.code) || "refused"} (${Math.round(bytesOf(toSave) / 1024)} KB)`;
      console.warn("Package save refused:", e && (e.code || e.message));
      return null;
    }
  };
  // A run saved as a file (too big for one document): its animations' code and raw reply, put back
  const fetchPackageBody = async (pkg) => {
    if (!pkg || !pkg.bodyPath) return pkg;
    try {
      const url = await firebase.storage().ref(pkg.bodyPath).getDownloadURL();
      const body = await (await fetch(url)).json();
      return fillFromBody(pkg, body);
    } catch (e) { console.warn("Package file couldn't be read:", e && (e.code || e.message)); return pkg; }
  };
  // Article text pasted or loaded in Clip Studio: kept with the task, so it's there next time
  const saveTaskSources = (taskId, list) => { if (taskId && Array.isArray(list)) updateTask(taskId, { _transcripts: list }); };

  // Small changes to a saved package — a voice-over block's audio record or an
  // edited script. Dotted paths ("voAudio.b3") touch only that one entry.
  const updateClipPackage = async (packageId, fields) => {
    if (!packageId || !fields) return false;
    try {
      await clipPackagesCol().doc(packageId).update(fields);
      return true;
    } catch (e) {
      return false;
    }
  };
  // Voice-over audio goes to storage; the package keeps only its link and length.
  // An editor's screenshot or photo for a 3D animation, kept with the package.
  const uploadMotionAsset = async (packageId, name, blob) => {
    try {
      const ext = (blob.type.split("/")[1] || "png").replace("jpeg", "jpg");
      const snap = await firebase.storage().ref(`motion/${packageId}/${name}-${Date.now()}.${ext}`).put(blob, { contentType: blob.type || "image/png" });
      return await snap.ref.getDownloadURL();
    } catch (e) {
      return null;
    }
  };

  const uploadVoAudio = async (packageId, blockId, blob) => {
    try {
      const snap = await firebase.storage().ref(`voiceover/${packageId}/${blockId}-${Date.now()}.mp3`).put(blob, { contentType: "audio/mpeg" });
      return await snap.ref.getDownloadURL();
    } catch (e) {
      return null;
    }
  };

  // Ticks a video in a saved package as finished (or un-ticks it). Stored on
  // the package itself, as a list of video keys, so everyone looking at that
  // package sees the same ticks. arrayUnion/arrayRemove touch only this one
  // entry, so two editors ticking different videos never overwrite each other.
  const setClipVideoDone = async (packageId, videoKey, done) => {
    if (!packageId || !videoKey) return false;
    const FV = firebase.firestore.FieldValue;
    try {
      await clipPackagesCol().doc(packageId).update({ doneKeys: done ? FV.arrayUnion(videoKey) : FV.arrayRemove(videoKey) });
      return true;
    } catch (e) {
      return false;
    }
  };

  // Which Clip Studio layout this person prefers. Kept on their profile so it
  // follows them to any device they sign in on.
  const setStudioLayout = (layout) => {
    const value = layout === "workspace" ? "workspace" : "classic";
    setProfiles((p) => ({ ...p, [user.uid]: { ...(p[user.uid] || {}), studioLayout: value } }));
    profilesCol().doc(user.uid).set({ studioLayout: value }, { merge: true }).catch(() => setSyncStatus("error"));
  };

  // Transcripts live in their own collection, deliberately separate from
  // clipPackages — that collection is bulk-synced via a live listener
  // capped at 200 items on every app load, and a transcript can run to
  // tens of thousands of characters. Embedding it there would mean paying
  // that bandwidth on every load for 200 transcripts nobody's looking at,
  // to support the rare case of regenerating a section on one specific
  // older package. Here, it's one targeted read, only when actually needed.
  const transcriptsCol = () => firebase.firestore().collection("clipPackageTranscripts");
  const saveTranscript = (packageId, transcript) => {
    if (!packageId || !transcript) return;
    transcriptsCol().doc(packageId).set({ transcript }).catch(() => {});
  };
  // Packages for one task, straight from the database — for tasks old enough
  // that their packages have fallen out of the live feed's newest-200 window.
  // A single equality filter, so no extra index is needed.
  const fetchPackagesForTask = async (taskId) => {
    if (!taskId) return [];
    const snap = await clipPackagesCol().where("taskId", "==", taskId).get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  };
  const fetchTranscript = async (packageId) => {
    if (!packageId) return null;
    try {
      const snap = await transcriptsCol().doc(packageId).get();
      return snap.exists ? snap.data().transcript || null : null;
    } catch (e) {
      return null;
    }
  };

  // --- Messaging ---
  const openMessageRoomUnsubRef = useRef(null);

  // Fetches one room's messages on demand — never a firehose of every
  // message ever sent. Sorted client-side rather than via orderBy: combining
  // an equality filter with orderBy on a different field needs a composite
  // Firestore index created manually in the console, which is exactly the
  // kind of one-time setup step that's easy to miss and then fails silently
  // forever after. Sorting locally avoids that dependency entirely — the
  // per-room message count is bounded (capped at 500), so this is cheap.
  const openMessageRoom = (room) => {
    if (openMessageRoomUnsubRef.current) { openMessageRoomUnsubRef.current(); openMessageRoomUnsubRef.current = null; }
    setOpenRoomMessages([]);
    const q = messagesCol().where("roomId", "==", room.roomId).limit(500);
    openMessageRoomUnsubRef.current = q.onSnapshot((snap) => {
      const msgs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      msgs.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      setOpenRoomMessages(msgs);
    }, (err) => {
      console.error("Messages failed to load:", err);
      setSyncStatus("error");
    });
    markRoomRead(room.roomId);
  };

  const closeMessageRoom = () => {
    if (openMessageRoomUnsubRef.current) { openMessageRoomUnsubRef.current(); openMessageRoomUnsubRef.current = null; }
    setOpenRoomMessages([]);
  };

  const sendMessage = (room, text) => {
    const trimmed = (text || "").trim();
    if (!trimmed) return;
    const now = new Date().toISOString();
    const senderName = displayNameFor(user.uid, profiles, user.email);
    // Who can read this is decided once, here, rather than re-derived by a
    // security rule doing a live cross-document lookup on every single read.
    // That earlier design (checking channel membership via nested get()/
    // exists() calls inside the rule) turned out to be fragile and hard to
    // debug — this is simpler and has nothing left to fail silently.
    const readableByUids = room.roomType === "dm"
      ? [user.uid, room.otherUid]
      : ((channels.find((c) => c.id === room.channelId) || {}).memberUids || []);
    const doc = {
      roomId: room.roomId,
      roomType: room.roomType,
      channelId: room.roomType === "channel" ? room.channelId : null,
      participantUids: room.roomType === "dm" ? [user.uid, room.otherUid].sort() : null,
      readableByUids,
      senderUid: user.uid,
      senderName,
      text: trimmed,
      createdAt: now,
    };
    messagesCol().add(doc).catch((err) => { console.error("Sending message failed:", err); setSyncStatus("error"); });
    roomMetaCol().doc(room.roomId).set({
      roomId: room.roomId,
      roomType: room.roomType,
      channelId: doc.channelId,
      participantUids: doc.participantUids,
      readableByUids,
      lastMessageAt: now,
      lastMessageText: trimmed,
      lastMessageSenderName: senderName,
      lastMessageSenderUid: user.uid,
    }, { merge: true }).catch(() => {});
    markRoomRead(room.roomId);
  };

  const markRoomRead = (roomId) => {
    const now = new Date().toISOString();
    setMyRoomReads((r) => ({ ...r, [roomId]: now }));
    roomReadsCol().doc(`${user.uid}_${roomId}`).set({ uid: user.uid, roomId, lastReadAt: now }, { merge: true }).catch(() => {});
  };

  const selectRoom = (room) => {
    if (!room) { closeMessageRoom(); setActiveRoom(null); return; } // mobile "back to list"
    setActiveRoom(room);
    openMessageRoom(room);
  };

  const updateUserRole = (targetUid, newRole) => {
    if (!canManageUsers) return;
    if (targetUid === user.uid) return;
    setProfiles((p) => ({ ...p, [targetUid]: { ...(p[targetUid] || {}), role: newRole } }));
    profilesCol().doc(targetUid).set({ role: newRole }, { merge: true }).catch(() => setSyncStatus("error"));
  };

  useEffect(() => {
    if (mode !== "run" || !loaded) return;
    const onKey = (e) => {
      if (isComplete) return;
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.code === "Space") { e.preventDefault(); togglePause(); }
      else if (e.code === "ArrowRight") { e.preventDefault(); if (!paused) goNext(); }
      else if (e.code === "ArrowLeft") { e.preventDefault(); if (!paused) goBack(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line
  }, [mode, loaded, isComplete, paused, stepIndex, activeWorkflow]);

  // Give every screen its own URL (#/dashboard, #/tasks, ...) so the browser's
  // back button moves between screens instead of leaving the app entirely.
  const firstNavRef = useRef(true);
  useEffect(() => {
    const applyHash = () => {
      const h = (window.location.hash || "").replace(/^#\/?/, "");
      // Channels carry their id in the URL so a specific channel is linkable
      // and the back button returns to the right one.
      const [screen, param] = h.split("/");
      if (screen === "channel" && param) setActiveChannelId(param);
      // A tab opened straight to a run URL needs to know which workflow —
      // it starts with none of the in-app navigation state a normal click carries.
      // The timer reset used to rely solely on activeId CHANGING value (a
      // separate effect keyed on it) — but if this same workflow was just
      // being viewed in Insights (which shares this same activeId), setting
      // it to the same value again is a no-op to React, so that effect never
      // fires and the run starts already carrying however long it had been
      // since that Insights visit. Resetting it directly, right here, no
      // longer depends on the value actually changing.
      if (screen === "run" && param) {
        setActiveId(param);
        segmentStartRef.current = Date.now();
        const key = progKey(param, user.uid);
        setProgress((prev) => {
          const cur = prev[key];
          if (!cur || cur.isComplete) return prev;
          return { ...prev, [key]: { ...cur, lastActiveAt: new Date().toISOString(), rev: Date.now() } };
        });
      }
      setMode(screen || "dashboard");
    };
    applyHash();
    window.addEventListener("popstate", applyHash);
    window.addEventListener("hashchange", applyHash);
    return () => {
      window.removeEventListener("popstate", applyHash);
      window.removeEventListener("hashchange", applyHash);
    };
  }, []);

  useEffect(() => {
    const target = mode === "channel" && activeChannelId ? `#/channel/${activeChannelId}`
      : mode === "run" && activeId ? `#/run/${activeId}`
      : `#/${mode}`;
    if (window.location.hash === target) return;
    if (firstNavRef.current) {
      window.history.replaceState(null, "", target);
      firstNavRef.current = false;
    } else {
      window.history.pushState(null, "", target);
    }
  }, [mode, activeId, activeChannelId]);

  // Every workflow opens in its own tab, so with a few open at once the
  // browser's own tab strip is the only thing telling them apart — a
  // generic, repeated title doesn't help with that at all. Where more than
  // one tab of the same mode is a normal thing to have open (a workflow
  // being worked on, a specific channel, a specific day), the title
  // includes whatever actually distinguishes that tab from another one of
  // the same kind, not just which screen it is.
  useEffect(() => {
    const editingWorkflow = editingId && editingId !== "new" ? workflows.find((w) => w.id === editingId) : null;
    const activeChannel = activeChannelId ? channels.find((c) => c.id === activeChannelId) : null;
    const title =
      mode === "run" ? (activeWorkflow ? `Editing — ${activeWorkflow.title}` : "Editing")
      : mode === "edit" ? (editingWorkflow ? `Workflow Builder — ${editingWorkflow.title}` : "Workflow Builder — New")
      : mode === "channel" ? (activeChannel ? `Channel — ${activeChannel.name}` : "Channel")
      : mode === "day" ? `Daily View — ${formatFullDate(selectedDayKey)}`
      : mode === "studio" ? "Clip Studio"
      : mode === "tools" ? "Tools · Graphics"
      : mode === "photos" ? "Photos"
      : mode === "tasks" ? "Tasks"
      : mode === "targets" ? (isSupervisor ? "Targets" : "My targets")
      : mode === "attendance" ? "Attendance"
      : mode === "insights" ? "Insights"
      : mode === "time" ? "Where the time went"
      : mode === "messages" ? "Messages"
      : mode === "profile" ? "Profile"
      : "Home";
    document.title = title;
  }, [mode, activeWorkflow, editingId, workflows, activeChannelId, channels, selectedDayKey]);

  const [idlePrompt, setIdlePrompt] = useState(false);

  const autoPauseIdle = (cutoffMs) => {
    if (!activeWorkflow) return;
    const key = progKey(activeWorkflow.id, user.uid);
    const cur = progress[key];
    if (!cur || cur.paused || cur.isComplete) return;
    const elapsed = Math.max(0, (cutoffMs - segmentStartRef.current) / 1000);
    const step = activeWorkflow.steps[cur.stepIndex || 0];
    const times = { ...(cur.stepTimes || {}) };
    if (step) times[step.id] = (times[step.id] || 0) + elapsed;
    // lastActiveAt deliberately left stale so this drops off the live tracker.
    setProgress((prev) => ({ ...prev, [key]: { ...cur, stepTimes: times, paused: true, autoPaused: true, rev: Date.now() } }));
  };

  useEffect(() => {
    if (mode !== "run" || !activeWorkflow || isComplete || paused) { setIdlePrompt(false); return; }
    const last = activeProgress.lastActiveAt;
    if (!last) return;
    const check = () => {
      const mins = (Date.now() - new Date(last).getTime()) / 60000;
      if (mins >= 60) {
        autoPauseIdle(new Date(last).getTime() + 15 * 60000);
        setIdlePrompt(false);
      } else if (mins >= 15) {
        setIdlePrompt(true);
      }
    };
    check();
    const id = setInterval(check, 30000);
    return () => clearInterval(id);
    // eslint-disable-next-line
  }, [mode, activeWorkflow, isComplete, paused, activeProgress.lastActiveAt]);

  // ---- Hooks for the day-time tracking (the rest of it is further down) ----
  const [dayTick, setDayTick] = useState(0); // re-renders twice a minute so the day's figures keep moving
  const dayClockOn = !!(myAttendance && !myAttendance.punchOut);
  useEffect(() => {
    if (!dayClockOn) return undefined;
    const id = setInterval(() => setDayTick((n) => n + 1), 30000);
    return () => clearInterval(id);
  }, [dayClockOn]);
  const [daySummary, setDaySummary] = useState(null); // { uid, dk, mode: "punchout" | "view" }
  const [snoozed, setSnoozed] = useState(() => { try { return JSON.parse(localStorage.getItem(`gap-later-${user.uid}-${dayKey(new Date().toISOString())}`) || "[]"); } catch (e) { return []; } });
  // Closes "other work" and download timers once a workflow is running. The
  // check itself is defined below (it needs values computed there); it only
  // writes when there is something to close, so running it after each render is cheap.
  const autoCloseRef = useRef(null);
  useEffect(() => { if (autoCloseRef.current) autoCloseRef.current(); });

  if (!loaded || !workflows) {
    return (
      <div style={{ backgroundColor: COLORS.bg, color: COLORS.textMuted }} className="min-h-screen w-full flex items-center justify-center font-mono text-sm tracking-widest">
        LOADING…
      </div>
    );
  }

  const total = activeWorkflow ? activeWorkflow.steps.length : 0;
  // Idle handling: prompt at 15 minutes, give up at 60. Time is banked only up
  // to the moment we first asked — beyond that there's no evidence anyone was
  // at the desk, and silently billing an hour of absence corrupts the numbers.



  const confirmStillWorking = () => {
    setIdlePrompt(false);
    updateActiveProgress((cur) => ({ ...cur })); // refreshes lastActiveAt
  };

  const pauseActiveRun = () => {
    if (!activeWorkflow) return;
    const key = progKey(activeWorkflow.id, user.uid);
    const cur = progress[key];
    if (!cur || cur.isComplete || cur.paused) return;
    const elapsed = (Date.now() - segmentStartRef.current) / 1000;
    const sid = activeWorkflow.steps[cur.stepIndex || 0] && activeWorkflow.steps[cur.stepIndex || 0].id;
    const times = { ...(cur.stepTimes || {}) };
    if (sid) times[sid] = (times[sid] || 0) + elapsed;
    setProgress((prev) => ({
      ...prev,
      [key]: { ...cur, stepTimes: times, paused: true, lastActiveAt: new Date().toISOString(), uid: user.uid, workflowId: activeWorkflow.id, rev: Date.now() },
    }));
  };

  // Navigating away from a run stops its clock. Leaving it running would quietly
  // bill whatever you do next to the step you walked away from.
  const goHome = () => setMode("dashboard");

  const teamEditors = Object.keys(profiles)
    .filter((u) => profiles[u] && profiles[u].role === "editor")
    .map((u) => ({ uid: u, name: displayNameFor(u, profiles) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  // Who has a workflow running right now, and on which task. Supervisors see
  // everyone (it drives the dashboard tracker and the Tasks board); an editor's
  // copy only ever holds their own runs.
  const liveAll = Object.values(progress)
            .filter((pr) => {
              if (!pr || !pr.uid || !pr.lastActiveAt || pr.isComplete) return false;
              // A workflow that's been opened or restarted but not actually worked
              // on isn't "in progress" — require a completed step or logged time.
              const anyTime = Object.values(pr.stepTimes || {}).some((t) => t > 0);
              if (!((pr.stepIndex || 0) > 0 || anyTime)) return false;
              // Idle for over an hour with no response to the check-in prompt
              // means they've gone — a full workflow doesn't take that long.
              const ageMins = (Date.now() - new Date(pr.lastActiveAt).getTime()) / 60000;
              return ageMins <= 60;
            })
            // Oversight tool: supervisors and admins only. Editors don't need to
            // watch colleagues, and partners must never see step or task names.
            .filter((pr) => scopedWorkflows.some((w) => w.id === pr.workflowId))
            .map((pr) => {
              const wf = scopedWorkflows.find((w) => w.id === pr.workflowId);
              const tk = pr.taskId ? tasks.find((t) => t.id === pr.taskId) : null;
              return {
                uid: pr.uid,
                name: displayNameFor(pr.uid, profiles),
                workflowTitle: wf ? wf.title : "a workflow",
                stepLabel: wf && wf.steps[pr.stepIndex || 0] ? wf.steps[pr.stepIndex || 0].text : "",
                stepIndex: (pr.stepIndex || 0) + 1,
                stepCount: wf ? wf.steps.length : 0,
                taskId: pr.taskId || null,
                taskTitle: tk ? tk.title : null,
                contentType: wf ? (wf.contentType || "long") : "long",
                paused: !!pr.paused,
                lastActiveAt: pr.lastActiveAt,
                stepTimes: pr.stepTimes || {},
              };
            })
            .sort((a, b) => new Date(b.lastActiveAt) - new Date(a.lastActiveAt));
  const liveActivity = isSupervisor ? liveAll : [];
  const myLiveActivity = liveAll.filter((a) => a.uid === user.uid);

  // ---- Where the day went ----
  // Downloads, Clip Studio time, "other work" timers and answers to gap
  // questions are small entries kept on today's punch record (rec.log, a map
  // keyed by entry id). Each write touches only its own entry, so a second
  // tab can never wipe out what this one just logged.
  const writeLogEntry = (id, entry) => {
    const key = myAttendanceKey;
    if (!key || !attendance[key]) return;
    const rev = Date.now();
    setAttendance((a) => {
      const rec = a[key];
      if (!rec) return a;
      const log = { ...(rec.log || {}) };
      if (entry) log[id] = entry; else delete log[id];
      return { ...a, [key]: { ...rec, log, rev } };
    });
    firebase.firestore().collection("sharedData").doc("workflowController")
      .update({ [`attendance.${key}.log.${id}`]: entry || firebase.firestore.FieldValue.delete(), [`attendance.${key}.rev`]: rev })
      .catch(() => setSyncStatus("error"));
  };
  const onTheClock = !!(myAttendance && !myAttendance.punchOut);
  const myLog = (myAttendance && myAttendance.log) || {};
  const nowIso = () => new Date().toISOString();
  // (No hooks down here: this part of the component sits below the loading
  // screen's early return, and a hook after an early return crashes React.)
  const myDay = computeDay({ uid: user.uid, rec: myAttendance, runs, live: myLiveActivity, now: Date.now() });
  const dayApi = {
    startDownload: (taskId, label) => {
      if (!onTheClock || myAttendance.onBreak) return;
      if (Object.values(myLog).some((e) => e.k === "dl" && !e.e && e.taskId === taskId)) return;
      writeLogEntry(newLogId(), { k: "dl", taskId: taskId || "", label: label || "", s: nowIso(), e: null });
    },
    endEntry: (id) => { const e = myLog[id]; if (e && !e.e) writeLogEntry(id, { ...e, e: nowIso() }); },
    cancelEntry: (id) => { if (myLog[id]) writeLogEntry(id, null); },
    // Picked from the "nothing is being timed" nudge: it covers the idle stretch so far and keeps running.
    startOther: (reason, note) => {
      if (!onTheClock || myAttendance.onBreak) return;
      const start = new Date(Date.now() - Math.round(myDay.openGap || 0) * 1000).toISOString();
      writeLogEntry(newLogId(), { k: "ot", reason, note: note || "", s: start, e: null });
    },
    answerGap: (gap, reason, note) => {
      if (!myAttendance) return;
      writeLogEntry(newLogId(), { k: "gap", reason, note: note || "", s: new Date(gap.s).toISOString(), e: new Date(gap.e).toISOString() });
    },
    // Clip Studio calls this about once a minute while it is open and being used.
    studioBeat: (taskId) => {
      if (!onTheClock || myAttendance.onBreak) return;
      const now = Date.now();
      const open = Object.entries(myLog).find(([, e]) => e.k === "cs" && e.e && now - new Date(e.e).getTime() < 150000);
      if (open) writeLogEntry(open[0], { ...open[1], e: nowIso() });
      else writeLogEntry(newLogId(), { k: "cs", taskId: taskId || "", s: new Date(now - 60000).toISOString(), e: nowIso() });
    },
  };
  // A running workflow ends an "other work" timer, and ends the download for the task being edited.
  const runningTaskIds = myLiveActivity.filter((a) => !a.paused).map((a) => a.taskId || "").join("|");
  const anyRunning = myLiveActivity.some((a) => !a.paused);
  autoCloseRef.current = () => {
    if (!onTheClock) return;
    Object.entries(myLog).forEach(([id, e]) => {
      if (!e || e.e) return;
      if (e.k === "ot" && (anyRunning || myAttendance.onBreak)) writeLogEntry(id, { ...e, e: nowIso() });
      if (e.k === "dl" && anyRunning && e.taskId && runningTaskIds.split("|").includes(e.taskId)) writeLogEntry(id, { ...e, e: nowIso() });
    });
  };

  const snoozeKey = `gap-later-${user.uid}-${todayKey()}`;
  const snoozeGap = (gap) => setSnoozed((list) => { const next = [...list, gap.s]; try { localStorage.setItem(snoozeKey, JSON.stringify(next)); } catch (e) {} return next; });
  const tracksTime = canManage && !isSupervisor; // editors answer for their time; admins and supervisors are not asked
  const askGap = tracksTime && !daySummary && onTheClock
    ? myDay.gaps.find((g) => !g.open && !snoozed.some((x) => Math.abs(x - g.s) < 60000)) || null
    : null;
  const adminName = (() => { const u = Object.keys(profiles).find((x) => profiles[x] && profiles[x].role === "admin"); return u ? displayNameFor(u, profiles) : ""; })();
  const timeExpect = normalizeExpect(targets && targets._expect);

  const revisionsApi = { uid: user.uid, isSupervisor, teamEditors, onAdd: addRevision, onAction: revisionAction };
  const revisionsCtx = { uid: user.uid, isSupervisor, runs, profiles, api: revisionsApi, onOpenDay: openDay };
  const signOut = () => { if (window.confirm("Sign out?")) firebase.auth().signOut(); };

  // An account with no role shouldn't just silently lose half the interface —
  // that's impossible for the person, or the admin, to diagnose. Say it plainly.
  // Still waiting for the account's role: a quiet loading screen, not "no access".
  if (myRole === "none" && !profilesSynced) {
    return (
      <div style={{ backgroundColor: COLORS.bg }} className="min-h-screen w-full flex items-center justify-center px-6" data-testid="loading-account">
        <p style={{ color: COLORS.textMuted }} className="text-sm">Loading your account…</p>
      </div>
    );
  }
  if (myRole === "none") {
    return (
      <div style={{ backgroundColor: COLORS.bg }} className="min-h-screen w-full flex items-center justify-center px-6">
        <div style={{ backgroundColor: COLORS.bgCard, borderColor: COLORS.border }} className="w-full max-w-sm rounded-2xl border p-8 text-center">
          <p style={{ color: COLORS.textFaint }} className="font-mono text-[11px] tracking-[0.2em] uppercase mb-3">Workflow Controller</p>
          <h1 style={{ color: COLORS.textPrimary }} className="text-xl font-bold mb-3">No access yet</h1>
          <p style={{ color: COLORS.textMuted }} className="text-sm leading-relaxed mb-2">
            Your account doesn't have a role assigned, so there's nothing to show you.
          </p>
          <p style={{ color: COLORS.textFaint }} className="text-xs leading-relaxed mb-6">
            Ask an admin to set your role from their Profile screen. Signed in as {user.email}.
          </p>
          <button onClick={signOut} style={{ borderColor: COLORS.border, color: COLORS.textMuted }}
            className="w-full rounded-xl border py-2.5 text-sm font-semibold hover:opacity-80 transition-opacity">
            Sign out
          </button>
        </div>
      </div>
    );
  }


  const dataReady = profilesSynced && aiConfigSynced && ["channels", "tasks", "runs", "clipPackages"].every((k) => synced[k]);
  return (
    <div style={{ backgroundColor: COLORS.bg, color: COLORS.textPrimary }} className="min-h-screen w-full flex flex-col font-sans">
      {!dataReady && <div className="app-loadbar" role="progressbar" aria-label="Loading" data-testid="app-loading"><span /></div>}
      {mode === "edit" ? (
        <EditMode
          workflow={editingId === "new" ? { id: newIdRef.current, title: "", steps: [], channelId: null } : workflows.find((w) => w.id === editingId)}
          isNew={editingId === "new"}
          stepTimes={editingId === "new" ? {} : (progress[progKey(editingId, user.uid)] && progress[progKey(editingId, user.uid)].stepTimes) || {}}
          channels={channels}
          onSave={saveWorkflow}
          onCancel={() => { setMode("dashboard"); setEditingId(null); }}
        />
      ) : mode === "channel" ? (
        <ChannelDashboard
          channel={scopedChannels.find((c) => c.id === activeChannelId)}
          channels={scopedChannels}
          workflows={scopedWorkflows}
          runs={scopedRuns}
          profiles={profiles}
          canManage={canManage}
          isSupervisor={isSupervisor}
          canManageChannels={canManageChannels}
          canManageMembers={canManageChannelMembers}
          onRename={renameChannel}
          onUpdateMeta={updateChannelMeta}
          onDelete={deleteChannel}
          onToggleMember={toggleChannelMember}
          onOpenDay={(dk) => { setSelectedDayKey(dk); setDayViewChannelId(activeChannelId); setMode("day"); }}
          onBack={goHome}
        />
      ) : mode === "day" ? (
        <DayDetailScreen
          dateKey={selectedDayKey}
          workflows={workflows}
          runs={runs}
          profiles={profiles}
          channels={channels}
          channelId={dayViewChannelId}
          attendance={attendance}
          onChangeDate={setSelectedDayKey}
          onUpdateRun={updateRun}
          revisionsApi={revisionsApi}
          onBack={() => setMode(dayViewChannelId ? "channel" : "dashboard")}
        />
      ) : mode === "profile" ? (
        <ProfileScreen user={user} profiles={profiles} myRole={myRole} isAdmin={isAdmin} channels={channels} tasks={tasks} aiConfigReady={aiConfigSynced} onUpdateName={updateDisplayName} onUpdateUserRole={updateUserRole} onUpdateUserName={updateUserName} onSetUserChannels={setUserChannels} onCreateUser={createUserAccount} aiConfig={aiConfig} onSaveAiConfig={saveAiConfig} onBack={goHome} onSignOut={signOut} />
      ) : mode === "tasks" ? (
        <TasksScreen
          loading={!synced.tasks}
          user={user}
          profiles={profiles}
          channels={scopedChannels}
          tasks={tasks}
          skippedTasks={isSupervisor ? skippedTasks : []}
          onFetchTaskTranscript={fetchTaskTranscript}
          runs={runs}
          isSupervisor={isSupervisor}
          onCreate={createTask}
          onUpdateStatus={updateTaskStatus}
          onUpdateTask={updateTask}
          onDelete={deleteTask}
          onBack={goHome}
          workflows={scopedWorkflows}
          progress={progress}
          clipPackages={clipPackages}
          liveActivity={isSupervisor ? liveActivity : myLiveActivity}
          attendance={isSupervisor ? attendance : {}}
          targets={targets}
          teamEditors={teamEditors}
          downloads={{ entries: Object.entries(myLog).filter(([, e]) => e && e.k === "dl").map(([id, e]) => ({ id, ...e })),
            enabled: onTheClock && !myAttendance.onBreak, start: dayApi.startDownload, end: dayApi.endEntry, cancel: dayApi.cancelEntry }}
        />
      ) : mode === "time" && isSupervisor ? (
        <WeekTimeScreen
          profiles={profiles} teamEditors={teamEditors} attendance={attendance} runs={runs} tasks={tasks} targets={targets}
          liveActivity={liveActivity} expect={timeExpect} onSaveExpect={(v) => saveTarget("_expect", v)} onBack={goHome}
          onOpenDay={(u, dk) => setDaySummary({ uid: u, dk, mode: "view" })}
        />
      ) : mode === "targets" && isSupervisor ? (
        <TargetsScreen
          profiles={profiles}
          targets={targets}
          runs={runs}
          tasks={tasks}
          attendance={attendance}
          onSave={saveTarget}
          onClear={clearTarget}
          saveError={targetsError}
          onBack={goHome}
          onOpenDay={openDay}
        />
      ) : mode === "targets" && canManage ? (
        <MyTargetsScreen
          uid={user.uid} name={displayNameFor(user.uid, profiles)}
          targets={targets} runs={runs} tasks={tasks} attendance={attendance}
          onBack={goHome} onOpenDay={openDay}
        />
      ) : mode === "studio" ? (
        <StudioScreen
          loading={!synced.tasks} packagesLoading={!synced.clipPackages}
          tasks={isSupervisor ? tasks : tasks.filter((t) => t.assignedToUid === user.uid)}
          channels={scopedChannels} workflows={scopedWorkflows} aiConfig={aiConfig} aiConfigReady={aiConfigSynced}
          clipPackages={clipPackages} onSavePackage={saveClipPackage} onSaveTranscript={saveTranscript} onFetchPackageBody={fetchPackageBody} onSaveTaskSources={saveTaskSources} onUpdateTask={updateTask} getSaveError={() => pkgSaveErrRef.current}
          onFetchTranscript={fetchTranscript} onFetchTaskTranscript={fetchTaskTranscript} onFetchTaskPackages={fetchPackagesForTask} isSupervisor={isSupervisor} onBack={goHome}
          profiles={profiles} onCreateShortsTask={createShortsTask} onCreateScriptTask={createScriptTask} onCreateAnalysisTask={createAnalysisTask}
          layoutPref={(profiles[user.uid] && profiles[user.uid].studioLayout) || "classic"} onSetLayoutPref={setStudioLayout}
          onSetVideoDone={setClipVideoDone}
          onUpdatePackage={updateClipPackage} onUploadVoAudio={uploadVoAudio} onUploadAsset={uploadMotionAsset}
          onStudioBeat={tracksTime ? dayApi.studioBeat : null}
        />
      ) : mode === "tools" || mode === "photos" ? (
        <ToolsScreen onClose={goHome} start={mode === "photos" ? "photos" : "graphics"} onTab={(t) => setMode(t === "photos" ? "photos" : "tools")} />
      ) : mode === "messages" ? (
        <MessagesScreen
          user={user} profiles={profiles}
          channelRooms={myChannelRooms} dmTargets={myDmTargets}
          activeRoom={activeRoom} onSelectRoom={selectRoom}
          messages={openRoomMessages} roomMeta={roomMeta} myRoomReads={myRoomReads}
          onSendMessage={sendMessage}
          onBack={() => { closeMessageRoom(); setActiveRoom(null); goHome(); }}
        />
      ) : mode === "attendance" ? (
        <AttendanceScreen
          user={user}
          profiles={profiles}
          attendance={attendance}
          runs={scopedRuns}
          isSupervisor={isSupervisor}
          onUpdateRecord={updateAttendanceRecord}
          onValidate={validateAttendanceRecord}
          onUnvalidate={unvalidateAttendanceRecord}
          onCreateManual={createManualAttendanceRecord}
          onDelete={deleteAttendanceRecord}
          onBack={goHome}
        />
      ) : mode === "insights" ? (
        <InsightsScreen workflows={scopedWorkflows} activeId={activeId} runs={scopedRuns} profiles={profiles} channels={scopedChannels} onSelectWorkflow={setActiveId} onClose={goHome} onDeleteRun={deleteRun} onUpdateRun={updateRun} revisionsApi={revisionsApi} />
      ) : mode === "run" ? (
        !activeWorkflow ? (
          <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
            <p style={{ color: COLORS.textMuted }} className="mb-4">No workflow available to run.</p>
            <button onClick={goHome} style={{ backgroundColor: COLORS.teal, color: "#04211D" }} className="rounded-xl px-5 py-2.5 text-sm font-bold">Back to Home</button>
          </div>
        ) : isComplete ? (
          <CompleteScreen workflow={activeWorkflow} stepTimes={stepTimes} totalSeconds={totalSecondsNow()} runId={lastRunId} onSaveYoutubeLink={saveRunYoutubeLink} onRestart={restart} onEdit={() => editWorkflow(activeWorkflow.id)} onInsights={() => setMode("insights")} onGoHome={goHome} />
        ) : (
          <RunMode
            workflow={activeWorkflow} stepIndex={stepIndex} total={total} direction={direction} animKey={animKey}
            paused={paused} currentSeconds={liveSecondsForCurrent()} totalSeconds={totalSecondsNow()}
            checkedSubsteps={checkedSubsteps[currentStepId] || []}
            onToggleSubstep={toggleSubstep}
            onNext={goNext} onBack={goBack} onTogglePause={togglePause}
            onEdit={() => editWorkflow(activeWorkflow.id)}
            onGoHome={goHome}
            onOpenInsights={() => setMode("insights")}
            onRestart={restart}
            onCancelRun={() => { restartWorkflowById(activeWorkflow.id); setMode("dashboard"); }}
            myTasks={(isSupervisor ? tasks : tasks.filter((t) => t.assignedToUid === user.uid)).filter((t) => t.status !== "done")}
            workflowChannelId={activeWorkflow ? (activeWorkflow.channelId || null) : null}
            activeTaskId={activeProgress.taskId || ""}
            onSetTask={setRunTask}
            idlePrompt={idlePrompt}
            onConfirmActive={confirmStillWorking}
            onPauseFromIdle={() => { setIdlePrompt(false); togglePause(); }}
            isClockedIn={!!myAttendance && !myAttendance.punchOut}
            onPunchIn={punchIn}
            isSupervisor={isSupervisor}
          />
        )
      ) : myRole === "partner" ? (
        <PartnerDashboard
          user={user} profiles={profiles}
          channel={scopedChannels[0] || null}
          workflows={scopedWorkflows} runs={scopedRuns} progress={progress}
          attendance={attendance} tasks={tasks}
          onMarkRecorded={markRecorded}
          onOpenDay={openDay}
          onOpenMessages={() => setMode("messages")}
          unreadRoomCount={unreadRoomCount}
          onOpenProfile={() => setMode("profile")}
          onSignOut={signOut}
        />
      ) : (
        <Dashboard
          loading={!synced.channels}
          user={user}
          profiles={profiles}
          workflows={scopedWorkflows}
          runs={scopedRuns}
          progress={progress}
          channels={scopedChannels}
          syncStatus={syncStatus}
          canManage={canManage}
          isSupervisor={isSupervisor}
          canManageChannels={canManageChannels}
          myAttendance={myAttendance}
          onPunchIn={punchIn}
          onStartBreak={startBreak}
          onEndBreak={endBreak}
          onPunchOut={() => setDaySummary({ uid: user.uid, dk: todayKey(), mode: "punchout" })}
          myDay={myDay} tracksTime={tracksTime}
          onOpenMyDay={() => setDaySummary({ uid: user.uid, dk: todayKey(), mode: "view" })}
          onOpenPersonDay={(u) => setDaySummary({ uid: u, dk: todayKey(), mode: "view" })}
          onOpenWeek={() => setMode("time")}
          timeExpect={timeExpect}
          onUndoPunchOut={undoPunchOut}
          myPendingTaskCount={tasks.filter((t) => t.assignedToUid === user.uid && t.status !== "done").length}
          onOpenTasks={() => setMode("tasks")}
          onOpenTools={() => setMode("tools")}
          pendingAttendanceCount={isSupervisor ? Object.values(attendance).filter((r) => !r.validated).length : 0}
          onOpenAttendance={() => setMode("attendance")}
          onOpenMessages={() => setMode("messages")}
          unreadRoomCount={unreadRoomCount}
          onCreate={createWorkflow}
          onEditWorkflow={editWorkflow}
          onDeleteWorkflow={deleteWorkflow}
          onDuplicateWorkflow={duplicateWorkflow}
          onRestartWorkflow={restartWorkflowById}
          onOpenInsights={() => setMode("insights")}
          onSignOut={signOut}
          onCreateChannel={createChannel}
          onOpenChannel={openChannel}
          onDeleteChannel={deleteChannel}
          liveActivity={liveActivity}
          teamEditors={isSupervisor ? teamEditors : []}
          attendance={isSupervisor ? attendance : {}}
          onOpenProfile={() => setMode("profile")}
          onOpenDay={openDay}
          targetsCtx={{ uid: user.uid, targets, runs, tasks, attendance, onOpen: () => setMode("targets") }}
          revisionsCtx={revisionsCtx}
          onOpenTargets={() => setMode("targets")}
        />
      )}
      {/* Today's target, in the corner of every screen. Lifted clear of the
          bottom controls on the screens that have them. */}
      <TargetsPill
        uid={user.uid} isSupervisor={isSupervisor} editors={teamEditors}
        targets={targets} runs={runs} tasks={tasks} attendance={attendance}
        onOpenTargets={mode === "targets" ? null : () => setMode("targets")}
        raised={mode === "messages" || mode === "run" || mode === "edit"}
      />
      {tracksTime && (
        <IdleNudge day={myDay} raised={mode === "messages" || mode === "run" || mode === "edit"}
          onStartOther={dayApi.startOther} onEndEntry={dayApi.endEntry} onTakeBreak={startBreak} onGoHome={goHome} />
      )}
      {askGap && (
        <GapPrompt gap={askGap} onAnswer={(reason, note) => dayApi.answerGap(askGap, reason, note)} onLater={() => snoozeGap(askGap)} />
      )}
      {daySummary && (() => {
        const self = daySummary.uid === user.uid;
        const isToday = daySummary.dk === todayKey();
        return (
          <DaySummary
            uid={daySummary.uid} name={displayNameFor(daySummary.uid, profiles)} dk={daySummary.dk} mode={daySummary.mode} isSelf={self}
            rec={attendance[`${daySummary.uid}_${daySummary.dk}`] || null}
            runs={runs} tasks={tasks} targets={targets} attendance={attendance}
            live={!isToday ? [] : self ? myLiveActivity : liveActivity} adminName={self ? adminName : ""}
            onAnswerGap={self && isToday && tracksTime ? dayApi.answerGap : null}
            onClose={() => setDaySummary(null)}
            onPunchOut={(note) => { setDaySummary(null); punchOut(note); }}
          />
        );
      })()}
    </div>
  );
}



function Root() {
  const [authUser, setAuthUser] = useState(undefined);

  useEffect(() => {
    const unsub = firebase.auth().onAuthStateChanged((u) => setAuthUser(u || null));
    return unsub;
  }, []);

  if (authUser === undefined) {
    return (
      <div style={{ backgroundColor: COLORS.bg, color: COLORS.textMuted }} className="min-h-screen w-full flex items-center justify-center font-mono text-sm tracking-widest">
        LOADING…
      </div>
    );
  }
  if (!authUser) return <LoginScreen />;
  return <WorkflowController user={authUser} />;
}

/* ======================= MAIN APP ======================= */



export default Root;
