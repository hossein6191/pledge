import { ImageResponse } from "next/og";

import { guillocheSvg, svgDataUri } from "@/lib/guilloche";
import { CARD, GREEN, GREEN_DEEP, INK, MAROON, PAPER, markDataUri } from "@/lib/mark";
import { passbookFonts } from "@/lib/og-fonts";

export const alt = "Pledge: crowdfunding that pays the creator one delivered milestone at a time. The backers' money waits in the contract; a missed milestone goes back to them.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const TITLE = "Pledge";
const LINE = "Crowdfunding that pays the creator one delivered milestone at a time.";
const SUB = "Validators read the creator's own update page against each promise.";
const BOOK: [string, string, string, string][] = [
  ["DATE", "ENTRY", "IN / OUT", "BALANCE"],
  ["02 Nov", "Pledged by a backer", "+0.600", "0.600"],
  ["02 Nov", "Pledged by a backer", "+0.400", "1.000"],
  ["02 Nov", "Milestone 1 delivered", "-0.400", "0.600"],
  ["03 Nov", "Refund to a backer", "-0.372", "0.228"],
];

// The share card: banknote paper between two guilloche bands, the mark and the promise on the left, a
// tranche strip and a passbook excerpt on the right.
export default async function OpenGraphImage() {
  const fonts = await passbookFonts(TITLE + LINE + SUB + BOOK.flat().join("") + "0123456789%·delivered next missed");
  const serif = fonts.length ? "Spectral" : "serif";
  const mono = fonts.length ? "Overpass Mono" : "monospace";
  const band = svgDataUri(guillocheSvg(1200, 60, GREEN, 0.32, 6));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", backgroundColor: PAPER, fontFamily: serif }}>
        <img src={band} width={1200} height={60} alt="" style={{ position: "absolute", left: 0, top: 0 }} />
        <img src={band} width={1200} height={60} alt="" style={{ position: "absolute", left: 0, bottom: 0 }} />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 0 0 72px", width: 580 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <img src={markDataUri({ size: 84 })} width={84} height={84} alt="" />
            <div style={{ fontSize: 64, fontWeight: 600, color: GREEN_DEEP }}>{TITLE}</div>
          </div>
          <div style={{ marginTop: 30, fontSize: 42, fontWeight: 600, lineHeight: 1.12, color: INK }}>{LINE}</div>
          <div style={{ marginTop: 20, fontSize: 25, color: "#46524C", lineHeight: 1.3 }}>{SUB}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", marginLeft: 36, width: 520 }}>
          <div style={{ display: "flex", gap: 4, width: 500 }}>
            <div style={{ display: "flex", width: 196, height: 70, backgroundColor: GREEN, color: CARD, fontFamily: mono, fontSize: 20, padding: "8px 10px" }}>1 · 40% delivered</div>
            <div style={{ display: "flex", width: 196, height: 70, border: `3px solid ${GREEN}`, backgroundColor: CARD, color: GREEN_DEEP, fontFamily: mono, fontSize: 20, padding: "8px 10px" }}>2 · 40% next</div>
            <div style={{ display: "flex", width: 100, height: 70, backgroundColor: MAROON, color: CARD, fontFamily: mono, fontSize: 20, padding: "8px 10px" }}>3 · 20%</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 26, width: 500, backgroundColor: CARD, border: "1px solid #A3B6AB", borderTop: `4px solid ${GREEN}` }}>
            {BOOK.map((row, i) => (
              <div key={i} style={{ display: "flex", borderBottom: i === 0 ? `2px solid ${GREEN}` : "1px solid #D3DCD5", fontFamily: mono, fontSize: i === 0 ? 14 : 18, color: i === 0 ? "#5F6B65" : INK, padding: "8px 12px" }}>
                <div style={{ display: "flex", width: 80 }}>{row[0]}</div>
                <div style={{ display: "flex", width: 210, fontFamily: i === 0 ? mono : serif }}>{row[1]}</div>
                <div style={{ display: "flex", width: 100, justifyContent: "flex-end", color: row[2].startsWith("-0.372") ? MAROON : i === 0 ? "#5F6B65" : row[2].startsWith("+") ? GREEN_DEEP : INK }}>{row[2]}</div>
                <div style={{ display: "flex", width: 90, justifyContent: "flex-end" }}>{row[3]}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
