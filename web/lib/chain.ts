// Chain access for Pledge: the ONE file that knows the contract's interface.
//
// Every method name, argument order, view shape and outcome word of contracts/pledge.py that the site
// depends on is written here (with lib/calls.ts for the write builders) and nowhere else. Pages import
// typed reads, typed call builders and mapped outcomes from this module; lib/chain-mock.ts stands in
// for the contract in mock mode and answers in the contract's own JSON, so the mappers below run in
// both modes.
//
// Reads go through readContract (gen_call) with the retry policy in lib/rpc.ts: eight tries over
// about forty seconds, because Studio answers "Contract not found" for a healthy contract for about a
// minute after a deploy. A failed read is never "no data" and never proof that a write failed. Studio
// allows 30 gen_call a minute from one browser (the faucet shares them), so every view answer is
// cached for 30 s, two components asking for the same view share one request, and invalidateReads()
// drops the cache once a transaction is final. Every view here takes a short id, two small numbers or
// one address.

import * as mock from "./chain-mock";
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { getAddress, type Address } from "viem";
import { notify } from "./browser-store";
import { quoteFees } from "./fees";
import { contractAddress } from "./config";
import { RATE_LIMITED, createReadCache, decodeTx, isMissingMethodError, noteFailure, rpc, sleep, waitForCooldown, withRetry, type RawTx } from "./rpc";
import { FINDINGS, PAGE, PHASES, idNumber, sentence, type FeeTo, type Finding, type Phase, type Status } from "./rules";
import { addr, asRow, atto, finding, fp, mapBacking, mapCampaign, mapClaim, mapStats, num, rowsOf, secs, status, str, type Row } from "./mappers";
export { mapBacking, mapCampaign, mapClaim, mapMilestone, mapStats } from "./mappers";
import type { Arg, Backing, Call, Campaign, Claim, Credit, DemoAnswer, DemoStatus, Paged, ReadResult, Rules, Stats, TxStatus, WriteFn } from "./types";
import { chainName, getChainId, getSigner } from "./wallet";

export { RATE_LIMITED, cooldownRemainingMs } from "./rpc";
export { contractAddress };

export const CHAIN_ID = 61999;
export const RPC_URL = "https://studio.genlayer.com/api";
export const EXPLORER_URL = "https://explorer-studio.genlayer.com";

export const isMock = process.env.NEXT_PUBLIC_MOCK === "1";

export const NETWORK_ERROR = "could not reach the network";
/** Thrown by reads while the site has no contract address. */
export const NO_CONTRACT = "the contract is not deployed yet";
/** What the faucet says when Studio refused sim_fundAccount three times. */
export const FAUCET_REFUSED = "Studio refused the faucet request (it allows 30 requests a minute from one browser). Try again in a minute.";

/** True when this site has a contract to read: always in mock mode. */
export const hasContract = (): boolean => isMock || !!contractAddress();

/** The contract the explorer links point at. */
export const contractInUse = (): string => (isMock ? mock.MOCK_CONTRACT : contractAddress());

// ---- low-level view access ------------------------------------------------------------------------

// The SDK's studionet object carries another explorer URL; the RPC and explorer hosts are set here.
export const studio = {
  ...studionet,
  rpcUrls: { ...studionet.rpcUrls, default: { http: [RPC_URL] } },
  blockExplorers: { default: { name: "GenLayer Studio Explorer", url: EXPLORER_URL } },
};

const reader = () => createClient({ chain: studio });

/** A view returns a JSON string; parse it. Some decoders already hand back the object. */
function parseView(raw: unknown): unknown {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  return raw;
}

/** How long a view answer is reused. */
export const READ_TTL_MS = 30_000;
const onServer = typeof window === "undefined";
const views = createReadCache<unknown>(onServer ? 0 : READ_TTL_MS);

let moved = 0;
/** How many times the chain has moved under this page (a final transaction, a faucet payment): a stable snapshot. */
export const chainVersion = (): number => moved;

/** Forget every cached view answer, and tell the lists on screen to read again. Called once a transaction is final or the faucet paid. */
export const invalidateReads = () => {
  views.clear();
  moved++;
  notify();
};

/**
 * One view call through the cache. Throws RATE_LIMITED when Studio is rate-limiting this browser,
 * NO_CONTRACT when no contract is set, and the plain network error when Studio never answered.
 */
async function view(fn: string, args: Arg[] = [], opts: { fresh?: boolean } = {}): Promise<unknown> {
  if (isMock) return parseView(await mock.view(fn, args));
  const address = contractAddress();
  if (!address) throw new Error(NO_CONTRACT);
  const key = `${address.toLowerCase()}|${fn}|${JSON.stringify(args)}`;
  if (opts.fresh) views.forget(key);
  try {
    const raw = await views.get(key, () =>
      withRetry(() => reader().readContract({ address: address as Address, functionName: fn, args }), {
        bucket: "gen",
        giveUp: isMissingMethodError,
      }),
    );
    return parseView(raw);
  } catch (e) {
    if (e instanceof Error && e.message === RATE_LIMITED) throw e;
    throw new Error(NETWORK_ERROR);
  }
}

/** The clock a page ticks with when a row is read: the mock's in mock mode, else the browser's. */
const browserNow = (): number => (isMock ? mock.mockNow() : Math.floor(Date.now() / 1000));

const SOURCE: ReadResult<unknown>["source"] = isMock ? "mock" : "chain";
const result = <T>(data: T): ReadResult<T> => ({ data, source: SOURCE });

// ---- row mappers: lib/mappers.ts ------------------------------------------------------------------

const paged = <T>(value: Row, map: (r: Row) => T): Paged<T> => {
  if (!Array.isArray(value.rows)) throw new Error(NETWORK_ERROR);
  return { total: num(value.total), offset: num(value.offset), limit: num(value.limit, PAGE), rows: rowsOf(value.rows).map(map) };
};

// ---- reads: one function per view ---------------------------------------------------------------------

type Fresh = { fresh?: boolean };
const pageArgs = (offset: number, limit: number): [number, number] => [Math.max(0, Math.trunc(offset)), Math.max(1, Math.min(PAGE, Math.trunc(limit)))];

/** campaign(id): null when the contract holds no such campaign. Its row carries the view's own clock. */
export async function readCampaign(id: string, opts: Fresh = {}): Promise<ReadResult<Campaign | null>> {
  const value = asRow(await view("campaign", [id], opts));
  if ("error" in value || !value.creator) return result(null);
  return result({ ...mapCampaign(value, id), readAt: browserNow() });
}

/** campaigns(offset, limit): one page of every campaign, oldest first. */
export async function readCampaigns(offset = 0, limit = PAGE, opts: Fresh = {}): Promise<ReadResult<Paged<Campaign>>> {
  return result(paged(asRow(await view("campaigns", pageArgs(offset, limit), opts)), (r) => mapCampaign(r)));
}

/** campaigns_of(address, offset, limit): one page of the campaigns an address opened. */
export async function readCampaignsOf(address: string, offset = 0, limit = PAGE, opts: Fresh = {}): Promise<ReadResult<Paged<Campaign>>> {
  return result(paged(asRow(await view("campaigns_of", [address.toLowerCase(), ...pageArgs(offset, limit)], opts)), (r) => mapCampaign(r)));
}

/** backers_of(campaign, offset, limit): one page of a campaign's backers, in the order they first pledged. */
export async function readBackers(id: string, offset = 0, limit = PAGE, opts: Fresh = {}): Promise<ReadResult<Paged<Backing>>> {
  const value = asRow(await view("backers_of", [id, ...pageArgs(offset, limit)], opts));
  if ("error" in value) return result({ total: 0, offset: 0, limit: PAGE, rows: [] });
  return result(paged(value, mapBacking));
}

/** pledges_of(address, offset, limit): one page of the campaigns an address backed. */
export async function readPledgesOf(address: string, offset = 0, limit = PAGE, opts: Fresh = {}): Promise<ReadResult<Paged<Backing>>> {
  return result(paged(asRow(await view("pledges_of", [address.toLowerCase(), ...pageArgs(offset, limit)], opts)), mapBacking));
}

/** claims_of(campaign, offset, limit): one page of a campaign's claims, oldest first. */
export async function readClaims(id: string, offset = 0, limit = PAGE, opts: Fresh = {}): Promise<ReadResult<Paged<Claim>>> {
  const value = asRow(await view("claims_of", [id, ...pageArgs(offset, limit)], opts));
  if ("error" in value) return result({ total: 0, offset: 0, limit: PAGE, rows: [] });
  return result(paged(value, mapClaim));
}

/** credit(address): an address's claim credit. */
export async function readCredit(address: string, opts: Fresh = {}): Promise<ReadResult<Credit>> {
  const r = asRow(await view("credit", [address.toLowerCase()], opts));
  return result({ address: addr(r.address), creditAtto: atto(r.credit), claimFeeAtto: atto(r.claim_fee), claims: num(r.claims) });
}

/** Every page of a list, oldest first, up to `maxPages` pages: the passbook needs every line. */
async function allPages<T>(read: (offset: number) => Promise<Paged<T>>, maxPages: number): Promise<{ total: number; rows: T[]; partial: boolean }> {
  const first = await read(0);
  const rows = [...first.rows];
  const pages = Math.ceil(first.total / PAGE);
  for (let p = 1; p < Math.min(pages, maxPages); p++) rows.push(...(await read(p * PAGE)).rows);
  return { total: first.total, rows, partial: pages > maxPages };
}

/** The newest rows of a paged list first: the first page says how many there are, then the newest pages down to `maxPages`. */
async function newestFirst<T extends { id: string }>(read: (offset: number) => Promise<Paged<T>>, maxPages: number): Promise<{ total: number; rows: T[]; partial: boolean }> {
  const first = await read(0);
  const pages = Math.ceil(first.total / PAGE);
  const rows = [...first.rows];
  for (let p = pages - 1, k = 1; p >= 1 && k < maxPages; p--, k++) rows.push(...(await read(p * PAGE)).rows);
  const unique = new Map(rows.map((r) => [r.id, r]));
  return { total: first.total, rows: [...unique.values()].sort((a, b) => idNumber(b.id) - idNumber(a.id)), partial: pages > maxPages };
}

export type CampaignBook = { campaign: Campaign | null; backers: Backing[]; claims: Claim[]; partial: boolean };

/** One campaign with every backer and every claim: what its page and its passbook need. */
export async function readCampaignBook(id: string, opts: Fresh = {}): Promise<ReadResult<CampaignBook>> {
  const campaign = (await readCampaign(id, opts)).data;
  if (!campaign) return result({ campaign: null, backers: [], claims: [], partial: false });
  const [backers, claims] = await Promise.all([
    allPages(async (o) => (await readBackers(id, o, PAGE, opts)).data, 5),
    allPages(async (o) => (await readClaims(id, o, PAGE, opts)).data, 3),
  ]);
  return result({ campaign, backers: backers.rows, claims: claims.rows, partial: backers.partial || claims.partial });
}

export async function readCampaignsWindow(maxPages = 3, opts: Fresh = {}): Promise<ReadResult<{ total: number; rows: Campaign[]; partial: boolean }>> {
  return result(await newestFirst(async (o) => (await readCampaigns(o, PAGE, opts)).data, maxPages));
}

export async function readCampaignsOfWindow(address: string, maxPages = 2, opts: Fresh = {}): Promise<ReadResult<{ total: number; rows: Campaign[]; partial: boolean }>> {
  return result(await newestFirst(async (o) => (await readCampaignsOf(address, o, PAGE, opts)).data, maxPages));
}

export async function readPledgesOfAll(address: string, maxPages = 3, opts: Fresh = {}): Promise<ReadResult<{ total: number; rows: Backing[]; partial: boolean }>> {
  const all = await allPages(async (o) => (await readPledgesOf(address, o, PAGE, opts)).data, maxPages);
  return result({ ...all, rows: [...all.rows].reverse() });
}

/** stats(): the contract's totals. */
export async function readStats(opts: Fresh = {}): Promise<ReadResult<Stats>> {
  return result(mapStats(asRow(await view("stats", [], opts))));
}

/** rules(): the contract's own words for its askings, who may do what and where the money goes. */
export async function readRules(): Promise<ReadResult<Rules>> {
  return result(asRow(await view("rules", [])));
}

// ---- writes: one builder per method (lib/calls.ts) ------------------------------------------------------

export { calls } from "./calls";

/** True for the call the validators judge with their models: the rail then shows their votes. */
export const isJudged = (fn: WriteFn) => fn === "claim";

const WRONG_CHAIN = (chainId: number | null) => `Your wallet is on ${chainName(chainId)}. Switch it to GenLayer Studio (chain 61999) before signing.`;

/** Sends a call through the connected EIP-1193 provider. Resolves to the transaction hash. */
export async function write(call: Call): Promise<string> {
  if (isMock) return mock.write(call);
  const address = contractAddress();
  if (!address) throw new Error("The contract is not deployed yet, so there is nothing to sign.");
  const signer = getSigner();
  if (!signer) throw new Error("Connect a wallet first.");
  // Studio is gasless and the SDK skips its own chain check for it, so the refusal to sign on
  // another chain lives here, and it says which chain the wallet is on.
  const chainId = await getChainId(signer.provider);
  if (chainId !== CHAIN_ID) throw new Error(WRONG_CHAIN(chainId));
  const client = createClient({ chain: studio, account: signer.address as Address, provider: signer.provider });
  const hash = await client.writeContract({
    address: address as Address,
    functionName: call.fn,
    args: call.args,
    value: call.value ?? 0n,
    // Studio v0.123: the fee quote goes with the call (lib/fees.ts); the wallet shows it on top of any value.
    fees: await quoteFees(client),
  });
  if (typeof hash !== "string" || !hash.startsWith("0x")) throw new Error("The wallet returned no transaction hash.");
  return hash;
}

// ---- outcomes: what a finished call's JSON return means ---------------------------------------------

/**
 * True when the leader's return is what the chain stored. A round with no majority, a cancelled tx or
 * one the validators did not accept still carries the leader's JSON, but nothing of it was kept.
 */
export const stored = (s: TxStatus | null): s is TxStatus => !!s && !s.undetermined && s.applied !== false && s.status !== "CANCELED";

/** The tag of a raised error: a rule ([EXPECTED]), a page that could not be read ([TRANSIENT]) or a model failure ([LLM_ERROR]). */
export function errorTag(s: TxStatus | null): "EXPECTED" | "TRANSIENT" | "LLM_ERROR" | "" {
  const m = /\[(EXPECTED|TRANSIENT|LLM_ERROR)\]/.exec(s?.message || "");
  return m ? (m[1] as "EXPECTED" | "TRANSIENT" | "LLM_ERROR") : "";
}

/** The sentence after a raised error's tag, as a sentence; "" when there is none. */
function raisedSentence(s: TxStatus): string {
  const m = /\[(?:EXPECTED|TRANSIENT|LLM_ERROR)\]\s*([^"}\n]+)/.exec(s.message || "");
  return m ? sentence(m[1]) : "";
}

/** The contract's reason for refusing a call, as a sentence; "" when the call was not refused. */
export function refusalReason(s: TxStatus | null): string {
  if (!s) return "";
  const r = s.result;
  if (r && r.ok === false) return sentence(str(r.reason));
  if (s.exec === "ERROR" && !s.undetermined) return raisedSentence(s) || sentence(s.message || "");
  return "";
}

/** True when the transaction finished and the contract did what was asked. */
export function succeeded(s: TxStatus | null): boolean {
  return !!s && s.status === "FINALIZED" && stored(s) && s.exec !== "ERROR" && s.result?.ok !== false;
}

/** A claim whose round stored nothing because the page could not be read or a model call failed. */
export function unsettledWhy(s: TxStatus | null): string {
  if (!s || !s.undetermined) return "";
  const tag = errorTag(s);
  if (tag) return raisedSentence(s);
  return "";
}

/** A plain sentence for a tx that finished without doing what was asked; "" when it did. */
export function failureOf(s: TxStatus | null): string {
  if (!s) return "";
  if (s.undetermined) {
    const why = unsettledWhy(s);
    return why
      ? `${why} The validators did not agree on a value, so nothing was stored, no fee was taken and no money moved.`
      : "The validators did not reach a majority, so nothing was stored and no money moved. Sending the same call again is safe.";
  }
  if (s.status === "CANCELED") return "The network cancelled the transaction. Nothing was stored.";
  const reason = refusalReason(s);
  if (reason) return reason;
  if (s.applied === false) return "The validators did not accept this transaction. Nothing was stored.";
  return "";
}

const ok = (s: TxStatus | null): s is TxStatus & { result: Row } => stored(s) && s.result?.ok === true;

/** open_campaign()'s return: the new campaign's id, or "". */
export const openedCampaign = (s: TxStatus | null): string => (ok(s) && /^C\d+$/.test(str(s.result.campaign)) ? str(s.result.campaign) : "");

export type Paid = { kind: "done"; result: Row } | { kind: "refused"; reason: string; returnedAtto: string } | { kind: "unknown" };

/** pledge()'s or deposit()'s return: taken, or refused with what came back in the same transaction. */
export function paidOutcome(s: TxStatus | null): Paid {
  if (!stored(s) || !s.result) return { kind: "unknown" };
  if (s.result.ok === true) return { kind: "done", result: s.result };
  if (s.result.ok === false) return { kind: "refused", reason: sentence(str(s.result.reason)), returnedAtto: atto(s.result.returned) };
  return { kind: "unknown" };
}

export type ClaimResult = { claim: string; milestone: number; url: string; finding: Finding; fp: string; repeatOf: string; feeTo: FeeTo; releasedAtto: string; claimsLeft: number; status: Status };

/** claim()'s return: the agreed finding and where the money went. */
export function claimOutcome(s: TxStatus | null): ClaimResult | null {
  if (!ok(s) || !FINDINGS.includes(str(s.result.finding) as Finding)) return null;
  const r = s.result;
  return {
    claim: str(r.claim),
    milestone: num(r.milestone),
    url: str(r.url),
    finding: finding(r.finding),
    fp: fp(r.fp),
    repeatOf: str(r.repeat_of),
    feeTo: str(r.fee_to) === "creator" ? "creator" : "backers",
    releasedAtto: atto(r.released),
    claimsLeft: num(r.claims_left),
    status: status(r.status),
  };
}

/** refund()'s return: what came back. */
export const refundOutcome = (s: TxStatus | null): string => (ok(s) && s.result.refund !== undefined ? atto(s.result.refund) : "");

/** True when GEN moves to or from somebody because of this call, so balances are watched afterwards. */
export function movesMoney(s: TxStatus): boolean {
  const r = s.result;
  if (!r) return false;
  if (r.ok === false) return atto(r.returned) !== "0";
  if (r.ok !== true) return false;
  return [r.released, r.refund, r.withdrawn, r.pledged, r.added].some((v) => v !== undefined && atto(v) !== "0");
}

// ---- the demo creator ------------------------------------------------------------------------------

let demoCache: { at: number; value: DemoStatus } | null = null;

/** Whether the demo creator can act now, which campaign it runs and where that stands. Asked of the site's own server; cached 20 s. */
export async function readDemoStatus(opts: Fresh = {}): Promise<DemoStatus> {
  if (isMock) return mock.demoStatus();
  if (!opts.fresh && demoCache && Date.now() - demoCache.at < 20_000) return demoCache.value;
  try {
    const res = await fetch("/api/demo/status", { cache: "no-store" });
    const body = (await res.json()) as Partial<DemoStatus>;
    const value: DemoStatus = {
      online: body.online === true,
      creator: addr(body.creator),
      campaign: /^C[1-9]\d{0,8}$/.test(str(body.campaign)) ? str(body.campaign) : "",
      phase: PHASES.includes(str(body.phase) as Phase) ? (str(body.phase) as Phase) : "",
      pledgeBy: secs(body.pledgeBy),
      reason: str(body.reason),
      updates: body.updates === true,
      updatesReason: str(body.updatesReason),
    };
    demoCache = { at: Date.now(), value };
    return value;
  } catch {
    return { online: false, creator: "", campaign: "", phase: "", pledgeBy: 0, reason: "the site's server did not answer", updates: false, updatesReason: "" };
  }
}

/** Forget the cached demo status: after the demo creator opened a campaign. */
export const forgetDemoStatus = () => {
  demoCache = null;
};

async function askDemo(path: string, body: Record<string, string>): Promise<DemoAnswer> {
  try {
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const answer = (await res.json()) as Record<string, unknown>;
    const fn = str(answer.fn) as WriteFn;
    if (answer.ok === true && typeof answer.hash === "string" && /^0x[0-9a-fA-F]{64}$/.test(answer.hash) && ["open_campaign", "deposit", "claim"].includes(fn)) return { ok: true, hash: answer.hash, fn };
    return { ok: false, reason: sentence(str(answer.reason, "the demo creator did not answer")), retryAfter: num(answer.retryAfter) || undefined };
  } catch {
    return { ok: false, reason: "The site's server did not answer. Try again in a minute." };
  }
}

/** Asks the demo creator to open a fresh demo campaign. */
export async function requestDemoOpen(): Promise<DemoAnswer> {
  if (isMock) return mock.demoOpen();
  return askDemo("/api/demo/open", {});
}

/** Asks the demo creator to claim one of its fixed pages for the campaign's next milestone. Nothing the visitor types goes with it. */
export async function requestDemoClaim(campaign: string, update: string): Promise<DemoAnswer> {
  if (isMock) return mock.demoClaim(campaign, update);
  return askDemo("/api/demo/claim", { campaign, update });
}

// ---- transactions, balances, the faucet -------------------------------------------------------------

/** One poll of a transaction. Pages call this every 3 s until it is final. */
export async function txStatus(hash: string): Promise<TxStatus> {
  if (isMock) return mock.txStatus(hash);
  // Two quick tries: the caller polls anyway. eth_* has its own bucket and its own retry budget,
  // so neither a gen_call cooldown nor the gen_call retry loops ever stall the rail.
  const tx = await withRetry(() => rpc<RawTx | null>("eth_getTransactionByHash", [hash]), { tries: 2, bucket: "eth", ownBudget: true });
  return decodeTx(tx);
}

/** Balance in atto of an address (eth_getBalance). */
export async function balanceOf(address: string): Promise<bigint> {
  if (isMock) return mock.balanceOf(address);
  const hex = await withRetry(() => rpc<string>("eth_getBalance", [address, "latest"]), { tries: 3, bucket: "eth", ownBudget: true });
  return BigInt(hex || "0x0");
}

const FAUCET_PAUSE_MS = 10_000;
const FAUCET_TRIES = 3;
const FAUCET_WAIT_MS = 60_000;

/**
 * Faucet: sim_fundAccount with 10 GEN, up to three tries ten seconds apart, each after the gen_call
 * cooldown. Resolves when the balance moved. `stillWanted` is asked between balance polls: once it
 * says no (the wallet switched accounts) the wait ends with an error nobody shows.
 */
export async function faucet(address: string, opts: { stillWanted?: () => boolean } = {}): Promise<bigint> {
  if (isMock) return mock.faucet(address);
  // Studio credits only a checksummed address: the lowercase spelling is accepted and never paid.
  let account: string;
  try {
    account = getAddress(address);
  } catch {
    throw new Error("That is not a valid 0x address, so the faucet was not asked.");
  }
  let before: bigint;
  try {
    before = await balanceOf(account);
  } catch {
    throw new Error("Could not read this wallet's balance from Studio, so the faucet was not asked. Try again in a few seconds.");
  }
  let sent = false;
  for (let i = 0; i < FAUCET_TRIES && !sent; i++) {
    await waitForCooldown("gen");
    try {
      // `amount` is wei as a JS number; a decimal string makes the node compare str with int.
      await rpc("sim_fundAccount", { account_address: account, amount: 10e18 });
      sent = true;
    } catch (e) {
      noteFailure(e, Date.now(), "gen");
      if (i === FAUCET_TRIES - 1) throw new Error(FAUCET_REFUSED);
      await sleep(FAUCET_PAUSE_MS);
    }
  }
  const started = Date.now();
  while (Date.now() - started < FAUCET_WAIT_MS) {
    await sleep(2000);
    if (opts.stillWanted && !opts.stillWanted()) throw new Error("The faucet wait ended: the wallet switched accounts.");
    try {
      const now = await balanceOf(account);
      if (now !== before) return now;
    } catch {
      /* a dropped poll is not a failed faucet; keep polling */
    }
  }
  throw new Error("The faucet did not credit the account within 60 s. Try again.");
}

export const txUrl = (hash: string) => `${EXPLORER_URL}/tx/${hash}`;
export const addressUrl = (address: string) => `${EXPLORER_URL}/address/${address}`;
export const campaignPath = (id: string) => `/campaign/${id}`;
