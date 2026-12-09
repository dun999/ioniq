"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { encodeFunctionData } from "viem";
import { CalendarBlank, ScanSmiley } from "@phosphor-icons/react";
import { Avatar } from "@/components/avatar";
import { AmountEntry, NameSearch, useGroupPayment } from "@/components/groups/shared";
import { useProfile } from "@/components/ioniq-provider";
import { Money } from "@/components/money";
import { ProgressOverlay } from "@/components/progress";
import { Sheet } from "@/components/sheet";
import { LargeTitle, TopBar } from "@/components/top-bar";
import { toUnits } from "@/lib/format";
import { groupAbi, groupCall, label, newGroup, type Person } from "@/lib/groups";

function localDate(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

// A chosen day is available in full, including on daylight-saving transitions.
function cutoff(date: string) {
  const end = new Date(date + "T00:00:00");
  end.setDate(end.getDate() + 1);
  return end.getTime() / 1000;
}

export default function NewPot() {
  const profile = useProfile();
  const router = useRouter();
  const payment = useGroupPayment();
  const [memo, setMemo] = useState("");
  const [deadline, setDeadline] = useState("");
  const [beneficiary, setBeneficiary] = useState<Person>({ account: profile.account, name: profile.name ?? null });
  const [search, setSearch] = useState(false);
  const [step, setStep] = useState<"details" | "goal">("details");
  const [amount, setAmount] = useState("");
  const [review, setReview] = useState(false);
  const units = toUnits(amount);
  const valid = Boolean(memo.trim()) && cutoff(deadline) > Date.now() / 1000;
  const finish = deadline ? new Date(deadline + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";
  async function create() {
    setReview(false);
    if (!valid) { setStep("details"); return; }
    if (units <= 0n) return;
    const { salt, id } = newGroup("pot", profile.account);
    const data = encodeFunctionData({ abi: groupAbi, functionName: "createPot",
      args: [salt, beneficiary.account, units, BigInt(cutoff(deadline)), memo.trim()] });
    if (await payment.send([groupCall(data)])) router.replace(`/pot/${id}`);
  }

  return <>
    <TopBar title="Group pot" close={step === "details"} onBack={() => step === "details" ? router.push("/groups") : setStep("details")} />
    {step === "details" ? <>
      <LargeTitle>Start a pot</LargeTitle>
      <label className="block"><span className="mb-2 block px-1 text-[15px] text-fg-2">What’s it for?</span>
        <input className="field" maxLength={100} placeholder="e.g. Saturday picnic" value={memo} onChange={e => setMemo(e.target.value)} /></label>
      <label className="mt-5 block"><span className="mb-2 block px-1 text-[15px] text-fg-2">Last day to add money</span>
        <span className="relative block"><CalendarBlank size={19} className="pointer-events-none absolute top-4 left-4 text-fg-2" />
          <input type="date" min={localDate(new Date())} value={deadline} onChange={e => setDeadline(e.target.value)} className="field min-w-0 pl-12 [color-scheme:dark]" /></span>
      </label>
      <section className="mt-5"><h2 className="mb-2 px-1 text-[15px] text-fg-2">Who gets the money?</h2>
        <div className="card flex items-center gap-3 px-4 py-3"><Avatar name={beneficiary.name} seed={beneficiary.account} size={38} /><span className="min-w-0 flex-1 truncate">{label(beneficiary)}</span>
          <button className="rounded-full bg-white/[0.08] px-3 py-1.5 text-[15px]" onClick={() => setSearch(!search)}>{search ? "Cancel" : "Change"}</button></div>
        {search && <div className="mt-2"><NameSearch onPick={p => { setBeneficiary(p); setSearch(false); }} /></div>}
      </section>
      <div className="mt-auto pt-7"><button disabled={!valid || search} className="btn btn-primary w-full" onClick={() => setStep("goal")}>Set goal</button></div>
    </> : <>
      <AmountEntry caption={`Goal for ${memo.trim()}`} amount={amount} onAmount={setAmount} />
      <button className="btn btn-primary mt-4" disabled={units <= 0n} onClick={() => setReview(true)}>Review pot</button>
    </>}
    <Sheet open={review} title="Review pot" onClose={() => setReview(false)}>
      <p className="mb-1 break-words text-[17px] text-fg-2">{memo.trim()}</p><Money units={units} size="xl" />
      <dl className="card rows mt-5">{[["Send to", label(beneficiary)], ["Last day", finish], ["Fee", "Free"]].map(([k,v]) =>
        <div key={k} className="flex items-center justify-between gap-3 px-4 py-3 text-[15px]"><dt className="text-fg-2">{k}</dt><dd className="truncate">{v}</dd></div>)}</dl>
      <button className="btn btn-primary mt-5 w-full" onClick={create}><ScanSmiley size={21} />Create pot</button>
    </Sheet>
    <ProgressOverlay stage={payment.stage} />
  </>;
}
