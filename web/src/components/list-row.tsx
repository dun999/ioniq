import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowSquareOut, CaretRight, type Icon } from "@phosphor-icons/react";

/** A settings-style row: glass icon, label, optional value, and a caret (or an outward arrow for other sites). */
export function ListRow({ icon: I, label, value, onClick, href, tone }: { icon: Icon; label: ReactNode; value?: ReactNode; onClick?: () => void; href?: string; tone?: "danger" }) {
  const external = Boolean(href && !href.startsWith("/"));
  const inner = (
    <>
      <span className="orb size-8">
        <I size={16} weight="bold" />
      </span>
      <span className={tone === "danger" ? "flex-1 text-[17px] text-down" : "flex-1 text-[17px]"}>{label}</span>
      {value && <span className="text-[15px] text-fg-2">{value}</span>}
      {external ? <ArrowSquareOut size={16} className="text-fg-3" /> : tone ? null : <CaretRight size={14} weight="bold" className="text-fg-3" />}
    </>
  );
  const cls = "press flex w-full items-center gap-3.5 px-4 py-3 text-left active:bg-white/[0.03]";
  if (href && !external) {
    return (
      <Link href={href} className={cls}>
        {inner}
      </Link>
    );
  }
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls}>
      {inner}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}
