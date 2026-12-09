"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowsClockwise, Plus, ScanSmiley } from "@phosphor-icons/react";
import { encodeFunctionData, type Address } from "viem";
import { Avatar } from "@/components/avatar";
import { useProfile } from "@/components/ioniq-provider";
import { Money } from "@/components/money";
import { ProgressOverlay } from "@/components/progress";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { LargeTitle, TopBar } from "@/components/top-bar";
import { ioniqAccountAbi } from "@/lib/abis";
import { explain } from "@/lib/errors";
import { shortAddress } from "@/lib/format";
import { nameOf, sendWithPasskey, type Stage } from "@/lib/ioniq";
import { frequencyText, paymentDate, useRunDueSchedules, useSchedules } from "@/lib/recurring";

function Payee({ address }: { address: Address }) {
  const { data: name } = useQuery({ queryKey: ["nameOf", address], queryFn: () => nameOf(address), staleTime: 300_000 });
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={name} seed={address} />
      <span className="min-w-0 truncate text-[17px] font-semibold">{name ? `@${name}` : shortAddress(address)}</span>
    </div>
  );
}

export default function RecurringPage() {
  const profile = useProfile();
  const schedules = useSchedules(profile.account);
  useRunDueSchedules();
  const router = useRouter();
  const toast = useToast();
  const [selected, setSelected] = useState<bigint | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const current = schedules.data?.find(s => s.id === selected);
  const sorted = schedules.data?.slice().sort((a, b) =>
    Number(b.runsLeft > 0) - Number(a.runsLeft > 0) || Number(a.nextRun - b.nextRun));

  async function cancel() {
    if (!current || stage) return;
    setSelected(null);
    setStage("authorize");
    try {
      await sendWithPasskey(profile, [{
        target: profile.account, value: 0n,
        data: encodeFunctionData({ abi: ioniqAccountAbi, functionName: "cancelSchedule", args: [current.id] }),
      }], setStage);
      await schedules.refetch();
      toast("Recurring payment cancelled", "good");
    } catch (e) {
      toast(explain(e), "bad");
    } finally {
      setStage(null);
    }
  }

  return (
    <main className="flex flex-1 flex-col">
      <TopBar onBack={() => router.push("/me")} right={sorted?.length ? (
        <Link href="/recurring/new" aria-label="Set up a recurring payment" className="orb orb-white size-10"><Plus size={19} weight="bold" /></Link>
      ) : undefined} />
      <LargeTitle>Recurring payments</LargeTitle>
      {sorted === undefined ? (
        schedules.isError ? (
          <div className="card p-5">
            <p>Couldn’t load your recurring payments.</p>
            <button className="btn btn-secondary mt-4 px-5" onClick={() => void schedules.refetch()}>Try again</button>
          </div>
        ) : <div className="skeleton h-44 rounded-[22px]" aria-label="Loading recurring payments" />
      ) : sorted.length === 0 ? (
        <div className="card flex flex-col items-center px-5 py-9 text-center">
          <ArrowsClockwise size={36} weight="light" className="text-fg-2" />
          <h2 className="display mt-5 text-[22px]">No recurring payments yet</h2>
          <p className="mt-2 text-[15px] text-fg-2">Choose who to pay and how often.</p>
          <Link href="/recurring/new" className="btn btn-primary mt-6 px-5">Set up a recurring payment</Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {sorted.map(s => (
            <li key={String(s.id)} className="card rows overflow-hidden px-4">
              <div className="flex items-center justify-between gap-2 py-4">
                <Payee address={s.payee} />
                <Money units={s.amount} size="lg" />
              </div>
              <div className="flex items-center justify-between gap-3 py-3.5">
                <div>
                  <div className="text-[17px] font-medium">{frequencyText(s.interval)}</div>
                  <div className="mt-1 text-[15px] text-fg-2">{s.runsLeft} {s.runsLeft === 1 ? "payment" : "payments"} left</div>
                </div>
                {s.runsLeft > 0 && (
                  <button type="button" onClick={() => setSelected(s.id)} className="btn btn-secondary h-10 px-4 text-[15px]">Cancel</button>
                )}
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 py-3.5 text-[15px]">
                <span className="text-fg-2">Next payment</span>
                <span>{s.runsLeft ? paymentDate(s.nextRun) : "None scheduled"}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={Boolean(current)} onClose={() => setSelected(null)} title="Cancel this payment?">
        {current && <>
          <div className="flex items-center justify-between gap-2"><Payee address={current.payee} /><Money units={current.amount} size="lg" /></div>
          <p className="mt-4 text-[15px] text-fg-2">All remaining payments on this schedule will stop.</p>
          <button className="btn btn-primary mt-5 w-full" onClick={cancel}><ScanSmiley size={22} /> Cancel with Face ID</button>
        </>}
      </Sheet>
      <ProgressOverlay stage={stage} />
    </main>
  );
}
