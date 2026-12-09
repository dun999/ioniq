"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Plus, Receipt, TrashSimple } from "@phosphor-icons/react";
import { zeroAddress, type Address } from "viem";
import { useQueryClient } from "@tanstack/react-query";
import { useProfile } from "@/components/ioniq-provider";
import { useInvoices } from "@/components/invoices/records";
import { Money } from "@/components/money";
import { ProgressOverlay } from "@/components/progress";
import { LargeTitle, TopBar } from "@/components/top-bar";
import { useToast } from "@/components/toast";
import { explain } from "@/lib/errors";
import { isValidUsername } from "@/lib/format";
import { createInvoice, itemAmount, validPrice } from "@/lib/invoices";
import { resolveName, sendWithPasskey, type Stage } from "@/lib/ioniq";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid min-w-0 gap-1.5"><span className="pl-1 text-[15px] text-fg-2">{label}</span>{children}</label>;
}
const blank = (key: number) => ({ key, description: "", qty: "1", unitPrice: "" });

export default function NewInvoice() {
  const router = useRouter();
  const profile = useProfile();
  const toast = useToast();
  const cache = useQueryClient();
  const previous = useInvoices("merchant", profile.account);
  const [number, setNumber] = useState<string>();
  const [customer, setCustomer] = useState("");
  const [username, setUsername] = useState("");
  const [due, setDue] = useState("");
  const [note, setNote] = useState("");
  const [rows, setRows] = useState([blank(0)]);
  const nextKey = useRef(1);
  const [stage, setStage] = useState<Stage | null>(null);
  const highest = previous.data?.reduce((max, r) => {
    const match = r.meta.kind === "invoice" && /^INV-(\d{1,9})$/i.exec(r.meta.number);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  const invoiceNumber = number ?? (highest === undefined ? "" : `INV-${String(highest + 1).padStart(4, "0")}`);
  const items = rows.map(r => ({ description: r.description.trim(), qty: Number(r.qty), unitPrice: r.unitPrice.trim() }));
  const validAmount = (i: typeof items[number]) => Number.isSafeInteger(i.qty) && i.qty > 0 && validPrice(i.unitPrice);
  const total = items.reduce((sum, i) => sum + (validAmount(i) ? itemAmount(i) : 0n), 0n);
  const valid = invoiceNumber.trim() && customer.trim() && items.every(i => i.description && validAmount(i)) && total > 0n;

  function update(key: number, field: "description" | "qty" | "unitPrice", value: string) {
    setRows(rows => rows.map(r => r.key === key ? { ...r, [field]: value } : r));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || stage) return;
    setStage("authorize");
    try {
      let payer: Address = zeroAddress;
      if (username.trim()) {
        const name = username.trim().replace(/^@/, "").toLowerCase();
        if (!isValidUsername(name)) throw new Error("Enter a valid customer @username.");
        const account = await resolveName(name);
        if (!account) throw new Error(`No one on ioniq is called @${name} yet.`);
        if (account.toLowerCase() === profile.account.toLowerCase()) throw new Error("Choose a customer other than yourself.");
        payer = account;
      }
      const dueAt = due ? BigInt(Date.parse(`${due}T00:00:00Z`) / 1000) : 0n;
      if (dueAt < 0n) throw new Error("Enter a valid due date.");
      const invoice = createInvoice(profile.account, payer, total, dueAt, {
        v: 1, kind: "invoice", number: invoiceNumber.trim(), customer: customer.trim(), items, note: note.trim(),
      });
      await sendWithPasskey(profile, [invoice.call], setStage);
      void cache.invalidateQueries({ queryKey: ["invoices", "merchant", profile.account] });
      router.replace(`/invoices/${invoice.id}`);
    } catch (e) { toast(explain(e), "bad"); setStage(null); }
  }
  return <main>
    <TopBar close title="Invoices" onBack={() => router.push("/invoices")} />
    <LargeTitle>New invoice</LargeTitle>
    <form onSubmit={submit} className="grid gap-5">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Invoice number"><input className="field" placeholder="INV-0001" required value={invoiceNumber} onChange={e => setNumber(e.target.value)} /></Field>
        <Field label="Due date"><input type="date" aria-label="Due date" className="field min-w-0 px-3" value={due} onChange={e => setDue(e.target.value)} /></Field>
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-[17px] font-semibold">Bill to</legend>
        <input aria-label="Customer name" autoComplete="organization" className="field" placeholder="Customer name" required value={customer} onChange={e => setCustomer(e.target.value)} />
        <input aria-label="Customer username" className="field" autoCapitalize="none" spellCheck={false} placeholder="@username (optional)" value={username} onChange={e => setUsername(e.target.value)} />
        <p className="pl-1 text-[13px] text-fg-2">Add a username if only this customer may pay.</p>
      </fieldset>
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Line items</h2>
          <button className="flex h-11 items-center gap-1.5 px-2 text-[15px]" type="button" onClick={() => setRows([...rows, blank(nextKey.current++)])}><Plus size={16} />Add item</button>
        </div>
        <div className="grid gap-3">{rows.map((r, index) => <fieldset key={r.key} className="card p-3.5">
          <legend className="sr-only">Item {index + 1}</legend>
          <div className="flex items-center gap-2 border-b border-line pb-2">
            <input className="h-10 min-w-0 flex-1 px-1 placeholder:text-fg-3" required aria-label={`Item ${index + 1} description`} placeholder="Item description" value={r.description} onChange={e => update(r.key, "description", e.target.value)} />
            {rows.length > 1 && <button type="button" aria-label={`Remove item ${index + 1}`} className="grid size-10 place-items-center text-fg-2" onClick={() => setRows(rows.filter(item => item.key !== r.key))}><TrashSimple size={19} /></button>}
          </div>
          <div className="mt-3 grid grid-cols-[1fr_1.4fr] gap-4">
            <Field label="Quantity"><input className="field h-10 bg-raised" inputMode="numeric" pattern="[0-9]+" required value={r.qty} onChange={e => update(r.key, "qty", e.target.value)} /></Field>
            <Field label="Unit price ($)"><input className="field h-10 bg-raised" inputMode="decimal" required placeholder="0.00" value={r.unitPrice} onChange={e => update(r.key, "unitPrice", e.target.value)} /></Field>
          </div>
        </fieldset>)}</div>
      </section>
      <Field label="Note (optional)"><input className="field" placeholder="Add a note to the invoice" value={note} onChange={e => setNote(e.target.value)} /></Field>
      <div className="flex items-center justify-between border-t border-line px-1 pt-5"><span className="font-semibold">Total</span><output aria-live="polite"><Money units={total} size="lg" /></output></div>
      <button className="btn btn-primary" disabled={!valid || !!stage}><Receipt size={20} />Create invoice</button>
    </form>
    <ProgressOverlay stage={stage} />
  </main>;
}
