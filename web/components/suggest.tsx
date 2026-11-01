"use client";

// A row of one-click suggestions under a field: press one and the field is filled with it. A chip may
// carry a small note of what it means.

import { cx } from "@/lib/cx";

export function Suggest<T>({
  label,
  chips,
  onPick,
  isOn,
  className,
}: {
  label: string;
  chips: { label: string; value: T; tag?: string }[];
  onPick: (value: T) => void;
  isOn?: (value: T) => boolean;
  className?: string;
}) {
  if (!chips.length) return null;
  return (
    <div className={cx("mt-2 flex flex-wrap items-center gap-1.5", className)} role="group" aria-label={label}>
      {chips.map((c, i) => {
        const on = isOn?.(c.value) ?? false;
        return (
          <button key={i + ":" + c.label} type="button" aria-pressed={isOn ? on : undefined} onClick={() => onPick(c.value)} className="chip">
            <span className="fig min-w-0 break-all">{c.label}</span>
            {c.tag && <span className="text-[11px] text-ink-3">{c.tag}</span>}
          </button>
        );
      })}
    </div>
  );
}
