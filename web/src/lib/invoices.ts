import { bytesToHex, encodeAbiParameters, encodeFunctionData, keccak256, type Address, type Hex } from "viem";
import { ioniqInvoicesAbi } from "./abis";
import { ioniq } from "./config";
import { toUnits } from "./format";
import type { Call } from "./ioniq";

export interface InvoiceItem {
  description: string;
  qty: number;
  unitPrice: string; // Decimal dollars as entered, never a floating-point amount.
}
export interface InvoiceMeta {
  v: 1;
  kind: "invoice";
  number: string;
  customer: string;
  items: InvoiceItem[];
  note: string;
}
export type Meta = InvoiceMeta | { v: 1; kind: "request"; note: string };
export interface InvoiceRecord {
  id: Hex;
  merchant: Address;
  merchantName: string;
  payer: Address;
  amount: string;
  createdAt: number;
  dueAt: number;
  paidAt: number;
  status: "Open" | "Paid" | "Cancelled";
  paidHash: Hex | null;
  /** Who paid, from the InvoicePaid event (null while unpaid). */
  paidBy: Address | null;
  paidByName: string;
  meta: Meta;
}

export const validInvoiceId = (value: string): value is Hex => /^0x[\da-f]{64}$/i.test(value);
export const validPrice = (value: string) => /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value);
export const itemAmount = (item: InvoiceItem) => BigInt(item.qty) * toUnits(item.unitPrice);
export const dateLabel = (seconds: number) => new Date(seconds * 1000).toLocaleDateString("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});

// The amount in storage is authoritative. Never present unverified line items as a bill.
export function parseMeta(raw: string, amount: bigint): Meta {
  try {
    const m = JSON.parse(raw);
    if (m?.v === 1 && m.kind === "invoice" && typeof m.number === "string" && typeof m.customer === "string" &&
      Array.isArray(m.items) && m.items.length && m.items.every((i: InvoiceItem) =>
        i && typeof i.description === "string" && Number.isSafeInteger(i.qty) && i.qty > 0 &&
        typeof i.unitPrice === "string" && validPrice(i.unitPrice)) &&
      m.items.reduce((sum: bigint, i: InvoiceItem) => sum + itemAmount(i), 0n) === amount) {
      return { v: 1, kind: "invoice", customer: m.customer, number: m.number, items: m.items, note: typeof m.note === "string" ? m.note : "" };
    }
    return { v: 1, kind: "request", note: typeof m?.note === "string" ? m.note : typeof m?.title === "string" ? m.title : "" };
  } catch {
    return { v: 1, kind: "request", note: "" };
  }
}

export function createInvoice(merchant: Address, payer: Address, amount: bigint, dueAt: bigint, meta: Meta) {
  if (amount <= 0n || amount >= 1n << 128n) throw new Error("Enter a valid total above zero.");
  const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  const id = keccak256(encodeAbiParameters([{ type: "string" }, { type: "address" }, { type: "bytes32" }], ["ioniq.invoice", merchant, salt]));
  const data = encodeFunctionData({ abi: ioniqInvoicesAbi, functionName: "create", args: [salt, amount, dueAt, payer, JSON.stringify(meta)] });
  if (data.length > 20_000) throw new Error("This invoice is too long. Shorten the descriptions or note.");
  return { id, call: { target: ioniq().invoices, value: 0n, data } satisfies Call };
}

export function invoiceAction(id: Hex, action: "pay" | "cancel"): Call {
  return { target: ioniq().invoices, value: 0n, data: encodeFunctionData({ abi: ioniqInvoicesAbi, functionName: action, args: [id] }) };
}
