"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { balanceOf, clearProfile, loadProfile, saveProfile, type Profile } from "@/lib/ioniq";
import type { ActivityItem } from "@/app/api/activity/route";

interface IoniqState {
  ready: boolean;
  profile: Profile | null;
  setProfile: (p: Profile | null) => void;
  signOut: () => void;
  /** Refetch balance and activity, e.g. right after a payment. */
  refresh: () => void;
}

const Ctx = createContext<IoniqState | null>(null);

export function IoniqProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [profile, setProfileState] = useState<Profile | null>(null);
  const qc = useQueryClient();

  useEffect(() => {
    setProfileState(loadProfile());
    setReady(true);
  }, []);

  const setProfile = useCallback((p: Profile | null) => {
    if (p) saveProfile(p);
    else clearProfile();
    setProfileState(p);
  }, []);

  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ["balance"] });
    void qc.invalidateQueries({ queryKey: ["activity"] });
  }, [qc]);

  const value = useMemo<IoniqState>(
    () => ({ ready, profile, setProfile, signOut: () => setProfile(null), refresh }),
    [ready, profile, setProfile, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useIoniq(): IoniqState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useIoniq outside IoniqProvider");
  return v;
}

/** The signed-in profile. Only use under a guarded layout. */
export function useProfile(): Profile {
  const { profile } = useIoniq();
  if (!profile) throw new Error("Not signed in");
  return profile;
}

export function useBalance() {
  const { profile } = useIoniq();
  return useQuery({
    queryKey: ["balance", profile?.account],
    queryFn: () => balanceOf(profile!.account),
    enabled: Boolean(profile),
    refetchInterval: 6_000,
  });
}

export function useActivity() {
  const { profile } = useIoniq();
  return useQuery({
    queryKey: ["activity", profile?.account],
    queryFn: async () => {
      const res = await fetch(`/api/activity?account=${profile!.account}`);
      if (!res.ok) throw new Error("Couldn't load activity");
      const json = (await res.json()) as { items: ActivityItem[] };
      return json.items;
    },
    enabled: Boolean(profile),
    refetchInterval: 10_000,
  });
}
