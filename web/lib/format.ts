// How figures are printed: GEN amounts, shares, spans of time and instants. Pure, so the guide and the
// tests use the same words as the pages.

const ATTO = 10n ** 18n;

const toBig = (v: string | bigint | number): bigint => {
  if (typeof v === "bigint") return v;
  if (typeof v === "number") return Number.isFinite(v) ? BigInt(Math.trunc(v)) : 0n;
  return /^-?\d+$/.test(String(v).trim()) ? BigInt(String(v).trim()) : 0n;
};

/** "0.372": up to `decimals` places, trailing zeros dropped, no unit. */
export function genNumber(v: string | bigint | number, decimals = 4): string {
  const a = toBig(v);
  const neg = a < 0n;
  const x = neg ? -a : a;
  const whole = x / ATTO;
  let frac = (x % ATTO).toString().padStart(18, "0").slice(0, decimals).replace(/0+$/, "");
  // A positive amount that rounds to nothing is shown as the smallest step, never as zero.
  if (x > 0n && whole === 0n && !frac) frac = "0".repeat(decimals - 1) + "1";
  return `${neg ? "-" : ""}${whole.toString()}${frac ? "." + frac : ""}`;
}

/** "0.372 GEN". */
export const gen = (v: string | bigint | number, decimals = 4): string => `${genNumber(v, decimals)} GEN`;

/** "0.500": a fixed number of places, for the passbook's columns. */
export function genFixed(v: string | bigint | number, decimals = 3): string {
  const a = toBig(v);
  const neg = a < 0n;
  const x = neg ? -a : a;
  const scale = 10n ** BigInt(18 - decimals);
  const rounded = x / scale;
  const s = rounded.toString().padStart(decimals + 1, "0");
  return `${neg ? "−" : ""}${s.slice(0, -decimals)}.${s.slice(-decimals)}`;
}

/** "0.5" → 500000000000000000n; null when it is not a plain decimal of at most 18 places. */
export function parseGen(text: string): bigint | null {
  const s = String(text ?? "").trim();
  const m = /^(\d{1,12})(?:\.(\d{0,18}))?$/.exec(s) || /^\.(\d{1,18})$/.exec(s);
  if (!m) return null;
  if (m.length === 2) return BigInt(m[1].padEnd(18, "0"));
  return BigInt(m[1]) * ATTO + BigInt((m[2] ?? "").padEnd(18, "0") || "0");
}

/** "40%" for 4000 basis points; "12.5%" for 1250. */
export const pct = (bps: number): string => `${(Math.round(bps) / 100).toFixed(2).replace(/\.?0+$/, "")}%`;

/** "12 min", "1 h 5 min", "3 days": a span of seconds in words. */
export function span(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 && d < 7 ? `${d} days ${h % 24} h` : `${d} days`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** "14:05" when `at` falls within a day of `now`, else "3 Nov 14:05": the browser's own time zone. */
export function clockTime(at: number, now?: number): string {
  if (!at) return "—";
  const d = new Date(at * 1000);
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (now !== undefined && now > 0 && Math.abs(at - now) < 20 * 3600) return hm;
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${hm}`;
}

/** "3 Nov" and "14:05" on two lines: the passbook's date column. */
export function bookDate(at: number): { day: string; time: string } {
  if (!at) return { day: "—", time: "" };
  const d = new Date(at * 1000);
  return { day: `${pad(d.getDate())} ${MONTHS[d.getMonth()]}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

/** "in 12 min" or "12 min ago". */
export const relative = (at: number, now: number): string => (at >= now ? `in ${span(at - now)}` : `${span(now - at)} ago`);

export const shortAddress = (a: string): string => (a && a.length > 12 ? a.slice(0, 6) + "…" + a.slice(-4) : a);

/** The last segment of an address: "m1-done.html". */
export const pageName = (url: string): string => {
  const parts = String(url ?? "").split("/").filter(Boolean);
  return parts[parts.length - 1] ?? url;
};
