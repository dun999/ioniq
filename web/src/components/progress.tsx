"use client";

import { useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowSquareOut, Copy, ScanSmiley } from "@phosphor-icons/react";
import { useToast } from "./toast";
import { txUrl } from "@/lib/config";
import type { Stage } from "@/lib/ioniq";

const STAGE_TEXT: Record<Stage, { title: string; hint: string }> = {
  authorize: { title: "Confirm with Face ID", hint: "Look at your phone, or use your fingerprint." },
  sending: { title: "Sending", hint: "This takes a couple of seconds." },
  confirming: { title: "Almost done", hint: "Waiting for the network to confirm." },
};

/** Shown while a payment is approved and confirmed. */
export function ProgressOverlay({ stage }: { stage: Stage | null }) {
  return (
    <AnimatePresence>
      {stage && (
        <motion.div
          className="fixed inset-0 z-[70] grid place-items-center bg-ground/85 backdrop-blur-md"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div className="flex flex-col items-center px-8 text-center">
            <div className="relative grid size-[112px] place-items-center">
              {stage !== "authorize" && (
                <svg className="absolute inset-0 animate-spin [animation-duration:1.1s]" viewBox="0 0 112 112" aria-hidden>
                  <circle cx="56" cy="56" r="54" fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="2" />
                  <circle cx="56" cy="56" r="54" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeDasharray="60 280" />
                </svg>
              )}
              <span className="orb size-[92px]">
                <ScanSmiley size={44} weight="light" />
              </span>
            </div>
            <h2 className="display mt-7 text-[24px]">{STAGE_TEXT[stage].title}</h2>
            <p className="mt-2 text-[15px] text-fg-2">{STAGE_TEXT[stage].hint}</p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** After a payment: one deliberate moment of motion (the tick draws itself), then the facts. */
export interface ReceiptRow {
  label: string;
  value: ReactNode;
}

/**
 * The end of every payment. A flat green check inside a small composition of geometric shapes (the avatar
 * palette, so it belongs to the app), then a dense receipt: who, what, fee, when, and the proof.
 */
export function SuccessScreen({
  amount,
  children,
  hash,
  onDone,
  title = "Payment sent",
  rows = [],
}: {
  amount: ReactNode;
  children?: ReactNode;
  hash?: string;
  onDone: () => void;
  title?: string;
  rows?: ReceiptRow[];
}) {
  const proof = hash ? txUrl(hash) : undefined;
  const toast = useToast();
  const [when] = useState(() =>
    new Date().toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }),
  );
  const all: ReceiptRow[] = [
    ...rows,
    { label: "Fee", value: "Free" },
    { label: "Date", value: when },
    ...(hash
      ? [
          {
            label: "Proof of payment",
            value: proof ? (
              <a href={proof} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-fg underline-offset-2 hover:underline">
                View <ArrowSquareOut size={15} />
              </a>
            ) : (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 font-medium"
                onClick={() => {
                  void navigator.clipboard.writeText(hash);
                  toast("Proof ID copied", "good");
                }}
              >
                {hash.slice(0, 6)}…{hash.slice(-4)} <Copy size={15} className="text-fg-3" />
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <motion.div
      className="fixed inset-0 z-[70] flex flex-col bg-ground px-5 pt-[var(--sat)] pb-[max(var(--sab),20px)]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
      role="status"
    >
      <div className="no-scrollbar -mx-5 flex-1 overflow-y-auto px-5">
        <Shapes />
        <div className="text-center">
          <h1 className="text-[15px] font-semibold text-up">{title}</h1>
          <div className="mt-1.5">{amount}</div>
          {children && <div className="mt-2 text-[15px] leading-snug text-fg-2">{children}</div>}
        </div>
        <dl className="card rows mt-6 overflow-hidden">
          {all.map((r) => (
            <div key={r.label} className="flex min-h-[46px] items-center justify-between gap-4 px-4 py-2.5 text-[15px]">
              <dt className="shrink-0 text-fg-2">{r.label}</dt>
              <dd className="min-w-0 truncate text-right font-medium">{r.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <button type="button" onClick={onDone} className="btn btn-primary mt-4 w-full">
        Done
      </button>
    </motion.div>
  );
}

// Each shape: where it sits (viewBox 320×176), its colour, and how it enters.
const SHAPES: { el: ReactNode; x: number; y: number; r: number }[] = [
  { x: 74, y: 62, r: -20, el: <circle r="30" fill="#3f8bd6" /> },
  { x: 50, y: 138, r: 30, el: <path d="M-24 0a24 24 0 0 1 48 0z" fill="#e0784c" /> },
  { x: 252, y: 50, r: 25, el: <rect x="-17" y="-17" width="34" height="34" rx="4" fill="#d6a23c" /> },
  { x: 262, y: 134, r: -30, el: <path d="M0-22L21 14H-21z" fill="#d05f8c" /> },
  { x: 206, y: 156, r: 0, el: <circle r="12" fill="none" stroke="#8a6bd4" strokeWidth="7" /> },
  { x: 118, y: 22, r: 45, el: <path d="M0 0h20a20 20 0 0 1-20 20z" fill="#34a39b" /> },
  { x: 118, y: 154, r: -15, el: <rect x="-16" y="-4" width="32" height="8" rx="4" fill="#9c8a70" /> },
  { x: 212, y: 20, r: 0, el: <circle r="5" fill="#e0784c" /> },
  { x: 298, y: 92, r: 0, el: <circle r="4" fill="#3f8bd6" /> },
  { x: 22, y: 92, r: 0, el: <circle r="4" fill="#d6a23c" /> },
];

function Shapes() {
  const still = useReducedMotion();
  const spring = { type: "spring", stiffness: 420, damping: 24 } as const;
  return (
    <svg viewBox="0 0 320 176" className="mx-auto mt-5 mb-3 block h-auto w-full max-w-[320px]" aria-hidden>
      {SHAPES.map((s, i) => (
        <g key={i} transform={`translate(${s.x} ${s.y})`}>
          <motion.g
            initial={still ? false : { scale: 0, rotate: s.r - 60, opacity: 0 }}
            animate={{ scale: 1, rotate: s.r, opacity: 1 }}
            transition={{ ...spring, delay: 0.12 + i * 0.035 }}
          >
            {s.el}
          </motion.g>
        </g>
      ))}
      <g transform="translate(160 88)">
        <motion.g initial={still ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring}>
          <circle r="40" fill="#30d158" />
          <motion.path
            d="M-15 1l9.5 9.5L16-11"
            fill="none"
            stroke="#0a0a0b"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={still ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.35, delay: 0.12, ease: [0.23, 1, 0.32, 1] }}
          />
        </motion.g>
      </g>
    </svg>
  );
}
