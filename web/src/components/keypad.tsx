"use client";

import { Backspace } from "@phosphor-icons/react";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"] as const;

/** Applies one key press to an amount string: max 2 decimals, max $999,999.99. */
export function pressKey(value: string, key: string): string {
  if (key === "del") return value.slice(0, -1);
  if (key === ".") return value.includes(".") ? value : (value || "0") + ".";
  const next = value === "0" ? key : value + key;
  const [whole, dec] = next.split(".");
  if ((dec?.length ?? 0) > 2 || (whole?.length ?? 0) > 6) return value;
  return next;
}

/** Digits are typed many times a minute, so the keys respond instantly: no animation, just a pressed state. */
export function Keypad({ onKey }: { onKey: (k: string) => void }) {
  return (
    <div className="grid grid-cols-3 select-none">
      {KEYS.map((k) => (
        <button
          key={k}
          type="button"
          onPointerDown={() => navigator.vibrate?.(5)}
          onClick={() => onKey(k)}
          className="group grid h-[60px] place-items-center text-[28px] font-normal"
          aria-label={k === "del" ? "Delete" : k}
        >
          <span className="grid size-[60px] place-items-center rounded-full group-active:bg-white/[0.08]">
            {k === "del" ? <Backspace size={26} className="text-fg-2" /> : k}
          </span>
        </button>
      ))}
    </div>
  );
}
