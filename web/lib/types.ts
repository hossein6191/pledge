// The shapes the pages use, in one place with no runtime code: lib/chain.ts maps every view answer
// into these, and lib/chain-mock.ts answers in the contract's own JSON so the same mappers run in both
// modes. Every instant is seconds on the chain's clock; 0 until it happens. Every amount is a decimal
// string of atto.

import type { FeeTo, Finding, MilestoneState, Phase, Status } from "./rules.ts";

/** One milestone of campaign(id): a promise, its share, its due and its claim window. */
export type Milestone = {
  n: number;
  text: string;
  shareBps: number;
  /** its share of the raise as it stands, the last one taking what is left */
  shareAtto: string;
  due: number;
  claimUntil: number;
  state: MilestoneState;
  claims: number;
  claimsLeft: number;
  lastClaim: string;
  lastFinding: Finding | "";
  lastFp: string;
  paidAtto: string;
  decidedAt: number;
};

export type CampaignRecord = { claims: number; delivered: number; notDelivered: number; unclear: number; repeats: number };

/** campaign(id): one campaign, its money, and where it stands on the view's clock. */
export type Campaign = {
  /** "C4" */
  id: string;
  creator: string;
  title: string;
  updatePrefix: string;
  goalAtto: string;
  pledgeBy: number;
  grace: number;
  openedAt: number;
  status: Status;
  phase: Phase;
  endedAt: number;
  raisedAtto: string;
  funded: boolean;
  nBackers: number;
  nPledges: number;
  nMilestones: number;
  nextMilestone: number;
  undeliveredBps: number;
  releasedAtto: string;
  feePoolAtto: string;
  refundedAtto: string;
  nRefunded: number;
  missedFrom: number;
  refundableAtto: string;
  /** the passbook balance: what the contract holds for this campaign right now */
  heldAtto: string;
  record: CampaignRecord;
  /** the view's own clock when it was read; 0 when the read had none */
  now: number;
  /** the browser's clock (the mock's, in mock mode) when the row was read: with `now`, the skew a page ticks with */
  readAt: number;
  /** only campaign(id) carries them; list rows leave them empty */
  milestones: Milestone[];
};

/** One backer of a campaign, from backers_of or pledges_of. */
export type Backing = {
  campaign: string;
  title: string;
  phase: Phase;
  backer: string;
  amountAtto: string;
  nPledges: number;
  firstAt: number;
  lastAt: number;
  refunded: boolean;
  refundAtto: string;
  refundedAt: number;
  refundDueAtto: string;
};

/** One claim of a milestone, from claims_of: which page, what the network found, where the fee went. */
export type Claim = {
  /** "K3" */
  id: string;
  campaign: string;
  milestone: number;
  url: string;
  finding: Finding;
  fp: string;
  repeatOf: string;
  feeTo: FeeTo;
  releasedAtto: string;
  at: number;
};

export type Credit = { address: string; creditAtto: string; claimFeeAtto: string; claims: number };

export type Paged<T> = { total: number; offset: number; limit: number; rows: T[] };

/** stats(): totals only. Amounts in atto. */
export type Stats = {
  campaigns: number;
  cancelled: number;
  missed: number;
  completed: number;
  backings: number;
  pledges: number;
  refunds: number;
  claims: number;
  delivered: number;
  notDelivered: number;
  unclear: number;
  repeats: number;
  heldAtto: string;
  pledgedAtto: string;
  releasedAtto: string;
  refundedAtto: string;
  feesBurnedAtto: string;
  creditAtto: string;
  depositedAtto: string;
  creditOutAtto: string;
  refusedPayments: number;
  returnedAtto: string;
};

/** rules(): the contract's own words, kept as it wrote them. */
export type Rules = Record<string, unknown>;

export type Votes = { agree: number; disagree: number; idle: number };

export type TxStatus = {
  /** PENDING | PROPOSING | COMMITTING | REVEALING | ACCEPTED | FINALIZED | CANCELED | UNDETERMINED | UNKNOWN */
  status: string;
  votes: Votes;
  /** null until votes exist */
  applied: boolean | null;
  /** finished with no majority: nothing was stored */
  undetermined: boolean;
  /** SUCCESS | ERROR | null */
  exec: string | null;
  /** FINISHED_WITH_RETURN | FINISHED_WITH_ERROR once final (Studio v0.123), else "" */
  execution: string;
  /** the contract's JSON return, if any */
  result: Record<string, unknown> | null;
  /** the decoded return or error text */
  message: string;
};

export type ReadResult<T> = { data: T; source: "chain" | "mock" };

/** The contract's write methods, by name. */
export type WriteFn = "open_campaign" | "cancel" | "miss" | "pledge" | "refund" | "deposit" | "withdraw" | "claim";

export type Arg = string | number;

/** One contract call, ready to sign: the method, its arguments in the contract's order, and the value sent. */
export type Call = { fn: WriteFn; args: Arg[]; value?: bigint };

/**
 * Whether the demo creator can act now, whose it is, its newest demo campaign and where that stands,
 * and exactly why not. `updates` says whether its update prefix can be built (pinned to a commit).
 */
export type DemoStatus = {
  online: boolean;
  creator: string;
  campaign: string;
  phase: Phase | "";
  pledgeBy: number;
  reason: string;
  updates: boolean;
  updatesReason: string;
};

/** What the demo creator answered when asked to act: a transaction hash, or why not. */
export type DemoAnswer = { ok: true; hash: string; fn: WriteFn } | { ok: false; reason: string; retryAfter?: number };
