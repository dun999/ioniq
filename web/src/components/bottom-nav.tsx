"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { motion } from "motion/react";
import { ChatCircleDots, ClockCounterClockwise, House, Plus, UserCircle } from "@phosphor-icons/react";
import { PaySheet } from "./pay-sheet";

const TABS = [
  { href: "/home", label: "Home", icon: House },
  { href: "/activity", label: "Activity", icon: ClockCounterClockwise },
  { href: "/assistant", label: "Assistant", icon: ChatCircleDots },
  { href: "/me", label: "Me", icon: UserCircle },
] as const;

/**
 * iOS 26 layout: a glass capsule for navigation, and the one action ("move money") as a separate white glass
 * button beside it, because a tab bar is for places, not actions. The selected tab gets a lighter glass pill
 * that slides between tabs.
 */
export function BottomNav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const isActive = (href: string) => path === href || path.startsWith(`${href}/`);

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-[calc(var(--sab)+96px)] bg-gradient-to-t from-ground/95 to-ground/0" aria-hidden />
      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-2.5 px-4 pb-[max(var(--sab),14px)]" aria-label="Main">
        <div className="glass flex h-[64px] min-w-0 flex-1 items-stretch rounded-full p-1">
          {TABS.map(({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                className={clsx("relative flex flex-1 flex-col items-center justify-center gap-[2px] rounded-full", active ? "text-fg" : "text-fg-2")}
                aria-current={active ? "page" : undefined}
              >
                {active && (
                  <motion.span
                    layoutId="tab-pill"
                    className="absolute inset-0 rounded-full bg-white/[0.1] shadow-[inset_0_0.5px_0_rgb(255_255_255/0.16)]"
                    transition={{ type: "spring", stiffness: 520, damping: 40 }}
                  />
                )}
                <Icon size={24} weight={active ? "fill" : "regular"} className="relative" />
                <span className="relative text-[11px] font-medium tracking-[0.01em]">{label}</span>
              </Link>
            );
          })}
        </div>
        <button type="button" onClick={() => setOpen(true)} className="orb orb-white size-[64px]" aria-label="Move money">
          <Plus size={26} weight="bold" />
        </button>
      </nav>
      <PaySheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
