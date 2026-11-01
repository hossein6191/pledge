// The site against the contract it talks to, read from contracts/pledge.py in this repository: every
// write builder names a real write method with the right number of arguments and sends value only to
// the payable ones; every view the site reads exists and the site reads every view; the limits and the
// askings are the contract's own; every refusal sentence the in-memory contract and the shared checks
// give is made of the contract's words; and the in-memory rules() carries the contract's askings.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { calls } from "../../lib/calls.ts";
import * as rules from "../../lib/rules.ts";
import * as mock from "../../lib/chain-mock.ts";

const raw = readFileSync(new URL("../../../contracts/pledge.py", import.meta.url), "utf8");
// The contract's source with its escaped quotes read as quotes, and Python's adjacent string literals
// (a sentence split over two lines) joined back into one, so its sentences can be looked up whole.
const contract = raw
  .replace(/\\"/g, '"')
  .replace(/"\s*\n\s*"/g, "")
  .replace(/"\s*\n\s*\+\s*"/g, "")
  .replace(/"\s*\+\s*\n\s*"/g, "")
  .replace(/" "/g, "");
const chainSource = readFileSync(new URL("../../lib/chain.ts", import.meta.url), "utf8");
const mockSource = readFileSync(new URL("../../lib/chain-mock.ts", import.meta.url), "utf8");
const rulesSource = readFileSync(new URL("../../lib/rules.ts", import.meta.url), "utf8");

/** { name: { kind, payable, params } } for every public method of the contract. */
function methods() {
  const out = {};
  const re = /@gl\.public\.(write(?:\.payable)?|view)\s*\n\s*def (\w+)\(self(?:,\s*([^)]*))?\)/g;
  for (const m of raw.matchAll(re)) {
    const params = (m[3] ?? "").split(",").map((p) => p.trim()).filter(Boolean);
    out[m[2]] = { kind: m[1].startsWith("view") ? "view" : "write", payable: m[1].endsWith("payable"), params: params.map((p) => p.split(":")[0].trim()) };
  }
  return out;
}

const constant = (name) => {
  const m = new RegExp(`^${name}\\s*=\\s*([^#\\n]+)`, "m").exec(raw);
  assert.ok(m, `the contract defines ${name}`);
  return m[1].trim();
};

/** A parenthesised Python string constant, joined. */
const pyString = (name) => {
  const start = raw.indexOf(`\n${name} = (`);
  assert.ok(start >= 0, `the contract defines ${name}`);
  const body = raw.slice(start, raw.indexOf("\n)", start));
  return [...body.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g)].map((m) => (m[1] ?? m[2]).replace(/\\"/g, '"')).join("");
};

test("every write builder names a write method of the contract, with its arguments in order and its value", () => {
  const all = methods();
  const built = [
    calls.openCampaign("Lantern Bay field guide", "https://a.example/u/", "[]", 10n ** 18n, 1, 600),
    calls.cancel("C1"),
    calls.miss("C1"),
    calls.pledge("C1", 10n ** 17n),
    calls.refund("C1"),
    calls.deposit(10n ** 16n),
    calls.withdraw(),
    calls.claim("C1", 1, "https://a.example/u/x.html"),
  ];
  const writes = Object.entries(all).filter(([, m]) => m.kind === "write").map(([n]) => n).sort();
  assert.equal(writes.length, 8);
  assert.deepEqual([...new Set(built.map((c) => c.fn))].sort(), writes, "the site can send every write and nothing else");
  for (const c of built) {
    const m = all[c.fn];
    assert.equal(c.args.length, m.params.length, `${c.fn} takes ${m.params.length} arguments`);
    assert.equal(c.value !== undefined, m.payable, `${c.fn} sends value only when payable`);
  }
  assert.deepEqual(all.open_campaign.params, ["title", "update_prefix", "milestones_json", "goal", "pledge_by", "grace"], "open_campaign's six arguments, grace last");
  const open = built[0];
  assert.equal(typeof open.args[3], "string", "the goal travels as digits");
  assert.equal(typeof open.args[4], "number");
  assert.equal(typeof open.args[5], "number", "the grace is a whole number of seconds");
  assert.deepEqual(all.claim.params, ["campaign_id", "milestone", "url"]);
  assert.equal(typeof built[7].args[1], "number", "the milestone travels as an int");
});

test("every view of the contract is read by the site, with its arguments, and the mock answers each", async () => {
  const all = methods();
  const views = Object.entries(all).filter(([, m]) => m.kind === "view").map(([n]) => n).sort();
  assert.deepEqual(views, ["backers_of", "campaign", "campaigns", "campaigns_of", "claims_of", "credit", "pledges_of", "rules", "stats"]);
  for (const v of views) {
    assert.ok(chainSource.includes(`view("${v}"`), `lib/chain.ts reads ${v}()`);
    assert.ok(mockSource.includes(`case "${v}":`), `the mock answers ${v}()`);
  }
  const args = { campaign: ["C1"], campaigns: [0, 20], campaigns_of: ["0x00", 0, 20], backers_of: ["C1", 0, 20], pledges_of: ["0x00", 0, 20], claims_of: ["C1", 0, 20], credit: ["0x00"], stats: [], rules: [] };
  for (const v of views) {
    assert.equal(args[v].length, all[v].params.length, `${v} takes ${all[v].params.length} arguments`);
    JSON.parse(await mock.view(v, args[v]));
  }
});

test("the limits are the contract's own", () => {
  const atto = 10n ** 18n;
  const ints = {
    BPS: 10000,
    MAX_MILESTONES: 4,
    MAX_CLAIMS: 2,
    MIN_PLEDGE_WINDOW: 600,
    MIN_GRACE: 600,
    MIN_TITLE: 3,
    MAX_TITLE: 80,
    MIN_MILESTONE: 20,
    MAX_MILESTONE: 200,
    MAX_MILESTONES_JSON: 1600,
    MAX_PREFIX: 120,
    MAX_URL: 200,
    MAX_RAW_PAGE: 32000,
    MAX_PAGE_TEXT: 6000,
    FP_CHARS: 16,
    PAGE: 20,
    ID_CHARS: 16,
    ADDRESS_CHARS: 42,
  };
  for (const [name, value] of Object.entries(ints)) {
    assert.equal(Number(constant(name)), value, `${name} in the contract`);
    assert.equal(rules[name], value, `${name} on the site`);
  }
  assert.equal(constant("MAX_PLEDGE_WINDOW"), "180 * 86400");
  assert.equal(rules.MAX_PLEDGE_WINDOW, 180 * 86400);
  assert.equal(constant("MAX_SPAN"), "730 * 86400");
  assert.equal(rules.MAX_SPAN, 730 * 86400);
  assert.equal(constant("MAX_GRACE"), "30 * 86400");
  assert.equal(rules.MAX_GRACE, 30 * 86400);
  assert.equal(constant("MIN_GOAL"), "ATTO // 2");
  assert.equal(rules.MIN_GOAL, atto / 2n);
  assert.equal(constant("MAX_GOAL"), "1000 * ATTO");
  assert.equal(rules.MAX_GOAL, 1000n * atto);
  assert.equal(constant("MIN_PLEDGE"), "ATTO // 100");
  assert.equal(rules.MIN_PLEDGE, atto / 100n);
  assert.equal(constant("MAX_PLEDGE"), "100 * ATTO");
  assert.equal(rules.MAX_PLEDGE, 100n * atto);
  assert.equal(constant("CLAIM_FEE"), "ATTO // 100");
  assert.equal(rules.CLAIM_FEE, atto / 100n);
  assert.equal(constant("MAX_RAW_BYTES"), "4 * MAX_RAW_PAGE");
  assert.equal(rules.MAX_RAW_BYTES, 128000);
});

test("the askings, the definition and the reading note are the contract's, word for word", async () => {
  assert.equal(rules.DEFINITION, pyString("DEFINITION"));
  assert.equal(rules.QUESTION_DELIVERED, pyString("QUESTION_DELIVERED"));
  assert.equal(rules.QUESTION_NOT_YET, pyString("QUESTION_NOT_YET"));
  assert.equal(rules.READING, pyString("READING"));
  for (const [k, v] of Object.entries(rules.COMBINE)) assert.ok(contract.includes(`"${k}": "${v}"`), `combine ${k}`);
  const r = JSON.parse(await mock.view("rules", []));
  assert.equal(r.claim.askings.length, 4);
  assert.ok(r.claim.askings[0].endsWith(pyString("QUESTION_DELIVERED")) && r.claim.askings[3].endsWith(pyString("QUESTION_NOT_YET")));
  assert.equal(r.claim.definition, pyString("DEFINITION"));
  for (const words of [r.money.refund, r.money.balance, r.money.share, r.claim.outcome.repeat, r.limits.page, r.untrusted, r.compared]) assert.ok(contract.includes(words), `rules() says it as the contract does: ${words.slice(0, 60)}`);
});

test("every refusal sentence in the mock and the shared checks is made of the contract's words", () => {
  const pieces = [];
  const sites = [
    [mockSource, /(?:fail\(|problem = )([\s\S]*?);\s*\n/g],
    [rulesSource, /(?:return \[|return what \+ |return "the update prefix)([\s\S]*?);\s*\n/g],
  ];
  for (const [src, re] of sites) {
    for (const call of src.matchAll(re)) {
      for (const lit of call[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
        const s = lit[1].replace(/\\"/g, '"');
        if (s.length >= 14 && /\s/.test(s) && !/^\[(EXPECTED|TRANSIENT)\]/.test(s)) pieces.push(s);
      }
    }
  }
  assert.ok(pieces.length > 40, `found ${pieces.length} sentence pieces`);
  const missing = pieces.filter((p) => !contract.includes(p));
  assert.deepEqual(missing, []);
  assert.ok(contract.includes("the page could not be fetched; nothing was stored, no fee was taken, and the claim may be made again"));
  assert.ok(mockSource.includes("[TRANSIENT] the page could not be fetched; nothing was stored, no fee was taken, and the claim may be made again"));
});

test("the shared checks answer as the contract's do", () => {
  assert.equal(rules.numberArg(true), -1n);
  assert.equal(rules.numberArg(" 42 "), 42n);
  assert.equal(rules.numberArg("4.2"), -1n);
  assert.equal(rules.numberArg("٤٢"), -1n, "other scripts' digits are refused");
  assert.equal(rules.numberArg(-3), -1n);
  assert.equal(rules.prefixProblem("https://lanternbay.example/updates/"), "");
  assert.match(rules.prefixProblem("https://lanternbay.example/updates"), /ends with \//);
  assert.match(rules.prefixProblem("http://lanternbay.example/updates/"), /starts with https:\/\//);
  assert.match(rules.prefixProblem("https://LanternBay.example/updates/"), /lowercase host/);
  assert.match(rules.urlProblem("https://a.example/u/../x.html", 200, "the page address"), /no empty/);
  assert.match(rules.urlProblem("https://a.example/u/x.html?y=1", 200, "the page address"), /letters, digits/);
  assert.equal(rules.textProblem("Lantern Bay field guide", 3, 80, "the title"), "");
  assert.match(rules.textProblem("Line one\nline two", 3, 80, "the title"), /printable ASCII/);
  assert.match(rules.textProblem("ab", 3, 80, "the title"), /3 to 80 characters; this one is 2/);
  const by = 2_000_000_000;
  const ok = JSON.stringify([{ text: "Finish the manuscript: all 120 species entries written", share_bps: 10000, due: by + 600 }]);
  assert.equal(rules.milestonesProblem(ok, by)[0], "");
  assert.match(rules.milestonesProblem(ok.replace("10000", "10000.0"), by)[0], /no fraction/);
  assert.match(rules.milestonesProblem(ok.replace("10000", "9000"), by)[0], /add up to exactly 10000 basis points; these add up to 9000/);
  assert.match(rules.milestonesProblem(ok.replace(String(by + 600), String(by)), by)[0], /after the pledging deadline/);
  assert.match(rules.milestonesProblem(ok.replace('"due"', '"due": 1, "x"'), by)[0], /text, share_bps and due only/);
  assert.match(rules.milestonesProblem("[]", by)[0], /1 to 4 objects/);
});
