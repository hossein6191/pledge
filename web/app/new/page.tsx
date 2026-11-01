"use client";

// Open a campaign: a title, the creator's updates folder, one to four milestones (a promise, a share, a
// due after the one before), a goal, a pledging window and a grace. Every field has suggestions inside
// the contract's limits, and the form refuses in the contract's own words before anything is signed.

import { useRouter } from "next/navigation";
import * as React from "react";

import { Btn } from "@/components/button";
import { Suggest } from "@/components/suggest";
import { TxRail } from "@/components/tx-rail";
import { useNow } from "@/components/use-now";
import { useTx } from "@/components/use-tx";
import { WaitPanel } from "@/components/wait-panel";
import { WalletGate } from "@/components/wallet-gate";
import { calls, campaignPath, isMock, openedCampaign } from "@/lib/chain";
import { MOCK_PREFIX, mockNow } from "@/lib/chain-mock";
import { REPO_URL, updatesCommit } from "@/lib/config";
import { repoOf, updatesPrefix } from "@/lib/demo-creator";
import { clockTime, gen, genNumber, parseGen, span } from "@/lib/format";
import { sendingGuide, signGuide } from "@/lib/guide";
import { BPS, MAX_GOAL, MAX_GRACE, MAX_MILESTONE, MAX_MILESTONES, MAX_PLEDGE_WINDOW, MAX_TITLE, MIN_GOAL, MIN_GRACE, MIN_MILESTONE, MIN_PLEDGE_WINDOW, MIN_TITLE, milestonesJson, milestonesProblem, prefixProblem, pyStrip, textProblem } from "@/lib/rules";
import { DUE_CHIPS, GOAL_CHIPS, GRACE_CHIPS, MILESTONE_CHIPS, PREFIX_CHIPS, SHARE_CHIPS, SPLIT_CHIPS, TITLE_CHIPS, WINDOW_CHIPS } from "@/lib/suggestions";

type Row = { text: string; share: string; after: string };

const minutes = (seconds: number) => String(Math.round(seconds / 60));
const toSeconds = (text: string): number => {
  const m = Number(text.trim());
  return Number.isFinite(m) && m > 0 ? Math.round(m * 60) : 0;
};
const toBps = (text: string): number => {
  const p = Number(text.trim());
  return Number.isFinite(p) && p > 0 ? Math.round(p * 100) : 0;
};

const demoPrefix = (): string => {
  if (isMock) return MOCK_PREFIX;
  const repo = repoOf(REPO_URL);
  const commit = updatesCommit();
  return repo && commit ? updatesPrefix(repo, commit) : "";
};

export default function NewCampaign() {
  const router = useRouter();
  const now = useNow();
  const [title, setTitle] = React.useState("");
  const [prefix, setPrefix] = React.useState("");
  const [rows, setRows] = React.useState<Row[]>([{ text: "", share: "100", after: minutes(86400) }]);
  const [goal, setGoal] = React.useState("1");
  const [windowMin, setWindowMin] = React.useState(minutes(86400));
  const [graceMin, setGraceMin] = React.useState(minutes(86400));
  const [problem, setProblem] = React.useState("");
  const tx = useTx();

  const prefixChips = demoPrefix() ? [{ label: "the demo updates folder", value: demoPrefix(), tag: "pinned" }, ...PREFIX_CHIPS] : PREFIX_CHIPS;
  const setRow = (k: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, i) => (i === k ? { ...r, ...patch } : r)));
  const totalBps = rows.reduce((a, r) => a + toBps(r.share), 0);

  // A preview of the dates on the clock as it is now; the form works them out again when it is sent.
  const windowS = toSeconds(windowMin);
  const previewBy = now > 0 ? now + windowS : 0;
  const dues: number[] = [];
  for (const r of rows) dues.push((dues.length ? dues[dues.length - 1] : previewBy) + toSeconds(r.after));

  const submit = () => {
    setProblem("");
    const sent = isMock ? mockNow() : Math.floor(Date.now() / 1000);
    const pledgeBy = sent + toSeconds(windowMin);
    const steps: { text: string; share_bps: number; due: number }[] = [];
    for (const r of rows) steps.push({ text: pyStrip(r.text), share_bps: toBps(r.share), due: (steps.length ? steps[steps.length - 1].due : pledgeBy) + toSeconds(r.after) });
    const json = milestonesJson(steps);
    const goalAtto = parseGen(goal);
    const grace = toSeconds(graceMin);
    const why =
      textProblem(pyStrip(title), MIN_TITLE, MAX_TITLE, "the title") ||
      prefixProblem(pyStrip(prefix)) ||
      (goalAtto === null || goalAtto < MIN_GOAL || goalAtto > MAX_GOAL ? "the goal is 0.5 to 1000 GEN" : "") ||
      (grace < MIN_GRACE || grace > MAX_GRACE ? `the grace is ${span(MIN_GRACE)} to ${span(MAX_GRACE)}` : "") ||
      (toSeconds(windowMin) < MIN_PLEDGE_WINDOW + 120 || toSeconds(windowMin) > MAX_PLEDGE_WINDOW ? `pledges are taken for ${span(MIN_PLEDGE_WINDOW + 120)} to ${span(MAX_PLEDGE_WINDOW)} here (the contract needs ten minutes, the wallet a little more)` : "") ||
      milestonesProblem(json, pledgeBy)[0];
    if (why) {
      setProblem(why.charAt(0).toUpperCase() + why.slice(1) + ".");
      return;
    }
    void tx.start(calls.openCampaign(pyStrip(title), pyStrip(prefix), json, goalAtto!, pledgeBy, grace));
  };

  const running = !!tx.hash && !tx.final;
  const guide = tx.sending && tx.call ? signGuide({ fn: "open_campaign", label: `opening "${title.trim()}"`, mock: isMock }) : running ? sendingGuide({ fn: "open_campaign", target: title.trim(), mock: isMock }) : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-7">
        <div>
          <p className="kicker">Open a campaign</p>
          <h1 className="mt-1 text-[32px]">Write the promises down</h1>
          <p className="mt-2 max-w-[44rem] text-ink-2">
            Everything here is fixed for good once the campaign opens. Each milestone should name a thing done or shipped, so that one of your update pages can show it plainly in words:
            the validators read text, never pictures.
          </p>
        </div>

        <Field id="title" label={`Title · ${MIN_TITLE} to ${MAX_TITLE} characters`}>
          <input id="title" className="field" value={title} maxLength={MAX_TITLE} onChange={(e) => setTitle(e.target.value)} placeholder="Lantern Bay field guide" />
          <Suggest label="Suggested titles" chips={TITLE_CHIPS} onPick={setTitle} isOn={(v) => v === title} />
        </Field>

        <Field id="prefix" label="Your updates folder · https, ending in /">
          <input id="prefix" className="field fig text-[14px]" spellCheck={false} value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="https://lanternbay.example/updates/" />
          <Suggest label="Suggested folders" chips={prefixChips} onPick={setPrefix} isOn={(v) => v === prefix} />
          <p className="mt-1.5 text-xs text-ink-3">Only pages below this folder can be claimed: that is what makes a page your own words.</p>
        </Field>

        <section aria-labelledby="ms-h" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="ms-h" className="text-xl">
              Milestones
            </h2>
            <p className={totalBps === BPS ? "fig text-sm text-green-deep" : "fig text-sm text-maroon"}>shares: {(totalBps / 100).toFixed(2).replace(/\.?0+$/, "")}% of 100%</p>
          </div>
          <Suggest
            label="Split the raise"
            chips={SPLIT_CHIPS}
            onPick={(split) =>
              setRows((rs) =>
                split.map((bps, k) => ({ text: rs[k]?.text ?? "", share: String(bps / 100), after: rs[k]?.after ?? minutes(k === 0 ? 86400 : 7 * 86400) })),
              )
            }
          />
          {rows.map((r, k) => (
            <div key={k} className="leaf-plain space-y-3 border-l-4 border-l-green-mid p-3.5">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-serif text-lg font-semibold">Milestone {k + 1}</p>
                {rows.length > 1 && (
                  <button type="button" className="link text-sm text-maroon" onClick={() => setRows((rs) => rs.filter((_, i) => i !== k))}>
                    Remove
                  </button>
                )}
              </div>
              <Field id={`m${k}-text`} label={`The promise · ${MIN_MILESTONE} to ${MAX_MILESTONE} characters`}>
                <input id={`m${k}-text`} className="field" value={r.text} maxLength={MAX_MILESTONE} onChange={(e) => setRow(k, { text: e.target.value })} placeholder="Print the first run of 500 copies" />
                <Suggest label={`Suggested promises for milestone ${k + 1}`} chips={MILESTONE_CHIPS[k] ?? []} onPick={(v) => setRow(k, { text: v })} isOn={(v) => v === r.text} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field id={`m${k}-share`} label="Its share of the raise, %">
                  <input id={`m${k}-share`} className="field fig" inputMode="decimal" value={r.share} onChange={(e) => setRow(k, { share: e.target.value })} />
                  <Suggest label="Suggested shares" chips={SHARE_CHIPS.map((c) => ({ ...c, value: String(c.value / 100) }))} onPick={(v) => setRow(k, { share: v })} isOn={(v) => v === r.share} />
                </Field>
                <Field id={`m${k}-after`} label={`Due, minutes after ${k === 0 ? "pledging closes" : "milestone " + k}`}>
                  <input id={`m${k}-after`} className="field fig" inputMode="numeric" value={r.after} onChange={(e) => setRow(k, { after: e.target.value })} />
                  <Suggest label="Suggested dues" chips={DUE_CHIPS.map((c) => ({ ...c, value: minutes(c.value) }))} onPick={(v) => setRow(k, { after: v })} isOn={(v) => v === r.after} />
                  {now > 0 && <p className="fig mt-1 text-xs text-ink-3">about {clockTime(dues[k], now)}</p>}
                </Field>
              </div>
            </div>
          ))}
          {rows.length < MAX_MILESTONES && (
            <Btn variant="plain" size="sm" onClick={() => setRows((rs) => [...rs, { text: "", share: "", after: minutes(7 * 86400) }])}>
              Add a milestone
            </Btn>
          )}
        </section>

        <div className="grid gap-5 sm:grid-cols-3">
          <Field id="goal" label="Goal, GEN · 0.5 to 1000">
            <input id="goal" className="field fig" inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} />
            <Suggest label="Suggested goals" chips={GOAL_CHIPS.map((c) => ({ ...c, value: genNumber(c.value) }))} onPick={setGoal} isOn={(v) => v === goal} />
          </Field>
          <Field id="window" label="Pledges taken for, minutes">
            <input id="window" className="field fig" inputMode="numeric" value={windowMin} onChange={(e) => setWindowMin(e.target.value)} />
            <Suggest label="Suggested pledging windows" chips={WINDOW_CHIPS.map((c) => ({ ...c, value: minutes(c.value) }))} onPick={setWindowMin} isOn={(v) => v === windowMin} />
            {now > 0 && <p className="fig mt-1 text-xs text-ink-3">closes about {clockTime(previewBy, now)}</p>}
          </Field>
          <Field id="grace" label="Grace after each due, minutes">
            <input id="grace" className="field fig" inputMode="numeric" value={graceMin} onChange={(e) => setGraceMin(e.target.value)} />
            <Suggest label="Suggested graces" chips={GRACE_CHIPS.map((c) => ({ ...c, value: minutes(c.value) }))} onPick={setGraceMin} isOn={(v) => v === graceMin} />
          </Field>
        </div>
      </div>

      <aside className="space-y-4 lg:pt-16">
        <section className="leaf p-4">
          <p className="kicker">Before you sign</p>
          <ul className="mt-2 space-y-1.5 text-sm text-ink-2">
            <li>Opening sends no GEN. Each claim needs 0.01 GEN of claim credit, burned into the backers&apos; pool when a page does not show the milestone delivered.</li>
            <li>A milestone takes two judged claims, until its due plus the grace. After that anyone may mark it missed.</li>
            <li>Until the first delivery you may cancel; every backer then takes everything back.</li>
          </ul>
          {problem && (
            <p role="alert" className="mt-3 border-l-4 border-l-maroon pl-2 text-sm text-maroon">
              {problem}
            </p>
          )}
          <WalletGate what="to open a campaign">
            <Btn className="mt-4" block disabled={tx.sending || running} onClick={submit}>
              Open the campaign
            </Btn>
          </WalletGate>
          {parseGen(goal) && <p className="fig mt-2 text-xs text-ink-3">goal {gen(parseGen(goal)!)}</p>}
        </section>
        {guide && <WaitPanel guide={guide} />}
        {tx.error && (
          <p role="alert" className="leaf-plain border-l-4 border-l-maroon p-3 text-sm">
            {tx.error}
          </p>
        )}
        {tx.hash && (
          <TxRail
            hash={tx.hash}
            label="Opening the campaign"
            onDone={(s) => {
              tx.onDone(s);
              const id = openedCampaign(s);
              if (id) router.push(campaignPath(id));
            }}
          />
        )}
      </aside>
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children}
    </div>
  );
}
