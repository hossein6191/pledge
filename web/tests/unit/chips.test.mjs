// Every suggestion chip is inside the contract's own limits: titles, prefixes and promises pass the
// contract's text and address checks, splits add up to the whole raise, dues stay inside the span,
// goals, windows, graces, pledges and credit inside their ranges, and claimed pages sit below their
// prefix. A form filled from chips alone is a campaign the contract opens.

import test from "node:test";
import assert from "node:assert/strict";

import * as S from "../../lib/suggestions.ts";
import { BPS, CLAIM_FEE, MAX_GOAL, MAX_GRACE, MAX_MILESTONE, MAX_MILESTONES, MAX_PLEDGE, MAX_PLEDGE_WINDOW, MAX_SPAN, MAX_TITLE, MAX_URL, MIN_GOAL, MIN_GRACE, MIN_MILESTONE, MIN_PLEDGE, MIN_PLEDGE_WINDOW, MIN_TITLE, milestonesJson, milestonesProblem, prefixProblem, textProblem, under, urlProblem } from "../../lib/rules.ts";
import { MOCK_PREFIX } from "../../lib/chain-mock.ts";

test("titles, prefixes and promises pass the contract's own checks", () => {
  for (const c of S.TITLE_CHIPS) assert.equal(textProblem(c.value, MIN_TITLE, MAX_TITLE, "the title"), "", c.value);
  for (const c of S.PREFIX_CHIPS) assert.equal(prefixProblem(c.value), "", c.value);
  assert.equal(prefixProblem(MOCK_PREFIX), "", "the demo build's pinned folder");
  assert.equal(S.MILESTONE_CHIPS.length, MAX_MILESTONES);
  for (const row of S.MILESTONE_CHIPS) for (const c of row) assert.equal(textProblem(c.value, MIN_MILESTONE, MAX_MILESTONE, "the text"), "", c.value);
});

test("shares, dues, goals, windows, graces, pledges and credit sit inside their ranges", () => {
  for (const c of S.SPLIT_CHIPS) {
    assert.ok(S.isWhole(c.value), c.label);
    assert.ok(c.value.length >= 1 && c.value.length <= MAX_MILESTONES);
  }
  for (const c of S.SHARE_CHIPS) assert.ok(c.value >= 1 && c.value <= BPS);
  for (const c of S.DUE_CHIPS) assert.ok(c.value > 0 && c.value * MAX_MILESTONES <= MAX_SPAN, c.label);
  for (const c of S.GOAL_CHIPS) assert.ok(c.value >= MIN_GOAL && c.value <= MAX_GOAL, c.label);
  for (const c of S.WINDOW_CHIPS) assert.ok(c.value >= MIN_PLEDGE_WINDOW + 120 && c.value <= MAX_PLEDGE_WINDOW, c.label);
  for (const c of S.GRACE_CHIPS) assert.ok(c.value >= MIN_GRACE && c.value <= MAX_GRACE, c.label);
  for (const c of S.PLEDGE_CHIPS) assert.ok(c.value >= MIN_PLEDGE && c.value <= MAX_PLEDGE, c.label);
  for (const c of S.CREDIT_CHIPS) assert.ok(c.value >= CLAIM_FEE, c.label);
});

test("claimed pages are plain addresses below their prefix", () => {
  for (const p of S.PREFIX_CHIPS)
    for (let n = 1; n <= MAX_MILESTONES; n++)
      for (const c of S.pageChips(p.value, n)) {
        assert.equal(urlProblem(c.value, MAX_URL, "the page address"), "", c.value);
        assert.ok(under(c.value, p.value));
      }
});

test("a campaign made of chips alone is one the contract opens", () => {
  for (const split of S.SPLIT_CHIPS) {
    const by = 2_000_000_000;
    let due = by;
    const steps = split.value.map((bps, k) => ({ text: S.MILESTONE_CHIPS[k][0].value, share_bps: bps, due: (due += S.DUE_CHIPS[S.DUE_CHIPS.length - 1].value) }));
    assert.equal(milestonesProblem(milestonesJson(steps), by)[0], "", split.label);
  }
});
