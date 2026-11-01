import { ImageResponse } from "next/og";

import { guillocheSvg, svgDataUri } from "@/lib/guilloche";
import { GREEN, PAPER, markDataUri } from "@/lib/mark";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// The app icon: the open passbook with its leaf, on banknote paper with a faint guilloche band.
export default function AppleIcon() {
  const band = svgDataUri(guillocheSvg(180, 44, GREEN, 0.3, 5));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", backgroundColor: PAPER, position: "relative" }}>
        <img src={band} width={180} height={44} alt="" style={{ position: "absolute", left: 0, top: 0 }} />
        <img src={band} width={180} height={44} alt="" style={{ position: "absolute", left: 0, bottom: 0 }} />
        <img src={markDataUri({ size: 132 })} width={132} height={132} alt="" />
      </div>
    ),
    size,
  );
}
