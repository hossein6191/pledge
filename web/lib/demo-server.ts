// The demo creator, server side only (imported by app/api/demo/*). It holds a throwaway Studio test key
// from the DEMO_CREATOR_KEY environment variable and signs exactly three kinds of call with it:
// open_campaign() for a fresh Lantern Bay field guide when none is taking pledges, deposit() of its own
// claim credit when it cannot pay a claim fee, and claim() of one of the five FIXED update pages below
// the demo campaign's pinned prefix for that campaign's next milestone. The visitor picks a page by its
// key; nothing a visitor types is ever signed. The key is never logged, never returned and never
// written anywhere; an answer names the creator's public address at most.

import { createAccount, createClient } from "genlayer-js";
import { getAddress, type Address } from "viem";

import { balanceOf, contractAddress, isMock, readCampaign, readCampaignsOf, readCredit, studio } from "./chain";
import { REPO_URL, updatesCommit } from "./config";
import { DEMO_DEPOSIT, DEMO_GOAL, DEMO_TIMES, DEMO_TITLE, demoClaimProblem, demoOpenProblem, demoSteps, isDemoCampaign, repoOf, updateOf, updatesPrefix, type DemoRow } from "./demo-creator";
import { cleanKey, keyProblem } from "./demo-key";
import { DEMO_LIMITS, createLimiter } from "./demo-limit";
import { CLAIM_FEE, PAGE, milestonesJson, milestonesProblem, prefixProblem } from "./rules";
import { quoteFees } from "./fees";
import { decodeTx, executionName, isDone, rpc, sleep, statusName, type RawTx } from "./rpc";
import type { Campaign, DemoStatus, WriteFn } from "./types";

type Account = ReturnType<typeof createAccount>;
let account: { key: string; value: Account } | null = null;

/** The demo creator's account, or null when no usable key is configured. */
function demoAccount(): Account | null {
  const raw = process.env.DEMO_CREATOR_KEY;
  if (keyProblem(raw)) return null;
  const key = cleanKey(raw);
  if (!account || account.key !== key) account = { key, value: createAccount(key as `0x${string}`) };
  return account.value;
}

export const NO_CONTRACT_REASON = "the contract is not deployed yet";
export const RPC_DOWN = "Studio's RPC did not answer; try again in a minute";
export const NO_BALANCE = "the demo creator's account holds no GEN and Studio's faucet did not top it up";
export const NO_COMMIT = "the demo update pages are not pinned to a commit yet (UPDATES_COMMIT in lib/config.ts, or NEXT_PUBLIC_UPDATES_COMMIT)";
export const NO_REPO = "the site does not know its public repository (NEXT_PUBLIC_REPO_URL), so it cannot build the update pages' addresses";

/** The demo campaign's update prefix now, or "" and why not. */
export function updatesState(): { prefix: string; updates: boolean; updatesReason: string } {
  const commit = updatesCommit();
  if (!commit) return { prefix: "", updates: false, updatesReason: NO_COMMIT };
  const repo = repoOf(REPO_URL);
  if (!repo) return { prefix: "", updates: false, updatesReason: NO_REPO };
  const prefix = updatesPrefix(repo, commit);
  const problem = prefixProblem(prefix);
  if (problem) return { prefix: "", updates: false, updatesReason: "the contract would refuse the update prefix: " + problem };
  return { prefix, updates: true, updatesReason: "" };
}

const toRow = (c: Campaign): DemoRow => ({ id: c.id, creator: c.creator, title: c.title, updatePrefix: c.updatePrefix, phase: c.phase, nextMilestone: c.nextMilestone, nMilestones: c.nMilestones, pledgeBy: c.pledgeBy });

/** The newest campaign this key opened as the demo campaign, or null when it has none. */
async function newestDemo(creator: string): Promise<DemoRow | null> {
  const first = (await readCampaignsOf(creator, 0, PAGE, { fresh: true })).data;
  let rows = first.rows;
  if (first.total > PAGE) rows = (await readCampaignsOf(creator, Math.max(0, first.total - PAGE), PAGE, { fresh: true })).data.rows;
  const mine = rows.filter((r) => isDemoCampaign(r, creator));
  const newest = mine[mine.length - 1];
  return newest ? toRow(newest) : null;
}

/** The demo key signs from its own balance; Studio's faucet refills it when it holds less than a GEN. */
async function ensureBalance(creator: string): Promise<boolean> {
  const have = await balanceOf(creator);
  if (have >= 10n ** 18n) return true;
  try {
    await rpc("sim_fundAccount", { account_address: getAddress(creator), amount: 20e18 });
  } catch {
    return have > 0n;
  }
  for (let i = 0; i < 6; i++) {
    await sleep(2000);
    try {
      if ((await balanceOf(creator)) > have) return true;
    } catch {
      /* one dropped read; ask again */
    }
  }
  return have > 0n;
}

/** Whether the demo creator can act now, its newest demo campaign, and exactly why not. */
export async function demoStatusNow(): Promise<DemoStatus> {
  const u = updatesState();
  const off = (creator: string, reason: string): DemoStatus => ({ online: false, creator, campaign: "", phase: "", pledgeBy: 0, reason, updates: u.updates, updatesReason: u.updatesReason });
  if (isMock) return off("", "in the demo build the demo creator answers in the browser");
  const problem = keyProblem(process.env.DEMO_CREATOR_KEY);
  if (problem) return off("", problem);
  const creator = demoAccount()!.address.toLowerCase();
  if (!contractAddress()) return off(creator, NO_CONTRACT_REASON);
  if (!u.updates) return off(creator, u.updatesReason);
  let funded = false;
  try {
    funded = await ensureBalance(creator);
  } catch {
    return off(creator, RPC_DOWN);
  }
  if (!funded) return off(creator, NO_BALANCE);
  let newest: DemoRow | null = null;
  try {
    newest = await newestDemo(creator);
  } catch {
    return off(creator, RPC_DOWN);
  }
  return { online: true, creator, campaign: newest?.id ?? "", phase: newest?.phase ?? "", pledgeBy: newest?.pledgeBy ?? 0, reason: "", updates: true, updatesReason: "" };
}

const limiter = createLimiter(DEMO_LIMITS);

// One move at a time per campaign (and one opening at a time): the hash of the last one, until it is final.
const inflight = new Map<string, { hash: string; at: number }>();

/** True while the demo creator's last move under `key` is still going through. */
async function stillMoving(key: string): Promise<boolean> {
  const last = inflight.get(key);
  if (!last) return false;
  if (Date.now() - last.at > DEMO_LIMITS.sentHoldMs) {
    inflight.delete(key);
    return false;
  }
  try {
    const tx = await rpc<RawTx | null>("eth_getTransactionByHash", [last.hash]);
    if (tx && isDone(decodeTx(tx))) {
      inflight.delete(key);
      return false;
    }
  } catch {
    /* not readable now: still moving, as far as anyone can tell */
  }
  return true;
}

/** Waits up to `ms` for a transaction to be accepted or final; true when it was. */
async function landed(hash: string, ms: number): Promise<boolean> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    await sleep(3000);
    try {
      const tx = await rpc<RawTx | null>("eth_getTransactionByHash", [hash]);
      const s = statusName(tx?.status);
      // Studio v0.123 records the execution result: a deposit that finished with an error did not land.
      if (tx && executionName(tx) === "FINISHED_WITH_ERROR") return false;
      if (s === "ACCEPTED" || s === "FINALIZED") return true;
      if (s === "CANCELED" || s === "UNDETERMINED") return false;
    } catch {
      /* one dropped poll; ask again */
    }
  }
  return false;
}

// One signature at a time: two moves signed at once would ask for the same nonce.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

async function sign(functionName: WriteFn, args: (string | number)[], value = 0n): Promise<string> {
  const a = demoAccount()!;
  const hash = await serial(async () => {
    const client = createClient({ chain: studio, account: a });
    // Studio v0.123: every write carries the fees quoted for it (lib/fees.ts), paid from the creator's balance.
    const fees = await quoteFees(client);
    return client.writeContract({ address: contractAddress() as Address, functionName, args, value, fees });
  });
  if (typeof hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new Error("no hash");
  return hash;
}

export type ServerAnswer = { status: number; body: { ok: true; hash: string; fn: WriteFn } | { ok: false; reason: string; retryAfter?: number } };

const SIGN_FAILED = "Studio did not take the demo creator's transaction; try again in a minute";

/** The demo creator opens a fresh Lantern Bay field guide, when none of its demo campaigns is taking pledges. */
export async function sendOpen(): Promise<ServerAnswer> {
  const s = await demoStatusNow();
  if (!s.online) return { status: 503, body: { ok: false, reason: "the demo creator is offline: " + s.reason } };
  const problem = demoOpenProblem(s.campaign ? { id: s.campaign, creator: s.creator, title: DEMO_TITLE, updatePrefix: "", phase: s.phase || "unknown", nextMilestone: 1, nMilestones: 3, pledgeBy: s.pledgeBy } : null);
  if (problem) return { status: 409, body: { ok: false, reason: problem } };
  const turn = limiter.attempt("open", Date.now());
  if (!turn.ok) return { status: 429, body: { ok: false, reason: `the demo creator opened a campaign a moment ago; try again in ${turn.retryAfter} s`, retryAfter: turn.retryAfter } };
  if (await stillMoving("open")) return { status: 409, body: { ok: false, reason: "the demo creator is still opening the last demo campaign; try again once it is final" } };
  const prefix = updatesState().prefix;
  const pledgeBy = Math.floor(Date.now() / 1000) + DEMO_TIMES.pledgeWindow;
  const json = milestonesJson(demoSteps(pledgeBy));
  const [why] = milestonesProblem(json, pledgeBy);
  if (why) return { status: 500, body: { ok: false, reason: "the demo campaign would be refused: " + why } };
  try {
    const hash = await sign("open_campaign", [DEMO_TITLE, prefix, json, DEMO_GOAL.toString(), pledgeBy, DEMO_TIMES.grace]);
    inflight.set("open", { hash, at: Date.now() });
    return { status: 200, body: { ok: true, hash, fn: "open_campaign" } };
  } catch {
    // Nothing of the error goes out: it is the network's, and it is not the visitor's business.
    return { status: 502, body: { ok: false, reason: SIGN_FAILED } };
  }
}

/**
 * The demo creator claims one of its fixed update pages for the next milestone of one of its demo
 * campaigns, after topping up its claim credit when it cannot pay one fee.
 */
export async function sendClaim(campaign: string, update: string): Promise<ServerAnswer> {
  const u = updateOf(update);
  if (!u) return { status: 400, body: { ok: false, reason: "the demo creator posts only the pages its buttons name" } };
  const s = await demoStatusNow();
  if (!s.online) return { status: 503, body: { ok: false, reason: "the demo creator is offline: " + s.reason } };
  const turn = limiter.attempt(campaign, Date.now());
  if (!turn.ok) return { status: 429, body: { ok: false, reason: `the demo creator was asked about ${campaign} a moment ago; try again in ${turn.retryAfter} s`, retryAfter: turn.retryAfter } };
  if (await stillMoving(campaign)) return { status: 409, body: { ok: false, reason: `the demo creator is still waiting for its last claim on ${campaign} to be final; try again once it is` } };
  let row: Campaign | null;
  try {
    row = (await readCampaign(campaign, { fresh: true })).data;
  } catch {
    return { status: 502, body: { ok: false, reason: "could not read the campaign from Studio; try again in a minute" } };
  }
  const problem = demoClaimProblem(row ? toRow(row) : null, s.creator, update);
  if (problem) return { status: row ? 409 : 404, body: { ok: false, reason: problem } };
  try {
    const credit = BigInt((await readCredit(s.creator, { fresh: true })).data.creditAtto);
    if (credit < CLAIM_FEE) {
      const topUp = await sign("deposit", [], DEMO_DEPOSIT);
      inflight.set(campaign, { hash: topUp, at: Date.now() });
      // The claim checks the credit when it runs: it goes out only once the deposit has landed.
      if (!(await landed(topUp, 35_000))) return { status: 202, body: { ok: true, hash: topUp, fn: "deposit" } };
    }
    const hash = await sign("claim", [row!.id, row!.nextMilestone, row!.updatePrefix + u.file]);
    inflight.set(campaign, { hash, at: Date.now() });
    return { status: 200, body: { ok: true, hash, fn: "claim" } };
  } catch {
    return { status: 502, body: { ok: false, reason: SIGN_FAILED } };
  }
}
