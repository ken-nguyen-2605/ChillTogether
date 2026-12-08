import { ArrowLeft, Clock, Search as SearchIcon, SearchX, X } from "lucide-react";
import { useMemo, useState } from "react";
import { CATALOG, QUERY_SUGGESTIONS, normalize, searchCatalog, type Media } from "../data";
import { useApp } from "../store";
import { Cover, EmptyState, Section, metaLine } from "../ui";

type Filter = "all" | "songs" | "youtube";

function ResultRow({ media }: { media: Media }) {
  const { startRoom } = useApp();
  return (
    <button className="pressable row" onClick={() => startRoom(media)} style={{ padding: "8px 16px" }}>
      <Cover media={media} size={media.type === "SONG" ? 52 : 92} ratio={media.type === "SONG" ? "1 / 1" : "16 / 9"} radius={8} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="body clamp2" style={{ fontWeight: 600 }}>{media.title}</div>
        <div className="caption subtle">
          {media.artist} · {metaLine(media)}
        </div>
      </div>
    </button>
  );
}

export function SearchScreen() {
  const { setRoute, recentSearches, addRecentSearch, removeRecentSearch, startRoom } = useApp();
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");

  const submit = (q: string) => {
    const query = q.trim();
    if (!query) return;
    setText(query);
    setSubmitted(query);
    setFilter("all");
    addRecentSearch(query);
    setLoading(true);
    window.setTimeout(() => setLoading(false), 700);
  };

  // While typing: recent searches first (clock icon), then live suggestions. No results load yet.
  const suggestions = useMemo(() => {
    const q = normalize(text);
    if (!q) return [];
    const recent = recentSearches.filter((r) => normalize(r).includes(q)).map((r) => ({ text: r, recent: true }));
    const live = [...QUERY_SUGGESTIONS, ...CATALOG.map((m) => m.title)]
      .filter((s) => normalize(s).includes(q) && !recentSearches.some((r) => normalize(r) === normalize(s)))
      .slice(0, 6)
      .map((s) => ({ text: s, recent: false }));
    return [...recent, ...live];
  }, [text, recentSearches]);

  const results = submitted ? searchCatalog(submitted) : null;
  const showSuggestions = submitted === null || text !== submitted;

  return (
    <div className="screen">
      <div className="row" style={{ padding: "4px 12px 8px 4px", gap: 4 }}>
        <button className="icon-btn" aria-label="Back" onClick={() => setRoute("tabs")}>
          <ArrowLeft size={22} />
        </button>
        <span className="h2">Search</span>
      </div>
      <div style={{ padding: "0 16px 10px" }}>
        <div className="field">
          <SearchIcon size={18} className="subtle" />
          <input
            autoFocus
            value={text}
            placeholder="Songs, videos, artists"
            aria-label="Search"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit(text)}
          />
          {text && (
            <button aria-label="Clear" onClick={() => { setText(""); setSubmitted(null); }} className="subtle">
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      <div className="scroll">
        {showSuggestions ? (
          text ? (
            suggestions.map((s) => (
              <button key={s.text} className="pressable row" onClick={() => submit(s.text)} style={{ padding: "12px 16px" }}>
                {s.recent ? <Clock size={18} className="subtle" /> : <SearchIcon size={18} className="subtle" />}
                <span className="body clamp1">{s.text}</span>
              </button>
            ))
          ) : (
            <>
              <div className="small subtle" style={{ padding: "8px 16px" }}>Recent searches</div>
              {recentSearches.length === 0 && (
                <div className="small muted" style={{ padding: "8px 16px" }}>Your searches will show up here.</div>
              )}
              {recentSearches.map((r) => (
                <div key={r} className="row" style={{ padding: "0 8px 0 16px" }}>
                  <button className="pressable row" onClick={() => submit(r)} style={{ padding: "10px 0", flex: 1 }}>
                    <Clock size={18} className="subtle" />
                    <span className="body">{r}</span>
                  </button>
                  <button className="icon-btn subtle" aria-label={`Remove ${r}`} onClick={() => removeRecentSearch(r)}>
                    <X size={16} />
                  </button>
                </div>
              ))}
            </>
          )
        ) : loading ? (
          <div style={{ padding: "4px 16px" }}>
            <div className="row" style={{ gap: 8 }}>
              {[60, 70, 80].map((w) => <div key={w} className="sk" style={{ width: w, height: 36, borderRadius: 18 }} />)}
            </div>
            <div className="sk" style={{ height: 200, marginTop: 18, borderRadius: 16 }} />
            {[0, 1, 2].map((i) => (
              <div key={i} className="row" style={{ marginTop: 14 }}>
                <div className="sk" style={{ width: 52, height: 52 }} />
                <div style={{ flex: 1 }}>
                  <div className="sk" style={{ height: 14, width: "80%" }} />
                  <div className="sk" style={{ height: 12, width: "40%", marginTop: 8 }} />
                </div>
              </div>
            ))}
          </div>
        ) : results && !results.top ? (
          <EmptyState
            icon={<SearchX size={24} />}
            title={`No results for “${submitted}”`}
            text="Check the spelling or try another song, video, or artist."
          />
        ) : results ? (
          <div style={{ paddingBottom: 20 }}>
            <div className="row" style={{ gap: 8, padding: "0 16px" }}>
              {(["all", "songs", "youtube"] as Filter[]).map((f) => (
                <button key={f} className={`chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)} aria-pressed={filter === f}>
                  {f === "all" ? "All" : f === "songs" ? "Songs" : "YouTube"}
                </button>
              ))}
            </div>
            {filter === "all" && results.top && (
              <Section title="Top Result">
                <button className="pressable card" onClick={() => startRoom(results.top!)} style={{ margin: "0 16px", width: "calc(100% - 32px)", overflow: "hidden" }}>
                  <Cover media={results.top} ratio="16 / 9" radius={0} badge />
                  <div style={{ padding: "12px 14px" }}>
                    <div className="body" style={{ fontWeight: 600 }}>{results.top.title}</div>
                    <div className="caption subtle">{results.top.artist} · {metaLine(results.top)}</div>
                  </div>
                </button>
              </Section>
            )}
            {filter !== "youtube" && results.songs.length > 0 && (
              <Section title="Songs" right={`${results.songs.length} track${results.songs.length > 1 ? "s" : ""}`}>
                {results.songs.map((m) => <ResultRow key={m.id} media={m} />)}
              </Section>
            )}
            {filter !== "songs" && results.videos.length > 0 && (
              <Section title="YouTube Videos" right={`${results.videos.length} video${results.videos.length > 1 ? "s" : ""}`}>
                {results.videos.map((m) => <ResultRow key={m.id} media={m} />)}
              </Section>
            )}
            {filter === "songs" && results.songs.length === 0 && (
              <EmptyState icon={<SearchX size={24} />} title="No songs" text="Try All or YouTube." />
            )}
            {filter === "youtube" && results.videos.length === 0 && (
              <EmptyState icon={<SearchX size={24} />} title="No videos" text="Try All or Songs." />
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
