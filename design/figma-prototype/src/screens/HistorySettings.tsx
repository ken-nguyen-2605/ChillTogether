import { History as HistoryIcon, MoreHorizontal } from "lucide-react";
import { useState } from "react";
import { useApp } from "../store";
import { Cover, EmptyState, metaLine } from "../ui";
import { AppearancePicker } from "./Onboarding";

export function HistoryScreen() {
  const { history, clearHistory, startRoom, setTab } = useApp();
  return (
    <div className="screen">
      <div style={{ padding: "4px 16px 12px" }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="h1">History</span>
          {history.length > 0 && (
            <button className="small accent" style={{ fontWeight: 600, height: 44, padding: "0 4px" }} onClick={clearHistory}>
              Clear
            </button>
          )}
        </div>
        <div className="small muted" style={{ marginTop: 4 }}>
          Your 10 most recently played songs and watch parties.
        </div>
      </div>
      <div className="scroll">
        {history.length === 0 ? (
          <EmptyState
            icon={<HistoryIcon size={24} />}
            title="No history yet"
            text="Songs and videos you play will show up here."
            action={<button className="btn-secondary" onClick={() => setTab("feed")}>Browse the Feed</button>}
          />
        ) : (
          history.map((m) => (
            <button key={m.id} className="pressable row" onClick={() => startRoom(m)} style={{ padding: "8px 16px" }}>
              <Cover media={m} size={48} radius={8} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="body clamp1" style={{ fontWeight: 600 }}>
                  {m.title}
                  {m.type === "SONG" && ` — ${m.artist}`}
                </div>
                <div className="caption subtle">{metaLine(m)}</div>
              </div>
              <MoreHorizontal size={18} className="subtle" />
            </button>
          ))
        )}
      </div>
    </div>
  );
}

export function SettingsScreen() {
  const { name, setName, showToast } = useApp();
  const [draft, setDraft] = useState(name);
  const clean = draft.replace(/\s+/g, " ").trim();
  const changed = clean !== name && clean.length > 0;
  return (
    <div className="screen">
      <div style={{ padding: "4px 16px 12px" }}>
        <div className="h1">Settings</div>
        <div className="small muted" style={{ marginTop: 4 }}>Manage your display name and appearance.</div>
      </div>
      <div className="scroll" style={{ padding: "0 16px" }}>
        <div className="small muted" style={{ fontWeight: 600, margin: "12px 0 8px" }}>Display name</div>
        <div className="row" style={{ gap: 8 }}>
          <div className="field" style={{ flex: 1 }}>
            <input value={draft} maxLength={32} aria-label="Display name" onChange={(e) => setDraft(e.target.value)} />
          </div>
          <button
            disabled={!changed}
            onClick={() => {
              setName(clean);
              setDraft(clean);
              showToast("Display name updated");
            }}
            style={{
              height: 48,
              padding: "0 16px",
              borderRadius: 12,
              background: "var(--primary)",
              color: "var(--primary-fg)",
              fontWeight: 700,
              opacity: changed ? 1 : 0.4,
            }}
          >
            Save
          </button>
        </div>
        <div className="caption subtle" style={{ marginTop: 6 }}>Shown next to your messages in room chat.</div>

        <div className="small muted" style={{ fontWeight: 600, margin: "26px 0 8px" }}>Appearance</div>
        <div className="card row" style={{ justifyContent: "space-between", padding: "10px 10px 10px 14px" }}>
          <span className="body">Theme</span>
          <div style={{ width: 190 }}>
            <AppearancePicker />
          </div>
        </div>
        <div className="caption subtle" style={{ marginTop: 6 }}>Applies to every screen right away.</div>

        <div className="small muted" style={{ fontWeight: 600, margin: "26px 0 8px" }}>About</div>
        <div className="card" style={{ padding: "12px 14px" }}>
          <div className="body">ChillTogether</div>
          <div className="caption subtle">Interactive prototype · demo data only</div>
        </div>
      </div>
    </div>
  );
}
