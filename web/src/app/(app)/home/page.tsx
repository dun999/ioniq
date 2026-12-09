"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Eye, EyeSlash, Receipt, UsersThree } from "@phosphor-icons/react";
import { ActivityList } from "@/components/activity-list";
import { Avatar } from "@/components/avatar";
import { useActivity, useBalance, useProfile } from "@/components/ioniq-provider";
import { Money } from "@/components/money";

const ACTIONS = [
  { href: "/send", label: "Send", icon: ArrowUp, ready: true },
  { href: "/request", label: "Request", icon: ArrowDown, ready: true },
  { href: "/split/new", label: "Split", icon: UsersThree, ready: true },
  { href: "/invoices/new", label: "Invoice", icon: Receipt, ready: true },
];

const WEEK = 7 * 86_400_000;

export default function Home() {
  const profile = useProfile();
  const balance = useBalance();
  const activity = useActivity();
  const [hidden, setHidden] = useState(false);

  const receivedThisWeek = useMemo(() => {
    const since = Date.now() - WEEK;
    return (activity.data ?? []).filter((i) => i.direction === "in" && i.time >= since).reduce((sum, i) => sum + BigInt(i.amount), 0n);
  }, [activity.data]);

  return (
    <main>
      <header className="flex h-14 items-center justify-between">
        <Link href="/me" className="flex items-center gap-2.5" aria-label="Your profile">
          <Avatar name={profile.name} seed={profile.account} size={36} />
          <span className="text-[17px] font-semibold tracking-[-0.01em]">@{profile.name ?? "you"}</span>
        </Link>
        <button type="button" onClick={() => setHidden((h) => !h)} className="orb size-10" aria-label={hidden ? "Show balance" : "Hide balance"}>
          {hidden ? <EyeSlash size={19} /> : <Eye size={19} />}
        </button>
      </header>

      <section className="pt-7" aria-label="Balance">
        <div className="text-[15px] text-fg-2">Balance</div>
        <div className="mt-2 flex h-[60px] items-center">
          {balance.data === undefined ? (
            <div className="skeleton h-12 w-52 rounded-xl" />
          ) : hidden ? (
            <span className="figure text-[56px] text-fg-2">••••</span>
          ) : (
            <Money units={balance.data} size="hero" />
          )}
        </div>
        <div className="mt-2 text-[15px] text-fg-2">
          {receivedThisWeek > 0n && !hidden ? (
            <>
              <Money units={receivedThisWeek} sign="+" className="font-medium text-up" /> received this week
            </>
          ) : (
            "Digital dollars, always worth $1 each"
          )}
        </div>
      </section>

      <nav className="mt-8 grid grid-cols-4" aria-label="Quick actions">
        {ACTIONS.map(({ href, label, icon: Icon, ready }) => {
          const inner = (
            <>
              <span className="orb size-[62px]">
                <Icon size={24} weight="bold" />
              </span>
              <span className="text-[13px] font-medium text-fg-2">{label}</span>
            </>
          );
          return ready ? (
            <Link key={href} href={href} className="press flex flex-col items-center gap-2">
              {inner}
            </Link>
          ) : (
            <div key={href} className="flex flex-col items-center gap-2 opacity-50" aria-disabled title="Coming soon">
              {inner}
            </div>
          );
        })}
      </nav>

      <Link href="/assistant" className="card press mt-8 flex items-center gap-3 py-2 pr-2 pl-4 active:bg-white/[0.02]">
        <span className="min-w-0 flex-1 truncate text-[17px] text-fg-3">Ask ioniq to pay, split or explain</span>
        <span className="orb size-10">
          <ArrowUp size={18} weight="bold" />
        </span>
      </Link>

      <section className="mt-9">
        <div className="mb-3 flex items-baseline justify-between px-1">
          <h2 className="display text-[22px]">Recent</h2>
          {activity.data && activity.data.length > 0 && (
            <Link href="/activity" className="text-[15px] text-fg-2">
              See all
            </Link>
          )}
        </div>
        {activity.data === undefined ? (
          <div className="card rows overflow-hidden" style={{ ["--rule-inset" as string]: "74px" }}>
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3.5 px-4 py-3">
                <div className="skeleton size-11 rounded-full" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-3.5 w-24 rounded" />
                  <div className="skeleton h-3 w-36 rounded" />
                </div>
                <div className="skeleton h-3.5 w-14 rounded" />
              </div>
            ))}
          </div>
        ) : activity.data.length === 0 ? (
          <div className="card flex flex-col items-center px-6 py-8 text-center">
            <div className="text-[17px] font-medium">No payments yet</div>
            <p className="mt-1 text-[15px] text-fg-2">Send a friend a few dollars. It arrives in seconds, with no fee.</p>
            <Link href="/send" className="btn btn-secondary mt-5 h-11 px-5 text-[15px]">
              Send money
            </Link>
          </div>
        ) : (
          <ActivityList items={activity.data.slice(0, 5)} />
        )}
      </section>
    </main>
  );
}
