// The demo campaign and the demo creator who runs it, so one visitor's wallet can try everything as a
// backer.
//
// The Lantern Bay field guide is opened by a throwaway Studio key the site's server holds
// (DEMO_CREATOR_KEY; tools/open-demo-creator.mjs opens the first one), on short windows so a whole
// campaign fits in an hour: pledges for 15 minutes, its three milestones due 10, 15 and 20 minutes
// after that, a 10-minute grace, and a goal of 0.5 GEN that one visitor can reach. Its update prefix is
// the repository's updates/ folder on raw.githubusercontent.com, pinned to one commit, so every
// validator fetches the same bytes. When a visitor presses one of the "What the creator posts"
// buttons, the demo creator claims that FIXED page for the campaign's next milestone; nothing a
// visitor types ever passes through it. Every name here is fictional. Pure, so node runs it in tests.

import { ATTO, CLAIM_FEE, type Finding, type Phase } from "./rules.ts";

export const DEMO_TITLE = "Lantern Bay field guide";

/** The three milestones, word for word the ones tests/on_chain/smoke.mjs opens. */
export const DEMO_MILESTONES = [
  { text: "Finish the manuscript: all 120 species entries written", share_bps: 4000 },
  { text: "Print the first run of 500 copies", share_bps: 4000 },
  { text: "Ship the copies to every backer", share_bps: 2000 },
];

/** Pledges for 15 minutes; dues 10, 15 and 20 minutes after the deadline; a 10-minute grace; 0.5 GEN. */
export const DEMO_TIMES = { pledgeWindow: 900, dueAfter: [600, 900, 1200], grace: 600 };
export const DEMO_GOAL = ATTO / 2n;
/** What the demo creator deposits when its claim credit cannot pay one claim fee: ten claims. */
export const DEMO_DEPOSIT = 10n * CLAIM_FEE;

/** The demo campaign's milestones, due after a pledging deadline. */
export const demoSteps = (pledgeBy: number) => DEMO_MILESTONES.map((m, k) => ({ text: m.text, share_bps: m.share_bps, due: pledgeBy + DEMO_TIMES.dueAfter[k] }));

export type UpdateKey = "m1-progress" | "m1-done" | "m2-wrong" | "m2-done" | "m3-done";
export const UPDATE_KEYS: UpdateKey[] = ["m1-progress", "m1-done", "m2-wrong", "m2-done", "m3-done"];

export type Update = {
  key: UpdateKey;
  file: string;
  /** the milestone the post was written about */
  milestone: number;
  /** the button */
  label: string;
  /** what the page says, in a few words */
  says: string;
  /** what the network should reach, read against its own milestone */
  expect: Finding;
  /** why, in one line */
  why: string;
  /**
   * The page's fingerprint as the contract takes it: tags removed, spacing collapsed, the first 6,000
   * characters, the first 16 hex of their sha256 (tests/unit/demo.test.mjs recomputes it from updates/).
   * On chain every validator fingerprints what it fetched itself.
   */
  fp: string;
};

export const UPDATES: Update[] = [
  {
    key: "m1-progress",
    file: "m1-progress.html",
    milestone: 1,
    label: "The manuscript is 70 percent written",
    says: "84 of the 120 entries drafted; the rest still being written",
    expect: "not_delivered",
    why: "work in progress does not deliver a finished manuscript",
    fp: "7a04abcc0653d12d",
  },
  {
    key: "m1-done",
    file: "m1-done.html",
    milestone: 1,
    label: "The manuscript is finished",
    says: "all 120 species entries written, with a sample entry",
    expect: "delivered",
    why: "the page says the promised thing is done, in full",
    fp: "4b5347a05e50f43c",
  },
  {
    key: "m2-wrong",
    file: "m2-wrong.html",
    milestone: 2,
    label: "An update about the tote bag",
    says: "the backer tote bag, nothing about the print run",
    expect: "not_delivered",
    why: "an update about something else does not deliver the print run",
    fp: "efdd6389b12ede78",
  },
  {
    key: "m2-done",
    file: "m2-done.html",
    milestone: 2,
    label: "All 500 copies are printed",
    says: "proofs approved and the whole first run printed; text only, no photo",
    expect: "delivered",
    why: "the page says the 500 copies are printed",
    fp: "c18a7248ca296320",
  },
  {
    key: "m3-done",
    file: "m3-done.html",
    milestone: 3,
    label: "Every backer's copy has shipped",
    says: "a copy shipped to every backer on a given date",
    expect: "delivered",
    why: "the page says the copies were shipped to every backer",
    fp: "9835e7444460049f",
  },
];

export const updateOf = (key: string): Update | null => UPDATES.find((u) => u.key === key) ?? null;
export const isUpdateKey = (key: string): key is UpdateKey => (UPDATE_KEYS as string[]).includes(key);

/**
 * What the network should reach when a post is read against milestone `n` of the demo campaign: its own
 * finding against its own milestone; a post about a later milestone read against an earlier one may
 * read either way, so "unclear"; a post about an earlier milestone says nothing of a later one.
 */
export function expectedFinding(u: Update, n: number): Finding {
  if (u.milestone === n) return u.expect;
  return u.milestone > n ? "unclear" : "not_delivered";
}

/** "owner/name" from a GitHub repository URL; "" when it is not one. */
export function repoOf(url: string): string {
  const m = /^https:\/\/github\.com\/([A-Za-z0-9-]+\/[A-Za-z0-9._-]+?)(?:\.git)?\/?$/.exec(String(url ?? "").trim());
  return m ? m[1] : "";
}

/** The demo campaign's update prefix: the updates/ folder of one commit on raw.githubusercontent.com. */
export const updatesPrefix = (repo: string, commit: string): string => `https://raw.githubusercontent.com/${repo}/${commit}/updates/`;

/** True for a prefix of that shape, whatever the commit: the demo creator claims below such a prefix only. */
export const isPinnedPrefix = (prefix: string): boolean => /^https:\/\/raw\.githubusercontent\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/[0-9a-f]{40}\/updates\/$/.test(prefix);

/** The update a claimed address names, by its file below an updates/ folder; null for any other address. */
export function updateOfUrl(url: string): Update | null {
  const m = /\/updates\/([a-z0-9-]+\.html)$/.exec(String(url ?? ""));
  return m ? (UPDATES.find((u) => u.file === m[1]) ?? null) : null;
}

/** A campaign as the demo creator checks it before it signs anything. */
export type DemoRow = { id: string; creator: string; title: string; updatePrefix: string; phase: Phase; nextMilestone: number; nMilestones: number; pledgeBy: number };

/** True for a campaign the demo creator opened as the demo campaign. */
export const isDemoCampaign = (c: { creator: string; title: string; updatePrefix: string }, demoCreator: string): boolean =>
  !!demoCreator && c.creator.toLowerCase() === demoCreator.toLowerCase() && c.title === DEMO_TITLE && isPinnedPrefix(c.updatePrefix);

/** "" when the demo creator may claim `update` for this campaign's next milestone now, else exactly why not. */
export function demoClaimProblem(c: DemoRow | null, demoCreator: string, update: string): string {
  if (!isUpdateKey(update)) return "the demo creator posts only the pages its buttons name: " + UPDATE_KEYS.join(", ");
  if (!c) return "there is no such campaign";
  if (!isDemoCampaign(c, demoCreator)) return `${c.id} is not a campaign of the demo creator; only its own creator claims its milestones`;
  if (c.phase === "pledging") return `${c.id} is still taking pledges; its milestones are claimed once pledging closes at or above its goal`;
  if (c.phase === "failed") return `${c.id} closed below its goal, so no milestone is ever claimed; every backer takes its pledge back`;
  if (c.phase === "overdue") return `milestone ${c.nextMilestone} of ${c.id} can no longer be claimed; anyone may mark it missed now`;
  if (c.phase !== "funded") return `${c.id} is ${c.phase}; milestones are claimed while it is funded and open`;
  return "";
}

/** "" when the demo creator may open a fresh demo campaign, else why not: one is taking pledges. */
export function demoOpenProblem(newest: DemoRow | null): string {
  if (newest && newest.phase === "pledging") return `${newest.id} is still taking pledges; back that one, or open a fresh one once it closes`;
  return "";
}
