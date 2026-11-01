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
web/                            the site: a backers' passbook, with a demo creator so one wallet can try everything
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

## The site

`web/` is the site (Next.js 16; on Vercel, set the Root Directory to `web`). It
looks like a backers' passbook: every pledge, burned fee, release and refund is
a ruled line with its date, its amount and the balance the contract still
holds, and the milestones are a strip of tranches that fill green when
delivered and turn maroon when missed.

| page | what it is for |
|---|---|
| `/` | the promise in one minute, how the money moves (the worked example above as a passbook), where to start |
| `/campaign` | the demo campaign: pledge, press "What the creator posts", watch each reading with its fingerprint and page, mark it missed, take the refund |
| `/campaign/[id]` | any campaign: the same page, with the creator's desk (claim, credit, cancel) for its creator |
| `/new` | open a campaign, with suggestions for every field inside the contract's limits |
| `/mine` | my pledges and refunds, the campaigns I opened, my claim credit |
| `/ledger` | `stats()` and every campaign, newest first |
| `/how` | the four questions word for word, why GenLayer, the money table, the limits, and `rules()` read live |

Every wait on the site says what is happening, how long it takes, whether you
must act, whether you can leave, and where the money is (`web/lib/guide.ts`,
for every campaign state and for the creator, a backer and anyone else).

**One wallet tries everything.** A demo creator, a throwaway Studio key the
site's server holds (`DEMO_CREATOR_KEY`), runs the Lantern Bay field guide on
short windows: pledges for 15 minutes, dues 10, 15 and 20 minutes after that,
a 10-minute grace and a 0.5 GEN goal, with `updates/` on
raw.githubusercontent.com, pinned to one commit, as its update prefix. A visitor
pledges with their own wallet, then presses one of the five fixed posts; the
demo creator tops up its claim credit if it must and claims that page for the
next milestone. Nothing a visitor types is ever signed. `POST /api/demo/open`
opens a fresh demo campaign once none is taking pledges, and `GET
/api/demo/status` says exactly why the demo creator is away when it is.

```
cd web
npm ci
NEXT_PUBLIC_MOCK=1 node tools/dev.mjs            # the whole site on an in-memory copy of the contract, no wallet
npm run typecheck && npm run lint && npm run test:site && npm run build
```

To put the demo creator online once the contract is deployed and the
repository pushed: set `DEMO_CONTRACT` and `UPDATES_COMMIT` in
`web/lib/config.ts` (or `NEXT_PUBLIC_CONTRACT` and
`NEXT_PUBLIC_UPDATES_COMMIT`), run
`REGISTER=<address> DEMO_CREATOR_KEY=<throwaway key> COMMIT=<sha> node tools/open-demo-creator.mjs`
from `web/` (`DRY=1` prints the calls and sends nothing), set the same key on
the host, and check that `GET /api/demo/status` answers `"online": true`.
`web/.env.example` lists every setting.

## Network

GenLayer Studio, chain 61999, RPC `https://studio.genlayer.com/api`, explorer
`https://explorer-studio.genlayer.com`. The contract pins the runner
`py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6` in its first
line.

## Evidence

Run on 1 November 2026 on GenLayer Studio (chain 61999) by `tests/on_chain/smoke.mjs`, from generated accounts funded from the
Studio faucet, none of them anybody's wallet: **CREATOR** runs the campaigns, **BACKER_A** and **BACKER_B** pledge, **STRANGER** tries what it may not; the update pages were the files in `updates/` pinned to commit 640f31fc9e53c73bfe956df4d8dbfc5ed9ed416d. **39 passed, 0 failed**; transactions: 30 in 30 steps; sent a second time: none.
The whole log is `tests/on_chain/smoke-run.log`. Every validator read the in-progress manuscript update as not delivered and the finished one as delivered, releasing the first 40% to the creator in that transaction; the tote-bag update for the print run read not delivered, the milestone was missed after its grace, and both backers pulled their share of the undelivered 60% back pro rata; a second campaign below its goal failed and refunded everyone in full.

- `pledge.py` deployed at [`0x4D3A6F9490966198dF41F9019BE31e9FA0Bdf312`](https://explorer-studio.genlayer.com/address/0x4D3A6F9490966198dF41F9019BE31e9FA0Bdf312)

- the code deployed at 0x4D3A6F9490966198dF41F9019BE31e9FA0Bdf312 is byte for byte contracts/pledge.py: 75945 bytes, sha256 d679c7501baf66375d6342b838d8fae2ff79aeb502914096a3fc8b4c53c5a5c2

| step | by | transactions | votes |
|---|---|---|---|
| CREATOR opens C1, the Lantern Bay field guide: three milestones at 40, 40 and 20 percent, a 1 GEN goal, a 10-minute grace | CREATOR | [0x7de6fade…](https://explorer-studio.genlayer.com/tx/0x7de6fadebffacc663c7796fb08d0f17587dc62160a06a4f0932eec0109a0510b), [0x1aff684c…](https://explorer-studio.genlayer.com/tx/0x1aff684cc56821c64653f2386e1ba919af40f2867bb079bb78fe090894e7b1e3) | 3 agree, 0 disagree, 2 idle |
| CREATOR opens C2, the Lantern Bay wall chart: one milestone, a 2 GEN goal, the same deadline | CREATOR | [0x87c9510c…](https://explorer-studio.genlayer.com/tx/0x87c9510c618d5ee99fd91d4143ef8d733464d8fe63bb865330dddc5cd54a09b1) | 3 agree, 0 disagree, 2 idle |
| BACKER_A pledges 0.4 GEN to C1; its pledges add up to 0.4 GEN | BACKER_A | [0x341f84cb…](https://explorer-studio.genlayer.com/tx/0x341f84cb6ba305528e8093ba832fccf816830524a2f1c1649a3d2a529b7e7690) | 3 agree, 0 disagree, 2 idle |
| BACKER_A pledges 0.2 GEN to C1; its pledges add up to 0.6 GEN | BACKER_A | [0xbd177f64…](https://explorer-studio.genlayer.com/tx/0xbd177f644e74a1ea63c98d98d5b21a86c9ab9b4ae000a10db2b8f7eb5e9e1242) | 3 agree, 0 disagree, 2 idle |
| BACKER_B pledges 0.4 GEN to C1; its pledges add up to 0.4 GEN | BACKER_B | [0x613f9fc4…](https://explorer-studio.genlayer.com/tx/0x613f9fc42d44d724354ea3be828e1ecc0228126e0919c34b9549aac8ad9c4756) | 3 agree, 0 disagree, 2 idle |
| BACKER_A pledges 0.3 GEN to C2 | BACKER_A | [0x7a1441d0…](https://explorer-studio.genlayer.com/tx/0x7a1441d00afce1f2870632df7f368ae10f4edb47142a9d7a0bfcc78029905a19) | 3 agree, 0 disagree, 2 idle |
| BACKER_B pledges 0.2 GEN to C2 | BACKER_B | [0x460797be…](https://explorer-studio.genlayer.com/tx/0x460797beae5e783e4795e8b87641e07f1d172289fc28b2df0a1f18fd1a37355b) | 3 agree, 0 disagree, 2 idle |
| BACKER_B sends 0.005 GEN, under the 0.01 GEN least pledge: refused, and it comes back | BACKER_B | [0xdffdb065…](https://explorer-studio.genlayer.com/tx/0xdffdb0651040da66b82e4cd1482f7b2e5ae5c3e87e5cdd164dc6a5c8dbffef6b) | 4 agree, 0 disagree, 1 idle |
| CREATOR may not back its own campaign, and the 0.5 GEN comes back in the same transaction | CREATOR | [0xc880758c…](https://explorer-studio.genlayer.com/tx/0xc880758c90c97a93dcc2721e22d53faa9e8a8fdbead2b02d7858e71858b66584) | 3 agree, 0 disagree, 2 idle |
| STRANGER may not cancel C1 | STRANGER | [0x51bbf1e0…](https://explorer-studio.genlayer.com/tx/0x51bbf1e07eb897993c858964fc7b7e7c59ce33edd23bfda282b517789101251f) | 4 agree, 0 disagree, 1 idle |
| CREATOR may not claim milestone 1 while C1 still takes pledges | CREATOR | [0x52816e80…](https://explorer-studio.genlayer.com/tx/0x52816e80073fdb5ccc20ed3d7af4fd377af31fd893839068cb191535e6f5d970) | 3 agree, 0 disagree, 2 idle |
| STRANGER may not claim a milestone of C1: refused before anything is fetched | STRANGER | [0x289d4c06…](https://explorer-studio.genlayer.com/tx/0x289d4c06872acfbcd4a0fc8167bfbc9509214c4f171d5e53751c2a18027859aa) | 3 agree, 0 disagree, 2 idle |
| CREATOR deposits 0.05 GEN of claim credit | CREATOR | [0xcf2076de…](https://explorer-studio.genlayer.com/tx/0xcf2076de359ec6387c174b2c86562ba6c28e41afcb3a1d634a8e46f5c154e088) | 3 agree, 0 disagree, 2 idle |
| C1 took pledges until its deadline: STRANGER's late pledge is refused and the 0.5 GEN comes back | STRANGER | [0x39a8aa44…](https://explorer-studio.genlayer.com/tx/0x39a8aa44fe54515a4a53cffa130458ae798d680084e21261746bd2b6e8baa3a4) | 5 agree, 0 disagree, 0 idle |
| BACKER_A takes its whole 0.3 GEN back from C2 | BACKER_A | [0xe6b53324…](https://explorer-studio.genlayer.com/tx/0xe6b533240c189a6d8068b3f0d6f81a2f3343642d76352d02106d00ccd187dec0) | 4 agree, 0 disagree, 1 idle |
| BACKER_B takes its whole 0.2 GEN back from C2 | BACKER_B | [0x94441b95…](https://explorer-studio.genlayer.com/tx/0x94441b95f0fd5ca5e4b0c602f2f71139ae189d2cc9b52177cb243fcc7eadf206) | 5 agree, 0 disagree, 0 idle |
| a second refund from C2 is refused | BACKER_A | [0x29cc8aa2…](https://explorer-studio.genlayer.com/tx/0x29cc8aa2aa15429d1cdfed116de5c118f9bfa53f30cbf0585213bd653f31efb0) | 3 agree, 0 disagree, 2 idle |
| CREATOR points at the repository's README, outside its update prefix: refused before any fetch, no fee | CREATOR | [0xb6dbdcb0…](https://explorer-studio.genlayer.com/tx/0xb6dbdcb0c67bad2a28dcfe08b314828f40e77dde276841c27ad0ff53d966e19d) | 3 agree, 0 disagree, 2 idle |
| every validator reads m1-progress.html (70 percent written): not_delivered, nothing released, the 0.01 GEN fee burned into the refund pool | CREATOR | [0x249d81aa…](https://explorer-studio.genlayer.com/tx/0x249d81aada4e257d00afea8eddcc0e6c47c7849bf74a3a8a2927a828aa01c301) | 3 agree, 1 disagree, 1 idle |
| every validator reads m1-done.html (all 120 species entries written): delivered, 0.4 GEN to CREATOR in that transaction, the fee kept | CREATOR | [0x9e6994ae…](https://explorer-studio.genlayer.com/tx/0x9e6994ae412e250b523ee6b15f752a373eeb8d4363ba32beaa1c23a397c1956c) | 3 agree, 0 disagree, 2 idle |
| STRANGER may not claim milestone 2 either | STRANGER | [0x82b92084…](https://explorer-studio.genlayer.com/tx/0x82b92084c0312018b018751c435436e0bcaedc9c144266b12140eee4c7c10ae2) | 3 agree, 0 disagree, 2 idle |
| every validator reads m2-wrong.html (an update about a tote bag) against the print run: not_delivered, the fee burned | CREATOR | [0xcad3685d…](https://explorer-studio.genlayer.com/tx/0xcad3685deb75f9d1465b54a6e0843447c15157b1090914801cf9b2fd642915a9) | 3 agree, 0 disagree, 2 idle |
| BACKER_A may not take money back while C1 runs | BACKER_A | [0xaf0a3e49…](https://explorer-studio.genlayer.com/tx/0xaf0a3e499fe835ee2b72971b7c8d397e4f068f5716f8fb47275d1e06ffc96853) | 3 agree, 0 disagree, 2 idle |
| nobody may miss milestone 2 before its due + grace | STRANGER | [0xd3e7c4cb…](https://explorer-studio.genlayer.com/tx/0xd3e7c4cb02bd59d9d7f52bf266908031d05daea67666510e60aa3fe6d97fe501) | 3 agree, 0 disagree, 2 idle |
| STRANGER calls miss: milestones 2 and 3 of C1 are missed, 60 percent undelivered, 0.62 GEN refundable | STRANGER | [0x755a24a5…](https://explorer-studio.genlayer.com/tx/0x755a24a5e2de1bf701ae5a8632808058fa4d8f29b0860805631584bcd4b59ea1) | 3 agree, 0 disagree, 2 idle |
| BACKER_A takes 0.372 GEN back: 60 percent of its 0.6 GEN, and its 60 percent of the two burned fees | BACKER_A | [0x9175898d…](https://explorer-studio.genlayer.com/tx/0x9175898d66de859b306b1b45014ac430cd96ae25a2fe4fd7d612f4a64d9265da) | 3 agree, 0 disagree, 2 idle |
| BACKER_B, the last backer, takes everything left: 0.248 GEN, and nothing is left behind | BACKER_B | [0x6f4f11c6…](https://explorer-studio.genlayer.com/tx/0x6f4f11c6bfaa44b5b1d826d28b7f8a7fe8f469f1c6978c87473482e77baa26c0) | 3 agree, 0 disagree, 2 idle |
| a second refund from C1 is refused | BACKER_B | [0xc4b3ea68…](https://explorer-studio.genlayer.com/tx/0xc4b3ea6868eeff6a792c80d967d5d4f91fb5dfbf3e7433ef84a2ed15753c6a34) | 4 agree, 0 disagree, 1 idle |
| CREATOR takes its 0.03 GEN of credit back | CREATOR | [0x7fc6126b…](https://explorer-studio.genlayer.com/tx/0x7fc6126b80f297213f9f099fbeda7c370af3a58bce69a1ad1c7e827004fb590d) | 3 agree, 0 disagree, 2 idle |

## Licence

MIT; see `LICENSE`.
