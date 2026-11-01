"use client";

// My pledges: every campaign this address backed, with what it pledged, where the campaign stands and
// its refund; the campaigns it opened; and its claim credit, which it may take back whole.

import Link from "next/link";
import * as React from "react";

import { Btn } from "@/components/button";
import { Loading, ReadError } from "@/components/read-state";
import { TxRail } from "@/components/tx-rail";
import { useMe } from "@/components/use-me";
import { useAfterTx, useRead } from "@/components/use-read";
import { useTx } from "@/components/use-tx";
import { WaitPanel } from "@/components/wait-panel";
import { WalletGate } from "@/components/wallet-gate";
import { calls, campaignPath, isMock, readCampaignsOfWindow, readCredit, readPledgesOfAll } from "@/lib/chain";
import { gen } from "@/lib/format";
import { sendingGuide, signGuide } from "@/lib/guide";
import { ENDED, PHASE_WORD } from "@/lib/rules";
import type { Call } from "@/lib/types";
import { cx } from "@/lib/cx";

const label = (c: Call): string => (c.fn === "refund" ? `Taking a refund from ${c.args[0]}` : "Taking back all claim credit");

export default function Mine() {
  const me = useMe();
  const on = !!me.address;
  const pledges = useRead(() => readPledgesOfAll(me.address), [me.address], { enabled: on });
  const opened = useRead(() => readCampaignsOfWindow(me.address), [me.address], { enabled: on });
  const credit = useRead(() => readCredit(me.address), [me.address], { enabled: on });
  const refreshAll = React.useCallback(async () => {
    await Promise.all([pledges.refresh(), opened.refresh(), credit.refresh()]);
  }, [pledges, opened, credit]);
  useAfterTx(refreshAll);
  const tx = useTx();
  const running = !!tx.hash && !tx.final;
  const busy = tx.sending || running;

  if (!on)
    return (
      <div className="leaf mx-auto max-w-xl p-5">
        <h1 className="text-[28px]">My pledges</h1>
        <p className="mt-2 text-ink-2">Your pledges, refunds, campaigns and claim credit are read by your address.</p>
        <div className="mt-4">
          <WalletGate what="to see your pledges">{null}</WalletGate>
        </div>
      </div>
    );

  const guide =
    tx.sending && tx.call
      ? signGuide({ fn: tx.call.fn, label: label(tx.call), mock: isMock })
      : running && tx.call && tx.call.fn !== "claim"
        ? sendingGuide({ fn: tx.call.fn, target: String(tx.call.args[0] ?? ""), mock: isMock })
        : null;
  const creditAtto = credit.data?.creditAtto ?? "0";

  return (
    <div className="space-y-8">
      <div>
        <p className="kicker">Read by your address</p>
        <h1 className="mt-1 text-[32px]">My pledges</h1>
      </div>
      {guide && <WaitPanel guide={guide} />}
      {tx.error && (
        <p role="alert" className="leaf-plain border-l-4 border-l-maroon p-3 text-sm">
          {tx.error}
        </p>
      )}
      {tx.hash && tx.call && <TxRail hash={tx.hash} label={label(tx.call)} onDone={tx.onDone} />}

      <section aria-labelledby="backed-h">
        <h2 id="backed-h" className="text-xl">
          Campaigns I backed
        </h2>
        {pledges.loading && !pledges.data && <Loading />}
        {pledges.error && !pledges.data && <ReadError error={pledges.error} retry={pledges.retry} />}
        {pledges.data && pledges.data.rows.length === 0 && <p className="mt-2 text-ink-2">No pledge from this address yet. The demo campaign is a good first one.</p>}
        {pledges.data && pledges.data.rows.length > 0 && (
          <div className="leaf mt-3 overflow-hidden">
            <table className="book">
              <colgroup>
                <col />
                <col className="w-[4.6rem] sm:w-[7rem]" />
                <col className="w-[7.6rem] sm:w-[11rem]" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Campaign</th>
                  <th scope="col" className="num">
                    Pledged
                  </th>
                  <th scope="col" className="num">
                    Refund
                  </th>
                </tr>
              </thead>
              <tbody>
                {pledges.data.rows.map((b) => {
                  const due = BigInt(b.refundDueAtto);
                  return (
                    <tr key={b.campaign}>
                      <td className="min-w-0 break-words">
                        <Link href={campaignPath(b.campaign)} className="link font-semibold">
                          <span className="fig">{b.campaign}</span> {b.title}
                        </Link>
                        <span className="block text-xs text-ink-3">{PHASE_WORD[b.phase]}</span>
                      </td>
                      <td className="num">{gen(b.amountAtto)}</td>
                      <td className="num">
                        {b.refunded ? (
                          <span className="text-maroon">{gen(b.refundAtto)} back</span>
                        ) : due > 0n ? (
                          <Btn variant="maroon" size="sm" disabled={busy} onClick={() => void tx.start(calls.refund(b.campaign))}>
                            Take {gen(due)}
                          </Btn>
                        ) : (
                          <span className={cx("text-xs", ENDED.includes(b.phase) ? "text-ink-3" : "text-ink-2")}>{ENDED.includes(b.phase) ? "nothing to refund" : "held"}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="opened-h">
        <h2 id="opened-h" className="text-xl">
          Campaigns I opened
        </h2>
        {opened.loading && !opened.data && <Loading lines={2} />}
        {opened.error && !opened.data && <ReadError error={opened.error} retry={opened.retry} />}
        {opened.data && opened.data.rows.length === 0 && (
          <p className="mt-2 text-ink-2">
            None yet.{" "}
            <Link href="/new" className="link">
              Open a campaign
            </Link>
            .
          </p>
        )}
        {opened.data && opened.data.rows.length > 0 && (
          <ul className="mt-3 space-y-2">
            {opened.data.rows.map((c) => (
              <li key={c.id} className="leaf-plain flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-3">
                <Link href={campaignPath(c.id)} className="link font-semibold">
                  <span className="fig">{c.id}</span> {c.title}
                </Link>
                <span className="fig text-sm text-ink-2">
                  {PHASE_WORD[c.phase]} · raised {gen(c.raisedAtto)} of {gen(c.goalAtto)} · released {gen(c.releasedAtto)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="credit-h" className="leaf max-w-xl p-4">
        <h2 id="credit-h" className="text-xl">
          My claim credit
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          A creator pays each claim not found delivered with 0.01 GEN of its own credit. Whatever is left is yours to take back whole, at any time.
        </p>
        <p className="fig mt-3 text-[26px] text-green-deep">{gen(creditAtto)}</p>
        {BigInt(creditAtto) > 0n && (
          <WalletGate what="to take your credit back">
            <Btn variant="plain" className="mt-3" disabled={busy} onClick={() => void tx.start(calls.withdraw())}>
              Take back {gen(creditAtto)}
            </Btn>
          </WalletGate>
        )}
      </section>
    </div>
  );
}
