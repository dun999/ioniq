"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowSquareOut, Copy, ScanSmiley } from "@phosphor-icons/react";
import { useToast } from "./toast";
import { txUrl } from "@/lib/config";
import { hapticSuccess, playSuccess } from "@/lib/sound";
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

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/**
 * The end of every payment. The green check springs in and draws itself with a chime and a haptic tap, and a
 * few flat shapes burst out from behind it to the edges of the screen, then drift. Below, a dense receipt.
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
  const still = !!useReducedMotion();
  const frame = useRef<HTMLDivElement>(null);
  const check = useRef<HTMLDivElement>(null);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [when] = useState(() =>
    new Date().toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }),
  );

  useLayoutEffect(() => {
    const f = frame.current?.getBoundingClientRect();
    const c = check.current?.getBoundingClientRect();
    if (f && c) setOrigin({ w: f.width, h: f.height, x: c.left - f.left + c.width / 2, y: c.top - f.top + c.height / 2 });
  }, []);

  // In time with the tick drawing itself. (The timer is cleared on unmount, so strict mode plays it once.)
  useEffect(() => {
    const id = window.setTimeout(() => {
      playSuccess();
      hapticSuccess();
    }, 200);
    return () => window.clearTimeout(id);
  }, []);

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
      ref={frame}
      className="fixed inset-0 z-[70] flex flex-col overflow-hidden bg-ground px-5 pt-[var(--sat)] pb-[max(var(--sab),20px)]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
      role="status"
    >
      {origin && <Confetti origin={origin} still={still} />}
      <div className="no-scrollbar relative -mx-5 flex-1 overflow-y-auto px-5">
        <div className="grid place-items-center pt-14 pb-9">
          <div ref={check}>
            <Check still={still} />
          </div>
        </div>
        <Rise still={still} delay={0.28} className="text-center">
          <h1 className="text-[15px] font-semibold text-up">{title}</h1>
          <div className="mt-1.5">{amount}</div>
          {children && <div className="mt-2 text-[15px] leading-snug text-fg-2">{children}</div>}
        </Rise>
        <Rise still={still} delay={0.4}>
          <dl className="card rows mt-6 overflow-hidden">
            {all.map((r) => (
              <div key={r.label} className="flex min-h-[46px] items-center justify-between gap-4 px-4 py-2.5 text-[15px]">
                <dt className="shrink-0 text-fg-2">{r.label}</dt>
                <dd className="min-w-0 truncate text-right font-medium">{r.value}</dd>
              </div>
            ))}
          </dl>
        </Rise>
      </div>
      <Rise still={still} delay={0.5} className="relative mt-4">
        <button type="button" onClick={onDone} className="btn btn-primary w-full">
          Done
        </button>
      </Rise>
    </motion.div>
  );
}

function Rise({ still, delay, className, children }: { still: boolean; delay: number; className?: string; children: ReactNode }) {
  return (
    <motion.div
      className={className}
      initial={still ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  );
}

/** Green disc springs in (with overshoot), the tick draws itself, two ripples spread out and fade. */
function Check({ still }: { still: boolean }) {
  return (
    <div className="relative size-[92px]">
      {!still &&
        [0, 1].map((i) => (
          <motion.span
            key={i}
            className="absolute inset-0 rounded-full border-2 border-up"
            initial={{ scale: 1, opacity: 0 }}
            animate={{ scale: [1, 1, 2], opacity: [0, 0.5, 0] }}
            transition={{ duration: 1, delay: 0.3 + i * 0.25, times: [0, 0.04, 1], ease: "easeOut" }}
          />
        ))}
      <motion.svg
        viewBox="0 0 92 92"
        className="relative block size-full"
        initial={still ? false : { scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 460, damping: 21 }}
        aria-hidden
      >
        <circle cx="46" cy="46" r="46" fill="#30d158" />
        <motion.path
          d="M28.5 47.5l11 11L64 34"
          fill="none"
          stroke="#0a0a0b"
          strokeWidth="7.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          // The tick is ~50.2 units long. Its own dash pattern (gap longer than the tick) avoids the dots Chrome
          // draws for zero-length dashes with round caps when animating pathLength.
          strokeDasharray="51 102"
          initial={still ? false : { strokeDashoffset: 51.5, opacity: 0 }}
          animate={{ strokeDashoffset: 0, opacity: 1 }}
          transition={{ strokeDashoffset: { duration: 0.32, delay: 0.2, ease: EASE_OUT }, opacity: { duration: 0.01, delay: 0.2 } }}
        />
      </motion.svg>
    </div>
  );
}

interface Origin {
  w: number;
  h: number;
  x: number;
  y: number;
}

/**
 * Six flat shapes in the avatar palette, at the screen's edges (in the empty bands above and below the
 * receipt). Positions are % of the screen; size in px; r is the resting rotation.
 */
const PIECES: { left: number; top: number; size: number; r: number; hue: string; shape: ReactNode }[] = [
  { left: 9, top: 6, size: 40, r: 0, hue: "#3f8bd6", shape: <circle r="1" /> },
  { left: 89, top: 9, size: 26, r: 24, hue: "#d6a23c", shape: <rect x="-0.85" y="-0.85" width="1.7" height="1.7" rx="0.14" /> },
  { left: 5, top: 25, size: 36, r: 32, hue: "#e0784c", shape: <path d="M-1 .35a1 1 0 0 1 2 0Z" /> },
  { left: 94, top: 28, size: 30, r: -26, hue: "#d05f8c", shape: <path d="M0-.95.95.75H-.95Z" /> },
  { left: 11, top: 82, size: 24, r: 0, hue: "#8a6bd4", shape: <circle r=".72" fill="none" stroke="currentColor" strokeWidth=".44" /> },
  { left: 89, top: 79, size: 32, r: 40, hue: "#34a39b", shape: <path d="M-.8-.8h1.6a1.6 1.6 0 0 1-1.6 1.6Z" /> },
];

function Confetti({ origin, still }: { origin: Origin; still: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {PIECES.map((p, i) => {
        const x = (p.left / 100) * origin.w;
        const y = (p.top / 100) * origin.h;
        return (
          <div key={i} className="absolute" style={{ left: x - p.size / 2, top: y - p.size / 2, width: p.size, height: p.size }}>
            {/* Burst: from behind the check out to the edge. */}
            <motion.div
              className="size-full"
              initial={still ? false : { x: origin.x - x, y: origin.y - y, scale: 0.2, rotate: p.r - 140, opacity: 0 }}
              animate={{ x: 0, y: 0, scale: 1, rotate: p.r, opacity: 1 }}
              transition={{ type: "spring", stiffness: 110, damping: 15, mass: 0.9, delay: 0.16 + i * 0.03 }}
            >
              {/* Then drift: a slow bob and sway, each at its own pace. */}
              <motion.svg
                viewBox="-1 -1 2 2"
                className="size-full overflow-visible"
                style={{ color: p.hue, fill: p.hue }}
                animate={still ? undefined : { y: [0, -12, 0], x: [0, i % 2 ? -6 : 6, 0], rotate: [0, i % 2 ? -14 : 14, 0] }}
                transition={still ? undefined : { duration: 5.2 + i * 0.6, repeat: Infinity, ease: "easeInOut", delay: 1.2 + i * 0.1 }}
              >
                {p.shape}
              </motion.svg>
            </motion.div>
          </div>
        );
      })}
    </div>
  );
}
