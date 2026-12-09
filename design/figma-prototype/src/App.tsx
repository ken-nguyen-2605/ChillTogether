import { Home, History, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { SEED_ROOM_CODE } from "./data";
import { useApp } from "./store";
import { Feed } from "./screens/Feed";
import { HistoryScreen, SettingsScreen } from "./screens/HistorySettings";
import { NameStep, Welcome } from "./screens/Onboarding";
import { RoomScreen } from "./screens/Room";
import { SearchScreen } from "./screens/Search";
import { StatusBar } from "./ui";

function TabBar() {
  const { tab, setTab } = useApp();
  const tabs = [
    { id: "feed" as const, label: "Feed", icon: <Home size={22} /> },
    { id: "history" as const, label: "History", icon: <History size={22} /> },
    { id: "settings" as const, label: "Settings", icon: <Settings size={22} /> },
  ];
  return (
    <nav className="tabbar" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
          {t.icon}
          {t.label}
        </button>
      ))}
    </nav>
  );
}

function Phone() {
  const { theme, onboarding, route, tab, toast, landscape } = useApp();
  let content;
  if (onboarding === "welcome") content = <Welcome />;
  else if (onboarding === "name") content = <NameStep />;
  else if (route === "room") content = <RoomScreen />;
  else if (route === "search") content = <SearchScreen />;
  else {
    content = (
      <>
        {tab === "feed" && <Feed />}
        {tab === "history" && <HistoryScreen />}
        {tab === "settings" && <SettingsScreen />}
        <TabBar />
      </>
    );
  }
  return (
    <div className={`phone theme-${theme} ${landscape && route === "room" ? "landscape" : ""}`}>
      <StatusBar />
      {content}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function DemoPanel() {
  const { online, setOnline, failNext, setFailNext, friendJoins, room, resetDemo } = useApp();
  return (
    <aside className="panel">
      <h2>ChillTogether prototype</h2>
      <div style={{ color: "#a1a1aa" }}>Interactive demo with seed data. No real server or media.</div>
      <ol>
        <li>Pick a theme, tap <b>Get Started</b>, enter a name.</li>
        <li>On the Feed, tap a song: a Music room opens with a new code.</li>
        <li>Wait a few seconds: a friend joins and chats.</li>
        <li>Chat, react with 🔥, open <b>Up next</b> to add and drag to reorder.</li>
        <li>⋯ menu: switch to YouTube mode, add a video, enter landscape.</li>
        <li>Leave, then join the seeded room with code <code>{SEED_ROOM_CODE}</code>.</li>
        <li>Try Search, History, and Settings.</li>
      </ol>
      <div className="controls">
        <button className={online ? "" : "on"} onClick={() => setOnline(!online)}>
          Network: {online ? "Online" : "Offline"} (tap to toggle)
        </button>
        <button onClick={friendJoins} disabled={!room} style={{ opacity: room ? 1 : 0.4 }}>
          A friend joins the room
        </button>
        <button className={failNext ? "on" : ""} onClick={() => setFailNext(!failNext)}>
          {failNext ? "Next message will fail" : "Make the next message fail"}
        </button>
        <button onClick={resetDemo}>Reset demo</button>
      </div>
    </aside>
  );
}

/** Scales the phone down so the whole device fits in small preview windows. */
function useFitScale(landscape: boolean): number {
  const measure = () => {
    const w = landscape ? 864 : 410;
    const h = landscape ? 410 : 864;
    return Math.min(1, (window.innerHeight - 32) / h, (window.innerWidth - 32) / w);
  };
  const [scale, setScale] = useState(measure);
  useEffect(() => {
    const onResize = () => setScale(measure());
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [landscape]);
  return scale;
}

export function App() {
  const { landscape, route } = useApp();
  const scale = useFitScale(landscape && route === "room");
  return (
    <div className="page">
      <div style={{ zoom: scale }}>
        <Phone />
      </div>
      <DemoPanel />
    </div>
  );
}
