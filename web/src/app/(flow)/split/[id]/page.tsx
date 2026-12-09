"use client";

import { Suspense, use, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Export } from "@phosphor-icons/react";
import { useProfile } from "@/components/ioniq-provider";
import { GroupLoading, PersonRow, ProgressBar, useGroupData, useGroupPayment } from "@/components/groups/shared";
import { ShareSplit } from "@/components/groups/share-split";
import { Money } from "@/components/money";
import { ProgressOverlay, SuccessScreen } from "@/components/progress";
import { TopBar } from "@/components/top-bar";
import { ioniq } from "@/lib/config";
import { actionCall, label, sameAccount, type SplitDetail } from "@/lib/groups";
import { approveCall } from "@/lib/ioniq";

export default function SplitPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense><Split id={use(params).id} /></Suspense>;
}

function Split({ id }: { id: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const profile = useProfile();
  const payment = useGroupPayment();
  const [sharing, setSharing] = useState(false);
  const [done, setDone] = useState("");
  const query = useGroupData<SplitDetail>({ id, kind: "split" });
  const split = query.data;
  const member = split?.members.find(m => sameAccount(m.account, profile.account));
  const mine = BigInt(member?.amount ?? 0);
  async function pay() {
    if (!split || !member || member.paid) return;
    const hash = await payment.send([approveCall(ioniq().groups, mine), actionCall("payShare", split.id)]);
    if (hash) setDone(hash);
  }
  if (done && split) return <SuccessScreen amount={<Money units={mine} size="hero" />} hash={done} title="Share paid" onDone={() => setDone("")}>to {label(split.payee)}</SuccessScreen>;
  return <>
    <TopBar title="Split a bill" onBack={() => router.push("/groups")} right={split && <button aria-label="Share split" className="orb size-10" onClick={() => setSharing(true)}><Export size={19} /></button>} />
    {!split ? <GroupLoading error={query.error} retry={query.refetch} /> : <>
      <h1 className="display mt-6 text-[32px] break-words">{split.memo || "Split a bill"}</h1>
      <p className="mt-2 text-[15px] text-fg-2">Payable to {label(split.payee)}</p>
      <section className="card mt-6 p-5"><div className="mb-2 text-[15px] text-fg-2">Collected</div>
        <Money units={BigInt(split.paid)} size="xl" /><div className="mt-2 flex items-center gap-1 text-[15px] text-fg-2">of <Money units={BigInt(split.total)} /> to collect</div>
        <ProgressBar value={BigInt(split.paid)} total={BigInt(split.total)} label="Bill collected" />
        <p className="text-[15px] text-fg-2">{split.paidCount} of {split.members.length} paid</p>
      </section>
      <h2 className="display mt-7 mb-3 text-[22px]">People</h2>
      <div className="card rows">{split.members.map(m => <PersonRow key={m.account} person={m} amount={m.amount} status={m.paid ? "Paid" : "Unpaid"} success={m.paid} />)}</div>
      {member && !member.paid && <div className="mt-auto pt-6"><button className="btn btn-primary w-full" onClick={pay}>Pay my share <Money units={mine} /></button></div>}
      {(sharing || search.get("share") === "1") && <ShareSplit id={id} memo={split.memo} total={BigInt(split.total)} onClose={() => { setSharing(false); if (search.has("share")) router.replace(`/split/${id}`); }} />}
    </>}
    <ProgressOverlay stage={payment.stage} />
  </>;
}
