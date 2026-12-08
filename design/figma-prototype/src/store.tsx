import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  FRIEND_LINES,
  FRIENDS,
  SEED_ROOM_CODE,
  SONGS,
  newRoomCode,
  type Media,
} from "./data";

// All app state lives here and stands in for the server: rooms, playback, queue, and chat.

export type Theme = "dark" | "light";
export type Onboarding = "welcome" | "name" | "done";
export type Tab = "feed" | "history" | "settings";
export type Route = "tabs" | "search" | "room";
export type RoomMode = "MUSIC" | "YOUTUBE";

export interface Message {
  id: string;
  sender: string;
  text: string;
  mine: boolean;
  status: "sent" | "pending" | "failed";
  time: string;
  system?: boolean;
  reaction?: boolean;
}

export interface Room {
  code: string;
  mode: RoomMode;
  current: Media | null;
  queue: Media[];
  past: Media[];
  positionMs: number;
  playing: boolean;
  listeners: string[];
  messages: Message[];
}

let idCounter = 0;
const nextId = () => `m${(idCounter += 1)}`;
const clock = () =>
  new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

const systemMsg = (text: string): Message => ({
  id: nextId(),
  sender: "",
  text,
  mine: false,
  status: "sent",
  time: clock(),
  system: true,
});

const friendMsg = (sender: string, text: string): Message => ({
  id: nextId(),
  sender,
  text,
  mine: false,
  status: "sent",
  time: clock(),
});

interface AppState {
  theme: Theme;
  setTheme: (t: Theme) => void;
  onboarding: Onboarding;
  setOnboarding: (o: Onboarding) => void;
  name: string;
  setName: (n: string) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  route: Route;
  setRoute: (r: Route) => void;
  room: Room | null;
  history: Media[];
  clearHistory: () => void;
  recentSearches: string[];
  addRecentSearch: (q: string) => void;
  removeRecentSearch: (q: string) => void;
  online: boolean;
  setOnline: (o: boolean) => void;
  failNext: boolean;
  setFailNext: (f: boolean) => void;
  landscape: boolean;
  setLandscape: (l: boolean) => void;
  toast: string | null;
  showToast: (t: string) => void;
  startRoom: (media: Media) => void;
  joinByCode: (code: string) => string | null;
  leaveRoom: () => void;
  togglePlay: () => void;
  seek: (ms: number) => void;
  next: () => void;
  prev: () => void;
  addToQueue: (media: Media) => void;
  reorderQueue: (from: number, to: number) => void;
  switchMode: () => void;
  sendMessage: (text: string) => void;
  sendReaction: () => void;
  retryMessage: (id: string) => void;
  friendJoins: () => void;
  resetDemo: () => void;
}

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>("dark");
  const [onboarding, setOnboarding] = useState<Onboarding>("welcome");
  const [name, setName] = useState("");
  const [tab, setTab] = useState<Tab>("feed");
  const [route, setRoute] = useState<Route>("tabs");
  const [room, setRoom] = useState<Room | null>(null);
  const [history, setHistory] = useState<Media[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>(["lofi", "city pop"]);
  const [online, setOnlineState] = useState(true);
  const [failNext, setFailNext] = useState(false);
  const [landscape, setLandscape] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const timers = useRef<number[]>([]);
  const toastTimer = useRef<number | undefined>(undefined);
  const roomCode = useRef<string | null>(null);
  const friendLine = useRef(0);
  const onlineRef = useRef(true);
  const roomRef = useRef<Room | null>(null);
  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);

  const clearTimers = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  }, []);

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2500);
  }, []);

  const pushHistory = useCallback((media: Media) => {
    setHistory((h) => [media, ...h.filter((m) => m.id !== media.id)].slice(0, 10));
  }, []);

  // A friend joins the current room, then says something.
  const friendJoins = useCallback(() => {
    const code = roomCode.current;
    const current = roomRef.current;
    if (!code || !current) return;
    const friend = FRIENDS.find((f) => !current.listeners.includes(f));
    if (!friend) return;
    const joinedMsg = systemMsg(`${friend} joined`);
    setRoom((r) =>
      r && !r.listeners.includes(friend)
        ? { ...r, listeners: [...r.listeners, friend], messages: [...r.messages, joinedMsg] }
        : r,
    );
    later(1800, () => {
      if (roomCode.current !== code) return;
      const reply = friendMsg(friend, FRIEND_LINES[friendLine.current++ % FRIEND_LINES.length]);
      setRoom((r) => (r ? { ...r, messages: [...r.messages, reply] } : r));
    });
  }, [later]);

  const enterRoom = useCallback(
    (r: Room) => {
      clearTimers();
      roomCode.current = r.code;
      setRoom(r);
      setLandscape(false);
      setRoute("room");
    },
    [clearTimers],
  );

  const startRoom = useCallback(
    (media: Media) => {
      const code = newRoomCode();
      enterRoom({
        code,
        mode: media.type === "SONG" ? "MUSIC" : "YOUTUBE",
        current: media,
        queue: [],
        past: [],
        positionMs: 0,
        playing: true,
        listeners: [name || "You"],
        messages: [],
      });
      pushHistory(media);
      // In the demo a friend joins with the code a few seconds later.
      later(5000, () => {
        if (roomCode.current === code) friendJoins();
      });
    },
    [enterRoom, friendJoins, later, name, pushHistory],
  );

  const joinByCode = useCallback(
    (raw: string): string | null => {
      const code = raw.trim().toUpperCase();
      if (code.length !== 6) return "Room codes are 6 characters.";
      if (!onlineRef.current) return "You're offline. Check your connection and try again.";
      if (code !== SEED_ROOM_CODE && code !== room?.code) return "Room not found or session ended.";
      const current = SONGS[1];
      enterRoom({
        code: SEED_ROOM_CODE,
        mode: "MUSIC",
        current,
        queue: [SONGS[2], SONGS[4]],
        past: [SONGS[0]],
        positionMs: 72000,
        playing: true,
        listeners: ["Linh", "Minh", name || "You"],
        messages: [
          friendMsg("Linh", "welcome!! 👋"),
          friendMsg("Minh", "queue is open, add something"),
          systemMsg(`${name || "You"} joined`),
        ],
      });
      pushHistory(current);
      return null;
    },
    [enterRoom, name, pushHistory, room?.code],
  );

  const leaveRoom = useCallback(() => {
    clearTimers();
    roomCode.current = null;
    setRoom(null);
    setLandscape(false);
    setRoute("tabs");
  }, [clearTimers]);

  // Playback clock.
  useEffect(() => {
    if (!room?.playing || !room.current) return undefined;
    const t = window.setInterval(() => {
      setRoom((r) => {
        if (!r || !r.playing || !r.current) return r;
        const pos = r.positionMs + 500;
        if (pos < r.current.durationMs) return { ...r, positionMs: pos };
        // Track ended: autoplay the next queued item, or stop.
        if (r.queue.length > 0) {
          const [head, ...rest] = r.queue;
          return { ...r, current: head, queue: rest, past: [...r.past, r.current], positionMs: 0 };
        }
        return { ...r, playing: false, positionMs: r.current.durationMs };
      });
    }, 500);
    return () => window.clearInterval(t);
  }, [room?.playing, room?.current]);

  const togglePlay = useCallback(() => {
    setRoom((r) => (r && r.current ? { ...r, playing: !r.playing } : r));
  }, []);

  const seek = useCallback((ms: number) => {
    setRoom((r) => (r && r.current ? { ...r, positionMs: Math.min(Math.max(0, ms), r.current.durationMs) } : r));
  }, []);

  const next = useCallback(() => {
    setRoom((r) => {
      if (!r || r.queue.length === 0) return r;
      const [head, ...rest] = r.queue;
      pushHistory(head);
      return {
        ...r,
        current: head,
        queue: rest,
        past: r.current ? [...r.past, r.current] : r.past,
        positionMs: 0,
        playing: true,
      };
    });
  }, [pushHistory]);

  const prev = useCallback(() => {
    setRoom((r) => {
      if (!r) return r;
      if (r.positionMs > 3000 || r.past.length === 0) return { ...r, positionMs: 0 };
      const before = r.past[r.past.length - 1];
      return {
        ...r,
        current: before,
        past: r.past.slice(0, -1),
        queue: r.current ? [r.current, ...r.queue] : r.queue,
        positionMs: 0,
        playing: true,
      };
    });
  }, []);

  const addToQueue = useCallback(
    (media: Media) => {
      setRoom((r) => {
        if (!r) return r;
        // In an empty room the first item starts playing at once.
        if (!r.current) {
          pushHistory(media);
          return { ...r, current: media, positionMs: 0, playing: true };
        }
        return { ...r, queue: [...r.queue, media] };
      });
    },
    [pushHistory],
  );

  const reorderQueue = useCallback((from: number, to: number) => {
    setRoom((r) => {
      if (!r || from === to) return r;
      const queue = [...r.queue];
      const [item] = queue.splice(from, 1);
      queue.splice(to, 0, item);
      return { ...r, queue };
    });
  }, []);

  const switchMode = useCallback(() => {
    setRoom((r) => {
      if (!r) return r;
      const mode: RoomMode = r.mode === "MUSIC" ? "YOUTUBE" : "MUSIC";
      // Switching keeps the room and chat but clears media and queue.
      return {
        ...r,
        mode,
        current: null,
        queue: [],
        past: [],
        positionMs: 0,
        playing: false,
        messages: [
          ...r.messages,
          systemMsg(mode === "YOUTUBE" ? "Switched to YouTube mode" : "Switched to Music mode"),
        ],
      };
    });
    setLandscape(false);
  }, []);

  const deliver = useCallback(
    (id: string) => {
      const code = roomCode.current;
      later(450, () => {
        if (roomCode.current !== code) return;
        setRoom((r) =>
          r ? { ...r, messages: r.messages.map((m) => (m.id === id ? { ...m, status: "sent" } : m)) } : r,
        );
      });
    },
    [later],
  );

  const friendReply = useCallback(() => {
    const code = roomCode.current;
    later(1800, () => {
      if (roomCode.current !== code || !onlineRef.current) return;
      const friend = roomRef.current?.listeners.find((l) => FRIENDS.includes(l));
      if (!friend) return;
      const reply = friendMsg(friend, FRIEND_LINES[friendLine.current++ % FRIEND_LINES.length]);
      setRoom((r) => (r ? { ...r, messages: [...r.messages, reply] } : r));
    });
  }, [later]);

  const post = useCallback(
    (text: string, reaction: boolean) => {
      const failing = failNext && !reaction;
      const msg: Message = {
        id: nextId(),
        sender: name || "You",
        text,
        mine: true,
        status: failing ? "failed" : "pending",
        time: clock(),
        reaction,
      };
      setRoom((r) => (r ? { ...r, messages: [...r.messages, msg] } : r));
      if (failing) {
        setFailNext(false);
        return;
      }
      if (onlineRef.current) {
        deliver(msg.id);
        if (!reaction) friendReply();
      }
    },
    [deliver, failNext, friendReply, name],
  );

  const sendMessage = useCallback((text: string) => post(text, false), [post]);
  const sendReaction = useCallback(() => post("🔥", true), [post]);

  const retryMessage = useCallback(
    (id: string) => {
      setRoom((r) =>
        r ? { ...r, messages: r.messages.map((m) => (m.id === id ? { ...m, status: "pending" } : m)) } : r,
      );
      if (onlineRef.current) deliver(id);
    },
    [deliver],
  );

  const setOnline = useCallback(
    (value: boolean) => {
      onlineRef.current = value;
      setOnlineState(value);
      if (!value) return;
      // Back online: queued messages are sent once, in order.
      const pending = roomRef.current?.messages.filter((m) => m.mine && m.status === "pending") ?? [];
      pending.forEach((m) => deliver(m.id));
      if (pending.length > 0) {
        showToast(`Back online · ${pending.length} message${pending.length > 1 ? "s" : ""} sent`);
      }
    },
    [deliver, showToast],
  );

  const clearHistory = useCallback(() => setHistory([]), []);
  const addRecentSearch = useCallback((q: string) => {
    const query = q.trim();
    if (!query) return;
    setRecentSearches((list) => [query, ...list.filter((x) => x.toLowerCase() !== query.toLowerCase())].slice(0, 8));
  }, []);
  const removeRecentSearch = useCallback((q: string) => {
    setRecentSearches((list) => list.filter((x) => x !== q));
  }, []);

  const resetDemo = useCallback(() => {
    clearTimers();
    roomCode.current = null;
    onlineRef.current = true;
    setTheme("dark");
    setOnboarding("welcome");
    setName("");
    setTab("feed");
    setRoute("tabs");
    setRoom(null);
    setHistory([]);
    setRecentSearches(["lofi", "city pop"]);
    setOnlineState(true);
    setFailNext(false);
    setLandscape(false);
    setToast(null);
  }, [clearTimers]);

  const value = useMemo<AppState>(
    () => ({
      theme,
      setTheme,
      onboarding,
      setOnboarding,
      name,
      setName,
      tab,
      setTab,
      route,
      setRoute,
      room,
      history,
      clearHistory,
      recentSearches,
      addRecentSearch,
      removeRecentSearch,
      online,
      setOnline,
      failNext,
      setFailNext,
      landscape,
      setLandscape,
      toast,
      showToast,
      startRoom,
      joinByCode,
      leaveRoom,
      togglePlay,
      seek,
      next,
      prev,
      addToQueue,
      reorderQueue,
      switchMode,
      sendMessage,
      sendReaction,
      retryMessage,
      friendJoins,
      resetDemo,
    }),
    [
      theme, onboarding, name, tab, route, room, history, clearHistory, recentSearches,
      addRecentSearch, removeRecentSearch, online, setOnline, failNext, landscape, toast,
      showToast, startRoom, joinByCode, leaveRoom, togglePlay, seek, next, prev, addToQueue,
      reorderQueue, switchMode, sendMessage, sendReaction, retryMessage, friendJoins, resetDemo,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
