// The row mappers: every view answer of contracts/pledge.py into the shapes in lib/types.ts, with a
// default for every missing field. Pure, so lib/chain.ts uses them on the chain's answers and the tests
// use them on the in-memory contract's, which answers in the same JSON.

import { FINDINGS, PHASES, STATUSES, type FeeTo, type Finding, type MilestoneState, type Phase, type Status } from "./rules.ts";
import type { Backing, Campaign, Claim, Milestone, Stats } from "./types.ts";

export type Row = Record<string, unknown>;

export const num = (v: unknown, dflt = 0): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : dflt;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "string" && /^-?\d+$/.test(v.trim())) return Number(v);
  return dflt;
};
export const str = (v: unknown, dflt = ""): string => (v === undefined || v === null ? dflt : String(v));
export const atto = (v: unknown): string => {
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? BigInt(Math.trunc(v)).toString() : "0";
  const s = str(v, "0").trim();
  return /^\d+$/.test(s) ? s : "0";
};
export const addr = (v: unknown): string => str(v).toLowerCase();
/** Seconds; the contract writes -1 or 0 when a call had no readable clock. */
export const secs = (v: unknown): number => Math.max(0, num(v));
export const asRow = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});
export const rowsOf = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((r): r is Row => !!r && typeof r === "object" && !Array.isArray(r)) : []);


export const status = (v: unknown): Status => (STATUSES.includes(str(v) as Status) ? (str(v) as Status) : "open");
export const phase = (v: unknown): Phase => (PHASES.includes(str(v) as Phase) ? (str(v) as Phase) : "unknown");
export const finding = (v: unknown): Finding => (FINDINGS.includes(str(v) as Finding) ? (str(v) as Finding) : "unclear");
const mstate = (v: unknown): MilestoneState => (str(v) === "delivered" ? "delivered" : str(v) === "missed" ? "missed" : "open");
export const fp = (v: unknown): string => (/^[0-9a-f]{16}$/.test(str(v)) ? str(v) : "");

export function mapMilestone(r: Row): Milestone {
  const last = str(r.last_finding);
  return {
    n: num(r.n),
    text: str(r.text),
    shareBps: num(r.share_bps),
    shareAtto: atto(r.share),
    due: secs(r.due),
    claimUntil: secs(r.claim_until),
    state: mstate(r.state),
    claims: num(r.claims),
    claimsLeft: num(r.claims_left),
    lastClaim: str(r.last_claim),
    lastFinding: FINDINGS.includes(last as Finding) ? (last as Finding) : "",
    lastFp: fp(r.last_fp),
    paidAtto: atto(r.paid),
    decidedAt: secs(r.decided_at),
  };
}

export function mapCampaign(r: Row, id = ""): Campaign {
  const rec = asRow(r.record);
  return {
    id: str(r.campaign ?? id),
    creator: addr(r.creator),
    title: str(r.title),
    updatePrefix: str(r.update_prefix),
    goalAtto: atto(r.goal),
    pledgeBy: secs(r.pledge_by),
    grace: num(r.grace),
    openedAt: secs(r.opened_at),
    status: status(r.status),
    phase: phase(r.phase),
    endedAt: secs(r.ended_at),
    raisedAtto: atto(r.raised),
    funded: r.funded === true,
    nBackers: num(r.n_backers),
    nPledges: num(r.n_pledges),
    nMilestones: num(r.n_milestones),
    nextMilestone: num(r.next_milestone, 1),
    undeliveredBps: num(r.undelivered_bps),
    releasedAtto: atto(r.released),
    feePoolAtto: atto(r.fee_pool),
    refundedAtto: atto(r.refunded),
    nRefunded: num(r.n_refunded),
    missedFrom: num(r.missed_from),
    refundableAtto: atto(r.refundable),
    heldAtto: atto(r.held),
    record: { claims: num(rec.claims), delivered: num(rec.delivered), notDelivered: num(rec.not_delivered), unclear: num(rec.unclear), repeats: num(rec.repeats) },
    now: secs(r.now),
    readAt: 0,
    milestones: rowsOf(r.milestones).map(mapMilestone),
  };
}

export function mapBacking(r: Row): Backing {
  return {
    campaign: str(r.campaign),
    title: str(r.title),
    phase: phase(r.phase),
    backer: addr(r.backer),
    amountAtto: atto(r.amount),
    nPledges: num(r.n_pledges),
    firstAt: secs(r.first_at),
    lastAt: secs(r.last_at),
    refunded: r.refunded === true,
    refundAtto: atto(r.refund),
    refundedAt: secs(r.refunded_at),
    refundDueAtto: atto(r.refund_due),
  };
}

export function mapClaim(r: Row): Claim {
  return {
    id: str(r.claim),
    campaign: str(r.campaign),
    milestone: num(r.milestone),
    url: str(r.url),
    finding: finding(r.finding),
    fp: fp(r.fp),
    repeatOf: str(r.repeat_of),
    feeTo: (str(r.fee_to) === "creator" ? "creator" : "backers") as FeeTo,
    releasedAtto: atto(r.released),
    at: secs(r.at),
  };
}

export function mapStats(r: Row): Stats {
  return {
    campaigns: num(r.campaigns),
    cancelled: num(r.cancelled),
    missed: num(r.missed),
    completed: num(r.completed),
    backings: num(r.backings),
    pledges: num(r.pledges),
    refunds: num(r.refunds),
    claims: num(r.claims),
    delivered: num(r.delivered),
    notDelivered: num(r.not_delivered),
    unclear: num(r.unclear),
    repeats: num(r.repeats),
    heldAtto: atto(r.held),
    pledgedAtto: atto(r.pledged),
    releasedAtto: atto(r.released),
    refundedAtto: atto(r.refunded),
    feesBurnedAtto: atto(r.fees_burned),
    creditAtto: atto(r.credit),
    depositedAtto: atto(r.deposited),
    creditOutAtto: atto(r.credit_out),
    refusedPayments: num(r.refused_payments),
    returnedAtto: atto(r.returned),
  };
}
