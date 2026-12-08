import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  GripVertical,
  ListMusic,
  LogOut,
  Maximize2,
  MessageCircle,
  Minimize2,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Plus,
  Search,
  SendHorizontal,
  Share2,
  SkipBack,
  SkipForward,
  Smile,
  Tv,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SONGS, VIDEOS, formatDuration, normalize, type Media } from "../data";
import { useApp, type Message, type Room } from "../store";
import { Cover, metaLine } from "../ui";

/* ---------- Header ---------- */

function CodeChip({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="code-chip"
      aria-label={`Copy room code ${code}`}
      onClick={() => {
        navigator.clipboard?.writeText(code).catch(() => undefined);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2500);
      }}
    >
      {copied ? <Check size={13} className="accent" /> : <Copy size={13} />}
      {copied ? "Copied!" : code}
    </button>
  );
}

function SyncStatus({ room }: { room: Room }) {
  const { online } = useApp();
  const n = room.listeners.length;
  return (
    <div className="caption row" style={{ gap: 5, color: online ? "var(--fg-muted)" : "var(--warning)" }}>
      <span style={{ width: 6, height: 6, borderRadius: 3, background: online ? "var(--success)" : "var(--warning)" }} />
      {online ? `Synced · ${n} listener${n > 1 ? "s" : ""}` : "Reconnecting…"}
    </div>
  );
}

function RoomHeader({ room, onShare }: { room: Room; onShare: () => void }) {
  const { leaveRoom, switchMode, setLandscape } = useApp();
  const [menu, setMenu] = useState(false);
  return (
    <div className="row" style={{ padding: "2px 8px 8px 4px", gap: 4, position: "relative" }}>
      <button className="icon-btn" aria-label="Leave room" onClick={leaveRoom}>
        <ArrowLeft size={22} />
      </button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="h3">{room.mode === "MUSIC" ? "Music Room" : "Watch Party"}</div>
        <SyncStatus room={room} />
      </div>
      <CodeChip code={room.code} />
      <button className="icon-btn" aria-label="Room menu" onClick={() => setMenu((m) => !m)}>
        <MoreHorizontal size={20} />
      </button>
      {menu && (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 39 }} onClick={() => setMenu(false)} />
          <div className="menu" role="menu">
            <button role="menuitem" onClick={() => { setMenu(false); onShare(); }}>
              <Share2 size={17} /> Share Code
            </button>
            <button role="menuitem" onClick={() => { setMenu(false); switchMode(); }}>
              {room.mode === "MUSIC" ? <Tv size={17} /> : <Music2 size={17} />}
              {room.mode === "MUSIC" ? "YouTube Mode" : "Music Mode"}
            </button>
            {room.mode === "YOUTUBE" && room.current && (
              <button role="menuitem" onClick={() => { setMenu(false); setLandscape(true); }}>
                <Maximize2 size={17} /> Enter Landscape
              </button>
            )}
            <button role="menuitem" className="danger" onClick={leaveRoom}>
              <LogOut size={17} /> Leave Room
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- Player ---------- */

function SeekBar({ room }: { room: Room }) {
  const { seek } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const duration = room.current?.durationMs ?? 1;
  const pct = Math.min(100, (room.positionMs / duration) * 100);
  return (
    <div
      ref={ref}
      className="seek"
      role="slider"
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration / 1000)}
      aria-valuenow={Math.round(room.positionMs / 1000)}
      onClick={(e) => {
        const box = ref.current!.getBoundingClientRect();
        seek(((e.clientX - box.left) / box.width) * duration);
      }}
    >
      <div className="track">
        <div className="fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="knob" style={{ left: `${pct}%` }} />
    </div>
  );
}

function Controls({ room, size = 52 }: { room: Room; size?: number }) {
  const { togglePlay, next, prev } = useApp();
  return (
    <div className="row" style={{ justifyContent: "center", gap: 28 }}>
      <button className="icon-btn" aria-label="Previous" onClick={prev}>
        <SkipBack size={22} fill="currentColor" />
      </button>
      <button className="play-btn" style={{ width: size, height: size }} aria-label={room.playing ? "Pause" : "Play"} onClick={togglePlay}>
        {room.playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
      </button>
      <button className="icon-btn" aria-label="Next" onClick={next} disabled={room.queue.length === 0} style={{ opacity: room.queue.length ? 1 : 0.35 }}>
        <SkipForward size={22} fill="currentColor" />
      </button>
    </div>
  );
}

function MusicStage({ room }: { room: Room }) {
  const m = room.current!;
  return (
    <div className="card" style={{ margin: "0 12px", padding: 14 }}>
      <div className="row">
        <Cover media={m} size={56} radius={10} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="body clamp2" style={{ fontWeight: 600 }}>
            {m.title} — {m.artist}
          </div>
          <div className="caption subtle row" style={{ gap: 6 }}>
            {room.playing && <span className="eq"><i /><i /><i /></span>}
            {formatDuration(room.positionMs)} / {formatDuration(m.durationMs)}
          </div>
        </div>
      </div>
      <div style={{ marginTop: 10 }}>
        <SeekBar room={room} />
      </div>
      <div style={{ marginTop: 6 }}>
        <Controls room={room} />
      </div>
    </div>
  );
}

function VideoFrame({ room, fill = false }: { room: Room; fill?: boolean }) {
  const { togglePlay } = useApp();
  const m = room.current!;
  const pct = Math.min(100, (room.positionMs / m.durationMs) * 100);
  return (
    <div
      onClick={togglePlay}
      style={{ position: "relative", cursor: "pointer", width: "100%", height: fill ? "100%" : undefined, aspectRatio: fill ? undefined : "16 / 9", background: "#000" }}
    >
      <Cover media={m} ratio={fill ? "auto" : "16 / 9"} radius={0} glyph={false} style={{ height: "100%", filter: room.playing ? "none" : "brightness(0.6)" }} />
      <div style={{ position: "absolute", left: 12, top: 10, right: 12, color: "#fff", fontSize: 13, fontWeight: 600, textShadow: "0 1px 4px rgba(0,0,0,.6)" }} className="clamp1">
        {m.title}
      </div>
      {!room.playing && (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <span style={{ width: 64, height: 44, borderRadius: 12, background: "rgba(255,0,0,.9)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
            <Play size={22} fill="#fff" color="#fff" />
          </span>
        </div>
      )}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, background: "rgba(255,255,255,.25)" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: "#f00" }} />
      </div>
      <div style={{ position: "absolute", right: 8, bottom: 8, color: "#fff", fontSize: 11, background: "rgba(0,0,0,.6)", padding: "1px 6px", borderRadius: 4 }}>
        {formatDuration(room.positionMs)} / {formatDuration(m.durationMs)}
      </div>
    </div>
  );
}

function VideoStage({ room }: { room: Room }) {
  const { next, prev, setLandscape } = useApp();
  return (
    <div>
      <VideoFrame room={room} />
      <div className="row" style={{ padding: "6px 8px 6px 14px", gap: 4 }}>
        <span className="small clamp1" style={{ flex: 1, fontWeight: 600 }}>{room.current!.title}</span>
        <button className="icon-btn" aria-label="Previous" onClick={prev}><SkipBack size={18} fill="currentColor" /></button>
        <button className="icon-btn" aria-label="Next" onClick={next} style={{ opacity: room.queue.length ? 1 : 0.35 }}><SkipForward size={18} fill="currentColor" /></button>
        <button className="icon-btn" aria-label="Enter landscape" onClick={() => setLandscape(true)}><Maximize2 size={18} /></button>
      </div>
    </div>
  );
}

function EmptyStage({ room, onAdd }: { room: Room; onAdd: () => void }) {
  return (
    <div className="card" style={{ margin: "0 12px", padding: "22px 16px", textAlign: "center" }}>
      <div className="h3">Nothing playing</div>
      <div className="small muted" style={{ marginTop: 4 }}>
        {room.mode === "MUSIC" ? "Add a song to start listening together." : "Add a video to start the watch party."}
      </div>
      <button className="btn-secondary row" style={{ margin: "14px auto 0", display: "inline-flex", gap: 6 }} onClick={onAdd}>
        <Plus size={16} /> {room.mode === "MUSIC" ? "Add Song" : "Add Video"}
      </button>
    </div>
  );
}

function UpNextRow({ room, onOpen, onAdd }: { room: Room; onOpen: () => void; onAdd: () => void }) {
  const head = room.queue[0];
  return (
    <div className="row" style={{ padding: "6px 12px 6px 16px", borderBottom: "1px solid var(--line)" }}>
      <button className="row" style={{ flex: 1, minWidth: 0, gap: 8, height: 40 }} onClick={onOpen}>
        <ListMusic size={16} className="subtle" />
        <span className="caption subtle">Up next</span>
        <span className="caption clamp1" style={{ color: head ? "var(--fg-soft)" : "var(--fg-subtle)", flex: 1, textAlign: "left" }}>
          {head ? head.title : "Nothing queued"}
        </span>
        {room.queue.length > 1 && <span className="caption subtle">+{room.queue.length - 1}</span>}
        {head && <ChevronRight size={14} className="subtle" />}
      </button>
      <button className="caption accent row" style={{ gap: 4, fontWeight: 600, height: 40, paddingLeft: 10 }} onClick={onAdd}>
        <Plus size={14} /> {room.mode === "MUSIC" ? "Add song" : "Add video"}
      </button>
    </div>
  );
}

/* ---------- Chat ---------- */

function ChatList({ room, compact = false }: { room: Room; compact?: boolean }) {
  const { retryMessage } = useApp();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [room.messages.length]);

  if (room.messages.length === 0) {
    return (
      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", paddingTop: compact ? 24 : 40 }}>
        <div className="body" style={{ fontWeight: 600 }}>Say hi to the room</div>
        <div className="caption subtle" style={{ marginTop: 4 }}>Send a message, or tap 🔥 to react.</div>
      </div>
    );
  }
  return (
    <div className="scroll" style={{ padding: "12px 12px 4px" }}>
      {room.messages.map((m: Message, i) => {
        if (m.system) {
          return (
            <div key={m.id} className="caption subtle" style={{ textAlign: "center", margin: "10px 0" }}>
              {m.text}
            </div>
          );
        }
        const prevMsg = room.messages[i - 1];
        const showName = !m.mine && (!prevMsg || prevMsg.sender !== m.sender || prevMsg.system);
        const showMineTime = m.mine && (!prevMsg || !prevMsg.mine);
        return (
          <div key={m.id} style={{ display: "flex", flexDirection: "column", alignItems: m.mine ? "flex-end" : "flex-start", marginTop: 4 }}>
            {showName && <div className="caption subtle" style={{ margin: "8px 0 2px 4px" }}>{m.sender} · {m.time}</div>}
            {showMineTime && <div className="caption subtle" style={{ margin: "8px 4px 2px 0" }}>You {m.time}</div>}
            {m.reaction ? (
              <span className="reaction" style={{ opacity: m.status === "sent" ? 1 : 0.5 }}>🔥</span>
            ) : (
              <div className={`bubble ${m.mine ? "mine" : "theirs"} ${m.status === "failed" ? "failed" : ""} ${m.status === "pending" ? "pending" : ""}`}>
                {m.text}
              </div>
            )}
            {m.mine && m.status === "pending" && <div className="caption subtle" style={{ marginTop: 2 }}>Queued offline</div>}
            {m.mine && m.status === "failed" && (
              <button className="caption row" style={{ color: "var(--danger)", gap: 4, marginTop: 4 }} onClick={() => retryMessage(m.id)}>
                <span style={{ width: 6, height: 6, borderRadius: 3, background: "var(--primary)" }} /> Failed · Tap to retry
              </button>
            )}
          </div>
        );
      })}
      <div ref={end} />
    </div>
  );
}

function Composer() {
  const { sendMessage, sendReaction } = useApp();
  const [text, setText] = useState("");
  const send = () => {
    const clean = text.trim();
    if (!clean) return;
    sendMessage(clean);
    setText("");
  };
  return (
    <div style={{ padding: "8px 12px 14px" }}>
      <div className="field" style={{ borderRadius: 24, paddingRight: 6 }}>
        <Smile size={18} className="subtle" />
        <input
          value={text}
          maxLength={500}
          placeholder="Message the room…"
          aria-label="Message"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
        />
        {text.trim() ? (
          <button className="play-btn" style={{ width: 36, height: 36 }} aria-label="Send" onClick={send}>
            <SendHorizontal size={17} />
          </button>
        ) : (
          <button aria-label="React with fire" onClick={sendReaction} style={{ fontSize: 20, width: 36, height: 36 }}>
            🔥
          </button>
        )}
      </div>
    </div>
  );
}

/* ---------- Queue drawer ---------- */

function QueueDrawer({ room, initialTab, onClose }: { room: Room; initialTab: "queue" | "add"; onClose: () => void }) {
  const { addToQueue, reorderQueue, showToast, name } = useApp();
  const [tab, setTab] = useState(initialTab);
  const [query, setQuery] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  // Drag to reorder with pointer events (mouse and touch): the handle tracks the pointer and
  // the row under it shows where the item will land.
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const dragStart = useRef({ y: 0, rowH: 1 });
  const music = room.mode === "MUSIC";
  const pool = music ? SONGS : VIDEOS;
  const q = normalize(query);
  const results = q ? pool.filter((m) => normalize(`${m.title} ${m.artist}`).includes(q)) : pool;

  const add = (m: Media) => {
    const startsNow = !room.current;
    addToQueue(m);
    setAdded((a) => [...a, m.id]);
    showToast(startsNow ? "Now playing" : "Added to Up Next");
  };

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" style={{ top: 70 }} role="dialog" aria-label="Queue">
        <div className="grabber" />
        <div className="row" style={{ padding: "4px 12px 0 16px", justifyContent: "space-between" }}>
          <div>
            <div className="h3">{tab === "queue" ? "Up Next" : music ? "Add songs" : "Add videos"}</div>
            <div className="caption subtle">
              {tab === "queue"
                ? `${room.queue.length} ${music ? "song" : "video"}${room.queue.length === 1 ? "" : "s"} · Drag to reorder`
                : `${music ? "Songs" : "Videos"} you add play next for everyone.`}
            </div>
          </div>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <div className="segmented" style={{ margin: "12px 16px" }}>
          <button className={tab === "queue" ? "on" : ""} onClick={() => setTab("queue")}>Up Next ({room.queue.length})</button>
          <button className={tab === "add" ? "on" : ""} onClick={() => setTab("add")}>{music ? "Add Song" : "Add Video"}</button>
        </div>

        {tab === "queue" ? (
          <div className="scroll" style={{ paddingBottom: 16 }}>
            {room.queue.length === 0 ? (
              <div style={{ textAlign: "center", padding: "36px 24px" }}>
                <div className="body" style={{ fontWeight: 600 }}>Nothing queued yet</div>
                <div className="small muted" style={{ marginTop: 4 }}>Add something and it plays after the current one.</div>
                <button className="btn-secondary" style={{ marginTop: 14 }} onClick={() => setTab("add")}>
                  {music ? "Add a song" : "Add a video"}
                </button>
              </div>
            ) : (
              room.queue.map((m, i) => (
                <div
                  key={`${m.id}-${i}`}
                  className={`row queue-row ${drag?.from === i ? "dragging" : ""} ${drag && drag.to === i && drag.from !== i ? "over" : ""}`}
                >
                  <Cover media={m} size={music ? 48 : 80} ratio={music ? "1 / 1" : "16 / 9"} radius={8} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="body clamp2" style={{ fontWeight: 600 }}>{m.title}</div>
                    <div className="caption subtle">Added by {name ? "you" : "a listener"} · {formatDuration(m.durationMs)}</div>
                  </div>
                  <span
                    style={{ cursor: "grab", padding: 8, touchAction: "none" }}
                    className="subtle"
                    aria-label="Drag to reorder"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      const row = e.currentTarget.parentElement!.getBoundingClientRect();
                      dragStart.current = { y: e.clientY, rowH: row.height };
                      setDrag({ from: i, to: i });
                    }}
                    onPointerMove={(e) => {
                      if (!drag) return;
                      const steps = Math.round((e.clientY - dragStart.current.y) / dragStart.current.rowH);
                      const to = Math.min(room.queue.length - 1, Math.max(0, drag.from + steps));
                      if (to !== drag.to) setDrag({ from: drag.from, to });
                    }}
                    onPointerUp={() => {
                      if (drag) reorderQueue(drag.from, drag.to);
                      setDrag(null);
                    }}
                    onPointerCancel={() => setDrag(null)}
                  >
                    <GripVertical size={18} />
                  </span>
                </div>
              ))
            )}
          </div>
        ) : (
          <>
            <div style={{ padding: "0 16px 8px" }}>
              <div className="field">
                <Search size={17} className="subtle" />
                <input value={query} placeholder={music ? "Search songs" : "Search YouTube"} aria-label="Search" onChange={(e) => setQuery(e.target.value)} />
              </div>
            </div>
            <div className="caption subtle" style={{ padding: "4px 16px" }}>{q ? "Results" : music ? "Trending songs" : "Trending on YouTube"}</div>
            <div className="scroll" style={{ paddingBottom: 16 }}>
              {results.map((m) => {
                const done = added.includes(m.id);
                return (
                  <div key={m.id} className="row" style={{ padding: "8px 12px 8px 16px" }}>
                    <Cover media={m} size={music ? 48 : 80} ratio={music ? "1 / 1" : "16 / 9"} radius={8} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="body clamp2" style={{ fontWeight: 600 }}>{m.title}</div>
                      <div className="caption subtle">{metaLine(m)}</div>
                    </div>
                    <button
                      className="icon-btn"
                      aria-label={done ? "Added" : `Add ${m.title}`}
                      onClick={() => !done && add(m)}
                      style={{ background: "var(--surface-2)", width: 36, height: 36, color: done ? "var(--success)" : "var(--fg)" }}
                    >
                      {done ? <Check size={17} /> : <Plus size={17} />}
                    </button>
                  </div>
                );
              })}
              {results.length === 0 && <div className="small muted" style={{ padding: 24, textAlign: "center" }}>No matches for “{query}”.</div>}
            </div>
          </>
        )}
      </div>
    </>
  );
}

/* ---------- Share sheet ---------- */

function ShareSheet({ code, onClose }: { code: string; onClose: () => void }) {
  const { showToast } = useApp();
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" style={{ padding: "0 20px 28px" }} role="dialog" aria-label="Share room code">
        <div className="grabber" />
        <div className="h3" style={{ marginTop: 10 }}>Invite friends</div>
        <div className="small muted" style={{ marginTop: 4 }}>
          They open ChillTogether, enter this code on the Feed, and join at the same moment.
        </div>
        <div style={{ margin: "18px 0", padding: "18px 0", borderRadius: 14, background: "var(--surface-2)", textAlign: "center", fontSize: 32, fontWeight: 800, letterSpacing: 8 }}>
          {code}
        </div>
        <button
          className="btn-primary"
          onClick={() => {
            navigator.clipboard?.writeText(`Join my ChillTogether room: ${code}`).catch(() => undefined);
            showToast("Invite copied");
            onClose();
          }}
        >
          Copy invite
        </button>
      </div>
    </>
  );
}

/* ---------- Screens ---------- */

function LandscapeRoom({ room }: { room: Room }) {
  const { setLandscape } = useApp();
  const [chat, setChat] = useState(false);
  return (
    <div className="screen" style={{ flexDirection: "row", background: "#000" }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <VideoFrame room={room} fill />
      </div>
      {chat && (
        <div style={{ width: 300, display: "flex", flexDirection: "column", background: "var(--background)", borderLeft: "1px solid var(--line)" }}>
          <div className="row" style={{ padding: "8px 8px 0 14px", justifyContent: "space-between" }}>
            <span className="body" style={{ fontWeight: 600 }}>Chat</span>
            <button className="icon-btn" aria-label="Close chat" onClick={() => setChat(false)}><X size={18} /></button>
          </div>
          <ChatList room={room} compact />
          <Composer />
        </div>
      )}
      <div style={{ width: 60, display: "flex", flexDirection: "column", alignItems: "center", gap: 10, paddingTop: 16, background: "var(--surface)" }}>
        <button className="icon-btn" aria-label="Chat" onClick={() => setChat((c) => !c)} style={{ color: chat ? "var(--accent)" : undefined }}>
          <MessageCircle size={20} />
        </button>
        <button className="icon-btn" aria-label="Exit landscape" onClick={() => setLandscape(false)}>
          <Minimize2 size={20} />
        </button>
      </div>
    </div>
  );
}

export function RoomScreen() {
  const { room, landscape } = useApp();
  const [drawer, setDrawer] = useState<null | "queue" | "add">(null);
  const [share, setShare] = useState(false);
  if (!room) return null;
  if (landscape && room.mode === "YOUTUBE" && room.current) return <LandscapeRoom room={room} />;

  return (
    <div className="screen">
      <RoomHeader room={room} onShare={() => setShare(true)} />
      {room.current ? (room.mode === "MUSIC" ? <MusicStage room={room} /> : <VideoStage room={room} />) : <EmptyStage room={room} onAdd={() => setDrawer("add")} />}
      <div style={{ marginTop: room.mode === "MUSIC" || !room.current ? 8 : 0 }}>
        <UpNextRow room={room} onOpen={() => setDrawer("queue")} onAdd={() => setDrawer("add")} />
      </div>
      <ChatList room={room} />
      <Composer />
      {drawer && <QueueDrawer room={room} initialTab={drawer} onClose={() => setDrawer(null)} />}
      {share && <ShareSheet code={room.code} onClose={() => setShare(false)} />}
    </div>
  );
}
