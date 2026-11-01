// The milestones as a strip of tranches, each as wide as its share of the raise, cut like banknote
// segments: filled green when delivered, maroon when missed, outlined for the next one, dashed while
// still to come, sepia while a claim of it is being read.

import { pct } from "@/lib/format";
import { cx } from "@/lib/cx";

export type Tranche = { n: number; shareBps: number; state: "open" | "delivered" | "missed"; next?: boolean; reading?: boolean };

const WORD = (t: Tranche) => (t.reading ? "being read" : t.state === "delivered" ? "delivered" : t.state === "missed" ? "missed" : t.next ? "next" : "to come");

export function TrancheStrip({ tranches, className }: { tranches: Tranche[]; className?: string }) {
  const label = tranches.map((t) => `milestone ${t.n}, ${pct(t.shareBps)}, ${WORD(t)}`).join("; ");
  return (
    <div className={className}>
      <div className="tranches" role="img" aria-label={`The raise in tranches: ${label}`}>
        {tranches.map((t) => (
          <div
            key={t.n}
            style={{ flexGrow: t.shareBps, flexBasis: 0 }}
            className={cx(
              "tranche",
              t.reading ? "tranche-reading" : t.state === "delivered" ? "tranche-delivered" : t.state === "missed" ? "tranche-missed" : t.next ? "tranche-next" : "tranche-open",
            )}
          >
            <span className="fig absolute top-1.5 left-2 text-[13px] font-bold">{t.n}</span>
            <span className="fig absolute top-1.5 right-2 hidden text-[12px] sm:inline">{pct(t.shareBps)}</span>
            <span className="absolute bottom-1.5 left-2 truncate pr-2 text-[11.5px] leading-tight" style={{ maxWidth: "calc(100% - 0.5rem)" }}>
              {WORD(t)}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3" aria-hidden="true">
        <span>
          <i className="mr-1 inline-block size-2.5 bg-green align-middle" /> delivered and paid
        </span>
        <span>
          <i className="mr-1 inline-block size-2.5 border-2 border-green align-middle" /> next
        </span>
        <span>
          <i className="mr-1 inline-block size-2.5 border border-dashed border-rule-strong align-middle" /> to come
        </span>
        <span>
          <i className="mr-1 inline-block size-2.5 bg-maroon align-middle" /> missed, back to the backers
        </span>
      </p>
    </div>
  );
}
