import clsx from "clsx";
import { splitUsd } from "@/lib/format";

const SIZES = {
  hero: "text-[56px]",
  xl: "text-[44px]",
  lg: "text-[28px]",
  md: "text-[17px] tracking-[-0.01em]",
} as const;

/**
 * "$1,234.56". At large sizes the dollar sign and cents are set smaller and lighter, so the whole number
 * reads first, the way it's printed on a cheque. A true minus sign, never a hyphen.
 */
export function Money({ units, size = "md", sign, className }: { units: bigint; size?: keyof typeof SIZES; sign?: "+" | "-"; className?: string }) {
  const { whole, cents } = splitUsd(units);
  const big = size !== "md";
  const digits = whole.replace(/^\$/, "");
  const prefix = sign === "-" ? "−" : sign === "+" ? "+" : "";
  return (
    <span className={clsx(big ? "figure" : "font-semibold", "whitespace-nowrap", SIZES[size], className)}>
      <span className={clsx(big && "mr-[0.04em] align-[0.42em] text-[0.5em] opacity-55")}>
        {prefix}$
      </span>
      {digits}
      <span className={clsx(big && "ml-[0.02em] align-[0.42em] text-[0.5em] opacity-55")}>.{cents}</span>
    </span>
  );
}
