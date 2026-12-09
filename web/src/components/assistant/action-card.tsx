"use client";

import Link from "next/link";
import clsx from "clsx";
import {
  ArrowsClockwise,
  ArrowUpRight,
  CheckCircle,
  HandCoins,
  PiggyBank,
  Receipt,
  ScanSmiley,
  UsersThree,
  type Icon,
} from "@phosphor-icons/react";
import { Avatar } from "@/components/avatar";
import { Money } from "@/components/money";
import { EVERY_LABEL, type AgentCard } from "@/lib/agent-types";
import { txUrl } from "@/lib/config";
import { formatUsd } from "@/lib/format";
import type { Stage } from "@/lib/ioniq";

export type CardState =
  | { phase: "idle" }
  | { phase: "busy"; stage: Stage | null }
  | { phase: "done"; hash: string; href?: string }
  | { phase: "dismissed" };

const META: Record<AgentCard["kind"], { label: string; icon: Icon; verb: string; done: string }> = {
  pay: { label: "Payment", icon: ArrowUpRight, verb: "Pay", done: "Paid" },
  request: { label: "Request", icon: HandCoins, verb: "Create request", done: "Request ready" },
  split: { label: "Split a bill", icon: UsersThree, verb: "Send split", done: "Split sent" },
  pot: { label: "Group pot", icon: PiggyBank, verb: "Start pot", done: "Pot started" },
  recurring: { label: "Recurring payment", icon: ArrowsClockwise, verb: "Set up", done: "Scheduled" },
  invoice: { label: "Invoice", icon: Receipt, verb: "Create invoice", done: "Invoice ready" },
};

const STAGE: Record<Stage, string> = { authorize: "Waiting for Face ID", sending: "Sending", confirming: "Confirming" };

export function cardAmount(card: AgentCard): bigint {
  switch (card.kind) {
    case "pay":
    case "request":
    case "recurring":
      return BigInt(card.amount);
    case "split":
    case "invoice":
      return BigInt(card.total);
    case "pot":
      return BigInt(card.goal);
  }
}

export function ActionCard({
  card,
  state,
  oneTap,
  onConfirm,
  onDismiss,
}: {
  card: AgentCard;
  state: CardState;
  oneTap: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  const meta = META[card.kind];
  const I = meta.icon;
  const amount = cardAmount(card);
  const verb = card.kind === "pay" ? `Pay ${formatUsd(amount)}` : meta.verb;
  const done = state.phase === "done";
  const proof = done ? txUrl(state.hash) : undefined;

  return (
    <div className={clsx("card overflow-hidden", state.phase === "dismissed" && "opacity-45")}>
      <div className="flex items-center gap-3 px-4 pt-4">
        <span className="orb size-8">
          <I size={16} weight="bold" />
        </span>
        <span className="flex-1 text-[15px] font-medium text-fg-2">{meta.label}</span>
        {done && (
          <span className="flex items-center gap-1 text-[15px] font-medium text-up">
            <CheckCircle size={18} weight="fill" /> {meta.done}
          </span>
        )}
        {state.phase === "dismissed" && <span className="text-[15px] text-fg-3">Dismissed</span>}
      </div>

      <div className="px-4 pt-3 pb-4">
        <Money units={amount} size="xl" />
        {card.kind === "pot" && <p className="mt-1 text-[15px] text-fg-2">goal for {card.name}</p>}
        {card.kind === "split" && <p className="mt-1 text-[15px] text-fg-2">{card.note || "Shared bill"}</p>}
      </div>

      <div className="rows border-t border-line">
        <Details card={card} />
      </div>

      {state.phase === "idle" || state.phase === "busy" ? (
        <div className="px-4 pt-1 pb-4">
          <button type="button" className="btn btn-primary w-full" disabled={state.phase === "busy"} onClick={onConfirm}>
            {state.phase === "busy" ? (
              <>
                <Spinner /> {state.stage ? STAGE[state.stage] : "Getting ready"}
              </>
            ) : (
              <>
                {!oneTap && <ScanSmiley size={22} />} {verb}
              </>
            )}
          </button>
          <div className="mt-2.5 flex items-center justify-between px-1">
            <span className="text-[13px] text-fg-3">{oneTap ? "One tap, within your assistant limit" : "You'll confirm with Face ID"}</span>
            {state.phase === "idle" && (
              <button type="button" onClick={onDismiss} className="py-1 pl-3 text-[15px] font-medium text-fg-2">
                Not now
              </button>
            )}
          </div>
        </div>
      ) : done ? (
        <div className="flex items-center justify-between border-t border-line px-4 py-3">
          {proof ? (
            <a href={proof} target="_blank" rel="noreferrer" className="text-[15px] font-medium text-fg-2">
              Proof of payment
            </a>
          ) : (
            <span className="text-[13px] text-fg-3">
              Proof ID {state.hash.slice(0, 8)}…{state.hash.slice(-4)}
            </span>
          )}
          {state.href && (
            <Link href={state.href} className="text-[15px] font-semibold">
              Open
            </Link>
          )}
        </div>
      ) : null}
    </div>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3 text-[15px]">
      <span className="shrink-0 text-fg-2">{label}</span>
      <span className="min-w-0 truncate text-right font-medium">{children}</span>
    </div>
  );
}

function Person({ name, seed }: { name: string; seed: string }) {
  return (
    <span className="flex items-center justify-end gap-2">
      <Avatar name={name} seed={seed} size={24} />@{name}
    </span>
  );
}

function Details({ card }: { card: AgentCard }) {
  switch (card.kind) {
    case "pay":
      return (
        <>
          <Line label="To">
            <Person name={card.to} seed={card.toAddress} />
          </Line>
          {card.note && <Line label="For">{card.note}</Line>}
          <Line label="Fee">Free</Line>
        </>
      );
    case "request":
      return (
        <>
          <Line label="From">{card.from ? <Person name={card.from} seed={card.fromAddress!} /> : "Anyone with the link"}</Line>
          {card.note && <Line label="For">{card.note}</Line>}
        </>
      );
    case "split":
      return (
        <>
          {card.people.map((p) => (
            <div key={p.address} className="flex items-center gap-2.5 px-4 py-2.5 text-[15px]">
              <Avatar name={p.name} seed={p.address} size={28} />
              <span className="min-w-0 flex-1 truncate font-medium">@{p.name}</span>
              <span className="text-fg-2">owes {formatUsd(BigInt(p.share))}</span>
            </div>
          ))}
          {BigInt(card.myShare) > 0n && <Line label="Your part">{formatUsd(BigInt(card.myShare))}</Line>}
        </>
      );
    case "pot":
      return (
        <>
          <Line label="Money goes to">You</Line>
          <Line label="Closes">{new Date(card.deadline * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</Line>
        </>
      );
    case "recurring":
      return (
        <>
          <Line label="To">
            <Person name={card.to} seed={card.toAddress} />
          </Line>
          <Line label="How often">{EVERY_LABEL[card.every]}</Line>
          <Line label="Payments">{card.times}, starting now</Line>
          {card.note && <Line label="For">{card.note}</Line>}
        </>
      );
    case "invoice":
      return (
        <>
          <Line label="Bill to">{card.customerName ? <Person name={card.customerName} seed={card.customerAddress!} /> : card.customer}</Line>
          {card.items.map((it, i) => (
            <Line key={i} label={it.qty > 1 ? `${it.qty} × ${it.description}` : it.description}>
              {formatUsd(BigInt(it.unitPrice) * BigInt(it.qty))}
            </Line>
          ))}
          <Line label="Due">in {card.dueDays} days</Line>
        </>
      );
  }
}

function Spinner() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 animate-spin" aria-hidden>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
