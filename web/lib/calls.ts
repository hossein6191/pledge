// One builder per write method of the contract: the method's name, its arguments in the contract's
// order, and the value sent. Pure, so tests/unit/interface.test.mjs checks every builder against the
// signatures in contracts/pledge.py with no browser and no network.

import type { Call } from "./types.ts";

const int = (n: number): number => Math.trunc(n);

export const calls = {
  /**
   * open_campaign(title, update_prefix, milestones_json, goal, pledge_by, grace): anyone; the sender is the
   * creator. The goal travels as digits; the deadline and the grace as whole seconds.
   */
  openCampaign: (title: string, updatePrefix: string, milestonesJson: string, goalAtto: bigint, pledgeBy: number, grace: number): Call => ({
    fn: "open_campaign",
    args: [title, updatePrefix, milestonesJson, goalAtto.toString(), int(pledgeBy), int(grace)],
  }),
  /** cancel(campaign_id): the creator, while open and before the first delivery. */
  cancel: (campaign: string): Call => ({ fn: "cancel", args: [campaign] }),
  /** miss(campaign_id): anyone, once the next milestone's due + grace passed or its two claims are used. */
  miss: (campaign: string): Call => ({ fn: "miss", args: [campaign] }),
  /** pledge(campaign_id), payable: 0.01 to 100 GEN. A refused pledge returns what was sent in the same transaction. */
  pledge: (campaign: string, valueAtto: bigint): Call => ({ fn: "pledge", args: [campaign], value: valueAtto }),
  /** refund(campaign_id): each backer once, once the campaign failed, was cancelled, missed or completed. */
  refund: (campaign: string): Call => ({ fn: "refund", args: [campaign] }),
  /** deposit(), payable: adds the value sent to the sender's own claim credit. */
  deposit: (valueAtto: bigint): Call => ({ fn: "deposit", args: [], value: valueAtto }),
  /** withdraw(): the sender takes back all of its claim credit. */
  withdraw: (): Call => ({ fn: "withdraw", args: [] }),
  /** claim(campaign_id, milestone, url): the creator; every validator reads the page on the live web in the same call. */
  claim: (campaign: string, milestone: number, url: string): Call => ({ fn: "claim", args: [campaign, int(milestone), url] }),
};
