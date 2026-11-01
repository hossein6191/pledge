// Whole campaigns through the in-memory contract of mock mode, from node, with no browser:
//
//   node --test tests/unit/mock-flow.test.mjs
//
// A visitor backs the demo campaign alone and the demo creator claims its fixed pages: not delivered,
// delivered, a page about the wrong milestone read as unclear, a repeat, a miss and the refunds; then a
// completed campaign, a failed one, a cancelled one, a page that cannot be fetched, and the README's
// worked example with its refunds exact to the atto. Every refusal on the way is the contract's, and
// after every step no atto is created or lost, the contract holds exactly every campaign's balance plus
// all claim credit, and every passbook closes on the contract's own figure.

import test from "node:test";
import assert from "node:assert/strict";

import * as mock from "../../lib/chain-mock.ts";
import { calls } from "../../lib/calls.ts";
import { DEMO_DEPOSIT, DEMO_TIMES, DEMO_MILESTONES, DEMO_TITLE, demoSteps } from "../../lib/demo-creator.ts";
import { passbookLines } from "../../lib/passbook.ts";
import { campaignGuide, campaignState } from "../../lib/guide.ts";
import { mapBacking, mapCampaign, mapClaim } from "../../lib/mappers.ts";
import { milestonesJson } from "../../lib/rules.ts";

const { VISITOR, DEMO_CREATOR, MY_CREATOR, EARLIER_BACKER, PASSER_BY } = mock;
const GEN = 10n ** 18n;
const FEE = GEN / 100n;

const view = (fn, args) => JSON.parse(mock.viewNow(fn, args));
const send = (who, call) => mock.sendNow(who, call).status;
const ok = (s) => s.status === "FINALIZED" && !s.undetermined && s.result?.ok === true;
const refusedWith = (s, words) => s.exec === "ERROR" && s.message.includes("[EXPECTED] " + words);

async function world() {
  let sum = mock.mockContractBalance();
  for (const a of mock.ACCOUNTS) sum += await mock.balanceOf(a);
  return sum;
}

let TOTAL = 0n;

/** Nothing created or lost; the contract holds every campaign's balance plus all credit; every passbook closes. */
async function conserved(step) {
  const { held, credit, balance } = mock.mockHeld();
  assert.equal(balance, held + credit, `${step}: the contract's balance is what it holds plus all claim credit`);
  assert.equal(await world(), TOTAL, `${step}: no atto created or lost`);
  const stats = view("stats", []);
  let sum = 0n;
  for (let k = 1; k <= stats.campaigns; k++) {
    const c = view("campaign", ["C" + k]);
    assert.equal(BigInt(c.held), BigInt(c.raised) - BigInt(c.released) + BigInt(c.fee_pool) - BigInt(c.refunded), `${step}: C${k} holds raise - released + fees - refunded`);
    sum += BigInt(c.held);
    const backers = view("backers_of", ["C" + k, 0, 20]).rows.map(mapBacking);
    const claims = view("claims_of", ["C" + k, 0, 20]).rows.map(mapClaim);
    const lines = passbookLines({ id: "C" + k }, backers, claims);
    assert.equal(lines.length ? lines[lines.length - 1].balance : 0n, BigInt(c.held), `${step}: C${k}'s passbook closes on its held`);
  }
  assert.equal(BigInt(stats.held), sum, `${step}: stats().held is every campaign's balance`);
  assert.equal(BigInt(stats.credit), credit, `${step}: stats().credit is all claim credit`);
}

/** A fresh demo campaign, opened by the demo creator now. */
async function openDemo() {
  const a = await mock.demoOpen();
  assert.ok(a.ok, a.reason);
  const st = await finalOf(a.hash);
  assert.ok(ok(st));
  return st.result.campaign;
}

test("seeded: the README's worked example, exact to the atto", async () => {
  TOTAL = await world();
  await conserved("seeded");
  const c1 = view("campaign", ["C1"]);
  assert.equal(c1.status, "missed");
  assert.equal(c1.missed_from, 2);
  assert.equal(BigInt(c1.released), (4n * GEN) / 10n, "the creator was paid 0.4 GEN for the manuscript");
  assert.equal(BigInt(c1.fee_pool), 2n * FEE, "two burned fees");
  const rows = view("backers_of", ["C1", 0, 20]).rows;
  const a = rows.find((r) => r.backer === EARLIER_BACKER);
  const b = rows.find((r) => r.backer === PASSER_BY);
  assert.equal(BigInt(a.refund), (372n * GEN) / 1000n, "backer A took 0.6 x 60% + 0.6 x 0.02 = 0.372");
  assert.equal(BigInt(b.refund_due), (248n * GEN) / 1000n, "backer B, the last, is owed what is left: 0.248");
  const before = await mock.balanceOf(PASSER_BY);
  const s = send(PASSER_BY, calls.refund("C1"));
  assert.ok(ok(s));
  assert.equal(s.result.last, true);
  assert.equal((await mock.balanceOf(PASSER_BY)) - before, (248n * GEN) / 1000n);
  assert.equal(view("campaign", ["C1"]).held, "0", "the books close at zero");
  assert.ok(refusedWith(send(PASSER_BY, calls.refund("C1")), "this address already took its refund of 248000000000000000 atto from C1"));
  assert.equal(view("campaign", ["C2"]).phase, "failed");
  await conserved("C1 closed");
});

test("one visitor backs the demo campaign alone; the creator's posts are read; a miss and the refund", async () => {
  const id = view("stats", []).campaigns === 4 ? "C4" : await openDemo();
  assert.equal(view("campaign", [id]).title, DEMO_TITLE);
  // the creator may not back its own campaign; too small a pledge comes straight back
  let s = send(DEMO_CREATOR, calls.pledge(id, GEN / 2n));
  assert.ok(ok(s) === false && s.result.ok === false && s.result.reason.includes("may not back its own campaign") && s.result.returned === String(GEN / 2n));
  s = send(VISITOR, calls.pledge(id, GEN / 1000n));
  assert.ok(s.result.ok === false && s.result.reason.includes("a pledge is 10000000000000000 (0.01 GEN)"));
  assert.equal((await mock.demoClaim(id, "m1-done")).ok, false, "nothing is claimed while it takes pledges");
  assert.ok(ok(send(VISITOR, calls.pledge(id, GEN / 4n))));
  assert.ok(ok(send(VISITOR, calls.pledge(id, GEN / 4n))), "pledges add up");
  assert.equal((await mock.demoOpen()).ok, false, "no second demo campaign while one takes pledges");
  await conserved("pledged");
  assert.ok(refusedWith(send(VISITOR, calls.miss(id)), id + " takes pledges until"));
  mock.advanceClock(DEMO_TIMES.pledgeWindow + 5);
  let c = view("campaign", [id]);
  assert.equal(c.phase, "funded");
  assert.ok(view("backers_of", [id, 0, 20]).rows[0].n_pledges === 2);
  s = send(VISITOR, calls.pledge(id, GEN / 10n));
  assert.ok(s.result.ok === false && s.result.reason.includes("took pledges until"), "a late pledge comes back");
  assert.ok(refusedWith(send(VISITOR, calls.claim(id, 1, mock.mockUpdate("m1-done"))), "only the creator of " + id + " may claim its milestones"));
  assert.ok(refusedWith(send(VISITOR, calls.cancel(id)), "only the creator of " + id + " may cancel it"));

  // the progress post: not delivered, a fee burned
  const credit0 = BigInt(view("credit", [DEMO_CREATOR]).credit);
  let a = await mock.demoClaim(id, "m1-progress");
  assert.ok(a.ok);
  s = await finalOf(a.hash);
  assert.equal(s.result.finding, "not_delivered");
  assert.equal(s.result.fp, "7a04abcc0653d12d");
  assert.equal(BigInt(view("credit", [DEMO_CREATOR]).credit), credit0 - FEE);
  c = view("campaign", [id]);
  assert.equal(c.fee_pool, String(FEE));
  assert.equal(campaignState(c.phase, { n: 1, claims: 1, lastFinding: "not_delivered" }, false), "not_delivered");
  await conserved("not delivered");

  // the finished manuscript: delivered, 40% released in the same transaction
  const creatorBefore = await mock.balanceOf(DEMO_CREATOR);
  a = await mock.demoClaim(id, "m1-done");
  s = await finalOf(a.hash);
  assert.equal(s.result.finding, "delivered");
  assert.equal(BigInt(s.result.released), (GEN / 2n) * 4000n / 10000n);
  assert.equal((await mock.balanceOf(DEMO_CREATOR)) - creatorBefore, (GEN * 2n) / 10n);
  assert.ok(refusedWith(send(DEMO_CREATOR, calls.cancel(id)), "a milestone of " + id + " was delivered and paid"));
  await conserved("delivered");

  // a post about milestone 3 read against milestone 2: unclear; the same page again: a repeat
  a = await mock.demoClaim(id, "m3-done");
  s = await finalOf(a.hash);
  assert.equal(s.result.finding, "unclear");
  a = await mock.demoClaim(id, "m3-done");
  s = await finalOf(a.hash);
  assert.equal(s.result.repeat_of, view("claims_of", [id, 0, 20]).rows[2].claim, "the same text again is a repeat");
  assert.equal(s.result.finding, "unclear");
  c = view("campaign", [id]);
  assert.equal(c.phase, "overdue", "two judged claims used: missed at once");
  assert.equal(c.record.repeats, 1);
  assert.equal((await mock.demoClaim(id, "m2-done")).ok, false, "no third claim");
  await conserved("repeat");

  // anyone ends it; the visitor takes 60% back plus all three burned fees (it is the only backer)
  s = send(PASSER_BY, calls.miss(id));
  assert.ok(ok(s));
  assert.equal(s.result.missed_from, 2);
  const due = BigInt(view("backers_of", [id, 0, 20]).rows[0].refund_due);
  assert.equal(due, (GEN / 2n) * 6000n / 10000n + 3n * FEE);
  const guide = campaignGuide({ state: "refunds", role: "backer", now: mock.mockNow(), id, pledgeBy: c.pledge_by, goalAtto: c.goal, raisedAtto: c.raised, heldAtto: view("campaign", [id]).held, releasedAtto: c.released, feePoolAtto: c.fee_pool, undeliveredBps: 6000, missedFrom: 2, myPledgeAtto: String(GEN / 2n), refundDueAtto: String(due) });
  assert.match(guide.need, /Take your refund: 0\.33 GEN/);
  const before = await mock.balanceOf(VISITOR);
  assert.ok(ok(send(VISITOR, calls.refund(id))));
  assert.equal((await mock.balanceOf(VISITOR)) - before, due);
  assert.equal(view("campaign", [id]).held, "0");
  await conserved("missed and refunded");
});

test("a campaign delivered in full completes; the backers take back only the burned fees", async () => {
  const id = await openDemo();
  assert.ok(ok(send(VISITOR, calls.pledge(id, GEN / 5n))));
  assert.ok(ok(send(EARLIER_BACKER, calls.pledge(id, (3n * GEN) / 10n))));
  mock.advanceClock(DEMO_TIMES.pledgeWindow + 5);
  for (const page of ["m1-progress", "m1-done", "m2-done", "m3-done"]) {
    const a = await mock.demoClaim(id, page);
    assert.ok(a.ok, a.reason);
    await finalOf(a.hash);
  }
  const c = view("campaign", [id]);
  assert.equal(c.status, "completed");
  assert.equal(c.released, String(GEN / 2n), "the whole raise went to the creator");
  assert.equal(c.held, String(FEE), "one burned fee is held for the backers");
  const rows = view("backers_of", [id, 0, 20]).rows;
  assert.equal(BigInt(rows[0].refund_due), ((GEN / 5n) * FEE) / (GEN / 2n));
  assert.ok(ok(send(VISITOR, calls.refund(id))));
  assert.ok(ok(send(EARLIER_BACKER, calls.refund(id))));
  assert.equal(view("campaign", [id]).held, "0");
  assert.equal(view("campaign", [id]).phase, "completed");
  await conserved("completed");
});

test("a failed goal, a cancel, a page that cannot be fetched, and the claim window closing", async () => {
  // failed: below the goal at the deadline; every pledge comes back whole
  let id = await openDemo();
  assert.ok(ok(send(VISITOR, calls.pledge(id, GEN / 10n))));
  mock.advanceClock(DEMO_TIMES.pledgeWindow + 5);
  assert.equal(view("campaign", [id]).phase, "failed");
  assert.ok(refusedWith(send(DEMO_CREATOR, calls.claim(id, 1, mock.mockUpdate("m1-done"))), id + " failed: it raised 100000000000000000 of its goal of 500000000000000000 atto"));
  assert.ok(refusedWith(send(DEMO_CREATOR, calls.cancel(id)), id + " failed to reach its goal by"));
  assert.ok(ok(send(VISITOR, calls.refund(id))));
  assert.equal(view("campaign", [id]).held, "0");
  await conserved("failed");

  // cancelled before any delivery: everything back
  id = await openDemo();
  assert.ok(ok(send(VISITOR, calls.pledge(id, GEN))));
  assert.ok(refusedWith(send(VISITOR, calls.refund(id)), id + " is pledging; refunds open once"));
  assert.ok(ok(send(DEMO_CREATOR, calls.cancel(id))));
  assert.equal(send(VISITOR, calls.refund(id)).result.refund, String(GEN));
  await conserved("cancelled");

  // a page outside the demo folder cannot be read: nothing stored, no fee
  id = await openDemo();
  assert.ok(ok(send(VISITOR, calls.pledge(id, GEN / 2n))));
  mock.advanceClock(DEMO_TIMES.pledgeWindow + 5);
  const prefix = view("campaign", [id]).update_prefix;
  const credit = view("credit", [DEMO_CREATOR]).credit;
  let st = send(DEMO_CREATOR, calls.claim(id, 1, prefix + "not-a-demo-page.html"));
  assert.ok(st.undetermined && st.message.startsWith("[TRANSIENT]"));
  assert.equal(view("credit", [DEMO_CREATOR]).credit, credit, "no fee was taken");
  assert.equal(view("campaign", [id]).record.claims, 0, "nothing was stored");
  assert.ok(refusedWith(send(DEMO_CREATOR, calls.claim(id, 1, "https://elsewhere.example/updates/m1-done.html")), "the page is not below " + id + "'s update prefix"));
  assert.ok(refusedWith(send(DEMO_CREATOR, calls.claim(id, 2, prefix + "m2-done.html")), "the next milestone of " + id + " to claim is 1; milestones are claimed in order"));
  // the window closes: the claim is refused and anyone may mark it missed
  mock.advanceClock(DEMO_TIMES.dueAfter[0] + DEMO_TIMES.grace + 1);
  assert.equal(view("campaign", [id]).phase, "overdue");
  assert.ok(refusedWith(send(DEMO_CREATOR, calls.claim(id, 1, prefix + "m1-done.html")), "milestone 1 of " + id + " could be claimed until"));
  assert.ok(ok(send(PASSER_BY, calls.miss(id))));
  st = send(VISITOR, calls.refund(id));
  assert.equal(st.result.refund, String(GEN / 2n), "nothing was delivered: the whole pledge back");
  await conserved("overdue");
});

test("a creator's own campaign: opened with the contract's checks, credit in and out, claims refused before any fetch", async () => {
  const now = mock.mockNow();
  const by = now + 3600;
  const steps = JSON.stringify([{ text: "Short", share_bps: 10000, due: by + 60 }]);
  assert.ok(refusedWith(send(MY_CREATOR, calls.openCampaign("Harbour choir: a first record", "https://choir.example/news/", steps, GEN, by, 600)), "milestone 1's text is 20 to 200 characters; this one is 5"));
  assert.ok(refusedWith(send(MY_CREATOR, calls.openCampaign("Harbour choir: a first record", "https://choir.example/news/", milestonesJson(demoSteps(by)), GEN, by, 60)), "the grace is 600 to 2592000 seconds"));
  assert.ok(refusedWith(send(MY_CREATOR, calls.openCampaign("Harbour choir: a first record", "https://choir.example/news/", milestonesJson(demoSteps(by)), GEN, now + 60, 600)), "the pledging deadline is a unix time from 600"));
  const s0 = send(MY_CREATOR, calls.openCampaign("Harbour choir: a first record", "https://choir.example/news/", milestonesJson(DEMO_MILESTONES.map((m, k) => ({ ...m, due: by + 600 * (k + 1) }))), GEN, by, 600));
  assert.ok(ok(s0));
  const id = s0.result.campaign;
  assert.equal(send(MY_CREATOR, calls.deposit(0n)).result.reason, "send the credit to add with the call");
  assert.ok(ok(send(MY_CREATOR, calls.deposit(DEMO_DEPOSIT))));
  assert.ok(ok(send(EARLIER_BACKER, calls.pledge(id, GEN))));
  mock.advanceClock(3601);
  assert.ok(refusedWith(send(MY_CREATOR, calls.claim(id, 1, "https://choir.example/news/../x.html")), 'the page address has no empty, "." or ".." segment'));
  const st = send(MY_CREATOR, calls.claim(id, 1, "https://choir.example/news/m1.html"));
  assert.ok(st.undetermined, "a page the demo build cannot fetch stores nothing");
  const before = await mock.balanceOf(MY_CREATOR);
  const w = send(MY_CREATOR, calls.withdraw());
  assert.equal(w.result.withdrawn, String(DEMO_DEPOSIT));
  assert.equal((await mock.balanceOf(MY_CREATOR)) - before, DEMO_DEPOSIT);
  assert.ok(refusedWith(send(MY_CREATOR, calls.withdraw()), "this address holds no claim credit"));
  assert.equal(mapCampaign(view("campaign", [id])).milestones.length, 3);
  await conserved("own campaign");
});


async function finalOf(hash) {
  for (let i = 0; i < 40; i++) {
    const st = await mock.txStatus(hash);
    if (st.status === "FINALIZED" || st.status === "UNDETERMINED") return st;
  }
  throw new Error("never final: " + hash);
}
