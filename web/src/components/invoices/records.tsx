"use client";

import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/components/toast";
import { useState } from "react";
import { ArrowSquareOut, Copy, Export } from "@phosphor-icons/react";
import QRCode from "qrcode";
import { Sheet } from "@/components/sheet";
import { Money } from "@/components/money";
import { txUrl } from "@/lib/config";
import { shortAddress, toUnits } from "@/lib/format";
import { dateLabel, itemAmount, type InvoiceMeta, type InvoiceRecord } from "@/lib/invoices";

export function useInvoices(filter: "id" | "merchant", value: string | undefined, every = 15_000) {
  return useQuery({
    queryKey: ["invoices", filter, value],
    enabled: !!value,
    queryFn: async () => {
      const res = await fetch(`/api/invoices?${filter}=${encodeURIComponent(value!)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Couldn’t load invoices.");
      return data.items as InvoiceRecord[];
    },
    refetchInterval: every,
  });
}

export function LoadState({ error, retry }: { error: Error | null; retry: () => void }) {
  return error ? (
    <div className="card my-6 p-5" role="alert">
      <p>{error.message}</p><button className="btn btn-secondary mt-4" onClick={retry}>Try again</button>
    </div>
  ) : <div className="skeleton my-6 h-36 rounded-[22px]" aria-label="Loading invoice details" role="status" />;
}

export function StatusChip({ status }: { status: InvoiceRecord["status"] }) {
  return <span className={`inline-flex items-center rounded-full bg-white/[0.065] px-2.5 py-1 text-[13px] font-medium ${status === "Paid" ? "text-up" : "text-fg-2"}`}>{status}</span>;
}

export function PaidProof({ record }: { record: InvoiceRecord }) {
  if (record.status !== "Paid") return null;
  const url = record.paidHash && txUrl(record.paidHash);
  return <div className="mt-3 text-[15px] text-fg-2">
    Paid {dateLabel(record.paidAt)}
    {url ? <a className="mt-1 flex items-center justify-center gap-1 underline" target="_blank" rel="noreferrer" href={url}>Proof of payment <ArrowSquareOut /></a>
      : record.paidHash && <p title={record.paidHash}>Proof ID {shortAddress(record.paidHash)}</p>}
  </div>;
}

export function Items({ meta, amount }: { meta: InvoiceMeta; amount: string }) {
  return <div className="card overflow-hidden px-4">
    <table className="w-full table-fixed text-left">
      <caption className="sr-only">Invoice items</caption>
      <thead className="text-[13px] text-fg-2"><tr>
        <th className="py-3 font-medium">Item</th><th className="w-10 text-right font-medium">Qty</th><th className="w-23 text-right font-medium">Amount</th>
      </tr></thead>
      <tbody>{meta.items.map((item, i) => <tr key={i} className="border-t border-line align-top">
        <td className="py-3 pr-2 break-words">{item.description}<span className="mt-0.5 block text-[13px] text-fg-2"><Money units={toUnits(item.unitPrice)} className="text-[13px] font-normal" /> each</span></td>
        <td className="py-3 text-right">{item.qty}</td><td className="py-3 text-right"><Money units={itemAmount(item)} /></td>
      </tr>)}</tbody>
    </table>
    <div className="flex items-center justify-between border-t border-line py-4 font-semibold">Total <Money units={BigInt(amount)} /></div>
  </div>;
}

export function ShareLink({ id, compact = false, share = false }: { id: string; compact?: boolean; share?: boolean }) {
  const toast = useToast();
  const [manual, setManual] = useState(false);
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/pay/${id}`;
  const qr = useQuery({
    queryKey: ["invoice-qr", url], enabled: !!url, staleTime: Infinity,
    queryFn: () => QRCode.toString(url, { type: "svg", margin: 4, errorCorrectionLevel: "M" }),
  });
  async function copy() {
    try { await navigator.clipboard.writeText(url); toast("Link copied", "good"); }
    catch { setManual(true); }
  }
  async function send() {
    if (typeof navigator.share !== "function") { setManual(true); return; }
    try { await navigator.share({ title: "Payment request", url }); }
    catch (error) { if (!(error instanceof Error && error.name === "AbortError")) setManual(true); }
  }
  return <div className="flex flex-col items-center gap-4">
    {qr.data && <a href={url} aria-label="Open payment link" className="rounded-[18px] bg-white p-1">
      <img alt="Scan to open this payment link" width={compact ? 128 : 208} height={compact ? 128 : 208} src={`data:image/svg+xml,${encodeURIComponent(qr.data)}`} />
    </a>}
    <div className="flex w-full justify-center gap-2.5">
      <button onClick={copy} className={`btn ${share ? "btn-primary" : "btn-secondary"} ${compact ? "h-11" : ""}`}><Copy size={19} />Copy link</button>
      {share &&
        <button onClick={send} className="btn btn-secondary"><Export size={19} />Share</button>}
    </div>
    <Sheet open={manual} onClose={() => setManual(false)} title="Share payment link">
      <input className="field text-[16px]" aria-label="Payment link" value={url} readOnly autoFocus onFocus={e => e.target.select()} />
      <p className="mt-3 text-[15px] text-fg-2">Copy this link into a message to share it.</p>
    </Sheet>
  </div>;
}
