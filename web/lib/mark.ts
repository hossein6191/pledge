// Pledge's mark: an open passbook seen from the front, ruled lines on its left page and a leaf on its
// right. One SVG source for the header logo, the favicon, the app icon and the share card.

export const GREEN = "#2E6F57";
export const GREEN_DEEP = "#1F4E3D";
export const MAROON = "#7A1F2B";
export const PAPER = "#F1EFE6";
export const CARD = "#FAF9F3";
export const INK = "#1F2A25";

export const MARK_PATHS = {
  cover: "M5 17 L5 52 C14 50 24 51 32 56 C40 51 50 50 59 52 L59 17",
  left: "M32 19 C25 14 15 13 8 15 L8 49 C15 47 25 48 32 53 Z",
  right: "M32 19 C39 14 49 13 56 15 L56 49 C49 47 39 48 32 53 Z",
  spine: "M32 19 L32 53",
  rules: ["M12.5 24 C18 23 23.5 24 28 26", "M12.5 31 C18 30 23.5 31 28 33", "M12.5 38 C18 37 23.5 38 28 40"],
  leaf: "M37.5 43 C37 32 43 24.5 52 22 C53.5 31.5 47.5 39.5 37.5 43 Z",
  rib: "M37.5 43 C41.5 37 45.5 31 50.5 24.5",
};

/** The mark as a standalone SVG document. */
export function markSvg(opts: { size?: number; ink?: string; paper?: string; leaf?: string; tile?: string } = {}): string {
  const { size = 64, ink = GREEN, paper = CARD, leaf = GREEN, tile } = opts;
  const p = MARK_PATHS;
  const bg = tile ? `<rect width="64" height="64" rx="10" fill="${tile}"/>` : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">${bg}` +
    `<path d="${p.cover}" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${p.left}" fill="${paper}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>` +
    `<path d="${p.right}" fill="${paper}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/>` +
    `<path d="${p.spine}" stroke="${ink}" stroke-width="2"/>` +
    p.rules.map((d) => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round"/>`).join("") +
    `<path d="${p.leaf}" fill="${leaf}"/>` +
    `<path d="${p.rib}" fill="none" stroke="${paper}" stroke-width="1.4" stroke-linecap="round"/>` +
    `</svg>`
  );
}

export const markDataUri = (opts: Parameters<typeof markSvg>[0] = {}): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markSvg(opts))}`;
