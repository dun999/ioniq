"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle, Info, WarningCircle } from "@phosphor-icons/react";

type Tone = "good" | "bad" | "info";
interface Toast {
  id: number;
  text: string;
  tone: Tone;
}

const Ctx = createContext<(text: string, tone?: Tone) => void>(() => {});

/** Black pills that drop in from the top edge, the way iOS shows live status. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const show = useCallback((text: string, tone: Tone = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-1), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-[var(--toast-top)] z-[95] flex flex-col items-center gap-2 px-4" role="status" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, scaleX: 0.45, scaleY: 0.8 }}
              animate={{ opacity: 1, scaleX: 1, scaleY: 1 }}
              exit={{ opacity: 0, scaleX: 0.6, scaleY: 0.85 }}
              transition={{ type: "spring", stiffness: 520, damping: 34 }}
              style={{ originY: 0 }}
              className="flex min-h-[36px] max-w-full items-center gap-2.5 rounded-[20px] bg-black py-2 pr-4 pl-3 text-[15px] font-medium shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.1),0_10px_30px_-10px_rgb(0_0_0/0.9)]"
            >
              {t.tone === "good" ? (
                <CheckCircle size={20} weight="fill" className="shrink-0 text-up" />
              ) : t.tone === "bad" ? (
                <WarningCircle size={20} weight="fill" className="shrink-0 text-down" />
              ) : (
                <Info size={20} weight="fill" className="shrink-0 text-fg-2" />
              )}
              <span className="leading-snug">{t.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
