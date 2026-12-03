import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon for iOS (generated at build time from the TripQuote mark). */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#3355d6" }}>
        <svg width="132" height="132" viewBox="0 0 32 32">
          <path d="M21 6v20" stroke="#fff" strokeOpacity=".55" strokeWidth="1.4" strokeDasharray="2 2.2" />
          <path d="M7 19.5c2.5-6 6.5-7.5 10-3.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
          <circle cx="17.3" cy="16.2" r="1.7" fill="#fff" />
          <circle cx="25.5" cy="16" r="2" fill="#fff" fillOpacity=".9" />
        </svg>
      </div>
    ),
    size,
  );
}
