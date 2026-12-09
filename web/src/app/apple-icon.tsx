import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: 180, height: 180, background: "#070708", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            width: 108,
            height: 108,
            borderRadius: 9999,
            background: "radial-gradient(circle at 32% 20%, rgba(255,255,255,0.75), rgba(255,255,255,0) 45%), linear-gradient(160deg, #9fd8ff, #6b8cff 55%, #7d5cff)",
          }}
        />
      </div>
    ),
    size,
  );
}
