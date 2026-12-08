import { ChevronLeft, MessageCircle, Moon, Music2, Sun, Users } from "lucide-react";
import { useState } from "react";
import { useApp } from "../store";
import { Logo } from "../ui";

const MAX_NAME = 32;

export function AppearancePicker() {
  const { theme, setTheme } = useApp();
  return (
    <div className="segmented" role="radiogroup" aria-label="Appearance">
      <button className={theme === "light" ? "on" : ""} onClick={() => setTheme("light")} role="radio" aria-checked={theme === "light"}>
        <Sun size={15} /> Light
      </button>
      <button className={theme === "dark" ? "on" : ""} onClick={() => setTheme("dark")} role="radio" aria-checked={theme === "dark"}>
        <Moon size={15} /> Dark
      </button>
    </div>
  );
}

export function Welcome() {
  const { setOnboarding } = useApp();
  const features = [
    { icon: <Music2 size={20} />, title: "Music and YouTube rooms", text: "Listen or watch in sync, and switch modes anytime." },
    { icon: <Users size={20} />, title: "Join with a 6-character code", text: "No account needed, just a name." },
    { icon: <MessageCircle size={20} />, title: "Chat and a shared queue", text: "Talk while it plays and line up what's next." },
  ];
  return (
    <div className="screen" style={{ padding: "8px 20px 28px" }}>
      <div className="caption subtle" style={{ textAlign: "right" }}>1 of 2</div>
      <div style={{ marginTop: 28 }}>
        <Logo size={22} />
      </div>
      <div className="h1" style={{ marginTop: 22 }}>Listen and watch together, in sync.</div>
      <div className="body muted" style={{ marginTop: 10, lineHeight: 1.45 }}>
        Play any song or YouTube video, share the room code, and everyone hears the same moment.
      </div>
      <div style={{ marginTop: 28, display: "grid", gap: 18 }}>
        {features.map((f) => (
          <div key={f.title} className="row" style={{ alignItems: "flex-start" }}>
            <span className="accent" style={{ marginTop: 1 }}>{f.icon}</span>
            <div>
              <div className="body" style={{ fontWeight: 600 }}>{f.title}</div>
              <div className="small muted">{f.text}</div>
            </div>
          </div>
        ))}
      </div>
      <div style={{ height: 1, background: "var(--line)", margin: "26px 0" }} />
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="body" style={{ fontWeight: 600 }}>Appearance</span>
        <div style={{ width: 190 }}>
          <AppearancePicker />
        </div>
      </div>
      <div style={{ flex: 1 }} />
      <button className="btn-primary" onClick={() => setOnboarding("name")}>Get Started</button>
    </div>
  );
}

export function NameStep() {
  const { name, setName, setOnboarding } = useApp();
  const [draft, setDraft] = useState(name);
  const clean = draft.replace(/\s+/g, " ").trim();
  return (
    <div className="screen" style={{ padding: "8px 20px 28px" }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <button className="icon-btn" aria-label="Back" onClick={() => setOnboarding("welcome")} style={{ marginLeft: -12 }}>
          <ChevronLeft size={24} />
        </button>
        <span className="caption subtle">2 of 2</span>
      </div>
      <div className="h1" style={{ marginTop: 18 }}>What should friends call you?</div>
      <div className="body muted" style={{ marginTop: 10 }}>
        Shown next to your messages in rooms. You can change it later in Settings.
      </div>
      <div className="field" style={{ marginTop: 24 }}>
        <input
          autoFocus
          value={draft}
          maxLength={MAX_NAME}
          placeholder="Your name"
          aria-label="Display name"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && clean) {
              setName(clean);
              setOnboarding("done");
            }
          }}
        />
      </div>
      <div className="caption subtle" style={{ textAlign: "right", marginTop: 6 }}>
        {draft.length}/{MAX_NAME}
      </div>
      <div style={{ flex: 1 }} />
      <button
        className="btn-primary"
        disabled={!clean}
        onClick={() => {
          setName(clean);
          setOnboarding("done");
        }}
      >
        Start Listening
      </button>
    </div>
  );
}
