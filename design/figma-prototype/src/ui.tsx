import { BatteryFull, Music2, Play, Signal, Wifi } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import brandMark from "./assets/brand-mark.png";
import { formatDuration, type Media } from "./data";

/** Generated cover art: a gradient per item, with a note (song) or play (video) glyph. */
export function Cover({
  media,
  size,
  ratio = "1 / 1",
  radius = 10,
  badge = false,
  glyph = true,
  style,
}: {
  media: Media;
  size?: number | string;
  ratio?: string;
  radius?: number;
  badge?: boolean;
  glyph?: boolean;
  style?: CSSProperties;
}) {
  const h = media.hue;
  const Glyph = media.type === "SONG" ? Music2 : Play;
  return (
    <div
      style={{
        width: size ?? "100%",
        aspectRatio: ratio,
        borderRadius: radius,
        flexShrink: 0,
        position: "relative",
        overflow: "hidden",
        background: `radial-gradient(circle at 25% 20%, hsl(${h} 90% 72%), transparent 55%),
          linear-gradient(135deg, hsl(${h} 70% 45%), hsl(${(h + 50) % 360} 65% 22%))`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
    >
      {glyph && <Glyph size={typeof size === "number" && size < 60 ? 16 : 28} color="rgba(255,255,255,0.85)" />}
      {badge && (
        <span
          style={{
            position: "absolute",
            right: 8,
            bottom: 8,
            background: "rgba(0,0,0,0.75)",
            color: "#fff",
            fontSize: 11,
            fontWeight: 600,
            padding: "2px 6px",
            borderRadius: 6,
          }}
        >
          {formatDuration(media.durationMs)}
        </span>
      )}
    </div>
  );
}

export function metaLine(media: Media): string {
  return `${media.type === "SONG" ? "Song" : "YouTube"} · ${formatDuration(media.durationMs)}`;
}

export function StatusBar() {
  return (
    <div className="statusbar">
      <span>9:41</span>
      <span className="icons">
        <Signal size={16} />
        <Wifi size={16} />
        <BatteryFull size={20} />
      </span>
    </div>
  );
}

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <div className="row" style={{ gap: 8 }}>
      <LogoMark size={size + 8} />
      <span style={{ fontSize: size, fontWeight: 700, letterSpacing: -0.5 }}>
        chill<span style={{ color: "var(--primary)" }}>together</span>
      </span>
    </div>
  );
}

/** The app's logo mark (copied from mobile/assets/brand-mark@2x.png). */
export function LogoMark({ size = 30 }: { size?: number }) {
  return <img src={brandMark} alt="" width={size} height={size} style={{ objectFit: "contain" }} />;
}

export function Section({
  title,
  right,
  children,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section style={{ marginTop: 22 }}>
      <div className="row" style={{ justifyContent: "space-between", padding: "0 16px 10px" }}>
        <span className="h2">{title}</span>
        {right && <span className="caption subtle">{right}</span>}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div style={{ textAlign: "center", padding: "48px 32px" }}>
      <div
        style={{
          width: 56,
          height: 56,
          borderRadius: 28,
          background: "var(--surface-2)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          color: "var(--fg-muted)",
        }}
      >
        {icon}
      </div>
      <div className="h3" style={{ marginTop: 14 }}>
        {title}
      </div>
      <div className="small muted" style={{ marginTop: 6 }}>
        {text}
      </div>
      {action && <div style={{ marginTop: 18 }}>{action}</div>}
    </div>
  );
}
