import { formatUnits, parseUnits } from "viem";

export const DECIMALS = 6;

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 12500000n -> "$12.50" */
export function formatUsd(units: bigint): string {
  return usd.format(Number(formatUnits(units, DECIMALS)));
}

/** "$12.50" split so the cents can be styled smaller. */
export function splitUsd(units: bigint): { whole: string; cents: string } {
  const s = formatUsd(units < 0n ? -units : units);
  const [whole, cents = "00"] = s.split(".");
  return { whole: whole!, cents };
}

/** "12.5" -> 12500000n; invalid input -> 0n */
export function toUnits(amount: string): bigint {
  try {
    return parseUnits(amount || "0", DECIMALS);
  } catch {
    return 0n;
  }
}

export function shortAddress(a: string): string {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

export function timeAgo(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 45) return "Just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function dayLabel(ms: number): string {
  const d = new Date(ms);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
}

/** Turns a free-typed name into a valid @username candidate. */
export function cleanUsername(v: string): string {
  return v.toLowerCase().replace(/^@/, "").replace(/[^a-z0-9_]/g, "").slice(0, 20);
}

export const isValidUsername = (v: string) => /^[a-z0-9_]{3,20}$/.test(v);

/** "2:14 PM" */
export function clockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/** "$25" for whole dollars, "$12.50" otherwise: for limits and other round figures in running text. */
export function shortUsd(units: bigint): string {
  return units % 1_000_000n === 0n ? `$${(units / 1_000_000n).toLocaleString("en-US")}` : formatUsd(units);
}
