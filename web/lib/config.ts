// Site settings. One place for the contract address, the name, the tagline, the repository and the
// commit the demo creator's update pages are pinned to.
//
// DEMO_CONTRACT is the deployed copy the site reads when NEXT_PUBLIC_CONTRACT is unset. It is filled in
// once the contract is deployed; while both are empty every page says the contract is not deployed
// yet, and the whole site still works with NEXT_PUBLIC_MOCK=1.
export const DEMO_CONTRACT: string = "0x4D3A6F9490966198dF41F9019BE31e9FA0Bdf312";

/**
 * The commit of the public repository whose updates/ the demo creator claims, as raw.githubusercontent.com
 * serves them: every validator fetches the same bytes. Filled in once the repository is pushed;
 * NEXT_PUBLIC_UPDATES_COMMIT overrides it. While both are empty the demo creator cannot open a campaign,
 * because a campaign's update prefix is fixed for good when it opens.
 */
export const UPDATES_COMMIT: string = "640f31fc9e53c73bfe956df4d8dbfc5ed9ed416d";

export const SITE_NAME = "Pledge";
export const SITE_TAGLINE = "Crowdfunding that pays the creator one delivered milestone at a time.";
export const SITE_LINE =
  "Backers' money waits in the contract. Every validator reads the creator's own update page on the live web against each promised milestone: a delivered one releases its share, a missed one gives every backer the rest back.";

/**
 * The public source repository. No account name is written into the repository: NEXT_PUBLIC_REPO_URL
 * names it, and on Vercel the repository the site was built from names it by itself (its system
 * variables NEXT_PUBLIC_VERCEL_GIT_REPO_OWNER and _SLUG). The footer's Source link is hidden while
 * neither names one, and so is the demo creator, which needs the repository to build its pinned
 * update prefix.
 */
const builtFrom =
  process.env.NEXT_PUBLIC_VERCEL_GIT_PROVIDER === "github" && process.env.NEXT_PUBLIC_VERCEL_GIT_REPO_OWNER && process.env.NEXT_PUBLIC_VERCEL_GIT_REPO_SLUG
    ? `https://github.com/${process.env.NEXT_PUBLIC_VERCEL_GIT_REPO_OWNER}/${process.env.NEXT_PUBLIC_VERCEL_GIT_REPO_SLUG}`
    : "";
export const REPO_URL: string = process.env.NEXT_PUBLIC_REPO_URL || builtFrom || "";

/** The contract in use: the deploy's environment first, then the committed address. */
export const contractAddress = (): string => process.env.NEXT_PUBLIC_CONTRACT || DEMO_CONTRACT || "";

/** The commit the demo updates are pinned to: 40 lowercase hex characters, or "". */
export const updatesCommit = (): string => {
  const c = (process.env.NEXT_PUBLIC_UPDATES_COMMIT || UPDATES_COMMIT || "").trim();
  return /^[0-9a-f]{40}$/.test(c) ? c : "";
};
