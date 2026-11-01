"use client";

// How it works: the four questions word for word, how they combine, why this is a GenLayer job, where
// the money goes, who may do what, the limits stated plainly, and the contract's own rules() read live.

import { Loading, ReadError } from "@/components/read-state";
import { useRead } from "@/components/use-read";
import { readRules } from "@/lib/chain";
import { COMBINE, DEFINITION, QUESTION_DELIVERED, QUESTION_NOT_YET, READING } from "@/lib/rules";

const ASKINGS: [string, string, string][] = [
  ["1", "MILESTONE then PAGE", QUESTION_DELIVERED],
  ["2", "PAGE then MILESTONE", QUESTION_DELIVERED],
  ["3", "MILESTONE then PAGE", QUESTION_NOT_YET],
  ["4", "PAGE then MILESTONE", QUESTION_NOT_YET],
];

const MONEY: [string, string][] = [
  ["pledge", "the backer's GEN into the contract; a refused pledge goes straight back"],
  ["deposit / withdraw", "the sender's own claim credit, in and out"],
  ["claim, delivered", "the milestone's share, raised × share_bps ÷ 10,000, to the creator in the same transaction; the fee stays in its credit. The last milestone takes what is left of the raise"],
  ["claim, not_delivered or unclear", "nothing released; 0.01 GEN of the creator's credit burned into the campaign's refund pool"],
  ["claim that could not read the page", "nothing: no fee, nothing stored"],
  ["a failed goal", "nothing moves; every backer may take its whole pledge back"],
  ["cancel", "nothing moves; every backer may take everything back, burned fees included"],
  ["miss", "nothing moves; every backer may take back the undelivered share"],
  ["refund", "pledge × undelivered_bps ÷ 10,000 + pledge × fee_pool ÷ raised, once; the last backer takes everything left, rounding dust included"],
];

const WHO: [string, string][] = [
  ["open_campaign", "anyone; the sender is the creator; milestones, goal, deadline and grace are fixed for good"],
  ["pledge", "anyone but the creator, 0.01 to 100 GEN at a time, before the deadline"],
  ["claim", "the creator, with 0.01 GEN of credit: the next milestone of a funded campaign, a page below its prefix, until due + grace, two judged claims a milestone"],
  ["miss", "anyone, once the next milestone's due + grace has passed or its two claims are used"],
  ["cancel", "the creator, while open and before the first delivery"],
  ["refund", "each backer once, after a failed goal, a cancel, a miss or completion"],
  ["deposit / withdraw", "anyone, its own claim credit"],
];

const LIMITS = [
  "The creator controls its own update page: the network reads what the creator says was delivered, not the thing itself. A false page is the creator's own signed public lie, with its fingerprint on chain for good.",
  "Only pages below the creator's prefix are read, and only a 2xx answer is an update. A redirect, a rate limit or an error stores nothing and takes no fee.",
  "Text is read; images are not. A photo of a finished print run proves nothing here.",
  "A page must read the same for every validator at that moment. Pages pinned to a commit cannot change once read; a page behind a login will not settle.",
  "The first 6,000 characters of the page's text are judged: an update should say what was delivered near the top.",
  "Two judged claims a milestone. The same text claimed again is a repeat: the first finding stands, and the fee is burned all the same.",
  "Refunds never expire, and nothing moves on its own: somebody has to send miss and refund.",
  "Texts are printable ASCII on one line: titles 3 to 80 characters, milestones 20 to 200.",
];

export default function How() {
  const rules = useRead(() => readRules(), []);
  return (
    <div className="space-y-12">
      <div>
        <p className="kicker">How it works</p>
        <h1 className="mt-1 text-[34px]">The rules, in the contract&apos;s own words</h1>
        <p className="mt-2 max-w-[46rem] text-ink-2">
          A claim is one consensus round. Every validator fetches the creator&apos;s page itself, once; removes the tags; collapses the spacing; keeps the first 6,000 characters; fingerprints
          them with sha256; and asks its model four questions over two fenced blocks, the MILESTONE (the campaign&apos;s title and the promise) and the PAGE.
        </p>
      </div>

      <section aria-labelledby="q-h">
        <h2 id="q-h" className="text-[26px]">
          The questions, word for word
        </h2>
        <p className="mt-3 border-l-4 border-l-green-mid pl-3 text-ink">
          <span className="kicker block">The one definition</span>
          {DEFINITION}
        </p>
        <ol className="mt-4 border-t-[3px] border-double border-green">
          {ASKINGS.map(([n, order, q]) => (
            <li key={n} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 border-b border-rule py-3">
              <span className="fig text-[20px] text-green">{n}</span>
              <div>
                <p className="kicker">{n === "1" || n === "2" ? "Delivered" : "Not yet"} · blocks {order}</p>
                <p className="mt-1">{q}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm text-ink-2">
          <span className="kicker mr-1">Reading</span>
          {READING}
        </p>
        <div className="leaf mt-5 overflow-hidden">
          <table className="book">
            <colgroup>
              <col className="w-[8.5rem] sm:w-[11rem]" />
              <col />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Finding</th>
                <th scope="col">When</th>
              </tr>
            </thead>
            <tbody>
              {(Object.entries(COMBINE) as [string, string][]).map(([k, v]) => (
                <tr key={k}>
                  <td className="fig">{k}</td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-3 py-2 text-sm text-ink-2">
            The stored value is the finding with the page&apos;s 16-character fingerprint, compared by exact equality. A validator whose page read differently, or whose model leaned one way in
            one order and the other way in the other, disagrees; a model that says yes to everything lands on unclear.
          </p>
        </div>
      </section>

      <section aria-labelledby="why-h" className="grid gap-6 lg:grid-cols-2">
        <div>
          <h2 id="why-h" className="text-[26px]">
            Why GenLayer
          </h2>
          <p className="mt-3 text-ink-2">
            &ldquo;The manuscript is 70 percent written&rdquo; and &ldquo;the manuscript is finished: all 120 species entries are written&rdquo; are both updates from the same creator on the same
            site, and only one is the milestone the backers paid for. A deterministic contract cannot tell them apart, and cannot fetch the page at all. An oracle run by either side would be one
            side reading it for both; a platform moderator is paid out of the same raise.
          </p>
          <p className="mt-3 text-ink-2">
            Here every validator fetches the page independently, reads it with its own model in both orders, and the share is released, or kept for the backers, on the value they agreed on,
            from money the contract already holds. The creator does not get to say a milestone is done, and the backers do not get to say it is not.
          </p>
        </div>
        <div>
          <h2 className="text-[26px]">Who may do what</h2>
          <dl className="mt-3 divide-y divide-rule border-y border-rule text-[15px]">
            {WHO.map(([k, v]) => (
              <div key={k} className="grid gap-x-3 py-2 sm:grid-cols-[9rem_minmax(0,1fr)]">
                <dt className="fig text-green-deep">{k}</dt>
                <dd className="text-ink-2">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section aria-labelledby="money-h">
        <h2 id="money-h" className="text-[26px]">
          Where the money goes
        </h2>
        <div className="leaf mt-3 overflow-hidden">
          <table className="book">
            <colgroup>
              <col className="w-[8.5rem] sm:w-[16rem]" />
              <col />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Moment</th>
                <th scope="col">What moves</th>
              </tr>
            </thead>
            <tbody>
              {MONEY.map(([k, v]) => (
                <tr key={k}>
                  <td className="fig break-words text-[13px]">{k}</td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-3 py-2 text-sm text-ink-2">
            The contract always holds exactly every raise less what was released and refunded, plus the burned fees, plus all claim credit. Every payout is worked out from a counter and the
            backer&apos;s own row, never a loop over backers.
          </p>
        </div>
      </section>

      <section aria-labelledby="limits-h">
        <h2 id="limits-h" className="text-[26px]">
          The limits, stated plainly
        </h2>
        <ul className="mt-3 divide-y divide-rule border-y border-rule">
          {LIMITS.map((l) => (
            <li key={l} className="py-2 text-[15px] text-ink-2">
              {l}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="rules-h">
        <h2 id="rules-h" className="text-[26px]">
          rules(), read live
        </h2>
        <p className="mt-2 text-sm text-ink-2">This is the contract&apos;s own rules() view, read just now: the questions, the combine table, the money and the limits as the contract states them.</p>
        <div className="mt-3">
          {rules.loading && !rules.data && <Loading />}
          {rules.error && !rules.data && <ReadError error={rules.error} retry={rules.retry} />}
          {rules.data && <RulesTree value={rules.data} />}
        </div>
      </section>
    </div>
  );
}

function RulesTree({ value }: { value: unknown }) {
  if (value && typeof value === "object" && !Array.isArray(value))
    return (
      <dl className="leaf-plain divide-y divide-rule">
        {Object.entries(value as Record<string, unknown>).map(([k, v]) => (
          <div key={k} className="grid gap-x-3 px-3 py-2 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <dt className="fig text-[13px] text-green-deep">{k}</dt>
            <dd className="min-w-0">
              <RulesValue value={v} />
            </dd>
          </div>
        ))}
      </dl>
    );
  return <RulesValue value={value} />;
}

function RulesValue({ value }: { value: unknown }) {
  if (Array.isArray(value)) {
    if (value.length === 2 && value.every((v) => typeof v === "number" || /^\d+$/.test(String(v)))) return <span className="fig text-[13px]">{value.map(String).join(" to ")}</span>;
    return (
      <ul className="space-y-1">
        {value.map((v, i) => (
          <li key={i} className="text-[14px] break-words">
            {String(v)}
          </li>
        ))}
      </ul>
    );
  }
  if (value && typeof value === "object") return <RulesTree value={value} />;
  return <span className="text-[14px] break-words text-ink-2">{String(value)}</span>;
}
