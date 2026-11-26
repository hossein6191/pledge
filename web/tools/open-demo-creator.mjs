// Sets up the demo creator (lib/demo-creator.ts) from its key, once: checks the key, funds it from
// Studio's faucet, deposits claim credit, and opens the first Lantern Bay field guide on the demo
// windows (pledges for 15 minutes, dues 10, 15 and 20 minutes after that, a 10-minute grace, 0.5 GEN).
// Run it by hand after the contract is deployed and the repository is pushed; nothing in the build runs
// it.
//
//   REGISTER=0x... DEMO_CREATOR_KEY=0x... COMMIT=<40 hex> node tools/open-demo-creator.mjs
//   DRY=1 REGISTER=0x... COMMIT=<40 hex> node tools/open-demo-creator.mjs        # print the calls, send nothing
//   REPO=<owner>/<name> ...                                                       # when the git remote does not name it
//
// The key is a throwaway Studio test key, the same one the site's server holds in DEMO_CREATOR_KEY; it is
// read from the environment only and never printed. Every update page the demo creator will claim is
// fetched from raw.githubusercontent.com at COMMIT and compared with updates/ in this checkout, so a
// wrong commit is caught before anyone relies on it (UPDATES_COMMIT in lib/config.ts takes the same
// commit). If one of this key's demo campaigns is still taking pledges, none is opened. Studio v0.123
// charges fees: each write carries the fees quoted by estimateTransactionFees() (lib/fees.ts) and is
// followed until it is FINALIZED with its execution result, which must be FINISHED_WITH_RETURN. Needs
// Node 22.18 or later (it reads lib/*.ts directly).

import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createAccount, createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { getAddress } from "viem";

import { REPO_URL } from "../lib/config.ts";
import { cleanKey, keyProblem } from "../lib/demo-key.ts";
import { EXECUTION_DONE, quoteFees } from "../lib/fees.ts";
import { DEMO_DEPOSIT, DEMO_GOAL, DEMO_TIMES, DEMO_TITLE, UPDATES, demoSteps, isDemoCampaign, repoOf, updatesPrefix } from "../lib/demo-creator.ts";
import { CLAIM_FEE, milestonesJson, milestonesProblem, prefixProblem } from "../lib/rules.ts";

const RPC = "https://studio.genlayer.com/api";
const EXPLORER = "https://explorer-studio.genlayer.com";
const studio = { ...studionet, rpcUrls: { ...studionet.rpcUrls, default: { http: [RPC] } } };

const REGISTER = (process.env.REGISTER || "").trim();
const COMMIT = (process.env.COMMIT || "").trim();
const DRY = process.env.DRY === "1";
function remoteRepo() {
  try {
    const origin = execSync("git remote get-url origin", { cwd: new URL("..", import.meta.url), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return (origin.match(/github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/) || [])[1] || "";
  } catch {
    return "";
  }
}
const REPO = (process.env.REPO || repoOf(REPO_URL) || remoteRepo()).trim();

const fail = (message) => {
  console.error(message);
  process.exit(2);
};
if (!/^0x[0-9a-fA-F]{40}$/.test(REGISTER)) fail("REGISTER must be the deployed contract's 0x address.");
if (!/^[0-9a-f]{40}$/.test(COMMIT)) fail("COMMIT must be the 40-character commit the updates/ pages were pushed in.");
if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(REPO)) fail("REPO must be <owner>/<name> on GitHub (or set NEXT_PUBLIC_REPO_URL, or the git remote origin).");
const problem = keyProblem(process.env.DEMO_CREATOR_KEY);
if (!DRY && problem) fail(`DEMO_CREATOR_KEY: ${problem}.`);

const PREFIX = updatesPrefix(REPO, COMMIT);
const prefixWhy = prefixProblem(PREFIX);
if (prefixWhy) fail(`The update prefix ${PREFIX} would be refused: ${prefixWhy}. Use a shorter repository name.`);

// ---- the pages the demo creator will claim must be at that commit ----------------------------------------
for (const u of UPDATES) {
  const here = readFileSync(new URL(`../../updates/${u.file}`, import.meta.url), "utf8");
  let there = "";
  try {
    const r = await fetch(PREFIX + u.file);
    there = r.ok ? await r.text() : "";
  } catch {
    there = "";
  }
  if (there !== here) fail(`${PREFIX + u.file}\ndoes not serve updates/${u.file} as it is in this checkout. Push the repository and pass that commit as COMMIT.`);
}
console.log(`the ${UPDATES.length} update pages are at ${PREFIX}; set UPDATES_COMMIT = "${COMMIT}" in lib/config.ts`);

const pledgeBy = () => Math.floor(Date.now() / 1000) + DEMO_TIMES.pledgeWindow;
const openArgs = (by) => [DEMO_TITLE, PREFIX, milestonesJson(demoSteps(by)), DEMO_GOAL.toString(), by, DEMO_TIMES.grace];
const [why] = milestonesProblem(milestonesJson(demoSteps(pledgeBy())), pledgeBy());
if (why) fail(`The demo campaign would be refused: ${why}.`);

console.log(`${DRY ? "DRY RUN: " : ""}the demo creator on ${REGISTER}`);
if (DRY) {
  console.log(`deposit() with ${DEMO_DEPOSIT} atto, when its credit is below ${CLAIM_FEE}`);
  console.log(`open_campaign(${openArgs(pledgeBy()).map((a) => JSON.stringify(a)).join(", ")})`);
  process.exit(0);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rpc(method, params) {
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const body = await res.json();
      if (body.error) {
        await sleep(res.status === 429 || body.error.code === -32029 ? 20_000 : 5000);
        continue;
      }
      return body.result;
    } catch {
      await sleep(4000);
    }
  }
  throw new Error(`${method} did not answer`);
}

/** Follows a transaction to a final status; returns the contract's JSON return and the vote tally. */
async function follow(hash) {
  for (let i = 0; i < 300; i++) {
    await sleep(4000);
    const tx = await rpc("eth_getTransactionByHash", [hash]);
    const status = String(tx?.status ?? "");
    const execution = String(tx?.txExecutionResultName ?? "");
    if ((status === "FINALIZED" && EXECUTION_DONE.has(execution)) || status === "CANCELED" || status === "UNDETERMINED") {
      const lr = tx.consensus_data?.leader_receipt;
      const one = Array.isArray(lr) ? lr[0] : lr;
      let text = "";
      try {
        text = Buffer.from(one?.result ?? "", "base64").toString("utf8");
      } catch {
        text = "";
      }
      const start = text.indexOf("{");
      let json = null;
      try {
        json = start >= 0 ? JSON.parse(text.slice(start, text.lastIndexOf("}") + 1)) : null;
      } catch {
        json = null;
      }
      const votes = Object.values(tx.consensus_data?.votes ?? {});
      // What the write really cost: the fee deposit paid, less what came back once it was final.
      const fa = tx.data?.fee_accounting ?? tx.fee_accounting ?? {};
      let fee = "";
      try {
        fee = fa.paid_fee_value != null ? String(BigInt(fa.paid_fee_value) - BigInt(fa.total_refunded ?? 0)) : "";
      } catch {
        fee = "";
      }
      return { status, json, agree: votes.filter((v) => v === "agree").length, of: votes.length, exec: execution || one?.execution_result || "", fee, text };
    }
  }
  return { status: "TIMEOUT", json: null, agree: 0, of: 0, exec: "", fee: "", text: "" };
}

async function read(client, functionName, fnArgs) {
  for (let i = 0; i < 8; i++) {
    try {
      const raw = await client.readContract({ address: REGISTER, functionName, args: fnArgs });
      return typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      await sleep(5000);
    }
  }
  throw new Error(`could not read ${functionName}() from Studio`);
}

async function send(client, label, functionName, fnArgs, value = 0n) {
  for (let tries = 1; ; tries++) {
    try {
      const fees = await quoteFees(client);
      const hash = await client.writeContract({ address: REGISTER, functionName, args: fnArgs, value, fees });
      const done = { ...(await follow(hash)), hash };
      const ok = done.status === "FINALIZED" && done.exec === "FINISHED_WITH_RETURN" && done.json?.ok === true;
      console.log(`${ok ? "OK  " : "FAIL"}  ${label}: ${ok ? JSON.stringify(done.json).slice(0, 140) : done.status + " " + done.exec + " " + done.text.slice(0, 160)}  ${done.agree}/${done.of} agree  fee ${done.fee || "?"} atto  ${EXPLORER}/tx/${hash}`);
      return ok ? done.json : null;
    } catch (e) {
      if (tries >= 3) fail(`${label} not sent (${String(e?.shortMessage || e?.message || e).slice(0, 80)})`);
      await sleep(15_000);
    }
  }
}

const account = createAccount(cleanKey(process.env.DEMO_CREATOR_KEY));
const creator = account.address.toLowerCase();
console.log(`demo creator ${account.address}`);
const client = createClient({ chain: studio, account });

// The key signs from its own balance; Studio's faucet tops it up when it holds less than a GEN.
const have = BigInt((await rpc("eth_getBalance", [account.address, "latest"])) || "0x0");
if (have < 10n ** 18n) {
  await rpc("sim_fundAccount", { account_address: getAddress(account.address), amount: 20e18 });
  for (let i = 0; i < 20 && BigInt((await rpc("eth_getBalance", [account.address, "latest"])) || "0x0") <= have; i++) await sleep(3000);
}
console.log(`balance ${BigInt((await rpc("eth_getBalance", [account.address, "latest"])) || "0x0")} atto`);

const credit = BigInt((await read(client, "credit", [creator])).credit ?? "0");
if (credit < CLAIM_FEE) await send(client, "deposit claim credit", "deposit", [], DEMO_DEPOSIT);
else console.log(`SKIP  deposit: the demo creator already holds ${credit} atto of claim credit`);

const first = await read(client, "campaigns_of", [creator, 0, 20]);
const last = first.total > 20 ? await read(client, "campaigns_of", [creator, first.total - 20, 20]) : first;
const mine = (last.rows ?? []).filter((r) => isDemoCampaign({ creator: r.creator, title: r.title, updatePrefix: r.update_prefix }, creator));
const pledging = mine.find((r) => r.phase === "pledging");
if (pledging) {
  console.log(`SKIP  open_campaign: ${pledging.campaign} is still taking pledges. The site's server finds it by the key's address.`);
  process.exit(0);
}
const opened = await send(client, "open the Lantern Bay field guide", "open_campaign", openArgs(pledgeBy()));
if (!opened) process.exit(1);
console.log(`\nThe demo campaign is ${opened.campaign}, taking pledges until ${opened.pledge_by}. Set DEMO_CREATOR_KEY on the host and check GET /api/demo/status.`);
