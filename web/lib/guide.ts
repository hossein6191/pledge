// What a visitor is told whenever they wait, in five plain lines: what is happening now, how long it
// takes or the exact time, whether they must act, whether they can leave, and where the money is. The
// same words for every in-between state of the site: a wallet prompt, a transaction on its way, the
// validators reading a claimed page, the demo creator at work, and every state of a campaign (taking
// pledges, failed below its goal, funded and waiting for a claim, a claim being read, delivered and
// released, not delivered, unclear and re-claimed, overdue, missed with refunds open, cancelled,
// completed), for its creator, a backer, or anyone else.
//
// Pure, with no React: the state, the viewer's role and the clock in, the words out. The waiting panel
// (components/wait-panel.tsx) renders a guide; the rows of /mine print the one-line form.
// tests/unit/guide.test.mjs runs every state for every role. Nothing here may promise what
// contracts/pledge.py does not do.

import { clockTime, gen, pct, span } from "./format.ts";
import { FEE_NOTE } from "./fees.ts";
import { BPS, type Finding, type Phase } from "./rules.ts";
import type { WriteFn } from "./types.ts";

/** Who is looking: the campaign's creator, one of its backers, or anyone else. */
export type Role = "creator" | "backer" | "visitor";
export const ROLES: Role[] = ["creator", "backer", "visitor"];

export type Waiter = "you" | "creator" | "validators" | "demo" | "anyone" | "nobody" | "done";
export type GuideTone = "busy" | "wait" | "act" | "late" | "done";

export type Guide = {
  /** a stable name for the state, written on the panel for tests and tools */
  id: string;
  tone: GuideTone;
  waitsFor: Waiter;
  /** the small capitals above the lines */
  kicker: string;
  /** 1. what is happening now */
  now: string;
  /** 2. how long it takes, or the exact time */
  time: string;
  /** 3. whether the viewer must act, and what */
  need: string;
  /** 4. whether the viewer can close the page, and where the thing stays */
  leave: string;
  canLeave: boolean;
  /** 5. where the money is right now, with the amount */
  money: string;
  /** seconds until the next thing happens on the chain's clock, for a countdown */
  left?: number;
  leftLabel?: string;
};

export const KICKERS: Record<Waiter, string> = {
  you: "Your move",
  creator: "Waiting for the creator",
  validators: "Waiting for the validators",
  demo: "Waiting for the demo creator",
  anyone: "Anyone may act",
  nobody: "Nothing is waiting on you",
  done: "Closed · nothing left to do",
};

export const NOTHING_NEEDED = "Nothing is needed from you.";

type Lines = Omit<Guide, "kicker"> & { kicker?: string };
const make = (g: Lines): Guide => ({ ...g, kicker: g.kicker ?? KICKERS[g.waitsFor] });

const ABOUT_30 = (mock?: boolean) => (mock ? "A moment in this demo build; about 30 seconds on Studio." : "About 30 seconds.");
const READING_TIME = (mock?: boolean) =>
  mock
    ? "A few seconds in this demo build; 2 to 5 minutes on Studio, where every validator fetches the page itself."
    : "Usually 2 to 5 minutes: every validator fetches the page itself and asks its model four questions about it.";

// ---- a campaign, in every state ---------------------------------------------------------------------

export type CampaignState =
  | "pledging"
  | "failed"
  | "funded"
  | "reading"
  | "delivered"
  | "not_delivered"
  | "unclear"
  | "overdue"
  | "refunds"
  | "cancelled"
  | "completed";
export const CAMPAIGN_STATES: CampaignState[] = ["pledging", "failed", "funded", "reading", "delivered", "not_delivered", "unclear", "overdue", "refunds", "cancelled", "completed"];

export type NextMilestone = { n: number; text: string; shareAtto: string; due: number; claimUntil: number; claims: number; claimsLeft: number; lastFinding: Finding | "" };

export type CampaignInput = {
  state: CampaignState;
  role: Role;
  /** the chain's clock, seconds */
  now: number;
  id: string;
  pledgeBy: number;
  goalAtto: string;
  raisedAtto: string;
  heldAtto: string;
  releasedAtto: string;
  feePoolAtto: string;
  undeliveredBps: number;
  /** the next milestone to claim, while the campaign is open */
  next?: NextMilestone;
  /** the milestone delivered last, for "delivered and released" */
  deliveredN?: number;
  missedFrom?: number;
  /** the page being read, while a claim is on its way */
  page?: string;
  /** the viewer as a backer */
  myPledgeAtto?: string;
  refundDueAtto?: string;
  refunded?: boolean;
  refundAtto?: string;
  /** the creator's claim credit, for the creator's own lines */
  creditAtto?: string;
  /** a campaign of the demo creator, who claims when its buttons are pressed */
  demo?: boolean;
  mock?: boolean;
};

/** Where a campaign's page stands: its phase on the live clock, the next milestone's last finding, and a claim on its way. */
export function campaignState(phase: Phase, next: { n: number; claims: number; lastFinding: Finding | "" } | undefined, reading: boolean): CampaignState {
  if (reading) return "reading";
  switch (phase) {
    case "pledging":
    case "failed":
    case "cancelled":
    case "completed":
    case "overdue":
      return phase;
    case "missed":
      return "refunds";
    default:
      if (!next) return "funded";
      if (next.claims > 0 && next.lastFinding === "not_delivered") return "not_delivered";
      if (next.claims > 0 && next.lastFinding === "unclear") return "unclear";
      return next.n > 1 ? "delivered" : "funded";
  }
}

function keep(id: string, role: Role): string {
  if (role === "backer") return `You can close this page; ${id} stays under My pledges`;
  if (role === "creator") return `You can close this page; ${id} stays under My pledges, with the campaigns you opened`;
  return `You can close this page and come back to ${id} later`;
}

const quote = (t: string) => `"${t}"`;

/** Every state of one campaign, for its creator, a backer or anyone else. */
export function campaignGuide(g: CampaignInput): Guide {
  const { id, role, now } = g;
  const held = gen(g.heldAtto);
  const raised = gen(g.raisedAtto);
  const goal = gen(g.goalAtto);
  const released = gen(g.releasedAtto);
  const fees = gen(g.feePoolAtto);
  const mine = gen(g.myPledgeAtto ?? "0");
  const due = gen(g.refundDueAtto ?? "0");
  const hasDue = BigInt(g.refundDueAtto ?? "0") > 0n;
  const undelivered = pct(g.undeliveredBps);
  const nx = g.next;
  const myPart = role === "backer" ? ` Your part of it: ${gen((BigInt(g.myPledgeAtto ?? "0") * BigInt(g.undeliveredBps)) / BigInt(BPS))} of your ${mine}.` : "";
  const leaveLine = `${keep(id, role)}; nothing here depends on this page staying open.`;
  const refundNeed = (whole: string): string => {
    if (role !== "backer") return role === "creator" ? `Nothing. ${whole}` : `Nothing. ${whole}`;
    if (g.refunded) return `Nothing is left to do: you took ${gen(g.refundAtto ?? "0")} back.`;
    return hasDue ? `Take your refund: ${due} comes back to your wallet in one transaction.` : "Nothing is left to do here.";
  };
  const refundMoney = (rest: string): string => {
    if (role === "backer" && g.refunded) return `Your ${gen(g.refundAtto ?? "0")} is back in your wallet. ${rest}`;
    if (role === "backer" && hasDue) return `Your ${due} waits in the contract until you take it; refunds never expire. ${rest}`;
    return rest;
  };
  const doneTone = (): { tone: Guide["tone"]; waitsFor: Waiter } => (role === "backer" && hasDue && !g.refunded ? { tone: "act", waitsFor: "you" } : { tone: "done", waitsFor: "done" });

  // The claim window of the next milestone, as a line and a countdown.
  const windowLine = nx
    ? `Milestone ${nx.n} can be claimed until ${clockTime(nx.claimUntil, now)} (its due, ${clockTime(nx.due, now)}, plus the grace), ${nx.claimUntil > now ? "in " + span(nx.claimUntil - now) : "now past"}. After that anyone may mark it missed.`
    : "";
  const claimNeed = (): string => {
    if (!nx) return NOTHING_NEEDED;
    if (role === "creator")
      return g.demo
        ? "Nothing from you: the demo creator claims when one of its posts below is pressed."
        : `Post an update below your prefix that says milestone ${nx.n} is done, in full, then claim it with that page's address. A claim not found delivered burns 0.01 GEN of your claim credit${g.creditAtto !== undefined ? ` (you hold ${gen(g.creditAtto)})` : ""}.`;
    if (g.demo) return `Nothing is needed from you. To see a reading, press one of "What the creator posts" below: the demo creator claims that page for milestone ${nx.n}.`;
    return `Nothing. The creator claims milestone ${nx.n} with one of its update pages; you act only if it is missed.`;
  };
  const claimMoney = (): string =>
    nx
      ? `${held} is held by the contract. Found delivered, milestone ${nx.n}'s share, ${gen(nx.shareAtto)}, goes to the creator in that same transaction; missed, every backer takes back its part of the ${undelivered} not delivered.${myPart}`
      : `${held} is held by the contract.`;

  switch (g.state) {
    case "pledging": {
      const left = g.pledgeBy - now;
      return make({
        id: "pledging",
        tone: "wait",
        waitsFor: role === "creator" ? "nobody" : "anyone",
        kicker: "Taking pledges",
        now:
          role === "backer"
            ? `You pledged ${mine} to ${id}. It is taking pledges: ${raised} of its ${goal} goal so far.`
            : `${id} is taking pledges: ${raised} of its ${goal} goal so far.`,
        time: `Pledging closes at ${clockTime(g.pledgeBy, now)}, ${left > 0 ? "in " + span(left) : "now"}. At or above the goal it is funded; below it, it has failed and every pledge comes back.`,
        need:
          role === "creator"
            ? "Nothing yet. Your milestones can be claimed only once pledging closes at or above the goal; until the first delivery you may cancel, and every backer takes everything back."
            : role === "backer"
              ? "Nothing. You may add to your pledge until pledging closes; pledges add up."
              : "Nothing, unless you want to back it: 0.01 to 100 GEN a pledge, before pledging closes.",
        leave: leaveLine,
        canLeave: true,
        money:
          `${raised} is held by the contract, not paid to the creator.` +
          (role === "backer" ? ` Your ${mine} stays there until a milestone is delivered or a refund opens; if ${id} closes below its goal you take all of it back.` : "") +
          (role === "creator" ? " None of it reaches you before a milestone is found delivered." : ""),
        left: left > 0 ? left : undefined,
        leftLabel: "until pledging closes",
      });
    }
    case "failed":
      return make({
        id: "failed",
        ...doneTone(),
        kicker: "Failed its goal",
        now: `${id} closed below its goal: ${raised} of ${goal}. Its milestones never open.`,
        time: "For good: a campaign below its goal at the deadline has failed. Refunds never expire.",
        need: refundNeed("Every backer takes its whole pledge back with a refund."),
        leave: leaveLine,
        canLeave: true,
        money: refundMoney(`${held} is still held by the contract for the backers who have not taken their refund; none of it goes to the creator.`),
      });
    case "funded":
    case "delivered": {
      const delivered = g.state === "delivered";
      return make({
        id: g.state,
        tone: role === "creator" && !g.demo ? "act" : "wait",
        waitsFor: role === "creator" && !g.demo ? "you" : g.demo ? "demo" : "creator",
        kicker: delivered ? "Delivered and released" : "Funded · waiting for a claim",
        now: delivered
          ? `Milestone ${g.deliveredN ?? (nx ? nx.n - 1 : 1)} was found delivered and its share went to the creator. Milestone ${nx?.n ?? ""} is next: ${quote(nx?.text ?? "")}.`
          : `${id} is funded with ${raised}. Milestone ${nx?.n ?? 1} is next: ${quote(nx?.text ?? "")}.`,
        time: windowLine,
        need: claimNeed(),
        leave: leaveLine,
        canLeave: true,
        money: delivered ? `${released} has been released to the creator so far. ` + claimMoney() : claimMoney(),
        left: nx && nx.claimUntil > now ? nx.claimUntil - now : undefined,
        leftLabel: nx ? `to claim milestone ${nx.n}` : undefined,
      });
    }
    case "reading":
      return make({
        id: "reading",
        tone: "busy",
        waitsFor: "validators",
        now: `The validators are opening ${g.page || "the claimed page"} on the live web and reading it against milestone ${nx?.n ?? ""}: ${quote(nx?.text ?? "")}.`,
        time: READING_TIME(g.mock),
        need: "Nothing. The finding lands here by itself.",
        leave: `${keep(id, role)}; the finding lands whether or not this page is open.`,
        canLeave: true,
        money: `Nothing moves until they agree. Delivered: ${gen(nx?.shareAtto ?? "0")} goes to the creator in the same transaction. Not delivered or unclear: nothing is released and 0.01 GEN of the creator's claim credit is burned into the backers' refund pool. A page that cannot be read stores nothing and takes no fee. Until then ${held} stays held.`,
      });
    case "not_delivered":
    case "unclear": {
      const unclear = g.state === "unclear";
      const last = nx && nx.claimsLeft > 0;
      return make({
        id: g.state,
        tone: role === "creator" && !g.demo ? "act" : "wait",
        waitsFor: role === "creator" && !g.demo ? "you" : g.demo ? "demo" : "creator",
        kicker: unclear ? "Read as unclear · one claim left" : "Not delivered · one claim left",
        now: unclear
          ? `Milestone ${nx?.n ?? ""} was read as unclear: the four askings did not all agree that the page delivers ${quote(nx?.text ?? "")}, nor that it does not. That counts as not delivered, and 0.01 GEN of the creator's claim credit was burned into the backers' refund pool.`
          : `Milestone ${nx?.n ?? ""} was read as not delivered: the page did not show ${quote(nx?.text ?? "")} done. 0.01 GEN of the creator's claim credit was burned into the backers' refund pool.`,
        time: last ? `One claim is left. ${windowLine}` : windowLine,
        need:
          role === "creator" && !g.demo
            ? "Post an update that says the milestone is done, in full, and claim again with its address. The same page again is a repeat: the first finding stands and another fee is burned."
            : g.demo
              ? `Nothing is needed from you. Press another of the creator's posts below to have it claim milestone ${nx?.n ?? ""} once more, or let the window close.`
              : "Nothing. If the window closes or the last claim is not found delivered either, anyone may mark the milestone missed.",
        leave: leaveLine,
        canLeave: true,
        money: `Nothing was released by that claim. ${held} is held, ${fees} of burned fees included; the fees go to the backers with any refund.${myPart}`,
        left: nx && nx.claimUntil > now ? nx.claimUntil - now : undefined,
        leftLabel: nx ? `to claim milestone ${nx.n}` : undefined,
      });
    }
    case "overdue": {
      const used = nx ? nx.claimsLeft === 0 && nx.claimUntil > now : false;
      return make({
        id: "overdue",
        tone: "late",
        waitsFor: role === "creator" ? "anyone" : role === "backer" ? "you" : "anyone",
        kicker: "Overdue · anyone may mark it missed",
        now: used
          ? `Milestone ${nx?.n ?? ""} has used its two judged claims without a delivery, so it can no longer be delivered.`
          : `Milestone ${nx?.n ?? ""} was not delivered by ${nx ? clockTime(nx.claimUntil, now) : "its due plus the grace"}, its due plus the grace.`,
        time: "Now. Marking it missed ends the campaign and opens every refund; until somebody sends it, nothing moves on its own.",
        need:
          role === "creator"
            ? "Nothing you can do for this milestone any more. Anyone may mark it missed."
            : role === "backer"
              ? "Mark it missed to open your refund. Any address may send it, and it pays nobody."
              : "Anyone may mark it missed: it pays nobody and opens every backer's refund.",
        leave: leaveLine,
        canLeave: true,
        money: `${held} is held. Once it is missed, every backer takes back its pledge × ${undelivered} plus its share of the ${fees} burned in fees; the creator keeps the ${released} already released.${myPart}`,
      });
    }
    case "refunds":
      return make({
        id: "refunds",
        ...doneTone(),
        kicker: "Missed · refunds open",
        now: `Milestone ${g.missedFrom || ""} was missed and ${id} ended. Refunds are open.`,
        time: "For good. Refunds never expire; the last backer to take one takes the rounding dust too.",
        need: refundNeed("Every backer takes back its share of what was not delivered."),
        leave: leaveLine,
        canLeave: true,
        money: refundMoney(`${released} went to the creator for the milestones it delivered; ${held} is still held for the backers who have not taken their refund.`),
      });
    case "cancelled":
      return make({
        id: "cancelled",
        ...doneTone(),
        kicker: "Cancelled",
        now: `The creator cancelled ${id} before any delivery. Every backer takes everything back.`,
        time: "For good. Refunds never expire.",
        need: refundNeed("Every backer takes everything back with a refund."),
        leave: leaveLine,
        canLeave: true,
        money: refundMoney(`${held} is held by the contract for the backers who have not taken their refund, burned fees included; none of it goes to the creator.`),
      });
    case "completed":
      return make({
        id: "completed",
        ...doneTone(),
        kicker: "Completed",
        now: `Every milestone of ${id} was found delivered: ${released} went to the creator, milestone by milestone.`,
        time: "For good.",
        need:
          role === "backer" && hasDue && !g.refunded
            ? `Take your refund: ${due}, your share of the claim fees the creator burned.`
            : role === "backer" && g.refunded
              ? `Nothing is left to do: you took ${gen(g.refundAtto ?? "0")} back.`
              : "Nothing is left to do here.",
        leave: leaveLine,
        canLeave: true,
        money:
          BigInt(g.heldAtto) > 0n
            ? refundMoney(`${held} is held: burned claim fees, for the backers who have not taken them.`)
            : "Nothing is held: the whole raise went to the creator, and any burned fees have gone back to the backers.",
      });
  }
}

/** The one-line form, for the rows of /mine and /ledger. */
export function campaignLine(g: CampaignInput): string {
  const guide = campaignGuide(g);
  return `${guide.kicker}. ${guide.need}`;
}

// ---- the wallet prompt and a plain transaction on its way ------------------------------------------------

export type SignInput = { fn: WriteFn; label: string; valueAtto?: string; mock?: boolean };

/** Where the money is while a signature is waiting: nothing has moved yet. */
function moneyBefore(s: SignInput): string {
  const v = gen(s.valueAtto ?? "0");
  switch (s.fn) {
    case "pledge":
      return `${v} is still in your wallet. Once you confirm, the contract holds it, not the creator; a refused pledge sends all of it back in the same transaction.`;
    case "deposit":
      return `${v} is still in your wallet. Once you confirm, it becomes your claim credit, which you can take back whole at any time.`;
    case "refund":
      return "Your refund is still held by the contract; it comes to your wallet in this transaction.";
    case "withdraw":
      return "Your claim credit is still held by the contract; all of it comes back in this transaction.";
    case "claim":
      return "Nothing moves until the validators agree: delivered releases the milestone's share to you; anything else burns 0.01 GEN of your claim credit.";
    default:
      return "This call sends no GEN.";
  }
}

/** A transaction is waiting for the visitor's signature (in mock mode: being sent, a moment). */
export function signGuide(s: SignInput): Guide {
  if (s.mock)
    return make({
      id: "sign",
      tone: "busy",
      waitsFor: "validators",
      kicker: "Sending",
      now: `${s.label}…`,
      time: "A moment in this demo build.",
      need: NOTHING_NEEDED,
      leave: "Stay on this page for a moment.",
      canLeave: false,
      money: moneyBefore(s),
    });
  return make({
    id: "sign",
    tone: "act",
    waitsFor: "you",
    kicker: "Your wallet",
    now: `Your wallet is asking you to confirm: ${s.label}`,
    time: "Until you confirm or reject it in the wallet.",
    need: "Confirm it in your wallet, or reject it and nothing is sent.",
    leave: "Stay on this page until you have answered the wallet; this page then follows the transaction for you.",
    canLeave: false,
    // Studio v0.123 charges a fee on every write; the visitor reads it here, where the wallet asks.
    money: `${moneyBefore(s).replace("This call sends no GEN.", "This call sends no GEN of its own.")} ${FEE_NOTE}`,
  });
}

export type SendingInput = { fn: Exclude<WriteFn, "claim">; target: string; valueAtto?: string; mock?: boolean };

/** Every call the validators do not judge with a model: sent, not final yet. */
export function sendingGuide(s: SendingInput): Guide {
  const v = gen(s.valueAtto ?? "0");
  const base = { tone: "busy" as const, waitsFor: "validators" as const, time: ABOUT_30(s.mock), need: NOTHING_NEEDED, canLeave: true };
  const lands = (what: string) => `You can close this page; ${what} lands whether or not this page is open.`;
  switch (s.fn) {
    case "open_campaign":
      return make({ ...base, id: "open_campaign", now: `Opening ${s.target || "your campaign"}: the validators are checking it`, leave: "You can close this page; once it lands, the campaign stays under My pledges. Stay here and its page opens by itself.", money: "Opening a campaign sends no GEN; its milestones, goal, deadline and grace are fixed for good." });
    case "pledge":
      return make({ ...base, id: "pledge", now: `Pledging ${v} to ${s.target}`, leave: lands("the pledge"), money: `${v} goes from your wallet to the contract, which holds it; a refused pledge sends all of it back in the same transaction.` });
    case "deposit":
      return make({ ...base, id: "deposit", now: `Adding ${v} to your claim credit`, leave: lands("the deposit"), money: `${v} goes from your wallet to your own claim credit in the contract.` });
    case "withdraw":
      return make({ ...base, id: "withdraw", now: "Taking back all of your claim credit", leave: lands("the withdrawal"), money: "Your whole claim credit is on its way back to your wallet." });
    case "refund":
      return make({ ...base, id: "refund", now: `Taking your refund from ${s.target}`, leave: lands("the refund"), money: "Your refund is on its way from the contract to your wallet; it lands a few seconds after the transaction is final." });
    case "miss":
      return make({ ...base, id: "miss", now: `Marking the next milestone of ${s.target} missed`, leave: lands("it"), money: "No GEN moves with this call. Once it lands, every backer may take its refund." });
    case "cancel":
      return make({ ...base, id: "cancel", now: `Cancelling ${s.target}`, leave: lands("the cancellation"), money: "No GEN moves with this call. Once it lands, every backer may take everything back." });
  }
}

/** A final transaction whose effect is not on screen yet: a few seconds. */
export function updatingGuide(what: string): Guide {
  return make({
    id: "updating",
    tone: "busy",
    waitsFor: "nobody",
    kicker: "Final",
    now: what,
    time: "A few seconds.",
    need: NOTHING_NEEDED,
    leave: "You can close this page; the transaction is final. Stay a few seconds to see it here.",
    canLeave: true,
    money: "The transaction is final, so any GEN it moved has moved; the balance and the passbook here catch up in a moment.",
  });
}

// ---- the demo creator at work -------------------------------------------------------------------------

export type DemoInput = { state: "asking" | "failed"; what: string; heldAtto: string; reason?: string; mock?: boolean };

/** The visitor asked the demo creator to do something: it signs with its own key. */
export function demoGuide(d: DemoInput): Guide {
  if (d.state === "failed")
    return make({
      id: "demo-failed",
      tone: "late",
      waitsFor: "demo",
      now: `The demo creator did not act${d.reason ? ": " + d.reason.replace(/\.$/, "") : ""}.`,
      time: "Try again in a minute.",
      need: "Press the button again, or take another step yourself.",
      leave: "You can close this page; nothing was sent from your wallet.",
      canLeave: true,
      money: `Your wallet is untouched. ${gen(d.heldAtto)} stays held by the contract.`,
    });
  return make({
    id: "demo-asking",
    tone: "busy",
    waitsFor: "demo",
    now: `The demo creator is signing: ${d.what}`,
    time: ABOUT_30(d.mock) + " Then the network takes its usual time.",
    need: NOTHING_NEEDED,
    leave: "Stay a few seconds while the demo creator sends it; then this page follows the transaction for you.",
    canLeave: false,
    money: `Your wallet is untouched: the demo creator signs with its own key. ${gen(d.heldAtto)} stays held by the contract.`,
  });
}
