// A campaign's passbook: every pledge, burned claim fee, release and refund as a ruled line with its
// date, its entry, its amount in or out of the contract, and the balance the contract holds for the
// campaign after it. The balance after the last line is the campaign's `held`. Pure, so the tests run it
// on the in-memory contract and check that it closes on the contract's own figure.

import { shortAddress } from "./format.ts";
import type { Backing, Campaign, Claim } from "./types.ts";

export type LineKind = "pledge" | "fee" | "release" | "refund";

export type Line = {
  /** a stable key */
  key: string;
  at: number;
  kind: LineKind;
  entry: string;
  /** a second, smaller line under the entry */
  detail: string;
  /** into the contract (+) or out of it (-), in atto */
  amount: bigint;
  /** what the contract holds for the campaign after this line */
  balance: bigint;
  /** the backer this line belongs to, when it belongs to one */
  who: string;
};

const ORDER: Record<LineKind, number> = { pledge: 0, fee: 1, release: 2, refund: 3 };

/**
 * The lines in date order. A backer's pledges are one line (the contract keeps one row per backer: the
 * total, how many pledges, the first and the last), dated at its last pledge; every pledge comes before
 * the deadline and every claim after it, so the running balance is right at every line.
 */
export function passbookLines(c: Pick<Campaign, "id">, backers: Backing[], claims: Claim[], me = ""): Line[] {
  const raw: Omit<Line, "balance">[] = [];
  const you = (who: string) => (me && who === me.toLowerCase() ? "you" : shortAddress(who));
  for (const b of backers) {
    raw.push({
      key: `p:${b.backer}`,
      at: b.lastAt,
      kind: "pledge",
      entry: `Pledged by ${you(b.backer)}`,
      detail: b.nPledges > 1 ? `${b.nPledges} pledges added up, dated at the last` : "one pledge",
      amount: BigInt(b.amountAtto),
      who: b.backer,
    });
    if (b.refunded)
      raw.push({
        key: `r:${b.backer}`,
        at: b.refundedAt,
        kind: "refund",
        entry: `Refund to ${you(b.backer)}`,
        detail: "its pledge × the undelivered share, plus its share of the burned fees",
        amount: -BigInt(b.refundAtto),
        who: b.backer,
      });
  }
  for (const k of claims) {
    if (k.feeTo === "backers")
      raw.push({
        key: `f:${k.id}`,
        at: k.at,
        kind: "fee",
        entry: `Claim fee burned: milestone ${k.milestone} read as ${k.finding === "unclear" ? "unclear" : "not delivered"}${k.repeatOf ? " (a repeat)" : ""}`,
        detail: `${k.id}, into the backers' refund pool`,
        amount: 10n ** 16n,
        who: "",
      });
    if (BigInt(k.releasedAtto) > 0n)
      raw.push({
        key: `x:${k.id}`,
        at: k.at,
        kind: "release",
        entry: `Milestone ${k.milestone} delivered: released to the creator`,
        detail: `${k.id}, in the claim's own transaction`,
        amount: -BigInt(k.releasedAtto),
        who: "",
      });
  }
  raw.sort((a, b) => a.at - b.at || ORDER[a.kind] - ORDER[b.kind] || a.key.localeCompare(b.key));
  let balance = 0n;
  return raw.map((l) => {
    balance += l.amount;
    return { ...l, balance };
  });
}
