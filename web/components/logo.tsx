// The mark: an open passbook with ruled lines on its left page and a leaf on its right.

import { MARK_PATHS } from "@/lib/mark";

export function Logo({ size = 36, className }: { size?: number; className?: string }) {
  const p = MARK_PATHS;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <path d={p.cover} fill="none" stroke="var(--color-green)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d={p.left} fill="var(--color-card)" stroke="var(--color-green)" strokeWidth="2.4" strokeLinejoin="round" />
      <path d={p.right} fill="var(--color-card)" stroke="var(--color-green)" strokeWidth="2.4" strokeLinejoin="round" />
      <path d={p.spine} stroke="var(--color-green)" strokeWidth="2" />
      {p.rules.map((d) => (
        <path key={d} d={d} fill="none" stroke="var(--color-green)" strokeWidth="1.6" strokeLinecap="round" />
      ))}
      <path d={p.leaf} fill="var(--color-green)" />
      <path d={p.rib} fill="none" stroke="var(--color-card)" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
