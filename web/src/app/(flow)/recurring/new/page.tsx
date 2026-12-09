"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { CaretDown, CaretRight, ScanSmiley } from "@phosphor-icons/react";
import { encodeFunctionData } from "viem";
import { Avatar } from "@/components/avatar";
import { useProfile } from "@/components/ioniq-provider";
import { Keypad, pressKey } from "@/components/keypad";
import { Money } from "@/components/money";
import { ProgressOverlay, SuccessScreen } from "@/components/progress";
import { PayeeField, type Recipient } from "@/components/recurring/payee-field";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { LargeTitle, TopBar } from "@/components/top-bar";
import { ioniqAccountAbi } from "@/lib/abis";
import { explain } from "@/lib/errors";
import { toUnits } from "@/lib/format";
import { sendWithPasskey, type Stage } from "@/lib/ioniq";
import { frequencies, frequencyText, paymentDate, schedulesKey } from "@/lib/recurring";

const row = "flex min-h-14 items-center justify-between gap-3 px-4 py-2.5";
const select = "min-w-0 appearance-none bg-transparent py-2 pr-5 text-right text-[15px] font-medium";
const caret = "pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 text-fg-3";

export default function NewRecurringPage() {
  const profile = useProfile();
  const router = useRouter();
  const cache = useQueryClient();
  const toast = useToast();
  const [payee, setPayee] = useState<Recipient | null>(null);
  const [amount, setAmount] = useState("");
  const [interval, setInterval] = useState<bigint>(frequencies[0].interval);
  const [first, setFirst] = useState("now");
  const [date, setDate] = useState("");
  const [count, setCount] = useState("4");
  const [note, setNote] = useState("");
  const [sheet, setSheet] = useState<"amount" | "review" | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const units = toUnits(amount);
  const runs = Number(count);
  const validCount = /^\d+$/.test(count) && runs > 0 && runs <= 4294967295;
  const dateMs = new Date(date).getTime();
  const validDate = first === "now" || dateMs > Date.now();
  const firstRun = first === "date" && Number.isFinite(dateMs) ? BigInt(Math.floor(dateMs / 1000)) : 0n;
  const valid = payee && units > 0n && validCount && validDate;

  async function confirm() {
    if (!payee || !valid || stage) return;
    if (first === "date" && dateMs <= Date.now()) {
      setSheet(null);
      toast("Choose a first payment in the future.", "bad");
      return;
    }
    setSheet(null);
    setStage("authorize");
    try {
      const hash = await sendWithPasskey(profile, [{
        target: profile.account, value: 0n,
        data: encodeFunctionData({ abi: ioniqAccountAbi, functionName: "addSchedule", args: [payee.address, units, interval, firstRun, runs, note.trim()] }),
      }], setStage);
      void cache.invalidateQueries({ queryKey: schedulesKey(profile.account) });
      setDone(hash);
    } catch (e) {
      toast(explain(e), "bad");
    } finally {
      setStage(null);
    }
  }

  if (done && payee) return (
    <SuccessScreen amount={<Money units={units} size="hero" />} hash={done} title="Recurring payment set up" onDone={() => router.replace("/recurring")}>
      {frequencyText(interval)} to @{payee.name}
    </SuccessScreen>
  );

  return (
    <main className="flex flex-1 flex-col">
      <TopBar close onBack={() => router.push("/recurring")} />
      <LargeTitle>New recurring payment</LargeTitle>
      <section className="mt-1">
        <h2 className="mb-2 px-1 text-[15px] font-medium text-fg-2">Pay to</h2>
        <PayeeField self={profile.account} value={payee} onChange={setPayee} />
      </section>
      <button type="button" aria-label="Enter payment amount" onClick={() => setSheet("amount")} className="card mt-3 flex w-full items-center justify-between gap-2 px-4 py-4 text-left">
        <span>Amount</span><span className="flex items-center gap-2"><Money units={units} size="lg" /><CaretRight size={15} className="text-fg-3" /></span>
      </button>
      <section className="mt-6">
        <h2 className="mb-2 px-1 text-[15px] font-medium text-fg-2">Schedule</h2>
        <div className="card rows overflow-hidden">
          <label className={row}>
            <span>How often</span>
            <span className="relative min-w-0">
              <select aria-label="How often" className={select} value={String(interval)} onChange={e => setInterval(BigInt(e.target.value))}>
                {frequencies.map(f => <option key={f.label} value={String(f.interval)}>{f.label}</option>)}
              </select><CaretDown size={13} className={caret} />
            </span>
          </label>
          <label className={row}>
            <span>First payment</span>
            <span className="relative"><select aria-label="First payment" className={select} value={first} onChange={e => setFirst(e.target.value)}>
              <option value="now">Now</option><option value="date">Choose a date</option>
            </select><CaretDown size={13} className={caret} /></span>
          </label>
          {first === "date" && <div className="px-4 py-2.5">
            <input aria-label="First payment date and time" type="datetime-local" className="w-full min-w-0 rounded-lg bg-transparent py-1 text-[15px] [color-scheme:dark]" value={date} onChange={e => setDate(e.target.value)} />
            {date && !validDate && <p className="text-[13px] text-down">Choose a future date and time.</p>}
          </div>}
          <label className={row}><span>Number of payments</span>
            <input aria-label="Number of payments" inputMode="numeric" value={count} onChange={e => setCount(e.target.value.replace(/\D/g, "").slice(0, 10))} className="w-24 bg-transparent py-2 text-right text-[17px]" />
          </label>
        </div>
        {!validCount && <p className="mt-2 px-1 text-[13px] text-down">Enter between 1 and 4,294,967,295 payments.</p>}
        {interval === 2592000n && <p className="mt-2 px-1 text-[13px] text-fg-2">Monthly payments repeat every 30 days.</p>}
      </section>
      <label className="mt-6 block">
        <span className="mb-2 block px-1 text-[15px] font-medium text-fg-2">Note</span>
        <input className="field" placeholder="What’s it for? (optional)" maxLength={60} value={note} onChange={e => setNote(e.target.value)} />
      </label>
      <div className="mt-auto pt-7">
        <button type="button" className="btn btn-primary w-full" disabled={!valid} onClick={() => setSheet("review")}>Review</button>
      </div>
      <Sheet open={sheet === "amount"} onClose={() => setSheet(null)} title="Payment amount">
        <div className="py-5 text-center" aria-live="polite">
          <Money units={units} size="hero" />
        </div>
        <Keypad onKey={k => setAmount(value => pressKey(value, k))} />
        <button type="button" disabled={units === 0n} onClick={() => setSheet(null)} className="btn btn-primary mt-2 w-full">Done</button>
      </Sheet>
      <Sheet open={sheet === "review"} onClose={() => setSheet(null)} title="Review recurring payment">
        {payee && <>
          <div className="flex items-center gap-3 px-1">
            <Avatar name={payee.name} seed={payee.address} size={48} />
            <div className="min-w-0 flex-1"><div className="text-[13px] text-fg-2">Pay to</div><div className="truncate font-semibold">@{payee.name}</div></div>
            <Money units={units} size="lg" />
          </div>
          <p className="mt-4 text-[17px] leading-snug">ioniq pays @{payee.name} <Money units={units} /> {interval === 2592000n ? "every 30 days" : frequencyText(interval).toLowerCase()}, starting {first === "now" ? "now" : paymentDate(firstRun)}, {runs === 1 ? "1 time" : `${runs} times`}. You can cancel any time.</p>
          <dl className="card rows mt-4 overflow-hidden text-[15px]">
            {note.trim() && <div className={row}><dt className="text-fg-2">Note</dt><dd className="break-words text-right [overflow-wrap:anywhere]">{note.trim()}</dd></div>}
            <div className={row}><dt className="text-fg-2">Fee</dt><dd>Free</dd></div>
          </dl>
          <button type="button" className="btn btn-primary mt-5 w-full" onClick={confirm}><ScanSmiley size={22} /> Set up with Face ID</button>
        </>}
      </Sheet>
      <ProgressOverlay stage={stage} />
    </main>
  );
}
