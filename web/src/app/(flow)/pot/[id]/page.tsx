"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { encodeFunctionData } from "viem";
import { CalendarBlank } from "@phosphor-icons/react";
import { useBalance, useProfile } from "@/components/ioniq-provider";
import { AmountEntry, GroupLoading, PersonRow, ProgressBar, useGroupData, useGroupPayment } from "@/components/groups/shared";
import { Money } from "@/components/money";
import { ProgressOverlay, SuccessScreen } from "@/components/progress";
import { Sheet } from "@/components/sheet";
import { TopBar } from "@/components/top-bar";
import { ioniq } from "@/lib/config";
import { toUnits } from "@/lib/format";
import { actionCall, groupAbi, groupCall, label, sameAccount, type PotDetail } from "@/lib/groups";
import { approveCall } from "@/lib/ioniq";

export default function PotPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const profile = useProfile();
  const balance = useBalance();
  const query = useGroupData<PotDetail>({ id, kind: "pot" });
  const pot = query.data;
  const payment = useGroupPayment();
  const [adding, setAdding] = useState(false);
  const [amount, setAmount] = useState("");
  const [done, setDone] = useState<{ amount: bigint; hash: string; message: string } | null>(null);
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const now = pot ? pot.asOf + Math.max(0, Math.floor((clock - query.dataUpdatedAt) / 1000)) : 0;
  const goal = BigInt(pot?.goal ?? 0);
  const raised = BigInt(pot?.raised ?? 0);
  const days = Math.ceil(((pot?.deadline ?? 0) - now) / 86400);
  const canAdd = !!pot && !pot.released && now < pot.deadline;
  const canRelease = !!pot && !pot.released && raised >= goal;
  const myContribution = pot?.contributors.find(c => sameAccount(c.account, profile.account) && !c.refunded);
  const canRefund = !!pot && !pot.released && now >= pot.deadline && raised < goal && !!myContribution;
  const units = toUnits(amount);
  const over = balance.data !== undefined && units > balance.data;

  async function settle(action: "contribute" | "release" | "refund") {
    if (!pot) return;
    if (action === "contribute" && (!canAdd || units <= 0n || over)) return;
    if (action === "release" && !canRelease || action === "refund" && !canRefund) return;
    setAdding(false);
    const calls = action === "contribute" ? [approveCall(ioniq().groups, units), groupCall(encodeFunctionData({
      abi: groupAbi, functionName: "contribute", args: [pot.id, units],
    }))] : [actionCall(action, pot.id)];
    const hash = await payment.send(calls);
    if (hash) {
      const amount = action === "contribute" ? units : action === "refund" ? BigInt(myContribution!.amount) : raised;
      const message = action === "contribute" ? `Added to ${pot.memo || "the pot"}` : action === "refund" ? "Returned to your balance" : `Sent to ${label(pot.beneficiary)}`;
      setDone({ amount, hash, message });
      setAmount("");
    }
  }

  if (done) return <SuccessScreen amount={<Money units={done.amount} size="hero" />} hash={done.hash} onDone={() => setDone(null)}>{done.message}</SuccessScreen>;
  return <>
    <TopBar title="Group pot" onBack={() => router.push("/groups")} />
    {!pot ? <GroupLoading error={query.error} retry={query.refetch} /> : <>
      <h1 className="display mt-6 text-[32px] break-words">{pot.memo || "Group pot"}</h1>
      <p className="mt-2 text-[15px] text-fg-2">{pot.released ? "Sent to" : "Saving for"} {label(pot.beneficiary)}</p>
      <section className="card mt-6 p-5">
        <p className="mb-2 text-[15px] text-fg-2">Raised</p><Money units={raised} size="xl" />
        <div className="mt-2 flex items-center gap-1 text-[15px] text-fg-2">of <Money units={goal} /> goal</div>
        <ProgressBar value={raised} total={goal} label="Pot funded" />
        <div className="flex items-center gap-2 text-[15px] text-fg-2"><CalendarBlank size={17} />
          <span>{pot.released ? "Sent" : days > 0 ? `${days} ${days === 1 ? "day" : "days"} left` : "Ended"} · {new Date((pot.deadline - 1) * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span></div>
      </section>
      <h2 className="display mt-7 mb-3 text-[22px]">Contributors</h2>
      <div className="card rows">{pot.contributors.length ? pot.contributors.map(c => <PersonRow key={c.account} person={c} amount={c.amount} status={c.refunded ? "Refunded" : undefined} />) :
        <p className="px-4 py-5 text-[15px] text-fg-2">No contributions yet.</p>}</div>
      {(!canAdd && !pot.released && raised < goal) && <p className="mt-4 text-[15px] text-fg-2">The goal was missed. Each person can get their own contribution back.</p>}
      <div className="mt-auto grid gap-2 pt-6">
        {canRelease && <button className="btn btn-primary" onClick={() => settle("release")}><span className="truncate">Send to {label(pot.beneficiary)}</span></button>}
        {canAdd && <button className={`btn ${canRelease ? "btn-secondary" : "btn-primary"}`} onClick={() => setAdding(true)}>Add money</button>}
        {canRefund && <button className="btn btn-primary" onClick={() => settle("refund")}>Get refunds</button>}
      </div>
      <Sheet open={adding && canAdd} title="Add money" onClose={() => setAdding(false)}>
        <AmountEntry amount={amount} onAmount={setAmount} caption={pot.memo || "Group pot"}>
          {balance.data !== undefined && <p className={`mt-3 text-[15px] ${over ? "text-down" : "text-fg-2"}`}><Money units={balance.data} /> available</p>}
        </AmountEntry>
        <button className="btn btn-primary mt-3 w-full" disabled={units <= 0n || over} onClick={() => settle("contribute")}>Add <Money units={units} /></button>
      </Sheet>
    </>}
    <ProgressOverlay stage={payment.stage} />
  </>;
}
