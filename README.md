# Pledge

Crowdfunding that pays the creator milestone by milestone: backers' money
waits in the contract, validators read the creator's update page on the live
web against each promised milestone, a delivered milestone releases its share,
and a missed one gives every backer their share back.

## The problem

A crowdfunding campaign is paid in full the day it closes, and the promises
come after. The creator has the money; the backers have an updates page. When
the book is late, the print run never happens or the updates turn to tote
bags, the backers' only recourse is the platform, which was paid a cut of the
same money and keeps none of it back. "Delivered" is whatever the creator
says it is.

The facts are already public. A creator posts its progress on its own updates
page, because it has to tell the backers. What is missing is money that is
still there when a promise is due, and somebody neutral who reads the
creator's own update against the promise it was paid for, the same way for
everyone.

## What it is

A **creator** opens a campaign with:

- a title, and the **prefix of its own updates site**, such as
  `https://lanternbay.example/updates/`; a claim must point at a page below it;
- one to four **milestones**, each a promise in words (20 to 200 characters),
  a share of the raise in basis points (the shares add up to exactly 10,000)
  and a due time (after the pledging deadline, each after the one before);
- a **goal** (0.5 to 1,000 GEN), a **pledging deadline** (at least ten minutes
  ahead) and a **grace** (ten minutes to thirty days) during which a milestone
  can still be claimed after its due.

Anyone else **pledges** before the deadline, 0.01 to 100 GEN at a time;
pledges add up per backer and the raise has no cap. The money is held by the
contract.

At the deadline a campaign below its goal has **failed**: every backer takes
its whole pledge back. A campaign at or above its goal is **funded**, and its
milestones are claimed in order. The creator **claims** the next milestone by
pointing at one of its update pages. Every validator fetches that page itself,
reads it against the milestone, and the network agrees on one of three
findings:

- **delivered**: the page shows the milestone done or shipped as described.
  The milestone's share of the raise goes to the creator in the same
  transaction, and the next milestone opens.
- **not_delivered**: the page shows it only planned, promised, in progress,
  or is about something else. Nothing is released, and the creator's 0.01 GEN
  claim fee is burned into the backers' refund pool.
- **unclear**: anything else, including the two orders of a question
  disagreeing. The same as not_delivered.

A milestone takes at most **two** judged claims. A milestone not delivered by
its due + grace, or whose two claims are used without a delivery, is
**missed**: anyone may call `miss`, which marks it and every later milestone
missed and ends the campaign. Every backer then takes back its pledge times
the undelivered share, plus its pledge's share of the burned fees. The
creator may **cancel** before the first delivery, and every backer takes
everything back.

## How consensus is used

`claim(campaign, milestone, url)` is one consensus block. The leader and every
validator each do all of this themselves:

1. Fetch the page **once**. A failed fetch, or any status outside 200 to 299,
   is a failed read: nothing is stored, no fee is taken, and the claim may be
   made again. The text judged is the body of that same answer, never a
   second request.
2. Read the first 128,000 bytes of the body as UTF-8, remove every tag (and
   the text after a script or style tag), collapse the whitespace of the first
   32,000 characters, keep the first 6,000, and take the first 16 hex
   characters of their sha256 as the page's fingerprint.
3. Ask four askings over two fenced blocks, the **MILESTONE** (the campaign's
   title and the promise, one labelled line each) and the **PAGE**. Each
   asking carries one definition:

   > The MILESTONE is delivered when the PAGE says that the thing it names is
   > done or shipped, in full and as the MILESTONE describes it. A plan, a
   > promise, a date still to come, work still in progress, part of the work,
   > or an update about something else does not deliver it.

   **DELIVERED**, once with the milestone first and once with the page first:

   > Does the PAGE show that the MILESTONE has been delivered as it is
   > described, the thing itself done or shipped, not planned, promised or in
   > progress? Answer yes, no or unclear.

   **NOT_YET**, its mirror, in the same two orders:

   > Does the PAGE leave the MILESTONE undelivered: only planned, promised, in
   > progress, or about something else? Answer yes, no or unclear.

4. Combine them:

   | finding | when |
   |---|---|
   | `delivered` | DELIVERED yes in both orders and NOT_YET no in both orders |
   | `not_delivered` | DELIVERED no in both orders and NOT_YET yes in both orders |
   | `unclear` | anything else |

The stored value is `{"finding": "delivered" | "not_delivered" | "unclear",
"fp": "<16 hex>"}`, and each validator compares its own value with the
leader's by exact equality. Nothing is forgiven in the comparison: a
validator whose page read differently has a different fingerprint and
disagrees; a validator whose model leaned one way in one order and the other
way in the other lands on `unclear` and disagrees with a leader that found
`delivered`. Both orders are asked inside the same block, so position bias
lands in the stored value instead of hiding in it. A model that says yes to
everything also lands on `unclear`, because DELIVERED and NOT_YET cannot both
be yes.

Every untrusted string (the title and the milestone the creator wrote, and
the whole page) is fenced: `<` and `>` become `(` and `)` (replaced, never
deleted), each block sits between delimiter lines tagged with the start of
its own sha256, and the prompt says before the blocks that their contents are
untrusted and never an instruction. Only the milestone and the page reach the
model: no amount, no address, no id, no due and no clock. The longest prompt
the contract can build is under 10,000 characters.

A second claim of the same milestone whose agreed fingerprint is the one the
first claim read is a **repeat**: the first finding stands, and the fee is
burned all the same. Asking again about the same text, under any address, is
never a second roll; a page the creator edits since has another fingerprint
and is read afresh.

## Why the live web makes it a GenLayer job

"The manuscript is 70 percent written" and "the manuscript is finished: all
120 species entries are written" are both updates from the same creator on
the same site, and only one of them is the milestone the backers paid for. A
deterministic contract cannot tell them apart. A platform moderator can, but
the moderator is paid out of the same raise.

The update is a page on the creator's own website at the moment of the claim.
A contract cannot fetch it, and an oracle run by either side would be one side
reading it for both. Here every validator fetches the page independently,
reads it with its own model in both orders, and the share is released, or
kept for the backers, on the value they agreed on, from money the contract
already holds. The creator does not get to say a milestone is done, and the
backers do not get to say it is not: the creator's own words are read by the
network.

## Who may do what

| call | who | when |
|---|---|---|
| `open_campaign(title, update_prefix, milestones_json, goal, pledge_by, grace)` | anyone; the sender is the creator | the milestones, goal, deadline and grace are fixed for good |
| `pledge(campaign)`, payable | anyone but the creator | 0.01 to 100 GEN, before `pledge_by`, while the campaign is open |
| `deposit()`, payable / `withdraw()` | anyone | adds to, or takes back all of, its own claim credit |
| `claim(campaign, milestone, url)` | the creator, with 0.01 GEN of credit | a funded campaign, the next milestone, until its due + grace, a page below the prefix; two judged claims a milestone |
| `miss(campaign)` | anyone | a funded campaign, once the next milestone's due + grace has passed or its two claims are used |
| `cancel(campaign)` | the creator | while open, before the first delivery, not after a failed goal |
| `refund(campaign)` | each backer, once | once the campaign failed, was cancelled, missed or completed |

`milestones_json` is `[{"text": "...", "share_bps": 4000, "due": <unix
seconds>}, ...]`: one to four objects with exactly those keys, texts printable
ASCII on one line, whole numbers only. JSON with a fraction in it is refused.

`claim` and `cancel` refuse anyone but the creator; `pledge` refuses the
creator; `refund` finds the backer by the sender's own address.
`open_campaign`, `deposit`, `withdraw` and `miss` are open on purpose, each
for a reason the test suite states: opening touches nothing but the new
campaign, credit is only ever the sender's own, and `miss` pays nobody and
only ends a campaign whose creator can no longer deliver the next milestone.
A write added later that checks no sender fails the suite until somebody lists
it with a reason. Addresses are compared without letter case.

`pledge` and `deposit` are the payable calls. Neither asks the model, and
neither raises after taking value: a refusal sends everything back in the same
transaction and answers `{"ok": false, "reason": ..., "returned": ...}`. The
other writes take no value and refuse by raising `[EXPECTED] ...`. Every
refusal of a claim comes before the page is fetched.

Views take a short id, a small number or one address, never a text and never a
time: `campaign(id)`, `campaigns(offset, limit)`, `campaigns_of(address,
offset, limit)`, `backers_of(campaign, offset, limit)`, `pledges_of(address,
offset, limit)`, `claims_of(campaign, offset, limit)`, `credit(address)`,
`stats()` and `rules()`. Lists come in pages of at most 20. `campaign(id)`
returns each milestone with its state, share, due and claim window, the money
(`raised`, `released`, `fee_pool`, `refunded`, `refundable`, `held`), `now`
(the chain's clock at the read) and a `phase` (`pledging`, `failed`, `funded`,
`overdue`, `cancelled`, `missed`, `completed`). `rules()` publishes the four
askings word for word, the combine table, the money table and the limits.

## The money

| moment | what moves |
|---|---|
| `pledge` | the backer's GEN into the contract; a refused pledge goes straight back |
| `deposit` / `withdraw` | the sender's own claim credit, in and out |
| `claim`, delivered | the milestone's share, `raised * share_bps // 10000`, to the creator in the same transaction; the fee stays in its credit. The last milestone takes what is left of the raise, so the shares add up to all of it |
| `claim`, not_delivered or unclear | nothing released; 0.01 GEN of the creator's credit burned into the campaign's refund pool |
| `claim` that could not read the page | nothing: no fee, nothing stored |
| a failed goal | nothing moves; every backer may take its whole pledge back |
| `cancel` | nothing moves; every backer may take everything back, burned fees included |
| `miss` | nothing moves; every backer may take back the undelivered share |
| `refund` | `pledge * undelivered_bps // 10000 + pledge * fee_pool // raised` to the backer, once; the last backer to take its refund takes everything left of the pool, rounding dust included |

`undelivered_bps` is 10,000 less the shares of the delivered milestones, so a
failed or cancelled campaign refunds every pledge in full and a completed one
refunds only the burned fees. Every payout is O(1), from a counter and the
backer's own row, never a loop over backers. The contract always holds exactly
every raise less what was released and refunded, plus the burned fees, plus
all claim credit. The offline suite checks that, and every other rule about
where the money is, after every step of sixteen seeded random journeys, then
ends every campaign, refunds every backer and takes every credit back, and
checks that the books close at zero, to the atto.

In the demonstration below, a 1 GEN raise delivers milestone 1 (40 percent)
and misses milestone 2 after two burned fees: the creator is paid 0.4 GEN,
BACKER_A (0.6 GEN pledged) takes back 0.6 x 60% + 0.6 x 0.02 = 0.372 GEN, and
BACKER_B (0.4 GEN), the last, takes the remaining 0.248 GEN.

## The demonstration

The Lantern Bay field guide is a fictional printed pocket guide to the birds
of a fictional coast:

| milestone | share |
|---|---|
| Finish the manuscript: all 120 species entries written | 40% |
| Print the first run of 500 copies | 40% |
| Ship the copies to every backer | 20% |

`updates/` holds the creator's update posts, plain HTML that reads the same
for every validator:

| page | what it says | read against |
|---|---|---|
| `m1-progress.html` | the manuscript is about 70 percent written, still in progress | milestone 1: not_delivered |
| `m1-done.html` | the manuscript is finished, all 120 entries, with a sample entry | milestone 1: delivered |
| `m2-wrong.html` | an update about the backer tote bag, nothing about the print run | milestone 2: not_delivered |
| `m2-done.html` | the proofs are approved and all 500 copies are printed; no photo, text only | milestone 2: delivered |
| `m3-done.html` | a copy was shipped to every backer on a given date | milestone 3: delivered |

## The limits, stated plainly

- **The creator controls its own update page.** The network reads what the
  creator says was delivered, not the thing itself. A page that claims a
  delivery that never happened is the creator's own signed public lie: the
  claim, the address and the fingerprint of what the validators read stay
  readable on chain forever. Pages pinned to a commit cannot change once read.
- **Only pages below the creator's prefix are read.** That is what makes the
  page the creator's own words.
- **Text is read; images are not.** A photo of a finished print run proves
  nothing here, and the prompt says so. An update that exists only as a
  picture, or whose words a script writes into the page, is not judged.
- **A page must read the same for every validator at that moment.** A page
  that changes between fetches, differs per visitor or sits behind a login
  will not settle, and nothing is stored. Static pages settle.
- **The first 6,000 characters are judged.** An update should say what was
  delivered near the top.
- **Only a 2xx answer is an update.** A redirect, a rate limit or an error
  stores nothing and takes no fee, whatever its text says.
- **Two judged claims a milestone.** A milestone not found delivered twice can
  no longer be delivered, and anyone may end the campaign at once. A creator
  who words a real delivery vaguely can push the finding to `unclear`, which
  is its own loss.
- **The goal counts every pledge.** A creator can back its own campaign from
  another address to reach the goal; that money is refunded pro rata like any
  other backer's, so it buys nothing but the start of the milestones.
- **Refunds never expire.** A backer's share waits for that backer for good;
  nothing unclaimed ever goes to anyone else. The rounding dust (a few atto)
  goes to the last backer to take its refund.
- **Seconds are the chain's.** Every window uses the transaction's own time.
  The grace may be as short as ten minutes (the demonstration's); a real
  campaign would give a day or more. Somebody has to send `miss` and `refund`;
  nothing moves on its own.
- **Texts are printable ASCII on one line.** Titles 3 to 80 characters,
  milestones 20 to 200. The prefix is `https`, at most 120 characters, ends
  with `/`, has a lowercase host, and uses letters, digits and `- . _ ~ /`
  only; a claimed address follows the same rule and is at most 200 characters.

## What is in this repository

```
contracts/pledge.py             the contract
updates/                        the creator's demo update posts: five pages
tests/test_pure.py              the offline suite, including the consensus round with a world per node
tests/MUTATIONS.md              every defence removed in turn, and the test that caught it
tests/on_chain/smoke.mjs        a throwaway-account run against Studio
tools/mutate.py                 the generator that writes MUTATIONS.md and refuses to if anything survives
docs/CONTRACTS.md               purpose, consensus, state, methods, loops, errors and limits
docs/DECISIONS.md               why each rule is the way it is, and what is verified and what is not
```

## Running it

```
pip install -r requirements-dev.txt
pytest tests/ -q                              # no network, no Studio
genvm-lint check contracts/pledge.py
python tools/mutate.py                        # rewrites tests/MUTATIONS.md; exits 1 if a mutant survives
```

On this repository as it stands, `pytest tests/ -q` gives **129
passed**. `genvm-lint check` (genvm-linter 0.11.0) prints `Lint passed (3
checks)` and reports 17 methods, 9 view and 8 write. `python tools/mutate.py`
removes or inverts **252 defences** one at a time, and **none
survives**.

The on-chain run uses four throwaway keys it generates itself (CREATOR,
BACKER_A, BACKER_B, STRANGER) and funds them from the Studio faucet. It never
touches anybody's own wallet. The validators read the updates from GitHub at
one commit, so push the repository first and pass that commit:

```
npm ci
COMMIT=<40-character sha> node tests/on_chain/smoke.mjs        # about seventy minutes
COMMIT=<sha> RESUME=1 node tests/on_chain/smoke.mjs            # continue from the saved state
```

`REPO=<owner>/<name>` names the GitHub repository when the git remote does
not. The script fetches the pages itself before it deploys anything and stops
if they are not at that commit. It opens the field guide as C1 (goal 1 GEN,
pledges for 20 minutes, dues 20, 25 and 30 minutes after that, a 10-minute
grace) and the wall chart as C2 (goal 2 GEN); two backers pledge 1 GEN to C1
and 0.5 GEN to C2. Once pledges close, C2 has failed and both backers take
their pledges back. On C1 an address outside the prefix is refused before
anything is fetched; m1-progress is found not_delivered and its fee burned;
m1-done is found delivered and 0.4 GEN reaches the creator in that
transaction; m2-wrong is found not_delivered. Once milestone 2's due + grace
has passed on the chain's clock, a stranger calls `miss` and both backers
take their 60 percent back pro rata, the burned fees included. Along the way
a stranger is refused a cancel and a claim, the creator is refused its own
pledge and an early claim, a tiny pledge and a late pledge are refused and
returned, and early refunds, early misses and second refunds are refused. It
then reads the deployed code back and compares it with `contracts/pledge.py`
byte for byte, checks the views, takes the credit back, and checks that the
contract holds nothing and every account ended where the money table says. It
prints a PASS or FAIL line for every check, `N passed, M failed`, and the
contract address.

## Network

GenLayer Studio, chain 61999, RPC `https://studio.genlayer.com/api`, explorer
`https://explorer-studio.genlayer.com`. The contract pins the runner
`py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6` in its first
line.

## Evidence

The on-chain run is recorded here once it has run.

## Licence

MIT; see `LICENSE`.
