"use client";

import { encodeFunctionData, formatUnits, zeroAddress, type Hex } from "viem";
import { ioniqAccountAbi } from "./abis";
import { EVERY_SECONDS, type AgentCard } from "./agent-types";
import { groupAbi, groupCall, newGroup } from "./groups";
import { createInvoice, type InvoiceRecord } from "./invoices";
import { payCall, sendWithPasskey, type Call, type Profile, type Stage } from "./ioniq";
import { sendWithSession, withinLimits, type SessionKey, type SessionStatus } from "./session";

/** What confirming a card does: the calls, how much it spends now, and where to go afterwards. */
export interface Plan {
  calls: Call[];
  spend: bigint;
  /** Calls to the account itself (other than payments) aren't open to the assistant's key. */
  passkeyOnly: boolean;
  href?: string;
}

export async function planCard(card: AgentCard, profile: Profile): Promise<Plan> {
  const me = profile.account;
  switch (card.kind) {
    case "pay":
      return { calls: [payCall(me, card.toAddress, BigInt(card.amount), card.note)], spend: BigInt(card.amount), passkeyOnly: false };
    case "request": {
      const { id, call } = createInvoice(me, card.fromAddress ?? zeroAddress, BigInt(card.amount), 0n, { v: 1, kind: "request", note: card.note });
      return { calls: [call], spend: 0n, passkeyOnly: false, href: `/pay/${id}` };
    }
    case "split": {
      const { salt, id } = newGroup("split", me);
      const data = encodeFunctionData({
        abi: groupAbi,
        functionName: "createSplit",
        args: [salt, me, card.people.map((p) => p.address), card.people.map((p) => BigInt(p.share)), card.note],
      });
      return { calls: [groupCall(data)], spend: 0n, passkeyOnly: false, href: `/split/${id}` };
    }
    case "pot": {
      const { salt, id } = newGroup("pot", me);
      const data = encodeFunctionData({ abi: groupAbi, functionName: "createPot", args: [salt, me, BigInt(card.goal), BigInt(card.deadline), card.name] });
      return { calls: [groupCall(data)], spend: 0n, passkeyOnly: false, href: `/pot/${id}` };
    }
    case "recurring": {
      const data = encodeFunctionData({
        abi: ioniqAccountAbi,
        functionName: "addSchedule",
        args: [card.toAddress, BigInt(card.amount), BigInt(EVERY_SECONDS[card.every]), 0n, card.times, card.note],
      });
      return { calls: [{ target: me, value: 0n, data }], spend: 0n, passkeyOnly: true, href: "/recurring" };
    }
    case "invoice": {
      const dueAt = BigInt(Math.floor(Date.now() / 1000) + card.dueDays * 86_400);
      const { id, call } = createInvoice(me, card.customerAddress ?? zeroAddress, BigInt(card.total), dueAt, {
        v: 1,
        kind: "invoice",
        number: await nextInvoiceNumber(profile),
        customer: card.customer,
        items: card.items.map((i) => ({ description: i.description, qty: i.qty, unitPrice: formatUnits(BigInt(i.unitPrice), 6) })),
        note: card.note,
      });
      return { calls: [call], spend: 0n, passkeyOnly: false, href: `/invoices/${id}` };
    }
  }
}

async function nextInvoiceNumber(profile: Profile) {
  let highest = 0;
  try {
    const res = await fetch(`/api/invoices?merchant=${profile.account}`);
    const { items } = (await res.json()) as { items?: InvoiceRecord[] };
    for (const r of items ?? []) {
      const m = r.meta.kind === "invoice" ? /^INV-(\d{1,9})$/i.exec(r.meta.number) : null;
      if (m) highest = Math.max(highest, Number(m[1]));
    }
  } catch {
    // A duplicate number is cosmetic: ids are random, so carry on.
  }
  return `INV-${String(highest + 1).padStart(4, "0")}`;
}

/** Whether this card goes through with one tap (the assistant's key) or needs Face ID. */
export function oneTap(plan: Plan, key: SessionKey | null, status: SessionStatus | null | undefined) {
  return Boolean(key) && !plan.passkeyOnly && withinLimits(status, plan.spend);
}

export async function runPlan(
  plan: Plan,
  profile: Profile,
  key: SessionKey | null,
  status: SessionStatus | null | undefined,
  onStage: (s: Stage) => void,
): Promise<Hex> {
  if (key && oneTap(plan, key, status)) return sendWithSession(profile, key, plan.calls, onStage);
  return sendWithPasskey(profile, plan.calls, onStage);
}
