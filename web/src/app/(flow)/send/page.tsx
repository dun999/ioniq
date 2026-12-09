"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, useAnimation } from "motion/react";
import clsx from "clsx";
import { CircleNotch, MagnifyingGlass, NotePencil, ScanSmiley } from "@phosphor-icons/react";
import type { Address } from "viem";
import { Avatar } from "@/components/avatar";
import { useActivity, useBalance, useIoniq, useProfile } from "@/components/ioniq-provider";
import { Keypad, pressKey } from "@/components/keypad";
import { Money } from "@/components/money";
import { ProgressOverlay, SuccessScreen } from "@/components/progress";
import { Sheet } from "@/components/sheet";
import { TopBar } from "@/components/top-bar";
import { useToast } from "@/components/toast";
import { explain } from "@/lib/errors";
import { cleanUsername, formatUsd, isValidUsername, toUnits } from "@/lib/format";
import { payCall, resolveName, sendWithPasskey, type Stage } from "@/lib/ioniq";

interface Recipient {
  name: string;
  account: Address;
}

export default function SendPage() {
  return (
    <Suspense>
      <Send />
    </Suspense>
  );
}

function Send() {
  const params = useSearchParams();
  const router = useRouter();
  const profile = useProfile();
  const { refresh } = useIoniq();
  const toast = useToast();
  const balance = useBalance();

  const [to, setTo] = useState<Recipient | null>(null);
  const [amount, setAmount] = useState(params.get("amount") ?? "");
  const [note, setNote] = useState(params.get("note") ?? "");
  const [review, setReview] = useState(false);
  const [stage, setStage] = useState<Stage | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // Deep link: /send?to=rina&amount=5&note=coffee
  useEffect(() => {
    const name = cleanUsername(params.get("to") ?? "");
    if (!isValidUsername(name)) return;
    void resolveName(name).then((account) => account && setTo({ name, account }));
  }, [params]);

  const units = toUnits(amount);

  async function confirm() {
    if (!to) return;
    setReview(false);
    try {
      const hash = await sendWithPasskey(profile, [payCall(profile.account, to.account, units, note.trim())], setStage);
      setStage(null);
      setDone(hash);
      refresh();
    } catch (e) {
      setStage(null);
      toast(explain(e), "bad");
    }
  }

  if (done && to) {
    return (
      <SuccessScreen
        amount={<Money units={units} size="hero" />}
        hash={done}
        onDone={() => router.replace("/home")}
        rows={[
          {
            label: "To",
            value: (
              <span className="inline-flex items-center gap-2">
                <Avatar name={to.name} seed={to.account} size={22} />@{to.name}
              </span>
            ),
          },
          ...(note.trim() ? [{ label: "For", value: note.trim() }] : []),
          { label: "Arrived", value: "Instantly" },
        ]}
      >
        to <span className="font-medium text-fg">@{to.name}</span>
      </SuccessScreen>
    );
  }

  return (
    <>
      {!to ? (
        <PickRecipient self={profile.account} onPick={setTo} />
      ) : (
        <EnterAmount
          to={to}
          amount={amount}
          setAmount={setAmount}
          note={note}
          setNote={setNote}
          balance={balance.data}
          onBack={() => setTo(null)}
          onReview={() => setReview(true)}
        />
      )}

      <Sheet open={review} onClose={() => setReview(false)} title="Review">
        {to && (
          <div>
            <div className="flex items-center gap-3.5 px-1">
              <Avatar name={to.name} seed={to.account} size={52} />
              <div className="min-w-0 flex-1">
                <div className="text-[15px] text-fg-2">To</div>
                <div className="truncate text-[20px] font-semibold tracking-[-0.01em]">@{to.name}</div>
              </div>
              <Money units={units} size="lg" />
            </div>
            <dl className="card rows mt-5 overflow-hidden text-[15px]">
              {[
                ["For", note.trim() ? `“${note.trim()}”` : "No note"],
                ["From", "Your ioniq balance"],
                ["Fee", "Free"],
                ["Arrives", "In seconds"],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-4 px-4 py-3.5">
                  <dt className="text-fg-2">{k}</dt>
                  <dd className="truncate text-right font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            <button type="button" onClick={confirm} className="btn btn-primary mt-5 w-full">
              <ScanSmiley size={22} /> Pay {formatUsd(units)}
            </button>
          </div>
        )}
      </Sheet>
      <ProgressOverlay stage={stage} />
    </>
  );
}

// ---------------------------------------------------------------- recipient

function PickRecipient({ self, onPick }: { self: Address; onPick: (r: Recipient) => void }) {
  const activity = useActivity();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [state, setState] = useState<"idle" | "checking" | "found" | "none" | "self">("idle");
  const [match, setMatch] = useState<Recipient | null>(null);
  const seq = useRef(0);

  const recent = useMemo(() => {
    const seen = new Map<string, Recipient>();
    for (const i of activity.data ?? []) {
      if (i.counterpartyName && !seen.has(i.counterpartyName)) seen.set(i.counterpartyName, { name: i.counterpartyName, account: i.counterparty });
    }
    return [...seen.values()].slice(0, 8);
  }, [activity.data]);

  useEffect(() => {
    setMatch(null);
    if (!isValidUsername(q)) return setState("idle");
    setState("checking");
    const id = ++seq.current;
    const t = setTimeout(async () => {
      const account = await resolveName(q).catch(() => null);
      if (id !== seq.current) return;
      if (!account) return setState("none");
      if (account.toLowerCase() === self.toLowerCase()) return setState("self");
      setMatch({ name: q, account });
      setState("found");
    }, 300);
    return () => clearTimeout(t);
  }, [q, self]);

  return (
    <div className="flex flex-1 flex-col">
      <TopBar close onBack={() => router.push("/home")} title="Send" />
      <label className="relative mt-3 block">
        <MagnifyingGlass size={20} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-fg-3" />
        <input
          autoFocus
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="field pl-12"
          placeholder="Search @username"
          aria-label="Search by username"
          value={q ? `@${q}` : ""}
          onChange={(e) => setQ(cleanUsername(e.target.value))}
          onKeyDown={(e) => e.key === "Enter" && match && onPick(match)}
        />
      </label>

      <div className="mt-3 min-h-[72px]">
        {state === "checking" && (
          <div className="flex items-center gap-2.5 px-2 py-4 text-[15px] text-fg-2">
            <CircleNotch size={18} className="animate-spin" /> Looking for @{q}
          </div>
        )}
        {state === "found" && match && (
          <motion.button
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            type="button"
            onClick={() => onPick(match)}
            className="card flex w-full items-center gap-3.5 px-4 py-3 text-left active:bg-white/[0.03]"
          >
            <Avatar name={match.name} seed={match.account} />
            <div className="flex-1">
              <div className="text-[17px] font-medium">@{match.name}</div>
              <div className="text-[14px] text-fg-2">On ioniq</div>
            </div>
            <span className="btn btn-primary h-9 px-4 text-[15px]">Pay</span>
          </motion.button>
        )}
        {state === "none" && <div className="px-2 py-4 text-[15px] text-fg-2">No one on ioniq is called @{q} yet.</div>}
        {state === "self" && <div className="px-2 py-4 text-[15px] text-fg-2">That&apos;s you. Pick someone else.</div>}
      </div>

      {recent.length > 0 && (
        <section className="mt-2">
          <h2 className="mb-4 px-1 text-[15px] font-semibold text-fg-2">Recent</h2>
          <div className="grid grid-cols-4 gap-y-5">
            {recent.map((r) => (
              <button key={r.account} type="button" onClick={() => onPick(r)} className="flex min-w-0 flex-col items-center gap-2 active:opacity-70">
                <Avatar name={r.name} seed={r.account} size={60} />
                <span className="w-full truncate px-1 text-center text-[13px] text-fg-2">{r.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- amount

function EnterAmount(props: {
  to: Recipient;
  amount: string;
  setAmount: (v: string) => void;
  note: string;
  setNote: (v: string) => void;
  balance: bigint | undefined;
  onBack: () => void;
  onReview: () => void;
}) {
  const { to, amount, setAmount, note, setNote, balance, onBack, onReview } = props;
  const controls = useAnimation();
  const units = toUnits(amount);
  const over = balance !== undefined && units > balance;

  useEffect(() => {
    if (over) void controls.start({ x: [0, -8, 8, -5, 5, 0], transition: { duration: 0.32 } });
  }, [over, controls]);

  // "1234.5" -> "1,234.5" while typing, keeping what was typed after the point.
  const [whole = "", dec] = amount.split(".");
  const shown = amount ? `${Number(whole || "0").toLocaleString("en-US")}${dec !== undefined ? `.${dec}` : ""}` : "0";

  return (
    <div className="flex flex-1 flex-col">
      <TopBar
        onBack={onBack}
        title={
          <span className="flex items-center gap-2">
            <Avatar name={to.name} seed={to.account} size={26} />@{to.name}
          </span>
        }
      />

      <div className="flex flex-1 flex-col items-center justify-center py-6">
        <motion.div animate={controls} className={clsx("figure flex items-start", over ? "text-down" : amount ? "text-fg" : "text-fg-3")}>
          <span className="mt-[0.18em] mr-[0.04em] text-[40px] opacity-60">$</span>
          <span className={clsx(shown.length > 7 ? "text-[60px]" : "text-[80px]")}>{shown}</span>
        </motion.div>
        <div className={clsx("mt-4 text-[15px]", over ? "text-down" : "text-fg-2")}>
          {balance === undefined ? " " : over ? `More than your ${formatUsd(balance)} balance` : `${formatUsd(balance)} available`}
        </div>
        <label className="mt-6 flex h-10 w-full max-w-[260px] items-center gap-2 rounded-full bg-white/[0.06] px-4">
          <NotePencil size={17} className="shrink-0 text-fg-3" />
          <input
            className="w-full bg-transparent text-[15px] outline-none placeholder:text-fg-3"
            placeholder="Add a note"
            aria-label="Note"
            maxLength={60}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      </div>

      <Keypad onKey={(k) => setAmount(pressKey(amount, k))} />
      <button type="button" disabled={units === 0n || over} onClick={onReview} className="btn btn-primary mt-4 w-full">
        Review
      </button>
    </div>
  );
}
