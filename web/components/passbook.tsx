// The passbook: one ruled line per pledge, burned fee, release and refund, with its date, its entry, the
// amount in or out of the contract and the balance the contract holds for the campaign after it.

import { bookDate, genFixed } from "@/lib/format";
import type { Line } from "@/lib/passbook";
import { cx } from "@/lib/cx";

export function Passbook({ lines, heldAtto, caption, empty, highlight }: { lines: Line[]; heldAtto: string; caption: string; empty?: string; highlight?: string }) {
  return (
    <div className="leaf overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 pt-3 pb-1">
        <h3 className="text-lg">{caption}</h3>
        <p className="kicker">GEN · in and out of the contract</p>
      </div>
      <table className="book text-[13px] sm:text-[14px]">
        <colgroup>
          <col className="w-[3.7rem] sm:w-[5.5rem]" />
          <col />
          <col className="w-[4.7rem] sm:w-[6.5rem]" />
          <col className="w-[4.7rem] sm:w-[6.5rem]" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Entry</th>
            <th scope="col" className="num">
              In / out
            </th>
            <th scope="col" className="num">
              Balance
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.length === 0 && (
            <tr>
              <td colSpan={4} className="text-ink-3">
                {empty ?? "No entries yet."}
              </td>
            </tr>
          )}
          {lines.map((l) => {
            const d = bookDate(l.at);
            return (
              <tr key={l.key} className={cx(highlight && l.who === highlight && "bg-green-pale")}>
                <td className="fig text-[12px] leading-tight text-ink-2">
                  {d.day}
                  <br />
                  {d.time}
                </td>
                <td className="min-w-0 break-words">
                  <span className={cx(l.kind === "refund" && "text-maroon", l.kind === "release" && "text-green-deep")}>{l.entry}</span>
                  <span className="block text-[11.5px] text-ink-3">{l.detail}</span>
                </td>
                <td className={cx("num", l.amount < 0n ? (l.kind === "refund" ? "text-maroon" : "text-ink") : "text-green-deep")}>
                  {l.amount < 0n ? genFixed(l.amount) : "+" + genFixed(l.amount)}
                </td>
                <td className="num">{genFixed(l.balance)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3}>Balance held by the contract</td>
            <td className="num">{genFixed(heldAtto)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
