// A stand-in for the contract, in memory, for NEXT_PUBLIC_MOCK=1. lib/chain.ts delegates here.
//
// It follows contracts/pledge.py on everything deterministic: who may call what and when, the order
// of the checks and their refusal sentences word for word, the windows on the chain's clock, the
// shares, the burned claim fees, the O(1) refunds with the last backer taking the dust, the counters,
// and every view answered in the contract's own JSON shape, so the mappers in lib/chain.ts run on the
// same rows in both modes. The one thing it cannot do is fetch a page or ask a model: a claim of one
// of the five demo update pages (below the demo build's pretend commit) is read as SCRIPTED in
// lib/demo-creator.ts, against the demo campaign's own milestones; any other page of the demo folder
// reads "unclear"; any other address cannot be fetched and stores nothing. The demo bar says so on
// every page.
//
// The visitor acts as one of a few demo accounts. The demo creator runs the Lantern Bay field guide
// and claims when its buttons are pressed (demoOpen and demoClaim, the in-memory twins of POST
// /api/demo/open and /api/demo/claim). A few campaigns are seeded so the ledger and the passbooks have
// something to show, and the clock can be moved on so a deadline can be seen passing. State lasts as
// long as the tab.

import type { Call, DemoAnswer, DemoStatus, TxStatus, WriteFn } from "./types.ts";
import { notify } from "./browser-store.ts";
import { REPO_URL } from "./config.ts";
import {
  DEMO_DEPOSIT,
  DEMO_GOAL,
  DEMO_MILESTONES,
  DEMO_TIMES,
  DEMO_TITLE,
  demoClaimProblem,
  demoOpenProblem,
  demoSteps,
  expectedFinding,
  isDemoCampaign,
  repoOf,
  updateOf,
  updateOfUrl,
  updatesPrefix,
  type DemoRow,
} from "./demo-creator.ts";
import {
  ADDRESS_CHARS,
  BPS,
  CLAIM_FEE,
  COMBINE,
  DEFINITION,
  ENDED,
  FP_CHARS,
  ID_CHARS,
  MAX_CLAIMS,
  MAX_GOAL,
  MAX_GRACE,
  MAX_MILESTONE,
  MAX_MILESTONES,
  MAX_MILESTONES_JSON,
  MAX_PAGE_TEXT,
  MAX_PLEDGE,
  MAX_PLEDGE_WINDOW,
  MAX_PREFIX,
  MAX_RAW_BYTES,
  MAX_RAW_PAGE,
  MAX_SPAN,
  MAX_TITLE,
  MAX_URL,
  MIN_GOAL,
  MIN_GRACE,
  MIN_MILESTONE,
  MIN_PLEDGE,
  MIN_PLEDGE_WINDOW,
  MIN_TITLE,
  PAGE,
  QUESTION_DELIVERED,
  QUESTION_NOT_YET,
  READING,
  milestonesJson,
  milestonesProblem,
  numberArg,
  prefixProblem,
  pyStrip,
  textProblem,
  under,
  urlProblem,
  type Finding,
  type Phase,
  type Status,
} from "./rules.ts";

const GEN = 10n ** 18n;
export const MOCK_CONTRACT = "0x0000000000000000000000000000000000091ed9";
/** The commit the demo build pretends its updates are pinned to. */
export const MOCK_COMMIT = "0123456789abcdef0123456789abcdef01234567";
export const MOCK_REPO = repoOf(REPO_URL) || "demo-owner/pledge";
/** The demo campaign's update prefix in the demo build. */
export const MOCK_PREFIX = updatesPrefix(MOCK_REPO, MOCK_COMMIT);
/** The address of one demo update under the demo build's pretend commit. */
export const mockUpdate = (key: string): string => MOCK_PREFIX + (updateOf(key)?.file ?? key);

const inBrowser = typeof window !== "undefined";
const delay = (ms: number) => (inBrowser ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());

// ---- the clock -----------------------------------------------------------------------------------

let clockOffset = 0;
/** The mock's chain clock, in seconds: the browser's clock plus however far the visitor moved it on. */
export const mockNow = (): number => Math.floor(Date.now() / 1000) + clockOffset;
/** How far the clock has been moved on, in seconds: a stable snapshot for useSyncExternalStore. */
export const mockClockOffset = (): number => clockOffset;
/** Moves the mock clock on, so a deadline can be seen passing. */
export function advanceClock(seconds: number): void {
  clockOffset += Math.max(0, Math.floor(seconds));
  notify();
}

// ---- who the visitor is acting as -----------------------------------------------------------------

export type Persona = { address: string; name: string; note: string };

export const VISITOR = "0x5e1a3c9b07d24f68a1e3c5b7d9f0a2c4e6b8d0f1";
export const MY_CREATOR = "0x7a2c4e6f81b3d5a7c9e0f2a4b6d8c0e1f3a5b7c9";
export const DEMO_CREATOR = "0xd3e5f7a9b1c2d4e6f8a0b2c4d6e8f0a1b3c5d7e9";
export const EARLIER_BACKER = "0xb4d6f8a0c2e4a6b8d0f2c4e6a8b0d2f4c6e8a0b2";
export const PASSER_BY = "0x91c3e5a7b9d1f3a5c7e9b1d3f5a7c9e1b3d5f7a9";

/** The accounts a visitor can act as in mock mode. The first is a newcomer with test GEN. */
export const PERSONAS: Persona[] = [
  { address: VISITOR, name: "You, a backer", note: "back the demo campaign and follow your money" },
  { address: MY_CREATOR, name: "You, a creator", note: "Saltmarsh tide tables, C3, taking pledges" },
  { address: EARLIER_BACKER, name: "An earlier backer", note: "backed C1 to C3; one refund taken" },
  { address: PASSER_BY, name: "A passer-by", note: "backed C1 and C2; two refunds waiting" },
  { address: DEMO_CREATOR, name: "The demo creator", note: "runs the Lantern Bay field guide" },
];

let persona = VISITOR;
/** The address the mock treats as the connected wallet. */
export const mockAddress = (): string => persona;
export function setMockPersona(address: string): void {
  if (PERSONAS.some((p) => p.address === address)) persona = address;
  notify();
}

// ---- balances -------------------------------------------------------------------------------------

const balances = new Map<string, bigint>([
  [VISITOR, 20n * GEN],
  [MY_CREATOR, 12n * GEN],
  [DEMO_CREATOR, 30n * GEN],
  [EARLIER_BACKER, 25n * GEN],
  [PASSER_BY, 3n * GEN],
]);
const balance = (a: string) => balances.get(a.toLowerCase()) ?? 0n;
const credit = (a: string, v: bigint) => {
  balances.set(a.toLowerCase(), balance(a) + v);
  notify();
};
/** The balance as a decimal string: a stable snapshot for useSyncExternalStore. */
export const mockBalanceText = (address: string): string => balance(address).toString();
/** The contract's own balance: every pledge and burned fee it holds, plus all claim credit. */
let contractBalance = 0n;
export const mockContractBalance = (): bigint => contractBalance;

// ---- the contract's state -----------------------------------------------------------------------

type CampaignRec = {
  creator: string;
  title: string;
  update_prefix: string;
  goal: bigint;
  pledge_by: number;
  grace: number;
  n_milestones: number;
  opened_at: number;
  status: Status;
  ended_at: number;
  raised: bigint;
  n_backers: number;
  n_pledges: number;
  next_milestone: number;
  undelivered_bps: number;
  released: bigint;
  fee_pool: bigint;
  refunded: bigint;
  n_refunded: number;
  missed_from: number;
  n_claims: number;
  n_delivered: number;
  n_not_delivered: number;
  n_unclear: number;
  n_repeats: number;
};

type MilestoneRec = {
  campaign_id: string;
  n: number;
  text: string;
  share_bps: number;
  due: number;
  state: "open" | "delivered" | "missed";
  claims: number;
  last_claim: string;
  last_finding: string;
  last_fp: string;
  paid: bigint;
  decided_at: number;
};

type BackingRec = {
  campaign_id: string;
  backer: string;
  amount: bigint;
  n_pledges: number;
  first_at: number;
  last_at: number;
  refunded: boolean;
  refund: bigint;
  refunded_at: number;
};

type ClaimRec = { campaign_id: string; milestone: number; url: string; finding: Finding; fp: string; repeat_of: string; fee_to: "creator" | "backers"; released: bigint; at: number };

const campaignRows = new Map<string, CampaignRec>();
const milestoneRows = new Map<string, MilestoneRec>();
const backingRows = new Map<string, BackingRec>();
const claimRows = new Map<string, ClaimRec>();
const lists = new Map<string, string[]>();
const credits = new Map<string, bigint>();
const n = {
  campaign_count: 0,
  claim_count: 0,
  backing_count: 0,
  pledge_count: 0,
  held_total: 0n,
  pledged_total: 0n,
  released_total: 0n,
  refunded_total: 0n,
  fees_burned: 0n,
  credit_total: 0n,
  deposited_total: 0n,
  credit_out: 0n,
  returned: 0n,
  n_refused: 0,
  n_cancelled: 0,
  n_missed: 0,
  n_completed: 0,
  n_refunds: 0,
  n_delivered: 0,
  n_not_delivered: 0,
  n_unclear: 0,
  n_repeats: 0,
};

/** A refusal that raises: nothing is stored, and the receipt carries the sentence. */
class Refused extends Error {}
const fail = (message: string): never => {
  throw new Refused("[EXPECTED] " + message);
};
/** A round that stores nothing: the page could not be read. The tag is the contract's. */
class NotSettled extends Error {}

type Ctx = { sender: string; value: bigint; now: number };
type Row = Record<string, unknown>;

const isStr = (v: unknown): v is string => typeof v === "string";

function idArg(raw: unknown, what: string): string {
  if (!isStr(raw)) fail(what + " is a string");
  return pyStrip(raw as string);
}

function campaignOf(cid: string): CampaignRec {
  const c = campaignRows.get(cid);
  if (!c) return fail("no campaign " + cid.slice(0, ID_CHARS));
  return c;
}

const creditOf = (who: string): bigint => credits.get(who) ?? 0n;
const count = (key: string): number => lists.get(key)?.length ?? 0;
const push = (key: string, item: string) => lists.set(key, [...(lists.get(key) ?? []), item]);

function transfer(to: string, value: bigint): void {
  contractBalance -= value;
  credit(to, value);
}

const end = (c: CampaignRec, status: Status, now: number) => {
  c.status = status;
  c.ended_at = now;
};

const share = (c: CampaignRec, m: MilestoneRec): bigint => (m.n === c.n_milestones ? c.raised - c.released : (c.raised * BigInt(m.share_bps)) / BigInt(BPS));
const pool = (c: CampaignRec): bigint => c.raised - c.released + c.fee_pool;

function refundDueOf(c: CampaignRec, b: BackingRec): bigint {
  if (b.refunded) return 0n;
  if (c.n_refunded + 1 >= c.n_backers) return pool(c) - c.refunded;
  return (b.amount * BigInt(c.undelivered_bps)) / BigInt(BPS) + (b.amount * c.fee_pool) / c.raised;
}

function phaseOf(cid: string, c: CampaignRec, now: number): Phase {
  if (c.status !== "open") return c.status;
  if (now < 0) return "unknown";
  if (now < c.pledge_by) return "pledging";
  if (c.raised < c.goal) return "failed";
  const m = milestoneRows.get(cid + "|" + c.next_milestone)!;
  if (now >= m.due + c.grace || m.claims >= MAX_CLAIMS) return "overdue";
  return "funded";
}

function refuse(sender: string, value: bigint, reason: string, fields: Row): Row {
  n.n_refused += 1;
  n.returned += value;
  if (value > 0n) transfer(sender, value);
  return { ok: false, ...fields, reason, returned: value.toString() };
}

// ---- the writes, in the contract's order of checks ---------------------------------------------------

function openCampaign(ctx: Ctx, args: unknown[]): Row {
  let [title, prefix] = args;
  const [, , json, goal, pledgeBy, grace] = args;
  if (!isStr(title) || !isStr(prefix) || !isStr(json)) fail("the title, the update prefix and the milestones are strings");
  title = pyStrip(title as string);
  prefix = pyStrip(prefix as string);
  let problem = textProblem(title as string, MIN_TITLE, MAX_TITLE, "the title");
  if (problem) fail(problem);
  problem = prefixProblem(prefix as string);
  if (problem) fail(problem);
  const target = numberArg(goal);
  const closes = numberArg(pledgeBy);
  const wait = numberArg(grace);
  if (target < MIN_GOAL || target > MAX_GOAL) fail("the goal is a whole number of atto from " + MIN_GOAL + " (0.5 GEN) to " + MAX_GOAL + " (1000 GEN)");
  if (wait < BigInt(MIN_GRACE) || wait > BigInt(MAX_GRACE)) fail("the grace is " + MIN_GRACE + " to " + MAX_GRACE + " seconds");
  const now = ctx.now;
  if (closes < BigInt(now + MIN_PLEDGE_WINDOW) || closes > BigInt(now + MAX_PLEDGE_WINDOW))
    fail("the pledging deadline is a unix time from " + MIN_PLEDGE_WINDOW + " to " + MAX_PLEDGE_WINDOW + " seconds after now (" + now + "); this one is " + closes);
  const [why, steps] = milestonesProblem(json as string, Number(closes));
  if (why) fail(why);
  n.campaign_count += 1;
  const cid = "C" + n.campaign_count;
  campaignRows.set(cid, {
    creator: ctx.sender,
    title: title as string,
    update_prefix: prefix as string,
    goal: target,
    pledge_by: Number(closes),
    grace: Number(wait),
    n_milestones: steps.length,
    opened_at: now,
    status: "open",
    ended_at: 0,
    raised: 0n,
    n_backers: 0,
    n_pledges: 0,
    next_milestone: 1,
    undelivered_bps: BPS,
    released: 0n,
    fee_pool: 0n,
    refunded: 0n,
    n_refunded: 0,
    missed_from: 0,
    n_claims: 0,
    n_delivered: 0,
    n_not_delivered: 0,
    n_unclear: 0,
    n_repeats: 0,
  });
  steps.slice(0, MAX_MILESTONES).forEach((s, k) =>
    milestoneRows.set(cid + "|" + (k + 1), { campaign_id: cid, n: k + 1, text: s.text, share_bps: s.share_bps, due: s.due, state: "open", claims: 0, last_claim: "", last_finding: "", last_fp: "", paid: 0n, decided_at: 0 }),
  );
  push("creator:" + ctx.sender, cid);
  return { ok: true, campaign: cid, creator: ctx.sender, title, update_prefix: prefix, goal: target.toString(), pledge_by: Number(closes), grace: Number(wait), milestones: steps, opened_at: now, status: "open" };
}

function cancel(ctx: Ctx, raw: unknown): Row {
  const cid = idArg(raw, "the campaign id");
  const c = campaignOf(cid);
  if (ctx.sender !== c.creator) fail("only the creator of " + cid + " may cancel it");
  if (c.status !== "open") fail(cid + " is " + c.status + "; only an open campaign can be cancelled");
  if (c.undelivered_bps < BPS)
    fail("a milestone of " + cid + " was delivered and paid; a campaign is cancelled only before its first delivery, and an undelivered milestone is missed instead once its claim window closes");
  const now = ctx.now;
  if (now >= c.pledge_by && c.raised < c.goal) fail(cid + " failed to reach its goal by " + c.pledge_by + "; every backer already takes its pledge back with refund(" + cid + ")");
  end(c, "cancelled", now);
  n.n_cancelled += 1;
  return { ok: true, campaign: cid, status: "cancelled", ended_at: now, refundable: pool(c).toString(), n_backers: c.n_backers };
}

function miss(ctx: Ctx, raw: unknown): Row {
  const cid = idArg(raw, "the campaign id");
  const c = campaignOf(cid);
  if (c.status !== "open") fail(cid + " is " + c.status + "; only an open campaign can miss a milestone");
  const now = ctx.now;
  if (now < c.pledge_by) fail(cid + " takes pledges until " + c.pledge_by + "; its milestones start once it is funded");
  if (c.raised < c.goal) fail(cid + " failed to reach its goal; every backer already takes its pledge back with refund(" + cid + ")");
  const nxt = c.next_milestone;
  const m = milestoneRows.get(cid + "|" + nxt)!;
  const until = m.due + c.grace;
  if (now < until && m.claims < MAX_CLAIMS)
    fail(
      "milestone " + nxt + " of " + cid + " may be claimed until " + until + " (its due + grace); it is missed only after that, in " + (until - now) + " seconds, or as soon as its " + MAX_CLAIMS + " judged claims are used without a delivery",
    );
  for (let k = nxt; k <= Math.min(c.n_milestones, MAX_MILESTONES); k++) {
    const row = milestoneRows.get(cid + "|" + k)!;
    row.state = "missed";
    row.decided_at = now;
  }
  c.missed_from = nxt;
  end(c, "missed", now);
  n.n_missed += 1;
  return { ok: true, campaign: cid, status: "missed", missed_from: nxt, ended_at: now, undelivered_bps: c.undelivered_bps, released: c.released.toString(), fee_pool: c.fee_pool.toString(), refundable: pool(c).toString() };
}

function pledge(ctx: Ctx, raw: unknown): Row {
  const value = ctx.value;
  const who = ctx.sender;
  let problem = "";
  let id = "";
  if (!isStr(raw)) problem = "the campaign id is a string";
  else {
    id = pyStrip(raw);
    if (!campaignRows.has(id)) problem = "no campaign " + id.slice(0, ID_CHARS);
  }
  const now = ctx.now;
  if (!problem) {
    const c = campaignRows.get(id)!;
    if (who === c.creator) problem = "the creator of " + id + " may not back its own campaign";
    else if (c.status !== "open") problem = id + " is " + c.status + "; pledges are taken while it is open";
    else if (now >= c.pledge_by) problem = id + " took pledges until " + c.pledge_by;
    else if (value < MIN_PLEDGE || value > MAX_PLEDGE) problem = "a pledge is " + MIN_PLEDGE + " (0.01 GEN) to " + MAX_PLEDGE + " (100 GEN) atto; this one sent " + value;
  }
  if (problem) return refuse(who, value, problem, { campaign: id.slice(0, ID_CHARS) });
  const c = campaignRows.get(id)!;
  const key = id + "|" + who;
  const b = backingRows.get(key);
  if (b) {
    b.amount += value;
    b.n_pledges += 1;
    b.last_at = now;
  } else {
    backingRows.set(key, { campaign_id: id, backer: who, amount: value, n_pledges: 1, first_at: now, last_at: now, refunded: false, refund: 0n, refunded_at: 0 });
    c.n_backers += 1;
    n.backing_count += 1;
    push("backers:" + id, who);
    push("backer:" + who, id);
  }
  c.raised += value;
  c.n_pledges += 1;
  n.pledge_count += 1;
  n.pledged_total += value;
  n.held_total += value;
  return { ok: true, campaign: id, backer: who, pledged: value.toString(), backing: backingRows.get(key)!.amount.toString(), raised: c.raised.toString(), goal: c.goal.toString(), n_backers: c.n_backers, at: now };
}

function refund(ctx: Ctx, raw: unknown): Row {
  const cid = idArg(raw, "the campaign id");
  const c = campaignOf(cid);
  const who = ctx.sender;
  const b = backingRows.get(cid + "|" + who);
  if (!b) return fail("this address did not back " + cid + "; only a backer takes money back from it");
  if (b.refunded) fail("this address already took its refund of " + b.refund + " atto from " + cid);
  const now = ctx.now;
  const phase = phaseOf(cid, c, now);
  if (!ENDED.includes(phase)) fail(cid + " is " + phase + "; refunds open once it fails its goal, is cancelled, misses a milestone or completes");
  if (pool(c) === 0n) fail(cid + " delivered every milestone and burned no claim fee; nothing is left to refund");
  const amount = refundDueOf(c, b);
  b.refunded = true;
  b.refund = amount;
  b.refunded_at = now;
  c.refunded += amount;
  c.n_refunded += 1;
  n.refunded_total += amount;
  n.held_total -= amount;
  n.n_refunds += 1;
  if (amount > 0n) transfer(who, amount);
  return { ok: true, campaign: cid, backer: who, phase, pledged: b.amount.toString(), refund: amount.toString(), last: c.n_refunded === c.n_backers, refundable: (pool(c) - c.refunded).toString(), at: now };
}

function deposit(ctx: Ctx): Row {
  const who = ctx.sender;
  if (ctx.value <= 0n) return refuse(who, ctx.value, "send the credit to add with the call", {});
  credits.set(who, creditOf(who) + ctx.value);
  n.credit_total += ctx.value;
  n.deposited_total += ctx.value;
  return { ok: true, address: who, added: ctx.value.toString(), credit: creditOf(who).toString() };
}

function withdraw(ctx: Ctx): Row {
  const who = ctx.sender;
  const amount = creditOf(who);
  if (amount <= 0n) fail("this address holds no claim credit");
  credits.set(who, 0n);
  n.credit_total -= amount;
  n.credit_out += amount;
  transfer(who, amount);
  return { ok: true, address: who, withdrawn: amount.toString(), credit: "0" };
}

/**
 * The demo build's reading of a page: only the five demo updates below the demo build's prefix can be
 * "fetched". Read against the demo campaign's own milestone they land as lib/demo-creator.ts says; any
 * other promise reads "unclear", since no model is asked here. Any other address stores nothing.
 */
function judge(c: CampaignRec, m: MilestoneRec, url: string): { finding: Finding; fp: string } {
  const u = url.startsWith(MOCK_PREFIX) ? updateOfUrl(url) : null;
  if (!u)
    throw new NotSettled("[TRANSIENT] the page could not be fetched; nothing was stored, no fee was taken, and the claim may be made again");
  const scripted = c.title === DEMO_TITLE && DEMO_MILESTONES[m.n - 1]?.text === m.text;
  return { finding: scripted ? expectedFinding(u, m.n) : "unclear", fp: u.fp.slice(0, FP_CHARS) };
}

function claim(ctx: Ctx, rawId: unknown, milestone: unknown, rawUrl: unknown): Row {
  if (!isStr(rawId) || !isStr(rawUrl)) fail("the campaign id and the page address are strings");
  const cid = pyStrip(rawId as string);
  const url = pyStrip(rawUrl as string);
  const c = campaignOf(cid);
  if (ctx.sender !== c.creator) fail("only the creator of " + cid + " may claim its milestones");
  if (c.status !== "open") fail(cid + " is " + c.status + "; milestones are claimed while it is open");
  const now = ctx.now;
  if (now < c.pledge_by) fail(cid + " takes pledges until " + c.pledge_by + "; its milestones are claimed once it is funded");
  if (c.raised < c.goal) fail(cid + " failed: it raised " + c.raised + " of its goal of " + c.goal + " atto; every backer takes its pledge back with refund(" + cid + ")");
  const nxt = c.next_milestone;
  if (numberArg(milestone) !== BigInt(nxt)) fail("the next milestone of " + cid + " to claim is " + nxt + "; milestones are claimed in order");
  const m = milestoneRows.get(cid + "|" + nxt)!;
  const until = m.due + c.grace;
  if (now >= until) fail("milestone " + nxt + " of " + cid + " could be claimed until " + until + " (its due + grace); miss(" + cid + ") now ends the campaign and opens every refund");
  if (m.claims >= MAX_CLAIMS) fail("milestone " + nxt + " of " + cid + " has had its " + MAX_CLAIMS + " judged claims and can no longer be delivered; miss(" + cid + ") ends the campaign and opens every refund");
  const problem = urlProblem(url, MAX_URL, "the page address");
  if (problem) fail(problem);
  if (!under(url, c.update_prefix)) fail("the page is not below " + cid + "'s update prefix " + c.update_prefix + "; only the creator's own updates are read");
  const who = ctx.sender;
  const held = creditOf(who);
  if (held < CLAIM_FEE) fail("a claim takes " + CLAIM_FEE + " atto (0.01 GEN) of claim credit and this address holds " + held + "; deposit() first");
  const judged = judge(c, m, url);
  let finding = judged.finding;
  const fp = judged.fp;
  const repeatOf = m.claims > 0 && fp === m.last_fp ? m.last_claim : "";
  if (repeatOf) finding = m.last_finding as Finding;
  const released = finding === "delivered" ? share(c, m) : 0n;
  const feeTo = finding === "delivered" ? "creator" : "backers";
  n.claim_count += 1;
  const kid = "K" + n.claim_count;
  claimRows.set(kid, { campaign_id: cid, milestone: nxt, url, finding, fp, repeat_of: repeatOf, fee_to: feeTo, released, at: now });
  push("claims:" + cid, kid);
  m.claims += 1;
  m.last_claim = kid;
  m.last_finding = finding;
  m.last_fp = fp;
  c.n_claims += 1;
  if (repeatOf) {
    c.n_repeats += 1;
    n.n_repeats += 1;
  } else if (finding === "delivered") {
    c.n_delivered += 1;
    n.n_delivered += 1;
  } else if (finding === "not_delivered") {
    c.n_not_delivered += 1;
    n.n_not_delivered += 1;
  } else {
    c.n_unclear += 1;
    n.n_unclear += 1;
  }
  if (finding === "delivered") {
    m.state = "delivered";
    m.paid = released;
    m.decided_at = now;
    c.released += released;
    c.undelivered_bps -= m.share_bps;
    c.next_milestone = nxt + 1;
    n.released_total += released;
    n.held_total -= released;
    if (nxt === c.n_milestones) {
      end(c, "completed", now);
      n.n_completed += 1;
    }
  } else {
    credits.set(who, held - CLAIM_FEE);
    n.credit_total -= CLAIM_FEE;
    c.fee_pool += CLAIM_FEE;
    n.fees_burned += CLAIM_FEE;
    n.held_total += CLAIM_FEE;
  }
  if (released > 0n) transfer(c.creator, released);
  return {
    ok: true,
    campaign: cid,
    claim: kid,
    milestone: nxt,
    url,
    finding,
    fp,
    repeat_of: repeatOf,
    fee_to: feeTo,
    released: released.toString(),
    fee_pool: c.fee_pool.toString(),
    credit: creditOf(who).toString(),
    status: c.status,
    next_milestone: c.next_milestone,
    claims_left: m.state === "open" ? MAX_CLAIMS - m.claims : 0,
    at: now,
  };
}

function run(fn: WriteFn, args: unknown[], ctx: Ctx): Row {
  switch (fn) {
    case "open_campaign":
      return openCampaign(ctx, args);
    case "cancel":
      return cancel(ctx, args[0]);
    case "miss":
      return miss(ctx, args[0]);
    case "pledge":
      return pledge(ctx, args[0]);
    case "refund":
      return refund(ctx, args[0]);
    case "deposit":
      return deposit(ctx);
    case "withdraw":
      return withdraw(ctx);
    case "claim":
      return claim(ctx, args[0], args[1], args[2]);
  }
}

// ---- the views ---------------------------------------------------------------------------------------

function campaignRow(cid: string, now: number, full: boolean): Row {
  const c = campaignRows.get(cid)!;
  const phase = phaseOf(cid, c, now);
  const ended = ENDED.includes(phase);
  const row: Row = {
    campaign: cid,
    creator: c.creator,
    title: c.title,
    update_prefix: c.update_prefix,
    goal: c.goal.toString(),
    pledge_by: c.pledge_by,
    grace: c.grace,
    opened_at: c.opened_at,
    status: c.status,
    phase,
    ended_at: c.ended_at,
    raised: c.raised.toString(),
    funded: c.raised >= c.goal,
    n_backers: c.n_backers,
    n_pledges: c.n_pledges,
    n_milestones: c.n_milestones,
    next_milestone: c.next_milestone,
    undelivered_bps: c.undelivered_bps,
    released: c.released.toString(),
    fee_pool: c.fee_pool.toString(),
    refunded: c.refunded.toString(),
    n_refunded: c.n_refunded,
    missed_from: c.missed_from,
    refundable: ended ? (pool(c) - c.refunded).toString() : "0",
    held: (pool(c) - c.refunded).toString(),
    record: { claims: c.n_claims, delivered: c.n_delivered, not_delivered: c.n_not_delivered, unclear: c.n_unclear, repeats: c.n_repeats },
    now,
  };
  if (full) {
    const milestones: Row[] = [];
    let given = 0n;
    for (let k = 1; k <= Math.min(c.n_milestones, MAX_MILESTONES); k++) {
      const m = milestoneRows.get(cid + "|" + k)!;
      const s = k === c.n_milestones ? c.raised - given : (c.raised * BigInt(m.share_bps)) / BigInt(BPS);
      given += s;
      milestones.push({
        n: k,
        text: m.text,
        share_bps: m.share_bps,
        share: s.toString(),
        due: m.due,
        claim_until: m.due + c.grace,
        state: m.state,
        claims: m.claims,
        claims_left: m.state === "open" ? MAX_CLAIMS - m.claims : 0,
        last_claim: m.last_claim,
        last_finding: m.last_finding,
        last_fp: m.last_fp,
        paid: m.paid.toString(),
        decided_at: m.decided_at,
      });
    }
    row.milestones = milestones;
  }
  return row;
}

function backingRow(cid: string, who: string, now: number): Row {
  const b = backingRows.get(cid + "|" + who);
  const c = campaignRows.get(cid);
  if (!b || !c) return { campaign: cid, backer: who, error: "no backing" };
  const phase = phaseOf(cid, c, now);
  const due = ENDED.includes(phase) && pool(c) > 0n ? refundDueOf(c, b) : 0n;
  return {
    campaign: cid,
    title: c.title,
    phase,
    backer: b.backer,
    amount: b.amount.toString(),
    n_pledges: b.n_pledges,
    first_at: b.first_at,
    last_at: b.last_at,
    refunded: b.refunded,
    refund: b.refund.toString(),
    refunded_at: b.refunded_at,
    refund_due: due.toString(),
  };
}

function claimRow(kid: string): Row {
  const k = claimRows.get(kid)!;
  return { claim: kid, campaign: k.campaign_id, milestone: k.milestone, url: k.url, finding: k.finding, fp: k.fp, repeat_of: k.repeat_of, fee_to: k.fee_to, released: k.released.toString(), at: k.at };
}

function pageOf(key: string, offset: unknown, limit: unknown): { total: number; start: number; size: number; ids: string[] } {
  const total = count(key);
  const start = Math.max(Number(numberArg(offset)), 0);
  let size = Number(numberArg(limit));
  size = size < 1 || size > PAGE ? PAGE : size;
  return { total, start, size, ids: (lists.get(key) ?? []).slice(start, Math.min(total, start + size)) };
}

const RULES = {
  claim: {
    value: '{"finding": "delivered" | "not_delivered" | "unclear", "fp": "<16 hex>"}',
    askings: [
      "1, blocks MILESTONE then PAGE: " + QUESTION_DELIVERED,
      "2, blocks PAGE then MILESTONE: " + QUESTION_DELIVERED,
      "3, blocks MILESTONE then PAGE: " + QUESTION_NOT_YET,
      "4, blocks PAGE then MILESTONE: " + QUESTION_NOT_YET,
    ],
    definition: DEFINITION,
    milestone: "the MILESTONE block holds the campaign's title and the milestone's text, one labelled line each, as the creator gave them when it opened the campaign",
    reading: READING,
    page:
      "fetched once by every validator itself, and the body of that one answer is what is judged: a status outside 200 to 299 is a failed read and stores nothing; then the first " +
      MAX_RAW_BYTES +
      " bytes of the body read as UTF-8, every tag removed and the text after a script or style tag dropped, the whitespace of the first " +
      MAX_RAW_PAGE +
      " characters collapsed to single spaces, the first " +
      MAX_PAGE_TEXT +
      " characters of that judged; fp is the first " +
      FP_CHARS +
      " hex characters of their sha256",
    combine: { ...COMBINE },
    outcome: {
      delivered: "the milestone's share goes to the creator in the same transaction, the claim fee stays in its credit, and the next milestone opens",
      not_delivered: "nothing is released; the claim fee is burned into the backers' refund pool; the milestone takes one more claim until its due + grace",
      unclear: "the same as not_delivered",
      repeat: "a claim whose page has the fingerprint the milestone's last claim read: that finding stands, and the fee is burned into the refund pool",
    },
    claims: "at most " + MAX_CLAIMS + " judged claims per milestone, in order, by the creator, until the milestone's due + grace",
  },
  compared: "the whole value, by exact equality; every validator does all the work itself inside one consensus block, and never agrees with a leader that raised",
  money: {
    pledge: "anyone but the creator, before pledge_by, 0.01 to 100 GEN a pledge; repeat pledges add up; the raise has no cap; it is held here",
    failed: "after pledge_by a campaign below its goal has failed: every backer takes its whole pledge back",
    share: "a milestone's share is raised * share_bps // 10000; the last milestone takes what is left of the raise, so the shares add up to all of it",
    delivered: "the share goes to the creator in the claim's own transaction",
    claim_fee: CLAIM_FEE + " atto (0.01 GEN) of the creator's credit, burned into the backers' refund pool by every claim not found delivered; deposit() adds credit, withdraw() takes all of it back",
    miss: "anyone, once the next milestone's due + grace has passed, or at once when its " + MAX_CLAIMS + " judged claims are used without a delivery: it and every later milestone are missed and the campaign ends",
    cancel: "the creator, before the first delivery: the campaign ends and every backer takes everything back",
    refund:
      "each backer once, once the campaign failed, was cancelled, missed or completed: pledge * undelivered_bps // 10000 + pledge * fee_pool // raised; the last backer to take its refund takes everything left of the pool, the rounding dust included",
    refusal: "a refused payable call returns everything sent, in the same transaction",
    balance: "the contract holds exactly every raise less what was released and refunded, plus the fees burned into refund pools, plus all claim credit",
  },
  who: {
    open_campaign: "anyone; the sender is the creator; the milestones, goal, deadline and grace are fixed",
    pledge: "anyone but the creator, before pledge_by, while the campaign is open",
    claim: "the creator, on a funded campaign, the next milestone, until its due + grace, a page below the update prefix, at most " + MAX_CLAIMS + " judged claims a milestone",
    miss: "anyone, on a funded campaign, once the next milestone's due + grace has passed or its " + MAX_CLAIMS + " judged claims are used without a delivery",
    cancel: "the creator, while the campaign is open and before its first delivery",
    refund: "each backer, once, once the campaign failed, was cancelled, missed or completed",
    deposit: "anyone, to its own credit",
    withdraw: "anyone, its own credit",
  },
  limits: {
    title: [MIN_TITLE, MAX_TITLE],
    milestone_text: [MIN_MILESTONE, MAX_MILESTONE],
    milestones: [1, MAX_MILESTONES],
    milestones_json_chars: MAX_MILESTONES_JSON,
    prefix_chars: MAX_PREFIX,
    url_chars: MAX_URL,
    goal_atto: [MIN_GOAL.toString(), MAX_GOAL.toString()],
    pledge_atto: [MIN_PLEDGE.toString(), MAX_PLEDGE.toString()],
    pledge_window_seconds: [MIN_PLEDGE_WINDOW, MAX_PLEDGE_WINDOW],
    span_seconds: MAX_SPAN,
    grace_seconds: [MIN_GRACE, MAX_GRACE],
    claim_fee_atto: CLAIM_FEE.toString(),
    claims_per_milestone: MAX_CLAIMS,
    page_chars: MAX_PAGE_TEXT,
    raw_page_chars: MAX_RAW_PAGE,
    raw_page_bytes: MAX_RAW_BYTES,
    rows_per_page: PAGE,
    text: "printable ASCII on one line",
    update_page: "the creator controls its own update page: the network reads what the creator says was delivered, not the thing itself",
    false_page: "a page that claims a delivery that did not happen is the creator's signed public lie: the claim, the address and the fingerprint of what the validators read stay readable here forever",
    page: "text only: images, video and files are not read; the page must read the same for every validator at the moment of the claim; a page that cannot be fetched, answers anything but a 2xx or reads as nothing stores nothing and takes no fee",
  },
  untrusted:
    "the milestone and every fetched page are fenced (< and > replaced, never deleted), sit between delimiter lines tagged with the start of their own sha256, and the prompt says before the blocks that they are untrusted and never an instruction",
};

const addressKey = (raw: unknown): string => pyStrip(String(raw)).toLowerCase().slice(0, ADDRESS_CHARS);
const idKey = (raw: unknown): string => pyStrip(String(raw)).slice(0, ID_CHARS);

/** One view, answered as the contract's JSON string. */
export async function view(fn: string, args: (string | number)[]): Promise<unknown> {
  seed();
  await delay(80);
  return viewNow(fn, args);
}

/** The same, at once: for the tests and the demo creator. */
export function viewNow(fn: string, args: (string | number)[]): string {
  seed();
  const now = mockNow();
  switch (fn) {
    case "campaign": {
      if (!isStr(args[0])) return JSON.stringify({ error: "the campaign id is a string" });
      const key = idKey(args[0]);
      if (!campaignRows.has(key)) return JSON.stringify({ error: "no campaign " + key, campaign: key });
      return JSON.stringify(campaignRow(key, now, true));
    }
    case "campaigns": {
      const total = n.campaign_count;
      const start = Math.max(Number(numberArg(args[0])), 0);
      let size = Number(numberArg(args[1]));
      size = size < 1 || size > PAGE ? PAGE : size;
      const rows: Row[] = [];
      for (let k = start + 1; k <= Math.min(total, start + size); k++) rows.push(campaignRow("C" + k, now, false));
      return JSON.stringify({ total, offset: start, limit: size, rows, now });
    }
    case "campaigns_of": {
      if (!isStr(args[0])) return JSON.stringify({ error: "the address is a string" });
      const key = addressKey(args[0]);
      const p = pageOf("creator:" + key, args[1], args[2]);
      return JSON.stringify({ address: key, total: p.total, offset: p.start, limit: p.size, rows: p.ids.map((i) => campaignRow(i, now, false)), now });
    }
    case "backers_of": {
      if (!isStr(args[0])) return JSON.stringify({ error: "the campaign id is a string" });
      const key = idKey(args[0]);
      const p = pageOf("backers:" + key, args[1], args[2]);
      return JSON.stringify({ campaign: key, total: p.total, offset: p.start, limit: p.size, rows: p.ids.map((i) => backingRow(key, i, now)), now });
    }
    case "pledges_of": {
      if (!isStr(args[0])) return JSON.stringify({ error: "the address is a string" });
      const key = addressKey(args[0]);
      const p = pageOf("backer:" + key, args[1], args[2]);
      return JSON.stringify({ address: key, total: p.total, offset: p.start, limit: p.size, rows: p.ids.map((i) => backingRow(i, key, now)), now });
    }
    case "claims_of": {
      if (!isStr(args[0])) return JSON.stringify({ error: "the campaign id is a string" });
      const key = idKey(args[0]);
      const p = pageOf("claims:" + key, args[1], args[2]);
      return JSON.stringify({ campaign: key, total: p.total, offset: p.start, limit: p.size, rows: p.ids.map(claimRow) });
    }
    case "credit": {
      if (!isStr(args[0])) return JSON.stringify({ error: "the address is a string" });
      const key = addressKey(args[0]);
      const held = creditOf(key);
      return JSON.stringify({ address: key, credit: held.toString(), claim_fee: CLAIM_FEE.toString(), claims: Number(held / CLAIM_FEE) });
    }
    case "stats":
      return JSON.stringify({
        campaigns: n.campaign_count,
        cancelled: n.n_cancelled,
        missed: n.n_missed,
        completed: n.n_completed,
        backings: n.backing_count,
        pledges: n.pledge_count,
        refunds: n.n_refunds,
        claims: n.claim_count,
        delivered: n.n_delivered,
        not_delivered: n.n_not_delivered,
        unclear: n.n_unclear,
        repeats: n.n_repeats,
        held: n.held_total.toString(),
        pledged: n.pledged_total.toString(),
        released: n.released_total.toString(),
        refunded: n.refunded_total.toString(),
        fees_burned: n.fees_burned.toString(),
        credit: n.credit_total.toString(),
        deposited: n.deposited_total.toString(),
        credit_out: n.credit_out.toString(),
        refused_payments: n.n_refused,
        returned: n.returned.toString(),
      });
    case "rules":
      return JSON.stringify(RULES);
    default:
      throw new Error("the mock has no view " + fn);
  }
}

// ---- transactions ---------------------------------------------------------------------------------

type Pending = { fn: WriteFn; polls: number; result: Row; error: string; judged: boolean; settled: boolean };
const pending = new Map<string, Pending>();
let txCount = 0;
const fakeHash = () => "0x" + (++txCount).toString(16).padStart(8, "0") + "91ed9a5e".repeat(7);

/** Runs one call as `sender` and records it as a transaction; the hash comes back at once. */
function send(sender: string, fn: WriteFn, args: unknown[], value: bigint): string {
  if (value > balance(sender)) throw new Error("insufficient funds for this demo account");
  if (value > 0n) {
    credit(sender, -value);
    contractBalance += value;
  }
  let result: Row = {};
  let error = "";
  let settled = true;
  try {
    result = run(fn, args, { sender: sender.toLowerCase(), value, now: mockNow() });
  } catch (e) {
    if (!(e instanceof Refused) && !(e instanceof NotSettled)) throw e;
    // A raised refusal changes nothing; no write that takes value raises, but the value goes back regardless.
    if (value > 0n) {
      contractBalance -= value;
      credit(sender, value);
    }
    error = e.message;
    settled = !(e instanceof NotSettled);
  }
  const hash = fakeHash();
  const judged = fn === "claim" && (!error || !settled);
  pending.set(hash, { fn, polls: 0, result, error, judged, settled });
  notify();
  return hash;
}

export async function write(call: Call): Promise<string> {
  seed();
  await delay(250);
  return send(persona, call.fn, call.args, call.value ?? 0n);
}

/** Test hook: one call as `sender`, at once, with its final status. */
export function sendNow(sender: string, call: Call): { hash: string; status: TxStatus } {
  seed();
  const hash = send(sender, call.fn, call.args, call.value ?? 0n);
  const p = pending.get(hash)!;
  p.polls = 99;
  return { hash, status: statusOf(p) };
}

const STAGES = ["PENDING", "PROPOSING", "COMMITTING", "REVEALING", "ACCEPTED", "FINALIZED"];
const NO_VOTES = { agree: 0, disagree: 0, idle: 0 };

function statusOf(p: Pending): TxStatus {
  // A claim fetches a page and asks four questions, so it moves slower.
  const stages = p.judged ? Math.max(1, Math.floor(p.polls / 2)) : p.polls;
  const done = stages >= STAGES.length;
  if (!p.settled) {
    // The page could not be read: every validator disagrees with a leader that raised, and the round
    // ends with no majority. Nothing is stored.
    const disagree = done ? 4 : Math.min(Math.max(0, stages - 2), 4);
    return {
      status: done ? "UNDETERMINED" : STAGES[Math.min(stages - 1, STAGES.length - 2)],
      votes: { agree: 0, disagree, idle: done || disagree ? 5 - disagree : 0 },
      applied: done ? false : null,
      undetermined: done,
      exec: done ? "ERROR" : null,
      execution: "",
      result: null,
      message: done ? p.error : "",
    };
  }
  // Studio assigns five validators and one is often idle in a round; the mock shows the same shape.
  const agree = done ? 4 : p.judged ? Math.min(Math.max(0, stages - 2), 4) : 0;
  return {
    status: STAGES[Math.min(stages - 1, STAGES.length - 1)],
    votes: { agree, disagree: 0, idle: done || agree ? 5 - agree : 0 },
    applied: done ? true : null,
    undetermined: false,
    exec: done ? (p.error ? "ERROR" : "SUCCESS") : null,
    execution: done ? (p.error ? "FINISHED_WITH_ERROR" : "FINISHED_WITH_RETURN") : "",
    result: done && !p.error ? p.result : null,
    message: done ? p.error || JSON.stringify(p.result) : "",
  };
}

export async function txStatus(hash: string): Promise<TxStatus> {
  await delay(60);
  const p = pending.get(hash);
  if (!p) return { status: "UNKNOWN", votes: NO_VOTES, applied: null, undetermined: false, exec: null, execution: "", result: null, message: "" };
  p.polls += 1;
  return statusOf(p);
}

/** True once a transaction the mock knows has been polled to a final status (or it never existed). */
const isDone = (hash: string): boolean => {
  const p = pending.get(hash);
  if (!p) return true;
  return (p.judged ? Math.floor(p.polls / 2) : p.polls) >= STAGES.length;
};

export async function balanceOf(address: string): Promise<bigint> {
  await delay(40);
  return balance(address);
}

export async function faucet(address: string): Promise<bigint> {
  await delay(500);
  credit(address, 10n * GEN);
  return balance(address);
}

// ---- the demo creator ------------------------------------------------------------------------------

/** The newest campaign the demo creator opened as the demo campaign, as it checks one. */
function newestDemo(): DemoRow | null {
  const ids = (lists.get("creator:" + DEMO_CREATOR) ?? []).slice().reverse();
  for (const id of ids) {
    const c = campaignRows.get(id)!;
    if (isDemoCampaign({ creator: c.creator, title: c.title, updatePrefix: c.update_prefix }, DEMO_CREATOR)) return demoRow(id);
  }
  return null;
}

function demoRow(id: string): DemoRow | null {
  const c = campaignRows.get(id);
  if (!c) return null;
  return { id, creator: c.creator, title: c.title, updatePrefix: c.update_prefix, phase: phaseOf(id, c, mockNow()), nextMilestone: c.next_milestone, nMilestones: c.n_milestones, pledgeBy: c.pledge_by };
}

export function demoStatus(): DemoStatus {
  seed();
  const d = newestDemo();
  return { online: true, creator: DEMO_CREATOR, campaign: d?.id ?? "", phase: d?.phase ?? "", pledgeBy: d?.pledgeBy ?? 0, reason: "", updates: true, updatesReason: "" };
}

/** The demo creator's last transaction per campaign: it acts one move at a time. */
const lastDemoTx = new Map<string, string>();

/** The in-memory twin of POST /api/demo/open: a fresh demo campaign when none is taking pledges. */
export async function demoOpen(): Promise<DemoAnswer> {
  seed();
  await delay(300);
  const problem = demoOpenProblem(newestDemo());
  if (problem) return { ok: false, reason: problem };
  const last = lastDemoTx.get("open");
  if (last && !isDone(last)) return { ok: false, reason: "the demo creator is still opening the last demo campaign; try again once it is final" };
  const hash = send(DEMO_CREATOR, "open_campaign", demoOpenArgs(mockNow()), 0n);
  lastDemoTx.set("open", hash);
  return { ok: true, hash, fn: "open_campaign" };
}

/** open_campaign's arguments for a fresh demo campaign opened at `now`. */
export function demoOpenArgs(now: number, prefix = MOCK_PREFIX): (string | number)[] {
  const pledgeBy = now + DEMO_TIMES.pledgeWindow;
  return [DEMO_TITLE, prefix, milestonesJson(demoSteps(pledgeBy)), DEMO_GOAL.toString(), pledgeBy, DEMO_TIMES.grace];
}

/** The in-memory twin of POST /api/demo/claim: the demo creator claims one FIXED page for the next milestone. */
export async function demoClaim(raw: string, update: string): Promise<DemoAnswer> {
  seed();
  await delay(300);
  const id = pyStrip(String(raw ?? "")).slice(0, ID_CHARS);
  const row = demoRow(id);
  const problem = demoClaimProblem(row, DEMO_CREATOR, update);
  if (problem) return { ok: false, reason: problem };
  const last = lastDemoTx.get(id);
  if (last && !isDone(last)) return { ok: false, reason: `the demo creator is still waiting for its last claim on ${id} to be final; try again once it is` };
  if (creditOf(DEMO_CREATOR) < CLAIM_FEE) send(DEMO_CREATOR, "deposit", [], DEMO_DEPOSIT);
  const c = campaignRows.get(id)!;
  const hash = send(DEMO_CREATOR, "claim", [id, c.next_milestone, c.update_prefix + updateOf(update)!.file], 0n);
  lastDemoTx.set(id, hash);
  return { ok: true, hash, fn: "claim" };
}

// ---- seeding ---------------------------------------------------------------------------------------

let seeded = false;

/** Runs a call at a given instant, outside the transaction log: the seeded past. */
function at(sender: string, now: number, fn: WriteFn, args: unknown[], value = 0n): Row {
  if (value > 0n) {
    credit(sender, -value);
    contractBalance += value;
  }
  return run(fn, args, { sender, value, now });
}

function seed(): void {
  if (seeded) return;
  seeded = true;
  const now = mockNow();
  const MIN = 60;
  const DAY = 86400;
  const D = DEMO_CREATOR;
  const E = EARLIER_BACKER;
  const P = PASSER_BY;
  // C1 and C2, three days ago: the field guide (1 GEN) and the wall chart (2 GEN), pledging for 20 minutes.
  const t = now - 3 * DAY;
  const by = t + 20 * MIN;
  at(D, t, "deposit", [], DEMO_DEPOSIT);
  at(D, t, "open_campaign", [DEMO_TITLE, MOCK_PREFIX, milestonesJson(DEMO_MILESTONES.map((m, k) => ({ ...m, due: by + [1200, 1500, 1800][k] }))), GEN.toString(), by, 600]);
  at(D, t + MIN, "open_campaign", ["Lantern Bay wall chart", MOCK_PREFIX, milestonesJson([{ text: "Print the wall chart of all 120 species", share_bps: 10000, due: by + 1800 }]), (2n * GEN).toString(), by, 600]);
  at(E, t + 2 * MIN, "pledge", ["C1"], (4n * GEN) / 10n);
  at(E, t + 3 * MIN, "pledge", ["C1"], (2n * GEN) / 10n);
  at(P, t + 4 * MIN, "pledge", ["C1"], (4n * GEN) / 10n);
  at(E, t + 5 * MIN, "pledge", ["C2"], (3n * GEN) / 10n);
  at(P, t + 6 * MIN, "pledge", ["C2"], (2n * GEN) / 10n);
  // C1 is funded: the progress post is read as not delivered, the finished manuscript as delivered,
  // the tote-bag post as not delivered; milestone 2's window closes and a backer marks it missed.
  at(D, by + 2 * MIN, "claim", ["C1", 1, MOCK_PREFIX + "m1-progress.html"]);
  at(D, by + 6 * MIN, "claim", ["C1", 1, MOCK_PREFIX + "m1-done.html"]);
  at(D, by + 1200 + 2 * MIN, "claim", ["C1", 2, MOCK_PREFIX + "m2-wrong.html"]);
  at(E, by + 1500 + 600 + MIN, "miss", ["C1"]);
  at(E, by + 1500 + 600 + 3 * MIN, "refund", ["C1"]);
  // C2 closed below its goal: the earlier backer took its pledge back.
  at(E, by + 30 * MIN, "refund", ["C2"]);
  // C3, the "You, a creator" persona's own campaign, taking pledges for two more days.
  const by3 = now + 2 * DAY;
  at(MY_CREATOR, now - DAY, "open_campaign", [
    "Saltmarsh tide tables, 2027 edition",
    "https://saltmarsh.example/updates/",
    milestonesJson([
      { text: "Survey all 14 harbours and log a full year of tide readings", share_bps: 5000, due: by3 + 30 * DAY },
      { text: "Print 300 waterproof copies of the tide tables", share_bps: 5000, due: by3 + 60 * DAY },
    ]),
    (2n * GEN).toString(),
    by3,
    3 * DAY,
  ]);
  at(E, now - DAY + 2 * 3600, "pledge", ["C3"], (75n * GEN) / 100n);
  // C4, the live demo campaign: opened a minute ago, taking pledges for fourteen more.
  at(D, now - MIN, "open_campaign", demoOpenArgs(now - MIN));
}

/** Test hook: the contract's totals and its own balance: balance = held + credit. */
export function mockHeld(): { held: bigint; credit: bigint; balance: bigint } {
  seed();
  return { held: n.held_total, credit: n.credit_total, balance: contractBalance };
}

/** Every account the mock knows, for the tests' conservation checks. */
export const ACCOUNTS = [VISITOR, MY_CREATOR, DEMO_CREATOR, EARLIER_BACKER, PASSER_BY];
