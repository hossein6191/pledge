"use client";

// One campaign's page: its passbook balance, its tranche strip and milestones, the waiting panel for
// the viewer's role, the one thing the viewer can do next (pledge, claim, mark missed, take a refund,
// cancel), the demo creator's posts on a demo campaign, every reading with its fingerprint, and the
// passbook of every pledge, burned fee, release and refund.

import * as React from "react";

import { Addr } from "@/components/addr";
import { Btn } from "@/components/button";
import { Passbook } from "@/components/passbook";
import { Loading, ReadError } from "@/components/read-state";
import { Readings } from "@/components/readings";
import { Suggest } from "@/components/suggest";
import { TrancheStrip, type Tranche } from "@/components/tranche-strip";
import { TxRail } from "@/components/tx-rail";
import { useDemoStatus } from "@/components/use-demo";
import { useLocal } from "@/components/use-local";
import { useMe } from "@/components/use-me";
import { useNow } from "@/components/use-now";
import { useAfterTx, useRead } from "@/components/use-read";
import { useTx } from "@/components/use-tx";
import { WaitPanel } from "@/components/wait-panel";
import { WalletGate } from "@/components/wallet-gate";
import { calls, claimOutcome, isJudged, isMock, readCampaignBook, readCredit, requestDemoClaim, txUrl } from "@/lib/chain";
import { MOCK_PREFIX, mockUpdate } from "@/lib/chain-mock";
import { DEMO_DEPOSIT, UPDATES, expectedFinding, isDemoCampaign, type Update } from "@/lib/demo-creator";
import { clockTime, gen, genNumber, pageName, parseGen, pct, relative, span } from "@/lib/format";
import { campaignGuide, campaignState, demoGuide, sendingGuide, signGuide, type Guide, type Role } from "@/lib/guide";
import { passbookLines } from "@/lib/passbook";
import { BPS, CLAIM_FEE, ENDED, FINDING_WORD, MAX_PLEDGE, MAX_URL, MIN_PLEDGE, PHASE_WORD, phaseAt, under, urlProblem, type Phase } from "@/lib/rules";
import { CREDIT_CHIPS, PLEDGE_CHIPS, pageChips } from "@/lib/suggestions";
import { parseRemembered, rememberTx, rememberedRaw } from "@/lib/tx-memory";
import type { Backing, Call, Campaign, TxStatus } from "@/lib/types";
import { cx } from "@/lib/cx";

const labelOf = (c: Call, id: string): string => {
  switch (c.fn) {
    case "pledge":
      return `Pledging ${gen(c.value ?? 0n)} to ${id}`;
    case "claim":
      return `Claiming milestone ${c.args[1]} of ${id} with ${pageName(String(c.args[2]))}`;
    case "deposit":
      return `Adding ${gen(c.value ?? 0n)} of claim credit`;
    case "miss":
      return `Marking the next milestone of ${id} missed`;
    case "refund":
      return `Taking a refund from ${id}`;
    case "cancel":
      return `Cancelling ${id}`;
    case "withdraw":
      return "Taking back all claim credit";
    case "open_campaign":
      return "Opening a campaign";
  }
};

export function CampaignView({ id }: { id: string }) {
  const me = useMe();
  const { status: demo } = useDemoStatus();
  const book = useRead(() => readCampaignBook(id), [id]);
  useAfterTx(book.refresh);
  const now = useNow();
  const remembered = parseRemembered(useLocal(() => rememberedRaw(id), ""));

  const tx = useTx((s, hash, call) => {
    rememberTx(id, hash, labelOf(call, id));
  });
  const [demoAsk, setDemoAsk] = React.useState<{ what: string; failed?: string } | null>(null);

  const c = book.data?.campaign ?? null;
  const isCreator = !!c && !!me.address && me.address === c.creator;
  const credit = useRead(() => readCredit(me.address), [me.address, isCreator ? "creator" : "not"], { enabled: isCreator });

  // The page ticks on the chain's clock: the view's own `now` against the browser's when it was read.
  const skew = c && c.now > 0 && c.readAt > 0 ? c.now - c.readAt : 0;
  const live = now > 0 ? now + skew : (c?.now ?? 0);
  const phase: Phase = c ? phaseAt(c, c.milestones, live) : "unknown";
  const viewPhase = c?.phase ?? "unknown";
  const refresh = book.refresh;
  // When the clock moves the campaign on (pledging closes, a claim window ends), read it again once, so
  // the refunds and rows the view works out catch up; on chain, read it again every 45 s as well.
  const hasCampaign = !!c;
  React.useEffect(() => {
    if (!hasCampaign || phase === viewPhase) return;
    const t = setTimeout(() => void refresh(), isMock ? 300 : 4000);
    return () => clearTimeout(t);
  }, [phase, viewPhase, refresh, hasCampaign]);
  React.useEffect(() => {
    if (isMock) return;
    const t = setInterval(() => void refresh(), 45_000);
    return () => clearInterval(t);
  }, [refresh]);

  if (book.loading && !book.data) return <Loading lines={6} label={`Reading ${id} from the contract…`} />;
  if (book.error && !book.data) return <ReadError error={book.error} retry={book.retry} />;
  if (!c)
    return (
      <div className="leaf p-5">
        <h1 className="text-2xl">No campaign {id}</h1>
        <p className="mt-2 text-ink-2">The contract holds no campaign by that id. The ledger lists every one.</p>
      </div>
    );

  const backers = book.data?.backers ?? [];
  const claims = book.data?.claims ?? [];
  const next = c.status === "open" ? c.milestones.find((m) => m.n === c.nextMilestone) : undefined;
  const mine = backers.find((b) => b.backer === me.address);
  const role: Role = isCreator ? "creator" : mine ? "backer" : "visitor";
  const demoCampaign = !!demo && isDemoCampaign(c, demo.creator);

  const running = !!tx.hash && !tx.final;
  const readingCall = running && tx.call?.fn === "claim" ? tx.call : null;
  const state = campaignState(phase, next, !!readingCall);
  const nextLine = next ? { n: next.n, text: next.text, shareAtto: next.shareAtto, due: next.due, claimUntil: next.claimUntil, claims: next.claims, claimsLeft: next.claimsLeft, lastFinding: next.lastFinding } : undefined;
  const lastDelivered = [...c.milestones].reverse().find((m) => m.state === "delivered");

  let guide: Guide;
  if (tx.sending && tx.call) guide = signGuide({ fn: tx.call.fn, label: labelOf(tx.call, id), valueAtto: (tx.call.value ?? 0n).toString(), mock: isMock });
  else if (demoAsk && !demoAsk.failed) guide = demoGuide({ state: "asking", what: demoAsk.what, heldAtto: c.heldAtto, mock: isMock });
  else if (running && tx.call && tx.call.fn !== "claim") guide = sendingGuide({ fn: tx.call.fn, target: id, valueAtto: (tx.call.value ?? 0n).toString(), mock: isMock });
  else
    guide = campaignGuide({
      state,
      role,
      now: live,
      id,
      pledgeBy: c.pledgeBy,
      goalAtto: c.goalAtto,
      raisedAtto: c.raisedAtto,
      heldAtto: c.heldAtto,
      releasedAtto: c.releasedAtto,
      feePoolAtto: c.feePoolAtto,
      undeliveredBps: c.undeliveredBps,
      next: nextLine,
      deliveredN: lastDelivered?.n,
      missedFrom: c.missedFrom,
      page: readingCall ? pageName(String(readingCall.args[2])) : undefined,
      myPledgeAtto: mine?.amountAtto,
      refundDueAtto: mine?.refundDueAtto,
      refunded: mine?.refunded,
      refundAtto: mine?.refundAtto,
      creditAtto: isCreator ? credit.data?.creditAtto : undefined,
      demo: demoCampaign,
      mock: isMock,
    });

  const tranches: Tranche[] = c.milestones.map((m) => ({
    n: m.n,
    shareBps: m.shareBps,
    state: m.state,
    next: m.state === "open" && m.n === c.nextMilestone && c.status === "open",
    reading: !!readingCall && Number(readingCall.args[1]) === m.n,
  }));
  const lines = passbookLines(c, backers, claims, me.address);

  const askDemo = async (u: Update) => {
    if (!next) return;
    setDemoAsk({ what: `claim "${u.label}" for milestone ${next.n}` });
    const answer = await requestDemoClaim(id, u.key);
    if (!answer.ok) {
      setDemoAsk({ what: "", failed: answer.reason });
      return;
    }
    setDemoAsk(null);
    const call: Call = answer.fn === "claim" ? calls.claim(id, next.n, c.updatePrefix + u.file) : calls.deposit(DEMO_DEPOSIT);
    tx.track(answer.hash, call);
    rememberTx(id, answer.hash, answer.fn === "claim" ? `The demo creator claims milestone ${next.n} with ${u.file}` : "The demo creator tops up its claim credit");
  };

  return (
    <div className="space-y-6">
      <CampaignHead c={c} phase={phase} live={live} me={me.address} demo={demoCampaign} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-5 lg:order-2">
          <Balance c={c} />
          <WaitPanel guide={guide} />
          {demoAsk?.failed && (
            <p role="alert" className="leaf-plain border-l-4 border-l-maroon p-3 text-sm">
              The demo creator did not act: {demoAsk.failed}
            </p>
          )}
          {tx.error && (
            <p role="alert" className="leaf-plain border-l-4 border-l-maroon p-3 text-sm">
              {tx.error}
            </p>
          )}
          {tx.hash && tx.call && <TxRail hash={tx.hash} label={labelOf(tx.call, id)} judged={isJudged(tx.call.fn)} onDone={tx.onDone} />}
          <ClaimResultLine final={tx.final} />
          <Actions
            c={c}
            phase={phase}
            role={role}
            mine={mine}
            next={next}
            busy={tx.sending || running || (!!demoAsk && !demoAsk.failed)}
            start={(call) => void tx.start(call)}
            creditAtto={isCreator ? (credit.data?.creditAtto ?? "") : ""}
            demo={demoCampaign}
          />
          {demoCampaign && !isCreator && !ENDED.includes(phase) && <CreatorPosts c={c} phase={phase} busy={running || (!!demoAsk && !demoAsk.failed)} online={!!demo?.online || isMock} offline={demo?.reason ?? ""} onPost={askDemo} />}
        </div>
        <div className="min-w-0 space-y-6 lg:order-1">
          <section aria-labelledby="tranches-h">
            <h2 id="tranches-h" className="text-xl">
              The milestones
            </h2>
            <p className="mt-1 text-sm text-ink-2">Each tranche is a milestone&apos;s share of the raise. A delivered one is paid to the creator; a missed one goes back to the backers.</p>
            <TrancheStrip tranches={tranches} className="mt-3" />
            <MilestoneList c={c} live={live} />
          </section>
          <section aria-labelledby="readings-h">
            <h2 id="readings-h" className="text-xl">
              Readings
            </h2>
            <p className="mt-1 mb-3 text-sm text-ink-2">
              Every claim, as the network read it. The fingerprint is the first 16 hex characters of the sha256 of the text every validator read; a page that read differently for one of them would
              have stored nothing.
            </p>
            <Readings claims={claims} demo={demoCampaign} />
          </section>
          <section aria-labelledby="book-h">
            <h2 id="book-h" className="sr-only">
              Passbook
            </h2>
            <Passbook lines={lines} heldAtto={c.heldAtto} caption={`Passbook of ${c.id}`} empty="No pledge yet." highlight={me.address} />
            {book.data?.partial && <p className="mt-2 text-xs text-ink-3">Only the first hundred backers are read here; the balance at the foot is the contract&apos;s own.</p>}
          </section>
          {remembered.length > 0 && (
            <section aria-labelledby="mine-h" className="text-sm">
              <h2 id="mine-h" className="text-lg">
                This browser&apos;s transactions for {id}
              </h2>
              <ul className="mt-2 divide-y divide-rule border-y border-rule">
                {remembered.map((r) => (
                  <li key={r.hash} className="flex flex-wrap justify-between gap-x-3 py-1.5">
                    <span>{r.label}</span>
                    <a href={txUrl(r.hash)} target="_blank" rel="noreferrer" className="fig link text-xs">
                      {r.hash.slice(0, 10)}… ↗
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function CampaignHead({ c, phase, live, me, demo }: { c: Campaign; phase: Phase; live: number; me: string; demo: boolean }) {
  const when =
    phase === "pledging"
      ? `taking pledges until ${clockTime(c.pledgeBy, live)}, ${relative(c.pledgeBy, live)}`
      : phase === "funded" || phase === "overdue"
        ? `funded; pledging closed ${clockTime(c.pledgeBy, live)}`
        : `${PHASE_WORD[phase]}${c.endedAt ? ", " + clockTime(c.endedAt, live) : ""}`;
  return (
    <div className="border-b border-rule pb-4">
      <p className="kicker">
        Campaign <span className="fig text-ink">{c.id}</span>
        {demo && " · the demo campaign"}
      </p>
      <h1 className="mt-1 text-[30px] sm:text-[38px]">{c.title}</h1>
      <p className="mt-2 text-[15px] text-ink-2">
        Opened by <Addr address={c.creator} me={me} />, {when}. Its update pages are read below{" "}
        <span className="fig text-[13px] break-all text-ink">{c.updatePrefix}</span>.
      </p>
    </div>
  );
}

function Balance({ c }: { c: Campaign }) {
  const raised = BigInt(c.raisedAtto);
  const goal = BigInt(c.goalAtto);
  const pctRaised = goal > 0n ? Number((raised * 1000n) / goal) / 10 : 0;
  const rows: [string, string, string?][] = [
    ["Raised", gen(c.raisedAtto), `of a ${gen(c.goalAtto)} goal, ${c.nBackers} backer${c.nBackers === 1 ? "" : "s"}`],
    ["Released to the creator", gen(c.releasedAtto), `${pct(BPS - c.undeliveredBps)} of the raise delivered`],
    ["Burned claim fees", gen(c.feePoolAtto), "for the backers' refund pool"],
    ["Refunded", gen(c.refundedAtto), `${c.nRefunded} of ${c.nBackers} backers`],
  ];
  return (
    <section className="leaf p-4" aria-label="Passbook balance">
      <p className="kicker">Balance held by the contract</p>
      <p className="fig mt-1 text-[34px] leading-none text-green-deep">
        {genNumber(c.heldAtto)} <span className="text-[16px] text-ink-2">GEN</span>
      </p>
      <div className="mt-3 h-2 border border-rule-strong bg-paper-2" aria-hidden="true">
        <div className="h-full bg-green" style={{ width: `${Math.min(100, pctRaised)}%` }} />
      </div>
      <dl className="mt-3 divide-y divide-rule text-sm">
        {rows.map(([k, v, note]) => (
          <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5">
            <dt className="text-ink-2">{k}</dt>
            <dd className="text-right">
              <span className="fig">{v}</span>
              {note && <span className="block text-xs text-ink-3">{note}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function MilestoneList({ c, live }: { c: Campaign; live: number }) {
  return (
    <ol className="mt-4 space-y-2.5">
      {c.milestones.map((m) => (
        <li key={m.n} className={cx("leaf-plain border-l-4 p-3", m.state === "delivered" ? "border-l-green" : m.state === "missed" ? "border-l-maroon" : m.n === c.nextMilestone && c.status === "open" ? "border-l-green-mid" : "border-l-rule")}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="font-semibold">
              <span className="fig mr-1.5 text-ink-3">{m.n}.</span>
              {m.text}
            </p>
            <p className="fig text-sm whitespace-nowrap text-ink-2">
              {pct(m.shareBps)} · {gen(m.shareAtto)}
            </p>
          </div>
          <p className="mt-1 text-[13.5px] text-ink-2">
            {m.state === "delivered" && <>Delivered {clockTime(m.decidedAt, live)}: {gen(m.paidAtto)} paid to the creator.</>}
            {m.state === "missed" && <>Missed {clockTime(m.decidedAt, live)}: its share goes back to the backers.</>}
            {m.state === "open" && (
              <>
                Due {clockTime(m.due, live)}; claimable until {clockTime(m.claimUntil, live)}
                {live > 0 && m.claimUntil > live && live >= c.pledgeBy ? ` (${span(m.claimUntil - live)} left)` : ""}. {m.claims} of 2 judged claims used
                {m.lastFinding ? `, the last read as ${FINDING_WORD[m.lastFinding]}` : ""}.
              </>
            )}
          </p>
        </li>
      ))}
    </ol>
  );
}

function ClaimResultLine({ final }: { final: TxStatus | null }) {
  const r = claimOutcome(final);
  if (!r) return null;
  return (
    <p className={cx("leaf-plain border-l-4 p-3 text-sm", r.finding === "delivered" ? "border-l-green" : r.finding === "not_delivered" ? "border-l-maroon" : "border-l-sepia")}>
      Milestone {r.milestone} was found <strong>{FINDING_WORD[r.finding]}</strong>
      {r.repeatOf ? ` (a repeat of ${r.repeatOf}: the first finding stood)` : ""}. Fingerprint <span className="fig">{r.fp}</span>.{" "}
      {BigInt(r.releasedAtto) > 0n ? `${gen(r.releasedAtto)} went to the creator in that transaction.` : "Nothing was released; the claim fee went to the backers' refund pool."}
    </p>
  );
}

function Actions({
  c,
  phase,
  role,
  mine,
  next,
  busy,
  start,
  creditAtto,
  demo,
}: {
  c: Campaign;
  phase: Phase;
  role: Role;
  mine?: Backing;
  next?: Campaign["milestones"][number];
  busy: boolean;
  start: (call: Call) => void;
  creditAtto: string;
  demo: boolean;
}) {
  const ended = ENDED.includes(phase);
  return (
    <div className="space-y-4">
      {phase === "pledging" && role !== "creator" && <PledgeForm c={c} busy={busy} start={start} />}
      {role === "creator" && <CreatorDesk c={c} phase={phase} next={next} busy={busy} start={start} creditAtto={creditAtto} demo={demo} />}
      {phase === "overdue" && (
        <section className="leaf-plain p-4">
          <h3 className="text-lg">Mark it missed</h3>
          <p className="mt-1 text-sm text-ink-2">
            Milestone {c.nextMilestone} can no longer be delivered. Any address may end the campaign; it pays nobody and opens every backer&apos;s refund.
          </p>
          <WalletGate what="to mark it missed">
            <Btn variant="maroon" className="mt-3" disabled={busy} onClick={() => start(calls.miss(c.id))}>
              Mark milestone {c.nextMilestone} missed
            </Btn>
          </WalletGate>
        </section>
      )}
      {ended && mine && !mine.refunded && BigInt(mine.refundDueAtto) > 0n && (
        <section className="leaf-plain border-l-4 border-l-maroon p-4">
          <h3 className="text-lg">Your refund</h3>
          <p className="mt-1 text-sm text-ink-2">
            You pledged <span className="fig">{gen(mine.amountAtto)}</span>; <span className="fig">{gen(mine.refundDueAtto)}</span> comes back: your pledge times the undelivered{" "}
            {pct(c.undeliveredBps)}, plus your share of the burned claim fees.
          </p>
          <WalletGate what="to take your refund">
            <Btn variant="maroon" className="mt-3" disabled={busy} onClick={() => start(calls.refund(c.id))}>
              Take back {gen(mine.refundDueAtto)}
            </Btn>
          </WalletGate>
        </section>
      )}
      {ended && mine?.refunded && (
        <p className="leaf-plain p-3 text-sm text-ink-2">
          You took <span className="fig text-maroon">{gen(mine.refundAtto)}</span> back from {c.id}.
        </p>
      )}
    </div>
  );
}

function PledgeForm({ c, busy, start }: { c: Campaign; busy: boolean; start: (call: Call) => void }) {
  const [text, setText] = React.useState("");
  const value = parseGen(text);
  const rest = BigInt(c.goalAtto) - BigInt(c.raisedAtto);
  const chips = [...PLEDGE_CHIPS.map((ch) => ({ ...ch, value: genNumber(ch.value, 4) }))];
  if (rest >= MIN_PLEDGE && rest <= MAX_PLEDGE) chips.push({ label: genNumber(rest, 4), value: genNumber(rest, 4), tag: "the rest of the goal" });
  const problem = text.trim() === "" ? "" : value === null ? "Write an amount in GEN, such as 0.5." : value < MIN_PLEDGE || value > MAX_PLEDGE ? "A pledge is 0.01 to 100 GEN." : "";
  return (
    <section className="leaf-plain p-4">
      <h3 className="text-lg">Back {c.id}</h3>
      <p className="mt-1 text-sm text-ink-2">
        The contract holds your pledge, not the creator. A milestone found delivered releases its share; a missed one, or a goal not reached, brings your part back.
      </p>
      <label htmlFor="pledge-amount" className="label mt-3">
        Pledge, in GEN
      </label>
      <input id="pledge-amount" className="field fig" inputMode="decimal" autoComplete="off" placeholder="0.5" value={text} onChange={(e) => setText(e.target.value)} />
      <Suggest label="Suggested pledges" chips={chips} onPick={setText} isOn={(v) => v === text.trim()} />
      {problem && <p className="mt-2 text-sm text-maroon">{problem}</p>}
      <WalletGate need={value ?? 0n} what="to pledge">
        <Btn className="mt-3" disabled={busy || !value || !!problem} onClick={() => value && start(calls.pledge(c.id, value))}>
          {value && !problem ? `Pledge ${gen(value)}` : "Pledge"}
        </Btn>
      </WalletGate>
    </section>
  );
}

function CreatorDesk({
  c,
  phase,
  next,
  busy,
  start,
  creditAtto,
  demo,
}: {
  c: Campaign;
  phase: Phase;
  next?: Campaign["milestones"][number];
  busy: boolean;
  start: (call: Call) => void;
  creditAtto: string;
  demo: boolean;
}) {
  const [url, setUrl] = React.useState("");
  const [deposit, setDeposit] = React.useState("");
  const depositAtto = parseGen(deposit);
  const credit = creditAtto ? BigInt(creditAtto) : 0n;
  const claimable = phase === "funded" && !!next;
  const trimmed = url.trim();
  const urlWhy = !trimmed ? "" : urlProblem(trimmed, MAX_URL, "the page address") || (under(trimmed, c.updatePrefix) ? "" : `the page is not below ${c.id}'s update prefix ${c.updatePrefix}`);
  const chips = next ? (isMock && c.updatePrefix === MOCK_PREFIX ? UPDATES.map((u) => ({ label: u.file, value: mockUpdate(u.key), tag: `reads ${FINDING_WORD[expectedFinding(u, next.n)]}` })) : pageChips(c.updatePrefix, next.n)) : [];
  const cancellable = c.status === "open" && c.undeliveredBps === BPS && phase !== "failed";
  return (
    <section className="leaf p-4">
      <p className="kicker">Your campaign</p>
      <h3 className="mt-1 text-lg">The creator&apos;s desk</h3>
      {demo && <p className="mt-1 text-sm text-ink-2">This is the demo campaign; its posts below are the demo creator&apos;s own pages.</p>}
      {claimable && next ? (
        <div className="mt-3">
          <label htmlFor="claim-url" className="label">
            Claim milestone {next.n} with this update page
          </label>
          <input id="claim-url" className="field fig text-[14px]" autoComplete="off" spellCheck={false} placeholder={c.updatePrefix + "…"} value={url} onChange={(e) => setUrl(e.target.value)} />
          <Suggest label="Pages below your prefix" chips={chips} onPick={setUrl} isOn={(v) => v === trimmed} />
          {urlWhy && <p className="mt-2 text-sm text-maroon">The contract would refuse it: {urlWhy}.</p>}
          {credit < CLAIM_FEE && <p className="mt-2 text-sm text-maroon">A claim needs 0.01 GEN of claim credit and you hold {gen(credit)}. Add some below first.</p>}
          <WalletGate what="to claim">
            <Btn className="mt-3" disabled={busy || !trimmed || !!urlWhy || credit < CLAIM_FEE} onClick={() => start(calls.claim(c.id, next.n, trimmed))}>
              Claim milestone {next.n}
            </Btn>
          </WalletGate>
          <p className="mt-2 text-xs text-ink-3">
            {next.claimsLeft} of 2 judged claims left, until {clockTime(next.claimUntil)}. A claim not found delivered burns 0.01 GEN of your credit into the backers&apos; pool.
          </p>
        </div>
      ) : (
        <p className="mt-2 text-sm text-ink-2">
          {phase === "pledging"
            ? `Claims open once pledging closes at or above the goal, ${clockTime(c.pledgeBy)}.`
            : phase === "overdue"
              ? "The next milestone can no longer be claimed."
              : "No milestone can be claimed now."}
        </p>
      )}
      <div className="mt-4 border-t border-rule pt-3">
        <label htmlFor="deposit" className="label">
          Claim credit: you hold {gen(credit)}
        </label>
        <input id="deposit" className="field fig" inputMode="decimal" autoComplete="off" placeholder="0.02" value={deposit} onChange={(e) => setDeposit(e.target.value)} />
        <Suggest label="Suggested credit" chips={CREDIT_CHIPS.map((ch) => ({ ...ch, value: genNumber(ch.value) }))} onPick={setDeposit} isOn={(v) => v === deposit.trim()} />
        <WalletGate need={depositAtto ?? 0n} what="to add credit">
          <Btn variant="plain" size="sm" className="mt-3" disabled={busy || !depositAtto} onClick={() => depositAtto && start(calls.deposit(depositAtto))}>
            Add {depositAtto ? gen(depositAtto) : "credit"}
          </Btn>
        </WalletGate>
      </div>
      {cancellable && (
        <div className="mt-4 border-t border-rule pt-3">
          <p className="text-sm text-ink-2">Before the first delivery you may call the campaign off; every backer then takes everything back.</p>
          <WalletGate what="to cancel">
            <Btn variant="maroon" size="sm" className="mt-2" disabled={busy} onClick={() => start(calls.cancel(c.id))}>
              Cancel {c.id}
            </Btn>
          </WalletGate>
        </div>
      )}
    </section>
  );
}

function CreatorPosts({ c, phase, busy, online, offline, onPost }: { c: Campaign; phase: Phase; busy: boolean; online: boolean; offline: string; onPost: (u: Update) => void }) {
  const n = c.nextMilestone;
  const open = phase === "funded" && c.status === "open";
  return (
    <section className="leaf p-4" aria-labelledby="posts-h">
      <p className="kicker">The demo creator</p>
      <h3 id="posts-h" className="mt-1 text-lg">
        What the creator posts
      </h3>
      <p className="mt-1 text-sm text-ink-2">
        Press a post and the demo creator claims that page for milestone {Math.min(n, c.nMilestones)}, with its own key and its own claim credit. The pages are fixed, pinned to one commit; nothing you type goes
        with them.
      </p>
      {!online && <p className="mt-2 text-sm text-maroon">The demo creator is offline: {offline || "no reason given"}.</p>}
      {!open && (
        <p className="mt-2 text-sm text-ink-3">
          {phase === "pledging" ? "Posts can be claimed once pledging closes at or above the goal." : phase === "overdue" ? "The next milestone can no longer be claimed: mark it missed." : "No milestone is open to a claim now."}
        </p>
      )}
      <ul className="mt-3 space-y-2">
        {UPDATES.map((u) => {
          const expect = expectedFinding(u, n);
          const forThis = u.milestone === n;
          return (
            <li key={u.key} className={cx("border border-rule bg-card p-2.5", forThis && open && "border-l-4 border-l-green")}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-semibold">{u.label}</p>
                  <p className="text-xs text-ink-3">
                    <span className="fig">{u.file}</span>, written for milestone {u.milestone}: {u.says}.
                  </p>
                  <p className={cx("mt-0.5 text-xs", expect === "delivered" ? "text-green-deep" : expect === "not_delivered" ? "text-maroon" : "text-sepia")}>
                    Against milestone {n}, the network should reach: {FINDING_WORD[expect]}
                    {u.milestone === n ? ` (${u.why})` : ""}.
                  </p>
                </div>
                <Btn size="sm" variant={forThis ? "note" : "plain"} disabled={!open || busy || !online} onClick={() => onPost(u)}>
                  Post
                </Btn>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

