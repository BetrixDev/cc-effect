import { ImageResponse } from "next/og";
import { appName } from "./shared";

type CardProps = {
  title: string;
  description?: string;
  section?: string;
  accent?: string;
};

const muted = "rgba(255, 255, 255, 0.55)";

export function cardImage({ title, description, section, accent = "#a78bfa" }: CardProps) {
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        width: "100%",
        height: "100%",
        padding: "88px 96px",
        backgroundColor: "#0c0c0c",
        backgroundImage: `radial-gradient(circle at 100% 0%, ${accent}26, transparent 55%)`,
        color: "white",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 26, fontWeight: 600 }}>
        <span style={{ color: section === undefined ? "white" : accent }}>{section ?? appName}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 900 }}>
        <div style={{ fontSize: 60, fontWeight: 700, letterSpacing: -1.5, lineHeight: 1.1 }}>{title}</div>
        {description !== undefined && (
          <div style={{ fontSize: 30, lineHeight: 1.45, color: muted }}>{description}</div>
        )}
      </div>
    </div>,
    { width: 1200, height: 630 },
  );
}
