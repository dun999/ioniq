"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useRunDueSchedules } from "@/lib/recurring";
import { useIoniq } from "./ioniq-provider";

/** Renders children only for a signed-in person; otherwise sends them to the welcome screen. */
export function RequireProfile({ children }: { children: ReactNode }) {
  const { ready, profile } = useIoniq();
  const router = useRouter();
  useEffect(() => {
    if (ready && !profile) router.replace("/");
  }, [ready, profile, router]);
  if (!ready || !profile) return null;
  return (
    <>
      <DueSchedules />
      {children}
    </>
  );
}

/** Recurring payments that came due while the app was closed go out when it opens. */
function DueSchedules() {
  useRunDueSchedules();
  return null;
}
