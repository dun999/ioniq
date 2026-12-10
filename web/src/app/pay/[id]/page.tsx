"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { ScanSmiley } from "@phosphor-icons/react";
import { zeroAddress, type Hex } from "viem";
import { useQueryClient } from "@tanstack/react-query";
import { Avatar } from "@/components/avatar";
import { useIoniq } from "@/components/ioniq-provider";
import { Items, LoadState, PaidProof, StatusChip, useInvoices } from "@/components/invoices/records";
import { Wordmark } from "@/components/logo";
import { Money } from "@/components/money";
import { ProgressOverlay, SuccessScreen } from "@/components/progress";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { ioniq } from "@/lib/config";
import { explain } from "@/lib/errors";
import { shortAddress } from "@/lib/format";
import { dateLabel, invoiceAction } from "@/lib/invoices";
import { approveCall, sendWithPasskey, type Stage } from "@/lib/ioniq";

export default function PayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { profile, ready, refresh } = useIoniq();
  const query = useInvoices("id", id);
  const cache = useQueryClient();
  const toast = useToast();
  const [stage, setStage] = useState<Stage | null>(null);
  const [success, setSuccess] = useState<Hex>();
  const [cancel, setCancel] = useState(false);
  const record = query.data?.[0];
  const mine = !!record && record.merchant.toLowerCase() === profile?.account.toLowerCase();
  const restricted = !!record && record.payer !== zeroAddress && record.payer.toLowerCase() !== profile?.account.toLowerCase();
  const merchant = record?.merchantName ? `@${record.merchantName}` : record ? shortAddress(record.merchant) : "";
  const amount = BigInt(record?.amount ?? "0");

  async function confirm(action: "pay" | "cancel") {
    if (!record || !profile || stage || record.status !== "Open") return;
    setCancel(false);
    setStage("authorize");
    try {
      const call = invoiceAction(record.id, action);
      const hash = await sendWithPasskey(profile, action === "pay" ? [approveCall(ioniq().invoices, amount), call] : [call], setStage);
      if (action === "pay") setSuccess(hash);
      refresh();
      await cache.invalidateQueries({ queryKey: ["invoices"] });
    } catch (e) { toast(explain(e), "bad"); void query.refetch(); }
    finally { setStage(null); }
  }
  function signIn() {
    sessionStorage.setItem("ioniq.returnTo", `/pay/${id}`);
    router.push("/");
  }
  const noun = record?.meta.kind === "invoice" ? "invoice" : "request";
  if (success) return <SuccessScreen amount={<Money units={amount} size="hero" />} hash={success} onDone={() => setSuccess(undefined)}>Paid to <strong className="text-fg">{merchant}</strong></SuccessScreen>;

  return <main className="flex min-h-full flex-col px-5 pt-[var(--sat)] pb-[max(var(--sab),20px)]">
    <header className="flex h-16 shrink-0 items-center justify-between"><Wordmark />{record && <StatusChip status={record.status} />}</header>
    {!record || !ready ? <LoadState error={query.error} retry={query.refetch} /> : <>
      <section className="flex flex-1 flex-col items-center justify-center py-9 text-center">
        <Avatar name={record.merchantName} seed={record.merchant} size={64} />
        <h1 className="display mt-4 break-all text-[24px]">{merchant}</h1>
        <p className="mt-1 text-[15px] text-fg-2">{record.meta.kind === "invoice" ? "sent an invoice for" : "requested"}</p>
        <div className="mt-5"><Money units={amount} size="hero" /></div>
        {record.meta.kind === "request" && record.meta.note && <p className="mt-4 max-w-full whitespace-pre-wrap break-words text-fg-2">{record.meta.note}</p>}
        {record.status !== "Open" && !mine && <p className="card mt-5 w-full p-4 text-[15px] text-fg-2" role="status">
          {record.status === "Paid"
            ? record.paidBy?.toLowerCase() === profile?.account.toLowerCase() ? <>You paid this {noun}. The link and QR code have expired.</>
            : <>This {noun} was already paid{record.paidByName ? <> by <strong className="text-fg">@{record.paidByName}</strong></> : ""}. The link and QR code have expired.</>
            : <>This {noun} was cancelled. The link and QR code have expired.</>}
        </p>}
        <PaidProof record={record} />
      </section>
      {record.meta.kind === "invoice" && <section className="mb-5">
        <div className="mb-3 px-1"><h2 className="break-words font-semibold">{record.meta.number}</h2><p className="break-words text-[15px] text-fg-2">For {record.meta.customer}{record.dueAt ? ` · Due ${dateLabel(record.dueAt)}` : ""}</p></div>
        <Items meta={record.meta} amount={record.amount} />
        {record.meta.note && <p className="mt-3 whitespace-pre-wrap break-words px-1 text-[15px] text-fg-2">{record.meta.note}</p>}
      </section>}
      {record.status === "Open" && <div className="grid gap-2.5">
        {mine ? <button className="btn btn-secondary" disabled={!!stage} onClick={() => setCancel(true)}>Cancel {noun}</button>
          : !profile ? <><button className="btn btn-primary" onClick={signIn}>Sign in to pay</button><button className="btn btn-secondary" onClick={signIn}>Create account</button></>
          : restricted ? <p className="card p-4 text-center text-[15px] text-fg-2">Only the customer named on this invoice can pay it.</p>
          : <><p className="mb-1 text-center text-[15px] text-fg-2">Confirm with Face ID · Fee: Free</p><button className="btn btn-primary" disabled={!!stage} onClick={() => confirm("pay")}><ScanSmiley size={22} />Pay <Money units={amount} /></button></>}
      </div>}
      <Sheet title={`Cancel this ${noun}?`} open={cancel} onClose={() => setCancel(false)}>
        <p className="mb-5 text-fg-2">People with this link will see that it was cancelled.</p>
        <button className="btn btn-primary w-full" onClick={() => confirm("cancel")}>Cancel {noun}</button>
      </Sheet>
    </>}
    <ProgressOverlay stage={stage} />
  </main>;
}
