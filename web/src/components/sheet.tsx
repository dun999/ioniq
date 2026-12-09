"use client";

import { useEffect, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "@phosphor-icons/react";

/**
 * A floating tray: inset from the screen edges with corners concentric to the phone's, so the screen behind
 * stays in view (Family's trays; Apple's inset sheets). Swipe down, tap outside or press Escape to close.
 */
export function Sheet({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div
            className="absolute inset-0 bg-black/55"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="absolute inset-x-2 bottom-2"
            initial={{ y: "110%" }}
            animate={{ y: 0 }}
            exit={{ y: "110%" }}
            transition={{ type: "spring", stiffness: 520, damping: 46 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.7 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 550) onClose();
            }}
          >
            <div className="rounded-[var(--tray-r)] bg-raised px-5 pt-2.5 pb-[max(24px,calc(var(--sab)-6px))] shadow-[inset_0_0.5px_0_rgb(255_255_255/0.1)]">
              <div className="mx-auto h-[5px] w-9 rounded-full bg-white/20" />
              {title && (
                <div className="mt-3 mb-4 flex items-center justify-between pl-1">
                  <h2 className="display text-[22px]">{title}</h2>
                  <button type="button" onClick={onClose} className="orb size-9" aria-label="Close">
                    <X size={16} weight="bold" />
                  </button>
                </div>
              )}
              {!title && <div className="h-3" />}
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
