"use client";

import { useState } from "react";
import clsx from "clsx";
import { ArrowDown, ArrowSquareOut, ArrowUUpLeft, ArrowUp, ArrowsClockwise, Gift, PiggyBank, QrCode, Receipt, UsersThree, type Icon } from "@phosphor-icons/react";
import type { ActivityItem, ActivityKind } from "@/app/api/activity/route";
import { addressUrl, txUrl } from "@/lib/config";
import { clockTime, dayLabel, shortAddress, timeAgo } from "@/lib/format";
import { Avatar } from "./avatar";
import { Money } from "./money";
import { Sheet } from "./sheet";

const KIND_LABEL: Record<ActivityKind, string> = {
  payment: "Payment",
  invoice: "Invoice",
  request: "Payment request",
  split: "Split bill",
  pot: "Group pot",
  refund: "Refund",
  recurring: "Recurring payment",
  welcome: "Welcome bonus",
  transfer: "Transfer",
};

const KIND_ICON: Partial<Record<ActivityKind, Icon>> = {
  invoice: Receipt,
  request: QrCode,
  split: UsersThree,
  pot: PiggyBank,
  refund: ArrowUUpLeft,
  recurring: ArrowsClockwise,
  welcome: Gift,
};

export function itemTitle(i: ActivityItem): string {
  if (i.kind === "welcome") return "ioniq";
  if (i.counterpartyName) return `@${i.counterpartyName}`;
  if (i.kind === "pot") return "Group pot";
  return shortAddress(i.counterparty);
}

function ItemIcon({ item, size = 44 }: { item: ActivityItem; size?: number }) {
  const KindIcon = KIND_ICON[item.kind];
  if (item.counterpartyName && !KindIcon) return <Avatar name={item.counterpartyName} seed={item.counterparty} size={size} />;
  const I = KindIcon ?? (item.direction === "in" ? ArrowDown : ArrowUp);
  return (
    <span className="orb" style={{ width: size, height: size }}>
      <I size={size * 0.42} weight="bold" />
    </span>
  );
}

export function ActivityRow({ item, onClick, clock }: { item: ActivityItem; onClick?: () => void; clock?: boolean }) {
  const incoming = item.direction === "in";
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3.5 px-4 py-3 text-left active:bg-white/[0.03]">
      <ItemIcon item={item} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[17px] font-medium tracking-[-0.01em]">{itemTitle(item)}</div>
        <div className="truncate text-[14px] text-fg-2">{item.memo ?? KIND_LABEL[item.kind]}</div>
      </div>
      <div className="flex shrink-0 flex-col items-end">
        <Money units={BigInt(item.amount)} sign={incoming ? "+" : "-"} className={clsx(incoming ? "text-up" : "text-fg")} />
        <span className="text-[13px] text-fg-3">{clock ? clockTime(item.time) : timeAgo(item.time)}</span>
      </div>
    </button>
  );
}

/** Activity rows in matte cards; grouped by day (with sticky day headings) when `grouped`. Tap a row for its proof. */
export function ActivityList({ items, grouped = false }: { items: ActivityItem[]; grouped?: boolean }) {
  const [open, setOpen] = useState<ActivityItem | null>(null);
  const groups: [string, ActivityItem[]][] = [];
  for (const it of items) {
    const label = grouped ? dayLabel(it.time) : "";
    const last = groups.at(-1);
    if (last && last[0] === label) last[1].push(it);
    else groups.push([label, [it]]);
  }
  return (
    <>
      <div className="space-y-6">
        {groups.map(([label, list]) => (
          <section key={label || "all"}>
            {label && <h3 className="sticky top-[var(--sat)] z-10 -mx-5 bg-ground px-6 pt-1 pb-2 text-[15px] font-semibold text-fg-2">{label}</h3>}
            <div className="card rows overflow-hidden" style={{ ["--rule-inset" as string]: "74px" }}>
              {list.map((it) => (
                <ActivityRow key={it.id} item={it} clock={grouped} onClick={() => setOpen(it)} />
              ))}
            </div>
          </section>
        ))}
      </div>
      <ActivityDetail item={open} onClose={() => setOpen(null)} />
    </>
  );
}

function ActivityDetail({ item, onClose }: { item: ActivityItem | null; onClose: () => void }) {
  if (!item) return <Sheet open={false} onClose={onClose}>{null}</Sheet>;
  const incoming = item.direction === "in";
  const proof = txUrl(item.hash);
  const who = addressUrl(item.counterparty);
  return (
    <Sheet open onClose={onClose}>
      <div className="flex flex-col items-center pt-2 pb-1 text-center">
        <ItemIcon item={item} size={64} />
        <div className="mt-4 text-[15px] text-fg-2">{incoming ? `From ${itemTitle(item)}` : `To ${itemTitle(item)}`}</div>
        <Money units={BigInt(item.amount)} size="xl" sign={incoming ? "+" : "-"} className={clsx("mt-2", incoming && "text-up")} />
        {item.memo && <div className="mt-3 text-[17px]">“{item.memo}”</div>}
      </div>
      <dl className="card rows mt-6 overflow-hidden text-[15px]">
        <Row label="Type" value={KIND_LABEL[item.kind]} />
        <Row label="Date" value={new Date(item.time).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })} />
        <Row label="Fee" value="Free" />
        <Row
          label="Status"
          value={
            <span className="inline-flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-up" /> Completed
            </span>
          }
        />
      </dl>
      <div className="mt-4 grid gap-2">
        {proof ? (
          <a href={proof} target="_blank" rel="noreferrer" className="btn btn-secondary w-full">
            View proof of payment <ArrowSquareOut size={18} />
          </a>
        ) : (
          <div className="text-center text-[13px] text-fg-3">Proof ID {item.hash.slice(0, 10)}…{item.hash.slice(-6)}</div>
        )}
        {who && !item.counterpartyName && (
          <a href={who} target="_blank" rel="noreferrer" className="text-center text-[13px] text-fg-2">
            {shortAddress(item.counterparty)}
          </a>
        )}
      </div>
    </Sheet>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3.5">
      <dt className="text-fg-2">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
