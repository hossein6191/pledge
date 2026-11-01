// The demo creator: its five update pages fingerprinted from updates/ exactly as the contract does it,
// its campaign a valid one, its key read forgivingly and never echoed, its refusals, its rate limit, and
// the addresses it claims.

import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import * as D from "../../lib/demo-creator.ts";
import { BAD_KEY, NO_KEY, cleanKey, keyProblem } from "../../lib/demo-key.ts";
import { DEMO_LIMITS, createLimiter } from "../../lib/demo-limit.ts";
import { MAX_PAGE_TEXT, MAX_RAW_BYTES, MAX_RAW_PAGE, milestonesJson, milestonesProblem, prefixProblem, under, urlProblem } from "../../lib/rules.ts";

/** _visible, then _page_text, then _fingerprint, as contracts/pledge.py does them. */
function fingerprint(bytes) {
  const text = [...bytes.subarray(0, MAX_RAW_BYTES).toString("utf8")].slice(0, MAX_RAW_PAGE).join("");
  const pieces = text.split("<");
  const out = [pieces[0]];
  for (const piece of pieces.slice(1, MAX_RAW_PAGE)) {
    const i = piece.indexOf(">");
    if (i < 0) out.push("<" + piece);
    else if (/^(script|style)/.test(piece.slice(0, i).slice(0, 6).toLowerCase())) out.push(" ");
    else out.push(" " + piece.slice(i + 1));
  }
  const page = [...out.join("")].slice(0, MAX_RAW_PAGE).join("").split(/\s+/).filter(Boolean).join(" ").slice(0, MAX_PAGE_TEXT);
  return createHash("sha256").update(page, "utf8").digest("hex").slice(0, 16);
}

test("the five update pages carry the fingerprints the contract will take", () => {
  assert.deepEqual(D.UPDATES.map((u) => u.key), D.UPDATE_KEYS);
  for (const u of D.UPDATES) {
    const bytes = readFileSync(new URL(`../../../updates/${u.file}`, import.meta.url));
    assert.equal(fingerprint(bytes), u.fp, u.file);
  }
  assert.equal(new Set(D.UPDATES.map((u) => u.fp)).size, D.UPDATES.length);
});

test("the demo campaign is one the contract opens, and its posts read as the README says", () => {
  const by = 2_000_000_000;
  assert.equal(milestonesProblem(milestonesJson(D.demoSteps(by)), by)[0], "");
  assert.deepEqual(D.demoSteps(by).map((s) => s.due - by), [600, 900, 1200]);
  assert.equal(D.DEMO_TIMES.pledgeWindow, 900);
  assert.equal(D.DEMO_TIMES.grace, 600);
  assert.equal(D.DEMO_GOAL, 10n ** 18n / 2n);
  const smoke = readFileSync(new URL("../../../tests/on_chain/smoke.mjs", import.meta.url), "utf8");
  for (const m of D.DEMO_MILESTONES) assert.ok(smoke.includes(`"${m.text}"`), "the on-chain run's own milestone: " + m.text);
  assert.deepEqual(D.UPDATES.map((u) => [u.key, u.expect]), [["m1-progress", "not_delivered"], ["m1-done", "delivered"], ["m2-wrong", "not_delivered"], ["m2-done", "delivered"], ["m3-done", "delivered"]]);
  assert.equal(D.expectedFinding(D.updateOf("m3-done"), 2), "unclear");
  assert.equal(D.expectedFinding(D.updateOf("m1-done"), 2), "not_delivered");
});

test("the pinned prefix and the claimed addresses pass the contract's checks", () => {
  const prefix = D.updatesPrefix("Some-Owner/pledge", "0123456789abcdef0123456789abcdef01234567");
  assert.equal(prefixProblem(prefix), "");
  assert.ok(D.isPinnedPrefix(prefix));
  assert.ok(!D.isPinnedPrefix("https://lanternbay.example/updates/"));
  for (const u of D.UPDATES) {
    assert.equal(urlProblem(prefix + u.file, 200, "the page address"), "");
    assert.ok(under(prefix + u.file, prefix));
    assert.equal(D.updateOfUrl(prefix + u.file), u);
  }
  assert.equal(D.repoOf("https://github.com/Some-Owner/pledge.git"), "Some-Owner/pledge");
  assert.equal(D.repoOf("https://example.com/x/y"), "");
});

test("the demo creator refuses everything but its own funded campaigns and its own pages", () => {
  const me = "0xd3e5f7a9b1c2d4e6f8a0b2c4d6e8f0a1b3c5d7e9";
  const row = { id: "C4", creator: me, title: D.DEMO_TITLE, updatePrefix: D.updatesPrefix("o/pledge", "0".repeat(40)), phase: "funded", nextMilestone: 1, nMilestones: 3, pledgeBy: 1 };
  assert.equal(D.demoClaimProblem(row, me, "m1-done"), "");
  assert.match(D.demoClaimProblem(row, me, "anything I type"), /only the pages its buttons name/);
  assert.match(D.demoClaimProblem({ ...row, creator: "0x1" }, me, "m1-done"), /not a campaign of the demo creator/);
  assert.match(D.demoClaimProblem({ ...row, title: "Another" }, me, "m1-done"), /not a campaign of the demo creator/);
  assert.match(D.demoClaimProblem({ ...row, phase: "pledging" }, me, "m1-done"), /still taking pledges/);
  assert.match(D.demoClaimProblem({ ...row, phase: "overdue" }, me, "m1-done"), /mark it missed/);
  assert.match(D.demoClaimProblem({ ...row, phase: "completed" }, me, "m1-done"), /C4 is completed/);
  assert.match(D.demoClaimProblem(null, me, "m1-done"), /no such campaign/);
  assert.match(D.demoOpenProblem({ ...row, phase: "pledging" }), /still taking pledges/);
  assert.equal(D.demoOpenProblem({ ...row, phase: "missed" }), "");
  assert.equal(D.demoOpenProblem(null), "");
});

test("the key is read forgivingly and its problems are named without repeating it", () => {
  const key = "ab".repeat(32);
  assert.equal(keyProblem(undefined), NO_KEY);
  assert.equal(keyProblem("  "), NO_KEY);
  assert.equal(keyProblem(`"0x${key}"`), "");
  assert.equal(keyProblem(key), "");
  assert.equal(cleanKey(` '${key}' `), "0x" + key);
  assert.equal(cleanKey("0X" + key), "0x" + key);
  assert.equal(keyProblem("0x1234"), BAD_KEY);
  assert.ok(!BAD_KEY.includes("1234"));
});

test("one attempt per campaign every twenty seconds, twelve a minute in all", () => {
  const l = createLimiter(DEMO_LIMITS);
  assert.ok(l.attempt("C4", 0).ok);
  const again = l.attempt("C4", 1000);
  assert.ok(!again.ok && again.retryAfter === 19);
  assert.ok(l.attempt("C4", 20_000).ok);
  const many = createLimiter(DEMO_LIMITS);
  for (let i = 0; i < 12; i++) assert.ok(many.attempt("C" + i, i).ok);
  assert.ok(!many.attempt("C99", 100).ok);
});

test("the server never logs or returns the key", () => {
  const server = readFileSync(new URL("../../lib/demo-server.ts", import.meta.url), "utf8");
  assert.doesNotMatch(server, /console\./);
  assert.doesNotMatch(server, /body: \{[^}]*key/);
  const tool = readFileSync(new URL("../../tools/open-demo-creator.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(tool, /console\.\w+\([^)]*process\.env\.DEMO_CREATOR_KEY/);
});
