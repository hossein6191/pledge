// A band of fine engraved lines, as on a banknote: interleaved sine waves in a repeating SVG pattern.
// Decoration only; hidden from assistive technology.

import { guillochePaths } from "@/lib/guilloche";

const TILE_W = 180;
const TILE_H = 44;
const PATHS = guillochePaths(TILE_W, TILE_H, 5, 2);

export function Guilloche({ id, color = "var(--color-green)", opacity = 0.28, className }: { id: string; color?: string; opacity?: number; className?: string }) {
  return (
    <svg aria-hidden="true" className={className} width="100%" height="100%" preserveAspectRatio="none">
      <defs>
        <pattern id={id} width={TILE_W} height={TILE_H} patternUnits="userSpaceOnUse">
          {PATHS.map((d, i) => (
            <path key={i} d={d} fill="none" stroke={color} strokeOpacity={opacity} strokeWidth="0.7" />
          ))}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
