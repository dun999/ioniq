"use client";

import { useMemo } from "react";
import { ActivityList } from "@/components/activity-list";
import { useActivity } from "@/components/ioniq-provider";
import { Money } from "@/components/money";
import { LargeTitle } from "@/components/top-bar";

export default function Activity() {
  const activity = useActivity();

  // Totals for the current calendar month.
  const totals = useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    let inn = 0n;
    let out = 0n;
    for (const i of activity.data ?? []) {
      if (i.time < start) continue;
      if (i.direction === "in") inn += BigInt(i.amount);
      else out += BigInt(i.amount);
    }
    return { inn, out, month: now.toLocaleDateString("en-US", { month: "long" }) };
  }, [activity.data]);

  return (
    <main>
      <LargeTitle>Activity</LargeTitle>
      {activity.data === undefined ? (
        <div className="space-y-3">
          <div className="skeleton h-[88px] rounded-[22px]" />
          <div className="skeleton h-72 rounded-[22px]" />
        </div>
      ) : activity.data.length === 0 ? (
        <div className="card px-6 py-10 text-center">
          <div className="text-[17px] font-medium">Nothing here yet</div>
          <p className="mt-1 text-[15px] text-fg-2">Payments you send and receive show up here, each with its proof.</p>
        </div>
      ) : (
        <>
          <section className="card mb-7 grid grid-cols-2 px-4 py-4" aria-label={`${totals.month} totals`}>
            <div>
              <div className="text-[13px] text-fg-2">In · {totals.month}</div>
              <Money units={totals.inn} size="lg" className="mt-1.5 block text-up" />
            </div>
            <div className="border-l border-line pl-4">
              <div className="text-[13px] text-fg-2">Out · {totals.month}</div>
              <Money units={totals.out} size="lg" className="mt-1.5 block" />
            </div>
          </section>
          <ActivityList items={activity.data} grouped />
        </>
      )}
    </main>
  );
}
