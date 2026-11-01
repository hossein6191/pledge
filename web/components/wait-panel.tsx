"use client";

// A guide from lib/guide.ts on the page: the kicker, then the five lines (what is happening, how long,
// whether you must act, whether you can leave, where the money is), with a countdown when the next
// thing has a time.

import { span } from "@/lib/format";
import type { Guide } from "@/lib/guide";
import { cx } from "@/lib/cx";

const TONE: Record<Guide["tone"], string> = {
  busy: "border-l-sepia",
  wait: "border-l-green-mid",
  act: "border-l-green",
  late: "border-l-maroon",
  done: "border-l-rule-strong",
};

export function WaitPanel({ guide, className }: { guide: Guide; className?: string }) {
  const rows: [string, string][] = [
    ["Now", guide.now],
    ["How long", guide.time],
    ["You", guide.need],
    ["Leave?", guide.leave],
    ["Money", guide.money],
  ];
  return (
    <section className={cx("leaf-plain border-l-4 p-4", TONE[guide.tone], className)} data-guide={guide.id} aria-live="polite">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="kicker text-green-deep">{guide.kicker}</p>
        {guide.left !== undefined && guide.left > 0 && (
          <p className="fig text-sm text-ink-2">
            {span(guide.left)} {guide.leftLabel}
          </p>
        )}
      </div>
      <dl className="mt-2 grid grid-cols-[4.6rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[15px]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="kicker pt-[3px] text-[10.5px]">{k}</dt>
            <dd className={cx("min-w-0", k === "Now" && "font-semibold")}>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
