import { BottomNav } from "@/components/bottom-nav";
import { RequireProfile } from "@/components/require-profile";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireProfile>
      <div className="px-5 pt-[var(--sat)] pb-[calc(var(--sab)+112px)]">{children}</div>
      <BottomNav />
    </RequireProfile>
  );
}
