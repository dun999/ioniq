"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { encodeFunctionData, formatUnits } from "viem";
import { Check, NotePencil, ScanSmiley } from "@phosphor-icons/react";
import { Avatar } from "@/components/avatar";
import { useProfile } from "@/components/ioniq-provider";
import { AmountEntry, NameSearch, PersonChip, useGroupPayment } from "@/components/groups/shared";
import { Money } from "@/components/money";
import { ProgressOverlay } from "@/components/progress";
import { Sheet } from "@/components/sheet";
import { LargeTitle, TopBar } from "@/components/top-bar";
import { toUnits } from "@/lib/format";
import { groupAbi, groupCall, label, MAX_MEMBERS, newGroup, sameAccount, type Person } from "@/lib/groups";

export default function NewSplit() {
  const router = useRouter();
  const profile = useProfile();
  const payment = useGroupPayment();
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [step, setStep] = useState<"bill" | "people">("bill");
  const [people, setPeople] = useState<Person[]>([]);
  const [includeMe, setIncludeMe] = useState(false);
  const [custom, setCustom] = useState<string[] | null>(null);
  const [review, setReview] = useState(false);
  const self = { account: profile.account, name: profile.name ?? null };
  const members = includeMe ? [...people, self] : people;
  const units = toUnits(amount);
  const cents = units / 10000n;
  const count = BigInt(members.length);
  const shares = custom ?? members.map((_, i) => {
    const share = cents / count + (BigInt(i) < cents % count ? 1n : 0n);
    return formatUnits(share * 10000n, 6);
  });
  const assigned = shares.reduce((sum, s) => sum + toUnits(s), 0n);
  const remaining = units - assigned;
  const covered = includeMe ? toUnits(shares[people.length]) : 0n;
  const collect = units - covered;
  const ready = people.length > 0 && remaining === 0n && shares.every(s => toUnits(s) > 0n);

  function unavailable(p: Person) {
    if (sameAccount(p.account, profile.account)) return "Use Include me";
    if (people.some(m => sameAccount(m.account, p.account))) return "Already added";
    if (people.length >= MAX_MEMBERS) return "Split is full";
  }

  async function create() {
    if (!ready) return;
    setReview(false);
    const { salt, id } = newGroup("split", profile.account);
    const data = encodeFunctionData({ abi: groupAbi, functionName: "createSplit",
      args: [salt, profile.account, people.map(p => p.account), shares.slice(0, people.length).map(toUnits), memo.trim()] });
    if (await payment.send([groupCall(data)])) router.replace(`/split/${id}?share=1`);
  }

  return <>
    <TopBar title="Split a bill" close={step === "bill"} onBack={() => step === "bill" ? router.push("/groups") : setStep("bill")} />
    {step === "bill" ? <>
      <AmountEntry caption="Bill total" amount={amount} onAmount={v => { setAmount(v); setCustom(null); }}>
        <label className="mt-6 flex h-11 w-full max-w-[280px] items-center gap-2 rounded-full bg-card px-4">
          <NotePencil size={18} className="shrink-0 text-fg-3" />
          <input aria-label="What’s it for?" placeholder="What’s it for?" maxLength={100} className="min-w-0 flex-1 bg-transparent text-[15px] outline-none" value={memo} onChange={e => setMemo(e.target.value)} />
        </label>
      </AmountEntry>
      <button className="btn btn-primary mt-4" disabled={units <= 0n} onClick={() => setStep("people")}>Add people</button>
    </> : <>
      <LargeTitle>Who’s splitting?</LargeTitle>
      <NameSearch onPick={p => { setPeople([...people, p]); setCustom(null); }} unavailable={unavailable} />
      {people.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{people.map(p => <PersonChip key={p.account} person={p} onRemove={() => {
        setPeople(people.filter(m => m !== p)); setCustom(null);
      }} />)}</div>}
      <label className="my-5 flex cursor-pointer items-center gap-3 px-1">
        <input type="checkbox" checked={includeMe} onChange={e => { setIncludeMe(e.target.checked); setCustom(null); }} className="size-5 accent-white" />
        <span>Include me <span className="block text-[13px] text-fg-2">I already covered my share.</span></span>
      </label>
      {members.length > 0 && <section>
        <div className="mb-2 flex items-center justify-between"><h2 className="display text-[22px]">Shares</h2>
          {custom ? <button className="text-[15px] underline" onClick={() => setCustom(null)}>Split equally</button> : <span className="text-[15px] text-fg-2">Split equally</span>}
        </div>
        <div className="card rows">{members.map((p, i) => <label key={p.account} className="flex items-center gap-2.5 px-4 py-2.5">
          <Avatar name={p.name} seed={p.account} size={32} /><span className="min-w-0 flex-1 truncate">{sameAccount(p.account, self.account) ? "Your share" : label(p)}</span>
          <span className="flex items-center gap-1 rounded-lg bg-white/[0.05] px-2 py-1.5 text-fg-2">$<input aria-label={`Share for ${label(p)}`} inputMode="decimal" value={shares[i]} className="w-[72px] bg-transparent text-right text-fg outline-none"
            onFocus={e => e.target.select()} onChange={e => {
              const value = e.target.value;
              if (!/^\d{0,6}(\.\d{0,2})?$/.test(value)) return;
              setCustom(shares.map((s, n) => n === i ? value : s));
            }} /></span>
        </label>)}</div>
        <div aria-live="polite" className={`mt-3 flex items-center justify-end gap-1.5 text-[15px] ${remaining === 0n ? "text-fg-2" : "text-down"}`}>
          {remaining === 0n ? <><Check size={16} /> Shares add up to <Money units={units} /></> : <><Money units={remaining < 0n ? -remaining : remaining} /> {remaining < 0n ? "over the bill total" : "left to assign"}</>}
        </div>
        {shares.some(s => toUnits(s) === 0n) && <p className="mt-1 text-right text-[13px] text-down">Each share needs an amount above zero.</p>}
      </section>}
      <button disabled={!ready} onClick={() => setReview(true)} className="btn btn-primary mt-6">Review split</button>
    </>}
    <Sheet open={review} onClose={() => setReview(false)} title="Review split">
      <div className="mb-4"><p className="text-[15px] text-fg-2">To collect{memo.trim() ? ` for ${memo.trim()}` : ""}</p><Money units={collect} size="xl" /></div>
      <div className="card rows max-h-[42dvh] overflow-y-auto">
        {members.map((p, i) => <div key={p.account} className="flex items-center gap-2.5 px-4 py-2.5"><Avatar name={p.name} seed={p.account} size={30} />
          <span className="min-w-0 flex-1 truncate">{sameAccount(p.account, self.account) ? "You covered" : label(p)}</span><Money units={toUnits(shares[i])} /></div>)}
        <div className="flex justify-between px-4 py-2.5 text-[15px]"><span className="text-fg-2">Fee</span>Free</div>
      </div>
      <button className="btn btn-primary mt-4 w-full" onClick={create}><ScanSmiley size={21} />Create split</button>
    </Sheet>
    <ProgressOverlay stage={payment.stage} />
  </>;
}
