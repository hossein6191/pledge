# Decisions

Why each rule in `contracts/pledge.py` is the way it is.

## 1. The creator's own update is the evidence

A milestone is judged on a page below the prefix the creator gave when it
opened the campaign, so the words judged are the creator's own. The backers
cannot point at a hostile review, and the creator cannot point at somebody
else's page. The address never reaches the model; only what the page reads
does. A page that claims a delivery that never happened is the creator's own
public statement, and the claim that pointed at it is stored with the page's
fingerprint for good.

## 2. Two framings, both orders, one block, one definition

DELIVERED and NOT_YET are mirrors: a model that says yes to everything, or no
to everything, lands on `unclear`. Each is asked with the milestone first and
with the page first, inside the same consensus block, so a model that leans
on the order of its input disagrees with itself and the disagreement is the
stored value, not something a tolerance hides. "Delivered" is defined once,
before the question, so each question asks one thing. The stored value is a
word from a closed set and a fingerprint, compared by exact equality.

## 3. The page is fetched once, cut, capped and fingerprinted

The body judged is the body of the answer whose status was read, so a rate
limit or an error page met by a second request can never be judged as an
update. Every cut (bytes, then characters before the tags are split out, then
characters before the spacing is split, then the 6,000 judged) is a named
constant, so the work never grows with a page somebody chose. The fingerprint
makes the page part of the agreed value: validators that read different pages
do not agree.

## 4. A failure is never a finding

A failed fetch, a non-2xx answer, a page that reads as nothing or a failed
model call raises inside the leader closure. A validator never agrees with a
leader that raised, so nothing is stored and no fee is taken, and the claim
may simply be made again.

## 5. Two claims a milestone, and a repeat is not a second roll

A claim not found delivered costs the creator 0.01 GEN, burned into the
backers' refund pool, so asking is never free. A milestone takes at most two
judged claims: one, and one more after a reading that did not find it
delivered, so a creator whose first update was early or vague can point at a
later one. A second claim whose agreed fingerprint is the first claim's is a
repeat, and the first finding stands: re-asking about the same text, under any
address, cannot turn an `unclear` into a `delivered`. A page edited since has
another fingerprint and is read afresh.

## 6. The money is already there, and every payout is O(1)

Pledges are held from the start; a delivered milestone pays its share in the
same transaction as the finding. A share is `raised * share_bps // 10000` and
the last milestone takes what is left, so the shares add up to the whole raise
to the atto. Refunds are pulled, one backer per call: `pledge *
undelivered_bps // 10000 + pledge * fee_pool // raised`. Both terms are floors,
so the formulas of all backers add up to no more than the pool (`raised -
released + fee_pool`); the last backer to take its refund takes whatever is
left, rounding dust included, and the campaign's books close exactly. Nothing
loops over backers, and no number of backers can make a call too expensive.

The burned fees go to the backers because the backers are the ones the
failed claim was asked against: a claim that did not deliver costs the
creator, and that cost is the backers' compensation for the wait, shared in
proportion to what each put in. The same rule covers every ending: a failed
or cancelled campaign has `undelivered_bps` 10,000, a completed one 0.

## 7. Every party has a way out

- A backer of a campaign that fails its goal takes everything back.
- A backer whose creator goes quiet waits only until the next milestone's due
  + grace; then anyone may call `miss`. A milestone whose two claims are used
  without a delivery can never be delivered, so `miss` is open at once rather
  than holding the backers' money until a due that may be months away. (This
  was the self-audit's fix: the first version waited for the due.)
- A creator whose update was not found delivered points at another update
  once; a creator who cannot deliver at all may cancel before its first
  delivery and hand everything back.
- A refused pledge or deposit is returned in the same transaction.
- Claim credit can always be withdrawn.
- Refunds never expire and nothing unclaimed goes to anyone else: a backer's
  share waits for that backer.

## 8. The windows are the creator's numbers

The creator chooses the deadline, the dues and the grace when it opens the
campaign, and the backers see them before they pledge. The minimums (ten
minutes of pledging, ten minutes of grace) exist so that the whole story can
be shown on chain in one sitting; a real campaign would give days. A claim is
measured by its own transaction's time, so a round that takes minutes to
settle is not charged against the creator.

## What is verified, and what is not

Verified offline (`tests/test_pure.py`): every refusal and that it writes
nothing; that every refusal of a claim comes before the fetch; every finding
and its money; unclear and the re-claim; the repeat; a page edited in place;
the orders disagreeing; a fetch failure, an error status and a model failure
leaving no state; the pro-rata refunds exact to the atto with the dust on the
last backer; the conservation of every atto after every step of sixteen seeded
random journeys; and static rules over the parsed source (bounded loops,
sender checks, payables that never raise or ask, nondeterminism only inside
the leader closure, fencing, scalar storage). `tools/mutate.py` removes each
defence in turn and records the test that caught it in `tests/MUTATIONS.md`.

Not verified offline: how a real model reads the five demo pages. The
scripted model in the tests answers the way an honest reader would; the
on-chain smoke (`tests/on_chain/smoke.mjs`) is where real validators read
m1-progress, m1-done and m2-wrong. Its result is recorded in the README once
it has run.
