"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowsClockwise, CaretRight, PiggyBank, Receipt, UsersThree } from "@phosphor-icons/react";
import { Sheet } from "./sheet";

export const MOVE_MONEY = [
  { href: "/send", label: "Send", hint: "To anyone with a @username", icon: ArrowUp, ready: true },
  { href: "/request", label: "Request", hint: "Share a link or QR code", icon: ArrowDown, ready: true },
  { href: "/split/new", label: "Split a bill", hint: "Everyone pays their share", icon: UsersThree, ready: true },
  { href: "/pot/new", label: "Group pot", hint: "Save up for something together", icon: PiggyBank, ready: true },
  { href: "/invoices/new", label: "Invoice", hint: "Bill a customer, with a PDF", icon: Receipt, ready: true },
  { href: "/recurring/new", label: "Recurring", hint: "Rent or allowance, on a schedule", icon: ArrowsClockwise, ready: true },
] as const;

export function PaySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Move money">
      <div className="card rows overflow-hidden" style={{ ["--rule-inset" as string]: "70px" }}>
        {MOVE_MONEY.map(({ href, label, hint, icon: Icon, ready }) => {
          const inner = (
            <>
              <span className="orb size-10">
                <Icon size={19} weight="bold" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-medium">{label}</span>
                <span className="block truncate text-[14px] text-fg-2">{hint}</span>
              </span>
              {ready ? <CaretRight size={16} weight="bold" className="text-fg-3" /> : <span className="rounded-full bg-white/[0.06] px-2.5 py-1 text-[13px] text-fg-2">Soon</span>}
            </>
          );
          const cls = "press flex items-center gap-4 px-4 py-3";
          return ready ? (
            <Link key={href} href={href} onClick={onClose} className={`${cls} active:bg-white/[0.03]`}>
              {inner}
            </Link>
          ) : (
            <div key={href} className={`${cls} opacity-60`} aria-disabled>
              {inner}
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}
