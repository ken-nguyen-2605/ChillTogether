import { KeyRound, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { SONGS, VIDEOS, type Media } from "../data";
import { useApp } from "../store";
import { Cover, Logo, Section, metaLine } from "../ui";

export function MediaCard({ media, wide = false }: { media: Media; wide?: boolean }) {
  const { startRoom } = useApp();
  return (
    <button className="pressable" onClick={() => startRoom(media)} style={{ width: wide ? 220 : 150, flexShrink: 0, borderRadius: 12 }}>
      <Cover media={media} ratio={wide ? "16 / 9" : "1 / 1"} badge={wide} />
      <div className="small clamp2" style={{ marginTop: 8, fontWeight: 600 }}>
        {media.title}
        {media.type === "SONG" && ` — ${media.artist}`}
      </div>
      <div className="caption subtle" style={{ marginTop: 2 }}>{metaLine(media)}</div>
    </button>
  );
}

function RoomCodeJoinBar() {
  const { joinByCode } = useApp();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const join = () => setError(joinByCode(code));
  return (
    <div style={{ padding: "0 16px" }}>
      <div className="row" style={{ gap: 8 }}>
        <div className="field" style={{ flex: 1, borderColor: error ? "var(--danger)" : undefined }}>
          <KeyRound size={16} className="subtle" />
          <input
            value={code}
            maxLength={6}
            placeholder="Enter 6-char room code"
            aria-label="Room code"
            style={{ letterSpacing: code ? 2 : 0 }}
            onChange={(e) => {
              setCode(e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase());
              setError(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && code && join()}
          />
        </div>
        <button
          onClick={join}
          disabled={!code}
          style={{
            height: 48,
            padding: "0 18px",
            borderRadius: 12,
            background: "var(--fg)",
            color: "var(--background)",
            fontWeight: 700,
            opacity: code ? 1 : 0.4,
          }}
        >
          Join
        </button>
      </div>
      {error && (
        <div className="small danger" role="alert" style={{ marginTop: 8 }}>
          {error}
        </div>
      )}
    </div>
  );
}

function FeedSkeleton() {
  return (
    <div style={{ padding: "22px 16px" }}>
      <div className="sk" style={{ width: 140, height: 22 }} />
      <div className="sk" style={{ height: 210, marginTop: 12, borderRadius: 16 }} />
      <div className="sk" style={{ width: 90, height: 22, marginTop: 24 }} />
      <div className="row" style={{ marginTop: 12 }}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="sk" style={{ width: 150, height: 150, flexShrink: 0 }} />
        ))}
      </div>
    </div>
  );
}

export function Feed() {
  const { setRoute, startRoom } = useApp();
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setLoading(false), 900);
    return () => window.clearTimeout(t);
  }, []);
  const featured = SONGS[0];
  return (
    <div className="screen">
      <div className="row" style={{ justifyContent: "space-between", padding: "4px 12px 12px 16px" }}>
        <Logo size={20} />
        <button className="icon-btn" aria-label="Search" onClick={() => setRoute("search")}>
          <Search size={20} />
        </button>
      </div>
      <RoomCodeJoinBar />
      <div className="scroll" style={{ paddingBottom: 16 }}>
        {loading ? (
          <FeedSkeleton />
        ) : (
          <>
            <Section title="Featured Pick">
              <button className="pressable card" onClick={() => startRoom(featured)} style={{ margin: "0 16px", width: "calc(100% - 32px)", overflow: "hidden" }}>
                <Cover media={featured} ratio="16 / 9" radius={0} badge />
                <div style={{ padding: "12px 14px" }}>
                  <div className="body" style={{ fontWeight: 600 }}>
                    {featured.title} — {featured.artist}
                  </div>
                  <div className="caption subtle" style={{ marginTop: 2 }}>{metaLine(featured)}</div>
                </div>
              </button>
            </Section>
            <Section title="Songs" right={`${SONGS.length} tracks`}>
              <div className="hscroll">
                {SONGS.map((m) => (
                  <MediaCard key={m.id} media={m} />
                ))}
              </div>
            </Section>
            <Section title="YouTube Videos" right={`${VIDEOS.length} videos`}>
              <div className="hscroll">
                {VIDEOS.map((m) => (
                  <MediaCard key={m.id} media={m} wide />
                ))}
              </div>
            </Section>
          </>
        )}
      </div>
    </div>
  );
}
