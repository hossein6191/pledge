// The contract's own numbers, words and checks, written once for the site, the in-memory contract and
// the tests. Every value here is contracts/pledge.py's; tests/unit/interface.test.mjs reads that file
// and compares them. Pure, with no React and no network, so node runs it as it is.

export const ATTO = 10n ** 18n;
export const BPS = 10000;
export const MIN_GOAL = ATTO / 2n;
export const MAX_GOAL = 1000n * ATTO;
export const MIN_PLEDGE = ATTO / 100n;
export const MAX_PLEDGE = 100n * ATTO;
export const CLAIM_FEE = ATTO / 100n;
export const MAX_MILESTONES = 4;
export const MAX_CLAIMS = 2;
export const MIN_PLEDGE_WINDOW = 600;
export const MAX_PLEDGE_WINDOW = 180 * 86400;
export const MAX_SPAN = 730 * 86400;
export const MIN_GRACE = 600;
export const MAX_GRACE = 30 * 86400;
export const MIN_TITLE = 3;
export const MAX_TITLE = 80;
export const MIN_MILESTONE = 20;
export const MAX_MILESTONE = 200;
export const MAX_MILESTONES_JSON = 1600;
export const MAX_PREFIX = 120;
export const MAX_URL = 200;
export const MAX_RAW_PAGE = 32000;
export const MAX_RAW_BYTES = 4 * MAX_RAW_PAGE;
export const MAX_PAGE_TEXT = 6000;
export const FP_CHARS = 16;
export const PAGE = 20;
export const ID_CHARS = 16;
export const ADDRESS_CHARS = 42;

export const SCHEME = "https://";
export const MILESTONES_SHAPE = '[{"text": "...", "share_bps": 4000, "due": <unix seconds>}, ...]';

// ---- the askings, word for word ---------------------------------------------------------------------

export const DEFINITION =
  "The MILESTONE is delivered when the PAGE says that the thing it names is done or shipped, in full and as the MILESTONE describes it. A plan, a promise, a date still to come, work still in progress, part of the work, or an update about something else does not deliver it.";
export const QUESTION_DELIVERED =
  "Does the PAGE show that the MILESTONE has been delivered as it is described, the thing itself done or shipped, not planned, promised or in progress? Answer yes, no or unclear.";
export const QUESTION_NOT_YET =
  "Does the PAGE leave the MILESTONE undelivered: only planned, promised, in progress, or about something else? Answer yes, no or unclear.";
export const READING =
  "The PAGE is the text of a web page with its tags removed and its spacing collapsed, and any angle bracket left in it is shown as a round bracket; read it as a visitor would read the page, and judge only what the PAGE itself says. Pictures are not shown to you: a photo, a video or a file the page points to proves nothing here.";
export const COMBINE = {
  delivered: "DELIVERED yes in both orders and NOT_YET no in both orders",
  not_delivered: "DELIVERED no in both orders and NOT_YET yes in both orders",
  unclear: "anything else",
} as const;

// ---- states ---------------------------------------------------------------------------------------

export type Finding = "delivered" | "not_delivered" | "unclear";
export const FINDINGS: Finding[] = ["delivered", "not_delivered", "unclear"];
export type Status = "open" | "cancelled" | "missed" | "completed";
export const STATUSES: Status[] = ["open", "cancelled", "missed", "completed"];
export type Phase = "unknown" | "pledging" | "failed" | "funded" | "overdue" | "cancelled" | "missed" | "completed";
export const PHASES: Phase[] = ["unknown", "pledging", "failed", "funded", "overdue", "cancelled", "missed", "completed"];
/** The phases in which backers take money back. */
export const ENDED: Phase[] = ["failed", "cancelled", "missed", "completed"];
export type MilestoneState = "open" | "delivered" | "missed";
export type FeeTo = "creator" | "backers";

export const FINDING_WORD: Record<Finding, string> = { delivered: "delivered", not_delivered: "not delivered", unclear: "unclear" };
export const PHASE_WORD: Record<Phase, string> = {
  unknown: "no clock read",
  pledging: "taking pledges",
  failed: "failed its goal",
  funded: "funded",
  overdue: "overdue",
  cancelled: "cancelled",
  missed: "missed a milestone",
  completed: "completed",
};

/** Where a campaign stands, as the contract's _phase works it out, on any clock. */
export function phaseAt(
  c: { status: Status; pledgeBy: number; raisedAtto: string; goalAtto: string; grace: number; nextMilestone: number },
  milestones: { n: number; due: number; claims: number }[],
  now: number,
): Phase {
  if (c.status !== "open") return c.status;
  if (now < 0) return "unknown";
  if (now < c.pledgeBy) return "pledging";
  if (BigInt(c.raisedAtto) < BigInt(c.goalAtto)) return "failed";
  const m = milestones.find((x) => x.n === c.nextMilestone);
  if (!m) return "funded";
  if (now >= m.due + c.grace || m.claims >= MAX_CLAIMS) return "overdue";
  return "funded";
}

// ---- small readers shared by every page ---------------------------------------------------------------

/** A contract sentence as a sentence: capital first, full stop last. */
export function sentence(s: string): string {
  const t = String(s ?? "").trim();
  if (!t) return "";
  const first = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?]$/.test(first) ? first : first + ".";
}

/** 7 from "C7", 0 for anything else. */
export const idNumber = (id: string): number => {
  const m = /^[A-Z](\d+)$/.exec(String(id));
  return m ? Number(m[1]) : 0;
};

/** "C7" from "C7", "c7" or "7"; "" for anything else. */
export function parseCampaignId(raw: string): string {
  const m = /^\s*C?([1-9]\d{0,8})\s*$/i.exec(String(raw ?? ""));
  return m ? "C" + m[1] : "";
}

/** Python's str.strip(): the characters Python calls whitespace, at both ends. */
const PY_SPACE = "\t\n\v\f\r\x1c\x1d\x1e\x1f \x85\xa0                　";
export function pyStrip(s: string): string {
  let a = 0;
  let b = s.length;
  while (a < b && PY_SPACE.includes(s[a])) a++;
  while (b > a && PY_SPACE.includes(s[b - 1])) b--;
  return s.slice(a, b);
}

/** Python's len(): code points, not UTF-16 units. */
export const pyLen = (s: string): number => [...s].length;

const PRINTABLE_ASCII = /^[\x20-\x7e]*$/;

/** _text_problem: "" when the text may be stored, else why not. Printable ASCII on one line. */
export function textProblem(text: string, least: number, most: number, what: string): string {
  const n = pyLen(text);
  if (n < least || n > most) return what + " is " + least + " to " + most + " characters; this one is " + n;
  if (!PRINTABLE_ASCII.test(text)) return what + " is printable ASCII on one line";
  return "";
}

/** _number_arg: a whole number from a call argument, as a bigint; -1n otherwise. */
export function numberArg(raw: unknown): bigint {
  if (typeof raw === "boolean") return -1n;
  if (typeof raw === "bigint") return raw >= 0n ? raw : -1n;
  if (typeof raw === "number") return Number.isSafeInteger(raw) && raw >= 0 ? BigInt(raw) : -1n;
  if (typeof raw === "string") {
    const s = pyStrip(raw);
    return s.length <= 40 && /^[0-9]+$/.test(s) ? BigInt(s) : -1n;
  }
  return -1n;
}

const URL_SIGNS = ["-", ".", "_", "~", "/"];

/** _url_problem: "" when the address is plain: https, a lowercase host with a dot, letters, digits and - . _ ~ / only. */
export function urlProblem(url: string, most: number, what: string): string {
  if (pyLen(url) > most) return what + " is at most " + most + " characters; this one is " + pyLen(url);
  if (!url.startsWith(SCHEME)) return what + " starts with " + SCHEME;
  const rest = url.slice(SCHEME.length);
  let bare = rest;
  for (const sign of URL_SIGNS) bare = bare.split(sign).join("");
  if (!/^[\x00-\x7f]*$/.test(rest) || !(bare === "" || /^[A-Za-z0-9]+$/.test(bare))) return what + " uses only letters, digits and - . _ ~ / after " + SCHEME;
  const cut = rest.indexOf("/");
  const host = cut === -1 ? rest : rest.slice(0, cut);
  const path = cut === -1 ? "" : rest.slice(cut + 1);
  if (cut === -1 || !host.includes(".") || host !== host.toLowerCase() || host.startsWith(".") || host.endsWith("."))
    return what + " names a lowercase host such as updates.example, then a path";
  if (rest.includes("//") || ("/" + path + "/").includes("/./") || ("/" + path + "/").includes("/../")) return what + ' has no empty, "." or ".." segment';
  return "";
}

/** _prefix_problem: "" when the prefix names a whole directory of the creator's site. */
export function prefixProblem(prefix: string): string {
  const problem = urlProblem(prefix, MAX_PREFIX, "the update prefix");
  if (problem) return problem;
  if (!prefix.endsWith("/")) return "the update prefix ends with /, so it names a whole directory of pages: " + prefix;
  return "";
}

/** _under: the address names a page below the prefix, not the prefix itself. */
export const under = (url: string, prefix: string): boolean => url.startsWith(prefix) && url.length > prefix.length;

// ---- JSON as Python's json.loads reads it, with every number a whole bigint --------------------------------

export type Json = null | boolean | bigint | string | Json[] | Map<string, Json>;

/**
 * Parses JSON the way the contract's _loads does: strict JSON, no control character inside a string,
 * and a number with a fraction or an exponent (or NaN or Infinity) refused. Whole numbers come back as
 * bigints, so a due of any size reads exactly as Python reads it. Objects are Maps, the last of a
 * repeated key winning, as in a Python dict.
 */
export function parseJson(text: string): Json {
  let i = 0;
  const ws = () => {
    while (i < text.length && " \t\n\r".includes(text[i])) i++;
  };
  const bad = (): never => {
    throw new Error("not JSON");
  };
  const value = (): Json => {
    ws();
    const ch = text[i];
    if (ch === "{") {
      i++;
      const out = new Map<string, Json>();
      ws();
      if (text[i] === "}") {
        i++;
        return out;
      }
      for (;;) {
        ws();
        if (text[i] !== '"') bad();
        const key = str();
        ws();
        if (text[i++] !== ":") bad();
        out.set(key, value());
        ws();
        if (text[i] === ",") {
          i++;
          continue;
        }
        if (text[i++] === "}") return out;
        bad();
      }
    }
    if (ch === "[") {
      i++;
      const out: Json[] = [];
      ws();
      if (text[i] === "]") {
        i++;
        return out;
      }
      for (;;) {
        out.push(value());
        ws();
        if (text[i] === ",") {
          i++;
          continue;
        }
        if (text[i++] === "]") return out;
        bad();
      }
    }
    if (ch === '"') return str();
    if (text.startsWith("true", i)) {
      i += 4;
      return true;
    }
    if (text.startsWith("false", i)) {
      i += 5;
      return false;
    }
    if (text.startsWith("null", i)) {
      i += 4;
      return null;
    }
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i));
    if (!m) bad();
    if (m![2] || m![3]) throw new Error("a number with a fraction or an exponent");
    i += m![0].length;
    return BigInt(m![0]);
  };
  const str = (): string => {
    i++;
    let out = "";
    for (;;) {
      if (i >= text.length) bad();
      const ch = text[i++];
      if (ch === '"') return out;
      if (ch.charCodeAt(0) < 0x20) bad();
      if (ch !== "\\") {
        out += ch;
        continue;
      }
      const e = text[i++];
      const simple: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
      if (e in simple) out += simple[e];
      else if (e === "u" && /^[0-9a-fA-F]{4}$/.test(text.slice(i, i + 4))) {
        out += String.fromCharCode(parseInt(text.slice(i, i + 4), 16));
        i += 4;
      } else bad();
    }
  };
  const v = value();
  ws();
  if (i !== text.length) bad();
  return v;
}

export type Step = { text: string; share_bps: number; due: number };

/** _whole: a whole number from caller JSON: an int that is not a bool. -1n otherwise. */
const whole = (raw: Json | undefined): bigint => (typeof raw === "bigint" && raw >= 0n ? raw : -1n);

/** _milestones_problem: why not, or "" and the milestones as they will be stored. */
export function milestonesProblem(raw: string, pledgeBy: number): [string, Step[]] {
  if (pyLen(raw) > MAX_MILESTONES_JSON) return ["the milestones are at most " + MAX_MILESTONES_JSON + " characters of JSON", []];
  let table: Json;
  try {
    table = parseJson(raw);
  } catch {
    return ["the milestones are a JSON list " + MILESTONES_SHAPE + ", with no fraction in it", []];
  }
  if (!Array.isArray(table) || table.length < 1 || table.length > MAX_MILESTONES)
    return ["the milestones are a JSON list of 1 to " + MAX_MILESTONES + " objects " + MILESTONES_SHAPE, []];
  const out: Step[] = [];
  let total = 0n;
  let before = BigInt(pledgeBy);
  for (let k = 0; k < Math.min(table.length, MAX_MILESTONES); k++) {
    const item = table[k];
    const n = String(k + 1);
    if (!(item instanceof Map) || item.size !== 3 || !["text", "share_bps", "due"].every((key) => item.has(key))) return ["milestone " + n + " is an object with text, share_bps and due only", []];
    const text = item.get("text");
    if (typeof text !== "string") return ["milestone " + n + " gives its text as a string", []];
    const problem = textProblem(pyStrip(text), MIN_MILESTONE, MAX_MILESTONE, "milestone " + n + "'s text");
    if (problem) return [problem, []];
    const share = whole(item.get("share_bps"));
    if (share < 1n || share > BigInt(BPS)) return ["milestone " + n + "'s share_bps is a whole number from 1 to " + BPS, []];
    const due = whole(item.get("due"));
    if (due <= before)
      return [
        "milestone " + n + "'s due is a unix time after " + (k === 0 ? "the pledging deadline" : "the due of milestone " + k) + " (" + before + "); this one is " + due,
        [],
      ];
    if (due > BigInt(pledgeBy) + BigInt(MAX_SPAN))
      return ["milestone " + n + "'s due is at most " + MAX_SPAN + " seconds after the pledging deadline; this one is " + (due - BigInt(pledgeBy)), []];
    total += share;
    before = due;
    out.push({ text: pyStrip(text), share_bps: Number(share), due: Number(due) });
  }
  if (total !== BigInt(BPS)) return ["the shares add up to exactly " + BPS + " basis points; these add up to " + total, []];
  return ["", out];
}

/** The milestones as open_campaign takes them: JSON with exactly text, share_bps and due. */
export const milestonesJson = (steps: Step[]): string => JSON.stringify(steps.map((s) => ({ text: s.text, share_bps: s.share_bps, due: s.due })));

/** A refund as the contract's _refund_due works it out, O(1); the last backer takes what is left. */
export function refundDue(c: { raised: bigint; released: bigint; feePool: bigint; refunded: bigint; nRefunded: number; nBackers: number; undeliveredBps: number }, pledge: bigint): bigint {
  const pool = c.raised - c.released + c.feePool;
  if (c.nRefunded + 1 >= c.nBackers) return pool - c.refunded;
  return (pledge * BigInt(c.undeliveredBps)) / BigInt(BPS) + (c.raised > 0n ? (pledge * c.feePool) / c.raised : 0n);
}
