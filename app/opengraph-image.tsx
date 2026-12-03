import { ImageResponse } from "next/og";

export const alt = "TripQuote — The smarter workspace for travel agencies";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Social preview, generated at build time: headline + a stylised quotation card. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0b0c0f", color: "#fff", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 640 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <svg width="56" height="56" viewBox="0 0 32 32">
              <rect x="2" y="6" width="28" height="20" rx="5" fill="#3355d6" />
              <path d="M21 6v20" stroke="#fff" strokeOpacity=".55" strokeWidth="1.4" strokeDasharray="2 2.2" />
              <path d="M7 19.5c2.5-6 6.5-7.5 10-3.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
              <circle cx="17.3" cy="16.2" r="1.7" fill="#fff" />
              <circle cx="25.5" cy="16" r="2" fill="#fff" fillOpacity=".9" />
            </svg>
            <span style={{ fontSize: 34, fontWeight: 600 }}>TripQuote</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.02, letterSpacing: -2 }}>The smarter workspace for travel agencies.</span>
            <span style={{ marginTop: 24, fontSize: 26, color: "rgba(255,255,255,0.62)", lineHeight: 1.35 }}>Quotations, customers, AI and integrations — in one place.</span>
          </div>
        </div>
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
          <div style={{ display: "flex", flexDirection: "column", width: 330, background: "#fff", color: "#0b1b33", borderRadius: 24, overflow: "hidden", transform: "rotate(3deg)" }}>
            <div style={{ display: "flex", height: 140, background: "linear-gradient(135deg,#3355d6,#7c6cf0)" }} />
            <div style={{ display: "flex", flexDirection: "column", padding: 24 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 22, fontWeight: 600 }}>Thailand Escape</span>
                <span style={{ fontSize: 15, background: "#e7f8ef", color: "#0b7a4b", padding: "4px 10px", borderRadius: 999 }}>Accepted</span>
              </div>
              <span style={{ fontSize: 16, color: "#64748b", marginTop: 6 }}>8 days · 2 travelers</span>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 22, paddingTop: 16, borderTop: "1px solid #e2e8f0" }}>
                <span style={{ fontSize: 16, color: "#64748b" }}>Total</span>
                <span style={{ fontSize: 24, fontWeight: 700 }}>$4,584</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
