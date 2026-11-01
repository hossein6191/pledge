// One-click suggestions for every field a visitor fills in: titles, update prefixes, milestone promises,
// shares, dues, goals, pledging windows, graces, pledges, claim credit and claimed pages. Every chip is
// inside the contract's own limits; tests/unit/chips.test.mjs checks each one against lib/rules.ts.
// Every name here is fictional.

import { ATTO, BPS, CLAIM_FEE, MAX_GRACE, MAX_PLEDGE_WINDOW, MIN_GRACE, MIN_PLEDGE_WINDOW } from "./rules.ts";

export type Chip<T> = { label: string; value: T; tag?: string };

export const TITLE_CHIPS: Chip<string>[] = [
  { label: "Lantern Bay field guide", value: "Lantern Bay field guide" },
  { label: "Saltmarsh tide tables", value: "Saltmarsh tide tables, 2027 edition" },
  { label: "Harbour choir record", value: "Harbour choir: a first record" },
  { label: "Fernwood bread oven", value: "Fernwood community bread oven" },
];

/** Update folders of the creator's own site. The demo's pinned folder is offered too when the site knows it. */
export const PREFIX_CHIPS: Chip<string>[] = [
  { label: "lanternbay.example/updates/", value: "https://lanternbay.example/updates/" },
  { label: "saltmarsh.example/news/", value: "https://saltmarsh.example/news/" },
  { label: "fernwood-oven.example/diary/", value: "https://fernwood-oven.example/diary/" },
];

/** Promises a milestone may make, by position: each one is a thing done or shipped, so a page can show it. */
export const MILESTONE_CHIPS: Chip<string>[][] = [
  [
    { label: "Finish the manuscript", value: "Finish the manuscript: all 120 species entries written" },
    { label: "Record the album", value: "Record and mix all twelve songs of the album" },
    { label: "Build the oven", value: "Build the brick oven and fire it for the first time" },
  ],
  [
    { label: "Print 500 copies", value: "Print the first run of 500 copies" },
    { label: "Press the vinyl", value: "Press 300 copies of the record on vinyl" },
    { label: "Open the oven", value: "Hold the first public baking day at the oven" },
  ],
  [
    { label: "Ship to backers", value: "Ship the copies to every backer" },
    { label: "Send the records", value: "Send a signed record to every backer" },
    { label: "Bake for backers", value: "Bake a loaf for every backer on one Saturday" },
  ],
  [
    { label: "Publish the errata", value: "Publish a corrected second printing online" },
    { label: "Play the launch", value: "Play the launch concert in the harbour hall" },
    { label: "Write the recipes", value: "Publish the oven's recipe book for every backer" },
  ],
];

/** Whole splits of the raise, by how many milestones there are. */
export const SPLIT_CHIPS: Chip<number[]>[] = [
  { label: "100", value: [10000] },
  { label: "50 · 50", value: [5000, 5000] },
  { label: "40 · 40 · 20", value: [4000, 4000, 2000] },
  { label: "25 × 4", value: [2500, 2500, 2500, 2500] },
];

/** A share for one milestone, in basis points. */
export const SHARE_CHIPS: Chip<number>[] = [1000, 2000, 2500, 4000, 5000].map((v) => ({ label: `${v / 100}%`, value: v }));

/** How long after the deadline (or the milestone before) a milestone falls due, in seconds. */
export const DUE_CHIPS: Chip<number>[] = [
  { label: "+10 min", value: 600 },
  { label: "+1 day", value: 86400 },
  { label: "+1 week", value: 7 * 86400 },
  { label: "+30 days", value: 30 * 86400 },
  { label: "+90 days", value: 90 * 86400 },
];

export const GOAL_CHIPS: Chip<bigint>[] = [
  { label: "0.5 GEN", value: ATTO / 2n },
  { label: "1 GEN", value: ATTO },
  { label: "5 GEN", value: 5n * ATTO },
  { label: "25 GEN", value: 25n * ATTO },
  { label: "100 GEN", value: 100n * ATTO },
];

/** How long pledges are taken, from the moment the form is sent. The shortest leaves the wallet five minutes. */
export const WINDOW_CHIPS: Chip<number>[] = [
  { label: "15 min", value: 900 },
  { label: "1 hour", value: 3600 },
  { label: "1 day", value: 86400 },
  { label: "1 week", value: 7 * 86400 },
  { label: "30 days", value: 30 * 86400 },
].filter((c) => c.value >= MIN_PLEDGE_WINDOW && c.value <= MAX_PLEDGE_WINDOW);

export const GRACE_CHIPS: Chip<number>[] = [
  { label: "10 min", value: 600 },
  { label: "1 hour", value: 3600 },
  { label: "1 day", value: 86400 },
  { label: "3 days", value: 3 * 86400 },
  { label: "30 days", value: 30 * 86400 },
].filter((c) => c.value >= MIN_GRACE && c.value <= MAX_GRACE);

/** A pledge. The page adds "the rest of the goal" when it is inside the limits. */
export const PLEDGE_CHIPS: Chip<bigint>[] = [
  { label: "0.01", value: ATTO / 100n, tag: "least" },
  { label: "0.1", value: ATTO / 10n },
  { label: "0.25", value: ATTO / 4n },
  { label: "0.5", value: ATTO / 2n, tag: "a demo goal" },
  { label: "1", value: ATTO },
];

/** Claim credit: each claim not found delivered burns one fee. */
export const CREDIT_CHIPS: Chip<bigint>[] = [
  { label: "0.01", value: CLAIM_FEE, tag: "1 claim" },
  { label: "0.02", value: 2n * CLAIM_FEE, tag: "2 claims" },
  { label: "0.1", value: 10n * CLAIM_FEE, tag: "10 claims" },
];

/** Pages a creator might claim, below its own prefix. */
export const pageChips = (prefix: string, n: number): Chip<string>[] =>
  [`milestone-${n}.html`, `update-${n}.html`, `news/milestone-${n}-done.html`].map((file) => ({ label: file, value: prefix + file }));

/** True when a split adds up to the whole raise. */
export const isWhole = (shares: number[]): boolean => shares.reduce((a, b) => a + b, 0) === BPS;
