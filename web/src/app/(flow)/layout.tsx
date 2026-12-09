import { RequireProfile } from "@/components/require-profile";

/** Full-screen task flows (send, request…): no tab bar, so the task has the whole screen. */
export default function FlowLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireProfile>
      <div className="flex min-h-full flex-col px-5 pt-[var(--sat)] pb-[max(var(--sab),20px)]">{children}</div>
    </RequireProfile>
  );
}
