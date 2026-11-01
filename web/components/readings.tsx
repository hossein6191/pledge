// Every claim of a campaign as the network read it: which page, against which milestone, the finding,
// the fingerprint of the text every validator read, and where the money went.

import { isMock } from "@/lib/chain";
import { expectedFinding, updateOfUrl } from "@/lib/demo-creator";
import { clockTime, gen, pageName } from "@/lib/format";
import { FINDING_WORD } from "@/lib/rules";
import type { Claim } from "@/lib/types";
import { cx } from "@/lib/cx";

export function Readings({ claims, demo }: { claims: Claim[]; demo?: boolean }) {
  if (!claims.length)
    return <p className="leaf-plain p-4 text-sm text-ink-2">No claim yet. Each claim the creator makes is read here: the page, the finding, and the fingerprint of the text every validator read.</p>;
  return (
    <ol className="space-y-3">
      {[...claims].reverse().map((k) => {
        const u = demo ? updateOfUrl(k.url) : null;
        const expect = u ? expectedFinding(u, k.milestone) : null;
        return (
          <li key={k.id} className="leaf-plain p-3.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="font-serif text-[17px] font-semibold">
                Reading <span className="fig text-[15px]">{k.id}</span> · milestone {k.milestone}
              </p>
              <span className="fig text-xs text-ink-3">{clockTime(k.at)}</span>
            </div>
            <p className="mt-1 text-sm break-all">
              Page{" "}
              <a href={k.url} target="_blank" rel="noreferrer" className="link fig">
                {pageName(k.url)} ↗
              </a>
              {isMock && <span className="text-ink-3"> (demo build: a pretend commit)</span>}
            </p>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className={cx("font-semibold", k.finding === "delivered" && "text-green-deep", k.finding === "not_delivered" && "text-maroon", k.finding === "unclear" && "text-sepia")}>
                <i
                  aria-hidden="true"
                  className={cx("mr-1.5 inline-block size-2.5 align-middle", k.finding === "delivered" ? "bg-green" : k.finding === "not_delivered" ? "bg-maroon" : "bg-sepia")}
                />
                Found {FINDING_WORD[k.finding]}
              </span>
              <span className="text-ink-2">
                fingerprint <span className="fig text-ink">{k.fp || "none"}</span>
              </span>
            </p>
            <p className="mt-1.5 text-sm text-ink-2">
              {BigInt(k.releasedAtto) > 0n
                ? `${gen(k.releasedAtto)} released to the creator in this claim's transaction; the claim fee stayed in its credit.`
                : "Nothing released; 0.01 GEN of the creator's claim credit was burned into the backers' refund pool."}
              {k.repeatOf && ` A repeat of ${k.repeatOf}: the same text again, so that finding stood.`}
            </p>
            {u && expect && (
              <p className="mt-1 text-xs text-ink-3">
                The creator&apos;s post: {u.says}. Against milestone {k.milestone} the demo expects {FINDING_WORD[expect]}.
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
