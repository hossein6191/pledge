# Contracts

One file, `contracts/pledge.py`. It is the only thing in this repository that
asks the network anything.

## contracts/pledge.py

### Purpose

Milestone escrow for a crowdfunding campaign. Backers' pledges are held until
the creator shows each promised milestone delivered on its own updates page,
in order. The network reads the page against the milestone; a delivered
milestone releases its share of the raise to the creator in the same
transaction. A campaign that misses its goal, is cancelled before its first
delivery, or misses a milestone opens every backer's refund of what was not
delivered.

### Consensus

One kind of round, `claim(campaign, milestone, url)`: one
`gl.vm.run_nondet_unsafe(leader_fn, validator_fn)` block with all its work
inside the leader closure. The validator closure is
`return _agrees(leaders_res, leader_fn)`: it refuses a leader that raised or
returned anything but a dict, runs the leader's work itself inside
`try/except` (its own failure is a disagreement), and compares the whole value
by exact equality.

Inputs: the MILESTONE text, built from the stored campaign and milestone
(`Campaign: <title>`, `Milestone: <promise>`, one line each), and the page
address. The leader closure:

1. One request, `got = gl.nondet.web.get(url)`; a failure raises
   `[TRANSIENT]`, and so does any status outside 200 to 299. The body judged
   is `got.body`, the body of the answer whose status was read; `render` is
   never called.
2. `_decoded`: the first `MAX_RAW_BYTES` = 128,000 bytes read as UTF-8, a bad
   byte as the replacement character. `_visible`: over the first
   `MAX_RAW_PAGE` = 32,000 characters, every tag becomes a space and the text
   after a script or style tag is dropped. `_page_text`: whitespace collapsed,
   the first `MAX_PAGE_TEXT` = 6,000 kept. A page that reads as nothing raises
   `[TRANSIENT]`.
3. Four `gl.nondet.exec_prompt` calls: `_delivered_task` with the MILESTONE
   block first and with the PAGE block first, then `_not_yet_task` in the same
   two orders. A failed call raises `[LLM_ERROR]`.
4. `_read_word` reads each answer into `yes`, `no`, `unclear` or `""`.
   `_combine` gives `delivered` only for DELIVERED yes, yes and NOT_YET no,
   no; `not_delivered` only for DELIVERED no, no and NOT_YET yes, yes;
   `unclear` for the other 254 combinations.
5. Returns `{"finding": <word>, "fp": <first 16 hex of sha256 of the judged
   page>}`.

`_clean_value` reads the agreed value back into the closed set; a value
without a well-formed fingerprint is `unclear`. After the round, a claim whose
fingerprint equals the milestone's last claim's is a repeat and takes that
claim's finding.

Each prompt is: a header, the untrusted declaration, a line saying the
blocks' order carries no meaning, the two blocks, the reading rule (text
only; a picture proves nothing), the one definition of "delivered", the
question and the answer shape. Every block body is `_fence(text)[:cap]`,
between `<<<LABEL tag>>>` and `<<<END LABEL tag>>>` where the tag is the first
16 hex of the body's own sha256; a label outside `MILESTONE` and `PAGE`
prints as `BLOCK`. The MILESTONE cap is the longest text the door lets in, so
nothing a creator wrote is ever cut. The longest prompt is under 10,000
characters.

### State

| field | what it holds |
|---|---|
| `campaign_rows` | `Campaign`: creator, title, update_prefix, goal, pledge_by, grace, n_milestones, opened_at, status (`open`, `cancelled`, `missed`, `completed`), ended_at, raised, n_backers, n_pledges, next_milestone, undelivered_bps, released, fee_pool, refunded, n_refunded, missed_from, and the record: n_claims, n_delivered, n_not_delivered, n_unclear, n_repeats |
| `milestone_rows` | `"<campaign>|<n>"` -> `Milestone`: campaign_id, n, text, share_bps, due, state (`open`, `delivered`, `missed`), claims, last_claim, last_finding, last_fp, paid, decided_at |
| `backing_rows` | `"<campaign>|<address>"` -> `Backing`: campaign_id, backer, amount (all its pledges), n_pledges, first_at, last_at, refunded, refund, refunded_at |
| `claim_rows` | `Claim`: campaign_id, milestone, url, finding, fp, repeat_of, fee_to (`creator` or `backers`), released, at |
| `balances` | `<address>` -> claim credit |
| `index`, `counts` | numbered lists: `creator:<address>` (campaigns), `backers:<id>` (addresses), `backer:<address>` (campaigns), `claims:<id>` (claims), each appended in O(1) and read a page at a time |
| totals | `held_total`, `pledged_total`, `released_total`, `refunded_total`, `fees_burned`, `credit_total`, `deposited_total`, `credit_out`, `returned`, `n_refused`, and the counters behind `stats()` |

Storage dataclasses hold scalars only. Every instant is seconds on the message
clock, `gl.message_raw["datetime"]`, read with an integer-only calendar.
`failed` is not a stored status: it is the phase of an open campaign whose
deadline has passed below its goal, which no call can change.

### Methods

| method | kind | does |
|---|---|---|
| `open_campaign(title, update_prefix, milestones_json, goal, pledge_by, grace)` | write, open | a new campaign `C<n>` with its milestones, the sender its creator |
| `pledge(campaign)` | payable | 0.01 to 100 GEN, before the deadline, while open, never the creator: added to the sender's backing |
| `claim(campaign, milestone, url)` | write, creator | one consensus round on the next milestone; delivered pays its share; otherwise the fee is burned into the pool; a repeat keeps the earlier finding |
| `miss(campaign)` | write, open | once the next milestone's due + grace has passed or its two claims are used: it and every later milestone missed, the campaign ended |
| `cancel(campaign)` | write, creator | while open, before the first delivery, not after a failed goal: the campaign ended |
| `refund(campaign)` | write, backer | once ended: the backer's refund, once |
| `deposit()` | payable, open | adds the value to the sender's credit |
| `withdraw()` | write, open | pays all of the sender's credit back |
| `campaign`, `campaigns`, `campaigns_of`, `backers_of`, `pledges_of`, `claims_of`, `credit`, `stats`, `rules` | views | ids, small numbers or one address in; pages of at most 20 out |

Every payout leaves through `claim` (a milestone's share, to the creator),
`refund` (a backer's refund, to the backer), `withdraw` (the sender's own
credit) or `_refuse` (a refused payable call's value). Each is O(1).
`_refund_due` is `pledge * undelivered_bps // 10000 + pledge * fee_pool //
raised`, or, for the last backer to take its refund, everything left of the
pool (`raised - released + fee_pool - refunded`). A campaign's status moves
only through `_end`, called by `cancel`, `miss` and the last delivery.

### Loops

Every loop is bounded by a named constant, and a static test lists each one:
the milestones (`MAX_MILESTONES`, in `_milestones_problem` after the caller
JSON is measured against `MAX_MILESTONES_JSON`, in `open_campaign`, `miss` and
`_campaign_row`), the URL signs (`URL_SIGNS`), the fingerprint's characters
(`FP_CHARS`), the pieces of a fetched page between its tags (`MAX_RAW_PAGE`),
and every list page (`PAGE`). There is no `while`, and no loop over backers
or claims anywhere.

### Errors

| class | when | stored |
|---|---|---|
| `[EXPECTED]` | a rule of this contract, raised by a write that took no value | nothing |
| `[TRANSIENT]` | the page could not be fetched, answered anything but a 2xx, or read as nothing | nothing; no fee |
| `[LLM_ERROR]` | a model call failed | nothing; no fee |
| `{"ok": false}` | a refused `pledge` or `deposit`; everything sent goes back | the refusal is counted |

### Limits

Goal 0.5 to 1,000 GEN; a pledge 0.01 to 100 GEN, repeat pledges adding up,
no cap on the raise. Pledging deadline 600 seconds to 180 days after opening;
one to four milestones, shares summing to exactly 10,000 basis points, dues
strictly increasing after the deadline, the last at most 730 days after it;
grace 600 seconds to 30 days. Claim fee 0.01 GEN of credit; two judged claims
a milestone. Title 3 to 80 characters, milestone text 20 to 200, milestones
JSON up to 1,600, all printable ASCII on one line. Update prefix `https`, at
most 120 characters, ending in `/`; a claimed address at most 200, below the
prefix. The page must read the same for every validator at the moment of the
claim; text is read, images are not. See the README for the full list.
