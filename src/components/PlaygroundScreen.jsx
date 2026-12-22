import React, { useState } from "react";
import { COLORS } from "../lib/core";
import { ScreenHeader } from "./shared";
import { PLAYGROUNDS } from "../lib/playground";
import { PLAYGROUND_KEY } from "../lib/eleven";
import VoiceoverPanel from "./VoiceoverPanel";

// A finished package per desk, in the real Clip Studio panel, for testing without spending credits:
// no AI calls, the free test voice, files kept in this browser, nothing saved to the team.
export default function PlaygroundScreen({ onClose, onBack }) {
  const [pick, setPick] = useState(null);
  const [server, setServer] = useState({});
  const demo = pick ? PLAYGROUNDS.find((p) => p.id === pick).make() : null;
  // changes the panel would save to the package (vertical shots and the like) stay in this screen
  const update = async (_id, patch) => {
    setServer((s) => {
      const n = { ...s };
      Object.entries(patch).forEach(([k, v]) => { const [a, b] = k.split("."); if (b) n[a] = { ...(n[a] || {}), [b]: v }; else n[a] = v; });
      return n;
    });
    return true;
  };
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col gap-4" data-testid="playground">
      <ScreenHeader title="Tools · Clip Studio playground" onClose={onClose} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onBack} className="rounded-lg px-3 py-1.5 text-xs font-bold border" style={{ borderColor: COLORS.border, color: COLORS.textMuted }}>← Graphics</button>
        <p style={{ color: COLORS.textMuted }} className="text-xs">Test packages in the real Clip Studio panel. No AI, no ElevenLabs credits, nothing saved to the team. The test voice is a free voice that runs in your browser: the first voice-over takes a minute while it downloads (about 90 MB, once). If a voice-over comes out as ticks, the free voice couldn't load in this browser (a blocked network or an old browser); everything still works with the ticks. Files you add stay in this browser.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {PLAYGROUNDS.map((p) => (
          <button key={p.id} type="button" onClick={() => { setPick(p.id); setServer({}); }} aria-pressed={pick === p.id}
            style={{ backgroundColor: pick === p.id ? "rgba(255,90,38,0.12)" : COLORS.bg, borderColor: pick === p.id ? "#FF5A26" : COLORS.border }} className="rounded-2xl border p-4 text-left flex flex-col gap-1">
            <span style={{ color: COLORS.textPrimary }} className="text-sm font-bold">{p.name}</span>
            <span style={{ color: COLORS.textMuted }} className="text-xs">{p.note}</span>
          </button>
        ))}
      </div>
      {demo && (
        <div className="flex flex-col gap-2" key={pick}>
          <p style={{ color: COLORS.textPrimary }} className="text-base font-bold">{demo.title}</p>
          <VoiceoverPanel result={demo.result} transcript={demo.transcript} packageId={`playground-${pick}`} serverPkg={server}
            aiConfig={{ elevenKey: PLAYGROUND_KEY, elevenVoiceId: PLAYGROUND_KEY, elevenVoiceName: "Test voice (free)", elevenModel: "eleven_v4" }} aiConfigReady
            isSupervisor onUpdatePackage={update} onUploadAudio={async () => null} title={demo.result.videos[0].titleDescriptive}
            clipAnalysis={demo.format === "clipAnalysis"} format={demo.format === "clipAnalysis" ? "" : demo.format} />
        </div>
      )}
    </div>
  );
}
