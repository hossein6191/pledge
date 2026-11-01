// The fine engraved line pattern of a banknote, drawn as a handful of interleaved sine waves. One
// function makes the path data; the header, the tranche strip, the app icon and the share card all
// draw from it. Pure.

/** One wave across `width`: amplitude `amp`, `periods` whole periods, shifted by `phase` (0 to 1). */
export function wavePath(width: number, mid: number, amp: number, periods: number, phase: number, steps = 64): string {
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const x = (width * i) / steps;
    const y = mid + amp * Math.sin(2 * Math.PI * (periods * (i / steps) + phase));
    pts.push(`${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return pts.join("");
}

/** A tile of `lines` waves, each a little out of phase with the one before: the interlaced band. */
export function guillochePaths(width: number, height: number, lines = 6, periods = 2): string[] {
  const out: string[] = [];
  for (let k = 0; k < lines; k++) {
    out.push(wavePath(width, height / 2, height * 0.42, periods, k / lines));
    out.push(wavePath(width, height / 2, height * 0.22, periods * 2, k / lines + 0.25));
  }
  return out;
}

/** The tile as a standalone SVG document (for data URIs and image responses). */
export function guillocheSvg(width: number, height: number, color: string, opacity = 0.35, lines = 6): string {
  const paths = guillochePaths(width, height, lines)
    .map((d) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="0.6" stroke-opacity="${opacity}"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${paths}</svg>`;
}

export const svgDataUri = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
