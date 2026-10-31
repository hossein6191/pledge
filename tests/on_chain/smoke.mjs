/* Pledge against GenLayer Studio (chain 61999), with throwaway accounts. Deploys its own copy.
 *
 *   npm ci                                                   # genlayer-js 1.1.8 and viem 2.56.8, pinned by package-lock.json
 *   COMMIT=<sha> node tests/on_chain/smoke.mjs               # the whole run, about seventy minutes
 *   COMMIT=<sha> RESUME=1 node tests/on_chain/smoke.mjs      # continue a run that was cut off, from the saved state
 *   STATE=/some/dir/run.json ...                             # the state file: keys, contract address, every step made
 *   FRESH=1 ...                                              # start over even though a saved run exists
 *
 * The validators read the update pages from raw.githubusercontent.com, pinned to one commit, so the page every node
 * fetches is the same bytes. Push the repository first and pass that commit as COMMIT (40 hex characters). REPO is
 * "<owner>/<name>" on GitHub; when it is not set it is read from `git remote get-url origin`. The script fetches the
 * pages itself before it deploys anything, and stops if they are not there.
 *
 * Four accounts the script generates and funds itself play the whole story: CREATOR runs the Lantern Bay field guide
 * campaign and publishes its updates under updates/, BACKER_A and BACKER_B pledge, and STRANGER backs nothing and tries
 * what only the others may do. A claim not found delivered burns 0.01 GEN of the creator's credit into the refund pool.
 * The campaign's windows are short so that the whole story fits in one sitting: pledges for 20 minutes from the moment
 * the contract is deployed, milestone dues 20, 25 and 30 minutes after that, and a grace of 10 minutes (the contract's
 * own minimum). Each wait reads the chain's own clock from campaign(id).now.
 *
 * Phases:
 *   A  deploy; CREATOR opens C1, the Lantern Bay field guide (three milestones, 40/40/20 percent, a 1 GEN goal) and
 *      C2, the Lantern Bay wall chart (one milestone, a 2 GEN goal), both pledging until the same deadline. STRANGER
 *      tries to cancel C1: refused. CREATOR tries to back its own campaign: refused, the value back in the same
 *      transaction. BACKER_A pledges 0.4 then 0.2 GEN and BACKER_B 0.4 GEN: C1 reaches its goal; BACKER_B's 0.005 GEN is
 *      refused and returned. BACKER_A pledges 0.3 and BACKER_B 0.2 GEN to C2. CREATOR claims milestone 1 while
 *      pledges are open (sent only while the chain's clock shows three minutes to spare, so that it can never land as a
 *      real claim) and STRANGER claims it at all: both refused before anything is fetched. CREATOR deposits credit.
 *   B  on the chain's clock, once pledges have closed: STRANGER's late pledge is refused and returned. C2 is 0.5 of
 *      2 GEN, so it failed: both backers take their whole pledges back, and a second refund is refused.
 *   C  the claims on C1, one consensus round each, every validator reading the page on the live web:
 *        updates outside the prefix (the repository's README)    refused before any fetch
 *        m1-progress.html (the manuscript is 70 percent written)  not_delivered: nothing released, the fee burned
 *        m1-done.html (all 120 species entries written)           delivered: 0.4 GEN to CREATOR in that transaction
 *        STRANGER claims milestone 2                              refused
 *        m2-wrong.html (an update about a tote bag)               not_delivered: the fee burned
 *      BACKER_A asks for a refund while C1 runs, and STRANGER calls miss before milestone 2's due + grace: both refused.
 *   D  on the chain's clock, once milestone 2's due + grace has passed: STRANGER calls miss; milestones 2 and 3 are
 *      missed and C1 ends. BACKER_A takes 0.6 x 60% + 0.6 x 0.02 = 0.372 GEN back; BACKER_B, the last, takes what is
 *      left, 0.248 GEN; a second refund is refused.
 *   E  the deployed code is read back and compared with contracts/pledge.py byte for byte; the views are checked
 *      against what the run did; CREATOR takes its credit back; the contract holds nothing; every account ends where
 *      the money says: CREATOR up 0.4 GEN less two burned fees, BACKER_A down 0.228 and BACKER_B down 0.152 GEN.
 *
 * Every refusal is a signed transaction. Balances are read before and after every step that moves money.
 * Transactions are polled with eth_getTransactionByHash, never with views (gen_call is limited to 30 a minute per
 * client, shared with sim_fundAccount). A round the validators do not carry stores nothing; it is sent again and both
 * transactions are kept. Every id is read from the receipt of the call that made it. Every step is saved as it is
 * made, so a run cut off by a closed laptop continues with RESUME=1 without sending anything twice.
 */
import { createClient, createAccount } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { generatePrivateKey } from "viem/accounts";
import { getAddress } from "viem";
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const RPC = "https://studio.genlayer.com/api";
const EXPLORER = "https://explorer-studio.genlayer.com";
const STATE = process.env.STATE || join(tmpdir(), "pledge-smoke-state.json");
const RECORD = process.env.RECORD || STATE.replace(/\.json$/, "") + "-record.json";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toISOString().slice(11, 19);
const rpc = async (m, p) => {
  let last;
  for (let i = 0; i < 90; i++) {
    try {
      const r = await fetch(RPC, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m, params: p }) });
      const j = await r.json();
      if (j.error && (j.error.code === -32029 || r.status === 429)) { await sleep(((j.error.data?.retry_after_seconds) || 20) * 1000); continue; }
      if (j.error) { last = new Error(m + ": " + JSON.stringify(j.error).slice(0, 200)); await sleep(6000); continue; }
      return j.result;
    } catch (e) { last = e; await sleep(4000); }   // the connection itself failed, or the answer was not JSON
  }
  throw last;
};
let pass = 0, fail = 0;
const ok = (n, c, d = "") => { c ? pass++ : fail++; console.log(`${c ? "PASS" : "FAIL"}  ${n}${d ? "  - " + d : ""}`); return !!c; };
const note = (s) => console.log(`      .. ${s}`);
const GEN = 10n ** 18n;
const tally = (v) => `${v.agree} agree, ${v.disagree} disagree, ${v.idle} idle`;
const sha = (text) => createHash("sha256").update(text).digest("hex");

// ---------- where the validators will read the updates ----------
const COMMIT = String(process.env.COMMIT || "").trim();
if (!/^[0-9a-f]{40}$/.test(COMMIT)) {
  console.log("COMMIT must be the 40-character commit the updates were pushed in: COMMIT=<sha> node tests/on_chain/smoke.mjs");
  process.exit(2);
}
let REPO = String(process.env.REPO || "").trim();
if (!REPO) {
  try {
    const origin = execSync("git remote get-url origin", { cwd: new URL("../..", import.meta.url), encoding: "utf8" }).trim();
    REPO = (origin.match(/github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/) || [])[1] || "";
  } catch (e) { REPO = ""; }
}
if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(REPO)) {
  console.log("REPO must be <owner>/<name> on GitHub (or set the git remote origin): REPO=<owner>/pledge COMMIT=<sha> ...");
  process.exit(2);
}
const RAW_ROOT = `https://raw.githubusercontent.com/${REPO}/${COMMIT}/`;
const UPDATES = RAW_ROOT + "updates/";
if (UPDATES.length > 120) {
  console.log(`The update prefix ${UPDATES} must be at most 120 characters (the contract's own rule); use a shorter repository name.`);
  process.exit(2);
}
const PAGE = { progress: UPDATES + "m1-progress.html", done: UPDATES + "m1-done.html", wrong: UPDATES + "m2-wrong.html" };
const OUTSIDE = RAW_ROOT + "README.md";          // a real page of the same commit, but not below the prefix
const LOCAL = {};
for (const [name, address] of Object.entries(PAGE)) {
  LOCAL[name] = readFileSync(new URL("../../updates/" + address.slice(UPDATES.length), import.meta.url), "utf8");
  let there = "";
  try { const r = await fetch(address); there = r.ok ? await r.text() : ""; } catch (e) { there = ""; }
  if (there !== LOCAL[name]) {
    console.log(`${address}\ndoes not serve updates/${address.slice(UPDATES.length)} as it is in this checkout. Push the repository and pass that commit as COMMIT.`);
    process.exit(2);
  }
}
// what every validator should fingerprint: the first 32,000 characters with their tags removed (and the text after a
// script or style tag), then their spacing collapsed, at most 6,000; the contract's _visible and _page_text
const visible = (text) => {
  const pieces = text.slice(0, 32000).split("<");
  let out = pieces[0];
  for (const piece of pieces.slice(1)) {
    const close = piece.indexOf(">");
    if (close === -1) out += "<" + piece;
    else if (/^(script|style)/.test(piece.slice(0, 6).toLowerCase())) out += " ";
    else out += " " + piece.slice(close + 1);
  }
  return out;
};
const fpOf = (text) => sha(visible(text).slice(0, 32000).split(/\s+/).filter(Boolean).join(" ").slice(0, 6000)).slice(0, 16);

// ---------- state: keys, the contract address and every step already made survive a cut-off run ----------
if (existsSync(STATE) && !process.env.RESUME && !process.env.FRESH) {
  console.log(`A saved run exists at ${STATE}.\nRESUME=1 continues it; FRESH=1 starts over; STATE=<path> keeps another.`);
  process.exit(2);
}
const st = existsSync(STATE) && process.env.RESUME && !process.env.FRESH ? JSON.parse(readFileSync(STATE, "utf8")) : {};
st.keys = st.keys || {}; st.steps = st.steps || {}; st.views = st.views || {}; st.order = st.order || [];
st.commit = st.commit || COMMIT; st.repo = st.repo || REPO;
if (st.commit !== COMMIT) { console.log(`This saved run used commit ${st.commit}; continue it with that COMMIT, or start over with FRESH=1.`); process.exit(2); }
const save = () => {
  writeFileSync(STATE, JSON.stringify(st, null, 1));
  const { keys, ...shown } = st;       // the record carries no key
  writeFileSync(RECORD, JSON.stringify(shown, null, 1));
};
const ROLES = { creator: "CREATOR, who runs the campaign", backerA: "BACKER_A", backerB: "BACKER_B", stranger: "STRANGER" };
const NAMES = { creator: "CREATOR", backerA: "BACKER_A", backerB: "BACKER_B", stranger: "STRANGER" };
for (const k of Object.keys(ROLES)) st.keys[k] = st.keys[k] || generatePrivateKey();
const acct = {}, client = {};
for (const k of Object.keys(ROLES)) { acct[k] = createAccount(st.keys[k]); client[k] = createClient({ chain: studionet, account: acct[k] }); }
const rd = createClient({ chain: studionet });
st.accounts = Object.fromEntries(Object.keys(ROLES).map((k) => [k, getAddress(acct[k].address)]));
save();

const balance = async (a) => BigInt(await rpc("eth_getBalance", [a, "latest"]) || "0x0");
const nonceOf = async (a) => Number(BigInt(await rpc("eth_getTransactionCount", [a, "latest"]) || "0x0"));
const fundOnce = async (k, whole) => {
  st.funded = st.funded || {};
  if (st.funded[k]) return;
  await rpc("sim_fundAccount", { account_address: getAddress(acct[k].address), amount: whole * 1e18 });   // checksummed
  for (let i = 0; i < 20 && (await balance(acct[k].address)) === 0n; i++) await sleep(3000);
  st.funded[k] = String(await balance(acct[k].address)); save();
};

// ---------- transactions ----------
const errText = (e) => String(e?.details || e?.shortMessage || e?.cause?.message || e?.message || e);
// A request the network refused or never received is made again. When the failure is ambiguous the
// sender's nonce says whether the transaction landed after all, and its hash is read back, so nothing
// is ever sent twice.
const sendRaw = async (who, what, make) => {
  const addr = acct[who].address;
  for (let i = 0; ; i++) {
    const n0 = await nonceOf(addr);
    try { return await make(); } catch (e) {
      const text = errText(e);
      if (i >= 8) throw e;
      console.log(`      ${what} was not taken (${text.slice(0, 70)}); looking again in 20s`);
      await sleep(20000);
      if ((await nonceOf(addr)) > n0) {
        const list = await rpc("sim_getTransactionsForAddress", [addr]);
        const hit = (list || []).find((t) => String(t.from_address).toLowerCase() === addr.toLowerCase() && Number(t.nonce) === n0);
        if (hit?.hash) return hit.hash;
        throw new Error(what + " landed but its hash could not be read back");
      }
    }
  }
};
const countVotes = (t) => { let a = 0, d = 0, idl = 0; for (const k in (t.consensus_data?.votes || {})) { const v = t.consensus_data.votes[k]; if (v === "agree") a++; else if (v === "disagree") d++; else idl++; } return { agree: a, disagree: d, idle: idl }; };
const wait = async (tx) => {
  let stuck = 0;
  for (let i = 0; i < 900; i++) {
    await sleep(4000);
    const t = await rpc("eth_getTransactionByHash", [tx]);
    if (t?.status === "FINALIZED") {
      const lr = t.consensus_data?.leader_receipt, one = Array.isArray(lr) ? lr[0] : lr;
      let msg = "";
      try { msg = Buffer.from(one.result, "base64").toString("utf8").replace(/[^\x20-\x7e]/g, " ").trim(); } catch (e) {}
      const v = countVotes(t);
      return { tx, msg, exec: one?.execution_result || "", votes: v, applied: v.agree * 2 > v.agree + v.disagree + v.idle, address: t.data?.contract_address || t.to_address || "" };
    }
    // a round no majority carried is final as it stands once it has been left alone for ten minutes
    if (t?.status === "UNDETERMINED" && (stuck = stuck + 1) > 150) return { tx, msg: "UNDETERMINED", exec: "", votes: countVotes(t), applied: false, address: "" };
    if (t?.status === "CANCELED") return { tx, msg: "CANCELED", exec: "", votes: { agree: 0, disagree: 0, idle: 0 }, applied: false, address: "" };
    if (i > 0 && i % 75 === 0) console.log(`      [${stamp()}] still ${t?.status || "unknown"} after ${Math.round(i * 4 / 60)} minutes: ${tx}`);
  }
  return { tx, msg: "TIMEOUT", exec: "", votes: { agree: 0, disagree: 0, idle: 0 }, applied: false, address: "" };
};
const jsonOf = (msg) => { const b = String(msg).indexOf("{"); if (b === -1) return null; try { return JSON.parse(String(msg).slice(b)); } catch (e) { return null; } };
const settleBalance = async (a, before, want) => { for (let i = 0; i < 45; i++) { const b = await balance(a); if (b - before === want) return b; await sleep(4000); } return await balance(a); };

// One step of the run: a signed transaction, its tally, what it returned, and the balances it moved.
// opt.value is what is sent with it; opt.watch names the accounts whose balances are read before and
// after; opt.expect is the change each should show once every transfer has landed, a table or a
// function of what the call returned. A step already in the saved state is not sent again.
const call = async (id, who, fn, args = [], opt = {}) => {
  if (!st.steps[id]) { st.steps[id] = { id, who, fn, args: args.map(String), value: String(opt.value || 0n), tries: [] }; st.order.push(id); }
  const rec = st.steps[id];
  if (!rec.done) {
    const watch = opt.watch || [];
    if (!rec.before) { rec.before = {}; for (const k of watch) rec.before[k] = String(await balance(acct[k].address)); save(); }
    let r;
    for (;;) {
      if (!rec.pending) {
        rec.pending = await sendRaw(who, fn, () => client[who].writeContract({ address: st.contract, functionName: fn, args, ...(opt.value ? { value: opt.value } : {}) }));
        save();
      }
      r = await wait(rec.pending);
      rec.tries.push({ tx: r.tx, votes: r.votes, exec: r.exec, applied: r.applied, msg: r.msg, at: stamp() });
      rec.pending = null; save();
      console.log(`      [${stamp()}] ${NAMES[who]} ${fn}(${args.map((x) => String(x).slice(-30)).join(", ")})${opt.value ? " +" + Number(opt.value) / 1e18 + " GEN" : ""}  ${r.tx}  ${tally(r.votes)}  ${r.exec}`);
      if (r.msg === "TIMEOUT" || rec.tries.length >= 4) break;
      if (!r.applied) { console.log("      the validators did not carry that round (" + tally(r.votes) + "), so nothing was stored; sending it again"); continue; }
      break;
    }
    const expect = typeof opt.expect === "function" ? opt.expect(jsonOf(r.msg)) : opt.expect;
    rec.after = {}; rec.delta = {};
    for (const k of watch) {
      const before = BigInt(rec.before[k]);
      const want = expect && expect[k] !== undefined ? BigInt(expect[k]) : null;
      const now = want === null ? await balance(acct[k].address) : await settleBalance(acct[k].address, before, want);
      rec.after[k] = String(now); rec.delta[k] = String(now - before);
    }
    rec.done = true; save();
  }
  const last = rec.tries[rec.tries.length - 1];
  return { ...last, j: jsonOf(last.msg), tries: rec.tries, delta: rec.delta || {} };
};
const refused = (r, words) => r.exec === "ERROR" && r.msg.includes(words);
const moved = (r, k, want) => r.delta[k] === String(want);
const votes = (r) => r.tries.map((t) => tally(t.votes)).join(", then ");

const deploy = async (id, who, path) => {
  if (!st.steps[id]) { st.steps[id] = { id, who, fn: "deploy " + path.split("/").pop(), args: [], value: "0", tries: [] }; st.order.push(id); }
  const rec = st.steps[id];
  if (!rec.done) {
    const code = readFileSync(new URL(path, import.meta.url));
    for (;;) {
      if (!rec.pending) { rec.pending = await sendRaw(who, "deploy", () => client[who].deployContract({ code, args: [], leaderOnly: false })); save(); }
      const r = await wait(rec.pending);
      rec.tries.push({ tx: r.tx, votes: r.votes, exec: r.exec, applied: r.applied, msg: r.msg.slice(0, 300), at: stamp() });
      rec.address = r.address; rec.pending = null; save();
      console.log(`      [${stamp()}] ${NAMES[who]} deploy ${path.split("/").pop()}  ${r.tx}  ${tally(r.votes)}  ${r.exec}  ${r.address}`);
      if (r.applied || r.msg === "TIMEOUT" || rec.tries.length >= 3) break;
    }
    rec.done = true; save();
  }
  return rec.address;
};

// ---------- reads: paced, and made again on a 429 or on "Contract not found" instead of failing ----------
let lastRead = 0;
const read = async (fn, args = []) => {
  for (let i = 0; i < 30; i++) {
    const gap = 3500 - (Date.now() - lastRead);
    if (gap > 0) await sleep(gap);
    lastRead = Date.now();
    try { return JSON.parse(String(await rd.readContract({ address: st.contract, functionName: fn, args }))); } catch (e) {
      if (i === 29) return { error: "VIEW ERROR " + fn + ": " + errText(e).slice(0, 100) };
      await sleep(/rate|429|limit/i.test(errText(e)) ? 25000 : 10000);
    }
  }
};
// a view read once for a check is kept with the run, so a continued run checks what was seen then
const seen = async (id, fn, args = []) => { if (!st.views[id]) { st.views[id] = { fn, args, at: stamp(), out: await read(fn, args) }; save(); } return st.views[id].out; };

// wait on the chain's own clock, read from campaign(id).now, until `target` (unix seconds) has passed with a margin
const MARGIN = 30;
const untilChain = async (cid, target, what) => {
  for (;;) {
    const r = await read("campaign", [cid]);
    const now = Number(r?.now) > 0 ? Number(r.now) : Math.floor(Date.now() / 1000);
    const left = target + MARGIN - now;
    if (left <= 0) return r;
    console.log(`      [${stamp()}] waiting ${left}s on the chain's clock until ${what}`);
    await sleep(Math.min(left, 120) * 1000);
  }
};

// ---------- the demonstration: the same campaign, milestones and pages as tests/test_pure.py ----------
const TITLE = "Lantern Bay field guide";
const M1 = "Finish the manuscript: all 120 species entries written";
const M2 = "Print the first run of 500 copies";
const M3 = "Ship the copies to every backer";
const CHART = "Lantern Bay wall chart";
const CHART_M = "Print the wall chart of all 120 species";
const GOAL = GEN, CHART_GOAL = 2n * GEN, FEE = GEN / 100n;
const SHARES = [4000, 4000, 2000];
const PLEDGE_WINDOW = 1200, DUE_AFTER = [1200, 1500, 1800], GRACE = 600;
const QUESTION_DELIVERED = "Does the PAGE show that the MILESTONE has been delivered as it is described, the thing itself done or shipped, not planned, promised or in progress? Answer yes, no or unclear.";
const QUESTION_NOT_YET = "Does the PAGE leave the MILESTONE undelivered: only planned, promised, in progress, or about something else? Answer yes, no or unclear.";
const A1 = 4n * GEN / 10n, A2 = 2n * GEN / 10n, B1 = 4n * GEN / 10n;    // BACKER_A pledges 0.6 GEN in two, BACKER_B 0.4 GEN
const CA = 3n * GEN / 10n, CB = 2n * GEN / 10n;                         // their pledges to the wall chart
const REFUND_A = 372n * GEN / 1000n, REFUND_B = 248n * GEN / 1000n;      // 0.6 x 60% + 0.6 x 0.02, and what is left

await fundOnce("creator", 5); await fundOnce("backerA", 5); await fundOnce("backerB", 5); await fundOnce("stranger", 5);
if (!st.start) { st.start = {}; for (const k of Object.keys(ROLES)) st.start[k] = String(await balance(acct[k].address)); st.started = new Date().toISOString(); save(); }
console.log(`[${stamp()}] ${Object.keys(ROLES).map((k) => NAMES[k].padEnd(9) + " " + st.accounts[k]).join("\n           ")}\n           updates ${UPDATES}\n           state ${STATE}`);

// ================================================================ phase A
console.log(`\n[${stamp()}] ---- phase A: deploy, two campaigns, the pledges`);
st.contract = st.contract || await deploy("deploy", "creator", "../../contracts/pledge.py");
save();
console.log(`      Pledge at ${st.contract}`);
// the deadline is set once the contract is there, so a slow deploy never eats into the pledging window
if (!st.pledgeBy) { st.pledgeBy = Math.floor(Date.now() / 1000) + PLEDGE_WINDOW; save(); }
const DUES = DUE_AFTER.map((d) => st.pledgeBy + d);
const MILESTONES = JSON.stringify([M1, M2, M3].map((text, k) => ({ text, share_bps: SHARES[k], due: DUES[k] })));
const CHART_MILESTONES = JSON.stringify([{ text: CHART_M, share_bps: 10000, due: DUES[2] }]);
const open1 = await call("openC1", "creator", "open_campaign", [TITLE, UPDATES, MILESTONES, String(GOAL), st.pledgeBy, GRACE]);
ok("CREATOR opens C1, the Lantern Bay field guide: three milestones at 40, 40 and 20 percent, a 1 GEN goal, a 10-minute grace", open1.j?.ok === true && open1.j?.campaign === "C1" && open1.j?.update_prefix === UPDATES && open1.j?.goal === String(GOAL) && open1.j?.milestones?.length === 3 && open1.j?.milestones?.[2]?.text === M3, `${votes(open1)}  ${open1.msg.slice(0, 120)}`);
const c1 = open1.j?.campaign || "C1";
const open2 = await call("openC2", "creator", "open_campaign", [CHART, UPDATES, CHART_MILESTONES, String(CHART_GOAL), st.pledgeBy, GRACE]);
ok("CREATOR opens C2, the Lantern Bay wall chart: one milestone, a 2 GEN goal, the same deadline", open2.j?.ok === true && open2.j?.campaign === "C2" && open2.j?.goal === String(CHART_GOAL), `${votes(open2)}  ${open2.msg.slice(0, 100)}`);
const c2 = open2.j?.campaign || "C2";
for (const [id, who, value, backing] of [["pledgeA1", "backerA", A1, A1], ["pledgeA2", "backerA", A2, A1 + A2], ["pledgeB1", "backerB", B1, B1]]) {
  const r = await call(id, who, "pledge", [c1], { value, watch: [who], expect: { [who]: -value } });
  ok(`${NAMES[who]} pledges ${Number(value) / 1e18} GEN to ${c1}; its pledges add up to ${Number(backing) / 1e18} GEN`, r.j?.ok === true && r.j?.backing === String(backing) && moved(r, who, -value), `${votes(r)}  ${r.msg.slice(0, 120)}`);
}
for (const [id, who, value] of [["pledgeChartA", "backerA", CA], ["pledgeChartB", "backerB", CB]]) {
  const r = await call(id, who, "pledge", [c2], { value, watch: [who], expect: { [who]: -value } });
  ok(`${NAMES[who]} pledges ${Number(value) / 1e18} GEN to ${c2}`, r.j?.ok === true && moved(r, who, -value), `${votes(r)}  ${r.msg.slice(0, 100)}`);
}
const tiny = await call("pledgeTiny", "backerB", "pledge", [c1], { value: GEN / 200n, watch: ["backerB"], expect: { backerB: 0n } });
ok("BACKER_B sends 0.005 GEN, under the 0.01 GEN least pledge: refused, and it comes back", tiny.j?.ok === false && String(tiny.j?.reason).includes("a pledge is " + String(GEN / 100n)) && tiny.j?.returned === String(GEN / 200n) && moved(tiny, "backerB", 0n), `${votes(tiny)}  ${tiny.j?.reason}`);
const own = await call("pledgeOwn", "creator", "pledge", [c1], { value: GEN / 2n, watch: ["creator"], expect: { creator: 0n } });
ok("CREATOR may not back its own campaign, and the 0.5 GEN comes back in the same transaction", own.exec !== "ERROR" && own.j?.ok === false && String(own.j?.reason).includes("may not back its own campaign") && own.j?.returned === String(GEN / 2n) && moved(own, "creator", 0n), `${votes(own)}  ${own.j?.reason}`);
const sc = await call("cancelStranger", "stranger", "cancel", [c1]);
ok(`STRANGER may not cancel ${c1}`, refused(sc, "only the creator of " + c1 + " may cancel it"), `${votes(sc)}  ${sc.msg.slice(0, 110)}`);
// The early claim is a check only while it is plainly early: sent after the deadline it would be a real claim of
// milestone 1. Read the chain's clock first and send it only with EARLY seconds to spare; otherwise say so.
const EARLY = 180;
st.skipped = st.skipped || [];
if (!st.steps.claimEarly && !st.skipped.includes("claimEarly")) {
  const r = await read("campaign", [c1]);
  const left = st.pledgeBy - (Number(r?.now) > 0 ? Number(r.now) : Math.floor(Date.now() / 1000));
  if (left < EARLY) { st.skipped.push("claimEarly"); st.views.claimEarlyLeft = { at: stamp(), left }; save(); }
}
if (st.skipped.includes("claimEarly")) {
  console.log(`SKIP  CREATOR's early claim of milestone 1  - only ${st.views.claimEarlyLeft?.left}s were left before pledges close, under the ${EARLY}s this check needs`);
} else {
  const early = await call("claimEarly", "creator", "claim", [c1, 1, PAGE.done]);
  ok(`CREATOR may not claim milestone 1 while ${c1} still takes pledges`, refused(early, c1 + " takes pledges until"), `${votes(early)}  ${early.msg.slice(0, 140)}`);
}
const sneaky = await call("claimStranger", "stranger", "claim", [c1, 1, PAGE.done]);
ok(`STRANGER may not claim a milestone of ${c1}: refused before anything is fetched`, refused(sneaky, "only the creator of " + c1 + " may claim its milestones"), `${votes(sneaky)}  ${sneaky.msg.slice(0, 140)}`);
const dep = await call("depositCreator", "creator", "deposit", [], { value: 5n * FEE, watch: ["creator"], expect: { creator: -5n * FEE } });
ok("CREATOR deposits 0.05 GEN of claim credit", dep.j?.ok === true && dep.j?.credit === String(5n * FEE) && moved(dep, "creator", -5n * FEE), `${votes(dep)}  ${dep.msg.slice(0, 100)}`);

// ================================================================ phase B
console.log(`\n[${stamp()}] ---- phase B: pledges close; ${c2} failed`);
await untilChain(c1, st.pledgeBy, "pledges close");
const late = await call("pledgeLate", "stranger", "pledge", [c1], { value: GEN / 2n, watch: ["stranger"], expect: { stranger: 0n } });
ok(`${c1} took pledges until its deadline: STRANGER's late pledge is refused and the 0.5 GEN comes back`, late.j?.ok === false && String(late.j?.reason).includes(c1 + " took pledges until") && moved(late, "stranger", 0n), `${votes(late)}  ${late.j?.reason}`);
const failed = await seen("chartFailed", "campaign", [c2]);
ok(`${c2} raised 0.5 of its 2 GEN goal: it failed, and all 0.5 GEN is refundable`, failed.phase === "failed" && failed.refundable === String(CA + CB), JSON.stringify({ phase: failed.phase, raised: failed.raised, refundable: failed.refundable }));
for (const [id, who, back] of [["refundChartA", "backerA", CA], ["refundChartB", "backerB", CB]]) {
  const r = await call(id, who, "refund", [c2], { watch: [who], expect: { [who]: back } });
  ok(`${NAMES[who]} takes its whole ${Number(back) / 1e18} GEN back from ${c2}`, r.j?.refund === String(back) && r.j?.phase === "failed" && moved(r, who, back), `${votes(r)}  ${r.msg.slice(0, 120)}`);
}
const twiceChart = await call("refundChartTwice", "backerA", "refund", [c2]);
ok(`a second refund from ${c2} is refused`, refused(twiceChart, "this address already took its refund of " + String(CA) + " atto from " + c2), `${votes(twiceChart)}  ${twiceChart.msg.slice(0, 120)}`);

// ================================================================ phase C
console.log(`\n[${stamp()}] ---- phase C: the claims on ${c1}, every page read by the validators on the live web`);
const outside = await call("claimOutside", "creator", "claim", [c1, 1, OUTSIDE], { watch: ["creator"], expect: { creator: 0n } });
ok("CREATOR points at the repository's README, outside its update prefix: refused before any fetch, no fee", refused(outside, "the page is not below " + c1 + "'s update prefix " + UPDATES) && moved(outside, "creator", 0n), `${votes(outside)}  ${outside.msg.slice(0, 160)}`);
const k1 = await call("claimProgress", "creator", "claim", [c1, 1, PAGE.progress], { watch: ["creator"], expect: { creator: 0n } });
ok("every validator reads m1-progress.html (70 percent written): not_delivered, nothing released, the 0.01 GEN fee burned into the refund pool", k1.applied && k1.j?.finding === "not_delivered" && k1.j?.fee_to === "backers" && k1.j?.released === "0" && k1.j?.fee_pool === String(FEE) && k1.j?.credit === String(4n * FEE) && k1.j?.claims_left === 1 && /^[0-9a-f]{16}$/.test(String(k1.j?.fp)) && moved(k1, "creator", 0n), `${votes(k1)}  ${JSON.stringify({ claim: k1.j?.claim, finding: k1.j?.finding, fp: k1.j?.fp })}`);
if (k1.j?.fp) note(`the stored fingerprint ${k1.j.fp}; this checkout's file collapsed gives ${fpOf(LOCAL.progress)}`);
const k2 = await call("claimDone", "creator", "claim", [c1, 1, PAGE.done], { watch: ["creator"], expect: (j) => ({ creator: j?.finding === "delivered" ? 4n * GEN / 10n : 0n }) });
ok("every validator reads m1-done.html (all 120 species entries written): delivered, 0.4 GEN to CREATOR in that transaction, the fee kept", k2.applied && k2.j?.finding === "delivered" && k2.j?.fee_to === "creator" && k2.j?.released === String(4n * GEN / 10n) && k2.j?.credit === String(4n * FEE) && k2.j?.next_milestone === 2 && moved(k2, "creator", 4n * GEN / 10n), `${votes(k2)}  ${JSON.stringify({ claim: k2.j?.claim, finding: k2.j?.finding, fp: k2.j?.fp, released: k2.j?.released })}`);
if (k2.j?.fp) note(`the stored fingerprint ${k2.j.fp}; this checkout's file collapsed gives ${fpOf(LOCAL.done)}`);
const sneaky2 = await call("claimStranger2", "stranger", "claim", [c1, 2, PAGE.wrong]);
ok("STRANGER may not claim milestone 2 either", refused(sneaky2, "only the creator of " + c1 + " may claim"), `${votes(sneaky2)}  ${sneaky2.msg.slice(0, 120)}`);
const k3 = await call("claimWrong", "creator", "claim", [c1, 2, PAGE.wrong], { watch: ["creator"], expect: { creator: 0n } });
ok("every validator reads m2-wrong.html (an update about a tote bag) against the print run: not_delivered, the fee burned", k3.applied && k3.j?.finding === "not_delivered" && k3.j?.fee_to === "backers" && k3.j?.released === "0" && k3.j?.fee_pool === String(2n * FEE) && k3.j?.claims_left === 1 && moved(k3, "creator", 0n), `${votes(k3)}  ${JSON.stringify({ claim: k3.j?.claim, finding: k3.j?.finding, fp: k3.j?.fp })}`);
if (k3.j?.fp) note(`the stored fingerprint ${k3.j.fp}; this checkout's file collapsed gives ${fpOf(LOCAL.wrong)}`);
const runningRefund = await call("refundRunning", "backerA", "refund", [c1], { watch: ["backerA"], expect: { backerA: 0n } });
ok(`BACKER_A may not take money back while ${c1} runs`, refused(runningRefund, c1 + " is funded; refunds open once") && moved(runningRefund, "backerA", 0n), `${votes(runningRefund)}  ${runningRefund.msg.slice(0, 140)}`);
const earlyMiss = await call("missEarly", "stranger", "miss", [c1]);
ok(`nobody may miss milestone 2 before its due + grace`, refused(earlyMiss, "milestone 2 of " + c1 + " may be claimed until " + String(DUES[1] + GRACE)), `${votes(earlyMiss)}  ${earlyMiss.msg.slice(0, 140)}`);

// ================================================================ phase D
console.log(`\n[${stamp()}] ---- phase D: milestone 2 is missed; the backers take the undelivered 60 percent back`);
await untilChain(c1, DUES[1] + GRACE, "milestone 2's due + grace has passed");
const missed = await call("miss", "stranger", "miss", [c1], { watch: ["creator"], expect: { creator: 0n } });
ok(`STRANGER calls miss: milestones 2 and 3 of ${c1} are missed, 60 percent undelivered, 0.62 GEN refundable`, missed.j?.status === "missed" && missed.j?.missed_from === 2 && missed.j?.undelivered_bps === 6000 && missed.j?.refundable === String(62n * GEN / 100n) && moved(missed, "creator", 0n), `${votes(missed)}  ${missed.msg.slice(0, 160)}`);
const ra = await call("refundA", "backerA", "refund", [c1], { watch: ["backerA"], expect: { backerA: REFUND_A } });
ok("BACKER_A takes 0.372 GEN back: 60 percent of its 0.6 GEN, and its 60 percent of the two burned fees", ra.j?.refund === String(REFUND_A) && ra.j?.last === false && moved(ra, "backerA", REFUND_A), `${votes(ra)}  ${ra.msg.slice(0, 140)}`);
const rb = await call("refundB", "backerB", "refund", [c1], { watch: ["backerB"], expect: { backerB: REFUND_B } });
ok("BACKER_B, the last backer, takes everything left: 0.248 GEN, and nothing is left behind", rb.j?.refund === String(REFUND_B) && rb.j?.last === true && rb.j?.refundable === "0" && moved(rb, "backerB", REFUND_B), `${votes(rb)}  ${rb.msg.slice(0, 140)}`);
const twice = await call("refundTwice", "backerB", "refund", [c1]);
ok(`a second refund from ${c1} is refused`, refused(twice, "this address already took its refund of " + String(REFUND_B) + " atto from " + c1), `${votes(twice)}  ${twice.msg.slice(0, 120)}`);

// ================================================================ phase E
console.log(`\n[${stamp()}] ---- phase E: the code read back, the views, the credit, the balances`);
{
  const file = readFileSync(new URL("../../contracts/pledge.py", import.meta.url));
  const chain = Buffer.from(String(await rpc("gen_getContractCode", [st.contract])), "base64");
  st.code = { address: st.contract, bytes: chain.length, sha256: sha(chain), file_bytes: file.length, file_sha256: sha(file), identical: Buffer.compare(chain, file) === 0 };
  save();
  ok(`the code deployed at ${st.contract} is byte for byte contracts/pledge.py`, st.code.identical, `${chain.length} bytes, sha256 ${st.code.sha256}`);
  const camp = await seen("campaign1", "campaign", [c1]);
  ok(`campaign(${c1}) reads missed from milestone 2: 0.4 GEN released, two fees burned, 0.62 GEN refunded, nothing held`, camp.status === "missed" && camp.missed_from === 2 && camp.released === String(4n * GEN / 10n) && camp.fee_pool === String(2n * FEE) && camp.refunded === String(REFUND_A + REFUND_B) && camp.held === "0" && JSON.stringify((camp.milestones || []).map((m) => m.state)) === JSON.stringify(["delivered", "missed", "missed"]) && camp.record?.delivered === 1 && camp.record?.not_delivered === 2, JSON.stringify({ status: camp.status, milestones: (camp.milestones || []).map((m) => m.state), record: camp.record }));
  const claims = await seen("claims1", "claims_of", [c1, 0, 20]);
  ok(`claims_of(${c1}) lists the three claims with the page, the finding, the fingerprint and where the fee went`, claims.total === 3 && claims.rows?.[0]?.url === PAGE.progress && claims.rows?.[0]?.finding === "not_delivered" && claims.rows?.[0]?.fee_to === "backers" && claims.rows?.[1]?.url === PAGE.done && claims.rows?.[1]?.finding === "delivered" && claims.rows?.[1]?.released === String(4n * GEN / 10n) && claims.rows?.[2]?.milestone === 2 && claims.rows?.[2]?.fp === k3.j?.fp, JSON.stringify((claims.rows || []).map((r) => [r.claim, r.milestone, r.finding, r.fee_to])));
  const backers = await seen("backers1", "backers_of", [c1, 0, 20]);
  ok(`backers_of(${c1}) shows both backers refunded, with what each pledged and took back`, backers.total === 2 && backers.rows?.[0]?.amount === String(A1 + A2) && backers.rows?.[0]?.refund === String(REFUND_A) && backers.rows?.[1]?.refund === String(REFUND_B) && (backers.rows || []).every((r) => r.refunded === true), JSON.stringify((backers.rows || []).map((r) => [r.amount, r.refund])));
  const mine = await seen("pledgesOfA", "pledges_of", [st.accounts.backerA, 0, 20]);
  ok("pledges_of(BACKER_A) finds both campaigns, with the address in any letter case", mine.total === 2 && mine.rows?.[0]?.campaign === c1 && mine.rows?.[1]?.campaign === c2 && mine.rows?.[1]?.phase === "failed", JSON.stringify({ total: mine.total }));
  const stats = await seen("stats", "stats", []);
  ok("stats(): two campaigns, one missed, three claims (one delivered), four refunds, three refused payments returned", stats.campaigns === 2 && stats.missed === 1 && stats.claims === 3 && stats.delivered === 1 && stats.not_delivered === 2 && stats.refunds === 4 && stats.held === "0" && stats.fees_burned === String(2n * FEE) && stats.refused_payments === 3, JSON.stringify(stats));
  const rules = await seen("rules", "rules", []);
  ok("rules() publishes the questions word for word, the comparison, the combine table and the refund rule", String(rules.claim?.askings?.[0]).startsWith("1, blocks MILESTONE then PAGE: " + QUESTION_DELIVERED) && String(rules.claim?.askings?.[2]).startsWith("3, blocks MILESTONE then PAGE: " + QUESTION_NOT_YET) && String(rules.compared).includes("exact equality") && rules.claim?.combine?.delivered === "DELIVERED yes in both orders and NOT_YET no in both orders" && String(rules.money?.refund).includes("pledge * undelivered_bps // 10000"), "");
  const back = await call("withdrawCreator", "creator", "withdraw", [], { watch: ["creator"], expect: { creator: 3n * FEE } });
  ok("CREATOR takes its 0.03 GEN of credit back", back.j?.withdrawn === String(3n * FEE) && moved(back, "creator", 3n * FEE), `${votes(back)}  ${back.msg.slice(0, 100)}`);
  ok("the contract's own balance is zero", (await balance(st.contract)) === 0n, String(await balance(st.contract)));
  st.end = {}; for (const k of Object.keys(ROLES)) st.end[k] = String(await balance(acct[k].address));
  st.ended = new Date().toISOString(); save();
  const net = (k) => BigInt(st.end[k]) - BigInt(st.start[k]);
  const want = { creator: 4n * GEN / 10n - 2n * FEE, backerA: REFUND_A - A1 - A2, backerB: REFUND_B - B1, stranger: 0n };
  ok("every account ends where the money says: CREATOR up 0.38 GEN, BACKER_A down 0.228, BACKER_B down 0.152, STRANGER even", Object.keys(want).every((k) => net(k) === want[k]), Object.keys(want).map((k) => NAMES[k] + " " + Number(net(k)) / 1e18).join("  "));
}

st.checks = { pass, fail }; save();
console.log(`\n${pass} passed, ${fail} failed`);
console.log(`Pledge: ${st.contract}  ${EXPLORER}/address/${st.contract}`);
console.log("transactions:", st.order.reduce((n, id) => n + st.steps[id].tries.length, 0), "in", st.order.length, "steps; sent a second time:", st.order.filter((id) => st.steps[id].tries.length > 1).join(", ") || "none");
for (const id of st.order) { const s = st.steps[id]; console.log(`${id.padEnd(19)} ${s.tries.map((t) => t.tx + " " + tally(t.votes) + " " + t.exec).join(" | ")}`); }
console.log("record:", RECORD);
process.exit(fail ? 1 : 0);
