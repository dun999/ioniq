"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Receipt } from "@phosphor-icons/react";
import { useProfile } from "@/components/ioniq-provider";
import { LoadState, StatusChip, useInvoices } from "@/components/invoices/records";
import { Money } from "@/components/money";
import { LargeTitle, TopBar } from "@/components/top-bar";
import { dateLabel } from "@/lib/invoices";

export default function Invoices() {
  const router = useRouter();
  const profile = useProfile();
  const query = useInvoices("merchant", profile.account);
  const invoices = query.data?.filter(r => r.meta.kind === "invoice");
  return <main className="flex flex-1 flex-col">
    <TopBar onBack={() => router.push("/me")} />
    <LargeTitle right={<Link aria-label="New invoice" href="/invoices/new" className="orb orb-white size-11"><Plus size={21} weight="bold" /></Link>}>Invoices</LargeTitle>
    {!invoices ? <LoadState error={query.error} retry={query.refetch} /> : invoices.length ? (
      <div className="card rows overflow-hidden">{invoices.map(r => r.meta.kind === "invoice" && <Link key={r.id} href={`/invoices/${r.id}`} className="flex items-center gap-3 px-4 py-4 active:bg-white/[0.03]">
        <div className="min-w-0 flex-1"><h2 className="truncate font-semibold">{r.meta.customer}</h2>
          <p className="mt-1 truncate text-[15px] text-fg-2">{r.meta.number}</p><p className="mt-1 text-[13px] text-fg-3">{dateLabel(r.createdAt)}</p></div>
        <div className="flex flex-col items-end gap-2"><Money units={BigInt(r.amount)} /><StatusChip status={r.status} /></div>
      </Link>)}</div>
    ) : <section className="card grid justify-items-center gap-3 px-5 py-9 text-center"><Receipt size={35} weight="light" /><h2 className="display text-[22px]">Your first invoice</h2><p className="text-[15px] text-fg-2">Bill a customer and track their payment here.</p><Link href="/invoices/new" className="btn btn-secondary mt-2">Create invoice</Link></section>}
  </main>;
}
