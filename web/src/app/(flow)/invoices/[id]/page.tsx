"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { DownloadSimple } from "@phosphor-icons/react";
import { Avatar } from "@/components/avatar";
import { Items, LoadState, PaidProof, ShareLink, StatusChip, useInvoices } from "@/components/invoices/records";
import { TopBar } from "@/components/top-bar";
import { shortAddress } from "@/lib/format";
import { dateLabel } from "@/lib/invoices";
import { Money } from "@/components/money";

export default function InvoiceDetails({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const query = useInvoices("id", id);
  const record = query.data?.[0];
  const meta = record?.meta;
  return <main>
    <TopBar title="Invoice" onBack={() => router.push("/invoices")} />
    {!record || !meta ? <LoadState error={query.error} retry={query.refetch} /> : <>
      <div className="mt-5 flex items-center justify-between gap-2"><h1 className="display min-w-0 break-words text-[32px]">{meta.kind === "invoice" ? meta.number : "Payment request"}</h1><StatusChip status={record.status} /></div>
      <div className="my-5 flex items-center gap-3"><Avatar name={record.merchantName} seed={record.merchant} /><div><p className="text-[13px] text-fg-2">From</p><p className="font-semibold">{record.merchantName ? `@${record.merchantName}` : shortAddress(record.merchant)}</p></div></div>
      <dl className="mb-5 grid grid-cols-2 gap-3 border-y border-line py-4 text-[15px]">
        {meta.kind === "invoice" && <div className="col-span-2"><dt className="text-fg-2">Bill to</dt><dd className="break-words font-medium">{meta.customer}</dd></div>}
        <div><dt className="text-fg-2">Issued</dt><dd>{dateLabel(record.createdAt)}</dd></div>
        <div><dt className="text-fg-2">Due</dt><dd>{record.dueAt ? dateLabel(record.dueAt) : "No due date"}</dd></div>
      </dl>
      {meta.kind === "invoice" ? <Items meta={meta} amount={record.amount} /> : <Money units={BigInt(record.amount)} size="xl" />}
      {meta.note && <p className="my-4 whitespace-pre-wrap break-words px-1 text-[15px] text-fg-2">{meta.note}</p>}
      <section className="mt-6 text-center">
        {record.status === "Open" && <ShareLink id={id} compact />}
        <PaidProof record={record} />
        <a className="btn btn-primary mt-5 w-full" href={`/api/invoices/${id}/pdf`} download><DownloadSimple size={20} />Download PDF</a>
      </section>
    </>}
  </main>;
}
