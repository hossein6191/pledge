"use client";

// The three states every read shows: a ruled placeholder while it loads, the data, or "could not reach
// the network" with a retry, never "no data".

import { Btn } from "@/components/button";
import { NO_CONTRACT, RATE_LIMITED } from "@/lib/chain";

export function Loading({ lines = 3, label = "Reading the contract…" }: { lines?: number; label?: string }) {
  return (
    <div className="leaf-plain p-4" role="status" aria-live="polite">
      <p className="kicker">{label}</p>
      <div className="mt-3 space-y-3" aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => (
          <div key={i} className="h-3 border-b border-rule bg-paper-2/60" style={{ width: `${92 - i * 11}%` }} />
        ))}
      </div>
    </div>
  );
}

export function ReadError({ error, retry }: { error: string; retry: () => void }) {
  const text =
    error === NO_CONTRACT
      ? "The contract is not deployed yet, so there is nothing to read. The demo build (NEXT_PUBLIC_MOCK=1) shows every page."
      : error === RATE_LIMITED
        ? "Studio is rate-limiting this browser for a moment (30 reads a minute). Try again in about twenty seconds."
        : "Could not reach the network. Studio is slow at times; nothing is lost by trying again.";
  return (
    <div className="leaf-plain flex flex-col items-start gap-3 border-l-4 border-l-maroon p-4" role="alert">
      <p className="text-sm text-ink-2">{text}</p>
      {error !== NO_CONTRACT && (
        <Btn size="sm" variant="plain" onClick={retry}>
          Read again
        </Btn>
      )}
    </div>
  );
}
