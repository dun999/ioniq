"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import clsx from "clsx";
import { Prohibit, ScanSmiley, ShieldCheck } from "@phosphor-icons/react";
import { useProfile } from "@/components/ioniq-provider";
import { ProgressOverlay } from "@/components/progress";
import { useToast } from "@/components/toast";
import { TopBar } from "@/components/top-bar";
import { explain } from "@/lib/errors";
import { formatUsd } from "@/lib/format";
import { sendWithPasskey, type Call, type Stage } from "@/lib/ioniq";
import {
  forgetSessionKey,
  grantSessionCall,
  newSessionKey,
  revokeAllSessionsCall,
  saveSessionKey,
  revokeSessionCall,
  useAssistantSession,
} from "@/lib/session";

const D = 1_000_000n;
const PER_TX = [10n, 25n, 50n, 100n].map((n) => n * D);
const DAILY = [50n, 100n, 250n, 500n].map((n) => n * D);
const DAYS = [1, 7, 30] as const;

const dollars = (u: bigint) => `$${u / D}`;
const until = (s: number) =>
  new Date(s * 1000).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

export default function Limits() {
  const profile = useProfile();
  const toast = useToast();
  const qc = useQueryClient();
  const session = useAssistantSession();
  const [stage, setStage] = useState<Stage | null>(null);
  const [editing, setEditing] = useState(false);
  const [perTx, setPerTx] = useState(PER_TX[1]!);
  const [daily, setDaily] = useState(DAILY[1]!);
  const [days, setDays] = useState<(typeof DAYS)[number]>(7);

  const key = session.data?.key ?? null;
  const status = session.data?.status ?? null;
  const on = Boolean(key && status?.active);
  const showEditor = !on || editing;

  async function run(
    calls: () => Promise<Call[]>,
    done: string,
    after?: () => Promise<void>,
  ) {
    try {
      setStage("authorize");
      await sendWithPasskey(profile, await calls(), setStage);
      await after?.();
      await qc.invalidateQueries({ queryKey: ["assistant-session"] });
      setEditing(false);
      toast(done, "good");
    } catch (e) {
      toast(explain(e), "bad");
    } finally {
      setStage(null);
    }
  }

  const turnOn = () => {
    let fresh: Awaited<ReturnType<typeof newSessionKey>>;
    return run(
      async () => {
        fresh = await newSessionKey(profile.account);
        const expires = Math.floor(Date.now() / 1000) + days * 86_400 - 60;
        const calls = [
          grantSessionCall(
            profile.account,
            fresh,
            perTx,
            daily < perTx ? perTx : daily,
            expires,
          ),
        ];
        if (key) calls.unshift(revokeSessionCall(profile.account, key.keyId));
        return calls;
      },
      on ? "Limits updated" : "Assistant spending is on",
      () => saveSessionKey(profile.account, fresh),
    );
  };

  const turnOff = () =>
    run(
      async () => [revokeAllSessionsCall(profile.account)],
      "Assistant spending is off on every device",
      () => forgetSessionKey(profile.account),
    );

  return (
    <main className="flex flex-1 flex-col">
      <TopBar title="Assistant limits" />

      <section className="flex flex-col items-center pt-6 pb-7 text-center">
        <span className={clsx("orb size-[72px]", on && "text-up")}>
          <ShieldCheck size={32} weight={on ? "fill" : "regular"} />
        </span>
        <h1 className="display mt-5 text-[26px]">
          {on ? "Pays without Face ID" : "Face ID for every payment"}
        </h1>
        <p className="mt-2 max-w-[310px] text-[15px] leading-snug text-fg-2">
          {on
            ? "Small payments you ask the assistant for go with one tap. Anything bigger still needs your face."
            : "Let the assistant pay small amounts with one tap. It can only pay people, splits, pots and requests, and never more than you set."}
        </p>
      </section>

      {session.isPending ? (
        <div className="skeleton h-[208px] rounded-[22px]" />
      ) : on && !editing ? (
        <>
          <div className="card rows overflow-hidden">
            <Row label="Per payment" value={formatUsd(status!.perTxCap)} />
            <Row label="Left today" value={formatUsd(status!.remainingToday)} />
            <Row label="Turns off" value={until(status!.expiresAt)} />
            <Row label="Works on" value="This phone only" />
          </div>
          <button
            type="button"
            className="btn btn-secondary mt-4 w-full"
            onClick={() => setEditing(true)}
          >
            Change limits
          </button>
        </>
      ) : null}

      {showEditor && !session.isPending && (
        <div className="grid gap-6">
          <Choice
            label="Up to, per payment"
            options={PER_TX}
            value={perTx}
            onChange={setPerTx}
            format={dollars}
            id="per"
          />
          <Choice
            label="Up to, per day"
            options={DAILY}
            value={daily < perTx ? perTx : daily}
            onChange={setDaily}
            format={dollars}
            disabled={(v) => v < perTx}
            id="day"
          />
          <Choice
            label="For"
            options={DAYS}
            value={days}
            onChange={setDays}
            format={(d) => (d === 1 ? "1 day" : `${d} days`)}
            id="for"
          />
        </div>
      )}

      <div className="mt-auto grid gap-3 pt-8">
        {showEditor && !session.isPending && (
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={stage !== null}
            onClick={turnOn}
          >
            <ScanSmiley size={22} />{" "}
            {on ? "Save with Face ID" : "Turn on with Face ID"}
          </button>
        )}
        {on && editing && (
          <button
            type="button"
            className="btn btn-secondary w-full"
            onClick={() => setEditing(false)}
          >
            Cancel
          </button>
        )}
        {on && !editing && (
          <button
            type="button"
            className="btn btn-secondary w-full text-down"
            disabled={stage !== null}
            onClick={turnOff}
          >
            <Prohibit size={20} /> Turn off on every device
          </button>
        )}
        <p className="px-2 text-center text-[13px] leading-snug text-fg-3">
          Your account enforces these limits itself. The key that uses them
          never leaves this phone.
        </p>
      </div>

      <ProgressOverlay stage={stage} />
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between px-4 py-3.5 text-[17px]">
      <span className="text-fg-2">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function Choice<T extends bigint | number>({
  label,
  options,
  value,
  onChange,
  format,
  disabled,
  id,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  format: (v: T) => string;
  disabled?: (v: T) => boolean;
  id: string;
}) {
  return (
    <fieldset>
      <legend className="mb-2 px-1 text-[15px] font-semibold text-fg-2">
        {label}
      </legend>
      <div
        className="flex rounded-full bg-card p-1"
        role="radiogroup"
        aria-label={label}
      >
        {options.map((o) => {
          const active = o === value;
          const off = disabled?.(o) ?? false;
          return (
            <button
              key={String(o)}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={off}
              onClick={() => onChange(o)}
              className={clsx(
                "relative h-11 flex-1 rounded-full text-[15px] font-medium transition-colors disabled:opacity-30",
                active ? "text-fg" : "text-fg-2",
              )}
            >
              {active && (
                <motion.span
                  layoutId={`choice-${id}`}
                  className="absolute inset-0 rounded-full bg-white/[0.12] shadow-[inset_0_0.5px_0_rgb(255_255_255/0.18)]"
                  transition={{ type: "spring", stiffness: 520, damping: 42 }}
                />
              )}
              <span className="relative">{format(o)}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
