"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";

/**
 * Mobile-first: on a phone the app is the whole page. On a wider screen it stays in a centred frame the width
 * of a phone instead of stretching across the desktop. `.screen` is the containing block for every fixed layer
 * (tab bar, sheets, toasts), so they stay inside the frame too.
 */
export function AppFrame({ children }: { children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const path = usePathname();

  // The app scrolls inside the frame, not the window, so reset it on navigation ourselves.
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [path]);

  return (
    <div className="stage">
      <div className="screen" id="screen">
        <div className="edge-top" aria-hidden />
        <div ref={scroller} className="scroller" id="scroller">
          {children}
        </div>
      </div>
    </div>
  );
}
