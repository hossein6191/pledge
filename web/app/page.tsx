import { BtnLink } from "@/components/button";
import { Guilloche } from "@/components/guilloche";
import { Passbook } from "@/components/passbook";
import { TrancheStrip } from "@/components/tranche-strip";
import { SITE_LINE } from "@/lib/config";
import type { Line } from "@/lib/passbook";

// The README's worked example: a 1 GEN raise, milestone 1 (40%) delivered, two claims not found
// delivered, milestone 2 missed. Backer A pledged 0.6 and takes back 0.6 × 60% + 0.6 × 0.02 = 0.372;
// backer B, the last, takes what is left, 0.248. The dates are illustrative.
const T = 1793000000;
const G = 10n ** 15n; // a thousandth of a GEN
const EXAMPLE: Line[] = (
  [
    [T, "pledge", "Pledged by backer A", "two pledges added up", 600n],
    [T + 300, "pledge", "Pledged by backer B", "one pledge", 400n],
    [T + 1400, "fee", "Claim fee burned: milestone 1 read as not delivered", "the progress post: 70 percent written", 10n],
    [T + 1700, "release", "Milestone 1 delivered: released to the creator", "the finished manuscript, in the claim's own transaction", -400n],
    [T + 2600, "fee", "Claim fee burned: milestone 2 read as not delivered", "the tote-bag post", 10n],
    [T + 3900, "refund", "Refund to backer A", "0.6 × 60% undelivered + 0.6 × 0.02 of fees", -372n],
    [T + 4200, "refund", "Refund to backer B", "the last backer takes what is left", -248n],
  ] as [number, Line["kind"], string, string, bigint][]
).reduce<Line[]>((out, [at, kind, entry, detail, thousandths], i) => {
  const before = out.length ? out[out.length - 1].balance : 0n;
  out.push({ key: "x" + i, at, kind, entry, detail, amount: thousandths * G, balance: before + thousandths * G, who: "" });
  return out;
}, []);

const STEPS = [
  ["A creator opens a campaign", "One to four milestones, each a promise in words, a share of the raise and a due date; a goal, a pledging deadline and a grace. All of it is fixed for good."],
  ["Backers pledge", "Before the deadline, 0.01 to 100 GEN at a time. The money waits in the contract, not with the creator. Below the goal at the deadline, every pledge comes back whole."],
  ["The network reads the creator's own update", "For each milestone the creator points at a page of its own updates site. Every validator fetches it, reads it against the promise in both orders, and they must agree on one finding."],
  ["The money follows the finding", "Delivered: that milestone's share goes to the creator in the same transaction. Missed: anyone ends the campaign and every backer takes back the undelivered share, plus the claim fees the creator burned."],
];

const MONEY: [string, string][] = [
  ["A pledge", "Your GEN goes into the contract. A refused pledge comes straight back in the same transaction."],
  ["Delivered", "The milestone's share of the raise goes to the creator, in the claim's own transaction."],
  ["Not delivered, or unclear", "Nothing is released; 0.01 GEN of the creator's claim credit is burned into the backers' refund pool."],
  ["Missed, failed or cancelled", "Every backer takes back its pledge times the undelivered share, plus its share of the burned fees. Refunds never expire."],
];

export default function Home() {
  return (
    <div className="space-y-14">
      <section className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
        <div>
          <p className="kicker">A backers&apos; passbook on GenLayer</p>
          <h1 className="mt-2 text-[38px] leading-[1.05] sm:text-[52px]">Back the promise. Pay for each delivery.</h1>
          <p className="mt-4 max-w-[38rem] text-[17px] text-ink-2">{SITE_LINE}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <BtnLink href="/campaign">Try the demo campaign</BtnLink>
            <BtnLink href="/new" variant="plain">
              Open a campaign
            </BtnLink>
          </div>
          <p className="mt-3 text-sm text-ink-3">One wallet is enough: the demo creator posts its updates when you press its buttons.</p>
        </div>
        <div className="leaf relative overflow-hidden p-4">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-10">
            <Guilloche id="hero-band" opacity={0.22} />
          </div>
          <p className="kicker relative">One raise, three tranches</p>
          <TrancheStrip
            className="relative mt-3"
            tranches={[
              { n: 1, shareBps: 4000, state: "delivered" },
              { n: 2, shareBps: 4000, state: "missed" },
              { n: 3, shareBps: 2000, state: "missed" },
            ]}
          />
          <p className="mt-3 text-sm text-ink-2">
            The manuscript was finished and its 40% was paid. The print run never was: once its window closed, the 60% still held went back to the backers.
          </p>
        </div>
      </section>

      <section aria-labelledby="minute-h">
        <h2 id="minute-h" className="text-[28px]">
          The promise in one minute
        </h2>
        <ol className="mt-4 border-t-[3px] border-double border-green">
          {STEPS.map(([head, body], i) => (
            <li key={head} className="grid grid-cols-[2.2rem_minmax(0,1fr)] gap-x-3 border-b border-rule py-3 sm:grid-cols-[2.6rem_14rem_minmax(0,1fr)]">
              <span className="fig text-[22px] text-green">{i + 1}</span>
              <h3 className="text-[19px]">{head}</h3>
              <p className="col-start-2 text-ink-2 sm:col-start-3">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="money-h" className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)]">
        <div>
          <h2 id="money-h" className="text-[28px]">
            How the money moves
          </h2>
          <p className="mt-2 text-ink-2">
            The contract always holds every raise less what was released and refunded, plus the burned fees, plus all claim credit. Every refund is worked out from a counter and the
            backer&apos;s own row; the last backer takes the rounding dust, so the books close to the atto.
          </p>
          <dl className="mt-4 divide-y divide-rule border-y border-rule">
            {MONEY.map(([k, v]) => (
              <div key={k} className="py-2.5">
                <dt className="font-semibold">{k}</dt>
                <dd className="text-[15px] text-ink-2">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <Passbook lines={EXAMPLE} heldAtto="0" caption="A worked example: 1 GEN raised" />
      </section>

      <section aria-labelledby="start-h">
        <h2 id="start-h" className="text-[28px]">
          Start
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {[
            ["Back the demo campaign", "Pledge to the Lantern Bay field guide, then press the creator's posts and watch each one read, paid or kept for you.", "/campaign", "The demo campaign"],
            ["Open your own", "Write up to four milestones with chips for every field, and point at the updates folder of your own site.", "/new", "Open a campaign"],
            ["Read the rules", "The four questions word for word, why this needs GenLayer, the money table and the contract's own rules(), read live.", "/how", "How it works"],
          ].map(([h, p, href, label]) => (
            <div key={href} className="leaf flex flex-col p-4">
              <h3 className="text-[20px]">{h}</h3>
              <p className="mt-1 flex-1 text-[15px] text-ink-2">{p}</p>
              <BtnLink href={href} variant="plain" size="sm" className="mt-4 self-start">
                {label}
              </BtnLink>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
