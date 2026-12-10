"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LinkSimple, NotePencil } from "@phosphor-icons/react";
import { zeroAddress, type Hex } from "viem";
import { useProfile } from "@/components/ioniq-provider";
import { ShareLink, useInvoices } from "@/components/invoices/records";
import { Keypad, pressKey } from "@/components/keypad";
import { Money } from "@/components/money";
import { ProgressOverlay, SuccessScreen } from "@/components/progress";
import { TopBar } from "@/components/top-bar";
import { useToast } from "@/components/toast";
import { explain } from "@/lib/errors";
import { shortAddress, toUnits } from "@/lib/format";
import { createInvoice } from "@/lib/invoices";
import { sendWithPasskey, type Stage } from "@/lib/ioniq";

export default function RequestPage() {
  const profile = useProfile();
  const router = useRouter();
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [id, setId] = useState<Hex>();
  const [stage, setStage] = useState<Stage | null>(null);
  const units = toUnits(amount);
  // Watch the request once it exists. When someone pays it, the QR is done: celebrate on this screen.
  const watch = useInvoices("id", id, 3_000);
  const record = watch.data?.[0];

  async function create() {
    if (stage || !units) return;
    setStage("authorize");
    try {
      const request = createInvoice(profile.account, zeroAddress, units, 0n, { v: 1, kind: "request", note: note.trim() });
      await sendWithPasskey(profile, [request.call], setStage);
      setId(request.id);
    } catch (e) { toast(explain(e), "bad"); }
    finally { setStage(null); }
  }
  if (record?.status === "Paid") {
    const payer = record.paidByName ? `@${record.paidByName}` : record.paidBy ? shortAddress(record.paidBy) : "";
    return <SuccessScreen amount={<Money units={BigInt(record.amount)} size="hero" />} hash={record.paidHash ?? undefined} title="Payment received"
      rows={note.trim() ? [{ label: "Note", value: note.trim() }] : []} onDone={() => router.replace("/home")}>
      {payer ? <>from <strong className="text-fg">{payer}</strong></> : "Your request was paid"}
    </SuccessScreen>;
  }
  return <main className="flex flex-1 flex-col">
    <TopBar close title="Request money" onBack={() => router.push("/home")} />
    {id ? <>
      <section className="flex flex-1 flex-col items-center justify-center py-8 text-center">
        <h1 className="mb-3 text-[17px] text-fg-2">Your payment request</h1>
        <Money units={units} size="hero" />
        {note.trim() && <p className="mt-3 break-words text-fg-2">{note.trim()}</p>}
        {record?.status === "Cancelled"
          ? <p className="card mt-8 p-4 text-[15px] text-fg-2">This request was cancelled. Its link and QR code no longer work.</p>
          : <><div className="mt-8"><ShareLink id={id} share /></div>
            <p className="mt-5 flex items-center gap-2 text-[15px] text-fg-2" role="status"><span className="size-2 animate-pulse rounded-full bg-up" />Waiting for payment</p></>}
      </section>
      <button className="btn btn-secondary" onClick={() => router.replace("/home")}>Done</button>
    </> : <>
      <section className="flex flex-1 flex-col items-center justify-center py-8">
        <h1 className="mb-4 text-[17px] text-fg-2">How much are you requesting?</h1>
        <output aria-label="Amount" aria-live="polite" className={units ? "" : "text-fg-3"}><Money units={units} size="hero" /></output>
        <label className="mt-6 flex h-11 w-full max-w-[264px] items-center gap-2 rounded-full bg-white/[0.06] px-4">
          <NotePencil size={18} className="shrink-0 text-fg-3" />
          <input aria-label="Note" placeholder="Add a note" className="min-w-0 flex-1 text-[16px] outline-none placeholder:text-fg-3" value={note} onChange={e => setNote(e.target.value)} />
        </label>
      </section>
      <Keypad onKey={key => setAmount(v => pressKey(v, key))} />
      <button className="btn btn-primary mt-4" disabled={!units || !!stage} onClick={create}><LinkSimple size={21} />Create request</button>
    </>}
    <ProgressOverlay stage={stage} />
  </main>;
}
