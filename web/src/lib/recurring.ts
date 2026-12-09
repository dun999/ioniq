"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Address, Hex } from "viem";
import { useIoniq } from "@/components/ioniq-provider";
import { ioniqAccountAbi } from "./abis";
import { publicClient } from "./clients";
import { chainKey } from "./config";
import { confirmTx, loadProfile } from "./ioniq";

export const frequencies = [
  { label: "Weekly", interval: 604800n },
  { label: "Monthly", interval: 2592000n },
  { label: "Every 2 minutes (demo)", interval: 120n },
] as const;

export function frequencyText(seconds: bigint) {
  if (seconds === 2592000n) return "Every month";
  if (seconds === 604800n) return "Every week";
  for (const [unit, length] of [["day", 86400n], ["hour", 3600n], ["minute", 60n], ["second", 1n]] as const) {
    if (seconds % length === 0n) {
      const n = seconds / length;
      return n === 1n ? `Every ${unit}` : `Every ${n} ${unit}s`;
    }
  }
  return `Every ${seconds} seconds`;
}

export function paymentDate(seconds: bigint) {
  return new Date(Number(seconds) * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

async function readSchedules(account: Address) {
  const contract = { address: account, abi: ioniqAccountAbi } as const;
  const count = await publicClient.readContract({ ...contract, functionName: "scheduleCount" });
  const schedules = [];
  // Keep each batch below the browser RPC proxy's 50-request limit.
  for (let start = 0n; start < count; start += 16n) {
    const batch = [];
    for (let id = start; id < count && id < start + 16n; id++) {
      batch.push(publicClient.readContract({ ...contract, functionName: "getSchedule", args: [id] }).then(s => ({ ...s, id })));
    }
    schedules.push(...await Promise.all(batch));
  }
  return schedules;
}

export const schedulesKey = (account: Address) => ["recurring", chainKey, account] as const;

export function useSchedules(account: Address) {
  return useQuery({ queryKey: schedulesKey(account), queryFn: () => readSchedules(account), refetchInterval: 15_000 });
}

const minute = 60_000;
const lastAttempt = new Map<string, number>();
const inFlight = new Set<string>();

export function useRunDueSchedules() {
  const { profile, refresh } = useIoniq();
  const account = profile?.account;
  const cache = useQueryClient();
  useEffect(() => {
    if (!account) return;
    const address = account;
    const key = `ioniq.recurring.lastRun.${chainKey}.${address.toLowerCase()}`;
    async function check() {
      if (document.hidden || inFlight.has(key)) return;
      let last = lastAttempt.get(key) ?? 0;
      try { last = Math.max(last, Number(localStorage.getItem(key)) || 0); } catch { /* Storage can be disabled. */ }
      const now = Date.now();
      if (now >= last && now - last < minute) return;
      lastAttempt.set(key, now);
      try { localStorage.setItem(key, String(now)); } catch { /* Still throttled in memory. */ }
      inFlight.add(key);
      try {
        const schedules = await cache.fetchQuery({ queryKey: schedulesKey(address), queryFn: () => readSchedules(address), staleTime: 0 });
        if (!schedules.some(s => s.runsLeft > 0)) return;
        const block = await publicClient.getBlock({ blockTag: "pending" }).catch(() => publicClient.getBlock());
        for (const schedule of schedules) {
          if (!schedule.runsLeft || schedule.nextRun > block.timestamp) continue;
          if (loadProfile()?.account !== address) break;
          const result = await fetch("/api/relay", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ kind: "runSchedule", account: address, id: String(schedule.id) }),
          });
          if (result.status === 429) break;
          if (!result.ok) continue; // Another keeper may have run it, or its balance is too low.
          const { hash } = await result.json() as { hash: Hex };
          await confirmTx(hash);
          refresh();
          void cache.invalidateQueries({ queryKey: schedulesKey(address) });
        }
      } finally {
        inFlight.delete(key);
      }
    }
    const tick = () => { void check().catch(() => { /* Retry on the next minute. */ }); };
    tick();
    const timer = window.setInterval(tick, minute);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [account, cache, refresh]);
}
