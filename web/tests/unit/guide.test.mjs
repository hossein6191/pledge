// The waiting copy for every state of a campaign, for its creator, a backer and anyone else: every guide
// says what is happening, how long, whether you must act, whether you can leave, and where the money
// is, with the amount. Then the wallet prompt, every transaction on its way, and the demo creator.

import test from "node:test";
import assert from "node:assert/strict";

import { CAMPAIGN_STATES, ROLES, campaignGuide, campaignState, demoGuide, sendingGuide, signGuide, updatingGuide } from "../../lib/guide.ts";

const GEN = 10n ** 18n;
const NOW = 2_000_000_000;
const NEXT = { n: 2, text: "Print the first run of 500 copies", shareAtto: String((2n * GEN) / 10n), due: NOW + 600, claimUntil: NOW + 1200, claims: 1, claimsLeft: 1, lastFinding: "not_delivered" };

function input(state, role, extra = {}) {
  return {
    state,
    role,
    now: NOW,
    id: "C4",
    pledgeBy: state === "pledging" ? NOW + 300 : NOW - 900,
    goalAtto: String(GEN / 2n),
    raisedAtto: String(GEN / 2n),
    heldAtto: String((31n * GEN) / 100n),
    releasedAtto: String((2n * GEN) / 10n),
    feePoolAtto: String(GEN / 100n),
    undeliveredBps: 6000,
    next: ["refunds", "cancelled", "completed", "failed"].includes(state) ? undefined : NEXT,
    deliveredN: 1,
    missedFrom: 2,
    page: "m2-done.html",
    myPledgeAtto: role === "backer" ? String(GEN / 2n) : undefined,
    refundDueAtto: role === "backer" ? String((31n * GEN) / 100n) : undefined,
    creditAtto: role === "creator" ? String(GEN / 10n) : undefined,
    ...extra,
  };
}

const FIELDS = ["now", "time", "need", "leave", "money", "kicker"];

function complete(g, what) {
  for (const f of FIELDS) assert.ok(typeof g[f] === "string" && g[f].trim().length > (f === "kicker" ? 3 : 8), `${what}: ${f} is said`);
  assert.equal(typeof g.canLeave, "boolean", `${what}: whether you can leave`);
  assert.match(g.leave, /close this page|Stay/, `${what}: the leave line says whether the page may be closed`);
  assert.match(g.money, /GEN|held by the contract|your wallet|Nothing is held/, `${what}: the money line names where the money is`);
  assert.doesNotMatch(Object.values(g).join(" "), /undefined|NaN|\[object/, `${what}: nothing unfilled`);
}

test("every state of a campaign, for every role, says the five things", () => {
  for (const state of CAMPAIGN_STATES)
    for (const role of ROLES) {
      complete(campaignGuide(input(state, role)), `${state} as ${role}`);
      complete(campaignGuide(input(state, role, { demo: true, mock: true })), `${state} as ${role} on the demo campaign`);
    }
  assert.equal(CAMPAIGN_STATES.length, 11);
});

test("the guides name the amounts and the next step where the money is", () => {
  const pledging = campaignGuide(input("pledging", "backer"));
  assert.match(pledging.now, /You pledged 0\.5 GEN to C4/);
  assert.match(pledging.money, /all of it back/);
  assert.equal(pledging.left, 300);
  const funded = campaignGuide(input("funded", "creator"));
  assert.match(funded.need, /claim it with that page's address/);
  assert.match(funded.money, /0\.2 GEN, goes to the creator/);
  assert.equal(funded.waitsFor, "you");
  const reading = campaignGuide(input("reading", "visitor"));
  assert.match(reading.now, /m2-done\.html/);
  assert.match(reading.time, /2 to 5 minutes/);
  const overdue = campaignGuide(input("overdue", "backer", { next: { ...NEXT, claimUntil: NOW - 10 } }));
  assert.match(overdue.need, /Mark it missed/);
  assert.match(overdue.money, /60%/);
  const refunds = campaignGuide(input("refunds", "backer"));
  assert.match(refunds.need, /Take your refund: 0\.31 GEN/);
  assert.equal(refunds.waitsFor, "you");
  const taken = campaignGuide(input("refunds", "backer", { refunded: true, refundAtto: String((31n * GEN) / 100n), refundDueAtto: "0" }));
  assert.match(taken.need, /you took 0\.31 GEN back/);
  assert.equal(taken.waitsFor, "done");
  const failed = campaignGuide(input("failed", "visitor"));
  assert.match(failed.now, /closed below its goal/);
  const completed = campaignGuide(input("completed", "backer", { refundDueAtto: String(GEN / 500n) }));
  assert.match(completed.need, /share of the claim fees/);
  assert.match(campaignGuide(input("unclear", "visitor")).now, /unclear/);
  assert.match(campaignGuide(input("not_delivered", "creator")).need, /repeat/);
});

test("the state follows the phase, the last finding and a claim on its way", () => {
  assert.equal(campaignState("pledging", undefined, false), "pledging");
  assert.equal(campaignState("funded", { n: 1, claims: 0, lastFinding: "" }, false), "funded");
  assert.equal(campaignState("funded", { n: 2, claims: 0, lastFinding: "" }, false), "delivered");
  assert.equal(campaignState("funded", { n: 1, claims: 1, lastFinding: "not_delivered" }, false), "not_delivered");
  assert.equal(campaignState("funded", { n: 1, claims: 1, lastFinding: "unclear" }, false), "unclear");
  assert.equal(campaignState("funded", { n: 1, claims: 0, lastFinding: "" }, true), "reading");
  assert.equal(campaignState("overdue", undefined, false), "overdue");
  assert.equal(campaignState("missed", undefined, false), "refunds");
  for (const p of ["failed", "cancelled", "completed"]) assert.equal(campaignState(p, undefined, false), p);
});

test("the wallet prompt, every transaction on its way, and the demo creator", () => {
  for (const fn of ["open_campaign", "pledge", "deposit", "withdraw", "refund", "miss", "cancel", "claim"]) {
    complete(signGuide({ fn, label: "Sending this call to C4", valueAtto: String(GEN), mock: false }), `sign ${fn}`);
    complete(signGuide({ fn, label: "Sending this call to C4", valueAtto: String(GEN), mock: true }), `sign ${fn} in the demo build`);
    if (fn !== "claim") complete(sendingGuide({ fn, target: "C4", valueAtto: String(GEN) }), `sending ${fn}`);
  }
  complete(updatingGuide("Your refund is landing"), "updating");
  complete(demoGuide({ state: "asking", what: "claim m1-done", heldAtto: String(GEN) }), "demo asking");
  complete(demoGuide({ state: "failed", what: "", heldAtto: String(GEN), reason: "C4 is still taking pledges." }), "demo failed");
  assert.equal(signGuide({ fn: "pledge", label: "x" }).canLeave, false, "nobody is told to leave while the wallet asks");
  for (const fn of ["pledge", "open_campaign"]) {
    const g = signGuide({ fn, label: "x", valueAtto: fn === "pledge" ? String(GEN) : "0" });
    assert.match(g.money, /small network fee, a deposit of about 0\.1 GEN/, `the wallet prompt for ${fn} names the network fee`);
  }
});
