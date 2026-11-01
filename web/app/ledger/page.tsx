"use client";

// The ledger: the contract's totals, and every campaign, newest first, with where it stands and its
// money: raised, released to its creator, refunded, and still held.

import Link from "next/link";

import { Loading, ReadError } from "@/components/read-state";
import { useAfterTx, useRead } from "@/components/use-read";
import { campaignPath, readCampaignsWindow, readStats } from "@/lib/chain";
import { gen, genFixed } from "@/lib/format";
import { PHASE_WORD } from "@/lib/rules";

export default function Ledger() {
  const stats = useRead(() => readStats(), []);
  const list = useRead(() => readCampaignsWindow(), []);
  useAfterTx(async () => {
    await Promise.all([stats.refresh(), list.refresh()]);
  });
  const s = stats.data;
  const money: [string, string][] = s
    ? [
        ["Pledged, all campaigns", s.pledgedAtto],
        ["Released to creators", s.releasedAtto],
        ["Refunded to backers", s.refundedAtto],
        ["Claim fees burned into refund pools", s.feesBurnedAtto],
        ["Held for campaigns now", s.heldAtto],
        ["Claim credit held", s.creditAtto],
      ]
    : [];
  const counts: [string, number][] = s
    ? [
        ["Campaigns", s.campaigns],
        ["Completed", s.completed],
        ["Missed", s.missed],
        ["Cancelled", s.cancelled],
        ["Pledges", s.pledges],
        ["Refunds taken", s.refunds],
        ["Claims", s.claims],
        ["Delivered", s.delivered],
        ["Not delivered", s.notDelivered],
        ["Unclear", s.unclear],
        ["Repeats", s.repeats],
        ["Refused payments", s.refusedPayments],
      ]
    : [];
  return (
    <div className="space-y-8">
      <div>
        <p className="kicker">The contract&apos;s own totals</p>
        <h1 className="mt-1 text-[32px]">Ledger</h1>
      </div>
      {stats.loading && !s && <Loading />}
      {stats.error && !s && <ReadError error={stats.error} retry={stats.retry} />}
      {s && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="leaf overflow-hidden">
            <table className="book">
              <colgroup>
                <col />
                <col className="w-[7.5rem]" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Money</th>
                  <th scope="col" className="num">
                    GEN
                  </th>
                </tr>
              </thead>
              <tbody>
                {money.map(([k, v]) => (
                  <tr key={k}>
                    <td>{k}</td>
                    <td className="num">{genFixed(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-3 py-2 text-xs text-ink-3">
              The contract&apos;s balance is what it holds for campaigns plus all claim credit. {s.refusedPayments} refused payment{s.refusedPayments === 1 ? " was" : "s were"} sent straight back ({gen(s.returnedAtto)}).
            </p>
          </div>
          <dl className="leaf grid grid-cols-2 gap-px bg-rule p-0 sm:grid-cols-3">
            {counts.map(([k, v]) => (
              <div key={k} className="bg-card p-3">
                <dt className="kicker text-[10.5px]">{k}</dt>
                <dd className="fig mt-1 text-[22px] text-green-deep">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <section aria-labelledby="all-h">
        <h2 id="all-h" className="text-xl">
          Every campaign, newest first
        </h2>
        {list.loading && !list.data && <Loading />}
        {list.error && !list.data && <ReadError error={list.error} retry={list.retry} />}
        {list.data && list.data.rows.length === 0 && <p className="mt-2 text-ink-2">No campaign has been opened on this contract yet.</p>}
        {list.data && list.data.rows.length > 0 && (
          <div className="leaf mt-3 overflow-hidden">
            <table className="book">
              <thead>
                <tr>
                  <th scope="col">Campaign</th>
                  <th scope="col" className="num w-[5.2rem] sm:w-[7rem]">
                    Raised
                  </th>
                  <th scope="col" className="num hidden w-[7rem] sm:table-cell">
                    Released
                  </th>
                  <th scope="col" className="num w-[5.2rem] sm:w-[7rem]">
                    Held
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.rows.map((c) => (
                  <tr key={c.id}>
                    <td className="min-w-0 break-words">
                      <Link href={campaignPath(c.id)} className="link font-semibold">
                        <span className="fig">{c.id}</span> {c.title}
                      </Link>
                      <span className="block text-xs text-ink-3">
                        {PHASE_WORD[c.phase]} · goal {gen(c.goalAtto)} · {c.nBackers} backer{c.nBackers === 1 ? "" : "s"}
                      </span>
                    </td>
                    <td className="num">{genFixed(c.raisedAtto)}</td>
                    <td className="num hidden sm:table-cell">{genFixed(c.releasedAtto)}</td>
                    <td className="num">{genFixed(c.heldAtto)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.data.partial && <p className="px-3 py-2 text-xs text-ink-3">The newest {list.data.rows.length} of {list.data.total} campaigns.</p>}
          </div>
        )}
      </section>
    </div>
  );
}
