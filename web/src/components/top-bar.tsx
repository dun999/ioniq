"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CaretLeft, X } from "@phosphor-icons/react";

/** A compact bar for task screens: a glass back (or close) button, an optional centred title, an optional action. */
export function TopBar({ title, right, back = true, close = false, onBack }: { title?: ReactNode; right?: ReactNode; back?: boolean; close?: boolean; onBack?: () => void }) {
  const router = useRouter();
  return (
    <header className="relative z-20 flex h-14 items-center justify-between">
      <div className="flex w-11">
        {back && (
          <button type="button" onClick={onBack ?? (() => router.back())} className="orb size-10" aria-label={close ? "Close" : "Back"}>
            {close ? <X size={18} weight="bold" /> : <CaretLeft size={18} weight="bold" />}
          </button>
        )}
      </div>
      {title && <div className="min-w-0 truncate text-[17px] font-semibold tracking-[-0.01em]">{title}</div>}
      <div className="flex w-11 justify-end">{right}</div>
    </header>
  );
}

/** The large title that opens a tab, as on iOS. */
export function LargeTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex items-end justify-between pt-4 pb-5">
      <h1 className="display text-[32px]">{children}</h1>
      {right}
    </header>
  );
}
