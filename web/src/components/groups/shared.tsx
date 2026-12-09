"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MagnifyingGlass, Plus, X } from "@phosphor-icons/react";
import { Avatar } from "@/components/avatar";
import { useIoniq, useProfile } from "@/components/ioniq-provider";
import { Keypad, pressKey } from "@/components/keypad";
import { Money } from "@/components/money";
import { useToast } from "@/components/toast";
import { explain } from "@/lib/errors";
import { cleanUsername, isValidUsername, toUnits } from "@/lib/format";
import { label, type Person } from "@/lib/groups";
import { resolveName, sendWithPasskey, type Stage, type Call } from "@/lib/ioniq";

export function useGroupData<T>(params: Record<string, string>) {
  const search = new URLSearchParams(params).toString();
  return useQuery({ queryKey: ["groups", search], queryFn: async () => {
    const res = await fetch(`/api/groups?${search}`, { cache: "no-store" });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.error || "Couldn’t load this group. Please try again.");
    }
    return await res.json() as T;
  }, refetchInterval: 10000, retry: false });
}

export function useGroupPayment() {
  const profile = useProfile();
  const { refresh } = useIoniq();
  const qc = useQueryClient();
  const toast = useToast();
  const [stage, setStage] = useState<Stage | null>(null);
  const locked = useRef(false);
  async function send(calls: Call[]) {
    if (locked.current) return;
    locked.current = true;
    setStage("authorize");
    try {
      const hash = await sendWithPasskey(profile, calls, setStage);
      refresh();
      await qc.invalidateQueries({ queryKey: ["groups"] });
      return hash;
    } catch (e) {
      toast(explain(e), "bad");
      void qc.invalidateQueries({ queryKey: ["groups"] });
    } finally {
      locked.current = false;
      setStage(null);
    }
  }
  return { stage, send };
}

export function GroupLoading({ error, retry }: { error: Error | null; retry: () => void }) {
  return error ? <div className="card mt-4 p-5"><p>{error.message}</p><button className="btn btn-secondary mt-4" onClick={retry}>Try again</button></div> :
    <div className="mt-4 space-y-4" aria-label="Loading group"><div className="skeleton h-28 rounded-[22px]" /><div className="skeleton h-52 rounded-[22px]" /></div>;
}

export function AmountEntry({ amount, onAmount, caption, children }: { amount: string; onAmount: (s: string) => void; caption: string; children?: ReactNode }) {
  return <>
    <div className="flex flex-1 flex-col items-center justify-center py-7 text-center">
      <p className="mb-3 text-[15px] text-fg-2">{caption}</p>
      <Money units={toUnits(amount)} size="hero" className={amount ? "" : "text-fg-3"} />
      {amount.endsWith(".") && <span className="mt-2 text-[13px] text-fg-2">Enter cents</span>}
      {children}
    </div>
    <Keypad onKey={key => onAmount(pressKey(amount, key))} />
  </>;
}

export function NameSearch({ onPick, unavailable }: { onPick: (person: Person) => void; unavailable?: (p: Person) => string | undefined }) {
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(name), 250);
    return () => clearTimeout(timer);
  }, [name]);
  const result = useQuery({ queryKey: ["group-name", query], queryFn: () => resolveName(query), enabled: isValidUsername(query), retry: false });
  const valid = isValidUsername(name);
  const person = valid && query === name && result.data ? { name, account: result.data } : null;
  const reason = person ? unavailable?.(person) : undefined;
  return <div>
    <label className="relative block">
      <MagnifyingGlass className="pointer-events-none absolute top-4 left-4 text-fg-3" size={20} />
      <input className="field pl-12" placeholder="Search @username" aria-label="Search @username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
        value={name ? `@${name}` : ""} onChange={e => setName(cleanUsername(e.target.value))} />
    </label>
    {person ? <button type="button" disabled={!!reason} className="card mt-2 flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => { onPick(person); setName(""); }}>
      <Avatar name={name} seed={person.account} size={36} /><span className="min-w-0 flex-1 truncate">@{name}</span>{reason ? <span className="text-[13px] text-fg-2">{reason}</span> : <Plus size={20} />}
    </button> : valid && <p className="mt-2 px-1 text-[15px] text-fg-2" role="status">{query !== name || result.isPending ? "Looking up username…" : result.isError ? "Couldn’t look up that username." : `No one called @${name} yet.`}</p>}
  </div>;
}

export function PersonChip({ person, onRemove }: { person: Person; onRemove: () => void }) {
  return <button type="button" aria-label={`Remove ${label(person)}`} onClick={onRemove} className="flex max-w-full items-center gap-2 rounded-full bg-card py-1.5 pr-3 pl-1.5 text-[15px]">
    <Avatar name={person.name} seed={person.account} size={30} /><span className="truncate">{label(person)}</span><X size={14} className="shrink-0 text-fg-2" />
  </button>;
}

export function ProgressBar({ value, total, label }: { value: bigint; total: bigint; label: string }) {
  const percent = total > 0n ? Math.min(100, Number(value * 10000n / total) / 100) : 0;
  return <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="my-3.5 h-1.5 overflow-hidden rounded-full bg-white/10">
    <div className="h-full rounded-full bg-fg" style={{ width: `${percent}%` }} />
  </div>;
}

export function PersonRow({ person, amount, status, success }: { person: Person; amount: string; status?: string; success?: boolean }) {
  return <div className="flex items-center gap-3 px-4 py-3">
    <Avatar name={person.name} seed={person.account} size={40} />
    <div className="min-w-0 flex-1"><div className="truncate text-[17px] font-medium">{label(person)}</div>
      {status && <div className={`text-[13px] ${success ? "text-up" : "text-fg-2"}`}>{status}</div>}</div>
    <Money units={BigInt(amount)} />
  </div>;
}
