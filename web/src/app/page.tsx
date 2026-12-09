"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import clsx from "clsx";
import { At, Check, CircleNotch, ScanSmiley } from "@phosphor-icons/react";
import { Avatar } from "@/components/avatar";
import { useIoniq } from "@/components/ioniq-provider";
import { Wordmark } from "@/components/logo";
import { Money } from "@/components/money";
import { TopBar } from "@/components/top-bar";
import { useToast } from "@/components/toast";
import { networkLabel } from "@/lib/config";
import { explain } from "@/lib/errors";
import { cleanUsername, formatUsd, isValidUsername } from "@/lib/format";
import { createAccount, registerNameCall, resolveName, sendWithPasskey, signInWithPasskey, type Profile } from "@/lib/ioniq";
import { createPasskey, passkeysAvailable, type Passkey } from "@/lib/passkey";

type Step = "intro" | "username" | "working";
type Task = "passkey" | "account" | "claim" | "bonus";

export default function Welcome() {
  const { ready, profile, setProfile } = useIoniq();
  const router = useRouter();
  const toast = useToast();
  const [step, setStep] = useState<Step>("intro");
  const [username, setUsername] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    if (ready && profile) router.replace(takeReturnTo());
  }, [ready, profile, router]);

  async function signIn() {
    setSigningIn(true);
    try {
      const p = await signInWithPasskey();
      setProfile(p);
      toast(p.name ? `Welcome back, @${p.name}` : "Welcome back", "good");
      router.replace(takeReturnTo());
    } catch (e) {
      toast(explain(e), "bad");
    } finally {
      setSigningIn(false);
    }
  }

  if (!ready || profile) return null;

  return (
    <main className="flex min-h-full flex-col px-5 pt-[var(--sat)] pb-[max(var(--sab),20px)]">
      <AnimatePresence mode="wait" initial={false}>
        {step === "intro" && (
          <motion.div key="intro" className="flex flex-1 flex-col" exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <Intro onCreate={() => setStep("username")} onSignIn={signIn} signingIn={signingIn} />
          </motion.div>
        )}
        {step === "username" && (
          <motion.div
            key="username"
            className="flex flex-1 flex-col"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          >
            <UsernameStep value={username} onChange={setUsername} onBack={() => setStep("intro")} onContinue={() => setStep("working")} />
          </motion.div>
        )}
        {step === "working" && (
          <motion.div key="working" className="flex flex-1 flex-col" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}>
            <Setup
              username={username}
              onNameTaken={() => {
                toast("Someone just took that username. Pick another.", "bad");
                setStep("username");
              }}
              onDone={(p) => {
                setProfile(p);
                toast(`Welcome to ioniq, @${p.name}`, "good");
                router.replace(takeReturnTo());
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

// ---------------------------------------------------------------- intro

const PREVIEW = [
  { seed: "ines.preview", name: "Ines", title: "Ines paid you", note: "Dinner at Kintsugi", amount: 24_000000n, sign: "+" as const, time: "now" },
  { seed: "ben.preview", name: "Ben", title: "You paid Ben", note: "Coffee", amount: 5_000000n, sign: "-" as const, time: "9:12 AM" },
];

/** What the app is for, shown rather than told: payments by name, with notes, and a group pot. */
function PreviewStack() {
  return (
    <div className="grid gap-2.5">
      {PREVIEW.map((p) => (
        <div key={p.seed} className="card flex items-center gap-3 px-3.5 py-3">
          <Avatar name={p.name} seed={p.seed} size={40} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold">{p.title}</div>
            <div className="truncate text-[13px] text-fg-2">{p.note}</div>
          </div>
          <div className="flex flex-col items-end">
            <Money units={p.amount} sign={p.sign} className={clsx("text-[15px]", p.sign === "+" ? "text-up" : "text-fg")} />
            <span className="text-[13px] text-fg-3">{p.time}</span>
          </div>
        </div>
      ))}
      <div className="card px-3.5 py-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[15px] font-semibold">Lisbon trip pot</div>
            <div className="text-[13px] text-fg-2">
              <span className="text-fg">$840</span> of $1,200 · 4 friends
            </div>
          </div>
          <div className="flex -space-x-2.5">
            {["omar.preview", "ines.preview", "theo.preview", "sam.preview"].map((s, i) => (
              <Avatar key={s} name={"OITS"[i]} seed={s} size={28} className="ring-2 ring-card" />
            ))}
          </div>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
          <div className="h-full w-[70%] rounded-full bg-fg" />
        </div>
      </div>
    </div>
  );
}

function Intro({ onCreate, onSignIn, signingIn }: { onCreate: () => void; onSignIn: () => void; signingIn: boolean }) {
  const supported = passkeysAvailable();
  return (
    <div className="flex flex-1 flex-col">
      <header className="flex h-14 items-center">
        <Wordmark />
      </header>

      <div className="flex flex-1 flex-col justify-center py-8">
        <div className="lens-stage" aria-hidden>
          <PreviewStack />
          <motion.div className="lens" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 22, delay: 0.15 }}>
            <div className="lens-copy">
              <PreviewStack />
            </div>
          </motion.div>
        </div>
      </div>

      <div>
        <h1 className="display text-[36px]">Pay anyone by their @name.</h1>
        <p className="mt-3 max-w-[32ch] text-[17px] leading-snug text-fg-2">Face ID instead of passwords. No fees, no seed phrases, nothing to install.</p>
      </div>

      <div className="mt-8 grid gap-2.5">
        {supported ? (
          <>
            <button type="button" onClick={onCreate} className="btn btn-primary">
              Get started
            </button>
            <button type="button" onClick={onSignIn} disabled={signingIn} className="btn btn-secondary">
              {signingIn ? <CircleNotch size={18} className="animate-spin" /> : <ScanSmiley size={20} />}I have an account
            </button>
          </>
        ) : (
          <div className="card p-4 text-center text-[15px] text-fg-2">Open ioniq in Safari or Chrome on your phone to sign in with Face ID or your fingerprint.</div>
        )}
        <p className="mt-2 text-center text-[13px] text-fg-3">Test dollars on QDay {networkLabel}</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- username

type Availability = "idle" | "checking" | "available" | "taken" | "invalid" | "error";

function UsernameStep({ value, onChange, onBack, onContinue }: { value: string; onChange: (v: string) => void; onBack: () => void; onContinue: () => void }) {
  const [state, setState] = useState<Availability>("idle");
  const seq = useRef(0);

  useEffect(() => {
    if (!value) return setState("idle");
    if (!isValidUsername(value)) return setState("invalid");
    setState("checking");
    const id = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const owner = await resolveName(value);
        if (id === seq.current) setState(owner ? "taken" : "available");
      } catch {
        if (id === seq.current) setState("error");
      }
    }, 350);
    return () => clearTimeout(t);
  }, [value]);

  const hint: Record<Availability, React.ReactNode> = {
    idle: "3 to 20 letters, numbers or _",
    checking: (
      <span className="inline-flex items-center gap-1.5">
        <CircleNotch size={14} className="animate-spin" /> Checking
      </span>
    ),
    available: <span className="text-up">@{value} is available</span>,
    taken: <span className="text-down">@{value} is taken</span>,
    invalid: value.length < 3 ? "At least 3 characters" : "Letters, numbers and _ only",
    error: <span className="text-warn">Couldn&apos;t check right now. Try again.</span>,
  };

  return (
    <div className="flex flex-1 flex-col">
      <TopBar onBack={onBack} />
      <h1 className="display mt-4 text-[32px]">Choose a username</h1>
      <p className="mt-2 text-[17px] text-fg-2">Friends pay you at your @name. It&apos;s yours for good.</p>
      <label className="relative mt-8 block">
        <At size={22} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-fg-3" />
        <input
          autoFocus
          inputMode="text"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="field h-[60px] pl-12 text-[20px] font-medium"
          placeholder="yourname"
          aria-label="Username"
          value={value}
          onChange={(e) => onChange(cleanUsername(e.target.value))}
          onKeyDown={(e) => e.key === "Enter" && state === "available" && onContinue()}
          aria-describedby="username-hint"
        />
        {state === "available" && <Check size={22} weight="bold" className="absolute top-1/2 right-4 -translate-y-1/2 text-up" />}
      </label>
      <p id="username-hint" className="mt-3 px-1 text-[15px] text-fg-2">
        {hint[state]}
      </p>
      <div className="flex-1" />
      <button type="button" disabled={state !== "available"} onClick={onContinue} className="btn btn-primary">
        <ScanSmiley size={22} /> Continue with Face ID
      </button>
      <p className="mt-3 text-center text-[13px] text-fg-3">Your passkey stays on this phone. There&apos;s no password to forget.</p>
    </div>
  );
}

// ---------------------------------------------------------------- setup

function Setup({ username, onDone, onNameTaken }: { username: string; onDone: (p: Profile) => void; onNameTaken: () => void }) {
  const [current, setCurrent] = useState<Task>("passkey");
  const [error, setError] = useState<string | null>(null);
  const [bonus, setBonus] = useState<bigint | null>(null);
  const state = useRef<{ pk?: Passkey; account?: `0x${string}` }>({});
  const started = useRef(false);

  async function run() {
    setError(null);
    try {
      if (!state.current.pk) {
        setCurrent("passkey");
        state.current.pk = await createPasskey(username);
      }
      const pk = state.current.pk;
      if (!state.current.account) {
        setCurrent("account");
        state.current.account = await createAccount(pk);
      }
      const profile: Profile = { account: state.current.account, qx: pk.qx, qy: pk.qy, credentialId: pk.credentialId };
      setCurrent("claim");
      if (!(await resolveName(username))) {
        await sendWithPasskey(profile, [registerNameCall(username)]);
      }
      setCurrent("bonus");
      try {
        const res = await fetch("/api/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: profile.account }) });
        if (res.ok) setBonus(BigInt(((await res.json()) as { amount: string }).amount));
      } catch {
        // the bonus is a nice-to-have
      }
      await new Promise((r) => setTimeout(r, 700));
      onDone({ ...profile, name: username });
    } catch (e) {
      const msg = explain(e);
      if (/username is already taken/i.test(msg)) return onNameTaken();
      setError(msg);
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tasks: { id: Task; label: string }[] = [
    { id: "passkey", label: "Create your passkey" },
    { id: "account", label: "Open your account" },
    { id: "claim", label: `Claim @${username}` },
    { id: "bonus", label: bonus ? `Add ${formatUsd(bonus)} to try it` : "Add test dollars to try it" },
  ];
  const idx = tasks.findIndex((t) => t.id === current);
  const needsFaceId = current === "passkey" || current === "claim";

  return (
    <div className="flex flex-1 flex-col pt-16">
      <div className="flex flex-col items-center text-center">
        <div className="relative grid size-[112px] place-items-center">
          {!error && !needsFaceId && (
            <svg className="absolute inset-0 animate-spin [animation-duration:1.1s]" viewBox="0 0 112 112" aria-hidden>
              <circle cx="56" cy="56" r="54" fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="2" />
              <circle cx="56" cy="56" r="54" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeDasharray="60 280" />
            </svg>
          )}
          <span className="orb size-[92px]">
            <ScanSmiley size={44} weight="light" />
          </span>
        </div>
        <h1 className="display mt-7 text-[26px]">{error ? "Let's try that again" : needsFaceId ? "Confirm with Face ID" : "Setting up your account"}</h1>
        <p className="mt-2 max-w-[30ch] text-[15px] text-fg-2">
          {error ?? (current === "claim" ? `One more look to claim @${username}.` : needsFaceId ? "Look at your phone, or use your fingerprint." : "This takes a few seconds.")}
        </p>
      </div>

      <ol className="card rows mt-10 overflow-hidden" style={{ ["--rule-inset" as string]: "56px" }}>
        {tasks.map((t, i) => {
          const done = i < idx;
          const active = i === idx;
          return (
            <li key={t.id} className="flex items-center gap-3.5 px-4 py-3.5">
              <span
                className={clsx(
                  "grid size-6 place-items-center rounded-full text-[13px] font-semibold",
                  done ? "bg-up text-ground" : active ? (error ? "bg-down text-ground" : "bg-white/[0.1] text-fg") : "text-fg-3 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.14)]",
                )}
              >
                {done ? <Check size={13} weight="bold" /> : active && !error ? <CircleNotch size={14} className="animate-spin" /> : i + 1}
              </span>
              <span className={clsx("text-[17px]", done || active ? "text-fg" : "text-fg-3")}>{t.label}</span>
            </li>
          );
        })}
      </ol>
      <div className="flex-1" />
      {error && (
        <button type="button" onClick={run} className="btn btn-primary">
          Try again
        </button>
      )}
    </div>
  );
}

/** Where to go after signing in: a payment link that sent them here (same-site paths only), else home. */
let taken: { to: string; at: number } | null = null;
function takeReturnTo(): string {
  // Effects can run twice in a row (React strict mode): answer the same for a moment after taking it.
  if (taken && Date.now() - taken.at < 2_000) return taken.to;
  let to = "/home";
  try {
    const saved = sessionStorage.getItem("ioniq.returnTo");
    sessionStorage.removeItem("ioniq.returnTo");
    if (saved && saved.startsWith("/") && !saved.startsWith("//")) to = saved;
  } catch {}
  taken = { to, at: Date.now() };
  return to;
}
