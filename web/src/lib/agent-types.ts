import type { Address } from "viem";

/**
 * What the assistant can propose. It never moves money itself: the server turns the model's tool calls into these
 * cards (with every @name already resolved), and the person confirms each one in the app. Amounts are in units
 * (6 decimals) as decimal strings, so they survive JSON.
 */
export type AgentCard =
  | { id: string; kind: "pay"; to: string; toAddress: Address; amount: string; note: string }
  | { id: string; kind: "request"; amount: string; note: string; from?: string; fromAddress?: Address }
  | {
      id: string;
      kind: "split";
      total: string;
      note: string;
      /** The people who owe, each with their share. The organizer is the payee and isn't listed. */
      people: { name: string; address: Address; share: string }[];
      /** The organizer's own part when they're in on it (not collected). */
      myShare: string;
    }
  | { id: string; kind: "pot"; name: string; goal: string; deadline: number }
  | {
      id: string;
      kind: "recurring";
      to: string;
      toAddress: Address;
      amount: string;
      every: Every;
      times: number;
      note: string;
    }
  | {
      id: string;
      kind: "invoice";
      customer: string;
      customerName?: string;
      customerAddress?: Address;
      items: { description: string; qty: number; unitPrice: string }[];
      total: string;
      dueDays: number;
      note: string;
    };

export type Every = "week" | "month" | "2min";

export const EVERY_SECONDS: Record<Every, number> = { week: 7 * 86_400, month: 30 * 86_400, "2min": 120 };
export const EVERY_LABEL: Record<Every, string> = { week: "Every week", month: "Every month", "2min": "Every 2 minutes" };

/** A card the assistant made earlier, sent back so the model sees its own tool call and what came of it. */
export interface AgentCardEcho {
  tool: string;
  args: Record<string, unknown>;
  outcome: "confirmed" | "dismissed" | "pending";
}

export interface AgentMessage {
  role: "user" | "assistant";
  content: string;
  cards?: AgentCardEcho[];
}

export const AGENT_TOOLS = ["pay", "request_money", "split_bill", "start_pot", "schedule_payment", "create_invoice"] as const;

const dollars = (units: string) => Number(BigInt(units)) / 1e6;

/** The tool call that produced `card`, rebuilt for the conversation history. */
export function cardToTool(card: AgentCard): { tool: (typeof AGENT_TOOLS)[number]; args: Record<string, unknown> } {
  switch (card.kind) {
    case "pay":
      return { tool: "pay", args: { username: card.to, amount: dollars(card.amount), note: card.note } };
    case "request":
      return { tool: "request_money", args: { amount: dollars(card.amount), note: card.note, ...(card.from ? { from_username: card.from } : {}) } };
    case "split":
      return {
        tool: "split_bill",
        args: { total: dollars(card.total), note: card.note, usernames: card.people.map((p) => p.name), include_me: BigInt(card.myShare) > 0n },
      };
    case "pot":
      return { tool: "start_pot", args: { name: card.name, goal: dollars(card.goal), days: Math.max(1, Math.round((card.deadline * 1000 - Date.now()) / 86_400_000)) } };
    case "recurring":
      return { tool: "schedule_payment", args: { username: card.to, amount: dollars(card.amount), every: card.every, times: card.times, note: card.note } };
    case "invoice":
      return {
        tool: "create_invoice",
        args: {
          customer: card.customer,
          ...(card.customerName ? { customer_username: card.customerName } : {}),
          items: card.items.map((i) => ({ description: i.description, qty: i.qty, unit_price: dollars(i.unitPrice) })),
          due_days: card.dueDays,
          note: card.note,
        },
      };
  }
}

/** Compact activity the app already has, sent so the assistant can answer "how much did I spend…". */
export interface AgentActivity {
  time: number;
  direction: "in" | "out";
  amount: string;
  who?: string;
  kind: string;
  memo?: string;
}

export interface AgentRequest {
  account: Address;
  messages: AgentMessage[];
  activity: AgentActivity[];
  /** The person's local calendar, so "today" and "this month" mean what they mean to them. */
  clock: { now: number; startOfDay: number; startOfMonth: number; label: string };
  /** What the assistant may send without Face ID right now, if it's on. */
  limits?: { perTx: string; remainingToday: string } | null;
}

export interface AgentResponse {
  reply: string;
  cards: AgentCard[];
}
