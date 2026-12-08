// Seed data for the prototype. Titles of the first songs and videos come from the app's
// mock catalog (mobile/src/frameworks-and-drivers/repositories/mock/media.repository.mock.ts).

export type MediaType = "SONG" | "YOUTUBE";

export interface Media {
  id: string;
  title: string;
  artist: string;
  type: MediaType;
  durationMs: number;
  /** Hue used to draw a gradient cover, so no external images are needed. */
  hue: number;
}

const s = (id: string, title: string, artist: string, sec: number, hue: number): Media => ({
  id,
  title,
  artist,
  type: "SONG",
  durationMs: sec * 1000,
  hue,
});
const v = (id: string, title: string, artist: string, sec: number, hue: number): Media => ({
  id,
  title,
  artist,
  type: "YOUTUBE",
  durationMs: sec * 1000,
  hue,
});

export const SONGS: Media[] = [
  s("song_1", "Lofi Midnight Study Beats", "Quiet Hours", 198, 262),
  s("song_2", "City Pop Sunset Drive", "Neon Avenue", 224, 12),
  s("song_3", "Acoustic Rainy Cafe", "Paper Lanterns", 175, 32),
  s("song_4", "Midnight Jazz & Vinyl Crackle", "The Slow Trio", 210, 220),
  s("song_5", "Saigon Rooftop Lights", "May Chieu", 185, 330),
  s("song_6", "Ocean Drive Daydream", "Coastline", 168, 190),
  s("song_7", "Late Bus Home", "Night Transit", 192, 280),
  s("song_8", "Sunday Pancakes", "Warm Kitchen", 156, 45),
];

export const VIDEOS: Media[] = [
  v("yt_1", "Chill Synthwave Mix — Neon Skyline (4K)", "RetroWave Radio", 1800, 300),
  v("yt_2", "Cozy Fireplace & Jazz Ambience", "Cabin Sessions", 3600, 20),
  v("yt_3", "Lofi Hip Hop Radio — Beats to Study/Relax To", "Study Room", 2700, 250),
  v("yt_4", "Street Food Tour: Ho Chi Minh City at Night", "Wander Eats", 1122, 15),
  v("yt_5", "Building a Tiny Cabin in 30 Days", "Maker Woods", 1450, 140),
  v("yt_6", "Top 10 Indie Games of the Year", "Pixel Press", 927, 200),
];

export const CATALOG: Media[] = [...SONGS, ...VIDEOS];

/** Code of the room that already exists on the "server", with friends and chat in it. */
export const SEED_ROOM_CODE = "CHILL1";

export const FRIENDS = ["Linh", "Minh", "An"];

export const FRIEND_LINES = [
  "this one is so good 🔥",
  "haha same",
  "adding one more to the queue",
  "can you skip after this?",
  "vibes ✨",
];

export const QUERY_SUGGESTIONS = [
  "lofi beats",
  "lofi jazz",
  "lofi hip hop radio",
  "city pop",
  "synthwave mix",
  "jazz cafe",
  "acoustic covers",
  "rainy day music",
  "street food tour",
];

export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

export function searchCatalog(query: string): { top: Media | null; songs: Media[]; videos: Media[] } {
  const q = normalize(query);
  const match = (m: Media) => normalize(`${m.title} ${m.artist}`).includes(q);
  const songs = SONGS.filter(match);
  const videos = VIDEOS.filter(match);
  const all = [...songs, ...videos];
  const top = all.find((m) => normalize(m.title).startsWith(q)) ?? all[0] ?? null;
  return { top, songs, videos };
}

export function newRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i += 1) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}
